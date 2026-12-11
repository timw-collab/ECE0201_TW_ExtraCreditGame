"""
verify_questions.py -- independent check of every exported question.

Written separately from logic.js (different algorithms) and, where possible,
it reads what the PLAYER SEES (K-map cells, tables, prompt text), not the
generator's internal answer. For every question it checks:
  * exactly 4 distinct options and exactly one is correct
  * the option marked correct is right, and every other option is wrong
  * the "why" text of wrong options states true facts (m-numbers, costs)
  * the walkthrough ends on the correct option, and its K-map groups / column
    sums / timing rows are themselves correct
"""
import itertools, json, re, sys
from collections import Counter

fails = Counter(); checked = Counter()
def fail(q, msg):
    fails[q["type"]] += 1
    if fails[q["type"]] <= 3:
        print(f"FAIL {q['type']} seed {q['seed']}: {msg}")

# ---------- K-map helpers (independent of logic.js) ----------
GRAY = ["00", "01", "11", "10"]
def read_kmap(v):
    """Rebuild ones/dcs from the drawn K-map cells and its row/col labels."""
    ones, dcs = set(), set()
    for r, rl in enumerate(v["rowLabels"]):
        for c, cl in enumerate(v["colLabels"]):
            m = int(rl + cl, 2)
            if v["cells"][r][c] == "1": ones.add(m)
            if v["cells"][r][c] == "X": dcs.add(m)
    return ones, dcs, len(v["rowVars"]) + len(v["colVars"])

def parse_sop(text, n):
    names = "ABCD"[:n]
    terms = []
    for t in text.split(" + "):
        lits = {}
        for neg, var in re.findall(r"(~?)([A-D])", t):
            lits[names.index(var)] = 0 if neg else 1
        terms.append(lits)
    return terms

def term_true(lits, m, n):
    return all(((m >> (n - 1 - i)) & 1) == v for i, v in lits.items())

def cost(terms):
    """Cost = gates + inputs (L5 slide 19), inverters counted as gates."""
    nots = {i for t in terms for i, v in t.items() if v == 0}
    c = 2 * len(nots)
    for t in terms:
        if len(t) >= 2: c += 1 + len(t)
    if len(terms) >= 2: c += 1 + len(terms)
    return c

def all_implicants(ones, dcs, n):
    """Every product term (any literal subset) whose minterms are all in ones|dcs."""
    res = []
    for vals in itertools.product([None, 0, 1], repeat=n):
        lits = {i: v for i, v in enumerate(vals) if v is not None}
        ms = [m for m in range(2 ** n) if term_true(lits, m, n)]
        if all(m in ones or m in dcs for m in ms) and any(m in ones for m in ms):
            res.append(lits)
    return res

def min_cost(ones, dcs, n):
    """Cheapest cover of the 1s. Searches subsets of prime implicants only:
    dropping a literal from a term never raises the L5 cost (fewer inputs,
    possibly fewer gates), so some minimum cover always uses primes.
    Primes are found here by containment (an implicant whose literals are a
    strict superset of another implicant's is not prime), a different method
    from logic.js's one-literal-expansion test."""
    imps = all_implicants(ones, dcs, n)
    primes = [t for t in imps
              if not any(u is not t and set(u.items()) < set(t.items()) for u in imps)]
    best = None
    for k in range(1, len(primes) + 1):
        for combo in itertools.combinations(primes, k):
            if all(any(term_true(t, m, n) for t in combo) for m in ones):
                c = cost(list(combo))
                best = c if best is None else min(best, c)
    return best

def equiv(terms, ones, dcs, n):
    for m in range(2 ** n):
        if m in dcs: continue
        on = any(term_true(t, m, n) for t in terms)
        if on != (m in ones): return False, m
    return True, None

# ---------- unit checks of the cost rule against the lecture slides ----------
def check_slides():
    x, y, z = 0, 1, 2
    assert cost([{x: 0, y: 1}, {x: 1, z: 1}]) == 11          # L5 slide 21: x̄y + xz
    A, B, C, D = 0, 1, 2, 3
    assert cost([{A: 0, C: 0}, {A: 1, B: 0, C: 1}, {B: 1, C: 0, D: 1}, {A: 1, C: 1, D: 1}]) == 26  # L6 slide 21
    assert cost([{A: 0, C: 0}, {A: 1, B: 0, C: 1}, {A: 1, B: 1, D: 1}]) == 21                      # L6 slide 21
    w, x2, y2, z2 = 0, 1, 2, 3
    assert cost([{x2: 0, z2: 0}, {x2: 1, z2: 1}, {w: 1, z2: 0}]) == 17                              # L6 slide 24
    print("cost rule matches L5 slide 21 (11), L6 slide 21 (26, 21), L6 slide 24 (17)")

def opt_texts(q): return [o["text"] for o in q["options"]]

def verify_kmap_sop(q):
    ones, dcs, n = read_kmap(q["visual"])
    sig = re.findall(r"\(([\d,]+)\)", q["prompt"][0])
    if set(map(int, sig[0].split(","))) != ones: fail(q, "Σm prompt != K-map 1s")
    if dcs and set(map(int, sig[1].split(","))) != dcs: fail(q, "Σd prompt != K-map Xs")
    best = min_cost(ones, dcs, n)
    for i, o in enumerate(q["options"]):
        terms = parse_sop(o["text"], n)
        ok, m = equiv(terms, ones, dcs, n)
        good = ok and cost(terms) == best
        if (i == q["correct"]) != good:
            fail(q, f"option {o['text']} correct={i == q['correct']} but minimal={good}")
        if i != q["correct"]:
            w = o["why"]
            mm = re.search(r"m(\d+)", w)
            if "f = 0 there" in w and not (int(mm.group(1)) not in ones and int(mm.group(1)) not in dcs
                                           and any(term_true(t, int(mm.group(1)), n) for t in terms)):
                fail(q, "why claims covers a 0 incorrectly")
            if "uncovered" in w and not (int(mm.group(1)) in ones and not any(term_true(t, int(mm.group(1)), n) for t in terms)):
                fail(q, "why claims uncovered incorrectly")
            mc = re.search(r"costs (\d+)", w)
            if mc and int(mc.group(1)) != cost(terms): fail(q, "why states wrong cost")
    if re.search(r"= (\d+)\.$", q["explain"][-1]).group(1) != str(best): fail(q, "explain cost wrong")

def verify_kmap_cost(q):
    ones, dcs, n = read_kmap(q["visual"])
    best = min_cost(ones, dcs, n)
    for i, t in enumerate(opt_texts(q)):
        if (i == q["correct"]) != (int(t) == best): fail(q, f"cost option {t}, true min {best}")

def verify_full_adder(q):
    cin, x, y = map(int, re.findall(r"= (\d)", q["prompt"][0]))
    total = cin + x + y
    for i, t in enumerate(opt_texts(q)):
        c, s = map(int, re.findall(r"= (\d)", t))
        if (i == q["correct"]) != (2 * c + s == total): fail(q, t)

def verify_rca(q):
    A, B, CIN = re.findall(r"= (\w+)", q["prompt"][1])
    total = int(A, 2) + int(B, 2) + int(CIN)
    for i, t in enumerate(opt_texts(q)):
        S, C = re.findall(r"= (\w+)", t)
        if (i == q["correct"]) != (int(C) * 16 + int(S, 2) == total): fail(q, t)

def verify_signed(q):
    n, b = re.match(r"(\d+)-bit signed-2's-complement: ([01]+)", q["prompt"][0]).groups()
    n = int(n); v = int(b, 2)
    val = v - 2 ** n if b[0] == "1" else v           # MSB weight is -2^(n-1)
    for i, t in enumerate(opt_texts(q)):
        if (i == q["correct"]) != (int(t) == val): fail(q, t)

def verify_range(q):
    n = int(re.search(r"(\d+)-bit", q["prompt"][0]).group(1))
    lo, hi = -2 ** (n - 1), 2 ** (n - 1) - 1
    for i, t in enumerate(opt_texts(q)):
        a, b = re.match(r"(-?\d+) to \+(\d+)", t).groups()
        if (i == q["correct"]) != (int(a) == lo and int(b) == hi): fail(q, t)

def verify_overflow(q):
    A, B = re.findall(r"[01]{4}", q["prompt"][1])
    s = (int(A, 2) + int(B, 2)) % 16
    sa, sb, ss = A[0], B[0], format(s, "04b")[0]
    V = sa == sb and ss != sa                          # L16 slide 28 rule
    sgn = lambda bitstr: int(bitstr, 2) - 16 * (bitstr[0] == "1")
    if V != (not -8 <= sgn(A) + sgn(B) <= 7): fail(q, "rule vs range disagree")
    for i, t in enumerate(opt_texts(q)):
        S = re.search(r"S = ([01]{4})", t).group(1)
        ov = "no overflow" not in t
        if (i == q["correct"]) != (int(S, 2) == s and ov == V): fail(q, t)

TABLE_T = {0: "hold", 1: "toggle"}
TABLE_JK = {(0, 0): "hold", (0, 1): 0, (1, 0): 1, (1, 1): "toggle"}   # L18 slide 15
def verify_ff_char(q):
    q0 = int(re.search(r"Q = (\d)", q["prompt"][0]).group(1))
    qq, seq = q0, []
    for row in q["visual"]["rows"]:
        act = TABLE_T[int(row[1])] if q["type"] == "ff_char_T" else TABLE_JK[(int(row[1]), int(row[2]))]
        qq = (1 - qq) if act == "toggle" else qq if act == "hold" else act
        seq.append(str(qq))
    for i, t in enumerate(opt_texts(q)):
        if (i == q["correct"]) != (t == ", ".join(seq)): fail(q, t)

def verify_latch_ff(q):
    clk = list(map(int, q["visual"]["rows"][0][1:])); d = list(map(int, q["visual"]["rows"][1][1:]))
    latch = "latch" in q["prompt"][0]
    qv, out, prev = 0, [], 0                         # CLK is 0 before t1 (t1 shows 0)
    for c, dv in zip(clk, d):
        if latch and c == 1: qv = dv
        if not latch and prev == 0 and c == 1: qv = dv
        prev = c; out.append(str(qv))
    if clk[0] != 0: fail(q, "t1 clock must be 0")
    for i, t in enumerate(opt_texts(q)):
        if (i == q["correct"]) != (t == "".join(out)): fail(q, t)

def verify_shift(q):
    reg = re.search(r"= ([01]{4})", q["prompt"][0]).group(1)
    for b in q["visual"]["rows"][0][1:]:
        reg = b + reg[:3]                              # Q1<=In, Q2<=Q1, Q3<=Q2, Q4<=Q3
    for i, t in enumerate(opt_texts(q)):
        if (i == q["correct"]) != (t == reg): fail(q, t)

def verify_counter(q):
    v = int(re.search(r"= ([01]{3})", q["prompt"][1]).group(1), 2)
    for en in q["visual"]["rows"][0][1:]:
        if en == "1": v = (v + 1) % 8
    for i, t in enumerate(opt_texts(q)):
        if (i == q["correct"]) != (t == format(v, "03b")): fail(q, t)

def read_fsm(q):
    head, rows = q["visual"]["head"], q["visual"]["rows"]
    st = {r[0]: r for r in rows}
    return head, st

def verify_state_seq(q):
    head, st = read_fsm(q)
    w = re.search(r"w = ([\d, ]+)\.", q["prompt"][0]).group(1).split(", ")
    s, seq = "A", []
    for b in w:
        s = st[s][1 + int(b)]; seq.append(s)
    for i, t in enumerate(opt_texts(q)):
        if (i == q["correct"]) != (t == " → ".join(seq)): fail(q, t)

def verify_output(q):
    head, st = read_fsm(q)
    w = re.search(r"w = ([\d, ]+) \(", q["prompt"][0]).group(1).split(", ")
    moore = q["prompt"][0].startswith("Moore")
    s, z = "A", []
    for b in w:
        row = st[s]
        z.append(row[3] if moore else row[3 + int(b)])  # Moore: state only; Mealy: state + input
        s = row[1 + int(b)]
    for i, t in enumerate(opt_texts(q)):
        if (i == q["correct"]) != (t == "".join(z)): fail(q, t)

def verify_minimize(q):
    """Implication-chart (table-filling) method: a different algorithm than
    the partition refinement used in logic.js."""
    head, st = read_fsm(q)
    S = list(st)
    dist = {}
    for a, b in itertools.combinations(S, 2):
        dist[(a, b)] = st[a][3:] != st[b][3:]
    changed = True
    while changed:
        changed = False
        for (a, b), dd in dist.items():
            if dd: continue
            for x in (1, 2):
                na, nb = st[a][x], st[b][x]
                if na != nb and dist[tuple(sorted((na, nb)))]:
                    dist[(a, b)] = True; changed = True; break
    eq = [p for p, dd in dist.items() if not dd]
    if len(eq) != 1: fail(q, f"expected exactly one equivalent pair, got {eq}")
    for i, t in enumerate(opt_texts(q)):
        pair = tuple(sorted(re.findall(r"\b([A-E])\b", t)))
        if (i == q["correct"]) != (pair in eq): fail(q, t)

CHECKS = {"kmap_sop": verify_kmap_sop, "kmap_sop_dc": verify_kmap_sop, "kmap_cost": verify_kmap_cost,
          "full_adder": verify_full_adder, "rca": verify_rca, "signed_to_dec": verify_signed,
          "range": verify_range, "overflow": verify_overflow, "ff_char_T": verify_ff_char,
          "ff_char_JK": verify_ff_char, "latch_vs_ff_latch": verify_latch_ff, "latch_vs_ff_ff": verify_latch_ff,
          "shift_register": verify_shift, "counter": verify_counter, "state_seq": verify_state_seq,
          "output_Moore": verify_output, "output_Mealy": verify_output, "minimize": verify_minimize}

def verify_walk(q):
    """The walkthrough must end on the correct option, and its drawn work must be right."""
    w = q.get("walk") or []
    if len(w) < 2: fail(q, "walkthrough too short"); return
    if w[-1].get("answer") != q["options"][q["correct"]]["text"]: fail(q, "walkthrough answer != correct option")
    if any(not st.get("text") for st in w): fail(q, "empty walkthrough step")
    v = w[-1]["vis"]
    if v.get("kind") == "kmap" and q["type"] != "kmap_cost":
        cells = v["cells"]; groups = v.get("groups", [])
        covered = set()
        for g in groups:
            if len(g["cells"]) not in (1, 2, 4, 8, 16): fail(q, "group size not a power of 2")
            for r, c in g["cells"]:
                if cells[r][c] not in ("1", "X"): fail(q, "group includes a 0 cell")
                covered.add((r, c))
            # the group's term must cover exactly its cells
            terms = parse_sop(g["term"], len(v["rowVars"]) + len(v["colVars"]))
            ms = {int(v["rowLabels"][r] + v["colLabels"][c], 2) for r, c in g["cells"]}
            n = len(v["rowVars"]) + len(v["colVars"])
            if ms != {m for m in range(2 ** n) if term_true(terms[0], m, n)}: fail(q, "group cells != its term")
        ones = {(r, c) for r in range(len(cells)) for c in range(len(cells[0])) if cells[r][c] == "1"}
        if not ones <= covered: fail(q, "walkthrough groups miss a 1")
    if v.get("kind") == "add":
        S = "".join(str(v["sum"][i]) for i in (3, 2, 1, 0))
        if f"S = {S}" not in w[-1]["answer"]: fail(q, "column sums != S")
    if q["type"].startswith("latch_vs_ff") and "".join(v["rows"][2][1:]) != w[-1]["answer"]: fail(q, "Q row != answer")
    if q["type"] == "shift_register" and "".join(v["rows"][-1][2:]) != w[-1]["answer"]: fail(q, "last register row != answer")
    if q["type"] == "counter" and v["rows"][-1][2] != w[-1]["answer"]: fail(q, "last counter row != answer")

check_slides()
for line in open("questions.jsonl"):
    q = json.loads(line)
    texts = opt_texts(q)
    if len(texts) != 4 or len(set(texts)) != 4: fail(q, "options not 4 distinct")
    if not 0 <= q["correct"] < 4: fail(q, "bad correct index")
    if any(not o["why"] for i, o in enumerate(q["options"]) if i != q["correct"]): fail(q, "wrong option lacks why")
    CHECKS[q["type"]](q); verify_walk(q); checked[q["type"]] += 1

print(f"\n{'type':20s} checked  failed")
for t in sorted(checked): print(f"{t:20s} {checked[t]:7d}  {fails[t]:6d}")
print("TOTAL", sum(checked.values()), "questions,", sum(fails.values()), "failures")
sys.exit(1 if fails else 0)
