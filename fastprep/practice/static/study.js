/* The study space: 17 subjects, 150 chapters filed under them as a prerequisite
 * tree, the problems that practise each one, and the state of your reading -
 * all of it kept server-side like everything else.
 *
 * Loaded before app.js; it borrows $, el, esc, api, url, state and openProblem
 * from there, which is safe because nothing here runs before boot(). */
'use strict';

const Study = {
  index: null,           // {topics, subjects, ...}
  current: null,         // the open chapter's payload
  subject: null,         // the open subject's payload (when no chapter is open)
  reviews: null,         // {due, later}: spaced re-solves
  filter: '',
  folded: null,          // Set of subject slugs folded shut on the contents page
  shut: new Set(),       // ...and in the narrow list beside a chapter, which opens on its own subject
  spread: new Set(),
  only: '',              // '' | written | reading | read
  ran: {},               // snippet index -> last output element

  /* ------------------------------------------------------------- opening */
  async openIndex() {
    View.open('study');
    state.topic = '';
    pushUrl();
    this.wait('Getting the chapters');
    await this.load();
    this.current = this.subject = null;
    this.frame('index');
    this.paintList();
    pushUrl();
  },

  /* one page, three uses: the contents, a subject, a chapter */
  frame(at) {
    $('#study').dataset.at = at;
    const c = $('#studyCloseBtn');
    c.hidden = !state.current;
    if (state.current) c.textContent = 'Back to ' + cleanTitle(state.current.title);
    $('#studySide').hidden = at !== 'index';
  },
  /* a page that takes a moment says so, but only after a moment */
  wait(text) {
    const pane = $('#topic'); pane.textContent = '';
    pane.append(el('p', 'waiting late', text + '.'));
  },

  async open(slug) {
    if (slug.startsWith('subject:')) return this.openSubject(slug.slice(8));
    View.open('study');
    state.topic = slug;
    pushUrl();
    await this.load();
    this.unfoldFor(slug);
    this.frame('chapter');
    this.paintList();
    const pane = $('#topic');
    this.wait('Opening the chapter');
    try {
      const boot = window.__BOOT__;
      if (boot && boot.topic && boot.topic.slug === slug) {
        this.current = boot.topic;
        boot.topic = null;                 // only good for the first paint
      } else {
        this.current = await api('api/topics/' + encodeURIComponent(slug));
      }
    } catch (e) {
      pane.textContent = '';
      pane.append(el('div', 'callout warn', 'Could not open that topic: ' + e.message));
      return;
    }
    if (state.topic !== slug) return;       // another one was asked for meanwhile
    this.subject = null;
    await Sign.load().catch(() => {});
    this.paintTopic();
    Recent.add({ k: 'chapter', id: slug, title: this.current.title });
    pushUrl();
  },

  /* a subject is everything about one thing - Graphs is BFS, DFS, topological
   * sort and the rest - shown as the path through its chapters */
  async openSubject(slug) {
    View.open('study');
    state.topic = 'subject:' + slug;
    pushUrl();
    await this.load();
    this.frame('subject');
    this.paintList();
    const pane = $('#topic');
    this.wait('Opening the subject');
    try {
      const boot = window.__BOOT__;
      if (boot && boot.subject && boot.subject.slug === slug) {
        this.subject = boot.subject;
        boot.subject = null;
      } else {
        this.subject = await api('api/subjects/' + encodeURIComponent(slug));
      }
    } catch (e) {
      pane.textContent = '';
      pane.append(el('div', 'callout warn', 'Could not open that subject: ' + e.message));
      return;
    }
    this.current = null;
    this.paintSubject();
    pushUrl();
  },

  close() { View.leave(); },

  async load() {
    const boot = window.__BOOT__;
    if (!this.index && boot && boot.topics) this.index = boot.topics;
    if (!this.index) this.index = await api('api/topics');
    if (!this.reviews) {
      try { this.reviews = (boot && boot.reviews) || await api('api/reviews'); } catch (e) {}
    }
    if (!this.folded) {
      let saved = [];
      try { saved = JSON.parse(localStorage.getItem('fp:studyfold') || '[]'); } catch (e) {}
      this.folded = new Set(Array.isArray(saved) ? saved : []);
    }
    return this.index;
  },

  rememberFolds() {
    try { localStorage.setItem('fp:studyfold', JSON.stringify(Array.from(this.folded))); }
    catch (e) {}
  },

  subjectOf(slug) {
    return (this.index.subjects || []).find(s => s.chapters.some(c => c.slug === slug));
  },

  unfoldFor(slug) {
    const s = this.subjectOf(slug);
    if (s) this.shut.delete(s.slug);
  },

  /* ----------------------------------------------------------- the list */
  /* The same list twice: spread over the board as the contents page, and narrow
     beside whatever you are reading, open on the subject you are in. */
  paintList() {
    const index = $('#study').dataset.at === 'index';
    const host = index ? $('#topic') : $('#topicList');
    const at = host.scrollTop;
    host.textContent = '';
    if (index) { $('#topicList').textContent = ''; this.paintSide(); }
    const q = this.filter.trim().toLowerCase();
    const bySlug = {};
    this.index.topics.forEach(t => { bySlug[t.slug] = t; });
    const wants = { written: t => t.hasArticle, reading: t => t.status === 'reading', read: t => t.status === 'done' }[index ? this.only : ''] || (() => true);
    const here = state.topic.startsWith('subject:') ? state.topic.slice(8) : (this.subjectOf(state.topic) || {}).slug;
    const box = el('div', index ? 'contents' : 'narrow');
    if (index && this.reviews && (this.reviews.due || []).length && !q) host.append(reviewList(this.reviews.due, 'Solve these again today'));
    let shown = 0;
    (this.index.subjects || []).forEach(sub => {
      const subHit = !q || sub.name.toLowerCase().indexOf(q) >= 0;
      const rows = sub.chapters.map(c => Object.assign({ depth: c.depth }, bySlug[c.slug]))
        .filter(t => t.slug && wants(t) && (subHit || !q || (t.title + ' ' + t.slug + ' ' + (t.covers || []).join(' ')).toLowerCase().indexOf(q) >= 0));
      if (!rows.length) return;
      shown += rows.length;
      /* a filter opens every group it touches; otherwise the fold is yours */
      const folded = !q && (index ? this.folded.has(sub.slug) : this.shut.has(sub.slug) || (sub.slug !== here && !this.spread.has(sub.slug)));

      const g = el('section', 'tn-group' + (state.topic === 'subject:' + sub.slug ? ' on' : '') + (folded ? ' folded' : ''));
      const head = el('h2', 'tn-subject');
      const name = el('button', 'tn-subject-name', sub.name);
      name.title = sub.blurb || 'Open the subject';
      name.onclick = () => Study.openSubject(sub.slug);
      const fold = el('button', 'tn-fold', sub.done ? sub.done + ' of ' + sub.chapters.length + ' read' : sub.chapters.length + (sub.chapters.length === 1 ? ' chapter' : ' chapters'));
      fold.setAttribute('aria-expanded', folded ? 'false' : 'true');
      fold.title = folded ? 'Show its chapters' : 'Hide its chapters';
      fold.onclick = () => {
        if (index) { this.folded[folded ? 'delete' : 'add'](sub.slug); this.rememberFolds(); }
        else { this.shut[folded ? 'delete' : 'add'](sub.slug); this.spread[folded ? 'add' : 'delete'](sub.slug); }
        this.paintList();
      };
      head.append(name, fold);
      g.append(head);
      if (!folded) rows.forEach(t => g.append(this.row(t, q)));
      box.append(g);
    });
    if (!shown) {
      const no = el('div', 'nothing');
      no.append(el('h2', null, 'No chapter fits'), el('p', null, q ? 'Nothing here is called “' + this.filter.trim() + '”.' : 'Mark a chapter as reading or read and it will be here.'));
      const b = el('button', 'btn', 'Show all of them'); b.onclick = () => { this.filter = $('#topicQ').value = ''; this.only = ''; this.paintList(); };
      no.append(b); box.append(no);
    }
    host.append(box);
    host.scrollTop = at;
    this.paintCount(shown, q, index);
    if (index) return;
    const on = host.querySelector('.tn-row.on');
    if (on) {                                              // keep the open chapter in view, under its subject
      const top = on.offsetTop - host.offsetTop;
      if (top < host.scrollTop + 60 || top > host.scrollTop + host.clientHeight - 60) host.scrollTop = Math.max(0, top - 90);
    }
  },

  row(t, q) {
    const row = el('button', 'tn-row d' + Math.min(t.depth || 0, 3) + (t.slug === state.topic ? ' on' : '') + (t.hasArticle ? '' : ' unwritten'));
    if (t.slug === state.topic) row.setAttribute('aria-current', 'page');
    const also = q && t.title.toLowerCase().indexOf(q) < 0 ? (t.covers || []).find(c => c.toLowerCase().indexOf(q) >= 0) : '';
    const title = el('span', 'tn-title', t.title);
    if (also) title.append(el('small', null, 'covers ' + also));
    row.append(stepsMark(t), title,
      t.status === 'reading' ? el('span', 'tn-n is', 'Reading') : t.solved ? el('span', 'tn-n solved', t.solved + ' solved')
        : el('span', 'tn-n', t.kind === 'craft' ? 'Method' : t.rare ? 'Rare' : t.count.toLocaleString()));
    row.title = (t.kind === 'craft' ? 'A chapter about how you work.' : t.rare ? 'No problem in this bank uses it; other interviews do.' : nProblems(t.count) + ' in the bank use it.') +
      (t.hasArticle ? '' : ' The chapter is not written yet, only its problems.');
    row.onclick = () => Study.open(t.slug);
    return row;
  },

  paintCount(shown, q, index) {
    const count = $('#topicCount'), all = (this.index.subjects || []).map(s => s.slug);
    count.textContent = '';
    if (q) { count.append(el('span', null, shown + ' of ' + this.index.topics.length + ' chapters')); return; }
    if (!index) return;
    count.append(el('span', null, this.index.topics.length + ' chapters in ' + all.length + ' subjects.'));
    const allFolded = all.every(x => this.folded.has(x));
    const btn = el('button', 'linkbtn', allFolded ? 'Open all' : 'Fold all');
    btn.onclick = () => { this.folded = new Set(allFolded ? [] : all); this.rememberFolds(); this.paintList(); };
    count.append(btn);
  },

  /* beside the contents: what to do now, and which chapters to show */
  paintSide() {
    const box = $('#studySide'), T = this.index.topics;
    box.textContent = '';
    const pick = el('div', 'pick'); pick.setAttribute('role', 'group'); pick.setAttribute('aria-label', 'Show');
    [['', 'All', T.length], ['written', 'Written', T.filter(t => t.hasArticle).length], ['reading', 'Reading', T.filter(t => t.status === 'reading').length],
      ['read', 'Read', T.filter(t => t.status === 'done').length]].forEach(([k, label, n]) => {
      const b = el('button', 'pick-b'); b.setAttribute('aria-pressed', this.only === k ? 'true' : 'false');
      b.append(el('span', null, label), el('span', 'n', String(n)));
      b.onclick = () => { this.only = k; this.paintList(); box.querySelector('[aria-pressed="true"]').focus(); };
      pick.append(b);
    });
    box.append(pick);
    const going = T.filter(t => t.status === 'reading').slice(0, 3);
    if (going.length) {
      const g = el('div', 'side-b'); g.append(el('h2', null, 'Keep reading'));
      going.forEach(t => { const b = el('button', 'linkbtn', t.title); b.onclick = () => Study.open(t.slug); g.append(b); });
      box.append(g);
    }
    const mixed = el('div', 'side-b');
    const say = el('p', null, 'One problem from the subjects you have started, without its topic, on a 30 minute clock.');
    const go = el('button', 'btn primary', 'Give me one');
    go.onclick = async () => {
      go.disabled = true;
      try {
        const r = await api('api/mixed');
        if (!r.problem) { say.textContent = 'Not yet: ' + r.reason + '.'; go.disabled = false; return; }
        Timer.start(30 * 60000);
        await openProblem(r.problem.id);
      } catch (e) { say.textContent = e.message; }
      go.disabled = false;
    };
    mixed.append(el('h2', null, 'Mixed drill'), say, go);
    box.append(mixed);
    const later = this.reviews && !(this.reviews.due || []).length && this.reviews.later;
    if (later) box.append(el('p', 'side-n', 'Nothing to solve again today. ' + later + (later === 1 ? ' is' : ' are') + ' planned for later.'));
    const pale = T.filter(t => !t.hasArticle).length;
    box.append(el('p', 'side-n', 'The number beside a chapter is how many problems in the bank use it. The small stack fills up as you try, read, recall, tell apart and solve.'));
    if (pale) box.append(el('p', 'side-n', 'The ' + pale + ' chapters in lighter type are not written yet. They hold only their problems.'));
  },

  /* -------------------------------------------------------- one subject */
  paintSubject() {
    const d = this.subject;
    const pane = $('#topic');
    pane.textContent = ''; pane.scrollTop = 0;
    const page = el('div', 'reading');
    const head = el('header', 'topic-head');
    const read = d.chapters.filter(c => c.status === 'done').length, written = d.chapters.filter(c => c.hasArticle).length;
    head.append(el('h1', null, d.name));
    if (d.blurb) head.append(el('p', 'lede', d.blurb));
    head.append(el('p', 'facts', d.chapters.length + (d.chapters.length === 1 ? ' chapter, ' : ' chapters, ') + written + ' written, ' + read + ' read. ' +
      d.count.toLocaleString() + ' of the ' + d.problems.toLocaleString() + ' problems use it' + (d.solved ? ', and you have solved ' + d.solved : '') + '.'));
    page.append(head);

    if (d.before.length) page.append(this.linked('Know these first', 'Chapters in other subjects that this one builds on.', d.before));

    const path = el('section', 'path');
    path.append(el('h2', 'section', 'In this order'), el('p', 'hint', 'A chapter never comes before one it needs. The ones set in build on the one above.'));
    const list = el('ol', 'path-list');
    d.chapters.forEach((c) => {
      const li = el('li', 'pcard d' + Math.min(c.depth || 0, 3) + (c.hasArticle ? '' : ' unwritten'));
      const btn = el('button', 'pcard-btn');
      const mid = el('span', 'pcard-mid');
      mid.append(el('span', 'pcard-title', c.title));
      if (c.summary) mid.append(el('span', 'pcard-sum', c.summary));
      if (c.covers && c.covers.length) mid.append(el('span', 'pcard-covers', 'Also covers ' + c.covers.join(', ')));
      btn.append(stepsMark(c), mid, el('span', 'pcard-n', (c.status === 'done' ? 'Read' : c.status === 'reading' ? 'Reading'
        : c.kind === 'craft' ? 'Method' : c.rare ? 'Rare here' : nProblems(c.count)) + (c.hasArticle ? ', ' + fmtWords(c.words) : ', not written yet')));
      btn.onclick = () => Study.open(c.slug);
      li.append(btn);
      list.append(li);
    });
    path.append(list);
    page.append(path);

    if (d.beyond.length) page.append(this.linked('Filed elsewhere, but about this', 'Chapters in other subjects that lean on this one. Read them when these are done.', d.beyond));
    if ((d.reviewsDue || []).length) page.append(reviewList(d.reviewsDue, 'Solve these again'));

    if ((d.mistakes || []).length) {
      const box = el('section', 'mistakes');
      box.append(el('h2', 'section', 'Where it goes wrong for you'), el('p', 'hint', 'From what you wrote after solving this subject’s problems.'));
      const most = d.mistakes[0][1];
      d.mistakes.forEach(([kind, n]) => {
        const row = el('div', 'mrow'), bar = el('span', 'mbar'), fill = el('i');
        fill.style.width = Math.round(100 * n / most) + '%'; bar.append(fill);
        row.append(el('span', 'mkind', MISTAKE_LABEL[kind] || kind), bar, el('span', 'mnum', String(n)));
        box.append(row);
      });
      page.append(box);
    }
    page.append(this.subjectQueue());
    pane.append(page);
  },

  linked(title, why, items) {
    const box = el('section', 'related');
    box.append(el('h2', 'section', title), el('p', 'hint', why), chipRow(items));
    return box;
  },

  subjectQueue() {
    const d = this.subject;
    const box = el('section', 'queue');
    box.append(el('h2', 'section', 'Practise the whole subject'));
    if (!d.queue.length) { box.append(el('p', 'hint', 'No problem in the bank uses this subject.')); return box; }
    box.append(el('p', 'hint', queueWords(d, 'the ones that several chapters use come first')), queueList(d.queue));
    return box;
  },

  /* -------------------------------------------------------- one chapter */
  paintTopic() {
    const d = this.current;
    const pane = $('#topic');
    pane.textContent = ''; pane.scrollTop = 0;
    const page = el('div', 'reading');

    const head = el('header', 'topic-head');
    const say = el('div', 'topic-say');
    const cat = el('button', 'linkbtn', d.category);
    cat.title = 'Everything in ' + d.category + ', in order';
    cat.onclick = () => Study.openSubject(d.subject);
    say.append(cat, el('h1', null, d.title));
    const minutes = d.article ? Math.max(1, Math.round(d.article.words / 230)) : 0;
    say.append(el('p', 'facts', (d.kind === 'craft' ? 'A chapter about how you work.' : d.rare ? 'No problem in this bank uses it; other interviews do.'
      : nProblems(d.count) + ' in the bank use it.') + (minutes ? ' About ' + (minutes >= 90 ? Math.round(minutes / 30) / 2 + ' hours' : minutes + ' minutes') + ' to read.' : '') +
      (d.covers && d.covers.length ? ' It also covers ' + d.covers.join(', ') + '.' : '')));

    const bar = el('div', 'statusbar');
    const st = (d.study || {}).status;
    [['reading', 'I am reading it'], ['done', 'I have read it']].forEach(([s, label]) => {
      const b = el('button', 'pick-b', label);
      b.setAttribute('aria-pressed', st === s ? 'true' : 'false');
      b.onclick = () => this.mark(st === s ? '' : s);
      bar.append(b);
    });
    const left = readAt(d.slug);
    const stop = left && d.article && (d.article.toc || []).find(x => x.id === left);
    if (stop && st !== 'done') {
      const go = el('button', 'linkbtn', 'Go on from “' + stop.text + '”');
      go.onclick = () => this.jump(stop.id);
      bar.append(go);
    }
    say.append(bar);
    head.append(say);
    const node = Sign.map && Sign.map[d.slug], fig = node && Sign.figure(node);
    if (fig) head.append(fig);
    page.append(head);
    if (d.mastery && d.mastery.of) page.append(masteryBar(d.mastery, true));

    /* attempt before reading: a chapter read as the answer to a question you
     * have already struggled with sticks; one read cold does not */
    const tried = ((d.study || {}).extra || {}).tried;
    const gated = !!(d.article && d.tryFirst && !tried);
    if (d.tryFirst) page.append(this.tryFirst(gated));

    if (!d.article) {
      page.append(callout('warn', 'This chapter is not written yet.', 'Its problems are below, and they work.'));
    } else {
      const wrap = el('div', 'chapter-wrap' + (gated ? ' gated' : ''));
      const body = el('article', 'chapter prose');
      body.innerHTML = d.article.html;
      if (d.article.toc.length > 3 && !gated) wrap.append(toc(d.article.toc));
      wrap.append(body);
      page.append(wrap);
      this.wireArticle(body);
      if (gated) {
        body.inert = true;
        const lift = el('button', 'btn gate-lift', 'Read without trying first');
        lift.onclick = () => this.markTried({ pid: d.tryFirst.id, skipped: true, at: new Date().toISOString() });
        wrap.append(lift);
      }
    }

    if (d.drill && d.drill.length) page.append(this.drill());
    if (d.related.length) page.append(this.linked('Read around it', 'What it needs, and what it leads to.', d.related));
    page.append(this.queue());

    const nb = el('section', 'topic-own'), label = el('h2', 'section', 'Your notes');
    const notes = el('textarea', 'topic-notes');
    notes.setAttribute('aria-label', 'Your notes on ' + d.title);
    notes.placeholder = 'The version of this you would write for yourself. Saved as you type.';
    notes.value = (d.study || {}).notes || '';
    notes.oninput = () => {
      d.study.notes = notes.value;
      saver.queueTo('studynotes:' + d.slug, 'api/study/' + encodeURIComponent(d.slug),
                    { notes: notes.value });
    };
    nb.append(label, notes);
    page.append(nb);

    const next = this.nextChapter();
    if (next) {
      const n = el('button', 'next-ch'); n.append(el('span', null, 'Next chapter'), el('b', null, next.title));
      n.onclick = () => Study.open(next.slug);
      page.append(n);
    }
    pane.append(page);
    this.follow();
  },

  mark(status) {
    const d = this.current;
    d.study.status = status;
    const t = this.index.topics.find(x => x.slug === d.slug);
    if (t) t.status = status;
    (this.index.subjects || []).forEach(s => { if (s.chapters.some(c => c.slug === d.slug)) s.done = s.chapters.filter(c => (this.index.topics.find(x => x.slug === c.slug) || {}).status === 'done').length; });
    saver.queueTo('study:' + d.slug, 'api/study/' + encodeURIComponent(d.slug), { status: status }, 0);
    /* the page stays where it is; only the two buttons and the list change */
    document.querySelectorAll('#topic .statusbar .pick-b').forEach((b, i) => {
      const s = ['reading', 'done'][i];
      b.setAttribute('aria-pressed', status === s ? 'true' : 'false');
      b.onclick = () => this.mark(status === s ? '' : s);
    });
    this.paintList();
  },

  /* the next chapter with something to read, in the order of the subjects */
  nextChapter() {
    const all = (this.index.subjects || []).flatMap(s => s.chapters.map(c => this.index.topics.find(t => t.slug === c.slug))).filter(Boolean);
    const at = all.findIndex(t => t.slug === this.current.slug);
    return at < 0 ? null : all.slice(at + 1).find(t => t.hasArticle) || null;
  },

  heads() { return [...document.querySelectorAll('#topic .chapter h2[id]')]; },
  jump(id) {
    const t = document.getElementById(id);
    if (t) $('#topic').scrollTo({ top: t.offsetTop - 28, behavior: Motion.on ? 'smooth' : 'auto' });
  },

  /* the list of sections follows the page, and the place you stopped is kept */
  follow() {
    const pane = $('#topic'), heads = this.heads(), slug = this.current.slug;
    const links = [...document.querySelectorAll('#topic .toc-link')], line = $('#topic .toc-list');
    if (!heads.length) { pane.onscroll = null; return; }
    let queued = false;
    const look = () => {
      queued = false;
      if (!heads[0].isConnected) return;
      let at = -1;
      heads.forEach((h, i) => { if (h.offsetTop - 120 <= pane.scrollTop) at = i; });
      links.forEach((a, i) => { if (i === at) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); a.classList.toggle('past', i < at); });
      const on = links[at];
      if (on && line && line.scrollHeight > line.clientHeight) line.scrollTop = on.offsetTop - line.clientHeight / 2;
      if (at > 0) readAt(slug, heads[at].id);
    };
    pane.onscroll = () => { if (!queued) { queued = true; requestAnimationFrame(look); } };
    look();
  },

  /* j and k step through the sections, n opens the next chapter, / filters */
  key(e) {
    if (e.key === '/') { e.preventDefault(); $('#topicQ').focus(); $('#topicQ').select(); return true; }
    if (!this.current || !state.topic || state.topic.startsWith('subject:')) return false;
    if (e.key === 'n') { const n = this.nextChapter(); if (n) this.open(n.slug); return true; }
    if (e.key !== 'j' && e.key !== 'k') return false;
    const y = $('#topic').scrollTop, tops = this.heads().map(h => h.offsetTop - 28);
    const to = e.key === 'j' ? tops.find(t => t > y + 4) : tops.reverse().find(t => t < y - 4);
    if (to != null || e.key === 'k') $('#topic').scrollTo({ top: to || 0, behavior: Motion.on ? 'smooth' : 'auto' });
    return true;
  },

  tryFirst(gated) {
    const d = this.current;
    const t = d.tryFirst;
    const tried = ((d.study || {}).extra || {}).tried;
    const box = el('section', 'tryfirst' + (gated ? ' hot' : ''));
    box.append(el('h2', null, gated ? 'Try this before you read' : tried && tried.skipped ? 'You skipped this one. It is still worth doing.' : 'You tried this first'));
    if (gated) box.append(el('p', null, 'Give it fifteen minutes. Struggling first and reading second is how the idea sticks; it does not matter whether you solve it.'));
    const list = queueList([t]);
    list.querySelector('a').onclick = (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); this.goTry(t); };
    box.append(list);
    if (gated) {
      const go = el('button', 'btn primary', 'Open it with a 15 minute clock');
      go.onclick = () => this.goTry(t);
      const row = el('div', 'rowbtns'); row.append(go); box.append(row);
    }
    return box;
  },

  goTry(t) {
    const d = this.current;
    const tried = ((d.study || {}).extra || {}).tried;
    if (!tried || tried.skipped) {
      this.markTried({ pid: t.id, at: new Date().toISOString() }, true);
    }
    if (window.Timer) Timer.start(15 * 60000);
    openProblem(t.id);
  },

  markTried(tried, quiet) {
    const d = this.current;
    d.study.extra = Object.assign({}, d.study.extra || {}, { tried: tried });
    saver.queueTo('studyextra:' + d.slug, 'api/study/' + encodeURIComponent(d.slug),
                  { extra: { tried: tried } }, 0);
    if (!tried.skipped && d.mastery) { d.mastery.steps.tried = true; d.mastery.done += 1; }
    if (!quiet) this.paintTopic();
  },

  saveExtra(patch) {
    const d = this.current;
    d.study.extra = Object.assign({}, d.study.extra || {}, patch);
    saver.queueTo('studyextra:' + d.slug, 'api/study/' + encodeURIComponent(d.slug),
                  { extra: patch }, 0);
  },

  /* recognition: this topic's problems mixed with its neighbours' */
  drill() {
    const d = this.current;
    const box = el('section', 'drill');
    box.append(el('h2', 'section', 'Is it this topic?'));
    const prev = ((d.study || {}).extra || {}).drill;
    box.append(el('p', 'hint',
      'Half of these want ' + d.title + '. The other half only look like it. Decide from the opening lines, as you would in the first minute of an interview.' +
      (prev ? ' Last time you had ' + prev.score + ' of ' + prev.total + '.' : '')));
    const answers = {};
    const cards = el('div', 'drill-cards');
    const score = el('div', 'drill-score');
    const finish = () => {
      const total = d.drill.length;
      const right = d.drill.filter(x => answers[x.id] === x.isTopic).length;
      score.textContent = right + ' of ' + total + ' right';
      score.className = 'drill-score ' + (right >= total - 1 ? 'good' : 'meh');
      this.saveExtra({ drill: { score: right, total: total, at: new Date().toISOString() } });
      if (d.mastery) {
        const was = d.mastery.steps.drilled;
        d.mastery.steps.drilled = right >= total - 1;
        if (!was && d.mastery.steps.drilled) d.mastery.done += 1;
        const bar = $('.mastery', $('#topic'));
        if (bar) bar.replaceWith(masteryBar(d.mastery, true));
      }
    };
    d.drill.forEach(x => {
      const c = el('div', 'drill-card');
      const top = el('div', 'drill-top');
      top.append(el('span', 'pcard-title', x.title));
      const tags = el('span', 'pcard-tags');
      if (x.company) tags.append(companyLabel(x.company));
      if (x.difficulty) tags.append(el('span', 'lvl ' + x.difficulty, pretty(x.difficulty)));
      top.append(tags);
      c.append(top, el('p', 'drill-text', x.excerpt));
      const btns = el('div', 'rowbtns');
      const yes = el('button', 'btn', 'Yes, ' + d.title);
      const no = el('button', 'btn', 'No, something else');
      const verdict = el('span', 'drill-verdict');
      const answer = (v) => {
        if (x.id in answers) return;
        answers[x.id] = v;
        const ok = v === x.isTopic;
        verdict.textContent = ok ? 'Right.' : 'It is ' + (x.isTopic ? '' : 'not ') + d.title + '.';
        verdict.className = 'drill-verdict ' + (ok ? 'good' : 'bad');
        c.classList.add(ok ? 'right' : 'wrong');
        yes.disabled = no.disabled = true;
        btns.append(problemLink(x.id, 'btn ghost', 'Open it'));
        if (Object.keys(answers).length === d.drill.length) finish();
      };
      yes.onclick = () => answer(true);
      no.onclick = () => answer(false);
      btns.append(yes, no, verdict);
      c.append(btns);
      cards.append(c);
    });
    box.append(cards, score);
    const again = el('button', 'btn ghost', 'Another set');
    again.onclick = async () => {
      try {
        const fresh = await api('api/topics/' + encodeURIComponent(d.slug));
        d.drill = fresh.drill;
        box.replaceWith(this.drill());
      } catch (e) {}
    };
    const againRow = el('div', 'rowbtns'); againRow.append(again); box.append(againRow);
    return box;
  },

  /* practice queue: the problems in this bank that drill the topic */
  queue() {
    const d = this.current;
    const box = el('section', 'queue');
    box.append(el('h2', 'section', 'Practise it'));
    if (!d.queue.length) {
      box.append(el('p', 'hint', d.kind === 'craft'
        ? 'This chapter is about how you work, so every problem practises it.'
        : 'No problem in the bank uses this topic, so there is nothing to practise on here.'));
      return box;
    }
    box.append(el('p', 'hint', queueWords(d, 'easiest first')), queueList(d.queue));
    return box;
  },

  /* runnable snippets and self-check answers inside the article */
  wireArticle(root) {
    const d = this.current;
    const scratch = (d.study || {}).scratch || {};

    root.querySelectorAll('.snippet').forEach(box => {
      const idx = box.getAttribute('data-snippet');
      const code = box.querySelector('code');
      const saved = scratch[idx];
      if (saved != null) code.textContent = saved;
      const bar = el('div', 'snippet-bar');
      if (!box.classList.contains('runnable') && (box.getAttribute('data-lang') || 'text') === 'text') bar.hidden = true;
      bar.append(el('span', 'snippet-lang', pretty(box.getAttribute('data-lang') || 'text')));
      Ink.paint(code);
      if (box.classList.contains('runnable')) {
        code.setAttribute('contenteditable', 'plaintext-only');
        code.spellcheck = false;
        code.addEventListener('input', () => {
          Ink.paint(code);
          const s = Object.assign({}, (Study.current.study || {}).scratch || {});
          s[idx] = code.textContent;
          Study.current.study.scratch = s;
          saver.queueTo('studyscratch:' + d.slug,
                        'api/study/' + encodeURIComponent(d.slug), { scratch: s });
        });
        const run = el('button', 'snippet-run', 'Run');
        const out = el('pre', 'snippet-out');
        out.hidden = true;
        const spec = d.article.snippets[idx] || {};
        const recalled = (((d.study || {}).extra || {}).recall || {})[idx];
        let recalling = false;
        const memBadge = el('span', 'snippet-recalled', recalled ? 'Written from memory' : '');
        run.onclick = async () => {
          run.disabled = true; run.textContent = 'Running';
          out.hidden = false; out.className = 'snippet-out';
          out.textContent = '';
          try {
            const r = await api('api/scratch', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ snippet: code.textContent }),
            });
            const text = [r.printed || '', r.value ? '=> ' + r.value : '',
                          r.error || ''].filter(Boolean).join('\n').trim();
            out.textContent = text || '(no output)';
            if (r.error) out.className = 'snippet-out bad';
            /* the block's own asserts are the grader: clean exit from a body
             * you typed yourself, with no `...` left in it, is a recall */
            if (!r.error && recalling && code.textContent.indexOf('...  # write it') < 0) {
              recalling = false;
              const recall = Object.assign({}, ((d.study || {}).extra || {}).recall || {});
              recall[idx] = true;
              Study.saveExtra({ recall: recall });
              memBadge.textContent = 'Written from memory';
              if (d.mastery && !d.mastery.steps.recalled) {
                d.mastery.steps.recalled = true; d.mastery.done += 1;
                const bar = $('.mastery', $('#topic'));
                if (bar) bar.replaceWith(masteryBar(d.mastery, true));
              }
            }
          } catch (e) {
            out.className = 'snippet-out bad';
            out.textContent = e.message;
          }
          run.disabled = false; run.textContent = 'Run';
        };
        let fromMemory = null;
        if (spec.stub) {
          fromMemory = el('button', 'snippet-reset', 'From memory');
          fromMemory.title = 'Blank the function bodies; the asserts grade what you type';
          fromMemory.onclick = () => {
            code.textContent = spec.stub; Ink.paint(code);
            recalling = true;
            out.hidden = true;
            code.focus();
          };
        }
        const reset = el('button', 'snippet-reset', 'Reset');
        reset.title = 'Put the chapter’s version back';
        reset.onclick = () => {
          const s = Object.assign({}, (Study.current.study || {}).scratch || {});
          delete s[idx];
          Study.current.study.scratch = s;
          saver.queueTo('studyscratch:' + d.slug,
                        'api/study/' + encodeURIComponent(d.slug), { scratch: s }, 0);
          const fresh = (d.article.snippets[idx] || {}).code || '';
          code.textContent = fresh; Ink.paint(code);
        };
        const toEditor = el('button', 'snippet-reset', 'To editor');
        toEditor.title = 'Copy this into the problem editor';
        toEditor.onclick = () => {
          if (!state.editor) { toEditor.textContent = 'Open a problem first'; return; }
          state.editor.setValue(code.textContent);
          Study.close();
        };
        bar.append(run);
        if (fromMemory) bar.append(fromMemory);
        bar.append(reset, toEditor, memBadge);
        box.append(bar, out);
      } else {
        box.append(bar);
      }
    });

    const checked = new Set(((d.study || {}).checked) || []);
    root.querySelectorAll('.check').forEach(box => {
      const n = box.getAttribute('data-check');
      const btn = box.querySelector('.reveal');
      const ans = box.querySelector('.a');
      if (checked.has(Number(n))) { ans.hidden = false; btn.textContent = 'Hide answer'; }
      btn.onclick = () => {
        ans.hidden = !ans.hidden;
        btn.textContent = ans.hidden ? 'Show answer' : 'Hide answer';
        if (ans.hidden) checked.delete(Number(n)); else checked.add(Number(n));
        Study.current.study.checked = Array.from(checked);
        saver.queueTo('studychecks:' + d.slug, 'api/study/' + encodeURIComponent(d.slug),
                      { checked: Array.from(checked) }, 0);
      };
    });

    /* [[p:id]] links open the problem in the editor */
    root.querySelectorAll('a.plink').forEach(a => {
      a.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        const id = (a.getAttribute('href') || '').replace(/^\?id=/, '');
        if (id) openProblem(id);
      });
    });

    /* [[topic]] links render as ?topic=slug; keep them inside the app */
    root.querySelectorAll('a.tlink').forEach(a => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        const slug = (a.getAttribute('href') || '').replace(/^\?study=/, '');
        if (slug) Study.open(slug);
      });
    });
  },

  wire() {
    const q = $('#topicQ');
    q.oninput = () => { Study.filter = q.value; Study.paintList(); };
    q.onkeydown = (e) => {
      if (e.key === 'Enter') { const f = $('#study .tn-row'); if (f) f.click(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); const f = $('#study .tn-row'); if (f) f.focus(); }
    };
    $('#study').addEventListener('keydown', (e) => {
      const row = e.target.closest('.tn-row');
      if (!row || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      e.preventDefault();
      const all = [...document.querySelectorAll('#study .tn-row')], to = all[all.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)];
      (to || q).focus();
    });
    $('#studyIndexBtn').onclick = () => Study.openIndex();
    $('#studyCloseBtn').onclick = () => Study.close();
    wireStudySplitter();
  },
};

/* -------------------------------------------------------------- helpers */
function nProblems(n) {
  return n + (n === 1 ? ' problem' : ' problems');
}

function fmtWords(n) {
  return n >= 1000 ? Math.round(n / 100) / 10 + 'k words' : n + ' words';
}

/* where you stopped in a chapter: read it, or write it down */
function readAt(slug, id) {
  let all = {};
  try { all = JSON.parse(localStorage.getItem('fp:readat') || '{}'); } catch (e) { /* private mode */ }
  if (!id) return all[slug] || '';
  if (all[slug] === id) return id;
  delete all[slug]; all[slug] = id;
  const keep = Object.entries(all).slice(-60);
  try { localStorage.setItem('fp:readat', JSON.stringify(Object.fromEntries(keep))); } catch (e) { /* private mode */ }
  return id;
}

function callout(kind, title, text) {
  const c = el('div', 'callout ' + kind);
  c.append(el('b', null, title), ' ' + (text || ''));
  return c;
}

/* the sections of the chapter: beside it when there is room, folded above it when not */
function toc(items) {
  const wide = matchMedia('(min-width:1240px)').matches;
  const box = el('details', 'toc');
  box.open = wide;
  box.append(el('summary', 'toc-head', 'In this chapter'));
  const list = el('nav', 'toc-list'); list.setAttribute('aria-label', 'Sections');
  items.filter(i => i.level === 2).forEach(i => {
    const a = el('button', 'toc-link', i.text);
    a.onclick = () => { if (!matchMedia('(min-width:1240px)').matches) box.open = false; Study.jump(i.id); };
    list.append(a);
  });
  box.append(list);
  return box;
}

function chipRow(items) {
  const wrap = el('div', 'chips');
  items.forEach(r => {
    const b = el('button', 'chip');
    b.append(el('span', null, r.title));
    const more = [r.kind === 'prerequisite' ? 'needed first' : r.kind ? 'comes next' : r.subjectName, r.hasArticle ? '' : 'not written yet'].filter(Boolean).join(', ');
    if (more) b.append(el('span', 'chip-kind', more));
    b.onclick = () => Study.open(r.slug);
    wrap.append(b);
  });
  return wrap;
}

function queueWords(d, order) {
  const done = d.queue.filter(q => q.status === 'solved').length;
  return d.queue.length + (d.queueTotal > d.queue.length ? ' of its ' + d.queueTotal.toLocaleString() : '') + ' problems, ' + order + '. ' +
    (done ? 'You have solved ' + done + '.' : 'None solved yet.');
}
function queueList(items) {
  const list = el('div', 'qlist');
  items.forEach(q => {
    const row = problemLink(q.id, 'qrow');
    row.append(el('span', 'floor' + (q.status ? ' ' + q.status : '')), el('span', 'qtitle r-name', cleanTitle(q.title) || q.title));
    if (q.chapters > 1) row.append(el('span', 'q-note', 'in ' + q.chapters + ' chapters'));
    if (q.hasSolution) row.append(el('span', 'q-note', 'has a solution'));
    row.append(q.company ? companyLabel(q.company, 'q-co') : el('span', 'q-co'), el('span', q.difficulty ? 'q-lvl lvl ' + q.difficulty : 'q-lvl', q.difficulty ? pretty(q.difficulty) : ''));
    list.append(row);
  });
  return list;
}

const MISTAKE_LABEL = {
  'misread': 'Misread the statement', 'wrong-tool': 'Picked the wrong tool',
  'wrong-state': 'Wrong state or invariant', 'off-by-one': 'Off by one',
  'edge-case': 'Missed an edge case', 'complexity': 'Too slow', 'bug': 'Plain bug',
  'none': 'Nothing went wrong',
};

/* a chapter is a small building too: one floor for each step towards knowing it */
const STEP_WORDS = (m) => ({ tried: 'Try a problem first', read: 'Read the chapter', recalled: 'Write the code from memory',
  drilled: 'Tell it apart from its neighbours', solved: 'Solve ' + m.solvedOf + ' of its problems' });
function stepsMark(t) {
  const box = el('span', 'steps'), m = t.mastery || {}, of = m.of || 1, done = m.of ? m.done : t.status === 'done' ? 1 : 0;
  if (!done) { box.className = 'steps none'; return box; }       // a mark means you have begun
  for (let i = of - 1; i >= 0; i--) box.append(el('i', i < done ? 'on' : ''));
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', done + ' of ' + of + ' steps done');
  box.title = done + ' of ' + of + ' steps done';
  return box;
}
function masteryBar(m) {
  const words = STEP_WORDS(m), box = el('ol', 'mastery');
  box.setAttribute('aria-label', m.done + ' of ' + m.of + ' steps to know this topic');
  Object.entries(m.steps).forEach(([k, v]) => {
    if (v === null) return;
    const li = el('li', v ? 'on' : '');
    li.append(el('span', null, words[k] + (k === 'solved' && !v && m.solved ? ', ' + m.solved + ' so far' : '')));
    if (v) li.setAttribute('aria-label', words[k] + ', done');
    box.append(li);
  });
  return box;
}

function reviewList(due, title) {
  const box = el('section', 'reviews');
  box.append(el('h2', 'section', title));
  box.append(el('p', 'hint', 'Start each from an empty editor, then say honestly how it went. It comes back later if you did it alone, and tomorrow if you did not.'));
  const list = el('div', 'qlist');
  due.forEach(r => {
    const row = el('div', 'qrow review-row');
    const note = el('span', 'q-note', 'Time ' + (r.stage + 1) + (r.lapses ? ', forgotten ' + r.lapses + (r.lapses === 1 ? ' time' : ' times') : ''));
    const pass = el('button', 'btn small', 'Solved it alone'), fail = el('button', 'btn small', 'Needed help');
    const mark = async (passed) => {
      pass.disabled = fail.disabled = true;
      try {
        await api('api/reviews/' + encodeURIComponent(r.id), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passed: passed }),
        });
        row.classList.add('done');
        if (Study.reviews) Study.reviews.due = (Study.reviews.due || []).filter(x => x.id !== r.id);
        note.textContent = passed ? 'Back in ' + [10, 30, 90, 90][Math.min(r.stage, 3)] + ' days' : 'Back tomorrow';
        pass.remove(); fail.remove();
      } catch (e) { pass.disabled = fail.disabled = false; Shell.say('That was not saved: ' + e.message); }
    };
    pass.onclick = () => mark(true); fail.onclick = () => mark(false);
    row.append(el('span', 'floor review'), problemLink(r.id, 'qtitle r-name', cleanTitle(r.title) || r.title));
    if (r.difficulty) row.append(el('span', 'q-lvl lvl ' + r.difficulty, pretty(r.difficulty)));
    row.append(note, pass, fail);
    list.append(row);
  });
  box.append(list);
  return box;
}

/* Colour for the code in a chapter, laid over the text without touching it, so a
   snippet you are typing in stays plain text underneath (CSS custom highlights). */
const Ink = {
  RULES: [['com', /#[^\n]*|\/\/[^\n]*/y], ['str', /"""[\s\S]*?"""|'''[\s\S]*?'''|[rbf]?"(?:\\.|[^"\\\n])*"|[rbf]?'(?:\\.|[^'\\\n])*'/y],
    ['num', /\b\d[\d_.]*(?:e[+-]?\d+)?\b/yi],
    ['kw', /\b(?:def|class|return|if|elif|else|for|while|in|not|and|or|is|import|from|as|with|yield|lambda|pass|break|continue|raise|try|except|finally|assert|None|True|False|int|void|bool|const|auto|new|public|private|static|struct|SELECT|FROM|WHERE|JOIN|GROUP|ORDER|BY|ON|LEFT|HAVING|LIMIT)\b/y],
    ['def', /\b[A-Za-z_]\w*(?=\()/y], ['', /\w+|\s+|[^\w\s]/y]],
  marks: new WeakMap(),
  paint(code) {
    if (!window.Highlight || !CSS.highlights) return;
    (this.marks.get(code) || []).forEach(([k, r]) => { const h = CSS.highlights.get('ink-' + k); if (h) h.delete(r); });
    const mine = [], walk = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const s = n.data;
      for (let i = 0; i < s.length;) {
        let step = 1;
        for (const [k, re] of this.RULES) {
          re.lastIndex = i;
          const m = re.exec(s);
          if (!m) continue;
          step = m[0].length;
          if (k) {
            const r = new Range(); r.setStart(n, i); r.setEnd(n, i + step);
            if (!CSS.highlights.has('ink-' + k)) CSS.highlights.set('ink-' + k, new Highlight());
            CSS.highlights.get('ink-' + k).add(r); mine.push([k, r]);
          }
          break;
        }
        i += step;
      }
    }
    this.marks.set(code, mine);
  },
};

/* drag the edge between the list and the board; the width is remembered */
function wireStudySplitter() {
  const bar = $('#studySplit'), main = $('#study');
  const apply = (px) => main.style.setProperty('--rail', px + 'px');
  const saved = parseInt(localStorage.getItem('fp:studysplit') || '0', 10);
  if (saved > 220 && saved < 620) apply(saved);
  bar.addEventListener('pointerdown', (e) => {
    e.preventDefault(); bar.setPointerCapture(e.pointerId);
    document.body.classList.add('dragging');
    const x0 = main.getBoundingClientRect().left + parseFloat(getComputedStyle(main).paddingLeft);
    bar.onpointermove = (m) => { const px = Math.round(Math.max(240, Math.min(m.clientX - x0 - 8, 600))); apply(px); remember('studysplit', String(px)); };
  });
  bar.addEventListener('lostpointercapture', () => { bar.onpointermove = null; document.body.classList.remove('dragging'); });
  bar.addEventListener('dblclick', () => { main.style.removeProperty('--rail'); try { localStorage.removeItem('fp:studysplit'); } catch (e) { /* private mode */ } });
}
