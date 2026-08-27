# 🎣 Fishing For Ideas

A first-person browser game where you sail a boat around a procedurally generated
sea, cast a fishing rod, and reel in **fish that carry ideas**. Newer ideas are
small and vividly coloured; older ideas grow big and fade. Keep the ones worth
keeping, throw the rest back.

Built with [Three.js](https://threejs.org/) and [Vite](https://vitejs.dev/) —
no build step needed to hack on it, just an npm project.

## Quick start

```bash
npm install       # or: pnpm install
npm run dev        # open the printed localhost URL
```

Then **click** the canvas to look around and **Set Sail**.

To build a static, deployable bundle:

```bash
npm run build      # outputs to ./dist
npm run preview    # serve the built bundle locally
```

The `dist/` folder is plain static files — drop it on any static host
(GitHub Pages, Netlify, Vercel, S3, …).

## How to play

You spawn at the helm of a sailing boat and can't leave it. Everything happens
from the deck.

| Control | Action |
| --- | --- |
| **Click** | Capture the mouse / look around · **Esc** releases it |
| **Mouse** | Look |
| **1**–**5** or **scroll** | Switch tools |
| **A / D** | Turn the wheel *(while holding the Helm)* |
| **W / S** | Trim the sail in / out *(while holding the Helm)* |
| **Click** (with Rod) | Cast, then click again to reel |
| **K / R** | Keep / release a caught idea |
| **J** | Open the journal of kept ideas |

### Tools

- **☸ Helm** — steer and trim. You only sail while holding the wheel.
- **🎣 Rod** — cast into the water and reel in ideas.
- **🧭 Compass** — a handheld needle that always finds north.
- **🔭 Spyglass** — zoom in on distant islands.
- **🗺️ Chart** — a live top-down map of your position, islands and weather.

### Sailing

You can't sail straight into the wind. Watch the **compass** (the blue arrow is
the wind) and the **POINT** readout: aim for a *beam* or *broad reach* for the
best speed, and reduce sail (**S**) to slow down for a careful cast. **Current**
zones push you sideways; **weather** zones change the sea state and visibility.

## Ideas come from a CSV

Fish are stamped with ideas loaded from [`public/data/ideas.csv`](public/data/ideas.csv):

```csv
title,updated
"A browser game where every fish is an idea",2026-08-20
"The oldest idea in the sea, barely more than a fossil",2022-02-27
```

- **`title`** becomes the idea written on the fish.
- **`updated`** (a date) sets the fish's age: newer → slightly **smaller** and
  more **saturated**; older → slightly **bigger** and more **faded / desaturated**.

Any CSV export with `title` and `updated` columns works (extra columns are
ignored). Point the game at your own set with `?ideas=/path/to/your.csv`.

## Maps are files you can generate, share and edit

A map is a single JSON file (see [`public/maps/default.json`](public/maps/default.json)
and the [format notes](docs/MAP_FORMAT.md)). It defines islands, wind, current
and weather zones, fishing hotspots, and your spawn point.

Generate a new one:

```bash
npm run generate-map -- --seed 4077                 # deterministic from a seed
npm run generate-map -- --islands 9 --zones 7       # tune the world
npm run generate-map -- --out public/maps/mine.json # write somewhere else
```

Share or load worlds at runtime via query params:

- `?seed=1234` — generate a world from a seed, right in the browser
- `?map=/maps/mine.json` — load a specific map file
- `?ideas=/data/mine.csv` — load a specific idea set

Because a map is just JSON, you can hand-edit it like a treasure chart — move an
island, drop a storm, add a current — and reload.

## Project layout

```
public/
  data/ideas.csv        sample ideas
  maps/default.json     the shipped map
scripts/
  generate-map.mjs      CLI map generator
src/
  main.js               boot: load map + ideas, wire the start screen
  game.js               orchestrates the scene, input and game loop
  world/                environment (ocean/sky), islands, zones, map generator
  boat/                 boat model + sailing physics
  player/               tools & first-person viewmodels
  fishing/              casting logic, fish visuals, CSV ideas
  ui/                   HUD, styles
  util/                 math helpers
```

## License

MIT
