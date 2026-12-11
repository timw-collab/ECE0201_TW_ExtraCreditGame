# Bit's Logic Quest

A tower-climbing platformer that teaches four ECE 0201 concepts (K-maps and gate cost,
adders and signed 2's complement, latches/flip-flops/counters, FSMs).
ECE 0201 Extra Credit, Option 8 (AI-built concept game). Instructor: Dr. G. Zhou.

## Play
- **Online:** turn on GitHub Pages for this repository, then open the site; it opens `game.html`.
- **Offline:** download `game.html` and open it in any browser. It is one file with no logins and no network calls.

## Contents
| Path | What it is |
|---|---|
| `game.html` | The game (single offline file; art and music embedded) |
| `source/logic.js` | Question generators for all 4 worlds (pure, seeded, commented) |
| `source/game_src.html` | Game engine: towers, physics, drawing, menus, audio, accessibility |
| `source/build.py` | Builds `game.html` from `logic.js`, `game_src.html`, and `source/assets/` |
| `source/assets/` | Processed art and music (generated locally in ComfyUI) |
| `source/verify/` | Verification scripts and their results |
| `bit_logic_quest.zip` | The same game and source as one download |
| `docs/BitsLogicQuest_Report.pdf` | Report |
| `docs/BitsLogicQuest_Demo.pptx` | Demonstration slides |

## Verification
```
cd source/verify
node export_questions.js 500
python verify_questions.py      # 6,000 questions, 0 failures
```
Rebuild the game: `cd source && python build.py`

## AI use
Built with Claude (Anthropic) as the development tool. Art and music generated with ComfyUI
(SDXL image workflow, ACE-Step 1.5 XL Turbo music workflow). See the report for prompts,
errors found and fixed, and all citations.
