/* learn.js: the topics contests use, in one numbered order, most useful first.
 *
 *   the map    every topic as a tile that fills as you get to know it
 *   a card     two minutes: a picture you step through, the clues, the cost,
 *              the code to remember, a question and three problems
 *
 * Borrows $, el, api, state, saver, pushUrl from app.js at call time. */
'use strict';

const Learn = (() => {
const KNOW = ['New to me', 'I know the idea', 'I can code it', 'Used in a contest'];
const NS = 'http://www.w3.org/2000/svg';
let data = null, list = [], marking = false, pic = null;
const root = () => $('#learn');
const at = (slug) => list.find(t => t.slug === slug);

async function load() {
  if (data) return data;
  data = await api('api/learn'); list = data.levels.flatMap(l => l.topics);
  return data;
}
function address(node) {
  state.learnNode = node; pushUrl(); if (!node) return;
  const p = new URLSearchParams(location.search); p.set('node', node); history.replaceState(history.state, '', '?' + p.toString());
}
async function show(node) {
  node = node || ''; stopPic();
  View.open('learn'); address(node);
  if (!data) { root().textContent = ''; root().append(el('p', 'lwait late', 'Getting the topics.')); }
  try { await load(); } catch (e) { root().textContent = ''; root().append(el('p', 'lwait', 'The topics could not load: ' + e.message)); return; }
  if (View.current() !== 'learn' || state.learnNode !== node) return;
  at(node) ? paintCard(at(node)) : paintMap();
}
function toggle() { View.current() === 'learn' && !state.learnNode ? View.leave() : show(); }

/* ------------------------------------------------------------------ the map */
const nextUp = () => list.find(t => !t.know) || list.find(t => t.know === 1) || list.find(t => t.know === 2) || null;
function setKnow(t, n) {
  t.know = n;
  saver.queueTo('learn:' + t.slug, 'api/study/' + encodeURIComponent(t.slug), { extra: { know: n, knowAt: new Date().toISOString() } }, 0);
}
function meter(n) { const m = el('span', 'lm'); m.setAttribute('aria-hidden', 'true'); for (let i = 1; i <= 3; i++) m.append(el('i', i <= n ? 'on' : '')); return m; }

function tile(t, lv, next) {
  const b = el('button', 'lt l' + lv + (t.know ? ' known' : '') + (t === next ? ' next' : '')); b.dataset.slug = t.slug;
  const m = mini(t.card && t.card.picture); b.append(el('span', 'no', String(t.n)), meter(t.know), m.svg, el('b', null, t.title));
  b.onpointerenter = (e) => { if (e.pointerType !== 'touch' && Motion.on) m.play(); }; b.onfocus = () => { if (Motion.on && b.matches(':focus-visible')) m.play(); }; b.onpointerleave = b.onblur = m.rest;
  b.setAttribute('aria-label', t.n + ', ' + t.title + '. ' + KNOW[t.know]);
  b.title = KNOW[t.know];
  b.onclick = () => {
    if (!marking) return show(t.slug);
    setKnow(t, (t.know + 1) % 4); paintMap(true); const again = root().querySelector('[data-slug="' + t.slug + '"]'); if (again) again.focus({ preventScroll: true });
  };
  return b;
}
/* the topic's own picture, small, without its words; it plays while you point at the tile */
function mini(p) {
  const NSV = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NSV, 'svg'), W = 140, H = 50; svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('preserveAspectRatio', 'xMinYMid meet'); svg.setAttribute('aria-hidden', 'true');
  if (!p) return { svg, play() {}, rest() {} };
  const cls = (f, i, has) => (has(f.done || [], i) ? 'done' : has(f.on || [], i) ? 'on' : has(f.off || [], i) ? 'off' : '');
  const box = (x, y, w, h, c) => '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" class="' + c + '"/>';
  const draw = (f) => {
    let s = '';
    if (p.kind === 'row') { const n = Math.max(...f.rows.map(r => r.cells.length)), k = Math.min(W / n, H / f.rows.length, 24), top = (H - k * f.rows.length) / 2; f.rows.forEach((r, y) => r.cells.forEach((_, i) => { s += box(i * k + 1, top + y * k + 1, k - 3, k - 3, cls(r, i, inList)); })); }
    if (p.kind === 'grid') { const k = Math.min(W / f.cells[0].length, H / f.cells.length); f.cells.forEach((r, y) => r.forEach((_, x) => { s += box(x * k + 1, y * k + 1, k - 2.4, k - 2.4, cls(f, [y, x], inPairs)); })); }
    if (p.kind === 'bars') { const top = Math.max(1, ...p.frames.flatMap(q => q.bars)), k = Math.min(W / f.bars.length, 18); f.bars.forEach((v, i) => { const h = Math.max(1, v / top * (H - 2)); s += box(i * k + 1, H - 1 - h, k - 3, h, cls(f, i, inList)); }); }
    if (p.kind === 'graph') {
      const P = Object.values(p.nodes), x0 = Math.min(...P.map(q => q[0])), x1 = Math.max(...P.map(q => q[0])), y0 = Math.min(...P.map(q => q[1])), y1 = Math.max(...P.map(q => q[1])), k = Math.min((W - 14) / (x1 - x0 || 1), (H - 14) / (y1 - y0 || 1)), at = (n) => [7 + (p.nodes[n][0] - x0) * k, 7 + (p.nodes[n][1] - y0) * k], R = 5;
      p.edges.forEach(([a, b]) => { const [ax, ay] = at(a), [bx, by] = at(b), d = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / d * R, uy = (by - ay) / d * R, has = (l) => (l || []).some(([x, y]) => (x === a && y === b) || (x === b && y === a));
        s += '<line x1="' + (ax + ux).toFixed(1) + '" y1="' + (ay + uy).toFixed(1) + '" x2="' + (bx - ux).toFixed(1) + '" y2="' + (by - uy).toFixed(1) + '" class="' + (has(f.walk) ? 'walk' : has(f.cut) ? 'cut' : '') + '"/>'; });
      Object.keys(p.nodes).forEach(n => { const [x, y] = at(n); s += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + R + '" class="' + cls(f, n, inList) + '"/>'; });
    }
    svg.innerHTML = s;
  };
  const still = Math.floor(p.frames.length / 2); let timer = 0, i = 0; draw(p.frames[still]);
  const rest = () => { if (!timer) return; clearInterval(timer); timer = 0; draw(p.frames[still]); };
  return { svg, rest, play() { if (timer) return; i = 0; draw(p.frames[0]); timer = setInterval(() => { if (!svg.isConnected) return rest(); i = (i + 1) % p.frames.length; draw(p.frames[i]); }, 620); } };
}
function paintMap(keep) {
  const r = root(), was = keep ? r.scrollTop : 0, next = nextUp(), known = list.filter(t => t.know).length; r.className = 'lmap' + (marking ? ' marking' : ''); r.textContent = '';
  const head = el('header', 'lhead'), say = el('div', 'lsay');
  say.append(el('h1', null, 'Learn in order'), el('p', 'lead', data.count + ' topics, the most useful first. None comes before a topic it needs.'));
  const f = el('p', 'lcount'); f.append(el('b', null, String(known)), document.createTextNode(' of ' + data.count + ' met so far')); say.append(f);
  const acts = el('div', 'lacts'), mark = el('button', 'btn', marking ? 'Done marking' : 'Mark what I already know'), all = el('button', 'btn', 'All chapters');
  mark.setAttribute('aria-pressed', marking ? 'true' : 'false'); mark.onclick = () => { marking = !marking; paintMap(true); };
  all.onclick = () => Study.openIndex(); acts.append(mark, all); say.append(acts); head.append(say);
  if (marking) { const h = el('div', 'lkey'); h.append(el('p', null, 'Press a topic to move it one step:')); KNOW.forEach((k, i) => { const s = el('span'); s.append(meter(i), document.createTextNode(k)); h.append(s); }); head.append(h); }
  else if (next) {
    const n = el('div', 'lnext'); n.append(el('p', 'k', next.know ? (next.know === 1 ? 'Next: write this one yourself' : 'Next: use it in a contest') : known ? 'Next to learn' : 'Start here'), el('h2', null, next.n + '. ' + next.title));
    if (next.card) n.append(el('p', 's', next.card.say));
    const go = el('button', 'btn primary big', 'Open the card'); go.onclick = () => show(next.slug); n.append(go); head.append(n);
  }
  r.append(head);
  data.levels.forEach((lv, i) => {
    const s = el('section', 'llevel'), h = el('div', 'lh'); h.append(el('h2', null, lv.name), el('p', null, lv.why), el('span', 'n', lv.topics.filter(t => t.know).length + ' of ' + lv.topics.length));
    const g = el('div', 'lgrid'); lv.topics.forEach(t => g.append(tile(t, i + 1, next))); s.append(h, g); r.append(s);
  });
  const rare = el('section', 'lrare'), dl = el('dl'); rare.append(el('h2', null, 'Rare, so only the names'), el('p', null, 'Each appears in about one hard problem in a hundred, or fewer. Know that they exist, and look one up the day you need it.'));
  data.rare.forEach(x => { const d = el('div'); d.append(el('dt', null, x.name), el('dd', null, x.say)); dl.append(d); }); rare.append(dl); r.append(rare);
  r.scrollTop = was;
}

/* ------------------------------------------------------------------- a card */
function part(title, ...kids) { const s = el('section', 'lp'); s.append(el('h2', null, title), ...kids); return s; }
const linkTo = (p) => p.at === 'CSES' ? 'https://cses.fi/problemset/task/' + p.id
  : 'https://codeforces.com/problemset/problem/' + p.id.replace(/^(\d+)(.+)$/, '$1/$2');

function paintCard(t) {
  const r = root(), c = t.card, lv = data.levels.findIndex(l => l.topics.includes(t)) + 1; r.className = 'lcard'; r.textContent = ''; r.scrollTop = 0;
  const stage = el('section', 'lstage'), back = el('button', 'lback', 'All topics'); back.onclick = () => show();
  const top = el('div', 'ltop'); top.append(back, el('span', 'n', t.n + ' of ' + data.count)); stage.append(top, el('h1', null, t.title));
  const read = el('section', 'lread'), page = el('div', 'lpage');
  if (!c) { page.append(el('p', null, 'This card is not written yet.')); }
  else {
    stage.append(el('p', 'say', c.say), picture(c.picture, t.title));
    page.append(part('How it works', el('p', null, c.how)));
    const ul = el('ul'); c.clues.forEach(x => ul.append(el('li', null, x))); page.append(part('Use it when', ul));
    const facts = el('div', 'lfacts'); facts.append(part('Speed', el('p', 'cost', c.cost)), part('The usual mistake', el('p', null, c.trap))); page.append(facts);
    page.append(question(c.ask));
    const pre = el('pre', 'lcode'), code = el('code', null, c.code), copy = el('button', 'linkbtn', 'Copy'); pre.append(code); pre.tabIndex = 0; pre.setAttribute('aria-label', 'C++ code');
    copy.onclick = async () => { try { await navigator.clipboard.writeText(c.code); copy.textContent = 'Copied'; } catch (e) { copy.textContent = 'Could not copy'; } setTimeout(() => { copy.textContent = 'Copy'; }, 1600); };
    const cs = part('The code to remember', pre); cs.classList.add('lc-code'); cs.querySelector('h2').after(copy); page.append(cs); Ink.paint(code);
    const ol = el('ol', 'lprac'); c.practice.forEach(p => { const a = el('a', null, p.name); a.href = linkTo(p); a.target = '_blank'; a.rel = 'noopener'; const li = el('li'); li.append(a, el('span', null, p.at)); ol.append(li); });
    const pr = part('Practice, easiest first', ol);
    if (t.lesson || t.problems) { const more = el('div', 'lmore'); const b = el('button', 'btn', t.lesson ? 'Read the full lesson' : 'Problems in your bank'); b.onclick = () => Study.open(t.slug); more.append(b); if (t.problems) more.append(el('span', null, t.problems + (t.problems === 1 ? ' problem' : ' problems') + ' in your bank use it')); pr.append(more); }
    page.append(pr);
    if (t.needs.length) { const p = el('p', 'lneeds', 'It leans on '); t.needs.forEach((s, i) => { const b = el('button', 'linkbtn', at(s).title); b.onclick = () => show(s); if (i) p.append(i === t.needs.length - 1 ? ' and ' : ', '); p.append(b); }); p.append('.'); page.append(p); }
  }
  const foot = el('div', 'lfoot'), set = el('div', 'lknow'); set.setAttribute('role', 'group'); set.setAttribute('aria-label', 'How well you know it');
  KNOW.forEach((k, i) => { const b = el('button', null); b.append(meter(i), el('span', null, k)); b.title = k + '  (' + (i + 1) + ')'; b.setAttribute('aria-pressed', t.know === i ? 'true' : 'false'); b.onclick = () => know(t, i); set.append(b); });
  const nx = list[list.indexOf(t) + 1], go = el('button', 'btn primary', nx ? 'Next: ' + nx.title : 'Back to the map'); go.onclick = () => show(nx ? nx.slug : ''); foot.append(set, go);
  read.append(page, foot); r.append(stage, read); r.dataset.level = lv; stage.querySelector('h1').tabIndex = -1; stage.querySelector('h1').focus({ preventScroll: true });
}
function know(t, n) { setKnow(t, n); root().querySelectorAll('.lknow button').forEach((b, i) => b.setAttribute('aria-pressed', i === n ? 'true' : 'false')); }

function question(q) {
  const s = part('Would you spot it?', el('p', null, q.q)), box = el('div', 'lask'), why = el('p', 'lwhy'); why.hidden = true; why.setAttribute('aria-live', 'polite'); s.classList.add('lq');
  q.options.forEach((o, i) => { const b = el('button', null, o); b.onclick = () => {
    [...box.children].forEach((x, k) => { x.disabled = true; if (k === q.a) x.classList.add('right'); else if (k === i) x.classList.add('wrong'); });
    why.textContent = (i === q.a ? 'Yes. ' : 'Not this one. ') + q.why; why.hidden = false; }; box.append(b); });
  s.append(box, why); return s;
}

/* -------------------------------------------------- the picture, frame by frame */
const DRAW = { row, grid, graph, bars };
const marks = (e, f, i, has) => ['on', 'done', 'off'].forEach(k => e.classList.toggle(k, has(f[k] || [], i)));
const inList = (l, i) => l.includes(i), inPairs = (l, [a, b]) => l.some(([x, y]) => x === a && y === b);
const put = (e, v) => { const s = String(v); if (e.textContent !== s) { const old = e.textContent; e.textContent = s; if (old !== '' && Motion.on) e.animate([{ transform: 'scale(1.25)' }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' }); } };
function many(box, n, make) { while (box.children.length > n) box.lastChild.remove(); while (box.children.length < n) box.append(make(box.children.length)); return [...box.children]; }

function row(box, p) {
  const most = Math.max(...p.frames.flatMap(f => f.rows.map(r => r.cells.length)));      // cells of one picture are all one size
  return (f) => many(box, f.rows.length, () => { const w = el('div', 'pr'); w.append(el('span', 'pn'), el('div', 'pw')); const c = w.lastChild; c.append(el('i', 'win'), el('div', 'cs'), el('div', 'ps')); return w; }).forEach((w, k) => {
    const r = f.rows[k], n = r.cells.length; w.firstChild.textContent = r.name || ''; w.firstChild.hidden = !f.rows.some(x => x.name);
    const [win, cs, ps] = w.lastChild.children; w.lastChild.style.setProperty('--n', n); w.lastChild.style.setProperty('--m', most);
    many(cs, n, () => el('span', 'c')).forEach((c, i) => { put(c, r.cells[i] === null ? '' : r.cells[i]); marks(c, r, i, inList); });
    win.classList.toggle('show', !!r.win); if (r.win) { win.style.left = r.win[0] / n * 100 + '%'; win.style.width = (r.win[1] - r.win[0] + 1) / n * 100 + '%'; }
    const names = Object.entries(r.ptr || {}), used = {}; [...ps.children].forEach(p => { if (!names.some(([a]) => a === p.dataset.p)) p.remove(); });
    names.forEach(([a, i]) => { let p = [...ps.children].find(x => x.dataset.p === a); if (!p) { p = el('b', null, a); p.dataset.p = a; ps.append(p); } p.style.left = (i + .5) / n * 100 + '%'; p.style.top = (used[i] || 0) * 21 + 'px'; used[i] = (used[i] || 0) + 1; });
    ps.style.height = (names.length ? Math.max(...Object.values(used)) * 21 + 12 : 0) + 'px'; ps.classList.toggle('any', !!names.length);
  });
}
function grid(box) {
  const g = el('div', 'pg'); box.append(g);                // an empty corner means the first row and column name the others

  return (f) => { const w = f.cells[0].length; g.style.setProperty('--n', w); many(g, w * f.cells.length, () => el('span', 'c')).forEach((c, i) => { const p = [Math.floor(i / w), i % w], v = f.cells[p[0]][p[1]]; put(c, v === null ? '' : v); marks(c, f, p, inPairs); c.classList.toggle('h', f.cells[0][0] === '' && (!p[0] || !p[1])); }); };
}
function bars(box, p) {
  const g = el('div', 'pb'), top = Math.max(1, ...p.frames.flatMap(f => f.bars)); box.append(g);
  return (f) => many(g, f.bars.length, () => { const b = el('span', 'b'); b.append(el('em'), el('i')); return b; }).forEach((b, i) => { put(b.firstChild, f.bars[i]); b.lastChild.style.height = f.bars[i] / top * 100 + '%'; marks(b, f, i, inList); });
}
function graph(box, p) {
  const s = (n, a, txt) => { const e = document.createElementNS(NS, n); Object.entries(a || {}).forEach(([k, v]) => e.setAttribute(k, v)); if (txt !== undefined) e.textContent = txt; return e; };
  const xs = Object.values(p.nodes).map(n => n[0]), ys = Object.values(p.nodes).map(n => n[1]), x0 = Math.min(...xs) - 8, y0 = Math.min(...ys) - 11;
  const svg = s('svg', { viewBox: [x0, y0, Math.max(...xs) - x0 + 8, Math.max(...ys) - y0 + 7].join(' '), class: 'pgraph', 'aria-hidden': 'true' }), R = 4.6; box.append(svg);
  const top = [], E = p.edges.map(([a, b, w]) => {
    const [ax, ay] = p.nodes[a], [bx, by] = p.nodes[b], d = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / d, uy = (by - ay) / d, both = p.directed && p.edges.some(e => e[0] === b && e[1] === a), o = both ? 1.5 : 0, q = p.directed ? R + 1.9 : R;
    const g = s('g', { class: 'e' }), X = bx - ux * q - uy * o, Y = by - uy * q + ux * o; g.append(s('line', { x1: ax + ux * R - uy * o, y1: ay + uy * R + ux * o, x2: X, y2: Y }));
    if (p.directed) g.append(s('path', { d: 'M' + (X + ux * 1.9) + ' ' + (Y + uy * 1.9) + 'L' + (X - ux - uy * 1.5) + ' ' + (Y - uy + ux * 1.5) + 'L' + (X - ux + uy * 1.5) + ' ' + (Y - uy - ux * 1.5) + 'Z' }));
    if (w !== undefined) { const up = Math.abs(ux) < .2 ? (uy > 0 ? 1 : -1) : ux < 0 ? 1 : -1, far = 3.4 + 1.1 * (String(w).length - 1) * Math.abs(uy) + o;      // beside its line, on the upper side
      top.push(s('text', { x: (ax + bx) / 2 - uy * up * far, y: (ay + by) / 2 + ux * up * far, class: 'w' }, w)); }
    svg.append(g); return [g, a, b]; });
  /* a node's value stands above it, or on the first side no edge comes in from */
  const wide = (k) => Math.max(1, ...p.frames.map(f => String((f.label || {})[k] ?? '').length));
  const beside = (k, x, y) => {
    const ways = p.edges.filter(e => e[0] === k || e[1] === k).map(e => { const [u, v] = p.nodes[e[0] === k ? e[1] : e[0]], d = Math.hypot(u - x, v - y) || 1; return [(u - x) / d, (v - y) / d]; });
    const side = [[0, -1], [0, 1], [-1, 0], [1, 0]].find(([a, b]) => ways.every(([u, v]) => u * a + v * b < .85)) || [0, -1];
    return { x: x + side[0] * (R + 1.4 + wide(k) * 1.15), y: y + side[1] * (R + 2.7) };
  };
  const N = Object.entries(p.nodes).map(([k, [x, y]]) => { const g = s('g', { class: 'v' }), l = s('text', { ...beside(k, x, y), class: 'l' }); g.append(s('circle', { cx: x, cy: y, r: R }), s('text', { x, y }, k), l); svg.append(g); return [k, g, l]; });
  svg.append(...top);
  return (f) => {
    const has = (l, a, b) => (l || []).some(([x, y]) => (x === a && y === b) || (!p.directed && x === b && y === a));
    E.forEach(([g, a, b]) => { g.classList.toggle('walk', has(f.walk, a, b)); g.classList.toggle('cut', has(f.cut, a, b)); });
    N.forEach(([k, g, l]) => { marks(g, f, k, inList); l.textContent = f.label && f.label[k] !== undefined ? f.label[k] : ''; });
  };
}

const ICON = { back: 'M15 5l-8 7 8 7z', fwd: 'M9 5l8 7-8 7z', play: 'M7 4l13 8-13 8z', stop: 'M6 5h4v14H6zM14 5h4v14h-4z' };
function icon(b, k) { b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICON[k] + '"/></svg>'; }
function picture(p, title) {
  const fig = el('figure', 'lpic k-' + p.kind), box = el('div', 'pbox'), cap = el('figcaption'), bar = el('div', 'pbar'); box.setAttribute('role', 'img'); cap.setAttribute('aria-live', 'polite');
  const [b0, b1, b2] = ['back', 'play', 'fwd'].map((k, i) => { const b = el('button', 'pc'); b.setAttribute('aria-label', ['Step back', 'Play', 'Step forward'][i]); icon(b, k); return b; }), dots = el('div', 'pdots');
  p.frames.forEach((f, i) => { const d = el('button'); d.setAttribute('aria-label', 'Step ' + (i + 1) + ' of ' + p.frames.length); d.onclick = () => { halt(); go(i); }; dots.append(d); });
  bar.append(b0, b1, b2, dots); fig.append(box, cap, bar); box.setAttribute('aria-label', title + ', step by step. Each step is described below it.');
  const draw = (DRAW[p.kind] || row)(box, p); let i = 0, timer = 0, on = false;
  const go = (n) => { i = Math.max(0, Math.min(p.frames.length - 1, n)); draw(p.frames[i]); cap.textContent = p.frames[i].say; [...dots.children].forEach((d, k) => { d.classList.toggle('was', k <= i); d.setAttribute('aria-current', k === i ? 'step' : 'false'); }); b0.disabled = !i; b2.disabled = i === p.frames.length - 1; };
  const halt = () => { on = false; clearTimeout(timer); icon(b1, 'play'); b1.setAttribute('aria-label', 'Play'); };
  const tick = () => { timer = setTimeout(() => { if (i >= p.frames.length - 1) return halt(); go(i + 1); tick(); }, Math.max(2200, 900 + p.frames[i].say.length * 48)); };
  const play = () => { if (on) return halt(); if (i === p.frames.length - 1) go(0); on = true; icon(b1, 'stop'); b1.setAttribute('aria-label', 'Pause'); tick(); };
  b0.onclick = () => { halt(); go(i - 1); }; b2.onclick = () => { halt(); go(i + 1); }; b1.onclick = play;
  go(0); pic = { by: (d) => { halt(); go(i + d); }, play, halt }; if (Motion.on) play();
  return fig;
}
function stopPic() { if (pic) { pic.halt(); pic = null; } }

/* ------------------------------------------------------------------ the keys */
function key(e) {
  if (!state.learnOpen || !$('#modal').hidden || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input,textarea,select')) return;
  const t = at(state.learnNode); let hit = true;
  if (!t) { if (e.key === 'Escape' && marking) { marking = false; paintMap(true); } else hit = false; }
  else if (e.key === 'Escape' && $('#timerBtn').getAttribute('aria-expanded') !== 'true') show();
  else if (e.key === 'ArrowRight' && pic) pic.by(1); else if (e.key === 'ArrowLeft' && pic) pic.by(-1);
  else if (e.key === ' ' && pic && !e.target.closest('button,a')) pic.play();
  else if (/^[1-4]$/.test(e.key)) know(t, +e.key - 1);
  else if (e.key === 'n') { const nx = list[list.indexOf(t) + 1]; show(nx ? nx.slug : ''); }
  else hit = false;
  if (hit) { e.preventDefault(); e.stopImmediatePropagation(); }
}
document.addEventListener('keydown', key, true);

return { show, toggle, stop: stopPic, get list() { return list; } };
})();
