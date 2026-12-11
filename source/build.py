"""build.py -- make the single-file game: inject logic.js and every asset
(base64 data URIs) into game_src.html -> game.html (runs offline)."""
import base64, os, re
MIME = {".png": "image/png", ".webp": "image/webp", ".mp3": "audio/mpeg"}
entries = []
for f in sorted(os.listdir("assets")):
    stem, ext = os.path.splitext(f)
    b64 = base64.b64encode(open(os.path.join("assets", f), "rb").read()).decode()
    entries.append(f'  {stem}: "data:{MIME[ext]};base64,{b64}",')
js_assets = "const ASSETS = {\n" + "\n".join(entries) + "\n};"
html = open("game_src.html", encoding="utf-8").read()
logic = open("logic.js", encoding="utf-8").read()
html = re.sub(r"/\*ASSETS_START\*/.*?/\*ASSETS_END\*/", lambda m: "/*ASSETS_START*/\n" + js_assets + "\n/*ASSETS_END*/", html, flags=re.S)
html = re.sub(r"/\*LOGIC_START\*/.*?/\*LOGIC_END\*/", lambda m: "/*LOGIC_START*/\n" + logic + "\n/*LOGIC_END*/", html, flags=re.S)
open("game.html", "w", encoding="utf-8").write(html)
print(f"game.html: {os.path.getsize('game.html') / 1e6:.1f} MB, {len(entries)} assets")
