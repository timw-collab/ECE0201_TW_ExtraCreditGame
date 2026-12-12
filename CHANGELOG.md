# Changelog

## v1.1 (Dec 12, 2026)

- **GitHub Pages landing page.** `index.html` previously held Markdown text, which Pages showed as raw text. It is now a real HTML page (title art, Play button, the four towers, controls, file links), built by `build.py` from `source/index_src.html`, with light and dark themes. Added `.nojekyll`.
- **Endless timer.** Each Endless floor has a countdown once its question opens: 45, 60, or 75 s for stage 1, 2, or 3 questions, minus 1 s per floor (minimum 60%). Running out costs a heart and restarts the clock on the same question. It pauses during feedback, walkthroughs, and the pause menu; it is off in calm mode and can be turned off in Settings. The results screen counts time-outs.
- **Repo cleanup.**
  - `build.py` runs from any folder and writes `game.html` and `index.html` to the repo root only (no second copy in `source/`).
  - The browser tests no longer hard-code `/home/claude/...`; paths come from `source/verify/paths.py`, and screenshots go to `source/verify/screenshots/` (git-ignored).
  - `assist_climb.py` now takes the tower number 1–4, matching its own output (it previously took 0–3).
  - New `run_all.py` runs the build and every check. New checks: `timer_test.py`, `page_contrast.py`.
  - Fixed a stray comment fused onto the `FIFTY_COST` line.
  - README merged and expanded, with screenshots.

## v1.0 (Dec 11, 2026)

Submitted version: 4 towers × 3 stages, 18 question types, Endless climb, 50/50, hat shop, calm mode, read aloud.
