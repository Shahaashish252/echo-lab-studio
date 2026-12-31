// Shared engine for the 2D styles (signal, light, motion). A spec has lines s1..sN (voice + timings, from make.py) and scenes
// [{at: "s3", do: "<action>", ...params}]: a scene starts with its line and lasts until the next scene starts.
// Every style draws on one 1080×1920 canvas; render(t) is deterministic.
import { clamp, seg, ss, eo, back, hash, vnoise } from '/core/lib.js';
import { drawGlyph, glyphName } from './glyphs.js';
export { clamp, seg, ss, eo, back, hash, vnoise, drawGlyph, glyphName };
export const W = 1080, H = 1920;
export const fade = (t, a, d = .3) => ss(seg(t, a, a + d));

export function timeline(spec) {
  const lines = spec.lines, L = Object.fromEntries(lines.map((l) => [l.id, l]));
  const last = lines.at(-1), DUR = +(last.t + last.d + 2.6).toFixed(2);
  const raw = (spec.scenes || []).filter((s) => L[s.at]).sort((a, b) => L[a.at].t - L[b.at].t);
  const scenes = raw.map((s, i) => ({ ...s, i, t0: i === 0 ? 0 : L[s.at].t - .2 }));
  scenes.forEach((s, i) => { s.t1 = i + 1 < scenes.length ? scenes[i + 1].t0 : DUR; });
  const at = (t) => { let c = scenes[0]; for (const s of scenes) if (t >= s.t0) c = s; return c; };
  return { lines, L, scenes, DUR, at };
}

// ---------- waveforms (x across the screen 0..1, f = cycles across it) → -1..1 ----------
const fr = (x) => x - Math.floor(x);
export const SHAPES = ['sine', 'square', 'pulse', 'burst', 'echo', 'noise', 'ppg', 'steps', 'ramp', 'decay', 'flat', 'beat', 'digital', 'tilt', 'spin', 'shake', 'pulses', 'bars', 'drop', 'rise'];
export function wave(shape, x, f = 3) {
  const p = fr(x * f);
  switch (shape) {
    case 'sine': return Math.sin(2 * Math.PI * f * x);
    case 'square': return Math.sin(2 * Math.PI * f * x) >= 0 ? .8 : -.8;
    case 'pulse': case 'pulses': return p < .12 ? .85 : -.55;
    case 'burst': return p < .3 ? Math.sin(2 * Math.PI * f * 16 * x) * Math.sin(Math.PI * p / .3) : 0;
    case 'echo': { const tx = x > .06 && x < .16 ? Math.sin(Math.PI * (x - .06) / .1) : 0, rx = x > .62 && x < .72 ? .45 * Math.sin(Math.PI * (x - .62) / .1) : 0; return (tx + rx) * Math.sin(2 * Math.PI * 120 * x); }
    case 'noise': return (vnoise(x * 60 * f / 3) - .5) * 1.4 + (vnoise(x * 230) - .5) * .5;
    case 'ppg': return -.75 + 1.75 * (Math.exp(-(((p - .18) / .06) ** 2)) + .38 * Math.exp(-(((p - .45) / .08) ** 2)));
    case 'steps': return -.5 + 1.4 * Math.exp(-(((p - .3) / .05) ** 2)) + .35 * Math.exp(-(((p - .55) / .07) ** 2)) + (vnoise(x * 120) - .5) * .25;
    case 'ramp': return 2 * p - 1;
    case 'decay': return Math.exp(-4 * p) * Math.cos(2 * Math.PI * 6 * p);
    case 'flat': return 0;
    case 'beat': return Math.sin(2 * Math.PI * f * 6 * x) * Math.sin(2 * Math.PI * f * .5 * x);
    case 'digital': return hash(Math.floor(x * f * 4) + 7) > .5 ? .8 : -.8;
    case 'tilt': return .8 * Math.sin(2 * Math.PI * f * x) * (.6 + .4 * Math.sin(2 * Math.PI * .7 * x));
    case 'spin': return .15 + .7 * Math.tanh(4 * Math.sin(2 * Math.PI * f * x));
    case 'shake': return (vnoise(x * 90) - .5) * 1.8 * (x > .45 && x < .7 ? 1 : .2);
    case 'bars': return hash(Math.floor(x * f * 6) + 3) > .45 ? .8 : -.8;
    case 'drop': return x < .55 ? .75 + (vnoise(x * 80) - .5) * .06 : -.8;   // on, then cut to zero
    case 'rise': return -.8 + 1.6 * (1 - Math.exp(-3.5 * x));   // warming up toward a limit
    default: return Math.sin(2 * Math.PI * f * x);
  }
}
// rising crossings of `level` (-1..1) in [0, upto]
export function crossings(shape, f, level, upto, n = 600) {
  const out = []; let prev = wave(shape, 0, f);
  for (let i = 1; i <= n * upto; i++) { const x = i / n, v = wave(shape, x, f); if (prev < level && v >= level) out.push(x); prev = v; }
  return out;
}

// ---------- text ----------
export function wrap(g, font, text, maxW) {
  g.font = font; const words = String(text || '').split(/\s+/), out = []; let cur = '';
  for (const w of words) { const n = cur ? cur + ' ' + w : w; if (g.measureText(n).width > maxW && cur) { out.push(cur); cur = w; } else cur = n; }
  if (cur) out.push(cur); return out;
}
export function fitFont(g, weight, size, family, text, maxW) {
  g.font = `${weight} ${size}px ${family}`; const w = g.measureText(text).width;
  if (w > maxW) size = Math.floor(size * maxW / w);
  return `${weight} ${size}px ${family}`;
}

// ---------- shared overlay: hook, header, scene title, subtitles ----------
export function makeOverlay(g, spec, TL, th) {
  const cues = TL.lines.map((v, i) => ({ t0: v.t - .05, t1: Math.min(TL.lines[i + 1] ? TL.lines[i + 1].t - .06 : TL.DUR, Math.max(v.t + v.d + .6, v.t + 1.8)), text: v.sub }));
  window.CUES = cues;
  const s1 = TL.lines[0], hookEnd = Math.max(1.8, s1.t + s1.d);
  function hook(t) {
    if (!spec.hook || t > hookEnd) return false;
    const a = Math.min(fade(t, 0, .12), 1 - fade(t, hookEnd - .25, .25)), sc = .7 + .3 * eo(seg(t, 0, .25));
    const plain = spec.hook.replace(/\*/g, ''), parts = spec.hook.split(/(\*[^*]+\*)/).filter(Boolean);
    g.save(); g.globalAlpha = a; g.translate(W / 2, th.hookY || 250); g.scale(sc, sc);
    g.font = fitFont(g, th.hookWeight || 900, th.hookSize || 108, th.hookFont || 'Inter', plain, W - 100);
    let x = -g.measureText(plain).width / 2; g.textAlign = 'left'; g.lineJoin = 'round';
    for (const p of parts) { const key = p.startsWith('*'), s = p.replace(/\*/g, ''); g.lineWidth = 14; g.strokeStyle = 'rgba(0,0,0,.9)'; g.strokeText(s, x, 0); g.fillStyle = key ? th.hookKey || '#FFD23F' : '#fff'; g.fillText(s, x, 0); x += g.measureText(s).width; }
    g.restore(); return true;
  }
  function header(t, sc) {
    const a = fade(t, hookEnd - .2, .4);
    g.save(); g.globalAlpha = a; g.textBaseline = 'alphabetic';
    g.font = `600 26px ${th.mono || 'JBMono'}`; g.fillStyle = th.acc; g.textAlign = 'left'; g.fillText(th.badge, 60, 140);
    g.textAlign = 'right'; g.fillStyle = th.dim; g.fillText('ECHO LAB 3D', W - 60, 140);
    if (sc && sc.title) {
      const k = eo(seg(t, sc.t0 + .05, sc.t0 + .45)), out = 1 - fade(t, sc.t1 - .25, .25);
      g.globalAlpha = a * k * out; g.textAlign = 'center'; g.fillStyle = th.ink;
      g.font = fitFont(g, th.titleWeight || 700, th.titleSize || 58, th.head || 'Inter', sc.title, W - 120);
      g.fillText(sc.title, W / 2 + (1 - k) * 30, 250);
    }
    g.restore();
  }
  function subs(t) {
    const c = cues.find((q) => t >= q.t0 && t <= q.t1); if (!c) return;
    const k = Math.min(fade(t, c.t0, .12), 1 - fade(t, c.t1 - .12, .12)), font = `600 42px ${th.subFont || 'Inter'}`;
    g.save(); g.globalAlpha = k; g.textAlign = 'center'; g.font = font;
    const ls = wrap(g, font, c.text, 960);
    if (th.light) {   // light looks: a dark pill keeps the white subtitles readable
      const w = Math.max(...ls.map((l) => g.measureText(l).width)) + 56, h = ls.length * 54 + 30;
      g.fillStyle = 'rgba(18,14,10,.82)'; g.beginPath(); g.roundRect(W / 2 - w / 2, 1772 - h + 18, w, h, 26); g.fill();
    } else { g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 16; }
    g.fillStyle = '#fff'; ls.forEach((ln, i) => g.fillText(ln, W / 2, 1772 - (ls.length - 1 - i) * 54));
    g.restore();
  }
  return { hook, header, subs, hookEnd };
}

// ---------- shared scenes (drawn in rect R = {x, y, w, h} with the style's theme) ----------
function glow(g, th, c, b = 18) { if (th.glow) { g.shadowColor = c; g.shadowBlur = b; } }
export function sceneObject(g, sc, t, th, R) {
  const k = t - sc.t0, cx = R.x + R.w / 2, cy = R.y + R.h * .44, s = Math.min(R.w, R.h) * .62;
  g.save(); glow(g, th, th.ink, 14);
  const hs = drawGlyph(g, glyphName(sc.glyph), cx, cy - (1 - eo(seg(k, 0, .6))) * 40, s, { color: th.ink, lw: th.lw || 6, k: eo(seg(k, 0, .9)), fill: th.glyphFill });
  g.restore();
  if (k > .7) {   // the hidden sensor: pulsing rings + a callout
    const a = fade(k, .7, .3);
    g.save(); g.globalAlpha = a; glow(g, th, th.acc, 24); g.strokeStyle = th.acc; g.fillStyle = th.acc; g.lineWidth = 4;
    g.beginPath(); g.arc(hs[0], hs[1], 12, 0, 7); g.fill();
    for (let i = 0; i < 3; i++) { const p = fr((k - .7) * .8 + i / 3); g.globalAlpha = a * (1 - p); g.beginPath(); g.arc(hs[0], hs[1], 14 + p * 70, 0, 7); g.stroke(); }
    g.globalAlpha = a;
    if (sc.spot) {   // callout above the object, leader line down to the hotspot
      const lx = Math.min(W - 220, Math.max(220, hs[0])), ly = cy - s * .5 - 50;
      g.shadowBlur = 0; g.lineWidth = 3; g.setLineDash([8, 8]); g.beginPath(); g.moveTo(hs[0], hs[1] - 16); g.lineTo(lx, ly + 18); g.stroke(); g.setLineDash([]);
      g.font = `700 42px ${th.head || 'Inter'}`; g.textAlign = 'center'; const lw = g.measureText(sc.spot).width;
      g.fillStyle = th.panel2 || 'rgba(0,0,0,.75)'; g.strokeStyle = th.acc; g.lineWidth = 3; g.beginPath(); g.roundRect(lx - lw / 2 - 22, ly - 46, lw + 44, 66, 33); g.fill(); g.stroke();
      g.fillStyle = th.acc; g.fillText(sc.spot, lx, ly + 2);
    }
    g.restore();
  }
  if (sc.label) {
    const a = fade(k, .4, .4);
    g.save(); g.globalAlpha = a; g.textAlign = 'center'; g.fillStyle = th.ink; g.font = fitFont(g, 700, 60, th.head || 'Inter', sc.label, R.w - 60);
    g.fillText(sc.label, cx, R.y + R.h - 40); g.restore();
  }
}
export function sceneFormula(g, sc, t, th, R) {
  const k = t - sc.t0, text = String(sc.text || ''), n = Math.floor(clamp(k / 1.2) * text.length + .999);
  const cx = R.x + R.w / 2, cy = R.y + R.h * .45;
  g.save(); g.textAlign = 'center';
  g.fillStyle = th.panel || 'rgba(255,255,255,.06)'; g.strokeStyle = th.acc; g.lineWidth = 3; glow(g, th, th.acc, 12);
  const pw = R.w - 80, ph = 300; g.beginPath(); g.roundRect(cx - pw / 2, cy - ph / 2 - 30, pw, ph, 24); g.fill(); g.stroke();
  g.font = fitFont(g, 800, 92, th.formulaFont || th.mono || 'JBMono', text, pw - 60); g.fillStyle = th.ink; glow(g, th, th.ink, 10);
  g.fillText(text.slice(0, n), cx, cy + 10);
  if (k % .8 < .45 && n < text.length) { const w = g.measureText(text.slice(0, n)).width; g.fillRect(cx + w / 2 + 6, cy - 60, 8, 76); }
  if (sc.sub) { g.globalAlpha = fade(k, 1.2, .4); g.shadowBlur = 0; g.font = `500 40px ${th.head || 'Inter'}`; g.fillStyle = th.dim; wrap(g, g.font, sc.sub, pw - 40).forEach((l, i) => g.fillText(l, cx, cy + 90 + i * 48)); }
  g.restore();
}
export function sceneList(g, sc, t, th, R, bad) {
  const items = (sc.items || []).slice(0, bad ? 2 : 3), k = t - sc.t0, n = items.length, gap = 26, ch = Math.min(300, (R.h - gap * (n - 1)) / n);
  const y0 = R.y + (R.h - (ch * n + gap * (n - 1))) / 2;
  items.forEach((it, i) => {
    const kk = seg(k, .15 + i * .45, .6 + i * .45); if (kk <= 0) return;
    const y = y0 + i * (ch + gap), x = R.x + 30 + (1 - back(kk)) * 120;
    g.save(); g.globalAlpha = clamp(kk * 2);
    g.fillStyle = th.panel || 'rgba(255,255,255,.06)'; g.strokeStyle = bad ? th.bad : th.acc; g.lineWidth = 3;
    g.beginPath(); g.roundRect(x, y, R.w - 60, ch, 22); g.fill(); g.stroke();
    glow(g, th, th.ink, 10); drawGlyph(g, glyphName(it.prop || it.glyph), x + ch * .55, y + ch / 2, ch * .62, { color: th.ink, lw: 5 });
    if (bad) { g.strokeStyle = th.bad; g.lineWidth = 12; glow(g, th, th.bad, 16); const c = [x + ch * .55, y + ch / 2], r = ch * .3; g.beginPath(); g.moveTo(c[0] - r, c[1] - r); g.lineTo(c[0] + r, c[1] + r); g.moveTo(c[0] + r, c[1] - r); g.lineTo(c[0] - r, c[1] + r); g.stroke(); }
    g.shadowBlur = 0; g.textAlign = 'left'; g.fillStyle = th.ink; const tx = x + ch * 1.1, tw = R.w - 60 - ch * 1.1 - 30;
    g.font = fitFont(g, 700, 52, th.head || 'Inter', it.label || '', tw); g.fillText(it.label || '', tx, y + ch / 2 + (it.sub ? -6 : 18));
    if (it.sub) { g.font = fitFont(g, 500, 36, th.head || 'Inter', it.sub, tw); g.fillStyle = th.dim; g.fillText(it.sub, tx, y + ch / 2 + 44); }
    g.restore();
  });
}
export function sceneCard(g, sc, t, th, R, spec) {
  const k = t - sc.t0, cx = W / 2;
  g.save(); g.textAlign = 'center';
  const a = eo(seg(k, 0, .5)); g.globalAlpha = a;
  g.font = `800 40px ${th.mono || 'JBMono'}`; g.fillStyle = th.acc; g.fillText(sc.tagline || 'ECHO LAB 3D', cx, R.y + 80);
  (sc.lines || []).slice(0, 3).forEach((l, i) => {
    const kk = eo(seg(k, .3 + i * .25, .7 + i * .25)); g.globalAlpha = kk;
    g.fillStyle = th.panel || 'rgba(255,255,255,.06)'; g.beginPath(); g.roundRect(R.x + 50, R.y + 150 + i * 150 - (1 - kk) * 30, R.w - 100, 120, 20); g.fill();
    g.fillStyle = th.ink; g.font = fitFont(g, 700, 54, th.head || 'Inter', l, R.w - 160); g.fillText(l, cx, R.y + 228 + i * 150 - (1 - kk) * 30);
  });
  const sk = back(seg(k, 1.2, 1.7)); g.globalAlpha = clamp(sk);
  const share = sc.share || 'Us dost ko bhejo jo ye jaanna chahta hai!';
  g.translate(cx, R.y + R.h - 140); g.scale(sk, sk);
  g.fillStyle = th.acc; glow(g, th, th.acc, 24); g.beginPath(); g.roundRect(-(R.w - 120) / 2, -80, R.w - 120, 150, 75); g.fill();
  g.shadowBlur = 0; g.fillStyle = th.onAcc || '#111'; g.font = fitFont(g, 800, 50, th.head || 'Inter', share + '  ➤', R.w - 200); g.fillText(share + '  ➤', 0, 12);
  g.restore();
}

// ---------- standard sound events per scene ----------
export function baseEvents(TL) {
  const EV = [{ t: 0, type: 'hookPing' }, { t: .02, type: 'openHit' }];
  for (const s of TL.scenes) {
    if (s.i === 0) continue;
    const t = s.t0 + .05;
    if (s.do === 'formula') EV.push({ t, type: 'pen', d: 1.2 });
    else if (s.do === 'uses') (s.items || []).slice(0, 3).forEach((_, i) => EV.push({ t: s.t0 + .15 + i * .45, type: 'pop' }));
    else if (s.do === 'limits') (s.items || []).slice(0, 2).forEach((_, i) => EV.push({ t: s.t0 + .15 + i * .45, type: 'stamp' }));
    else if (s.do === 'card') EV.push({ t, type: 'card' }, { t: s.t0 + 1.2, type: 'pop' });
    else EV.push({ t, type: s.i % 2 ? 'wipe' : 'pull' });
    if (s.title) EV.push({ t: s.t0 + .1, type: 'label' });
  }
  return EV;
}
export function finish(EV, TL, render) {
  EV.sort((a, b) => a.t - b.t);
  window.EV = EV; window.DUR = TL.DUR; window.render = render; window.TEXTS = () => [];
}

// a generic line graph (shape over time) with an optional threshold line; returns the crossing count drawn so far
export function sceneGraph(g, sc, t, th, R) {
  const k = t - sc.t0, x0 = R.x + 60, x1 = R.x + R.w - 40, y0 = R.y + 200, y1 = R.y + R.h - 180, cy = (y0 + y1) / 2, amp = (y1 - y0) * .38;
  const sh = sc.shape || 'ramp', f = +sc.freq || 2, rv = eo(seg(k, .2, Math.max(1.8, (sc.t1 - sc.t0) * .75)));
  g.save(); g.strokeStyle = th.dim; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, y0 - 40); g.lineTo(x0, y1 + 30); g.lineTo(x1, y1 + 30); g.stroke();
  g.font = `600 30px ${th.mono || 'JBMono'}`; g.fillStyle = th.dim; g.textAlign = 'left'; g.fillText(sc.yLabel || '', x0 + 14, y0 - 54); g.textAlign = 'right'; g.fillText(sc.xLabel || 'samay →', x1, y1 + 80);
  g.strokeStyle = th.acc; g.lineWidth = 6; if (th.glow) { g.shadowColor = th.acc; g.shadowBlur = 18; } g.beginPath();
  for (let i = 0; i <= 600 * rv; i++) { const u = i / 600, y = cy - amp * wave(sh, u, f); i ? g.lineTo(x0 + (x1 - x0) * u, y) : g.moveTo(x0, y); }
  g.stroke(); g.shadowBlur = 0;
  let n = null;
  if (sc.level != null) {
    const lv = clamp(+sc.level * 2 - 1, -.9, .9), y = cy - amp * lv; g.strokeStyle = th.bad; g.lineWidth = 3; g.setLineDash([16, 12]); g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); g.setLineDash([]);
    if (sc.level_label) { g.font = `700 30px ${th.mono || 'JBMono'}`; g.fillStyle = th.bad; g.textAlign = 'right'; g.fillText(sc.level_label, x1, y - 16); }
    const cs = crossings(sh, f, lv, rv); n = cs.length; g.fillStyle = th.acc2 || th.acc; for (const u of cs) { g.beginPath(); g.arc(x0 + (x1 - x0) * u, y, 11, 0, 7); g.fill(); }
  }
  if (sc.label) { g.font = fitFont(g, 700, 44, th.head || 'Inter', sc.label, x1 - x0); g.fillStyle = th.ink; g.textAlign = 'center'; g.fillText(sc.label, (x0 + x1) / 2, R.y + 100); }
  g.restore(); return n;
}
// the first number in a string ("100°C" -> 100), for animated readouts
export const num = (s, d = 0) => { const m = String(s ?? '').match(/-?\d+(?:\.\d+)?/); return m ? +m[0] : d; };
