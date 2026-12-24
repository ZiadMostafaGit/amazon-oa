/* wall.js: the Machines page. The 28 topics as a wall of small moving machines:
 * ink on paper while a topic is untouched, solid colour as far as it is solved.
 *
 *   home    the wall, with the next problem in it
 *   topic   one machine opened up, to move by hand, with its problems beside it
 *   solve   the wall gives way to the solving screen
 *   win     an accepted submit drives the colour up
 *
 * machines.js draws, city.js knows the problems and your progress. While you come
 * from here, <html> carries the class look-machines and the solving screen dresses
 * to match (solve-machines.css). Borrows $, el, state, View, openProblem at call time. */
'use strict';

const Wall = (() => {
const { C, PAPER, SCHEME, COLOUR, pen, M, pose, SPRING } = Machines;
const lerp = (a, b, f) => a + (b - a) * f, range = n => [...Array(n).keys()];
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches, BEAT = .55;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), EASE = x => { x = clamp(x); const k = x * x * (3 - 2 * x); return 1 - Math.pow(1 - k, 3); };
let root, wall, cv, cx, nextEl, nextIn, topicEl, panel, scrub, knob, one, solveEl, side, work, winEl, back;
const q = s => root.querySelector(s);
let TOPICS = [], tiles = [], awake = false, made = null;

/* ---------- what is known ---------- */
const title = p => cleanTitle(p.title), done = p => p.status === 'solved';
const meta = p => [p.company, (p.difficulty || '').toLowerCase()].filter(Boolean).join(', ');
const got = i => TOPICS[i].p.filter(done).length, level = i => got(i) / TOPICS[i].p.length, total = () => TOPICS.reduce((n, t, i) => n + got(i), 0);
const nextUp = () => {
  const at = City.next && City.next.at; if (at && !done(at.t.p[at.i])) return { i: TOPICS.indexOf(at.t), p: at.i };
  for (let i = 0; i < TOPICS.length; i++) for (let p = 0; p < TOPICS[i].p.length; p++) if (!done(TOPICS[i].p[p])) return { i, p }; return null;
};
/* by night a machine with nothing solved is drawn in light on dark, and the solved ones shine */
const dark = Paint.dark;
const onColour = c => c === 'blue' ? C.yel : C.white;
const countText = i => got(i) + ' of ' + TOPICS[i].p.length;

function make() {
  TOPICS = City.topics.filter(t => M[t.id]);
  tiles = TOPICS.map((t, i) => ({ i, m: M[t.id], pal: SCHEME[COLOUR[i % COLOUR.length]], p: M[t.id].rest, mode: '', left: 0, delay: 0, speed: 1, dirty: true, tint: 0 }));
  tiles.forEach((t, i) => {
    const b = el('button', 'wtile'), pl = el('span', 'wplate'); pl.append(el('b', null, TOPICS[i].title), el('span')); b.append(pl); t.el = b;
    b.addEventListener('click', () => go('topic', i));
    b.addEventListener('pointerenter', e => e.pointerType !== 'touch' && start(t)); b.addEventListener('pointerleave', () => rest(t));
    b.addEventListener('focus', () => b.matches(':focus-visible') && start(t)); b.addEventListener('blur', () => rest(t));
    wall.append(b);
  });
}

/* ---------- running and resting ---------- */
function start(t) { if (RM) return; t.mode = 'loop'; t.speed = 1; t.delay = 0; wake(); }
function rest(t) { if (RM || t.mode !== 'loop' || (hero === null && nxt && t.i === nxt.i) || hero === t.i) return; t.mode = 'once'; t.left = (t.m.rest - t.p % 1 + 1) % 1 || 1; t.speed = 2.4; }
function cycle(t, secs, delay) { t.mode = 'once'; t.left = 1; t.speed = t.m.T * BEAT / secs; t.delay = delay || 0; }
function advance(t, dt) {
  if (t.delay > 0) { t.delay -= dt; return; }
  let d = dt * t.speed / (t.m.T * BEAT); if (t.mode === 'once') { if (d >= t.left) { d = t.left; t.mode = ''; if (hero === null && nxt && t.i === nxt.i) t.mode = 'loop', t.speed = 1; } t.left -= d; }
  t.p = (t.p + d) % 1; if (!t.mode && hero === null) t.p = t.m.rest; t.dirty = true;
}
const calm = () => { if (!RM) tiles.forEach(t => { if (hero === null && nxt && t.i === nxt.i) start(t); }); };

/* ---------- the wall ---------- */
let W = 0, H = 0, dpr = 1, cols = 7, wide = true, small = false, rects = [], arts = [], wallH = 0, nxt = null;
const HOVER = matchMedia('(hover: hover)').matches;
function layout() {
  W = root.clientWidth; H = root.clientHeight; cols = W >= 1000 ? 7 : W >= 560 ? 4 : 2; wide = W >= 900; small = W < 560 || !HOVER;
  const rh = cols === 7 ? Math.max(118, H / 5) : cols === 4 ? Math.max(150, H / 5) : 148, X = c => Math.round(c * W / cols), bigRows = cols === 2 ? 1 : 2, bigH = cols === 2 ? Math.max(420, Math.min(470, H * .56)) : 2 * rh;
  const r0 = cols === 7 && nxt ? clamp(Math.floor(nxt.i / 7), 0, 3) : 0, Y = r => Math.round(cols === 2 ? (r ? bigH + (r - 1) * rh : 0) : r * rh);
  const used = {}; let k = 0; rects = []; arts = [];
  const put = (i, c, r, w, h) => { rects[i] = { x0: X(c), y0: Y(r), x1: X(c + w), y1: Y(r + h) }; arts[i] = { ...rects[i] }; tiles[i].tint = (c + 2 * r) % 3; for (let a = 0; a < w; a++) for (let b = 0; b < h; b++) used[(c + a) + ',' + (r + b)] = 1; };
  if (nxt) { put(nxt.i, cols === 7 ? 3 : 0, r0, Math.min(4, cols), bigRows); const a = arts[nxt.i]; if (cols === 2) a.y1 = Math.round(a.y0 + bigH * .37); else a.x1 = X(cols === 7 ? 5 : 2); }
  const rest = TOPICS.map((_, i) => i).filter(i => !nxt || i !== nxt.i); let rows = 0;
  for (let r = 0; k < rest.length; r++) for (let c = 0; c < cols && k < rest.length; c++) { if (used[c + ',' + r]) continue; const last = k === rest.length - 1 ? cols - c : 1; put(rest[k++], c, r, last, 1); rows = Math.max(rows, r + 1); }
  wallH = Y(rows); dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(1.7e7 / (W * wallH)));
  const cw = Math.round(W * dpr), ch = Math.round(wallH * dpr); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; cv.style.width = W + 'px'; cv.style.height = wallH + 'px'; }
  wall.classList.toggle('small', small);
  tiles.forEach((t, i) => { const r = arts[i], e = t.el.style; e.left = r.x0 + 'px'; e.top = r.y0 + 'px'; e.width = r.x1 - r.x0 + 'px'; e.height = r.y1 - r.y0 + 'px'; t.dirty = true; });
  if (nxt) { const r = rects[nxt.i], a = arts[nxt.i], x = cols === 2 ? r.x0 : a.x1, y = cols === 2 ? a.y1 : r.y0; Object.assign(nextEl.style, { left: x + 'px', top: y + 'px', width: r.x1 - x + 'px', height: r.y1 - y + 'px' }); }
  const A = artTopic(); Object.assign(scrub.style, { left: 0, top: 0, width: A.w + 'px', height: A.h + 'px' }); Object.assign(panel.style, wide ? { left: A.w + 'px', top: 0, width: W - A.w + 'px', height: H + 'px' } : { left: 0, top: A.h + 'px', width: W + 'px', height: H - A.h + 'px' });
  const P = paneW(); side.style.width = P + 'px'; work.style.width = W - P + 'px';
}
const artTopic = () => wide ? { w: Math.round(W * .54), h: H } : { w: W, h: Math.round(H * .36) }, paneW = () => (wide ? Math.round(W * (parseFloat(getComputedStyle($('#workspace')).getPropertyValue('--problem')) || 38) / 100) : W);

function words() {
  tiles.forEach((t, i) => { t.el.querySelector('.wplate span').textContent = small ? got(i) + '/' + TOPICS[i].p.length : countText(i) + ' solved'; t.el.setAttribute('aria-label', TOPICS[i].title + ', ' + countText(i) + ' solved'); t.el.style.setProperty('--t', level(i) > 0 ? t.pal.t : dark() ? Paint.night.ink : C.ink); t.el.style.setProperty('--bg', level(i) > 0 ? t.pal.bg : dark() ? t.pal.paleN : t.pal.pale); t.el.classList.toggle('big-tile', !!nxt && nxt.i === i); });
  if (!nxt) { nextEl.hidden = true; return; }
  const t = TOPICS[nxt.i], p = t.p[nxt.p], pal = tiles[nxt.i].pal; nextEl.style.setProperty('--t', pal.t); nextEl.style.setProperty('--on', onColour(COLOUR[nxt.i]));
  q('.wn .k').textContent = 'Next problem, in ' + t.title; q('.wn h2').textContent = title(p); q('.wn .c').textContent = meta(p); q('.wn .s').textContent = total() + ' of ' + TOPICS.reduce((n, x) => n + x.p.length, 0) + ' solved';
}

/* ---------- drawing one tile: paper and line where unsolved, colour and solid where solved ---------- */
function drawTile(i, r, a, o) {
  const t = tiles[i], w = a.x1 - a.x0, h = a.y1 - a.y0; if (r.x1 - r.x0 < .5 || w < .5 || h < .5) return;
  const reg = [], lv = level(i); let full = false;
  if (a.x1 < r.x1) reg.push([a.x1, r.y0, r.x1 - a.x1, r.y1 - r.y0]); if (a.y1 < r.y1) reg.push([r.x0, a.y1, r.x1 - r.x0, r.y1 - a.y1]);
  if (o.sw > .001) { reg.push([a.x1 - o.sw * w, a.y0, o.sw * w, h]); full = o.sw > .999; }
  if (t.pist) t.pist.forEach((v, k) => reg.push([a.x0 + k * w / 8, a.y1 - v * h, w / 8 + .5, v * h + 2])); else if (lv > 0) { reg.push([a.x0, a.y1 - Math.round(lv * h), w, Math.round(lv * h)]); full = full || lv === 1; }
  const pad = small && !(nxt && nxt.i === i) ? 30 * (1 - o.e) : 0, s = Math.min(w, h - pad) / 100, mx = (a.x0 + a.x1) / 2, my = (a.y0 + a.y1 - pad) / 2; let S = t.m.pose ? t.m.pose(t.p) : pose(t.m, t.p);
  pen.c = cx; pen.pal = t.pal; pen.paper = C.white; pen.W = w / s; pen.H = (h - pad) / s; pen.lw = 2.6 * Math.pow(s / 1.7, .55) / s;
  pen.strip = o.m > 0 ? { m: o.m, x: (o.sx - mx) / s, y: (o.sy - my) / s, c: o.sc / s } : null;
  const ink = C.ink, white = C.white, unlit = dark();
  const pass = solid => {
    if (unlit && !solid) { C.ink = Paint.night.ink; C.white = pen.paper = Paint.night.ground; }
    pen.solid = solid; cx.fillStyle = solid ? t.pal.bg : unlit ? t.pal.paleN : t.pal.pale; cx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
    cx.save(); cx.beginPath(); cx.rect(a.x0, a.y0, w, h); cx.clip(); cx.translate(mx, my); cx.scale(s, s); t.m.draw(pen, S); cx.restore();
    const nk = o.e * (1 - o.sw); if (nk > .3) { cx.fillStyle = solid ? t.pal.t : C.ink; const n = TOPICS[i].p.length; for (let k = 1; k < n; k++) cx.fillRect(a.x1 - (wide ? 14 : 7) * nk, Math.round(a.y1 - k * h / n) - 1.5, 14 * nk, 3); }
    if (t.word) t.word.forEach((v, k) => { if (v <= 0) return; const q = w / 8, big = wide ? '900 expanded ' : '900 extra-condensed '; cx.font = big + '100px Archivo'; const z = Math.min(H * .3, 88 * q / Math.max(...[...'Acepted'].map(c => cx.measureText(c).width))); cx.font = big + z + 'px Archivo'; cx.textAlign = 'center'; cx.fillStyle = solid ? t.pal.t : C.ink; cx.fillText('Accepted'[k], a.x0 + (k + .5) * q, a.y0 + lerp(-z * .4, h * .2 + z * .36, v)); });
    C.ink = ink; C.white = white;
  };
  cx.save(); cx.beginPath(); cx.rect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0); cx.clip();
  if (!full) pass(false);
  if (reg.length) { cx.beginPath(); reg.forEach(q => cx.rect(q[0], q[1], q[2], q[3])); cx.clip(); pass(true); }
  cx.restore();
}

/* ---------- moving through the wall: one tile grows, the grid lines push everything else off ---------- */
const STILL = { sw: 0, m: 0, e: 0 };
let view = { name: 'home', i: null }, hero = null, G = null, tw = null, chain = null, win = null, won = null;
const top_ = () => wall.scrollTop;
function target(name, i) {
  const y = top_(), V = { x0: 0, y0: y, x1: W, y1: y + H, ax0: 0, ay0: y, ax1: W, ay1: y + H }, st = { sx: 0, sy: 0, sc: 0 }, big = nxt && nxt.i === i;
  if (name === 'home') { const r = rects[i], a = arts[i]; return { ...r, ax0: a.x0, ay0: a.y0, ax1: a.x1, ay1: a.y1, sw: 0, m: 0, e: 0, code: 1, pn: big ? 1 : 0, ...st }; }
  if (name === 'topic') { const A = artTopic(); return { ...V, ax1: A.w, ay1: y + A.h, sw: 0, m: 0, e: 1, code: 1, pn: 0, ...st }; }
  if (name === 'win') return { ...V, sw: 0, m: 1, e: 1, code: 1, pn: 0, sx: 0, sy: y + H * (wide ? .53 : .4), sc: W / 8 };
  return { ...V, ax1: paneW(), sw: 1, m: 0, e: 1, code: 0, pn: 0, ...st };
}
const SPAN = { x0: [0, .84], x1: [0, .84], ax0: [0, .84], ax1: [0, .84], y0: [.13, 1], y1: [.13, 1], ay0: [.13, 1], ay1: [.13, 1], sw: [.04, .88], code: [.16, 1], pn: [0, .8], m: [0, .92], sx: [0, .92], sy: [0, .92], sc: [0, .92], e: [0, 1] };

function go(name, i, o) {
  o = o || {}; if (name === view.name && (name === 'home' || i === view.i)) return;
  if (name !== 'home' && hero !== null && hero !== i) { go('home', null, { fast: 1 }); chain = () => go(name, i, { from: null }); return; }
  chain = null; const prev = view; view = { name, i: name === 'home' ? null : i }; stopWin(); closeOne(true);
  if (hero === null) { hero = i; G = target('home', i); tiles.forEach(t => { if (t.mode === 'once' && t.i !== i) { t.mode = ''; t.p = t.m.rest; } }); }
  const t = tiles[hero];
  if (name === 'home') { nxt = nextUp(); layout(); words(); }
  if (name === 'topic') fillTopic(i);
  const on = n => n === name || n === prev.name; topicEl.classList.toggle('away', !on('topic')); solveEl.classList.toggle('away', !on('solve')); scrub.style.visibility = 'hidden';
  wall.classList.add('lock', 'gone'); wall.inert = true;
  topicEl.inert = name !== 'topic';
  back.classList.toggle('away', name !== 'topic'); back.textContent = 'All topics';
  if (name !== 'win' && t.mode !== 'loop') start(t);
  const to = target(name, hero), from = { ...G }; if (from.m < .01) ['sx', 'sy', 'sc'].forEach(k => from[k] = to[k]); if (to.m < .01) ['sx', 'sy', 'sc'].forEach(k => to[k] = from[k]);
  tw = { from, to, t0: 0, dur: RM || o.now ? 0 : o.fast ? 520 : 900, name, word: t.word };
  if (!o.quiet && (name === 'home' || name === 'topic')) address(name === 'topic' ? TOPICS[i].id : '');
  if (!tw.dur) step(1); wake();
}
function step(p) {
  for (const k in tw.to) { const s = SPAN[k] || [0, 1]; G[k] = lerp(tw.from[k], tw.to[k], EASE((p - s[0]) / (s[1] - s[0]))); }
  if (tw.word && tw.name !== 'win') tiles[hero].word = tw.word.map(v => v * (1 - EASE(p / .3)));
  follow(); if (p >= 1) { const n = tw.name; tw = null; settle(n); }
}
/* the text and the code ride on the same edges as the drawing */
function follow() {
  const y = top_(), A = artTopic(), big = nxt && nxt.i === hero;
  topicEl.style.clipPath = 'inset(' + Math.max(0, G.y0 - y) + 'px ' + Math.max(0, W - G.x1) + 'px ' + Math.max(0, y + H - G.y1) + 'px ' + Math.max(0, G.x0) + 'px)';
  panel.style.transform = 'translate(' + (wide ? G.ax1 - A.w : 0) + 'px,' + ((wide ? 0 : G.ay1 - y - A.h) + (big ? G.pn * H : 0)) + 'px)';
  const sx = G.ax1 - G.sw * (G.ax1 - G.ax0); side.style.clipPath = G.sw > .999 && G.x0 < 1 ? 'none' : 'inset(' + Math.max(0, G.y0 - y) + 'px 0 ' + (wide ? Math.max(0, y + H - G.y1) : 0) + 'px ' + Math.max(0, sx) + 'px)';
  work.style.transform = G.code > .0005 ? 'translateX(' + G.code * (W + 4 - (wide ? paneW() : 0)) + 'px)' : 'none';
  if (nxt) { const a = arts[nxt.i], vert = cols === 2, X = big ? (vert ? G.x0 : G.ax1) : mapX(vert ? a.x0 : a.x1), Y = big ? (vert ? G.ay1 : G.y0) : mapY(vert ? a.y1 : a.y0); nextEl.style.transform = 'translate(' + (X - (vert ? a.x0 : a.x1)) + 'px,' + (Y - (vert ? a.y1 : a.y0)) + 'px)'; const nb = Y + nextEl.offsetHeight - (big ? G.y1 : mapY(rects[nxt.i].y1)), nr = X + nextEl.offsetWidth - (big ? G.x1 : mapX(rects[nxt.i].x1)); nextEl.style.clipPath = nb > 0 || nr > 0 ? 'inset(0 ' + Math.max(0, nr) + 'px ' + Math.max(0, nb) + 'px 0)' : 'none'; nextIn.style.transform = big ? 'translateY(' + -101 * (1 - G.pn) + '%)' : 'none'; }
}
const along = (v, a, b, A, B) => v <= a ? v + A - a : v >= b ? v + B - b : lerp(A, B, (v - a) / (b - a));
const mapX = v => along(v, rects[hero].x0, rects[hero].x1, G.x0, G.x1), mapY = v => along(v, rects[hero].y0, rects[hero].y1, G.y0, G.y1);

function settle(name) {
  const h = hero;
  if (name === 'home') {
    hero = null; G = null; topicEl.classList.add('away'); solveEl.classList.add('away'); nextEl.style.transform = nextIn.style.transform = nextEl.style.clipPath = 'none'; wall.classList.remove('lock', 'gone'); wall.inert = false; tiles.forEach(t => { t.dirty = true; t.word = null; });
    if (chain) { const c = chain; chain = null; c(); return; }
    if (tiles[h].mode === 'loop' && !(nxt && nxt.i === h)) rest(tiles[h]); calm(); (won ? q('.wn .wbig') : tiles[h].el).focus({ preventScroll: true }); won = null;
  }
  if (name === 'topic') { solveEl.classList.add('away'); scrub.style.visibility = ''; tiles[h].dirty = true; q('.whead h1').focus({ preventScroll: true }); }
  if (name === 'solve') { tiles[h].mode = ''; const id = leaving; leaving = null; if (id) openProblem(id); }
  if (name === 'win') { solveEl.classList.add('away'); startWin(); }
}

/* the machine makes room, and the solving screen is what it made room for */
let leaving = null;
function solve(i, k) { const id = TOPICS[i].p[k].id; if (leaving) return; if (RM || document.hidden) { view = { name: 'solve', i }; if (hero === null) hero = i; G = target('solve', hero); openProblem(id); return; } leaving = id; go('solve', i); }

/* ---------- a topic ---------- */
function dressTopic(i) { const pal = tiles[i].pal; topicEl.style.setProperty('--t', pal.t); topicEl.style.setProperty('--bg', pal.bg); topicEl.style.setProperty('--on', onColour(COLOUR[i])); one.style.background = pal.bg; }
function fillTopic(i) {
  const t = TOPICS[i]; dressTopic(i);
  q('.whead h1').textContent = t.title; const wk = t.node.weeks || []; q('.whead .n').textContent = countText(i) + ' solved' + (wk.length ? ', planned for week ' + wk.join(' and ') : ''); q('.whead .h').textContent = tiles[i].m.how + (RM ? '' : ' Drag the machine to move it by hand.');
  const L = q('.wl'); L.textContent = ''; const n = nextUp();
  t.p.forEach((p, k) => {
    const li = document.createElement('li'), b = document.createElement('button'), a = document.createElement('b'), s = document.createElement('span'), is = n && n.i === i && n.p === k; a.textContent = title(p); s.textContent = meta(p); b.append(a, s);
    b.className = 'wrow' + (done(p) ? ' done' : is ? ' now' : ''); b.setAttribute('aria-label', title(p) + ', ' + meta(p) + (done(p) ? ', solved' : is ? ', next' : ''));
    b.addEventListener('click', () => is ? solve(i, k) : openOne(i, k, b, a)); li.append(b); L.append(li);
  });
  scrub.setAttribute('aria-label', t.title + ' machine, drag or use the arrow keys'); scrub.setAttribute('aria-valuemax', tiles[i].m.F.length); { const n = t.p.length, rh = clamp((panel.clientHeight - 68 - q('.whead').offsetHeight) / n, wide ? 37 : 46, 60); L.style.setProperty('--rh', rh + 'px'); L.style.setProperty('--rf', wide ? Math.min(rh * .64, W * .0186) + 'px' : '22px'); } knob.style.width = Math.max(5, 100 / tiles[i].m.F.length) + '%'; q('.wscroll').scrollTop = 0;
}
/* one problem: its row opens, the rows around it are pushed off, as the wall does */
let opened = null;
function openOne(i, k, row, name) {
  if (opened) return; const p = TOPICS[i].p[k]; q('.wone h2').textContent = title(p); q('.wone .c').textContent = meta(p) + (done(p) ? ', solved' : ''); q('.wone .st').textContent = (p.teaches ? 'The technique here: ' + p.teaches + '.' : '') + (p.why ? '\n\n' + p.why : ''); q('.wone .wbig').textContent = done(p) ? 'Open it again' : p.status ? 'Continue' : 'Solve it'; q('.wone .wbig').onclick = () => solve(i, k);
  const P = panel.getBoundingClientRect(), r = row.getBoundingClientRect(), up = r.top - P.top, dn = P.bottom - r.bottom, opt = { duration: RM ? 0 : 520, easing: 'cubic-bezier(.6,0,.1,1)', fill: 'both' }, an = [];
  one.style.visibility = 'visible'; one.scrollTop = 0; an.push(one.animate([{ clipPath: 'inset(' + Math.max(0, up) + 'px 0 ' + Math.max(0, dn) + 'px 0)' }, { clipPath: 'inset(0 0 0 0)' }], opt));
  [q('.whead'), ...root.querySelectorAll('.wl li')].forEach(e => { if (e.contains(row)) return; const above = e.getBoundingClientRect().top < r.top; an.push(e.animate([{ transform: 'none' }, { transform: 'translateY(' + (above ? -up : dn) + 'px)' }], opt)); });
  const h = q('.wone h2'), a = name.getBoundingClientRect(), b = h.getBoundingClientRect(), z = parseFloat(getComputedStyle(name).fontSize) / parseFloat(getComputedStyle(h).fontSize); h.style.transformOrigin = '0 0'; an.push(q('.wone .rest').animate([{ transform: 'translateY(' + (a.top - b.top) + 'px)' }, { transform: 'none' }], opt)); an.push(h.animate([{ transform: 'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px) scale(' + z + ')' }, { transform: 'none' }], opt));
  opened = { an, row }; q('.wscroll').inert = true; back.textContent = 'Back to ' + TOPICS[i].title; h.focus({ preventScroll: true });
}
function closeOne(now) {
  if (!opened) return; const o = opened; opened = null; q('.wscroll').inert = false; const end = () => { if (opened) return; one.style.visibility = 'hidden'; o.an.forEach(a => a.cancel()); };
  if (now) { end(); return; } back.textContent = 'All topics'; o.row.focus({ preventScroll: true }); o.an.forEach(a => a.reverse()); o.an[0].onfinish = end;
}

/* the machine under your hand */
let drag = null, resume = 0; const hold = () => { clearTimeout(resume); tiles[hero].mode = ''; }, showStep = () => { if (view.name !== 'topic' || hero === null) return; const t = tiles[hero], F = t.m.F.length, k = t.m.starts.filter(s => s / t.m.T <= t.p + 1e-6).length; knob.style.transform = 'translateX(' + t.p * (artTopic().w - knob.offsetWidth) + 'px)'; if (+scrub.getAttribute('aria-valuenow') !== k) { scrub.setAttribute('aria-valuenow', k); scrub.setAttribute('aria-valuetext', 'Step ' + k + ' of ' + F); } };
let letGo;

/* ---------- accepted: eight pistons drive the colour up and lock it one notch higher ---------- */
function startWin() {
  const { i, a, name, again } = won, t = tiles[i], b = level(i); wall.inert = true;
  q('.wwin .txt').textContent = name + (again ? ' is solved again. ' : ' is solved. ') + TOPICS[i].title + ' is at ' + countText(i).replace(/ /g, String.fromCharCode(160)) + '.'; q('.wwin .msg').style.top = H * (wide ? .69 : .52) + 'px';
  if (RM) { t.word = Array(8).fill(1); t.pist = null; t.p = t.m.rest; t.dirty = true; winEl.classList.remove('away'); winEl.classList.add('on'); q('.wwin .wbig').focus(); wake(); return; }
  t.pist = Array(8).fill(a); t.word = Array(8).fill(0); win = { t0: performance.now(), a, b }; t.p = 0; cycle(t, 2.2, .1); t.left = 1 + t.m.rest; winEl.classList.remove('away'); wake();
}
function winStep(now) {
  const T = (now - win.t0) / 1000, t = tiles[won.i];
  t.pist = range(8).map(k => { const d = 1.05 + k * .065; return T < d ? lerp(win.a, 1.01, EASE((T - k * .07) / .42)) : lerp(1.01, win.b, SPRING(clamp((T - d) / .75))); });
  t.word = range(8).map(k => SPRING(clamp((T - .1 - k * .07) / .6))); t.dirty = true;
  if (T > 2 && !win.said) { win.said = 1; winEl.classList.add('on'); q('.wwin .wbig').focus({ preventScroll: true }); }
  if (T > 5.2) go('home');
}
function stopWin() { if (view.name !== 'win') { winEl.classList.remove('on'); winEl.classList.add('away'); } win = null; tiles.forEach(t => { t.pist = null; }); }
/* called instead of City.accepted when you came from the wall; true: the wall takes it from here */
const told = new WeakSet();
function accepted(o) {
  const at = City.where(o.id); if (!on() || !at || !o.out || !tiles.length || (state.mock && state.mock.active)) return City.accepted(o);
  if (told.has(o.out)) return false; told.add(o.out);
  const i = TOPICS.indexOf(at.t), p = at.t.p[at.i], a = level(i), again = done(p); p.status = 'solved';
  City.load(true).then(() => { Today.data = null; }, () => {});         // the city counts again when you go there
  setTimeout(() => {
    if (View.current() !== 'solve' || !state.current || state.current.id !== o.id) return;
    state.wallNode = ''; View.open('machines'); address(''); awake = true; tw = null; chain = null; closeOne(true); nxt = nextUp(); layout(); words();
    won = { i, a, again, name: title(p) }; hero = i; view = { name: 'solve', i }; G = target('solve', i); go('win', i);
  }, RM ? 1200 : 950);
  return true;
}

/* ---------- the clock ---------- */
let raf = 0, lastT = 0;
const wake = () => { if (!raf && awake) { lastT = 0; raf = requestAnimationFrame(tick); } };
function tick(now) {
  raf = 0; if (!awake) return; const dt = lastT ? Math.min(.05, (now - lastT) / 1000) : .016; lastT = now; let busy = false;
  tiles.forEach(t => { if (t.mode) { advance(t, dt); busy = true; } }); const moving = !!tw;
  if (tw) { if (!tw.t0) tw.t0 = now - 16; step(Math.min(1, (now - tw.t0) / tw.dur)); busy = true; } if (win) { winStep(now); busy = true; }
  render(moving); if (busy || tw) { lastT = now; if (!raf) raf = requestAnimationFrame(tick); }
}
function render(moving) {
  const y = top_(), px = v => Math.round(v * dpr) / dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (hero === null) { tiles.forEach((t, i) => { const r = rects[i]; if (!t.dirty || r.y1 < y || r.y0 > y + H) return; drawTile(i, r, arts[i], STILL); t.dirty = false; }); return; }
  if (moving || tw) tiles.forEach((t, i) => { if (i === hero) return; const m = q => ({ x0: px(mapX(q.x0)), x1: px(mapX(q.x1)), y0: px(mapY(q.y0)), y1: px(mapY(q.y1)) }), r = m(rects[i]); t.dirty = true; if (r.x1 <= 0 || r.x0 >= W || r.y1 <= y || r.y0 >= y + H) return; drawTile(i, r, m(arts[i]), STILL); });
  const t = tiles[hero]; if (!(moving || tw || t.dirty)) return; if (view.name === 'solve' && !tw && !moving) return; t.dirty = false;
  drawTile(hero, { x0: px(G.x0), x1: px(G.x1), y0: px(G.y0), y1: px(G.y1) }, { x0: px(G.ax0), x1: px(G.ax1), y0: px(G.ay0), y1: px(G.ay1) }, G); showStep();
}

/* ---------- getting around ---------- */
/* which of the two is home; problems and lessons look the same from both */
let mine = false;
const on = () => mine;
function look(yes) { mine = yes; document.documentElement.classList.toggle('home-city', !yes); try { localStorage.setItem('fp.look', yes ? 'machines' : 'city'); } catch (e) { /* private window: it lasts until you close it */ } }
function address(id) {
  if (View.current() !== 'machines') return;
  state.wallNode = id; pushUrl(); if (!id) return;
  const p = new URLSearchParams(location.search); p.set('node', id); history.replaceState(history.state, '', '?' + p.toString());
}
const ready = () => made || (made = City.load().then(() => { make(); wire(); q('.wwait').hidden = true; }).catch(e => { made = null; throw e; }));
/* the wall, or one topic of it */
async function show(id) {
  const from = view.name; View.open('machines'); state.wallNode = id || ''; address(id || '');
  try { await ready(); } catch (e) { q('.wwait').hidden = false; q('.wwait').textContent = 'The wall could not load: ' + e.message; return; }
  if (View.current() !== 'machines' || (state.wallNode || '') !== (id || '')) return;
  q('.wwait').hidden = true; const first = !awake && !cv.width0; awake = true; leaving = null; tw = null; chain = null; stopWin(); closeOne(true);
  const i = id ? TOPICS.findIndex(t => t.id === id) : -1; nxt = nextUp(); layout(); words(); tiles.forEach(t => { t.dirty = true; });
  if (hero !== null) { G = target(view.name, hero); follow(); }
  if (i >= 0) go('topic', i, { now: hero === null && from === 'home' && first, quiet: 1 }); else if (view.name !== 'home') go('home', null, { quiet: 1 });
  render(true); calm();
  if (first) { cv.width0 = 1; if (i < 0 && !RM) tiles.forEach((t, k) => { const r = rects[k]; cycle(t, 2.6, .25 + (r.x0 / W + r.y0 / H) * .75); }); }   // arrival: one wave, then rest
  wake();
}
function toggle() { View.current() === 'machines' && view.name === 'home' ? View.leave() : show(); }
/* called by views.js when the page changes */
function sync(now) { if (now === 'machines') look(true); else { if (now === 'today' || now === 'path') look(false); awake = false; if (now === 'solve' && on()) ready().catch(() => {}); } }
const goBack = () => { if (view.name === 'win') go('home'); else if (opened) closeOne(); else if (view.name === 'topic') go('home'); };

function wire() {
  back.addEventListener('click', goBack);
  q('.wn .wbig').addEventListener('click', () => { if (nxt) solve(nxt.i, nxt.p); });
  q('.wwin .wbig').addEventListener('click', () => go('home')); q('.wwin .wres').addEventListener('click', () => { view = { name: 'home', i: null }; hero = null; G = null; settleHome(); View.leave(); });
  scrub.addEventListener('pointerdown', e => { if (hero === null) return; hold(); drag = { x: e.clientX, p: tiles[hero].p }; scrub.setPointerCapture(e.pointerId); });
  scrub.addEventListener('pointermove', e => { if (!drag || hero === null) return; const t = tiles[hero]; t.p = ((drag.p + (e.clientX - drag.x) / artTopic().w) % 1 + 1) % 1; t.dirty = true; wake(); });
  letGo = () => { if (!drag) return; drag = null; const h = hero; resume = setTimeout(() => { if (hero === h && view.name === 'topic') start(tiles[h]); }, 700); };
  scrub.addEventListener('pointerup', letGo); scrub.addEventListener('pointercancel', letGo);
  scrub.addEventListener('keydown', e => {
    if (hero === null) return; const t = tiles[hero], S = t.m.starts.map(s => s / t.m.T), k = S.filter(s => s <= t.p + 1e-6).length - 1;
    if (e.key === ' ') { e.preventDefault(); t.mode ? hold() : start(t); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); hold(); const n = S.find(s => s > t.p + 1e-4); if (RM) t.p = n === undefined ? 0 : n; else { t.mode = 'once'; t.speed = 1.3; t.left = (n === undefined ? 1 : n) - t.p; } t.dirty = true; wake(); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); hold(); t.p = S[(k - 1 + S.length) % S.length]; t.dirty = true; wake(); }
  });
  document.addEventListener('keydown', e => {
    if (!awake || !$('#modal').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { if (view.name !== 'home') { e.preventDefault(); e.stopPropagation(); goBack(); } return; }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], a = document.activeElement; if (!d || view.name !== 'home' || !a || !(a.classList.contains('wtile') || a.closest('.wn'))) return;
    const i = a.closest('.wn') ? nxt.i : tiles.findIndex(t => t.el === a), r = rects[i], mx = (r.x0 + r.x1) / 2, my = (r.y0 + r.y1) / 2; let best = -1, bd = 1e9;
    rects.forEach((q, k) => { if (k === i) return; const x = (q.x0 + q.x1) / 2 - mx, y = (q.y0 + q.y1) / 2 - my, f = d[0] ? (d[0] > 0 ? q.x0 - r.x1 : r.x0 - q.x1) : (d[1] > 0 ? q.y0 - r.y1 : r.y0 - q.y1); if (f < -2) return; const s = f + Math.abs(d[0] ? y : x) * 1.5; if (s < bd) { bd = s; best = k; } });
    if (best >= 0) { e.preventDefault(); tiles[best].el.focus(); }
  }, true);
  q('.wl').addEventListener('keydown', e => { const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!d) return; const R = [...root.querySelectorAll('.wrow')], k = R.indexOf(document.activeElement); if (k >= 0 && R[k + d]) { e.preventDefault(); R[k + d].focus(); } });
  wall.addEventListener('scroll', () => { if (hero === null) wake(); }, { passive: true });
  let rz = 0; new ResizeObserver(() => { if (!awake || !root.clientWidth || (root.clientWidth === W && root.clientHeight === H)) return; cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { if (tw) { step(1); } layout(); if (hero !== null) { G = target(view.name, hero); follow(); } tiles.forEach(t => t.dirty = true); render(true); wake(); }); }).observe(root);
  Promise.all(['900 40px Archivo', '900 expanded 40px Archivo', '900 extra-condensed 40px Archivo'].map(f => document.fonts.load(f))).then(() => { tiles.forEach(t => { t.dirty = true; }); wake(); });
}
/* day, night or another colour set: the same picture in its new colours */
function repaint() { if (!tiles.length || !root) return; words(); if (view.i !== null && view.i !== undefined && hero !== null) dressTopic(hero); tiles.forEach(t => { t.dirty = true; }); if (awake && W > 1) render(!!tw); }
addEventListener('paint', repaint);
{ let was = dark(); new MutationObserver(() => { if (dark() !== was) { was = dark(); repaint(); } }).observe(document.documentElement, { attributeFilter: ['class'] }); }
function settleHome() { stopWin(); wall.classList.remove('lock', 'gone'); wall.inert = false; topicEl.classList.add('away'); solveEl.classList.add('away'); nextEl.style.transform = nextIn.style.transform = nextEl.style.clipPath = 'none'; tiles.forEach(t => { t.word = null; t.mode = ''; t.p = t.m.rest; t.dirty = true; }); won = null; }

document.addEventListener('DOMContentLoaded', () => {
  root = $('#wallView'); wall = q('.ww'); cv = q('canvas'); cx = cv.getContext('2d'); nextEl = q('.wn'); nextIn = q('.wn .in'); topicEl = q('.wt'); panel = q('.wp'); scrub = q('.wscrub'); knob = q('.wscrub i'); one = q('.wone'); solveEl = q('.wsolve'); side = q('.wside'); work = q('.wwork'); winEl = q('.wwin'); back = q('.wback');
});
document.documentElement.classList.add('look-machines');
try { mine = localStorage.getItem('fp.look') === 'machines'; document.documentElement.classList.toggle('home-city', !mine); } catch (e) { /* no storage: start with the city */ }

return { show, toggle, sync, accepted, on, look, get view() { return view; }, get tiles() { return tiles; }, get moving() { return !!tw || !!win; } };
})();
