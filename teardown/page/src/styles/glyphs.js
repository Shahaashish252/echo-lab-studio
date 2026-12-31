// Line-art everyday objects for the 2D styles. drawGlyph(g, name, x, y, size, {color, lw, k, fill}) draws `name` centred at
// (x, y) in a size×size box; k (0..1) draws it on progressively. Each glyph returns its sensor hotspot (canvas coords).
export const GLYPHS = ['phone', 'watch', 'earbud', 'card', 'car', 'washer', 'printer', 'vacuum', 'scanner', 'dispenser', 'cycle', 'wheel',
  'hoverboard', 'remote', 'bulb', 'finger', 'heart', 'tank', 'speaker', 'mic', 'chip', 'magnet', 'coil', 'led', 'house', 'fan', 'sensor',
  'robot', 'person', 'laptop', 'thermo', 'glass', 'plant', 'door', 'flame', 'sun', 'drone', 'tv', 'ac', 'lock', 'pan', 'kettle', 'iron', 'cooktop', 'charger', 'tag', 'gate', 'fridge', 'mouse', 'nozzle'];

function rr(g, x, y, w, h, r) { g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
const circ = (g, x, y, r) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2); };
const line = (g, ...p) => { g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); };

// each entry: (g, s) => hotspot [hx, hy] in units of s (box is -.5..+.5); paths are added to the current path
const D = {
  phone: (g) => { rr(g, -.24, -.46, .48, .92, .07); rr(g, -.2, -.38, .4, .74, .02); line(g, -.06, -.42, .06, -.42); circ(g, 0, .42, .025); return [.08, -.1]; },
  watch: (g) => { rr(g, -.14, -.5, .28, .23, .04); rr(g, -.14, .27, .28, .23, .04); rr(g, -.22, -.28, .44, .56, .1); rr(g, -.17, -.22, .34, .44, .06); rr(g, .22, -.06, .05, .12, .02); return [0, 0]; },
  earbud: (g) => { circ(g, -.1, -.16, .22); circ(g, -.1, -.16, .1); rr(g, .02, -.06, .13, .5, .065); return [.085, .38]; },
  card: (g) => { rr(g, -.45, -.29, .9, .58, .05); for (const i of [.06, .1, .14]) rr(g, -.45 + i, -.29 + i, .9 - 2 * i, .58 - 2 * i, .03); rr(g, -.34, -.07, .13, .11, .015); return [.18, .12]; },
  car: (g) => { g.moveTo(-.48, .14); g.lineTo(-.48, .0); g.lineTo(-.3, -.04); g.lineTo(-.18, -.2); g.lineTo(.16, -.2); g.lineTo(.3, -.04); g.lineTo(.46, 0); g.lineTo(.48, .14); g.closePath();
    line(g, -.16, -.04, -.08, -.17, .14, -.17, .22, -.04); circ(g, -.28, .16, .1); circ(g, .28, .16, .1); return [.47, .06]; },
  washer: (g) => { rr(g, -.36, -.46, .72, .92, .05); line(g, -.36, -.3, .36, -.3); circ(g, .22, -.38, .04); rr(g, -.28, -.41, .3, .06, .02); circ(g, 0, .08, .27); circ(g, 0, .08, .19); return [0, .08]; },
  printer: (g) => { rr(g, -.44, -.12, .88, .36, .05); rr(g, -.26, -.44, .52, .32, .01); line(g, -.3, .02, .3, .02); rr(g, -.25, .24, .5, .16, .01); circ(g, .34, -.03, .025); return [-.18, -.12]; },
  vacuum: (g) => { circ(g, 0, 0, .44); circ(g, 0, 0, .34); g.moveTo(-.3, -.33); g.arc(0, 0, .45, -2.3, -.84); circ(g, 0, .08, .07); circ(g, 0, -.22, .04); return [0, -.42]; },
  scanner: (g) => { rr(g, -.42, -.36, .62, .28, .1); g.moveTo(.0, -.08); g.lineTo(-.12, .44); g.lineTo(.06, .46); g.lineTo(.16, -.08); line(g, -.06, .0, -.18, .1); rr(g, -.46, -.3, .08, .16, .03); return [-.44, -.22]; },
  dispenser: (g) => { rr(g, -.3, -.3, .6, .8, .05); rr(g, -.2, -.5, .4, .2, .06); rr(g, -.08, .02, .16, .1, .02); line(g, 0, .12, 0, .2); rr(g, -.2, .3, .4, .06, .02); return [.3, -.2]; },
  cycle: (g) => { circ(g, -.28, .16, .2); circ(g, .28, .16, .2); line(g, -.28, .16, -.04, .16, .16, -.12, -.12, -.12, -.28, .16); line(g, -.04, .16, -.14, -.22, -.24, -.22); line(g, .28, .16, .16, -.12, .12, -.26, .22, -.28); return [.28, .02]; },
  wheel: (g) => { circ(g, 0, 0, .44); circ(g, 0, 0, .38); circ(g, 0, 0, .05); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; line(g, .05 * Math.cos(a), .05 * Math.sin(a), .38 * Math.cos(a), .38 * Math.sin(a)); } return [0, -.32]; },
  hoverboard: (g) => { rr(g, -.46, -.07, .92, .14, .07); circ(g, -.36, .06, .14); circ(g, .36, .06, .14); rr(g, -.3, -.12, .2, .05, .02); rr(g, .1, -.12, .2, .05, .02); return [0, 0]; },
  remote: (g) => { rr(g, -.14, -.46, .28, .92, .08); circ(g, 0, -.3, .05); for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) circ(g, -.07 + c * .07, -.12 + r * .1, .022); return [0, -.46]; },
  bulb: (g) => { g.moveTo(-.12, .16); g.arc(0, -.12, .3, Math.PI * .72, Math.PI * .28); g.lineTo(.12, .16); g.closePath(); rr(g, -.13, .17, .26, .2, .03); line(g, -.13, .24, .13, .24); line(g, -.13, .3, .13, .3); line(g, -.06, .0, 0, -.14, .06, 0); return [0, -.12]; },
  finger: (g) => { rr(g, -.15, -.48, .3, 1, .15); rr(g, -.09, -.43, .18, .2, .07); line(g, -.11, .02, .11, .02); line(g, -.11, .22, .11, .22); return [0, -.28]; },
  heart: (g) => { g.moveTo(0, .38); g.bezierCurveTo(-.5, .02, -.36, -.42, 0, -.18); g.bezierCurveTo(.36, -.42, .5, .02, 0, .38); return [0, 0]; },
  tank: (g) => { rr(g, -.32, -.42, .64, .84, .04); g.moveTo(-.32, 0); for (let i = 0; i <= 8; i++) g.lineTo(-.32 + i * .08, (i % 2 ? .02 : -.02)); circ(g, .16, -.04, .06); line(g, .16, -.1, .16, -.36); return [.16, -.04]; },
  speaker: (g) => { rr(g, -.3, -.44, .6, .88, .05); circ(g, 0, .12, .2); circ(g, 0, .12, .08); circ(g, 0, -.24, .08); return [0, .12]; },
  mic: (g) => { rr(g, -.12, -.46, .24, .46, .12); line(g, -.12, -.3, .12, -.3); line(g, -.12, -.18, .12, -.18); g.moveTo(-.2, -.12); g.arc(0, -.12, .2, Math.PI, 0, true); line(g, 0, .08, 0, .34, -.14, .34, .14, .34); return [0, -.3]; },
  chip: (g) => { rr(g, -.25, -.25, .5, .5, .03); circ(g, -.17, -.17, .03); for (let i = 0; i < 4; i++) { const y = -.18 + i * .12; line(g, -.25, y, -.36, y); line(g, .25, y, .36, y); } return [0, 0]; },
  magnet: (g) => { g.moveTo(-.3, .4); g.lineTo(-.3, -.06); g.arc(0, -.06, .3, Math.PI, 0); g.lineTo(.3, .4); g.lineTo(.12, .4); g.lineTo(.12, -.06); g.arc(0, -.06, .12, 0, Math.PI, true); g.lineTo(-.12, .4); g.closePath(); line(g, -.3, .24, -.12, .24); line(g, .12, .24, .3, .24); return [0, .32]; },
  coil: (g) => { for (let i = 0; i < 7; i++) g.ellipse(-.3 + i * .1, 0, .06, .26, 0, 0, Math.PI * 2); line(g, -.3, .26, -.44, .4); line(g, .3, .26, .44, .4); g.moveTo(.36, 0); return [0, 0]; },
  led: (g) => { g.moveTo(-.14, .1); g.lineTo(-.14, -.2); g.arc(0, -.2, .14, Math.PI, 0); g.lineTo(.14, .1); g.closePath(); rr(g, -.18, .1, .36, .06, .01); line(g, -.06, .16, -.06, .46); line(g, .06, .16, .06, .38); return [0, -.18]; },
  house: (g) => { line(g, -.4, -.02, 0, -.4, .4, -.02); rr(g, -.32, -.08, .64, .5, .01); rr(g, -.08, .14, .16, .28, .01); rr(g, .14, .02, .12, .12, .01); return [.2, .08]; },
  fan: (g) => { circ(g, 0, 0, .44); circ(g, 0, 0, .06); for (let i = 0; i < 3; i++) { const a = i * 2.094; g.moveTo(.06 * Math.cos(a), .06 * Math.sin(a)); g.quadraticCurveTo(.4 * Math.cos(a - .5), .4 * Math.sin(a - .5), .38 * Math.cos(a + .25), .38 * Math.sin(a + .25)); g.quadraticCurveTo(.2 * Math.cos(a + .4), .2 * Math.sin(a + .4), .06 * Math.cos(a + .6), .06 * Math.sin(a + .6)); } return [0, 0]; },
  sensor: (g) => { rr(g, -.42, -.26, .84, .5, .04); rr(g, .04, -.12, .24, .2, .02); circ(g, -.2, -.02, .12); circ(g, -.2, -.02, .06); for (let i = 0; i < 4; i++) line(g, -.15 + i * .1, .24, -.15 + i * .1, .4); circ(g, -.34, -.18, .025); circ(g, .34, -.18, .025); return [-.2, -.02]; },
  robot: (g) => { rr(g, -.22, -.44, .44, .3, .06); circ(g, -.09, -.3, .04); circ(g, .09, -.3, .04); line(g, 0, -.44, 0, -.5); rr(g, -.28, -.1, .56, .44, .05); line(g, -.28, 0, -.42, .16); line(g, .28, 0, .42, .16); line(g, -.14, .34, -.14, .48); line(g, .14, .34, .14, .48); return [0, -.3]; },
  person: (g) => { circ(g, 0, -.34, .12); line(g, 0, -.22, 0, .14); line(g, -.22, -.08, 0, -.14, .22, -.08); line(g, 0, .14, -.14, .46); line(g, 0, .14, .14, .46); return [0, -.06]; },
  laptop: (g) => { rr(g, -.34, -.34, .68, .44, .03); rr(g, -.3, -.3, .6, .36, .01); g.moveTo(-.34, .1); g.lineTo(-.46, .22); g.lineTo(.46, .22); g.lineTo(.34, .1); return [0, -.32]; },
  thermo: (g) => { rr(g, -.07, -.46, .14, .66, .07); circ(g, 0, .3, .14); line(g, 0, -.2, 0, .2); for (let i = 0; i < 4; i++) line(g, .07, -.36 + i * .12, .14, -.36 + i * .12); return [0, .3]; },
  glass: (g) => { g.moveTo(-.28, -.4); g.lineTo(-.22, .42); g.lineTo(.22, .42); g.lineTo(.28, -.4); g.moveTo(-.25, -.08); g.lineTo(.25, -.08); return [0, .16]; },
  plant: (g) => { rr(g, -.2, .12, .4, .32, .04); line(g, 0, .12, 0, -.24); g.moveTo(0, -.06); g.quadraticCurveTo(-.3, -.12, -.3, -.36); g.quadraticCurveTo(-.06, -.3, 0, -.06); g.moveTo(0, -.16); g.quadraticCurveTo(.3, -.2, .28, -.44); g.quadraticCurveTo(.04, -.38, 0, -.16); return [0, .3]; },
  door: (g) => { rr(g, -.26, -.46, .52, .92, .02); rr(g, -.2, -.4, .4, .84, .01); circ(g, .13, .04, .03); return [-.2, -.1]; },
  flame: (g) => { g.moveTo(0, .44); g.bezierCurveTo(-.36, .4, -.34, .02, -.12, -.12); g.bezierCurveTo(-.1, .02, 0, .02, .02, -.44); g.bezierCurveTo(.2, -.2, .38, .06, .3, .26); g.bezierCurveTo(.24, .4, .1, .44, 0, .44); return [0, .1]; },
  sun: (g) => { circ(g, 0, 0, .2); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; line(g, .27 * Math.cos(a), .27 * Math.sin(a), .42 * Math.cos(a), .42 * Math.sin(a)); } return [0, 0]; },
  drone: (g) => { rr(g, -.12, -.08, .24, .16, .04); for (const [x, y] of [[-.32, -.24], [.32, -.24], [-.32, .24], [.32, .24]]) { line(g, x * .4, y * .3, x, y); g.ellipse(x, y, .14, .04, 0, 0, Math.PI * 2); } return [0, 0]; },
  tv: (g) => { rr(g, -.46, -.32, .92, .56, .03); rr(g, -.42, -.28, .84, .48, .01); line(g, -.14, .24, -.2, .36, .2, .36, .14, .24); return [.38, .2]; },
  ac: (g) => { rr(g, -.46, -.16, .92, .3, .08); line(g, -.38, .06, .38, .06); for (let i = 0; i < 3; i++) line(g, -.2 + i * .2, .2, -.24 + i * .2, .34); circ(g, .36, -.06, .025); return [.36, -.06]; },
  lock: (g) => { rr(g, -.3, -.06, .6, .5, .06); g.moveTo(-.18, -.06); g.lineTo(-.18, -.22); g.arc(0, -.22, .18, Math.PI, 0); g.lineTo(.18, -.06); circ(g, 0, .14, .06); line(g, 0, .2, 0, .3); return [0, .14]; },
  pan: (g) => { rr(g, -.36, -.08, .62, .2, .06); line(g, .26, -.02, .5, -.08); g.moveTo(-.36, .04); g.lineTo(.26, .04); return [-.05, .12]; },
  kettle: (g) => { g.moveTo(-.26, .36); g.lineTo(-.3, -.2); g.quadraticCurveTo(-.02, -.36, .26, -.2); g.lineTo(.22, .36); g.closePath(); line(g, -.29, -.06, -.44, -.22, -.4, -.3); g.moveTo(.24, -.14); g.quadraticCurveTo(.46, -.1, .42, .14); g.quadraticCurveTo(.38, .3, .23, .26); rr(g, -.34, .36, .62, .08, .03); return [.3, .1]; },
  iron: (g) => { g.moveTo(-.46, .2); g.quadraticCurveTo(-.3, -.12, .1, -.12); g.lineTo(.44, -.12); g.lineTo(.44, .2); g.closePath(); g.moveTo(-.1, -.12); g.quadraticCurveTo(0, -.4, .3, -.38); g.lineTo(.4, -.38); g.lineTo(.4, -.12); circ(g, .16, .04, .05); return [.16, .04]; },
  cooktop: (g) => { rr(g, -.46, -.2, .92, .4, .04); circ(g, 0, 0, .14); circ(g, 0, 0, .09); circ(g, 0, 0, .04); rr(g, .26, .06, .14, .06, .02); return [0, 0]; },
  charger: (g) => { g.ellipse(0, .08, .4, .14, 0, 0, Math.PI * 2); g.moveTo(.4, .08); g.lineTo(.4, .16); g.ellipse(0, .16, .4, .14, 0, 0, Math.PI); g.moveTo(-.4, .16); g.lineTo(-.4, .08); rr(g, -.18, -.4, .36, .44, .05); return [0, .08]; },
  tag: (g) => { rr(g, -.44, -.22, .88, .44, .04); g.moveTo(-.34, -.12); for (let i = 0; i < 4; i++) { const d = i * .04; rr(g, -.34 + d, -.12 + d, .5 - 2 * d, .24 - 2 * d, .01); } rr(g, .22, -.06, .12, .12, .01); return [-.09, 0]; },
  gate: (g) => { rr(g, -.42, -.46, .16, .92, .04); rr(g, .26, -.46, .16, .92, .04); for (let i = 0; i < 3; i++) { g.moveTo(-.18, -.2 + i * .2); g.arc(-.26, -.2 + i * .2, .08, 0, Math.PI * .5); } return [-.34, 0]; },
  fridge: (g) => { rr(g, -.28, -.48, .56, .96, .05); line(g, -.28, -.12, .28, -.12); line(g, .18, -.38, .18, -.22); line(g, .18, -.02, .18, .2); return [0, -.3]; },
  mouse: (g) => { rr(g, -.22, -.4, .44, .8, .22); line(g, -.22, -.1, .22, -.1); line(g, 0, -.4, 0, -.1); circ(g, 0, .2, .04); return [0, .2]; },
  nozzle: (g) => { g.moveTo(-.46, -.3); g.lineTo(.0, -.3); g.lineTo(.42, .06); g.lineTo(.36, .14); g.lineTo(-.04, -.16); g.lineTo(-.46, -.16); g.closePath(); g.moveTo(-.3, -.16); g.quadraticCurveTo(-.36, .2, -.14, .26); line(g, -.2, -.16, -.12, .06); return [.38, .1]; },
};

export function drawGlyph(g, name, x, y, s, o = {}) {
  const f = D[name] || D.sensor, k = o.k ?? 1;
  g.save(); g.translate(x, y); g.rotate(o.rot || 0); g.scale(s * (o.flip ? -1 : 1), s);
  g.beginPath(); const hs = f(g);
  g.restore();
  // stroke in screen space so the line width does not scale
  g.save(); g.translate(x, y); g.rotate(o.rot || 0); g.scale(s * (o.flip ? -1 : 1), s); g.beginPath(); f(g); g.restore();
  g.save();
  if (o.fill) { g.fillStyle = o.fill; g.fill(); }
  g.strokeStyle = o.color || '#fff'; g.lineWidth = o.lw || 5; g.lineJoin = 'round'; g.lineCap = 'round';
  if (k < 1) { const L = s * 4.5; g.setLineDash([Math.max(.01, L * k), L]); }
  g.stroke(); g.restore();
  const c = Math.cos(o.rot || 0), sn = Math.sin(o.rot || 0), hx = hs[0] * s * (o.flip ? -1 : 1), hy = hs[1] * s;
  return [x + hx * c - hy * sn, y + hx * sn + hy * c];
}
export const glyphName = (n) => (D[n] ? n : 'sensor');
