/* citykit.js: what the city is made of. The silhouette of each topic, the plan of
 * the streets, the crane, and the springs everything moves on. No page, no
 * drawing: cityscape.js draws, city.js decides. */
'use strict';

const CityKit = (() => {
  const H = .44, BASE = .16, SLAB = .15, BODY = H - SLAB;           /* a floor: a band of windows under a plate */
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), smooth = t => (t = clamp(t, 0, 1), t * t * (3 - 2 * t));
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------- silhouettes
   * the blocks that make floor i of n, as [x, z, width, depth, shape, turn]; t = i / (n - 1).
   * Each one is its technique, built: five bars in order, two towers closing in, a window in a frame. */
  const row = (k, pitch, f) => Array.from({ length: k }, (_, j) => f((j - (k - 1) / 2) * pitch, j)).filter(Boolean);
  const SHAPE = {
    'arrays-hashing': () => row(4, 1.24, x => [x, 0, 1.12, 4.2]),                                            // four cells side by side
    sorting: (i, n) => row(5, .98, (x, j) => i < n * [.28, .46, .64, .82, 1][j] && [x, 0, .9, 3.8]),         // bars in order
    'two-pointers': (i, n, t) => [[-1.75 + 1.0 * t, 0, 1.35, 3], [1.75 - 1.0 * t, 0, 1.35, 3]],              // two towers closing in
    greedy: (i, n, t) => { const s = 4.8 * (1 - .66 * Math.floor(t * 4.99) / 4), o = -(4.8 - s) / 2; return [[o, o, s, s]]; },
    'prefix-sums': (i, n, t) => { const w = 1.7 + 3.1 * t; return [[-2.4 + w / 2, 0, w, 3.3]]; },            // every floor adds to the one below
    'sliding-window': () => [[0, 0, 3.9, 3.9]],
    simulation: i => [[0, 0, 3.5, 3.5, 0, i * .085]],
    'binary-search': (i, n) => { const l = Math.min(3, Math.floor(-Math.log2(1 - i / n))), w = [4.8, 2.7, 1.6, 1][l]; return [[-2.4 + w / 2, 0, w, 4.4 - .5 * l]]; },
    'bs-answer': i => { let a = -2.4, b = 2.4; for (let k = 0; k < i >> 1; k++) k % 2 ? b -= (b - a) * .26 : a += (b - a) * .26; return [[(a + b) / 2, 0, b - a, 3.6]]; },
    heap: i => { const s = 4.9 - .66 * (i >> 1); return [[0, 0, s, s]]; },
    intervals: i => { const [x, w] = [[0, 4.9], [-.9, 3], [.7, 3.5], [1.2, 2.4], [-.4, 4.1], [-1.2, 2.5], [.8, 3.2]][i % 7]; return [[x, 0, w, 2.7]]; },
    stack: () => [[0, 0, 4.4, 4.4, 1]],
    'monotonic-stack': i => { const [s, k] = i < 6 ? [4.8, i] : i < 11 ? [4, i - 6] : [3.2, i - 11]; const d = s - .5 * k; return [[0, 0, d, d, 1]]; },
    'linked-list': i => { const o = [[-1.75, .85, 1.45, 1.45], [0, -.85, 1.45, 1.45], [1.75, .85, 1.45, 1.45]]; if (i % 4 === 2) o.push([-.87, 0, 1.5, .6, 0, .77], [.87, 0, 1.5, .6, 0, -.77]); return o; },
    trees: (i, n, t) => t < .34 ? [[0, 0, 2.3, 2.3]] : t < .68 ? [[-1.3, 0, 1.75, 1.9], [1.3, 0, 1.75, 1.9]] : [[-1.75, 1.05, 1.1, 1.1], [-1.05, -1.05, 1.1, 1.1], [1.05, 1.05, 1.1, 1.1], [1.75, -1.05, 1.1, 1.1]],
    bst: (i, n, t) => t < .3 ? [[0, 0, 2.7, 2.7]] : t < .66 ? [[-1.35, 0, 1.9, 2.3], [1.35, 0, 1.9, 2.3]] : [[1.35, 0, 1.9, 2.3]],
    trie: (i, n, t) => { const l = 1.8 + 3 * t; return i % 2 ? [[0, 0, l, 1.15]] : [[0, 0, 1.15, l]]; },
    graphs: i => { const o = [[-1.75, 0, 1.3, 1.3], [1.75, 0, 1.3, 1.3], [0, -1.75, 1.3, 1.3], [0, 1.75, 1.3, 1.3]]; if (i % 5 === 3) [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, b]) => o.push([.87 * a, .87 * b, 1.7, .5, 0, a * b * Math.PI / 4])); return o; },
    'topological-sort': i => [[-1.45 + .72 * Math.floor(i / 3), 0, 1.95, 3.6]],
    'union-find': (i, n, t) => t < .34 ? [[-1.3, -1.3, 1.7, 1.7], [1.3, -1.3, 1.7, 1.7], [-1.3, 1.3, 1.7, 1.7], [1.3, 1.3, 1.7, 1.7]] : t < .68 ? [[-1.3, 0, 1.9, 4.4], [1.3, 0, 1.9, 4.4]] : [[0, 0, 4.5, 4.4]],
    'shortest-paths': (i, n, t) => t < .5 ? [[-1.6, 0, 1.5, 4.7], [.8, 1.6, 3.2, 1.5]] : [[-1.6, 0, 1.5, 4.7]],
    backtracking: i => { const k = i % 6, w = 4.7 - .95 * (k < 4 ? k : 6 - k); return [[-2.35 + w / 2, 0, w, 3.6]]; },
    'dp-1d': () => [[0, 0, 5, 1.6]],
    knapsack: i => { const k = i >> 1, f = [.34, .62, .5, .74][k % 4], a = 4.4 * f - .08, b = 4.4 * (1 - f) - .08; return k % 2 ? [[-2.2 + a / 2, 0, a, 4.2], [2.2 - b / 2, 0, b, 4.2]] : [[0, -2.1 + a * .955 / 2, 4.4, a * .955], [0, 2.1 - b * .955 / 2, 4.4, b * .955]]; },
    'dp-2d': (i, n) => { const o = []; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (i < n * (.2 + .2 * (a + b))) o.push([(1 - a) * 1.6, (1 - b) * 1.6, 1.48, 1.48]); return o; },
    'bits-math': i => row(4, 1.22, (x, j) => [x, 0, 1.12, i >> (3 - j) & 1 ? 4 : 1.7]),                       // the floor number in binary
    'segment-tree': (i, n, t) => { const l = Math.floor(t * 3.99), c = 8 >> l, w = [4.96, 3.72, 2.48, 1.24][l] / c; return row(c, w, x => [x, 0, w - .09, 2.6]); },
    'interval-dp': (i, n, t) => { const d = 5.6 - 1.9 * t; return [[0, .5, d, d, 2]]; },
  };
  /* which windows a technique gets; see glass() in cityscape.js */
  const FACADE = { 'arrays-hashing': 0, sorting: 1, 'two-pointers': 2, greedy: 3, 'prefix-sums': 5, 'sliding-window': 4, simulation: 1, 'binary-search': 0, 'bs-answer': 5, heap: 3, intervals: 2, stack: 0, 'monotonic-stack': 1,
    'linked-list': 3, trees: 5, bst: 0, trie: 1, graphs: 3, 'topological-sort': 2, 'union-find': 0, 'shortest-paths': 5, backtracking: 1, 'dp-1d': 3, knapsack: 0, 'dp-2d': 5, 'bits-math': 2, 'segment-tree': 1, 'interval-dp': 2 };
  function parts(id, i, n) {
    const f = SHAPE[id] || (() => [[0, 0, 4.2, 4.2]]);
    return f(i, n, n > 1 ? i / (n - 1) : 0).map(p => ({ x: p[0], z: p[1], w: p[2], d: p[3], s: p[4] || 0, r: p[5] || 0 }));
  }

  /* ---------------------------------------------------------------- springs */
  /* starts and lands gently, and can be sent somewhere else at any time */
  class Glide {
    constructor(x, w) { this.x = this.y = this.g = x; this.v = this.u = 0; this.w = w; }
    to(g) { this.g = g; if (calm()) this.set(g); return this; }
    set(x) { this.x = this.y = this.g = x; this.v = this.u = 0; return this; }
    get rests() { return this.x === this.g && !this.v; }
    run(dt, e) {                                                   /* true while it still moves */
      if (this.rests) return false; const w = this.w, n = Math.ceil(dt / .006), h = dt / n;
      for (let i = 0; i < n; i++) { this.u += (w * w * (this.g - this.y) - 2 * w * this.u) * h; this.y += this.u * h; this.v += (w * w * (this.y - this.x) - 2 * w * this.v) * h; this.x += this.v * h; }
      if (Math.abs(this.g - this.x) < e && Math.abs(this.v) < e * 8) { this.set(this.g); return false; } return true;
    }
  }
  /* overshoots: for weight */
  class Bounce {
    constructor(x, k, c) { this.x = this.g = x; this.v = 0; this.k = k; this.c = c; }
    get rests() { return this.x === this.g && !this.v; }
    set(x) { this.x = this.g = x; this.v = 0; return this; }
    run(dt) { if (this.rests) return false; const n = Math.ceil(dt / .006), h = dt / n; for (let i = 0; i < n; i++) { this.v += (this.k * (this.g - this.x) - this.c * this.v) * h; this.x += this.v * h; } if (Math.abs(this.g - this.x) < .002 && Math.abs(this.v) < .02) { this.set(this.g); return false; } return true; }
  }

  /* --------------------------------------------------------------- the plan
   * One main road from the first topic to the last. It runs back and forth past
   * every building; each phase is a terrace a step higher than the one before. */
  const CX = 9.6, CZ = 13.7, STEP = 1.3, ROAD = 6.05, SIDE = 5.7, BOTTOM = -1.7;
  function plan(nodes, phases) {
    const rows = [], lots = new Map(), X = c => c * CX, seen = [];
    nodes.forEach(n => { if (!seen.includes(n.phase)) seen.push(n.phase); });
    seen.forEach((ph, level) => {
      const mine = nodes.filter(n => n.phase === ph), k = Math.ceil(mine.length / 7), base = Math.floor(mine.length / k); let at = 0;
      for (let r = 0; r < k; r++) { const m = base + (r >= k - mine.length % k ? 1 : 0); rows.push({ ph, level, list: mine.slice(at, at + m) }); at += m; }
    });
    rows.forEach((r, i) => {
      r.i = i; r.z = -i * CZ; r.y = r.level * STEP; r.dir = i % 2 ? -1 : 1; const n = r.list.length;
      const next = rows[i + 1]; r.c0 = r.dir > 0 && next && next.list.length > n ? next.list.length - n : 0; r.c1 = r.c0 + n - 1; r.road = r.z + ROAD;
      r.list.forEach((node, j) => { const c = r.dir > 0 ? r.c0 + j : r.c1 - j; lots.set(node.id, { x: X(c), z: r.z, y: r.y, row: r, c }); });
    });
    const wide = l => Math.max(...rows.filter(r => r.level === l).map(r => r.c1)), levels = seen.length;
    /* the main road, as corners */
    const road = [];
    rows.forEach((r, i) => {
      const next = rows[i + 1], a = r.dir > 0 ? X(0) - 2.4 : X(r.c1) + SIDE, b = r.dir > 0 ? (next ? X(next.c1) + SIDE : X(r.c1) + 3.4) : (next ? X(0) - SIDE : X(0) - 3.4);
      const from = i ? (r.dir > 0 ? X(0) - SIDE : X(r.c1) + SIDE) : a; road.push([from, r.road, r.y], [b, r.road, r.y]);
    });
    const terraces = [];
    for (let l = 0; l < levels; l++) {
      const mine = rows.filter(r => r.level === l), last = mine[mine.length - 1], extra = l ? 7.4 : 0;
      const z0 = l === levels - 1 ? last.z - 4.6 : rows[last.i + 1].road + 1.9, z1 = mine[0].road + (l ? 1.9 : 13);
      terraces.push({ l, ph: seen[l], x0: X(0) - SIDE - 17, x1: X(wide(l)) + SIDE + 1.9 + extra, z0, z1, y: l * STEP, rows: mine });
    }
    const x0 = Math.min(...terraces.map(t => t.x0)), x1 = Math.max(...terraces.map(t => t.x1)), z0 = terraces[levels - 1].z0, z1 = terraces[0].z1;
    /* side streets: between the buildings, from one stretch of the road to the next, up a ramp where there is a step */
    const lanes = [], ramps = [], RUN = 3.3;
    rows.slice(0, -1).forEach((r, i) => {
      const up = rows[i + 1], step = up.level > r.level, side = r.dir > 0 ? X(up.c1) + SIDE : X(0) - SIDE;
      for (let c = 0; c < Math.min(r.c1, up.c1); c++) lanes.push({ x: X(c) + CX / 2, a: r.road, b: up.road, row: i, step });
      if (step) { for (const [x, w] of [[side, 2.15], ...lanes.filter(q => q.row === i).map(q => [q.x, 1.0])]) ramps.push({ x, w, z0: up.road + 1.9, z1: up.road + 1.9 + RUN, y0: r.y, y1: up.y }); }
    });
    const groundAt = (x, z) => { for (const t of terraces) if (z <= t.z1 + .001 && z >= t.z0) { const up = terraces[t.l + 1]; if (up && z < up.z1 + RUN) return lerp(up.y, t.y, clamp((z - up.z1) / RUN, 0, 1)); return t.y; } return 0; };
    /* the way from one door to another, along the streets */
    function route(a, b) {
      const A = lots.get(a), B = lots.get(b); if (!A || !B) return null; const pts = [[A.x, A.row.road]], up = B.row.i >= A.row.i ? 1 : -1; let x = A.x;
      for (let i = A.row.i; i !== B.row.i; i += up) {
        const lo = Math.min(i, i + up), mine = lanes.filter(q => q.row === lo); if (!mine.length) continue;
        const g = mine.reduce((p, q) => Math.abs(q.x - x) + Math.abs(q.x - B.x) * 1.01 < Math.abs(p.x - x) + Math.abs(p.x - B.x) * 1.01 ? q : p); pts.push([g.x, rows[i].road], [g.x, rows[i + up].road]); x = g.x;
      }
      pts.push([B.x, B.row.road]); return pts.filter((p, i) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > .01);
    }
    return { rows, lots, road, terraces, lanes, ramps, groundAt, route, x0, x1, z0, z1, X, phases };
  }

  /* the drawing on the board: red is road, green is engraved, blue is paint */
  function picture(P, px) {
    const w = P.x1 - P.x0, d = P.z1 - P.z0, cv = document.createElement('canvas'), k = px / Math.max(w, d); cv.width = Math.round(w * k); cv.height = Math.round(d * k);
    const c = cv.getContext('2d', { alpha: false }); c.fillStyle = '#000'; c.fillRect(0, 0, cv.width, cv.height); c.globalCompositeOperation = 'lighter';
    c.setTransform(k, 0, 0, k, -P.x0 * k, -P.z0 * k); c.lineJoin = 'round'; c.lineCap = 'round';
    const path = pts => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); };
    /* engraving: the survey grid, every plot, and the name of each district */
    c.strokeStyle = 'rgb(0,70,0)'; c.lineWidth = .05;
    for (let x = Math.ceil(P.x0 / (CX / 2)) * CX / 2; x < P.x1; x += CX / 2) { path([[x, P.z0], [x, P.z1]]); c.stroke(); }
    for (let z = Math.ceil(P.z0 / 3.1) * 3.1; z < P.z1; z += 3.1) { path([[P.x0, z], [P.x1, z]]); c.stroke(); }
    c.strokeStyle = 'rgb(0,190,0)'; c.lineWidth = .06;
    for (const l of P.lots.values()) { c.strokeRect(l.x - 3.35, l.z - 3.35, 6.7, 6.7); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { path([[l.x + a * 3.35, l.z + b * 3.75], [l.x + a * 3.35, l.z + b * 3.35], [l.x + a * 3.75, l.z + b * 3.35]]); c.stroke(); } }
    for (const t of P.terraces) c.strokeRect(t.x0 + .55, t.z0 + .55, t.x1 - t.x0 - 1.1, t.z1 - t.z0 - 1.1);
    /* roads: cut the engraving away, then lay the surface */
    c.globalCompositeOperation = 'source-over'; c.strokeStyle = '#000'; c.lineWidth = 2.5; path(P.road); c.stroke(); c.lineCap = 'butt'; c.lineWidth = 1.3; for (const l of P.lanes) { path([[l.x, l.a], [l.x, l.b]]); c.stroke(); }
    c.globalCompositeOperation = 'lighten'; c.strokeStyle = 'rgb(128,0,0)'; c.lineWidth = .95; for (const l of P.lanes) { path([[l.x, l.a], [l.x, l.b]]); c.stroke(); }
    c.lineCap = 'round'; c.strokeStyle = 'rgb(255,0,0)'; c.lineWidth = 2.1; path(P.road); c.stroke();
    /* paint: the dashed middle line, and a crossing at every door */
    c.globalCompositeOperation = 'lighter'; c.lineCap = 'butt'; c.strokeStyle = 'rgb(0,235,0)'; c.lineWidth = .075; c.setLineDash([.55, .5]); path(P.road); c.stroke(); c.setLineDash([]);
    c.fillStyle = 'rgb(0,0,255)'; for (const l of P.lots.values()) for (let i = 0; i < 5; i++) c.fillRect(l.x - .75 + i * .32, l.row.road - .95, .17, 1.9);
    return cv;
  }

  /* a coarse map of how high everything stands, to work out how much sky a place can see */
  class Skyline {
    constructor(P, boxes) {
      this.P = P; this.k = .4; this.w = Math.ceil((P.x1 - P.x0) / this.k); this.d = Math.ceil((P.z1 - P.z0) / this.k); this.h = new Float32Array(this.w * this.d);
      for (let j = 0; j < this.d; j++) { const y = P.groundAt(0, P.z0 + (j + .5) * this.k); for (let i = 0; i < this.w; i++) this.h[j * this.w + i] = y; }
      for (const b of boxes) { const i0 = Math.max(0, Math.round((b[0] - P.x0) / this.k)), i1 = Math.min(this.w, Math.round((b[1] - P.x0) / this.k)), j0 = Math.max(0, Math.round((b[2] - P.z0) / this.k)), j1 = Math.min(this.d, Math.round((b[3] - P.z0) / this.k)); for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (this.h[j * this.w + i] < b[4]) this.h[j * this.w + i] = b[4]; }
    }
    at(x, z) { const i = (x - this.P.x0) / this.k | 0, j = (z - this.P.z0) / this.k | 0; return i < 0 || j < 0 || i >= this.w || j >= this.d ? -2 : this.h[j * this.w + i]; }
    /* 0..1; n: the way a wall faces, or null for a floor */
    sky(x, y, z, n) {
      let s = 0, all = 0; const D = Skyline.DIRS;
      for (const d of D) { let w = 1; if (n) { w = d[0] * n[0] + d[1] * n[1]; if (w < .08) continue; } all += w; let t = 0; for (const r of Skyline.STEPS) { const h = this.at(x + d[0] * r, z + d[1] * r) - y; if (h > 0) t = Math.max(t, h / r); } const c2 = 1 / (1 + t * t); s += w * (n ? 1 - (2 / Math.PI) * (Math.atan(t) + t * c2) * .92 : c2); }
      return all ? s / all : 1;
    }
  }
  Skyline.DIRS = Array.from({ length: 14 }, (_, i) => [Math.cos((i + .5) / 14 * 2 * Math.PI), Math.sin((i + .5) / 14 * 2 * Math.PI)]);
  Skyline.STEPS = [.35, .7, 1.2, 1.9, 2.8, 4, 5.6, 8];

  /* --------------------------------------------------------------- the crane */
  /* thin members between two points, in the crane's own frame: up the mast, then
     along the jib. Each is [group, from, to, thickness]; groups move together. */
  const CRANE = (() => {
    const M = [], a = .27, jib = 8.6, back = -3, y = .34, wj = .24, top = .82;
    for (let s = 0; s < 14; s++) for (let f = 0; f < 4; f++) { const p = [[-a, -a], [a, -a], [a, a], [-a, a]], q = p[f], r = p[(f + 1) % 4]; M.push(['mast', s, [q[0], 0, q[1]], [r[0], 1, r[1]], .055]); if (s % 2 === 0) M.push(['mast', s, [q[0], 1, q[1]], [r[0], 1, r[1]], .05]); }
    for (const [x, z] of [[-a, -a], [a, -a], [a, a], [-a, a]]) M.push(['post', 0, [x, 0, z], [x, 1, z], .1]);
    const B = (p, q, t) => M.push(['jib', 0, p, q, t]);
    for (const s of [-1, 1]) B([s * wj, y, back], [s * wj, y, jib], .09); B([0, y + top, .5], [0, y + .55, jib - .3], .08);
    for (let i = 0; i < 12; i++) { const z = .5 + i * .67, h = i2 => lerp(top, .55, clamp((i2 - .5) / (jib - .8), 0, 1)); for (const s of [-1, 1]) { B([s * wj, y, z], [0, y + h(z + .33), z + .33], .045); B([0, y + h(z + .33), z + .33], [s * wj, y, z + .67], .045); } B([-wj, y, z], [wj, y, z], .045); }
    for (let i = 0; i < 4; i++) B([-wj, y, back + i * .75], [wj, y, back + i * .75], .05);
    for (const s of [-1, 1]) { B([s * .2, y, -.25], [0, 2.3, 0], .07); B([s * .2, y, .3], [0, 2.3, 0], .07); }
    B([0, 2.28, 0], [0, y + .66, 5.4], .035); B([0, 2.28, 0], [0, y + .1, back + .3], .035);
    return M;
  })();
  /* the turn that lays a box's long side (y) along p to q */
  function along(p, q) {
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d) || 1e-6, u = d.map(v => v / l), w = 1 + u[1];
    if (w < 1e-5) return { l, q: [1, 0, 0, 0] }; const n = Math.hypot(u[2], u[0], w); return { l, q: [u[2] / n, 0, -u[0] / n, w / n] };
  }
  return { H, BASE, SLAB, BODY, CX, CZ, ROAD, BOTTOM, lerp, clamp, smooth, parts, FACADE, Glide, Bounce, plan, picture, Skyline, CRANE, along };
})();
