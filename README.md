# DX Ball

A neon brick-breaker that runs in the browser. No build step, no dependencies.

**Play:** https://questarc.github.io/DXBallGame/

## Features
- 10 levels with increasing complexity (tough and indestructible bricks)
- Four difficulties: Easy, Normal, Hard, Tough (ball speed, paddle size, lives, drop rate, score multiplier)
- Power-ups: wide paddle, multi-ball, slow, fireball, lasers, extra life; plus bad ones (narrow, speed-up)
- Combo multiplier, bonus lives every 10,000 points, per-difficulty high scores, level unlocks (saved locally)
- Procedurally synthesized music (3 tracks that intensify with levels) and sound effects via Web Audio, with volume sliders and mute

## Controls
Mouse/touch or ←/→ (A/D) to move · click/Space to launch and fire lasers · P/Esc pause · M mute

## Run locally
`python3 -m http.server` then open http://localhost:8000

## Deploy
Pushes to `main` deploy to GitHub Pages via `.github/workflows/pages.yml`.
