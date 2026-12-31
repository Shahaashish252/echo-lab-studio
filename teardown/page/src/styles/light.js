// ROSHNI KA RAASTA (light path): glowing light beams in a cross-section. For topics whose story is light going out,
// bouncing, passing through or scattering, and a detector reading how much comes back (barcode, printer paper, oximeter,
// smartwatch heart rate, IR remote, washer turbidity, smoke alarm, auto brightness, line follower).
// Scenes: object · setup · change · graph · spectrum · formula · uses · limits · card
import { W, H, timeline, makeOverlay, wave, seg, eo, ss, clamp, fade, fitFont, hash, sceneObject, sceneFormula, sceneList, sceneCard, baseEvents, finish } from './common.js';

const SPEC = await (await fetch('job/spec.json')).json();
const TL = timeline(SPEC);
const cv = document.getElementById('ov'), g = cv.getContext('2d');
const TH = { badge: '✦ ROSHNI KA RAASTA', ink: '#ecebff', dim: 'rgba(236,235,255,.6)', acc: '#ffb347', acc2: '#7fd4ff', bad: '#ff5a6a', panel: 'rgba(255,255,255,.06)',
  glow: true, head: 'Inter', mono: 'JBMono', onAcc: '#1a0f00', hookKey: '#ffb347', lw: 5 };
const R = { x: 60, y: 330, w: 960, h: 1090 };
const OV = makeOverlay(g, SPEC, TL, TH);
const BEAM = { red: '#ff3b3b', ir: '#ff4fd8', green: '#3dff7a', laser: '#ff2020', white: '#fff3cf', blue: '#4f8bff', uv: '#b06bff', yellow: '#ffd23f' };
const MED = { paper: [.92, '#f4f1e8'], white: [.9, '#f4f1e8'], black: [.08, '#1a1a1f'], barcode: [.5, '#f4f1e8'], skin: [.45, '#e8a48a'], finger: [.35, '#e8a48a'],
  water: [.8, '#6fb6ff'], dirty: [.3, '#8a7a4a'], smoke: [.4, '#9a9aa8'], air: [1, 'rgba(0,0,0,0)'], none: [.04, 'rgba(0,0,0,0)'], glass: [.9, '#bfe9ff'], hand: [.6, '#e8a48a'], object: [.7, '#9aa4b8'] };
const medOf = (m) => MED[m] || MED.object;

function background(t) {
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#0a0820'); gr.addColorStop(1, '#05040f'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 120; i++) { const x = hash(i) * W, y = hash(i + 99) * H, a = .15 + .25 * (.5 + .5 * Math.sin(t * 1.3 + i)); g.fillStyle = `rgba(200,200,255,${a * .5})`; g.fillRect(x, y, 2, 2); }
}
// a beam along points; I = brightness 0..1; photons travel along it
function beam(pts, color, I, t, dashed) {
  if (I <= .01) return;
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; const base = g.globalAlpha;
  for (const [lw, a, b] of [[34, .10, 40], [14, .35, 26], [5, .95, 12]]) { g.strokeStyle = color; g.lineWidth = lw; g.shadowColor = color; g.shadowBlur = b; g.globalAlpha = base * a * I; if (dashed) g.setLineDash([26, 18]); g.lineDashOffset = -t * 120; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
  // photons
  const segs = []; let L = 0; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); segs.push([pts[i - 1], pts[i], L, d]); L += d; }
  g.setLineDash([]); g.globalAlpha = base * I; g.fillStyle = '#fff'; g.shadowColor = color; g.shadowBlur = 22;
  for (let p = 0; p < 6; p++) { const s = ((t * 340 + p * L / 6) % L); const sg = segs.find((q) => s >= q[2] && s <= q[2] + q[3]) || segs.at(-1); const u = (s - sg[2]) / sg[3]; g.beginPath(); g.arc(sg[0][0] + (sg[1][0] - sg[0][0]) * u, sg[0][1] + (sg[1][1] - sg[0][1]) * u, 8, 0, 7); g.fill(); }
  g.restore();
}
function emitter(x, y, ang, color, label) {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.fillStyle = '#20203a'; g.strokeStyle = TH.ink; g.lineWidth = 4; g.beginPath(); g.roundRect(-70, -36, 80, 72, 12); g.fill(); g.stroke();
  g.fillStyle = color; g.shadowColor = color; g.shadowBlur = 30; g.beginPath(); g.arc(18, 0, 26, -Math.PI / 2, Math.PI / 2); g.fill(); g.restore();
  tag(x, y - 70, label, color);
}
function detector(x, y, ang, label, reading, value) {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.fillStyle = '#20203a'; g.strokeStyle = TH.ink; g.lineWidth = 4; g.beginPath(); g.roundRect(-10, -40, 80, 80, 12); g.fill(); g.stroke();
  g.fillStyle = '#3a3a66'; g.beginPath(); g.roundRect(-14, -26, 22, 52, 6); g.fill(); g.restore();
  tag(x, y - 74, label, TH.acc2);
  // meter
  const mx = x > W / 2 ? x + 110 : x - 150, my = y - 150, mh = 300, r = clamp(reading);
  g.save(); g.fillStyle = 'rgba(255,255,255,.07)'; g.strokeStyle = TH.dim; g.lineWidth = 3; g.beginPath(); g.roundRect(mx, my, 44, mh, 12); g.fill(); g.stroke();
  const c = r > .5 ? TH.acc : r > .2 ? '#ffd23f' : TH.bad; g.fillStyle = c; g.shadowColor = c; g.shadowBlur = 20; g.beginPath(); g.roundRect(mx + 6, my + mh - 6 - (mh - 12) * r, 32, (mh - 12) * r, 8); g.fill();
  g.shadowBlur = 0; g.font = '700 30px JBMono'; g.fillStyle = TH.ink; g.textAlign = 'center'; g.fillText(value ?? Math.round(r * 100) + '%', mx + 22, my + mh + 44); g.restore();
}
function tag(x, y, text, color) {
  if (!text) return; g.save(); g.font = fitFont(g, 700, 34, 'Inter', text, 360); g.textAlign = 'center'; const w = g.measureText(text).width;
  g.fillStyle = 'rgba(10,8,32,.8)'; g.strokeStyle = color; g.lineWidth = 2; g.beginPath(); g.roundRect(x - w / 2 - 16, y - 36, w + 32, 50, 25); g.fill(); g.stroke();
  g.fillStyle = color; g.fillText(text, x, y); g.restore();
}
function medium(layout, m, x, y, w, h, t, alpha = 1) {
  if (alpha <= 0 || m === 'none' || m === 'air') return;
  const [, col] = medOf(m);
  g.save(); g.globalAlpha *= alpha; g.fillStyle = col; g.strokeStyle = TH.ink; g.lineWidth = 3;
  if (m === 'barcode') { g.fillRect(x, y, w, h); g.fillStyle = '#111'; for (let i = 0; i < 26; i++) if (hash(i * 3.1) > .4) g.fillRect(x + 10 + i * (w - 20) / 26, y + 6, (w - 20) / 26 * (hash(i) > .5 ? .9 : .45), h - 12); }
  else if (m === 'finger' || m === 'skin' || m === 'hand') {
    g.beginPath(); g.roundRect(x, y, w, h, Math.min(w, h) / 2.2); g.fill(); g.stroke();
    const pulse = .5 + .5 * Math.max(0, wave('ppg', t * .25, 1)); g.fillStyle = `rgba(180,20,40,${.55 + .3 * pulse})`;
    g.beginPath(); g.ellipse(x + w / 2, y + h * .62, w * .16 * (1 + .25 * pulse), h * .08 * (1 + .25 * pulse), 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,240,220,.5)'; g.beginPath(); g.ellipse(x + w / 2, y + h * .36, w * .12, h * .1, 0, 0, 7); g.fill();
  } else if (m === 'water' || m === 'dirty') {
    g.globalAlpha *= .55; g.fillRect(x, y, w, h); g.globalAlpha /= .55; g.strokeRect(x, y, w, h);
    if (m === 'dirty') { g.fillStyle = '#5a4a2a'; for (let i = 0; i < 70; i++) { g.beginPath(); g.arc(x + hash(i) * w, y + hash(i + 50) * h + Math.sin(t + i) * 4, 4 + hash(i + 9) * 5, 0, 7); g.fill(); } }
  } else if (m === 'smoke') { for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(180,180,200,.25)'; g.beginPath(); g.arc(x + hash(i) * w, y + ((hash(i + 7) * h - t * 30 * (1 + hash(i))) % h + h) % h, 14 + hash(i + 3) * 20, 0, 7); g.fill(); } }
  else { g.fillRect(x, y, w, h); g.strokeRect(x, y, w, h); }
  g.restore();
}

// the optical bench: a layout plus the current medium and reading (change scenes animate them)
let BENCH = null;
function benchFor(sc) {   // the setup a scene shows: its own, or the last setup before it, changed
  let base = null; const chain = [];
  for (const s of TL.scenes) { if (s.t0 > sc.t0) break; if (s.do === 'setup') { base = s; chain.length = 0; } else if (s.do === 'change' && base) chain.push(s); }
  return base ? { base, chain } : null;
}
function drawBench(sc, t) {
  const b = benchFor(sc); if (!b) return;
  const B = b.base, k = t - B.t0, lay = B.layout || 'reflect', col = BEAM[B.emitter] || BEAM.red, dashed = B.emitter === 'ir';
  let med = B.medium || 'paper', prev = med, read = B.reading ?? medOf(med)[0], prevRead = read, mix = 1, lab = '';
  for (const c of b.chain) { prev = med; prevRead = read; med = c.to || med; read = c.reading ?? medOf(med)[0]; lab = c.label || ''; mix = ss(seg(t, c.t0 + .2, c.t0 + 1.0)); }
  const cur = mix < 1 ? prevRead + (read - prevRead) * mix : read;
  const on = eo(seg(k, .5, 1.1)), scanX = (med === 'barcode' || B.medium === 'barcode') ? .5 + .42 * Math.sin(t * 1.6) : .5;
  let r = cur; if (med === 'barcode') r = hash(Math.floor((scanX * .9 + .05) * 26) * 3.1) > .4 ? .1 : .9;
  if (med === 'finger' || med === 'skin') r = cur * (.82 + .18 * wave('ppg', t * .25, 1));
  g.save(); g.globalAlpha = eo(seg(k, 0, .4));
  if (lay === 'reflect') {
    const E = [270, 770], D = [810, 770], sy = 1270, Hp = [R.x + 120 + (R.w - 240) * scanX, sy];
    if (mix < 1) medium(lay, prev, 170, sy, 740, 70, t, 1 - mix); medium(lay, med, 170, sy, 740, 70, t, mix);
    beam([E, Hp], col, on, t, dashed);
    if (r > .06) beam([Hp, D], col, on * r, t + .3, dashed); else beam([Hp, [Hp[0] + (Hp[0] - E[0]) * .35, sy + 200]], col, on * .5, t, dashed);
    emitter(E[0], E[1], Math.atan2(Hp[1] - E[1], Hp[0] - E[0]), col, B.emitterLabel); detector(D[0], D[1], Math.atan2(Hp[1] - D[1], Hp[0] - D[0]), B.detectorLabel, r * on, B.value);
  } else if (lay === 'through') {
    const y = 930, E = [170, y], D = [880, y], mx = 390, mw = 300;
    if (mix < 1) medium(lay, prev, mx, y - 230, mw, 460, t, 1 - mix); medium(lay, med, mx, y - 230, mw, 460, t, mix);
    beam([[E[0] + 30, y], [mx + mw / 2, y]], col, on, t, dashed); beam([[mx + mw / 2, y], [D[0] - 20, y]], col, on * Math.max(.05, r), t + .2, dashed);
    emitter(E[0], E[1], 0, col, B.emitterLabel); detector(D[0], D[1], Math.PI, B.detectorLabel, r * on, B.value);
  } else {   // scatter: the straight beam misses the detector; only particles send light up into it
    const y = 1100, E = [150, y], D = [540, 700], cx = 300, cw = 520;
    g.strokeStyle = TH.dim; g.lineWidth = 3; g.strokeRect(cx, y - 160, cw, 320);
    if (mix < 1) medium(lay, prev, cx, y - 160, cw, 320, t, 1 - mix); medium(lay, med, cx, y - 160, cw, 320, t, mix);
    beam([[E[0] + 30, y], [930, y]], col, on, t, dashed);
    const sct = clamp(1 - r) * on; for (let i = 0; i < 4; i++) beam([[cx + 120 + i * 90, y], [D[0] - 30 + i * 20, D[1] + 50]], col, sct * .7, t + i * .2, dashed);
    emitter(E[0], E[1], 0, col, B.emitterLabel); detector(D[0], D[1], Math.PI / 2, B.detectorLabel, sct, B.value);
  }
  if (dashed && on > .5) tag(W / 2, R.y + 70, 'IR: aankh ko nahi dikhta', col);
  if (lab && mix > .3) { g.globalAlpha = mix; tag(W / 2, R.y + R.h - 20, lab, TH.acc); }
  g.restore();
}
function sceneGraph(sc, t) {
  const k = t - sc.t0, x0 = R.x + 40, x1 = R.x + R.w - 40, y0 = R.y + 160, y1 = R.y + R.h - 160, cy = (y0 + y1) / 2, amp = (y1 - y0) * .38;
  g.save(); g.strokeStyle = TH.dim; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0, y1); g.lineTo(x1, y1); g.stroke();
  g.font = '600 30px JBMono'; g.fillStyle = TH.dim; g.textAlign = 'left'; g.fillText(sc.yLabel || 'roshni →', x0 + 10, y0 - 20); g.textAlign = 'right'; g.fillText(sc.xLabel || 'samay →', x1, y1 + 50);
  const col = BEAM[sc.color] || TH.acc, rv = eo(seg(k, .2, 1.8)), n = 500, sh = sc.shape || 'ppg', f = +sc.freq || 4;
  g.strokeStyle = col; g.lineWidth = 6; g.shadowColor = col; g.shadowBlur = 22; g.beginPath();
  for (let i = 0; i <= n * rv; i++) { const u = i / n, x = x0 + (x1 - x0) * u, y = cy - amp * wave(sh, u, f); i ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke(); g.shadowBlur = 0;
  if (sc.label && rv > .6) { g.globalAlpha = fade(k, 1.2); tag(W / 2, y0 + 10, sc.label, col); }
  g.restore();
}
function sceneSpectrum(sc, t) {
  const k = t - sc.t0, x0 = R.x + 30, x1 = R.x + R.w - 30, y = R.y + R.h * .46, h = 150, lo = 380, hi = 1100, X = (nm) => x0 + (x1 - x0) * (nm - lo) / (hi - lo);
  g.save(); g.globalAlpha = eo(seg(k, 0, .5));
  const gr = g.createLinearGradient(X(380), 0, X(750), 0); ['#7a00ff', '#0040ff', '#00c8ff', '#00ff60', '#ffee00', '#ff8000', '#ff0000'].forEach((c, i) => gr.addColorStop(i / 6, c));
  g.fillStyle = gr; g.fillRect(X(380), y, X(750) - X(380), h);
  g.fillStyle = '#2a0a22'; g.fillRect(X(750), y, x1 - X(750), h); g.strokeStyle = 'rgba(255,79,216,.35)'; g.lineWidth = 3; for (let x = X(750); x < x1; x += 22) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 30, y + h); g.stroke(); }
  g.font = '700 32px Inter'; g.fillStyle = TH.ink; g.textAlign = 'center'; g.fillText('DIKHTA HAI', (X(380) + X(750)) / 2, y + h + 100); g.fillStyle = BEAM.ir; g.fillText('IR: NAHI DIKHTA', (X(750) + x1) / 2, y + h + 100);
  g.font = '500 28px JBMono'; g.fillStyle = TH.dim; for (const nm of [400, 500, 600, 700, 800, 900, 1000]) g.fillText(nm, X(nm), y + h + 40);
  const nm = clamp(+sc.nm || 940, lo, hi), mk = back2(seg(k, .6, 1.1)), mx = X(nm);
  g.globalAlpha = clamp(mk); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(mx, y - 4); g.lineTo(mx - 22, y - 50); g.lineTo(mx + 22, y - 50); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.moveTo(mx, y); g.lineTo(mx, y + h); g.stroke();
  tag(clamp(mx, 220, W - 220), y - 90, sc.label || `${nm} nm`, '#fff');
  g.restore();
}
const back2 = (x) => { x = clamp(x) - 1; return 1 + x * x * (2.8 * x + 1.8); };

const DRAW = { object: (sc, t) => sceneObject(g, sc, t, TH, R), setup: drawBench, change: drawBench, graph: sceneGraph, spectrum: sceneSpectrum,
  formula: (sc, t) => sceneFormula(g, sc, t, TH, R), uses: (sc, t) => sceneList(g, sc, t, TH, R, false), limits: (sc, t) => sceneList(g, sc, t, TH, R, true),
  card: (sc, t) => sceneCard(g, sc, t, TH, R, SPEC) };
const EV = baseEvents(TL);
for (const sc of TL.scenes) if (sc.do === 'setup') EV.push({ t: sc.t0 + .5, type: 'zip' }); else if (sc.do === 'change') EV.push({ t: sc.t0 + .2, type: 'ping' });
finish(EV, TL, (t) => {
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.shadowBlur = 0;
  background(t);
  const sc = TL.at(t), into = eo(seg(t, sc.t0, sc.t0 + .35)), out = 1 - fade(t, sc.t1 - .2, .2);
  const keep = ['setup', 'change'].includes(sc.do) && TL.scenes[sc.i + 1] && TL.scenes[sc.i + 1].do === 'change';
  const keepIn = sc.do === 'change';
  g.save(); g.globalAlpha = Math.min(keepIn ? 1 : into, keep ? 1 : out); if (!keepIn) g.translate(0, (1 - into) * 40);
  (DRAW[sc.do] || drawBench)(sc, t); g.restore();
  if (!OV.hook(t)) OV.header(t, sc);
  OV.subs(t);
});
await document.fonts.ready;
window.render(Number(new URLSearchParams(location.search).get('t') || 0));
window.READY = true;
