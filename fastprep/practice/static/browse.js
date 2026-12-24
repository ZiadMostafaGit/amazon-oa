/* browse.js — the problem browser: a full page from the top bar, and the same
 * thing as a drawer over the editor when you press / while solving.
 *
 * Also the two marks used wherever a problem is listed: the company's logo and
 * the report strip (when the question was actually reported).
 *
 * Loaded before app.js; borrows $, el, state, api and friends at call time. */
'use strict';

/* ------------------------------------------------------------------- marks */
const Logos = {
  byName: null,
  file(name) {
    if (!this.byName) this.byName = (window.__BOOT__ && window.__BOOT__.logos) || {};
    return this.byName[name] || '';
  },
};

/* the company's logo, or its initial when there is no logo for it */
function companyMark(name) {
  const box = el('span', 'co-mark');
  box.setAttribute('aria-hidden', 'true');
  const initial = () => { box.textContent = (name || '?').trim().charAt(0).toUpperCase(); };
  const file = Logos.file(name);
  if (!file) { initial(); return box; }
  const img = el('img');
  img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
  img.onload = () => box.classList.add('has-logo');
  img.onerror = initial;
  img.src = url('logos/' + file);
  box.append(img);
  return box;
}

function companyLabel(name, cls) {
  const s = el('span', 'co' + (cls ? ' ' + cls : ''));
  if (name) s.append(companyMark(name), el('span', 'co-name', name));
  return s;
}

/* the last twelve months, one bar each: taller = reported more often */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function shortDate(iso) {
  const [y, m, d] = String(iso || '').slice(0, 10).split('-').map(Number);
  return y ? d + ' ' + MONTHS[m - 1] + ' ' + y : '';
}
function reportStrip(dates) {
  const list = dates || [];
  const box = el('span', 'strip');
  const now = new Date();
  for (let back = 11; back >= 0; back--) {
    const m = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const key = m.getFullYear() + '-' + String(m.getMonth() + 1).padStart(2, '0');
    const n = list.filter(x => x.startsWith(key)).length;
    const bar = el('i', n ? 'on' : '');
    if (n) bar.style.height = Math.min(18, 5 + n * 2.5) + 'px';
    box.append(bar);
  }
  const label = list.length
    ? 'Reported ' + list.length + (list.length === 1 ? ' time' : ' times') + ', last on ' +
      shortDate(list.slice().sort().pop()) + '. One bar per month for the last 12 months.'
    : 'No report dates recorded.';
  box.title = label;
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', label);
  return box;
}

/* the bank stores PHONE SCREEN and breadth_first_search; people read words */
function pretty(v) {
  const s = String(v).replace(/_/g, ' ');
  if (s === s.toUpperCase() && s.length <= 3) return s;          // OA, SQL
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}
const stageLabel = (s) => pretty(s).replace(/^Onsite interview$/, 'Onsite');

/* -------------------------------------------------------------------- rows */
const STATUS_WORD = { solved: 'Solved', attempted: 'Tried, not solved', review: 'To solve again' };

function resultRow(p) {
  const here = state.current && state.current.id === p.id;
  const a = problemLink(p.id, 'result' + (here ? ' active' : ''));
  a.dataset.id = p.id;
  const pr = p.progress || {};

  const floor = el('span', 'floor' + (pr.status ? ' ' + pr.status : ''));
  floor.setAttribute('role', 'img');
  floor.setAttribute('aria-label', STATUS_WORD[pr.status] || 'Not started');
  floor.title = STATUS_WORD[pr.status] || 'Not started';

  const title = el('span', 'r-title');
  title.append(el('span', 'r-name', cleanTitle(p.title) || p.id));
  if (pr.bookmarked) title.append(Object.assign(el('span', 'r-mark', 'Saved'), { title: 'Bookmarked' }));
  if (p.format === 'tabular') title.append(el('span', 'r-mark', 'SQL'));
  if (Sync.isFresh(p)) title.append(Object.assign(el('span', 'r-mark new', 'New'), { title: 'Added to the bank on ' + shortDate(p.addedAt) }));

  const stages = (p.stages || []).map(stageLabel);
  const stage = el('span', 'r-stage', stages.slice(0, 2).join(', ') + (stages.length > 2 ? ' and ' + (stages.length - 2) + ' more' : ''));
  stage.title = stages.join(', ');

  const seen = el('span', 'r-seen');
  seen.append(reportStrip(p.lastSeen), el('span', 'r-times', (p.seenCount || 0) + '×'));

  const prio = el('span', 'r-prio ' + prioClass(p.priority || 0), p.priority ? String(p.priority) : '');
  if (p.priority) prio.title = 'Interview priority ' + p.priority + ' of 100: the company, and how often and how lately it is asked';

  a.append(floor, title, companyLabel(p.company, 'r-co'),
           el('span', 'r-diff' + (p.difficulty ? ' lvl ' + p.difficulty : ''), p.difficulty ? pretty(p.difficulty) : ''),
           stage, seen, prio);
  return a;
}

/* ---------------------------------------------------------------- the page */
const Browse = {
  COLUMNS: [['title', 'Problem', 'h-title'], ['company', 'Company', 'h-co'], ['difficulty', 'Difficulty', 'h-diff'],
            [null, 'Stage', 'h-stage'], ['recent', 'Reported', 'h-seen'], ['priority', 'Priority', 'h-prio']],
  opened: new Set(['Stage', 'Difficulty']),      // the filter groups you left open
  slow: null,

  show() {
    View.open('problems');
    pushUrl();
    const on = $('#list .result.active');
    if (on) on.scrollIntoView({ block: 'center' });
    if (matchMedia('(hover:hover)').matches) $('#q').focus({ preventScroll: true });     // a phone would open its keyboard
  },

  toggle() { state.browseOpen ? View.leave() : Motion.back(() => this.show()); },

  /* column heads sort; the same one again reverses it */
  paintHead() {
    const host = $('#listHead');
    host.textContent = '';
    host.append(el('span'));
    this.COLUMNS.forEach(([key, label, cls]) => {
      if (!key) { host.append(el('span', cls, label)); return; }
      const on = state.sort === key;
      const b = el('button', cls + (on ? ' on' : ''), label + (on ? (currentDirection() === 'asc' ? ' ↑' : ' ↓') : ''));
      b.title = on ? 'Reverse the order' : 'Sort by ' + label.toLowerCase();
      b.onclick = () => {
        if (on) flipDirection(); else { state.sort = key; state.dir = ''; $('#sort').value = key; paintDirButton(); }
        reload();
      };
      host.append(b);
    });
  },

  /* ---------------------------------------------------- what is filtered */
  /* every filter that is on, in words, with the way to take just that one off */
  active() {
    const out = [], none = (k) => ({ company: 'No company', difficulty: 'No difficulty', stage: 'No stage', topic: 'No topic' })[k] || 'No ' + (FACET_TITLES[k] || k).toLowerCase();
    MULTI.forEach(k => state.filters[k].forEach(v => out.push({
      key: k, text: v === UNSET ? none(k) : k === 'company' ? v : k === 'stage' ? stageLabel(v) : pretty(v),
      clear: () => state.filters[k].delete(v) })));
    const words = { q: v => '“' + v + '”', seenFrom: v => 'Last reported after ' + shortDate(v), seenTo: v => 'Last reported before ' + shortDate(v),
      seenOnFrom: v => 'Reported after ' + shortDate(v), seenOnTo: v => 'Reported before ' + shortDate(v),
      minSeen: v => 'Reported ' + v + ' times or more', maxSeen: v => 'Reported ' + v + ' times or fewer',
      status: v => ({ none: 'Not started', attempted: 'Tried', solved: 'Solved', review: 'To solve again' })[v] || v };
    Object.keys(words).forEach(k => { if (state[k]) out.push({ key: k, text: words[k](state[k]), clear: () => { state[k] = ''; if (k === 'q') $('#q').value = ''; } }); });
    const flags = { bookmarked: 'Bookmarked', hasNotes: 'With notes', hasImages: 'With screenshots', hasSolution: 'With a solution' };
    FLAGS.forEach(k => { if (state[k]) out.push({ key: k, text: flags[k], clear: () => { state[k] = false; } }); });
    return out;
  },

  drop(f) {
    this.held = $('#activeChips').contains(document.activeElement);
    f.clear(); if (f.key === 'q' && state.sort === 'relevance') { state.sort = 'priority'; $('#sort').value = 'priority'; paintDirButton(); } renderFilters(); reload(); },

  paintChips() {
    const host = $('#activeChips'), list = this.active(), had = this.held; this.held = false;
    host.textContent = '';
    list.forEach(f => {
      const b = el('button', 'chip on'); b.append(el('span', null, f.text), el('i', 'x'));
      b.setAttribute('aria-label', 'Remove ' + f.text); b.title = 'Remove this one';
      b.onclick = () => this.drop(f);
      host.append(b);
    });
    if (had && host.lastElementChild) host.lastElementChild.focus();
    else if (had && matchMedia('(hover:hover)').matches) $('#q').focus();
    const n = list.filter(f => f.key !== 'q').length;
    $('#filtersBtn').textContent = $('#drawer').classList.contains('show-filters') ? 'Show them' : n ? 'Filters, ' + n + ' on' : 'Filters';
  },

  /* the companies with the most problems stand up behind the board like index tabs.
     app.js calls this at the start of every new search, so it also says "looking" */
  paintCompanies() {
    this.paintChips(); this.busy();
    const host = $('#companyRow'), at = host.scrollLeft, picked = state.filters.company;
    host.textContent = '';
    const tab = (label, on, run, mark, n) => {
      const b = el('button', 'co-tab'); b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (mark) b.append(companyMark(mark));
      b.append(el('span', null, label)); if (n) b.append(el('span', 'n', n.toLocaleString()));
      b.onclick = run; host.append(b);
    };
    const all = ((state.facets && state.facets.company) || []).filter(c => !c.unset);
    tab('All', !picked.size, () => { picked.clear(); renderFilters(); reload(); });
    const top = all.slice(0, 14);
    all.slice(14).filter(c => picked.has(c.value)).forEach(c => top.unshift(c));      // one you picked further down stands here too
    top.forEach(c => tab(c.value, picked.has(c.value), () => {
      if (picked.has(c.value)) picked.delete(c.value); else picked.add(c.value);
      renderFilters(); reload();
    }, c.value, c.count));
    host.scrollLeft = at;
  },

  busy() {
    const r = $('#results');
    r.classList.add('busy'); r.setAttribute('aria-busy', 'true');
    clearTimeout(this.slow);
    this.slow = setTimeout(() => {
      const n = $('#count'); n.textContent = 'Still looking. ';
      const b = el('button', 'linkbtn', 'Try again'); b.onclick = () => reload(); n.append(b);
    }, 6000);
  },
  ready() {
    clearTimeout(this.slow);
    $('#results').classList.remove('busy'); $('#results').removeAttribute('aria-busy');
  },

  /* nothing matched: say which filter is in the way, and what taking it off would show */
  async explain(box) {
    const list = this.active();
    const tries = await Promise.all(list.map(async (f, i) => {
      const back = { filters: Object.fromEntries(MULTI.map(k => [k, new Set(state.filters[k])])), rest: {} };
      SINGLE.concat(FLAGS).forEach(k => { back.rest[k] = state[k]; });
      const q0 = $('#q').value; f.clear();
      const qs = queryString({ limit: 1, offset: 0 });
      MULTI.forEach(k => { state.filters[k].clear(); back.filters[k].forEach(v => state.filters[k].add(v)); });
      Object.assign(state, back.rest); $('#q').value = q0;
      try { return [(await api('api/problems?' + qs)).total, list[i]]; } catch (e) { return [0, list[i]]; }
    }));
    if (!box.isConnected) return;
    const good = tries.filter(t => t[0] > 0).sort((a, b) => b[0] - a[0]);
    const host = box.querySelector('.nothing-try');
    good.forEach(([n, f]) => {
      const b = el('button', 'btn', 'Without ' + f.text + ': ' + n.toLocaleString() + (n === 1 ? ' problem' : ' problems'));
      b.onclick = () => this.drop(f);
      host.append(b);
    });
    if (!good.length && list.length > 1) host.append(el('p', null, 'Taking off any single one still leaves nothing.'));
  },

  /* j / k and the arrows walk the rows, Enter opens the one in focus */
  async move(delta, to) {
    const rows = [...document.querySelectorAll('#list .result')], at = rows.indexOf(document.activeElement);
    if (delta > 0 && at === rows.length - 1 && at >= 0 && state.items.length < state.total) { await this.next(); return this.move(1); }
    const next = to === 'first' ? rows[0] : to === 'last' ? rows[rows.length - 1] : rows[at < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, at + delta))];
    if (next) { next.focus({ preventScroll: true }); next.scrollIntoView({ block: 'nearest' }); }
  },

  next() {
    if (!this.paging) this.paging = loadMore().catch(e => Shell.say('The next problems did not load: ' + e.message)).finally(() => { this.paging = null; });
    return this.paging;
  },

  wire() {
    $('#menuBtn').onclick = () => this.toggle();
    $('#drawerClose').onclick = closeDrawer;
    $('#scrim').onclick = closeDrawer;
    $('#filtersBtn').onclick = () => {
      const on = $('#drawer').classList.toggle('show-filters');
      $('#filtersBtn').setAttribute('aria-expanded', on ? 'true' : 'false');
      this.paintChips();
    };
    /* the filter groups stay as you left them when the list is drawn again */
    const facets = $('#facets'), name = (d) => d.querySelector('summary span').textContent;
    facets.addEventListener('toggle', (e) => { if (e.target.isConnected) this.opened[e.target.open ? 'add' : 'delete'](name(e.target)); }, true);
    const keep = () => facets.querySelectorAll('details').forEach(d => { if (this.opened.has(name(d))) d.open = true; });
    new MutationObserver(keep).observe(facets, { childList: true });
    keep();
    $('#drawer').addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const row = e.target.closest('.result'), search = e.target === $('#q');
      if (!row && !search) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); this.move(1); }
      else if (e.key === 'ArrowUp' && row) { e.preventDefault(); if (row === $('#list .result')) $('#q').focus(); else this.move(-1); }
      else if (search && e.key === 'Enter') { const f = $('#list .result'); if (f) f.click(); }
      else if (row && e.key === 'Home') { e.preventDefault(); this.move(0, 'first'); }
      else if (row && e.key === 'End') { e.preventDefault(); this.move(0, 'last'); }
      else if (row && e.key === 'x') { const f = this.active().pop(); if (f) this.drop(f); }
    });
    /* the next fifty are fetched before you reach the end of these */
    new IntersectionObserver((es) => {
      if (es.some(x => x.isIntersecting) && state.items.length && state.items.length < state.total && $('#results').getClientRects().length && !this.paging) this.next();
    }, { root: $('#results'), rootMargin: '600px' }).observe($('#more'));
  },
};

function renderList(append) {
  const host = $('#list');
  Browse.ready();
  if (!append) host.textContent = '';
  Browse.paintHead();
  $('#listHead').hidden = !state.items.length;
  if (!state.items.length && !append) {
    const box = el('div', 'nothing'), on = Browse.active();
    box.append(el('h2', null, on.length ? 'No problem fits all of this' : 'The bank is empty'));
    box.append(el('p', null, on.map(f => f.text).join(', ')), el('div', 'nothing-try'));
    if (on.length) {
      const b = el('button', 'btn ghost', 'Clear all'); b.onclick = () => $('#clearAll').click();
      box.append(b);
    }
    host.append(box);
    if (on.length > 1) Browse.explain(box);
  }
  const from = append ? host.querySelectorAll('.result').length : 0;
  state.items.slice(from).forEach(p => host.append(resultRow(p)));

  $('#count').textContent = state.total.toLocaleString() + (state.total === 1 ? ' problem' : ' problems');

  const more = $('#more');
  more.textContent = '';
  if (state.items.length < state.total) {
    const b = el('button', 'btn', 'Show ' + Math.min(state.limit, state.total - state.items.length) + ' more');
    b.onclick = () => Browse.next();
    more.append(b, el('span', null, state.items.length.toLocaleString() + ' of ' + state.total.toLocaleString() + ' shown'));
  } else if (state.total > 12) more.append(el('span', null, 'That is all ' + state.total.toLocaleString() + '.'));
}

/* -------------------------------------------------------------- the drawer */
/* over the editor while solving; from any other page, the full page */
function openDrawer() {
  if (View.current() !== 'solve' || !state.current) { Browse.show(); $('#q').focus(); $('#q').select(); return; }
  state.drawerOpen = true;
  View.sync();
  setTimeout(() => $('#q').focus(), 30);
}
function closeDrawer() {
  if (state.browseOpen) { View.leave(); return; }
  if (!state.drawerOpen) return;
  state.drawerOpen = false;
  View.sync();
  if (state.editor) state.editor.focus();
}
const drawerOpen = () => !!state.drawerOpen;
