// GARMI KA KHEL (heat): a thermal-camera look. For topics whose story is temperature: bimetal thermostats (kettle, iron,
// fridge, heater), thermistors / temperature sensors, fever guns, overheating protection, humidity + heat.
// Scenes: object · heatmap · bimetal · resistance · particles · graph · formula · uses · limits · card
import { W, H, timeline, makeOverlay, seg, eo, ss, back, clamp, fade, fitFont, hash, drawGlyph, glyphName, sceneObject, sceneFormula, sceneList, sceneCard, sceneGraph, baseEvents, finish, num } from './common.js';

const SPEC = await (await fetch('job/spec.json')).json();
const TL = timeline(SPEC);
const cv = document.getElementById('ov'), g = cv.getContext('2d');
const TH = { badge: '♨ GARMI KA KHEL', ink: '#fff1e6', dim: 'rgba(255,225,200,.6)', acc: '#ff8a1f', acc2: '#ffd23f', bad: '#ff3b5c', panel: 'rgba(255,138,31,.08)',
  glow: true, head: 'Inter', mono: 'JBMono', onAcc: '#1a0800', hookKey: '#ffd23f', lw: 5 };
const R = { x: 60, y: 330, w: 960, h: 1090 };
const OV = makeOverlay(g, SPEC, TL, TH);
// ironbow thermal palette, h = 0 (cold) .. 1 (hot)
const IRON = [[0, [8, 4, 30]], [.2, [70, 10, 120]], [.4, [180, 20, 110]], [.6, [240, 80, 30]], [.8, [255, 180, 20]], [1, [255, 250, 210]]];
function iron(h, a = 1) { h = clamp(h); let i = 0; while (i < IRON.length - 2 && h > IRON[i + 1][0]) i++; const [h0, c0] = IRON[i], [h1, c1] = IRON[i + 1], u = (h - h0) / (h1 - h0); return `rgba(${c0.map((c, j) => Math.round(c + (c1[j] - c) * u)).join(',')},${a})`; }

function background(t) {
  const gr = g.createRadialGradient(W / 2, H * .45, 60, W / 2, H * .5, H * .8); gr.addColorStop(0, '#1c0a14'); gr.addColorStop(1, '#070205'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // colour scale on the right edge
  for (let i = 0; i < 300; i++) { g.fillStyle = iron(1 - i / 300); g.fillRect(W - 46, 380 + i * 3, 18, 3); }
  g.font = '600 22px JBMono'; g.fillStyle = TH.dim; g.textAlign = 'right'; g.fillText('HOT', W - 54, 396); g.fillText('COLD', W - 54, 1276);
}
function tag(x, y, text, color) {
  if (!text) return; g.save(); g.font = fitFont(g, 700, 34, 'Inter', text, 420); g.textAlign = 'center'; const w = g.measureText(text).width;
  g.fillStyle = 'rgba(20,6,10,.85)'; g.strokeStyle = color; g.lineWidth = 2; g.beginPath(); g.roundRect(x - w / 2 - 16, y - 36, w + 32, 50, 25); g.fill(); g.stroke();
  g.fillStyle = color; g.fillText(text, x, y); g.restore();
}
function thermo(x, y, h, text) {   // a thermometer readout
  g.save(); g.strokeStyle = TH.ink; g.lineWidth = 4; g.fillStyle = 'rgba(255,255,255,.06)';
  g.beginPath(); g.roundRect(x - 22, y - 300, 44, 300, 22); g.fill(); g.stroke(); g.beginPath(); g.arc(x, y + 20, 38, 0, 7); g.fillStyle = iron(h); g.fill(); g.stroke();
  g.fillStyle = iron(h); g.shadowColor = iron(h); g.shadowBlur = 20; g.beginPath(); g.roundRect(x - 12, y - 290 * h, 24, 290 * h + 10, 12); g.fill();
  g.shadowBlur = 0; g.font = '800 54px JBMono'; g.fillStyle = TH.ink; g.textAlign = 'center'; g.fillText(text, x, y - 330); g.restore();
}
const tempText = (a, b, u, unit, sc) => { if (!/\d/.test(String(sc?.from ?? '') + String(sc?.to ?? ''))) return ''; const v = a + (b - a) * u; return Math.round(v) + (unit || '°C'); };   // no researched temperature: no number
const unitOf = (s) => (String(s || '').match(/°\s*[CF]|K\b/) || ['°C'])[0].replace(/\s/g, '');

function sceneHeatmap(sc, t) {
  const k = t - sc.t0, u = ss(seg(k, .4, Math.max(2, (sc.t1 - sc.t0) * .8))), cx = W / 2 - 60, cy = 860, s = 560;
  const hot = sc.hot || [.5, .5], hx = cx + (hot[0] - .5) * s, hy = cy + (hot[1] - .5) * s;
  for (let i = 6; i >= 1; i--) { const r = (80 + i * 55) * (.5 + .7 * u); g.fillStyle = iron(u * (1 - i / 8) + .12, .35); g.beginPath(); g.arc(hx, hy, r, 0, 7); g.fill(); }
  g.save(); g.shadowColor = iron(.7); g.shadowBlur = 14; drawGlyph(g, glyphName(sc.glyph), cx, cy, s, { color: iron(.35 + .6 * u), lw: 7, k: eo(seg(k, 0, .7)) }); g.restore();
  const a = num(sc.from, 25), b = num(sc.to, 100); thermo(W - 200, 1180, .15 + .8 * u, tempText(a, b, u, unitOf(sc.to), sc));
  if (sc.label) tag(W / 2, 1380, sc.label, TH.acc);
}
function sceneBimetal(sc, t) {
  const k = t - sc.t0, span = Math.max(2.4, (sc.t1 - sc.t0) * .85), heat = ss(seg(k, .3, span)), snapAt = clamp(+sc.snapAt || .7, .3, .95);
  const snapped = heat >= snapAt, bend = snapped ? 1 : .35 * heat / snapAt, snapK = snapped ? back(seg(heat, snapAt, snapAt + .05)) : 0;
  const x0 = 220, y0 = 900, L = 560, curv = (snapped ? -.0009 * (.6 + .4 * snapK) : .0009 * bend * 1.6);
  // anchor
  g.save(); g.fillStyle = '#3a2a2a'; g.fillRect(x0 - 60, y0 - 90, 60, 180); g.restore();
  const pts = (off) => { const out = []; for (let i = 0; i <= 60; i++) { const x = L * i / 60, y = curv * x * x; const ang = Math.atan(2 * curv * x); out.push([x0 + x - Math.sin(ang) * off, y0 + y + Math.cos(ang) * off]); } return out; };
  const strip = (off, col, lab) => { const p = pts(off); g.strokeStyle = col; g.lineWidth = 26; g.lineCap = 'butt'; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); return p; };
  g.save(); g.shadowColor = iron(.4 + .6 * heat); g.shadowBlur = 30 * heat;
  const top = strip(-13, sc.topColor || '#d9a441'), bot = strip(13, sc.bottomColor || '#9aa6b8'); g.restore();
  g.save(); g.globalAlpha = .45 * heat; strip(0, iron(.3 + .7 * heat)); g.restore();
  tag(x0 + 170, top[20][1] - 60, sc.top || 'Brass: zyada phailta', '#ffcf6b'); tag(x0 + 170, bot[20][1] + 90, sc.bottom || 'Steel: kam phailta', '#c8d2e0');
  // the switch contact at the tip: closed (circuit on) until the snap
  const tip = top.at(-1), cx = x0 + L + 30, cy = y0 - 10;
  g.save(); g.fillStyle = snapped ? '#555' : TH.acc2; g.shadowColor = TH.acc2; g.shadowBlur = snapped ? 0 : 30; g.beginPath(); g.arc(cx, cy + 40, 22, 0, 7); g.fill(); g.restore();
  g.save(); g.strokeStyle = TH.ink; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, cy + 62); g.lineTo(cx, cy + 200); g.stroke(); g.restore();
  tag(cx - 40, cy + 260, snapped ? 'CIRCUIT OFF' : 'CIRCUIT ON', snapped ? TH.bad : TH.acc2);
  if (snapped && seg(heat, snapAt, snapAt + .12) < 1) { g.save(); g.font = '900 110px Inter'; g.fillStyle = TH.acc2; g.textAlign = 'center'; g.globalAlpha = 1 - seg(heat, snapAt + .04, snapAt + .12); g.fillText('CLICK!', W / 2, 600); g.restore(); }
  const a = num(sc.from, 25), b = num(sc.to, 100); thermo(W - 200, 760, .15 + .8 * heat, tempText(a, b, heat, unitOf(sc.to), sc));
  if (sc.label) tag(W / 2, 1390, sc.label, TH.acc);
}
function sceneResistance(sc, t) {
  const k = t - sc.t0, u = ss(seg(k, .4, Math.max(2, (sc.t1 - sc.t0) * .8))), ntc = (sc.kind || 'ntc') === 'ntc';
  g.save(); drawGlyph(g, 'thermo', 300, 860, 520, { color: iron(.3 + .65 * u), lw: 7 }); g.restore();
  const bar = (x, h, col, lab, val) => { g.save(); g.fillStyle = 'rgba(255,255,255,.06)'; g.strokeStyle = TH.dim; g.lineWidth = 3; g.beginPath(); g.roundRect(x, 520, 120, 640, 16); g.fill(); g.stroke();
    g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 20; g.beginPath(); g.roundRect(x + 10, 1150 - 620 * h, 100, 620 * h, 10); g.fill(); g.shadowBlur = 0;
    g.font = '700 32px Inter'; g.fillStyle = TH.ink; g.textAlign = 'center'; g.fillText(lab, x + 60, 1210); g.font = '800 40px JBMono'; g.fillText(val, x + 60, 490); g.restore(); };
  const rh = ntc ? 1 - .8 * u : .2 + .8 * u;
  bar(560, .15 + .8 * u, iron(.3 + .65 * u), 'GARMI', sc.tempLabel || '');
  bar(780, rh, TH.acc2, 'RESISTANCE', sc.resLabel || '');
  g.save(); g.font = '900 120px Inter'; g.fillStyle = TH.acc; g.textAlign = 'center'; g.globalAlpha = fade(k, 1, .4); g.fillText(ntc ? '↑ ↓' : '↑ ↑', 780, 1330); g.restore();
  if (sc.label) tag(W / 2, 1390, sc.label, TH.acc);
}
function sceneParticles(sc, t) {
  const k = t - sc.t0, u = ss(seg(k, .4, Math.max(2, (sc.t1 - sc.t0) * .8))), bx = 150, by = 500, bw = 640, bh = 720;
  g.save(); g.strokeStyle = TH.ink; g.lineWidth = 4; g.strokeRect(bx, by, bw, bh);
  for (let i = 0; i < 46; i++) {
    const sp = 1 + 5 * u, ph = hash(i) * 100, x = bx + 30 + (bw - 60) * (.5 + .5 * Math.sin(t * sp * (.6 + hash(i + 1)) + ph)), y = by + 30 + (bh - 60) * (.5 + .5 * Math.sin(t * sp * (.5 + hash(i + 2)) + ph * 1.7));
    g.fillStyle = iron(.25 + .7 * u); g.shadowColor = iron(.6); g.shadowBlur = 10 * u; g.beginPath(); g.arc(x, y, 16, 0, 7); g.fill();
  }
  g.restore();
  const a = num(sc.from, 25), b = num(sc.to, 100); thermo(W - 200, 1180, .15 + .8 * u, tempText(a, b, u, unitOf(sc.to), sc));
  if (sc.label) tag(W / 2, 1390, sc.label, TH.acc);
}

const DRAW = { object: (sc, t) => sceneObject(g, sc, t, TH, R), heatmap: sceneHeatmap, bimetal: sceneBimetal, resistance: sceneResistance, particles: sceneParticles,
  graph: (sc, t) => sceneGraph(g, sc, t, TH, R), formula: (sc, t) => sceneFormula(g, sc, t, TH, R), uses: (sc, t) => sceneList(g, sc, t, TH, R, false),
  limits: (sc, t) => sceneList(g, sc, t, TH, R, true), card: (sc, t) => sceneCard(g, sc, t, TH, R, SPEC) };
const EV = baseEvents(TL);
for (const sc of TL.scenes) if (sc.do === 'bimetal') { const span = Math.max(2.4, (sc.t1 - sc.t0) * .85), snapAt = clamp(+sc.snapAt || .7, .3, .95); let lo = 0, hi = span; for (let j = 0; j < 30; j++) { const m = (lo + hi) / 2; if (ss(seg(m, .3, span)) < snapAt) lo = m; else hi = m; } EV.push({ t: sc.t0 + hi, type: 'stamp' }); }
finish(EV, TL, (t) => {
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.shadowBlur = 0;
  background(t);
  const sc = TL.at(t), into = eo(seg(t, sc.t0, sc.t0 + .35)), out = 1 - fade(t, sc.t1 - .2, .2);
  g.save(); g.globalAlpha = Math.min(into, out); g.translate(0, (1 - into) * 50);
  (DRAW[sc.do] || sceneHeatmap)(sc, t); g.restore();
  // heat shimmer on scene change
  const sh = 1 - seg(t, sc.t0, sc.t0 + .3); if (sc.i && sh > 0) { g.fillStyle = `rgba(255,138,31,${.16 * sh})`; g.fillRect(0, 330, W, 1090); }
  if (!OV.hook(t)) OV.header(t, sc);
  OV.subs(t);
});
await document.fonts.ready;
window.render(Number(new URLSearchParams(location.search).get('t') || 0));
window.READY = true;
