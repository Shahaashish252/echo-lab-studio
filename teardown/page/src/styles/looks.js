// A per-video LOOK, designed by the art director for each topic (spec.look): palette, background, type, texture, transitions.
// Any look can be combined with any scene types, so no two videos need to look the same.
import { W, H, hash, vnoise, clamp } from './common.js';

export const FONTS = ['Inter', 'Jost', 'Orbitron', 'JBMono', 'Bangers', 'ArchDaughter', 'PressStart'];
export const BACKGROUNDS = ['plain', 'grid', 'blueprint', 'dots', 'stars', 'waves', 'perspective', 'hex', 'rays', 'aurora', 'paper', 'circuit', 'rings', 'stripes'];
export const TEXTURES = ['none', 'scanlines', 'grain', 'vignette'];
export const TRANSITIONS = ['fade', 'slide', 'zoom', 'wipe', 'glitch', 'flash', 'rise'];

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (c, d) => (HEX.test(String(c || '')) ? c : d);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
export const rgba = (h, a) => `rgba(${rgb(h).join(',')},${a})`;

export function themeFrom(L) {
  const p = L.palette || {};
  const bg1 = hex(p.bg1, '#101626'), bg2 = hex(p.bg2, '#05070d');
  let ink = hex(p.ink, '#f2f4ff'); if (contrast(ink, bg1) < 7) ink = lum(bg1) > .4 ? '#14161c' : '#f4f6ff';
  let acc = hex(p.acc, '#ffb347'); if (contrast(acc, bg1) < 2.6) acc = lum(bg1) > .4 ? '#d2531c' : '#ffb347';
  let acc2 = hex(p.acc2, '#5fe6ff'); if (contrast(acc2, bg1) < 2.2) acc2 = lum(bg1) > .4 ? '#1d5fd1' : '#5fe6ff';
  const bad = hex(p.bad, '#ff4d5e'), light = lum(bg1) > .4;
  return { badge: String(L.badge || '● ECHO LAB').slice(0, 26), ink, dim: rgba(ink, .62), acc, acc2, acc3: hex(p.acc3, acc2), bad, panel: rgba(acc, light ? .1 : .08),
    panel2: light ? 'rgba(255,255,255,.85)' : 'rgba(0,0,0,.72)', glow: L.glow !== false && !light, head: FONTS.includes(L.font) ? L.font : 'Inter',
    mono: FONTS.includes(L.mono) ? L.mono : 'JBMono', hookFont: FONTS.includes(L.hookFont) ? L.hookFont : (FONTS.includes(L.font) ? L.font : 'Inter'),
    titleWeight: L.font === 'Bangers' || L.font === 'PressStart' || L.font === 'ArchDaughter' ? 400 : 800, hookWeight: ['Bangers', 'PressStart', 'ArchDaughter'].includes(L.hookFont || L.font) ? 400 : 900,
    onAcc: lum(acc) > .35 ? '#111' : '#fff', hookKey: acc2, lw: 5, light, bg1, bg2 };
}

export function paint(g, L, TH, t) {
  const { bg1, bg2, ink, acc, acc2 } = TH, kind = BACKGROUNDS.includes(L.background) ? L.background : 'grid';
  const gr = L.gradient === 'linear' ? g.createLinearGradient(0, 0, 0, H) : g.createRadialGradient(W / 2, H * .44, 60, W / 2, H * .5, H * .85);
  gr.addColorStop(0, bg1); gr.addColorStop(1, bg2); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.save();
  const line = (x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  if (kind === 'grid') { g.strokeStyle = rgba(ink, .06); g.lineWidth = 1.5; for (let x = 0; x <= W; x += 60) line(x, 0, x, H); for (let y = 0; y <= H; y += 60) line(0, y, W, y); }
  else if (kind === 'blueprint') { g.strokeStyle = rgba(ink, .05); g.lineWidth = 1; for (let x = 0; x <= W; x += 30) line(x, 0, x, H); for (let y = 0; y <= H; y += 30) line(0, y, W, y);
    g.strokeStyle = rgba(ink, .13); g.lineWidth = 2; for (let x = 0; x <= W; x += 150) line(x, 0, x, H); for (let y = 0; y <= H; y += 150) line(0, y, W, y); }
  else if (kind === 'dots') { g.fillStyle = rgba(acc, .14); for (let x = 30; x < W; x += 54) for (let y = 30; y < H; y += 54) { g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill(); } }
  else if (kind === 'stars') { for (let i = 0; i < 140; i++) { g.fillStyle = rgba(ink, (.1 + .3 * (.5 + .5 * Math.sin(t * 1.3 + i))) * .6); g.fillRect(hash(i) * W, hash(i + 99) * H, 2.5, 2.5); } }
  else if (kind === 'waves') { g.lineWidth = 3; for (let j = 0; j < 7; j++) { g.strokeStyle = rgba(j % 2 ? acc : acc2, .10); g.beginPath(); for (let x = 0; x <= W; x += 12) { const y = 300 + j * 230 + 40 * Math.sin(x / 140 + t * .8 + j); x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); } }
  else if (kind === 'perspective') { const hz = 1080; g.strokeStyle = rgba(acc, .16); g.lineWidth = 2; for (let i = -12; i <= 12; i++) line(W / 2 + i * 30, hz, W / 2 + i * 260, 1500);
    for (let j = 0; j < 9; j++) { const z = ((j + (t * .6) % 1) / 9) ** 2; g.globalAlpha = .3 + .7 * z; line(0, hz + 420 * z, W, hz + 420 * z); } }
  else if (kind === 'hex') { g.strokeStyle = rgba(acc, .10); g.lineWidth = 2; const r = 46, dx = r * Math.sqrt(3); for (let row = 0; row * r * 1.5 < H + r; row++) for (let c = -1; c * dx < W + dx; c++) { const cx = c * dx + (row % 2) * dx / 2, cy = row * r * 1.5; g.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; k ? g.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)) : g.moveTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); } g.closePath(); g.stroke(); } }
  else if (kind === 'rays') { g.translate(W / 2, -200); g.rotate(t * .05); for (let i = 0; i < 18; i++) { g.fillStyle = rgba(i % 2 ? acc : ink, .035); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 2600, i * Math.PI / 9, i * Math.PI / 9 + Math.PI / 18); g.fill(); } }
  else if (kind === 'aurora') { for (let i = 0; i < 4; i++) { const x = W * (.2 + .6 * vnoise(t * .15 + i * 7)), y = H * (.2 + .6 * vnoise(t * .12 + i * 13)), rg = g.createRadialGradient(x, y, 10, x, y, 620); rg.addColorStop(0, rgba(i % 2 ? acc : acc2, .16)); rg.addColorStop(1, rgba(acc, 0)); g.fillStyle = rg; g.fillRect(0, 0, W, H); } }
  else if (kind === 'paper') { for (let i = 0; i < 2500; i++) { g.fillStyle = rgba(ink, .035 * hash(i + 5)); g.fillRect(hash(i) * W, hash(i + 777) * H, 2, 2); } g.strokeStyle = rgba(acc, .35); g.lineWidth = 3; line(110, 0, 110, H);
    g.strokeStyle = rgba(acc2, .12); g.lineWidth = 2; for (let y = 120; y < H; y += 64) line(0, y, W, y); }
  else if (kind === 'circuit') { g.strokeStyle = rgba(acc, .12); g.fillStyle = rgba(acc, .18); g.lineWidth = 3; for (let i = 0; i < 46; i++) { let x = Math.round(hash(i) * 18) * 60, y = Math.round(hash(i + 50) * 32) * 60; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { if (hash(i * 7 + k) > .5) x += 60 * (hash(i + k) > .5 ? 2 : -2); else y += 120; g.lineTo(x, y); } g.stroke(); g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); } }
  else if (kind === 'rings') { g.strokeStyle = rgba(acc, .08); g.lineWidth = 3; for (let i = 0; i < 14; i++) { const r = ((i * 110 + t * 40) % 1540); g.beginPath(); g.arc(W / 2, H * .45, r, 0, 7); g.stroke(); } }
  else if (kind === 'stripes') { g.translate(W / 2, H / 2); g.rotate(-.5); for (let x = -1600; x < 1600; x += 120) { g.fillStyle = rgba(acc, .04); g.fillRect(x + (t * 30) % 120, -1600, 50, 3200); } }
  g.restore();
}

export function texture(g, L, t) {
  const k = TEXTURES.includes(L.texture) ? L.texture : 'vignette';
  if (k === 'scanlines') { g.fillStyle = 'rgba(0,0,0,.14)'; for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1.5); }
  else if (k === 'grain') { const o = Math.floor(t * 24) * 13; for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(${hash(i + o) > .5 ? '255,255,255' : '0,0,0'},.05)`; g.fillRect(hash(i * 3 + o) * W, hash(i * 7 + o) * H, 2, 2); } }
  else if (k === 'vignette') { const v = g.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, H * .75); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.38)'); g.fillStyle = v; g.fillRect(0, 0, W, H); }
}

// scene enter/exit: returns {alpha, apply(g)} for the frame
export function transition(L, t, sc, cont, keep) {
  const kind = TRANSITIONS.includes(L.transition) ? L.transition : 'slide', a = clamp((t - sc.t0) / .35), e = 1 - Math.pow(1 - a, 3), out = clamp((sc.t1 - t) / .2);
  const into = cont ? 1 : e, alpha = Math.min(into, keep ? 1 : out);
  const apply = (g) => {
    if (cont) return;
    if (kind === 'slide') g.translate((1 - e) * -70, 0);
    else if (kind === 'rise') g.translate(0, (1 - e) * 60);
    else if (kind === 'zoom') { const z = .92 + .08 * e; g.translate(W / 2, 880); g.scale(z, z); g.translate(-W / 2, -880); }
    else if (kind === 'wipe' && a < 1) { g.beginPath(); g.rect(0, 0, W * e, H); g.clip(); }
  };
  return { alpha: kind === 'wipe' ? Math.min(1, keep ? 1 : out) : alpha, apply, kind, a };
}
export function overlayFx(g, L, TH, t, sc, a) {
  if (!sc.i || a >= 1) return;
  const kind = L.transition;
  if (kind === 'flash') { g.fillStyle = rgba(TH.acc, .22 * (1 - a)); g.fillRect(0, 0, W, H); }
  else if (kind === 'glitch') { g.fillStyle = rgba(TH.acc2, .25 * (1 - a)); for (let i = 0; i < 6; i++) g.fillRect(0, hash(i + Math.floor(t * 30)) * H, W, 6 + hash(i + 3) * 30); }
  else if (kind === 'wipe') { g.fillStyle = TH.acc; g.fillRect(W * (1 - Math.pow(1 - a, 3)) - 8, 0, 16, H); }
}
