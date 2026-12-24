/* replay.js: watch one test of your Python run, a step at a time.
 *
 * POST /api/trace runs the test in the same sandbox as every other run and sends
 * back what each line did (harness_trace.py). A step here means "this line has
 * just run, and this is what it changed", so nothing on screen is a guess.
 *
 *   Replay.open({ caseId | inputs, expected, label })   run it and show it
 *   Replay.offer()          the empty state: pick a test to replay
 *   Replay.stale()          the code was edited: the recording is of older code
 *   Replay.key(e)           F9 back, F10 forward, F8 the next change
 *
 * It draws into #replay and onto the lines of state.editor. */
'use strict';

/* ------------------------------------------------- values, the Python way */
const Val = {
  isRef: (v) => !!(v && typeof v === 'object' && v['@'] != null),
  /* the items of a list, tuple, set or deque, whichever way it was sent */
  items(v) { return Array.isArray(v) ? v : v && Array.isArray(v.v) && v.k !== 'dict' ? v.v : null; },
  size(v) { return Array.isArray(v) ? v.length : v && v.n != null ? v.n : v && v.v ? v.v.length : 0; },
  text(v) { return typeof v === 'string' ? v : v && v.k === 'str' ? v.v : null; },
  same(a, b) { return a === b || JSON.stringify(a) === JSON.stringify(b); },

  show(v, heap, room) {
    room = room || 60;
    const cut = (s) => (s.length > room ? s.slice(0, Math.max(1, room - 3)) + '...' : s);
    if (v === null || v === undefined) return 'None';
    if (v === true) return 'True';
    if (v === false) return 'False';
    if (typeof v === 'number') return String(v);
    if (typeof v === 'string') return cut("'" + v.replace(/\n/g, '\\n') + "'");
    if (Val.isRef(v)) {
      const o = heap && heap(v['@']);
      return o ? Val.object(o) : 'object';
    }
    const list = (items, n, a, b) => {
      let s = a;
      for (let i = 0; i < items.length; i++) {
        const t = Val.show(items[i], heap, 24);
        if (s.length + t.length > room) return s + (i ? ', ' : '') + '...' + b;
        s += (i ? ', ' : '') + t;
      }
      return s + (n > items.length ? ', ...' : '') + b;
    };
    if (Array.isArray(v)) return list(v, v.length, '[', ']');
    switch (v.k) {
      case 'str': return cut("'" + v.v + "'");
      case 'float': case 'int': return cut(String(v.v));
      case 'tuple': return v.v.length === 1 && v.n === 1 ? '(' + Val.show(v.v[0], heap, 24) + ',)' : list(v.v, v.n, '(', ')');
      case 'set': return v.n ? list(v.v, v.n, '{', '}') : 'set()';
      case 'deque': return list(v.v, v.n, 'deque([', '])');
      case 'list': return list(v.v, v.n, '[', ']');
      case 'dict': {
        let s = '{';
        for (let i = 0; i < v.v.length; i++) {
          const t = Val.show(v.v[i][0], heap, 24) + ': ' + Val.show(v.v[i][1], heap, 24);
          if (s.length + t.length > room) return s + (i ? ', ' : '') + '...}';
          s += (i ? ', ' : '') + t;
        }
        return s + '}';
      }
      default: return cut(String(v.v == null ? '' : v.v));
    }
  },
  label(o) { return ['val', 'value', 'key', 'name', 'data'].find((k) => k in o[1]); },
  object(o) { const k = Val.label(o); return o[0] + (k ? '(' + Val.show(o[1][k], null, 20) + ')' : ''); },
  /* the short name written on a node */
  node(o) { const k = Val.label(o); return k ? Val.show(o[1][k], null, 10).replace(/^'|'$/g, '') : o[0]; },
};

/* ------------------------------------------------------------ a recording */
/* The steps only say what changed. This answers "what was it at step i" without
   copying everything 4,000 times: each frame and object keeps its own history. */
class Recording {
  constructor(data) {
    this.data = data;
    this.steps = data.steps || [];
    this.frames = {}; this.objects = {}; this.globals = [[-1, {}]];
    this.names = new Map();                 // variable -> the steps that changed it
    this.top = 1;
    this.backs = [];                        // where a pointer that should only move forward went back
    this.forward = (data.roles || {}).forward || [];
    this.steps.forEach((s, i) => this.read(s, i));
    this.placeNodes();
  }

  read(s, i) {
    this.top = Math.max(this.top, s.d || 1);
    let f = this.frames[s.f];
    if (!f) f = this.frames[s.f] = { id: s.f, name: s.n || '', up: s.u || 0, depth: s.d, at: i, args: s.c || {}, hist: [[-1, {}]], steps: [] };
    f.steps.push(i);
    if (s.c || s.p || s.g) {
      const was = f.hist[f.hist.length - 1][1], vars = Object.assign({}, was);
      (s.g || []).forEach((n) => { delete vars[n]; });
      Object.assign(vars, s.c || {});
      Object.entries(s.p || {}).forEach(([n, list]) => { vars[n] = list.reduce((v, [path, x]) => Recording.put(v, path, x), vars[n]); });
      f.hist.push([i, vars]);
      if (s.n == null) this.forward.forEach((n) => { if (Number.isInteger(was[n]) && Number.isInteger(vars[n]) && vars[n] < was[n]) this.backs.push({ at: i, name: n, from: was[n], to: vars[n] }); });
    }
    if (s.m) this.globals.push([i, Object.assign({}, this.globals[this.globals.length - 1][1], s.m)]);
    Object.entries(s.h || {}).forEach(([id, o]) => { (this.objects[id] = this.objects[id] || []).push([i, o]); });
    this.changed(i).forEach((n) => { if (!this.names.has(n)) this.names.set(n, []); this.names.get(n).push(i); });
  }

  static put(v, path, x) {
    if (!path.length) return x;
    const list = Val.items(v);
    if (!list) return v;
    const copy = list.slice();
    copy[path[0]] = Recording.put(copy[path[0]], path.slice(1), x);
    return Array.isArray(v) ? copy : Object.assign({}, v, { v: copy });
  }
  static at(hist, i) {
    let lo = 0, hi = hist.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (hist[m][0] <= i) lo = m; else hi = m - 1; }
    return hist[lo] && hist[lo][0] <= i ? hist[lo][1] : null;
  }

  /* what a step changed, by name; the values a call starts with are not changes */
  changed(i) {
    const s = this.steps[i];
    if (!s) return [];
    return (s.n != null ? [] : Object.keys(s.c || {})).concat(Object.keys(s.p || {}), Object.keys(s.m || {}));
  }
  vars(frame, i) { return Recording.at(this.frames[frame].hist, i) || {}; }
  /* everything in sight: the function's own names over the module's */
  scope(i, frame) { return Object.assign({}, Recording.at(this.globals, i), this.vars(frame || this.steps[i].f, i)); }
  heap(i) { return (id) => { const h = this.objects[id]; return h ? Recording.at(h, i) : null; }; }
  back(i) { return this.backs.filter((b) => b.at === i); }
  /* the calls that are open, the first one first */
  stack(i) {
    const out = [];
    for (let f = this.frames[this.steps[i].f]; f; f = this.frames[f.up]) out.unshift(f);
    return out;
  }

  /* where each list node is drawn: fixed for the whole recording, so that what
     moves is the arrows, the way it does on paper */
  placeNodes() {
    const place = this.place = {}, rows = this.rows = [];
    const isNode = (o) => o && 'next' in o[1];
    const to = (o) => (o && Val.isRef(o[1].next) ? o[1].next['@'] : null);
    const born = Object.entries(this.objects).filter(([, h]) => isNode(h[0][1])).map(([id, h]) => [h[0][0], +id]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    /* the first node that ever pointed at each one */
    const from = {};
    Object.entries(this.objects).forEach(([id, h]) => h.forEach(([w, o]) => { const t = to(o); if (t && (!from[t] || w < from[t][0])) from[t] = [w, +id]; }));
    born.forEach(([when, id]) => {
      if (place[id]) return;
      const heap = this.heap(when), f = from[id];
      /* a node made to extend a chain goes after the node that points at it */
      const p = f && f[0] <= when + 3 ? place[f[1]] : null;
      /* and one that is soon pointed at the front of a chain goes before it */
      const soon = this.objects[id].filter(([w]) => w <= when + 3).map(([, o]) => to(o)).find(Boolean), q = soon && place[soon];
      if (!p && q && !rows[q[0]].some((n) => place[n][1] < q[1])) { place[id] = [q[0], q[1] - 1]; rows[q[0]].push(id); return; }
      let row = rows.length;
      if (p && !rows[p[0]].some((n) => place[n][1] > p[1])) row = p[0]; else rows.push([]);
      for (let at = id; at && !place[at] && isNode(heap(at)); at = to(heap(at))) { place[at] = [row, rows[row].length ? Math.max(...rows[row].map((n) => place[n][1])) + 1 : 0]; rows[row].push(at); }
    });
    const first = Math.min(0, ...Object.values(place).map((x) => x[1]));
    if (first) Object.values(place).forEach((x) => { x[1] -= first; });
  }
}

/* -------------------------------------------------------- the data, drawn */
/* One drawing per variable. It is given the value now, the value one step ago,
   and what else is in sight, and it touches only its own box. */
const Draw = {
  /* which drawing suits a value, or null for one line of text */
  kind(name, v, roles, heap) {
    const at = (roles.at || {})[name], cells = (roles.cells || {})[name], how = (roles.kinds || {})[name];
    if (Val.isRef(v)) {
      const o = heap(v['@']);
      return !o ? null : 'left' in o[1] || 'right' in o[1] ? 'tree' : 'next' in o[1] ? 'list' : 'object';
    }
    if (Val.text(v) != null) return at || cells ? 'row' : null;
    if (v && v.k === 'dict') return 'map';
    if (v && v.k === 'set') return 'set';
    const items = Val.items(v);
    if (!items || v.k === 'tuple') return null;
    if (how === 'heap') return 'heap';
    if (!items.length) return how || v.k === 'deque' || at ? 'row' : null;
    if (items.some(Val.isRef)) return how || v.k === 'deque' ? 'row' : null;
    return items.length > 1 && items.every((x) => (Val.items(x) && x.k !== 'tuple') || (cells && Val.text(x) != null)) ? 'grid' : 'row';
  },

  cell(v, heap) { if (Val.isRef(v) && heap(v['@'])) return Val.node(heap(v['@'])); return Val.show(v, heap, 14).replace(/^'([^']?)'$/, '$1'); },
  more(box, n) {
    let m = box.querySelector('.dr-more');
    if (n > 0) { if (!m) { m = el('p', 'dr-more'); box.append(m); } m.textContent = 'and ' + n.toLocaleString() + ' more'; } else if (m) m.remove();
  },
  set1(node, text, cls) { if (node.textContent !== text) node.textContent = text; if (node.className !== cls) node.className = cls; },

  /* ---- a row of cells: list, string, stack, queue ---- */
  row(box, name, v, was, ctx) {
    const text = Val.text(v), items = text != null ? [...text] : Val.items(v), n = Val.size(v) || items.length;
    const old = was === undefined ? null : Val.text(was) != null ? [...Val.text(was)] : Val.items(was);
    const roles = ctx.roles, kind = (roles.kinds || {})[name] || (v && v.k === 'deque' ? 'queue' : '');
    const cells = items.map((x) => (text != null ? (x === ' ' ? String.fromCharCode(160) : x) : Draw.cell(x, ctx.heap)));
    /* a short row is drawn large; a long one gives up size to stay in one view */
    const long = Math.max(0, ...cells.map((c) => c.length)), big = cells.length <= 20 && long <= 6 && !Bench.narrow.matches;
    const shaped = Bench.machines() && long <= 4;
    const w = shaped ? Math.max(long > 2 ? 46 : 34, Math.min(ctx.rows > 1 ? 48 : 64, Math.floor((ctx.room - (kind ? 96 : 8)) / Math.max(1, cells.length)))) : big ? Math.max(48, long * 11.8 + 20) : Math.min(132, Math.max(36, long * 8.6 + 16));
    const at = ((roles.at || {})[name] || []).filter((k) => k !== '_' && Number.isInteger(ctx.scope[k]));
    let wrap = box.querySelector('.dr-row');
    if (!wrap) {
      box.textContent = '';
      wrap = el('div', 'dr-row');
      wrap.append(el('div', 'dr-idx'), el('div', 'dr-cells'), el('div', 'dr-win'), el('div', 'dr-ptrs'));
      box.append(wrap);
    }
    wrap.style.setProperty('--w', w + 'px');
    const [idx, line, win, ptrs] = wrap.children;
    while (line.children.length > cells.length) { line.lastChild.remove(); idx.lastChild.remove(); }
    while (line.children.length < cells.length) { line.append(el('span', 'dr-c')); idx.append(el('span', null, String(idx.children.length))); }
    /* the window between two of its positions */
    const span = (roles.spans || []).find(([a, b]) => at.includes(a) && at.includes(b) && ctx.scope[a] <= ctx.scope[b] && ctx.scope[b] >= 0 && ctx.scope[a] < cells.length);
    const from = span ? Math.max(0, ctx.scope[span[0]]) : 0, to = span ? Math.min(cells.length - 1, ctx.scope[span[1]]) : -1;
    /* in the machines look a value keeps one shape for as long as the row is there */
    const shapes = shaped ? wrap.shapes || (wrap.shapes = new Map()) : null;
    const shape = (c) => { if (!shapes.has(c)) shapes.set(c, shapes.size % 5); return ' s' + shapes.get(c); };
    cells.forEach((c, i) => Draw.set1(line.children[i], c, 'dr-c' + (shapes ? shape(c) : '') + (i >= from && i <= to ? ' w' : '') +
      (old && (i >= old.length || !Val.same(old[i], items[i])) ? ' new' : '') + (at.some((k) => ctx.scope[k] === i) ? ' on' : '')));
    wrap.className = 'dr-row ' + (shaped ? 'shaped ' + (long > 2 ? 'long ' : '') : big ? 'big ' : '') + kind + (cells.length ? '' : ' empty') + (at.some((k) => ctx.scope[k] < 0) ? ' out' : '');
    idx.hidden = !!kind;
    win.hidden = !span;
    if (span) { win.style.transform = 'translateX(' + from * w + 'px)'; win.style.width = (to - from + 1) * w + 'px'; }
    /* where each position points; one outside the row stands just beyond its end */
    const level = {};
    [...ptrs.children].forEach((p) => { if (!at.includes(p.dataset.k)) p.remove(); });
    at.forEach((k) => {
      const i = ctx.scope[k], x = Math.max(-1, Math.min(cells.length, i)), up = level[x] = (level[x] || 0) + 1;
      let p = [...ptrs.children].find((q) => q.dataset.k === k);
      if (!p) { p = el('span'); p.dataset.k = k; ptrs.append(p); }
      Draw.set1(p, k + (i < 0 || i >= cells.length ? ' = ' + i : ''), 'dr-p' + (up === 1 ? ' first' : '') + ((span ? k === span[0] : k === at[0]) ? ' lo' : '') + (ctx.backs.some((b) => b.name === k) ? ' back' : ''));
      const mid = x * w + w / 2, half = Math.min(p.textContent.length * (shaped ? 3.7 : big ? 4.5 : 4.1), Math.max(6, mid));
      p.style.setProperty('--tip', half + 'px');
      p.style.transform = 'translate(' + (mid - half) + 'px,' + (up - 1) * 19 + 'px)';
    });
    ptrs.style.height = at.length ? Math.max(1, ...Object.values(level)) * 19 + 8 + 'px' : '0';
    Draw.more(box, n - items.length);
    if (at.length && box.scrollWidth > box.clientWidth) {
      const x = ctx.scope[ctx.moved.find((k) => at.includes(k)) || at[0]] * w;
      if (x < box.scrollLeft + w || x > box.scrollLeft + box.clientWidth - 2 * w) box.scrollLeft = x - box.clientWidth / 2;
    }
  },

  /* ---- a grid with the cell it is looking at ---- */
  grid(box, name, v, was, ctx) {
    const split = (r) => (Val.text(r) != null ? [...Val.text(r)] : Val.items(r) || []);
    const rows = Val.items(v).map(split), old = was === undefined ? null : (Val.items(was) || []).map(split);
    const cols = Math.max(1, ...rows.map((r) => r.length)), key = rows.length + 'x' + cols;
    const pairs = ((ctx.roles.cells || {})[name] || []).filter(([a, b]) => Number.isInteger(ctx.scope[a]) && Number.isInteger(ctx.scope[b]));
    let t = box.querySelector('table');
    if (!t || t.dataset.key !== key) {
      box.textContent = '';
      t = el('table', 'dr-grid' + (cols <= 12 && rows.length <= 12 && !Bench.narrow.matches ? ' big' : '')); t.dataset.key = key;
      const hr = el('tr'); hr.append(el('th'));
      for (let c = 0; c < cols; c++) hr.append(el('th', null, String(c)));
      t.append(hr);
      rows.forEach((_, r) => { const tr = el('tr'); tr.append(el('th', null, String(r))); for (let c = 0; c < cols; c++) tr.append(el('td')); t.append(tr); });
      box.append(t, el('p', 'dr-note'));
    }
    /* a set of (row, column) pairs is drawn on the grid it talks about */
    const marks = new Set();
    let marker = '';
    if (pairs.length) Object.entries(ctx.scope).forEach(([k, s]) => {
      if (!s || s.k !== 'set' || !s.v.length || !s.v.every((x) => x && x.k === 'tuple' && x.v.length === 2 && x.v.every(Number.isInteger))) return;
      marker = k; s.v.forEach((x) => marks.add(x.v[0] + ',' + x.v[1]));
    });
    const row = Math.max(0, ...pairs.map(([a]) => ctx.scope[a]));
    rows.forEach((cells, r) => {
      for (let c = 0; c < cols; c++) {
        const here = pairs.some(([a, b]) => ctx.scope[a] === r && ctx.scope[b] === c);
        Draw.set1(t.rows[r + 1].cells[c + 1], c < cells.length ? Draw.cell(cells[c], ctx.heap) : '',
          (here ? 'on ' : '') + (marks.has(r + ',' + c) ? 'seen ' : '') + (old && (!old[r] || !Val.same(old[r][c], cells[c])) ? 'new' : ''));
      }
    });
    if (box.scrollHeight > box.clientHeight + 4 && t.rows[row + 1]) box.scrollTop = t.rows[row + 1].offsetTop - box.clientHeight / 2;
    const said = pairs.map(([a, b]) => a + ' = ' + ctx.scope[a] + ', ' + b + ' = ' + ctx.scope[b] +
      (ctx.scope[a] < 0 || ctx.scope[a] >= rows.length || ctx.scope[b] < 0 || ctx.scope[b] >= cols ? ', outside the grid' : ''));
    const note = box.querySelector('.dr-note');
    note.textContent = said.concat(marker ? ['Shaded cells are in ' + marker + '.'] : []).join('. ');
    note.hidden = !note.textContent;
    Draw.more(box, Val.size(v) - rows.length);
  },

  /* ---- dict, set and the fields of an object ---- */
  chips(box, pairs) {
    let list = box.querySelector('.dr-map');
    if (!list) { box.textContent = ''; list = el('div', 'dr-map'); box.append(list); }
    list.textContent = '';
    if (!pairs.length) list.append(el('span', 'dr-none', 'empty'));
    pairs.forEach(([a, b, fresh]) => { const e = el('span', 'dr-kv' + (fresh ? ' new' : '')); e.append(el('b', null, a)); if (b != null) e.append(el('i', null, b)); list.append(e); });
  },
  map(box, name, v, was, ctx) {
    const old = new Map(((was && was.v) || []).map(([k, x]) => [JSON.stringify(k), x]));
    Draw.chips(box, v.v.map(([k, x]) => { const key = JSON.stringify(k); return [Val.show(k, ctx.heap, 24), Val.show(x, ctx.heap, 44), was !== undefined && (!old.has(key) || !Val.same(old.get(key), x))]; }));
    Draw.more(box, v.n - v.v.length);
  },
  set(box, name, v, was, ctx) {
    const old = new Set(((was && was.v) || []).map((x) => JSON.stringify(x)));
    Draw.chips(box, v.v.map((x) => [Val.show(x, ctx.heap, 30), null, was !== undefined && !old.has(JSON.stringify(x))]));
    Draw.more(box, v.n - v.v.length);
  },
  object(box, name, v, was, ctx) {
    const before = ctx.heapWas && ctx.heapWas(v['@']);
    Draw.chips(box, Object.entries(ctx.heap(v['@'])[1]).map(([k, x]) => [k, Val.show(x, ctx.heap, 60), before && !Val.same(before[1][k], x)]));
  },

  /* ---- nodes and lines: a tree, a heap, a linked list ---- */
  /* nodes: [{id, x, y, text, tags, cls}], links: [[path, class]] */
  graph(box, nodes, links, w, h) {
    let g = box.querySelector('.dr-graph');
    if (!g) {
      box.textContent = '';
      g = el('div', 'dr-graph');
      g.innerHTML = '<svg aria-hidden="true"><g></g></svg>';
      box.append(g);
    }
    g.style.width = w + 'px'; g.style.height = h + 'px';
    const svg = g.firstChild, have = {};
    svg.setAttribute('width', w); svg.setAttribute('height', h);
    svg.lastChild.innerHTML = links.map(([d, cls]) => '<path d="' + d + '" class="' + (cls || '') + '"/>').join('');
    [...g.querySelectorAll('.dr-n')].forEach((e) => { have[e.dataset.id] = e; });
    nodes.forEach((n) => {
      let e = have[n.id];
      if (!e) { e = el('div', 'dr-n'); e.dataset.id = n.id; e.append(el('b'), el('span')); g.append(e); }
      delete have[n.id];
      e.style.transform = 'translate(' + n.x + 'px,' + n.y + 'px)';
      e.className = 'dr-n ' + (n.cls || '');
      Draw.set1(e.firstChild, n.text, ''); Draw.set1(e.lastChild, (n.tags || []).join('\n'), '');
    });
    Object.values(have).forEach((e) => e.remove());
  },
  /* a line with its head drawn on, so it takes the line's own colour */
  arrow(x1, y1, x2, y2, bend) {
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2 + (bend || 0), len = Math.hypot(x2 - cx, y2 - cy) || 1, ux = (x2 - cx) / len, uy = (y2 - cy) / len;
    const p = (a, b) => (x2 - ux * a - uy * b).toFixed(1) + ' ' + (y2 - uy * a + ux * b).toFixed(1);
    return 'M' + x1 + ' ' + y1 + (bend ? 'Q' + cx + ' ' + cy + ' ' : 'L') + x2 + ' ' + y2 + 'M' + p(8, 4.5) + 'L' + x2 + ' ' + y2 + 'L' + p(8, -4.5);
  },
  /* names in sight that point at an object: id -> [names] */
  tags(ctx) {
    const by = {};
    Object.entries(ctx.scope).forEach(([k, v]) => { if (Val.isRef(v)) (by[v['@']] = by[v['@']] || []).push(k); });
    return by;
  },

  list(box, ctx) {
    const rec = ctx.rec, tags = Draw.tags(ctx), R = 23, LINKS = ['next', 'prev', 'random', 'child'];
    /* only what can still be reached from a variable of an open call */
    const seen = new Set(), todo = ctx.refs.slice();
    while (todo.length) {
      const id = todo.pop(), o = ctx.heap(id);
      if (seen.has(id) || !rec.place[id] || !o) continue;
      seen.add(id);
      LINKS.forEach((k) => { if (Val.isRef(o[1][k])) todo.push(o[1][k]['@']); });
    }
    /* a row is as tall as its longest pile of names; long names need wider steps */
    const line = {}; let tall = 46;
    const longest = Math.max(0, ...[...seen].map((id) => Math.max(0, ...(tags[id] || []).map((t) => t.length))));
    const W = Math.max(88, longest * 8.5 + 16), pad = Math.max(R + 6, longest * 4.3 + 6);
    rec.rows.forEach((r, i) => {
      const on = r.filter((id) => seen.has(id));
      if (on.length) { line[i] = tall; tall += 68 + 17 * Math.max(1, ...on.map((id) => (tags[id] || []).length)); }
    });
    const xy = (id) => { const [r, c] = rec.place[id]; return [c * W + pad, line[r]]; };
    const nodes = [], links = [];
    let wide = 1;
    seen.forEach((id) => {
      const o = ctx.heap(id), was = ctx.heapWas && ctx.heapWas(id), [x1, y1] = xy(id);
      wide = Math.max(wide, rec.place[id][1] + 1);
      nodes.push({ id, x: x1, y: y1, text: Val.node(o), tags: tags[id], cls: (tags[id] ? 'on ' : '') + (was && !Val.same(was, o) ? 'new' : '') });
      LINKS.forEach((k) => {
        const to = o[1][k];
        if (!Val.isRef(to) || !seen.has(to['@'])) return;
        const [x2, y2] = xy(to['@']), cls = (k === 'next' ? '' : 'back ') + (was && !Val.same(was[1][k], to) ? 'new' : '');
        const dx = Math.sign(x2 - x1), off = k === 'prev' ? 8 : 0;
        if (y1 !== y2) {
          const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
          links.push([Draw.arrow(x1 + ux * R, y1 + uy * R, x2 - ux * (R + 2), y2 - uy * (R + 2)), cls]);
        } else if (Math.abs(Math.abs(x2 - x1) - W) < 1) links.push([Draw.arrow(x1 + dx * R, y1 + off, x2 - dx * (R + 2), y2 + off), cls]);
        else if (x1 === x2) links.push(['M' + (x1 - 8) + ' ' + (y1 - R) + 'q8 -26 16 0', cls]);
        else { const s = k === 'prev' ? 1 : -1; links.push([Draw.arrow(x1 + dx * 8, y1 + s * R, x2 - dx * 6, y2 + s * (R + 2), s * Math.min(34, 20 + Math.abs(x2 - x1) / 12)), cls]); }
      });
    });
    Draw.graph(box, nodes, links, wide * W + 2 * pad - W + 8, tall - 40);
  },

  /* children(id) gives [left, right]; drawn left to right in order, a row a level */
  tidy(root, kids) {
    const pos = {}, seen = new Set(); let x = 0, deep = 0;
    const walk = (id, y) => {
      if (id == null || seen.has(id) || y > 40) return;
      seen.add(id);
      const [l, r] = kids(id);
      walk(l, y + 1); pos[id] = [x++, y]; deep = Math.max(deep, y); walk(r, y + 1);
    };
    walk(root, 0);
    return { pos, wide: x, deep: deep + 1 };
  },
  line(x1, y1, x2, y2, R) { const len = Math.hypot(x2 - x1, y2 - y1) || 1, a = (x2 - x1) / len * R, b = (y2 - y1) / len * R; return 'M' + (x1 + a) + ' ' + (y1 + b) + 'L' + (x2 - a) + ' ' + (y2 - b); },

  tree(box, ctx) {
    const tags = Draw.tags(ctx), heap = ctx.heap, W = 50, H = 68, R = 22, open = new Set(ctx.path);
    const isTree = (o) => o && ('left' in o[1] || 'right' in o[1]);
    const kids = (id) => { const o = heap(id); return ['left', 'right'].map((k) => (o && Val.isRef(o[1][k]) ? o[1][k]['@'] : null)); };
    const all = new Set(), child = new Set(), todo = ctx.refs.filter((id) => isTree(heap(id)));
    while (todo.length) { const id = todo.pop(); if (all.has(id)) continue; all.add(id); kids(id).forEach((k) => { if (k != null) { child.add(k); todo.push(k); } }); }
    const nodes = [], links = [];
    let left = 0, tall = 0;
    [...all].filter((id) => !child.has(id)).sort((a, b) => a - b).forEach((root) => {
      const t = Draw.tidy(root, kids), xy = (id) => [left + t.pos[id][0] * W + R + 8, t.pos[id][1] * H + 30];
      Object.keys(t.pos).forEach((key) => {
        const id = +key, o = heap(id), was = ctx.heapWas && ctx.heapWas(id), [x, y] = xy(id);
        nodes.push({ id, x, y, text: Val.node(o), tags: tags[id], cls: (tags[id] ? 'on ' : open.has(id) ? 'open ' : '') + (was && !Val.same(was, o) ? 'new' : '') });
        kids(id).forEach((k) => { if (k != null && t.pos[k]) { const [a, b] = xy(k); links.push([Draw.line(x, y, a, b, R), open.has(k) || tags[k] ? 'walk' : 'plain']); } });
      });
      left += t.wide * W + 24; tall = Math.max(tall, t.deep);
    });
    Draw.graph(box, nodes, links, left + 8, tall * H + 16);
  },

  heap(box, name, v, was, ctx) {
    const items = Val.items(v).slice(0, 31), old = was === undefined ? null : Val.items(was);
    if (!items.length) { box.textContent = ''; box.append(el('span', 'dr-none', 'empty')); return; }
    const text = items.map((x) => Val.show(x, ctx.heap, 16)), W = Math.max(44, Math.max(...text.map((t) => t.length)) * 8 + 18) * .62, H = 56, R = 17;
    const kid = (i) => (i < items.length ? i : null), t = Draw.tidy(0, (i) => [kid(2 * i + 1), kid(2 * i + 2)]);
    const xy = (i) => [t.pos[i][0] * W + W * .81 + 4, t.pos[i][1] * H + 24], links = [];
    items.forEach((_, i) => { if (i) { const [x, y] = xy((i - 1) >> 1), [a, b] = xy(i); links.push(['M' + x + ' ' + (y + R) + 'L' + a + ' ' + (b - R), 'plain']); } });
    Draw.graph(box, items.map((x, i) => ({ id: i, x: xy(i)[0], y: xy(i)[1], text: text[i], cls: 'wide ' + (i ? '' : 'on ') + (old && !Val.same(old[i], x) ? 'new' : '') })),
      links, t.wide * W + W + 12, t.deep * H + 6);
    Draw.more(box, Val.size(v) - items.length);
  },
};

/* ------------------------------------------------------------- the player */
const Replay = {
  rec: null, at: 0, timer: 0, what: null, marks: [], notes: new Map(), old: false, room: 480, ticket: 0, cm: null, boxes: {},
  pick: '',                                  // the variable the change buttons follow
  rate: +(localStorage.getItem('fp:rate') || 5),
  ICON: { back: 'M15 5l-8 7 8 7z', fwd: 'M9 5l8 7-8 7z', play: 'M7 4.500v15l12.500-7.500z', stop: 'M7 5h3.600v14H7zM13.400 5H17v14h-3.600z',
          prev: 'M6 5h2.400v14H6zM19 5l-8.500 7 8.500 7z', next: 'M15.600 5H18v14h-2.400zM5 5l8.500 7L5 19z' },

  host() { return $('#replay'); },
  python() { return state.lang === 'python'; },

  /* ---------------------------------------------------------- getting one */
  /* After a run with a failing test: record that one and play up to where it goes wrong.
     Nothing is recorded when all pass, when the test ran out of time, or when you have
     turned this off; and nothing is left running once it stops. */
  auto() { const v = localStorage.getItem('fp:autoplay'); return v == null || v === '' ? !!Bench.staged : v === '1'; },
  follow() {
    const x = Tests.failing();
    if (!x) { if (this.old || !this.rec) this.offer(); return; }
    if (!this.auto() || !this.python() || Tests.tabular() || x.group === 'large' || /timed out|time limit|took longer/i.test((x.r || {}).error || '')) return;
    this.open(Tests.replayable(x), true);
  },

  async open(what, auto) {
    Bench.dock('replay');
    this.what = what;
    if (!this.python()) return this.offer();
    this.clear();
    const mine = this.ticket, d = state.current, host = this.host(), code = state.editor.getValue();
    host.textContent = '';
    host.append(el('p', 'rp-wait', 'Recording ' + (what.label || 'the run') + '...'));
    let out;
    try {
      out = await api('api/trace', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ problemId: d.id, language: 'python', code },
          what.caseId != null ? { caseId: what.caseId } : { inputs: what.inputs, expected: what.expected || '' })) });
    } catch (e) { if (mine === this.ticket) this.sorry(e.message); return; }
    if (mine !== this.ticket || state.current !== d) return;
    const typed = state.editor.getValue() !== code;       // you went on typing meanwhile
    if (typed && auto) { this.what = null; this.offer(); return; }
    noteSandbox(out);
    if (out.sandboxError) { this.sorry('The sandbox could not start, so nothing ran. ' + out.error); return; }
    this.cm = state.editor.cm;
    if (!(out.steps || []).length) {
      this.sorry(Bench.plainError(out.error || (out.result || {}).error) || (out.capped || {}).message || 'Nothing was recorded.');
      if (out.errorLine) { this.line(out.errorLine, 'rp-bad'); this.watch(); }
      return;
    }
    this.rec = new Recording(out);
    this.build();
    const s = this.start();
    if (auto && !typed && Motion.on && s.at > 0 && !document.hidden) { this.seek(Math.max(0, s.at - this.RUNUP)); this.play(s.at, s.why.replace(/^Starts/, 'Stopped')); }
    else this.seek(s.at, s.why);
    if (typed) this.stale();
  },
  RUNUP: 10,                                 // how many steps are played before the one that matters

  sorry(text) {
    const host = this.host(), box = el('div', 'rp-empty'), again = el('button', 'btn', 'Record again');
    host.textContent = '';
    again.onclick = () => this.open(this.what || {});
    box.append(el('pre', null, text), again);
    host.append(box);
  },

  /* nothing recorded yet */
  offer() {
    const host = this.host(), box = el('div', 'rp-empty');
    if (!host) return;
    this.clear();
    host.textContent = '';
    if (state.current.practiceFormat === 'tabular') box.append(el('p', null, 'Replay follows a Python function. This problem is SQL.'));
    else if (!this.python()) box.append(el('p', null, 'Replay works for Python only.'));
    else {
      const c = Tests.failing() || Tests.first();
      if (Bench.staged) this.still(box, c);
      box.append(el('p', null, Bench.staged ? 'Run the tests, then drag through the run one step at a time.' : 'Pick a test and watch your code run on it, one line at a time.'));
      if (c) {
        const go = el('button', 'btn primary', 'Replay test ' + c.n);
        go.onclick = () => this.open(Tests.replayable(c));
        box.append(go);
      }
    }
    host.append(box);
  },

  /* the first input that can be drawn, standing still, before anything has run */
  still(box, c) {
    this.measure();
    for (const i of ((c || {}).c || {}).inputs || []) {
      let v; try { v = JSON.parse(i.rawValue); } catch (e) { continue; }
      if (!(typeof v === 'string' || Array.isArray(v)) || !v.length || v.length > 40 || /Node/.test(i.type || '')) continue;
      const flat = typeof v === 'string' || v.every((x) => x === null || typeof x !== 'object'), table = !flat && v.every((r) => Array.isArray(r) && r.length && r.every((x) => x === null || typeof x !== 'object'));
      if (!flat && !(table && v.length <= 8)) continue;
      const at = el('div', 'rp-box');
      Draw[flat ? 'row' : 'grid'](at, i.name, v, undefined, { roles: {}, scope: {}, heap: () => null, moved: [], backs: [], room: this.room });
      box.append(at);
      return;
    }
  },
  /* how wide a drawing may be: read when the panel changes, not at every step */
  measure() { const w = (this.host() || {}).clientWidth; if (w) this.room = w - 56; },
  fit() { const was = this.room; this.measure(); if (this.rec && was !== this.room && !this.timer) this.paintData(this.at); },

  /* the step worth looking at first, and why */
  start() {
    const r = this.rec, d = r.data, n = r.steps.length;
    if (d.result && d.result.error) {
      let i = n - 1; while (i > 0 && !r.steps[i].x) i--;      // the last one raised is the one that got out
      return { at: r.steps[i].x ? i : n - 1, why: 'Starts where it failed.' };
    }
    if (d.capped) return { at: n - 1, why: 'Starts at the end of the recording.' };
    if (d.result && d.result.ok === false) {
      if (r.backs.length) { if (r.names.has(r.backs[0].name)) { this.sel.value = this.pick = r.backs[0].name; this.ticks(); } return { at: r.backs[0].at, why: '' }; }
      const own = (v) => (r.names.get(v) || []).filter((i) => r.steps[i].d === 1);
      const back = ((d.roles || {}).returns || []).find((v) => own(v).length);
      if (!back) return { at: n - 1, why: 'Starts at the answer it returned.' };
      this.sel.value = this.pick = back; this.ticks();
      return { at: own(back).pop(), why: 'Starts at the last change of ' + back + ', which is what you return.' };
    }
    return { at: 0, why: '' };
  },

  /* --------------------------------------------------------- the interface */
  build() {
    const host = this.host(), r = this.rec, d = r.data, n = r.steps.length;
    host.textContent = ''; this.measure();
    if (!r.names.has(this.pick)) this.pick = ((d.roles || {}).returns || []).find((v) => r.names.has(v)) || [...r.names.keys()][0] || '';
    const btn = (icon, title, f, cls) => {
      const b = el('button', 'rp-b' + (cls ? ' ' + cls : ''));
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + this.ICON[icon] + '"/></svg>';
      b.title = title; b.setAttribute('aria-label', title.replace(/ {2}\(.*/, '')); b.onclick = f;
      return b;
    };
    const bar = el('div', 'rp-bar'), moves = el('div', 'rp-moves');
    this.playBtn = btn('play', 'Play', () => this.toggle(), 'main');
    this.backBtn = btn('back', 'One step back  (F9)', () => this.step(-1));
    this.fwdBtn = btn('fwd', 'One step forward  (F10)', () => this.step(1));
    moves.append(this.backBtn, this.playBtn, this.fwdBtn);

    /* the track: how deep the calls went, where the chosen variable changed */
    const track = this.track = el('div', 'rp-track'), range = this.range = el('input');
    track.innerHTML = '<svg preserveAspectRatio="none" viewBox="0 0 1000 100" aria-hidden="true"><path class="sky"/><path class="past"/></svg><i class="rp-ticks"></i><i class="rp-knob"></i>';
    range.type = 'range'; range.min = 0; range.max = n - 1; range.setAttribute('aria-label', 'Step of the run');
    range.oninput = () => { this.pause(); this.seek(+range.value); };
    track.append(range);
    this.num = el('span', 'rp-num');

    const jump = el('div', 'rp-jump'), sel = this.sel = el('select'), rate = el('select');
    sel.setAttribute('aria-label', 'Follow the changes of');
    r.names.forEach((at, name) => { const o = el('option', null, name); o.value = name; sel.append(o); });
    sel.value = this.pick;
    sel.onchange = () => { this.pick = sel.value; this.ticks(); };
    if (r.names.size) jump.append(el('span', 'rp-l', 'Changes of'), sel, btn('prev', 'The change before  (Shift+F8)', () => this.change(-1)), btn('next', 'The next change  (F8)', () => this.change(1)));
    rate.setAttribute('aria-label', 'Speed');
    [[2, 'Slow'], [5, 'Normal'], [15, 'Fast']].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; rate.append(o); });
    rate.value = [2, 5, 15].includes(this.rate) ? this.rate : 5;
    rate.onchange = () => { this.rate = +rate.value; remember('rate', rate.value); if (this.timer) { this.pause(); this.play(); } };
    jump.append(rate);
    bar.append(moves, track, this.num, jump);

    this.say = el('p', 'rp-say'); this.say.setAttribute('aria-live', 'polite');
    this.note = el('div', 'rp-note'); this.note.hidden = true;
    const body = el('div', 'rp-body'), main = el('div', 'rp-main');
    this.calls = el('div', 'rp-calls'); this.calls.setAttribute('role', 'group'); this.calls.setAttribute('aria-label', 'Open calls');
    this.plain = el('div', 'rp-plain'); this.views = el('div', 'rp-views'); this.out = el('pre', 'rp-out');
    main.append(this.plain, this.views, this.out);
    body.append(main, this.calls);
    host.append(bar, this.say, this.note, body);
    this.boxes = {};
    this.skyline(); this.ticks(); this.gutter(); this.watch(); Bench.numbers();
  },

  tell(text, act) {
    this.note.hidden = false; this.note.textContent = '';
    this.note.append(el('span', null, text));
    if (act) this.note.append(act);
  },

  /* the depth of the calls over the whole run, as a skyline */
  skyline() {
    const s = this.rec.steps, n = s.length, top = this.rec.top, svg = this.track.querySelector('svg');
    this.track.classList.toggle('flat', top < 2);
    if (top < 2) return;
    const cols = Math.min(n, 500);
    let p = 'M0 100';
    for (let c = 0; c < cols; c++) {
      const a = Math.floor(c * n / cols), b = Math.max(a + 1, Math.floor((c + 1) * n / cols));
      let h = 0;
      for (let i = a; i < b; i++) h = Math.max(h, s[i].d);
      p += 'V' + (100 - 100 * h / top).toFixed(1) + 'H' + (1000 * (c + 1) / cols).toFixed(1);
    }
    [...svg.children].forEach((x) => x.setAttribute('d', p + 'V100Z'));
  },
  ticks() {
    const n = Math.max(1, this.rec.steps.length - 1), seen = new Set();
    let html = '';
    (this.rec.names.get(this.pick) || []).forEach((i) => { const x = Math.round(1000 * i / n) / 10; if (!seen.has(x)) { seen.add(x); html += '<b style="left:' + x + '%"></b>'; } });
    this.rec.backs.forEach((b) => { html += '<b class="back" style="left:' + 100 * b.at / n + '%"></b>'; });
    this.rec.steps.forEach((s, i) => { if (s.x) html += '<b class="bad" style="left:' + 100 * i / n + '%"></b>'; });
    this.track.querySelector('.rp-ticks').innerHTML = html;
  },

  /* ----------------------------------------------------------------- moving */
  step(by) { this.pause(); this.seek(this.at + by); },
  change(dir) {
    this.pause();
    const at = this.rec.names.get(this.pick) || [];
    const to = dir > 0 ? at.find((i) => i > this.at) : at.slice().reverse().find((i) => i < this.at);
    if (to == null) this.tell(this.pick + (dir > 0 ? ' does not change again.' : ' did not change before this.'));
    else this.seek(to);
  },
  /* the next time a line runs after here; when there is none, the first */
  toLine(line, dir) {
    if (!this.rec || this.old) return;
    const s = this.rec.steps, hit = (i) => s[i].l === line && s[i].n == null, by = dir || 1;
    this.pause();
    for (let i = this.at + by; i >= 0 && i < s.length; i += by) if (hit(i)) { this.seek(i); return; }
    const first = s.findIndex((_, i) => hit(i));
    if (first < 0) { this.tell('Line ' + line + ' never ran.'); return; }
    this.seek(first);
    this.tell('Line ' + line + ' does not run again after that, so this is the first time it ran.');
  },
  toggle() { if (this.timer) this.pause(); else this.play(); },
  /* one timer, and it is gone when the last step is shown or the page is hidden */
  play(until, why) {
    if (!this.rec) return;
    const last = this.rec.steps.length - 1, end = until == null ? last : until;
    if (this.at >= last) this.seek(0);
    this.face(true); clearInterval(this.timer);
    this.timer = setInterval(() => {
      if (document.hidden) { this.pause(); return; }
      const to = this.at + 1;
      this.seek(to, to === end ? why : '');
      if (to >= end) this.pause();
    }, 1000 / this.rate);
  },
  pause() { if (this.timer) { clearInterval(this.timer); this.timer = 0; this.face(false); } },
  face(on) {
    this.playBtn.querySelector('path').setAttribute('d', on ? this.ICON.stop : this.ICON.play);
    this.playBtn.title = on ? 'Pause' : 'Play'; this.playBtn.setAttribute('aria-label', this.playBtn.title);
  },
  key(e) {
    if (!this.rec || !['F8', 'F9', 'F10'].includes(e.key)) return false;
    e.preventDefault();
    Bench.dock('replay');
    if (e.key === 'F8') this.change(e.shiftKey ? -1 : 1); else this.step(e.key === 'F9' ? -1 : 1);
    return true;
  },

  /* ------------------------------------------------------------ one step */
  sentence(i, why) {
    const r = this.rec, s = r.steps[i], heap = r.heap(i), res = r.data.result || {}, f = r.frames[s.f], end = i === r.steps.length - 1;
    const code = (t) => el('code', null, t), show = (v) => Val.show(v, heap, Bench.staged ? 34 : 70), most = Bench.staged ? 2 : 3, p = document.createDocumentFragment();
    if (s.x) p.append(el('b', 'bad', s.x), ' on line ' + s.l + '.');
    else if (s.e) p.append('The error left ', code(f.name), ' at line ' + s.l + '.');
    else if (s.n != null) {
      p.append(code(s.n), s.d > 1 ? ' was called' : ' starts');
      this.ownArgs(f).slice(0, 4).forEach(([k, v], j) => p.append(j ? ', ' : ' with ', code(k + ' = ' + show(v))));
      p.append('.');
    } else if (s.y) p.append('Line ' + s.l + ' yielded ', code(show(s.r)), '.');
    else if ('r' in s) {
      p.append('Line ' + s.l + ' returned ', code(show(s.r)));
      if (s.d > 1) p.append(' from ', code(f.name), '.');
      else if (end && res.ok === true) p.append(', which is right.');
      else if (end && res.ok === false && !res.error) p.append('. ', el('b', 'bad', 'Expected ' + res.expected + '.'));
      else p.append('.');
    } else {
      const ch = r.changed(i), scope = r.scope(i), was = i ? r.scope(i - 1, s.f) : {};
      const gone = r.back(i)[0];
      if (gone) p.append(el('b', 'bad', gone.name + ' moved backwards'), ', from ' + gone.from + ' to ' + gone.to + ', on line ' + s.l + '.');
      else if (ch.length) {
        p.append('Line ' + s.l + (ch.every((n) => n in was) ? ' changed ' : ' set '));
        ch.slice(0, most).forEach((n, j) => p.append(j ? ', ' : '', code(n + ' = ' + show(scope[n]))));
        p.append(ch.length > most ? ' and ' + (ch.length - most) + ' more.' : '.');
      } else if (s.h) {
        const old = i ? r.heap(i - 1) : () => null, said = [];
        Object.entries(s.h).forEach(([id, o]) => { const w = old(id); if (w) Object.keys(o[1]).forEach((k) => { if (!Val.same(w[1][k], o[1][k])) said.push(Val.object(w) + '.' + k + ' = ' + show(o[1][k])); }); });
        p.append('Line ' + s.l + ' changed ');
        (said.length ? said.slice(0, 2) : [Val.object(Object.values(s.h)[0])]).forEach((t, j) => p.append(j ? ', ' : '', code(t)));
        p.append('.');
      }
      else p.append('Line ' + s.l + ' ran.');
    }
    if (why) p.append(' ' + why);
    return p;
  },
  /* an inner function also sees the names around it; these are its own arguments */
  ownArgs(f) {
    const args = Object.entries(f.args), head = (this.cm && this.cm.getLine(this.rec.steps[f.at].l - 1)) || '';
    const inHead = args.filter(([k]) => new RegExp('\\b' + k.replace(/\W/g, '\\$&') + '\\b').test(head.replace(/^.*?\(/, '')));
    return inHead.length || /\(\s*(self)?\s*\)/.test(head) ? inHead : args;
  },

  seek(i, why) {
    const r = this.rec;
    if (!r) return;
    i = this.at = Math.max(0, Math.min(r.steps.length - 1, i));
    const s = r.steps[i], n = r.steps.length;
    this.range.value = i;
    this.range.setAttribute('aria-valuetext', 'Step ' + (i + 1) + ' of ' + n + ', line ' + s.l);
    this.track.style.setProperty('--at', n > 1 ? i / (n - 1) : 1);
    this.num.textContent = (i + 1).toLocaleString() + ' of ' + n.toLocaleString();
    this.backBtn.disabled = i === 0; this.fwdBtn.disabled = i === n - 1;
    this.say.textContent = ''; this.say.append(this.sentence(i, why));
    if (!this.old) { if (r.data.capped && i === n - 1) this.tell(r.data.capped.message); else this.note.hidden = true; }
    this.paintCode(i);
    this.paintData(i);
  },

  paintData(i) {
    const r = this.rec, s = r.steps[i], roles = r.data.roles || {}, heap = r.heap(i), scope = r.scope(i), moved = r.changed(i), stack = r.stack(i);
    const was = s.n != null || !i ? scope : r.scope(i - 1, s.f);
    /* every object an open call can still reach; the calls below show as a path */
    const refs = [], path = [];
    const collect = (v) => { if (Val.isRef(v)) refs.push(v['@']); else (Val.items(v) || []).forEach(collect); };
    stack.slice(-60).forEach((f) => Object.values(f.id === s.f ? scope : r.vars(f.id, i)).forEach((v) => { collect(v); if (f.id !== s.f && Val.isRef(v)) path.push(v['@']); }));
    collect(s.r);
    const ctx = { rec: r, roles, scope, heap, heapWas: i ? r.heap(i - 1) : null, moved, refs: [...new Set(refs)], path, backs: r.back(i), room: this.room };

    const plain = [], want = [];
    Object.entries(scope).forEach(([name, v]) => {
      const k = Draw.kind(name, v, roles, heap);
      if (!k) plain.push([name, v]); else if (k !== 'tree' && k !== 'list') want.push([name, k]);
    });
    this.plain.textContent = '';
    this.plain.hidden = !plain.length;
    plain.forEach(([name, v]) => { const e = el('span', 'rp-v' + (moved.includes(name) ? ' new' : '')); e.append(el('b', null, name), el('i', null, Val.show(v, heap, 60))); this.plain.append(e); });

    const shapes = new Set();
    ctx.refs.forEach((id) => { const o = heap(id); if (o) { if ('left' in o[1] || 'right' in o[1]) shapes.add('tree'); else if ('next' in o[1]) shapes.add('list'); } });
    /* what is indexed comes first, then the rest in the order it appeared */
    const rank = ([n, k]) => ((roles.at || {})[n] || (roles.cells || {})[n] ? 0 : (roles.kinds || {})[n] ? 1 : { row: 2, grid: 2, map: 2, set: 2 }[k] || 3);
    const order = [...shapes].map((k) => ['@' + k, k]).concat(want.sort((a, b) => rank(a) - rank(b)));
    ctx.rows = order.filter(([, k]) => k === 'row').length;
    const keep = new Set(order.map(([n]) => n));
    Object.keys(this.boxes).forEach((n) => { if (!keep.has(n)) { this.boxes[n].node.remove(); delete this.boxes[n]; } });
    let last = null;
    order.forEach(([name, kind]) => {
      const whole = name[0] === '@';
      let b = this.boxes[name];
      if (b && b.kind !== kind) { b.node.remove(); b = null; }
      if (!b) {
        const node = el('div', 'rp-view k-' + kind + (whole ? ' shape' : '')), box = el('div', 'rp-box');
        if (!whole) node.append(el('b', 'rp-name', name));
        node.append(box);
        b = this.boxes[name] = { node, box, kind };
      }
      const after = last ? last.nextSibling : this.views.firstChild;
      if (after !== b.node) this.views.insertBefore(b.node, after);
      last = b.node;
      b.node.classList.toggle('new', moved.includes(name));
      if (whole) Draw[kind](b.box, ctx); else Draw[kind](b.box, name, scope[name], was[name], ctx);
    });

    /* the calls that are open, the newest on top, like floors */
    this.calls.hidden = r.top < 2;
    if (r.top > 1) {
      this.calls.textContent = '';
      this.calls.append(el('p', 'rp-depth', 'Depth ' + stack.length + ', deepest ' + r.top));
      stack.slice(-7).reverse().forEach((f, k) => {
        const e = el('button', 'rp-call' + (k ? '' : ' on'));
        e.append(el('b', null, f.name), el('span', null, this.ownArgs(f).slice(0, 3).map(([a, v]) => a + ' = ' + Val.show(v, r.heap(f.at), 18)).join(', ')));
        e.title = 'Go to where this call started';
        e.onclick = () => { this.pause(); this.seek(f.at); };
        this.calls.append(e);
      });
      if (stack.length > 7) this.calls.append(el('p', 'rp-below', 'and ' + (stack.length - 7) + ' more below'));
    }

    /* what it had printed by now */
    let o = 0;
    for (let k = i; k >= 0; k--) if (r.steps[k].o != null) { o = r.steps[k].o; break; }
    this.out.hidden = !o;
    if (o) { this.out.textContent = (r.data.stdout || '').slice(0, o); this.out.scrollTop = this.out.scrollHeight; }
  },

  /* ---------------------------------------------------------- on the code */
  line(n, cls) {
    const cm = this.cm;
    if (!cm || n < 1 || n > cm.lineCount()) return;
    const h = cm.addLineClass(n - 1, 'wrap', cls);
    this.marks.push({ clear: () => cm.removeLineClass(h, 'wrap', cls) });
  },
  unmark() {
    const m = this.marks.concat([...this.notes.values()].map((n) => n.mark));
    this.marks = []; this.notes = new Map(); this.lit = '';
    if (m.length && this.cm) this.cm.operation(() => m.forEach((x) => x.clear()));
  },

  paintCode(i) {
    const cm = this.cm, r = this.rec, s = r.steps[i];
    if (!cm || this.old) return;
    cm.operation(() => {
      /* only what differs from the step before is touched: most lines say the same */
      const lit = s.l + (s.x || s.e ? ' rp-bad' : ' rp-at');
      if (lit !== this.lit) { this.marks.forEach((x) => x.clear()); this.marks = []; this.line(s.l, lit.split(' ')[1]); this.lit = lit; }
      const want = new Map();
      /* the last thing each line of this function did, written at its end */
      const own = r.frames[s.f].steps, heap = r.heap(i), done = new Set();
      let k = own.length - 1;
      while (k >= 0 && own[k] > i) k--;
      for (let look = 0; k >= 0 && look < 600 && done.size < 40; k--, look++) {
        const j = own[k], t = r.steps[j], now = j === i;
        if (done.has(t.l) || t.l > cm.lineCount()) continue;
        const ch = r.changed(j), scope = ch.length ? r.scope(j) : null;
        let text = ch.slice(0, 3).map((n) => n + ' = ' + Val.show(scope[n], heap, 34)).join('   ');
        if (now && 'r' in t && !t.y && t.n == null) text = (text ? text + '   ' : '') + 'returned ' + Val.show(t.r, heap, 40);
        if (now && t.x) text = t.x;
        if (!text) continue;
        done.add(t.l);
        want.set(t.l, ['rp-inline' + (now ? ' now' : '') + (now && (t.x || r.back(j).length) ? ' bad' : ''), text]);
      }
      this.notes.forEach((n, l) => { const w = want.get(l); if (w && w[0] === n.cls && w[1] === n.text) want.delete(l); else { n.mark.clear(); this.notes.delete(l); } });
      want.forEach(([cls, text], l) => this.notes.set(l, { cls, text, mark: cm.setBookmark({ line: l - 1, ch: cm.getLine(l - 1).length }, { widget: el('span', cls, text), insertLeft: true }) }));
    });
    const y = cm.charCoords({ line: s.l - 1, ch: 0 }, 'local'), info = cm.getScrollInfo();
    if (y.top < info.top + 24 || y.bottom > info.top + info.clientHeight - 24) cm.scrollTo(null, y.top - info.clientHeight / 2.6);
  },

  /* how often each line ran, beside its number; press one to go there */
  gutter() {
    const cm = this.cm, list = cm.getOption('gutters');
    if (Power.prefs.counts === false) { this.noGutter(); return; }
    if (!list.includes('fp-hits')) cm.setOption('gutters', ['fp-hits'].concat(list));
    cm.operation(() => {
      cm.clearGutter('fp-hits');
      Object.entries(this.rec.data.lines || {}).forEach(([l, n]) => {
        if (+l > cm.lineCount()) return;
        const e = el('span', 'fp-hit', n > 9999 ? '9999+' : String(n));
        e.title = 'Line ' + l + ' ran ' + n.toLocaleString() + (n === 1 ? ' time.' : ' times.') + ' Press for the next one.';
        cm.setGutterMarker(+l - 1, 'fp-hits', e);
      });
    });
  },
  noGutter() {
    if (!this.cm) return;
    const list = this.cm.getOption('gutters');
    this.cm.clearGutter('fp-hits');
    if (list.includes('fp-hits')) this.cm.setOption('gutters', list.filter((g) => g !== 'fp-hits'));
  },
  /* one pair of listeners for each editor, however many recordings it has seen */
  watch() {
    const cm = this.cm;
    if (cm.state.rpWired) return;
    cm.state.rpWired = true;
    cm.on('gutterClick', (c, line, g, e) => { if (c === this.cm && (g === 'fp-hits' || g === 'CodeMirror-linenumbers')) this.toLine(line + 1, e.shiftKey ? -1 : 1); });
    cm.on('change', () => { if (state.editor && state.editor.cm === cm) this.stale(); });
  },

  stale() {
    if (this.old || !(this.cm || this.rec)) return;
    this.pause(); this.unmark(); this.noGutter();
    if (!this.rec) { this.cm = null; return; }
    this.old = true; this.cm = null; Bench.numbers();
    this.host().classList.add('old');
    const b = el('button', 'btn small', 'Record again');
    b.onclick = () => this.open(this.what);
    this.tell('You changed the code, so this is the run from before.', b);
  },

  /* leave no trace on the code */
  clear() {
    this.ticket++; this.pause(); this.unmark(); this.noGutter();
    this.rec = null; this.cm = null; this.old = false; this.boxes = {}; Bench.numbers();
    if (this.host()) this.host().classList.remove('old');
  },
  /* the panel was put away, or brought back */
  away() { this.pause(); this.unmark(); this.noGutter(); this.cm = null; Bench.numbers(); },
  back() { if (this.rec && !this.old) { this.cm = state.editor.cm; Bench.numbers(); this.gutter(); this.seek(this.at); } },
};
