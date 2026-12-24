/* today.js: the panel that slides over the city with everything that is about
 * today: what is due again, what follows the next problem, what companies are
 * most likely to ask, practice under real conditions, the year week by week,
 * what you solved lately and where you lose points.
 *
 * The city itself (city.js) shows the one next thing. Loaded before app.js;
 * borrows $, el, api, state, Mock, Drill, Study and City at call time. */
'use strict';

const Today = {
  data: null,

  show() {
    View.open('today');
    pushUrl();
    this.shut(true);
    const go = City.home();
    if (!this.data && City.today) City.refresh().catch(() => {});     // something was solved: count again
    return go;
  },
  close() { View.leave(); },
  toggle() { state.todayOpen ? this.close() : this.show(); },

  /* ------------------------------------------------------------- the panel */
  async open(part) {
    const p = $('#todayPanel');
    if (View.current() !== 'today') await this.show();
    if (!this.data) await City.refresh();
    this.from = document.activeElement;
    this.paint(true);
    p.hidden = false; $('#todayVeil').hidden = false;
    Motion.play(p, [{ transform: 'translateX(-100%)' }, { transform: 'none' }], { duration: 420 });
    Motion.play($('#todayVeil'), [{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
    const at = part && $('#tp-' + part);
    p.scrollTop = 0;
    if (at) at.scrollIntoView({ block: 'start' });
    (at ? at.querySelector('h2') : $('#todayTitle')).focus({ preventScroll: true });
  },
  shut(now) {
    const p = $('#todayPanel');
    if (p.hidden) return;
    const v = $('#todayVeil');
    v.hidden = true;
    const gone = () => { p.hidden = true; };
    const a = now ? null : Motion.play(p, [{ transform: 'none' }, { transform: 'translateX(-102%)' }], { duration: 230, easing: 'cubic-bezier(.5,0,.8,.3)', fill: 'forwards' });
    if (a) a.finished.then(() => { gone(); a.cancel(); }, gone); else gone();
    if (this.from && this.from.isConnected && !now) this.from.focus({ preventScroll: true });
    this.from = null;
  },

  /* the title is the link and covers the row, so buttons beside it still work */
  row(p, extra) {
    if (!p.company) { const at = City.where(p.id); if (at) p = Object.assign({}, p, { company: at.t.p[at.i].company }); }
    const r = el('div', 'trow');
    const meta = el('span', 'trow-meta');
    if (extra) meta.append(el('span', 'trow-extra', extra));
    if (p.difficulty) meta.append(el('span', 'lvl ' + p.difficulty, pretty(p.difficulty)));
    r.append(companyMark(p.company), problemLink(p.id, 'trow-title', cleanTitle(p.title)), meta);
    if (p.company) r.firstChild.title = p.company;
    return r;
  },

  section(id, title, note) {
    const s = el('section', 'tsec'); s.id = 'tp-' + id;
    const h = el('h2', null, title); h.tabIndex = -1; s.append(h);
    if (note) s.append(el('p', 'hint', note));
    return s;
  },

  /* ---------------------------------------------------- the year, by week */
  year(d) {
    const s = this.section('year', 'Your year');
    const now = d.planWeek, byWeek = Object.fromEntries(d.weeks.map(w => [w.week, w]));
    const last = Math.max(52, ...d.weeks.map(w => w.week));
    const plot = el('div', 'yr'), note = el('p', 'yr-note'), list = el('div', 'tlist yr-list');
    plot.setAttribute('role', 'group'); plot.setAttribute('aria-label', 'Weeks of the plan');
    const total = d.planDone + ' of ' + d.planTotal + ' problems of the plan are solved' + (now ? '. You are in week ' + now + '.' : '.');
    const say = (w) => {
      note.textContent = '';
      if (!w) { note.append(total); return; }
      note.append(el('b', null, 'Week ' + w.week), ' ' + (w.total ? w.labels.join(', ') + ', ' + w.solved + ' of ' + w.total + ' solved' : 'nothing new, catch up'));
    };
    const most = Math.max(...d.weeks.map(w => w.total), 1);
    let open = null;
    for (let i = 1; i <= last; i++) {
      const w = byWeek[i] || { week: i, total: 0, solved: 0, labels: [] };
      const b = el('button', 'yr-w' + (i === now ? ' now' : ''));
      b.style.setProperty('--n', most);
      b.setAttribute('aria-label', 'Week ' + i + (w.total ? ': ' + w.labels.join(', ') + ', ' + w.solved + ' of ' + w.total + ' solved' : ': nothing new'));
      for (let c = 0; c < w.total; c++) b.append(el('i', c < w.solved ? 'on' : ''));
      if (!w.total) b.append(el('i', 'rest'));
      b.onpointerenter = b.onfocus = () => say(w);
      b.onpointerleave = b.onblur = () => say(open);
      b.onclick = async () => {
        plot.querySelectorAll('.sel').forEach(x => x.classList.remove('sel'));
        if (open === w) { open = null; list.textContent = ''; say(null); return; }
        open = w; b.classList.add('sel'); say(w);
        const probs = await this.week(i);
        if (open !== w) return;
        list.textContent = '';
        probs.forEach(p => list.append(this.row(p, p.status === 'solved' ? 'solved' : p.status ? 'tried' : '')));
        if (!probs.length) list.append(el('p', 'hint', 'No problems are planned for this week.'));
      };
      plot.append(b);
    }
    say(null);
    s.append(note, plot, list);
    return s;
  },
  /* the problems of one week, from the path */
  async week(n) {
    if (!this.path) this.path = api('api/path').catch(() => { this.path = null; return { phases: [], sets: [] }; });
    const d = await this.path;
    return d.phases.flatMap(ph => ph.stages).filter(st => st.week === n).flatMap(st => st.plan)
      .concat((d.sets || []).filter(x => x.week === n).flatMap(x => x.problems));
  },

  paint(force) {
    const d = this.data || City.today, host = $('#todayPane');
    if (!d || (!force && $('#todayPanel').hidden)) return;
    if (this.stale) { this.path = null; this.stale = false; }
    host.textContent = '';
    const head = el('header', 'tp-top');
    const h = el('h1', null, new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })); h.id = 'todayTitle'; h.tabIndex = -1;
    const x = el('button', 'btn', 'Close'); x.onclick = () => this.shut();
    head.append(h, x);
    const facts = el('dl', 'tp-facts');
    const due = (d.reviews && d.reviews.due) || [];
    [[d.solved, 'solved'], [d.streak, d.streak === 1 ? 'day in a row' : 'days in a row'], [d.activeDays, d.activeDays === 1 ? 'day practised' : 'days practised'], [due.length, 'due again']]
      .filter(x => x[0]).map(([v, k]) => [v.toLocaleString(), k]).forEach(([v, k]) => { const f = el('div'); f.append(el('dd', null, v), el('dt', null, k)); facts.append(f); });
    host.append(head, facts);

    /* what you owe */
    const rs = this.section('due', 'Solve again from memory');
    if (due.length) {
      const list = el('div', 'tlist'), n = this.allDue ? due.length : 8;
      due.slice(0, n).forEach(p => list.append(this.row(p, 'round ' + (p.stage + 1) + (p.lapses ? ', missed ' + p.lapses : ''))));
      rs.append(list);
      if (due.length > 8) rs.append(this.more(this.allDue, due.length, () => { this.allDue = !this.allDue; this.paint(); }));
    } else {
      rs.append(el('p', 'hint', d.reviews && d.reviews.later ? 'Nothing is due today. ' + d.reviews.later + ' come back later.'
        : 'A solved problem comes back after 3, 10, 30 and 90 days, so you keep it.'));
    }
    host.append(rs);

    /* what follows the one the city shows */
    if (d.plan.length > 1 || d.read) {
      const plan = this.section('then', 'After the next one');
      if (d.read) {
        const r = el('p', 'tp-read', (d.read.status === 'reading' ? 'You are reading ' : 'The chapter behind it is ')), b = el('button', 'linkbtn', d.read.title);
        b.onclick = () => Study.open(d.read.slug); r.append(b, '.'); plan.append(r);
      }
      const list = el('div', 'tlist'), days = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday' };
      d.plan.slice(1).forEach(p => list.append(this.row(p, 'week ' + p.week + (days[p.day] ? ', ' + days[p.day] : '') + (p.tried ? ', tried' : ''))));
      plan.append(list); host.append(plan);
    }

    /* like the real thing */
    const modes = this.section('modes', 'Practise like the real thing'), grid = el('div', 'tmodes');
    const mode = (title, text, fn) => { const b = el('button', 'tmode'); b.append(el('span', 'tmode-t', title), el('span', 'tmode-d', text)); b.onclick = fn; grid.append(b); };
    mode(Mock.active() ? 'Back to your mock OA' : 'Mock OA', Mock.active() ? Mock.leftText() + ' left' : 'Two Amazon OA problems, 90 minutes, no hints. Submit also runs large hidden tests.', () => Mock.active() ? Mock.goTo(0) : Mock.start());
    mode('Pattern drill', 'Read a statement and name the technique. ' + Drill.scoreText(), () => Drill.open());
    modes.append(grid); host.append(modes);

    if (d.top && d.top.length) {
      const top = this.section('top', 'Most likely to be asked', 'Ones you have not solved, ranked by company and by how often and how lately they were reported.');
      const list = el('div', 'tlist');
      d.top.forEach(p => { const r = this.row(p, p.tried ? 'tried' : ''), b = el('span', 'tp-score', String(p.priority)); b.title = 'Score ' + p.priority + ' of 100: ' + (p.why || []).join(', '); r.querySelector('.trow-meta').append(b); list.append(r); });
      top.append(list); host.append(top);
    }
    if ((d.weeks || []).length) host.append(this.year(d));

    /* what you solved, newest first, with the code that did it */
    const rec = this.section('recent', 'Recently solved');
    if (d.recent && d.recent.length) {
      const list = el('div', 'tlist');
      (this.allRecent ? d.recent : d.recent.slice(0, 6)).forEach(p => list.append(this.solvedRow(p)));
      rec.append(list);
      if (d.recent.length > 6) rec.append(this.more(this.allRecent, d.recent.length, () => { this.allRecent = !this.allRecent; this.paint(); }));
    } else rec.append(el('p', 'hint', 'An accepted Submit lands here with the code that passed.'));
    host.append(rec);

    const weak = this.section('weak', 'Where you lose points');
    if (d.weak.length || d.mistakes.length) {
      if (d.weak.length) {
        const list = el('div', 'tbars');
        d.weak.forEach(w => { const r = el('div', 'tbar'), bar = el('span', 'tbar-b'), fill = el('i'); fill.style.width = Math.round(w.rate * 100) + '%'; bar.append(fill); r.append(el('span', 'tbar-l', w.title), bar, el('span', 'tbar-n', w.failed + ' of ' + (w.failed + w.passed) + ' runs failed')); list.append(r); });
        weak.append(list);
      }
      if (d.mistakes.length) weak.append(el('p', 'tmist', 'Mistakes you named after solving: ' + d.mistakes.map(m => m.label + ' (' + m.count + ')').join(', ') + '.'));
    } else weak.append(el('p', 'hint', 'This fills in as you work: failed runs by topic, and the mistake you name after solving a problem.'));
    host.append(weak);

    const how = el('details', 'tp-how'), ol = el('ol');
    how.append(el('summary', null, 'How to work a topic'));
    [['Read the chapter', 'Only the parts that build the idea. Then write its code from memory once.'],
     ['Learn each technique', 'Each is taught by one problem, picked because it shows that idea most clearly. Solve them in order.'],
     ['Then practise', 'The practice problems wrap the same techniques in OA stories. Give each 25 minutes before a hint.'],
     ['Solve again', 'Solved problems come back after 3, 10, 30 and 90 days. A topic unlocks the next ones once most of its core problems are solved.']]
      .forEach(([b, t]) => { const li = el('li'); li.append(el('b', null, b + '. '), t); ol.append(li); });
    how.append(ol); host.append(how);
  },

  more(all, n, fn) { const b = el('button', 'linkbtn tp-more', all ? 'Show fewer' : 'Show all ' + n); b.onclick = fn; return b; },

  solvedRow(p) {
    const at = p.solvedAt && new Date(p.solvedAt), when = at && !isNaN(at) ? at.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : '', langs = { cpp: 'C++', python: 'Python', java: 'Java', rust: 'Rust', go: 'Go' };
    const how = { submit: 'accepted', review: 'solved again', marked: 'marked solved' }[p.via] || p.via;
    const row = this.row(p, [when, langs[p.language] || p.language, how].filter(Boolean).join(', '));
    if (p.hasCode) {
      const code = el('button', 'linkbtn tcode', 'Code'); code.title = 'The code that solved it, as it was then';
      code.onclick = async () => {
        const s = await api('api/solves/' + p.solveId), card = el('div', 'modal-card'), pre = el('pre', 'solve-code'), close = el('button', 'btn', 'Close');
        pre.textContent = s.code || ''; close.onclick = () => closeModal();
        card.append(el('h2', null, cleanTitle(p.title)), el('p', 'hint', when + (s.language ? ', ' + (langs[s.language] || s.language) : '')), pre, close); openModal(card);
      };
      row.querySelector('.trow-meta').append(code);
    }
    return row;
  },
};
