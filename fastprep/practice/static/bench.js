/* bench.js: the workbench around the code. The language bar, the status line, the
 * row of tests, the dock (Tests, Replay, Output), the settings, the phone tabs,
 * and the list of every action (F1).
 *
 *   Bench.build(host, d)     draw it all for a problem
 *   Bench.dock(name)         open the dock on tests, replay or output
 *   Bench.language(id)       switch language; each keeps its editor, cursor and undo
 *
 * app.js owns the problem, the runs and the saving; this owns where things are. */
'use strict';

const Bench = {
  showing: '',                 // what the dock shows, '' when it is closed
  solved: {},                  // languages with an accepted solution, from the server
  narrow: matchMedia('(max-width:860px)'),
  roomy: matchMedia('(min-width:1100px)'),
  staged: false,               // the replay stands under the problem, not in the dock
  machines: () => document.documentElement.classList.contains('look-machines'),

  ICON: {
    under: 'M4 5h16v14H4zM4 14h16', beside: 'M4 5h16v14H4zM13 5v14', close: 'M6 6l12 12M18 6L6 18',
  },
  icon(name) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + this.ICON[name] + '"/></svg>'; },

  build(host, d) {
    const make = (tag, cls, id) => { const n = el(tag, cls); if (id) n.id = id; return n; };
    this.showing = '';
    if (this.stage) { this.stage.remove(); this.stage = null; }
    this.staged = false;
    /* ---- the bar: languages first, then how the editor behaves ---- */
    const bar = make('div', 'wbar');
    this.langs = el('div', 'lb'); this.langs.setAttribute('role', 'group'); this.langs.setAttribute('aria-label', 'Language');
    const vim = this.vimBtn = el('button', 'switch', 'Vim'); vim.setAttribute('role', 'switch'); vim.title = 'Vim keys  (Ctrl+Alt+V)';
    vim.onclick = () => this.setVim(!state.vim);
    const menu = el('button', 'wb-t'); menu.append(el('span', null, 'Actions'), el('kbd', null, 'F1'));
    menu.title = 'Every action of the editor, with its key'; menu.onclick = () => { this.commands(); Commands.open(); };
    const set = this.setBtn = el('button', 'wb-t', 'Settings'); set.setAttribute('aria-expanded', 'false'); set.onclick = () => this.settings();
    bar.append(this.langs, el('span', 'spacer'), vim, menu, set);

    /* ---- code, status line, tests ---- */
    const main = this.main = make('div', 'wb-main'), code = make('div', 'wb-code');
    this.warn = el('div', 'wb-warn'); this.warn.hidden = true;
    this.editors = el('div', 'wb-editors');
    const line = make('div', 'wb-line');
    this.mode = el('b', 'vm'); this.mode.setAttribute('role', 'status'); this.mode.hidden = true;
    this.keys = el('span', 'vk'); this.tell = el('span', 'wb-say'); this.tell.setAttribute('role', 'status');
    this.spot = el('span', 'wb-pos');
    line.append(this.mode, this.keys, this.tell, this.spot);
    this.keyrow = this.phoneKeys();

    const tests = make('div', 'wb-tests'), strip = el('div', 'ts'), acts = el('div', 'wb-acts'), verdict = el('span', 'verdict');
    verdict.id = 'verdict';
    verdict.setAttribute('role', 'status');
    line.insertBefore(verdict, this.spot);
    const btn = (label, f, cls, title) => { const b = el('button', 'btn' + (cls ? ' ' + cls : ''), label); b.onclick = f; b.title = title; acts.append(b); return b; };
    this.fuzzBtn = btn('Random', () => runFuzz(), '', 'Random inputs, your code against the stored solution');
    this.plainBtn = btn('Run code', () => runPlain(), '', 'Run it as a program and show what it prints  (Alt+Enter)');
    this.submitBtn = btn('Submit', () => runCode('submit'), '', 'Every test, and large hidden ones with a time limit  (Ctrl+Shift+S)');
    this.runBtn = btn('Run tests', () => runCode('all'), 'primary', 'Ctrl+Enter');
    tests.append(strip, acts);
    code.append(this.warn, this.editors, line, this.keyrow, tests);

    /* ---- the dock ---- */
    const split = this.split = make('div', null, 'hsplit'); split.hidden = true;
    const dock = this.box = make('section', 'dock', 'wbOut'); dock.hidden = true; dock.setAttribute('aria-label', 'Tests, replay and output');
    const tabs = el('div', 'dock-tabs'); tabs.setAttribute('role', 'tablist');
    this.panels = {}; this.tabs = {};
    [['tests', 'Tests', 'testsPanel'], ['replay', 'Replay', 'replay'], ['output', 'Output', 'output']].forEach(([k, label, id]) => {
      const t = this.tabs[k] = el('button', 'dock-tab', label), p = this.panels[k] = el('div', 'dock-p');
      p.id = id; t.setAttribute('role', 'tab'); t.setAttribute('aria-controls', id); t.id = 'tab-' + k;
      p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-labelledby', t.id); p.tabIndex = -1;
      t.onclick = () => this.dock(k);
      t.onkeydown = (e) => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!by) return; const l = Object.keys(this.tabs).filter((x) => !this.tabs[x].hidden); const to = l[(l.indexOf(k) + by + l.length) % l.length]; this.dock(to); this.tabs[to].focus(); };
      tabs.append(t);
    });
    const where = this.sideBtn = el('button', 'dock-i'), shut = el('button', 'dock-i');
    where.onclick = () => this.side(this.main.classList.contains('beside') ? 'under' : 'beside');
    shut.innerHTML = this.icon('close'); shut.title = 'Close  (Ctrl+J)'; shut.setAttribute('aria-label', 'Close'); shut.onclick = () => this.undock();
    tabs.append(el('span', 'spacer'), where, shut);
    this.panels.replay.id = 'replay';
    dock.append(tabs, ...Object.values(this.panels));
    this.output();
    main.append(code, split, dock);
    host.append(bar, main);
    this.wireSplit(split);
    this.side(localStorage.getItem('fp:dockside') || 'under', true);
    Tests.mount(strip, this.panels.tests);
    this.place();
    Replay.offer();
    if (this.narrow.matches) this.tab('problem');
    this.solved = {};
    this.learn(d);
  },

  /* the languages, each saying whether it holds code of yours or a solved one */
  paintLangs() {
    const d = state.current, subs = (d.progress || {}).submissions || {};
    this.langs.textContent = '';
    d.languages.forEach((l) => {
      const b = el('button', 'lb-b' + (l.runnable ? '' : ' ro')), saved = subs[l.id] && subs[l.id].code, live = state.buffers[d.id + ':' + l.id];
      const mine = live != null ? live : (draftRead(d.id, l.id) || {}).code || saved || '';
      const has = mine.trim() && mine.trim() !== (l.starter || '').trim();
      b.append(el('span', null, l.label));
      if (!l.runnable) b.append(el('small', null, 'read only'));
      const sign = this.solved[l.id] ? 'solved' : has ? 'attempted' : '';
      if (sign) b.append(el('i', 'floor ' + sign));
      b.title = l.label + (this.solved[l.id] ? ', accepted' : has ? ', has code of yours' : '') + (l.runnable ? '' : ', for reading only');
      b.setAttribute('aria-label', b.title);
      b.setAttribute('aria-pressed', l.id === state.lang ? 'true' : 'false');
      b.onclick = () => this.language(l.id);
      this.langs.append(b);
    });
  },
  async learn(d) {
    let o;
    try { o = await api('api/attempts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ problemId: d.id }) }); }
    catch (e) { return; }
    if (state.current !== d) return;
    o.solves.forEach((s) => { this.solved[s.language] = true; });
    this.paintLangs();
  },
  language(id) {
    const l = state.current.languages.find((x) => x.id === id);
    if (!l || id === state.lang) { if (state.editor) state.editor.focus(); return; }
    if (state.editor && state.editorKey) state.buffers[state.editorKey] = state.editor.getValue();
    Replay.clear();
    state.lang = id;
    if (l.runnable) remember('lang', id);
    showEditor();
    Tests.form = null; Tests.found = null; Tests.sync(); Tests.paint(); Replay.offer();
    if (state.editor) state.editor.focus();
  },
  spec() { return state.current.languages.find((l) => l.id === state.lang) || state.current.languages[0]; },
  canFuzz() { const d = state.current, s = this.spec(); return !!(s && s.runnable && ['python', 'cpp', 'java', 'rust', 'go'].includes(s.mode) && d.solution && d.solution.verified && d.practiceFormat !== 'tabular'); },
  canPlain() { const s = this.spec(); return !!(s && s.runnable && ['python', 'cpp', 'java', 'rust', 'go'].includes(s.mode)); },

  /* what can be pressed, for this language and problem */
  arm() {
    const s = this.spec(), run = s && s.runnable;
    this.runBtn.disabled = !run;
    this.submitBtn.disabled = !run || state.current.practiceFormat === 'tabular';
    this.plainBtn.disabled = !this.canPlain(); this.fuzzBtn.disabled = !this.canFuzz();
    this.warn.hidden = !!run; this.warn.textContent = run ? '' : s.note || 'This language is for reading only here.';
    this.vimBtn.setAttribute('aria-checked', state.vim ? 'true' : 'false');
    this.paintLangs(); this.paintMode('normal'); this.paintPos(); this.score();
  },
  score() {
    const v = $('#verdict'), run = Tests.run(), out = run.out, sub = ((state.current.progress || {}).submissions || {})[state.lang];
    if (out) return;
    v.className = 'verdict';
    v.textContent = sub && sub.total != null ? 'Last time ' + sub.passed + ' of ' + sub.total : '';
  },
  verdict(text, how) { const v = $('#verdict'); if (v) { v.className = 'verdict ' + (how || ''); v.textContent = text; } },

  /* the words are about the code that ran, so they go when you change it */
  edited() { const v = $('#verdict'); if (v && (v.classList.contains('ok') || v.classList.contains('no'))) this.verdict('Edited since the last run'); },

  /* ----------------------------------------------------------- status line */
  paintMode(label) {
    const m = this.mode;
    this.main.classList.toggle('vim', !!state.vim);
    m.hidden = !state.vim;
    if (!state.vim) { this.keys.textContent = ''; return; }
    const word = String(label || 'normal'), kind = /^(insert|replace|visual)/.exec(word), base = kind ? kind[1] : 'normal';
    m.className = 'vm ' + base;
    m.textContent = base[0].toUpperCase() + base.slice(1) + ({ linewise: ' line', blockwise: ' block' }[word.split(' ')[1]] || '');
    if (/\u{2026}/u.test(word) && !kind && !/^normal/.test(word)) this.keys.textContent = word.replace(/\s*\u{2026}/u, '');
  },
  paintKeys(k) { this.keys.textContent = k; },
  paintPos() {
    const cm = state.editor && state.editor.cm;
    if (!cm) { this.spot.textContent = ''; return; }
    const c = cm.getCursor(), n = cm.listSelections().length, sel = cm.somethingSelected() ? cm.getSelection().length : 0;
    this.spot.textContent = n > 1 ? n + ' cursors' : 'Line ' + (c.line + 1) + ', column ' + (c.ch + 1) + (sel ? ', ' + sel + ' selected' : '');
  },
  hint(text) { this.tell.textContent = text; clearTimeout(this.telling); this.telling = setTimeout(() => { this.tell.textContent = ''; }, 5000); },
  say(text) { if (typeof Shell !== 'undefined' && Shell.say) Shell.say(text); else this.hint(text); },

  setVim(on) {
    state.vim = on; remember('vim', on ? '1' : '0');
    Object.values(state.editors).forEach((e) => { e.setVim(on); e.setRelative(this.relative()); });
    this.vimBtn.setAttribute('aria-checked', on ? 'true' : 'false');
    this.paintMode('normal');
    if (state.editor) state.editor.focus();
  },
  /* counting from the cursor belongs to vim's motions; without vim, and while a
     replay talks about line numbers, the gutter shows the real ones */
  relative() { return state.vim && state.relno && !Replay.cm; },
  setRel(on) { state.relno = on; remember('relno', on ? '1' : '0'); this.numbers(); },
  numbers() { Object.values(state.editors).forEach((e) => e.setRelative(this.relative())); },
  /* the code font; every editor measures its letters again once the face is really there */
  setFont(name) {
    remember('codefont', name);
    if (name === 'jetbrains') document.documentElement.dataset.code = name; else delete document.documentElement.dataset.code;
    this.remeasure();
  },
  remeasure() {
    const face = document.documentElement.dataset.code === 'jetbrains' ? 'JetBrains Mono' : 'Martian Mono', all = () => Object.values(state.editors || {}).forEach((e) => { if (e.cm) e.cm.refresh(); });
    Promise.all([400, 600, 700].map((w) => document.fonts.load(w + ' 16px "' + face + '"'))).then(() => document.fonts.ready).then(all, all);
  },
  setSize(px) { state.fontSize = Math.max(10, Math.min(24, px)); remember('fs', String(state.fontSize)); Object.values(state.editors).forEach((e) => e.setFontSize(state.fontSize)); },

  /* --------------------------------------------------------- on the code */
  goLine(n) {
    if (!state.editor || !state.editor.cm) return;
    if (this.narrow.matches) this.tab('code');
    const cm = state.editor.cm, l = Math.min(cm.lastLine(), Math.max(0, n - 1));
    cm.setCursor({ line: l, ch: cm.getLine(l).match(/^\s*/)[0].length }); cm.scrollIntoView(null, 120); cm.focus();
  },
  /* the whole text at once, as one edit that one undo takes back */
  replace(code) {
    const cm = state.editor && state.editor.cm;
    if (!cm) { if (state.editor) state.editor.setValue(code); scheduleSave(); return; }
    const at = cm.getCursor();
    cm.operation(() => { cm.replaceRange(code, { line: 0, ch: 0 }, { line: cm.lastLine() }, 'restore'); cm.setCursor(at); });
    cm.focus();
  },
  /* the line of an error that says what happened */
  plainError(text) {
    const lines = String(text || '').split('\n').map((l) => l.trimEnd()).filter((l) => l.trim());
    if (!lines.length) return '';
    const cc = lines.find((l) => /\berror(\[\w+\])?:/.test(l));
    return (cc && !/^\s*Traceback/.test(lines[0]) ? cc.replace(/^.*?\berror(\[\w+\])?:\s*/, '') : lines[lines.length - 1]).trim();
  },

  /* ------------------------------------------------------------ the stage */
  /* In the machines look the replay is the foot of the problem, always in sight, and the
     dock keeps the tests. Without the width for that, or with the problem put away, on a
     phone, and in the city look, it is a tab of the dock like the others. */
  place() {
    const p = this.panels && this.panels.replay;
    if (!p) return;
    const on = this.machines() && this.roomy.matches && !$('#workspace').classList.contains('no-problem') && state.current.practiceFormat !== 'tabular';
    if (on !== this.staged) {
      this.staged = on;
      this.tabs.replay.hidden = on;
      if (on) {
        const s = this.stage = el('section', 'stage'), h = el('div', 'stage-split');
        s.setAttribute('aria-label', 'Replay');
        h.setAttribute('role', 'separator'); h.setAttribute('aria-orientation', 'horizontal'); h.setAttribute('aria-label', 'Room for the replay'); h.tabIndex = 0; h.title = 'Drag to resize, double-click to reset';
        const set = (pc) => { remember('stageh', pc ? Math.max(24, Math.min(76, pc)).toFixed(1) : ''); this.stageRoom(); };
        h.onpointerdown = (e) => {
          e.preventDefault(); h.setPointerCapture(e.pointerId);
          h.onpointermove = (m) => { const r = $('#problemPane').getBoundingClientRect(); set(100 * (r.bottom - m.clientY) / r.height); };
          h.onpointerup = h.onpointercancel = () => { h.onpointermove = null; };
        };
        h.ondblclick = () => set(0);
        h.onkeydown = (e) => { const by = { ArrowUp: 4, ArrowDown: -4 }[e.key]; if (by) { e.preventDefault(); set(parseFloat(s.style.getPropertyValue('--stage')) + by); } };
        const was = this.showing === 'replay';
        s.append(h, p); $('#problemPane').append(s); p.hidden = false; this.stageRoom();
        if (was) { this.showing = ''; this.dock('tests'); }
      } else {
        this.panels.tests.after(p); this.stage.remove(); this.stage = null;
        p.hidden = this.showing !== 'replay';
        if (p.hidden && Replay.rec) Replay.away();
      }
      if (!Replay.rec) Replay.offer();
      this.room();
    }
    Replay.fit();
  },
  stageRoom() { if (!this.stage) return; const v = parseFloat(localStorage.getItem('fp:stageh') || '0'); this.stage.style.setProperty('--stage', (v >= 24 && v <= 76 ? v : 48) + '%'); },

  /* ------------------------------------------------------------- the dock */
  dock(name) {
    if (!this.box) return;
    if (name === 'replay' && this.staged) { if (Replay.rec && !Replay.cm) Replay.back(); return; }
    const was = this.showing;
    this.showing = name;
    this.box.hidden = false; this.split.hidden = false;
    Object.keys(this.panels).forEach((k) => { this.panels[k].hidden = k !== name && !(k === 'replay' && this.staged); this.tabs[k].setAttribute('aria-selected', k === name ? 'true' : 'false'); this.tabs[k].tabIndex = k === name ? 0 : -1; });
    if (this.narrow.matches) this.tab(name === 'replay' ? 'replay' : 'tests', true);
    if (was !== name) {
      if (was === 'replay') Replay.away();
      if (name === 'replay') Replay.back();
      if (name === 'replay' && !Replay.rec && !Replay.what) Replay.offer();
      Tests.paintStrip();
    }
    if (!was && state.editor) state.editor.refresh();
  },
  undock() {
    if (!this.showing) return;
    if (this.showing === 'replay') Replay.away();
    this.showing = ''; this.box.hidden = true; this.split.hidden = true;
    Tests.paintStrip();
    if (this.narrow.matches) this.tab('code');
    if (state.editor) { state.editor.refresh(); state.editor.focus(); }
  },
  side(where, quiet) {
    const beside = where === 'beside';
    this.main.classList.toggle('beside', beside);
    this.sideBtn.innerHTML = this.icon(beside ? 'under' : 'beside');
    this.sideBtn.title = beside ? 'Put this under the code' : 'Put this beside the code'; this.sideBtn.setAttribute('aria-label', this.sideBtn.title);
    this.split.setAttribute('aria-orientation', beside ? 'vertical' : 'horizontal');
    if (!quiet) remember('dockside', where);
    this.room();
    if (state.editor) state.editor.refresh();
  },
  room() {
    const beside = this.main.classList.contains('beside'), v = parseFloat(localStorage.getItem(beside ? 'fp:dockw' : 'fp:dockh') || '0');
    this.box.style.setProperty('--room', (v >= 12 && v <= 85 ? v : beside ? 48 : this.staged ? 40 : 50) + '%');
  },
  /* dragged or moved with the arrow keys; double-click goes back */
  wireSplit(h) {
    h.setAttribute('role', 'separator'); h.tabIndex = 0; h.setAttribute('aria-label', 'Room for the code'); h.title = 'Drag to resize, double-click to reset';
    const set = (pc) => { const b = this.main.classList.contains('beside'); remember(b ? 'dockw' : 'dockh', Math.max(18, Math.min(80, pc)).toFixed(1)); this.room(); if (state.editor) state.editor.refresh(); };
    h.onpointerdown = (e) => {
      e.preventDefault(); h.setPointerCapture(e.pointerId); h.classList.add('dragging');
      h.onpointermove = (m) => { const r = this.main.getBoundingClientRect(), b = this.main.classList.contains('beside'); set(b ? 100 * (r.right - m.clientX) / r.width : 100 * (r.bottom - m.clientY) / r.height); };
      h.onpointerup = h.onpointercancel = () => { h.onpointermove = null; h.classList.remove('dragging'); };
    };
    h.ondblclick = () => { remember(this.main.classList.contains('beside') ? 'dockw' : 'dockh', ''); this.room(); if (state.editor) state.editor.refresh(); };
    h.onkeydown = (e) => { const by = { ArrowUp: 4, ArrowLeft: 4, ArrowDown: -4, ArrowRight: -4 }[e.key]; if (!by) return; e.preventDefault(); set(parseFloat(this.box.style.getPropertyValue('--room')) + by); };
  },

  /* what your program printed, and a place to try an expression */
  output() {
    const d = state.current, p = this.panels.output, form = el('form', 'scr'), t = el('textarea'), go = el('button', 'btn small', 'Try it');
    const l = el('label', null, 'Try an expression against your code'); l.htmlFor = 'scratchIn';
    t.id = 'scratchIn'; t.rows = 1; t.spellcheck = false; t.autocapitalize = 'off';
    t.placeholder = (d.functionName || 'solve') + '(' + (((d.cases || [])[0] || {}).inputs || []).map((i) => i.rawValue).join(', ').slice(0, 200) + ')';
    t.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); runScratch(); } };
    form.onsubmit = (e) => { e.preventDefault(); runScratch(); };
    const row = el('div', 'scr-r'); row.append(t, go);
    form.append(l, row);
    const out = el('div'); out.id = 'runOut';
    p.append(form, out);
  },

  /* ----------------------------------------------------------- the statement */
  statement(on) {
    const ws = $('#workspace'), open = !ws.classList.contains('no-problem');
    const to = on == null ? !open : on;
    ws.classList.toggle('no-problem', !to);
    remember('problempane', to ? '1' : '0');
    this.place();
    if (state.editor) state.editor.refresh();
  },

  /* ------------------------------------------------------------- on a phone */
  tab(name, quiet) {
    const ws = $('#workspace');
    ws.dataset.tab = name;
    document.querySelectorAll('#solveTabs button').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === name ? 'page' : 'false'));
    if (quiet) return;
    if (name === 'tests') this.dock('tests');
    else if (name === 'replay') this.dock('replay');
    else if (this.showing === 'replay') { Replay.away(); this.showing = ''; }
    if (name === 'code' && state.editor) state.editor.refresh();
  },
  phoneKeys() {
    const row = el('div', 'kr'); row.setAttribute('role', 'toolbar'); row.setAttribute('aria-label', 'Code keys');
    const cm = () => state.editor && state.editor.cm, k = (label, f, name) => { const b = el('button', null, label); if (name) b.setAttribute('aria-label', name); b.onpointerdown = (e) => e.preventDefault(); b.onclick = () => { const c = cm(); if (c) { f(c); c.focus(); } }; row.append(b); };
    const type = (s) => (c) => { const p = { '(': ')', '[': ']', '{': '}' }[s]; if (p && !c.somethingSelected()) { const a = c.getCursor(); c.replaceSelection(s + p); c.setCursor({ line: a.line, ch: a.ch + 1 }); } else c.replaceSelection(s); };
    k('Tab', (c) => c.execCommand('indentMore'), 'Indent'); k('Back', (c) => c.execCommand('indentLess'), 'Indent less');
    if (state.vim) k('Esc', (c) => { if (CodeMirror.Vim) CodeMirror.Vim.handleKey(c, '<Esc>'); });
    ['(', '[', '{', ':', '=', '<', '>', '_', '"', '+', '-', '*', '/', '%', '!', '&', '|', '#', ';', '.', ','].forEach((s) => k(s, type(s)));
    k('Undo', (c) => c.undo()); k('Redo', (c) => c.redo());
    return row;
  },
  /* the on-screen keyboard covers the page instead of shrinking it: make room */
  wirePhone() {
    const v = window.visualViewport;
    if (v) v.addEventListener('resize', () => {
      const gap = Math.max(0, window.innerHeight - v.height);
      document.documentElement.style.setProperty('--kb', (gap > 120 ? gap : 0) + 'px');
      document.documentElement.classList.toggle('typing', gap > 120);
      if (state.editor) state.editor.refresh();
    });
    document.querySelectorAll('#solveTabs button').forEach((b) => { b.onclick = () => this.tab(b.dataset.tab); });
    this.narrow.addEventListener('change', () => { if (this.narrow.matches) this.tab(this.showing ? 'code' : 'problem'); else delete $('#workspace').dataset.tab; if (state.editor) state.editor.refresh(); });
    if (localStorage.getItem('fp:codefont') === 'jetbrains') document.documentElement.dataset.code = 'jetbrains';
    this.remeasure();
    /* the look, the width: whatever decides where the replay stands */
    const place = () => { if (state.current && this.box && this.box.isConnected) this.place(); };
    this.roomy.addEventListener('change', place);
    let look = this.machines();
    new MutationObserver(() => { if (this.machines() !== look) { look = this.machines(); place(); } }).observe(document.documentElement, { attributeFilter: ['class'] });
    let soon = 0; window.addEventListener('resize', () => { clearTimeout(soon); soon = setTimeout(() => { if (state.current) Replay.fit(); }, 150); });
    if (localStorage.getItem('fp:problempane') === '0') $('#workspace').classList.add('no-problem');
    $('#problemOpen').onclick = () => this.statement(true);
  },

  /* ------------------------------------------------------------- settings */
  settings() {
    if (this.pop) { this.shut(); return; }
    const p = this.pop = el('div', 'pop'); p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Editor settings');
    const size = el('div', 'pop-r'), val = el('output', null, String(state.fontSize)), step = (t, by, name) => { const b = el('button', 'pop-s', t); b.setAttribute('aria-label', name); b.onclick = () => { this.setSize(state.fontSize + by); val.textContent = String(state.fontSize); }; return b; };
    size.append(el('span', null, 'Text size'), step('-', -1, 'Smaller text'), val, step('+', 1, 'Larger text'));
    p.append(size);
    const face = el('label', 'pop-r'), pick = el('select');
    [['martian', 'Martian Mono'], ['jetbrains', 'JetBrains Mono']].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; pick.append(o); });
    pick.value = document.documentElement.dataset.code || 'martian'; pick.onchange = () => this.setFont(pick.value);
    face.append(el('span', null, 'Code font'), pick); p.append(face);
    const row = (label, on, f, key) => {
      const l = el('label', 'pop-r'), c = el('input'); c.type = 'checkbox'; c.checked = on; c.onchange = () => f(c.checked);
      l.append(el('span', null, label)); if (key) l.append(el('kbd', null, key)); l.append(c); p.append(l);
    };
    const pref = (label, k, key) => row(label, Power.prefs[k], (v) => Power.set(k, v), key);
    row('Vim keys', state.vim, (v) => { this.setVim(v); this.setBtn.focus(); }, 'Ctrl+Alt+V');
    row('With Vim, count lines from the cursor', state.relno, (v) => this.setRel(v), 'Ctrl+Alt+R');
    pref('With Vim, :w also runs the tests', 'writeRuns');
    pref('Suggest as I type', 'autocomplete'); pref('Wrap long lines', 'wrap', 'Alt+Z'); pref('Lines at each indent', 'guides');
    pref('Brackets coloured in pairs', 'brackets'); pref('Keep the function name in view', 'sticky'); pref('Line counts in a replay', 'counts');
    row('Play the replay of a failing test by itself', Replay.auto(), (v) => { remember('autoplay', v ? '1' : '0'); if (!v) Replay.pause(); });
    const s = this.spec();
    if (s && s.note) p.append(el('p', 'pop-n', s.label + ': ' + s.note));
    const r = this.setBtn.getBoundingClientRect();
    p.style.top = r.bottom + 6 + 'px'; p.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
    document.body.append(p);
    this.setBtn.setAttribute('aria-expanded', 'true');
    p.querySelector('button').focus();
    this.away = (e) => { if (!p.contains(e.target) && !this.setBtn.contains(e.target)) this.shut(); };
    document.addEventListener('pointerdown', this.away, true);
    p.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') { this.shut(); this.setBtn.focus(); } };
  },
  shut() { if (!this.pop) return; this.pop.remove(); this.pop = null; this.setBtn.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', this.away, true); },

  /* --------------------------------------------------------- every action */
  commands() {
    const C = Commands, ed = (f) => () => { const c = state.editor && state.editor.cm; if (c) { c.focus(); f(c); } };
    const cmd = (n) => ed((c) => c.execCommand(n)), py = () => (state.lang === 'python' ? '' : 'Python only'), tab = () => state.current.practiceFormat === 'tabular';
    const can = () => (Bench.spec().runnable ? '' : 'This language is for reading only here'), own = () => (Tests.canAdd() ? '' : 'Not for this problem');
    C.clear();
    C.add('Run', [
      { label: 'Run tests', key: 'Ctrl+Enter', off: can, run: () => runCode('all') },
      { label: 'Submit', key: 'Ctrl+Shift+S', also: ':submit', off: () => can() || (tab() ? 'Not for this problem' : ''), run: () => runCode('submit') },
      { label: 'Run code and show what it prints', key: 'Alt+Enter', also: 'script main print stdout', off: () => (this.canPlain() ? '' : 'Not for this language'), run: () => runPlain() },
      { label: 'Random inputs against the stored solution', also: 'fuzz stress', off: () => (this.canFuzz() ? '' : 'Needs a stored, checked solution'), run: () => runFuzz() },
      { label: 'Run only your own tests', off: () => can() || ((state.current.customCases || []).length ? '' : 'You have not added any'), run: () => runCode('custom') },
      { label: 'Try an expression', key: 'Ctrl+Shift+Enter', also: 'scratch evaluate repl', off: py, run: () => { this.dock('output'); $('#scratchIn').focus(); } },
    ]);
    C.add('Tests', [
      { label: 'Add a test', also: 'case new', off: own, run: () => Tests.add() },
      { label: 'Paste many tests', also: 'cases bulk json import', off: own, run: () => Tests.paste() },
      { label: 'Open the next test', run: () => Tests.move(1) }, { label: 'Open the test before', run: () => Tests.move(-1) },
      { label: 'Bring back hidden tests', also: 'restore', off: own, run: () => Tests.act({ action: 'unhide', all: true }) },
    ]);
    C.add('Replay', [
      { label: 'Replay this test', also: 'debug step trace', off: () => py() || (tab() ? 'Not for this problem' : ''), run: () => { const x = Tests.failing() || Tests.first(); if (x) Replay.open(Tests.replayable(x)); } },
      { label: 'Play the replay of a failing test by itself', also: 'autoplay animation', on: () => Replay.auto(), run: () => { const v = !Replay.auto(); remember('autoplay', v ? '1' : '0'); if (!v) Replay.pause(); } },
      { label: 'One step forward', key: 'F10', off: () => (Replay.rec ? '' : 'Nothing is recorded'), run: () => Replay.step(1) },
      { label: 'One step back', key: 'F9', off: () => (Replay.rec ? '' : 'Nothing is recorded'), run: () => Replay.step(-1) },
      { label: 'Next change of the chosen variable', key: 'F8', off: () => (Replay.rec ? '' : 'Nothing is recorded'), run: () => Replay.change(1) },
    ]);
    C.add('Edit', [
      { label: 'Select the next same word', key: 'Ctrl+D', also: 'multiple cursors occurrence', run: ed((c) => Power.selectNext(c)) },
      { label: 'Select every same word', key: 'Ctrl+Shift+L', also: 'multiple cursors occurrence', run: ed((c) => Power.selectNext(c, true)) },
      { label: 'Add a cursor above', key: 'Ctrl+Alt+Up', run: ed((c) => Power.addCursor(c, -1)) },
      { label: 'Add a cursor below', key: 'Ctrl+Alt+Down', run: ed((c) => Power.addCursor(c, 1)) },
      { label: 'Rename this variable', key: 'F2', run: ed((c) => Power.rename(c)) },
      { label: 'Move the line up', key: 'Alt+Up', run: ed((c) => Power.moveLines(c, -1)) }, { label: 'Move the line down', key: 'Alt+Down', run: ed((c) => Power.moveLines(c, 1)) },
      { label: 'Duplicate the line', key: 'Shift+Alt+Down', also: 'copy', run: ed((c) => Power.duplicate(c, 1)) },
      { label: 'Delete the line', key: 'Ctrl+Shift+K', run: cmd('deleteLine') },
      { label: 'Turn lines into comments, or back', key: 'Ctrl+/', run: cmd('toggleComment') },
      { label: 'Find', key: 'Ctrl+F', run: ed((c) => EditKit.find(c, false)) }, { label: 'Find and replace', key: 'Ctrl+H', run: ed((c) => EditKit.find(c, true)) },
      { label: 'Suggest a completion', key: 'Ctrl+Space', run: () => { state.editor.focus(); state.editor.complete(); } },
      { label: 'Fold this block', key: 'Ctrl+Shift+[', run: ed((c) => Power.fold(c)) }, { label: 'Unfold this block', key: 'Ctrl+Shift+]', run: ed((c) => Power.unfold(c)) },
      { label: 'Fold every function', run: ed((c) => Power.foldAll(c)) }, { label: 'Unfold everything', run: ed((c) => Power.unfoldAll(c)) },
      { label: 'Go to a line', also: 'jump number', run: cmd('jumpToLine') },
      { label: 'Undo', key: 'Ctrl+Z', run: cmd('undo') }, { label: 'Redo', key: 'Ctrl+Y', run: cmd('redo') },
      { label: 'Copy all the code', run: () => { navigator.clipboard.writeText(state.editor.getValue()); this.say('The code is copied.'); } },
      { label: 'Start again from the starter code', also: 'reset clear', run: () => { this.replace(this.spec().starter || ''); this.say('Back to the starter code. Ctrl+Z takes it back.'); } },
    ]);
    C.add('Language', state.current.languages.map((l) => ({ label: 'Switch to ' + l.label, also: l.id + ' language', off: () => (l.id === state.lang ? 'You are in it' : ''), run: () => this.language(l.id) })));
    C.add('View', [
      { label: 'Vim keys', key: 'Ctrl+Alt+V', on: () => state.vim, run: () => this.setVim(!state.vim) },
      { label: 'With Vim, count lines from the cursor', key: 'Ctrl+Alt+R', also: 'relative', on: () => state.relno, run: () => this.setRel(!state.relno) },
      { label: 'With Vim, :w also runs the tests', also: 'write save', on: () => Power.prefs.writeRuns, run: () => Power.set('writeRuns', !Power.prefs.writeRuns) },
      { label: 'Wrap long lines', key: 'Alt+Z', on: () => Power.prefs.wrap, run: () => Power.set('wrap', !Power.prefs.wrap) },
      { label: 'Suggest as I type', also: 'autocomplete', on: () => Power.prefs.autocomplete, run: () => Power.set('autocomplete', !Power.prefs.autocomplete) },
      { label: 'Lines at each indent', also: 'guides', on: () => Power.prefs.guides, run: () => Power.set('guides', !Power.prefs.guides) },
      { label: 'Brackets coloured in pairs', on: () => Power.prefs.brackets, run: () => Power.set('brackets', !Power.prefs.brackets) },
      { label: 'Code font: Martian Mono or JetBrains Mono', also: 'typeface', run: () => this.setFont(document.documentElement.dataset.code ? 'martian' : 'jetbrains') },
      { label: 'Larger text', also: 'font size', run: () => this.setSize(state.fontSize + 1) }, { label: 'Smaller text', also: 'font size', run: () => this.setSize(state.fontSize - 1) },
      { label: 'Show or hide the problem', key: 'Ctrl+\\', also: 'statement panel', run: () => this.statement() },
      { label: 'Show or hide tests, replay and output', key: 'Ctrl+J', also: 'panel dock', run: () => (this.showing ? this.undock() : this.dock('tests')) },
      { label: 'Tests and replay beside the code, or under it', also: 'dock side layout', run: () => { this.dock(this.showing || 'tests'); this.side(this.main.classList.contains('beside') ? 'under' : 'beside'); } },
      { label: 'Only the problem and the editor', key: 'Z', also: 'focus zen', on: () => Look.focus, run: () => Look.setFocus(!Look.focus) },
      { label: 'Every setting', run: () => { this.shut(); this.settings(); } },
    ]);
    C.add('Problem', [
      { label: 'Notes and plan', run: () => problemTab('notes') },
      { label: 'Earlier attempts, and comparing with them', also: 'history diff restore', run: () => problemTab('attempts') },
      { label: 'The stored solution', also: 'reference answer', off: () => (state.mock && state.mock.active ? 'Hidden during a mock' : ''), run: () => showSolution() },
      { label: 'Share an image of this', run: () => Share.open() },
    ]);
    C.add('Patterns', Power.patterns(this.spec().mode).map((p) => ({ label: p.label, also: 'snippet template ' + p.key, key: p.key + ', Tab', run: ed((c) => Power.insertPattern(c, p.body)) })));
  },

  key(e) {
    const ctrl = e.ctrlKey || e.metaKey;
    if (Commands.box) return false;
    if (e.key === 'F1' || (ctrl && e.shiftKey && (e.key === 'p' || e.key === 'P'))) { e.preventDefault(); this.commands(); Commands.open(); return true; }
    if (Replay.key(e)) return true;
    if (ctrl && !e.altKey && !e.shiftKey && e.key === '\\') { e.preventDefault(); this.statement(); return true; }
    const vimming = state.vim && e.target.closest && e.target.closest('.CodeMirror');
    if (ctrl && !e.altKey && !e.shiftKey && (e.key === 'j' || e.key === 'J') && !vimming) { e.preventDefault(); if (this.showing) this.undock(); else this.dock('tests'); return true; }
    return false;
  },
};
Power.on((k) => { if (k === 'counts' && Replay.rec && !Replay.old) Replay.gutter(); });
