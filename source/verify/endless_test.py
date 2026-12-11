from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={"width":960,"height":540})
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("file:///home/claude/game/game.html"); pg.wait_for_timeout(400)
    pg.evaluate("localStorage.clear(); Save.best = 0; coins = 12; settings.calm = false")
    pg.screenshot(path="en_title.png")
    pg.keyboard.press("ArrowDown"); pg.keyboard.press("Enter"); pg.wait_for_timeout(400)   # Endless climb
    print("endless started:", pg.evaluate("scene.endless"), "gates built:", pg.evaluate("scene.tower.gates.length"))
    worlds=[]; shot50=False
    for step in range(160):
        st=pg.evaluate("({res: !scene.p, active: scene.active, phase: scene.phase, qk: scene.qk, wi: scene.wi, hearts: scene.hearts, used: scene.usedFifty})")
        if st["res"]: break
        if st["qk"] not in [w[0] for w in worlds]: worlds.append((st["qk"], st["wi"], st["hearts"]))
        if st["phase"]=="feedback":
            pg.keyboard.press("t" if pg.evaluate("!scene.fb.ok") else "Enter")
        elif st["active"]:
            q=st["qk"]
            if q==1 and not st["used"]:
                pg.keyboard.press("f"); pg.wait_for_timeout(200)
                pg.screenshot(path="en_fifty.png"); shot50=True
                print("after 50/50: coins", pg.evaluate("coins"), "remaining", pg.evaluate("scene.tower.gates[scene.qk].answers.filter(a=>a.state!=='gone').map(a=>a.i)"), "correct", pg.evaluate("scene.q.correct"))
            c=pg.evaluate("scene.q.correct")
            if q>=6:   # start missing on purpose to reach game over
                rem=pg.evaluate("scene.tower.gates[scene.qk].answers.filter(a=>a.state!=='gone' && a.i!==scene.q.correct).map(a=>a.i)")
                pg.keyboard.press(str(rem[0]+1))
            else: pg.keyboard.press(str(c+1))
        else: pg.keyboard.press("h")
        pg.wait_for_timeout(560)
        if step==14: pg.screenshot(path="en_climb.png")
    print("floors seen (qk, world, hearts):", worlds)
    pg.wait_for_timeout(300); pg.screenshot(path="en_over.png")
    print("result floors:", pg.evaluate("Save.best"))
    pg.reload(); pg.wait_for_timeout(400); print("best after reload:", pg.evaluate("Save.best"))
    pg.evaluate("localStorage.clear()"); print("errors:", errs or "none"); b.close()
