// The 2D film runner. spec.look (designed per video by the art director) gives the palette/background/type/texture/transitions;
// spec.scenes may use ANY scene type from any module (signal, light, motion, field, heat + the shared ones), so each video
// is its own combination. A spec with only style "signal"/"light"/... and no look renders that module's original preset look.
import { timeline, makeOverlay, sceneObject, sceneFormula, sceneList, sceneCard, sceneGraph, baseEvents, finish } from './common.js';
import { themeFrom, paint, texture, transition, overlayFx } from './looks.js';

const SPEC = await (await fetch('job/spec.json')).json();
const TL = timeline(SPEC);
const g = document.getElementById('ov').getContext('2d');
const NAMES = ['signal', 'light', 'motion', 'field', 'heat'];
const MODS = Object.fromEntries(await Promise.all(NAMES.map(async (n) => [n, await import(`./${n}.js`)])));
const PRESET_FX = { signal: 'flash', light: 'rise', motion: 'glitch', field: 'zoom', heat: 'rise' };
const preset = !SPEC.look && NAMES.includes(SPEC.style) ? SPEC.style : null;
const LOOK = SPEC.look || { transition: PRESET_FX[preset] || 'slide', texture: preset === 'signal' ? 'none' : 'vignette' };
const TH = preset ? { ...MODS[preset].THEME } : themeFrom(LOOK);
const R = { x: 60, y: 330, w: 960, h: 1090 };
const ctx = { g, TH, TL, SPEC, R };
const made = Object.fromEntries(NAMES.map((n) => [n, MODS[n].make(ctx)]));
const RS = preset && made[preset].R ? made[preset].R : R;   // the signal preset keeps shared scenes inside its scope screen

const DRAW = { object: (sc, t) => sceneObject(g, sc, t, TH, RS), formula: (sc, t) => sceneFormula(g, sc, t, TH, RS),
  uses: (sc, t) => sceneList(g, sc, t, TH, RS, false), limits: (sc, t) => sceneList(g, sc, t, TH, RS, true),
  card: (sc, t) => sceneCard(g, sc, t, TH, RS, SPEC), graph: (sc, t) => sceneGraph(g, sc, t, TH, RS) };
for (const n of NAMES) Object.assign(DRAW, made[n].DRAW);
const bg = preset ? made[preset].bg : (t) => paint(g, LOOK, TH, t);
const after = preset ? made[preset].after : (t) => texture(g, LOOK, t);
const OV = makeOverlay(g, SPEC, TL, TH);

const EV = baseEvents(TL);
for (const n of NAMES) made[n].events(EV);
finish(EV, TL, (t) => {
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.shadowBlur = 0;
  bg(t);
  const sc = TL.at(t), next = TL.scenes[sc.i + 1];
  const cont = sc.do === 'change', keep = next && next.do === 'change';   // a "change" continues the scene before it
  const tr = transition(LOOK, t, sc, cont, keep);
  g.save(); g.globalAlpha = tr.alpha; tr.apply(g);
  (DRAW[sc.do] || DRAW.object)(sc, t);
  g.restore(); g.globalAlpha = 1; g.shadowBlur = 0;
  overlayFx(g, LOOK, TH, t, sc, tr.a);
  if (after) after(t);
  if (!OV.hook(t)) OV.header(t, sc);
  OV.subs(t);
});
await document.fonts.ready;
window.render(Number(new URLSearchParams(location.search).get('t') || 0));
window.READY = true;
