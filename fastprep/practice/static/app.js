/* FastPrep practice - browse, read, and run against the visible examples.
 *
 * No framework and no build step: the statements are already HTML, the data is
 * already local, and one file is easier to read than a toolchain. */
'use strict';

const $ = (s, r) => (r || document).querySelector(s);
const el = (tag, cls, txt) => { const n = document.createElement(tag);
  if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };
const esc = (s) => String(s == null ? '' : s)
  .replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ------------------------------------------------------------------ state */
const MULTI = ['company', 'difficulty', 'platform', 'format', 'stage', 'topic',
               'employment', 'role'];
const SINGLE = ['q', 'sort', 'dir', 'seenFrom', 'seenTo', 'seenOnFrom', 'seenOnTo',
                'minSeen', 'maxSeen', 'status'];
const FLAGS = ['hasImages', 'bookmarked', 'hasNotes', 'hasSolution'];

const state = {
  filters: Object.fromEntries(MULTI.map(k => [k, new Set()])),
  q: '', sort: 'priority', dir: '', seenFrom: '', seenTo: '', seenOnFrom: '', seenOnTo: '',
  minSeen: '', maxSeen: '', status: '', hasImages: false, bookmarked: false, hasNotes: false,
  hasSolution: false, solutionStats: null,
  offset: 0, limit: 50, total: 0, items: [], current: null, facets: null,
  env: null, lang: null, dirty: false,
  editor: null, editorKey: '', buffers: {},
  editors: {},           // one per language of this problem: each keeps its cursor and undo
  vim: localStorage.getItem('fp:vim') === '1',
  relno: localStorage.getItem('fp:relno') !== '0',
  fontSize: parseInt(localStorage.getItem('fp:fs') || (innerWidth > 860 ? '17' : '14'), 10),
  paneTab: 'problem',    // which part of the statement pane shows
  bulkText: null,
  topic: '', studyOpen: false, topics: null, finderOpen: false, pathOpen: false, todayOpen: false, wallOpen: false, learnOpen: false,
  browseOpen: false, drawerOpen: false, mock: null,
};

const remember = (k, v) => { try { localStorage.setItem('fp:' + k, v); } catch (e) {} };

function queryString(extra) {
  const p = new URLSearchParams();
  MULTI.forEach(k => state.filters[k].forEach(v => p.append(k, v)));
  SINGLE.forEach(k => { if (state[k]) p.set(k, state[k]); });
  FLAGS.forEach(k => { if (state[k]) p.set(k, '1'); });
  Object.entries(extra || {}).forEach(([k, v]) => p.set(k, v));
  return p.toString();
}

/* The app must work wherever it is mounted: served at /, or behind a proxy at
   /site/, or anywhere else. So every request resolves against the page itself
   rather than the domain root - a leading slash would leave the mount point. */
const url = (path) => new URL(String(path).replace(/^\//, ''), document.baseURI).toString();

async function api(path, opts) {
  const r = await fetch(url(path), opts);
  const body = await r.json().catch(() => ({ error: r.statusText }));
  if (r.status === 401 && body.login) {          // signed out (password changed): sign in again
    location.href = body.login + '?next=' + encodeURIComponent(location.pathname + location.search);
  }
  if (!r.ok) throw new Error(body.error || ('HTTP ' + r.status));
  return body;
}

/* ------------------------------------------------------------- url syncing */
/* The address always says where you are. Moving to another page or problem is a
   new history entry, so Back works; changing a filter only updates this one. */
function pushUrl() {
  const extra = state.current ? { id: state.current.id } : {};
  /* 'topic' is already a bank-tag filter, so the study space uses its own key */
  if (state.topic) extra.study = state.topic;
  else if (state.studyOpen) extra.study = 'all';
  else if (View.current() !== 'solve') extra.view = View.current();
  const p = new URLSearchParams(queryString(extra));
  if (p.get('sort') === 'priority') p.delete('sort');      // the default needs no saying
  const qs = p.toString();
  const key = View.key();
  const fresh = View.lastKey !== null && View.lastKey !== key;
  View.lastKey = key;
  history[fresh ? 'pushState' : 'replaceState'](null, '', qs ? '?' + qs : location.pathname);
}
function readUrl() {
  const p = new URLSearchParams(location.search);
  MULTI.forEach(k => p.getAll(k).forEach(v => state.filters[k].add(v)));
  SINGLE.forEach(k => { if (p.get(k)) state[k] = p.get(k); });
  FLAGS.forEach(k => { if (p.get(k)) state[k] = true; });
  state.wantFind = p.get('find') || '';
  const study = p.get('study') || '';
  state.wantTopic = study && study !== 'all' ? study : '';
  state.wantTopicList = study === 'all';
  state.wantView = View.PAGES[p.get('view')] ? p.get('view') : '';
  return p.get('id');
}
function clearFilters() {
  MULTI.forEach(k => state.filters[k].clear());
  SINGLE.forEach(k => { if (k !== 'sort' && k !== 'dir') state[k] = ''; });
  FLAGS.forEach(k => { state[k] = false; });
}
const hasFilters = () => MULTI.some(k => state.filters[k].size) || FLAGS.some(k => state[k]) ||
  SINGLE.some(k => k !== 'sort' && k !== 'dir' && state[k]);

/* ----------------------------------------------------------------- filters */
const FACET_TITLES = {
  stage: 'Stage', difficulty: 'Difficulty', company: 'Company', topic: 'Topic',
  employment: 'Employment type', role: 'Target role', platform: 'Assessment platform',
  format: 'Practice format',
};
const FACET_ORDER = ['stage', 'difficulty', 'company', 'topic', 'employment',
                     'role', 'platform', 'format'];
const UNSET = '__unset__';
const optLabel = (v, key) => v.value === UNSET ? 'Not given' : key === 'company' ? String(v.value) : pretty(v.value);

function facetBlock(key, values) {
  const open = state.filters[key].size > 0 || ['stage', 'difficulty'].includes(key);
  const d = el('details', 'facet');
  d.open = open;
  const sum = el('summary');
  sum.append(el('span', null, FACET_TITLES[key] || key));
  const badge = el('span', 'n', state.filters[key].size ? String(state.filters[key].size) : '');
  sum.append(badge);
  d.append(sum);

  const box = el('div', 'opts');
  let filterInput = null;
  if (values.length > 12) {
    filterInput = el('input');
    filterInput.type = 'text';
    filterInput.placeholder = { company: 'Find a company', topic: 'Find a topic', role: 'Find a role', platform: 'Find a platform' }[key] || 'Find one';
    filterInput.setAttribute('aria-label', filterInput.placeholder);
    d.append(filterInput);
  }
  const render = (needle) => {
    box.textContent = '';
    const n = (needle || '').toLowerCase();
    values.filter(v => !n || optLabel(v, key).toLowerCase().includes(n))
          .slice(0, 400)
          .forEach(v => {
      const lab = el('label', 'opt');
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = state.filters[key].has(v.value);
      cb.onchange = () => {
        cb.checked ? state.filters[key].add(v.value) : state.filters[key].delete(v.value);
        badge.textContent = state.filters[key].size ? String(state.filters[key].size) : '';
        reload();
      };
      lab.append(cb, el('span', v.unset ? 'unset' : null, optLabel(v, key)),
                 el('span', 'n', v.count.toLocaleString()));
      box.append(lab);
    });
  };
  render('');
  if (filterInput) filterInput.oninput = () => render(filterInput.value);
  d.append(box);
  return d;
}

function renderFilters() {
  const host = $('#facets');
  host.textContent = '';
  const f = state.facets;

  FACET_ORDER.forEach(k => { if (f[k] && f[k].length) host.append(facetBlock(k, f[k])); });

  /* dates + counts */
  const d = el('details', 'facet'); d.open = !!(state.seenFrom || state.seenTo ||
    state.seenOnFrom || state.seenOnTo || state.minSeen);
  const s = el('summary'); s.append(el('span', null, 'When it was seen')); d.append(s);
  const mk = (label, key, type) => {
    const wrap = el('div');
    wrap.append(el('div', 'hint', label));
    const i = el('input'); i.type = type; i.value = state[key] || '';
    i.onchange = () => { state[key] = i.value; reload(); };
    wrap.append(i); return wrap;
  };
  const r1 = el('div', 'row2');
  r1.append(mk('Last seen from', 'seenFrom', 'date'),
            mk('To', 'seenTo', 'date'));
  const r2 = el('div', 'row2');
  r2.append(mk('Seen on any day from', 'seenOnFrom', 'date'),
            mk('To', 'seenOnTo', 'date'));
  const r3 = el('div', 'row2');
  r3.append(mk('Times seen, at least', 'minSeen', 'number'),
            mk('At most', 'maxSeen', 'number'));
  d.append(r1, r2, r3);
  d.append(el('div', 'hint', 'The bank spans ' + (f.meta.earliest || '?') + ' to ' +
                             (f.meta.latest || '?') + '.'));
  host.append(d);

  /* my progress */
  const p = el('details', 'facet'); p.open = !!(state.status || state.bookmarked || state.hasNotes);
  const ps = el('summary'); ps.append(el('span', null, 'My progress')); p.append(ps);
  const opts = el('div', 'opts');
  [['', 'Any'], ['none', 'Not started'], ['attempted', 'Attempted'],
   ['solved', 'Solved'], ['review', 'Review']].forEach(([v, label]) => {
    const lab = el('label', 'opt');
    const rb = el('input'); rb.type = 'radio'; rb.name = 'status'; rb.checked = state.status === v;
    rb.onchange = () => { state.status = v; reload(); };
    const n = (f.progress || {})[v === '' ? '' : v];
    lab.append(rb, el('span', null, label), el('span', 'n', n != null ? String(n) : ''));
    opts.append(lab);
  });
  [['bookmarked', 'Bookmarked'], ['hasNotes', 'Has notes'],
   ['hasImages', 'Has screenshots'],
   ['hasSolution', 'Has a stored solution']].forEach(([key, label]) => {
    const lab = el('label', 'opt');
    const cb = el('input'); cb.type = 'checkbox'; cb.checked = !!state[key];
    cb.onchange = () => { state[key] = cb.checked; reload(); };
    lab.append(cb, el('span', null, label));
    if (key === 'hasImages') lab.append(el('span', 'n', String(f.meta.withImages)));
    if (key === 'hasSolution' && f.meta.withSolutions != null) {
      lab.append(el('span', 'n', String(f.meta.withSolutions)));
    }
    opts.append(lab);
  });
  p.append(opts);
  host.append(p);
}

function renderChips() {
  const host = $('#activeChips');
  host.textContent = '';
  const add = (label, value, clear) => {
    const c = el('span', 'chip');
    c.append(el('b', null, label + ':'), el('span', null, String(value)));
    const x = el('button', null, '×'); x.onclick = () => { clear(); reload(); };
    c.append(x); host.append(c);
  };
  MULTI.forEach(k => state.filters[k].forEach(v =>
    add(FACET_TITLES[k] || k, v === UNSET ? 'Not given' : k === 'company' ? v : pretty(v),
        () => state.filters[k].delete(v))));
  [['q', 'search'], ['seenFrom', 'seen ≥'], ['seenTo', 'seen ≤'],
   ['seenOnFrom', 'any sighting ≥'], ['seenOnTo', 'any sighting ≤'],
   ['minSeen', 'seen ≥ n times'], ['maxSeen', 'seen ≤ n times'],
   ['status', 'status']].forEach(([k, label]) => {
    if (state[k]) add(label, state[k], () => { state[k] = ''; if (k === 'q') $('#q').value = ''; });
  });
  const FLAG_TEXT = { hasImages: 'screenshots', bookmarked: 'bookmarked', hasNotes: 'notes', hasSolution: 'solution' };
  FLAGS.forEach(k => { if (state[k]) add(FLAG_TEXT[k], 'yes', () => { state[k] = false; }); });
  $('#chipRow').hidden = !hasFilters();
  Browse.paintCompanies();
}


/* ------------------------------------------------------------ test cases */
/* The tests themselves are drawn and edited in testcells.js. This sends a change
   to the server and takes back the lists it answers with. */
async function casesAction(payload) {
  const d = state.current;
  const fresh = await api('api/cases/' + encodeURIComponent(d.id), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  d.customCases = fresh.customCases;
  if (fresh.cases) d.cases = fresh.cases;
  if (fresh.generatedCases) d.generatedCases = fresh.generatedCases;
  if (state.current === d) renderCases();
  return fresh;
}

/* A changed test repaints the row of tests and nothing else: the editor holds
   what you typed, and nothing incidental may rebuild it. */
function renderCases() {
  if (Tests.strip) Tests.sync();
}

/* -------------------------------------------------------- stored solution */
function renderSolution() {
  const d = state.current;
  const host = $('#solutionHost');
  if (!host) return;
  host.textContent = '';
  if (state.mock && state.mock.active) { host.append(el('p', 'hint', 'Solutions stay hidden until the mock is finished.')); return; }
  const sol = d.solution;
  if (!sol) {
    const stats = (state.env && state.env.solutions) || state.solutionStats || null;
    host.append(el('p', null, 'No solution is stored for this problem yet.'),
      el('p', 'hint', 'The source gives none. The ones here were written for this app and kept only when they passed the examples' +
        (stats ? '; ' + stats.verified.toLocaleString() + ' problems have one.' : '.')));
    const find = el('button', 'btn', 'Show problems that have one');
    find.onclick = () => { state.hasSolution = true; renderFilters(); reload(); openDrawer(); };
    host.append(find);
    return;
  }
  /* one press between you and the answer, until you have your own */
  if ((d.progress || {}).status !== 'solved' && !state.solutionOpen) {
    host.append(el('p', null, sol.verified ? 'A solution is stored, and it passes every example' + (sol.cases ? ' (' + sol.cases + ').' : '.')
      : 'A solution is stored, but it was not confirmed against the examples.'));
    const open = el('button', 'btn', 'Show the solution');
    open.onclick = () => { state.solutionOpen = true; renderSolution(); };
    host.append(open);
    return;
  }
  let cpp = (Bench.spec() || {}).mode === 'cpp' && !!sol.cpp;
  const pre = el('pre', 'code-view'), bar = el('div', 'rowbtns'), tabs = el('div', 'soltabs');
  const load = el('button', 'btn small', 'Put it in the editor'), copy = el('button', 'btn small', 'Copy'), compare = el('button', 'btn small', 'Compare with mine');
  const diff = el('div');
  const paint = () => {
    paintCode(pre, cpp ? sol.cpp : sol.code, cpp ? 'cpp' : 'python');
    [...tabs.children].forEach((b) => b.setAttribute('aria-pressed', String((b.textContent === 'C++') === cpp)));
    diff.textContent = '';
  };
  if (sol.cpp) ['Python', 'C++'].forEach((label) => { const b = el('button', 'lb-b', label); b.onclick = () => { cpp = label === 'C++'; paint(); }; tabs.append(b); });
  load.onclick = () => {
    const want = d.languages.find(l => l.runnable && l.mode === (cpp ? 'cpp' : 'python'));
    if (!want || !state.editor) return;
    if (want.id !== state.lang) Bench.language(want.id);
    Bench.replace(cpp ? sol.cpp : sol.code);
    Bench.say('The stored solution is in the editor. Ctrl+Z takes it back.');
  };
  copy.onclick = () => { navigator.clipboard.writeText(cpp ? sol.cpp : sol.code); copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1200); };
  /* reading a good solution next to your own, with a question in mind, is how
     the code gets better; reading it alone is how it gets copied */
  compare.onclick = () => {
    if (diff.childNodes.length) { diff.textContent = ''; return; }
    const qs = el('ul', 'compare-qs');
    ['Which case does it handle that yours does not, or the other way round?',
     'What is named or structured better, and what would you keep from yours?',
     'What did you do that it did not need? That is usually where the time went.',
     'Is the complexity the same? If not, which line makes the difference?'].forEach(q => qs.append(el('li', null, q)));
    diff.append(qs, el('p', 'hint', 'Lines with a minus are yours, lines with a plus are the stored solution.'),
      Lines.view(Lines.diff(Attempts.current(cpp ? 'cpp' : 'python'), cpp ? sol.cpp : sol.code), 99));
  };
  bar.append(load, copy, compare);
  host.append(el('p', 'hint', (sol.verified ? 'Passes every example' + (sol.cases ? ' (' + sol.cases + ')' : '') : 'Not confirmed against the examples') +
    (sol.checkedAt ? ', checked ' + String(sol.checkedAt).slice(0, 10) : '') + '.'));
  if (sol.cpp) host.append(tabs);
  host.append(bar, pre, diff);
  paint();
}

/* a block of code in the editor's own colours */
function paintCode(pre, code, lang) {
  pre.textContent = '';
  pre.className = 'code-view cm-s-city';
  if (!window.CodeMirror) { pre.textContent = code; return; }
  const mode = CodeMirror.getMode({ indentUnit: 4 }, lang === 'cpp' ? 'text/x-c++src' : lang), st = CodeMirror.startState(mode);
  code.split('\n').forEach((line, i) => {
    if (i) pre.append('\n');
    const s = new CodeMirror.StringStream(line, 4);
    if (!line && mode.blankLine) mode.blankLine(st);
    while (!s.eol()) {
      const style = mode.token(s, st), t = s.current();
      s.start = s.pos;
      pre.append(style ? el('span', style.replace(/\S+/g, 'cm-$&'), t) : t);
    }
  });
}

/* ------------------------------------------------------------- persistence */
/* Your code, notes and test cases are server-side state. Three rules make that
 * trustworthy:
 *   · what gets saved is captured WHEN YOU TYPE, not when the debounce fires -
 *     otherwise switching problems mid-debounce writes your code onto the
 *     problem you just left;
 *   · anything still pending is flushed before navigating away and on page
 *     hide, with sendBeacon, which survives unload where fetch does not;
 *   · the header says saved / saving / not saved, so you never have to guess.
 */
/* ------------------------------------------------------------------ drafts */
/* A copy of every edit, in this browser, written the moment you type it.
 *
 * The server is the real store, but it is 600 ms away at best and can be down,
 * restarted or listening somewhere else entirely - and none of that is a good
 * enough reason to lose what someone typed. So each edit is also mirrored to
 * localStorage, and on load the newer of the two wins. A draft that turns out
 * to be newer than the server's copy is restored and SAID SO, because silently
 * showing something different from what the server has is how you stop
 * trusting an editor. */
const DRAFT = 'fp:draft:';
const DRAFT_MAX = 60;

/* The language you last chose to solve in, wherever this problem offers it. */
function pickLang(langs) {
  let want = null;
  try { want = localStorage.getItem('fp:lang'); } catch (e) {}
  return ((want && langs.find(l => l.id === want && l.runnable)) ||
          langs.find(l => l.runnable) || langs[0] || {}).id;
}

function draftKey(id, lang) { return DRAFT + id + ':' + lang; }

function draftSave(id, lang, code) {
  try {
    localStorage.setItem(draftKey(id, lang),
                         JSON.stringify({ code: code, at: Date.now() }));
    draftPrune();
  } catch (e) { /* private mode, or full: the server is still the real store */ }
}

function draftRead(id, lang) {
  try {
    const raw = localStorage.getItem(draftKey(id, lang));
    if (!raw) return null;
    const d = JSON.parse(raw);
    return (d && typeof d.code === 'string') ? d : null;
  } catch (e) { return null; }
}

function draftDrop(id, lang) {
  try { localStorage.removeItem(draftKey(id, lang)); } catch (e) {}
}

/* keep the newest DRAFT_MAX and no more, so a long session cannot fill the
   origin's storage quota and start throwing on the next save */
function draftPrune() {
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(DRAFT)) {
        let at = 0;
        try { at = (JSON.parse(localStorage.getItem(k)) || {}).at || 0; } catch (e) {}
        keys.push([at, k]);
      }
    }
    if (keys.length <= DRAFT_MAX) return;
    keys.sort((a, b) => a[0] - b[0]);
    keys.slice(0, keys.length - DRAFT_MAX).forEach(([, k]) => localStorage.removeItem(k));
  } catch (e) {}
}

/* The server stamps `ranAt` in local time with second resolution, so a draft
   has to be a clear second newer before it is believed. */
function draftIsNewer(draft, saved) {
  if (!draft) return false;
  if (!saved || !saved.code) return !!draft.code;
  if (draft.code === saved.code) return false;
  const t = Date.parse(saved.ranAt || '');
  return isNaN(t) ? true : draft.at > t + 1000;
}

const saver = {
  pending: {},          // key -> {id, body}; one slot per problem+kind
  timer: null,
  lastOk: null,         // when the server last confirmed a write
  lastError: '',

  queue(key, id, body, delay) {
    this.pending[key] = { path: 'api/progress/' + encodeURIComponent(id), body: body };
    this.paint('saving');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), delay == null ? 600 : delay);
  },

  async flush() {
    clearTimeout(this.timer);
    const items = Object.entries(this.pending);
    if (!items.length) return true;
    this.pending = {};
    let ok = true;
    for (const [key, item] of items) {
      try {
        await api(item.path, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item.body),
        });
      } catch (e) {
        ok = false;
        this.pending[key] = item;            // keep it and try again
      }
    }
    if (ok) this.lastOk = Date.now();
    this.paint(ok ? 'saved' : 'failed');
    if (!ok) setTimeout(() => this.flush(), 4000);
    return ok;
  },

  /* The page is going away. sendBeacon survives the teardown; fetch does not.
     If there is no sendBeacon, the queue is left ALONE - dropping it was a way
     to lose the last thing typed on a browser that happens to lack it. */
  flushSync() {
    clearTimeout(this.timer);
    const items = Object.values(this.pending);
    if (!items.length) return;
    if (!navigator.sendBeacon) return;       // keep pending; the draft has it too
    this.pending = {};
    items.forEach(item => {
      try {
        navigator.sendBeacon(url(item.path),
          new Blob([JSON.stringify(item.body)], { type: 'application/json' }));
      } catch (e) {}
    });
  },

  /* the study space saves the same way, to its own endpoint */
  queueTo(key, path, body, delay) {
    this.pending[key] = { path: path, body: body };
    this.paint('saving');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), delay == null ? 600 : delay);
  },

  paint(name) {
    const box = $('#savestate');
    if (!box) return;
    box.hidden = false;
    box.className = 'savestate ' + name;
    box.textContent = name === 'saving' ? 'Saving'
      : name === 'failed' ? 'Not saved, trying again' : 'Saved';
    /* Say WHERE it went and WHEN. If the badge says saved and the file you are
       looking at never changes, this is the line that tells you the page is
       talking to a different server than the one you are watching. */
    const where = (state.env && state.env.progressDb) || 'the server';
    box.title = name === 'failed'
      ? 'The last write did not reach ' + where + (this.lastError ? ' — ' + this.lastError : '') +
        '. It is kept in this browser and retried every 4s; nothing you typed is lost.'
      : (this.lastOk ? 'Last confirmed write ' + new Date(this.lastOk).toLocaleTimeString() +
                       ' → ' + where : 'Your code, notes and cases are stored in ' + where) +
        '. Every edit is also mirrored in this browser.';
  },
};

/* Every road out of the page flushes: beforeunload is not fired reliably by
   every browser, pagehide is. */
window.addEventListener('beforeunload', () => saver.flushSync());
window.addEventListener('pagehide', () => saver.flushSync());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saver.flushSync();
});

/* The sandbox badge. Three tiers, because there are three: the full one, the
   one on a machine that will not let the sandbox have its own network
   namespace, and no sandbox at all. Every run reports which one ran it, so a
   demotion that happens while the app is up still reaches this badge. */
const SANDBOX_LABEL = {
  'bubblewrap': 'sandboxed',
  'bubblewrap-shared-net': 'sandboxed · shared network',
  'subprocess': 'limited sandbox',
};

function paintEnv(kind, note) {
  const env = state.env || {};
  const box = $('#env');
  if (!box || !kind) return;
  box.textContent = SANDBOX_LABEL[kind] || kind;
  box.classList.toggle('warn', kind !== 'bubblewrap');
  box.title = (note ? note + '. ' : '') +
    env.wallTimeout + 's wall, ' + env.cpuSeconds + 's CPU, ' + env.memoryMB + ' MB' +
    (env.pandas ? '' : '. No pandas, so pandas is read-only') + '.';
  if (state.env) { state.env.sandbox = kind; if (note) state.env.sandboxNote = note; }
}

/* A run that came back from a different sandbox than the badge claims means the
   server re-worked out what this machine allows. Say so where it is visible. */
function noteSandbox(out) {
  if (out && out.sandbox && state.env && out.sandbox !== state.env.sandbox)
    paintEnv(out.sandbox, out.sandboxNote);
}

/* bwrap failing is not your code failing, and must not be dressed up as it. */
function sandboxFailure(out, results) {
  if (!out || !out.sandboxError) return false;
  const box = el('div', 'tp');
  box.append(Tests.head('The sandbox could not start', 'fail'), el('p', null,
    'Your code never ran, and nothing is wrong with it. This machine would not let the runner isolate it. ' +
    'The server has checked again what is allowed here, so run it once more; the label in the top bar says which sandbox it uses.'));
  const pre = el('pre'); pre.textContent = out.error; box.append(pre);
  results.textContent = ''; results.append(box);
  Bench.verdict('The sandbox failed', 'no');
  return true;
}

function scheduleSave() {
  const d = state.current;
  if (!d || !state.editor) return;
  const code = state.editor.getValue();
  state.buffers[d.id + ':' + state.lang] = code;
  draftSave(d.id, state.lang, code);         // in this browser, right now
  saver.queue('code:' + d.id + ':' + state.lang, d.id,       // captured now
              { language: state.lang, code: code });
}

/* asked for by hand: store it at once, and say whether it got there */
async function saveNow() {
  if (state.editor && state.current) scheduleSave();
  const ok = await saver.flush();
  Bench.hint(ok ? 'Saved' : 'Not saved yet, trying again. It is kept in this browser.');
}

function scheduleNotes(text) {
  const d = state.current;
  if (!d) return;
  saver.queue('notes:' + d.id, d.id, { notes: text });
}

/* ---------------------------------------------------------------- results */
/* Typing asks again before the last answer is back, so each question has a number
   and only the newest one may paint. */
let listTicket = 0;
async function reload() {
  const ticket = ++listTicket;
  state.offset = 0;
  renderChips(); pushUrl();
  let data;
  try { data = await api('api/problems?' + queryString({ limit: state.limit, offset: 0 })); }
  catch (e) { if (ticket === listTicket) listFailed(e, reload); return; }
  if (ticket !== listTicket) return;
  const was = Motion.rects($('#list'));
  state.total = data.total; state.items = data.items;
  renderList(false);
  const rl = $('#results'); if (rl) rl.scrollTop = 0;
  Motion.settle($('#list'), was);
  renderPosition();
}

/* what is listed stays; say that it is not the answer, and offer to ask again */
function listFailed(e, again) {
  Browse.ready();
  const n = $('#count'), b = el('button', 'linkbtn', 'Try again');
  n.textContent = 'The list could not be loaded: ' + e.message + '. ';
  b.onclick = () => { n.textContent = ''; again(); };
  n.append(b);
}

async function loadMore() {
  const ticket = listTicket, offset = state.offset + state.limit;
  const data = await api('api/problems?' + queryString({ limit: state.limit, offset }));
  if (ticket !== listTicket) return false;           // the filters changed meanwhile
  state.offset = offset;
  state.items = state.items.concat(data.items);
  state.total = data.total;
  renderList(true);
  return true;
}

/* ------------------------------------------------------------ problem pane */
function kvLine(k, v, cls) {
  const frag = document.createDocumentFragment();
  frag.append(el('div', 'k', k), el('div', 'v' + (cls ? ' ' + cls : ''), v));
  return frag;
}

function exampleBlock(ex, i) {
  const box = el('div', 'example');
  box.append(el('div', 'example-label', 'Example ' + (ex.id != null ? ex.id : i + 1)));
  const io = el('div', 'io');
  const line = (label, text, cls) => {
    const row = el('div', 'io-row' + (cls ? ' ' + cls : ''));
    row.append(el('span', 'io-k', label), el('span', 'io-v', text));
    return row;
  };
  const ins = (ex.inputText || []);
  ins.forEach((inp, k) => io.append(line(k ? '' : 'Input', (inp.inputName || '?') + ' = ' + (inp.inputValue || ''))));
  io.append(line('Output', ex.outputText || '', 'out'));
  box.append(io);
  if (ex.explanation) {
    const why = el('div', 'why');
    why.innerHTML = ex.explanation;
    box.append(why);
  }
  return box;
}

/* titles in the bank carry emoji (a banana, a tomato); they say nothing and pull the eye */
function cleanTitle(t) {
  return String(t || '').replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\uFE0F\u200D]/gu, '').replace(/\s{2,}/g, ' ').trim();
}

/* the source lost its superscripts: "1 <= n <= 105" is 10^5. Only the unambiguous
   shape is restored - a bare 10 followed by one digit, next to a comparison. */
function fixPowers(html) {
  return String(html || '').replace(/(≤|<=|&lt;=|<|&lt;)(\s*)10([2-9])(?![\d.,])/g, '$1$210<sup>$3</sup>')
                           .replace(/(^|[\s(>])10([2-9])(\s*)(≤|<=|&lt;=)/g, '$110<sup>$2</sup>$3$4');
}

function dataTable(cols, rows, limit) {
  const t = el('table', 'datatable');
  const hr = el('tr');
  (cols || []).forEach(c => hr.append(el('th', null, String(c))));
  t.append(hr);
  (rows || []).slice(0, limit || 40).forEach(r => {
    const tr = el('tr');
    (r || []).forEach(v => tr.append(el('td', null, v === null ? 'NULL' : String(v))));
    t.append(tr);
  });
  return t;
}

const GAP_TEXT = {
  'constraints': 'no constraints were captured',
  'only one example': 'only one worked example',
  'worked explanation': 'no explanation of the example',
  'starter code': 'no starter code (the Python signature comes from the example types)',
  'function name': 'no function name',
  'topics': 'no topics',
  'difficulty': 'no difficulty',
  'source screenshots': 'no screenshots of the original assessment',
  'visible cases': 'no visible cases',
  'table schema': 'no table schema',
  'result contract': 'no result contract',
  'statement': 'no statement text',
  'examples': 'no examples',
};

/* what the source lacks, and what its author said about it: useful, but not
   before the statement */
function sourceNotes(d) {
  const gaps = (d.gaps || []).filter(g => GAP_TEXT[g]);
  if (!gaps.length && !d.sourceNote) return null;
  const box = el('details', 'srcnotes');
  box.append(el('summary', null, 'About the source'));
  if (gaps.length) {
    const n = el('p');
    n.innerHTML = '<b>Not in the source:</b> ' + gaps.map(g => esc(GAP_TEXT[g])).join(', ') + '.' +
      ((d.generatedCases || []).length && gaps.indexOf('only one example') >= 0
        ? ' The ' + d.generatedCases.length + ' extra tests make up for it.' : '');
    box.append(n);
  }
  if (d.sourceNote) { const n = el('p'); n.innerHTML = '<b>Source note.</b> ' + esc(d.sourceNote); box.append(n); }
  return box;
}

/* "Stuck?": the hints open one rung at a time, and the pattern comes last -
   naming the tool is the skill an assessment tests, so it is not handed out first */
function stuckLadder(fx, where) {
  const box = el('section', 'stuck');
  box.append(el('h2', 'section', 'Stuck?'));
  const rungs = [];
  (fx.hints || []).forEach((h, i) => rungs.push(['Hint ' + (i + 1), () => { const p = el('div', 'prose'); p.textContent = h; return p; }]));
  if (fx.why || fx.pattern || (where && where.teaches)) rungs.push(['Which pattern is this?', () => {
    const p = el('div', 'prose');
    if (where && where.teaches) {
      const t = el('p'); t.append(el('b', null, 'In the city: '), document.createTextNode(where.title + '. This problem teaches ' + where.teaches + '.'));
      p.append(t);
    }
    if (fx.why) p.append(el('p', null, fx.why));
    if (fx.pattern) {
      const b = el('button', 'btn small', 'Open the chapter: ' + fx.pattern);
      b.onclick = () => Study.open(fx.pattern);
      p.append(b);
    }
    return p;
  }]);
  if ((fx.pitfalls || []).length) rungs.push(['Edge cases that sink a first attempt', () => {
    const ul = el('ul');
    fx.pitfalls.forEach(x => ul.append(el('li', null, x)));
    const p = el('div', 'prose'); p.append(ul); return p;
  }]);
  const ds = rungs.map(([label, make], i) => {
    const dt = el('details', 'rung');
    const sm = el('summary', null, label);
    dt.append(sm);
    let filled = false;
    dt.addEventListener('toggle', () => {
      if (dt.open && !filled) { dt.append(make()); filled = true; }
      if (dt.open && ds[i + 1]) ds[i + 1].classList.remove('locked');
    });
    if (i > 0) dt.classList.add('locked');
    return dt;
  });
  ds.forEach(d => box.append(d));
  return box;
}

/* The pane has four parts, one at a time: what is asked, your plan and notes, a
   stored solution, and what you did here before. */
const PANE_TABS = [['problem', 'Problem'], ['notes', 'Plan and notes'], ['solution', 'Solution'], ['attempts', 'Attempts']];

function problemTab(name) {
  if ($('#workspace').classList.contains('no-problem')) Bench.statement(true);
  if (Bench.narrow.matches) Bench.tab('problem');
  paintTab(name);
  $('#problem').scrollTop = 0;
}

function paintTab(name) {
  state.paneTab = name;
  document.querySelectorAll('#problem .pp-tab').forEach(b => {
    b.setAttribute('aria-selected', b.dataset.tab === name ? 'true' : 'false');
    b.tabIndex = b.dataset.tab === name ? 0 : -1;
  });
  document.querySelectorAll('#problem .pp').forEach(p => { p.hidden = p.dataset.tab !== name; });
  if (name === 'attempts') Attempts.show($('#attemptsHost'));
  if (name === 'solution') renderSolution();          // it opens by itself once the problem is solved
}

function renderProblem() {
  const d = state.current;
  const pane = $('#problem'), keep = pane.scrollTop, again = pane.dataset.id === d.id;
  pane.textContent = ''; pane.dataset.id = d.id;
  const tabs = el('div', 'pp-tabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'About this problem');
  const part = {};
  PANE_TABS.forEach(([k, label]) => {
    const b = el('button', 'pp-tab', label), p = part[k] = el('div', 'pp');
    b.dataset.tab = p.dataset.tab = k; b.setAttribute('role', 'tab'); p.setAttribute('role', 'tabpanel');
    b.id = 'pp-' + k; p.setAttribute('aria-labelledby', b.id);
    b.onclick = () => problemTab(k);
    b.onkeydown = (e) => {
      const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!by) return;
      const names = PANE_TABS.map(x => x[0]), to = names[(names.indexOf(k) + by + names.length) % names.length];
      problemTab(to); $('#pp-' + to).focus();
    };
    tabs.append(b);
  });
  const fold = el('button', 'pp-fold'); fold.title = 'Hide the problem  (Ctrl+\\)'; fold.setAttribute('aria-label', 'Hide the problem');
  fold.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM10 5v14M17 9.500L14.500 12l2.500 2.500"/></svg>';
  fold.onclick = () => Bench.statement(false);
  tabs.append(fold);
  pane.append(tabs, ...Object.values(part));
  const host = part.problem;

  /* --- sticky head: where it sits, what it is, where you are with it --- */
  const head = el('div', 'problem-head');
  const h1 = el('h1', null, cleanTitle(d.title) || d.id);
  h1.title = d.id;
  head.append(h1);
  const meta = el('div', 'meta-row');
  if (d.difficulty) meta.append(el('span', 'lvl ' + d.difficulty, d.difficulty[0].toUpperCase() + d.difficulty.slice(1)));
  if (d.company) {
    const co = el('span', 'tag company');
    co.append(companyMark(d.company), document.createTextNode(d.company));
    meta.append(co);
  }
  (d.problemTypes || []).slice(0, 1).forEach(s => meta.append(el('span', 'tag stage', stageLabel(s))));
  if (d.practiceFormat === 'tabular') meta.append(el('span', 'tag plain', 'SQL'));
  if (d.khatt) {
    const k = el('span', 'tag khatt', 'KHATT week ' + d.khatt.week + ', ' + d.khatt.day);
    k.title = 'Scheduled in the KHATT plan: ' + (d.khatt.label || '');
    meta.append(k);
  }
  if (d.priority) meta.append(Object.assign(el('span', 'tag prio ' + prioClass(d.priority), 'Priority ' + d.priority),
    { title: 'Why: ' + (d.priorityWhy || []).join(', ') }));
  if (d.seenCount > 1) {
    const seen = el('span', 'seen', 'Seen ' + d.seenCount + ' times');
    seen.append(reportStrip(d.lastSeen)); meta.append(seen);
  }
  head.append(meta);

  /* the topics name the pattern, which is the very thing an assessment tests:
     they stay folded until the problem is solved, or until asked for */
  const study = (d.studyTopics || []);
  if (study.length) {
    const row = el('div', 'meta-row topics-row');
    const paintTopics = () => {
      row.textContent = '';
      row.append(el('span', 'rowlabel', 'Topics'));
      study.forEach(t => {
        const a = el('button', 'tag topic link', t.title);
        a.title = 'Study ' + t.title + ', ' + t.count + ' problems here';
        a.onclick = () => Study.open(t.slug);
        row.append(a);
      });
    };
    if ((d.progress || {}).status === 'solved') paintTopics();
    else {
      const reveal = el('button', 'linkbtn reveal', 'Show the topics');
      reveal.title = 'They name the pattern, which is what an interview tests';
      reveal.onclick = paintTopics;
      row.append(reveal);
    }
    head.append(row);
  }

  const bar = el('div', 'statusbar');
  const pr = d.progress || {};
  [['attempted', 'Attempted'], ['solved', 'Solved'], ['review', 'Review']].forEach(([s, label]) => {
    const b = el('button', 'statusbtn ' + s, label);
    b.setAttribute('aria-pressed', pr.status === s ? 'true' : 'false');
    b.onclick = () => setProgress({ status: pr.status === s ? 'none' : s });
    bar.append(b);
  });
  const bm = el('button', 'statusbtn mark', pr.bookmarked ? 'Bookmarked' : 'Bookmark');
  bm.setAttribute('aria-pressed', pr.bookmarked ? 'true' : 'false');
  bm.onclick = () => setProgress({ bookmarked: !pr.bookmarked });
  bar.append(bm);
  head.append(bar);
  host.append(head);

  /* --- body --- */
  const body = el('div', 'problem-body');

  /* a spaced re-solve is owed: say so before the statement, and let the
     verdict be given here rather than hunting for it in the study space */
  const rv = pr.review;
  if (rv && rv.isDue) {
    const n = el('div', 'callout review');
    n.append(el('b', null, 'Re-solve owed. '), document.createTextNode(
      'Stage ' + (rv.stage + 1) + (rv.lapses ? ', ' + rv.lapses + ' lapses' : '') +
      '. Start from a blank editor; open the reference only if you must. '));
    const pass = el('button', 'btn', 'Re-solved it');
    const fail = el('button', 'btn ghost', 'Needed help');
    const mark = async (passed) => {
      pass.disabled = fail.disabled = true;
      try {
        const out = await api('api/reviews/' + encodeURIComponent(d.id), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passed: passed }),
        });
        d.progress.review = out;
        n.textContent = passed ? 'Good. It comes back in stage ' + (out.stage + 1) + ', on ' + out.due.slice(0, 10) + '.'
                               : 'Fair. It comes back tomorrow.';
      } catch (e) { pass.disabled = fail.disabled = false; }
    };
    pass.onclick = () => mark(true); fail.onclick = () => mark(false);
    const rb = el('span', 'rowbtns'); rb.append(pass, fail); n.append(rb);
    body.append(n);
  }

  if (d.delistedAt) {
    const n = el('div', 'callout warn');
    n.innerHTML = '<b>No longer listed on FastPrep</b> since ' + esc(d.delistedAt.slice(0, 10)) +
      '. Kept here so your progress, notes and any reference solution stay reachable.';
    body.append(n);
  }

  const fx = d.fix || {};
  const st = el('div', 'prose');
  const original = d.problemStatement || '<p class="hint">No statement recorded.</p>';
  if (fx.statement) {
    /* the repair reads first; the source is one click away, never replaced */
    let showing = 'fixed';
    const tog = el('button', 'linkbtn fixtoggle'), line = el('p', 'fixline');
    const badge = el('span', 'fixbadge', 'Rewritten for clarity.');
    badge.title = 'Rewritten from the source and its screenshots. The original is kept.';
    const paint = () => {
      st.innerHTML = showing === 'fixed' ? fx.statement : original;
      tog.textContent = showing === 'fixed' ? 'Show the original wording' : 'Show the clearer wording';
      badge.textContent = showing === 'fixed' ? 'Rewritten for clarity.' : 'This is the original.';
    };
    tog.onclick = () => { showing = showing === 'fixed' ? 'orig' : 'fixed'; paint(); };
    line.append(badge, ' ', tog);
    paint();
    body.append(st, line);
  } else {
    st.innerHTML = original;
    body.append(st);
  }

  if (d.practiceFormat === 'tabular') {
    const tab = d.tabular || {};
    body.append(el('h2', 'section', 'Tables'));
    const wrap = el('div');
    (tab.inputSchema || []).forEach(t => {
      const box = el('div', 'schema');
      box.append(el('h4', null, t.name));
      if (t.description) box.append(el('div', 'desc', t.description));
      const table = el('table', 'datatable');
      (t.columns || []).forEach(c => {
        const tr = el('tr');
        tr.append(el('td', null, c.name), el('td', 'type', c.type),
                  el('td', null, c.nullable ? 'nullable' : ''));
        table.append(tr);
      });
      box.append(table);
      wrap.append(box);
    });
    body.append(wrap);

    const rc = tab.resultContract || {};
    if (rc.columns) {
      body.append(el('h2', 'section', 'Expected result'));
      const box = el('div', 'schema');
      const table = el('table', 'datatable');
      rc.columns.forEach(c => {
        const tr = el('tr');
        tr.append(el('td', null, c.name), el('td', 'type', c.type));
        table.append(tr);
      });
      box.append(table, el('div', 'desc', 'Row order: ' + (rc.rowOrder || 'exact') +
        (rc.numericTolerance ? '. Numbers may differ by ' + rc.numericTolerance : '') + '.'));
      body.append(box);
    }

    body.append(el('h2', 'section', 'Visible cases'));
    (tab.visibleCases || []).forEach((c, i) => {
      const box = el('div', 'example');
      box.append(el('div', 'example-label', 'Case ' + (c.id || i + 1)));
      Object.entries(c.input || {}).forEach(([name, rows]) => {
        box.append(el('div', 'hint', name));
        const cols = ((tab.inputSchema || []).find(t => t.name === name) || {}).columns || [];
        box.append(dataTable(cols.map(x => x.name), rows));
      });
      box.append(el('div', 'hint', 'expected'));
      box.append(dataTable((c.expectedResult || {}).columns, (c.expectedResult || {}).rows));
      if (c.explanation) { const w = el('div', 'why'); w.innerHTML = c.explanation; box.append(w); }
      body.append(box);
    });
  } else {
    body.append(el('h2', 'section', 'Examples'));
    (d.examples || []).forEach((ex, i) => body.append(exampleBlock(ex, i)));
    if (!(d.examples || []).length) body.append(el('div', 'hint', 'No examples recorded.'));
  }

  if (fx.constraints || d.constraints) {
    body.append(el('h2', 'section', 'Constraints'));
    const c = el('div', 'prose constraints'); c.innerHTML = fixPowers(fx.constraints || d.constraints); body.append(c);
    if (fx.constraints && d.constraints) {
      const o = el('details', 'origc');
      o.append(el('summary', null, 'Constraints as the source gives them'));
      const oc = el('div', 'prose'); oc.innerHTML = d.constraints; o.append(oc);
      body.append(o);
    }
  }


  if ((fx.hints || []).length || fx.why || (d.path && d.path.teaches)) body.append(stuckLadder(fx, d.path));

  if ((d.images || []).length) {
    body.append(el('h2', 'section', 'Source screenshots'));
    const shots = el('div', 'shots');
    d.images.forEach((_, i) => {
      const fig = el('figure');
      const img = el('img');
      img.loading = i < 3 ? 'eager' : 'lazy';
      img.src = url('api/images/' + encodeURIComponent(d.id) + '/' + i);
      img.alt = 'source screenshot ' + (i + 1);
      img.onclick = () => lightbox(img.src);
      img.onerror = () => { fig.textContent = '';
        fig.append(el('div', 'hint', 'screenshot ' + (i + 1) + ' could not be loaded')); };
      img.title = 'Enlarge';
      fig.append(img);
      shots.append(fig);
    });
    body.append(shots);
    if (d.sourceImageNote) body.append(el('div', 'hint shotnote', d.sourceImageNote));
  }

  if (d.acknowledgementNote) body.append(el('div', 'hint thanks', d.acknowledgementNote));

  body.append(el('h2', 'section', 'Seen on'));
  const dates = el('div', 'dates');
  (d.lastSeen || []).forEach((x, i) => dates.append(el('span', 'date' + (i ? '' : ' first'), x)));
  if (!(d.lastSeen || []).length) dates.append(el('span', 'hint', 'No dates recorded.'));
  body.append(dates);
  if (d.seenCount) body.append(el('div', 'hint', 'Reported ' + d.seenCount + (d.seenCount === 1 ? ' time.' : ' times.')));
  const notesBox = sourceNotes(d);
  if (notesBox) body.append(notesBox);
  host.append(body);

  /* --- plan and notes: yours, saved as you type --- */
  const mine = el('div', 'problem-body');
  mine.append(planPane(d), el('h2', 'section', 'Notes'));
  const notes = el('textarea'); notes.id = 'notes'; notes.rows = 6;
  notes.setAttribute('aria-label', 'Notes');
  notes.placeholder = 'What pattern is this? What did you miss?';
  notes.value = pr.notes || '';
  notes.oninput = () => {
    if (state.current && state.current.progress) state.current.progress.notes = notes.value;
    scheduleNotes(notes.value);
  };
  mine.append(notes, el('p', 'hint', 'Saved as you type.'), postMortem(d));
  part.notes.append(mine);

  const sol = el('div', 'problem-body'), solHost = el('div'); solHost.id = 'solutionHost';
  sol.append(solHost); part.solution.append(sol);
  const past = el('div', 'problem-body'), pastHost = el('div'); pastHost.id = 'attemptsHost';
  past.append(pastHost); part.attempts.append(past);

  renderSolution();
  paintTab(state.paneTab);
  pane.scrollTop = again ? keep : 0;
}

/* ---------------------------------------------------- plan and post-mortem */
/* What an interviewer actually grades is said out loud before the code: the
   approach, the invariant you will keep, the cost, and the edge cases you
   will test. Writing them down first is the habit; the pane is the nudge. */
const PLAN_FIELDS = [
  ['approach', 'Approach', 'In one or two sentences, what will the code do and why does that answer the question?'],
  ['invariant', 'Invariant', 'What stays true at every step of the loop or recursion? (the thing a proof would use)'],
  ['complexity', 'Complexity', 'Time and space, with the term that dominates and why.'],
  ['edges', 'Edge cases', 'Three inputs that would break a careless version: empty, one element, all equal, the largest size.'],
];

const MISTAKE_KINDS = [
  ['', 'What went wrong?'], ['none', 'Nothing, a clean solve'],
  ['misread', 'Misread the statement'], ['wrong-tool', 'Picked the wrong tool'],
  ['wrong-state', 'Wrong state or invariant'], ['off-by-one', 'Off by one'],
  ['edge-case', 'Missed an edge case'], ['complexity', 'Too slow'], ['bug', 'A plain bug'],
];

function planPane(d) {
  const plan = (d.progress || {}).plan || {}, box = el('section', 'plan-grid');
  box.append(el('h2', 'section', 'Plan before you code'), el('p', 'hint', 'Say these out loud in an interview. Writing them first is the habit.'));
  PLAN_FIELDS.forEach(([k, label, ph]) => {
    const f = el('label', 'plan-field'), ta = el('textarea', 'plan-input');
    ta.placeholder = ph; ta.value = plan[k] || ''; ta.rows = 2;
    ta.oninput = () => {
      d.progress.plan = Object.assign({}, d.progress.plan || {}, { [k]: ta.value });
      saver.queue('plan:' + d.id, d.id, { plan: d.progress.plan });
    };
    f.append(el('span', 'plan-label', label), ta);
    box.append(f);
  });
  return box;
}

function postMortem(d) {
  const pr = d.progress || {};
  const pm = pr.postmortem || {};
  const box = el('section', 'postmortem');
  box.append(el('h2', 'section', 'After you solve it'));
  box.append(el('p', 'hint', 'Two minutes after every solve. Fifty of these tell you what no chapter can: ' +
    'what goes wrong for you.'));
  const grid = el('div', 'pm-grid');
  const save = () => saver.queue('pm:' + d.id, d.id, { postmortem: d.progress.postmortem });
  const put = (k, v) => { d.progress.postmortem = Object.assign({}, d.progress.postmortem || {}, { [k]: v }); save(); };
  const field = (k, label, ph) => {
    const f = el('label', 'plan-field');
    f.append(el('span', 'plan-label', label));
    const ta = el('textarea', 'plan-input'); ta.rows = 2;
    ta.placeholder = ph; ta.value = pm[k] || '';
    ta.oninput = () => put(k, ta.value);
    f.append(ta);
    return f;
  };
  grid.append(field('insight', 'The key insight', 'The one sentence that, had you known it at minute zero, makes this a ten-minute problem.'));
  grid.append(field('missed', 'What I missed', 'Where the time went: the wrong first idea, the case you forgot, the bug you chased.'));
  const row = el('div', 'pm-row');
  const kind = el('label', 'plan-field');
  kind.append(el('span', 'plan-label', 'Mistake'));
  const sel = el('select', 'plan-input');
  MISTAKE_KINDS.forEach(([v, label]) => {
    const o = el('option', null, label); o.value = v; if ((pm.mistake || '') === v) o.selected = true;
    sel.append(o);
  });
  sel.onchange = () => put('mistake', sel.value);
  kind.append(sel);
  const mins = el('label', 'plan-field narrow');
  mins.append(el('span', 'plan-label', 'Minutes'));
  const mi = el('input', 'plan-input'); mi.type = 'number'; mi.min = 0; mi.placeholder = '0';
  mi.value = pm.minutes || '';
  mi.oninput = () => put('minutes', mi.value);
  mins.append(mi);
  row.append(kind, mins);
  grid.append(row);
  box.append(grid);
  return box;
}

/* ------------------------------------------------------------- workbench */
function renderWorkbench() {
  const d = state.current;
  const host = $('#workbench');
  /* Whatever is in the editor has to be read BEFORE the old one is thrown away
     with the rest of the workbench - see makeEditor for why it matters. */
  if (state.editor && state.editorKey) state.buffers[state.editorKey] = state.editor.getValue();
  Replay.clear();
  host.className = 'workbench';
  host.textContent = '';
  state.editor = null; state.editors = {};
  if (!d.languages.length) { host.append(el('div', 'hint', 'No editor for this problem.')); return; }
  Bench.build(host, d);
  showEditor();
}

/* Show the editor of the language you are in. Each language keeps its own, so
   going to another and back finds the cursor, the undo and the scroll where they
   were. */
function showEditor() {
  const d = state.current, spec = Bench.spec();
  Bench.editors.querySelectorAll('.wb-editor').forEach(n => { n.hidden = n.dataset.lang !== spec.id; });
  document.querySelectorAll('.wb-note').forEach(n => n.remove());
  state.editorKey = d.id + ':' + spec.id;
  state.editor = state.editors[spec.id] || makeEditor(d, spec);
  Bench.arm();
  state.editor.refresh();
}

const COMPILED = ['cpp', 'go'];

function makeEditor(d, spec) {
  const wrap = el('div', 'wb-editor'), ta = el('textarea');
  wrap.dataset.lang = spec.id;
  const saved = (d.progress && d.progress.submissions && d.progress.submissions[spec.id]) || null;

  /* Three sources, in order of how recent they can be: the buffer this tab is
     holding for this problem and language, a draft this browser wrote, the copy
     the server has. Saving is debounced, so the server is routinely behind what
     you typed. Buffers are cleared when you open another problem, by which point
     the server has been flushed. */
  const live = state.buffers[d.id + ':' + spec.id];
  const draft = draftRead(d.id, spec.id);
  const restored = live == null && draftIsNewer(draft, saved);
  ta.value = live != null ? live
           : restored ? draft.code
           : ((saved && saved.code) || spec.starter || '');
  wrap.append(ta);
  Bench.editors.append(wrap);
  if (restored) Bench.editors.before(draftNotice(d, spec, draft, saved));

  const post = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let ed = null;                       // the editor calls back while it is being made
  const here = () => !!ed && state.editor === ed;
  ed = window.PyEditor.create(ta, {
    lang: COMPILED.includes(spec.mode) ? spec.mode : 'python',
    /* the compiler reads what you type (after a short pause) and its errors and
       warnings are underlined where they are, before you run */
    lint: (COMPILED.includes(spec.mode) || spec.mode === 'python') && spec.runnable
      ? (code) => api('/api/check', post({ problemId: d.id, code: code, language: spec.mode })).then((r) => r.diagnostics || []) : null,
    /* completion, hover, signatures, definitions and quick fixes from the
       language's server: gopls, pyright */
    ide: ['go', 'python'].includes(spec.mode) && spec.runnable
      ? (what, payload) => api('/api/ide/' + spec.mode + '/' + what, post(payload)) : null,
    vim: state.vim, relative: Bench.relative(), fontSize: state.fontSize,
    onRun: () => runCode('all'), onSubmit: () => runCode('submit'), onSave: () => saveNow(),
    onScratch: () => { Bench.dock('output'); $('#scratchIn').focus(); runScratch(); },
    onRunPlain: () => runPlain(),
    onChange: () => { scheduleSave(); Tests.old(); Bench.edited(); },
    onModeChange: (m) => { if (here()) Bench.paintMode(m); },
    onKeys: (k) => { if (here()) Bench.paintKeys(k); },
    say: (t) => Bench.hint(t),
  });
  if (!spec.runnable) ed.setReadOnly(true);
  if (ed.cm) ed.cm.on('cursorActivity', () => { if (here()) Bench.paintPos(); });
  state.editors[spec.id] = ed;
  return ed;
}

/* A draft beat the server's copy. Say so plainly, and offer the other one -
   never quietly show something different from what was stored. */
function draftNotice(d, spec, draft, saved) {
  const row = el('div', 'wb-note');
  const when = new Date(draft.at).toLocaleString();
  row.append(el('span', null,
    'This is what you had in this browser at ' + when + '. ' +
    (saved && saved.code
      ? 'The copy on the server is older (' + (saved.ranAt || 'time unknown') + ').'
      : 'The server had nothing for this problem.')));
  const ok = el('button', 'btn small', 'Keep it');
  ok.onclick = () => { scheduleSave(); row.remove(); if (state.editor) state.editor.refresh(); };
  const keep = el('button', 'btn small', 'Use the server copy');
  keep.title = 'Discard the local draft and load what the server has';
  keep.onclick = () => {
    draftDrop(d.id, spec.id);
    delete state.buffers[d.id + ':' + spec.id];
    if (state.editor) state.editor.setValue((saved && saved.code) || spec.starter || '');
    scheduleSave();
    row.remove();
    if (state.editor) state.editor.refresh();
  };
  row.append(ok, keep);
  return row;
}

function showSolution() { problemTab('solution'); }

/* Run code and an expression you try print into the dock's Output. */
function outputPanel(title) {
  Bench.dock('output');
  const out = $('#runOut');
  out.textContent = '';
  if (title) out.append(el('p', 'rp-wait', title));
  return out;
}

/* how the page looks: theme (system / light / dark) and focus mode, both remembered */
const Look = {
  focus: false,
  wire() {
    this.focus = document.documentElement.classList.contains('focus');
    $('#focusBtn').setAttribute('aria-pressed', this.focus ? 'true' : 'false');
    $('#focusBtn').onclick = () => this.setFocus(!this.focus);
    $('#themeBtn').onclick = (e) => Motion.theme(() => this.cycleTheme(), e.currentTarget);
    this.paintTheme();
  },
  setFocus(on) {
    this.focus = on;
    document.documentElement.classList.toggle('focus', on);
    $('#focusBtn').setAttribute('aria-pressed', on ? 'true' : 'false');
    try { localStorage.setItem('fp:focus', on ? '1' : '0'); } catch (e) { /* private mode */ }
    if (state.editor && state.editor.refresh) setTimeout(() => state.editor.refresh(), 0);
  },
  cycleTheme() {
    const cur = document.documentElement.dataset.theme || 'system';
    const nxt = { system: 'light', light: 'dark', dark: 'system' }[cur];
    if (nxt === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = nxt;
    try { localStorage.setItem('fp:theme', nxt); } catch (e) { /* private mode */ }
    this.paintTheme();
  },
  paintTheme() {
    const cur = document.documentElement.dataset.theme || 'system';
    if (window.fpPaintLight) window.fpPaintLight();
    $('#themeBtn').title = 'Theme: ' + cur + ' (click to change)';
  },
};

let openTicket = 0;
async function openProblem(id) {
  const ticket = ++openTicket;
  await saver.flush();               // never carry pending edits onto the next problem
  let d;
  try { d = await api('api/problems/' + encodeURIComponent(id)); }
  catch (e) { alert('Could not open that problem: ' + e.message); return; }
  if (ticket !== openTicket) return; // another problem was asked for meanwhile
  const stepping = View.current() === 'solve' && !!state.current;
  await Motion.morph(stepping ? {} : Motion.listed(id), () => {
    state.buffers = {};              // ...and never carry the buffers either
    state.current = d;
    state.bulkText = null; state.solutionOpen = false; state.paneTab = 'problem';   // these belong to one problem
    state.lang = pickLang(d.languages);
    document.querySelectorAll('.result').forEach(c =>
      c.classList.toggle('active', c.dataset.id === id));
    View.open('solve');              // visible first: the editor measures itself
    paintProblem();
    pushUrl();
    Timer.onProblemOpened();
  }, () => Motion.opened());
  if (stepping) Motion.enter($('#problem'), 26 * Motion.dir, 0);
  Motion.dir = 1;
}

function paintProblem() {
  if (state.mock && state.mock.active) setTimeout(() => Mock.paintBar(), 0);
  const d = state.current;
  document.title = (cleanTitle(d.title) || d.id) + ' · FastPrep';
  $('#crumb').innerHTML = '<b>' + esc(cleanTitle(d.title) || d.id) + '</b>';
  renderProblem();
  renderWorkbench();
  renderPosition();
}

function renderPosition() {
  const ids = state.items.map(i => i.id);
  const at = state.current ? ids.indexOf(state.current.id) : -1;
  $('#position').textContent = at >= 0
    ? (at + 1) + ' / ' + state.total.toLocaleString()
    : (state.total ? state.total.toLocaleString() + ' listed' : '');
  $('#prevBtn').disabled = at <= 0;
  $('#nextBtn').disabled = at < 0 || (at >= ids.length - 1 && ids.length >= state.total);
  if (state.current && at < 0) paintNearby();
}

/* The problems on either side of one that is not in the list: a mock OA's, or one
   opened from a link. */
function nearby() {
  const d = state.current;
  if (!d || (state.mock && state.mock.active)) return null;
  return d.path || (state.near && state.near.of === d.id ? state.near : null);
}
async function paintNearby() {
  const d = state.current;
  if (!nearby() && !(state.mock && state.mock.active)) {
    try {
      const n = await api('api/problems/' + encodeURIComponent(d.id) + '/neighbours');
      if (state.current !== d) return;
      state.near = { of: d.id, prev: n.prev, next: n.next };
    } catch (e) { return; }
  }
  const by = nearby();
  $('#prevBtn').disabled = !(by && by.prev);
  $('#nextBtn').disabled = !(by && by.next);
}

async function step(delta) {
  const ids = state.items.map(i => i.id);
  const at = state.current ? ids.indexOf(state.current.id) : -1;
  if (at < 0) {                        // not in the list: its topic, or the whole bank in order
    const by = nearby(), to = by && (delta > 0 ? by.next : by.prev);
    if (!to) return;
    Motion.dir = delta;
    await openProblem(to.id || to);
    return;
  }
  const next = at + delta;
  if (next < 0) return;
  if (next >= ids.length && state.items.length < state.total) {
    let more = false;
    try { more = await loadMore(); } catch (e) { Shell.say('The next problems did not load: ' + e.message); }
    return more ? step(delta) : undefined;
  }
  if (next >= ids.length) return;
  Motion.dir = delta;
  await openProblem(ids[next]);
}

async function runFuzz() {
  const d = state.current;
  if (!Bench.canFuzz()) return;
  Bench.verdict('Trying random inputs');
  let out;
  try {
    out = await api('/api/fuzz', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ problemId: d.id, code: state.editor.getValue(), language: state.lang }),
    });
  } catch (e) { out = { error: e.message }; }
  if (state.current !== d) return;
  noteSandbox(out);
  if (out.sandboxError) { Bench.dock('tests'); sandboxFailure(out, Tests.panel); return; }
  Bench.verdict(out.error ? 'Did not run' : out.failed ? 'Found one that fails' : out.checked + ' random inputs agree', out.error || out.failed ? 'no' : 'ok');
  Tests.random(out);
}

/* Just run it: no cases, no expression to invent - the print-debugging button.
   Everything the program printed comes back in order, and a traceback points
   at the reader's own line numbers because the harness drops its own frame. */
async function runPlain() {
  const d = state.current, spec = Bench.spec();
  if (!Bench.canPlain()) return;
  const results = outputPanel(spec.mode !== 'python' ? 'Compiling...' : 'Running...');
  let out;
  try {
    out = await api('api/script', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ problemId: d.id, code: state.editor.getValue(), language: spec.mode }),
    });
  } catch (e) { out = { error: e.message }; }
  if (state.current !== d) return;
  noteSandbox(out);
  if (sandboxFailure(out, results)) return;
  results.textContent = '';
  const bad = !!(out.error || out.timeout), box = el('div', 'tp');
  box.append(Tests.head(out.timeout ? 'It was still running when the time ran out' : out.error ? 'Your code failed' : 'Your code ran', bad ? 'fail' : ''));
  if (out.printed) box.append(Tests.io('Printed', out.printed));
  if (out.stderr) box.append(Tests.io('Errors', out.stderr));
  if (out.error) box.append(Tests.errorBox(out.error));
  if (out.exit) box.append(el('p', 'hint', 'It called sys.exit(' + out.exit + ').'));
  if (!out.printed && !out.stderr && !out.error) {
    box.append(el('p', null, 'It printed nothing.' + ((out.defined || []).length
      ? ' It defines ' + out.defined.join(', ') + ', and nothing calls it. Add a print, or try an expression above.' : '')));
  }
  results.append(box);
}

async function runScratch() {
  const d = state.current, snippet = ($('#scratchIn') || {}).value || '';
  if (!snippet.trim()) return;
  const results = outputPanel('Running...');
  let out;
  try {
    out = await api('/api/scratch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ problemId: d.id, code: state.lang === 'python' ? state.editor.getValue() : '', snippet }),
    });
  } catch (e) { out = { error: e.message }; }
  if (state.current !== d) return;
  noteSandbox(out);
  if (sandboxFailure(out, results)) return;
  results.textContent = '';
  const box = el('div', 'tp');
  if (out.value) box.append(Tests.io('Value', out.value));
  if (out.printed) box.append(Tests.io('Printed', out.printed));
  if (out.error) box.append(Tests.errorBox(out.error));
  if (!box.childNodes.length) box.append(el('p', null, 'It ran and gave nothing back.'));
  results.append(box);
}

let running = 0;
async function runCode(include) {
  const d = state.current, spec = Bench.spec(), lang = state.lang;
  if (!spec || !spec.runnable) return;
  include = include || 'all';
  const mine = ++running;
  Bench.verdict(spec.mode === 'python' || spec.mode === 'sql' ? 'Running' : 'Compiling and running', 'wait');
  Bench.runBtn.setAttribute('aria-busy', 'true');
  Tests.running(include);
  let out;
  try {
    out = await api('/api/run', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ problemId: d.id, language: spec.id, include: include,
                             code: state.editor.getValue() }),
    });
  } catch (e) { out = { error: e.message, results: [] }; }
  if (state.current !== d || mine !== running) return;       // another problem, or a newer run
  Bench.runBtn.removeAttribute('aria-busy');
  if (state.lang !== lang) { Tests.stop(); Bench.verdict(''); return; }
  renderResults(out, include);
  const fresh = await api('/api/problems/' + encodeURIComponent(d.id)).catch(() => null);
  if (!fresh || state.current !== d) return;
  d.progress = fresh.progress;
  paintStatus();
  Bench.paintLangs();
}

/* a run can change where you stand: show it on the page and in the list,
   without redrawing either */
function paintStatus() {
  const d = state.current, status = (d.progress || {}).status;
  ['attempted', 'solved', 'review'].forEach(s => {
    const b = $('#problem .statusbtn.' + s);
    if (!b) return;
    if (status === s && b.getAttribute('aria-pressed') !== 'true') {
      Motion.play(b, [{ transform: 'translateY(6px)', opacity: 0 }, { transform: 'none', opacity: 1 }]);
    }
    b.setAttribute('aria-pressed', status === s ? 'true' : 'false');
  });
  const item = state.items.find(p => p.id === d.id);
  if (!item) return;
  item.progress = d.progress;
  const row = document.querySelector('#list .result[data-id="' + CSS.escape(d.id) + '"]');
  if (row) row.replaceWith(resultRow(item));
}

function renderResults(out, include) {
  const d = state.current, res = out.results || [];
  noteSandbox(out);
  if (out.sandboxError) { Tests.stop(); Bench.dock('tests'); sandboxFailure(out, Tests.panel); return; }
  if (out.error && !res.length) {
    Bench.verdict(out.compileError ? 'Did not compile' : out.timeout ? 'Stopped' : 'Did not run', 'no');
    Tests.results(out, include);
    Bench.dock('tests');
    return;
  }
  const all = out.passed === out.total && out.total > 0;
  let say = out.passed + ' of ' + out.total + ' passed';
  if (out.submitted) {
    const slow = res.some(r => r.big && r.ok === false && /too slow/.test(r.error || ''));
    const wrong = res.some(r => !r.big && r.ok === false);
    const label = out.accepted ? 'Accepted' : wrong ? 'Wrong answer' : slow ? 'Too slow' : 'Not accepted';
    say = out.accepted ? 'Accepted, all ' + out.total + ' passed' : label + ', ' + say;
    if (out.accepted) {
      d.progress = Object.assign({}, d.progress, { status: 'solved', review: out.review });
      Bench.solved[state.lang] = true;
      if (Today.data) Today.data = null;          // refresh the history next time
    }
    if (state.mock && state.mock.active) mockRecord(d.id, label, out.passed, out.total);
  }
  Bench.verdict(say, all ? 'ok' : 'no');
  Tests.results(out, include);
  /* when everything passed the row of ticks says it; the panel opens only for
     something to read */
  if (!all || out.submitted) Bench.dock('tests');
  Replay.follow();
  if (typeof City !== 'undefined' && City.progress && !Bench.machines()) City.progress(out.passed, out.total);
  if (all && include !== 'custom') Growth.ask();
}

async function setProgress(fields, quiet) {
  const d = state.current;
  const body = Object.assign({}, fields);
  const updated = await api('/api/progress/' + encodeURIComponent(d.id), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  d.progress = Object.assign({}, d.progress, updated);
  if (!quiet) { renderProblem(); reload(); }
}


/* ------------------------------------------------------------ sort control */
/* One entry per sortable field plus a direction button, instead of a fixed
   list of one-way sorts: every field can be read in either order. */
const prioClass = (n) => n >= 85 ? 'p-top' : n >= 70 ? 'p-high' : n >= 55 ? 'p-mid' : 'p-low';

const DIR_LABEL = {
  priority:   { desc: 'most worth it first', asc: 'least worth it first' },
  recent:     { desc: 'newest first',      asc: 'oldest first' },
  frequent:   { desc: 'most seen first',   asc: 'least seen first' },
  difficulty: { asc: 'easiest first',      desc: 'hardest first' },
  title:      { asc: 'A → Z',              desc: 'Z → A' },
  company:    { asc: 'A → Z',              desc: 'Z → A' },
  default:    { asc: 'bank order',         desc: 'reverse bank order' },
  relevance:  { desc: 'best match first',  asc: 'best match first' },
};

function sortFields() {
  const fromServer = (state.facets && state.facets.sorts) || [];
  /* short enough for the menu on a phone */
  const short = { priority: 'Priority', recent: 'Last seen', added: 'Date added', default: 'Bank order' };
  const list = fromServer.map(s => ({ key: s.key, label: short[s.key] || s.label[0].toUpperCase() + s.label.slice(1),
                                      def: s.defaultDirection || 'desc' }));
  list.push({ key: 'relevance', label: 'Best match', def: 'desc' });
  return list;
}

function currentDirection() {
  if (state.dir === 'asc' || state.dir === 'desc') return state.dir;
  const f = sortFields().find(x => x.key === state.sort);
  return f ? f.def : 'desc';
}

function paintDirButton() {
  const d = currentDirection(), btn = $('#dir');
  if (!btn) return;
  btn.textContent = d === 'asc' ? '↑' : '↓';
  const labels = DIR_LABEL[state.sort] || {};
  btn.title = (labels[d] || d) + ' — click to reverse (r)';
  btn.disabled = state.sort === 'relevance';
}

function flipDirection() {
  state.dir = currentDirection() === 'asc' ? 'desc' : 'asc';
  paintDirButton();
}

function renderSortControl() {
  const sel = $('#sort');
  sel.textContent = '';
  sortFields().forEach(f => {
    const o = el('option', null, f.label);
    o.value = f.key;
    sel.append(o);
  });
  if (!sortFields().some(f => f.key === state.sort)) state.sort = 'priority';
  sel.value = state.sort;
  paintDirButton();
}


function lightbox(src) {
  const lb = $('#lightbox');
  lb.querySelector('img').src = src;
  lb.hidden = false;
}

/* --------------------------------------------------------- splitter drag */
function wireSplitter() {
  const sp = $('#splitter'), ws = $('#workspace');
  const room = (pct) => {
    if (pct) remember('split', String(Math.round(Math.min(64, Math.max(22, pct)))));
    const saved = parseInt(localStorage.getItem('fp:split') || '0', 10);
    ws.style.setProperty('--problem', (saved >= 22 && saved <= 64 ? saved : 36) + '%');
    if (state.editor) state.editor.refresh();      // keep the code laid out while dragging
  };
  sp.onpointerdown = (e) => {
    e.preventDefault(); sp.setPointerCapture(e.pointerId); sp.classList.add('dragging');
    sp.onpointermove = (m) => {
      const r = ws.getBoundingClientRect(), css = getComputedStyle(ws), left = parseFloat(css.paddingLeft);
      room(100 * (m.clientX - r.left - left) / (r.width - left - parseFloat(css.paddingRight)));
    };
    sp.onpointerup = sp.onpointercancel = () => { sp.onpointermove = null; sp.classList.remove('dragging'); };
  };
  sp.ondblclick = () => { remember('split', ''); room(); };
  sp.onkeydown = (e) => {
    const by = { ArrowLeft: -3, ArrowRight: 3 }[e.key];
    if (by) { e.preventDefault(); room(parseInt(ws.style.getPropertyValue('--problem'), 10) + by); }
  };
  room();
  Bench.wirePhone();
}

/* --------------------------------------------------------------- bank sync
   The server pulls newly published problems into the bank in the background.
   This line says when it last looked and what arrived, lets you look now, and
   refreshes the list and filters when a sync brings something in. */
const Sync = {
  status: null, timer: null, lastSeen: undefined, baseline: null,

  /* "new" = added after the bank was first built, so the original 3,533 never
     carry the badge and a problem that arrived this week does */
  isFresh(p) {
    return !!(p.addedAt && Sync.baseline && p.addedAt.slice(0, 10) > Sync.baseline);
  },

  async poll() {
    clearTimeout(this.timer);
    let s;
    try { s = await api('api/sync'); } catch (e) { this.timer = setTimeout(() => this.poll(), 60000); return; }
    const finishedNow = this.lastSeen !== undefined && s.lastCheck && s.lastCheck !== this.lastSeen;
    this.lastSeen = s.lastCheck || null;
    this.status = s;
    this.paint();
    const r = s.lastResult || {};
    if (finishedNow && (r.added || r.updated || r.delisted || r.relisted)) await refreshBank();
    if (s.enabled) {
      this.timer = setTimeout(() => this.poll(),
        (s.running || s.phase === 'queued') ? 2000 : 60000);
    }
  },

  async now() {
    try { await api('api/sync', { method: 'POST' }); }
    catch (e) { this.status = Object.assign({}, this.status, { lastError: e.message }); this.paint(); return; }
    this.poll();
  },

  paint() {
    const host = $('#syncbar'), s = this.status;
    if (!host || !s) return;
    host.hidden = false;
    host.textContent = '';
    if (!s.enabled) {
      host.append(el('span', 'hint', 'Bank sync off (' + (s.reason || 'disabled') + ')'));
      return;
    }
    const r = s.lastResult;
    if (s.running || s.phase === 'queued') {
      host.append(el('span', 'spin'));
      host.append(el('span', null, s.phase === 'fetching'
        ? 'Fetching new problems from FastPrep… ' + s.done + ' / ' + s.total
        : s.phase === 'filing' ? 'Filing new problems under their study topics…'
        : s.phase === 'exporting' ? 'Writing the JSON export…' : 'Checking FastPrep for new problems…'));
      return;
    }
    const bits = [];
    if (s.lastError) bits.push('last check failed: ' + s.lastError);
    else if (s.lastCheck) bits.push('checked ' + ago(s.lastCheck));
    else bits.push('first check ' + (s.nextCheck ? 'in a moment' : 'pending'));
    if (r && !s.lastError) bits.push(r.inSync ? 'in sync with FastPrep (' + r.remote.toLocaleString() + ')'
                                               : (r.failed + ' could not be fetched, retried next time'));
    host.append(el('span', s.lastError ? 'syncerr' : null, bits.join(' · ')));
    if (r && r.added) {
      const b = el('button', 'linkbtn', '+' + r.added + ' new — show');
      b.title = 'Sort by date added';
      b.onclick = () => { state.sort = 'added'; state.dir = ''; $('#sort').value = 'added';
                          paintDirButton(); reload(); };
      host.append(b);
    }
    const now = el('button', 'linkbtn', 'Check now');
    now.onclick = () => this.now();
    host.append(now);
  },
};

function ago(iso) {
  const secs = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (secs < 90) return 'just now';
  if (secs < 5400) return Math.round(secs / 60) + ' min ago';
  if (secs < 129600) return Math.round(secs / 3600) + ' h ago';
  return Math.round(secs / 86400) + ' days ago';
}

async function refreshBank() {
  state.facets = await api('api/facets');
  Sync.baseline = state.facets.meta.firstAdded || null;
  renderSortControl();
  renderFilters();
  await reload();
}

/* -------------------------------------------------------------------- boot */
async function boot() {
  const wanted = readUrl();
  $('#q').value = state.q;

  const boot = window.__BOOT__ || null;
  const health = boot ? null : await api('api/health');
  const env = boot ? boot.environment : health.environment;
  state.env = env;
  env.progressDb = boot ? boot.progressDb : health.progressDb;
  paintEnv(env.sandbox, env.sandboxNote);

  state.facets = boot ? boot.facets : await api('api/facets');
  Sync.baseline = state.facets.meta.firstAdded || null;
  renderSortControl();
  renderFilters();
  if (boot && boot.list) {
    state.total = boot.list.total; state.items = boot.list.items;
    renderChips(); renderList(false);
  } else {
    await reload();
  }

  if (boot && boot.detail) {
    state.current = boot.detail;
    state.lang = pickLang(boot.detail.languages);
    View.open('solve');
    paintProblem();
  } else {
    renderPosition();
    if (!state.wantView && !wanted) state.wantView = hasFilters() ? 'problems' : 'today';
  }

  Sync.poll();
  wireSplitter();
  Study.wire();
  Finder.wire();
  Timer.wire();
  Look.wire();
  Browse.wire();
  Motion.wire();
  if (state.wantTopic) Study.open(state.wantTopic);
  else if (state.wantTopicList || state.wantView === 'study') Study.openIndex();
  else if (state.wantFind || state.wantView === 'find') Finder.open();
  else if (state.wantView === 'path') Path.show();
  else if (state.wantView === 'machines' || (state.wantView === 'today' && Wall.on() && !/[?&]view=/.test(location.search))) Wall.show(new URLSearchParams(location.search).get('node') || '');
  else if (state.wantView === 'learn') Learn.show(new URLSearchParams(location.search).get('node') || '');
  else if (state.wantView === 'problems') Browse.show();
  else if (state.wantView === 'today') Today.show();
  else if (wanted && !state.current) { Today.show(); openProblem(wanted); }
  else pushUrl();
  window.addEventListener('popstate', () => View.route());
  Mock.wire();
  $('#mockFinish').onclick = () => { if (confirm('Finish the mock OA now?')) Mock.finish(false); };
  if (state.wantFind) { $('#findText').value = state.wantFind; Finder.find(); }

  let t = null;
  $('#q').oninput = (e) => {
    state.q = e.target.value;
    if (state.q && state.sort === 'priority') { state.sort = 'relevance'; $('#sort').value = 'relevance'; }
    if (!state.q && state.sort === 'relevance') { state.sort = 'priority'; $('#sort').value = 'priority'; }
    paintDirButton();
    clearTimeout(t); t = setTimeout(reload, 180);
  };
  $('#sort').onchange = (e) => { state.sort = e.target.value; state.dir = ''; paintDirButton(); reload(); };
  $('#dir').onclick = () => { flipDirection(); reload(); };
  $('#homeBtn').onclick = (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); Wall.on() ? Wall.show() : Today.show(); };
  $('#searchBtn').onclick = () => Palette.open();
  $('#pathBtn').onclick = () => Path.toggle();
  $('#todayBtn').onclick = () => Today.toggle();
  $('#wallBtn').onclick = () => Wall.toggle();
  $('#studyBtn').onclick = () => Learn.toggle();
  $('#studyLearnBtn').onclick = () => Learn.show();
  $('#prevBtn').onclick = () => step(-1);
  $('#nextBtn').onclick = () => step(1);
  $('#clearAll').onclick = () => {
    clearFilters();
    if (state.sort === 'relevance') { state.sort = 'priority'; $('#sort').value = 'priority'; paintDirButton(); }
    $('#q').value = '';
    renderFilters(); reload();
  };
  $('#lightbox').onclick = () => { $('#lightbox').hidden = true; };

  /* Ctrl-S is what hands reach for when they want to be sure. Flush now and
     say so, rather than letting the browser offer to save the page. */
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      saveNow();
      return;
    }
  });

  document.addEventListener('keydown', (e) => {
    const solving = View.current() === 'solve' && !!state.current && $('#modal').hidden && !drawerOpen();
    if (solving && Bench.key(e)) return;
    if (e.ctrlKey && e.altKey && (e.key === 'v' || e.key === 'V')) {
      e.preventDefault();
      if (solving) Bench.setVim(!state.vim);
      return;
    }
    if (e.ctrlKey && e.altKey && (e.key === 'r' || e.key === 'R')) {
      e.preventDefault();
      if (solving) Bench.setRel(!state.relno);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault(); Palette.open(); return;
    }
    if (e.key === 'Escape') {
      if (!$('#modal').hidden) { closeModal(); return; }
      if (Timer.onEscape()) return;
      if (!$('#lightbox').hidden) { $('#lightbox').hidden = true; return; }
      if (drawerOpen()) { closeDrawer(); return; }
      if (View.current() !== 'solve') { if (state.current || !state.todayOpen) View.leave(); return; }
      if (Look.focus) Look.setFocus(false);
      return;
    }
    if (!$('#modal').hidden) return;          // a drill or the palette has the keys
    const typing = e.target.matches('input,textarea,select') ||
                   e.target.closest('.CodeMirror');
    if (e.ctrlKey || e.metaKey || e.altKey) return;      // the browser's own shortcuts
    if (e.key === '/' && !typing) { e.preventDefault(); openDrawer(); return; }
    if (typing) return;
    if (e.key === 's') { state.studyOpen || state.learnOpen ? View.leave() : Learn.show(); return; }
    if (e.key === 'b') { Browse.toggle(); return; }
    if (e.key === 'p') { Path.toggle(); return; }
    if (e.key === 'h') { Today.toggle(); return; }
    if (e.key === 'm') { Wall.toggle(); return; }
    if (e.key === 'z') { Look.setFocus(!Look.focus); return; }
    if (e.key === 'f') { e.preventDefault(); Finder.toggle(); return; }
    if (e.key === 't') { Timer.toggle(); return; }
    const browsing = state.browseOpen || drawerOpen();
    if (e.key === 'j' || e.key === 'k') {
      const by = e.key === 'j' ? 1 : -1;
      if (browsing) Browse.move(by); else if (View.current() === 'solve') step(by);
    }
    if (e.key === 'r' && browsing) { flipDirection(); reload(); }
  });
}

boot().catch(e => {
  document.body.innerHTML = '<pre style="padding:32px;color:#ff8a8a;font:13px/1.6 monospace">' +
    esc('Could not start: ' + (e && e.message || e)) + '</pre>';
});

/* A deploy must reach tabs that are already open: every few minutes, and
   whenever the tab comes back into view, ask the server which version it
   runs; if it changed, save what is typed and reload onto the new one.
   Only while someone is here: a forgotten tab must not keep a server that
   sleeps when unused (Azure) awake. Coming back asks at once, which wakes it. */
(function watchVersion() {
  const mine = window.__V__;
  if (!mine) return;
  let busy = false;
  async function check() {
    if (busy) return;
    busy = true;
    try {
      const r = await fetch('api/health', { cache: 'no-store' });
      const v = r.ok && (await r.json()).version;
      if (v && v !== mine) {
        try { await saver.flush(); } catch (e) { /* reload anyway */ }
        location.reload();
      }
    } catch (e) { /* offline: try later */ }
    busy = false;
  }
  let here = Date.now();
  const AWAY = 10 * 60 * 1000;
  const back = () => { const was = here; here = Date.now(); if (here - was > AWAY) check(); };
  ['pointerdown', 'pointermove', 'keydown', 'wheel'].forEach((e) => addEventListener(e, back, { passive: true, capture: true }));
  setInterval(() => { if (!document.hidden && Date.now() - here < AWAY) check(); }, 3 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
})();
