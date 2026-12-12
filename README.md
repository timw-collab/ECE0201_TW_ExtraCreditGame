# Bit's Logic Quest

A tower-climbing platformer that teaches four ECE 0201 concepts: K-maps and gate cost, adders and signed 2's complement, latches/flip-flops/counters, and FSMs.
ECE 0201 Extra Credit, Option 8 (AI-built concept game). University of Pittsburgh, instructor Dr. G. Zhou.

**[Play in your browser](https://timw-collab.github.io/ECE0201_TW_ExtraCreditGame/)** · or download [`game.html`](game.html) and open it offline (one file, no logins, no network calls).

<p>
  <img src="docs/screenshots/question.png" width="49%" alt="A 4-variable K-map question with four answer platforms marked ▲A ●B ■C ◆D">
  <img src="docs/screenshots/wrong_answer.png" width="49%" alt="Wrong-answer feedback explaining the mistake, with Show me how and Try again buttons">
</p>

## How it plays

Each stage is a tower. Climb the platforms; each checkpoint floor (Q1–Q3) opens a question with four answer platforms above it. Only the correct one holds you, and it is the only way up. Wrong platforms crumble and drop you back with an explanation of that specific mistake. After a wrong answer, press Enter for an animated step-by-step walkthrough. Answer all three, then reach the flag at the top. 4 towers × 3 stages.

| Tower | Stage 1 | Stage 2 | Stage 3 | Lectures |
|---|---|---|---|---|
| 1. K-Map Grove | 3-variable maps | 4-variable maps and cost | Don't-cares | L5–L7 |
| 2. Carry Canyon | Full and ripple-carry adders | Signed 2's complement, range | Overflow | L15–L16 |
| 3. Clockwork Keep | T and JK flip-flops | Latch vs. flip-flop | Shift registers, counters | L17–L19 |
| 4. State Station | Following a state table | Moore vs. Mealy outputs | State minimization | L22–L23 |

**Endless climb** (title or map): one tower that never ends. Each floor is a question from a random tower, getting harder as you climb; a heart returns every 5 floors; the best floor is saved. Each floor has a countdown once its question opens (45–75 s, shrinking as you climb); running out costs a heart and restarts the clock. The timer is off in calm mode, or turn it off in Settings.

**50/50** (F or click): 5 Gavin coins removes two wrong answers. **Hat shop** (title screen or tower map): spend coins on hats for Bit. **Calm mode** (Settings) removes hearts, sparks, and the Endless timer.

Coins, stars, hats, and settings are saved in this browser's local storage (nothing leaves the PC). Click once or press any key to start the sound; browsers require that first gesture.

### Controls

| Keyboard | Action |
|---|---|
| ← → or A D | Move |
| Space | Jump (hold to jump higher) |
| 1–4 | Hop to answer ▲A ●B ■C ◆D |
| H | Hop up a floor |
| F | 50/50 |
| R | Read aloud |
| M | Mute |
| Esc | Menu and settings |

Everything also works with the mouse: click menus, buttons, answers, and platforms (Bit walks over and hops).

### Accessibility

Every action works from the keyboard alone. Text contrast is at least 4.5:1. Color is never the only signal: answers use a letter plus a shape, and the low-time warning adds "left!" to the number. Read aloud uses the browser's speech. Reduce motion follows the OS setting by default.

## Repository contents

| Path | What it is |
|---|---|
| `game.html` | The game: one offline file with art and music embedded. Built output; don't edit by hand |
| `index.html` | GitHub Pages landing page. Built output |
| `source/logic.js` | Question generators for all 4 towers (pure, seeded, commented) |
| `source/game_src.html` | Game engine: towers, physics, drawing, menus, audio, accessibility |
| `source/index_src.html` | Landing page source |
| `source/build.py` | Builds `game.html` and `index.html` from the sources and `source/assets/` |
| `source/make_gavin_coin.py` | Builds the pixel-art coin sprites |
| `source/assets/` | Processed art and music (generated locally in ComfyUI) |
| `source/verify/` | Verification scripts and their saved results |
| `docs/BitsLogicQuest_Report.pdf` | Report |
| `docs/BitsLogicQuest_Demo.pptx` | Demonstration slides |
| `docs/screenshots/` | Screenshots used in this README |
| `bit_logic_quest.zip` | The game and source as one download |
| `CHANGELOG.md` | What changed since the Dec 11 submission |

## Build and verify

```
python source/build.py              # rebuild game.html and index.html
python source/verify/run_all.py     # rebuild, then run every check (about 6 minutes)
```

`run_all.py` needs Python 3 with Playwright (`pip install playwright`, then `playwright install chromium`) and Node.js. It prints PASS/FAIL per step and saves each result file in `source/verify/`:

| Check | What it proves | Result file |
|---|---|---|
| `verify_questions.py` (+ `export_questions.js`) | An independent Python re-solver checks 6,000 seeded questions: exactly one correct option, no duplicate options, costs follow the course rule (L5 slide 21, L6 slides 21 and 24), and every walkthrough ends on the correct answer with correct K-map groups, column sums, and rows | `verification_results.txt` (0 failures) |
| `verify_towers.py` | Real game physics: 900 jumps over 60 random towers are all possible, and no question can be skipped | `tower_results.txt` |
| `assist_climb.py W` (W = 1–4) | Every stage of tower W can be climbed with only the assist inputs (H, 1–4, Enter) | printed |
| `endless_test.py` | Endless climb, the 50/50, game over, and the best floor kept after a reload | `endless_results.txt` |
| `timer_test.py` | Endless timer: start values, pausing, time-out, game over, calm mode, the setting, saving | `timer_results.txt` |
| `page_contrast.py` | Every text/background pair on the landing page is at least 4.5:1, light and dark | `page_contrast_results.txt` |

**Hat art:** drop `hat_<id>.png` files into `source/assets/` and run `build.py`; until then the game draws simple placeholder hats.

## AI use and credits

Built with Claude (Anthropic) as the development tool. Art and music generated with ComfyUI (SDXL image workflow, ACE-Step 1.5 XL Turbo music workflow). See the report for prompts, AI errors found and fixed, and all citations; the in-game Credits screen lists every resource.
