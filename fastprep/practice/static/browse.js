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
function resultRow(p) {
  const a = problemLink(p.id, 'result' + (state.current && state.current.id === p.id ? ' active' : ''));
  a.dataset.id = p.id;
  const pr = p.progress || {};

  const dot = el('span', 'r-dot' + (pr.status ? ' ' + pr.status : ''));
  dot.title = pr.status ? pretty(pr.status) : 'Not started';

  const title = el('span', 'r-title');
  title.append(el('span', 'r-name', cleanTitle(p.title) || p.id));
  if (pr.bookmarked) title.append(Object.assign(el('span', 'r-star', '★'), { title: 'Bookmarked' }));
  if (Sync.isFresh(p)) title.append(Object.assign(el('span', 'tag fresh', 'New'),
    { title: 'Added to this bank ' + p.addedAt.slice(0, 10) + ' by the background sync' }));
  if (p.format === 'tabular') title.append(el('span', 'tag plain', 'SQL'));

  const stages = (p.stages || []).map(stageLabel);
  const stage = el('span', 'r-stage', stages.slice(0, 2).join(', ') + (stages.length > 2 ? ' +' + (stages.length - 2) : ''));
  stage.title = stages.join(', ');

  const seen = el('span', 'r-seen');
  seen.append(reportStrip(p.lastSeen), el('span', 'r-times', (p.seenCount || 0) + '×'));

  const prio = el('span', 'r-prio ' + prioClass(p.priority || 0), p.priority ? String(p.priority) : '');
  if (p.priority) prio.title = 'Interview priority ' + p.priority + ' of 100: company, how often and how recently it is asked';

  a.append(dot, title, companyLabel(p.company, 'r-co'),
           el('span', 'r-diff diff ' + (p.difficulty || ''), p.difficulty ? pretty(p.difficulty) : ''),
           stage, seen, prio);
  return a;
}

/* ---------------------------------------------------------------- the page */
const Browse = {
  COLUMNS: [['title', 'Problem', 'h-title'], ['company', 'Company', 'h-co'], ['difficulty', 'Difficulty', 'h-diff'],
            [null, 'Stage', 'h-stage'], ['recent', 'Reported', 'h-seen'], ['priority', 'Priority', 'h-prio']],

  show() {
    View.open('problems');
    pushUrl();
    const on = $('#list .result.active');
    if (on) on.scrollIntoView({ block: 'center' });
    $('#q').focus({ preventScroll: true });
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

  /* the companies with the most problems, one click each */
  paintCompanies() {
    const host = $('#companyRow');
    host.textContent = '';
    const picked = state.filters.company;
    ((state.facets && state.facets.company) || []).filter(c => !c.unset).slice(0, 14).forEach(c => {
      const b = el('button', 'co-pill');
      b.setAttribute('aria-pressed', picked.has(c.value) ? 'true' : 'false');
      b.append(companyMark(c.value), el('span', null, c.value), el('span', 'n', c.count.toLocaleString()));
      b.onclick = () => {
        if (picked.has(c.value)) picked.delete(c.value); else picked.add(c.value);
        renderFilters(); reload();
      };
      host.append(b);
    });
  },

  /* j / k walk the rows, Enter opens the one in focus */
  move(delta) {
    const rows = [...document.querySelectorAll('#list .result')];
    const at = rows.indexOf(document.activeElement);
    const next = rows[at < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, at + delta))];
    if (next) next.focus();
  },

  wire() {
    $('#menuBtn').onclick = () => this.toggle();
    $('#drawerClose').onclick = closeDrawer;
    $('#scrim').onclick = closeDrawer;
    $('#filtersBtn').onclick = () => {
      const on = $('#drawer').classList.toggle('show-filters');
      $('#filtersBtn').setAttribute('aria-expanded', on ? 'true' : 'false');
    };
  },
};

function renderList(append) {
  const host = $('#list');
  if (!append) host.textContent = '';
  Browse.paintHead();
  if (!state.items.length && !append) {
    const box = el('div', 'nothing');
    box.append(el('p', null, 'No problem matches those filters.'));
    const b = el('button', 'btn', 'Clear filters');
    b.onclick = () => $('#clearAll').click();
    box.append(b);
    host.append(box);
  }
  const from = append ? host.querySelectorAll('.result').length : 0;
  state.items.slice(from).forEach(p => host.append(resultRow(p)));

  $('#count').textContent = state.total.toLocaleString() + (state.total === 1 ? ' problem' : ' problems');

  const more = $('#more');
  more.textContent = '';
  if (state.items.length < state.total) {
    const b = el('button', 'btn', 'Load ' + Math.min(state.limit, state.total - state.items.length) + ' more');
    b.onclick = loadMore;
    more.append(b, el('div', 'hint', state.items.length + ' of ' + state.total.toLocaleString() + ' shown'));
  } else if (state.total > 12) {
    more.append(el('div', 'hint', 'All ' + state.total.toLocaleString() + ' shown.'));
  }
}

/* -------------------------------------------------------------- the drawer */
/* over the editor while solving; from any other page, the full page */
function openDrawer() {
  if (View.current() !== 'solve' || !state.current) { Browse.show(); return; }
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
