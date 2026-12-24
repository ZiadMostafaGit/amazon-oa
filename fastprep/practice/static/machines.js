/* machines.js: the 28 moving machines, one per topic, and the colours they are drawn in.
 *
 * A machine is a list of poses computed by really running the technique on a
 * small example; one spring moves between poses. pen draws the same shapes as
 * ink line-work on paper (unsolved) or as solid shapes on colour (solved).
 * This file knows nothing about pages, problems or progress. */
'use strict';

const Machines = (() => {
/* ---------- colour ---------- */
const C = { ...Paint.C, white: '#FFFFFF', ink: '#15141A' };
const PAPER = ['#DAE1E6', '#CBD5DB', '#E5EAED'];
/* a: main shapes, b: the active part, c: third colour, t: text on the flat colour */
const SCHEME = { red: {}, blue: {}, yel: {}, pink: {}, green: {}, sky: {} };
function dress() {
  Object.assign(C, Paint.C);
  const to = {
    red: { bg: C.red, a: C.white, b: C.ink, c: C.pink, t: C.white },
    blue: { bg: C.blue, a: C.white, b: C.yel, c: C.pink, t: C.white },
    yel: { bg: C.yel, a: C.ink, b: C.red, c: C.white, t: C.ink },
    pink: { bg: C.pink, a: C.blue, b: C.ink, c: C.white, t: C.ink },
    green: { bg: C.green, a: C.white, b: C.ink, c: C.yel, t: C.ink },
    sky: { bg: C.sky, a: C.blue, b: C.ink, c: C.white, t: C.ink }
  };
  for (const k in to) Object.assign(SCHEME[k], to[k], { pale: Paint.pale(k, false), paleN: Paint.pale(k, true) });      // pale: before anything is solved
}
dress(); addEventListener('paint', dress);
const COLOUR = Paint.NAMES;

/* ---------- the pen: the same drawing calls give ink line-work on paper, or solid shapes on colour ---------- */
const pen = {
  c: null, solid: false, lw: 1, pal: null, paper: '', W: 100, H: 100,
  col(r) { return r === 'A' ? this.pal.b : r === 'B' ? this.pal.a : this.pal[r] || C[r]; },
  paint(r) {
    const c = this.c; /* A and B are a and b with their colours exchanged; S is always solid ink */
    if (r === 'S') { c.fillStyle = C.ink; c.fill(); return; }
    if (this.solid) { c.fillStyle = this.col(r); c.fill(); return; }
    c.fillStyle = r === 'b' || r === 'B' ? C.ink : this.paper; c.fill(); c.strokeStyle = C.ink; c.lineWidth = this.lw; c.stroke();
  },
  rect(x, y, w, h, r) { if (w <= 0 || h <= 0) return; this.c.beginPath(); this.c.rect(x, y, w, h); this.paint(r); },
  disc(x, y, d, r) { if (d <= .1) return; this.c.beginPath(); this.c.arc(x, y, d, 0, 7); this.paint(r); },
  poly(p, r) { this.c.beginPath(); p.forEach((q, i) => i ? this.c.lineTo(q[0], q[1]) : this.c.moveTo(q[0], q[1])); this.c.closePath(); this.paint(r); },
  sector(x, y, d, from, to, r) { if (d <= .1) return; this.c.beginPath(); this.c.moveTo(x, y); this.c.arc(x, y, d, from, to); this.c.closePath(); this.paint(r); },
  path(p) { this.c.beginPath(); p.forEach((q, i) => i ? this.c.lineTo(q[0], q[1]) : this.c.moveTo(q[0], q[1])); },
  /* a thin connector */
  wire(p, w, r) { const c = this.c; this.path(p); c.lineCap = 'butt'; c.lineJoin = 'miter'; c.strokeStyle = this.solid ? this.col(r || 'a') : C.ink; c.lineWidth = this.solid ? w : Math.min(w, this.lw); c.stroke(); },
  /* a thick bar that follows a path */
  band(p, w, r) {
    const c = this.c; if (p.length < 2) return; this.path(p); c.lineCap = 'square'; c.lineJoin = 'miter';
    if (this.solid) { c.strokeStyle = this.col(r); c.lineWidth = w; c.stroke(); return; }
    c.strokeStyle = C.ink; c.lineWidth = w + this.lw; c.stroke();
    if (r !== 'b') { c.strokeStyle = this.paper; c.lineWidth = w - this.lw; c.stroke(); }
  },
  /* circle, square, triangle, diamond, pentagon */
  shape(k, x, y, s, r) {
    const h = s / 2;
    if (k === 0) this.disc(x, y, h, r); else if (k === 1) this.rect(x - h, y - h, s, s, r);
    else if (k === 2) this.poly([[x, y - h], [x + h, y + h], [x - h, y + h]], r);
    else if (k === 3) this.poly([[x, y - h], [x + h, y], [x, y + h], [x - h, y]], r);
    else this.poly([[x, y - h], [x + h, y - .1 * h], [x + .62 * h, y + h], [x - .62 * h, y + h], [x - h, y - .1 * h]], r);
  },
  text(s, x, y, size, r, font) {
    const c = this.c; c.font = (font || '800') + ' ' + size + 'px Archivo'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.fillStyle = this.solid ? this.col(r) : (r === 'bg' ? this.paper : C.ink); c.fillText(s, x, y + size * .345);
  }
};

/* ---------- one timing system: every machine is a list of steps, each a pose; one spring moves between poses ---------- */
const SPRING = x => x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.exp(-7 * x) * (Math.cos(8 * x) + .875 * Math.sin(8 * x));
const lerp = (a, b, f) => a + (b - a) * f;
const mixv = (a, b, f) => typeof a === 'number' ? lerp(a, b, f) : Array.isArray(a) ? a.map((v, i) => mixv(v, b[i], f)) : f > 0 ? b : a;
const copy = o => JSON.parse(JSON.stringify(o));
const M = {};
function machine(id, rest, how, build, draw) {
  const F = []; build((pose, d) => F.push(Object.assign(copy(pose), { d: d === undefined ? 1 : d })));
  let at = 0; const starts = F.map(f => { const s = at; at += f.d; return s; });
  M[id] = { how, F, T: at, starts, rest: starts[rest < 0 ? F.length + rest : rest] / at, draw };
}
function pose(m, p) {
  let t = (p - Math.floor(p)) * m.T, i = 0;
  while (i < m.F.length - 1 && t >= m.F[i].d - 1e-9) t -= m.F[i++].d;
  const A = m.F[i], B = m.F[(i + 1) % m.F.length], f = A.d ? SPRING(t / A.d) : 1, s = {};
  for (const k in A) if (k !== 'd') s[k] = mixv(A[k], B[k], f);
  return s;
}
const OFF = 92, range = n => [...Array(n).keys()];

machine('arrays-hashing', -4, 'Each shape goes straight to the bin for its kind. To find one again you only look in that bin.', push => {
  const keys = [0, 1, 0, 2, 1, 0], n = [0, 0, 0], P = keys.map(() => [0, -OFF]);
  push({ P, floor: 1 }, .7); P[0] = [0, -34]; push({ P, floor: 1 }, .6);
  keys.forEach((k, i) => {
    if (k !== 1) { P[i][0] = (k - 1) * 39; push({ P, floor: 1 }, .5); }
    P[i] = [(k - 1) * 39, 31 - 27 * n[k]++]; if (P[i + 1]) P[i + 1] = [0, -34]; push({ P, floor: 1 }, .8);
  });
  push({ P, floor: 1 }, 1.2); push({ P, floor: 0 }, .5); P.forEach(q => q[1] += 130); push({ P, floor: 0 }, 0);
  push({ P: keys.map(() => [0, -OFF]), floor: 0 }, .5);
}, (g, s) => {
  s.P.forEach((q, i) => g.shape([0, 1, 0, 2, 1, 0][i], q[0], q[1], 26, 'aca'[[0, 1, 0, 2, 1, 0][i]]));
  [-19.5, 19.5].forEach(x => g.rect(x - 2.5, -12, 5, g.H, 'b'));
  g.rect(-g.W / 2 - g.W * (1 - s.floor) - 2, 45.5, g.W + 4, g.H, 'b');
});

machine('sorting', -2, 'Each new bar steps left past every taller one. Everything behind it is already in order.', push => {
  const a = [3, 5, 1, 4, 2], X = () => range(5).map(v => a.indexOf(v + 1)); push({ X: X(), on: '' });
  for (let i = 1; i < 5; i++) for (let j = i; j && a[j - 1] > a[j]; j--) { const v = a[j]; a[j] = a[j - 1]; a[j - 1] = v; push({ X: X(), on: 'x' + v }, .85); }
  push({ X: X(), on: '' }, 1.4);
}, (g, s) => {
  const w = g.W / 5;
  range(5).sort((a, b) => (s.on === 'x' + (a + 1)) - (s.on === 'x' + (b + 1))).forEach(v => { const h = 12 + (v + 1) * 16.4; g.rect(-g.W / 2 + s.X[v] * w, g.H / 2 - h, w, h + 3, s.on === 'x' + (v + 1) ? 'B' : v % 2 ? 'c' : 'A'); });
});

machine('two-pointers', -2, 'Two arms start at the ends of a sorted row. Total too big: the right arm steps in. Too small: the left one does.', push => {
  const a = [2, 3, 4, 6, 7, 9]; let l = 0, r = 5; push({ l, r, ok: 0 }, 1.1);
  while (a[l] + a[r] !== 10) { a[l] + a[r] > 10 ? r-- : l++; push({ l, r, ok: 0 }); }
  push({ l, r, ok: 1 }, 1.6);
}, (g, s) => {
  const a = [2, 3, 4, 6, 7, 9], w = g.W / 6, X = i => -g.W / 2 + (i + .5) * w, h = i => { const k = Math.max(0, Math.min(4, Math.floor(i))); return 7 * lerp(a[k], a[k + 1], i - k); };
  a.forEach((v, i) => g.rect(X(i) - w / 2, g.H / 2 - v * 7, w + (g.solid && i < 5 ? .8 : 0), v * 7 + 3, 'a'));
  if (s.ok > .02) [s.l, s.r].forEach(i => g.rect(X(i) - w / 2, g.H / 2 - h(i) * s.ok, w, h(i) + 3, 'c'));
  [s.l, s.r].forEach(i => { const x = X(i), y = g.H / 2 - h(i) - 2, q = w * .27; g.poly([[x - q, -g.H / 2 - 3], [x + q, -g.H / 2 - 3], [x + q, y - 13], [x + w * .5, y - 13], [x, y], [x - w * .5, y - 13], [x - q, y - 13]], 'b'); });
});

machine('greedy', -3, 'Always take the biggest coin that still fits in the space left. Never look back.', push => {
  const got = []; let left = 16; while (left) { const v = [6, 3, 1].find(c => c <= left); got.push(v); left -= v; }
  let x = -64; const at = got.map(v => { x += 8 * v; return x - 4 * v; }), X = got.map(() => 112);
  push({ X }, .7); got.forEach((v, i) => { X[i] = at[i]; push({ X }); }); push({ X }, 1.2); push({ X: X.map(v => v - 190) }, 0);
}, (g, s) => {
  [6, 6, 3, 1].forEach((v, i) => { const r = 4 * v, y = 27 - r, t = s.X[i] / r; g.disc(s.X[i], y, r, 'a'); g.sector(s.X[i], y, r, t, t + Math.PI / 2, 'c'); });
  g.rect(-g.W / 2 - 3, 27, g.W + 6, g.H, 'b');
});

machine('prefix-sums', -3, 'Every block stands on the total of all the blocks before it. Any range is one height minus another.', push => {
  const v = [2, 1, 3, 1, 2], b = [0, 0, 0, 0, 0]; push({ b }, 1.1); let sum = 0;
  v.forEach((n, i) => { if (i) { b[i] = sum; push({ b }, .9); } sum += n; }); push({ b }, 1.4); push({ b }, .4);
}, (g, s) => {
  const w = g.W / 5; [2, 1, 3, 1, 2].forEach((v, i) => { const x = -g.W / 2 + i * w, h = s.b[i] * 9.6; g.rect(x, g.H / 2 - h, w, h + 3, 'a'); g.rect(x, g.H / 2 - h - v * 9.6, w, v * 9.6 + (s.b[i] < .05 ? 3 : 0), i % 2 ? 'c' : 'b'); });
});

/* the same eight shapes as the first test, "abcabcbb": a is a circle, b a square, c a triangle */
const STRIP = [0, 1, 2, 0, 1, 2, 1, 1];
machine('sliding-window', 2, 'The window takes in the next shape on the right. When a shape repeats, the left edge moves past the earlier one.', push => {
  let l = -1; push({ l, r: 0 }, .8);
  for (let r = 1; r <= 8; r++) { push({ l, r }, .8); let was = r - 1; while (was >= l && STRIP[(was + 8) % 8] !== STRIP[r % 8]) was--; if (was >= l) { l = was + 1; push({ l, r }, .8); } }
  M.lastWindow = l;
}, (g, s) => {
  /* g.strip: a fixed strip of eight cells (the editor, the finish); mixed with the endless strip of the tile */
  const e = g.strip || { m: 0, x: 0, y: 0, c: 0, h: 1 }, m = e.m, cam = (s.l + s.r + 1) / 2, c = lerp(32, e.c, m), X = i => lerp((i - cam) * 32, e.x + i * e.c, m), y = lerp(0, e.y, m);
  const lo = m > .5 ? 0 : -4, hi = m > .5 ? 7 : 12, l = m > 0 ? Math.max(s.l, lerp(s.l, 0, m)) : s.l, r = m > 0 ? Math.min(s.r, lerp(s.r, 7, m > .99 ? 1 : 0)) : s.r;
  const thick = g.lw; g.lw = lerp(thick, Math.min(thick, c * .04), m);
  const x0 = X(l), x1 = X(r + 1), hh = lerp(g.H * .36, c / 2, m), k = g.c;
  for (let i = lo; i <= hi; i++) g.shape(STRIP[(i + 8) % 8], X(i + .5), y, c * .74, 'a');
  if (g.solid) { k.fillStyle = C.white; k.fillRect(x0, y - hh, x1 - x0, 2 * hh); }
  else { k.fillStyle = g.paper; k.fillRect(x0, y - hh, x1 - x0, 2 * hh); k.strokeStyle = C.ink; k.lineWidth = g.lw * 2.2; k.strokeRect(x0, y - hh, x1 - x0, 2 * hh); }
  k.save(); k.beginPath(); k.rect(x0, y - hh, x1 - x0, 2 * hh); k.clip();
  for (let i = lo; i <= hi; i++) g.shape(STRIP[(i + 8) % 8], X(i + .5), y, c * .74, g.solid ? 'red' : 'b');
  k.restore();
  if (m > .02) { k.globalAlpha = m; for (let i = 0; i < 8; i++) { const x = X(i + .5), inside = x > x0 && x < x1; k.font = '700 ' + c * .4 + 'px Archivo'; k.textAlign = 'center'; k.fillStyle = g.solid ? (inside ? C.white : C.blue) : (inside ? g.paper : C.ink); k.fillText('abcabcbb'[i], x, y + c * (STRIP[i] === 2 ? .24 : .14)); } k.globalAlpha = 1; }
  g.lw = thick;
});

machine('simulation', -5, 'Follow the rules exactly, one step at a time: go straight, turn at a wall or a visited cell, stop when nothing is left.', push => {
  push({ t: 0, h: 0, z: 1 }, .6); for (let i = 1; i < 16; i++) push({ t: 0, h: i, z: 1 }, .42);
  push({ t: 0, h: 15, z: 1 }, 1); push({ t: 15, h: 15, z: 1 }, .4); push({ t: 15, h: 15, z: 0 }, 0); push({ t: 0, h: 0, z: 0 }, .4);
}, (() => {
  const seen = {}, P = []; let r = 0, c = 0, d = 0; const D = [[0, 1], [1, 0], [0, -1], [-1, 0]], bad = (a, b) => a < 0 || b < 0 || a > 3 || b > 3 || seen[a + ',' + b];
  while (P.length < 16) { seen[r + ',' + c] = 1; P.push([(c - 1.5) * 27, (r - 1.5) * 27]); if (bad(r + D[d][0], c + D[d][1])) d = (d + 1) % 4; r += D[d][0]; c += D[d][1]; }
  const at = t => { const i = Math.max(0, Math.min(14, Math.floor(t))), f = t - i; return [lerp(P[i][0], P[i + 1][0], f), lerp(P[i][1], P[i + 1][1], f)]; };
  return (g, s) => {
    P.forEach(p => g.rect(p[0] - 4, p[1] - 4, 8, 8, 'c'));
    const line = [at(s.t)]; for (let i = Math.floor(s.t) + 1; i < s.h; i++) line.push(P[Math.min(15, i)]); line.push(at(s.h)); if (s.z > .5) g.band(line, 17, 'a');
    const h = at(s.h); g.disc(h[0], h[1], 13 * s.z, 'b');
  };
})());

machine('binary-search', 2, 'Look at the middle. Half of the row cannot hold the answer, so a shutter closes over it. Repeat.', push => {
  let lo = 0, hi = 7, target = 4, mid = 3; push({ lo, hi, mid }, 1.1);
  while (mid !== target) { mid < target ? lo = mid + 1 : hi = mid - 1; push({ lo, hi, mid }); mid = (lo + hi) >> 1; push({ lo, hi, mid }, .8); }
  push({ lo, hi, mid }, 1.3);
}, (g, s) => {
  const w = g.W / 8, X = i => -g.W / 2 + i * w;
  for (let i = 0; i < 8; i++) { const h = 14 + i * 9; g.rect(X(i), g.H / 2 - h, w, h + 3, i === 4 ? (g.solid ? 'b' : 'c') : i % 2 ? 'a' : 'c'); }
  if (s.lo > .01) g.rect(X(0) - 3, -g.H / 2 - 3, s.lo * w + 3, g.H + 6, 'S'); if (s.hi < 6.99) g.rect(X(s.hi + 1), -g.H / 2 - 3, g.W, g.H + 6, 'S');
  const x = X(s.mid + .5); g.poly([[x - 9, -g.H / 2 - 3], [x + 9, -g.H / 2 - 3], [x, -g.H / 2 + 17]], 'b');
});

machine('bs-answer', -2, 'Guess the size of a cut and count the pieces. Too many: guess larger. Fine: try smaller. Halve the range each time.', push => {
  const piles = [3, 6, 7, 11]; let lo = 1, hi = 11; push({ k: 11 }, .9);
  while (lo < hi) { const k = (lo + hi) >> 1; push({ k }, 1.1); piles.reduce((n, p) => n + Math.ceil(p / k), 0) <= 8 ? hi = k : lo = k + 1; }
  push({ k: lo }, 1.4);
}, (g, s) => {
  const w = g.W / 4, u = 8.3, y = v => g.H / 2 - v * u;
  [3, 6, 7, 11].forEach((p, i) => {
    const x = -g.W / 2 + i * w + 3; g.rect(x, y(p), w - 6, p * u + 3, 'a'); g.rect(x, y(Math.min(p, s.k)), w - 6, Math.min(p, s.k) * u + 3, 'c');
    for (let m = 1; m * s.k < p - .05; m++) g.rect(x - 1, y(m * s.k) - 1.5, w - 4, 3, 'bg');
  });
  g.rect(-g.W / 2 - 3, y(s.k) - 2.2, g.W + 6, 4.4, 'b');
});

machine('heap', 3, 'The smallest value belongs on top. A new one starts at the bottom and swaps upward while it is smaller than its parent.', push => {
  const at = [[0, -33], [-29, 0], [29, 0], [-44, 34], [-15, 34], [15, 34], [44, 34]], h = [2, 4, 3, 7, 5, 6], P = range(8).map(() => [44, OFF]);
  const place = (d, keep) => { h.forEach((v, i) => P[v] = at[i]); push({ P }, d); }; place(.7);
  h.push(1); place(.9); let i = 6; while (i && h[(i - 1) >> 1] > h[i]) { const p = (i - 1) >> 1;[h[i], h[p]] = [h[p], h[i]]; i = p; place(1); }
  place(.8); h.shift(); P[1] = [0, -OFF]; h.unshift(h.pop()); place(1); i = 0;
  for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1] < h[c]) c++; if (h[c] > h[i]) break;[h[i], h[c]] = [h[c], h[i]]; i = c; place(1); }
  P[1] = [0, -OFF]; push({ P }, 0); P[1] = [44, OFF]; push({ P }, .3);
}, (g, s) => {
  const at = [[0, -33], [-29, 0], [29, 0], [-44, 34], [-15, 34], [15, 34], [44, 34]];
  at.forEach((p, i) => { if (i) g.wire([at[(i - 1) >> 1], p], 5, 'a'); });
  for (let v = 7; v; v--) g.disc(s.P[v][0], s.P[v][1], 6.5 + v * 1.25, v === 1 ? 'b' : v % 2 ? 'a' : 'c');
});

machine('intervals', 2, 'Sort by start, then drop them in order. Any that touch the last one become part of it.', push => {
  const y = [-40, -24, -8, 8, 24]; push({ y, on: '' }, 1); let on = ''; for (let i = 0; i < 5; i++) { y[i] = 60; on += i; push({ y, on }, .9); } push({ y, on }, 1.2);
}, (g, s) => {
  const I = [[0, 3], [2, 5], [4, 6], [7, 9], [8, 10]], u = g.W / 10;
  I.map((v, i) => i).sort((a, b) => s.on.includes(b) - s.on.includes(a)).forEach(i => {
    const f = Math.max(0, (s.y[i] + 40 - i * 16) / (100 - i * 16)), base = -42 + i * 15, th = lerp(12, 26, f), y = lerp(base, 21, f), x = -g.W / 2 + I[i][0] * u;
    g.rect(x, y, (I[i][1] - I[i][0]) * u, th, s.on.includes(i) ? 'b' : i % 2 ? 'c' : 'a');
  });
  g.wire([[-g.W / 2, 48.5], [g.W / 2, 48.5]], 3, 'a');
});

machine('stack', 5, 'Only the top plate can move. The last one put down is the first one lifted.', push => {
  const y = [-OFF, -OFF, -OFF, -OFF], open = []; let id = 0; push({ y }, .4);
  for (const ch of '(()(()))') { if (ch === '(') { y[id] = 34 - 27 * open.length; open.push(id++); } else y[open.pop()] = -OFF; push({ y }, .95); }
}, (g, s) => {
  g.rect(-3, -28, 6, g.H, 'c');
  [[112, 'a'], [84, 'b'], [84, 'c'], [54, 'b']].forEach(([w, r], i) => g.rect(-w / 2, s.y[i] - 13.5, w, 27, r));
  g.rect(-g.W / 2 - 3, 47.5, g.W + 6, g.H, 'a');
});

machine('monotonic-stack', 3, 'A taller bar knocks down every shorter one before it. Each bar falls once, so the whole row takes one pass.', push => {
  const a = [5, 3, 1, 4, 2, 6], up = a.map(() => 0), fall = a.map(() => 0), st = []; push({ up, fall }, .4);
  a.forEach((v, i) => { up[i] = 1; push({ up, fall }, .8); while (st.length && a[st[st.length - 1]] < v) { fall[st.pop()] = 1; push({ up, fall }, .7); } st.push(i); });
  push({ up, fall }, .9); fall[5] = 1; push({ up, fall }, 0); push({ up: a.map(() => 0), fall: a.map(() => 0) }, .2);
}, (g, s) => {
  const w = g.W / 6, c = g.c;
  [5, 3, 1, 4, 2, 6].forEach((v, i) => {
    const h = v * 13.5, f = Math.max(0, s.fall[i]), up = s.up[i]; if (up < .01 || f > .97) return;
    c.save(); c.translate(-g.W / 2 + i * w, g.H / 2 - 9 + (1 - up) * (h + 12) + f * f * (w + 14)); c.rotate(-f * Math.PI / 2); g.rect(0, -h, w, h, f > .02 ? 'b' : i % 2 ? 'c' : 'a'); c.restore();
  });
  g.rect(-g.W / 2 - 3, g.H / 2 - 9, g.W + 6, 20, 'b');
});

machine('linked-list', 3, 'Walk along the chain and turn each link to point at the one before it. Only one link is loose at a time.', push => {
  const s = [1, 1, 1, 1]; push({ s, x: 0 }, .8); for (let i = 0; i < 4; i++) { s[i] = -1; push({ s, x: Math.min(3, i + 1) }, .95); } push({ s, x: 3 }, .6);
  for (let i = 3; i >= 0; i--) { s[i] = 1; push({ s, x: Math.max(0, i - 1) }, .95); }
}, (g, s) => {
  const w = g.W / 4;
  s.s.forEach((q, i) => { const x = -g.W / 2 + (i + .5) * w, a = w * .48 * (Math.abs(q) < .06 ? .06 * Math.sign(q || 1) : q), h = 27; g.poly([[x - a, 10 - h], [x + a * .15, 10 - h], [x + a, 10], [x + a * .15, 10 + h], [x - a, 10 + h]], q < 0 ? 'c' : 'a'); });
  const x = -g.W / 2 + (s.x + .5) * w; g.poly([[x - 11, -g.H / 2 - 3], [x + 11, -g.H / 2 - 3], [x + 11, -36], [x, -23], [x - 11, -36]], 'b');
});

machine('trees', 5, 'Depth first goes all the way down one side before trying the other. Breadth first clears the tree one level at a time.', push => {
  const v = [0, 0, 0, 0, 0, 0, 0]; push({ v }, .5); const dfs = i => { if (i > 6) return; v[i] = 1; push({ v }, .7); dfs(2 * i + 1); dfs(2 * i + 2); }; dfs(0); push({ v }, .8);
  let q = [0]; while (q.length) { q.forEach(i => v[i] = 0); q = q.flatMap(i => i < 3 ? [2 * i + 1, 2 * i + 2] : []); push({ v }, .9); }
}, (g, s) => {
  const row = [[-50, 45], [-5, 31], [26, 24]];
  s.v.forEach((v, i) => { const L = i ? i < 3 ? 1 : 2 : 0, n = 1 << L, k = i - n + 1, w = g.W / n, x = -g.W / 2 + (k + .5) * w, y = row[L][0], h = row[L][1], t = (q, r) => g.poly([[x, y + h * (1 - q)], [x + w / 2 * q, y + h], [x - w / 2 * q, y + h]], r); t(1, i % 2 ? 'a' : L ? 'c' : 'a'); if (v > .02) t(Math.min(1, v), 'b'); });
});

machine('bst', 3, 'Smaller goes left, larger goes right. Each comparison drops the whole other side.', push => {
  const k = range(8).map(() => 1); push({ k, b: [0, -OFF] }, .5); push({ k, b: [0, -30] });
  k[1] = k[2] = k[3] = .45; push({ k, b: [30, 3] }); k[7] = .45; push({ k, b: [15, 36] }, 1.7); push({ k: range(8).map(() => 1), b: [15, OFF] }, 0); push({ k: range(8).map(() => 1), b: [0, -OFF] }, .2);
}, (g, s) => {
  const at = { 4: [0, -30], 2: [-30, 3], 6: [30, 3], 1: [-45, 36], 3: [-15, 36], 5: [15, 36], 7: [45, 36] };
  [[4, 2], [4, 6], [2, 1], [2, 3], [6, 5], [6, 7]].forEach(e => g.wire([at[e[0]], at[e[1]]], 5, 'a'));
  g.disc(15, 36, 6, 'bg'); [1, 2, 3, 4, 6, 7].forEach(v => g.shape(3, at[v][0], at[v][1], 33 * s.k[v], s.k[v] < .8 ? 'c' : 'a')); g.disc(s.b[0], s.b[1], 9.5, 'b');
});

machine('trie', -2, 'Words that start the same share the same letters. Each new word only adds what is new.', push => {
  const kids = { T: ['O', 'E'], E: ['N', 'A'] }, v = { T: 0, O: 0, E: 0, N: 0, A: 0 }, p = () => 'TOENA'.split('').map(c => v[c]); push({ v: p(), on: '' }, .5);
  ['TO', 'TEN', 'TEA'].forEach(w => [...w].forEach(c => { v[c] = 1; push({ v: p(), on: c }, .85); })); push({ v: p(), on: '' }, 1.4); push({ v: p(), on: '' }, .1);
}, (g, s) => {
  const at = [[-8, -33], [-42, 0], [25, 0], [8, 33], [42, 33]];
  [[0, 1], [0, 2], [2, 3], [2, 4]].forEach(([a, b]) => { if (s.v[b] > .02) g.wire([at[a], [lerp(at[a][0], at[b][0], s.v[b]), lerp(at[a][1], at[b][1], s.v[b])]], 6, 'a'); });
  at.forEach((p, i) => { const z = Math.max(0, s.v[i]); if (z < .02) return; const on = s.on === 'TOENA'[i]; g.rect(p[0] - 15.5 * z, p[1] - 15.5 * z, 31 * z, 31 * z, on ? 'b' : 'a'); g.text('TOENA'[i], p[0], p[1], 25 * z, g.solid || on ? 'bg' : 'ink', '900'); });
});

const WALLS = [[1, 1], [2, 1], [1, 3], [2, 3], [3, 2]];
machine('graphs', -4, 'Start at one cell and spread to its neighbours, one ring at a time. Everything reached is one region.', push => {
  const wall = {}, dist = { '3,0': 0 }; WALLS.forEach(w => wall[w] = 1); let q = [[3, 0]], far = 0;
  while (q.length) { const c = q.shift();[[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(d => { const n = [c[0] + d[0], c[1] + d[1]]; if (n[0] >= 0 && n[1] >= 0 && n[0] < 4 && n[1] < 5 && !wall[n] && !(n in dist)) { far = dist[n] = dist[c] + 1; q.push(n); } }); }
  const f = k => range(20).map(i => { const d = dist[[i / 5 | 0, i % 5]]; return d !== undefined && d <= k ? 1 : 0; });
  push({ f: f(-1) }, .4); for (let k = 0; k <= far; k++) push({ f: f(k) }, .62); push({ f: f(99) }, 1.2); push({ f: f(99) }, .1);
}, (g, s) => {
  s.f.forEach((v, i) => { const x = (i % 5 - 2) * 25, y = ((i / 5 | 0) - 1.5) * 25; g.rect(x - 2.5, y - 2.5, 5, 5, 'c'); if (v > .01) g.rect(x - 12.8 * v, y - 12.8 * v, 25.6 * v, 25.6 * v, i === 15 ? 'c' : 'a'); });
  WALLS.forEach(w => g.disc((w[1] - 2) * 25, (w[0] - 1.5) * 25, 11, 'b'));
});

machine('topological-sort', 2, 'Anything with nothing left before it can go next. Taking it away frees the ones that were waiting.', push => {
  const E = [[0, 2], [1, 2], [1, 3], [2, 4], [3, 4]], need = [0, 0, 0, 0, 0], P = [[-44, -36], [6, -36], [-20, -9], [33, -9], [12, 15]], e = E.map(() => 1); E.forEach(x => need[x[1]]++);
  push({ P, e }, 1); const q = [0, 1]; let slot = 0; while (q.length) { const n = q.shift(); P[n] = [(slot++ - 2) * 24.5, 38]; E.forEach((x, i) => { if (x[0] === n) { e[i] = 0; if (!--need[x[1]]) q.push(x[1]); } }); push({ P, e }); } push({ P, e }, 1.1);
}, (g, s) => {
  const home = [[-44, -36], [6, -36], [-20, -9], [33, -9], [12, 15]];
  [[0, 2], [1, 2], [1, 3], [2, 4], [3, 4]].forEach(([a, b], i) => { if (s.e[i] > .02) g.wire([home[b], [lerp(home[b][0], home[a][0], s.e[i]), lerp(home[b][1], home[a][1], s.e[i])]], 5, 'a'); });
  g.rect(-g.W / 2 - 3, 25, g.W + 6, g.H, 'b'); s.P.forEach((p, i) => g.shape([1, 0, 2, 3, 0][i], p[0], p[1], 21.5, i % 2 ? 'c' : 'a'));
});

machine('union-find', -5, 'Join two islands and they count as one. Asking whether two points are connected becomes one quick look.', push => {
  const U = [[0, 1], [4, 5], [1, 4], [3, 0], [2, 5]], p = range(6), b = U.map(() => 0), find = x => p[x] === x ? x : find(p[x]), size = () => range(6).map(i => range(6).filter(j => find(j) === find(i)).length).join('');
  push({ b, n: size() }, .8); U.forEach(([x, y], i) => { p[find(y)] = find(x); b[i] = 1; push({ b, n: size() }); }); push({ b, n: size() }, 1.2);
}, (g, s) => {
  const at = i => [(i % 3 - 1) * 42, (i / 3 | 0) * 42 - 21], role = i => +s.n[i] === 6 ? 'a' : +s.n[i] === 1 ? 'c' : +s.n[i] >= 4 ? 'a' : 'b', r = 18;
  const J = [[0, 1], [4, 5], [1, 4], [3, 0], [2, 5]];
  if (!g.solid) { g.c.lineWidth = g.lw * 2; g.c.strokeStyle = C.ink; }
  const all = () => { J.forEach(([a, b], i) => { if (s.b[i] < .02) return; const A = at(a), B = at(b), f = Math.min(1, s.b[i]), X = lerp(A[0], B[0], f), Y = lerp(A[1], B[1], f), v = A[0] === B[0]; g.c.beginPath(); v ? g.c.rect(A[0] - r, Math.min(A[1], Y), 2 * r, Math.abs(Y - A[1])) : g.c.rect(Math.min(A[0], X), A[1] - r, Math.abs(X - A[0]), 2 * r); fin(role(a)); }); range(6).forEach(i => { const q = at(i); g.c.beginPath(); g.c.arc(q[0], q[1], r, 0, 7); fin(role(i)); }); };
  let fin = q => { if (g.solid) { g.c.fillStyle = g.col(q); g.c.fill(); } else g.c.stroke(); }; if (!g.solid) { all(); fin = q => { g.c.fillStyle = q === 'b' ? C.ink : g.paper; g.c.fill(); }; } all();
  range(6).forEach(i => { const q = at(i); g.disc(q[0], q[1], 5, 'bg'); });
});

const NET = { P: [[-46, 32], [-30, -26], [2, 18], [16, -30], [47, -6]], E: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 3], [2, 4], [3, 4]] };
NET.w = NET.E.map(([a, b]) => Math.hypot(NET.P[a][0] - NET.P[b][0], NET.P[a][1] - NET.P[b][1]));
machine('shortest-paths', -3, 'Spread from the start at one speed along every road. The first time a place is reached is the shortest way to it.', push => {
  const D = NET.P.map((p, i) => i ? 1e9 : 0), from = [], done = [], order = [];
  while (order.length < 5) { let u = -1; D.forEach((d, i) => { if (!done[i] && (u < 0 || d < D[u])) u = i; }); done[u] = 1; order.push(u); NET.E.forEach((e, i) => { const v = e[0] === u ? e[1] : e[1] === u ? e[0] : -1; if (v >= 0 && D[u] + NET.w[i] < D[v]) { D[v] = D[u] + NET.w[i]; from[v] = [u, i]; } }); }
  NET.D = D; NET.way = []; for (let v = 4; v; v = from[v][0]) NET.way.push([v, from[v][0]]);
  order.forEach((u, i) => push({ T: D[u], q: 0 }, i ? 1 : .8)); const T = D[order[4]] + 30; push({ T, q: 0 }, .5); push({ T, q: NET.way.length }, 1.5); push({ T, q: NET.way.length }, .1);
}, (g, s) => {
  NET.E.forEach(([a, b], i) => { const A = NET.P[a], B = NET.P[b], w = NET.w[i], from = (u, v, U, W) => { const f = Math.max(0, Math.min(1, (s.T - NET.D[u]) / w)); if (f > .01) g.wire([U, [lerp(U[0], W[0], f), lerp(U[1], W[1], f)]], 9, 'a'); }; g.wire([A, B], 2.4, 'c'); if (g.solid) { from(a, b, A, B); from(b, a, B, A); } else { const f = Math.max(0, Math.min(1, (s.T - Math.min(NET.D[a], NET.D[b])) / w)), U = NET.D[a] < NET.D[b] ? A : B, W = U === A ? B : A; if (f > .01) g.band([U, [lerp(U[0], W[0], f), lerp(U[1], W[1], f)]], 6, 'a'); } });
  NET.way.forEach(([v, u], i) => { const f = Math.max(0, Math.min(1, s.q - i)), V = NET.P[v], U = NET.P[u]; if (f > .01) g.band([V, [lerp(V[0], U[0], f), lerp(V[1], U[1], f)]], 9, 'b'); });
  NET.P.forEach((p, i) => { const on = s.T >= NET.D[i] - .5; g.disc(p[0], p[1], on ? 13 : 9, on ? 'a' : 'c'); if (on) g.disc(p[0], p[1], 5.5, i && i < 4 ? 'bg' : 'b'); });
});

const MAZE = ['..#.G', '.#...', '...#.', '.#...'];
machine('backtracking', -4, 'Go in. When there is nowhere left to go, come back one step and try the next way.', push => {
  const seen = {}, path = [], step = d => push({ p: path.map(q => q.join()).join(' '), n: path.length }, d === undefined ? .62 : d); let won = false;
  const go = (r, c) => { if (won || r < 0 || c < 0 || r > 3 || c > 4 || MAZE[r][c] === '#' || seen[[r, c]]) return; seen[[r, c]] = 1; path.push([r, c]); step(); if (MAZE[r][c] === 'G') { won = true; return; } go(r - 1, c); go(r, c + 1); go(r + 1, c); go(r, c - 1); if (!won) { path.pop(); step(); } };
  go(3, 0); step(1.5); step(.8);
}, null);
/* the path keeps its longer version while it grows or shrinks, so it is drawn from two poses, not one */
M.backtracking.draw = (g, s) => {
  const m = M.backtracking, xy = q => { const [r, c] = q.split(',').map(Number); return [(c - 2) * 25, (r - 1.5) * 25]; };
  MAZE.forEach((row, r) => [...row].forEach((ch, c) => { const [x, y] = xy(r + ',' + c); if (ch === '#') g.rect(x - 12.5, y - 12.5, 25, 25, 'c'); if (ch === 'G') { g.disc(x, y, 12, 'b'); g.disc(x, y, 5, 'bg'); } }));
  const all = s.p.split(' ').map(xy), n = Math.max(1, Math.min(all.length, s.n)), k = Math.floor(n), line = all.slice(0, k); if (n > k && all[k]) line.push([lerp(all[k - 1][0], all[k][0], n - k), lerp(all[k - 1][1], all[k][1], n - k)]);
  g.band(line.length > 1 ? line : [line[0], line[0].map(v => v + .01)], 11, 'a'); const h = line[line.length - 1]; g.disc(h[0], h[1], 8.5, 'b');
};
{ /* each pose carries the longer of its own path and the next one */
  const F = M.backtracking.F; F.forEach((f, i) => { f.full = f.p; }); M.backtracking.pose = p => { const m = M.backtracking; let t = (p - Math.floor(p)) * m.T, i = 0; while (i < F.length - 1 && t >= F[i].d - 1e-9) t -= F[i++].d; const A = F[i], B = F[(i + 1) % F.length], f = Math.min(1, SPRING(t / A.d)); return { p: A.full.length > B.full.length ? A.full : B.full, n: lerp(A.n, B.n, f) }; };
}

const FIB = [[0, 0, 1], [1, 0, 1], [0, 1, 2], [-3, 0, 3], [-3, -5, 5], [2, -5, 8]];
machine('dp-1d', -3, 'Each square is exactly as wide as the two before it put together. Solve the small ones and the big ones are free.', push => {
  const v = FIB.map(() => 0); v[0] = 1; push({ v }, .7); for (let i = 1; i < 6; i++) { v[i] = 1; push({ v }, .95); } push({ v }, 1.3); push({ v }, .1);
}, (g, s) => {
  const u = 11.6, X = x => (x - 3.5) * u, Y = y => (y + 1) * u, D = [[1, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 0]], R = 'bcabca', Q = [[0, 0, 0], [0, 1, 1.5], [0, 0, 0], [1, 0, .5], [1, 1, 1], [0, 1, 1.5]];
  for (let i = 5; i >= 0; i--) { const [x, y, n] = FIB[i], v = Math.max(0, Math.min(1.04, s.v[i])); if (v < .01) continue; const ox = -D[i][0] * n * (1 - v), oy = -D[i][1] * n * (1 - v); g.rect(X(x + ox), Y(y + oy), n * u, n * u, 'abc'[i % 3]); const q = Q[i]; g.sector(X(x + ox + q[0] * n), Y(y + oy + q[1] * n), n * u, q[2] * Math.PI, (q[2] + .5) * Math.PI, 'bca'[i % 3]); }
});

machine('knapsack', -3, 'For each block, compare the best bag without it to the best bag with it. The better bag stays.', push => {
  const I = [[1, 1], [4, 5], [5, 7], [3, 4]], cap = 8; let best = range(cap + 1).map(() => [0, []]); const home = [[-60, 38], [60, 16], [-60, -10], [60, -27]];
  const show = (set, d) => { let y = 42; push({ P: I.map((b, i) => { if (!set.includes(i)) return home[i]; y -= b[0] * 10.5; return [0, y + b[0] * 5.25]; }) }, d); }; show([], .9);
  I.forEach(([w, v], i) => { best = best.map(([a, s], c) => c >= w && best[c - w][0] + v > a ? [best[c - w][0] + v, best[c - w][1].concat(i)] : [a, s]); show(best[cap][1], 1.1); }); show(best[cap][1], 1.3); show(best[cap][1], .1);
}, (g, s) => {
  const I = [1, 4, 5, 3]; I.forEach((w, i) => g.rect(s.P[i][0] - 25, s.P[i][1] - w * 5.25, 50, w * 10.5, 'cabc'[i]));
  g.poly([[-32, -46], [-25.5, -46], [-25.5, 42], [25.5, 42], [25.5, -46], [32, -46], [32, 50], [-32, 50]], 'b');
});

machine('dp-2d', -4, 'Each cell is worked out from the ones above and beside it. The best path is then read backwards from the corner.', push => {
  const a = 'bdab', b = 'abcab', L = range(5).map(() => range(6).map(() => 0)); for (let i = 1; i < 5; i++) for (let j = 1; j < 6; j++) L[i][j] = a[i - 1] === b[j - 1] ? L[i - 1][j - 1] + 1 : Math.max(L[i - 1][j], L[i][j - 1]);
  const v = range(20).map(() => 0), t = range(20).map(() => 0); push({ v, t }, .4); for (let k = 0; k < 8; k++) { range(20).forEach(i => { const r = i / 5 | 0, c = i % 5; if (r + c === k) v[i] = 1 + L[r + 1][c + 1]; }); push({ v, t }, .6); }
  let i = 4, j = 5; while (i && j) { t[(i - 1) * 5 + j - 1] = 1; push({ v, t }, .45); if (a[i - 1] === b[j - 1]) { i--; j--; } else if (L[i - 1][j] >= L[i][j - 1]) i--; else j--; } push({ v, t }, 1.3); push({ v, t }, .1); push({ v: v.map(() => 0), t: t.map(() => 0) }, .1);
}, (g, s) => { s.v.forEach((v, i) => { const x = (i % 5 - 2) * 25, y = ((i / 5 | 0) - 1.5) * 25, d = v <= 0 ? 0 : 5 + v * 4.6; if (d) g.rect(x - d / 2, y - d / 2, d, d, 'a'); if (s.t[i] > .02) g.disc(x, y, 11 * s.t[i], 'b'); }); });

machine('bits-math', 10, 'Four switches count from 0 to 15. Adding one flips the last switch, and every full one passes the change along.', push => { for (let n = 0; n < 16; n++) push({ b: [3, 2, 1, 0].map(k => n >> k & 1) }, .7); }, (g, s) => {
  const w = g.W / 4, h = g.H / 2; s.b.forEach((v, i) => { const x = -g.W / 2 + i * w, y = lerp(0, -h, v), r = w * .29; g.rect(x, y, w, h, i % 2 ? 'a' : 'b'); g.disc(x + w / 2, y + h / 2, r * v, 'bg'); g.rect(x + w / 2 - 3.2, y + h / 2 - r, 6.4 * (1 - v), 2 * r, 'bg'); });
});

machine('segment-tree', 1, 'A range is split into the fewest blocks that cover it exactly. Only a handful are ever touched.', push => {
  const v = l => { const o = range(15).map(() => 0); const ask = (n, a, b) => { if (b < l[0] || a > l[1]) return; if (a >= l[0] && b <= l[1]) { o[n] = 1; return; } const m = (a + b) >> 1; ask(2 * n + 1, a, m); ask(2 * n + 2, m + 1, b); }; ask(0, 0, 7); return o; };
  [[0, 7], [1, 6], [0, 4], [3, 7], [2, 4]].forEach(l => { push({ v: v(l), l: l[0], r: l[1] + 1 }, 1.5); });
}, (g, s) => {
  const h = 22.5, top = -g.H / 2; s.v.forEach((v, i) => { const L = Math.floor(Math.log2(i + 1)), n = 1 << L, w = g.W / n, x = -g.W / 2 + (i + 1 - n) * w, y = -50 + L * h; g.rect(x + (g.solid ? .9 : 0), y + (g.solid ? .9 : 0) - (L ? 0 : 4), w - (g.solid ? 1.8 : 0), h - (g.solid ? 1.8 : 0) + (L ? 0 : 4), 'a'); if (v > .02) g.rect(x + .9, y + .9 + (h - 1.8) * (1 - Math.min(1, v)) - (L ? 0 : 4 * v), w - 1.8, (h - 1.8) * Math.min(1, v) + (L ? 0 : 4 * v), 'b'); });
  g.rect(-g.W / 2 + s.l * g.W / 8, 41, (s.r - s.l) * g.W / 8, g.H, 'c');
});

machine('interval-dp', -4, 'Solve every short stretch first. A longer one is the best way to split it into two that are already solved.', push => {
  const a = [1, 3, 1, 4, 1, 5], n = 6, D = range(n).map(() => range(n).map(() => 0)), K = {}; for (let len = 2; len < n; len++) for (let i = 0; i + len < n; i++) { const j = i + len; D[i][j] = 1e9; for (let k = i + 1; k < j; k++) { const c = D[i][k] + D[k][j] + a[i] * a[j] * a[k]; if (c < D[i][j]) { D[i][j] = c; K[[i, j]] = k; } } }
  const T = []; const cut = (i, j) => { if (j - i < 2) return; const k = K[[i, j]]; cut(i, k); cut(k, j); T.push([i, k, j]); }; cut(0, 5); T.sort((x, y) => x[2] - x[0] - y[2] + y[0]); M.cuts = T;
  const v = T.map(() => 0); push({ v }, .8); T.forEach((_, i) => { v[i] = 1; push({ v }, 1.05); }); push({ v }, 1.5); push({ v }, .1);
}, (g, s) => {
  const p = range(6).map(i => { const t = (i * 60 - 150) * Math.PI / 180; return [Math.cos(t) * 58, Math.sin(t) * 58]; }); g.poly(p, 'a');
  M.cuts.forEach(([i, k, j], n) => { const f = Math.max(0, Math.min(1.03, s.v[n])); if (f < .01) return; const A = p[i], B = p[j], K = p[k], m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; g.poly([A, B, [lerp(m[0], K[0], f), lerp(m[1], K[1], f)]], ['b', 'c', 'bg', 'b'][n]); });
});

return { C, PAPER, SCHEME, COLOUR, pen, M, pose, SPRING };
})();
