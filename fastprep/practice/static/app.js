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
  q: '', sort: 'recent', dir: '', seenFrom: '', seenTo: '', seenOnFrom: '', seenOnTo: '',
  minSeen: '', maxSeen: '', status: '', hasImages: false, bookmarked: false, hasNotes: false,
  hasSolution: false, solutionStats: null,
  offset: 0, limit: 50, total: 0, items: [], current: null, facets: null,
  env: null, lang: null, dirty: false,
  editor: null, editorKey: '', buffers: {},
  vim: localStorage.getItem('fp:vim') === '1',
  relno: localStorage.getItem('fp:relno') !== '0',
  fontSize: parseInt(localStorage.getItem('fp:fs') || '14', 10),
  caseForm: null,        // null | "one" | "many"
  bulkText: null,
  topic: '', studyOpen: false, topics: null, finderOpen: false, pathOpen: false, todayOpen: false, mock: null,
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
function pushUrl() {
  const extra = state.current ? { id: state.current.id } : {};
  /* 'topic' is already a bank-tag filter, so the study space uses its own key */
  if (state.topic) extra.study = state.topic;
  else if (state.studyOpen) extra.study = 'all';
  else if (state.pathOpen) extra.view = 'path';
  else if (state.todayOpen) extra.view = 'today';
  const qs = queryString(extra);
  history.replaceState(null, '', qs ? '?' + qs : location.pathname);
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
  state.wantPath = p.get('view') === 'path';
  state.wantToday = p.get('view') === 'today';
  return p.get('id');
}

/* ----------------------------------------------------------------- filters */
const FACET_TITLES = {
  stage: 'Stage', difficulty: 'Difficulty', company: 'Company', topic: 'Topic',
  employment: 'Employment type', role: 'Target role', platform: 'Assessment platform',
  format: 'Practice format',
};
const FACET_ORDER = ['stage', 'difficulty', 'company', 'topic', 'employment',
                     'role', 'platform', 'format'];
const UNSET = '__unset__';
const optLabel = (v) => v.value === UNSET ? '(not set)' : String(v.value);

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
    filterInput.placeholder = 'filter ' + (FACET_TITLES[key] || key).toLowerCase() + '…';
    d.append(filterInput);
  }
  const render = (needle) => {
    box.textContent = '';
    const n = (needle || '').toLowerCase();
    values.filter(v => !n || optLabel(v).toLowerCase().includes(n))
          .slice(0, 400)
          .forEach(v => {
      const lab = el('label', 'opt');
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = state.filters[key].has(v.value);
      cb.onchange = () => {
        cb.checked ? state.filters[key].add(v.value) : state.filters[key].delete(v.value);
        badge.textContent = state.filters[key].size ? String(state.filters[key].size) : '';
        reload();
      };
      lab.append(cb, el('span', v.unset ? 'unset' : null, optLabel(v)),
                 el('span', 'n', String(v.count)));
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
  if (!host) return;
  host.textContent = '';
  const f = state.facets;
  if (!f) return;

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
  r1.append(mk('newest sighting from', 'seenFrom', 'date'),
            mk('to', 'seenTo', 'date'));
  const r2 = el('div', 'row2');
  r2.append(mk('seen on any date from', 'seenOnFrom', 'date'),
            mk('to', 'seenOnTo', 'date'));
  const r3 = el('div', 'row2');
  r3.append(mk('seen at least N times', 'minSeen', 'number'),
            mk('and at most', 'maxSeen', 'number'));
  d.append(r1, r2, r3);
  d.append(el('div', 'hint', 'The bank spans ' + (f.meta.earliest || '?') + ' to ' +
                             (f.meta.latest || '?') + '.'));
  host.append(d);

  /* my progress */
  const p = el('details', 'facet'); p.open = !!(state.status || state.bookmarked || state.hasNotes);
  const ps = el('summary'); ps.append(el('span', null, 'My progress')); p.append(ps);
  const opts = el('div', 'opts');
  [['', 'any'], ['none', 'not started'], ['attempted', 'attempted'],
   ['solved', 'solved'], ['review', 'review']].forEach(([v, label]) => {
    const lab = el('label', 'opt');
    const rb = el('input'); rb.type = 'radio'; rb.name = 'status'; rb.checked = state.status === v;
    rb.onchange = () => { state.status = v; reload(); };
    const n = (f.progress || {})[v === '' ? '' : v];
    lab.append(rb, el('span', null, label), el('span', 'n', n != null ? String(n) : ''));
    opts.append(lab);
  });
  [['bookmarked', 'bookmarked only'], ['hasNotes', 'has notes'],
   ['hasImages', 'has source screenshots'],
   ['hasSolution', 'has a reference solution']].forEach(([key, label]) => {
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
    add(FACET_TITLES[k] || k, v === UNSET ? '(not set)' : v,
        () => state.filters[k].delete(v))));
  [['q', 'search'], ['seenFrom', 'seen ≥'], ['seenTo', 'seen ≤'],
   ['seenOnFrom', 'any sighting ≥'], ['seenOnTo', 'any sighting ≤'],
   ['minSeen', 'seen ≥ n times'], ['maxSeen', 'seen ≤ n times'],
   ['status', 'status']].forEach(([k, label]) => {
    if (state[k]) add(label, state[k], () => { state[k] = ''; if (k === 'q') $('#q').value = ''; });
  });
  FLAGS.forEach(k => { if (state[k]) add(k, 'yes', () => { state[k] = false; }); });
}


/* ------------------------------------------------------------ test cases */
/* Every case this problem runs: the published examples and generated cases
   (which you can remove - hidden for you, restorable, never deleted from the
   bank), your own cases (deleted for real), one form for a single case and a
   box for many at once (JSON, one value per line, or Input:/Output: text -
   see casesio.js). */
async function casesAction(payload) {
  const d = state.current;
  const fresh = await api('api/cases/' + encodeURIComponent(d.id), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  state.current.customCases = fresh.customCases;
  if (fresh.cases) state.current.cases = fresh.cases;
  if (fresh.generatedCases) state.current.generatedCases = fresh.generatedCases;
  renderCases(); paintMyCases();
  return fresh;
}

function caseCard(c, opts) {
  const row = el('div', 'casecard' + (c.hidden ? ' removed' : ''));
  const grow = el('div', 'grow');
  const kv = el('div', 'kv');
  (c.inputs || []).forEach(i => {
    kv.append(el('div', 'k', (i.name || '?') + (opts.types ? ' (' + (i.type || '?') + ')' : '')),
              el('div', 'v', i.rawValue));
  });
  kv.append(el('div', 'k', '→ expected'),
            el('div', 'v', c.expectedRaw || '(none — just show what my code returns)'));
  grow.append(kv);
  if (c.note) grow.append(el('div', 'hint', c.note));
  if (c.hidden) grow.append(el('div', 'hint', 'Removed — it does not run.'));
  row.append(grow);
  if (opts.button) row.append(opts.button);
  return row;
}

function renderCases() {
  const d = state.current;
  const host = $('#casesHost');
  if (!host) return;
  host.textContent = '';
  const params = ((d.cases && d.cases[0] ? d.cases[0].inputs : []) || []);
  const outType = (d.cases && d.cases[0] && d.cases[0].outputType) || '';
  const examples = d.cases || [];
  const generated = d.generatedCases || [];
  const mine = d.customCases || [];
  const live = (list) => list.filter(c => !c.hidden);
  const removed = examples.filter(c => c.hidden).length + generated.filter(c => c.hidden).length;
  const fail = (e) => alert(e.message || String(e));

  /* what this problem actually has to test against */
  const tally = el('div', 'hint');
  tally.innerHTML =
    '<b>' + live(examples).length + '</b> published example' + (live(examples).length === 1 ? '' : 's') +
    (generated.length ? ' · <b>' + live(generated).length + '</b> generated' : '') +
    (mine.length ? ' · <b>' + mine.length + '</b> of yours' : '') +
    (removed ? ' · ' + removed + ' removed' : '') +
    '. ▶ Run tests runs all of them.';
  host.append(tally);

  const tabular = d.practiceFormat === 'tabular';
  const hideBtn = (c) => {
    const b = el('button', 'btn ghost', c.hidden ? 'Restore' : 'Remove');
    b.title = c.hidden ? 'Run this case again' : 'Stop running this case (you can restore it)';
    b.onclick = () => casesAction({ action: c.hidden ? 'unhide' : 'hide', key: c.key }).catch(fail);
    return b;
  };

  /* toolbar */
  if (!tabular) {
    const bar = el('div', 'rowbtns casebar');
    const add = el('button', 'btn', '＋ Add a test case');
    add.disabled = !params.length;
    add.title = params.length ? '' : 'This problem declares no inputs to vary';
    add.onclick = () => { state.caseForm = state.caseForm === 'one' ? null : 'one'; renderCases(); };
    const many = el('button', 'btn', '⇧ Add many');
    many.disabled = !params.length;
    many.title = 'Paste several cases at once: JSON, one value per line, or Input:/Output: text';
    many.onclick = () => { state.caseForm = state.caseForm === 'many' ? null : 'many'; renderCases(); };
    const copy = el('button', 'btn ghost', '⧉ Copy all as JSON');
    copy.title = 'Every case that runs, in the format Add many reads — edit it and paste it back';
    copy.onclick = async () => {
      const text = CasesIO.dump(live(examples).concat(live(generated), mine));
      try { await navigator.clipboard.writeText(text); copy.textContent = '✓ Copied'; }
      catch (e) { state.caseForm = 'many'; state.bulkText = text; renderCases(); return; }
      setTimeout(() => { copy.textContent = '⧉ Copy all as JSON'; }, 1500);
    };
    bar.append(add, many, copy);
    if (removed) {
      const restore = el('button', 'btn ghost', 'Restore ' + removed + ' removed');
      restore.onclick = () => casesAction({ action: 'unhide', all: true }).catch(fail);
      bar.append(restore);
    }
    host.append(bar);
  }

  if (state.caseForm === 'one' && params.length) host.append(oneCaseForm(d, params));
  if (state.caseForm === 'many' && params.length) host.append(manyCasesForm(d, params, outType));

  /* the published examples */
  if (examples.length && !tabular) {
    host.append(el('div', 'casehead', 'Published examples'));
    examples.forEach(c => host.append(caseCard(c, { button: hideBtn(c) })));
  }

  if (generated.length) {
    const box = el('details', 'disclosure');
    if (state.genOpen) box.open = true;
    box.addEventListener('toggle', () => { state.genOpen = box.open; });
    const sum = el('summary');
    sum.append(el('span', 'stamp pending', 'generated'),
               el('span', null, live(generated).length + ' extra cases'),
               el('span', 'hint', 'mutations of this problem’s own examples, ' +
                  'answered by the verified reference solution'));
    box.append(sum);
    const inner = el('div', 'inner');
    inner.append(el('div', 'hint',
      'These encode the reference solution’s behaviour, not a judge’s. Remove any you ' +
      'disagree with; they stay restorable.'));
    const allBar = el('div', 'rowbtns');
    const anyLive = live(generated).length;
    const all = el('button', 'btn ghost', anyLive ? 'Remove all generated' : 'Restore all generated');
    all.onclick = () => casesAction({ action: anyLive ? 'hide' : 'unhide',
                                      keys: generated.map(c => c.key) }).catch(fail);
    allBar.append(all);
    inner.append(allBar);
    generated.forEach(c => inner.append(caseCard(c, { button: hideBtn(c) })));
    box.append(inner);
    host.append(box);
  }

  if (tabular) {
    host.append(el('div', 'hint',
      'Custom cases are for algorithm problems; a tabular problem runs against its own visible cases.'));
    return;
  }

  /* yours */
  if (mine.length) {
    const head = el('div', 'casehead', 'Your cases');
    if (mine.length > 1) {
      const clear = el('button', 'btn ghost small', 'Delete all ' + mine.length);
      clear.onclick = () => {
        if (!confirm('Delete all ' + mine.length + ' of your cases for this problem?')) return;
        casesAction({ action: 'delete-all' }).catch(fail);
      };
      head.append(clear);
    }
    host.append(head);
  }
  mine.forEach(c => {
    const del = el('button', 'btn ghost', 'Delete');
    del.onclick = () => casesAction({ action: 'delete', caseId: c.caseId }).catch(fail);
    host.append(caseCard(c, { types: true, button: del }));
  });
  if (!mine.length && !state.caseForm) {
    host.append(el('div', 'hint',
      'Your own cases run alongside the published examples and are kept in progress.db.'));
  }
}

function oneCaseForm(d, params) {
  const form = el('div', 'caseform');
  const fields = params.map(p => {
    const lab = el('label', null, p.name + '  (' + p.type + ')');
    const inp = el('input');
    inp.value = p.rawValue || '';
    inp.placeholder = p.rawValue || '';
    form.append(lab, inp);
    return { name: p.name, type: p.type, input: inp };
  });
  const expLab = el('label', null, 'expected output  (leave empty to just see what you return)');
  const exp = el('input');
  exp.placeholder = (d.cases && d.cases[0] ? d.cases[0].expectedRaw : '') || '';
  const noteLab = el('label', null, 'note (optional)');
  const note = el('input');
  form.append(expLab, exp, noteLab, note);
  form.append(el('div', 'hint',
    'Values use the same notation as the examples: JSON for arrays, quotes for strings.'));
  const bar = el('div', 'rowbtns');
  const save = el('button', 'btn primary', 'Add case');
  save.onclick = async () => {
    try {
      await casesAction({
        action: 'add',
        inputs: fields.map(f => ({ name: f.name, type: f.type, rawValue: f.input.value })),
        expected: exp.value.trim(), note: note.value.trim(),
      });
    } catch (e) { alert(e.message); return; }
    state.caseForm = null; renderCases();
  };
  const cancel = el('button', 'btn', 'Cancel');
  cancel.onclick = () => { state.caseForm = null; renderCases(); };
  bar.append(save, cancel);
  form.append(bar);
  return form;
}

function manyCasesForm(d, params, outType) {
  const form = el('div', 'caseform');
  form.append(el('label', null, 'Paste cases — ' + params.map(p => p.name + ': ' + p.type).join(', ') +
                                ' → ' + (outType || '?')));
  const ta = el('textarea', 'bulkcases');
  ta.spellcheck = false;
  ta.value = state.bulkText != null ? state.bulkText : CasesIO.template(d.cases && d.cases[0]);
  const status = el('div', 'bulkstatus');
  const help = el('details', 'bulkhelp');
  help.append(el('summary', null, 'Formats it reads'));
  const names = params.map(p => p.name);
  const ex = (d.cases && d.cases[0]) || null;
  const v = (i) => (ex && ex.inputs[i] ? ex.inputs[i].rawValue : '…');
  help.append(el('pre', null,
    'JSON objects (expected and note are optional):\n' +
    '  [ {' + names.map((n, i) => '"' + n + '": ' + v(i)).join(', ') + ', "expected": ' + ((ex && ex.expectedRaw) || '…') + '} ]\n\n' +
    'JSON arrays, inputs in order then the expected output (optional):\n' +
    '  [ [' + names.map((n, i) => v(i)).join(', ') + ', ' + ((ex && ex.expectedRaw) || '…') + '] ]\n\n' +
    'One value per line, a blank line between cases (an extra line is the expected output):\n' +
    names.map((n, i) => '  ' + v(i)).join('\n') + '\n  ' + ((ex && ex.expectedRaw) || '…') + '\n\n' +
    'Copied from a statement:\n' +
    '  Input: ' + names.map((n, i) => n + ' = ' + v(i)).join(', ') + '\n' +
    '  Output: ' + ((ex && ex.expectedRaw) || '…')));
  const bar = el('div', 'rowbtns');
  const save = el('button', 'btn primary', 'Add');
  const cancel = el('button', 'btn', 'Cancel');
  let parsed = { cases: [], error: null };
  const check = () => {
    state.bulkText = ta.value;
    parsed = CasesIO.parse(ta.value, params, outType);
    status.className = 'bulkstatus' + (parsed.error ? ' bad' : parsed.cases.length ? ' good' : '');
    status.textContent = parsed.error ? parsed.error
      : parsed.cases.length ? '✓ ' + parsed.cases.length + ' case' + (parsed.cases.length === 1 ? '' : 's') + ' ready'
      : 'Nothing to add yet';
    save.disabled = !!parsed.error || !parsed.cases.length;
    save.textContent = parsed.cases.length ? 'Add ' + parsed.cases.length + ' case' + (parsed.cases.length === 1 ? '' : 's') : 'Add';
  };
  ta.addEventListener('input', check);
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save.click(); }
    if (e.key === 'Tab') {                     /* indent instead of leaving the box */
      e.preventDefault();
      const a = ta.selectionStart;
      ta.setRangeText('  ', a, ta.selectionEnd, 'end');
      check();
    }
    e.stopPropagation();
  });
  save.onclick = async () => {
    check();
    if (save.disabled) return;
    try {
      const n = parsed.cases.length;
      await casesAction({ action: 'add-many', cases: parsed.cases });
      state.caseForm = null; state.bulkText = null;
      renderCases();
      const t = $('#casesHost .hint');
      if (t) t.insertAdjacentText('afterbegin', '✓ Added ' + n + '. ');
    } catch (e) { status.className = 'bulkstatus bad'; status.textContent = e.message; }
  };
  cancel.onclick = () => { state.caseForm = null; state.bulkText = null; renderCases(); };
  bar.append(save, cancel, el('span', 'hint', 'Ctrl+Enter adds'));
  form.append(ta, status, bar, help);
  setTimeout(() => { check(); ta.focus(); }, 0);
  return form;
}

/* Adding or deleting a case changes exactly one thing in the workbench: whether
   `My cases` has anything to run. Re-rendering the whole workbench for that
   threw the editor away and built a new one from the last copy the SERVER had
   - so a paste that had not been saved yet came back as the older version, out
   of nowhere, because you added a test case. Repaint the button instead. */
function paintMyCases() {
  const btn = $('#myCasesBtn');
  if (!btn) return;
  const n = ((state.current || {}).customCases || []).length;
  btn.disabled = !btn.dataset.runnable || !n;
  btn.title = n ? 'Run only the cases you added' : 'Add a case on the left first';
}

/* -------------------------------------------------------- stored solution */
function renderSolution() {
  const d = state.current;
  const host = $('#solutionHost');
  if (!host) return;
  host.textContent = '';
  const sol = d.solution;
  if (!sol) {
    host.append(el('div', 'hint',
      'No reference solution is stored for this problem yet. The bank ships none — ' +
      'the ones here were written and checked against each problem\u2019s visible examples.'));
    return;
  }
  const box = el('details', 'disclosure');
  const sum = el('summary');
  const badge = el('span', 'stamp' + (sol.verified ? '' : ' pending'),
                   sol.verified ? 'verified ' + (sol.cases || '') : 'unverified');
  sum.append(badge, el('span', null, 'Reference solution'),
             el('span', 'hint', sol.verified
               ? 'passes every visible example — open only when you want it spoiled'
               : 'stored but not confirmed against the examples'));
  box.append(sum);
  const inner = el('div', 'inner');
  const pre = el('pre'); pre.textContent = sol.code;
  const bar = el('div', 'rowbtns');
  const load = el('button', 'btn ghost', 'Load into the editor');
  load.onclick = () => { if (state.editor) { state.editor.setValue(sol.code); state.editor.focus(); } };
  bar.append(load, el('span', 'spacer'),
             el('span', 'hint', sol.checkedAt ? 'checked ' + sol.checkedAt : ''));
  inner.append(bar, pre);
  box.append(inner);
  host.append(box);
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
    box.textContent = name === 'saving' ? 'saving…'
      : name === 'failed' ? 'not saved — retrying' : 'saved';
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
    (env.java ? '' : '. No JDK, so Java is read-only') +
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
  const box = el('div', 'case fail');
  box.append(el('div', 'case-head', '✗ the sandbox could not start'));
  box.append(el('div', 'hint',
    'Your code never ran, and nothing is wrong with it. This machine would not ' +
    'let the runner build the namespaces it isolates your code with. The server ' +
    'has re-checked what is allowed here — run it again and it will use the best ' +
    'sandbox this machine does allow, and the badge in the header will say which.'));
  const pre = el('pre'); pre.textContent = out.error; box.append(pre);
  results.append(box);
  $('#verdict').innerHTML = '<span class="no">sandbox failed</span>';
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

function scheduleNotes(text) {
  const d = state.current;
  if (!d) return;
  saver.queue('notes:' + d.id, d.id, { notes: text });
}

/* ------------------------------------------------------- results (drawer) */
function problemHref(id) {
  const p = new URLSearchParams(location.search);
  p.set('id', id);
  // keep current filters in URL? no - problem link should be clean/shareable
  return '?' + new URLSearchParams({ id: id }).toString();
}
function openProblemLink(id, e) {
  // allow native new-tab / modified clicks
  if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1)) return;
  if (e) e.preventDefault();
  openProblem(id);
  closeDrawer();
}

function resultRow(p, index) {
  const tr = el('tr', 'prow' + (state.current && state.current.id === p.id ? ' active' : ''));
  tr.dataset.id = p.id;

  // Problem cell
  const tdP = el('td', 'col-problem');
  const wrap = el('div', 'pname-wrap');
  const statusDot = el('span', 'status-circle' + ((p.progress && p.progress.status) ? ' ' + p.progress.status : ''));
  statusDot.title = (p.progress && p.progress.status) || 'Not started';
  statusDot.onclick = (e) => { e.preventDefault(); e.stopPropagation(); cycleStatus(p); };
  wrap.append(statusDot);
  const main = el('div', 'pname-main');
  const a = el('a', 'pname-link', cleanTitle(p.title) || p.id);
  a.href = problemHref(p.id);
  a.target = '_blank';
  a.rel = 'noopener';
  // Default is new tab. Alt-click opens in place.
  a.addEventListener('click', (e) => { if (e.altKey) openProblemLink(p.id, e); });
  main.append(a);
  const meta = el('div', 'pmeta-line');
  if (p.difficulty) {
    const d = el('span', 'diff-text ' + p.difficulty, p.difficulty.charAt(0).toUpperCase() + p.difficulty.slice(1));
    meta.append(d);
  }
  const last = p.lastSeenMax || (p.lastSeen && p.lastSeen[0]) || '';
  if (last) {
    meta.append(el('span', 'pmeta-sep', '·'));
    meta.append(el('span', 'pmeta-last', 'Last seen ' + fmtDate(last)));
  }
  if (Sync.isFresh(p)) {
    meta.append(el('span', 'pmeta-sep', '·'));
    meta.append(el('span', 'fresh-pill', 'New'));
  }
  if (p.format === 'tabular') { meta.append(el('span', 'pmeta-sep', '·')); meta.append(el('span', 'pmeta-muted', 'SQL')); }
  if (p.hasReferenceSolution) { meta.append(el('span', 'pmeta-sep', '·')); meta.append(el('span', 'pmeta-muted', 'solution')); }
  main.append(meta);
  wrap.append(main);
  tdP.append(wrap);
  tr.append(tdP);

  // Company
  const tdC = el('td', 'col-company');
  if (p.company) {
    const co = el('button', 'company-cell-btn');
    co.append(companyAvatar(p.company), el('span', 'company-name', p.company));
    co.title = 'Filter by ' + p.company;
    co.onclick = (e) => { e.preventDefault(); toggleFilter('company', p.company); };
    tdC.append(co);
  } else {
    tdC.append(el('span', 'muted', '—'));
  }
  tr.append(tdC);

  // Stage
  const tdS = el('td', 'col-stage');
  const stages = stageFull(p.stages);
  if (stages.length) {
    stages.slice(0,2).forEach((sname, i) => {
      const b = el('button', 'stage-pill' + (/online/i.test(sname) ? ' oa' : ''), /online/i.test(sname) ? 'OA' : sname);
      b.title = sname;
      b.onclick = (e) => { e.preventDefault(); const raw = (p.stages||[])[i]; if (raw) toggleFilter('stage', raw); };
      tdS.append(b);
    });
  } else {
    tdS.append(el('span', 'muted', '—'));
  }
  tr.append(tdS);

  // Topics
  const tdT = el('td', 'col-topics');
  const topics = (p.topics || []);
  topics.slice(0,2).forEach(t => {
    const b = el('button', 'topic-pill', t);
    b.onclick = (e) => { e.preventDefault(); toggleFilter('topic', t); };
    tdT.append(b);
  });
  if (topics.length > 2) tdT.append(el('span', 'more-pill', '+' + (topics.length - 2)));
  if (!topics.length) tdT.append(el('span', 'muted', '—'));
  tr.append(tdT);

  // Sightings
  const tdN = el('td', 'col-sightings');
  const seen = p.seenCount || 0;
  const sig = el('span', 'sightings');
  sig.innerHTML = '<svg class="sig-ico" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="1" y="9" width="2.5" height="5" rx=".7" fill="currentColor" opacity=".35"/><rect x="5" y="6" width="2.5" height="8" rx=".7" fill="currentColor" opacity=".6"/><rect x="9" y="3" width="2.5" height="11" rx=".7" fill="currentColor"/><path d="M13 2l.7 1.4 1.5.2-1.1 1 .3 1.5L13 5.4 11.6 6.1l.3-1.5-1.1-1 1.5-.2z" fill="#2f9e63"/></svg><span>' + seen + '</span>';
  sig.title = seen + ' sightings';
  tdN.append(sig);
  tr.append(tdN);

  return tr;
}


function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  if (isNaN(d)) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const COMPANY_DOMAINS = {
  'Google':'google.com','Amazon':'amazon.com','Meta':'meta.com','Facebook':'meta.com','Apple':'apple.com','Microsoft':'microsoft.com','Netflix':'netflix.com',
  'Bloomberg':'bloomberg.com','Bloomberg LP':'bloomberg.com','Uber':'uber.com','Airbnb':'airbnb.com','LinkedIn':'linkedin.com','Salesforce':'salesforce.com',
  'Adobe':'adobe.com','Oracle':'oracle.com','IBM':'ibm.com','Intel':'intel.com','Nvidia':'nvidia.com','NVIDIA':'nvidia.com','AMD':'amd.com','Stripe':'stripe.com','PayPal':'paypal.com',
  'Visa':'visa.com','Mastercard':'mastercard.com','Goldman Sachs':'goldmansachs.com','JPMorgan':'jpmorganchase.com','JPMorgan Chase':'jpmorganchase.com','J.P. Morgan':'jpmorganchase.com',
  'Morgan Stanley':'morganstanley.com','Capital One':'capitalone.com','Citadel':'citadel.com','Two Sigma':'twosigma.com','Jane Street':'janestreet.com',
  'Databricks':'databricks.com','Snowflake':'snowflake.com','Palantir':'palantir.com','Roblox':'roblox.com','TikTok':'tiktok.com','ByteDance':'bytedance.com',
  'DoorDash':'doordash.com','Instacart':'instacart.com','Shopify':'shopify.com','Spotify':'spotify.com','Snap':'snap.com','Snapchat':'snap.com',
  'Pinterest':'pinterest.com','Reddit':'reddit.com','X':'x.com','Twitter':'x.com','Tesla':'tesla.com','SpaceX':'spacex.com','Lyft':'lyft.com',
  'Dropbox':'dropbox.com','Box':'box.com','Slack':'slack.com','Atlassian':'atlassian.com','ServiceNow':'servicenow.com','Workday':'workday.com',
  'Zoom':'zoom.us','Cisco':'cisco.com','Qualcomm':'qualcomm.com','Samsung':'samsung.com','Walmart':'walmart.com','Target':'target.com',
  'Expedia':'expedia.com','Expedia Group':'expediagroup.com','Booking.com':'booking.com','Yahoo':'yahoo.com','Yelp':'yelp.com','Zillow':'zillow.com',
  'Coinbase':'coinbase.com','Robinhood':'robinhood.com','Block':'block.xyz','Square':'squareup.com','Intuit':'intuit.com','HubSpot':'hubspot.com',
  'Cloudflare':'cloudflare.com','Datadog':'datadoghq.com','MongoDB':'mongodb.com','Elastic':'elastic.co','Confluent':'confluent.io',
  'Figma':'figma.com','Notion':'notion.so','Asana':'asana.com','Airtable':'airtable.com','Rippling':'rippling.com','Plaid':'plaid.com',
  'Brex':'brex.com','Ramp':'ramp.com','Chime':'chime.com','SoFi':'sofi.com','Affirm':'affirm.com','eBay':'ebay.com','Etsy':'etsy.com',
  'Wayfair':'wayfair.com','Chewy':'chewy.com','Grubhub':'grubhub.com','Twilio':'twilio.com','Okta':'okta.com',
  'Splunk':'splunk.com','CrowdStrike':'crowdstrike.com','Palo Alto Networks':'paloaltonetworks.com','Fortinet':'fortinet.com',
  'Dell':'dell.com','HP':'hp.com','HPE':'hpe.com','VMware':'vmware.com','Broadcom':'broadcom.com','Texas Instruments':'ti.com',
  'PhonePe':'phonepe.com','Flipkart':'flipkart.com','Swiggy':'swiggy.com','Zomato':'zomato.com','Meesho':'meesho.com','Paytm':'paytm.com',
  'OpenAI':'openai.com','Anthropic':'anthropic.com','Scale AI':'scale.com','Hugging Face':'huggingface.co',
  'Anduril':'anduril.com','Rivian':'rivian.com','Cruise':'getcruise.com','Waymo':'waymo.com',
  'Indeed':'indeed.com','Glassdoor':'glassdoor.com','American Express':'americanexpress.com','Amex':'americanexpress.com','Barclays':'barclays.com','BlackRock':'blackrock.com',
  'Citi':'citi.com','Citigroup':'citi.com','Wells Fargo':'wellsfargo.com','Bank of America':'bankofamerica.com','Deutsche Bank':'db.com',
  'UBS':'ubs.com','HSBC':'hsbc.com','BNY Mellon':'bnymellon.com','BNY':'bnymellon.com','Charles Schwab':'schwab.com','Fidelity':'fidelity.com','Fidelity Investments':'fidelity.com',
  'McKinsey':'mckinsey.com','McKinsey & Company':'mckinsey.com','BCG':'bcg.com','Bain':'bain.com','Bain & Company':'bain.com','Deloitte':'deloitte.com','Accenture':'accenture.com','PwC':'pwc.com',
  'EY':'ey.com','KPMG':'kpmg.com','Capgemini':'capgemini.com','Infosys':'infosys.com','TCS':'tcs.com','Tata Consultancy Services':'tcs.com','Wipro':'wipro.com',
  'Cognizant':'cognizant.com','HCL':'hcltech.com','HCLTech':'hcltech.com','Thoughtworks':'thoughtworks.com','EPAM':'epam.com',
  'Nutanix':'nutanix.com','Pure Storage':'purestorage.com','NetApp':'netapp.com','Autodesk':'autodesk.com','Unity':'unity.com',
  'Epic Games':'epicgames.com','Electronic Arts':'ea.com','EA':'ea.com','Riot Games':'riotgames.com','Activision':'activision.com','Activision Blizzard':'activisionblizzard.com',
  'Sony':'sony.com','Nintendo':'nintendo.com','Garmin':'garmin.com','Peloton':'onepeloton.com','Duolingo':'duolingo.com',
  'Coursera':'coursera.org','Udemy':'udemy.com',
  'Red Hat':'redhat.com','Canonical':'canonical.com','GitLab':'gitlab.com','GitHub':'github.com',
  'Vercel':'vercel.com','Netlify':'netlify.com','HashiCorp':'hashicorp.com','DigitalOcean':'digitalocean.com','Akamai':'akamai.com',
  'SAP':'sap.com','Siemens':'siemens.com','GE':'ge.com','Honeywell':'honeywell.com',
  'MathWorks':'mathworks.com','Cadence':'cadence.com','Synopsys':'synopsys.com',
  'Qualtrics':'qualtrics.com','Zendesk':'zendesk.com','Freshworks':'freshworks.com',
  'The Trade Desk':'thetradedesk.com','Criteo':'criteo.com',
  'Discord':'discord.com','Twitch':'twitch.tv',
  'Samsara':'samsara.com','Toast':'toasttab.com','ADP':'adp.com','Epic Systems':'epic.com',
  'Veeva':'veeva.com','Moderna':'modernatx.com','Pfizer':'pfizer.com',
  'Johnson & Johnson':'jnj.com','UnitedHealth Group':'uhg.com','Optum':'optum.com',
  'CVS':'cvshealth.com','CVS Health':'cvshealth.com',
  'FedEx':'fedex.com','UPS':'ups.com','DHL':'dhl.com',
  'Delta':'delta.com','Delta Air Lines':'delta.com','United Airlines':'united.com','American Airlines':'aa.com','Southwest':'southwest.com','Southwest Airlines':'southwest.com',
  'Marriott':'marriott.com','Hilton':'hilton.com',
  'Nike':'nike.com','Adidas':'adidas.com','Lululemon':'lululemon.com',
  'Starbucks':'starbucks.com',"McDonald's":'mcdonalds.com','Chipotle':'chipotle.com',
  'Costco':'costco.com',"Lowe's":'lowes.com','Home Depot':'homedepot.com',"The Home Depot":'homedepot.com',
  'Best Buy':'bestbuy.com',
  'Ford':'ford.com','GM':'gm.com','General Motors':'gm.com','Toyota':'toyota.com','BMW':'bmw.com',
  'Alibaba':'alibaba.com','Tencent':'tencent.com','Baidu':'baidu.com','Huawei':'huawei.com','Xiaomi':'mi.com',
  'Grab':'grab.com','Gojek':'gojek.com','Sea':'sea.com','Shopee':'shopee.com',
  'Revolut':'revolut.com','Wise':'wise.com','Monzo':'monzo.com','Klarna':'klarna.com',
  'Zalando':'zalando.com','Adyen':'adyen.com','ASML':'asml.com',
  'Yandex':'yandex.com','Bolt':'bolt.eu','Spotify':'spotify.com','Nokia':'nokia.com',
  'Atlassian':'atlassian.com','Canva':'canva.com','REA Group':'rea-group.com',
  'Jio':'jio.com','Reliance':'ril.com','Infosys':'infosys.com',
  'MakeMyTrip':'makemytrip.com','Ola':'olacabs.com','Dream11':'dream11.com',
  'Coupang':'coupang.com','Kakao':'kakaocorp.com','Naver':'navercorp.com','Line':'line.me',
  'Rakuten':'rakuten.com','Sony':'sony.com',
  'Mercado Libre':'mercadolibre.com','Nubank':'nubank.com.br','Rappi':'rappi.com',
  'Shopify':'shopify.com','DoorDash':'doordash.com','Instacart':'instacart.com','Roblox':'roblox.com',
  'Zoom':'zoom.us','Slack':'slack.com','DocuSign':'docusign.com','Dropbox':'dropbox.com',
  'Pinterest':'pinterest.com','Reddit':'reddit.com','Tinder':'gotinder.com',
  'Cloudflare':'cloudflare.com','Datadog':'datadoghq.com','Snowflake':'snowflake.com',
  'Coinbase':'coinbase.com','Robinhood':'robinhood.com','Plaid':'plaid.com','Stripe':'stripe.com',
  'Rippling':'rippling.com','Brex':'brex.com','Scale AI':'scale.com',
  'Waymo':'waymo.com','Aurora':'aurora.tech','Nuro':'nuro.ai',
  'Epic':'epic.com','Oracle':'oracle.com','Cerner':'cerner.com',
  'HubSpot':'hubspot.com','Okta':'okta.com','Twilio':'twilio.com','Zendesk':'zendesk.com',
  'Sentry':'sentry.io','LaunchDarkly':'launchdarkly.com','Postman':'postman.com',
  'Miro':'miro.com','Airtable':'airtable.com','Webflow':'webflow.com',
  'Grammarly':'grammarly.com','Quora':'quora.com','Duolingo':'duolingo.com',
  'Hulu':'hulu.com','Disney':'disney.com','Warner Bros':'warnerbros.com','Netflix':'netflix.com',
  'Comcast':'comcast.com','Verizon':'verizon.com','AT&T':'att.com','T-Mobile':'t-mobile.com',
  'Qualtrics':'qualtrics.com','ServiceNow':'servicenow.com','Workday':'workday.com','Splunk':'splunk.com',
  'Zscaler':'zscaler.com','CrowdStrike':'crowdstrike.com','Fortinet':'fortinet.com','Palo Alto Networks':'paloaltonetworks.com',
  'Samsara':'samsara.com','Dataminr':'dataminr.com','Palantir':'palantir.com',
  'Lucid':'lucid.co','Lucid Motors':'lucidmotors.com','Rivian':'rivian.com','Tesla':'tesla.com',
  'TikTok':'tiktok.com','ByteDance':'bytedance.com','Snap':'snap.com','Pinterest':'pinterest.com','Reddit':'reddit.com',
  'Agoda':'agoda.com','Booking Holdings':'bookingholdings.com','Expedia Group':'expediagroup.com',
  'Deutsche Bank':'db.com','Credit Suisse':'credit-suisse.com','Societe Generale':'societegenerale.com',
  'Citadel Securities':'citadelsecurities.com','Hudson River Trading':'hudsonrivertrading.com','IMC':'imc.com','Optiver':'optiver.com','Jump Trading':'jumptrading.com','DRW':'drw.com',
  'SIG':'sig.com','Susquehanna':'sig.com','Akuna Capital':'akunacapital.com',
  'Virtu':'virtu.com','Point72':'point72.com','Bridgewater':'bridgewater.com',
  'Robinhood':'robinhood.com','Coinbase':'coinbase.com','Kraken':'kraken.com','Gemini':'gemini.com',
  'Plaid':'plaid.com','Chime':'chime.com','Affirm':'affirm.com','SoFi':'sofi.com',
  'Flexport':'flexport.com','Confluent':'confluent.io','Fivetran':'fivetran.com','dbt Labs':'getdbt.com',
  'Retool':'retool.com','Vercel':'vercel.com','Supabase':'supabase.com',
};
function companyDomain(name) {
  if (!name) return '';
  if (COMPANY_DOMAINS[name]) return COMPANY_DOMAINS[name];
  const lower = name.toLowerCase().trim();
  for (const k of Object.keys(COMPANY_DOMAINS)) {
    if (k.toLowerCase() === lower) return COMPANY_DOMAINS[k];
  }
  // heuristic: clean name to a plausible domain
  const clean = lower.replace(/&/g,'and').replace(/['’]/g,'').replace(/[^a-z0-9. ]+/g,' ').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  const stop = new Set(['inc','llc','ltd','corp','corporation','company','co','the','group','technologies','technology','tech','systems','software','solutions','services','labs','ai','global','international','holdings','platform','platforms','incorporated','limited']);
  const main = parts.filter(p => !stop.has(p));
  const slug = (main.join('') || parts.join('') || '').replace(/\./g,'');
  if (!slug || slug.length < 2) return '';
  return slug + '.com';
}
function logoUrl(name) {
  const d = companyDomain(name);
  if (!d) return '';
  // Google S2 favicons: simple, widely available, good "all companies" coverage.
  // Falls back to monogram on error.
  return 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(d) + '&sz=64';
}
function companyAvatar(name, sizeClass) {
  const wrap = el('span', 'co-avatar-wrap');
  const av = el('span', 'co-avatar' + (sizeClass ? ' ' + sizeClass : ''));
  const colors = { Google:'#4285f4', Amazon:'#ff9900', Meta:'#0866ff', Microsoft:'#737373', Apple:'#555', Bloomberg:'#1a1a1a', Stripe:'#635bff', OpenAI:'#10a37f', Adobe:'#ff0000', Salesforce:'#00a1e0', Netflix:'#e50914', Uber:'#111', Nvidia:'#76b900', NVIDIA:'#76b900' };
  const c = colors[name] || pickColor(name);
  av.style.background = c;
  av.textContent = (name || '?').trim().charAt(0).toUpperCase();
  av.title = name || '';
  const url = logoUrl(name);
  if (url) {
    const img = document.createElement('img');
    img.className = 'co-logo' + (sizeClass ? ' ' + sizeClass : '');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.src = url;
    img.onload = () => { av.style.display = 'none'; img.style.display = 'inline-block'; };
    img.onerror = () => { img.remove(); av.style.display = ''; };
    img.style.display = 'none';
    wrap.append(av, img);
  } else {
    wrap.append(av);
  }
  return wrap;
}
function pickColor(str) {
  let h = 0; for (let i=0;i<(str||'').length;i++) h = str.charCodeAt(i) + ((h<<5)-h);
  const hue = Math.abs(h) % 360;
  return `hsl(${hue} 45% 46%)`;
}
function toggleFilter(key, value) {
  if (!state.filters[key]) return;
  if (state.filters[key].has(value)) state.filters[key].delete(value);
  else state.filters[key].add(value);
  renderFilters(); reload();
}
async function cycleStatus(p) {
  const order = [null, 'attempted', 'solved', 'review'];
  const cur = (p.progress && p.progress.status) || null;
  const next = order[(order.indexOf(cur) + 1) % order.length];
  try {
    const body = { status: next || 'none' };
    await api('api/progress/' + encodeURIComponent(p.id), { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body)});
    p.progress = Object.assign({}, p.progress, { status: next });
    // rerender just that row
    const row = document.querySelector('.prow[data-id="'+CSS.escape(p.id)+'"]');
    if (row) row.replaceWith(resultRow(p, 0));
  } catch (e) { console.error(e); }
}
function syncFilterButtons() {
  document.querySelectorAll('.dd-btn[data-dd]').forEach(btn => {
    const k = btn.dataset.dd;
    const count = (state.filters[k] && state.filters[k].size) ? state.filters[k].size : 0;
    btn.classList.toggle('active', count > 0);
    const label = btn.querySelector('.dd-label');
    if (!label) return;
    const base = {company:'Company', stage:'Stage', difficulty:'Difficulty', topic:'Topic', more:'More'}[k] || k;
    if (count === 1) {
      const val = [...state.filters[k]][0];
      label.textContent = (k === 'stage' ? (/online/i.test(val)?'Stage · Online assessment': val) : val);
    } else if (count > 1) {
      label.textContent = base + ' · ' + count;
    } else {
      label.textContent = base;
    }
  });
  const row = $('#activeFiltersRow');
  if (row) row.style.display = hasAnyFilter() ? 'flex' : 'none';
  // reflect in sidebar active state
  document.querySelectorAll('.sb-item').forEach(a => a.classList.toggle('active', a.id === 'navPractice' && !state.pathOpen && !state.studyOpen && !state.todayOpen));
}
function hasAnyFilter() {
  return MULTI.some(k => state.filters[k].size) || SINGLE.some(k => state[k] && k !== 'sort' && k !== 'dir') || FLAGS.some(k => state[k]);
}

function renderCompanyStrip() {
  const host = $('#companyPills');
  if (!host || !state.facets) return;
  host.textContent = '';
  const companies = (state.facets.company || []).slice(0, 18);
  companies.forEach(c => {
    const b = el('button', 'co-pill' + (state.filters.company.has(c.value) ? ' active' : ''));
    b.append(companyAvatar(c.value), el('span', 'co-pill-name', c.value), el('span', 'co-pill-count', String(c.count)));
    b.onclick = () => toggleFilter('company', c.value);
    host.append(b);
  });
}

function renderSuggested() {
  const host = $('#suggestedList');
  const block = $('#suggestedBlock');
  if (!host) return;
  // Show suggestions based on current filtered results (top 5 by priority/frequency), only when browsing (no current problem focus needed)
  const items = state.items.slice(0, 5);
  const countEl = $('#suggestedCount'); if (countEl) countEl.textContent = String(items.length);
  host.textContent = '';
  if (!items.length) { if (block) block.style.display = 'none'; return; }
  if (block) block.style.display = '';
  items.forEach(p => {
    const row = el('div', 'sg-row');
    const dot = el('span', 'status-circle' + ((p.progress && p.progress.status) ? ' ' + p.progress.status : ''));
    dot.onclick = (e) => { e.preventDefault(); e.stopPropagation(); cycleStatus(p); };
    row.append(dot);

    const main = el('div', 'sg-main');
    const a = el('a', 'sg-title', cleanTitle(p.title) || p.id);
    a.href = problemHref(p.id); a.target = '_blank'; a.rel = 'noopener';
    a.addEventListener('click', (e) => { if (e.altKey) openProblemLink(p.id, e); });
    main.append(a);
    const sub = el('div', 'sg-sub');
    if (p.company) sub.append(document.createTextNode(p.company + ' is in your application pipeline'));
    const last = p.lastSeenMax || (p.lastSeen && p.lastSeen[0]) || '';
    if (last) sub.append(el('span', 'sg-dotsep', '•'), document.createTextNode(' activity ' + fmtDate(last)));
    main.append(sub);
    row.append(main);

    const diff = el('div', 'sg-cell sg-diff');
    if (p.difficulty) diff.append(el('span', 'diff-text ' + p.difficulty, p.difficulty.charAt(0).toUpperCase() + p.difficulty.slice(1)));
    row.append(diff);

    const co = el('div', 'sg-cell sg-co');
    if (p.company) { co.append(companyAvatar(p.company), el('span', null, p.company)); }
    row.append(co);

    const st = el('div', 'sg-cell sg-stage');
    stageFull(p.stages).slice(0,2).forEach(s => st.append(el('span', 'stage-pill' + (/online/i.test(s)?' oa':''), /online/i.test(s)?'OA':s)));
    row.append(st);

    const tp = el('div', 'sg-cell sg-topics');
    (p.topics||[]).slice(0,1).forEach(t => tp.append(el('span', 'topic-pill', t)));
    if ((p.topics||[]).length > 1) tp.append(el('span', 'more-pill', '+' + ((p.topics||[]).length - 1)));
    row.append(tp);

    const seen = el('div', 'sg-cell sg-seen');
    seen.innerHTML = '<svg class="sig-ico" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="1" y="9" width="2.5" height="5" rx=".7" fill="currentColor" opacity=".35"/><rect x="5" y="6" width="2.5" height="8" rx=".7" fill="currentColor" opacity=".6"/><rect x="9" y="3" width="2.5" height="11" rx=".7" fill="currentColor"/><path d="M13 2l.7 1.4 1.5.2-1.1 1 .3 1.5L13 5.4 11.6 6.1l.3-1.5-1.1-1 1.5-.2z" fill="#2f9e63"/></svg><span>' + (p.seenCount||0) + ' sightings</span>';
    row.append(seen);

    host.append(row);
  });
}

function wireBrowseUI() {
  // company strip scroll
  const strip = $('#companyStrip');
  $('#stripLeft') && ($('#stripLeft').onclick = () => strip.scrollBy({left:-300, behavior:'smooth'}));
  $('#stripRight') && ($('#stripRight').onclick = () => strip.scrollBy({left:300, behavior:'smooth'}));

  // suggested toggle
  const toggle = $('#suggestedToggle');
  if (toggle) toggle.onclick = (e) => {
    if (e.target.closest('#shuffleBtn')) return;
    const list = $('#suggestedList');
    const open = toggle.getAttribute('aria-expanded') !== 'false';
    toggle.setAttribute('aria-expanded', open ? 'false' : 'true');
    list.style.display = open ? 'none' : '';
    $('#suggestedChev').textContent = open ? '▸' : '▾';
  };
  $('#shuffleBtn') && ($('#shuffleBtn').onclick = (e) => {
    e.preventDefault(); e.stopPropagation();
    // shuffle by reloading with random sort offset: just rotate current items
    if (state.items.length > 5) {
      const shuffled = state.items.slice().sort(() => Math.random() - 0.5);
      state.items = shuffled.concat(state.items.filter(x => !shuffled.includes(x)));
      renderSuggested();
    }
  });

  // status segmented control
  document.querySelectorAll('#statusSeg .seg').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('#statusSeg .seg').forEach(b => b.classList.toggle('active', b === btn));
      state.status = btn.dataset.status || '';
      reload();
    };
    btn.classList.toggle('active', (btn.dataset.status || '') === (state.status || ''));
  });

  // category tabs (map to format/filter shortcuts)
  document.querySelectorAll('.cat-tab').forEach(tab => {
    tab.onclick = () => {
      document.querySelectorAll('.cat-tab').forEach(t => t.classList.toggle('active', t === tab));
      const cat = tab.dataset.cat;
      // reset format/stage filters for category switch
      state.filters.format.clear();
      if (cat === 'sql') state.filters.format.add('tabular');
      else if (cat === 'algorithms') { /* show non-tabular by excluding via query not supported; just clear */ }
      else if (cat === 'all' || cat === 'mine') { /* no-op */ }
      renderFilters(); reload();
    };
  });

  // filter dropdowns
  document.querySelectorAll('.dd-btn[data-dd]').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const key = btn.dataset.dd;
      const panel = $('#panel' + key.charAt(0).toUpperCase() + key.slice(1));
      const wasOpen = panel && panel.classList.contains('open');
      closeAllPanels();
      if (panel && !wasOpen) { panel.classList.add('open'); renderDdPanel(key); }
    };
  });
  document.addEventListener('click', () => closeAllPanels());
}
function closeAllPanels() { document.querySelectorAll('.dd-panel.open').forEach(p => p.classList.remove('open')); }
function renderDdPanel(key) {
  const panel = $('#panel' + key.charAt(0).toUpperCase() + key.slice(1));
  if (!panel || !state.facets) return;
  panel.textContent = '';
  panel.onclick = (e) => e.stopPropagation();
  if (key === 'more') {
    // show employment/role/platform/format/has
    ['platform','format','employment','role'].forEach(k => {
      const vals = state.facets[k] || [];
      if (!vals.length) return;
      panel.append(el('div','dd-group-title', (FACET_TITLES[k]||k)));
      vals.slice(0,30).forEach(v => panel.append(ddOption(k, v)));
    });
    return;
  }
  const vals = state.facets[key] || [];
  if (key === 'company' || key === 'topic') {
    const inp = el('input','dd-search'); inp.placeholder = 'Filter ' + key + '...';
    panel.append(inp);
    const list = el('div','dd-list');
    panel.append(list);
    const draw = (needle='') => {
      list.textContent = '';
      const n = needle.toLowerCase();
      vals.filter(v => !n || optLabel(v).toLowerCase().includes(n)).slice(0,300).forEach(v => list.append(ddOption(key,v)));
    };
    inp.oninput = () => draw(inp.value);
    draw('');
  } else {
    const list = el('div','dd-list');
    vals.forEach(v => list.append(ddOption(key,v)));
    panel.append(list);
  }
}
function ddOption(key, v) {
  const row = el('label','dd-opt');
  const cb = el('input'); cb.type='checkbox'; cb.checked = state.filters[key] && state.filters[key].has(v.value);
  cb.onchange = () => { toggleFilter(key, v.value); renderDdPanel(key); };
  row.append(cb, el('span','dd-opt-label', optLabel(v)), el('span','dd-opt-count', String(v.count)));
  return row;
}
function stageLabel(stages) {
  const s = (stages && stages[0]) || '';
  const map = { 'online-assessment': 'OA', 'phone-screen': 'Phone Screen', 'on-site': 'Onsite', 'onsite': 'Onsite' };
  if (!s) return '';
  if (/online/i.test(s)) return 'OA';
  if (/phone/i.test(s)) return 'Phone Screen';
  if (/onsite|on-site/i.test(s)) return 'Onsite';
  return s;
}
function stageFull(stages) {
  return (stages || []).map(s => {
    if (/online/i.test(s)) return 'Online Assessment';
    if (/phone/i.test(s)) return 'Phone Screen';
    if (/onsite|on-site/i.test(s)) return 'Onsite';
    return s;
  });
}

function renderList(append) {
  const host = $('#list');
  if (!append) host.textContent = '';
  if (!state.items.length && !append) {
    const tr = document.createElement('tr');
    const td = document.createElement('td'); td.colSpan = 5; td.className = 'nothing-cell';
    td.textContent = 'Nothing matches those filters.';
    tr.append(td); host.append(tr);
  }
  const from = append ? host.querySelectorAll('.prow').length : 0;
  state.items.slice(from).forEach((p, i) => host.append(resultRow(p, from + i)));

  const label = state.total.toLocaleString() + ' matching problem' + (state.total === 1 ? '' : 's');
  const count = $('#count');
  if (count) count.innerHTML = '<b>' + esc(label) + '</b>';
  const bt = $('#browseTotal'); if (bt) bt.textContent = state.total.toLocaleString();
  const catAll = $('#catAll'); if (catAll && state.facets) catAll.textContent = (state.facets.meta.total || 0).toLocaleString();
  const catSql = $('#catSql'); if (catSql && state.facets) {
    const f = (state.facets.format || []).find(x => x.value === 'tabular'); catSql.textContent = f ? f.count : '0';
  }
  const catAlgo = $('#catAlgo'); if (catAlgo && state.facets) {
    const tab = (state.facets.format || []).find(x => x.value === 'tabular'); const t = state.facets.meta.total || 0;
    catAlgo.textContent = Math.max(0, t - (tab ? tab.count : 0)).toLocaleString();
  }

  const more = $('#more');
  more.textContent = '';
  if (state.items.length < state.total) {
    const b = el('button', 'btn load-more-btn', 'Load ' +
      Math.min(state.limit, state.total - state.items.length) + ' more');
    b.onclick = loadMore;
    more.append(b, el('div', 'hint', state.items.length + ' of ' + state.total.toLocaleString() + ' shown'));
  } else if (state.total > 0) {
    more.append(el('div', 'hint', 'All ' + state.total.toLocaleString() + ' shown.'));
  }
  renderSuggested();
  renderCompanyStrip();
  syncFilterButtons();
}

async function reload() {
  state.offset = 0;
  renderChips(); pushUrl();
  const data = await api('api/problems?' + queryString({ limit: state.limit, offset: 0 }));
  state.total = data.total; state.items = data.items;
  renderList(false);
  const rl = $('#results'); if (rl) rl.scrollTop = 0;
  renderPosition();
}

async function loadMore() {
  state.offset += state.limit;
  const data = await api('api/problems?' + queryString({ limit: state.limit, offset: state.offset }));
  state.items = state.items.concat(data.items);
  state.total = data.total;
  renderList(true);
}

/* --------------------------------------------------------------- the drawer */
function openDrawer() {
  const q = $('#q'); if (q) { q.focus(); q.scrollIntoView({block:'center', behavior:'smooth'}); }
}
function closeDrawer() { /* no-op: browse is the main page now */ }
const drawerOpen = () => false;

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
  'starter code': 'no starter code — the Python signature is generated from the example types',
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

/* one line above the title: where this problem sits in the DSA path */
function pathBar(p) {
  const bar = el('div', 'pathbar');
  const where = el('button', 'pb-where');
  where.append(el('span', 'pb-stage', 'Stage ' + p.number + ' · ' + p.title),
               el('span', 'pb-pos', p.inPlan ? (p.index + 1) + ' of ' + p.planSize : 'more practice'));
  where.title = 'Open the path';
  where.onclick = () => Path.show();
  bar.append(where);
  const nav = el('span', 'pb-nav');
  if (p.prev) { const b = el('a', 'pb-btn', '‹ Prev'); b.href = problemHref(p.prev.id); b.target='_blank'; b.rel='noopener'; b.title = p.prev.title; b.onclick = (e) => { if (e.altKey) { e.preventDefault(); openProblem(p.prev.id); } }; nav.append(b); }
  if (p.next) { const b = el('a', 'pb-btn next', 'Next ›'); b.href = problemHref(p.next.id); b.target='_blank'; b.rel='noopener'; b.title = p.next.title; b.onclick = (e) => { if (e.altKey) { e.preventDefault(); openProblem(p.next.id); } }; nav.append(b); }
  bar.append(nav);
  return bar;
}

/* what the source lacks, and what its author said about it: useful, but not
   before the statement */
function sourceNotes(d) {
  const gaps = (d.gaps || []).filter(g => GAP_TEXT[g]);
  if (!gaps.length && !d.sourceNote) return null;
  const box = el('details', 'srcnotes');
  box.append(el('summary', null, 'About the source' + (gaps.length ? ' · ' + gaps.length + ' gap' + (gaps.length > 1 ? 's' : '') : '')));
  if (gaps.length) {
    const n = el('p');
    n.innerHTML = '<b>Not in the source:</b> ' + gaps.map(g => esc(GAP_TEXT[g])).join(' · ') +
      ((d.generatedCases || []).length && gaps.indexOf('only one example') >= 0
        ? ' — the ' + d.generatedCases.length + ' generated cases in Test cases make up for it.' : '.');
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
      const t = el('p'); t.append(el('b', null, 'On the roadmap: '), document.createTextNode(where.title + ' — this problem teaches ' + where.teaches + '.'));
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

function renderProblem() {
  const d = state.current;
  const host = $('#problem');
  host.textContent = '';

  /* --- sticky head: where it sits, what it is, where you are with it --- */
  const head = el('div', 'problem-head');
  if (d.path) head.append(pathBar(d.path));
  const h1 = el('h1', null, cleanTitle(d.title) || d.id);
  h1.title = d.id;
  head.append(h1);
  const meta = el('div', 'meta-row');
  if (d.difficulty) meta.append(el('span', 'tag ' + d.difficulty, d.difficulty));
  if (d.company) meta.append(el('span', 'tag company', d.company));
  (d.problemTypes || []).slice(0, 1).forEach(s => meta.append(el('span', 'tag stage', s)));
  if (d.practiceFormat === 'tabular') meta.append(el('span', 'tag plain', 'SQL / tabular'));
  if (d.khatt) {
    const k = el('span', 'tag khatt', 'KHATT W' + String(d.khatt.week).padStart(2, '0') + ' · ' + d.khatt.day);
    k.title = 'Scheduled in the KHATT plan: ' + (d.khatt.label || '');
    meta.append(k);
  }
  if (d.priority) meta.append(Object.assign(el('span', 'tag prio ' + prioClass(d.priority), 'priority ' + d.priority),
    { title: 'Why: ' + (d.priorityWhy || []).join(' · ') }));
  if (d.seenCount > 1) meta.append(el('span', 'tag faint', 'seen ' + d.seenCount + '×'));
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
        a.title = 'Study ' + t.title + ' — ' + t.count + ' problems here';
        a.onclick = () => Study.open(t.slug);
        row.append(a);
      });
    };
    if ((d.progress || {}).status === 'solved') paintTopics();
    else {
      const reveal = el('button', 'linkbtn reveal', 'Show topics (names the pattern)');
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
  const bm = el('button', 'statusbtn mark', pr.bookmarked ? '★ Bookmarked' : '☆ Bookmark');
  bm.setAttribute('aria-pressed', pr.bookmarked ? 'true' : 'false');
  bm.onclick = () => setProgress({ bookmarked: !pr.bookmarked });
  bar.append(bm, el('span', 'idchip', d.id));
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
  const ph = el('h2', 'section', 'Problem');
  body.append(ph);
  const st = el('div', 'prose');
  const original = d.problemStatement || '<p class="hint">No statement recorded.</p>';
  if (fx.statement) {
    /* the repair reads first; the source is one click away, never replaced */
    let showing = 'fixed';
    const tog = el('button', 'linkbtn fixtoggle', 'show the original wording');
    const badge = el('span', 'fixbadge', 'clarified ·');
    badge.title = 'Rewritten for clarity from the source and its screenshots. The original is kept.';
    const paint = () => {
      st.innerHTML = showing === 'fixed' ? fx.statement : original;
      tog.textContent = showing === 'fixed' ? 'show the original wording' : 'show the clarified wording';
      badge.hidden = showing !== 'fixed';
    };
    tog.onclick = () => { showing = showing === 'fixed' ? 'orig' : 'fixed'; paint(); };
    ph.append(badge, tog);
    paint();
  } else {
    st.innerHTML = original;
  }
  body.append(st);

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
      box.append(table, el('div', 'desc', 'row order: ' + (rc.rowOrder || 'exact') +
        (rc.numericTolerance ? ' · tolerance ' + rc.numericTolerance : '')));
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



  body.append(planPane(d));
  if ((fx.hints || []).length || fx.why || (d.path && d.path.teaches)) body.append(stuckLadder(fx, d.path));
  const notesBox = sourceNotes(d);
  if (notesBox) body.append(notesBox);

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
      fig.append(img, el('figcaption', null, 'click to enlarge'));
      shots.append(fig);
    });
    body.append(shots);
    if (d.sourceImageNote) body.append(el('div', 'hint shotnote', d.sourceImageNote));
  }

  if (d.acknowledgementNote) body.append(el('div', 'hint thanks', d.acknowledgementNote));

  body.append(el('h2', 'section', 'Test cases'));
  const casesHost = el('div'); casesHost.id = 'casesHost';
  body.append(casesHost);

  body.append(el('h2', 'section', 'Reference solution'));
  const solHost = el('div'); solHost.id = 'solutionHost';
  body.append(solHost);

  body.append(el('h2', 'section', 'Sightings'));
  const dates = el('div', 'dates');
  (d.lastSeen || []).forEach((x, i) => dates.append(el('span', 'date' + (i ? '' : ' first'), x)));
  if (!(d.lastSeen || []).length) dates.append(el('span', 'hint', 'no dates recorded'));
  body.append(dates);
  if (d.seenCount) body.append(el('div', 'hint', 'reported ' + d.seenCount + ' times'));

  body.append(el('h2', 'section', 'Notes'));
  const notes = el('textarea'); notes.id = 'notes';
  notes.placeholder = 'What pattern is this? What did you miss? Kept in progress.db.';
  notes.value = pr.notes || '';
  const saved = el('span', 'saved', '');
  notes.oninput = () => {
    if (state.current && state.current.progress) state.current.progress.notes = notes.value;
    scheduleNotes(notes.value);
  };
  body.append(notes, el('span', 'saved', 'saved as you type, in progress.db'));

  body.append(postMortem(d));

  host.append(body);
  host.scrollTop = 0;
  renderCases();
  renderSolution();
}

/* ---------------------------------------------------- plan and post-mortem */
/* What an interviewer actually grades is said out loud before the code: the
   approach, the invariant you will keep, the cost, and the edge cases you
   will test. Writing them down first is the habit; the pane is the nudge. */
const PLAN_FIELDS = [
  ['approach', 'Approach', 'In one or two sentences, what will the code do and why does that answer the question?'],
  ['invariant', 'Invariant', 'What stays true at every step of the loop or recursion? (the thing a proof would use)'],
  ['complexity', 'Complexity', 'Time and space, with the term that dominates and why.'],
  ['edges', 'Edge cases', 'Three inputs that would break a careless version: empty, one element, all equal, max size…'],
];

const MISTAKE_KINDS = [
  ['', 'what went wrong?'], ['none', 'nothing — clean solve'],
  ['misread', 'misread the statement'], ['wrong-tool', 'picked the wrong tool'],
  ['wrong-state', 'wrong state or invariant'], ['off-by-one', 'off by one'],
  ['edge-case', 'missed an edge case'], ['complexity', 'too slow'], ['bug', 'plain bug'],
];

function planPane(d) {
  const pr = d.progress || {};
  const plan = pr.plan || {};
  const filled = PLAN_FIELDS.filter(([k]) => (plan[k] || '').trim()).length;
  const box = el('details', 'disclosure plan');
  let want = null;
  try { want = localStorage.getItem('fp:planOpen'); } catch (e) { /* private mode */ }
  box.open = want === '1';
  box.addEventListener('toggle', () => { try { localStorage.setItem('fp:planOpen', box.open ? '1' : '0'); } catch (e) { /* private mode */ } });
  const sum = el('summary');
  sum.append(el('span', 'stamp' + (filled === PLAN_FIELDS.length ? '' : ' pending'),
                filled + '/' + PLAN_FIELDS.length),
             el('span', null, 'Plan before you code'),
             el('span', 'hint', 'approach, invariant, cost, edge cases — the part the interviewer grades'));
  box.append(sum);
  const inner = el('div', 'inner plan-grid');
  PLAN_FIELDS.forEach(([k, label, ph]) => {
    const f = el('label', 'plan-field');
    f.append(el('span', 'plan-label', label));
    const ta = el('textarea', 'plan-input');
    ta.placeholder = ph; ta.value = plan[k] || ''; ta.rows = 2;
    ta.oninput = () => {
      d.progress.plan = Object.assign({}, d.progress.plan || {}, { [k]: ta.value });
      saver.queue('plan:' + d.id, d.id, { plan: d.progress.plan });
      const n = PLAN_FIELDS.filter(([kk]) => ((d.progress.plan || {})[kk] || '').trim()).length;
      const st = sum.querySelector('.stamp');
      st.textContent = n + '/' + PLAN_FIELDS.length;
      st.className = 'stamp' + (n === PLAN_FIELDS.length ? '' : ' pending');
    };
    f.append(ta);
    inner.append(f);
  });
  box.append(inner);
  return box;
}

function postMortem(d) {
  const pr = d.progress || {};
  const pm = pr.postmortem || {};
  const box = el('section', 'postmortem');
  box.append(el('h2', 'section', 'Post-mortem'));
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
  const mi = el('input', 'plan-input'); mi.type = 'number'; mi.min = 0; mi.placeholder = '…';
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
  /* Whatever is in the editor has to be read BEFORE the old one is thrown
     away with the rest of the workbench - see row 2 for why it matters. */
  if (state.editor && state.editorKey) state.buffers[state.editorKey] = state.editor.getValue();
  host.className = 'workbench';
  host.textContent = '';
  state.editor = null;

  const spec = d.languages.find(l => l.id === state.lang) || d.languages[0];
  if (!spec) { host.append(el('div', 'hint', 'No editor for this problem.')); return; }

  /* --- row 1: language + editor tools, always visible --- */
  const top = el('div', 'wb-top');
  const tabs = el('div', 'langtabs');
  d.languages.forEach(l => {
    const b = el('button', 'langtab' + (l.runnable ? '' : ' readonly'),
                 l.label + (l.runnable ? '' : ' · read-only'));
    b.setAttribute('aria-pressed', l.id === spec.id ? 'true' : 'false');
    b.title = l.note || '';
    b.onclick = () => {
      state.lang = l.id;
      if (l.runnable) { try { localStorage.setItem('fp:lang', l.id); } catch (e) {} }
      renderWorkbench();
    };
    tabs.append(b);
  });
  top.append(tabs);

  const tools = el('div', 'toolgroup');
  const vimBtn = el('button', 'tool', 'Vim');
  vimBtn.setAttribute('aria-pressed', state.vim ? 'true' : 'false');
  vimBtn.title = 'Vim keybindings \u2014 Ctrl-Alt-V\n\n' +
    'gcc / gc{motion} / visual gc   toggle comment\n' +
    'ysiw" yss) visual S]   add surround \u00b7 ds( remove \u00b7 cs\'" change\n' +
    ']d [d   next / previous error \u00b7 Y   yank to end of line\n' +
    'y d c x use the system clipboard; p pastes what you copied anywhere\n' +
    'Ctrl+C copies a visual selection \u00b7 Ctrl+Shift+V pastes in normal mode\n' +
    'Ctrl+F find \u00b7 Ctrl+H find & replace \u00b7 :%s/a/b/g \u00b7 / ? n N * #';
  const mode = el('span', 'vimmode', '');
  vimBtn.onclick = () => {
    state.vim = !state.vim; remember('vim', state.vim ? '1' : '0');
    vimBtn.setAttribute('aria-pressed', state.vim ? 'true' : 'false');
    if (state.editor) { state.editor.setVim(state.vim); state.editor.focus(); }
    if (!state.vim) mode.textContent = '';
  };
  const relBtn = el('button', 'tool', 'Rel №');
  relBtn.setAttribute('aria-pressed', state.relno ? 'true' : 'false');
  relBtn.title = 'Relative line numbers — Ctrl-Alt-R';
  relBtn.onclick = () => {
    state.relno = !state.relno; remember('relno', state.relno ? '1' : '0');
    relBtn.setAttribute('aria-pressed', state.relno ? 'true' : 'false');
    if (state.editor) { state.editor.setRelative(state.relno); state.editor.focus(); }
  };
  const fs = el('span', 'fontsize');
  const fsVal = el('b', null, String(state.fontSize));
  const bump = (d2) => {
    state.fontSize = Math.max(10, Math.min(24, state.fontSize + d2));
    remember('fs', String(state.fontSize));
    fsVal.textContent = String(state.fontSize);
    if (state.editor) state.editor.setFontSize(state.fontSize);
  };
  const minus = el('button', 'tool icon', 'A−'); minus.onclick = () => bump(-1); minus.title = 'Smaller';
  const plus = el('button', 'tool icon', 'A+'); plus.onclick = () => bump(1); plus.title = 'Bigger';
  fs.append(minus, fsVal, plus);
  tools.append(vimBtn, relBtn, fs);
  top.append(tools, mode, el('span', 'spacer'));

  const resetBtn = el('button', 'tool', 'Reset');
  resetBtn.title = 'Back to the starter code';
  resetBtn.onclick = () => { if (state.editor) { state.editor.setValue(spec.starter || ''); state.editor.focus(); } };
  const copyBtn = el('button', 'tool', 'Copy');
  copyBtn.onclick = () => {
    navigator.clipboard.writeText(state.editor ? state.editor.getValue() : '');
    copyBtn.textContent = 'Copied'; setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1200);
  };
  const more = el('div', 'toolgroup');

  /* The note is the same sentence on every Python problem, so it does not get
     to keep a strip of the editor for itself: it hides behind an ⓘ, and stays
     hidden until you ask for it. A note that explains why Run is disabled is a
     different animal - that one is a warning and stays on screen. */
  let noteRow = null;
  if (spec.note) {
    noteRow = el('div', 'wb-note' + (spec.runnable ? '' : ' warn'));
    noteRow.textContent = spec.note;
    if (spec.runnable) {
      noteRow.hidden = localStorage.getItem('fp:wbnote') !== '1';
      const info = el('button', 'tool icon', 'ⓘ');
      info.title = spec.note;
      const paintInfo = () => info.setAttribute('aria-pressed', noteRow.hidden ? 'false' : 'true');
      info.onclick = () => {
        noteRow.hidden = !noteRow.hidden;
        remember('wbnote', noteRow.hidden ? '0' : '1');
        paintInfo();
        if (state.editor) state.editor.refresh();
      };
      paintInfo();
      more.append(info);
    }
  }

  more.append(resetBtn, copyBtn);
  top.append(more);
  host.append(top);
  if (noteRow) host.append(noteRow);

  /* --- row 2: the editor itself, filling the space --- */
  const edWrap = el('div', 'wb-editor');
  const ta = el('textarea');
  const saved = (d.progress && d.progress.submissions && d.progress.submissions[spec.id]) || null;

  /* What was last in the editor for THIS problem and THIS language outranks
     what the server last stored. Saving is debounced, so the server copy is
     routinely a few hundred milliseconds behind what you typed, and anything
     that rebuilds the workbench in that window would otherwise hand you back
     the older text. Keyed by problem+language, so the Java tab still gets the
     Java code - and switching to it and back still gets your Python edits,
     which the stored copy alone would not have. Cleared when you open another
     problem, by which point the server has flushed and is authoritative. */
  const key = d.id + ':' + spec.id;
  const live = state.buffers[key];
  state.editorKey = key;

  /* Three sources, in order of how recent they can be: the buffer this tab is
     holding, a draft this browser wrote, the copy the server has. */
  const draft = draftRead(d.id, spec.id);
  const restored = live == null && draftIsNewer(draft, saved);
  ta.value = live != null ? live
           : restored ? draft.code
           : ((saved && saved.code) || spec.starter || '');
  edWrap.append(ta);
  host.append(edWrap);

  if (restored) host.append(draftNotice(d, spec, draft, saved));

  /* --- row 3: actions, pinned above the output --- */
  const run = el('div', 'wb-run');
  const runBtn = el('button', 'btn primary', '▶  Run tests');
  runBtn.title = 'Ctrl-Enter';
  runBtn.disabled = !spec.runnable;
  runBtn.onclick = () => runCode('all');
  /* Submit: everything Run does, plus large hidden inputs with a time limit -
     the O(n^2) answer that passes small examples fails here, as in an OA. */
  const submitBtn = el('button', 'btn submit', 'Submit');
  submitBtn.title = 'All tests plus large hidden inputs with a time limit — Ctrl-Shift-S';
  submitBtn.disabled = !spec.runnable || d.practiceFormat === 'tabular';
  submitBtn.onclick = () => runCode('submit');
  /* The one that just runs it. Without this, seeing a print means inventing an
     expression for Scratch, which is a strange thing to have to do to read a
     loop you are debugging. */
  const scriptBtn = el('button', 'btn', '▶  Run code');
  const COMPILED = ['cpp', 'java', 'rust', 'go'];
  const canScript = spec.runnable && (spec.mode === 'python' || COMPILED.includes(spec.mode));
  scriptBtn.disabled = !canScript;
  scriptBtn.title = !canScript ? 'Not available for this language'
    : COMPILED.includes(spec.mode) ? 'Compile and run your own main() and show what it prints — Alt-Enter'
    : 'Run your code as a program and show everything it prints — Alt-Enter';
  scriptBtn.onclick = () => runPlain();
  const mineBtn = el('button', 'btn', 'My cases');
  mineBtn.id = 'myCasesBtn';
  if (spec.runnable) mineBtn.dataset.runnable = '1';
  mineBtn.onclick = () => runCode('custom');
  const fuzzBtn = el('button', 'btn', 'Random');
  const canFuzz = spec.runnable && (spec.mode === 'python' || COMPILED.includes(spec.mode)) &&
                  d.solution && d.solution.verified && d.practiceFormat !== 'tabular';
  fuzzBtn.disabled = !canFuzz;
  fuzzBtn.title = canFuzz ? 'Generated inputs, your code against the verified reference'
                          : 'Needs a verified reference solution';
  fuzzBtn.onclick = () => runFuzz();
  const solBtn = el('button', 'btn ghost', 'Solution');
  solBtn.title = d.solution ? 'Show the reference solution'
                            : 'No reference solution is stored for this problem';
  solBtn.onclick = () => showSolution();
  const scratchBtn = el('button', 'btn ghost', 'Scratch');
  scratchBtn.title = 'Evaluate an expression against your code — Shift-Ctrl-Enter';
  scratchBtn.onclick = () => toggleScratch();
  const verdict = el('span', 'verdict'); verdict.id = 'verdict';
  if (saved && saved.total != null) {
    verdict.innerHTML = '<span class="muted">last run</span> ' + (saved.passed === saved.total
      ? '<span class="ok">' + saved.passed + '/' + saved.total + '</span>'
      : '<span class="no">' + saved.passed + '/' + saved.total + '</span>');
  }
  if (state.mock && state.mock.active) { solBtn.disabled = true; solBtn.title = 'Hidden during a mock OA'; }
  const shareBtn = el('button', 'btn ghost', 'Share');
  shareBtn.title = 'An image of the problem and your code, to send to friends';
  shareBtn.onclick = () => Share.open();
  run.append(runBtn, submitBtn, scriptBtn, mineBtn, fuzzBtn, solBtn, scratchBtn, shareBtn, verdict);
  host.append(run);
  paintMyCases();

  /* --- row 4: scratch + output --- */
  const scratch = el('div'); scratch.id = 'scratchBox'; scratch.hidden = true;
  const sin = el('textarea'); sin.id = 'scratchIn'; sin.spellcheck = false;
  sin.placeholder = (d.functionName || 'solve') + '(' +
    ((d.cases && d.cases[0] ? d.cases[0].inputs : []) || []).map(i => i.rawValue).join(', ') + ')';
  sin.onkeydown = (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runScratch(); }
  };
  const sbar = el('div', 'rowbtns');
  const sgo = el('button', 'btn', 'Evaluate');
  sgo.onclick = () => runScratch();
  sbar.append(sgo, el('span', 'hint', 'runs your editor code first, then this'));
  scratch.append(sin, sbar);

  const hsplit = el('div'); hsplit.id = 'hsplit';
  hsplit.title = 'Drag to resize the output — double-click to reset';
  const out = el('div', 'wb-out'); out.id = 'wbOut';
  const runOut = el('div'); runOut.id = 'runOut';
  out.append(scratch, runOut);      // scratch stays put; only #runOut is cleared
  host.append(hsplit, out);
  wireOutputSplitter(hsplit, out);
  showOutput(false);                // nothing to read yet, so no room taken

  state.editor = window.PyEditor.create(ta, {
    lang: COMPILED.includes(spec.mode) ? spec.mode : 'python',
    /* C++: the compiler reads what you type (after a short pause) and its
       errors and warnings are underlined where they are, before you run. */
    lint: (COMPILED.includes(spec.mode) || spec.mode === 'python') && spec.runnable ? (code) => api('/api/check', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ problemId: d.id, code: code, language: spec.mode }),
    }).then((r) => r.diagnostics || []) : null,
    /* completion, hover, signatures, definitions and quick fixes from the
       language's server: rust-analyzer, gopls, jdtls, pyright */
    ide: ['rust', 'go', 'java', 'python'].includes(spec.mode) && spec.runnable ? (what, payload) => api('/api/ide/' + spec.mode + '/' + what, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }) : null,
    vim: state.vim, relative: state.relno, fontSize: state.fontSize,
    onRun: () => runCode('all'), onSubmit: () => runCode('submit'), onScratch: () => { toggleScratch(true); runScratch(); },
    onRunPlain: () => runPlain(),
    onChange: () => scheduleSave(),
    onModeChange: (m) => { if (state.vim) mode.textContent = '-- ' + m + ' --'; },
  });
  if (!spec.runnable) state.editor.setReadOnly(true);
  setTimeout(() => state.editor && state.editor.refresh(), 0);
}

/* A draft beat the server's copy. Say so plainly, and offer the other one -
   never quietly show something different from what was stored. */
function draftNotice(d, spec, draft, saved) {
  const row = el('div', 'wb-note warn');
  const when = new Date(draft.at).toLocaleString();
  row.append(el('span', null,
    'Restored what you had in this browser at ' + when + '. ' +
    (saved && saved.code
      ? 'The server\u2019s copy is older (' + (saved.ranAt || 'unknown time') + ').'
      : 'The server had nothing stored for this problem.')));
  const keep = el('button', 'tool', 'Use the stored copy');
  keep.title = 'Discard the local draft and load what the server has';
  keep.onclick = () => {
    draftDrop(d.id, spec.id);
    delete state.buffers[d.id + ':' + spec.id];
    if (state.editor) state.editor.setValue((saved && saved.code) || spec.starter || '');
    scheduleSave();
    row.remove();
    if (state.editor) state.editor.refresh();
  };
  row.append(keep);
  return row;
}

/* The reference solution, shown where you are working rather than buried at
   the bottom of the problem pane - and honest when there is not one. */
function showSolution() {
  const d = state.current;
  const box = outputPanel('Reference solution');
  const sol = d.solution;

  if (!sol) {
    const card = el('div', 'case info');
    const head = el('div', 'case-head');
    head.append(el('span', 'badge', 'NONE'),
                el('span', 'name', 'no reference solution for this problem'));
    card.append(head);
    const p = el('pre');
    const stats = (state.env && state.env.solutions) || state.solutionStats || null;
    p.textContent =
      'The bank ships no solutions. Every one here was written for this repo and kept only\n' +
      'if it passes that problem\u2019s visible examples' +
      (stats ? ', and ' + stats.verified.toLocaleString() + ' of 3,533 problems have one\n' +
               '(the most repeated and the most recent were done first).'
             : '.') +
      '\n\nTick \u201chas a reference solution\u201d in the Problems drawer to list the ones that do.';
    card.append(p);
    const bar = el('div', 'rowbtns');
    const find = el('button', 'btn', 'Show me problems that have one');
    find.onclick = () => { state.hasSolution = true; renderFilters(); reload(); openDrawer(); };
    bar.append(find);
    card.append(bar);
    box.append(card);
    return;
  }

  const card = el('div', 'case ' + (sol.verified ? 'pass' : 'info'));
  const head = el('div', 'case-head');
  head.append(el('span', 'badge', sol.verified ? 'VERIFIED' : 'UNVERIFIED'),
              el('span', 'name', sol.verified
                ? 'passes every visible example (' + (sol.cases || '') + ')'
                : 'stored, but not confirmed against the examples'));
  card.append(head);
  const spec0 = d.languages.find(l => l.id === state.lang) || {};
  let showCpp = spec0.mode === 'cpp' && !!sol.cpp;
  const pre = el('pre');
  const paintCode = () => { pre.textContent = showCpp ? sol.cpp : sol.code; };
  paintCode();
  if (sol.cpp) {
    const tabs = el('div', 'soltabs');
    [['Python', false], ['C++', true]].forEach(([label, v]) => {
      const b = el('button', 'langtab', label);
      b.setAttribute('aria-pressed', String(showCpp === v));
      b.onclick = () => { showCpp = v; paintCode();
        tabs.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); };
      tabs.append(b);
    });
    card.append(tabs);
  } else if (spec0.mode === 'cpp') {
    card.append(el('div', 'hint', 'No C++ reference for this one yet; here is the Python reference.'));
  }
  card.append(pre);
  const bar = el('div', 'rowbtns');
  const load = el('button', 'btn', 'Load into the editor');
  load.onclick = () => {
    if (!state.editor) return;
    if ((spec0.mode === 'cpp') !== showCpp) {
      load.textContent = 'Switch the editor to ' + (showCpp ? 'C++' : 'Python') + ' first'; return;
    }
    state.editor.setValue(showCpp ? sol.cpp : sol.code);
    state.editor.focus();
    scheduleSave();
  };
  const copy = el('button', 'btn ghost', 'Copy');
  copy.onclick = () => {
    navigator.clipboard.writeText(showCpp ? sol.cpp : sol.code);
    copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1200);
  };
  bar.append(load, copy, el('span', 'hint', sol.checkedAt ? 'checked ' + sol.checkedAt : ''));
  card.append(bar);
  box.append(card);

  /* reading a good solution next to your own, with a question in mind, is
     how the code gets better; reading it alone is how it gets copied */
  const mine = state.editor ? state.editor.getValue() : '';
  if (mine.trim()) {
    const cmp = el('div', 'case info compare');
    const ch = el('div', 'case-head');
    ch.append(el('span', 'badge', 'COMPARE'), el('span', 'name', 'yours, next to the reference'));
    cmp.append(ch);
    const qs = el('ul', 'compare-qs');
    ['Which case does it handle that yours does not — or the other way round?',
     'What is named or structured better, and what would you keep from yours?',
     'What did you do that it did not need? That is usually where the time went.',
     'Same complexity? If not, which line makes the difference?'].forEach(q => qs.append(el('li', null, q)));
    const grid = el('div', 'compare-grid');
    const a = el('div'); a.append(el('div', 'hint', 'yours'), Object.assign(el('pre'), { textContent: mine }));
    const b = el('div'); b.append(el('div', 'hint', 'reference'), Object.assign(el('pre'), { textContent: sol.code }));
    grid.append(a, b);
    cmp.append(qs, grid);
    box.append(cmp);
  }
}

/* Drag the boundary between the editor and its output; double-click resets. */
function wireOutputSplitter(handle, out) {
  let on = false, startY = 0, startH = 0;
  handle.onmousedown = (e) => {
    on = true; startY = e.clientY; startH = out.getBoundingClientRect().height;
    e.preventDefault();
    handle.classList.add('dragging'); document.body.classList.add('dragging-v');
  };
  handle.ondblclick = () => {
    out.style.height = '';
    remember('outh', '');
    if (state.editor) state.editor.refresh();
  };
  window.addEventListener('mousemove', (e) => {
    if (!on) return;
    const pane = document.getElementById('editorPane').getBoundingClientRect();
    const h = Math.min(pane.height - 170, Math.max(56, startH - (e.clientY - startY)));
    out.style.height = h + 'px';
    remember('outh', String(Math.round(h)));
    if (state.editor) state.editor.refresh();
  });
  window.addEventListener('mouseup', () => {
    if (!on) return;
    on = false;
    handle.classList.remove('dragging'); document.body.classList.remove('dragging-v');
    if (state.editor) state.editor.refresh();
  });
  const saved = parseInt(localStorage.getItem('fp:outh') || '0', 10);
  if (saved > 56) out.style.height = saved + 'px';
}

function toggleScratch(forceOpen) {
  const box = $('#scratchBox');
  if (!box) return;
  box.hidden = forceOpen ? false : !box.hidden;
  if (!box.hidden) { showOutput(true); $('#scratchIn').focus(); }
  else if (!$('#runOut').children.length) showOutput(false);
}

/* The output takes a third of the pane, so it does not get to take it while it
   is empty - and it was: #wbOut always holds the scratch pad, so the `:empty`
   rule that was meant to collapse it never once matched, and a third of the
   editor was reserved for nothing from the moment a problem opened. */
function showOutput(on) {
  const out = $('#wbOut'), split = $('#hsplit');
  if (!out) return;
  out.hidden = !on;
  if (split) split.hidden = !on;
  if (state.editor) state.editor.refresh();
}

/* ONE output container for every mode - runs, Random, Scratch, Solution.
   It is #runOut, a child of #wbOut, so clearing it never destroys the scratch
   pad that sits beside it. (Two containers is how the Solution card ended up
   rendering somewhere the results were not.) */
function outputPanel(title) {
  const out = $('#runOut');
  if (!out) return $('#wbOut');
  out.textContent = '';
  showOutput(true);
  const head = el('div', 'outhead');
  if (title) head.append(el('h3', null, title));
  head.append(el('span', 'spacer'));
  const hide = el('button', 'tool icon', '✕');
  hide.title = 'Hide the output and give the room back to the editor';
  hide.onclick = () => {
    out.textContent = '';
    if ($('#scratchBox').hidden) showOutput(false);
  };
  head.append(hide);
  out.append(head);
  return out;
}

/* how the page looks: theme (system / light / dark) and focus mode, both remembered */
const Look = {
  focus: false,
  wire() {
    this.focus = document.documentElement.classList.contains('focus');
    $('#focusBtn').setAttribute('aria-pressed', this.focus ? 'true' : 'false');
    $('#focusBtn').onclick = () => this.setFocus(!this.focus);
    $('#themeBtn').onclick = () => this.cycleTheme();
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

async function openProblem(id) {
  if (state.pathOpen) Path.close();
  if (state.todayOpen) Today.close();
  await saver.flush();               // never carry pending edits onto the next problem
  state.buffers = {};                // ...and never carry the buffers either
  const d = await api('api/problems/' + encodeURIComponent(id));
  state.current = d;
  state.caseForm = null; state.bulkText = null;   // forms belong to one problem
  state.lang = pickLang(d.languages);
  document.querySelectorAll('.prow').forEach(c =>
    c.classList.toggle('active', c.dataset.id === id));
  showWorkspace();
  paintProblem();
  pushUrl();
  Timer.onProblemOpened();
}

function showWorkspace() {
  const bv = $('#browseView'); if (bv) bv.hidden = true;
  const ws = $('#workspace'); if (ws) ws.hidden = false;
  document.body.classList.add('problem-open');
}
function showBrowse() {
  const bv = $('#browseView'); if (bv) bv.hidden = false;
  const ws = $('#workspace'); if (ws) ws.hidden = true;
  document.body.classList.remove('problem-open');
  // keep list visible; don't nuke current unless explicitly asked
}

function paintProblem() {
  if (state.mock && state.mock.active) setTimeout(() => Mock.paintBar(), 0);
  const d = state.current;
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
  $('#nextBtn').disabled = at < 0 || at >= ids.length - 1;
}

async function step(delta) {
  const ids = state.items.map(i => i.id);
  const at = state.current ? ids.indexOf(state.current.id) : -1;
  if (at < 0) return;
  const next = at + delta;
  if (next < 0) return;
  if (next >= ids.length && state.items.length < state.total) {
    await loadMore();
    return step(delta);
  }
  if (next >= ids.length) return;
  await openProblem(ids[next]);
}

async function runFuzz() {
  const d = state.current;
  const results = outputPanel('');
  const verdict = $('#verdict');
  verdict.textContent = 'generating inputs…';
  let out;
  try {
    out = await api('/api/fuzz', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ problemId: d.id, code: state.editor.getValue(), language: state.lang }),
    });
  } catch (e) {
    verdict.innerHTML = '<span class="no">could not run</span>';
    results.append(Object.assign(el('div', 'case fail'), { textContent: e.message }));
    return;
  }

  noteSandbox(out);
  if (sandboxFailure(out, results)) return;

  if (out.error) {
    verdict.innerHTML = '<span class="no">did not run</span>';
    const box = el('div', 'case fail');
    const pre = el('pre'); pre.textContent = out.error; box.append(pre);
    results.append(box);
    return;
  }

  if (!out.failed) {
    verdict.innerHTML = '<span class="ok">agreed on ' + out.checked + ' random inputs</span>';
    const box = el('div', 'case pass');
    box.append(el('div', 'case-head', '✓ no disagreement found'));
    box.append(el('div', 'hint',
      'Your code matched the reference on ' + out.checked + ' generated inputs' +
      (out.skipped ? ' (' + out.skipped + ' more were rejected by the reference and skipped)' : '') +
      '. Evidence, not proof — the generator is random, not adversarial.'));
    box.append(el('div', 'hint', out.caveat));
    results.append(box);
    return;
  }

  verdict.innerHTML = '<span class="no">counterexample found</span>';
  const box = el('div', 'case fail');
  box.append(el('div', 'case-head', out.crash ? '✗ your code raised' : '✗ disagreement'));
  const pre = el('pre');
  pre.innerHTML = '<span class="lbl">input    </span>' + esc(out.input) +
    (out.crash ? '\n<span class="lbl">error    </span><span class="got">' + esc(out.got) + '</span>'
               : '\n<span class="lbl">expected </span><span class="exp">' + esc(out.expected) +
                 '</span>\n<span class="lbl">you      </span><span class="got">' + esc(out.got) + '</span>');
  box.append(pre);
  const bar = el('div', 'rowbtns');
  const keep = el('button', 'btn ghost', '＋ Keep this as a test case');
  keep.onclick = async () => {
    const inputs = (out.inputValues || []).map((v, i) => ({
      name: (out.inputNames || [])[i], type: (out.inputTypes || [])[i], rawValue: v }));
    await api('/api/cases/' + encodeURIComponent(d.id), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add', inputs: inputs,
                             expected: out.crash ? '' : out.expected,
                             note: 'found by Random' }),
    });
    const fresh = await api('/api/problems/' + encodeURIComponent(d.id));
    state.current.customCases = fresh.customCases;
    keep.textContent = 'kept'; keep.disabled = true;
    renderCases();
  };
  bar.append(keep, el('span', 'spacer'), el('span', 'hint', 'checked ' + out.checked +
    (out.skipped ? ', skipped ' + out.skipped : '')));
  box.append(bar);
  results.append(box);
}

/* Just run it: no cases, no expression to invent - the print-debugging button.
   Everything the program printed comes back in order, and a traceback points
   at the reader's own line numbers because the harness drops its own frame. */
async function runPlain() {
  const d = state.current;
  const spec = d.languages.find(l => l.id === state.lang);
  if (!spec || !spec.runnable || !['python', 'cpp', 'java', 'rust', 'go'].includes(spec.mode)) return;
  const results = outputPanel('');
  const verdict = $('#verdict');
  verdict.textContent = spec.mode !== 'python' ? 'compiling…' : 'running…';
  let out;
  try {
    out = await api('api/script', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ problemId: d.id, code: state.editor.getValue(), language: spec.mode }),
    });
  } catch (e) {
    verdict.innerHTML = '<span class="no">could not run</span>';
    results.append(Object.assign(el('div', 'case fail'), { textContent: e.message }));
    return;
  }

  noteSandbox(out);
  if (sandboxFailure(out, results)) return;

  const bad = !!(out.error || out.timeout);
  const box = el('div', 'case ' + (bad ? 'fail' : 'info'));
  box.append(el('div', 'case-head', out.timeout ? '✗ still running when the clock ran out'
                                  : out.error ? '✗ your code raised'
                                  : '▶ your code ran'));
  const pre = (label, text) => {
    const n = el('pre');
    n.innerHTML = '<span class="lbl">' + label + '</span>\n' + esc(text);
    box.append(n);
  };
  if (out.printed) pre('stdout', out.printed);
  if (out.stderr) pre('stderr', out.stderr);
  if (out.error) { const n = el('pre'); n.textContent = out.error; box.append(n); }
  if (out.exit) box.append(el('div', 'hint', 'It called sys.exit(' + out.exit + ').'));
  if (!out.printed && !out.stderr && !out.error) {
    box.append(el('div', 'hint', (out.defined || []).length
      ? 'Nothing was printed. You defined ' + out.defined.join(', ') +
        ' — nothing called it. Add a print, or use Scratch to call it with an argument.'
      : 'Nothing was printed.'));
  }
  verdict.innerHTML = bad ? '<span class="no">raised</span>' : '<span class="muted">ran</span>';
  results.append(box);
}

async function runScratch() {
  const d = state.current;
  const snippet = ($('#scratchIn') || {}).value || '';
  if (!snippet.trim()) return;
  const results = outputPanel('');
  const verdict = $('#verdict');
  verdict.textContent = 'evaluating…';
  let out;
  try {
    out = await api('/api/scratch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ problemId: d.id, code: state.editor.getValue(), snippet }),
    });
  } catch (e) {
    verdict.innerHTML = '<span class="no">scratch failed</span>';
    results.append(Object.assign(el('div', 'case fail'), { textContent: e.message }));
    return;
  }
  noteSandbox(out);
  if (sandboxFailure(out, results)) return;
  verdict.innerHTML = out.error ? '<span class="no">scratch</span>' : '<span class="ok">scratch</span>';
  const box = el('div', 'case ' + (out.error ? 'fail' : 'info'));
  if (out.printed) {
    const p = el('pre'); p.innerHTML = '<span class="lbl">stdout</span>\n' + esc(out.printed);
    box.append(p);
  }
  if (out.value) {
    const p = el('pre'); p.innerHTML = '<span class="lbl">value </span>' + esc(out.value);
    box.append(p);
  }
  if (out.error) { const p = el('pre'); p.textContent = out.error; box.append(p); }
  if (!box.children.length) box.append(el('div', 'hint', '(no output)'));
  results.append(box);
}

async function runCode(include) {
  const d = state.current;
  const spec = d.languages.find(l => l.id === state.lang);
  if (!spec || !spec.runnable) return;
  const results = outputPanel('');
  const verdict = $('#verdict');
  verdict.textContent = 'running…';
  let out;
  try {
    out = await api('/api/run', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ problemId: d.id, language: spec.id, include: include || 'all',
                             code: state.editor.getValue() }),
    });
  } catch (e) {
    verdict.innerHTML = '<span class="no">could not run</span>';
    results.append(Object.assign(el('div', 'case fail'), { textContent: e.message }));
    return;
  }
  renderResults(out);
  const fresh = await api('/api/problems/' + encodeURIComponent(d.id));
  state.current.progress = fresh.progress;
}

function renderResults(out) {
  const results = outputPanel('');
  const verdict = $('#verdict');

  noteSandbox(out);
  if (sandboxFailure(out, results)) return;

  if (out.error && !(out.results || []).length) {
    verdict.innerHTML = '<span class="no">' + (out.compileError ? 'did not compile' : 'did not run') + '</span>';
    const box = el('div', 'case fail');
    box.append(el('div', 'case-head', out.compileError ? 'Compile error' : out.timeout ? 'Stopped' : 'Error'));
    const pre = el('pre'); pre.textContent = out.compileError || out.error; box.append(pre);
    results.append(box);
    return;
  }

  const all = out.passed === out.total && out.total > 0;
  if (out.submitted) {
    const res = out.results || [];
    const slow = res.some(r => r.big && r.ok === false && /too slow/.test(r.error || ''));
    const wrong = res.some(r => !r.big && r.ok === false);
    const label = out.accepted ? 'Accepted' : wrong ? 'Wrong answer' : slow ? 'Too slow' : 'Not accepted';
    verdict.innerHTML = '<span class="' + (label === 'Accepted' ? 'ok' : 'no') + '"><b>' + label + '</b> · ' +
      out.passed + ' / ' + out.total + ' tests</span>' +
      (out.accepted && out.review ? ' <span class="muted">· saved to Solved; re-solve on ' +
        esc(String(out.review.due || '').slice(0, 10)) + '</span>' : '');
    if (out.accepted && state.current) {
      state.current.progress = Object.assign({}, state.current.progress, { status: 'solved', review: out.review });
      if (Today.data) Today.data = null;          // refresh the history next time
    }
    if (state.mock && state.mock.active) mockRecord(state.current.id, label, out.passed, out.total);
  } else {
    verdict.innerHTML = (all ? '<span class="ok">' : '<span class="no">') +
      out.passed + ' / ' + out.total + ' tests passed</span>' +
      ' · sandbox: ' + esc(out.sandbox);
  }

  (out.results || []).forEach((r, i) => {
    const informational = r.ok === null || r.ok === undefined;
    const box = el('div', 'case ' + (informational ? 'info' : (r.ok ? 'pass' : 'fail')));
    const h = el('div', 'case-head');
    const badge = el('span', 'badge', informational ? (r.big ? 'DIFFERS' : 'RAN') : (r.ok ? 'PASS' : 'FAIL'));
    h.append(badge, el('span', 'name', r.label || ('case ' + (r.id != null ? r.id : i + 1))));
    if (r.big && r.ms != null) h.append(el('span', 'hint', ' ' + Math.round(r.ms) + ' ms of ' + r.limitMs + ' ms'));
    if (r.generated) h.append(el('span', 'hint', ' from the reference solution'));
    if (r.note && !r.big) h.append(el('span', 'hint', ' ' + r.note));
    box.append(h);
    if (informational && r.got !== undefined) {
      const g = el('pre');
      g.innerHTML = '<span class="lbl">returned </span>' + esc(r.got);
      box.append(g);
    }

    if (r.inputs && r.inputs.length) {
      const inp = el('pre', 'case-input');
      inp.innerHTML = '<span class="lbl">input    </span>' +
        r.inputs.map(([n, v]) => esc(n) + ' = ' + esc(v.length > 160 ? v.slice(0, 160) + '…' : v)).join(', ');
      box.append(inp);
    }
    if (r.error) { const p = el('pre'); p.textContent = r.error; box.append(p); }
    if (r.expected !== undefined && r.expected !== null) {
      const g = el('pre'); g.innerHTML = '<span class="lbl">expected </span><span class="exp">' +
        esc(r.expected) + '</span>\n<span class="lbl">got      </span><span class="got">' +
        esc(r.got) + '</span>';
      box.append(g);
    }
    if (r.columns) {                       // tabular result
      const grid = el('div', 'grid2');
      const a = el('div'); a.append(el('div', 'hint', 'your rows'), dataTable(r.columns, r.rows));
      const b = el('div'); b.append(el('div', 'hint', 'expected rows'),
                                    dataTable(r.expectedColumns, r.expectedRows));
      grid.append(a, b); box.append(grid);
      if (r.rowOrder) box.append(el('div', 'hint', 'row order: ' + r.rowOrder));
    }
    if (r.stdout) {
      const p = el('pre'); p.innerHTML = '<span class="lbl">stdout</span>\n' + esc(r.stdout);
      box.append(p);
    }
    if (r.explanation) { const e = el('div', 'why'); e.innerHTML = r.explanation; box.append(e); }
    results.append(box);
  });
}

async function setProgress(fields, quiet) {
  const d = state.current;
  const body = Object.assign({}, fields);
  const updated = await api('/api/progress/' + encodeURIComponent(d.id), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  d.progress = Object.assign({}, d.progress, updated);
  if (!quiet) { paintProblem(); reload(); }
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
  const list = fromServer.map(s => ({ key: s.key, label: s.label,
                                      def: s.defaultDirection || 'desc' }));
  list.push({ key: 'relevance', label: 'relevance (search)', def: 'desc' });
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
  if (!sel) return;
  sel.textContent = '';
  const fields = (typeof sortFields === 'function' ? sortFields() : [
    {key:'priority', label:'Interview priority'},
    {key:'recent', label:'Latest seen'},
    {key:'frequent', label:'Most seen'},
    {key:'difficulty', label:'Difficulty'},
    {key:'title', label:'Title'},
    {key:'company', label:'Company'},
  ]);
  fields.forEach(f => {
    const o = el('option', null, f.label || f.key);
    o.value = f.key;
    sel.append(o);
  });
  if (![...sel.options].some(o => o.value === state.sort)) state.sort = 'recent';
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
  const sp = $('#splitter'), left = $('#problemPane'), ws = $('#workspace');
  let on = false;
  sp.onmousedown = (e) => {
    on = true; e.preventDefault();
    sp.classList.add('dragging'); document.body.classList.add('dragging');
  };
  sp.ondblclick = () => {
    left.style.flex = '0 0 46%';
    remember('split', '46');
    if (state.editor) state.editor.refresh();
  };
  window.addEventListener('mousemove', (e) => {
    if (!on) return;
    const r = ws.getBoundingClientRect();
    const pct = Math.min(72, Math.max(24, (e.clientX - r.left) / r.width * 100));
    left.style.flex = '0 0 ' + pct + '%';
    remember('split', String(Math.round(pct)));
    if (state.editor) state.editor.refresh();      // keep the code laid out while dragging
  });
  window.addEventListener('mouseup', () => {
    if (!on) return;
    on = false;
    sp.classList.remove('dragging'); document.body.classList.remove('dragging');
    if (state.editor) state.editor.refresh();
  });
  const saved = parseInt(localStorage.getItem('fp:split') || '0', 10);
  if (saved >= 24 && saved <= 72) left.style.flex = '0 0 ' + saved + '%';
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

  wireBrowseUI();
  if (boot && boot.detail) {
    state.current = boot.detail;
    state.lang = pickLang(boot.detail.languages);
    showWorkspace();
    paintProblem();
  } else if (wanted) {
    openProblem(wanted).catch(() => { showBrowse(); });
  } else {
    showBrowse();
    renderPosition();
  }

  Sync.poll();
  wireSplitter();
  Study.wire();
  Finder.wire();
  Timer.wire();
  Look.wire();
  if (state.wantTopic) Study.open(state.wantTopic);
  else if (state.wantTopicList) Study.openIndex();
  else if (state.wantPath) Path.show();
  else if (state.wantToday) Today.show();
  Mock.wire();
  $('#mockFinish').onclick = () => { if (confirm('Finish the mock OA now?')) Mock.finish(false); };
  if (state.wantFind) { closeDrawer(); Finder.open(); $('#findText').value = state.wantFind; Finder.find(); }
  // if landing on browse with no problem, keep browse shown
  if (!state.current && !state.pathOpen && !state.studyOpen && !state.todayOpen && !state.finderOpen) showBrowse();

  let t = null;
  $('#q').oninput = (e) => {
    state.q = e.target.value;
    if (state.q && state.sort !== 'relevance') { state._sortBeforeSearch = state._sortBeforeSearch || state.sort; state.sort = 'relevance'; $('#sort').value = 'relevance'; }
    if (!state.q && state.sort === 'relevance') { state.sort = state._sortBeforeSearch || 'recent'; state._sortBeforeSearch = ''; $('#sort').value = state.sort; }
    paintDirButton();
    clearTimeout(t); t = setTimeout(reload, 180);
  };
  $('#sort').onchange = (e) => { state.sort = e.target.value; state.dir = ''; paintDirButton(); reload(); };
  $('#dir').onclick = () => { flipDirection(); reload(); };
  const home = $('#homeLink'); if (home) home.onclick = (e) => { if (e.metaKey||e.ctrlKey||e.shiftKey||e.button===1) return; e.preventDefault(); if (state.pathOpen) Path.close(); if (state.studyOpen) Study.close(); if (state.todayOpen) Today.close(); showBrowse(); state.current=null; pushUrl(); };
  const navPractice = $('#navPractice'); if (navPractice) navPractice.onclick = (e) => { if (e.metaKey||e.ctrlKey||e.shiftKey||e.button===1) return; e.preventDefault(); if (state.pathOpen) Path.close(); if (state.studyOpen) Study.close(); if (state.todayOpen) Today.close(); showBrowse(); state.current=null; pushUrl(); window.scrollTo({top:0}); };
  const navLearn = $('#navLearn'); if (navLearn) { navLearn.href='?view=path'; navLearn.target='_blank'; navLearn.rel='noopener'; navLearn.onclick = (e)=>{ if(e.altKey){ e.preventDefault(); Path.toggle(); } }; }
  const navExp = $('#navExperiences'); if (navExp) { navExp.href='?study=all'; navExp.target='_blank'; navExp.rel='noopener'; navExp.onclick = (e)=>{ if(e.altKey){ e.preventDefault(); Study.openIndex(); } }; }
  $('#menuBtn').onclick = () => { showBrowse(); const q=$('#q'); if(q) q.focus(); };
  $('#pathBtn').onclick = () => { window.open('?view=path','_blank','noopener'); };
  $('#todayBtn').onclick = () => { window.open('?view=today','_blank','noopener'); };
  $('#studyBtn').onclick = () => { window.open('?study=all','_blank','noopener'); };
  $('#drawerClose').onclick = closeDrawer;
  $('#scrim').onclick = closeDrawer;
  $('#prevBtn').onclick = () => step(-1);
  $('#nextBtn').onclick = () => step(1);
  $('#clearAll').onclick = () => {
    MULTI.forEach(k => state.filters[k].clear());
    SINGLE.forEach(k => { if (k !== 'sort') state[k] = ''; });
    FLAGS.forEach(k => { state[k] = false; });
    $('#q').value = '';
    renderFilters(); reload();
  };
  $('#lightbox').onclick = () => { $('#lightbox').hidden = true; };

  /* Ctrl-S is what hands reach for when they want to be sure. Flush now and
     say so, rather than letting the browser offer to save the page. */
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      if (state.editor && state.current) scheduleSave();
      saver.flush();
      return;
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.altKey && (e.key === 'v' || e.key === 'V')) {
      e.preventDefault();
      const b = document.querySelector('.toolgroup .tool'); if (b) b.click();
      return;
    }
    if (e.ctrlKey && e.altKey && (e.key === 'r' || e.key === 'R')) {
      e.preventDefault();
      const bs = document.querySelectorAll('.toolgroup .tool');
      if (bs[1]) bs[1].click();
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
      if (state.finderOpen) { Finder.close(); return; }
      if (state.studyOpen) { Study.close(); return; }
      if (state.pathOpen && state.current) { Path.close(); return; }
      if (state.todayOpen && state.current) { Today.close(); return; }
      if (Look.focus) Look.setFocus(false);
      return;
    }
    if (!$('#modal').hidden) return;          // a drill or the palette has the keys
    const typing = e.target.matches('input,textarea,select') ||
                   e.target.closest('.CodeMirror');
    if (e.key === '/' && !typing) { e.preventDefault(); openDrawer(); return; }
    if (typing) return;
    if (e.key === 's') { state.studyOpen ? Study.close() : Study.openIndex(); return; }
    if (e.key === 'p') { Path.toggle(); return; }
    if (e.key === 'h') { Today.toggle(); return; }
    if (e.key === 'z') { Look.setFocus(!Look.focus); return; }
    if (e.key === 'f') { e.preventDefault(); Finder.toggle(); return; }
    if (e.key === 't') { Timer.toggle(); return; }
    if (e.key === 'j') step(1);
    if (e.key === 'k') step(-1);
    if (e.key === 'r' && drawerOpen()) { flipDirection(); reload(); }
  });
}

boot().catch(e => {
  document.body.innerHTML = '<pre style="padding:32px;color:#ff8a8a;font:13px/1.6 monospace">' +
    esc('Could not start: ' + (e && e.message || e)) + '</pre>';
});

/* A deploy must reach tabs that are already open: every few minutes, and
   whenever the tab comes back into view, ask the server which version it
   runs; if it changed, save what is typed and reload onto the new one. */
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
  setInterval(check, 3 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
})();
