"""verify_towers.py -- physical reachability test using the real game engine.
For 60 random towers (all worlds/stages), for every consecutive pair of
platforms on the climb path, Bit starts on the lower one, runs toward the next one, jumps
(Space held = full jump) near the edge, and steers toward it in the air.
Pass = Bit lands on the target (or higher). Also checks the shortcut rule:
from a checkpoint floor, a full jump straight up can't reach the next floor."""
from playwright.sync_api import sync_playwright
JS = r"""
(() => {
  settings.calm = true;               // no sparks: test the geometry only
  const dt = 1 / 60, out = { pairs: 0, fails: [], shortcut: 0 };
  for (let n = 0; n < 60; n++) {
    const wi = n % 4, si = Math.floor(n / 4) % 3;
    const S = makeStage(wi, si); go(S);
    const T = S.tower;
    // climb path: ground, steps..., gate, (answer), post, steps..., ...
    const path = T.plats.filter((p) => p.kind !== "answer");
    for (let i = 0; i + 1 < path.length; i++) {
      const A = path[i], B = path[i + 1];
      if (A.post === undefined && B.post !== undefined) continue;   // gate->post goes via an answer
      const ans = T.gates.find((g) => g.post === B);
      const runs = [[A, B]];
      for (const [a, b] of runs) {
        const p = S.p, dir = (b.x + b.w / 2) > (a.x + a.w / 2) ? 1 : -1;
        p.hop = null; p.stun = 0; p.vx = 0; p.vy = 0; p.onGround = true; p.ground = a; p.y = a.y;
        p.x = Math.max(a.x + 12, Math.min(a.x + a.w - 12, a.x + a.w / 2 - dir * 40));
        if (a.kind === "floor") p.x = Math.max(b.x - dir * 60, WALL_L + 20) ;   // floors: start below-ish
        p.x = Math.max(WALL_L + 17, Math.min(WALL_R - 17, p.x));
        S.phase = "play"; S.active = false; S.pendingWrong = null;
        held.clear(); held.add(dir > 0 ? "arrowright" : "arrowleft");
        let jumped = false, ok = false, attempts = 0;
        for (let f = 0; f < 1200; f++) {
          const edge = dir > 0 ? a.x + a.w - 16 : a.x + 16;
          const nearEdge = a.kind === "floor" ? Math.abs(p.x - (b.x + b.w / 2)) < b.w / 2 + 70 : (dir > 0 ? p.x >= edge : p.x <= edge);
          const timed = !b.moving || Math.abs((b.x + b.w / 2) - p.x) < b.w / 2 + 30;  // wait for a moving target
          if (!jumped && p.onGround && !timed) {   // wait at the edge (keep shuffling to it if a moves)
            held.delete("arrowright"); held.delete("arrowleft");
            if (!nearEdge) held.add(dir > 0 ? "arrowright" : "arrowleft");
          }
          if (!jumped && p.onGround && nearEdge && timed) { p.buffer = 0.12; held.add(" "); jumped = true; }
          if (jumped && !p.onGround) {          // steer in the air toward the target, like a player would
            const tx = b.x + b.w / 2;
            held.delete("arrowright"); held.delete("arrowleft");
            const want = Math.max(-280, Math.min(280, (tx - p.x) * 6));   // brake early, like a player
            if (p.vx < want - 30) held.add("arrowright"); else if (p.vx > want + 30) held.add("arrowleft");
          }
          S.update(dt);
          if (jumped && p.onGround && p.ground && p.ground.y <= b.y + 0.5) { ok = true; break; }
          if (jumped && p.onGround && p.ground === a && p.vy === 0 && f > 5) {   // fell back onto a: try again
            attempts++; jumped = false; held.delete(" "); if (attempts >= 3) break;
          }
          if (jumped && p.onGround && p.ground && p.ground !== a && p.ground.y > b.y) break;
        }
        out.pairs++;
        if (ok && attempts > 0) out.retried = (out.retried || 0) + 1;
        if (!ok) out.fails.push({ n, wi, si, a: [Math.round(a.x), Math.round(a.w), a.y, a.kind, !!a.moving], b: [Math.round(b.x), Math.round(b.w), b.y, b.kind, !!b.moving] });
      }
    }
    // shortcut check: full jump straight up from each gate floor must not reach its post floor
    for (const g of T.gates) {
      const p = S.p; p.onGround = true; p.ground = g.gate; p.y = g.gate.y; p.x = 480; p.vx = 0; p.vy = 0;
      g.answers.forEach((a) => (a.state = "gone"));
      held.clear(); p.buffer = 0.12; held.add(" ");
      let top = p.y;
      for (let f = 0; f < 90; f++) { S.update(dt); top = Math.min(top, p.y); }
      if (top <= g.post.y) out.shortcut++;
    }
  }
  held.clear();
  return out;
})()
"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page()
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("file:///home/claude/game/game.html"); pg.wait_for_timeout(500)
    r = pg.evaluate(JS)
    print(f"jumps tested: {r['pairs']}, impossible: {len(r['fails'])}, needed a retry (moving platform timing): {r.get('retried', 0)}, shortcuts past a question: {r['shortcut']}")
    for f in r["fails"][:8]: print("  FAIL", f)
    print("errors:", errs or "none"); b.close()
