/* shell.js: what is around every page. The way back from a problem, its place and
 * its neighbours, dialogs that open from what you pressed, tooltips, the small
 * messages, the topic signs, and the sheet of keyboard shortcuts.
 *
 * It watches the page rather than being called: views.js and app.js do not know
 * it exists. Loaded before app.js; borrows $, el, state and friends at call time. */
'use strict';

const Shell = {
  from: null,            // the page the open problem was reached from: {view, topic, title}
  last: null,            // the last page that was showing
  pressed: null,         // where the last press was, for things that open out of it

  NAMES: { today: 'City', path: 'City', machines: 'Machines', problems: 'Problems', learn: 'Study', study: 'Study', find: 'Find' },

  wire() {
    document.addEventListener('pointerdown', (e) => { this.pressed = { x: e.clientX, y: e.clientY, at: Date.now() }; }, true);

    /* which page is showing is written on the nav; read it from there */
    new MutationObserver(() => this.moved()).observe($('#nav'), { subtree: true, attributeFilter: ['aria-pressed'] });
    new MutationObserver(() => this.placed()).observe($('#position'), { childList: true });
    new MutationObserver(() => this.themed()).observe(document.documentElement, { attributeFilter: ['data-theme', 'class'] });

    $('#backBtn').onclick = () => this.back();
    $('#place').onclick = () => this.openPlace();
    $('#helpBtn').onclick = () => Help.open();
    /* app.js steps through the list; a problem that is not in it steps through its topic */
    $('.stepper').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !this.byTopic()) return;
      e.stopPropagation();
      this.step(b.id === 'nextBtn' ? 1 : -1);
    }, true);
    document.addEventListener('keydown', (e) => this.key(e), true);
    Tip.wire();
    this.themed(); this.moved();
  },

  key(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || !$('#modal').hidden) return;
    if (e.target.matches('input,textarea,select,[contenteditable]') || e.target.closest('.CodeMirror')) return;
    if (e.key === '?') { e.preventDefault(); e.stopPropagation(); Help.open(); return; }
    if (state.studyOpen && Study.key(e)) { e.stopPropagation(); return; }
    if ((e.key === 'j' || e.key === 'k') && this.byTopic()) { e.stopPropagation(); this.step(e.key === 'j' ? 1 : -1); }
  },

  /* -------------------------------------------------- the way back, the place */
  moved() {
    const now = View.current();
    if (now === 'solve') {
      if (this.last) this.from = this.last;
    } else {
      this.last = { view: now, topic: state.topic || '', node: state.pathNode || state.wallNode || state.learnNode || '' };
      if (now === 'study' && Study.current && Study.current.slug === state.topic) this.last.title = Study.current.title;
    }
    const from = this.from || this.home();
    $('#backBtn').hidden = now !== 'solve';
    $('#backTo').textContent = this.NAMES[from.view];
    $('#backBtn').title = 'Back to ' + (from.title || { today: 'the city', path: 'the building', machines: 'the machines' }[from.view] || this.NAMES[from.view]);
    this.placed();
  },

  /* a problem opened by its address goes back to whichever home was used last */
  home() { return { view: Wall.on() ? 'machines' : 'today' }; },

  back() {
    const f = this.from || this.home();
    if (f.view === 'problems') Motion.back(() => Browse.show());
    else if (f.view === 'study') f.topic ? Study.open(f.topic) : Study.openIndex();
    else if (f.view === 'find') Finder.open();
    else if (f.view === 'machines') Wall.show(f.node || '');
    else if (f.view === 'learn') Learn.show(f.node || '');
    else if (f.view === 'path') Motion.back(() => Path.show(f.node || undefined));
    else Motion.back(() => Today.show());
  },

  inList() { return !!state.current && state.items.some(p => p.id === state.current.id); },
  topicPlace() { return (state.current && state.current.path) || null; },
  /* the list wins when you came from it; otherwise the topic the problem belongs to */
  byTopic() {
    if (View.current() !== 'solve' || !this.topicPlace()) return false;
    if (state.mock && state.mock.active) return false;
    return !this.inList() || !(this.from && this.from.view === 'problems');
  },

  placed() {
    const box = $('#place'), p = this.topicPlace();
    if (View.current() !== 'solve' || !state.current) { box.hidden = true; return; }
    box.textContent = '';
    if (this.byTopic()) {
      const where = p.index != null && p.total ? (p.index + 1) + ' of ' + p.total : '';
      box.append(el('b', null, p.title), el('span', null, where));
      box.title = 'Open ' + p.title + ' in the city';
      $('#prevBtn').disabled = !p.prev; $('#nextBtn').disabled = !p.next;
      $('#prevBtn').title = p.prev ? 'Previous: ' + cleanTitle(p.prev.title) : 'This is the first one';
      $('#nextBtn').title = p.next ? 'Next: ' + cleanTitle(p.next.title) : 'This is the last one';
    } else if (this.inList()) {
      const at = state.items.findIndex(x => x.id === state.current.id);
      box.append(el('b', null, hasFilters() ? 'Your filters' : 'All problems'), el('span', null, (at + 1).toLocaleString() + ' of ' + state.total.toLocaleString()));
      box.title = 'Back to the list';
      $('#prevBtn').disabled = at <= 0; $('#nextBtn').disabled = at + 1 >= state.total;
      $('#prevBtn').title = 'Previous problem in the list  (k)'; $('#nextBtn').title = 'Next problem in the list  (j)';
    }
    box.hidden = !box.childNodes.length;
    Recent.add({ k: 'problem', id: state.current.id, title: cleanTitle(state.current.title) || state.current.id, company: state.current.company || '' });
  },
  openPlace() { this.byTopic() ? Motion.back(() => Path.show(this.topicPlace().node)) : Motion.back(() => Browse.show()); },
  step(by) {
    const p = this.topicPlace(), to = p && (by > 0 ? p.next : p.prev);
    if (!to) return;
    Motion.dir = by;
    openProblem(to.id);
  },

  themed() {
    const t = document.documentElement.dataset.theme;
    $('#themeFace').textContent = t === 'light' ? 'Day' : t === 'dark' ? 'Night' : 'Auto';
    $('#themeBtn').title = t === 'light' ? 'Always day. Press for night.' : t === 'dark' ? 'Always night. Press to follow your device.' : 'Day or night, as your device is set. Press to choose.';
    const c = getComputedStyle(document.documentElement).getPropertyValue(View.current() === 'solve' ? '--bg' : '--ground').trim();
    if (t) document.querySelectorAll('meta[name="theme-color"]').forEach(m => { m.content = c; });
  },

  /* one line at the bottom of the screen that leaves by itself */
  say(text) {
    let s = $('#say');
    if (!s) { s = el('div'); s.id = 'say'; s.setAttribute('role', 'status'); document.body.append(s); }
    s.textContent = text; s.hidden = false;
    Motion.play(s, [{ transform: 'translate(-50%,80px)' }, { transform: 'translate(-50%,0)' }], { duration: 260 });
    clearTimeout(this.saying);
    this.saying = setTimeout(() => { s.hidden = true; }, 5000);
  },
};

/* ------------------------------------------------------- what you had open */
const Recent = {
  KEY: 'fp:recent',
  all() { try { return JSON.parse(localStorage.getItem(this.KEY) || '[]'); } catch (e) { return []; } },
  add(it) {
    const id = it.k + ':' + it.id;
    const list = this.all().filter(x => x.k + ':' + x.id !== id);
    list.unshift(it);
    try { localStorage.setItem(this.KEY, JSON.stringify(list.slice(0, 14))); } catch (e) { /* private mode */ }
  },
};

/* ----------------------------------------------------------------- dialogs */
/* A dialog comes out of whatever was pressed and goes back into it. It is closed
   the moment you say so: what you see leaving is a copy nobody can press. */
const Dialog = {
  card: null, home: null, spot: null,

  /* where it comes from: the press, or the thing that had the keys */
  origin(from) {
    if (from && from.getClientRects().length) { const r = from.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    if (Shell.pressed && Date.now() - Shell.pressed.at < 700) return Shell.pressed;
    return null;
  },
  frames(card, spot) {
    const r = card.getBoundingClientRect();
    if (!spot) return [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }];
    const dx = spot.x - (r.left + r.width / 2), dy = spot.y - (r.top + r.height / 2);
    return [{ opacity: 0, transform: 'translate(' + dx * .5 + 'px,' + dy * .5 + 'px) scale(.5)' }, { opacity: 1, offset: .12 }, { opacity: 1, transform: 'none' }];
  },
  open(card, from) {
    const m = $('#modal'), again = !m.hidden;
    if (!again) this.home = document.activeElement;
    m.textContent = ''; m.append(card); m.hidden = false;
    this.card = card; this.spot = this.origin(from) || (again ? this.spot : null);
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true');
    const h = card.querySelector('h2');
    if (h && !card.hasAttribute('aria-label')) card.setAttribute('aria-label', h.textContent);
    if (card.tabIndex < 0) card.tabIndex = -1;
    if (!again) Motion.play(card, this.frames(card, this.spot), { duration: 260 });
    if (!card.contains(document.activeElement)) card.focus({ preventScroll: true });
    m.onpointerdown = (e) => { if (e.target === m) this.close(); };
    m.onkeydown = (e) => {
      if (e.key !== 'Tab') return;
      const all = [...card.querySelectorAll('a[href],button:not(:disabled),input,select,textarea,summary,[tabindex="0"]')].filter(n => n.getClientRects().length);
      if (!all.length) return;
      const first = all[0], end = all[all.length - 1], at = document.activeElement;
      if (e.shiftKey && (at === first || at === card)) { e.preventDefault(); end.focus(); }
      else if (!e.shiftKey && at === end) { e.preventDefault(); first.focus(); }
    };
  },
  close() {
    const m = $('#modal'), card = this.card;
    if (m.hidden) return;
    const r = card && card.isConnected && Motion.on ? card.getBoundingClientRect() : null;
    m.hidden = true; m.textContent = ''; this.card = null;
    if (r) {
      card.inert = true; card.removeAttribute('role');
      card.classList.add('leaving');
      Object.assign(card.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      document.body.append(card);
      const f = this.frames(card, this.spot).reverse().map(x => { const y = Object.assign({}, x); delete y.offset; return y; });
      const a = Motion.play(card, f, { duration: 150, easing: 'cubic-bezier(.5,0,.9,.4)', fill: 'forwards' });
      if (a) a.finished.then(() => card.remove(), () => card.remove()); else card.remove();
    }
    if (this.home && this.home.isConnected && this.home !== document.body) this.home.focus({ preventScroll: true });
    this.home = null;
  },
  /* a question with two answers, instead of the browser's own box */
  ask(title, lines, yes, no, careful) {
    return new Promise((done) => {
      const box = el('div', 'modal-card ask');
      box.append(el('h2', null, title));
      [].concat(lines).forEach(t => box.append(el('p', null, t)));
      const bar = el('div', 'rowbtns');
      const a = el('button', 'btn primary', yes), b = el('button', 'btn', no);
      let said = false;
      a.onclick = () => { said = true; this.close(); done(true); };
      b.onclick = () => this.close();
      bar.append(a, b); box.append(bar);
      this.open(box);
      (careful ? b : a).focus();                        // what cannot be undone is not one Enter away
      const gone = new MutationObserver(() => { if ($('#modal').hidden || !$('#modal').contains(box)) { gone.disconnect(); if (!said) done(false); } });
      gone.observe($('#modal'), { childList: true, attributes: true });
    });
  },
};
function openModal(card, from) { Dialog.open(card, from); }
function closeModal() { Dialog.close(); }

/* ---------------------------------------------------------------- tooltips */
/* The title of anything, in the site's own hand and without the long wait. */
const Tip = {
  on: null, quiet: null, text: '', timer: null, box: null,
  wire() {
    if (matchMedia('(hover:none)').matches) return;
    this.box = el('div'); this.box.id = 'tip'; this.box.hidden = true;
    document.body.append(this.box);
    document.addEventListener('pointerover', (e) => this.over(e.target.closest && e.target.closest('[title]')));
    document.addEventListener('pointerout', (e) => {
      if (this.quiet && !this.quiet.contains(e.relatedTarget)) this.quiet = null;          // pressed: no more words about it until you come back
      if (this.on && !this.on.contains(e.relatedTarget)) this.drop();
    });
    document.addEventListener('pointerdown', () => { this.quiet = this.on; this.drop(); }, true);
    document.addEventListener('keydown', () => this.drop(), true);
    document.addEventListener('scroll', () => this.drop(), true);
  },
  over(n) {
    if (!n || n === this.on || n === this.quiet || !n.title) return;
    if (Shell.pressed && Date.now() - Shell.pressed.at < 700) return;       // the page moved under the pointer; the pointer did not
    this.drop();
    this.on = n; this.text = n.title;
    if (!n.textContent.trim() && !n.getAttribute('aria-label')) n.setAttribute('aria-label', n.title);
    n.removeAttribute('title');                         // or the browser shows its own as well
    this.timer = setTimeout(() => this.show(), 380);
  },
  show() {
    if (!this.on || !this.on.isConnected) return;
    const b = this.box, r = this.on.getBoundingClientRect();
    b.textContent = this.text; b.hidden = false;
    const w = b.offsetWidth, h = b.offsetHeight;
    const x = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    const y = r.bottom + 8 + h > innerHeight ? r.top - h - 8 : r.bottom + 8;
    b.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(Math.max(8, y)) + 'px)';
  },
  drop() {
    clearTimeout(this.timer);
    if (this.on && !this.on.title) this.on.title = this.text;
    this.on = null;
    if (this.box) this.box.hidden = true;
  },
};

/* ------------------------------------------------------------- topic signs */
/* A topic's machine as its sign: still when small, one full turn when it opens a chapter. */
const Sign = {
  map: null,                       // chapter slug -> topic {id, title}
  nodes: [],
  async load() {
    if (this.map) return this.map;
    const r = await api('api/roadmap');
    this.nodes = r.nodes || [];
    const map = {}, own = {};
    this.nodes.forEach(n => (n.chapters || []).forEach((c, i) => {
      if (!map[c.slug] || (i === 0 && !own[c.slug])) map[c.slug] = n;
      if (i === 0) own[c.slug] = true;
    }));
    return (this.map = map);
  },
  draw(cv, id, p) {
    const m = Machines.M[id];
    if (!m) return;
    const css = getComputedStyle(cv), px = Math.min(2, devicePixelRatio || 1), size = cv.clientWidth || cv.width;
    const v = (n) => css.getPropertyValue(n).trim();
    if (cv.width !== Math.round(size * px)) cv.width = cv.height = Math.round(size * px);
    const c = cv.getContext('2d'), g = Machines.pen, s = cv.width / 116;
    const keep = [g.c, g.pal, g.solid, g.W, g.H, g.lw, g.strip, Machines.C.ink, Machines.C.white];
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
    c.save(); c.translate(cv.width / 2, cv.height / 2); c.scale(s, s);
    c.beginPath(); c.rect(-50, -50, 100, 100); c.clip();
    Object.assign(g, { c: c, solid: true, W: 100, H: 100, lw: 1.6, strip: null,
      pal: { red: v('--sign') || v('--ground-lo'), pink: v('--sign') || v('--ground-lo'), blue: v('--ink'), yel: v('--line-strong'), white: v('--raised-2'), bg: v('--board'), a: v('--ink'), b: v('--sign') || v('--ground-lo'), c: v('--line-strong'), t: v('--ink') } });
    Machines.C.ink = v('--ink'); Machines.C.white = v('--raised-2');
    m.draw(g, m.pose ? m.pose(p) : Machines.pose(m, p));
    [g.c, g.pal, g.solid, g.W, g.H, g.lw, g.strip, Machines.C.ink, Machines.C.white] = keep;
    c.restore();
  },
  small(id) {
    const cv = el('canvas', 'sign'); cv.setAttribute('aria-hidden', 'true');
    requestAnimationFrame(() => { if (cv.isConnected) this.draw(cv, id, Machines.M[id] ? Machines.M[id].rest : 0); });
    return cv;
  },
  /* the opening figure of a chapter */
  figure(node) {
    const m = Machines.M[node.id];
    if (!m) return null;
    const fig = el('figure', 'machine'), cv = el('canvas'), cap = el('figcaption', null, m.how), btn = el('button', 'linkbtn', 'Run it');
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', node.title + ': ' + m.how);
    let raf = 0, t0 = 0;
    const still = () => { cancelAnimationFrame(raf); raf = 0; btn.textContent = 'Run it'; this.draw(cv, node.id, m.rest); };
    const tick = (now) => {
      if (!cv.isConnected) return;
      const p = (now - t0) / (m.T * 1000);
      if (p >= 1) { still(); return; }
      this.draw(cv, node.id, (m.rest + p) % 1);
      raf = requestAnimationFrame(tick);
    };
    btn.onclick = () => { if (raf) { still(); return; } t0 = performance.now(); btn.textContent = 'Stop'; raf = requestAnimationFrame(tick); };
    cap.append(' ', btn);
    fig.append(cv, cap);
    const ready = document.fonts && document.fonts.load ? document.fonts.load('800 20px Archivo') : Promise.resolve();
    ready.catch(() => {}).then(() => { if (cv.isConnected) still(); });
    new MutationObserver((_, o) => { if (!cv.isConnected) o.disconnect(); else if (!raf) still(); })
      .observe(document.documentElement, { attributeFilter: ['class', 'data-theme'] });
    return fig;
  },
};

/* ---------------------------------------------------------------- the keys */
const Help = {
  /* [place, the views it belongs to, [[keys, what]]]. Another script may push its own. */
  GROUPS: [
    ['Anywhere', '', [['Ctrl K', 'Go to anything'], ['h', 'City'], ['m', 'Machines'], ['b', 'Problems'], ['s', 'Study'], ['f', 'Find a problem from its text'],
      ['p', 'The topic you are on'], ['t', 'Timer'], ['?', 'This sheet'], ['Esc', 'Close, or go back']]],
    ['Problems', 'problems', [['/', 'Search'], ['j  k', 'Down and up the list'], ['Enter', 'Open the problem'], ['r', 'Reverse the order'], ['x', 'Remove the last filter']]],
    ['Solving', 'solve', [['j  k', 'Next and previous problem'], ['/', 'Problems, beside the editor'], ['z', 'Only the problem and the editor'],
      ['Ctrl S', 'Save now'], ['Ctrl Enter', 'Run the tests'], ['Alt Enter', 'Run the code as it is'], ['Ctrl Shift S', 'Submit'], ['Ctrl Shift Enter', 'Scratch'],
      ['Ctrl J', 'Show or hide the results'], ['Ctrl \\', 'Show or hide the problem']]],
    ['Replay', 'solve', [['F10', 'One step forward'], ['F9', 'One step back'], ['F8', 'The next change of a variable']]],
    ['Editor', 'solve', [['F1', 'Every action, by name'], ['F2', 'Rename a variable'], ['Ctrl Space', 'Suggest'], ['Ctrl .', 'Quick fix'], ['Ctrl Shift Space', 'Show the arguments'], ['Ctrl F', 'Find'], ['Ctrl H', 'Find and replace'],
      ['Ctrl G', 'Next match'], ['Ctrl /', 'Comment the line'], ['Alt ↑ ↓', 'Move the line'], ['Ctrl Shift K', 'Delete the line'],
      ['Ctrl Alt V', 'Vim on or off'], ['Ctrl Alt R', 'Relative line numbers']]],
    ['Vim', 'solve', [[':w', 'Save. Settings can make it run the tests too'], ['gcc', 'Comment, also gc and a motion'], ['ysiw"', 'Surround a word'], ["ds(  cs'\"", 'Remove or change what surrounds it'], ['] d  [ d', 'Next and previous error'],
      ['y  d  p', 'Use the system clipboard'], [':%s/a/b/g', 'Replace everywhere']]],
    ['Learn', 'learn', [['←  →', 'Step through the picture'], ['Space', 'Play or pause it'], ['1 to 4', 'How well you know it'], ['n', 'Next topic'], ['Esc', 'Back to all topics']]],
    ['Study', 'study', [['j  k', 'Next and previous section'], ['n', 'Next chapter'], ['/', 'Filter the chapters']]],
    ['Drill', '', [['1 to 4', 'Pick an answer'], ['Enter', 'Next one']]],
  ],
  keys(text) {
    const k = el('span', 'keys');
    text.split('  ').forEach(chord => {
      const c = el('span');
      (/^[:\]\[a-z][^ ]+$/i.test(chord) && !/^(Enter|Esc)$/.test(chord) ? [chord] : / to /.test(chord) ? [chord] : chord.split(' ')).forEach(x => c.append(el('kbd', null, x)));
      k.append(c);
    });
    return k;
  },
  open() {
    const box = el('div', 'modal-card help'), now = View.current();
    const top = el('div', 'card-head');
    const x = el('button', 'btn', 'Close'); x.onclick = () => closeModal();
    top.append(el('h2', null, 'Keys'), x);
    box.append(top);
    const cols = el('div', 'help-cols');
    this.GROUPS.slice().sort((a, b) => (b[1] === now) - (a[1] === now)).forEach(([name, view, rows]) => {
      const g = el('section', view === now ? 'here' : '');
      g.append(el('h3', null, name));
      const dl = el('dl');
      rows.forEach(([k, what]) => { const r = el('div'), dt = el('dt'); dt.append(this.keys(k)); r.append(el('dd', null, what), dt); dl.append(r); });
      g.append(dl); cols.append(g);
    });
    box.append(cols);
    const env = $('#env');
    if (state.env) box.append(el('p', 'help-foot', 'Your code runs here ' + (env.textContent || state.env.sandbox) + '. Progress is kept in ' + (state.env.progressDb || 'the server') + '.'));
    openModal(box, $('#helpBtn'));
  },
};

document.addEventListener('DOMContentLoaded', () => Shell.wire());

/* ------------------------------------------------------------ the colour sets */
/* The button in the top bar wears the set that is on. Its list stays open while you try them:
   each choice opens out from where you pressed. */
const Colours = {
  wire() {
    this.btn = $('#setBtn'); this.btn.onclick = () => (this.box ? this.shut() : this.open()); this.face();
    addEventListener('paint', () => { this.face(); Shell.themed(); });
  },
  face() {
    $('#setFace').textContent = Paint.name; this.btn.title = 'Colours: ' + Paint.name + '. Press to change.'; this.btn.setAttribute('aria-label', 'Colours, ' + Paint.name);
    if (this.box) this.box.querySelectorAll('button').forEach((b, i) => { b.setAttribute('aria-checked', String(i === Paint.at)); b.tabIndex = i === Paint.at ? 0 : -1; });
  },
  wear(i, from) { if (i !== Paint.at) Motion.theme(() => Paint.use(i), from || this.btn, true); },
  /* a few of its buildings on its own ground, by day and by night */
  scene(s) {
    const c = el('span', 'set-scene'); c.setAttribute('aria-hidden', 'true');
    [[(s.cityDay || s.day).ground, s.hues, 'day'], [s.night.ground, s.huesN, 'night']].forEach(([g, h, k]) => { const half = el('i', k); half.style.background = g; ['yel', 'red', 'sky', 'green', 'blue'].forEach((n, j) => { const b = el('b'); b.style.background = h[n]; b.style.height = [20, 30, 15, 25, 34][k === 'day' ? j : 4 - j] + 'px'; half.append(b); }); c.append(half); });
    return c;
  },
  open() {
    const box = this.box = el('div'); box.id = 'setPop'; box.setAttribute('role', 'menu'); box.setAttribute('aria-label', 'Colours');
    Paint.SETS.forEach((s, i) => {
      const b = el('button', 'set-one'), w = el('span', 'set-words'); w.append(el('b', null, s.name), el('small', null, s.say)); b.append(this.scene(s), w); b.setAttribute('role', 'menuitemradio');
      b.onclick = () => this.wear(i, b); box.append(b);
    });
    box.onkeydown = (e) => {
      const all = [...box.children], at = all.indexOf(document.activeElement), to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
      if (to !== undefined) { e.preventDefault(); all[(to + all.length) % all.length].focus(); }
      if (e.key === 'Escape') { e.preventDefault(); this.shut(true); }
      e.stopPropagation();
    };
    document.body.append(box); this.face(); this.btn.setAttribute('aria-expanded', 'true');
    const r = this.btn.getBoundingClientRect(); box.style.top = r.bottom + 8 + 'px'; box.style.left = Math.max(10, Math.min(innerWidth - box.offsetWidth - 10, r.left + r.width / 2 - box.offsetWidth / 2)) + 'px';
    box.children[Paint.at].focus({ preventScroll: true });
    this.away = (e) => { if (!box.contains(e.target) && !this.btn.contains(e.target)) this.shut(); };
    document.addEventListener('pointerdown', this.away, true); addEventListener('resize', this.gone = () => this.shut());
  },
  shut(back) {
    if (!this.box) return;
    this.box.remove(); this.box = null; this.btn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', this.away, true); removeEventListener('resize', this.gone); if (back) this.btn.focus();
  },
};
document.addEventListener('DOMContentLoaded', () => Colours.wire());
