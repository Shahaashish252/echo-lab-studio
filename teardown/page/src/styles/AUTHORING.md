# How Echo Lab videos get their look

No fixed styles: for every video the art director (teardown/make.py `choose_style`) designs a LOOK for that topic and picks
the scene types that show its mechanism. `run.js` renders any look with any mix of scenes.

- **Look** (`spec.look`, see looks.js): palette (bg1, bg2, ink, acc, acc2), background (14 painters), title + hook fonts (7),
  texture, transition, music mood, badge. Recently used backgrounds and fonts are blocked, and each run gets a random mood prompt,
  so consecutive videos never look alike. Contrast is checked and fixed automatically.
- **Scenes**: 25 types from 5 modules plus the shared ones:
  - signal.js: wave, combine, measure, threshold
  - light.js: setup, change, detector, spectrum
  - motion.js: move, inside, hudgraph
  - field.js: coil, induce, magnet, gate
  - heat.js: heatmap, bimetal, resistance, particles
  - common.js: object, graph, formula, uses, limits, card
  The script writer only sees the scene docs (`SCENES` in make.py) for the types the director picked.
- **Missing animations**: when a topic needs a mechanism no scene can show, the director writes it to
  `channel/style_requests.json`. Those are built by hand, reviewed, and added to the library.

## Adding a scene module
1. A module exports `THEME` (its preset look) and `make(ctx)`; ctx = { g, TH, TL, SPEC, R } returns
   `{ DRAW: { sceneName: (sc, t) => ... }, events(EV) { ... }, bg }`. Copy heat.js.
2. Draw only with the 2D canvas `g`, deterministically from t (no Math.random or Date; use hash/vnoise). Use TH colours so any
   look restyles it. Visual area is R (y 330-1420); subtitles live at y 1600-1790.
3. Register it in run.js `NAMES` and add its scene doc block to `SCENES` in make.py (one line per scene: ` name  {fields}  - what it shows`).
4. Test with a spec in teardown/tests/ and `node core/render/still.mjs page <times> --size 1080x1920`.
