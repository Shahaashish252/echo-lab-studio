// CHUMBAK KI DUNIYA (magnetic field): animated field lines around coils and magnets. For topics whose story is an invisible
// magnetic field doing work: induction cooking, wireless charging, RFID/NFC/FASTag/metro card, anti-theft gates, Hall
// sensors (flip cover, speedometer), reed switches, transformers, metal detectors.
// Scenes: object · coil · induce · magnet · gate · graph · formula · uses · limits · card
import { W, H, timeline, makeOverlay, seg, eo, ss, clamp, fade, fitFont, hash, drawGlyph, glyphName, sceneObject, sceneFormula, sceneList, sceneCard, sceneGraph, baseEvents, finish } from './common.js';

const SPEC = await (await fetch('job/spec.json')).json();
const TL = timeline(SPEC);
const cv = document.getElementById('ov'), g = cv.getContext('2d');
const TH = { badge: '⟲ CHUMBAK KI DUNIYA', ink: '#eef0ff', dim: 'rgba(200,205,255,.6)', acc: '#b98cff', acc2: '#3df5c8', bad: '#ff5470', panel: 'rgba(185,140,255,.08)',
  glow: true, head: 'Inter', mono: 'JBMono', onAcc: '#120428', hookKey: '#3df5c8', lw: 5 };
const R = { x: 60, y: 330, w: 960, h: 1090 };
const OV = makeOverlay(g, SPEC, TL, TH);
const FL = '#9d7bff', CUR = '#3df5c8', HOT = '#ff6a2a';

function background(t) {
  const gr = g.createRadialGradient(W / 2, H * .45, 60, W / 2, H * .5, H * .8); gr.addColorStop(0, '#1a1240'); gr.addColorStop(1, '#06040f'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(185,140,255,.10)'; for (let x = 30; x < W; x += 60) for (let y = 320; y < 1440; y += 60) { g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); }
}
// dipole field lines around (cx, cy), axis vertical; dir = +1/-1 flow direction; I = brightness; spread scales the loops
function field(cx, cy, I, t, dir = 1, spread = 1, n = 6, squash = 1) {
  if (I <= .01) return;
  g.save(); g.lineCap = 'round';
  for (let i = 1; i <= n; i++) {
    const L = (70 + i * 62) * spread;
    for (const sd of [-1, 1]) {
      g.beginPath();
      for (let j = 0; j <= 80; j++) { const th = .12 + (Math.PI - .24) * j / 80, r = L * Math.sin(th) ** 2, x = cx + sd * r * Math.sin(th), y = cy - r * Math.cos(th) * squash; j ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.strokeStyle = FL; g.globalAlpha = I * (1 - i / (n + 2)) * .9; g.lineWidth = 4; g.shadowColor = FL; g.shadowBlur = 14;
      g.setLineDash([22, 16]); g.lineDashOffset = -dir * sd * t * 90; g.stroke();
    }
  }
  g.restore();
}
function coilAt(cx, cy, w, turns, cur, label, phase = 0) {
  g.save(); const r = 20, step = w / turns;
  g.strokeStyle = '#d98b3a'; g.lineWidth = 4; g.fillStyle = '#2a1a0a';
  for (let i = 0; i < turns; i++) {
    const x = cx - w / 2 + step * (i + .5);
    for (const [y, sign] of [[cy, 1]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); }
    const s = Math.sign(Math.sin(phase)) || 1, into = (i % 2 === 0) === (s > 0);
    g.strokeStyle = CUR; g.fillStyle = CUR; g.globalAlpha = Math.abs(cur);
    if (into) { g.beginPath(); g.moveTo(x - 9, cy - 9); g.lineTo(x + 9, cy + 9); g.moveTo(x + 9, cy - 9); g.lineTo(x - 9, cy + 9); g.stroke(); } else { g.beginPath(); g.arc(x, cy, 6, 0, 7); g.fill(); }
    g.globalAlpha = 1; g.strokeStyle = '#d98b3a'; g.fillStyle = '#2a1a0a';
  }
  if (label) tag(cx, cy + 80, label, '#ffb36b');
  g.restore();
}
function tag(x, y, text, color) {
  if (!text) return; g.save(); g.font = fitFont(g, 700, 34, 'Inter', text, 420); g.textAlign = 'center'; const w = g.measureText(text).width;
  g.fillStyle = 'rgba(10,6,30,.85)'; g.strokeStyle = color; g.lineWidth = 2; g.beginPath(); g.roundRect(x - w / 2 - 16, y - 36, w + 32, 50, 25); g.fill(); g.stroke();
  g.fillStyle = color; g.fillText(text, x, y); g.restore();
}
// current dots flowing around a rectangular loop
function loopCurrent(x, y, w, h, I, t, color = CUR) {
  if (I <= .01) return; const P = 2 * (w + h);
  g.save(); g.strokeStyle = color; g.globalAlpha = .5 * I; g.lineWidth = 4; g.strokeRect(x, y, w, h); g.globalAlpha = I; g.fillStyle = '#fff'; g.shadowColor = color; g.shadowBlur = 18;
  for (let i = 0; i < 10; i++) { let s = ((t * 260 + i * P / 10) % P); let px, py; if (s < w) { px = x + s; py = y; } else if ((s -= w) < h) { px = x + w; py = y + s; } else if ((s -= h) < w) { px = x + w - s; py = y + h; } else { s -= w; px = x; py = y + h - s; } g.beginPath(); g.arc(px, py, 7, 0, 7); g.fill(); }
  g.restore();
}

function sceneCoil(sc, t) {
  const k = t - sc.t0, ac = (sc.current || 'ac') === 'ac', on = eo(seg(k, .3, 1)), ph = t * 2 * Math.PI * .8;
  const I = on * (ac ? .55 + .45 * Math.abs(Math.sin(ph)) : 1), dir = ac ? Math.sign(Math.sin(ph)) || 1 : 1;
  field(W / 2, 900, I, t, dir, 1.1, 6);
  coilAt(W / 2, 900, 560, 8, on, sc.coilLabel || 'COIL', ph);
  if (ac && on > .5) { g.save(); g.font = '800 40px JBMono'; g.textAlign = 'center'; g.fillStyle = TH.acc2; g.fillText(dir > 0 ? '⟳  N ↑' : '⟲  N ↓', W / 2, 500); g.restore(); }
  if (sc.label) tag(W / 2, 1340, sc.label, TH.acc);
}
function sceneInduce(sc, t) {
  const k = t - sc.t0, on = eo(seg(k, .3, 1)), ph = t * 2 * Math.PI * .8, I = on * (.6 + .4 * Math.abs(Math.sin(ph))), tx = 1180, rx = 700;
  const tgt = sc.target || 'coil';
  field(W / 2, tx, I, t, Math.sign(Math.sin(ph)) || 1, 1.2, 6, 2.6);
  coilAt(W / 2, tx, 520, 7, on, sc.txLabel || 'TRANSMIT COIL', ph);
  const got = eo(seg(k, .9, 1.6));
  if (tgt === 'pan') {   // eddy currents swirling in the pan base, which heats up
    g.save(); const heat = ss(seg(k, 1.2, 3.5));
    const hg = g.createLinearGradient(0, rx - 60, 0, rx + 60); hg.addColorStop(0, '#3a3a48'); hg.addColorStop(1, `rgba(255,${120 - 60 * heat},40,${.4 + .6 * heat})`);
    g.fillStyle = hg; g.strokeStyle = TH.ink; g.lineWidth = 4; g.beginPath(); g.roundRect(W / 2 - 330, rx - 50, 660, 100, 14); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(W / 2 - 330, rx - 50); g.lineTo(W / 2 - 360, rx - 260); g.moveTo(W / 2 + 330, rx - 50); g.lineTo(W / 2 + 360, rx - 260); g.stroke();
    for (let i = 0; i < 4; i++) { const ex = W / 2 - 240 + i * 160; g.save(); g.translate(ex, rx); g.strokeStyle = CUR; g.globalAlpha = got; g.lineWidth = 4; g.shadowColor = CUR; g.shadowBlur = 14; g.setLineDash([16, 10]); g.lineDashOffset = -t * 80 * (i % 2 ? 1 : -1); g.beginPath(); g.ellipse(0, 0, 60, 26, 0, 0, 7); g.stroke(); g.restore(); }
    if (heat > .1) { g.globalAlpha = heat; g.strokeStyle = HOT; g.lineWidth = 5; for (let i = 0; i < 5; i++) { const x = W / 2 - 220 + i * 110, o = (t * 60 + i * 30) % 120; g.beginPath(); g.moveTo(x, rx - 70 - o); g.quadraticCurveTo(x + 20, rx - 100 - o, x, rx - 130 - o); g.stroke(); } }
    g.restore(); tag(W / 2, rx - 300, sc.rxLabel || 'Bartan garam', HOT);
  } else {   // a receiver coil whose loop current lights a load
    coilAt(W / 2, rx, 420, 6, got, null, ph + Math.PI);
    loopCurrent(W / 2 - 210, rx - 230, 420, 200, got, t);
    const lx = W / 2, ly = rx - 230; g.save(); g.fillStyle = got > .5 ? '#fff6c0' : '#333'; g.shadowColor = '#ffe066'; g.shadowBlur = 50 * got; g.beginPath(); g.arc(lx, ly, 34, 0, 7); g.fill(); g.restore();
    drawGlyph(g, glyphName(tgt === 'coil' ? 'chip' : tgt), W / 2 + 300, rx - 160, 170, { color: TH.ink, lw: 4 });
    tag(W / 2, rx - 300, sc.rxLabel || 'Power mila!', CUR);
  }
  if (sc.gapLabel) tag(160, (tx + rx) / 2, sc.gapLabel, TH.dim);
  if (sc.label) tag(W / 2, 1390, sc.label, TH.acc);
}
function sceneMagnet(sc, t) {
  const k = t - sc.t0, mode = sc.motion || 'pass', sy = 1000;
  const mx = mode === 'near' ? W / 2 + 330 - 250 * ss(seg(k, .4, 1.6)) : W / 2 + 430 * Math.sin((k - .4) * 1.3), my = mode === 'near' ? 640 : 720;
  const d = Math.hypot(mx - W / 2, my - sy), near = clamp(1 - (d - 280) / 260);
  g.save(); g.translate(mx, my); g.rotate(Math.PI / 2); g.translate(-mx, -my); field(mx, my, eo(seg(k, 0, .5)), t, 1, .8, 5); g.restore();
  g.save(); g.fillStyle = TH.bad; g.fillRect(mx - 110, my - 34, 110, 68); g.fillStyle = '#4f8bff'; g.fillRect(mx, my - 34, 110, 68);
  g.font = '800 40px Inter'; g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText('N', mx - 55, my + 14); g.fillText('S', mx + 55, my + 14); g.restore();
  const sens = sc.sensor || 'hall';
  g.save(); g.fillStyle = near > .5 ? TH.acc2 : '#1d1840'; g.shadowColor = TH.acc2; g.shadowBlur = 60 * near; g.strokeStyle = TH.ink; g.lineWidth = 4;
  g.beginPath(); g.roundRect(W / 2 - 60, sy - 50, 120, 100, 12); g.fill(); g.stroke(); g.restore();
  tag(W / 2, sy + 110, { hall: 'HALL SENSOR', reed: 'REED SWITCH', coil: 'COIL', tag: 'TAG' }[sens] || String(sens).toUpperCase(), TH.acc2);
  // output strip + count of passes
  const x0 = 120, x1 = 960, y0 = 1330; g.save(); g.strokeStyle = TH.acc2; g.lineWidth = 5; g.shadowColor = TH.acc2; g.shadowBlur = 12; g.beginPath();
  for (let i = 0; i <= 300; i++) { const u = i / 300, tt = k - (1 - u) * 3, px = mode === 'near' ? W / 2 + 330 - 250 * ss(seg(tt, .4, 1.6)) : W / 2 + 430 * Math.sin((tt - .4) * 1.3), py = mode === 'near' ? 640 : 720;
    const nr = clamp(1 - (Math.hypot(px - W / 2, py - sy) - 280) / 260) > .5 ? 1 : 0, y = y0 - nr * 70; i ? g.lineTo(x0 + (x1 - x0) * u, y) : g.moveTo(x0, y); }
  g.stroke(); g.restore();
  g.save(); g.font = '700 30px JBMono'; g.fillStyle = TH.dim; g.textAlign = 'left'; g.fillText('OUTPUT', x0, y0 + 50); g.restore();
  if (sc.label) tag(W / 2, 430, sc.label, TH.acc);
}
function sceneGate(sc, t) {
  const k = t - sc.t0, px = [W / 2 - 300, W / 2 + 300], on = eo(seg(k, .2, .8)), tx = -100 + (W + 200) * seg(k, .8, (sc.t1 - sc.t0) - .3), between = tx > px[0] && tx < px[1];
  for (const x of px) { g.save(); g.fillStyle = '#1d1840'; g.strokeStyle = TH.ink; g.lineWidth = 4; g.beginPath(); g.roundRect(x - 40, 560, 80, 700, 20); g.fill(); g.stroke(); g.restore(); }
  for (let i = 0; i < 7; i++) { const p = ((t * .9 + i / 7) % 1), x = px[0] + 40 + (px[1] - px[0] - 80) * p; g.save(); g.strokeStyle = FL; g.globalAlpha = on * Math.sin(Math.PI * p) * .8; g.lineWidth = 4; g.shadowColor = FL; g.shadowBlur = 12; g.beginPath(); g.moveTo(x, 600); g.quadraticCurveTo(x + 30, 910, x, 1220); g.stroke(); g.restore(); }
  g.save(); drawGlyph(g, 'tag', tx, 900, 170, { color: between ? TH.acc2 : TH.ink, lw: 5 }); if (between) { g.strokeStyle = TH.acc2; g.lineWidth = 4; for (let r = 0; r < 3; r++) { const q = (t * 2 + r / 3) % 1; g.globalAlpha = 1 - q; g.beginPath(); g.arc(tx, 900, 100 + q * 120, 0, 7); g.stroke(); } } g.restore();
  if (between && Math.floor(t * 4) % 2) { g.save(); g.fillStyle = 'rgba(255,40,70,.25)'; g.fillRect(0, 330, W, 1090); g.font = '900 90px Inter'; g.fillStyle = TH.bad; g.textAlign = 'center'; g.fillText('ALARM!', W / 2, 480); g.restore(); }
  if (sc.label) tag(W / 2, 1360, sc.label, TH.acc);
}

const DRAW = { object: (sc, t) => sceneObject(g, sc, t, TH, R), coil: sceneCoil, induce: sceneInduce, magnet: sceneMagnet, gate: sceneGate, graph: (sc, t) => sceneGraph(g, sc, t, TH, R),
  formula: (sc, t) => sceneFormula(g, sc, t, TH, R), uses: (sc, t) => sceneList(g, sc, t, TH, R, false), limits: (sc, t) => sceneList(g, sc, t, TH, R, true),
  card: (sc, t) => sceneCard(g, sc, t, TH, R, SPEC) };
const EV = baseEvents(TL);
for (const sc of TL.scenes) {
  if (sc.do === 'coil' || sc.do === 'induce') EV.push({ t: sc.t0 + .3, type: 'buzz', d: Math.min(3, sc.t1 - sc.t0 - .5) });
  if (sc.do === 'induce') EV.push({ t: sc.t0 + 1.0, type: 'ping' });
  if (sc.do === 'gate') EV.push({ t: sc.t0 + .8 + ((W / 2 - 300 + 100) / (W + 200)) * ((sc.t1 - sc.t0) - 1.1), type: 'echoIn' });
}
finish(EV, TL, (t) => {
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.shadowBlur = 0;
  background(t);
  const sc = TL.at(t), into = eo(seg(t, sc.t0, sc.t0 + .35)), out = 1 - fade(t, sc.t1 - .2, .2);
  g.save(); g.globalAlpha = Math.min(into, out); const z = .94 + .06 * into; g.translate(W / 2, 880); g.scale(z, z); g.translate(-W / 2, -880);
  (DRAW[sc.do] || sceneCoil)(sc, t); g.restore();
  if (!OV.hook(t)) OV.header(t, sc);
  OV.subs(t);
});
await document.fonts.ready;
window.render(Number(new URLSearchParams(location.search).get('t') || 0));
window.READY = true;
