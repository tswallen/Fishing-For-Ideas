# Map file format

A map is a single JSON file. The game ships with `public/maps/default.json`, and
you can generate more with `npm run generate-map`. Everything is plain,
hand-editable data — the top-level distances are in world units (roughly metres).

```jsonc
{
  "format": "fishing-for-ideas.map",
  "version": 1,
  "name": "Coast of Good Intentions",   // shown on the chart & start screen
  "seed": 4077,                          // the seed it was generated from (informational)
  "size": 2400,                          // world is a size × size square, centred on (0,0)

  "spawn": { "x": 0, "z": 0, "heading": 212 },  // where/which way the boat starts
                                                //   heading is compass degrees (0=N, 90=E)

  "wind": { "direction": 147, "strength": 10.2 },  // prevailing wind
                                                   //   direction = degrees the wind blows TOWARD
                                                   //   strength  ≈ knots

  "islands": [
    {
      "id": "isle-0",
      "name": "Someday Cay",
      "x": -924, "z": 768,   // centre position
      "radius": 133,         // land radius (also the collision shore)
      "height": 65,          // peak height
      "seed": 2921311512,    // shapes the terrain + tree scatter
      "trees": 10            // how many trees to plant
    }
  ],

  "zones": [
    // Wind zone: overrides the wind locally, blended toward the edges.
    { "id": "zone-0", "type": "wind",    "x": 0,   "z": 500, "radius": 260,
      "direction": 90, "strength": 12 },

    // Current zone: pushes the boat sideways regardless of heading.
    { "id": "zone-1", "type": "current", "x": -400, "z": 0,  "radius": 200,
      "direction": 180, "strength": 3 },

    // Weather zone: changes sea state + visibility while you're inside it.
    { "id": "zone-2", "type": "weather", "x": 600,  "z": 600, "radius": 250,
      "weather": "storm", "intensity": 0.8 }   // weather: storm | squall | fog | sun
  ],

  "hotspots": [
    // Fish bite sooner inside a hotspot.
    { "id": "spot-0", "x": 120, "z": -300, "radius": 180 }
  ]
}
```

## Notes

- **Directions** are compass degrees: `0` = north (−Z), `90` = east (+X). For
  wind and current, `direction` is the way it flows/blows *toward*.
- **Zones** blend out over their outer 40% so edges aren't hard walls.
- You can safely omit `hotspots`, `zones`, or `trees` — they default sensibly.
- Keep islands off the origin so the boat doesn't spawn inside one (the generator
  clears a circle around the spawn automatically).

## Loading a custom map

- CLI: `npm run generate-map -- --out public/maps/mine.json` then open
  `?map=/maps/mine.json`.
- Runtime seed: `?seed=1234` generates a map in the browser without a file.
