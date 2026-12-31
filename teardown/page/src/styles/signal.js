// SIGNAL LAB: everything happens on a green-phosphor oscilloscope. For topics whose story is a wave or a signal
// (sound, noise cancelling, ultrasonic echo, heartbeat light, step counting, vibration, radio).
// Scenes: object · wave · combine · measure · threshold · formula · uses · limits · card
import { W, H, timeline, makeOverlay, wave, crossings, seg, eo, clamp, fade, fitFont, sceneObject, sceneFormula, sceneList, sceneCard, baseEvents, finish } from './common.js';

const SPEC = await (await fetch('job/spec.json')).json();
const TL = timeline(SPEC);
const cv = document.getElementById('ov'), g = cv.getContext('2d');
const TH = { badge: '● SIGNAL LAB', ink: '#c8ffd9', dim: 'rgba(200,255,217,.6)', acc: '#39ff88', acc2: '#ffd23f', acc3: '#4fd8ff', bad: '#ff4d5e',
  panel: 'rgba(57,255,136,.07)', glow: true, head: 'Inter', mono: 'JBMono', formulaFont: 'JBMono', onAcc: '#03140a', hookKey: '#39ff88', lw: 5 };
const CH = [TH.acc, TH.acc2, TH.acc3];
const S = { x: 50, y: 330, w: 980, h: 1080 };   // the scope screen
const OV = makeOverlay(g, SPEC, TL, TH);

function background(t) {
  const gr = g.createRadialGradient(W / 2, H * .45, 80, W / 2, H * .5, H * .85); gr.addColorStop(0, '#0b1a12'); gr.addColorStop(1, '#020604');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // bezel + screen
  g.fillStyle = '#0e1511'; g.beginPath(); g.roundRect(S.x - 22, S.y - 22, S.w + 44, S.h + 44, 34); g.fill();
  g.strokeStyle = 'rgba(200,255,217,.15)'; g.lineWidth = 2; g.stroke();
  const sg = g.createRadialGradient(W / 2, S.y + S.h / 2, 50, W / 2, S.y + S.h / 2, S.h * .75); sg.addColorStop(0, '#06180e'); sg.addColorStop(1, '#010703');
  g.fillStyle = sg; g.beginPath(); g.roundRect(S.x, S.y, S.w, S.h, 20); g.fill();
  g.save(); g.beginPath(); g.roundRect(S.x, S.y, S.w, S.h, 20); g.clip();
  g.strokeStyle = 'rgba(57,255,136,.10)'; g.lineWidth = 1.5;
  for (let i = 1; i < 10; i++) { const x = S.x + S.w * i / 10; g.beginPath(); g.moveTo(x, S.y); g.lineTo(x, S.y + S.h); g.stroke(); }
  for (let i = 1; i < 10; i++) { const y = S.y + S.h * i / 10; g.beginPath(); g.moveTo(S.x, y); g.lineTo(S.x + S.w, y); g.stroke(); }
  g.strokeStyle = 'rgba(57,255,136,.22)'; g.beginPath(); g.moveTo(S.x + S.w / 2, S.y); g.lineTo(S.x + S.w / 2, S.y + S.h); g.moveTo(S.x, S.y + S.h / 2); g.lineTo(S.x + S.w, S.y + S.h / 2); g.stroke();
  g.restore();
  // readout strip under the screen
  g.font = '500 26px JBMono'; g.fillStyle = 'rgba(200,255,217,.55)'; g.textAlign = 'left';
  g.fillText(`CH1 ${SPEC.scope?.volts || '1 V'}/div`, S.x, S.y + S.h + 62); g.textAlign = 'center'; g.fillText(`TIME ${SPEC.scope?.time || '1 ms'}/div`, W / 2, S.y + S.h + 62);
  g.textAlign = 'right'; g.fillStyle = TH.acc; g.fillText((Math.floor(t * 2) % 2 ? '◉' : '○') + ' RUN', S.x + S.w, S.y + S.h + 62);
}
function scanlines() { g.fillStyle = 'rgba(0,0,0,.18)'; for (let y = S.y; y < S.y + S.h; y += 4) g.fillRect(S.x, y, S.w, 1.5); }

// one phosphor trace in a row (cy, amp); reveal 0..1 sweeps it in; scroll shifts periodic shapes
function trace(fn, cy, amp, color, reveal, scroll = 0) {
  const x0 = S.x + 20, x1 = S.x + S.w - 20, n = 700, upto = Math.floor(n * clamp(reveal));
  if (upto < 2) return null;
  g.save(); g.strokeStyle = color; g.lineWidth = 4.5; g.shadowColor = color; g.shadowBlur = 20; g.lineJoin = 'round';
  g.beginPath(); let last;
  for (let i = 0; i <= upto; i++) { const u = i / n, x = x0 + (x1 - x0) * u, y = cy - amp * clamp(fn(u + scroll), -1.15, 1.15); if (i) g.lineTo(x, y); else g.moveTo(x, y); last = [x, y]; }
  g.stroke(); g.shadowBlur = 30; g.fillStyle = '#fff'; g.beginPath(); g.arc(last[0], last[1], 7, 0, 7); g.fill(); g.restore();
  return last;
}
const periodic = (s) => !['echo', 'shake'].includes(s);
function chLabel(text, n, cy, color) {
  if (!text) return; g.save(); g.font = fitFont(g, 700, 34, 'JBMono', text, 600); const w = g.measureText(text).width;
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(S.x + 24, cy - 118, w + 110, 50); g.fillStyle = color; g.fillRect(S.x + 24, cy - 118, 74, 50);
  g.fillStyle = '#03140a'; g.textAlign = 'center'; g.fillText('CH' + n, S.x + 61, cy - 81); g.fillStyle = color; g.textAlign = 'left'; g.fillText(text, S.x + 110, cy - 81); g.restore();
}

function sceneWave(sc, t) {
  const tr = (sc.traces || [{ shape: 'sine' }]).slice(0, 2), k = t - sc.t0, n = tr.length;
  tr.forEach((w, i) => {
    const cy = S.y + S.h * (n === 1 ? .55 : (i ? .76 : .36)), amp = S.h * (n === 1 ? .26 : .15);
    const rv = eo(seg(k, i * .6, i * .6 + 1.3)), sh = w.shape || 'sine', f = +w.freq || 3, a = clamp(+w.amp || .9, .1, 1);
    trace((u) => a * wave(sh, u, f), cy, amp, CH[i], rv, periodic(sh) ? Math.max(0, k - i * .6 - 1.3) * .12 : 0);
    if (rv > .2) chLabel(w.label, i + 1, cy, CH[i]);
  });
}
function sceneCombine(sc, t) {
  const k = t - sc.t0, A = sc.a || { shape: 'sine' }, B = sc.b || { invert: true };
  const fa = (u) => (+A.amp || .9) * wave(A.shape || 'sine', u, +A.freq || 3);
  const fb = B.invert ? (u) => -fa(u) : (u) => (+B.amp || .9) * wave(B.shape || 'sine', u, +B.freq || 3);
  const scr = Math.max(0, k - 2.2) * .1, amp = S.h * .1;
  const rows = [[fa, A.label || 'Signal', CH[0], 0], [fb, B.label || (B.invert ? 'Ulta signal' : 'Signal 2'), CH[1], .7], [(u) => clamp(fa(u) + fb(u), -1.1, 1.1), sc.result_label || 'Result', CH[2], 1.5]];
  rows.forEach(([fn, lab, c, d], i) => {
    const cy = S.y + S.h * (.2 + i * .31);
    trace(fn, cy, amp, c, eo(seg(k, d, d + 1.1)), scr);
    if (k > d + .2) chLabel(lab, i + 1, cy, c);
    if (i < 2 && k > d + .5) { g.save(); g.globalAlpha = fade(k, d + .5); g.font = '800 64px JBMono'; g.fillStyle = TH.ink; g.textAlign = 'center'; g.fillText(i ? '=' : '+', S.x + S.w - 60, cy + S.h * .17); g.restore(); }
  });
}
function sceneMeasure(sc, t) {
  const k = t - sc.t0, sh = sc.shape || 'echo', f = +sc.freq || 1, cy = S.y + S.h * .55, amp = S.h * .26;
  trace((u) => wave(sh, u, f), cy, amp, CH[0], eo(seg(k, 0, 1.3)));
  const a = clamp(+sc.a || .11, .02, .98), b = clamp(+sc.b || .67, .02, .98), ck = eo(seg(k, 1.3, 1.9));
  if (ck <= 0) return;
  const X = (u) => S.x + 20 + (S.w - 40) * u;
  g.save(); g.globalAlpha = ck; g.strokeStyle = TH.acc2; g.lineWidth = 3; g.setLineDash([14, 10]); g.shadowColor = TH.acc2; g.shadowBlur = 12;
  for (const u of [a, b]) { g.beginPath(); g.moveTo(X(u), S.y + 30); g.lineTo(X(u), S.y + S.h - 30); g.stroke(); }
  g.setLineDash([]); const yb = S.y + S.h * .2, xm = X(a) + (X(b) - X(a)) * ck;
  g.lineWidth = 5; g.beginPath(); g.moveTo(X(a), yb); g.lineTo(xm, yb); g.stroke();
  for (const [x, d] of [[X(a), 1], [xm, -1]]) { g.beginPath(); g.moveTo(x + 22 * d, yb - 14); g.lineTo(x, yb); g.lineTo(x + 22 * d, yb + 14); g.stroke(); }
  if (sc.label && ck > .9) { g.font = fitFont(g, 800, 56, 'JBMono', sc.label, S.w - 120); g.fillStyle = TH.acc2; g.textAlign = 'center'; g.fillText(sc.label, (X(a) + X(b)) / 2, yb - 34); }
  g.restore();
}
function sceneThreshold(sc, t) {
  const k = t - sc.t0, sh = sc.shape || 'steps', f = +sc.freq || 5, cy = S.y + S.h * .58, amp = S.h * .24, lvl = clamp((+sc.level || .6) * 2 - 1, -.9, .9);
  const rv = eo(seg(k, 0, Math.max(2.2, (sc.t1 - sc.t0) * .8)));
  trace((u) => wave(sh, u, f), cy, amp, CH[0], rv);
  const y = cy - amp * lvl, X = (u) => S.x + 20 + (S.w - 40) * u;
  g.save(); g.strokeStyle = TH.bad; g.lineWidth = 3; g.setLineDash([18, 12]); g.beginPath(); g.moveTo(S.x + 20, y); g.lineTo(S.x + S.w - 20, y); g.stroke(); g.setLineDash([]);
  g.font = '700 30px JBMono'; g.fillStyle = TH.bad; g.textAlign = 'right'; g.fillText(sc.level_label || 'THRESHOLD', S.x + S.w - 30, y - 16);
  const cs = crossings(sh, f, lvl, rv);
  for (const u of cs) { g.fillStyle = TH.acc2; g.shadowColor = TH.acc2; g.shadowBlur = 20; g.beginPath(); g.arc(X(u), y, 11, 0, 7); g.fill(); }
  g.shadowBlur = 24; g.shadowColor = TH.acc2; g.fillStyle = TH.acc2; g.textAlign = 'left'; g.font = '800 76px JBMono';
  g.fillText(`${sc.counter || 'COUNT'}: ${cs.length}`, S.x + 40, S.y + 110);
  g.restore();
  return cs.length;
}

const R = { x: S.x + 30, y: S.y + 40, w: S.w - 60, h: S.h - 80 };
const DRAW = { object: (sc, t) => sceneObject(g, sc, t, TH, R), wave: sceneWave, combine: sceneCombine, measure: sceneMeasure, threshold: sceneThreshold,
  formula: (sc, t) => sceneFormula(g, sc, t, TH, R), uses: (sc, t) => sceneList(g, sc, t, TH, R, false), limits: (sc, t) => sceneList(g, sc, t, TH, R, true),
  card: (sc, t) => sceneCard(g, sc, t, TH, R, SPEC) };

const EV = baseEvents(TL);
for (const sc of TL.scenes) {   // a tick for every threshold crossing as it is drawn
  if (sc.do !== 'threshold') continue;
  const f = +sc.freq || 5, lvl = clamp((+sc.level || .6) * 2 - 1, -.9, .9), span = Math.max(2.2, (sc.t1 - sc.t0) * .8);
  for (const u of crossings(sc.shape || 'steps', f, lvl, 1)) { let lo = 0, hi = span; for (let j = 0; j < 30; j++) { const m = (lo + hi) / 2; if (eo(m / span) < u) lo = m; else hi = m; } EV.push({ t: sc.t0 + hi, type: 'tick' }); }
}
finish(EV, TL, (t) => {
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.shadowBlur = 0;
  background(t);
  const sc = TL.at(t);
  g.save(); g.beginPath(); g.roundRect(S.x, S.y, S.w, S.h, 20); g.clip();
  const into = eo(seg(t, sc.t0, sc.t0 + .3)), out = 1 - fade(t, sc.t1 - .18, .18);
  g.globalAlpha = Math.min(into, out); (DRAW[sc.do] || DRAW.wave)(sc, t); g.globalAlpha = 1;
  // a beam flash on every scene change (the scope "retriggers")
  const fl = 1 - seg(t, sc.t0, sc.t0 + .25); if (sc.i && fl > 0) { g.fillStyle = `rgba(57,255,136,${.18 * fl})`; g.fillRect(S.x, S.y, S.w, S.h); }
  scanlines(); g.restore();
  if (!OV.hook(t)) OV.header(t, sc);
  OV.subs(t);
});
await document.fonts.ready;
window.render(Number(new URLSearchParams(location.search).get('t') || 0));
window.READY = true;
