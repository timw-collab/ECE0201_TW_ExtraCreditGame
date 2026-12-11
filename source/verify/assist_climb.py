"""assist_climb.py W -- climb all 3 stages of world W using ONLY the assist
inputs (H to hop up, 1-4 for answers, Enter, and holding Right at the summit)."""
import sys
from playwright.sync_api import sync_playwright
w = int(sys.argv[1])
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 960, "height": 540})
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("file:///home/claude/game/game.html"); pg.wait_for_timeout(400)
    res = []
    for s in range(3):
        pg.evaluate(f"settings.calm=true; go(makeStage({w},{s}))"); pg.wait_for_timeout(100)
        done = False
        for step in range(70):
            st = pg.evaluate("({res: !scene.p, active: scene.active, phase: scene.phase, qk: scene.qk})")
            if st["res"]: done = True; break
            if st["phase"] == "feedback": pg.keyboard.press("Enter")
            elif st["active"]: pg.keyboard.press(str(pg.evaluate("scene.q.correct") + 1))
            elif st["qk"] >= 3 and pg.evaluate("scene.p.ground !== scene.tower.gates[2].post"): pg.keyboard.press("h")
            elif st["qk"] >= 3: pg.keyboard.down("ArrowRight"); pg.wait_for_timeout(2200); pg.keyboard.up("ArrowRight")
            else: pg.keyboard.press("h")
            pg.wait_for_timeout(600)
        res.append("ok" if done else "STUCK: " + pg.evaluate("scene.hint || ''"))
    print(f"world {w + 1}: {res}  errors: {errs or 'none'}")
    b.close()
