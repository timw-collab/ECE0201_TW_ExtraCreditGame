/* ==========================================================================
   logic.js -- question generators for Bit's Logic Quest (ECE 0201).
   Pure functions only (no drawing), so the same code runs in the browser and
   in Node for verification (verify/). Every question is built from a seeded
   random generator, so a given seed always produces the same question.

   Text markup used in prompts/options: "~A" = A with an overbar (complement),
   matching the lecture notation (L5, L6). Everything else is plain text.

   Question object:
     { world, stage, type, prompt:[lines], visual:{...}|null,
       options:[{text, why}], correct, explain:[lines], cite, data:{...} }
     why     = shown when that wrong option is chosen (does not reveal the answer)
     explain = shown after the correct option is chosen
     data    = machine-readable facts, used only by the verification scripts
   ========================================================================== */
(function (root) {
  "use strict";

  // ---------- seeded random (mulberry32) ----------
  function makeRng(seed) {
    let a = seed >>> 0;
    const next = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return {
      next,
      int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), // inclusive
      pick: (arr) => arr[Math.floor(next() * arr.length)],
      bit: () => (next() < 0.5 ? 0 : 1),
      shuffle(arr) {
        const a2 = arr.slice();
        for (let i = a2.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          [a2[i], a2[j]] = [a2[j], a2[i]];
        }
        return a2;
      },
    };
  }

  const bits = (v, n) => v.toString(2).padStart(n, "0");
  const LETTERS = ["A", "B", "C", "D"];

  /** Shuffle 1 correct + 3 wrong options; return {options, correct}. */
  function assemble(rng, right, wrongs) {
    const all = [{ text: right.text, why: right.why || "", ok: true }]
      .concat(wrongs.map((w) => ({ text: w.text, why: w.why, ok: false })));
    const texts = new Set(all.map((o) => o.text));
    if (texts.size !== 4) throw new Error("duplicate options: " + all.map((o) => o.text));
    const order = rng.shuffle(all);
    return {
      options: order.map((o) => ({ text: o.text, why: o.why })),
      correct: order.findIndex((o) => o.ok),
    };
  }

  /** Keep the first 3 candidates whose text differs from the answer and each other. */
  function firstDistinct(answerText, candidates) {
    const seen = new Set([answerText]);
    const out = [];
    for (const c of candidates) {
      if (c && !seen.has(c.text)) {
        seen.add(c.text);
        out.push(c);
      }
      if (out.length === 3) break;
    }
    return out.length === 3 ? out : null;
  }

  /** Retry a generator until it produces a valid question (rare rejections). */
  function retry(fn, rng, tries = 200) {
    for (let i = 0; i < tries; i++) {
      const q = fn(rng);
      if (q) return q;
    }
    throw new Error("generator failed repeatedly");
  }

  /* ========================================================================
     WORLD 1 -- K-Map Grove   (L5 cost, L6 K-maps, L7 don't cares)
     ======================================================================== */
  // An implicant is a pattern string over {0,1,-}, one char per variable,
  // variable order A,B,C(,D) with A as the MSB of the minterm index.

  function covers(pat, m, n) {
    for (let i = 0; i < n; i++) {
      const b = (m >> (n - 1 - i)) & 1;
      if (pat[i] !== "-" && +pat[i] !== b) return false;
    }
    return true;
  }
  const mintermsOf = (pat, n) => [...Array(1 << n).keys()].filter((m) => covers(pat, m, n));

  function allPatterns(n) {
    let out = [""];
    for (let i = 0; i < n; i++) out = out.flatMap((p) => [p + "0", p + "1", p + "-"]);
    return out;
  }

  /** Prime implicants of f given ones and don't cares (Sets of minterm numbers). */
  function primeImplicants(ones, dcs, n) {
    const ok = (m) => ones.has(m) || dcs.has(m);
    const imps = allPatterns(n).filter((p) => mintermsOf(p, n).every(ok));
    const impSet = new Set(imps);
    return imps.filter((p) => {
      if (!mintermsOf(p, n).some((m) => ones.has(m))) return false; // only don't cares: useless
      for (let i = 0; i < n; i++) {
        if (p[i] !== "-" && impSet.has(p.slice(0, i) + "-" + p.slice(i + 1))) return false;
      }
      return true;
    });
  }

  /** Course cost (L5 slide 19, L6 slide 24): gates + gate inputs.
      NOT gate per complemented variable used (1 + 1), AND per product term with
      >= 2 literals (1 + literals), OR if >= 2 terms (1 + terms). */
  function sopCost(terms, n) {
    const nots = new Set();
    let cost = 0;
    for (const t of terms) {
      let lits = 0;
      for (let i = 0; i < n; i++) {
        if (t[i] === "-") continue;
        lits++;
        if (t[i] === "0") nots.add(i);
      }
      if (lits >= 2) cost += 1 + lits;
    }
    cost += 2 * nots.size;
    if (terms.length >= 2) cost += 1 + terms.length;
    return cost;
  }

  function costParts(terms, n) {
    const nots = new Set();
    let ands = 0, andIn = 0;
    for (const t of terms) {
      let lits = 0;
      for (let i = 0; i < n; i++) {
        if (t[i] === "-") continue;
        lits++;
        if (t[i] === "0") nots.add(i);
      }
      if (lits >= 2) { ands++; andIn += lits; }
    }
    const ors = terms.length >= 2 ? 1 : 0;
    const orIn = ors ? terms.length : 0;
    return { nots: nots.size, ands, andIn, ors, orIn,
             gates: nots.size + ands + ors, inputs: nots.size + andIn + orIn };
  }

  function sortTerms(terms) {
    const key = (t) => t.replace(/-/g, "2"); // stable, deterministic order
    return terms.slice().sort((a, b) => (key(a) < key(b) ? 1 : -1));
  }

  function termText(t, names) {
    let s = "";
    for (let i = 0; i < t.length; i++) {
      if (t[i] === "1") s += names[i];
      else if (t[i] === "0") s += "~" + names[i];
    }
    return s || "1";
  }
  const sopText = (terms, names) => sortTerms(terms).map((t) => termText(t, names)).join(" + ");

  /** All minimum-cost covers (lists of prime implicants) of the 1s. */
  function minimalCovers(ones, dcs, n) {
    const primes = primeImplicants(ones, dcs, n);
    const oneList = [...ones];
    const coverMask = primes.map((p) => {
      let mask = 0;
      oneList.forEach((m, k) => { if (covers(p, m, n)) mask |= 1 << k; });
      return mask;
    });
    const full = (1 << oneList.length) - 1;
    let best = Infinity, bestCovers = [];
    for (let s = 1; s < 1 << primes.length; s++) {
      let mask = 0;
      const chosen = [];
      for (let i = 0; i < primes.length; i++) {
        if (s & (1 << i)) { mask |= coverMask[i]; chosen.push(primes[i]); }
      }
      if (mask !== full) continue;
      const c = sopCost(chosen, n);
      if (c < best) { best = c; bestCovers = [chosen]; }
      else if (c === best) bestCovers.push(chosen);
    }
    return { primes, best, covers: bestCovers };
  }

  /** Classify a candidate cover vs the function: wrong function, or same + cost. */
  function judgeCover(terms, ones, dcs, n, best) {
    for (let m = 0; m < 1 << n; m++) {
      if (dcs.has(m)) continue;
      const on = terms.some((t) => covers(t, m, n));
      const at = `m${m} (${"ABCD".slice(0, n)} = ${bits(m, n)})`;
      if (on && !ones.has(m)) return { equiv: false, why: `It includes ${at}, but f = 0 there.` };
      if (!on && ones.has(m)) return { equiv: false, why: `It leaves ${at} uncovered, but f = 1 there.` };
    }
    const c = sopCost(terms, n);
    if (c > best) {
      return { equiv: true, cost: c,
        why: `Same function, but it costs ${c}. A cheaper cover exists: make each group as large as possible and drop groups you don't need.` };
    }
    return { equiv: true, cost: c, minimal: true };
  }

  function kmapVisual(n, ones, dcs) {
    const cell = (m) => (ones.has(m) ? "1" : dcs.has(m) ? "X" : "0");
    const gray = [0, 1, 3, 2];
    if (n === 3) {
      return { kind: "kmap", rowVars: "A", colVars: "BC", rowLabels: ["0", "1"],
        colLabels: ["00", "01", "11", "10"],
        cells: [0, 1].map((a) => gray.map((bc) => cell((a << 2) | bc))) };
    }
    return { kind: "kmap", rowVars: "AB", colVars: "CD",
      rowLabels: ["00", "01", "11", "10"], colLabels: ["00", "01", "11", "10"],
      cells: gray.map((ab) => gray.map((cd) => cell((ab << 2) | cd))) };
  }

  function sigma(ones, dcs) {
    const s = `f = Σm(${[...ones].sort((a, b) => a - b).join(",")})`;
    return dcs.size ? `${s} + Σd(${[...dcs].sort((a, b) => a - b).join(",")})` : s;
  }

  /** Build random ones/dcs for a K-map question; null if uninteresting. */
  function randomFunction(rng, n, nOnes, nDc) {
    const all = rng.shuffle([...Array(1 << n).keys()]);
    const ones = new Set(all.slice(0, nOnes));
    const dcs = new Set(all.slice(nOnes, nOnes + nDc));
    return { ones, dcs };
  }

  /** "Pick the minimal SOP" question. */
  function kmapMinimalSop(rng, n, withDc, stage) {
    const names = n === 3 ? ["A", "B", "C"] : ["A", "B", "C", "D"];
    const nOnes = n === 3 ? rng.int(3, 5) : rng.int(5, 8);
    const nDc = withDc ? rng.int(2, 3) : 0;
    const { ones, dcs } = randomFunction(rng, n, nOnes, nDc);
    const mc = minimalCovers(ones, dcs, n);
    const answer = sortTerms(mc.covers[0]);
    if (answer.length < 2) return null;                       // keep it a real grouping task
    if (withDc && minimalCovers(ones, new Set(), n).best === mc.best) return null; // X must matter

    const cands = [];
    const add = (terms) => {
      if (!terms.length) return;
      const j = judgeCover(terms, ones, dcs, n, mc.best);
      if (j.minimal) return; // another minimum cover: not a valid distractor
      cands.push({ text: sopText(terms, names), why: j.why, terms: sortTerms(terms) });
    };
    // (1) drop a group  (2) shrink a group  (3) flip one literal
    // (4) add a redundant prime  (5) ignore the don't cares
    answer.forEach((_, i) => add(answer.filter((__, k) => k !== i)));
    answer.forEach((t, i) => {
      const dashes = [...t].map((c, k) => (c === "-" ? k : -1)).filter((k) => k >= 0);
      if (dashes.length) {
        const k = rng.pick(dashes);
        const shrunk = t.slice(0, k) + rng.pick(["0", "1"]) + t.slice(k + 1);
        add(answer.map((u, j) => (j === i ? shrunk : u)));
      }
      const fixed = [...t].map((c, k) => (c !== "-" ? k : -1)).filter((k) => k >= 0);
      const k = rng.pick(fixed);
      const flipped = t.slice(0, k) + (t[k] === "0" ? "1" : "0") + t.slice(k + 1);
      add(answer.map((u, j) => (j === i ? flipped : u)));
    });
    mc.primes.filter((p) => !answer.includes(p)).forEach((p) => add(answer.concat([p])));
    if (withDc) {
      const noDc = minimalCovers(ones, new Set(), n);
      const t = noDc.covers[0];
      const j = judgeCover(t, ones, dcs, n, mc.best);
      if (!j.minimal) cands.push({ text: sopText(t, names), terms: sortTerms(t),
        why: `Same function, but it costs ${j.cost}: it treats every X as 0. An X can be used as a 1 to make a group larger (L7 slide 33).` });
    }
    const wrongs = firstDistinct(sopText(answer, names), rng.shuffle(cands));
    if (!wrongs) return null;
    const p = costParts(answer, n);
    const asm = assemble(rng, { text: sopText(answer, names) }, wrongs);
    return {
      world: 1, stage, type: withDc ? "kmap_sop_dc" : "kmap_sop",
      prompt: [sigma(ones, dcs), withDc ? "Which is the minimal SOP? (X = don't care)" : "Which is the minimal SOP?"],
      visual: kmapVisual(n, ones, dcs),
      ...asm,
      explain: [
        `Minimal SOP: f = ${sopText(answer, names)}`,
        `Each group is a prime implicant (the largest possible group of 2ⁿ adjacent 1s${withDc ? " and Xs" : ""}), and no group can be removed.`,
        `Cost = ${p.gates} gates + ${p.inputs} inputs = ${mc.best}.`,
      ],
      cite: withDc ? "L7 slides 33–36; L6 slides 19–21" : n === 3 ? "L6 slides 7, 12–19" : "L6 slides 9, 19–21",
      data: { n, ones: [...ones], dcs: [...dcs], answerTerms: answer, best: mc.best,
              optionTerms: asm.options.map((o) => (o.text === sopText(answer, names) ? answer :
                cands.find((c) => c.text === o.text).terms)) },
    };
  }

  /** "What is the cost of the minimal SOP?" question (L5 cost convention). */
  function kmapCost(rng, stage) {
    const n = 4, names = ["A", "B", "C", "D"];
    const { ones, dcs } = randomFunction(rng, n, rng.int(5, 8), 0);
    const mc = minimalCovers(ones, dcs, n);
    const answer = sortTerms(mc.covers[0]);
    if (answer.length < 2) return null;
    const p = costParts(answer, n);
    if (p.nots === 0) return null; // need the "forgot the inverters" trap to exist
    const right = mc.best;
    const cands = [
      { text: String(right - 2 * p.nots), why: "That leaves out the NOT gates. Each complemented variable needs an inverter: 1 gate + 1 input (L5 slide 19)." },
      { text: String(p.gates), why: "That counts gates only. Cost = number of gates + number of gate inputs (L5 slide 19)." },
      { text: String(p.inputs), why: "That counts gate inputs only. Cost = number of gates + number of gate inputs (L5 slide 19)." },
      { text: String(right + 1 + answer.length), why: "Too high: that adds an extra gate. One OR gate combines all the product terms." },
      { text: String(right + 2), why: "Too high. Recount: each complemented variable needs one NOT gate, even when it appears in several terms." },
    ].filter((c) => +c.text > 0 && +c.text !== right);
    const wrongs = firstDistinct(String(right), cands);
    if (!wrongs) return null;
    const asm = assemble(rng, { text: String(right) }, wrongs);
    return {
      world: 1, stage, type: "kmap_cost",
      prompt: [sigma(ones, dcs), "What is the cost of the minimal SOP?", "(cost = gates + gate inputs)"],
      visual: kmapVisual(n, ones, dcs),
      ...asm,
      explain: [
        `Minimal SOP: f = ${sopText(answer, names)}`,
        `${p.nots} NOT (${p.nots} inputs) + ${p.ands} AND (${p.andIn} inputs) + ${p.ors} OR (${p.orIn} inputs)`,
        `Cost = ${p.gates} gates + ${p.inputs} inputs = ${right}.`,
      ],
      cite: "L5 slides 19–21; L6 slide 24",
      data: { n, ones: [...ones], dcs: [], answer: right },
    };
  }

  /* ========================================================================
     WORLD 2 -- Carry Canyon   (L15 adders, L16 signed-2's-complement)
     ======================================================================== */
  function fullAdderQ(rng, stage) {
    const cin = rng.bit(), x = rng.bit(), y = rng.bit();
    const s = cin ^ x ^ y, cout = (x & y) | (cin & x) | (cin & y);
    const ones = cin + x + y;
    const txt = (c, s2) => `cout = ${c}, s = ${s2}`;
    const why = (c, s2) => {
      const parts = [];
      if (s2 !== s) parts.push(`s = cin ⊕ x ⊕ y is 1 only when an odd number of inputs are 1 (here ${ones} are 1)`);
      if (c !== cout) parts.push(`cout = xy + cin x + cin y is 1 when at least two inputs are 1 (here ${ones} are 1)`);
      return parts.join("; ") + ".";
    };
    const wrongs = [[0, 0], [0, 1], [1, 0], [1, 1]].filter(([c, s2]) => !(c === cout && s2 === s))
      .map(([c, s2]) => ({ text: txt(c, s2), why: why(c, s2) }));
    const asm = assemble(rng, { text: txt(cout, s) }, wrongs);
    return {
      world: 2, stage, type: "full_adder",
      prompt: [`A full adder gets cin = ${cin}, x = ${x}, y = ${y}.`, "What are cout and s?"],
      visual: null, ...asm,
      explain: [`${cin} + ${x} + ${y} = ${ones} = ${bits(ones, 2)} in binary: cout = ${cout}, s = ${s}.`,
                "s = cin ⊕ x ⊕ y,  cout = xy + cin x + cin y"],
      cite: "L15 slides 9–10",
      data: { cin, x, y, s, cout },
    };
  }

  function rcaQ(rng, stage) {
    const A = rng.int(0, 15), B = rng.int(0, 15), CIN = rng.bit();
    const total = A + B + CIN, S = total & 15, COUT = total >> 4;
    const txt = (s, c) => `S = ${bits(s, 4)}, COUT = ${c}`;
    const noCarry = (A ^ B ^ (CIN ? 1 : 0)) & 15; // carries C0-C2 dropped
    const cands = [
      { text: txt(noCarry, 0), why: "That adds each column but drops the carries C0–C2: every carry-out must feed the next stage's carry-in (L15 slide 22)." },
      { text: txt((A + B) & 15, (A + B) >> 4), why: `That ignores CIN = ${CIN}. The first full adder adds A0 + B0 + CIN.` },
      { text: txt(S, 1 - COUT), why: `Check COUT: ${A} + ${B} + ${CIN} = ${total}, which ${total > 15 ? "does" : "does not"} exceed 15, the largest 4-bit value.` },
      { text: txt((S + 1) & 15, COUT), why: "Off by one: recheck the first column, A0 + B0 + CIN." },
      { text: txt((S ^ 2) & 15, COUT), why: "Recheck bit 1: S1 = A1 ⊕ B1 ⊕ C0." },
    ].filter((c) => c.text !== txt(S, COUT));
    const wrongs = firstDistinct(txt(S, COUT), cands);
    if (!wrongs) return null;
    const asm = assemble(rng, { text: txt(S, COUT) }, wrongs);
    return {
      world: 2, stage, type: "rca",
      prompt: ["4-bit ripple-carry adder:", `A[3..0] = ${bits(A, 4)}, B[3..0] = ${bits(B, 4)}, CIN = ${CIN}`, "What are S[3..0] and COUT?"],
      visual: null, ...asm,
      explain: [`${A} + ${B} + ${CIN} = ${total} = ${bits(total, 5)}: COUT = ${COUT}, S = ${bits(S, 4)}.`,
                "Each stage's carry-out feeds the next stage's carry-in."],
      cite: "L15 slides 8, 22–23",
      data: { A, B, CIN, S, COUT },
    };
  }

  const toSigned = (v, n) => (v & (1 << (n - 1)) ? v - (1 << n) : v);
  const toBits2 = (d, n) => bits(((d % (1 << n)) + (1 << n)) % (1 << n), n);

  function signedToDecimalQ(rng, stage) {
    const n = rng.pick([4, 8]);
    const neg = rng.next() < 0.75;
    const v = neg ? rng.int(1 << (n - 1), (1 << n) - 1) : rng.int(1, (1 << (n - 1)) - 1);
    const d = toSigned(v, n);
    const fmt = (x) => (x > 0 ? `+${x}` : String(x));
    const inv = ~v & ((1 << n) - 1);
    const cands = neg ? [
      { text: fmt(v), why: "That reads it as unsigned. In signed-2's-complement an MSB of 1 means the number is negative." },
      { text: fmt(-inv), why: "That only complements the bits. Step 3a: complement all bits, then add 1 to the LSB." },
      { text: fmt(-(v & ((1 << (n - 1)) - 1))), why: "That reads it as sign-magnitude. Signed-2's-complement needs complement-and-add-1." },
      { text: fmt(-(inv + 2)), why: "Off by one: complement all bits, add exactly 1, then negate." },
    ] : [
      { text: fmt(-v), why: "The MSB is 0, so the number is positive: use the regular binary-to-decimal method." },
      { text: fmt(v + 1), why: "No +1 here: with MSB = 0 just convert the binary directly." },
      { text: fmt(-(((~v) & ((1 << n) - 1)) + 1)), why: "The MSB is 0, so there is nothing to complement." },
      { text: fmt(v - 1), why: "Recheck the place values: convert the binary directly." },
    ];
    const wrongs = firstDistinct(fmt(d), cands.filter((c) => c.text !== fmt(d)));
    if (!wrongs) return null;
    const asm = assemble(rng, { text: fmt(d) }, wrongs);
    return {
      world: 2, stage, type: "signed_to_dec",
      prompt: [`${n}-bit signed-2's-complement: ${bits(v, n)}`, "What is its decimal value?"],
      visual: null, ...asm,
      explain: neg
        ? [`MSB = 1, so it's negative. Complement: ${bits(inv, n)}, add 1: ${bits(inv + 1, n)} = ${inv + 1}.`, `Value = ${fmt(d)}.`]
        : ["MSB = 0, so it's positive: regular binary.", `Value = ${fmt(d)}.`],
      cite: "L16 slides 24–25",
      data: { n, v, d },
    };
  }

  function rangeQ(rng, stage) {
    const n = rng.pick([3, 5, 6, 8]);
    const h = 1 << (n - 1);
    const t = (lo, hi) => `${lo} to +${hi}`;
    const right = t(-h, h - 1);
    const wrongs = [
      { text: t(-(h - 1), h - 1), why: "That range is symmetric, but 0 has only one code, so there's one extra negative value: −2^(n−1)." },
      { text: `0 to +${2 * h - 1}`, why: "That's the unsigned range. Signed-2's-complement splits the 2^n codes between negatives and non-negatives." },
      { text: t(-h, h), why: `+${h} would need ${n + 1} bits. The largest positive value is 2^(n−1) − 1.` },
    ];
    const asm = assemble(rng, { text: right }, wrongs);
    return {
      world: 2, stage, type: "range",
      prompt: [`What range can ${n}-bit signed-2's-complement represent?`],
      visual: null, ...asm,
      explain: [`n-bit range: −2^(n−1) to 2^(n−1) − 1, which is ${right} for n = ${n}.`, `That's 2^${n} = ${2 * h} values.`],
      cite: "L16 slide 27",
      data: { n, lo: -h, hi: h - 1 },
    };
  }

  function overflowQ(rng, stage) {
    // half the time force same-sign operands so overflow is common
    let a, b;
    if (rng.next() < 0.5) {
      const neg = rng.bit();
      a = neg ? rng.int(-8, -1) : rng.int(0, 7);
      b = neg ? rng.int(-8, -1) : rng.int(0, 7);
    } else {
      a = rng.int(-8, 7); b = rng.int(-8, 7);
    }
    const A = (a + 16) % 16, B = (b + 16) % 16;
    const S = (A + B) & 15, cout = (A + B) >> 4;
    const sum = a + b;
    const V = sum < -8 || sum > 7 ? 1 : 0;
    const label = (s, v) => `S = ${bits(s, 4)}, ${v ? "overflow" : "no overflow"}`;
    const altS = (S ^ 8) & 15; // MSB flipped: the "sign looks right" trap
    const whyV = V
      ? `${a} + ${b} = ${sum} is outside the 4-bit range [−8, +7]. Overflow is only possible when both operands have the same sign, and the result then has the opposite sign.`
      : `${a} + ${b} = ${sum} fits in [−8, +7], so there's no overflow${cout ? ", even though there's a carry-out: carry-out ≠ overflow" : ""}.`;
    const wrongs = [
      { text: label(S, 1 - V), why: whyV },
      { text: label(altS, V), why: "Recheck the sum bits: we keep only the lower 4 bits of the addition." },
      { text: label(altS, 1 - V), why: "Recheck the sum bits: we keep only the lower 4 bits of the addition." },
    ];
    const asm = assemble(rng, { text: label(S, V) }, wrongs);
    return {
      world: 2, stage, type: "overflow",
      prompt: ["4-bit signed-2's-complement addition:", `${bits(A, 4)} + ${bits(B, 4)}`, "What is S[3..0], and does it overflow?"],
      visual: null, ...asm,
      explain: [`${bits(A, 4)} + ${bits(B, 4)} is ${a} + ${b}: the 4-bit result is ${bits(S, 4)}${cout ? " (carry-out dropped)" : ""}.`,
                V ? `${sum} is outside [−8, +7]: overflow. The result ${bits(S, 4)} has the opposite sign of both operands.`
                  : `${sum} fits in [−8, +7]: no overflow.${cout ? " The carry-out alone is not overflow." : ""}`],
      cite: "L16 slides 27–28",
      data: { a, b, S, V, cout },
    };
  }

  /* ========================================================================
     WORLD 3 -- Clockwork Keep   (L17 latch vs FF, L18 T/JK, L19 registers)
     ======================================================================== */
  const seqText = (arr) => arr.join(", ");

  function ffCharQ(rng, stage) {
    const type = rng.pick(["T", "JK"]);
    const q0 = rng.bit();
    const ins = [0, 1, 2].map(() => (type === "T" ? [rng.bit()] : [rng.bit(), rng.bit()]));
    if (type === "JK" && !ins.some(([j, k]) => j && k)) ins[rng.int(0, 2)] = [1, 1]; // include toggle
    const run = (rule) => { let q = q0; return ins.map((i) => (q = rule(i, q))); };
    const T = ([t], q) => t ^ q;
    const JK = ([j, k], q) => (j & (1 - q)) | ((1 - k) & q); // Q(t+1) = J~Q + ~K Q
    const right = run(type === "T" ? T : JK);
    const cands = type === "T" ? [
      { text: seqText(run(([t]) => t)), why: "That copies T into Q like a D FF. For a T FF, T = 1 toggles and T = 0 holds: Q(t+1) = T ⊕ Q." },
      { text: seqText(run(([t], q) => (t ? q : 1 - q))), why: "That's backwards: T = 1 toggles, T = 0 holds." },
      { text: seqText(run((_, q) => 1 - q)), why: "Only T = 1 toggles. With T = 0, Q holds its value." },
      { text: seqText(right.map((v) => 1 - v)), why: `Start from Q(t) = ${q0}, then apply Q(t+1) = T ⊕ Q at each edge.` },
    ] : [
      { text: seqText(run(([j, k], q) => (j && k ? q : JK([j, k], q)))), why: "JK = 11 toggles; it doesn't hold (L18 slide 15)." },
      { text: seqText(run(([j, k], q) => JK([k, j], q))), why: "J and K are swapped: J = 1 sets Q to 1, and K = 1 resets Q to 0." },
      { text: seqText(run(([j, k], q) => (j && k ? 0 : JK([j, k], q)))), why: "JK = 11 toggles Q; it doesn't force 0." },
      { text: seqText(run(([j], q) => j)), why: "That copies J into Q. JK = 00 holds, 01 resets, 10 sets, 11 toggles." },
    ];
    const wrongs = firstDistinct(seqText(right), cands);
    if (!wrongs) return null;
    const asm = assemble(rng, { text: seqText(right) }, wrongs);
    const head = type === "T" ? ["edge", "T"] : ["edge", "J", "K"];
    return {
      world: 3, stage, type: "ff_char_" + type,
      prompt: [`A ${type} flip-flop starts with Q = ${q0}.`, "What is Q after each rising edge?"],
      visual: { kind: "table", head, rows: ins.map((i, k) => [String(k + 1)].concat(i.map(String))) },
      ...asm,
      explain: [type === "T" ? "Q(t+1) = T ⊕ Q: T = 1 toggles, T = 0 holds." : "Q(t+1) = J~Q + ~KQ: 00 hold, 01 reset, 10 set, 11 toggle.",
                `Q after edges 1–3: ${seqText(right)}`],
      cite: "L18 slide 15",
      data: { type, q0, ins, right },
    };
  }

  function latchVsFfQ(rng, stage) {
    const steps = 6;
    const clk = [0], d = [rng.bit()];
    for (let i = 1; i < steps; i++) {
      clk.push(rng.bit());
      // D never changes at the same moment the clock rises (no setup/hold ambiguity)
      d.push(clk[i] === 1 && clk[i - 1] === 0 ? d[i - 1] : rng.bit());
    }
    if (!clk.some((c, i) => i && c && !clk[i - 1])) return null;  // need >= 1 rising edge
    const latch = [], ff = [], fall = [];
    let ql = 0, qf = 0, qn = 0;
    for (let i = 0; i < steps; i++) {
      if (clk[i]) ql = d[i];                               // transparent while CLK = 1
      if (i && clk[i] && !clk[i - 1]) qf = d[i];           // CLK 0 -> 1
      if (i && !clk[i] && clk[i - 1]) qn = d[i - 1];       // CLK 1 -> 0 (falling edge)
      latch.push(ql); ff.push(qf); fall.push(qn);
    }
    const device = rng.pick(["latch", "ff"]);
    const right = device === "latch" ? latch : ff;
    const other = device === "latch" ? ff : latch;
    const t = (a) => a.join("");
    if (t(latch) === t(ff)) return null; // the question must separate the two devices
    const cands = [
      { text: t(other), why: device === "latch"
          ? "That's an edge-triggered D FF. A gated D latch is level-sensitive: Q follows D the whole time CLK = 1."
          : "That's a gated D latch (it follows D while CLK = 1). A D FF only changes at the rising edge, CLK 0 → 1." },
      { text: t(d), why: "Q doesn't always follow D. When CLK = 0, Q holds its value." },
      { text: t(fall), why: "That updates on the falling edge (1 → 0). This device uses CLK = 1 (latch) or the rising edge (FF)." },
      { text: t(right.map((v) => 1 - v)), why: "Q starts at 0. Track it step by step." },
    ];
    const wrongs = firstDistinct(t(right), cands);
    if (!wrongs) return null;
    const asm = assemble(rng, { text: t(right) }, wrongs);
    return {
      world: 3, stage, type: "latch_vs_ff_" + device,
      prompt: [device === "latch" ? "Gated D latch, Q starts at 0." : "Rising-edge D flip-flop, Q starts at 0.",
               "What is Q during t1–t6? (read left to right)"],
      visual: { kind: "table", head: ["", "t1", "t2", "t3", "t4", "t5", "t6"],
                rows: [["CLK"].concat(clk.map(String)), ["D"].concat(d.map(String))] },
      ...asm,
      explain: [device === "latch" ? "Gated D latch: Q follows D while CLK = 1 and holds while CLK = 0."
                                   : "Rising-edge D FF: Q takes D only when CLK goes 0 → 1.",
                `Q = ${t(right)}`],
      cite: device === "latch" ? "L17 slides 46, 54" : "L17 slides 51–52",
      data: { device, clk, d, right },
    };
  }

  function shiftRegQ(rng, stage) {
    const start = [0, 0, 0, 0].map(() => rng.bit());
    const k = rng.int(2, 3);
    const ins = [...Array(k)].map(() => rng.bit());
    let q = start.slice();
    for (const b of ins) q = [b, q[0], q[1], q[2]];               // Q1 <= In, Q2 <= Q1, ...
    let wrongDir = start.slice();
    for (const b of ins) wrongDir = [wrongDir[1], wrongDir[2], wrongDir[3], b];
    let oneLess = start.slice();
    for (const b of ins.slice(0, -1)) oneLess = [b, oneLess[0], oneLess[1], oneLess[2]];
    let revIn = start.slice();
    for (const b of ins.slice().reverse()) revIn = [b, revIn[0], revIn[1], revIn[2]];
    const t = (a) => a.join("");
    const cands = [
      { text: t(wrongDir), why: "Wrong direction: on each rising edge Q1 <= In, Q2 <= Q1, Q3 <= Q2, Q4 <= Q3." },
      { text: t(oneLess), why: `Count the clock edges: there are ${k}, and each shifts once.` },
      { text: t(revIn), why: "The inputs arrive in order: the first In bit enters Q1 first and moves right on later edges." },
      { text: t(q.map((v, i) => (i === 3 ? 1 - v : v))), why: "Recheck Q4: it takes the old Q3 on the last edge." },
    ];
    const wrongs = firstDistinct(t(q), cands);
    if (!wrongs) return null;
    const asm = assemble(rng, { text: t(q) }, wrongs);
    return {
      world: 3, stage, type: "shift_register",
      prompt: [`4-bit shift register. Now Q1Q2Q3Q4 = ${t(start)}.`, `In over the next ${k} rising edges:`, "What is Q1Q2Q3Q4 afterward?"],
      visual: { kind: "table", head: ["edge"].concat(ins.map((_, i) => String(i + 1))), rows: [["In"].concat(ins.map(String))] },
      ...asm,
      explain: ["On each rising edge: Q1 <= In, Q2 <= Q1, Q3 <= Q2, Q4 <= Q3.", `Q1Q2Q3Q4 = ${t(q)}`],
      cite: "L19 slides 9–12",
      data: { start, ins, right: q },
    };
  }

  function counterQ(rng, stage) {
    const ps = rng.int(0, 7);
    const en = [rng.bit(), rng.bit(), rng.bit()];
    if (!en.some(Boolean)) en[rng.int(0, 2)] = 1;
    const count = en.reduce((a, b) => a + b, 0);
    const right = (ps + count) % 8;
    const t = (v) => bits(v, 3);
    const cands = [
      { text: t((ps + 3) % 8), why: "That counts on every edge. When En = 0, every Q holds (L19 slide 26)." },
      { text: t((ps - count + 8) % 8), why: "This is an up counter: 0 → 1 → 2 → … → 7 → 0." },
      { text: t(ps), why: "En = 1 on at least one edge, so the count must change." },
      { text: t((right + 1) % 8), why: `Count only the edges where En = 1: there are ${count}.` },
      { text: t((right + 7) % 8), why: `Count only the edges where En = 1: there are ${count}.` },
    ].filter((c) => c.text !== t(right));
    const wrongs = firstDistinct(t(right), cands);
    if (!wrongs) return null;
    const asm = assemble(rng, { text: t(right) }, wrongs);
    return {
      world: 3, stage, type: "counter",
      prompt: ["3-bit synchronous up counter (T FFs).", `Present state Q2Q1Q0 = ${t(ps)}.`, "What is Q2Q1Q0 after these 3 rising edges?"],
      visual: { kind: "table", head: ["edge", "1", "2", "3"], rows: [["En"].concat(en.map(String))] },
      ...asm,
      explain: [`En = 1 on ${count} edge${count > 1 ? "s" : ""}, so it counts up ${count}: ${ps} → ${right}.`, `Q2Q1Q0 = ${t(right)}`],
      cite: "L19 slides 25–27",
      data: { ps, en, right },
    };
  }

  /* ========================================================================
     WORLD 4 -- State Station   (L22 Moore/Mealy, L23 state minimization)
     ======================================================================== */
  const SNAMES = ["A", "B", "C", "D", "E"];

  function randomTable(rng, k) {
    // ns[s][w] = next state; every state reachable keeps tables interesting
    for (;;) {
      const ns = [...Array(k)].map(() => [rng.int(0, k - 1), rng.int(0, k - 1)]);
      const seen = new Set([0]), stack = [0];
      while (stack.length) { const s = stack.pop(); for (const t of ns[s]) if (!seen.has(t)) { seen.add(t); stack.push(t); } }
      if (seen.size === k) return ns;
    }
  }

  function stateSeqQ(rng, stage) {
    const k = rng.int(3, 4);
    const ns = randomTable(rng, k);
    const z = [...Array(k)].map(() => rng.bit());
    const w = [0, 0, 0, 0].map(() => rng.bit());
    const run = (pick) => { let s = 0; return w.map((b, i) => (s = ns[s][pick(b, i)])); };
    const right = run((b) => b);
    const swapAt = rng.int(0, 3);
    const t = (arr) => arr.map((s) => SNAMES[s]).join(" → ");
    const cands = [
      { text: t(run((b) => 1 - b)), why: "That reads the wrong column each time. Use the w = 0 column when w = 0." },
      { text: t(run((b, i) => (i === swapAt ? 1 - b : b))), why: `Recheck clock ${swapAt + 1}: use w = ${w[swapAt]} from the present state.` },
      { text: t([0].concat(right.slice(0, 3))), why: "That lists the present states. The question asks for the state after each clock edge." },
      { text: t(w.map((b) => ns[0][b])), why: "Each step starts from the state you just reached, not from A." },
    ];
    const wrongs = firstDistinct(t(right), cands);
    if (!wrongs) return null;
    const asm = assemble(rng, { text: t(right) }, wrongs);
    return {
      world: 4, stage, type: "state_seq",
      prompt: [`Moore FSM, starts in A (Reset). Inputs w = ${w.join(", ")}.`, "Which state is it in after each clock edge?"],
      visual: { kind: "table", head: ["PS", "NS w=0", "NS w=1", "z"],
                rows: ns.map((r, s) => [SNAMES[s], SNAMES[r[0]], SNAMES[r[1]], String(z[s])]) },
      ...asm,
      explain: ["From the present state, read the NS column for the current w.", `States: ${t(right)}`],
      cite: "L22 slides 15–19",
      data: { ns, w, right },
    };
  }

  function outputSeqQ(rng, stage) {
    const kind = rng.pick(["Moore", "Mealy"]);
    const k = rng.int(2, 3);
    const ns = randomTable(rng, k);
    const w = [0, 0, 0, 0].map(() => rng.bit());
    let zMoore = null, zMealy = null;
    if (kind === "Moore") zMoore = [...Array(k)].map(() => rng.bit());
    else zMealy = [...Array(k)].map(() => [rng.bit(), rng.bit()]);
    // cycle i: present state s, input w[i], output z, then the edge moves to ns[s][w[i]]
    const outs = (zOf) => { let s = 0; return w.map((b) => { const o = zOf(s, b); s = ns[s][b]; return o; }); };
    const right = kind === "Moore" ? outs((s) => zMoore[s]) : outs((s, b) => zMealy[s][b]);
    const t = (a) => a.join("");
    const cands = kind === "Moore" ? [
      { text: t(outs((s, b) => zMoore[ns[s][b]])), why: "That uses the output of the next state. A Moore output depends only on the present state (L22 slide 10)." },
      { text: t(right.map((v) => 1 - v)), why: "Recheck each z against the present state's z column." },
      { text: t(w), why: "z isn't a copy of w. A Moore output depends only on the present state." },
      { text: t(right.slice(1).concat([right[0]])), why: "The outputs are shifted by one cycle. Cycle 1 is spent in state A." },
    ] : [
      { text: t(outs((s, b) => zMealy[s][1 - b])), why: "That reads the wrong input column. A Mealy output depends on the present state AND the input (L22 slide 10)." },
      { text: t(outs((s) => zMealy[s][0])), why: "That ignores w. In a Mealy machine the input changes z within the same cycle." },
      { text: t(outs((s, b) => zMealy[ns[s][b]][b])), why: "That uses the next state's row. Use the present state's row with the current w." },
      { text: t(right.map((v) => 1 - v)), why: "Recheck each z: present state's row, current w column." },
    ];
    const wrongs = firstDistinct(t(right), cands);
    if (!wrongs) return null;
    const asm = assemble(rng, { text: t(right) }, wrongs);
    const visual = kind === "Moore"
      ? { kind: "table", head: ["PS", "NS w=0", "NS w=1", "z"], rows: ns.map((r, s) => [SNAMES[s], SNAMES[r[0]], SNAMES[r[1]], String(zMoore[s])]) }
      : { kind: "table", head: ["PS", "NS w=0", "NS w=1", "z w=0", "z w=1"], rows: ns.map((r, s) => [SNAMES[s], SNAMES[r[0]], SNAMES[r[1]], String(zMealy[s][0]), String(zMealy[s][1])]) };
    return {
      world: 4, stage, type: "output_" + kind,
      prompt: [`${kind} FSM, starts in A. Inputs w = ${w.join(", ")} (one per clock cycle).`,
               "What is z during cycles 1–4? (before each clock edge)"],
      visual, ...asm,
      explain: [kind === "Moore" ? "Moore: z depends only on the present state." : "Mealy: z depends on the present state and the current input w.",
                `z = ${t(right)}`],
      cite: "L22 slides 10, 19, 36",
      data: { kind, ns, w, zMoore, zMealy, right },
    };
  }

  /** Partition refinement: list of equivalence classes (arrays of state indices). */
  function equivalenceClasses(ns, z) {
    const k = ns.length;
    let cls = [...Array(k)].map((_, s) => z[s].join(""));
    for (;;) {
      const sig = [...Array(k)].map((_, s) => cls[s] + "|" + cls[ns[s][0]] + "|" + cls[ns[s][1]]);
      const ids = {};
      const next = sig.map((g) => (ids[g] ??= Object.keys(ids).length).toString());
      if (new Set(next).size === new Set(cls).size) break;
      cls = next;
    }
    const groups = {};
    cls.forEach((c, s) => (groups[c] ??= []).push(s));
    return Object.values(groups);
  }

  function minimizeQ(rng, stage) {
    const k = 5;
    const ns = randomTable(rng, k);
    const z = [...Array(k)].map(() => [rng.bit(), rng.bit()]);
    // make two random states share an identical row
    const [p, q] = rng.shuffle([1, 2, 3, 4]).slice(0, 2).sort();
    ns[q] = ns[p].slice();
    z[q] = z[p].slice();
    const classes = equivalenceClasses(ns, z);
    const big = classes.filter((c) => c.length > 1);
    if (big.length !== 1 || big[0].length !== 2) return null;     // exactly one equivalent pair
    const pairs = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) pairs.push([i, j]);
    const sameOut = pairs.filter(([i, j]) => !(i === p && j === q) && z[i].join() === z[j].join());
    if (sameOut.length < 2) return null; // need look-alike distractors
    const pt = ([i, j]) => `${SNAMES[i]} and ${SNAMES[j]}`;
    const cands = rng.shuffle(sameOut).map(([i, j]) => {
      const x = ns[i][0] !== ns[j][0] ? 0 : 1;
      return { text: pt([i, j]), why: `Their outputs match, but with x = ${x} they go to ${SNAMES[ns[i][x]]} vs ${SNAMES[ns[j][x]]}, which are not equivalent.` };
    }).concat(rng.shuffle(pairs.filter(([i, j]) => z[i].join() !== z[j].join())).map(([i, j]) => (
      { text: pt([i, j]), why: "Their outputs differ, so they can't be equivalent." })));
    const wrongs = firstDistinct(pt([p, q]), cands);
    if (!wrongs) return null;
    const asm = assemble(rng, { text: pt([p, q]) }, wrongs);
    return {
      world: 4, stage, type: "minimize",
      prompt: ["Mealy state table, input x, output z.", "Which two states are equivalent?"],
      visual: { kind: "table", head: ["PS", "NS x=0", "NS x=1", "z x=0", "z x=1"],
                rows: ns.map((r, s) => [SNAMES[s], SNAMES[r[0]], SNAMES[r[1]], String(z[s][0]), String(z[s][1])]) },
      ...asm,
      explain: [`${pt([p, q])}: their rows are identical (same next states and same outputs), so they can be merged.`,
                "Merging them removes one state from the table."],
      cite: "L23 slides 25, 35–39",
      data: { ns, z, pair: [p, q] },
    };
  }

  /* ========================================================================
     WALKTHROUGHS -- an animated, step-by-step solution for every question,
     shown after a wrong answer. Each step = { text, vis } where vis is a full
     picture of that moment (the game animates whatever is new in it).
     The last step always states the correct option (checked by the verifier).
     ======================================================================== */
  const GRAYI = [0, 1, 3, 2];
  const kcell = (m, n) => (n === 3 ? [m >> 2, GRAYI.indexOf(m & 3)] : [GRAYI.indexOf(m >> 2), GRAYI.indexOf(m & 3)]);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const plural = (k, w) => `${k} ${w}${k === 1 ? "" : "s"}`;

  function walkKmapGroups(q, terms, ones, dcs, n) {
    const names = "ABCD".slice(0, n).split("");
    const base = kmapVisual(n, ones, dcs);
    const primes = primeImplicants(ones, dcs, n);
    const steps = [];
    base.groups = [];
    steps.push({ text: `Each cell is one minterm. Circle the 1s${dcs.size ? " (an X may be used as a 1 if it helps)" : ""} in the largest rectangles of 1, 2, 4, or 8 cells you can. Edges wrap around.`, vis: clone(base) });
    const order = terms.slice().sort((a, b) => b.split("-").length - a.split("-").length);
    const vis = clone(base);
    order.forEach((t, k) => {
      const ms = mintermsOf(t, n);
      const cells = ms.map((m) => kcell(m, n));
      const rs = new Set(cells.map((c) => c[0])), cs = new Set(cells.map((c) => c[1]));
      const rowsN = n === 3 ? 2 : 4;
      const wrap = (cs.has(0) && cs.has(3) && cs.size < 4) || (rowsN === 4 && rs.has(0) && rs.has(3) && rs.size < 4);
      const fixed = [];
      for (let i = 0; i < n; i++) if (t[i] !== "-") fixed.push(`${names[i]} = ${t[i]}`);
      const only = ms.filter((m) => ones.has(m) && primes.filter((p) => covers(p, m, n)).length === 1);
      const usedX = ms.filter((m) => dcs.has(m));
      vis.groups.push({ cells, label: String(k + 1), term: termText(t, names) });
      steps.push({
        text: `Group ${k + 1}: ${plural(ms.length, "cell")}${wrap ? ", wrapping around the edge" : ""}. ${fixed.length > 2 ? fixed.slice(0, -1).join(", ") + ", and " + fixed[fixed.length - 1] : fixed.join(" and ")} ${fixed.length === 1 ? "stays" : "stay"} the same, so the term is ${termText(t, names)}.`
          + (only.length ? ` It's essential: no other group covers m${only[0]}.` : "")
          + (usedX.length ? ` It uses the X at m${usedX.join(", m")} as a 1.` : ""),
        vis: clone(vis), fresh: k,
      });
    });
    return { steps, vis, names };
  }

  function walkKmap(q) {
    const d = q.data, n = d.n, ones = new Set(d.ones), dcs = new Set(d.dcs);
    const terms = q.type === "kmap_cost" ? sortTerms(minimalCovers(ones, dcs, n).covers[0]) : d.answerTerms;
    const { steps, vis, names } = walkKmapGroups(q, terms, ones, dcs, n);
    const sop = sopText(terms, names);
    if (q.type !== "kmap_cost") {
      steps.push({ text: `OR the groups together: f = ${sop}. Every 1 is covered and no group can be dropped, so this is the minimal SOP.`, vis: clone(vis), answer: sop });
      return steps;
    }
    const p = costParts(terms, n);
    const negs = names.filter((_, i) => terms.some((t) => t[i] === "0"));
    steps.push({ text: `Now the cost (gates + gate inputs). f = ${sop}.`, vis: clone(vis) });
    steps.push({ text: `NOT gates: one per complemented variable (${negs.map((v) => "~" + v).join(", ")}): ${plural(p.nots, "gate")} + ${plural(p.nots, "input")} = ${2 * p.nots}.`, vis: clone(vis) });
    steps.push({ text: `AND gates: one per product term with 2 or more literals: ${plural(p.ands, "gate")} + ${plural(p.andIn, "input")} = ${p.ands + p.andIn}.`, vis: clone(vis) });
    if (p.ors) steps.push({ text: `OR gate: one gate combines the ${terms.length} terms: 1 gate + ${plural(p.orIn, "input")} = ${1 + p.orIn}.`, vis: clone(vis) });
    steps.push({ text: `Total cost = ${2 * p.nots} + ${p.ands + p.andIn}${p.ors ? ` + ${1 + p.orIn}` : ""} = ${d.answer}.`, vis: clone(vis), answer: String(d.answer) });
    return steps;
  }

  function addVis(a, b, labels) {
    return { kind: "add", a, b, carry: [null, null, null, null, null], sum: [null, null, null, null], col: -1, labels };
  }
  function walkColumns(steps, v, A, B, cin, signedNote) {
    v.carry[0] = cin;
    for (let i = 0; i < 4; i++) {
      const ai = (A >> i) & 1, bi = (B >> i) & 1, c = v.carry[i], t = ai + bi + c;
      v.sum[i] = t & 1; v.carry[i + 1] = t >> 1; v.col = i;
      steps.push({ text: `Column ${i}: ${ai} + ${bi} + carry ${c} = ${t}, so S${i} = ${t & 1} and the carry out is ${t >> 1}${i === 3 ? (signedNote ? " (the carry-out)" : " = COUT") : ""}.`, vis: clone(v) });
    }
    v.col = -1;
  }

  function walkFullAdder(q) {
    const d = q.data, k = d.cin + d.x + d.y;
    const vis = { kind: "table", head: ["cin", "x", "y", "cout", "s"], rows: [[String(d.cin), String(d.x), String(d.y), "", ""]], hlCells: [] };
    const steps = [{ text: `Count how many inputs are 1: cin + x + y = ${d.cin} + ${d.x} + ${d.y} = ${k}.`, vis: clone(vis) }];
    vis.rows[0][4] = String(d.s); vis.hlCells = [[0, 4]];
    steps.push({ text: `s = cin ⊕ x ⊕ y is 1 when an odd number of inputs are 1. ${k} is ${k % 2 ? "odd" : "even"}, so s = ${d.s}.`, vis: clone(vis) });
    vis.rows[0][3] = String(d.cout); vis.hlCells = [[0, 3]];
    steps.push({ text: `cout = xy + cin x + cin y is 1 when at least two inputs are 1. Here ${k} ${k === 1 ? "is" : "are"} 1, so cout = ${d.cout}.`, vis: clone(vis) });
    steps.push({ text: `Check: ${k} = ${bits(k, 2)} in binary, which is cout s. Answer: cout = ${d.cout}, s = ${d.s}.`, vis: clone(vis), answer: `cout = ${d.cout}, s = ${d.s}` });
    return steps;
  }

  function walkRca(q) {
    const d = q.data;
    const v = addVis(bits(d.A, 4), bits(d.B, 4), { a: "A", b: "B", s: "S", cin: "CIN" });
    v.carry[0] = d.CIN;
    const steps = [{ text: `Line up A and B by bit position. CIN = ${d.CIN} is the carry into column 0. Work right to left; each carry-out feeds the next column.`, vis: clone(v) }];
    walkColumns(steps, v, d.A, d.B, d.CIN, false);
    steps.push({ text: `Result: S[3..0] = ${bits(d.S, 4)} and COUT = ${d.COUT} (check: ${d.A} + ${d.B} + ${d.CIN} = ${d.A + d.B + d.CIN}).`, vis: clone(v), answer: `S = ${bits(d.S, 4)}, COUT = ${d.COUT}` });
    return steps;
  }

  function walkOverflow(q) {
    const d = q.data, A = (d.a + 16) % 16, B = (d.b + 16) % 16;
    const v = addVis(bits(A, 4), bits(B, 4), { a: "A", b: "B", s: "S", cin: "" });
    const steps = [{ text: "Add the two 4-bit patterns column by column, exactly like unsigned addition.", vis: clone(v) }];
    walkColumns(steps, v, A, B, 0, true);
    const sgn = (x) => (x & 8 ? "negative" : "positive");
    steps.push({ text: `Keep the lower 4 bits: S = ${bits(d.S, 4)}${d.cout ? ". The carry-out is dropped; on its own it does not mean overflow" : ""}.`, vis: clone(v) });
    steps.push({ text: `Check the signs (MSBs): A is ${sgn(A)}, B is ${sgn(B)}, S is ${sgn(d.S)}. Overflow happens only when A and B have the same sign and S has the other sign.`, vis: clone(v) });
    steps.push({ text: `${d.V ? "Same-sign inputs, opposite-sign result: overflow" : "No overflow"} (${d.a} + ${d.b} = ${d.a + d.b}, and 4 bits hold −8 to +7). Answer: S = ${bits(d.S, 4)}, ${d.V ? "overflow" : "no overflow"}.`, vis: clone(v), answer: `S = ${bits(d.S, 4)}, ${d.V ? "overflow" : "no overflow"}` });
    return steps;
  }

  function walkSigned(q) {
    const d = q.data, n = d.n, b = bits(d.v, n);
    const fmt = (x) => (x > 0 ? `+${x}` : String(x));
    const vis = { kind: "bits", rows: [{ label: "pattern", bits: b, hl: [0] }] };
    if (d.v & (1 << (n - 1))) {
      const inv = ~d.v & ((1 << n) - 1), mag = inv + 1;
      const steps = [{ text: `The MSB is 1, so the number is negative. Find its size with complement-and-add-1.`, vis: clone(vis) }];
      vis.rows[0].hl = []; vis.rows.push({ label: "complement", bits: bits(inv, n), hl: [] });
      steps.push({ text: `Complement every bit: ${b} becomes ${bits(inv, n)}.`, vis: clone(vis) });
      vis.rows.push({ label: "+1", bits: bits(mag & ((1 << n) - 1), n), hl: [] });
      steps.push({ text: `Add 1 to the LSB: ${bits(inv, n)} + 1 = ${bits(mag & ((1 << n) - 1), n)}, which is ${mag} in decimal.`, vis: clone(vis) });
      steps.push({ text: `So the value is ${fmt(d.d)}.`, vis: clone(vis), answer: fmt(d.d) });
      return steps;
    }
    const parts = [...b].map((c, i) => (c === "1" ? 1 << (n - 1 - i) : 0)).filter(Boolean);
    return [
      { text: "The MSB is 0, so the number is positive: convert it like regular binary.", vis: clone(vis) },
      { text: `Add the place values of the 1 bits: ${parts.join(" + ")} = ${d.d}.`, vis: { kind: "bits", rows: [{ label: "pattern", bits: b, hl: [...b].map((c, i) => (c === "1" ? i : -1)).filter((i) => i >= 0) }] } },
      { text: `So the value is ${fmt(d.d)}.`, vis: { kind: "bits", rows: [{ label: "pattern", bits: b, hl: [] }] }, answer: fmt(d.d) },
    ];
  }

  function walkRange(q) {
    const n = q.data.n, h = 1 << (n - 1);
    const lo = { label: `most negative`, bits: "1" + "0".repeat(n - 1), hl: [0] };
    const hi = { label: `most positive`, bits: "0" + "1".repeat(n - 1), hl: [] };
    return [
      { text: `${n} bits give 2^${n} = ${2 * h} different codes. Signed-2's-complement uses half for negatives and half for 0 and the positives.`, vis: { kind: "bits", rows: [] } },
      { text: `Most negative: 1 followed by all 0s = −2^${n - 1} = ${-h}.`, vis: { kind: "bits", rows: [lo] } },
      { text: `Most positive: 0 followed by all 1s = 2^${n - 1} − 1 = ${h - 1}. (There's one more negative value because 0 uses a positive-side code.)`, vis: { kind: "bits", rows: [lo, hi] } },
      { text: `Range: ${-h} to +${h - 1}.`, vis: { kind: "bits", rows: [lo, hi] }, answer: `${-h} to +${h - 1}` },
    ];
  }

  function walkFfChar(q) {
    const d = q.data, T = d.type === "T";
    const head = (T ? ["edge", "T"] : ["edge", "J", "K"]).concat(["action", "Q"]);
    const rows = d.ins.map((inp, k) => [String(k + 1)].concat(inp.map(String), ["", ""]));
    const vis = { kind: "table", head, rows, hlRow: -1, startNote: `Q starts at ${d.q0}` };
    const steps = [{ text: T ? "T flip-flop: on each rising edge, T = 1 toggles Q and T = 0 holds it. Q(t+1) = T ⊕ Q." : "JK flip-flop on each rising edge: JK = 00 hold, 01 reset (Q = 0), 10 set (Q = 1), 11 toggle.", vis: clone(vis) }];
    let qq = d.q0;
    d.ins.forEach((inp, k) => {
      const act = T ? (inp[0] ? "toggle" : "hold") : ["hold", "reset", "set", "toggle"][inp[0] * 2 + inp[1]];
      const nq = d.right[k];
      vis.rows[k][head.length - 2] = act; vis.rows[k][head.length - 1] = String(nq); vis.hlRow = k;
      steps.push({ text: `Edge ${k + 1}: ${T ? `T = ${inp[0]}` : `JK = ${inp[0]}${inp[1]}`} means ${act}, so Q goes from ${qq} to ${nq}.`, vis: clone(vis) });
      qq = nq;
    });
    vis.hlRow = -1;
    steps.push({ text: `Q after each edge: ${d.right.join(", ")}.`, vis: clone(vis), answer: d.right.join(", ") });
    return steps;
  }

  function walkLatch(q) {
    const d = q.data, latch = d.device === "latch";
    const vis = { kind: "table", head: ["", "t1", "t2", "t3", "t4", "t5", "t6"],
      rows: [["CLK"].concat(d.clk.map(String)), ["D"].concat(d.d.map(String)), ["Q"].concat(["", "", "", "", "", ""])], hlCells: [] };
    const steps = [{ text: latch ? "Gated D latch (level-sensitive): while CLK = 1, Q follows D. While CLK = 0, Q holds." : "Rising-edge D flip-flop: Q changes only at a rising edge (CLK goes 0 → 1), and then it takes D. Otherwise Q holds.", vis: clone(vis) }];
    let prevQ = 0;
    for (let i = 0; i < 6; i++) {
      const qv = d.right[i], c = d.clk[i], rise = i > 0 && c === 1 && d.clk[i - 1] === 0;
      vis.rows[2][i + 1] = String(qv); vis.hlCells = [[0, i + 1], [1, i + 1], [2, i + 1]];
      let t;
      if (latch) t = c ? `t${i + 1}: CLK = 1, so the latch is open: Q = D = ${d.d[i]}.` : `t${i + 1}: CLK = 0, so Q holds ${prevQ}.`;
      else t = rise ? `t${i + 1}: CLK goes 0 → 1 (rising edge), so Q takes D = ${d.d[i]}.` : `t${i + 1}: no rising edge${c ? " (CLK stays 1)" : ""}, so Q holds ${prevQ}.`;
      steps.push({ text: t, vis: clone(vis) });
      prevQ = qv;
    }
    vis.hlCells = [];
    steps.push({ text: `Q during t1–t6: ${d.right.join("")}.`, vis: clone(vis), answer: d.right.join("") });
    return steps;
  }

  function walkShift(q) {
    const d = q.data;
    const vis = { kind: "table", head: ["", "In", "Q1", "Q2", "Q3", "Q4"], rows: [["start", ""].concat(d.start.map(String))], hlRow: 0 };
    const steps = [{ text: "On each rising edge every bit moves one place right: Q1 <= In, Q2 <= Q1, Q3 <= Q2, Q4 <= Q3 (the old Q4 drops out).", vis: clone(vis) }];
    let reg = d.start.slice();
    d.ins.forEach((b, k) => {
      reg = [b, reg[0], reg[1], reg[2]];
      vis.rows.push([`edge ${k + 1}`, String(b)].concat(reg.map(String))); vis.hlRow = vis.rows.length - 1;
      steps.push({ text: `Edge ${k + 1}: In = ${b} enters Q1, and the rest shift right: Q1Q2Q3Q4 = ${reg.join("")}.`, vis: clone(vis) });
    });
    steps.push({ text: `Final Q1Q2Q3Q4 = ${d.right.join("")}.`, vis: clone(vis), answer: d.right.join("") });
    return steps;
  }

  function walkCounter(q) {
    const d = q.data;
    const vis = { kind: "table", head: ["", "En", "Q2Q1Q0"], rows: [["start", "", bits(d.ps, 3)]], hlRow: 0 };
    const steps = [{ text: "A synchronous up counter adds 1 on each rising edge when En = 1, and holds when En = 0. After 111 it wraps to 000.", vis: clone(vis) }];
    let v = d.ps;
    d.en.forEach((e, k) => {
      const nv = e ? (v + 1) % 8 : v;
      vis.rows.push([`edge ${k + 1}`, String(e), bits(nv, 3)]); vis.hlRow = vis.rows.length - 1;
      steps.push({ text: e ? `Edge ${k + 1}: En = 1, so count up: ${bits(v, 3)} → ${bits(nv, 3)}${v === 7 ? " (wraps around)" : ""}.` : `Edge ${k + 1}: En = 0, so it holds at ${bits(v, 3)}.`, vis: clone(vis) });
      v = nv;
    });
    steps.push({ text: `Q2Q1Q0 = ${bits(d.right, 3)}.`, vis: clone(vis), answer: bits(d.right, 3) });
    return steps;
  }

  function walkStateSeq(q) {
    const d = q.data, vis = clone(q.visual);
    vis.hlCells = []; vis.path = "Path: A";
    const steps = [{ text: "Start in A. On each clock edge, find the present state's row and read the NS column for the current w.", vis: clone(vis) }];
    let s = 0;
    d.w.forEach((b, i) => {
      const nx = d.ns[s][b];
      vis.hlCells = [[s, 0], [s, 1 + b]]; vis.path += " → " + SNAMES[nx];
      steps.push({ text: `Clock ${i + 1}: in ${SNAMES[s]} with w = ${b}, so the next state is ${SNAMES[nx]}.`, vis: clone(vis) });
      s = nx;
    });
    vis.hlCells = [];
    steps.push({ text: `States after each edge: ${d.right.map((x) => SNAMES[x]).join(" → ")}.`, vis: clone(vis), answer: d.right.map((x) => SNAMES[x]).join(" → ") });
    return steps;
  }

  function walkOutput(q) {
    const d = q.data, moore = d.kind === "Moore", vis = clone(q.visual);
    vis.hlCells = []; vis.path = "z = ";
    const steps = [{ text: moore ? "Moore: z depends only on the present state. In each cycle, read z from the present state's row, then move to the next state."
                                 : "Mealy: z depends on the present state AND the current input. In each cycle, read z from the present state's row in the column for w, then move.", vis: clone(vis) }];
    let s = 0;
    d.w.forEach((b, i) => {
      const z = moore ? d.zMoore[s] : d.zMealy[s][b], nx = d.ns[s][b];
      vis.hlCells = [[s, 0], [s, moore ? 3 : 3 + b], [s, 1 + b]]; vis.path += String(z) + " ";
      steps.push({ text: `Cycle ${i + 1}: present state ${SNAMES[s]}${moore ? "" : ` and w = ${b}`}, so z = ${z}. Then w = ${b} moves it to ${SNAMES[nx]}.`, vis: clone(vis) });
      s = nx;
    });
    vis.hlCells = [];
    steps.push({ text: `z during cycles 1–4: ${d.right.join("")}.`, vis: clone(vis), answer: d.right.join("") });
    return steps;
  }

  function walkMinimize(q) {
    const d = q.data, vis = clone(q.visual), k = d.ns.length;
    const byOut = {};
    for (let s2 = 0; s2 < k; s2++) (byOut[d.z[s2].join("")] ??= []).push(s2);
    const groups = Object.values(byOut).filter((g) => g.length > 1);
    vis.hlRows = [];
    const steps = [{ text: "Equivalent states have the same outputs and go to equivalent next states. Fastest check: look for two identical rows.", vis: clone(vis) }];
    vis.hlRows = groups.flat();
    steps.push({ text: `Only states with the same outputs can be equivalent: ${groups.map((g) => g.map((x) => SNAMES[x]).join(", ")).join("; ")}.`, vis: clone(vis) });
    const [p, r] = d.pair;
    let shown = 0;
    for (const g of groups) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const x = g[i], y = g[j];
      if ((x === p && y === r) || shown >= 2) continue;
      const col = d.ns[x][0] !== d.ns[y][0] ? 0 : 1;
      vis.hlRows = [x, y];
      steps.push({ text: `${SNAMES[x]} and ${SNAMES[y]}: same outputs, but with x = ${col} they go to ${SNAMES[d.ns[x][col]]} vs ${SNAMES[d.ns[y][col]]}, which aren't equivalent. Not a match.`, vis: clone(vis) });
      shown++;
    }
    vis.hlRows = [p, r];
    steps.push({ text: `${SNAMES[p]} and ${SNAMES[r]}: identical rows (same next states and same outputs), so they're equivalent and can be merged.`, vis: clone(vis), answer: `${SNAMES[p]} and ${SNAMES[r]}` });
    return steps;
  }

  const WALKS = { kmap_sop: walkKmap, kmap_sop_dc: walkKmap, kmap_cost: walkKmap, full_adder: walkFullAdder, rca: walkRca,
    signed_to_dec: walkSigned, range: walkRange, overflow: walkOverflow, ff_char_T: walkFfChar, ff_char_JK: walkFfChar,
    latch_vs_ff_latch: walkLatch, latch_vs_ff_ff: walkLatch, shift_register: walkShift, counter: walkCounter,
    state_seq: walkStateSeq, output_Moore: walkOutput, output_Mealy: walkOutput, minimize: walkMinimize };

  /* ========================================================================
     Stage plan: 4 worlds x 3 stages, increasing difficulty.
     ======================================================================== */
  const WORLDS = [
    { id: 1, name: "K-Map Grove", topic: "K-maps and gate cost", lectures: "L5–L7",
      stages: [
        { name: "3-variable maps", gens: [(r, s) => kmapMinimalSop(r, 3, false, s)] },
        { name: "4-variable maps and cost", gens: [(r, s) => kmapMinimalSop(r, 4, false, s), (r, s) => kmapCost(r, s)] },
        { name: "Don't cares", gens: [(r, s) => kmapMinimalSop(r, 4, true, s)] },
      ] },
    { id: 2, name: "Carry Canyon", topic: "Adders and signed numbers", lectures: "L15–L16",
      stages: [
        { name: "Full and ripple-carry adders", gens: [fullAdderQ, rcaQ] },
        { name: "Signed-2's-complement", gens: [signedToDecimalQ, rangeQ] },
        { name: "Overflow", gens: [overflowQ] },
      ] },
    { id: 3, name: "Clockwork Keep", topic: "Latches, flip-flops, registers", lectures: "L17–L19",
      stages: [
        { name: "T and JK flip-flops", gens: [ffCharQ] },
        { name: "Latch vs. flip-flop", gens: [latchVsFfQ] },
        { name: "Registers and counters", gens: [shiftRegQ, counterQ] },
      ] },
    { id: 4, name: "State Station", topic: "Finite state machines", lectures: "L22–L23",
      stages: [
        { name: "Following a state table", gens: [stateSeqQ] },
        { name: "Moore vs. Mealy outputs", gens: [outputSeqQ] },
        { name: "State minimization", gens: [minimizeQ] },
      ] },
  ];
  const QUESTIONS_PER_STAGE = 3;

  /** Make question `index` of a stage. Cycles through the stage's generators. */
  function makeQuestion(worldIdx, stageIdx, index, rng) {
    const st = WORLDS[worldIdx].stages[stageIdx];
    const gen = st.gens[index % st.gens.length];
    const q = retry((r) => gen(r, stageIdx + 1), rng);
    q.walk = WALKS[q.type](q);              // animated step-by-step solution
    return q;
  }

  root.QLOGIC = { makeRng, makeQuestion, WORLDS, QUESTIONS_PER_STAGE, LETTERS,
                  _internal: { minimalCovers, sopCost, primeImplicants, equivalenceClasses } };
})(typeof window !== "undefined" ? window : globalThis);
