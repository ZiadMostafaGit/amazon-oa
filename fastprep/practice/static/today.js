/* today.js — the page you open the site on, and the practice modes around it.
 *
 *   Today    what to solve now (the KHATT plan), what to read first, the re-solves
 *            that are owed, and where you are weak.
 *   Mock OA  two problems, 90 minutes, no hints or solutions; a report at the end.
 *   Drill    read a statement, name the technique, see why.
 *   Ctrl+K   a command palette: jump to any problem, topic or view.
 *
 * Loaded before app.js; borrows $, el, esc, api, state, openProblem, Path,
 * Study and Look from there at call time. */
'use strict';

const Today = {
  data: null,

  async show() {
    View.open('today');
    pushUrl();
    const host = $('#todayPane');
    if (!this.data) host.innerHTML = '<div class="hint pad late">Loading…</div>';
    try {
      this.data = await api('api/today');
    } catch (e) {
      host.innerHTML = '';
      host.append(el('div', 'callout warn', 'Could not load today: ' + e.message));
      return;
    }
    /* coming back to an unchanged page leaves it alone, scroll and all */
    const same = JSON.stringify([this.data, Mock.active(), Drill.scoreText()]);
    if (same !== this.painted || !host.querySelector('.today')) this.paint();
    this.painted = same;
  },

  close() { View.leave(); },

  toggle() { state.todayOpen ? this.close() : Motion.back(() => this.show()); },

  /* the title is the link and covers the row, so buttons beside it still work */
  row(p, extra) {
    const r = el('div', 'trow');
    const meta = el('span', 'trow-meta');
    if (p.difficulty) meta.append(el('span', 'diff ' + p.difficulty, pretty(p.difficulty)));
    if (extra) meta.append(el('span', 'trow-extra', extra));
    r.append(companyMark(p.company), problemLink(p.id, 'trow-title', cleanTitle(p.title)), meta);
    if (p.company) r.firstChild.title = p.company;
    return r;
  },

  /* the one thing to do now, as big as it deserves */
  hero(d) {
    const box = el('header', 'hero'), p = d.plan[0];
    const say = el('div', 'hero-say');
    if (p) {
      const days = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday' };
      say.append(el('p', 'hero-when', 'Week ' + p.week + (days[p.day] ? ', ' + days[p.day] : '')));
      const h = el('h1'); h.append(problemLink(p.id, 'hero-title', cleanTitle(p.title)));
      say.append(h);
      const meta = el('p', 'hero-meta');
      if (p.company) meta.append(companyLabel(p.company));
      if (p.difficulty) meta.append(el('span', 'diff ' + p.difficulty, pretty(p.difficulty)));
      if (p.label) meta.append(el('span', null, p.label));
      say.append(meta);
    } else {
      say.append(el('h1', 'hero-title', 'The whole plan is solved'));
    }
    const acts = el('div', 'hero-acts');
    if (p) acts.append(problemLink(p.id, 'btn primary big', p.tried ? 'Continue' : 'Solve it'));
    if (d.read) {
      const b = el('button', 'btn big', (d.read.status === 'reading' ? 'Keep reading ' : 'Read ') + d.read.title + (d.read.status === 'reading' ? '' : ' first'));
      b.onclick = () => Study.open(d.read.slug);
      acts.append(b);
    }
    say.append(acts);
    box.append(say);

    const facts = el('dl', 'today-facts');
    [[d.streak ? d.streak + (d.streak === 1 ? ' day' : ' days') : 'None yet', 'Streak'],
     [d.solved.toLocaleString(), 'Solved'],
     [((d.reviews && d.reviews.due) || []).length, 'Due again']].forEach(([v, k]) => {
      const f = el('div'); f.append(el('dt', null, k), el('dd', null, String(v))); facts.append(f);
    });
    box.append(facts);
    return box;
  },

  /* the plan as a year: a column per week, a cell per problem, filled when it
     is solved. Cells filled since you last looked drop in. */
  year(d) {
    const fig = el('figure', 'year');
    const now = d.planWeek, byWeek = Object.fromEntries(d.weeks.map(w => [w.week, w]));
    const last = Math.max(52, ...d.weeks.map(w => w.week));
    let seen = null;
    try { seen = JSON.parse(localStorage.getItem('fp:year') || 'null'); } catch (e) { /* private mode */ }
    const draw = Motion.once('year');
    const plot = el('div', 'year-plot' + (draw ? ' draw' : ''));
    const total = d.planDone + ' of ' + d.planTotal + ' solved';
    plot.setAttribute('role', 'img');
    plot.setAttribute('aria-label', 'Your year plan: ' + total + (now ? ', now in week ' + now : ''));
    const note = el('figcaption');
    const say = (w) => {
      note.textContent = '';
      if (!w) { note.append(el('b', null, 'Your year'), el('span', null, total)); return; }
      note.append(el('b', null, 'Week ' + w.week), el('span', null, w.total ? w.labels.join(', ') : 'Catch up'));
      if (w.total) note.append(el('span', null, w.solved + ' of ' + w.total + ' solved'));
    };
    for (let i = 1; i <= last; i++) {
      const w = byWeek[i] || { week: i, total: 0, solved: 0, labels: [] };
      const col = el('div', 'wk-col' + (i === now ? ' now' : '') + (i < now ? ' past' : ''));
      col.style.setProperty('--i', i);
      const was = seen ? seen[i] || 0 : w.solved;
      for (let c = 0; c < w.total; c++) {
        const cell = el('i', c < w.solved ? 'on' + (c >= was ? ' won' : '') : '');
        if (c >= was) cell.style.setProperty('--c', c - was);
        col.append(cell);
      }
      if (!w.total) col.append(el('i', 'rest'));
      col.onpointerenter = () => say(w);
      plot.append(col);
    }
    plot.onpointerleave = () => say(null);
    plot.onclick = () => Path.show();
    try { localStorage.setItem('fp:year', JSON.stringify(Object.fromEntries(d.weeks.map(w => [w.week, w.solved])))); } catch (e) { /* private mode */ }
    say(null);
    Motion.rest(plot, 2000);
    fig.append(plot, note);
    return fig;
  },

  paint() {
    const d = this.data, host = $('#todayPane');
    host.innerHTML = '';
    const page = el('div', 'today');

    page.append(this.hero(d));
    if ((d.weeks || []).length) page.append(this.year(d));
    const cols = el('div', 'today-cols'), main = el('div', 'today-main'), side = el('aside', 'today-side');
    cols.append(main, side);
    page.append(cols);

    /* 1. what follows the problem at the top */
    const plan = el('section', 'tsec');
    if (d.plan.length > 1) {
      plan.append(el('h2', null, 'Then'));
      const list = el('div', 'tlist');
      d.plan.slice(1).forEach(p => list.append(this.row(p, 'W' + p.week + ' ' + (p.day || '') + (p.tried ? ' · tried' : ''))));
      plan.append(list);
      main.append(plan);
    }

    /* 1b. the questions companies actually ask, most likely first */
    if (d.top && d.top.length) {
      const top = el('section', 'tsec');
      top.append(el('h2', null, 'Most likely to be asked'));
      top.append(el('p', 'hint', 'Ones you have not solved, ranked by company and by how often and how recently they were reported.'));
      const list = el('div', 'tlist');
      d.top.forEach(p => {
        const r = this.row(p, p.tried ? 'tried' : '');
        const b = el('span', 'tag prio ' + (p.priority >= 85 ? 'p-top' : p.priority >= 70 ? 'p-high' : 'p-mid'), String(p.priority));
        b.title = (p.why || []).join(' · ');
        r.querySelector('.trow-meta').append(b);
        list.append(r);
      });
      top.append(list);
      main.append(top);
    }

    /* 2. re-solves */
    const due = (d.reviews && d.reviews.due) || [];
    const rs = el('section', 'tsec');
    rs.append(el('h2', null, 'Re-solve from memory' + (due.length ? ' · ' + due.length + ' due' : '')));
    if (due.length) {
      const list = el('div', 'tlist');
      due.slice(0, 8).forEach(p => list.append(this.row(p, 'stage ' + (p.stage + 1) + (p.lapses ? ' · missed ' + p.lapses : ''))));
      rs.append(list);
    } else {
      rs.append(el('p', 'hint', d.reviews && d.reviews.later
        ? 'Nothing due today. ' + d.reviews.later + ' scheduled for later.'
        : 'When you mark a problem Solved it comes back after 3, 10, 30 and 90 days, so you keep it.'));
    }
    side.append(rs);

    /* 2b. what you have solved, newest first, with the code that did it */
    const rec = el('section', 'tsec');
    rec.append(el('h2', null, 'Recently solved' + (d.recent && d.recent.length ? ' · ' + d.recent.length : '')));
    if (d.recent && d.recent.length) {
      const list = el('div', 'tlist');
      const shown = this.allRecent ? d.recent : d.recent.slice(0, 6);
      shown.forEach(p => {
        const when = String(p.solvedAt || '').replace('T', ' ').slice(0, 16);
        const how = { submit: 'accepted', review: 're-solved', marked: 'marked solved' }[p.via] || p.via;
        const row = this.row(p, when + ' · ' + (({ cpp: 'C++', python: 'Python', java: 'Java', rust: 'Rust', go: 'Go' })[p.language] || p.language || '') + ' · ' + how);
        if (p.hasCode) {
          const code = el('button', 'linkbtn tcode', 'code');
          code.title = 'The code that solved it, as it was then';
          code.onclick = async (e) => {
            const s0 = await api('api/solves/' + p.solveId);
            const card = el('div', 'modal-card');
            card.append(el('h2', null, cleanTitle(p.title)), el('p', 'hint', when + ' · ' + (s0.language || '')));
            const pre = el('pre', 'solve-code'); pre.textContent = s0.code || '';
            const close = el('button', 'btn', 'Close'); close.onclick = () => closeModal();
            card.append(pre, close); openModal(card);
          };
          row.querySelector('.trow-meta').append(code);
        }
        list.append(row);
      });
      rec.append(list);
      if (d.recent.length > 6) {
        const more = el('button', 'linkbtn', this.allRecent ? 'Show fewer' : 'Show all ' + d.recent.length);
        more.onclick = () => { this.allRecent = !this.allRecent; this.paint(); };
        rec.append(more);
      }
    } else {
      rec.append(el('p', 'hint', 'An accepted Submit lands here with the code that passed, and the problem ' +
        'is marked Solved and scheduled for a re-solve.'));
    }
    main.append(rec);

    /* 3. practise like the real thing */
    const modes = el('section', 'tsec');
    modes.append(el('h2', null, 'Practise like the real thing'));
    const grid = el('div', 'tmodes');
    const mode = (title, text, fn) => {
      const b = el('button', 'tmode');
      b.append(el('span', 'tmode-t', title), el('span', 'tmode-d', text));
      b.onclick = fn;
      grid.append(b);
    };
    mode(Mock.active() ? 'Back to your mock OA' : 'Mock OA',
         Mock.active() ? Mock.leftText() + ' left' : 'Two Amazon OA problems, 90 minutes, no hints. Submit judges with hidden large tests.',
         () => Mock.active() ? Mock.goTo(0) : Mock.start());
    mode('Pattern drill', 'Read a statement, name the technique in 30 seconds. ' + Drill.scoreText(),
         () => Drill.open());
    modes.append(grid);
    side.prepend(modes);

    /* 4. weak spots */
    const weak = el('section', 'tsec');
    weak.append(el('h2', null, 'Where you lose points'));
    if (d.weak.length || d.mistakes.length) {
      if (d.weak.length) {
        const list = el('div', 'tbars');
        d.weak.forEach(w => {
          const r = el('div', 'tbar');
          r.append(el('span', 'tbar-l', w.title));
          const bar = el('span', 'tbar-b'); const fill = el('i'); fill.style.width = Math.round(w.rate * 100) + '%';
          bar.append(fill); r.append(bar);
          r.append(el('span', 'tbar-n', w.failed + ' failed of ' + (w.failed + w.passed) + ' runs'));
          list.append(r);
        });
        weak.append(list);
      }
      if (d.mistakes.length) {
        weak.append(el('p', 'tmist', 'Your post-mortems say: ' +
          d.mistakes.map(m => m.label + ' ×' + m.count).join(', ') + '.'));
      }
    } else {
      weak.append(el('p', 'hint', 'This fills in as you work: failed runs per topic, and the mistake you name ' +
        'in a problem’s post-mortem after solving it.'));
    }
    side.append(weak);

    /* 5. the map */
    const map = el('section', 'tsec');
    map.append(el('h2', null, 'Topics'));
    const tg = el('div', 'ttopics');
    (d.topics || []).forEach(t => {
      const b = el('button', 'ttopic' + (t.solved ? ' started' : ''));
      b.append(el('span', null, t.title), el('span', 'ttopic-n', t.solved + '/' + t.total));
      const bar = el('i'); bar.style.width = Math.round(100 * t.solved / Math.max(1, t.total)) + '%';
      b.append(bar);
      b.onclick = () => Path.show();
      tg.append(b);
    });
    map.append(tg);
    side.append(map);

    page.append(el('p', 'hint tkeys', 'Keys: h today, p path, b problems, s study, f find, / search, Ctrl+K jump anywhere, Ctrl+Enter run, Ctrl+Shift+S submit'));
    host.append(page);
  },
};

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
    if (!confirm('Start a 90-minute mock OA now? Hints, topics and solutions are hidden until you finish.')) return;
    let m;
    try { m = await api('api/mock'); } catch (e) { alert(e.message); return; }
    if (m.error) { alert(m.error); return; }
    const now = Date.now();
    this.set({ active: true, problems: m.problems, start: now, end: now + m.minutes * 60000, results: {} });
    this.wire();
    this.goTo(0);
  },

  async goTo(i) {
    const m = this.get(); if (!m) return;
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

  finish(auto) {
    const m = this.get(); if (!m) return;
    m.active = false; m.finishedAt = Date.now(); this.set(m); state.mock = m;
    document.body.classList.remove('mocking');
    clearInterval(this.timer);
    $('#mockBar').hidden = true;
    const box = el('div', 'modal-card');
    box.append(el('h2', null, auto ? 'Time is up' : 'Mock OA finished'));
    const used = Math.round((Math.min(m.finishedAt, m.end) - m.start) / 60000);
    box.append(el('p', 'hint', used + ' of 90 minutes used.'));
    let full = 0;
    m.problems.forEach((p, i) => {
      const r = m.results[p.id];
      const row = el('div', 'mock-row');
      row.append(el('b', null, (i + 1) + '. ' + cleanTitle(p.title)));
      if (r) {
        if (r.label === 'Accepted') full++;
        row.append(el('span', r.label === 'Accepted' ? 'ok' : 'no',
          ' ' + r.label + ' · ' + r.passed + '/' + r.total + ' tests · at ' + Math.round(r.at / 60000) + ' min'));
      } else {
        row.append(el('span', 'no', ' not submitted'));
      }
      box.append(row);
    });
    box.append(el('p', null, full === 2 ? 'Both accepted: that is a pass.'
      : full === 1 ? 'One of two accepted. In a real OA that is borderline: look at what blocked the other.'
      : 'Neither accepted. Read the solutions now (they are unlocked) and note what you missed.'));
    const ok = el('button', 'btn primary', 'Close');
    ok.onclick = () => closeModal();
    box.append(ok);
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
    const clock = $('#mockClock');
    clock.textContent = this.leftText();
    clock.classList.toggle('low', this.left() < 10 * 60000);
    if (clockOnly) return;
    const tabs = $('#mockTabs'); tabs.innerHTML = '';
    m.problems.forEach((p, i) => {
      const r = m.results[p.id];
      const b = el('button', 'mocktab' + (state.current && state.current.id === p.id ? ' on' : ''),
        'Problem ' + (i + 1) + (r ? (r.label === 'Accepted' ? ' ✓' : ' · ' + r.passed + '/' + r.total) : ''));
      b.onclick = () => this.goTo(i);
      tabs.append(b);
    });
  },
};
function mockRecord(id, label, passed, total) { Mock.record(id, label, passed, total); }

/* -------------------------------------------------------------------- drill */
const Drill = {
  KEY: 'fp:drill',
  seen: [],
  score() { try { return JSON.parse(localStorage.getItem(this.KEY) || '{"right":0,"total":0}'); } catch (e) { return { right: 0, total: 0 }; } },
  scoreText() { const s = this.score(); return s.total ? 'You: ' + s.right + '/' + s.total + '.' : ''; },
  save(s) { try { localStorage.setItem(this.KEY, JSON.stringify(s)); } catch (e) { /* private */ } },

  async open() {
    let q;
    try { q = await api('api/drill?exclude=' + encodeURIComponent(this.seen.slice(-30).join(','))); }
    catch (e) { alert(e.message); return; }
    if (q.error) { alert(q.error); return; }
    this.seen.push(q.id);
    const box = el('div', 'modal-card drill');
    const top = el('div', 'drill-top');
    top.append(el('span', 'hint', 'Which technique solves this?'), el('span', 'hint', this.scoreText()));
    box.append(top);
    box.append(el('div', 'drill-text', q.statement));
    const opts = el('div', 'drill-opts');
    const started = Date.now();
    q.options.forEach((o, i) => {
      const b = el('button', 'drill-opt', (i + 1) + '. ' + o.title);
      b.onclick = () => answer(o.slug, b);
      opts.append(b);
    });
    box.append(opts);
    const after = el('div', 'drill-after'); after.hidden = true;
    box.append(after);
    const answer = (slug, btn) => {
      if (!after.hidden) return;
      const right = slug === q.answer;
      const s = this.score(); s.total++; if (right) s.right++; this.save(s);
      opts.querySelectorAll('button').forEach((b, i) => {
        b.disabled = true;
        if (q.options[i].slug === q.answer) b.classList.add('right');
      });
      if (!right) btn.classList.add('wrong');
      after.hidden = false;
      after.append(el('p', right ? 'ok' : 'no', (right ? 'Right' : 'It is ' + q.answerTitle) +
        ' · ' + Math.round((Date.now() - started) / 1000) + ' s'));
      after.append(el('p', null, q.why));
      const bar = el('div', 'rowbtns');
      const next = el('button', 'btn primary', 'Next (Enter)'); next.onclick = () => { closeModal(); this.open(); };
      const solve = el('button', 'btn', 'Solve this one'); solve.onclick = async () => { closeModal(); await openProblem(q.id); };
      const done = el('button', 'btn ghost', 'Stop'); done.onclick = () => { closeModal(); if (state.todayOpen) Today.paint(); };
      bar.append(next, solve, done);
      after.append(bar);
      next.focus();
    };
    box.onkeydown = (e) => {
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= q.options.length && after.hidden) { e.preventDefault(); opts.children[n - 1].click(); }
    };
    openModal(box);
    box.tabIndex = -1; box.focus();
  },
};

/* ------------------------------------------------------------------- modal */
function openModal(card) {
  const m = $('#modal');
  m.innerHTML = '';
  m.append(card);
  m.hidden = false;
  m.onclick = (e) => { if (e.target === m) closeModal(); };
}
function closeModal() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; }

/* ----------------------------------------------------------------- Ctrl+K */
const Palette = {
  items: [], sel: 0, t: null,
  commands() {
    return [
      ['Today', 'h', () => Today.show()],
      ['Roadmap', 'p', () => Path.show()],
      ['Study chapters', 's', () => Study.openIndex()],
      ['Problems', 'b', () => Browse.show()],
      ['Find a problem from its text', 'f', () => Finder.open()],
      ['Challenge timer', 't', () => Timer.openPanel()],
      [Mock.active() ? 'Back to the mock OA' : 'Start a mock OA', '', () => Mock.active() ? Mock.goTo(0) : Mock.start()],
      ['Pattern drill', '', () => Drill.open()],
      ['Toggle focus mode', 'z', () => Look.setFocus(!Look.focus)],
      ['Change theme', '', () => $('#themeBtn').click()],
    ].map(([title, key, run]) => ({ kind: 'command', title: title, key: key, run: run }));
  },
  open() {
    const box = el('div', 'modal-card palette');
    const input = el('input'); input.placeholder = 'Jump to a problem, a topic, or a view…';
    input.setAttribute('aria-label', 'Search');
    const list = el('div', 'pal-list');
    box.append(input, list);
    openModal(box);
    input.focus();
    const mark = el('i', 'pal-mark');
    const point = () => {
      const r = list.children[this.sel];
      mark.hidden = !r || r === mark;
      if (mark.hidden) return;
      list.querySelectorAll('.pal-row').forEach((n, i) => n.classList.toggle('on', i === this.sel));
      mark.style.height = r.offsetHeight + 'px';
      mark.style.transform = 'translateY(' + r.offsetTop + 'px)';
      r.scrollIntoView({ block: 'nearest' });
    };
    const paint = () => {
      list.innerHTML = '';
      this.items.forEach((it, i) => {
        const r = el('button', 'pal-row');
        r.append(it.company ? companyMark(it.company) : el('span', 'pal-glyph ' + it.kind),
                 el('span', 'pal-t', it.title));
        if (it.key) r.append(el('kbd', null, it.key));
        else if (it.kind !== 'command') r.append(el('span', 'pal-kind', it.kind));
        r.onclick = () => this.pick(i);
        r.onpointermove = () => { if (this.sel !== i) { this.sel = i; point(); } };
        list.append(r);
      });
      if (!this.items.length) list.append(el('p', 'hint pad', this.asking ? 'Searching…' : 'Nothing by that name.'));
      list.append(mark);                          // last, so rows keep their index
      point();
    };
    const update = () => {
      const q = input.value.trim().toLowerCase();
      const cmds = this.commands().filter(c => !q || c.title.toLowerCase().includes(q));
      const tops = ((state.topics && state.topics.topics) || []).filter(t => q && t.title.toLowerCase().includes(q))
        .slice(0, 5).map(t => ({ kind: 'topic', title: t.title, run: () => Study.open(t.slug) }));
      this.items = cmds.concat(tops); this.sel = 0;
      this.asking = q.length >= 2;
      paint();
      clearTimeout(this.t);
      if (q.length >= 2) this.t = setTimeout(async () => {
        try {
          const r = await api('api/problems?q=' + encodeURIComponent(q) + '&limit=8');
          const probs = (r.items || []).map(p => ({ kind: p.company || 'problem', company: p.company, title: cleanTitle(p.title),
            run: () => openProblem(p.id) }));
          if (input.value.trim().toLowerCase() !== q) return;
          this.asking = false;
          this.items = cmds.concat(tops, probs); paint();
        } catch (e) { this.asking = false; if (box.isConnected) paint(); }
      }, 150);
    };
    input.oninput = update;
    input.onkeydown = (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); this.sel = Math.max(0, Math.min(this.items.length - 1, this.sel + 1)); point(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); this.sel = Math.max(0, this.sel - 1); point(); }
      else if (e.key === 'Enter') { e.preventDefault(); this.pick(this.sel); }
      else if (e.key === 'Escape') closeModal();
    };
    update();
    /* chapters are only loaded by the study page: fetch them for this too */
    if (!state.topics) api('api/topics').then(t => { state.topics = state.topics || t; if (box.isConnected && input.value) update(); }).catch(() => {});
  },
  pick(i) { const it = this.items[i]; if (!it) return; closeModal(); it.run(); },
};
