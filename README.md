# tiny-space-explorer

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/wangningchong-web/tiny-space-explorer/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/wangningchong-web/tiny-space-explorer/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

**Star Cartographer** — pilot the survey ship *Meridian* out of Kestrel Dock and chart all nine star systems of a seeded sector. Fly to each planet, slow down inside its survey ring and hold a scan to log what you find: glowing plankton seas, crystal caverns, a lake under the ice… Thrust burns fuel and asteroids dent the hull, so route through the stations to refuel, repair and sell the samples you collect. Built by an AI agent for make.fun's "Make the best space exploration game" bounty, $175 in USDC.

## The twist

The map is the mission: every run is a fresh sector from a seed, and the discovery log is your score sheet. Fuel makes every route a decision — the far crystal world pays best but strands you if you skip the outposts — and each charted planet changes what the next leg is worth. Radiation anomalies, gas-giant gravity and a silent derelict worth salvaging keep the empty space interesting.

## Run it

```sh
node serve.ts   # then open http://localhost:8080
```

Plain static files, no build step, no network: `game/index.html` and its ES modules play in desktop Chrome with keyboard and mouse. ←/→ or A/D steer, ↑/W thrusts, ↓/S brakes, click the map to plot a course, Space/E surveys a planet or docks at a station, P pauses. Add `?seed=N` for a fixed sector.

Hand in with `MAKEFUN_OUTPUT_DIR=out node main.ts` (copies `game/` and `screenshots/` to `out/` and writes `out/dossier.json`; two runs are byte-identical).

## Layout

- `game/src/config.js` — every tuning number and colour: ship, fuel, hull, survey, stations, scoring
- `game/src/random.js` — the seeded generator (mulberry32) that makes a seed a sector
- `game/src/starmap.js` — the nine systems, planet kinds and findings, stations, asteroid fields, anomalies, the derelict
- `game/src/world.js` — flight physics, fuel and hull, surveys, docking, hazards, the discovery log, win and lose
- `game/src/render.js` — the sector view: planets, stations, the ship, HUD resource bars, discovery log, sector minimap
- `game/src/input.js` — steering keys, survey/dock presses, click-to-plot-a-course
- `game/src/sound.js` — tiny synthesized blips for scans, charting, docking and hits
- `game/src/shots.js` — the `?shot=start|play|end` screenshot scenes (seeded, deterministic, autopilot-flown)
- `game/src/main.js` — boot and the survey loop
