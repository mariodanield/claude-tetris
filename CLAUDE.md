# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A Tetris-style game in vanilla JavaScript using HTML5 Canvas. It has no dependencies, no `package.json`, no build step, no linter and no test suite. The README and all user-facing text (overlay messages, controls, button labels) are in Spanish; keep new UI strings in Spanish.

## Running

Open `index.html` directly (`start index.html` on Windows), or serve the folder statically (`python -m http.server 8000`, then go to http://localhost:8000). To verify a change, reload the page in the browser; there is nothing to compile.

## Architecture

There are three files: `index.html` (DOM, the two canvases, HUD, overlay), `style.css` (dark theme) and `game.js` (all the logic). `game.js` is a single classic script, not a module. It works through global mutable state (`board`, `current`, `next`, `score`, `lines`, `level`, `paused`, `gameOver`, `dropInterval`, `dropAccum`, `animId`), and `init()` resets all of it.

Things you only see by reading several parts together:

- **Cell values double as color indices.** Each `PIECES[type]` matrix stores the piece's type number (1–8) in its filled cells, not `1`. `merge()` copies those values into `board`, and `drawBlock` looks them up in `COLORS`. A new piece needs matching entries in `PIECES` and `COLORS` at the same index; `randomPiece()` picks uniformly from `PIECES.length - 1`. Type 8 is the "tuerca" challenge piece, a 3×3 ring whose `0` center leaves an enclosed hole once it locks.
- **Everything goes through `collide(shape, x, y)`.** Movement, rotation wall kicks (`tryRotate` tries x offsets `0, -1, 1, -2, 2`), the ghost projection (`ghostY`), gravity and spawn game-over all call it. Cells with `y < 0` are allowed (above the board).
- **Game loop.** `loop()` runs on `requestAnimationFrame`, adds the frame time to `dropAccum` and applies gravity once it passes `dropInterval`. It redraws the whole board every frame. Pause and game over call `cancelAnimationFrame(animId)`, and resuming restarts the loop by hand. A piece locks through `lockPiece()` → `merge()` → `clearLines()` → `spawn()`. `spawn()` detects game over when the new piece already collides.
- **Scoring and speed are updated in `clearLines()`:** `LINE_SCORES[n] * level`. The level goes up every 10 lines, and `dropInterval = max(100, 1000 - (level-1)*90)`. Soft drop adds +1 per row, hard drop +2 per row.
- **Canvas sizes are hard-coded in `index.html`.** `#board` is 300×600 (`COLS*BLOCK` × `ROWS*BLOCK`) and `#next-canvas` is 120×120 (4 cells × the local `NB = 30` in `drawNext`). If you change `COLS`, `ROWS` or `BLOCK`, update the canvas dimensions to match.
- The keyboard handler uses `e.code` (`ArrowLeft/Right/Up/Down`, `KeyX`, `Space`, `KeyP`). The sidebar list of controls in `index.html` is static and has to be edited by hand when the bindings change.
