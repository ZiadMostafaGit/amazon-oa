/* testcells.js: the tests of the open problem, one cell each, always in view.
 *
 *   Tests.mount(strip, panel)   where the cells and the open test are drawn
 *   Tests.sync()                the problem's tests changed: draw the cells again
 *   Tests.running(include)      a run started
 *   Tests.results(out, include) what it said
 *   Tests.old()                 the code was edited since that run
 *   Tests.select(key)           open one test
 *   Tests.add(from), Tests.paste()
 *
 * A test is given (the statement's), extra (made from those and answered by the
 * stored solution), yours, or large (made by the server when you submit). A cell
 * says how it went with a mark as well as a colour. Reading and checking typed
 * values lives here too; casesio.js reads many at once. */
'use strict';

/* ------------------------------------------------- values typed by a person */
const Typed = {
  WORD: { int: 'whole number', long: 'whole number', Integer: 'whole number', Long: 'whole number', double: 'number', float: 'number', Double: 'number',
          boolean: 'true or false', Boolean: 'true or false', bool: 'true or false', String: 'text', string: 'text', char: 'one character', Character: 'one character',
          ListNode: 'linked list, as a list of values', TreeNode: 'tree, level by level, null where there is no child' },
  inner(t) { let m = /^(.*)\[\]$/.exec(t); if (m) return m[1]; m = /^(?:List|ArrayList|Set|Collection|vector|Iterable)<(.*)>$/.exec(t); return m ? m[1].trim() : null; },
  many: { 'whole number': 'whole numbers', number: 'numbers', 'true or false': 'true or false values', text: 'texts', 'one character': 'characters' },
  words(t) {
    t = String(t || '').trim();
    const i = this.inner(t);
    if (i == null) return this.WORD[t] || 'JSON';
    const j = this.inner(i);
    if (j != null && this.inner(j) == null) return 'rows of ' + (this.many[this.WORD[j]] || 'lists');
    if (i === 'ListNode') return 'list of linked lists';
    return 'list of ' + (this.many[this.WORD[i]] || (j != null ? 'lists' : 'values'));
  },
  text: (t) => ['String', 'string', 'char', 'Character'].includes(t),

  /* what is wrong with a parsed value, or '' */
  fault(v, t, where) {
    const i = this.inner(t), at = where ? ' ' + where : '';
    if (i != null || t === 'ListNode' || t === 'TreeNode') {
      if (t === 'TreeNode' && v === null) return '';
      if (!Array.isArray(v)) return 'This needs a list, in square brackets' + at + '.';
      if (i == null) { const k = v.findIndex((x) => Array.isArray(x) || (x && typeof x === 'object') || (x === null && t !== 'TreeNode')); return k < 0 ? '' : 'Value ' + (k + 1) + ' is not a node value.'; }
      for (let k = 0; k < v.length; k++) { const f = this.fault(v[k], i, 'at place ' + (k + 1) + (where ? ' of the one ' + where : '')); if (f) return f; }
      return '';
    }
    const say = (want) => 'Expected ' + want + at + ', not ' + JSON.stringify(v).slice(0, 24) + '.';
    switch (this.WORD[t]) {
      case 'whole number': return Number.isInteger(v) ? '' : say('a whole number');
      case 'number': return typeof v === 'number' ? '' : say('a number');
      case 'true or false': return typeof v === 'boolean' ? '' : say('true or false');
      case 'text': return typeof v === 'string' ? '' : say('text in double quotes');
      case 'one character': return typeof v === 'string' && [...v].length === 1 ? '' : say('one character');
      default: return '';
    }
  },
  size(v, t) {
    const n = (k, one) => k.toLocaleString() + ' ' + one + (k === 1 ? '' : 's');
    if (typeof v === 'string') return n([...v].length, 'character');
    if (!Array.isArray(v)) return '';
    if (t === 'TreeNode') return n(v.filter((x) => x !== null).length, 'node');
    if (v.length && v.every(Array.isArray)) {
      const w = new Set(v.map((r) => r.length));
      return n(v.length, 'row') + (w.size === 1 ? ' of ' + v[0].length : '');
    }
    return v.length ? n(v.length, 'value') : 'empty';
  },
  /* {raw, bad, note} for what is in a field */
  read(text, type) {
    const s = text.trim();
    if (!s) return this.text(type) ? { raw: '""', note: 'Empty text' } : { bad: 'Type a value.' };
    let v;
    try { v = JSON.parse(s); } catch (e) {
      if (this.text(type)) return { raw: JSON.stringify(text), note: this.size(text) };
      return { bad: /'/.test(s) ? 'Use double quotes for text.' : /\b(True|False|None)\b/.test(s) ? 'Write true, false and null in small letters.'
        : /,\s*[\]}]/.test(s) ? 'There is a comma with nothing after it.' : 'This does not read as a value yet.' };
    }
    if (this.text(type) && typeof v !== 'string') return { raw: JSON.stringify(text), note: this.size(text) };
    const bad = this.fault(v, type);
    return bad ? { bad } : { raw: s, note: this.size(v, type) };
  },
};

/* --------------------------------------- two answers, differences marked */
const Differ = {
  parse(s) { try { return { v: JSON.parse(s) }; } catch (e) { return null; } },
  mark(t) { return '<mark>' + esc(t) + '</mark>'; },
  pair(want, got) {
    const a = this.parse(want), b = this.parse(got);
    if (a && b && Array.isArray(a.v) && Array.isArray(b.v)) return [this.list(a.v, b.v), this.list(b.v, a.v)];
    return this.chars(String(want), String(got));
  },
  list(v, other) {
    const s = (x) => JSON.stringify(x), deep = v.length > 1 && v.every(Array.isArray);
    const one = (x, i) => {
      if (i >= other.length) return this.mark(s(x));
      if (s(x) === s(other[i])) return esc(s(x));
      return Array.isArray(x) && Array.isArray(other[i]) ? this.list(x, other[i]) : this.mark(s(x));
    };
    const short = !v.length && other.length ? '<mark>[]</mark>' : null;
    return short || '[' + v.map(one).join(deep ? ',\n ' : ', ') + ']';
  },
  chars(a, b) {
    let i = 0, j = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    const cut = (s) => esc(s.slice(0, i)) + (s.length > i + j ? this.mark(s.slice(i, s.length - j)) : '') + esc(s.slice(s.length - j));
    return [cut(a), cut(b)];
  },
};

const Tests = {
  strip: null, panel: null, cells: [], key: null, form: null, undo: null, runs: {}, found: null, busy: '',
  GROUP: { given: 'Given', extra: 'Extra', yours: 'Yours', large: 'Large' },
  LONG: { given: 'from the statement', extra: 'made from the examples, answered by the stored solution', yours: 'yours', large: 'large, with a time limit' },

  mount(strip, panel) {
    this.strip = strip; this.panel = panel;
    this.runs = {}; this.key = null; this.form = null; this.undo = null; this.found = null; this.busy = '';
    this.sync(); this.paint();
  },
  run() { return this.runs[state.lang] || (this.runs[state.lang] = { by: {}, big: [], old: false, out: null }); },
  tabular() { return state.current.practiceFormat === 'tabular'; },
  params() { const c = (state.current.cases || [])[0]; return (c && c.inputs) || []; },
  canAdd() { return !this.tabular() && this.params().length > 0; },

  /* ------------------------------------------------------------ the cells */
  sync() {
    const d = state.current, run = this.run(), out = [];
    const put = (group, list, id) => (list || []).filter((c) => !c.hidden).forEach((c) => {
      const key = id(c);
      out.push({ group, key, c, n: out.length + 1, r: run.by[key] });
    });
    if (this.tabular()) put('given', ((d.tabular || {}).visibleCases || []), (c) => String(c.id));
    else {
      put('given', d.cases, (c) => String(c.id));
      put('extra', d.generatedCases, (c) => String(c.id));
      put('yours', d.customCases, (c) => 'custom-' + c.caseId);
      run.big.forEach((r) => out.push({ group: 'large', key: String(r.id), c: null, n: out.length + 1, r }));
    }
    this.cells = out;
    if (this.key && !out.some((x) => x.key === this.key)) this.key = null;
    this.paintStrip();
  },
  how(x) { return this.busy && this.hit(x) ? 'wait' : !x.r ? 'none' : x.r.ok == null ? 'ran' : x.r.ok ? 'pass' : 'fail'; },
  hit(x) { return this.busy === 'custom' ? x.group === 'yours' : this.busy === 'submit' || x.group !== 'large'; },
  SAY: { none: 'not run', wait: 'running', ran: 'ran, nothing to compare with', pass: 'passed', fail: 'failed' },
  MARK: { pass: 'M3 8.500l3.300 3.300L13 5', fail: 'M4 4l8 8M12 4l-8 8', ran: 'M4 8h8' },

  paintStrip() {
    if (!this.strip) return;
    const box = this.strip, had = document.activeElement && box.contains(document.activeElement) && document.activeElement.dataset.key;
    const at = box.scrollLeft, old = this.run().old;
    box.textContent = '';
    box.classList.toggle('old', old);
    box.setAttribute('role', 'toolbar'); box.setAttribute('aria-label', 'Tests');
    let group = null, lot = null;
    const open = (name) => { group = name; lot = el('div', 'tc-lot'); lot.append(el('span', 'tc-name', this.GROUP[name])); box.append(lot); };
    const current = this.key || (this.cells[0] || {}).key;
    this.cells.forEach((x) => {
      if (x.group === 'large' && group !== 'yours' && group !== 'large') { open('yours'); this.plus(lot); }
      if (x.group !== group) { if (group === 'yours') this.plus(lot); open(x.group); }
      const how = this.how(x), b = el('button', 'tc ' + how);
      b.dataset.key = x.key; b.tabIndex = x.key === current ? 0 : -1;
      b.append(el('span', null, String(x.n)));
      if (this.MARK[how]) b.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="' + this.MARK[how] + '"/></svg>');
      b.title = 'Test ' + x.n + ', ' + this.LONG[x.group] + ': ' + this.SAY[how] + (old && x.r ? ', before your last edit' : '');
      b.setAttribute('aria-label', b.title);
      b.setAttribute('aria-pressed', x.key === this.key && Bench.showing === 'tests' ? 'true' : 'false');
      b.onclick = () => this.select(x.key);
      lot.append(b);
    });
    if (group === 'yours') this.plus(lot); else if (this.canAdd() && !this.cells.some((x) => x.group === 'yours') && group !== 'large') { open('yours'); this.plus(lot); }
    if (!this.cells.some((x) => x.group === 'large') && !this.tabular()) {
      open('large');
      const lock = el('span', 'tc-later', 'on Submit'); lock.title = 'Large hidden inputs with a time limit run when you submit';
      lot.append(lock);
      lot.classList.toggle('tight', this.cells.length > 7);      // the first to go when the row is full
    }
    box.onkeydown = (e) => {
      const by = { ArrowRight: 1, ArrowLeft: -1, Home: -999, End: 999 }[e.key];
      const list = [...box.querySelectorAll('button')], i = list.indexOf(document.activeElement);
      if (!by || i < 0) return;
      e.preventDefault(); e.stopPropagation();
      const to = list[Math.max(0, Math.min(list.length - 1, i + by))];
      to.focus(); to.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    box.scrollLeft = at;
    if (had) { const b = [...box.querySelectorAll('.tc')].find((q) => q.dataset.key === had); if (b) b.focus({ preventScroll: true }); }
  },
  plus(lot) {
    if (!this.canAdd()) return;
    const b = el('button', 'tc plus');
    b.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>';
    b.title = 'Add a test of your own'; b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', this.form && this.form.kind === 'one' ? 'true' : 'false');
    b.onclick = () => this.add();
    lot.append(b);
  },

  /* -------------------------------------------------------------- a run */
  running(include) { this.busy = include || 'all'; this.undo = null; this.found = null; this.paintStrip(); },
  stop() { this.busy = ''; this.paintStrip(); },
  results(out, include) {
    const run = this.run();
    this.busy = ''; run.old = false; run.out = out; run.include = include;
    if (include !== 'custom') run.by = {};
    if (include === 'submit') run.big = [];
    (out.results || []).forEach((r) => { if (r.big) run.big.push(r); else run.by[String(r.id)] = r; });
    if (include === 'all') run.big = [];
    this.sync();
    if (this.form) { this.paint(); return; }
    const bad = this.failing();
    this.key = bad ? bad.key : this.key && this.cells.some((x) => x.key === this.key) ? this.key : (this.cells[0] || {}).key || null;
    this.paintStrip(); this.paint(); this.showCell();
    if (Motion.on) this.strip.querySelectorAll('.tc:not(.plus)').forEach((b, i) => {
      const m = b.querySelector('svg');
      if (m) m.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'none' }], { duration: 160, delay: Math.min(420, i * 22), fill: 'backwards', easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
  },
  old() { const r = this.run(); if (!r.out || r.old) return; r.old = true; this.paintStrip(); if (!this.form) this.paint(); },
  failing() { return this.cells.find((x) => x.r && x.r.ok === false && x.group !== 'large') || this.cells.find((x) => x.r && x.r.ok === false); },
  first() { return this.cells.find((x) => x.key === this.key && x.group !== 'large') || this.cells[0]; },
  replayable(x) { return { caseId: x.key, label: 'test ' + x.n }; },
  showCell() { const b = this.strip.querySelector('.tc[aria-pressed="true"]'); if (b) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); },

  select(key, quiet) {
    this.key = key; this.form = null; this.found = null;
    if (!quiet) Bench.dock('tests');
    this.paintStrip(); this.paint();
  },
  move(by) {
    const i = this.cells.findIndex((x) => x.key === this.key), to = this.cells[Math.max(0, Math.min(this.cells.length - 1, i + by))];
    if (to) { this.select(to.key); this.showCell(); }
  },

  /* ----------------------------------------------------- the open test */
  paint() {
    const box = this.panel;
    if (!box) return;
    box.textContent = '';
    if (this.undo) box.append(this.undoBar());
    if (this.form) { box.append(this.form.kind === 'many' ? this.manyForm() : this.oneForm()); return; }
    if (this.found) { box.append(this.foundCard()); return; }
    const run = this.run(), out = run.out;
    if (out && !(out.results || []).length && out.error) { box.append(this.broke(out)); return; }
    if (out && out.submitted && out.accepted && !run.old) box.append(run.card = run.card || acceptedCard(out));   // made once: it also tells the city
    if (out && !run.old && Growth.has(state.current.id)) box.append(Growth.card());
    const x = this.cells.find((c) => c.key === this.key) || this.cells[0];
    if (!x) {
      box.append(el('p', 'tp-none', this.canAdd() ? 'No test is left to run.' : 'This problem has no tests.'), this.foot());
      return;
    }
    box.append(this.card(x), this.foot());
  },

  broke(out) {
    const b = el('div', 'tp');
    b.append(this.head(out.compileError ? 'It did not compile' : out.timeout ? 'It was stopped' : 'It did not run', 'fail'));
    b.append(this.errorBox(out.compileError || out.error));
    return b;
  },
  head(title, how, more) {
    const h = el('div', 'tp-head');
    h.append(el('h3', how === 'fail' ? 'no' : how === 'pass' ? 'ok' : null, title));
    if (more) h.append(el('span', 'tp-more', more));
    return h;
  },
  /* an error in your words: the last line first, the trail under it */
  errorBox(text) {
    const box = el('div', 'tp-err'), all = String(text).trim(), last = Bench.plainError(all);
    const at = [...all.matchAll(/<solution>", line (\d+)/g)].pop() || /(?:solution\.\w+|main\.\w+|Solution\.java):(\d+)/.exec(all);
    const line = el('p', 'tp-why'); line.append(el('b', null, last));
    if (at) {
      const go = el('button', 'linkbtn', 'Line ' + at[1]);
      go.title = 'Go to this line'; go.onclick = () => Bench.goLine(+at[1]);
      line.append(' ', go);
    }
    box.append(line);
    if (all !== last) { const pre = el('pre'); pre.textContent = all; box.append(pre); }
    return box;
  },
  io(name, value, html, cls) {
    const row = el('div', 'tp-io' + (cls ? ' ' + cls : '')), pre = el('pre');
    if (html != null) pre.innerHTML = html; else pre.textContent = value;
    row.append(el('span', 'tp-k', name), pre);
    return row;
  },

  card(x) {
    const r = x.r, how = this.how(x), run = this.run(), b = el('div', 'tp');
    const title = 'Test ' + x.n + { none: '', wait: '', ran: ' ran', pass: ' passed', fail: ' failed' }[how];
    const more = (r && r.big && r.label ? r.label + (r.ms != null ? ', ' + Math.round(r.ms) + ' ms of ' + r.limitMs + ' ms' : '') : this.LONG[x.group][0].toUpperCase() + this.LONG[x.group].slice(1)) +
      (run.old && r ? '. This is from before your last edit' : how === 'none' ? '. Not run yet' : '');
    const head = this.head(title, how, more), acts = el('div', 'tp-acts');
    const btn = (label, f, cls, title2) => { const q = el('button', 'btn small' + (cls ? ' ' + cls : ''), label); q.onclick = f; if (title2) q.title = title2; acts.append(q); return q; };
    if (!this.tabular() && x.group !== 'large' && state.lang === 'python') btn('Replay', () => Replay.open(this.replayable(x)), how === 'fail' ? 'primary' : '', 'Watch your code run on this test, one line at a time');
    if (x.group === 'large' && how === 'fail' && Bench.canFuzz()) btn('Find a small one that fails', () => runFuzz(), 'primary');
    if (x.group === 'yours') btn('Edit', () => this.edit(x));
    if (this.canAdd() && x.c) btn('Duplicate', () => this.add(x.c), '', 'Start a test of your own from this one');
    if (x.group === 'yours') btn('Delete', () => this.remove(x));
    else if (x.c && !this.tabular()) btn('Hide', () => this.hide(x), '', 'Stop running this test. You can bring it back');
    head.append(acts); b.append(head);

    if (r && r.error) b.append(this.errorBox(r.error));
    const inputs = x.c && x.c.inputs ? x.c.inputs.map((i) => [i.name, i.rawValue]) : (r && r.inputs) || [];
    inputs.forEach(([n, v]) => b.append(this.io(n, v)));
    const want = r && r.expected != null ? r.expected : x.c && x.c.expectedRaw;
    if (r && r.ok === false && r.got != null && want != null && !r.columns) {
      const [a, c] = Differ.pair(want, r.got);
      b.append(this.io('Expected', '', a, 'want'), this.io('Yours', '', c, 'got'));
    } else if (!this.tabular()) {
      if (want) b.append(this.io('Expected', want)); else if (x.c) b.append(this.io('Expected', 'Nothing set, so this only shows what you return.', null, 'soft'));
      if (r && r.got != null && !r.error) b.append(this.io('Yours', r.got));
    }
    if (r && r.columns) {
      const g = el('div', 'tp-two'), one = (t, c, rows) => { const q = el('div'); q.append(el('span', 'tp-k', t), dataTable(c, rows)); return q; };
      g.append(one('Expected rows', r.expectedColumns, r.expectedRows), one('Your rows', r.columns, r.rows));
      b.append(g);
      if (r.rowOrder) b.append(el('p', 'tp-note', 'Row order: ' + r.rowOrder + '.'));
    } else if (this.tabular() && !r) b.append(el('p', 'tp-note', 'Run the tests to see your rows beside the expected ones.'));
    if (r && r.stdout) b.append(this.io('Printed', r.stdout));
    if (x.c && x.c.note) b.append(this.io('Note', x.c.note, null, 'soft'));
    const why = (x.c && x.c.explanation) || (r && r.explanation);
    if (why) { const e = el('div', 'tp-expl prose'); e.innerHTML = why; b.append(e); }
    return b;
  },

  /* under the test: what can be done with all of them */
  foot() {
    const f = el('div', 'tp-foot'), d = state.current;
    if (this.tabular()) return f;
    const all = [...(d.cases || []), ...(d.generatedCases || [])], gone = all.filter((c) => c.hidden), mine = d.customCases || [];
    const link = (t, g, title) => { const b = el('button', 'linkbtn', t); b.onclick = g; if (title) b.title = title; f.append(b); return b; };
    if (this.canAdd()) link('Add a test', () => this.add());
    if (this.canAdd()) link('Paste many', () => this.paste(), 'JSON, one value for each line, or Input and Output copied from a statement');
    const copy = link('Copy all', async () => {
      const text = CasesIO.dump(all.filter((c) => !c.hidden).concat(mine));
      try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy all'; }, 1500); }
      catch (e) { state.bulkText = text; this.paste(); }
    }, 'Every test as JSON, ready to edit and paste back');
    if (mine.length) link('Run only yours', () => runCode('custom'));
    if (gone.length) link('Bring back ' + gone.length + ' hidden', () => this.act({ action: 'unhide', all: true }));
    const extra = (d.generatedCases || []).filter((c) => !c.hidden);
    if (extra.length > 1) link('Hide every extra one', () => this.act({ action: 'hide', keys: extra.map((c) => c.key) }, { text: extra.length + ' extra tests are hidden.', back: { action: 'unhide', keys: extra.map((c) => c.key) } }));
    if (mine.length > 1) link('Delete all of yours', () => this.act({ action: 'delete-all' }, { text: mine.length + ' tests were deleted.', back: { action: 'add-many', cases: mine.map(this.plain) } }));
    return f;
  },

  /* ------------------------------------------------------------ changing them */
  plain: (c) => ({ inputs: c.inputs, expected: c.expectedRaw || '', note: c.note || '' }),
  async act(payload, undo) {
    let ok = true;
    this.undo = null;
    try { await casesAction(payload); } catch (e) { ok = false; this.undo = { text: e.message }; }
    if (ok && undo) this.undo = undo;
    this.sync(); this.paint();
    return ok;
  },
  undoBar() {
    const u = this.undo, b = el('div', 'tp-undo'); b.setAttribute('role', 'status');
    b.append(el('span', null, u.text));
    if (u.back) { const k = el('button', 'btn small', 'Undo'); k.onclick = () => this.act(u.back); b.append(k); }
    return b;
  },
  remove(x) { return this.act({ action: 'delete', caseId: x.c.caseId }, { text: 'Test ' + x.n + ' was deleted.', back: Object.assign({ action: 'add' }, this.plain(x.c)) }); },
  hide(x) { return this.act({ action: 'hide', key: x.c.key }, { text: 'Test ' + x.n + ' is hidden and will not run.', back: { action: 'unhide', key: x.c.key } }); },

  add(from) {
    if (!this.canAdd()) return;
    const src = from || state.current.cases[0];
    this.open({ kind: 'one', id: null, title: 'New test', values: this.params().map((p, i) => (src.inputs[i] || {}).rawValue || ''), expected: from ? from.expectedRaw || '' : '', note: '', fresh: !from });
  },
  edit(x) { this.open({ kind: 'one', id: x.c.caseId, title: 'Edit test ' + x.n, values: x.c.inputs.map((i) => i.rawValue), expected: x.c.expectedRaw || '', note: x.c.note || '' }); },
  paste() { if (this.canAdd()) this.open({ kind: 'many' }); },
  open(form) { this.form = form; this.undo = null; this.found = null; Bench.dock('tests'); this.paintStrip(); this.paint(); },
  close() { this.form = null; this.paintStrip(); this.paint(); },

  oneForm() {
    const f = this.form, params = this.params(), outType = state.current.cases[0].outputType || '';
    const box = el('form', 'tf'); box.noValidate = true;
    box.append(this.head(f.title));
    const field = (label, type, value, optional) => {
      const w = el('div', 'tf-row'), id = 'tf-' + label.replace(/\W/g, '') + (optional ? '-x' : '');
      const l = el('label', null, label); l.htmlFor = id;
      l.append(el('span', null, type));
      const t = el('textarea'); t.id = id; t.rows = 1; t.spellcheck = false; t.value = value; t.autocapitalize = 'off';
      const n = el('p', 'tf-note'); n.id = id + '-n'; t.setAttribute('aria-describedby', n.id);
      w.append(l, t, n);
      box.append(w);
      return { w, t, n };
    };
    const fit = (t) => { t.style.height = 'auto'; t.style.height = Math.min(220, t.scrollHeight + 2) + 'px'; };
    const rows = params.map((p, i) => Object.assign(field(p.name, Typed.words(p.type), f.values[i]), { type: p.type, p }));
    const exp = field('Expected', outType ? Typed.words(outType) + ', or leave it empty to only see what you return' : 'optional', f.expected, true);
    const note = field('Note', 'optional', f.note, true);
    const check = () => {
      let ok = true;
      rows.forEach((r, i) => {
        f.values[i] = r.t.value;
        r.got = Typed.read(r.t.value, r.type);
        r.n.textContent = r.got.bad || r.got.note || ''; r.w.classList.toggle('bad', !!r.got.bad);
        r.t.setAttribute('aria-invalid', r.got.bad ? 'true' : 'false');
        ok = ok && !r.got.bad; fit(r.t);
      });
      f.expected = exp.t.value; f.note = note.t.value;
      const e = exp.t.value.trim() ? Typed.read(exp.t.value, outType) : { raw: '', note: '' };
      exp.got = e; exp.n.textContent = e.bad || e.note || ''; exp.w.classList.toggle('bad', !!e.bad); fit(exp.t); fit(note.t);
      ok = ok && !e.bad;
      save.disabled = go.disabled = !ok; if (ask) ask.disabled = rows.some((r) => r.got.bad);
      return ok;
    };
    let ask = null;
    const inputs = () => rows.map((r) => ({ name: r.p.name, type: r.type, rawValue: r.got.raw }));
    if (state.current.solution && state.current.solution.verified) {
      ask = el('button', 'btn small', "Use the stored solution's answer"); ask.type = 'button';
      ask.onclick = async () => {
        ask.disabled = true; exp.n.textContent = 'Asking the stored solution...';
        let a;
        try { a = await api('api/answer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ problemId: state.current.id, inputs: inputs() }) }); }
        catch (e) { a = { error: e.message }; }
        if (!box.isConnected) return;
        if (a.expected != null) exp.t.value = a.expected;
        check();
        if (a.error) { exp.n.textContent = a.error; exp.w.classList.add('bad'); }
      };
      exp.w.insertBefore(ask, exp.n);
    }
    const bar = el('div', 'tf-bar'), save = el('button', 'btn', 'Save'), go = el('button', 'btn primary', 'Save and run'), no = el('button', 'btn ghost', 'Cancel');
    [save, go, no].forEach((b) => { b.type = 'button'; });
    const store = async (run) => {
      if (!check()) return;
      const before = new Set((state.current.customCases || []).map((c) => c.caseId));
      const body = { inputs: inputs(), expected: exp.got.raw || '', note: note.t.value.trim() };
      this.form = null;
      const ok = await this.act(f.id != null ? Object.assign({ action: 'update', caseId: f.id }, body) : Object.assign({ action: 'add' }, body));
      if (!ok) { this.form = f; this.paint(); return; }
      const made = f.id != null ? f.id : ((state.current.customCases || []).find((c) => !before.has(c.caseId)) || {}).caseId;
      const run0 = this.run(); delete run0.by['custom-' + made];
      this.sync();
      if (made != null) { this.select('custom-' + made); this.showCell(); }
      if (run) runCode('all');
    };
    save.onclick = () => store(false); go.onclick = () => store(true); no.onclick = () => this.close();
    bar.append(go, save, no, el('span', 'tp-more', 'Ctrl+Enter saves and runs'));
    box.append(bar);
    box.oninput = check;
    box.onsubmit = (e) => e.preventDefault();
    box.onkeydown = (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); store(true); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); }
      e.stopPropagation();
    };
    setTimeout(() => { if (!box.isConnected) return; check(); rows[0].t.focus(); if (f.fresh) rows[0].t.select(); }, 0);
    return box;
  },

  manyForm() {
    const d = state.current, params = this.params(), outType = d.cases[0].outputType || '', box = el('div', 'tf');
    box.append(this.head('Paste many tests', '', params.map((p) => p.name).join(', ') + (outType ? ', then the expected value if you know it' : '')));
    const ta = el('textarea', 'tf-many'); ta.spellcheck = false; ta.setAttribute('aria-label', 'Tests');
    ta.value = state.bulkText != null ? state.bulkText : CasesIO.template(d.cases[0]);
    const status = el('p', 'tf-note'); status.setAttribute('role', 'status');
    const bar = el('div', 'tf-bar'), save = el('button', 'btn primary', 'Add'), no = el('button', 'btn ghost', 'Cancel');
    let parsed = { cases: [], error: null };
    const n = (k) => k + (k === 1 ? ' test' : ' tests');
    const check = () => {
      state.bulkText = ta.value;
      parsed = CasesIO.parse(ta.value, params, outType);
      box.classList.toggle('bad', !!parsed.error);
      status.textContent = parsed.error || (parsed.cases.length ? n(parsed.cases.length) + ' ready to add.' : 'Nothing to add yet.');
      save.disabled = !!parsed.error || !parsed.cases.length;
      save.textContent = parsed.cases.length ? 'Add ' + n(parsed.cases.length) : 'Add';
    };
    save.onclick = async () => {
      check();
      if (save.disabled) return;
      const count = parsed.cases.length, had = new Set((d.customCases || []).map((c) => c.caseId));
      this.form = null;
      if (!(await this.act({ action: 'add-many', cases: parsed.cases }))) { this.form = { kind: 'many' }; this.paint(); return; }
      state.bulkText = null;
      const made = (state.current.customCases || []).find((c) => !had.has(c.caseId));
      this.undo = { text: n(count) + (count === 1 ? ' was added.' : ' were added.') };
      if (made) { this.key = 'custom-' + made.caseId; this.paintStrip(); this.showCell(); }
      this.paint();
    };
    no.onclick = () => { state.bulkText = null; this.close(); };
    ta.oninput = check;
    ta.onkeydown = (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save.click(); }
      if (e.key === 'Escape') { e.preventDefault(); this.close(); }
      e.stopPropagation();
    };
    const help = el('details', 'tf-help'), ex = d.cases[0], v = (i) => (ex.inputs[i] ? ex.inputs[i].rawValue : '...'), out = ex.expectedRaw || '...';
    help.append(el('summary', null, 'What it can read'), el('pre', null,
      'JSON objects. expected and note may be left out:\n  [ {' + params.map((p, i) => '"' + p.name + '": ' + v(i)).join(', ') + ', "expected": ' + out + '} ]\n\n' +
      'JSON lists, the inputs in order, then the expected value:\n  [ [' + params.map((p, i) => v(i)).join(', ') + ', ' + out + '] ]\n\n' +
      'One value on each line, an empty line between tests:\n' + params.map((p, i) => '  ' + v(i)).join('\n') + '\n  ' + out + '\n\n' +
      'Copied from a statement:\n  Input: ' + params.map((p, i) => p.name + ' = ' + v(i)).join(', ') + '\n  Output: ' + out));
    bar.append(save, no, el('span', 'tp-more', 'Ctrl+Enter adds'));
    box.append(ta, status, bar, help);
    setTimeout(() => { if (box.isConnected) { check(); ta.focus(); } }, 0);
    return box;
  },

  /* ------------------------------------------------ an input Random found */
  random(out) { this.form = null; this.found = out; this.undo = null; this.key = null; Bench.dock('tests'); this.paintStrip(); this.paint(); },
  foundCard() {
    const o = this.found, b = el('div', 'tp');
    if (o.error) { b.append(this.head('Random could not run', 'fail'), this.errorBox(o.error)); return b; }
    if (!o.failed) {
      b.append(this.head('No difference found', 'pass', 'Your code agreed with the stored solution on ' + o.checked + ' random inputs' +
        (o.skipped ? '. ' + o.skipped + ' more broke a rule of the problem and were skipped' : '')));
      b.append(el('p', 'tp-note', 'This is evidence, not proof: the inputs are random, not chosen to be hard.' + (o.caveat ? ' ' + o.caveat : '')));
      return b;
    }
    const inputs = (o.inputValues || []).map((v, i) => ({ name: (o.inputNames || [])[i], type: (o.inputTypes || [])[i], rawValue: v }));
    const head = this.head(o.crash ? 'Your code failed on this input' : 'This input gives a different answer', 'fail', 'Random input ' + o.checked), acts = el('div', 'tp-acts');
    const keep = el('button', 'btn small', 'Keep it as a test');
    keep.onclick = async () => {
      const had = new Set((state.current.customCases || []).map((c) => c.caseId));
      keep.disabled = true;
      if (!(await this.act({ action: 'add', inputs, expected: o.crash ? '' : o.expected, note: 'Found by Random' }))) return;
      const made = (state.current.customCases || []).find((c) => !had.has(c.caseId));
      if (made) { this.select('custom-' + made.caseId); this.showCell(); }
    };
    if (state.lang === 'python') {
      const re = el('button', 'btn small primary', 'Replay');
      re.onclick = () => Replay.open({ inputs, expected: o.crash ? '' : o.expected, label: 'the random input' });
      acts.append(re);
    }
    acts.append(keep); head.append(acts); b.append(head);
    if (inputs.length) inputs.forEach((i) => b.append(this.io(i.name, i.rawValue))); else b.append(this.io('Input', o.input));
    if (o.crash) b.append(this.errorBox(o.got));
    else { const [a, c] = Differ.pair(o.expected, o.got); b.append(this.io('Expected', '', a, 'want'), this.io('Yours', '', c, 'got')); }
    return b;
  },
};
