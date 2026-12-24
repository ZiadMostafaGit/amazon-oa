/* city.js: the home of the app. Every topic is a building, every problem a floor.
 * Solving a problem sets its floor in place.
 *
 *   home    the whole city: what is next, every topic by name, an index in order
 *   topic   one building opened up: its problems, why each is there, what to read
 *   strip   while you solve, the same building stands at the edge of the workspace
 *   land    after an accepted submit: the crane sets the floor
 *
 * cityscape.js draws, citykit.js holds shapes, streets and springs, today.js and
 * path.js fill the panels. Without WebGL2 the same page is a board of machines.
 * Loaded before app.js; borrows $, el, api, state, openProblem at call time. */
'use strict';

const City = (() => {
const { H, BASE, SLAB, BODY, lerp, clamp, smooth, Glide, Bounce } = CityKit;
const TAN = Math.tan(16 * Math.PI / 180), SHOW = { home: 1, topic: 1, land: 1, dive: 1 };
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const V3 = Cityscape.PART, SH = Cityscape.SHAPE;

let topics = [], byId = {}, where = {}, phases = {}, next = null, dueSet = new Set(), today = null, loaded = null;
let scene = null, map = null, dead = false, host, W = 1, HH = 1, small = false;
const place = { name: 'home', b: null, f: null, gap: 0 };
const buildings = [];

/* ================================================================ what is known */
async function load(force) {
  if (loaded && !force) return loaded;
  /* one after the other, and once more if refused: the server reads your progress through a single
     connection, and two questions at the same moment can trip over each other */
  const ask = p => api(p).catch(() => new Promise(ok => setTimeout(ok, 220)).then(() => api(p)));
  loaded = ask('api/today').then(async t => { take(t, await ask('api/roadmap')); return true; });
  loaded.catch(() => { loaded = null; });
  return loaded;
}
function take(t, r) {
  today = t; Today.data = t; phases = r.phases || {};
  const fresh = !topics.length;
  if (fresh) {
    topics = (r.nodes || []).filter(n => (n.ladder || []).length).sort((a, b) => a.order - b.order).map((n, i) => ({ id: n.id, i, n: n.order, title: n.title, phase: n.phase }));
    topics.forEach(x => { byId[x.id] = x; });
  }
  (r.nodes || []).forEach(n => { const x = byId[n.id]; if (!x) return; x.node = n; x.p = n.ladder; x.solved = n.solved; x.up = n.parents.filter(p => byId[p]); x.p.forEach((p, i) => { where[p.id] = { t: x, i }; }); });
  dueSet = new Set(((t.reviews && t.reviews.due) || []).map(p => p.id));
  const first = t.plan[0], spot = first && where[first.id], rn = r.next && where[r.next.id];
  next = first ? { p: first, at: spot || rn || null, mixed: !spot } : r.next ? { p: r.next, at: rn, mixed: false } : null;
}
const unlocks = t => topics.filter(o => o.up.includes(t.id));
const count = t => t.p.filter(p => p.status === 'solved').length;
const done = p => p.status === 'solved';
const siteFloor = () => next && next.at ? next.at.t.b && next.at.t.b.floors[next.at.i] : null;

/* ================================================================== the model */
const sky = { t: 0, to: 0 };                                /* 0 is day, 1 is night */
let P3 = {};                                               /* the paints, for this moment of the day */
const lin = h => { const m = /^#(..)(..)(..)/.exec(h) || [0, 'ff', 'ff', 'ff']; return [1, 2, 3].map(i => { const c = parseInt(m[i], 16) / 255; return c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); }); };
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const DUSK = { lo: '#c8602f', hi: '#ffb866', board: '#e8924c', road: '#ffd9a6', white: '#ffe9cf', plinth: '#ffdcb4', tree: '#ffd0a0' };
/* a topic's own colour, the same as its machine: soft, then full once solved */
let HUE, HUEN, SOFT;
function tones() { const all = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, lin(v)])); HUE = all(Paint.hues); HUEN = all(Paint.huesN); SOFT = all(Paint.soft); }
tones();
const hue = b => { const k = Paint.hueOf(b.t.i); return mix(HUE[k], HUEN[k], P3.n); };
function paints(t) {
  const n = smooth((t - .3) / .6), dusk = Math.pow(Math.max(0, 1 - Math.abs(t - .4) / .34), 1.2) * .8; const DAY = Paint.DAY, NIGHT = Paint.NIGHT; P3 = { n };
  for (const k in DAY) { P3[k] = mix(lin(DAY[k]), lin(NIGHT[k]), n); if (DUSK[k]) P3[k] = mix(P3[k], lin(DUSK[k]), dusk); }
  /* the sun goes down on one side, the moon comes up on the other */
  const day = t < .5, k = day ? smooth(t / .5) : smooth((t - .5) / .5), az = day ? lerp(-1.22, -1.5, k) : lerp(1.75, 2.0, k), elv = day ? lerp(.56, .06, k) : lerp(.08, .7, k);
  const d = [Math.sin(az) * Math.cos(elv), Math.sin(elv), Math.cos(az) * Math.cos(elv)];
  const power = day ? lerp(.86, 0, smooth((t - .3) / .2)) : lerp(0, .78, smooth((t - .5) / .3)), low = Math.max(d[1], .3);
  const tint = day ? mix([1, .985, .96], [1.25, .82, .5], smooth(t / .4)) : [.9, .95, 1.12], sun = tint.map(c => c * power * Math.min(1, .75 / low)), sk = sun.map((c, i) => Math.max(.16, 1 - c * d[1]) * [1, .985, 1.02][i]);
  const lamps = smooth((t - .55) / .4);
  scene.look = { uSun: Cityscape.unit(d), uSunC: sun, uSkyC: sk, uBounce: mix(Paint.bounce[0], Paint.bounce[1], n), uBoard: P3.board, uRoad: P3.road, uLine: P3.line, uLo: P3.lo, uHi: P3.hi, uDark: P3.dark, uWarm: [1.25 * lamps, .56 * lamps, .20 * lamps], uNight: n };
}

let skyline = null, crane = null, trams = [], pool = [], marks = null, line = [], treePieces = [], flags = [];
const fold = new Glide(0, 10), quiet = new Glide(0, 9);
function build() {
  scene = new Cityscape.Scene($('#cityGl'), { small });
  $('#cityGl').addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; scene = null; flatMode(); });
  map = CityKit.plan(topics, phases); scene.box = [map.x0, map.z0, map.x1 - map.x0, map.z1 - map.z0];
  const put = (s, o) => scene.put(scene.piece(s), o);
  for (const t of topics) {
    const lot = map.lots.get(t.id), n = t.p.length;
    const b = t.b = { t, x: lot.x, y: lot.y, z: lot.z, lot, n, flat: new Glide(0, 9), spread: new Glide(0, 9), dirty: true, face: CityKit.FACADE[t.id] || 0, plinth: scene.piece(SH.box), floors: [] };
    for (let i = 0; i < n; i++) {
      const f = { b, i, pos: new Glide(i, 9), lift: new Glide(0, 9), slide: new Glide(0, 10), paint: new Glide(done(t.p[i]) ? 1 : 0, 13), show: new Glide(1, 11), squash: new Bounce(1, 420, 17), hop: 0, flash: 0, held: false, flag: null };
      f.parts = CityKit.parts(t.id, i, n); f.parts.forEach(p => { p.body = scene.piece(p.s); p.plate = scene.piece(p.s); }); f.r = Math.max(...f.parts.map(p => Math.hypot(p.x, p.z) + Math.hypot(p.w, p.d) / 2 * .8)); b.floors.push(f);
    }
    if (t.id === 'sliding-window') b.frame = Array.from({ length: 12 }, () => scene.piece(SH.box));
    buildings.push(b);
  }
  /* how much sky every wall, roof and paving stone sees */
  const boxes = []; for (const b of buildings) for (const f of b.floors) for (const p of f.parts) { const e = p.r ? .3 : 0; boxes.push([b.x + p.x - p.w / 2 - e, b.x + p.x + p.w / 2 + e, b.z + p.z - p.d / 2 - e, b.z + p.z + p.d / 2 + e, b.y + BASE + (f.i + 1) * H]); }
  skyline = new CityKit.Skyline(map, boxes);
  for (const b of buildings) for (const f of b.floors) for (const p of f.parts) {
    const y = b.y + BASE + (f.i + .5) * H, c = Math.cos(p.r), s = Math.sin(p.r), at = (dx, dz) => { const nx = c * dx + s * dz, nz = -s * dx + c * dz, r = (dx ? p.w : p.d) / 2 + .32; return clamp(skyline.sky(b.x + p.x + nx * r, y, b.z + p.z + nz * r, [nx, nz]), .12, 1); };
    p.ao = [at(1, 0), at(-1, 0), at(0, 1), at(0, -1)]; p.top = clamp(skyline.sky(b.x + p.x + p.w * .22, y + H * .5 + .02, b.z + p.z + p.d * .22), .3, 1);
  }
  /* the board: a table, three terraces, ramps, trees */
  put(SH.box, { x: map.x1 / 2, y: CityKit.BOTTOM - .5, z: map.z0 / 2, w: 700, h: 1, d: 700, c: [1, 1, 1], part: V3.table, bevel: 0 });
  for (const t of map.terraces) put(SH.box, { x: (t.x0 + t.x1) / 2, y: (t.y + CityKit.BOTTOM) / 2, z: (t.z0 + t.z1) / 2, w: t.x1 - t.x0, h: t.y - CityKit.BOTTOM, d: t.z1 - t.z0, c: [1, 1, 1], part: V3.board, bevel: .06 });
  for (const r of map.ramps) { const run = r.z1 - r.z0, rise = r.y1 - r.y0, a = Math.atan2(rise, run), l = Math.hypot(run, rise); ramp.push({ h: scene.piece(SH.box), o: { x: r.x, y: (r.y0 + r.y1) / 2 - .5 * Math.cos(a), z: (r.z0 + r.z1) / 2 - .5 * Math.sin(a), w: r.w, h: 1, d: l + .3, q: [Math.sin(a / 2), 0, 0, Math.cos(a / 2)], bevel: .03 } }); }
  plant(); makeCrane();
  line = Array.from({ length: 120 }, () => scene.piece(SH.box));
  pool = Array.from({ length: 110 }, () => scene.piece(SH.box, true)); trams = Array.from({ length: 2 }, () => Array.from({ length: 8 }, () => scene.piece(SH.box, true)));
  scene.picture(scene.tPlan, CityKit.picture(map, small ? 2048 : 3072), true); document.fonts && document.fonts.load('800 20px "Hanken Grotesk"').then(names3D).catch(() => {});
}
const ramp = [];
/* the districts' names, cut into the board in the empty corner of each terrace */
let cut = null;
function names3D() {
  if (!scene) return; const px = small ? 2048 : 3072; cut = CityKit.picture(map, px); const c = cut.getContext('2d'), k = px / Math.max(map.x1 - map.x0, map.z1 - map.z0);
  c.setTransform(k, 0, 0, k, -map.x0 * k, -map.z0 * k); c.globalCompositeOperation = 'lighter'; c.fillStyle = 'rgb(0,255,0)'; c.textBaseline = 'alphabetic';
  for (const t of map.terraces) {
    const title = (phases[t.ph] || {}).title || '', words = t.l ? title.split(' ') : [title]; if (!title) continue; const size = t.l ? 1.62 : 1.9; c.font = '760 100px "Hanken Grotesk"';
    const last = Math.max(...t.rows.map(r => r.c1)), x = t.l ? t.x1 - 8.2 : map.X(0) - 6, z = t.l ? t.rows[0].road - 1.2 : t.rows[0].z + .4; words.forEach((w, i) => { c.save(); c.translate(x, z + (i - words.length + 1) * size * 1.02); c.scale(size / 100, size / 100); c.fillText(w, 0, 0); c.restore(); });
  }
  scene.picture(scene.tPlan, cut, true); wake();
}
function shades() {                                         /* sky seen by the ground, and the light lit windows throw on it */
  const s = skyline, cv = document.createElement('canvas'); cv.width = s.w; cv.height = s.d; const c = cv.getContext('2d', { alpha: false }), im = c.createImageData(s.w, s.d);
  if (!s.open) { s.open = new Uint8Array(s.w * s.d); for (let j = 0; j < s.d; j++) for (let i = 0; i < s.w; i++) { const x = map.x0 + (i + .5) * s.k, z = map.z0 + (j + .5) * s.k; s.open[j * s.w + i] = 255 * clamp(s.sky(x, map.groundAt(x, z) + .05, z), .1, 1); } }
  const lit = buildings.map(b => ({ x: b.x, z: b.z, k: Math.min(1, b.t.solved / b.n * 1.15) * (b.t.solved ? 1 : 0) })).filter(b => b.k);
  for (let j = 0; j < s.d; j++) for (let i = 0; i < s.w; i++) { const x = map.x0 + (i + .5) * s.k, z = map.z0 + (j + .5) * s.k; let g = 0; for (const b of lit) { const dx = Math.max(0, Math.abs(x - b.x) - 2.2), dz = Math.max(0, Math.abs(z - b.z) - 2.2), d = Math.hypot(dx, dz); if (d < 7) g += b.k * Math.exp(-d / 1.55); } const k = (j * s.w + i) * 4; im.data[k] = s.open[j * s.w + i]; im.data[k + 1] = Math.min(255, g * 210); im.data[k + 3] = 255; }
  c.putImageData(im, 0, 0); scene.picture(scene.tShade, cv, false);
}
let spots = [], written = [];
function plant() {
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; spots = [];
  const near = (x, z, r) => { for (const l of map.lots.values()) if (Math.abs(x - l.x) < 3.5 + r && z - l.z < 5.3 + r && l.z - z < 3.5 + r) return true; for (const q of map.lanes) if (Math.abs(x - q.x) < .75 + r && z < q.a + .4 && z > q.b - .4) return true; for (const q of map.rows) if (Math.abs(z - q.road) < 1.45 + r) return true; for (let i = 1; i < map.road.length; i++) { const a = map.road[i - 1], b = map.road[i]; if (Math.abs(a[0] - b[0]) < .1 && Math.abs(x - a[0]) < 1.4 + r && z < Math.max(a[2], b[2], a[1], b[1]) + 1 && z > Math.min(a[1], b[1]) - 1) return true; } return false; };
  const words = map.terraces.map(t => { const last = Math.max(...t.rows.map(r => r.c1)); return t.l ? [t.x1 - 8.8, t.x1, t.rows[0].road - 5, t.rows[0].road] : [map.X(0) - 6.4, map.X(0) + 3.4, t.rows[0].z - 1.8, t.rows[0].z + 1.4]; });
  written = words.map((w, i) => { const y = map.terraces[i].y; return [[w[0], y, w[2]], [w[1], y, w[2]], [w[0], y, w[3]], [w[1], y, w[3]]]; });
  for (let k = 0; k < 9000 && spots.length < 170; k++) {
    const t = map.terraces[Math.floor(rnd() * map.terraces.length)], x = lerp(t.x0 + 1, t.x1 - 1, rnd()), z = lerp(t.z0 + 1, t.z1 - 1, rnd()), r = .26 + .32 * rnd();
    if (near(x, z, r) || z > map.rows[0].z + 3 || (t.l === 0 && x < map.X(0) - 9) || map.ramps.some(q => Math.abs(x - q.x) < q.w / 2 + r + .2 && z > q.z0 - .4 && z < q.z1 + .4) || words.some(w => x > w[0] - r && x < w[1] + r && z > w[2] - r && z < w[3] + r) || spots.some(p => Math.hypot(p.x - x, p.z - z) < (p.r + r) * .95)) continue;
    spots.push({ x, z, r, y: t.y, ball: scene.piece(SH.ball), stem: scene.piece(SH.box) });
  }
}
function writeGround() {
  const k = 1 - fold.x; for (const r of ramp) scene.put(r.h, Object.assign(r.o, { c: P3.road }));
  for (const p of spots) { const e = clamp(k, 0, 1) + .0001, h = (.5 + p.r) * e; scene.put(p.ball, { x: p.x, y: p.y + h + p.r * e * .5, z: p.z, w: p.r * 2 * e, h: p.r * 2.1 * e, d: p.r * 2 * e, c: P3.tree }); scene.put(p.stem, { x: p.x, y: p.y + h / 2, z: p.z, w: .09 * e, h, d: .09 * e, c: P3.tree, bevel: 0 }); }
  writeLine();
}
/* the middle of the main road is coral as far as you have come */
function writeLine() {
  let i = 0; const go = (x0, z0, x1, z1, y) => { const l = Math.hypot(x1 - x0, z1 - z0); if (l < .05 || i >= line.length) return; const w = Math.abs(x1 - x0) > .01 ? l + .2 : .2, d = Math.abs(x1 - x0) > .01 ? .2 : l + .2; scene.put(line[i++], { x: (x0 + x1) / 2, y: y + .012, z: (z0 + z1) / 2, w, h: .05, d, c: P3.coral, bevel: .01, glow: lampAt(0) * 2.4 }); };
  let prev = null; const e = 1 - fold.x;
  if (e > .02) for (const b of buildings) {
    if (b.t.solved < b.n * .999 && !(b.t.node.done)) break; const r = b.lot.row, x1 = b.x + r.dir * CityKit.CX / 2, x0 = b.x - r.dir * CityKit.CX / 2;
    if (prev && prev.lot.row !== r) { const q = map.road[prev.lot.row.i * 2 + 1], s = prev.lot.row, a = prev.x + s.dir * CityKit.CX / 2; go(a, s.road, q[0], s.road, s.y); if (s.y === r.y) go(q[0], s.road, q[0], r.road, r.y); else { const m = map.ramps.find(v => Math.abs(v.x - q[0]) < .1 && v.z0 > r.road - .1 && v.z1 < s.road + .1); if (m) { go(q[0], s.road, q[0], m.z1, s.y); go(q[0], m.z0, q[0], r.road, r.y); const an = Math.atan2(m.y1 - m.y0, m.z1 - m.z0), l = Math.hypot(m.y1 - m.y0, m.z1 - m.z0); if (i < line.length) scene.put(line[i++], { x: q[0], y: (m.y0 + m.y1) / 2 + .03, z: (m.z0 + m.z1) / 2, w: .2, h: .05, d: l, q: [Math.sin(an / 2), 0, 0, Math.cos(an / 2)], c: P3.coral, bevel: .01, glow: lampAt(0) * 2.4 }); } } go(q[0], r.road, x0, r.road, r.y); }
    go(x0, r.road, x1, r.road, r.y); prev = b;
  }
  while (i < line.length) scene.hide(line[i++]);
}
/* windows light up one building after another, along the road */
const lampAt = i => smooth((sky.t - .5 - i * .012) / .14);

/* ---------------------------------------------------------- writing a building */
let bob = 0;
const hs = b => 1 - .97 * b.flat.x;
const floorY = f => f.held ? crane.y() - crane.sling : f.b.y + BASE + f.pos.x * H * hs(f.b) + f.i * f.b.spread.x + f.lift.x + f.hop;
const topOf = b => { let y = b.y + BASE; for (const f of b.floors) if (f.show.x > .5 && !f.held) y = Math.max(y, floorY(f) + H * hs(b)); return y; };
function write(b) {
  const fl = b.flat.x, k = hs(b), focus = place.b === b && place.name !== 'home', open = smooth(Math.max(b.spread.x / .4, focus ? quiet.x : 0)), fade = focus ? 0 : 1, night = lampAt(b.t.i);
  scene.put(b.plinth, { x: b.x, y: b.y + BASE / 2, z: b.z, w: 6, h: BASE, d: 6, c: P3.plinth, bevel: .05, fade });
  for (const f of b.floors) {
    const s = f.show.x, q = f.squash.x, wide = (1 + (1 - q) * .2) * (s < 1 ? .6 + .4 * s : 1), lit = f.paint.x, white = P3.white, own = hue(b), c = mix(mix(mix(SOFT[Paint.hueOf(b.t.i)].map((v, q) => v * lerp(1, white[q], .85)), white, .85 * P3.n), own, lit), [1, .9, .75], f.flash * (1 - .5 * sky.t)), y = floorY(f);
    let ox = 0, oz = f.slide.x; if (f.held) { ox = crane.lx - b.x; oz = crane.lz - b.z; }
    const glow = lit * night * (1 - .75 * f.flash * 0) + f.flash * .6 * sky.t;
    for (const p of f.parts) {
      if (s < .01) { scene.hide(p.body); scene.hide(p.plate); continue; }
      const x = b.x + p.x * wide + ox, z = b.z + p.z * wide + oz, inset = Math.min(.26, .13 * Math.min(p.w, p.d)), bh = BODY * k * q * s, ph = SLAB * k * q * s, m = Math.max(open, 1 - s, f.held ? 1 : 0, Math.min(1, Math.abs(f.lift.x)));
      scene.put(p.body, { x, y: y + bh / 2, z, w: (p.w - inset) * wide, h: bh, d: (p.d - inset) * wide, turn: p.r, c, part: V3.body, style: b.face + (p.s === 1 ? 10 : 0), glow, bevel: .015, ao: p.ao, top: 1, open: m, fade });
      scene.put(p.plate, { x, y: y + bh + ph / 2, z, w: p.w * wide, h: ph, d: p.d * wide, turn: p.r, c, glow, bevel: .035, ao: p.ao, top: p.top, open: m, fade });
    }
    /* due again: a small flag on the floor that stands out */
    if (!f.flag && f.slide.x > .15 && dueSet.has(b.t.p[f.i].id)) f.flag = [scene.piece(SH.box), scene.piece(SH.box)];
    if (f.flag) { const on = f.slide.x > .15 && dueSet.has(b.t.p[f.i].id) ? clamp(f.slide.x, 0, 1) * k : 0; if (on < .05) f.flag.forEach(h => scene.hide(h)); else { const p = f.parts[f.parts.length - 1], x = b.x + p.x + Math.min(p.w / 2 - .25, 1.9), z = b.z + p.z + p.d / 2 + oz - .25; scene.put(f.flag[0], { x, y: y + H + 1.1 * on, z, w: .11, h: 2.2 * on, d: .11, c: P3.crane, fade, bevel: 0 }); scene.put(f.flag[1], { x: x + .72, y: y + H + 1.78 * on, z, w: 1.35, h: .84 * on, d: .06, c: P3.flag, fade, bevel: 0 }); } }  }
  if (b.frame) {                                           /* the window that slides over this one tower */
    const F = 5.25, t = .24, at = clamp(b.t.solved, 1, b.n - 2), lo = b.floors[at - 1], hi = b.floors[Math.min(b.n - 1, at + 1)], y0 = b.y + BASE + lo.pos.x * H * k + lo.i * b.spread.x, y1 = Math.max(y0 + .4, b.y + BASE + hi.i * H * k + hi.i * b.spread.x + H * k), c = P3.crane, gone = b === (crane && crane.b) && !focus || (focus && place.name === 'dive'); let i = 0;
    const g = (x, y, z, w, h, d) => gone ? scene.hide(b.frame[i++]) : scene.put(b.frame[i++], { x: b.x + x, y, z: b.z + z, w, h: h * k + .001, d, c, bevel: .03, fade });
    for (const y of [y0, y1]) for (const s of [-1, 1]) { g(0, y, s * (F / 2 - t / 2), F, t, t); g(s * (F / 2 - t / 2), y, 0, t, t, F - 2 * t); }
    for (const s of [-1, 1]) for (const r of [-1, 1]) g(s * (F / 2 - t / 2), (y0 + y1) / 2, r * (F / 2 - t / 2), t, (y1 - y0) / k, t);
  }
  b.dirty = false;
}

/* =================================================================== the crane */
function makeCrane() {
  const C = CityKit.CRANE, hs_ = C.map(() => scene.piece(SH.box)), more = Array.from({ length: 13 }, () => scene.piece(SH.box)), MX = 2.7, MZ = -2.7, A0 = -Math.PI / 4, R0 = Math.hypot(MX, MZ);
  crane = {
    b: null, up: new Glide(0, 5), ang: new Glide(A0, 3.6), reach: new Glide(R0, 4), hook: new Glide(6, 4.2), sx: new Bounce(0, 16, 2.6), sz: new Bounce(0, 16, 2.6), load: null, sling: H + 1.25, A0, R0, lx: 0, lz: 0, dirty: true,
    get h() { return this.b ? BASE + this.b.n * H + 5.6 : 8; },
    y() { return this.b.y + this.hook.x; },
    tip() { const a = this.ang.x, r = this.reach.x; return [this.b.x + MX + Math.sin(a) * r, this.b.z + MZ + Math.cos(a) * r]; },
    hang(jump) { if (!this.b) return; const [x, z] = this.tip(), tx = x - this.b.x, tz = z - this.b.z; this.sx.g = tx; this.sz.g = tz; if (jump || still()) { this.sx.set(tx); this.sz.set(tz); } this.lx = this.b.x + this.sx.x; this.lz = this.b.z + this.sz.x; },
    restHook() { const b = this.b, k = b.floors.filter(f => done(b.t.p[f.i])).length; return BASE + k * H + 2.1 + this.sling; },
    step(dt) { let m = false; for (const [g, e] of [[this.up, .002], [this.ang, .001], [this.reach, .003], [this.hook, .004]]) if (!g.rests) { m = true; g.run(dt, e); } this.hang(); if (!this.sx.rests || !this.sz.rests) { m = true; this.sx.run(dt); this.sz.run(dt); this.lx = this.b.x + this.sx.x; this.lz = this.b.z + this.sz.x; } if (m) { this.dirty = true; if (this.load) this.load.b.dirty = true; } return m; },
    write() {
      this.dirty = false; const b = this.b, up = b ? this.up.x * (1 - fold.x) : 0; if (up < .01) { hs_.forEach(h => scene.hide(h)); more.forEach(h => scene.hide(h)); return; }
      const top = this.h * clamp(up / .75, 0, 1), out = smooth((up - .62) / .38), X = b.x + MX, Z = b.z + MZ, Y = b.y + BASE, a = this.ang.x, sa = Math.sin(a), ca = Math.cos(a), c = P3.crane, fade = place.b === b && place.name !== 'home' ? 0 : 1;
      const bar = (h, p, q, t) => { const { l, q: r } = CityKit.along(p, q); scene.put(h, { x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, z: (p[2] + q[2]) / 2, w: t, h: l, d: t, q: r, c, bevel: 0, fade }); };
      const J = p => [X + (p[0] * ca + p[2] * sa) * out, Y + top + p[1] * out, Z + (-p[0] * sa + p[2] * ca) * out];
      C.forEach(([kind, s, p, q, t], i) => {
        const h = hs_[i]; if (kind === 'mast') { if (s >= top) return scene.hide(h); const e = Math.min(1, top - s); bar(h, [X + p[0], Y + s + p[1] * e, Z + p[2]], [X + q[0], Y + s + q[1] * e, Z + q[2]], t); }
        else if (kind === 'post') bar(h, [X + p[0], Y, Z + p[2]], [X + q[0], Y + top, Z + q[2]], t); else if (out < .02) scene.hide(h); else bar(h, J(p), J(q), t);
      });
      const block = (i, p, w, h, d, col) => { const w0 = J(p); scene.put(more[i], { x: w0[0], y: w0[1], z: w0[2], w: w * out + .001, h: h * out + .001, d: d * out + .001, turn: a, c: col || c, bevel: .03, fade }); };
      scene.put(more[0], { x: X, y: Y + .12, z: Z, w: .95, h: .24, d: .95, c, bevel: .03, fade }); block(1, [0, .14, 0], .75, .3, .75); block(2, [.48, .5, .32], .42, .62, .5, P3.white); block(3, [0, -.18, -2.62], .8, .95, .62); block(4, [0, .27, this.reach.x], .46, .16, .5);
      const hx = this.lx, hz = this.lz, hy = Math.min(this.y(), Y + top - .4), tip = J([0, .2, this.reach.x]); if (out < .5) { for (let i = 5; i < 13; i++) scene.hide(more[i]); return; }
      bar(more[5], [tip[0], tip[1], tip[2]], [hx, hy, hz], .045); scene.put(more[6], { x: hx, y: hy, z: hz, w: .24, h: .34, d: .16, c, bevel: .03, fade });
      if (this.load) { const y = hy - this.sling + H - .02, r = 1.5; [[-r, -r], [r, -r], [r, r], [-r, r]].forEach(([x, z], i) => bar(more[7 + i], [hx, hy - .1, hz], [hx + x, y, hz + z], .035)); } else for (let i = 7; i < 11; i++) scene.hide(more[i]);
      scene.hide(more[11]); scene.hide(more[12]);
    },
    grab(f) { this.load = f; f.held = true; f.show.set(1); f.lift.set(0); f.b.dirty = true; this.dirty = true; },
    drop() { const f = this.load; if (!f) return; f.held = false; this.load = null; this.dirty = true; f.b.dirty = true; },
    /* stand here, holding the next floor */
    stand(b, f, now) { this.drop(); this.b = b; this.ang.set(A0); this.reach.set(R0); this.hook.set(this.restHook()); this.hang(true); if (f) this.grab(f); now ? this.up.set(1) : this.up.set(0).to(1); b.dirty = true; this.dirty = true; },
  };
}

/* ---------------------------------------------- where everything should be now */
function pose() {
  const n = place.name, sf = siteFloor(), site = crane.b;
  for (const b of buildings) {
    const focus = place.b === b && n !== 'home', building = b === site && (!focus || n === 'land'), away = place.b && !focus && n !== 'home' && (n !== 'land' || b.z > place.b.z + 1);
    b.flat.to(away ? 1 : 0); b.spread.to(focus && n !== 'land' ? place.gap : 0); let rank = 0;
    for (const f of b.floors) {
      const p = b.t.p[f.i], is = done(p), mine = f === place.f; let lift = 0, slide = 0;
      f.paint.to(is && !(mine && (n === 'dive' || (n === 'strip' && place.k < 1))) && !f.pending ? 1 : 0);
      if (building) { f.pos.to(is && !f.pending ? rank++ : f === crane.load || f.pending ? rank : f.i); f.show.to(is || f === crane.load || f.pending ? 1 : 0); } else { f.pos.to(f.i); f.show.to(1); }
      if (n === 'home' && dueSet.has(p.id) && !building) slide = 1.35; if (building && dueSet.has(p.id) && is) slide = 1.35;
      if (focus && n === 'topic') slide = mine ? 1.5 : 0;
      if (focus && n === 'dive' && f.i > place.f.i) lift = 46;
      if (focus && n === 'land' && !building && f.pending) lift = 2.6; if (focus && n === 'land' && !building && place.f && f.i > place.f.i && place.f.pending) lift = 5;
      if (focus && n === 'strip' && mine) { lift = f.i ? -(place.gap) * .88 * place.k : is && !f.again ? 0 : place.gap * .5 * (1 - place.k); slide = is && !f.again ? 0 : 1.1 * (1 - place.k); }
      f.lift.to(lift); f.slide.to(slide);
    }
    b.dirty = true;
  }
  const alone = place.b && n !== 'home' && n !== 'land'; fold.to(alone ? 1 : 0); quiet.to(alone ? 1 : 0); crane.dirty = true;
  if (crane.load && alone && place.b === site) { const f = crane.load; f.held = false; f.pos.set(f.pos.g); f.show.set(1); crane.parked = f; crane.load = null; }
  else if (!alone && crane.parked && !crane.load) { const f = crane.parked; crane.parked = null; if (f === sf || f.pending) { crane.load = f; f.held = true; crane.hook.set(f.pending ? crane.hook.x : crane.restHook()); crane.hang(true); } }
}
function snap() { for (const b of buildings) { b.flat.set(b.flat.g); b.spread.set(b.spread.g); for (const f of b.floors) { for (const k of ['pos', 'lift', 'slide', 'paint', 'show']) f[k].set(f[k].g); f.hop = f.flash = 0; f.fall = null; } b.dirty = true; } fold.set(fold.g); quiet.set(quiet.g); ground = true; crane.dirty = true; }
/* the crane goes to where the next problem is */
async function moveCrane(now) {
  const f = siteFloor(); if (!f) { if (crane.b) crane.up.to(0); return; } if (crane.b === f.b) { if (!crane.load && crane.parked !== f && !crane.busy) { if (now || place.name !== 'home') { crane.grab(f); crane.hook.set(crane.restHook()); crane.hang(true); } else fetchFloor(f); } else if (crane.load && crane.load !== f && !crane.busy) { crane.drop(); crane.grab(f); } pose(); return; }
  if (crane.b && !now && !still()) { crane.drop(); crane.moving = f; crane.up.to(0); pose(); wake(); await until(() => crane.up.x < .02, 2600); if (crane.moving !== f) return; crane.moving = null; }
  const old = crane.b; crane.stand(f.b, f, now || still()); if (old) old.dirty = true; pose(); if (now) snap(); wake();
}
/* swing round, bring the next floor up from behind the building, hang it over its place */
async function fetchFloor(f) {
  const my = crane.busy = {}; const c = crane, ok = () => crane.busy === my, w = ms => pause(ms);
  c.hook.to(c.restHook() + .4); await w(260); if (!ok()) return; c.ang.to(c.A0 - 2.3); c.reach.to(5.2); await w(760); if (!ok()) return; c.hook.to(BASE + c.sling + .1); await w(620); if (!ok()) return;
  f.show.set(0); c.grab(f); f.show.set(.02).to(1); pose(); await w(240); if (!ok()) return; c.hook.to(c.restHook() + .8); await w(520); if (!ok()) return; c.ang.to(c.A0); c.reach.to(c.R0); await w(900); if (!ok()) return; c.hook.to(c.restHook()); crane.busy = null; pose(); wake();
}

/* =================================================================== the camera */
const cam = { x: new Glide(0, 6), y: new Glide(0, 6), z: new Glide(0, 6), az: new Glide(.5, 6), el: new Glide(.86, 6), ld: new Glide(4.8, 6), ox: new Glide(0, 6), oy: new Glide(0, 6) }, KEYS = Object.keys(cam);
const HOME = { az: .335, el: .66 }, user = { az: HOME.az, el: HOME.el, zoom: 1, x: 0, z: 0 }, shake = { t: 9, a: 0 };
let fitted = null, ground = true;
const distFor = px => HH / (2 * TAN * px);
/* the part of the screen the city may use, between the words and the index */
function free() {
  if (small) return [6, 8, W - 6, HH - Math.min(HH * .42, nowBox.h + 24)];
  return [W * .13, inset + 2, W - (indexOpen ? 262 : 66), HH + 24];
}
function eyeOf(v) { const d = Math.exp(v.ld), e = v.el; return [v.x + d * Math.cos(e) * Math.sin(v.az), v.y + d * Math.sin(e), v.z + d * Math.cos(e) * Math.cos(v.az)]; }
function camFor(v) { const d = Math.exp(v.ld), up = v.el > 1.5 ? [-Math.sin(v.az), 0, -Math.cos(v.az)] : [0, 1, 0]; return { eye: eyeOf(v), at: [v.x, v.y, v.z], up, tan: TAN, near: Math.max(.3, d * .08), far: d + 420, ox: v.ox, oy: v.oy }; }
/* stand back until the whole model fits, whatever the window */
function fit() {
  const r = free(), pts = []; if (small) for (const t of map.terraces) for (const x of [t.x0, t.x1]) for (const z of [t.z0, t.z1]) pts.push([x, t.y, z]); for (const b of buildings) for (const x of [-3, 3]) pts.push([b.x + x, b.y, b.z + 7]); for (const b of buildings) for (const x of small ? [0] : [-2.6, 2.6]) pts.push([b.x + x, b.y + BASE + b.n * H + (b.lot.row.i === map.rows.length - 1 ? .8 : 0), b.z - 1.5]);
  const v = { x: (map.x0 + map.x1) / 2, y: 1, z: (map.z0 + map.z1) / 2, az: user.az, el: user.el, ld: 5, ox: (r[0] + r[2]) / W - 1, oy: 1 - (r[1] + r[3]) / HH }, keep = scene.cam, box = [scene.W, scene.H]; scene.W = W; scene.H = HH;
  for (let k = 0; k < 9; k++) {
    scene.camera(camFor(v)); let a = [1e9, 1e9, -1e9, -1e9]; for (const p of pts) { const [x, y] = scene.at(...p); a = [Math.min(a[0], x * W), Math.min(a[1], y * HH), Math.max(a[2], x * W), Math.max(a[3], y * HH)]; }
    v.ld += Math.log(Math.max((a[2] - a[0]) / (r[2] - r[0]), (a[3] - a[1]) / (r[3] - r[1]))); const u = 2 * TAN * Math.exp(v.ld) / HH, dx = ((a[0] + a[2]) - (r[0] + r[2])) / 2 * u, dy = ((a[1] + a[3]) - (r[1] + r[3])) / 2 * u / Math.sin(v.el);
    v.x += dx * Math.cos(v.az) + dy * Math.sin(v.az); v.z += -dx * Math.sin(v.az) + dy * Math.cos(v.az);
  }
  if (!small) { const u = 2 * TAN * Math.exp(v.ld) / HH, a = pts.map(p => scene.at(...p)[0] * W), s = -(r[2] - 6 - Math.max(...a)) * u; scene.camera(camFor(v)); v.x += s * Math.cos(v.az); v.z -= s * Math.sin(v.az); }      /* to the right, away from the words */
  [scene.W, scene.H] = box; if (keep) scene.camera(keep); return v;
}
function aim(jump) {
  if (!scene) return; const n = place.name, b = place.b; let v;
  if (n === 'home') {
    fitted = fit(); v = Object.assign({}, fitted);
    if (small) { const f = siteFloor() || buildings[0].floors[0], c = b0(f); v.ld = Math.min(v.ld, Math.log(distFor(W < 600 ? 12.5 : 13.5))); if (!user.seen) { v.x = c.x + (W < 600 ? 1.5 : 0); v.z = c.z + 2; v.y = c.y; } }
    v.ld -= Math.log(user.zoom); v.x += user.x; v.z += user.z;
  } else if (n === 'topic' || n === 'strip') { const r = rowsAt; v = { x: b.x, y: b.y + BASE + ((b.n - 1) * (H + place.gap) + H) / 2, z: b.z, az: .62, el: n === 'strip' ? .2 : .3, ld: Math.log(distFor(r.px)), ox: 2 * r.cx / W - 1, oy: 1 - 2 * r.cy / HH }; }
  else if (n === 'dive') { const f = place.f, p = f.parts.reduce((a, q) => q.w * q.d > a.w * a.d ? q : a), k = p.s === 1 ? .66 : p.s === 2 ? .42 : .92; v = { x: b.x + p.x, y: b.y + BASE + f.i * (H + place.gap) + H, z: b.z + p.z, az: 0, el: Math.PI / 2 - .0005, ld: Math.log(HH / (2 * TAN * Math.max(W / (p.w * k), HH / (p.d * k)))), ox: 0, oy: 0 }; }
  else if (n === 'land') { const f = place.f; v = { x: b.x, y: b.y + BASE + (f.pos.g + 2.4) * H, z: b.z, az: .5, el: .4, ld: Math.log(distFor(W < 600 ? 34 : small ? 48 : Math.min(66, HH / 12.5))), ox: small ? 0 : .22, oy: small ? .3 : .02 }; }
  if (n === 'home') seat(v); if (jump) names.forEach(l => { l.dx.set(l.dx.g); l.dz.set(l.dz.g); });
  for (const k of KEYS) jump ? cam[k].set(v[k]) : cam[k].to(v[k]); wake();
}
const b0 = f => f.b;
function lens() {
  const close = !small && place.name === 'home' && cam.ld.x < cam.ld.g - .06; if (close !== lens.close) { lens.close = close; host.classList.toggle('close', close); }      /* on the way home the words keep their plate */
  const v = {}; for (const k of KEYS) v[k] = cam[k].x; const far = Math.hypot(cam.x.v, cam.z.v); v.el = Math.min(v.el + Math.min(.1, far * .0014), Math.PI / 2 - .0005); v.ld += Math.min(.18, far * .0024);
  if (shake.t < .5) { const k = shake.a * Math.pow(1 - shake.t / .5, 2); v.y += Math.cos(shake.t * 58) * k; v.x += Math.sin(shake.t * 71) * k * .4; }
  if (place.name === 'home' || place.name === 'land') { const lit = place.name === 'land' ? { c: [place.b.x, 3, place.b.z - 4], r: 26 } : { c: [(map.x0 + map.x1) / 2, 1, (map.z0 + map.z1) / 2], r: Math.hypot(map.x1 - map.x0, map.z1 - map.z0) / 2 + 3 }; focusLight(lit); }
  else focusLight(quiet.x > .9 ? { c: [place.b.x, place.b.y + 6, place.b.z], r: 18 } : { c: [(map.x0 + map.x1) / 2, 1, (map.z0 + map.z1) / 2], r: 46 });
  scene.calm = smooth(quiet.x); if (place.b) scene.here = [place.b.x, 0, place.b.z]; scene.camera(camFor(v));
}
function focusLight(f) { const o = scene.focus; if (Math.abs(o.r - f.r) > .01 || Math.hypot(o.c[0] - f.c[0], o.c[2] - f.c[2]) > .01) { scene.focus = f; scene.sunStale = true; } }
const project = (x, y, z) => { const p = scene.at(x, y, z); return [p[0] * W, p[1] * HH]; };

/* ===================================================================== the loop
 * Runs while something moves, then takes the photograph, then stops. */
let raf = 0, last = 0, clock = 0, waves = [], waiters = [], ratio = 1, slow = .016, frames = 0, asleep = true, painted = -1;
function wake() { if (!raf && scene && !document.hidden && !asleep) { if (!last) last = performance.now(); raf = requestAnimationFrame(frame); } }
document.addEventListener('visibilitychange', () => { last = 0; wake(); });
function frame(now) {
  raf = 0; if (!scene || asleep) return; const dt = clamp((now - last) / 1000, .001, .1); last = now; clock += dt; let busy = false;
  for (const k of KEYS) if (cam[k].run(dt, k === 'x' || k === 'y' || k === 'z' ? .005 : .0004)) busy = true;
  if (shake.t < .5) { shake.t += dt; busy = true; }
  for (const l of names) for (const g of [l.dx, l.dz]) if (!g.rests) { g.run(dt, .01); busy = true; }
  if (sky.t !== sky.to) { busy = true; const d = dt / 2.1; sky.t = still() ? sky.to : sky.t < sky.to ? Math.min(sky.to, sky.t + d) : Math.max(sky.to, sky.t - d); }
  if (sky.t !== painted) { painted = sky.t; paints(sky.t); ground = true; crane.dirty = true; buildings.forEach(b => { b.dirty = true; }); scene.touch(); flipWords(); busy = true; }
  if (!fold.rests || !quiet.rests) { fold.run(dt, .002); quiet.run(dt, .002); busy = true; ground = crane.dirty = true; if (place.b) place.b.dirty = true; }
  if (crane.step(dt)) busy = true;
  for (const b of buildings) {
    let m = false; const go = (s, e) => { if (s.rests) return; m = true; s.run(dt, e); }; go(b.flat, .001); go(b.spread, .001);
    for (const f of b.floors) { if (f.fall) { m = true; f.fall(dt); } else go(f.lift, .002); go(f.pos, .002); go(f.slide, .003); go(f.paint, .004); go(f.show, .004); if (!f.squash.rests) { m = true; f.squash.run(dt); } } if (m) b.dirty = true; if (b.dirty) busy = true;
  }
  if (waves.length) { busy = true; waves = waves.filter(w => { const t = (clock - w.t) / w.d; if (t < 0) return true; w.f(clamp(t, 0, 1)); return t < 1; }); }
  if (ground || crane.dirty) busy = true;
  if (busy) {
    if (ground) { ground = false; writeGround(); } for (const b of buildings) if (b.dirty) write(b); if (crane.dirty) crane.write();
    lens(); actors(dt); scene.frame(); overlay(); frames++; rested = false;
    if (dt < .1) { slow = slow * .92 + dt * .08; if (slow > .0215 && ratio > .55) { ratio = Math.max(.55, ratio * .82); slow = .016; scene.size(scene.W, scene.H, ratio); } }
  } else {
    if (!rested) { rested = true; overlay(); restAt = now; }
    const moving = actors(dt), ready = scene.still;
    if (!ready) { scene.expose(); frames++; } else if (moving || stale) { stale = false; scene.over(); frames++; }
    waiters = waiters.filter(w => !w()); if (!scene.still || moving || waiters.length) raf = requestAnimationFrame(frame); else last = 0; api_.busy = false; return;
  }
  waiters = waiters.filter(w => !w()); api_.busy = true; raf = requestAnimationFrame(frame);
}
let rested = false, restAt = 0, stale = false;
const until = (test, ms) => new Promise(ok => { if (!scene) return ok(); const end = performance.now() + (ms || 3000); waiters.push(() => { if (test() || performance.now() > end) { ok(); return true; } return false; }); wake(); setTimeout(ok, (ms || 3000) + 80); });
const pause = ms => new Promise(ok => setTimeout(ok, still() ? 0 : ms));
/* when the light passes from day to night the words on the ground change with it */
const TOKENS = ['ground', 'ground-hi', 'ground-lo', 'board', 'on-ground', 'on-ground-dim', 'ground-line', 'bg', 'pane', 'raised', 'raised-2', 'line', 'line-soft', 'line-strong', 'ink', 'ink-strong', 'ink-dim', 'ink-faint', 'accent', 'accent-soft', 'press', 'press-hi', 'on-press', 'solved', 'solved-ink', 'edge', 'cast', 'key', 'key-press'].map(k => '--' + k);
let kept = null, holding = false;
function keep() { const s = getComputedStyle(document.documentElement); kept = TOKENS.map(k => [k, s.getPropertyValue(k)]); }
function hold() { if (!holding && kept) { holding = true; for (const n of [host, $('#top')]) kept.forEach(([k, v]) => n.style.setProperty(k, v)); } }
function release() { if (holding) { holding = false; for (const n of [host, $('#top')]) TOKENS.forEach(k => n.style.removeProperty(k)); } keep(); }
function flipWords() { const n = sky.t > .56, now = !document.documentElement.classList.contains('is-light'); if (!kept) keep(); if (holding && (n === now || sky.t === sky.to)) { release(); if (Path.redraw) Path.redraw(); } host.classList.toggle('night', n); }

/* ============================================================ things that move over it */
let ways = null, tramJob = null, lastTram = 0, tramAt = 0;
function polyline(a, b, side) {
  const r = map.route(a, b); if (!r) return null; const out = [];
  r.forEach((p, i) => { if (i) { const q = r[i - 1]; if (Math.abs(q[0] - p[0]) < .01) for (const m of (p[1] < q[1] ? [...map.ramps] : [...map.ramps].reverse()).filter(m => Math.abs(m.x - p[0]) < .6 && m.z1 < Math.max(p[1], q[1]) && m.z0 > Math.min(p[1], q[1]))) { const zs = p[1] < q[1] ? [m.z1, m.z0] : [m.z0, m.z1]; for (const z of zs) out.push([p[0], map.groundAt(p[0], p[1] < q[1] === (z === m.z1) ? z + .001 : z - .001), z]); } } out.push([p[0], map.groundAt(p[0], p[1]), p[1]]); });
  const len = [0]; for (let i = 1; i < out.length; i++) len.push(len[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1], out[i][2] - out[i - 1][2])); return { p: out, len, l: len[len.length - 1] };
}
function along(w, s) { s = clamp(s, 0, w.l); let i = 1; while (i < w.len.length - 1 && w.len[i] < s) i++; const t = (s - w.len[i - 1]) / Math.max(1e-6, w.len[i] - w.len[i - 1]), a = w.p[i - 1], b = w.p[i]; return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
function actors(dt) {
  let moving = false, n = 0; const home = place.name === 'home';
  /* the frame round the building you point at, and the streets to what it needs and unlocks */
  if (home && hot && ways) {
    ways.t = Math.min(1, ways.t + dt / .45); if (ways.t < 1) moving = true; const b = hot, y = b.y + .06, e = 3.32, w = .2, c = P3.crane, bar = (x, z, a, d) => scene.put(pool[n++], { x: b.x + x, y, z: b.z + z, w: a, h: .1, d, c, part: V3.mark, bevel: 0 }); bar(0, e, e * 2 + w, w); bar(0, -e, e * 2 + w, w); bar(e, 0, w, e * 2 - w); bar(-e, 0, w, e * 2 - w);
    for (const q of ways.list) { const to = q.w.l * smooth(ways.t); for (let i = 1; i < q.w.p.length && n < pool.length; i++) { if (q.w.len[i - 1] >= to) break; const a = q.w.p[i - 1], k = Math.min(1, (to - q.w.len[i - 1]) / Math.max(1e-6, q.w.len[i] - q.w.len[i - 1])), z = q.w.p[i], d = [lerp(a[0], z[0], k), lerp(a[1], z[1], k), lerp(a[2], z[2], k)], o = CityKit.along(a, d), side = Math.abs(d[0] - a[0]) > Math.abs(d[2] - a[2]); scene.put(pool[n++], { x: (a[0] + d[0]) / 2, y: (a[1] + d[1]) / 2 + .07, z: (a[2] + d[2]) / 2, w: side ? .04 : q.wide, h: o.l + q.wide * .9, d: side ? q.wide : .04, q: o.q, c: q.c, part: V3.mark, bevel: 0 }); } }
  }
  const used = n; for (; n < (actors.n || 0); n++) scene.hide(pool[n]); if (used !== actors.n) stale = true; actors.n = used;
  if (moving) stale = true;
  /* a tram from a finished topic to one it unlocks */
  if (tramJob) {
    const j = tramJob, w = j.w; j.s += dt * 5.2 * Math.min(1, Math.min(j.s + .35, w.l - j.s + .35) / 2.2); if (j.s >= w.l - .02 || !home) { trams[0].forEach(h => scene.hide(h)); trams[1].forEach(h => scene.hide(h)); tramJob = null; tramAt = performance.now(); stale = true; }
    else {
      moving = true; trams.forEach((set, k) => { const s = j.s - k * 1.62, gone = s < 0; const p = along(w, s), a = along(w, s - .5), z = along(w, s + .5), turn = Math.atan2(z[0] - a[0], z[2] - a[2]), y = p[1] + .02, grow = gone ? 0 : Math.min(1, s / .6 + .2, (w.l - s) / .6 + .2), q = (i, h, o) => grow ? scene.put(set[i], Object.assign({ x: p[0], y: y + h * grow, z: p[2], turn }, o)) : scene.hide(set[i]), lampOn = smooth((sky.t - .5) / .3);
        q(0, .02, { w: 1.3 * grow, h: .01, d: 2.2 * grow, part: V3.shade, c: [0, 0, 0], bevel: 0 }); q(1, .2, { w: .62 * grow, h: .22 * grow, d: 1.45 * grow, c: P3.crane, bevel: .04 }); q(2, .43, { w: .56 * grow, h: .24 * grow, d: 1.36 * grow, c: mix(mix(P3.white, P3.crane, .35), [1, .72, .4], lampOn), part: lampOn > .5 ? V3.lamp : V3.solid, bevel: .02 }); q(3, .6, { w: .66 * grow, h: .1 * grow, d: 1.5 * grow, c: P3.white, bevel: .03 }); });
    }
  }
  scene.actorsOn = !!(used || tramJob); return moving;
}
/* one tram now and then, and only while somebody is here */
function schedule() {
  if (!scene || asleep || tramJob || place.name !== 'home' || document.hidden || still() || !rested || !scene.still || panelOpen()) return; const now = performance.now(); if (now - tramAt < 9000 || now - seenAt > 40000) return;
  const list = topics.filter(t => t.node.done).flatMap(t => unlocks(t).filter(u => count(u) < u.p.length).map(u => [t.id, u.id])); if (!list.length) return; const [a, b] = list[lastTram++ % list.length], w = polyline(a, b); if (w) { tramJob = { w, s: 0 }; wake(); }
}
let seenAt = 0; setInterval(schedule, 1500);

/* =========================================================== names on the ground */
let names = [], hot = null;
function makeNames() {
  const ul = $('#cityNames'); ul.textContent = '';
  names = topics.map(t => {
    const li = el('li'), b = el('button', 'nm'); b.dataset.topic = t.id; b.tabIndex = -1; Paint.wear(b, t.i);      /* the index is the list for the keyboard */
     const bar = el('i', 'nm-bar'); bar.append(el('i')); b.append(el('span', 'nm-n', String(t.n)), el('span', 'nm-t', t.title), bar, el('small')); li.append(b); ul.append(li);
    b.onclick = () => Path.show(t.id); b.onpointerdown = e => press(e, t.b); b.onpointerenter = e => { if (e.pointerType !== 'touch') point(t.b); }; b.onpointerleave = () => { if (document.activeElement !== b) point(null); };
    b.onfocus = () => { if (b.matches(':focus-visible')) { point(t.b); bring(t.b); } }; b.onblur = () => { if (hot === t.b) point(null); };
    return t.label = { t, b: t.b, el: b, small: b.lastChild, bar: bar.firstChild, w: 0, h: 0, on: false, dx: new Glide(.2, 8), dz: new Glide(3.7, 8) };
  });
}
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
function fillNames() {
  for (const l of names) {
    const t = l.t, s = count(t), un = unlocks(t).map(u => u.title), due = t.p.filter(p => dueSet.has(p.id)).length, isNext = next && next.at && next.at.t === t; l.bar.style.width = 100 * s / t.p.length + '%';
    l.small.textContent = ''; const line = x => l.small.append(el('span', null, x)); line(s + ' of ' + t.p.length + ' solved' + (due ? ', ' + due + ' due again' : '')); if (t.up.length) line('Needs ' + t.up.map(u => byId[u].title).join(' and ')); if (un.length) line('Unlocks ' + (un.length > 2 ? un.slice(0, 2).join(', ') + ' and ' + (un.length - 2) + ' more' : un.join(' and ')));
    l.el.classList.toggle('now', !!isNext); l.el.classList.toggle('all', s === t.p.length); l.el.setAttribute('aria-label', t.n + '. ' + t.title + ', ' + s + ' of ' + t.p.length + ' solved' + (isNext ? ', next' : '') + (due ? ', ' + due + ' due again' : ''));
  }
  measure();
}
function measure() { for (const l of names) { const was = l.el.classList.contains('hot'); l.el.classList.remove('hot', 'num'); l.el.style.maxWidth = ''; const line_ = document.createRange(); line_.selectNodeContents(l.el.querySelector('.nm-t')); if (l.el.querySelector('.nm-t').firstChild) l.el.style.maxWidth = Math.max(54, Math.ceil(line_.getBoundingClientRect().width) + (l.el.classList.contains('now') ? 30 : 12)) + 'px'; l.w = l.el.offsetWidth; l.h = l.el.offsetHeight; l.el.classList.add('hot'); l.hw = l.el.offsetWidth; l.hh = l.el.offsetHeight; l.el.classList.toggle('hot', was); l.el.classList.toggle('num', !!l.num); } }
function point(b, quietly) {
  if (hot === b) return; if (hot) { hot.t.label && hot.t.label.el.classList.remove('hot'); hot.t.row && hot.t.row.classList.remove('hot'); } hot = b;
  if (b) { b.t.label.el.classList.add('hot'); if (b.t.row) { b.t.row.classList.add('hot'); if (!quietly) reveal(b.t.row); } }
  if (!scene) return; ways = b ? { t: still() ? 1 : 0, list: b.t.up.map(u => ({ w: polyline(u, b.t.id), c: P3.crane, wide: .34 })).concat(unlocks(b.t).map(u => ({ w: polyline(b.t.id, u.id), c: P3.flag, wide: .2 }))).filter(q => q.w) } : null; stale = true; if (rested) overlay(); wake();
}
/* find each name a calm place in front of its building, for the view we are going to:
   clear of every wall, tree and crane, of the other names, and of the words at the edges */
function seat(v) {
  if (!names.length || !names[0].w) return; const keepCam = scene.cam, box = [scene.W, scene.H]; scene.W = W; scene.H = HH; scene.camera(camFor(v)); const solid = [], calm = [], px = project;
  const add = (list, k, pts) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of pts) { const [x, y] = px(...p); a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } if (c > 0 && a < W && d > 0 && b < HH) list.push([a, b, c, d, k]); };
  const site = crane.b; for (const b of buildings) for (const f of b.floors) { if (f.i % 2 || (b === site && f.show.g < .5)) continue; const y = b.y + BASE + f.pos.g * H; for (const p of f.parts) { const r = p.r ? .5 * Math.hypot(p.w, p.d) * .9 : 0, w = r || p.w / 2, d = r || p.d / 2, c = []; for (const s of [-w, w]) for (const t of [-d, d]) c.push([b.x + p.x + s, y, b.z + p.z + t], [b.x + p.x + s, y + H * 2, b.z + p.z + t]); add(solid, 1, c); } }
  for (const p of spots) add(solid, .5, [[p.x - p.r, p.y, p.z + p.r], [p.x + p.r, p.y + p.r * 3, p.z]]);
  for (const w of written) add(solid, 6, w);
  if (site) { const x = site.x + 2.7, z = site.z - 2.7, y = site.y; for (let i = 0; i < 12; i++) { const h = i / 12 * crane.h; add(solid, 8, [[x - .4, y + h, z], [x + .4, y + h + crane.h / 12, z]]); } for (let i = -4; i < 11; i++) { const s = Math.SQRT1_2 * i; add(solid, 8, [[x - s, y + crane.h, z + s], [x - s - .7, y + crane.h + .6, z + s + .7]]); } }
  const over = (r, q) => Math.max(0, Math.min(r[2], q[2]) - Math.max(r[0], q[0])) * Math.max(0, Math.min(r[3], q[3]) - Math.max(r[1], q[1])), nb = nowBox.r, fixed = [nb && [nb[0] - 9, nb[1] - 10, nb[2] + 9, nb[3] + 9], indexBox, !small && $('#cityTools') && toolBox].filter(Boolean), nt = next && next.at && next.at.t;
  const key = [W, HH, v.x, v.y, v.z, v.az, v.el, v.ld, site && site.t.id, nt && nt.id, nb, indexOpen, names[0].w].join(); if (key === seat.key) { [scene.W, scene.H] = box; if (keepCam) scene.camera(keepCam); return; } seat.key = key;
  for (const l of names) { const [x, y] = px(l.b.x, l.b.y, l.b.z + 5), u = HH / (2 * TAN * Math.exp(v.ld)), rx = 7 * u + l.w, ry = 6 * u + l.h; l.near = solid.filter(q => q[0] < x + rx && q[2] > x - rx && q[1] < y + ry && q[3] > y - ry); }
  const order = names.slice().sort((a, b) => (b.t === nt) - (a.t === nt) || a.t.i - b.t.i); names.forEach(l => { l.at = null; l.num = l.wide = l.hit = false; });
  for (let pass = 0; pass < 7; pass++) for (const l of order) {
    if (pass > 1 && (l.hit || l.cost > 5200)) l.wide = true;                               /* no room in front: look closer to the walls and further to the sides */
    if (pass > 3 && (l.hit || (l.cost > 5200 && l.t !== nt))) l.num = true;                /* still no room for the name: its number, as in the list */
    const b = l.b, w = l.num ? 24 : l.w, h = l.num ? 19 : l.h, taken = fixed.concat(names.filter(o => o !== l && o.at).map(o => o.at)); let best = 1e9, at = null, hits = 0, hit = false; for (const dz of l.wide ? WIDE : FRONT) for (let dx = l.wide ? -6 : -5; dx <= (l.wide ? 6 : 5); dx += .5) {
      const [x, y] = px(b.x + dx, b.y, b.z + dz), r = [x - w / 2 - 3, y - 2, x + w / 2 + 3, y + h + 2]; let c = Math.abs(dx - .2) * 26 + Math.abs(dz - 3.55) * 46; const far = c; let bad = false; if (r[0] < 4 || r[2] > W - 4 || r[1] < inset + 2 || r[3] > HH - 4) { c += 900; bad = !small; } for (const q of taken) { const o = over(r, q); if (o) { c += 1500 + o * 6; bad = true; } } if (c > best) continue; for (const q of l.near) if (q[0] < r[2] && q[2] > r[0] && q[1] < r[3] && q[3] > r[1]) { c += over(r, q) * q[4]; if (c > best) break; } if (c < best) { best = c; hit = bad; hits = c - far; at = [dx, dz, r]; } }
    l.dx.to(at[0]); l.dz.to(at[1]); l.at = at[2]; l.cost = best; l.hit = hit; l.over = hits > 160; }
  names.forEach(l => { l.el.classList.toggle('num', l.num); l.el.classList.toggle('over', l.over); });
  [scene.W, scene.H] = box; if (keepCam) scene.camera(keepCam);
}
let toolBox = null;
const FRONT = [2.7, 3.1, 3.55, 4.1, 4.7, 5.4, 6.1, 6.9, 7.7], WIDE = [-3, -2, -1, 0, 1, 2].concat(FRONT);
function overlay() {
  if (place.name === 'home') {
    const flying = !small && cam.ld.x < cam.ld.g - .3;                           /* still far from the view the names were placed for */
    const taken = [], nb = nowBox.r; if (nb) taken.push([nb[0] - 8, nb[1] - 8, nb[2] + 8, nb[3] + 8]); const nt = next && next.at && next.at.t; if (!small && indexBox) taken.push(indexBox); if (small && indexBox) taken.push(indexBox);
    const rank = l => l.b === hot ? 9 : nt === l.t ? 8 : 5 - l.t.i / 100;
    for (const l of names.slice().sort((a, b) => rank(b) - rank(a))) {
      const h = l.b === hot, w = h ? l.hw : l.num ? 24 : l.w, hh = h ? l.hh : l.num ? 19 : l.h, b = l.b, [ax, ay] = project(b.x + l.dx.x, b.y, b.z + l.dz.x); let x = ax - w / 2, y = ay;
      if (h) { x = clamp(x, 8, W - w - 8); y = clamp(y, inset + 6, HH - hh - 8); if (nb && x < nb[2] + 8 && y + hh > nb[1] - 8 && x + w > nb[0] - 8 && y < nb[3] + 8) { if (small) y = nb[1] - hh - 12; else x = nb[2] + 12; } }
      const ok = h || (!flying && x > 3 && y > inset && x + w < W - 3 && y + hh < HH - 3 && !taken.some(r => x < r[2] + 2 && x + w > r[0] - 2 && y < r[3] + 1 && y + hh > r[1] - 1)); if (ok) taken.push([x, y, x + w, y + hh]);
      if (ok || !l.x) { l.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)'; l.x = 1; } if (ok !== l.on) { l.on = ok; l.el.classList.toggle('on', ok); }
    }
  }
  if (rowEls.length) placeRows();
}
/* move the view only if what you named is out of sight */
function bring(b) { if (!scene || place.name !== 'home') return; const [x, y] = project(b.x, b.y + 2, b.z), r = free(), n = nowBox.r; if (x < r[0] + 40 || x > r[2] - 40 || y < 60 || y > HH - 70 || (n && x < n[2] + 50 && y > n[1] - 40)) fly(b, Math.max(1, user.zoom)); }
function fly(b, zoom_) { if (!scene) return; user.zoom = zoom_ || Math.max(user.zoom, small ? 1.25 : 1.9); user.seen = true; user.x = b.x - fitted.x; user.z = b.z + 1.5 - fitted.z; aim(); near(); }
function whole() { Object.assign(user, { az: HOME.az, el: HOME.el, zoom: 1, x: 0, z: 0, seen: false }); if (small && fitted) { user.seen = true; user.zoom = Math.exp(Math.min(fitted.ld, Math.log(distFor(W < 600 ? 12.5 : 13.5))) - fitted.ld); } aim(); near(); }
function near() { const on = !small && (user.zoom > 1.12 || Math.hypot(user.x, user.z) > 5); if (host.classList.contains('near') !== on) { host.classList.toggle('near', on); boxes(); } }

/* ==================================================================== the index */
let indexOpen = true, indexBox = null;
function makeIndex() {
  const box = $('#cityIndex'), list = $('#indexList'); list.textContent = ''; const groups = []; topics.forEach(t => { const g = groups[groups.length - 1]; g && g.ph === t.phase ? g.list.push(t) : groups.push({ ph: t.phase, list: [t] }); });
  for (const g of groups) {
    const sec = el('section'), ol = el('ol'), h = el('h2', 'ix-h'); h.append(el('span', null, (phases[g.ph] || {}).title || 'Topics'), g.n = el('span', 'ix-hn')); if ((phases[g.ph] || {}).about) h.title = phases[g.ph].about;
    g.list.forEach(t => { const li = el('li'), b = el('button', 'ix'); t.row = b; Paint.wear(b, t.i); b.append(el('span', 'ix-n', String(t.n)), el('span', 'ix-t', t.title), t.flagEl = el('span', 'ix-due'), t.countEl = el('span', 'ix-c')); b.onclick = () => { sheet(false); Path.show(t.id); }; b.onpointerenter = e => { if (e.pointerType !== 'touch') point(t.b, true); }; b.onpointerleave = () => { if (document.activeElement !== b) point(null); }; b.onfocus = () => { if (b.matches(':focus-visible')) { point(t.b, true); bring(t.b); } }; b.onblur = () => point(null); li.append(b); ol.append(li); });
    sec.append(h, ol); list.append(sec); g.h = h; makeIndex.groups = groups;
  }
  try { const s = localStorage.getItem('fp:index'); indexOpen = s === '1'; } catch (e) { indexOpen = false; }
  $('#indexBtn').onclick = () => { indexOpen = !indexOpen; try { localStorage.setItem('fp:index', indexOpen ? '1' : '0'); } catch (e) { /* private mode */ } showIndex(); aim(); };
  box.onpointermove = e => { if (e.target === box) point(null); }; showIndex();
}
function showIndex() { $('#cityIndex').classList.toggle('slim', !indexOpen || (place.name === 'topic' && !small)); $('#indexBtn').setAttribute('aria-expanded', indexOpen); $('#indexBtn').title = indexOpen ? 'Make the list slim' : 'Show the names'; boxes(); }
function fillIndex() {
  for (const t of topics) { const s = count(t), due = t.p.filter(p => dueSet.has(p.id)).length, isNext = next && next.at && next.at.t === t, r = t.row; r.className = 'ix' + (s === t.p.length ? ' done' : s ? ' some' : '') + (isNext ? ' next' : '') + (place.name === 'topic' && place.b === t.b ? ' here' : '') + (hot && hot === t.b ? ' hot' : ''); r.style.setProperty('--p', s / t.p.length); t.countEl.textContent = s + '/' + t.p.length; t.flagEl.textContent = due ? due + ' due' : ''; r.setAttribute('aria-label', t.n + '. ' + t.title + ', ' + s + ' of ' + t.p.length + ' solved' + (isNext ? ', next' : '') + (due ? ', ' + due + ' due again' : '')); if (place.name === 'topic' && place.b === t.b) r.setAttribute('aria-current', 'true'); else r.removeAttribute('aria-current'); }
  (makeIndex.groups || []).forEach(g => { g.n.textContent = g.list.reduce((a, t) => a + count(t), 0) + '/' + g.list.reduce((a, t) => a + t.p.length, 0); });
}
function sheet(on) { $('#cityIndex').classList.toggle('open', on); $('#topicsBtn').setAttribute('aria-expanded', on); if (on) { const r = (place.b || (next && next.at && next.at.t.b) || topics[0]).t; if (r && r.row) reveal(r.row, true); } }
/* scroll the list, and only the list */
function reveal(row, middle) { const l = $('#indexList'), a = l.getBoundingClientRect(), r = row.getBoundingClientRect(); if (middle) l.scrollTop += r.top - a.top - a.height / 2 + r.height / 2; else if (r.top < a.top) l.scrollTop += r.top - a.top - 4; else if (r.bottom > a.bottom) l.scrollTop += r.bottom - a.bottom + 4; }

/* ============================================================== what is next */
let inset = 0;                                             /* how far the drawing runs under the bar at the top */
let nowBox = { r: null, h: 260 }, solvedNow = null;
const DAYNAME = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday' };
function fillNow() {
  const box = $('#cityNow'); box.textContent = ''; const d = today;
  if (solvedNow) { const s = el('p', 'cn-solved'); s.append(el('i', 'floor solved'), el('b', null, cleanTitle(solvedNow.title) + ' is in place.')); const note = [solvedNow.total ? 'All ' + solvedNow.total + ' tests passed.' : '', solvedNow.due ? 'Solve it again from memory on ' + shortDate(solvedNow.due) + '.' : ''].filter(Boolean).join(' '); box.append(s); if (note) box.append(el('p', 'cn-note', note)); }
  if (next) {
    const p = next.p, t = next.at && next.at.t; box.append(el('p', 'cn-where', next.mixed ? 'Next: ' + (p.label || 'mixed practice') : 'Next in ' + (t ? t.title : p.label || '')));
    const h = el('h1'); h.id = 'cityNext'; h.append(problemLink(p.id, 'cn-title', cleanTitle(p.title))); box.append(h);
    const m = el('p', 'cn-meta'); if (p.company) m.append(companyLabel(p.company)); if (p.difficulty) m.append(el('span', 'lvl ' + p.difficulty, pretty(p.difficulty))); if (p.week) m.append(el('span', null, 'Week ' + p.week + (DAYNAME[p.day] ? ', ' + DAYNAME[p.day] : ''))); box.append(m);
    const a = el('div', 'cn-acts'); a.append(problemLink(p.id, 'btn primary big', p.tried ? 'Continue' : 'Solve it')); if (solvedNow) { const r = el('button', 'btn ghost', 'Back to your results'); r.onclick = () => { solvedNow = null; View.leave(); }; a.append(r); } else if (t) { const o = el('button', 'btn ghost', next.mixed ? 'Or go on with ' + t.title : 'Open the building'); o.onclick = () => Path.show(t.id); a.append(o); } box.append(a);
  } else { const h = el('h1', null, 'The whole plan is solved'); h.id = 'cityNext'; box.append(h, el('p', 'cn-meta', 'What is left is keeping it: the problems that come back.')); }
  const due = ((d.reviews && d.reviews.due) || []).length, more = el('div', 'cn-more'), b = (txt, fn, cls) => { const x = el('button', 'cn-b' + (cls ? ' ' + cls : ''), txt); x.onclick = fn; more.append(x); };
  if (due) b(plural(due, 'problem') + ' due again', () => Today.open('due'), 'due'); b('Today', () => Today.open(), 'today'); box.append(more);
  if (d.solved) more.append(el('span', 'cn-facts', d.solved.toLocaleString() + ' solved' + (d.streak > 1 ? ', ' + d.streak + ' days in a row' : ''))); boxes();
}
function boxes() {
  if (!host || !host.getClientRects().length) return; const o = host.getBoundingClientRect(), r = $('#cityNow').getBoundingClientRect(); nowBox = { r: r.width ? [r.left - o.left, r.top - o.top, r.right - o.left, r.bottom - o.top] : null, h: r.height };
  const x = (small ? $('#cityTools') : $('#cityIndex')).getBoundingClientRect(); indexBox = x.width ? [x.left - o.left, x.top - o.top, x.right - o.left, x.bottom - o.top] : null; const q = $('#cityTools').getBoundingClientRect(); toolBox = q.width ? [q.left - o.left, q.top - o.top, q.right - o.left, q.bottom - o.top] : null; if (scene && rested && place.name === 'home') overlay();
}

/* ============================================================= an open building */
let rowEls = [], rowsAt = { px: 40, cx: 0, cy: 0 };
function layout(b) {
  const n = b.n; host.style.setProperty('--tall', small ? $('#cityTopic .ct-head').offsetHeight + 34 + n * 46 + 'px' : '0px'); if (small) { sizes(); if (scene) scene.size(W * Math.min(devicePixelRatio || 1, 2), HH * Math.min(devicePixelRatio || 1, 2), ratio); }
  const head = small ? $('#cityTopic .ct-head').offsetHeight + 34 : inset + 34, foot = small ? 16 : 56, rh = Math.min(small ? 52 : 54, (HH - head - foot) / n), px = W < 600 ? 17.5 : small ? 36 : clamp(W / 30, 32, 52);
  const x = W < 600 ? 126 : small ? W * .4 : W * .585; rowsAt = { px, cy: head + (HH - head - foot) / 2, cx: W < 600 ? 64 : small ? W * .2 : W * .425, rh, x, top: head, w: Math.min(620, W - x - (small ? 12 : W >= 1200 ? 78 : 70)) }; if (scene) place.gap = Math.max(.05, rh / (px * Math.cos(.3)) - H);
  host.classList.toggle('tight', !!scene && rh < 44);
}
function openRows(b) {
  const ol = $('#cityRows'), svg = $('#cityWires'); ol.textContent = ''; svg.textContent = ''; rowEls = []; if (!b) return; const nx = next && next.at && !next.mixed && next.at.t === b.t ? next.at.i : -1, first = b.t.p.findIndex(p => !done(p)), at = nx >= 0 ? nx : first;
  b.t.p.map((p, i) => ({ p, i })).reverse().forEach(({ p, i }) => {
    const li = el('li'), a = problemLink(p.id, 'cr' + (done(p) ? ' solved' : p.status ? ' ' + p.status : '') + (i === at ? ' next' : '') + (dueSet.has(p.id) ? ' due' : '')), say = dueSet.has(p.id) ? 'due again' : done(p) ? 'solved' : i === at ? 'next' : p.status === 'attempted' ? 'tried' : p.status ? pretty(p.status) : '';
    const mid = el('span', 'cr-m'); mid.append(el('b', null, cleanTitle(p.title)), el('span', 'cr-k', (p.level === 'core' ? '' : p.level === 'stretch' ? 'Stretch: ' : 'Practice: ') + (p.teaches || ''))); const side = el('span', 'cr-s'); if (p.company) side.append(companyLabel(p.company)); const low = el('span', 'cr-l'); low.append(el('span', 'lvl ' + p.difficulty, pretty(p.difficulty))); if (say) low.append(el('span', 'cr-state', say)); side.append(low); a.append(mid, side);
    a.onpointerenter = e => { if (e.pointerType !== 'touch') look(i); }; a.onfocus = () => { if (a.matches(':focus-visible')) look(i); }; const go = a.onclick; a.onclick = e => { if (matchMedia('(hover:none)').matches && !(picked === i && host.classList.contains('why'))) { e.preventDefault(); look(i, true); return; } go(e); };
    li.append(a); ol.append(li); const w = document.createElementNS('http://www.w3.org/2000/svg', 'path'); w.setAttribute('class', (done(p) ? 'done' : '') + (i === at ? ' next' : '')); svg.append(w); if (scene) { a.style.width = rowsAt.w + 'px'; a.style.height = Math.min(rowsAt.rh - 3, 52) + 'px'; } rowEls.push({ e: a, w, i, f: b.floors && b.floors[i] });
  });
  picked = -1; look(at >= 0 ? at : 0);
}
let picked = -1;
/* say why this problem is here, and slide its floor out */
function look(i, tapped) {
  const b = place.b; if (!b || place.name !== 'topic') return; if (tapped) host.classList.add('why'); if (picked === i) return; picked = i; place.f = b.floors ? b.floors[i] : null; Path.why(b.t, i); rowEls.forEach(r => r.e.classList.toggle('on', r.i === i)); if (scene) { for (const f of b.floors) f.slide.to(f.i === i ? 1.5 : 0); wake(); }
}
/* a technique shows the floors that teach it */
function teach(name) { if (!place.b || place.name !== 'topic') return; rowEls.forEach(r => r.e.classList.toggle('taught', !!name && place.b.t.p[r.i].teaches === name)); if (scene) { for (const f of place.b.floors) f.slide.to(name ? (place.b.t.p[f.i].teaches === name ? 1.5 : 0) : f.i === picked ? 1.5 : 0); wake(); } }
function placeRows() {
  const b = place.b || (rowEls[0].f && rowEls[0].f.b); if (!b || !scene) return; const open = place.gap ? smooth((b.spread.x / place.gap - .3) / .6) : 0, there = 1 - clamp((Math.abs(cam.ld.x - cam.ld.g) + Math.abs(cam.x.x - cam.x.g) * .06 + Math.abs(cam.z.x - cam.z.g) * .06 - .08) / .3, 0, 1), vis = place.name === 'topic' ? Math.min(open, there) : 0, r = [Math.cos(cam.az.x), -Math.sin(cam.az.x)];
  rowEls.forEach((o, k) => {
    const f = o.f; let m = -9; for (const p of f.parts) { const cs = Math.cos(p.r), sn = Math.sin(p.r); m = Math.max(m, p.x * r[0] + p.z * r[1] + (p.s ? p.w / 2 : (Math.abs(cs * r[0] - sn * r[1]) * p.w + Math.abs(sn * r[0] + cs * r[1]) * p.d) / 2)); }
    const [fx, fy] = project(b.x + r[0] * m, floorY(f) + H * .85, b.z + r[1] * m + f.slide.x), y = rowsAt.top + (k + .5) * rowsAt.rh, yy = lerp(fy, y, open);
    o.e.style.transform = 'translate(' + rowsAt.x.toFixed(1) + 'px,' + (yy - o.e.offsetHeight / 2).toFixed(1) + 'px)'; o.e.style.opacity = vis; o.w.style.opacity = small && fx + 5 > rowsAt.x - 16 ? 0 : vis; o.w.setAttribute('d', 'M' + (fx + 5).toFixed(1) + ' ' + fy.toFixed(1) + 'L' + (rowsAt.x - (small ? 10 : 30)).toFixed(1) + ' ' + yy.toFixed(1) + 'H' + (rowsAt.x - 1).toFixed(1));
  });
}

/* ================================================================ going places */
let ticket = 0;
function mode(n) { for (const k of ['home', 'topic', 'land']) host.classList.toggle('at-' + k, k === n); host.classList.remove('why', 'about'); host.scrollTop = 0; if (makeIndex.groups) showIndex(); $('#cityNow').inert = n === 'topic'; $('#cityTopic').inert = n !== 'topic'; if (n !== 'home') names.forEach(l => { l.on = false; l.el.classList.remove('on'); }); }
function settle(jump) { if (!scene) return; pose(); if (jump) snap(); aim(jump); wake(); }
/* show the whole city, as it was left */
async function home() {
  const my = ++ticket; await ready(); if (my !== ticket || (View.current() !== 'today' && View.current() !== 'path')) return; if (crane && crane.landing) return; const was = place.b, from = place.name; place.name = 'home'; place.b = null; place.f = null; place.gap = 0; mode('home'); fillNow(); fillNames(); fillIndex(); settle(from === 'strip'); if (scene) moveCrane(from === 'strip');
  if (was && from === 'topic' && document.activeElement && host.contains(document.activeElement)) was.t.label.el.focus({ preventScroll: true });
  if (scene) until(() => KEYS.every(k => cam[k].rests), 2500).then(() => { if (my === ticket) openRows(null); }); if (!scene) openRows(null);
}
async function topic(id) {
  const my = ++ticket; await ready(); if (my !== ticket || View.current() !== 'path') return; const t = byId[id]; if (!t) return home(); solvedNow = null; const same = place.name === 'topic' && place.b === t.b, from = place.name; place.name = 'topic'; place.b = t.b; place.f = null; point(null); mode('topic'); Path.fill(t, { needs: t.up.map(u => byId[u]), unlocks: unlocks(t), prev: topics[t.i - 1], next: topics[t.i + 1], of: topics.length, solved: count(t) }); fillIndex(); if (t.row) reveal(t.row); layout(t.b); openRows(t.b);
  if (!same) { settle(from === 'strip'); const h = $('#cityTopicTitle'); if (h) h.focus({ preventScroll: true }); } else if (scene) { pose(); wake(); }
}
let first = true;
async function ready() {
  host = $('#todayView'); if (first) { $('#cityWait').hidden = false; }
  try { await load(); } catch (e) { $('#cityWait').hidden = false; $('#cityWait').textContent = 'Could not load the city: ' + e.message; throw e; }
  if (!first) return; first = false; $('#cityWait').hidden = true; sizes(); wire();
  const light = document.documentElement.classList.contains('is-light'); sky.t = sky.to = light ? 0 : 1;
  try { if (dead) throw new Error('lost'); build(); } catch (e) { if (!dead) console.info('The city is drawn flat: ' + e.message); scene = null; }
  if (scene) { paints(sky.t); painted = sky.t; flipWords(); shades(); } else flatMode(); makeNames(); makeIndex(); fillNow(); fillNames(); fillIndex(); if (!scene) return; asleep = false; size(); place.name = 'home'; const f = siteFloor(); if (f) crane.stand(f.b, f, true); pose(); snap(); if (View.current() !== 'today' && View.current() !== 'path') { sync(View.current(), ''); return; } aim(true); scene.actorsOn = false;
  if (!still() && Motion.once('city')) { const e = cam.el.g, a = cam.az.g; cam.el.set(1.42).to(e); cam.az.set(.06).to(a); cam.ld.set(cam.ld.g + .16).to(cam.ld.g - .16); } wake();
}
/* new numbers from the server: anything solved meanwhile turns coral where it stands */
async function refresh() {
  await load(true); if (!host || first) return; if (scene) { shades(); buildings.forEach(b => { b.dirty = true; }); ground = true; pose(); }
  if (place.name === 'home') { fillNow(); fillNames(); if (scene) moveCrane(); } else fillNames(); fillIndex(); if (place.name === 'topic') topic(place.b.t.id); wake();
}

/* ------------------------------------------------- in and out of a problem */
const cover = on => { const c = $('#cityCover'); c.classList.toggle('on', on); };
const visible = () => !!scene && !asleep && (View.current() === 'today' || View.current() === 'path');
/* fly down onto the problem's own floor until it fills the screen, then the page is that floor */
async function enter(id, go) {
  const at = where[id]; if (!visible() || !at || still() || document.hidden) { go(); return false; }
  const my = ++ticket, b = at.t.b; point(null); place.name = 'dive'; place.b = b; place.f = b.floors[at.i]; if (!place.gap) layout(b); mode('dive'); host.classList.add('diving'); for (const k of KEYS) cam[k].w = 10.5; pose(); aim();
  await until(() => my !== ticket || (cam.el.x > 1.44 && Math.abs(cam.ld.x - cam.ld.g) < .22), 820); for (const k of KEYS) cam[k].w = 6; host.classList.remove('diving'); if (my !== ticket) return false; cover(true); go(); requestAnimationFrame(() => requestAnimationFrame(() => cover(false))); return true;
}
function leave(go) { go(); }
/* called by views.js whenever the page changes: the drawing goes where it is needed, or to sleep */
function sync(now, was) {
  const st = $('#cityStage'); if (now === 'solve') { point(null); if (first) { setTimeout(() => { if (first && View.current() === 'solve') ready().catch(() => {}); }, 900); return; } return strip(); }
  document.documentElement.style.setProperty('--strip', '0px'); const s = $('#strip'); if (s) s.hidden = true;
  if (now !== 'today' && now !== 'path') { asleep = true; return; }
  if (st.parentNode !== $('#todayView')) $('#todayView').prepend(st); if (first) return; asleep = false; last = 0; size(); wake(); boxes();
  if (was === 'solve' && scene) { cover(true); if (!crane.landing) { const at = state.current && where[state.current.id]; place.name = 'strip'; if (at && !still()) { place.b = at.t.b; place.f = at.t.b.floors[at.i]; layout(place.b); place.name = 'dive'; pose(); snap(); aim(true); } } requestAnimationFrame(() => requestAnimationFrame(() => cover(false))); }
}
function strip() {
  const at = state.current && where[state.current.id], ws = $('#workspace'), on = false && scene && at && innerWidth > 1180 && !(state.mock && state.mock.active) && !document.documentElement.classList.contains('focus'); let s = $('#strip');
  if (!on) { asleep = true; document.documentElement.style.setProperty('--strip', '0px'); if (s) s.hidden = true; return; }
  if (!s) { s = el('button'); s.id = 'strip'; s.onclick = () => { const w = state.current && where[state.current.id]; if (w) Path.show(w.t.id); }; ws.prepend(s); }
  s.hidden = false; s.title = 'Open ' + at.t.title + ' in the city'; s.setAttribute('aria-label', s.title); document.documentElement.style.setProperty('--strip', '92px'); s.append($('#cityStage')); asleep = false; last = 0; size();
  const b = at.t.b, px = 13.2; place.name = 'strip'; place.b = b; place.f = b.floors[at.i]; place.k = done(b.t.p[at.i]) ? 1 : 0; place.f.again = false; rowsAt = Object.assign({}, rowsAt, { px, cx: W / 2, cy: HH / 2 }); place.gap = Math.max(.2, (HH - 90) / b.n / (px * Math.cos(.2)) - H); pose(); snap(); aim(true); wake();
}
/* tests passed: the floor comes down that far */
function progress(passed, total) { if (!scene || place.name !== 'strip' || !total) return; place.k = clamp(passed / total, 0, 1); place.f.again = true; pose(); wake(); }

/* --------------------------------------------------------- an accepted submit */
/* true: the city takes it from here. false: show the results as usual. */
const told = new WeakSet();
function accepted(got) {
  if (got && got.out) { if (told.has(got.out)) return false; told.add(got.out); }                             /* one submit, one payoff */
  const id = got && got.id, out = (got && got.out) || {}, at = where[id]; if (!at || first || (state.mock && state.mock.active)) { if (loaded) load(true).catch(() => {}); return false; }
  const p = at.t.p[at.i], again = done(p); p.status = 'solved'; dueSet.delete(id); const news = load(true).catch(() => {});
  solvedNow = { id, title: p.title, total: out.total, due: out.review && out.review.due }; const shown = solvedNow;
  if (scene && place.name === 'strip') { place.k = 1; pose(); wake(); }
  pause(600).then(async () => { await news; at.t.p[at.i].status = 'solved'; at.t.solved = count(at.t); if (solvedNow !== shown || View.current() !== 'solve' || !state.current || state.current.id !== id) return; payoff(at, again); }); return true;
}
async function payoff(at, again) {
  const b = at.t.b; if (!scene || still()) { Today.show(); return; }
  const my = ++ticket, f = b.floors[at.i], site = crane.b === b; crane.landing = f; crane.busy = null; if (crane.parked) crane.parked = null; if (crane.load) crane.drop(); f.pending = true;
  place.name = 'land'; place.b = b; place.f = f; place.gap = 0; View.open('today'); pushUrl(); mode('land'); fillNow(); fillNames(); fillIndex(); pose(); snap(); f.paint.set(0);
  if (site) { crane.ang.set(crane.A0); crane.reach.set(crane.R0); crane.up.set(1); crane.grab(f); crane.hook.set(crane.restHook() + 1.5); crane.hang(true); } else { f.lift.set(4.2); crane.up.set(0); }
  aim(true); cam.ld.set(cam.ld.g + .12).to(cam.ld.g - .12); wake(); const land = () => { f.held = false; f.pending = false; f.lift.set(0); f.fall = null; f.paint.set(.35).to(1); hit(b, f); shades(); };
  const skipped = () => my !== ticket; await pause(420); if (skipped()) return finish(f);
  if (site) { const k = b.floors.filter(g => done(b.t.p[g.i]) && !g.pending).length, floor = BASE + k * H + crane.sling; crane.hook.to(floor + .55); await until(() => skipped() || crane.hook.x < floor + .62, 1600); if (skipped()) return finish(f); f.pos.set(b.floors.filter(g => done(b.t.p[g.i]) && !g.pending && g.i < f.i).length); }
  const from = site ? floorY(f) : 0; if (site) { crane.drop(); f.held = false; f.pos.set(b.floors.filter(g => done(b.t.p[g.i]) && !g.pending).length); f.lift.set(Math.max(.02, from - floorY(f) + f.lift.x)); }
  let v = 0; await new Promise(ok => { f.fall = dt => { v -= 46 * dt; f.lift.x += v * dt; if (f.lift.x <= 0) { land(); ok(); } }; wake(); setTimeout(ok, 1500); }); if (f.pending) land(); pose();
  if (site) { crane.hook.to(crane.hook.x + 1.6); crane.dirty = true; } const nf = siteFloor(); await pause(620); if (skipped()) return finish(f); if (nf && nf.b === b && site) { fetchFloor(nf); await pause(2700); } else await pause(900); finish(f); if (my === ticket && place.name === 'land') home();
}
function finish(f) { if (crane.b && !crane.moving && siteFloor()) crane.up.to(1); f.pending = false; f.held = false; f.fall = null; f.lift.set(0); crane.landing = null; if (crane.load === f) crane.load = null; pose(); wake(); }
/* weight: the floor gives, the ground shakes, and light runs down everything it stands on */
function hit(b, f) {
  f.squash.x = .5; shake.t = 0; shake.a = .16; const mine = b.floors.filter(g => done(b.t.p[g.i])), top = f.pos.x; for (const g of mine) if (g.pos.x < top) g.squash.x = .8;
  for (const g of mine) waves.push({ t: clock + Math.max(0, top - g.pos.x) * .055, d: .42, f: t => { g.flash = t >= 1 ? 0 : Math.sin(Math.PI * Math.sqrt(t)) * (g === f ? .35 : .75); b.dirty = true; } });
}

/* ========================================================================= hands */
function ray(x, y) { return scene.ray(x / W, y / HH); }
function pick(x, y) {
  const { o, d } = ray(x, y); let best = null, bt = 1e9; const test = (lo, hi) => { let a = 0, c = 1e9; for (let i = 0; i < 3; i++) { let p = (lo[i] - o[i]) / d[i], q = (hi[i] - o[i]) / d[i]; if (p > q) [p, q] = [q, p]; a = Math.max(a, p); c = Math.min(c, q); } return a <= c ? a : 1e9; };
  if (place.name === 'topic') { const b = place.b; for (const f of b.floors) { const y0 = floorY(f), t = test([b.x - 2.6, y0, b.z - 2.6], [b.x + 2.6, y0 + H, b.z + 2.6]); if (t < bt) { bt = t; best = { b, f }; } } return best; }
  for (const b of buildings) { const t = test([b.x - 2.9, b.y, b.z - 2.9], [b.x + 2.9, topOf(b), b.z + 2.9]); if (t < bt) { bt = t; best = { b }; } } return best;
}
function groundAt(x, y) { const { o, d } = ray(x, y), t = -o[1] / d[1]; return t > 0 && t < 900 ? [o[0] + d[0] * t, o[2] + d[2] * t] : null; }
const fingers = new Map(); let down = null, pinch = 0;
const local = e => { const r = $('#cityGl').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function press(e, b) {
  if (!scene || (place.name !== 'home' && place.name !== 'topic')) return; if (b && e.pointerType === 'mouse') return; if (!b) $('#cityGl').setPointerCapture(e.pointerId); fingers.set(e.pointerId, local(e)); down = { at: local(e), az: user.az, el: user.el, ux: user.x, uz: user.z, g: groundAt(...local(e)), pan: e.pointerType === 'touch' || e.shiftKey || e.button === 2 || e.button === 1, moved: false };
  if (fingers.size === 2) { const [a, c] = [...fingers.values()]; pinch = Math.hypot(a[0] - c[0], a[1] - c[1]); down.moved = true; }
}
function zoom(k, x, y) {
  if (place.name !== 'home') return; if (x == null) { const r = free(); x = (r[0] + r[2]) / 2; y = (r[1] + r[3]) / 2; } const min = small ? .25 : .8, z = clamp(user.zoom * k, min, 4.2); if (z === user.zoom) return; if (small && !user.seen) { user.x = cam.x.g - fitted.x; user.z = cam.z.g - fitted.z; user.seen = true; }
  const g = groundAt(x, y), f = 1 - user.zoom / z; if (g && z > user.zoom) { user.x += (g[0] - cam.x.g) * f; user.z += (g[1] - cam.z.g) * f; } else if (z < user.zoom && !small) { const r = clamp((z - 1) / Math.max(.01, user.zoom - 1), 0, 1); user.x *= r; user.z *= r; } user.zoom = z; keepIn(); aim(); near();
}
function keepIn() { const a = fitted; user.x = clamp(user.x, map.x0 - a.x, map.x1 - a.x); user.z = clamp(user.z, map.z0 - a.z, map.z1 - a.z); }
function wire() {
  const cv = $('#cityGl'); cv.addEventListener('pointerdown', e => press(e)); cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('pointermove', e => {
    if (!scene) return; const p = local(e);
    if (fingers.has(e.pointerId)) {
      fingers.set(e.pointerId, p); if (fingers.size === 2 && place.name === 'home') { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; return; } if (!down || fingers.size > 1) return;
      const dx = p[0] - down.at[0], dy = p[1] - down.at[1]; if (!down.moved && Math.hypot(dx, dy) > 6) { down.moved = true; cv.classList.add('drag'); point(null); if (small && !user.seen) { user.x = cam.x.g - fitted.x; user.z = cam.z.g - fitted.z; user.seen = true; down.ux = user.x; down.uz = user.z; } } if (!down.moved || place.name !== 'home') return;
      if (down.pan) { const u = 2 * TAN * Math.exp(cam.ld.x) / HH, a = cam.az.x, wx = -dx * u, wy = -dy * u / Math.sin(cam.el.x); user.x = down.ux + wx * Math.cos(a) + wy * Math.sin(a); user.z = down.uz - wx * Math.sin(a) + wy * Math.cos(a); keepIn(); aim(); near(); }
      else { user.az = clamp(down.az - dx * .0042, -.1, 1.15); user.el = clamp(down.el + dy * .003, .5, 1.25); aim(); } for (const k of ['az', 'el', 'x', 'z']) { cam[k].y = lerp(cam[k].y, cam[k].g, .55); } return;
    }
    if (e.pointerType === 'touch') return; const h = pick(...p); cv.classList.toggle('hit', !!h); if (place.name === 'home') point(h ? h.b : null); else if (place.name === 'topic' && h) look(h.f.i);
  });
  const lift = e => { if (!fingers.has(e.pointerId)) return; fingers.delete(e.pointerId); cv.classList.remove('drag'); if (e.type === 'pointerup' && down && !down.moved && !fingers.size && scene) { const h = pick(...local(e)); if (place.name === 'home') { if (h) Path.show(h.b.t.id); } else if (place.name === 'topic' && h) { if (e.pointerType === 'touch') look(h.f.i, true); else openProblem(h.b.t.p[h.f.i].id); } } if (!fingers.size) down = null; };
  cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift); cv.addEventListener('pointerleave', () => { if (!down) point(null); });
  host.addEventListener('wheel', e => { if (!scene || place.name !== 'home' || !e.target.closest('#cityGl,#cityNames')) return; e.preventDefault(); zoom(Math.exp(-clamp(e.deltaY, -140, 140) * .0017), ...local(e)); }, { passive: false });
  for (const ev of ['pointermove', 'keydown', 'pointerdown']) addEventListener(ev, () => { seenAt = performance.now(); }, { passive: true });
  $('#zoomIn').onclick = () => zoom(1.45); $('#zoomOut').onclick = () => zoom(1 / 1.45); $('#wholeBtn').onclick = () => { if (place.name === 'topic') Today.show(); whole(); }; $('#topicsBtn').onclick = () => sheet(!$('#cityIndex').classList.contains('open')); $('#indexClose').onclick = () => sheet(false); $('#todayVeil').onclick = () => Today.shut();
  host.addEventListener('pointerdown', e => { if (host.classList.contains('why') && !e.target.closest('#cityWhy,.cr')) host.classList.remove('why'); if (host.classList.contains('about') && !e.target.closest('.ct-rest,.ct-about')) host.classList.remove('about'); });
  const later = () => { clearTimeout(wire.t); wire.t = setTimeout(resize, 60); }; addEventListener('resize', later);
  /* the drawing changes homes, and the bar above it changes height with the page: measure again whenever what was measured is no longer true */
  const watch = new ResizeObserver(() => { const st = $('#cityStage'); if (!scene || asleep || !st.clientWidth) return; if (st.clientWidth !== W || st.clientHeight !== HH || (underBar() !== inset)) later(); }); watch.observe($('#cityStage')); watch.observe($('#top')); addEventListener('keydown', keys, true);
  new MutationObserver(() => { const to = document.documentElement.classList.contains('is-light') ? 0 : 1; if (to !== sky.to) { sky.to = to; if (!scene || asleep || document.hidden || still()) { sky.t = to; release(); } else hold(); if (scene) wake(); } if (!scene) host.classList.toggle('night', !!to); }).observe(document.documentElement, { attributeFilter: ['class'] });
  /* another colour set: painted at once, so the change can open out over the city as over any page */
  addEventListener('paint', () => { tones(); if (!holding) keep(); painted = -1; if (Path.redraw) Path.redraw(); if (!scene || asleep) return; cancelAnimationFrame(raf); last = performance.now(); frame(last); wake(); });
}
const underBar = () => View.current() !== 'solve' && parseFloat(getComputedStyle(host).getPropertyValue('--under')) ? $('#top').offsetHeight : 0;
function sizes() { inset = underBar(); const st = $('#cityStage'); W = Math.max(1, st.clientWidth); HH = Math.max(1, st.clientHeight); small = innerWidth <= 900; }
function size() { sizes(); if (!scene) return; const dpr = Math.min(devicePixelRatio || 1, 2); if (W < 200 && place.name !== 'home') ; scene.size(W * dpr, HH * dpr, ratio); measure(); boxes(); }
function resize() { if (first) return; const now = View.current(); if (now === 'solve') return strip(); if (asleep && scene) return; size(); if (!scene) { sizes(); return; } if (place.name === 'topic') { layout(place.b); const i = picked; openRows(place.b); if (i >= 0) look(i); pose(); } aim(); wake(); }

/* ----------------------------------------------------------------- the keyboard */
/* Type a name to go there. The site's one-letter keys still work: one of them on
   its own waits a moment to see whether it is the start of a word. */
const HELD = 'hpbsftz'; let typed = '', typeT = 0, heldT = 0, found = null;
const bare = s => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9 ]/g, ' ');
function search(q) { const s = bare(q).trim(); if (!s) return null; const hit = f => topics.find(t => f(bare(t.title).split(/\s+/).join(' '), String(t.n))); return hit((t, n) => n === s) || hit(t => t.startsWith(s)) || hit(t => (' ' + t).includes(' ' + s)) || hit(t => t.includes(s)) || hit(t => { const w = t.split(' ').map(x => x[0]).join(''); return w.startsWith(s.replace(/ /g, '')); }); }
function sayFind() { const f = $('#cityFind'); f.hidden = !typed; f.textContent = ''; if (!typed) return; f.append(el('b', null, typed), el('span', null, found ? found.title : 'No topic by that name')); if (found) f.append(el('kbd', null, 'Enter')); }
function clearFind() { typed = ''; found = null; clearTimeout(typeT); clearTimeout(heldT); sayFind(); }
function type(ch) { typed = ch === 'Backspace' ? typed.slice(0, -1) : typed + ch; const t = search(typed); found = t || null; sayFind(); clearTimeout(typeT); typeT = setTimeout(clearFind, 6000); if (t && place.name === 'home') { point(t.b); if (scene) fly(t.b); } }
function pass(k) { const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }); e.fromCity = true; document.body.dispatchEvent(e); }
function keys(e) {
  if (e.fromCity) return; const v = View.current(); if (v !== 'today' && v !== 'path') return; if (e.ctrlKey || e.metaKey || e.altKey || !$('#modal').hidden || e.target.matches('input,textarea,select,[contenteditable]')) return; if (typeof drawerOpen === 'function' && drawerOpen()) return; const eat = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (e.key === 'Escape') { if (typed) { eat(); clearFind(); return; } if (panelOpen()) { eat(); Today.shut(); return; } if ($('#cityIndex').classList.contains('open')) { eat(); sheet(false); return; } if (host.classList.contains('why')) { eat(); host.classList.remove('why'); return; } if (place.name === 'topic') { eat(); Today.show(); return; } if (place.name === 'land') { eat(); ticket++; crane.landing = null; home(); return; } if (host.classList.contains('near')) { eat(); whole(); } return; }
  if (panelOpen() || e.target.closest('#timerPanel')) return; const k = e.key, way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[k];
  if (way) { eat(); if (place.name === 'topic') { if (k === 'ArrowLeft' || k === 'ArrowRight') { const t = topics[place.b.t.i + way]; if (t) Path.show(t.id); } else { const at = rowEls.findIndex(r => r.e === document.activeElement), i = at < 0 ? rowEls.findIndex(r => r.i === picked) : at - way, r = rowEls[clamp(i, 0, rowEls.length - 1)]; if (r) { r.e.focus({ preventScroll: !!scene }); look(r.i); } } return; } const cur = hot ? hot.t.i : next && next.at ? next.at.t.i - way : -1, t = topics[clamp(cur + way, 0, topics.length - 1)]; if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); point(t.b); bring(t.b); clearFind(); found = t; return; }
  if (k === 'Enter') { if (e.target.closest('button,a') && !typed) return; const t = found || (hot && hot.t); if (t) { eat(); clearFind(); Path.show(t.id); } return; }
  if (k === '+' || k === '=') { eat(); zoom(1.45); return; } if (k === '-') { eat(); zoom(1 / 1.45); return; } if (k === '0' && !typed) { eat(); whole(); return; }
  if (k === 'Backspace' && typed) { eat(); type(k); return; } if (k === ' ' && typed) { eat(); type(k); return; } if (!/^[a-zA-Z0-9]$/.test(k)) return; eat(); const c = k.toLowerCase();
  if (heldT) { clearTimeout(heldT); heldT = 0; type(held + c); return; } if (!typed && HELD.includes(c)) { held = c; heldT = setTimeout(() => { heldT = 0; pass(c); }, 430); return; } type(c);
}
let held = '';
document.addEventListener('DOMContentLoaded', () => { if (typeof Help !== 'undefined') Help.GROUPS.splice(1, 0, ['City', 'today', [['← →', 'Along the road, topic by topic'], ['Enter', 'Open the building'], ['a to z', 'Type a name to find a topic'], ['↑ ↓', 'Floor by floor, in an open building'], ['+ -', 'Closer and further'], ['0', 'The whole city']]]); });
const panelOpen = () => !$('#todayPanel').hidden;

/* ================================================================= without WebGL */
function flatMode() {
  host.classList.add('flat'); host.classList.toggle('night', !document.documentElement.classList.contains('is-light')); const box = $('#cityTiles'); box.textContent = ''; let ph = null, grid;
  topics.forEach(t => { if (t.phase !== ph) { ph = t.phase; box.append(el('h2', null, (phases[ph] || {}).title || '')); grid = el('div', 'tiles'); box.append(grid); } const s = count(t), b = el('button', 'tile' + (s === t.p.length ? ' done' : '') + (next && next.at && next.at.t === t ? ' next' : '')), bar = el('i', 'nm-bar'), f = el('i'); f.style.width = 100 * s / t.p.length + '%'; bar.append(f); b.append(Sign.small(t.id), el('span', 'tile-t', t.title), bar, el('span', 'tile-c', s + ' of ' + t.p.length + ' solved')); b.onclick = () => Path.show(t.id); grid.append(b); });
  buildings.length || topics.forEach(t => { t.b = t.b || { t, n: t.p.length, x: 0, y: 0, z: 0, floors: null }; }); if (place.name === 'home') mode('home');
}

const api_ = { load, refresh, home, topic, enter, leave, sync, accepted, progress, whole, fly, look, teach, boxes, sheet, point, resize, busy: false,
  get live() { return visible(); }, get place() { return place; }, get scene() { return scene; }, get topics() { return topics; }, get today() { return today; }, get next() { return next; }, get phases() { return phases; }, get frames() { return frames; }, get ratio() { return ratio; }, get crane() { return crane; }, get sky() { return sky; }, cam, user, project, buildings, where: id => where[id], isDue: id => dueSet.has(id) };
return api_;
})();
