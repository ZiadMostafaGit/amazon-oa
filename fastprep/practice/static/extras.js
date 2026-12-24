/* extras.js: the things you can open from anywhere: the mock OA, the pattern
 * drill, and the search palette (Ctrl+K). The dialog they open in is shell.js. */
'use strict';

/* ------------------------------------------------------------------ mock OA */
const Mock = {
  KEY: 'fp:mock',
  timer: null,

  get() { try { return JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch (e) { return null; } },
  set(m) { try { m ? localStorage.setItem(this.KEY, JSON.stringify(m)) : localStorage.removeItem(this.KEY); } catch (e) { /* private */ } },
  active() { const m = this.get(); return !!(m && m.active); },
  left() { const m = this.get(); return m ? Math.max(0, m.end - Date.now()) : 0; },
  leftText() {
    const s = Math.floor(this.left() / 1000);
    return Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  },

  async start() {
    const go = await Dialog.ask('Mock OA', ['Two Amazon problems and one clock of 90 minutes. The clock does not stop, even if you close the page.',
      'Hints, topics and solutions are put away until you finish. You can submit as often as you like; your best submission counts.'], 'Start the clock', 'Not now');
    if (!go) return;
    let m;
    try { m = await api('api/mock'); if (m.error) throw new Error(m.error); }
    catch (e) { Shell.say('The mock OA could not start: ' + e.message); return; }
    const now = Date.now();
    this.set({ active: true, problems: m.problems, start: now, end: now + m.minutes * 60000, results: {} });
    this.wire();
    this.goTo(0);
  },

  async goTo(i) {
    const m = this.get(); if (!m) return;
    if (state.current && state.current.id === m.problems[i].id && View.current() === 'solve') return;
    await openProblem(m.problems[i].id);
  },

  record(id, label, passed, total) {
    const m = this.get(); if (!m || !m.active) return;
    const prev = m.results[id];
    // keep the best submission, like a real OA
    if (!prev || passed / Math.max(1, total) >= prev.passed / Math.max(1, prev.total)) {
      m.results[id] = { label: label, passed: passed, total: total, at: Date.now() - m.start };
    }
    this.set(m); this.paintBar();
  },

  async askFinish() {
    const m = this.get(); if (!m) return;
    const open = m.problems.filter(p => !m.results[p.id]).length;
    const ok = await Dialog.ask('Finish now?', this.leftText() + ' is left. ' +
      (open === 2 ? 'Neither problem has been submitted.' : open === 1 ? 'One problem has not been submitted.' : 'Both problems have been submitted.'), 'Finish', 'Keep going', true);
    if (ok) this.finish(false);
  },

  finish(auto) {
    const m = this.get(); if (!m) return;
    m.active = false; m.finishedAt = Date.now(); this.set(m); state.mock = m;
    document.body.classList.remove('mocking');
    clearInterval(this.timer);
    $('#mockBar').hidden = true;
    const box = el('div', 'modal-card mock-end');
    const full = m.problems.filter(p => (m.results[p.id] || {}).label === 'Accepted').length;
    box.append(el('h2', null, full === 2 ? 'Both accepted' : full === 1 ? 'One of two accepted' : 'Neither accepted'));
    const used = Math.round((Math.min(m.finishedAt, m.end) - m.start) / 60000);
    box.append(el('p', null, (auto ? 'Time ran out. ' : '') + 'You used ' + used + ' of 90 minutes.'));
    const list = el('ol', 'mock-list');
    m.problems.forEach((p) => {
      const r = m.results[p.id];
      const row = el('li');
      row.append(el('span', 'floor' + (r ? (r.label === 'Accepted' ? ' solved' : ' attempted') : '')), problemLink(p.id, 'mock-t', cleanTitle(p.title)),
        el('span', 'mock-r', r ? r.label + ', ' + r.passed + ' of ' + r.total + ' tests, at ' + Math.round(r.at / 60000) + ' min' : 'Not submitted'));
      row.querySelector('a').addEventListener('click', () => closeModal());
      list.append(row);
    });
    box.append(list);
    box.append(el('p', null, full === 2 ? 'That is a pass.'
      : full === 1 ? 'In a real OA this is borderline. Look at what stopped the other one.'
      : 'The solutions are open again. Read them now and note what you missed.'));
    const bar = el('div', 'rowbtns'), ok = el('button', 'btn primary', 'Close');
    ok.onclick = () => closeModal();
    bar.append(ok); box.append(bar);
    openModal(box);
    if (state.current) { paintProblem(); if (typeof renderWorkbench === 'function') renderWorkbench(); }
  },

  wire() {
    const m = this.get();
    if (!m || !m.active) { $('#mockBar').hidden = true; document.body.classList.remove('mocking'); return; }
    state.mock = m;
    document.body.classList.add('mocking');
    $('#mockBar').hidden = false;
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      if (this.left() <= 0) return this.finish(true);
      this.paintBar(true);
    }, 1000);
    this.paintBar();
  },

  paintBar(clockOnly) {
    const m = this.get(); if (!m) return;
    state.mock = m;
    const clock = $('#mockClock'), low = this.left() < 10 * 60000;
    clock.textContent = this.leftText();
    clock.classList.toggle('low', low);
    $('#mockTime').firstElementChild.style.transform = 'scaleX(' + (this.left() / Math.max(1, m.end - m.start)).toFixed(4) + ')';
    if (clockOnly) return;
    const tabs = $('#mockTabs'); tabs.textContent = '';
    m.problems.forEach((p, i) => {
      const r = m.results[p.id], here = View.current() === 'solve' && state.current && state.current.id === p.id;
      const b = el('button', 'mocktab');
      b.setAttribute('aria-pressed', here ? 'true' : 'false');
      b.append(el('span', 'floor' + (r ? (r.label === 'Accepted' ? ' solved' : ' attempted') : '')), el('b', null, 'Problem ' + (i + 1)),
        el('span', 'mt-r', r ? (r.label === 'Accepted' ? 'Accepted' : r.passed + ' of ' + r.total + ' tests') : ''));
      b.title = cleanTitle(p.title);
      b.onclick = () => this.goTo(i);
      tabs.append(b);
    });
  },
};
function mockRecord(id, label, passed, total) { Mock.record(id, label, passed, total); }
/* the exam ends through our own question, asked before the button's older handler hears the press */
document.addEventListener('DOMContentLoaded', () => $('#mockBar').addEventListener('click', (e) => {
  if (e.target.closest('#mockFinish')) { e.stopPropagation(); Mock.askFinish(); }
}, true));

/* -------------------------------------------------------------------- drill */
const Drill = {
  KEY: 'fp:drill',
  seen: [],
  score() { try { return JSON.parse(localStorage.getItem(this.KEY) || '{"right":0,"total":0}'); } catch (e) { return { right: 0, total: 0 }; } },
  scoreText() { const s = this.score(); return s.total ? s.right + ' right of ' + s.total + ' so far.' : ''; },
  save(s) { try { localStorage.setItem(this.KEY, JSON.stringify(s)); } catch (e) { /* private */ } },

  async open() {
    let q;
    try { q = await api('api/drill?exclude=' + encodeURIComponent(this.seen.slice(-30).join(','))); if (q.error) throw new Error(q.error); }
    catch (e) { Shell.say('The drill could not start: ' + e.message); return; }
    this.seen.push(q.id);
    const box = el('div', 'modal-card drill-card-big');
    const top = el('div', 'card-head');
    const score = el('span', 'hint', this.scoreText());
    top.append(el('h2', null, 'Which technique solves this?'), score);
    box.append(top, el('div', 'drill-read', q.statement));
    const opts = el('div', 'drill-opts'), started = Date.now();
    q.options.forEach((o, i) => {
      const b = el('button', 'drill-opt'); b.append(el('kbd', null, String(i + 1)), el('span', null, o.title));
      b.onclick = () => answer(o.slug, b);
      opts.append(b);
    });
    box.append(opts);
    const after = el('div', 'drill-after'); after.hidden = true; after.setAttribute('role', 'status');
    box.append(after);
    const answer = (slug, btn) => {
      if (!after.hidden) return;
      const right = slug === q.answer;
      const s = this.score(); s.total++; if (right) s.right++; this.save(s);
      score.textContent = this.scoreText();
      opts.querySelectorAll('button').forEach((b, i) => {
        b.disabled = true;
        if (q.options[i].slug === q.answer) b.classList.add('right');
      });
      if (!right) btn.classList.add('wrong');
      after.hidden = false;
      const said = el('p');
      said.append(el('b', null, right ? 'Right.' : 'It is ' + q.answerTitle + '.'), ' ' + q.why);
      after.append(said, el('p', 'hint', 'You took ' + (n => n + (n === 1 ? ' second.' : ' seconds.'))(Math.max(1, Math.round((Date.now() - started) / 1000)))));
      const bar = el('div', 'rowbtns');
      const next = el('button', 'btn primary', 'Next one'); next.onclick = () => this.open();
      const solve = el('button', 'btn', 'Solve this problem'); solve.onclick = async () => { closeModal(); await openProblem(q.id); };
      const read = el('button', 'btn', 'Read the chapter'); read.onclick = () => { closeModal(); Study.open(q.answer); };
      const done = el('button', 'btn ghost', 'Stop'); done.onclick = () => { closeModal(); if (state.todayOpen && Today.paint) Today.paint(); };
      bar.append(next, solve, read, done);
      after.append(bar);
      next.focus();
      after.scrollIntoView({ block: 'nearest' });
    };
    box.onkeydown = (e) => {
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= q.options.length && after.hidden) { e.preventDefault(); opts.children[n - 1].click(); }
    };
    openModal(box);
  },
};

/* ----------------------------------------------------------------- Ctrl+K */
/* How well a name answers what was typed: 100 the same, 90 starts with it, down to
   about 40 for a word with a slip in it, 0 not at all. */
const Match = {
  slip(a, b) {                       // edits (insert, drop, change, swap) to turn a into the start of b
    const n = a.length, m = b.length; let pp = null, p = Array.from({ length: m + 1 }, (_, j) => j);
    for (let i = 1; i <= n; i++) {
      const c = [i];
      for (let j = 1; j <= m; j++) {
        c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], pp[j - 2] + 1);
      }
      pp = p; p = c;
    }
    return Math.min(...p);
  },
  words(s) { return String(s).toLowerCase().split(/[^a-z0-9+#]+/).filter(Boolean); },
  score(q, text, loose) {
    const t = String(text).toLowerCase(), qs = this.words(q), ts = this.words(t);
    if (!qs.length) return 0;
    if (t === q) return 100;
    if (t.startsWith(q)) return 92 - Math.min(8, (t.length - q.length) / 6);
    if (qs.every(w => ts.some(x => x.startsWith(w)))) return 80 - Math.min(8, ts.length - qs.length);
    if (t.includes(q)) return 62;
    if (!loose) return 0;
    let off = 0;
    for (const w of qs) {
      if (ts.some(x => x.startsWith(w))) continue;
      const room = w.length > 6 ? 2 : w.length > 3 ? 1 : 0;
      const d = Math.min(9, ...ts.filter(x => x[0] === w[0] || x[1] === w[0] || x[0] === w[1]).map(x => this.slip(w, x)));
      if (d > room) return 0;
      off += d;
    }
    return 52 - off * 6;
  },
};

const Palette = {
  rows: [], sel: 0, t: null, ticket: 0,

  pages() {
    return [['City', 'h', 'home today next map', () => Today.show()], ['Machines', 'm', 'home wall topics animation', () => Wall.show()], ['Problems', 'b', 'browse list all', () => Browse.show()],
      ['Learn in order', 's', 'study topics contest cards roadmap', () => Learn.show()], ['All chapters', '', 'study read lessons', () => Study.openIndex()], ['Find a problem from its text', 'f', 'paste match search', () => Finder.open()]]
      .map(([title, key, also, run]) => ({ kind: 'page', title, key, also, run }));
  },
  actions() {
    const a = [[Mock.active() ? 'Back to the mock OA' : 'Start a mock OA', '', 'exam test assessment', () => Mock.active() ? Mock.goTo(0) : Mock.start()],
      ['Pattern drill', '', 'quiz technique guess', () => Drill.open()],
      ['Set the timer', 't', 'clock countdown challenge', () => Timer.openPanel()],
      ['Start a 45 minute timer', '', 'clock countdown', () => Timer.start(45 * 60000)],
      [Look.focus ? 'Leave focus mode' : 'Focus mode', 'z', 'zen distraction', () => Look.setFocus(!Look.focus)],
      ['Change to day, night or auto', '', 'theme dark light colour color', () => $('#themeBtn').click()],
      ...Paint.SETS.map((s, i) => ['Colours: ' + s.name, '', 'theme colour color set palette ' + s.say, () => Colours.wear(i)]),
      ['Keyboard shortcuts', '?', 'keys help', () => Help.open()],
      ['Problems to solve again', '', 'review due spaced', () => this.filter('status', 'review')],
      ['Bookmarked problems', '', 'saved starred', () => this.filter('bookmarked', true)],
      ['Problems you have solved', '', 'done accepted', () => this.filter('status', 'solved')]];
    if (state.current) a.push(['Share what you solved', '', 'image picture png', () => { View.current() === 'solve' || View.leave(); Share.open(); }]);
    if (Timer.running()) a.push(['Stop the timer', '', 'reset clock', () => Timer.reset()]);
    return a.map(([title, key, also, run]) => ({ kind: 'action', title, key, also, run }));
  },
  /* Problems with one filter on, and nothing left over from before */
  filter(key, value) {
    clearFilters();
    if (state.filters[key]) state.filters[key].add(value); else state[key] = value;
    $('#q').value = key === 'q' ? value : '';
    state.sort = key === 'q' ? 'relevance' : 'priority'; state.dir = '';
    renderSortControl(); renderFilters();
    Browse.show(); reload();
  },
  recent() {
    return Recent.all().filter(r => !(state.current && r.k === 'problem' && r.id === state.current.id && View.current() === 'solve')).slice(0, 6).map(r =>
      r.k === 'problem' ? { kind: 'problem', id: r.id, title: r.title, company: r.company, run: () => openProblem(r.id) }
        : r.k === 'topic' ? { kind: 'topic', sign: r.id, title: r.title, run: () => Path.show(r.id) }
        : { kind: 'chapter', title: r.title, run: () => Study.open(r.id) });
  },
  names() {
    const t = state.topics || Study.index || { topics: [], subjects: [] };
    return {
      topics: Sign.nodes.map(n => ({ kind: 'topic', sign: n.id, title: n.title, also: (n.techniques || []).join(' '), note: n.ladder ? n.ladder.filter(p => p.status === 'solved').length + ' of ' + n.ladder.length + ' solved' : '', run: () => Path.show(n.id) })),
      chapters: t.topics.map(c => ({ kind: 'chapter', title: c.title, also: (c.covers || []).join(' '), note: c.hasArticle ? c.category : c.category + ', not written yet', run: () => Study.open(c.slug) }))
        .concat((t.subjects || []).map(s => ({ kind: 'chapter', title: s.name, note: 'Subject, ' + s.chapters.length + ' chapters', run: () => Study.openSubject(s.slug) }))),
      companies: ((state.facets && state.facets.company) || []).filter(c => !c.unset).map(c => ({ kind: 'company', company: c.value, title: 'Asked at ' + c.value, name: c.value,
        note: c.count.toLocaleString() + ' problems', run: () => this.filter('company', c.value) })),
    };
  },

  open() {
    if (!$('#modal').hidden && this.box && this.box.isConnected) { closeModal(); return; }
    const box = this.box = el('div', 'modal-card palette'); box.setAttribute('aria-label', 'Go to anything');
    const bar = el('div', 'pal-bar'), input = el('input'), list = el('div', 'pal-list');
    input.type = 'text'; input.placeholder = 'Go to a problem, topic, chapter or action'; input.autocomplete = 'off'; input.spellcheck = false;
    list.id = 'palList'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Results');
    Object.entries({ role: 'combobox', 'aria-label': 'Go to', 'aria-expanded': 'true', 'aria-controls': 'palList', 'aria-autocomplete': 'list' }).forEach(([k, v]) => input.setAttribute(k, v));
    const shut = el('button', 'btn small', 'Close'); shut.onclick = () => closeModal();
    bar.append(input, shut);
    const foot = el('p', 'pal-foot');
    [['↑ ↓', 'move'], ['Enter', 'open'], ['Ctrl Enter', 'open in a new tab'], ['Esc', 'close']].forEach(([k, w]) => { const s = el('span'); s.append(Help.keys(k), w); foot.append(s); });
    box.append(bar, list, foot);
    openModal(box, View.current() !== 'today' && $('#searchBtn').getClientRects().length ? $('#searchBtn') : null);
    input.focus();

    let nodes = [];
    const point = (scroll) => {
      nodes.forEach((n, i) => { n.classList.toggle('on', i === this.sel); n.setAttribute('aria-selected', i === this.sel ? 'true' : 'false'); });
      const n = nodes[this.sel];
      input.setAttribute('aria-activedescendant', n ? n.id : '');
      if (n && scroll) { if (this.sel === 0) list.scrollTop = 0; else n.scrollIntoView({ block: 'nearest' }); }
    };
    const paint = (groups, q) => {
      const was = this.rows[this.sel], moved = this.touched;
      list.textContent = ''; nodes = []; this.rows = [];
      groups.forEach(([name, items, busy]) => {
        if (!items.length && !busy) return;
        const g = el('div', 'pal-group'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', name);
        g.append(el('div', 'pal-name', name));
        items.forEach(it => {
          const i = this.rows.push(it) - 1, r = el('div', 'pal-row');
          r.id = 'pal' + i; r.setAttribute('role', 'option');
          r.append(it.company ? companyMark(it.company) : it.sign ? Sign.small(it.sign) : el('span', 'pal-glyph ' + it.kind), el('span', 'pal-t', it.title));
          if (it.level) r.append(el('span', 'lvl ' + it.level, pretty(it.level)));
          if (it.status) r.append(el('span', 'floor ' + it.status));
          if (it.note) r.append(el('span', 'pal-note', it.note));
          if (it.key) r.append(el('kbd', null, it.key));
          r.onclick = (e) => this.pick(i, e.ctrlKey || e.metaKey);
          r.onpointermove = () => { if (this.sel !== i) { this.sel = i; point(); } };
          nodes.push(r); g.append(r);
        });
        if (busy) g.append(el('p', 'pal-wait', 'Looking through ' + ((state.facets && state.facets.meta.total) || 0).toLocaleString() + ' problems'));
        list.append(g);
      });
      if (!this.rows.length && !groups.some(g => g[2])) {
        const none = el('div', 'pal-none');
        none.append(el('b', null, 'Nothing is called that.'), el('p', null, 'If you have the text of a problem, Find looks for it by what it says.'));
        const b = el('button', 'btn', 'Find by text'); b.onclick = () => { closeModal(); Finder.open(); $('#findText').value = q; };
        none.append(b); list.append(none);
      }
      const at = moved && was ? this.rows.findIndex(x => x.kind === was.kind && x.title === was.title && x.id === was.id) : 0;
      this.sel = Math.max(0, at);
      point();
    };

    const best = (items, q, loose, n) => items.map(it => {
      const name = Math.max(Match.score(q, it.name || it.title, loose), it.name ? Match.score(q, it.title, false) : 0);
      return [Math.max(name, it.also ? Match.score(q, it.also, false) * .7 : 0), it];
    }).filter(x => x[0] > 30).sort((a, b) => b[0] - a[0] || a[1].title.length - b[1].title.length).slice(0, n);
    const top = (scored) => scored.length ? scored[0][0] : 0;

    const update = () => {
      const q = input.value.trim().toLowerCase(), mine = ++this.ticket;
      clearTimeout(this.t); this.touched = false; this.eager = false;
      if (!q) { paint([['Recent', this.recent()], ['Pages', this.pages()], ['Actions', this.actions()]], q); return; }
      const n = this.names();
      const known = [['Pages', best(this.pages(), q, true, 3)], ['Topics', best(n.topics, q, true, 4)], ['Chapters', best(n.chapters, q, true, 5)],
        ['Companies', best(n.companies, q, true, 3)], ['Actions', best(this.actions(), q, true, 4)]].filter(g => g[1].length).sort((a, b) => top(b[1]) - top(a[1]));
      const flat = known.map(([name, s]) => [name, s.map(x => x[1])]);
      /* what you had open answers at once; the bank answers a moment later, in the same place */
      const seen = best(Recent.all().filter(r => r.k === 'problem').map(r => ({ kind: 'problem', id: r.id, title: r.title, company: r.company, run: () => openProblem(r.id) })), q, false, 3).map(x => x[1]);
      const first = !known.length || top(known[0][1]) < 60;
      const place = (items, busy) => first ? [['Problems', items, busy], ...flat] : [flat[0], ['Problems', items, busy], ...flat.slice(1)];
      paint(place(seen, q.length > 1), q);
      if (q.length < 2) return;
      this.t = setTimeout(async () => {
        let got = [], total = 0;
        try { const r = await api('api/problems?sort=relevance&q=' + encodeURIComponent(q) + '&limit=8'); got = r.items || []; total = r.total; }
        catch (e) { if (mine === this.ticket) Shell.say('Problem search did not answer: ' + e.message); }
        if (mine !== this.ticket || !box.isConnected) return;
        const probs = seen.concat(got.filter(p => !seen.some(s => s.id === p.id)).map(p => ({ kind: 'problem', id: p.id, title: cleanTitle(p.title) || p.id, company: p.company,
          level: p.difficulty, status: (p.progress || {}).status, run: () => openProblem(p.id) }))).slice(0, 8);
        if (total > probs.length) probs.push({ kind: 'page', title: 'See all ' + total.toLocaleString() + ' problems for “' + input.value.trim() + '”', run: () => this.filter('q', input.value.trim()) });
        paint(place(probs, false), q);
        if (this.eager) this.pick(this.sel);
      }, 110);
    };
    input.oninput = update;
    box.addEventListener('keydown', (e) => {
      const go = (to) => { e.preventDefault(); this.touched = true; this.sel = Math.max(0, Math.min(this.rows.length - 1, to)); point(true); };
      if (e.target !== input) return;
      if (e.key === 'ArrowDown') go(this.sel === this.rows.length - 1 ? 0 : this.sel + 1);
      else if (e.key === 'ArrowUp') go(this.sel === 0 ? this.rows.length - 1 : this.sel - 1);
      else if (e.key === 'PageDown') go(this.sel + 7);
      else if (e.key === 'PageUp') go(this.sel - 7);
      else if (e.key === 'Enter') { e.preventDefault(); if (this.rows.length) this.pick(this.sel, e.ctrlKey || e.metaKey); else this.eager = true; }
    });
    update();
    /* topics and chapters are only loaded by their own pages: fetch them for this too */
    const more = [Sign.load().catch(() => {})];
    if (!state.topics && !Study.index) more.push(api('api/topics').then(t => { state.topics = t; }).catch(() => {}));
    Promise.all(more).then(() => { if (box.isConnected && input.value.trim()) update(); });
  },
  pick(i, tab) {
    const it = this.rows[i]; if (!it) return;
    if (tab && it.kind === 'problem') { window.open(url('?id=' + encodeURIComponent(it.id)), '_blank', 'noopener'); return; }
    closeModal(); it.run();
  },
};
