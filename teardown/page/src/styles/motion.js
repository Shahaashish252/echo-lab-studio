// PHYSICS MODE: a holographic HUD over a perspective grid. For topics whose story is movement and force: tilt, rotation,
// steps, speed, falls, vibration, balance (phone rotation, hoverboard, gyro, step counter, cycle speedometer, drone, airbag).
// Scenes: object · move · inside · graph · formula · uses · limits · card
import { W, H, timeline, makeOverlay, wave, crossings, seg, eo, ss, clamp, fade, fitFont, hash, vnoise, drawGlyph, glyphName, sceneObject, sceneFormula, sceneList, sceneCard, baseEvents, finish } from './common.js';

const SPEC = await (await fetch('job/spec.json')).json();
const TL = timeline(SPEC);
const cv = document.getElementById('ov'), g = cv.getContext('2d');
const TH = { badge: '◢ PHYSICS MODE', ink: '#e6fbff', dim: 'rgba(160,230,255,.6)', acc: '#5fe6ff', acc2: '#ff9a3c', bad: '#ff4d6a', panel: 'rgba(95,230,255,.07)',
  glow: true, head: 'Inter', mono: 'Orbitron', formulaFont: 'JBMono', titleWeight: 800, onAcc: '#00141a', hookKey: '#ff9a3c', lw: 5 };
const R = { x: 60, y: 330, w: 960, h: 1090 };
const OV = makeOverlay(g, SPEC, TL, TH);
const D2R = Math.PI / 180;

function background(t) {
  const gr = g.createRadialGradient(W / 2, H * .42, 60, W / 2, H * .5, H * .8); gr.addColorStop(0, '#08243a'); gr.addColorStop(1, '#010a12'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // perspective floor
  const hz = 1080, vx = W / 2; g.save(); g.strokeStyle = 'rgba(95,230,255,.16)'; g.lineWidth = 2;
  for (let i = -12; i <= 12; i++) { g.beginPath(); g.moveTo(vx + i * 30, hz); g.lineTo(vx + i * 260, 1500); g.stroke(); }
  for (let j = 0; j < 9; j++) { const z = ((j + (t * .6) % 1) / 9) ** 2, y = hz + (1500 - hz) * z; g.globalAlpha = .3 + .7 * z; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.restore();
  // HUD corners
  g.save(); g.strokeStyle = 'rgba(95,230,255,.7)'; g.lineWidth = 4; const k = 60;
  for (const [x, y, dx, dy] of [[40, 300, 1, 1], [W - 40, 300, -1, 1], [40, 1440, 1, -1], [W - 40, 1440, -1, -1]]) { g.beginPath(); g.moveTo(x + dx * k, y); g.lineTo(x, y); g.lineTo(x, y + dy * k); g.stroke(); }
  g.fillStyle = 'rgba(95,230,255,.035)'; for (let y = 0; y < H; y += 6) g.fillRect(0, y, W, 2); g.restore();
}
function arrow(x0, y0, x1, y1, color, label, w = 7) {
  const a = Math.atan2(y1 - y0, x1 - x0), L = Math.hypot(x1 - x0, y1 - y0); if (L < 8) return;
  g.save(); g.strokeStyle = g.fillStyle = color; g.lineWidth = w; g.shadowColor = color; g.shadowBlur = 18; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 - Math.cos(a) * 20, y1 - Math.sin(a) * 20); g.stroke();
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - 34 * Math.cos(a - .45), y1 - 34 * Math.sin(a - .45)); g.lineTo(x1 - 34 * Math.cos(a + .45), y1 - 34 * Math.sin(a + .45)); g.closePath(); g.fill();
  if (label) { g.shadowBlur = 0; g.font = '800 40px Orbitron'; g.textAlign = 'left'; g.fillText(label, x1 + 16, y1 + (y1 > y0 ? 30 : -8)); }
  g.restore();
}
function readout(label, value, unit) {
  g.save(); const x = W - 90, y = R.y + 60; g.font = '600 26px Orbitron'; g.textAlign = 'right'; g.fillStyle = TH.dim; g.fillText(label || 'SENSOR', x, y);
  g.font = '800 84px Orbitron'; g.fillStyle = TH.acc2; g.shadowColor = TH.acc2; g.shadowBlur = 20; g.fillText(value + (unit || ''), x, y + 92); g.restore();
}

function sceneMove(sc, t) {
  const k = t - sc.t0, m = sc.motion || 'tilt', amt = +sc.amount || 30, gl = glyphName(sc.glyph), s = 460;
  let x = W / 2, y = 860, rot = 0, val = 0, unit = '°', vel = [0, 0];
  const ramp = ss(seg(k, .3, 1.1));
  if (m === 'tilt') { rot = amt * D2R * Math.sin(Math.PI * .5 * Math.max(0, k - .3)) * ramp; val = Math.round(Math.abs(rot / D2R)); }
  else if (m === 'spin') { rot = amt * D2R * Math.max(0, k - .3) * ramp; val = Math.round(amt * ramp); unit = '°/s'; }
  else if (m === 'shake') { x += (vnoise(k * 14) - .5) * amt * 2 * ramp; y += (vnoise(k * 14 + 50) - .5) * amt * ramp; val = (Math.abs(vnoise(k * 14) - .5) * 4 * ramp).toFixed(1); unit = ' g'; }
  else if (m === 'walk') { const p = (k * 1.8) % 1; y -= Math.abs(Math.sin(Math.PI * p)) * amt * ramp; rot = Math.sin(2 * Math.PI * k * .9) * 4 * D2R * ramp; val = Math.floor(Math.max(0, k - .3) * 1.8); unit = ''; }
  else if (m === 'roll') { x += Math.sin(k * .9) * 220 * ramp; rot = Math.sin(k * .9) * 220 / (s * .44) * ramp; val = Math.round(Math.abs(Math.cos(k * .9)) * amt * ramp); unit = ''; vel = [Math.cos(k * .9), 0]; }
  else if (m === 'fall') { const p = clamp((k - .6) / .7); y = 640 + 480 * p * p; if (k > 1.3) y = 1120 - Math.abs(Math.sin((k - 1.3) * 5)) * 60 * Math.exp(-(k - 1.3) * 2); val = k > .6 && k < 1.3 ? '0.0' : '1.0'; unit = ' g'; }
  else if (m === 'slide') { x += Math.sin(k * 1.2) * 230 * ramp; val = Math.round(Math.abs(Math.cos(k * 1.2)) * amt * ramp); unit = ''; vel = [Math.cos(k * 1.2), 0]; }
  g.save(); g.globalAlpha *= eo(seg(k, 0, .4));
  // shadow on the floor
  g.fillStyle = 'rgba(95,230,255,.18)'; g.beginPath(); g.ellipse(x, 1130, s * .38, 26, 0, 0, 7); g.fill();
  g.shadowColor = TH.acc; g.shadowBlur = 16; drawGlyph(g, gl, x, y, s, { color: TH.ink, lw: 6, rot, fill: 'rgba(95,230,255,.06)' }); g.shadowBlur = 0;
  const V = sc.vectors || ['gravity'];
  if (V.includes('gravity')) arrow(x, y, x, y + 260, TH.acc2, 'g');
  if (V.includes('tilt') && Math.abs(rot) > .02) { g.strokeStyle = TH.acc; g.lineWidth = 5; g.setLineDash([12, 10]); g.beginPath(); g.moveTo(x, y - 300); g.lineTo(x, y); g.stroke(); g.setLineDash([]);
    g.beginPath(); g.arc(x, y, 200, -Math.PI / 2, -Math.PI / 2 + rot, rot < 0); g.stroke(); arrow(x, y, x + 300 * Math.sin(rot), y - 300 * Math.cos(rot), TH.acc, null, 5); }
  if (V.includes('spin')) { const a0 = t * 2.5; g.strokeStyle = TH.acc; g.lineWidth = 6; g.shadowColor = TH.acc; g.shadowBlur = 16; g.beginPath(); g.arc(x, y, s * .58, a0, a0 + 4.2); g.stroke();
    const ex = x + s * .58 * Math.cos(a0 + 4.2), ey = y + s * .58 * Math.sin(a0 + 4.2); arrow(ex - 30 * Math.sin(a0 + 4.2) * -1, ey - 30 * Math.cos(a0 + 4.2), ex + 2 * Math.sin(a0 + 4.2) * -1 * 10, ey + 20 * Math.cos(a0 + 4.2), TH.acc, null, 6); g.shadowBlur = 0; }
  if (V.includes('accel')) { const d = vel[0] || Math.sign(Math.sin(k * 3)) || 1; arrow(x, y - s * .55, x + d * 220, y - s * .55, TH.acc, 'a'); }
  g.restore();
  readout(sc.readout, val, unit);
}
function sceneInside(sc, t) {
  const k = t - sc.t0, mech = sc.mech || 'mems-mass', cx = W / 2, cy = 820;
  g.save(); g.globalAlpha *= eo(seg(k, 0, .4)); g.strokeStyle = TH.ink; g.lineWidth = 4; g.shadowColor = TH.acc; g.shadowBlur = 10;
  const lbl = (x, y, s, c = TH.dim, al = 'center') => { g.save(); g.shadowBlur = 0; g.font = '700 32px Orbitron'; g.fillStyle = c; g.textAlign = al; g.fillText(s, x, y); g.restore(); };
  if (mech === 'mems-mass' || mech === 'mems-gyro' || mech === 'spring') {
    const gyro = mech === 'mems-gyro', dx = gyro ? Math.sin(t * 14) * 40 : Math.sin(Math.max(0, k - .6) * 2.2) * 70 * ss(seg(k, .6, 1.2)), dy = gyro ? Math.sin(t * 14) * 30 * ss(seg(k, 1.2, 1.8)) : 0;
    g.strokeRect(cx - 400, cy - 300, 800, 600);
    const mx = cx + dx, my = cy + dy, mw = 300, mh = 220;
    for (const sd of [-1, 1]) {   // springs
      g.beginPath(); const x0 = cx + sd * 400, x1 = mx + sd * mw / 2; g.moveTo(x0, my); for (let i = 1; i < 10; i++) g.lineTo(x0 + (x1 - x0) * i / 10, my + (i % 2 ? -26 : 26)); g.lineTo(x1, my); g.stroke();
    }
    g.fillStyle = 'rgba(95,230,255,.18)'; g.fillRect(mx - mw / 2, my - mh / 2, mw, mh); g.strokeRect(mx - mw / 2, my - mh / 2, mw, mh);
    // comb fingers: moving (on the mass) and fixed (on the frame); the gap colour shows the capacitance
    for (let i = 0; i < 5; i++) {
      const fx = mx - mw / 2 + 30 + i * 60; g.strokeStyle = TH.ink; g.beginPath(); g.moveTo(fx, my + mh / 2); g.lineTo(fx, my + mh / 2 + 90); g.stroke();
      const sx = cx - mw / 2 + 60 + i * 60, gap = Math.abs(fx - sx + 30) / 60; g.strokeStyle = gap < .5 ? TH.acc2 : TH.acc; g.beginPath(); g.moveTo(sx, cy + 300); g.lineTo(sx, cy + mh / 2 + 40); g.stroke();
    }
    lbl(mx, my + 12, 'PROOF MASS', TH.ink); lbl(cx - 330, cy - 320, 'SPRING'); lbl(cx + 260, cy + 360, 'CAPACITOR', TH.acc2);
    if (gyro && k > 1.2) { arrow(mx, my - mh / 2 - 20, mx, my - mh / 2 - 160, TH.acc2, 'CORIOLIS'); }
    else if (!gyro) arrow(cx, cy - 380, cx + Math.sign(dx || 1) * 200, cy - 380, TH.acc2, 'a');
    lbl(cx, cy + 470, sc.label || '', TH.acc);
  } else if (mech === 'magnet-pass' || mech === 'hall') {
    const wr = 260, wx = cx - 120, wy = cy - 40, ang = t * 2.4;
    g.beginPath(); g.arc(wx, wy, wr, 0, 7); g.stroke(); g.beginPath(); g.arc(wx, wy, 24, 0, 7); g.stroke();
    for (let i = 0; i < 12; i++) { const a = ang + i * Math.PI / 6; g.beginPath(); g.moveTo(wx + 24 * Math.cos(a), wy + 24 * Math.sin(a)); g.lineTo(wx + wr * Math.cos(a), wy + wr * Math.sin(a)); g.stroke(); }
    const ma = ang, mxp = wx + (wr - 40) * Math.cos(ma), myp = wy + (wr - 40) * Math.sin(ma);
    g.fillStyle = TH.bad; g.beginPath(); g.roundRect(mxp - 26, myp - 18, 52, 36, 6); g.fill(); lbl(mxp, myp - 30, 'N', TH.bad);
    const hx = wx + wr + 60, hy = wy, near = Math.max(0, Math.cos(ma)) ** 12;
    g.fillStyle = near > .3 ? TH.acc2 : '#123'; g.shadowColor = TH.acc2; g.shadowBlur = near * 40; g.beginPath(); g.roundRect(hx - 30, hy - 40, 60, 80, 8); g.fill(); g.stroke(); g.shadowBlur = 10;
    lbl(hx + 40, hy - 70, 'HALL', TH.acc2, 'left');
    const laps = Math.floor((ang + Math.PI) / (2 * Math.PI) - (sc.t0 * 2.4 + Math.PI) / (2 * Math.PI));
    // pulse strip
    const x0 = 120, x1 = 960, y0 = 1290; g.strokeStyle = TH.acc; g.lineWidth = 5; g.beginPath();
    for (let i = 0; i <= 300; i++) { const u = i / 300, tt = t - (1 - u) * 2.5, nr = Math.max(0, Math.cos(tt * 2.4)) ** 12; const y = y0 - (nr > .3 ? 70 : 0); i ? g.lineTo(x0 + (x1 - x0) * u, y) : g.moveTo(x0, y); }
    g.stroke(); readout(sc.readout || 'CHAKKAR', Math.max(0, laps), '');
    lbl(cx, cy + 560, sc.label || '', TH.acc);
  }
  g.restore();
}
function sceneGraph(sc, t) {
  const k = t - sc.t0, x0 = R.x + 40, x1 = R.x + R.w - 40, cy = R.y + R.h * .52, amp = R.h * .22, sh = sc.shape || 'tilt', f = +sc.freq || 3;
  const rv = eo(seg(k, .1, Math.max(2, (sc.t1 - sc.t0) * .8)));
  g.save(); g.fillStyle = TH.panel; g.strokeStyle = 'rgba(95,230,255,.4)'; g.lineWidth = 2; g.beginPath(); g.roundRect(x0 - 20, cy - amp - 120, x1 - x0 + 40, amp * 2 + 220, 20); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(95,230,255,.18)'; for (let i = 0; i <= 8; i++) { const x = x0 + (x1 - x0) * i / 8; g.beginPath(); g.moveTo(x, cy - amp - 40); g.lineTo(x, cy + amp + 40); g.stroke(); }
  g.strokeStyle = TH.acc; g.lineWidth = 6; g.shadowColor = TH.acc; g.shadowBlur = 18; g.beginPath();
  for (let i = 0; i <= 600 * rv; i++) { const u = i / 600, y = cy - amp * wave(sh, u, f); i ? g.lineTo(x0 + (x1 - x0) * u, y) : g.moveTo(x0, y); } g.stroke(); g.shadowBlur = 0;
  let n = null;
  if (sc.level != null) { const lv = clamp(+sc.level * 2 - 1, -.9, .9), y = cy - amp * lv; g.strokeStyle = TH.acc2; g.lineWidth = 3; g.setLineDash([16, 12]); g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); g.setLineDash([]);
    const cs = crossings(sh, f, lv, rv); n = cs.length; g.fillStyle = TH.acc2; for (const u of cs) { g.beginPath(); g.arc(x0 + (x1 - x0) * u, y, 11, 0, 7); g.fill(); } }
  if (sc.label) { g.font = fitFont(g, 700, 40, 'Orbitron', sc.label, x1 - x0); g.fillStyle = TH.ink; g.textAlign = 'left'; g.fillText(sc.label, x0, cy - amp - 60); }
  g.restore();
  if (n != null) readout(sc.counter || 'COUNT', n, '');
}

const DRAW = { object: (sc, t) => sceneObject(g, sc, t, TH, R), move: sceneMove, inside: sceneInside, graph: sceneGraph,
  formula: (sc, t) => sceneFormula(g, sc, t, TH, R), uses: (sc, t) => sceneList(g, sc, t, TH, R, false), limits: (sc, t) => sceneList(g, sc, t, TH, R, true),
  card: (sc, t) => sceneCard(g, sc, t, TH, R, SPEC) };
const EV = baseEvents(TL);
for (const sc of TL.scenes) {
  if (sc.do === 'move') EV.push({ t: sc.t0 + .3, type: 'lift' });
  if (sc.do === 'inside') EV.push({ t: sc.t0 + .1, type: 'dive' }, { t: sc.t0 + .6, type: 'buzz', d: Math.min(2.5, sc.t1 - sc.t0 - .8) });
  if (sc.do === 'graph' && sc.level != null) { const f = +sc.freq || 3, sp = Math.max(2, (sc.t1 - sc.t0) * .8); for (const u of crossings(sc.shape || 'tilt', f, clamp(+sc.level * 2 - 1, -.9, .9), 1)) { let lo = 0, hi = sp; for (let j = 0; j < 30; j++) { const m = (lo + hi) / 2; if (eo(m / sp) < u) lo = m; else hi = m; } EV.push({ t: sc.t0 + .1 + hi, type: 'tick' }); } }
}
finish(EV, TL, (t) => {
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.shadowBlur = 0;
  background(t);
  const sc = TL.at(t), into = eo(seg(t, sc.t0, sc.t0 + .3)), out = 1 - fade(t, sc.t1 - .2, .2);
  g.save(); g.globalAlpha = Math.min(into, out); g.translate((1 - into) * -60, 0);
  (DRAW[sc.do] || sceneMove)(sc, t); g.restore();
  // glitch bar on scene change
  const gl = 1 - seg(t, sc.t0, sc.t0 + .2); if (sc.i && gl > 0) { g.fillStyle = `rgba(95,230,255,${.25 * gl})`; for (let i = 0; i < 6; i++) g.fillRect(0, hash(i + Math.floor(t * 30)) * H, W, 6 + hash(i + 3) * 30); }
  if (!OV.hook(t)) OV.header(t, sc);
  OV.subs(t);
});
await document.fonts.ready;
window.render(Number(new URLSearchParams(location.search).get('t') || 0));
window.READY = true;
