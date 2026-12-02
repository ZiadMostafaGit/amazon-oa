/* editkit.js — the editor's Neovim-style extras and its find & replace panel.
 *
 * Vim mode (CodeMirror's vim keymap) gains what people reach for in Neovim:
 *   gc{motion} / gcc / visual gc   toggle line comments (vim-commentary)
 *   ys{motion}{c} / yss{c} / visual S{c}, ds{c}, cs{old}{new}   surround
 *   ]d / [d                        next / previous compiler diagnostic
 *   Y                              yank to end of line (Neovim's default)
 *   yank highlight                 a short flash on what was yanked
 *   clipboard=unnamedplus          y, d, c and x go to the system clipboard,
 *                                  p pastes what you copied anywhere else,
 *                                  "+ and "* work, Ctrl+C in visual copies,
 *                                  Ctrl+Shift+V pastes in normal mode
 *
 * The find & replace panel (Ctrl+F, Ctrl+H) works in every mode: live match
 * count and highlighting, case / whole word / regex toggles, $1-style groups,
 * replace one or all (one undo step), optionally only inside the selection.
 *
 * editor.js calls EditKit.attach(cm) for every editor it makes.
 */
'use strict';

window.EditKit = (function () {
  const CM = window.CodeMirror;
  if (!CM) return { attach() {}, find() {}, findNext() { return false; } };
  const Pos = CM.Pos;
  const Vim = CM.Vim;
  let active = null;                        /* the editor that last had focus */
  let recentKeys = '';                      /* last few command-mode keys (yank needs them) */

  const firstNonWs = (cm, line) => ((cm.getLine(line) || '').match(/^\s*/)[0].length);
  const inVim = (cm) => !!(cm.state.vim && /^vim/.test(cm.getOption('keyMap')));
  const vimCommandMode = (cm) => inVim(cm) && !cm.state.vim.insertMode;

  /* ------------------------------------------------------------------ */
  /* comments                                                            */
  /* Toggle like vim-commentary: if every non-blank line is commented,
     uncomment them all, else comment them all at the shallowest indent. */
  function toggleLines(cm, a, b) {
    const from = Pos(a, 0), to = Pos(b, (cm.getLine(b) || '').length);
    cm.operation(() => {
      if (!cm.uncomment(from, to)) cm.lineComment(from, to, { indent: true });
    });
  }

  function lineSpan(ranges) {
    let a = Infinity, b = -1;
    ranges.forEach((r) => {
      const s = CM.cmpPos(r.anchor, r.head) <= 0 ? r.anchor : r.head;
      const e = s === r.anchor ? r.head : r.anchor;
      let last = e.line;
      if (last > s.line && e.ch === 0) last--;       /* linewise ends at col 0 of the next line */
      a = Math.min(a, s.line); b = Math.max(b, last);
    });
    return [a, b];
  }

  /* ------------------------------------------------------------------ */
  /* surround                                                            */
  const OPEN = { '(': ')', '[': ']', '{': '}', '<': '>' };
  const CLOSE = { ')': '(', ']': '[', '}': '{', '>': '<' };
  const ALIAS = { b: '(', r: '[', B: '{', a: '<' };

  /* What to wrap with for a typed char: an opening bracket pads with spaces
     (vim-surround's rule), a closing one doesn't, anything else is used on
     both sides. */
  function wrapPair(ch) {
    ch = ALIAS[ch] || ch;
    if (OPEN[ch]) return [ch + ' ', ' ' + OPEN[ch]];
    if (CLOSE[ch]) return [CLOSE[ch], ch];
    return [ch, ch];
  }

  /* Find the pair of `ch` around the cursor: [openIndex, closeIndex] in the
     document text, or null. Brackets nest across lines; quotes pair up on the
     cursor's line. */
  function findPair(cm, ch) {
    ch = ALIAS[ch] || ch;
    const text = cm.getValue(), at = cm.indexFromPos(cm.getCursor());
    const open = OPEN[ch] ? ch : CLOSE[ch], close = OPEN[open];
    if (open) {
      let i = at, depth = 0;
      if (text[i] === close) i--;                     /* on the closing bracket itself */
      for (; i >= 0; i--) {
        if (text[i] === close && i !== at) depth++;
        else if (text[i] === open) { if (depth === 0) break; depth--; }
      }
      if (i < 0) return null;
      let j = i + 1;
      for (depth = 0; j < text.length; j++) {
        if (text[j] === open) depth++;
        else if (text[j] === close) { if (depth === 0) break; depth--; }
      }
      return j < text.length ? [i, j] : null;
    }
    const cur = cm.getCursor(), line = cm.getLine(cur.line), base = cm.indexFromPos(Pos(cur.line, 0));
    const qs = [];
    for (let k = 0; k < line.length; k++) {
      if (line[k] === ch && line[k - 1] !== '\\') qs.push(k);
    }
    for (let k = 0; k + 1 < qs.length; k += 2) {
      if (qs[k] <= cur.ch && cur.ch <= qs[k + 1]) return [base + qs[k], base + qs[k + 1]];
    }
    for (let k = 0; k + 1 < qs.length; k += 2) {                  /* else the next pair on the line */
      if (qs[k] > cur.ch) return [base + qs[k], base + qs[k + 1]];
    }
    return null;
  }

  /* Replace the pair `target` with `next` ([open, close] strings, or ['', '']
     to delete). With an opening bracket as target, the padding inside goes too. */
  function rewritePair(cm, target, next) {
    const p = findPair(cm, target);
    if (!p) return false;
    const text = cm.getValue();
    let [i, j] = p, i2 = i + 1, j2 = j;
    if (OPEN[ALIAS[target] || target]) {
      while (i2 < j2 && text[i2] === ' ') i2++;
      while (j2 > i2 && text[j2 - 1] === ' ') j2--;
    }
    cm.operation(() => {
      cm.replaceRange(next[1], cm.posFromIndex(j2), cm.posFromIndex(j + 1), '+surround');
      cm.replaceRange(next[0], cm.posFromIndex(i), cm.posFromIndex(i2), '+surround');
      cm.setCursor(cm.posFromIndex(i));
    });
    return true;
  }

  function wrapRange(cm, from, to, ch) {
    const [l, r] = wrapPair(ch);
    cm.operation(() => {
      cm.replaceRange(r, to, to, '+surround');
      cm.replaceRange(l, from, from, '+surround');
      cm.setCursor(from);
    });
  }

  /* Some commands need one more key after vim has finished with its own:
     take the next keypress, before vim sees it. Esc cancels. */
  function awaitChar(cm, label, fn) {
    cm.state.fpAwait = { fn: fn };
    if (cm.state.fpOnMode) cm.state.fpOnMode(label);
  }
  function endAwait(cm) {
    cm.state.fpAwait = null;
    if (cm.state.fpOnMode) cm.state.fpOnMode(null);
  }

  /* ------------------------------------------------------------------ */
  /* diagnostics: ]d / [d                                                */
  function jumpDiagnostic(cm, dir) {
    const found = cm.getAllMarks()
      .filter((m) => /CodeMirror-lint-mark/.test(m.className || ''))
      .map((m) => ({ r: m.find(), a: m.__annotation }))
      .filter((x) => x.r)
      .sort((x, y) => CM.cmpPos(x.r.from, y.r.from));
    if (!found.length) { note(cm, 'No diagnostics'); return; }
    const cur = cm.getCursor();
    let pick = dir > 0 ? found.find((x) => CM.cmpPos(x.r.from, cur) > 0)
                       : found.slice().reverse().find((x) => CM.cmpPos(x.r.from, cur) < 0);
    if (!pick) pick = dir > 0 ? found[0] : found[found.length - 1];   /* wrap around */
    cm.setCursor(pick.r.from);
    cm.scrollIntoView(null, 80);
    if (pick.a && pick.a.message) note(cm, pick.a.message);
  }

  function note(cm, text) {
    if (cm.openNotification) {
      const span = document.createElement('span');
      span.textContent = text;
      cm.openNotification(span, { bottom: true, duration: 4000 });
    }
  }

  /* ------------------------------------------------------------------ */
  /* clipboard = unnamedplus                                             */
  /* Yanks and deletes are written to the system clipboard. Text copied
     anywhere else becomes the unnamed register as soon as we can see it: a
     copy/cut on this page, a paste event, or (once the browser allows it) a
     clipboard read when the window or the editor gains focus. A paste then
     stays a plain synchronous `p`, with counts, `.` and macros intact. */
  const clip = { written: null, seq: 0, asked: false };

  function writeClipboard(text) {
    clip.written = text;
    clip.seq++;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
  }

  /* Make `text` (from outside the editor) what p pastes. Text ending in a
     newline is linewise, as Neovim treats it. */
  function adopt(text, force) {
    if (!Vim || text == null || text === '') return;
    if (!force && text === clip.written) return;
    clip.written = text;
    const reg = Vim.getRegisterController().unnamedRegister;
    if (!force && reg.toString() === text) return;
    reg.setText(text, /\n$/.test(text), false);
  }

  function readPermission() {
    if (!navigator.permissions || !navigator.clipboard || !navigator.clipboard.readText) {
      return Promise.resolve('unsupported');
    }
    return navigator.permissions.query({ name: 'clipboard-read' })
      .then((s) => s.state, () => 'unsupported');      /* Firefox: no such permission */
  }

  /* Pull the system clipboard in. `ask` lets the browser show its one-time
     permission prompt; without it we only read when already allowed. */
  function refreshClipboard(ask) {
    return readPermission().then((state) => {
      if (state !== 'granted' && !(ask && state === 'prompt')) return state;
      const seq = clip.seq;
      return navigator.clipboard.readText().then((t) => {
        if (seq === clip.seq) adopt(t, false);          /* a yank since then wins */
        return 'granted';
      }, () => state);
    });
  }

  let globalsWired = false;
  function wireGlobals() {
    if (globalsWired) return;
    globalsWired = true;
    window.addEventListener('focus', () => { if (active && inVim(active)) refreshClipboard(false); });
    const onCopy = (e) => {
      const host = e.target && e.target.closest && e.target.closest('.CodeMirror');
      const t = host && host.CodeMirror ? host.CodeMirror.getSelection()
                                        : String(window.getSelection() || '');
      if (t) setTimeout(() => adopt(t, true), 0);
    };
    document.addEventListener('copy', onCopy, true);
    document.addEventListener('cut', onCopy, true);
  }

  function hookRegisters() {
    if (!Vim) return;
    const rc = Vim.getRegisterController();
    if (rc.__fpHooked) return;
    rc.__fpHooked = true;
    const push = rc.pushText;
    rc.pushText = function (name, op, text, linewise, blockwise) {
      const sel = active && op === 'yank' ? active.listSelections() : null;
      push.apply(this, arguments);
      if (name === '_' || (name && name !== '"' && name !== '+' && name !== '*')) return;
      if (name === '+' || name === '*') linewise = linewise || /\n$/.test(text);
      writeClipboard(linewise && !/\n$/.test(text) ? text + '\n' : text);
      if (sel) flashYank(active, sel);
    };
    /* "+ and "* are the unnamed register, which is the clipboard. */
    const proxy = new Proxy({}, {
      get(_, k) {
        const u = Vim.getRegisterController().unnamedRegister, v = u[k];
        return typeof v === 'function' ? v.bind(u) : v;
      },
      set(_, k, v) { Vim.getRegisterController().unnamedRegister[k] = v; return true; },
    });
    ['+', '*'].forEach((r) => { try { Vim.defineRegister(r, proxy); } catch (e) { /* already */ } });
  }

  function flashYank(cm, sels) {
    const marks = sels.filter((s) => !s.empty())
      .map((s) => cm.markText(s.from(), s.to(), { className: 'fp-yanked' }));
    if (marks.length) setTimeout(() => marks.forEach((m) => m.clear()), 180);
  }

  /* ------------------------------------------------------------------ */
  /* vim definitions (global to the keymap, made once)                   */
  let vimDefined = false;
  function defineVim() {
    if (vimDefined || !Vim) return;
    vimDefined = true;

    defineMotions();

    /* y{motion} puts the cursor at the start of what was yanked (yb, yi(,
       y{), keeps it for yy/yj, follows yk, and goes to column 0 for a
       linewise text object (yip, a multi-line yi{) - as vim does. */
    Vim.defineOperator('yank', (cm, args, ranges, oldAnchor, newHead) => {
      const vim = cm.state.vim, text = cm.getSelection();
      const r = ranges[0];
      let to;
      if (vim.visualMode) {
        to = [vim.sel.anchor, vim.sel.head, r.head, r.anchor].reduce((m, x) => (CM.cmpPos(x, m) < 0 ? x : m));
      } else {
        const start = CM.cmpPos(r.anchor, r.head) <= 0 ? r.anchor : r.head;
        const textObject = /[ia].$/.test(recentKeys);
        if (!args.linewise) to = start;
        else if (textObject) to = Pos(start.line, 0);
        else if (start.line === oldAnchor.line) to = oldAnchor;
        else if (newHead && newHead.line === start.line) to = newHead;
        else to = Pos(start.line, 0);
      }
      const len = (cm.getLine(to.line) || '').length;
      to = Pos(to.line, Math.max(0, Math.min(to.ch, len - 1)));
      Vim.getRegisterController().pushText(args.registerName, 'yank', text, args.linewise, vim.visualBlock);
      return to;
    });

    Vim.defineOperator('fpComment', (cm, args, ranges) => {
      const [a, b] = lineSpan(ranges);
      toggleLines(cm, a, b);
      return Pos(a, firstNonWs(cm, a));
    });
    Vim.mapCommand('gc', 'operator', 'fpComment', {}, {});

    Vim.defineOperator('fpSurround', (cm, args, ranges) => {
      const r = ranges[0];
      let from = CM.cmpPos(r.anchor, r.head) <= 0 ? r.anchor : r.head;
      let to = from === r.anchor ? r.head : r.anchor;
      if (args.linewise) {                       /* yss: the line's text, not its indent */
        const [a, b] = lineSpan(ranges);
        from = Pos(a, firstNonWs(cm, a));
        to = Pos(b, cm.getLine(b).replace(/\s+$/, '').length);
      }
      awaitChar(cm, 'surround with', (ch) => wrapRange(cm, from, to, ch));
      return from;
    });
    /* `ys` and `S` are reached through the key layer below (vim itself would
       read `y` as yank before seeing the `s`). */
    Vim.mapCommand('ys', 'operator', 'fpSurround', {}, { context: 'normal' });
    Vim.mapCommand('S', 'operator', 'fpSurround', {}, { context: 'visual' });

    Vim.defineAction('fpDeleteSurround', (cm, args) => {
      if (!rewritePair(cm, args.selectedCharacter, ['', ''])) note(cm, 'No surrounding ' + args.selectedCharacter);
    });
    Vim.mapCommand('ds<character>', 'action', 'fpDeleteSurround', {}, { isEdit: true, context: 'normal' });

    Vim.defineAction('fpChangeSurround', (cm, args) => {
      const target = args.selectedCharacter;
      if (!findPair(cm, target)) { note(cm, 'No surrounding ' + target); return; }
      awaitChar(cm, 'change ' + target + ' to', (ch) => rewritePair(cm, target, wrapPair(ch)));
    });
    Vim.mapCommand('cs<character>', 'action', 'fpChangeSurround', {}, { context: 'normal' });

    Vim.defineAction('fpDiagnostic', (cm, args) => jumpDiagnostic(cm, args.forward ? 1 : -1));
    Vim.mapCommand(']d', 'action', 'fpDiagnostic', { forward: true }, {});
    Vim.mapCommand('[d', 'action', 'fpDiagnostic', { forward: false }, {});

    Vim.map('Y', 'y$', 'normal');                 /* Neovim's default */
    Vim.map('<C-c>', 'y', 'visual');              /* Ctrl+C copies a selection */
    Vim.defineEx('nohlsearch', 'noh', (cm) => {   /* also clears the panel's highlights */
      cm.execCommand('clearSearch');
      if (cm.state.fpFind) clearHighlights(cm);
    });
  }

  /* ------------------------------------------------------------------ */
  /* motions that land where Neovim lands                                */
  /* CodeMirror's vim gets these wrong: bracket text objects grab the newline
     after `{` and the indent before `}` and don't search forward; `[(` `])`
     `[{` `]}` read the raw cursor, which in visual mode is one past the
     selection; and `}` / `]]` stop on the empty "line" after a file's final
     newline, which vim doesn't have. Checked against nvim (tools/vimtest.py). */
  const PAIRS = { '(': ')', '[': ']', '{': '}', '<': '>' };

  function lastRealLine(cm) {
    const l = cm.lastLine();
    return l > 0 && cm.getLine(l) === '' ? l - 1 : l;
  }

  /* the unmatched `ch` (an opening bracket going back, a closing one going
     forward) from index `at`, or -1 */
  function unmatched(text, at, ch, dir) {
    const other = dir < 0 ? PAIRS[ch] : Object.keys(PAIRS).find((k) => PAIRS[k] === ch);
    let depth = 0;
    for (let i = at + dir; i >= 0 && i < text.length; i += dir) {
      if (text[i] === other) depth++;
      else if (text[i] === ch) { if (depth === 0) return i; depth--; }
    }
    return -1;
  }

  /* the pair of `open` around index `at` (or starting/ending at it): [o, c] */
  function enclosing(text, at, open) {
    const close = PAIRS[open];
    let o;
    if (text[at] === open) o = at;
    else if (text[at] === close) { const m = unmatched(text, at, open, -1); o = m; }
    else o = unmatched(text, at, open, -1);
    if (o < 0) return null;
    const c = unmatched(text, o, close, 1);
    return c < 0 ? null : [o, c];
  }

  function bracketObject(cm, head, args, vim) {
    const open = args.ch, close = PAIRS[open], inner = !!args.inner;
    const text = cm.getValue();
    const visual = vim.visualMode;
    const selFrom = visual ? (CM.cmpPos(vim.sel.anchor, vim.sel.head) <= 0 ? vim.sel.anchor : vim.sel.head) : head;
    const selTo = visual ? (selFrom === vim.sel.anchor ? vim.sel.head : vim.sel.anchor) : head;
    const a = cm.indexFromPos(selFrom), b = cm.indexFromPos(selTo);
    const grow = visual && b > a;                  /* repeat i{ / a{ to grow outward */

    const range = (p) => {
      let s = p[0] + 1, e = p[1];                  /* inner: [s, e) */
      let linewise = false;
      if (inner) {
        const sPos = cm.posFromIndex(s), ePos = cm.posFromIndex(e);
        const afterOpen = cm.getLine(sPos.line).slice(sPos.ch);
        const beforeClose = cm.getLine(ePos.line).slice(0, ePos.ch);
        if (sPos.line < ePos.line && /^\s*$/.test(afterOpen)) s = cm.indexFromPos(Pos(sPos.line + 1, 0));
        if (sPos.line < ePos.line && /^\s*$/.test(beforeClose)) {
          e = cm.indexFromPos(Pos(ePos.line, 0)) - 1;          /* through the previous line's newline */
          linewise = /^\s*$/.test(afterOpen);
          e++;
        }
        if (e < s) e = s;
      } else { s = p[0]; e = p[1] + 1; }
      return { s, e, linewise };
    };

    let found = null, at = a;
    for (let guard = 0; guard < 200; guard++) {
      const p = enclosing(text, at, open);
      if (!p) break;
      const r = range(p);
      if (!grow || (r.s <= a && r.e - 1 >= b && (r.s < a || r.e - 1 > b))) { found = r; break; }
      if (p[0] === 0) break;
      at = p[0] - 1;
    }
    if (!found && !grow) {                         /* not inside one: the next pair forward */
      const o = text.indexOf(open, a + 1);
      const c = o >= 0 ? unmatched(text, o, close, 1) : -1;
      if (c >= 0) found = range([o, c]);
    }
    if (!found) return null;
    if (visual) {
      if (found.e <= found.s) return null;        /* empty inner: vim leaves the selection */
      return [cm.posFromIndex(found.s), cm.posFromIndex(found.e - 1)];
    }
    if (found.linewise) {
      args.linewise = true;
      const sp = cm.posFromIndex(found.s), ep = cm.posFromIndex(found.e - 1);
      return [Pos(sp.line, 0), Pos(ep.line, 0)];
    }
    return [cm.posFromIndex(found.s), cm.posFromIndex(found.e)];
  }

  /* vim's rule for an exclusive motion under an operator that ends in
     column 0 of a later line: the end moves back to the end of the previous
     line, and if the start is at or before the first non-blank the whole
     thing is linewise (so d} and d]} take whole lines, not a dangling
     newline). */
  function exclusiveEnd(cm, head, to, args, input) {
    if (!input || !input.operator || to.ch !== 0 || to.line <= head.line) return to;
    if (head.ch <= firstNonWs(cm, head.line)) {
      args.linewise = true;
      return Pos(to.line - 1, 0);
    }
    return Pos(to.line - 1, cm.getLine(to.line - 1).length);
  }

  function defineMotions() {
    /* { and }: to the next empty line (whitespace-only lines are not breaks) */
    Vim.defineMotion('moveByParagraph', (cm, head, args, vim, input) => {
      const last = lastRealLine(cm), fwd = !!args.forward;
      const empty = (l) => cm.getLine(l) === '';
      let line = Math.min(head.line, last), atEnd = false, atTop = false;
      for (let n = args.repeat || 1; n > 0; n--) {
        /* from an empty line, skip the run of empties, then the paragraph;
           running off the end is only allowed on the last count */
        if (fwd) {
          if (atEnd) return null;
          let l = line;
          while (l <= last && empty(l)) l++;
          while (l <= last && !empty(l)) l++;
          if (l > last) { line = last; atEnd = true; } else line = l;
        } else {
          if (atTop) return null;
          let l = line;
          while (l >= 0 && empty(l)) l--;
          while (l >= 0 && !empty(l)) l--;
          if (l < 0) { line = 0; atTop = true; } else line = l;
        }
      }
      if (fwd && atEnd) {
        const len = cm.getLine(last).length;
        const pending = input && input.operator;
        return Pos(last, pending ? len : Math.max(0, len - 1));
      }
      return fwd ? exclusiveEnd(cm, head, Pos(line, 0), args, input) : Pos(line, 0);
    });

    /* ]] ][ [[ []: a `{` or `}` in column 0, else the first / last line */
    Vim.defineMotion('fpSection', (cm, head, args) => {
      const last = lastRealLine(cm), fwd = !!args.forward, ch = args.ch;
      let line = head.line;
      for (let n = args.repeat || 1; n > 0; n--) {
        let l = line + (fwd ? 1 : -1);
        while (l >= 0 && l <= last && cm.getLine(l).charAt(0) !== ch) l += fwd ? 1 : -1;
        if (l < 0 || l > last) {
          if (n > 1) return null;            /* ran out before the count did */
          line = fwd ? last : 0; break;
        }
        line = l;
      }
      if (cm.getLine(line).charAt(0) === ch) return Pos(line, 0);
      return fwd ? Pos(line, firstNonWs(cm, line)) : Pos(0, 0);
    });
    [[']]', true, '{'], ['][', true, '}'], ['[[', false, '{'], ['[]', false, '}']].forEach(([k, f, c]) =>
      Vim.mapCommand(k, 'motion', 'fpSection', { forward: f, ch: c, toJumplist: true }, {}));

    /* [( [{ ]) ]}: the unmatched bracket around the cursor; no move if none */
    Vim.defineMotion('fpUnmatched', (cm, head, args, vim, input) => {
      const text = cm.getValue();
      let at = cm.indexFromPos(head);
      for (let n = args.repeat || 1; n > 0; n--) {
        const i = unmatched(text, at, args.ch, args.fwd ? 1 : -1);
        if (i < 0) return n === (args.repeat || 1) ? null : cm.posFromIndex(at);
        at = i;
      }
      return args.fwd ? exclusiveEnd(cm, head, cm.posFromIndex(at), args, input) : cm.posFromIndex(at);
    });
    [['[(', false, '('], ['[{', false, '{'], ['])', true, ')'], [']}', true, '}']].forEach(([k, f, c]) =>
      Vim.mapCommand(k, 'motion', 'fpUnmatched', { fwd: f, ch: c, toJumplist: true }, {}));

    /* i( a( ib ab i[ a[ i{ a{ iB aB i< a< (and the closing-bracket spellings) */
    Vim.defineMotion('fpBracketObject', bracketObject);
    const names = { '(': '(', ')': '(', b: '(', '[': '[', ']': '[', '{': '{', '}': '{', B: '{', '<': '<', '>': '<' };
    Object.keys(names).forEach((k) => {
      Vim.mapCommand('i' + k, 'motion', 'fpBracketObject', { inner: true, ch: names[k] }, {});
      Vim.mapCommand('a' + k, 'motion', 'fpBracketObject', { inner: false, ch: names[k] }, {});
    });
  }

  /* Keys vim can't express on its own, seen before vim on the input field:
     the char after ys/cs/S, `ds`/`cs`/`ys` (vim would take d, c, y as an
     operator and never see the s), and the first `p` before the clipboard
     permission is settled. */
  function keyLayer(cm) {
    const input = cm.getInputField();
    input.addEventListener('keydown', (e) => {
      const wait = cm.state.fpAwait;
      if (wait) {
        if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
        e.preventDefault(); e.stopImmediatePropagation();
        endAwait(cm);
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) wait.fn(e.key);
        return;
      }
      if (!vimCommandMode(cm) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length === 1) recentKeys = (recentKeys + e.key).slice(-6);
      const vim = cm.state.vim, st = vim.inputState;
      if (e.key === 's' && !vim.visualMode && st.operator && !st.motion && !st.keyBuffer &&
          !st.operatorShortcut && /^(delete|change|yank)$/.test(st.operator)) {
        e.preventDefault(); e.stopImmediatePropagation();
        const key = st.operator.charAt(0) + 's';
        Vim.handleKey(cm, '<Esc>');
        Vim.handleKey(cm, key);
        return;
      }
      if ((e.key === 'p' || e.key === 'P') && !clip.asked && !st.operator && !st.keyBuffer) {
        clip.asked = true;              /* ask once; the read itself needs this keypress */
        readPermission().then((state) => {
          if (state === 'prompt') refreshClipboard(true);
        });
      }
    }, true);

    /* Ctrl+Shift+V (or a right-click paste) in normal / visual mode: put the
       pasted text in the register and paste it the vim way, not as raw input. */
    input.addEventListener('paste', (e) => {
      if (!vimCommandMode(cm) || !e.clipboardData) return;
      const t = e.clipboardData.getData('text/plain');
      e.preventDefault(); e.stopImmediatePropagation();
      if (!t) return;
      adopt(t, true);
      Vim.handleKey(cm, 'p');
    }, true);

    cm.on('focus', () => {
      active = cm;
      if (inVim(cm)) refreshClipboard(false);
    });
    cm.on('blur', () => { if (cm.state.fpAwait) endAwait(cm); });
  }

  /* ------------------------------------------------------------------ */
  /* find & replace panel                                                */
  const last = { query: '', replace: '', caseSensitive: false, word: false, regex: false };

  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function buildRegex(o) {
    if (!o.query) return { re: null };
    let src = o.regex ? o.query : escapeRe(o.query);
    if (o.word) src = '(?<![\\w$])(?:' + src + ')(?![\\w$])';
    try {
      return { re: new RegExp(src, 'gm' + (o.caseSensitive ? '' : 'i') + (o.regex ? 'u' : '')) };
    } catch (err) {
      return { re: null, error: err.message.replace(/^Invalid regular expression: /, '') };
    }
  }

  /* The replacement for one match: $1..$99, $<name>, $& and $$ in regex
     mode; literal text otherwise. */
  function expand(rep, m, regex) {
    if (!regex) return rep;
    return rep.replace(/\$(\$|&|<([^>]+)>|\d{1,2})/g, (all, tok, name) => {
      if (tok === '$') return '$';
      if (tok === '&') return m[0];
      if (name != null) return (m.groups && m.groups[name]) || '';
      const n = parseInt(tok, 10);
      return n < m.length ? (m[n] || '') : all;
    }).replace(/\\n/g, '\n').replace(/\\t/g, '\t');
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function makePanel(cm) {
    const box = el('div', 'fp-find');
    box.setAttribute('role', 'search');
    const row1 = el('div', 'fp-find-row'), row2 = el('div', 'fp-find-row fp-find-rep');
    const q = el('input', 'fp-find-q'); q.placeholder = 'Find'; q.spellcheck = false;
    const count = el('span', 'fp-find-count');
    const tog = (label, key, title) => {
      const b = el('button', 'fp-find-tog', label);
      b.type = 'button'; b.title = title; b.dataset.key = key;
      return b;
    };
    const bCase = tog('Aa', 'caseSensitive', 'Match case (Alt+C)');
    const bWord = tog('ab', 'word', 'Whole word (Alt+W)');
    const bRe = tog('.*', 'regex', 'Regular expression (Alt+R)');
    const bSel = tog('≣', 'inSel', 'Only inside the selection (Alt+L)');
    const btn = (label, title) => { const b = el('button', 'fp-find-btn', label); b.type = 'button'; b.title = title; return b; };
    const bPrev = btn('↑', 'Previous match (Shift+Enter)');
    const bNext = btn('↓', 'Next match (Enter)');
    const bClose = btn('✕', 'Close (Esc)');
    const r = el('input', 'fp-find-r'); r.placeholder = 'Replace'; r.spellcheck = false;
    const bOne = btn('Replace', 'Replace this match and go to the next (Enter)');
    const bAll = btn('All', 'Replace every match (Ctrl+Alt+Enter)');
    const bTog = btn('›', 'Toggle replace (Ctrl+H)'); bTog.classList.add('fp-find-expand');
    row1.append(bTog, q, count, bCase, bWord, bRe, bSel, bPrev, bNext, bClose);
    row2.append(r, bOne, bAll);
    box.append(row1, row2);
    cm.getWrapperElement().appendChild(box);

    const st = {
      box, q, r, count, bCase, bWord, bRe, bSel, bTog,
      matches: [], cur: -1, hitMarks: null, curMark: null, scope: null, inSel: false,
    };
    cm.state.fpFind = st;

    const syncToggles = () => {
      bCase.classList.toggle('on', last.caseSensitive);
      bWord.classList.toggle('on', last.word);
      bRe.classList.toggle('on', last.regex);
      bSel.classList.toggle('on', st.inSel);
      bSel.disabled = !st.scope;
    };
    st.syncToggles = syncToggles;
    const flip = (key) => {
      if (key === 'inSel') { if (st.scope) st.inSel = !st.inSel; }
      else last[key] = !last[key];
      syncToggles(); search(cm, true);
    };
    [bCase, bWord, bRe, bSel].forEach((b) => b.addEventListener('click', () => { flip(b.dataset.key); q.focus(); }));
    bPrev.addEventListener('click', () => step(cm, -1));
    bNext.addEventListener('click', () => step(cm, 1));
    bClose.addEventListener('click', () => closePanel(cm));
    bOne.addEventListener('click', () => replaceOne(cm));
    bAll.addEventListener('click', () => replaceAll(cm));
    bTog.addEventListener('click', () => { setReplace(cm, !box.classList.contains('with-replace')); });
    q.addEventListener('input', () => { last.query = q.value; search(cm, true); });
    r.addEventListener('input', () => { last.replace = r.value; });

    const keys = (e, inReplace) => {
      const k = e.key;
      if (k === 'Escape') { e.preventDefault(); closePanel(cm); return; }
      if (e.altKey && !e.ctrlKey) {
        const map = { c: 'caseSensitive', w: 'word', r: 'regex', l: 'inSel' };
        const key = map[k.toLowerCase()];
        if (key) { e.preventDefault(); flip(key); return; }
      }
      if (k === 'Enter') {
        e.preventDefault();
        if (inReplace && e.ctrlKey && e.altKey) replaceAll(cm);
        else if (inReplace) replaceOne(cm);
        else step(cm, e.shiftKey ? -1 : 1);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (k === 'h' || k === 'H')) { e.preventDefault(); setReplace(cm, true); r.focus(); r.select(); return; }
      if ((e.ctrlKey || e.metaKey) && (k === 'f' || k === 'F')) { e.preventDefault(); q.focus(); q.select(); return; }
      e.stopPropagation();          /* typing here is not a page shortcut */
    };
    q.addEventListener('keydown', (e) => keys(e, false));
    r.addEventListener('keydown', (e) => keys(e, true));

    let timer = null;
    cm.on('changes', (c, changes) => {
      /* our own replacements re-search themselves; this is for typing */
      if (!box.classList.contains('open') || changes.every((ch) => ch.origin === '+replace')) return;
      clearTimeout(timer);
      timer = setTimeout(() => search(cm, false), 120);
    });
    return st;
  }

  function setReplace(cm, on) {
    const st = cm.state.fpFind;
    const ro = cm.getOption('readOnly');
    st.box.classList.toggle('with-replace', !!on && !ro);
    st.bTog.textContent = on && !ro ? '⌄' : '›';
  }

  function clearHighlights(cm) {
    const st = cm.state.fpFind;
    if (!st) return;
    if (st.hitMarks) { st.hitMarks.forEach((mk) => mk.clear()); st.hitMarks = null; }
    if (st.curMark) { st.curMark.clear(); st.curMark = null; }
  }

  /* Recompute every match. `jump` moves to the first match at or after the
     cursor (as you type); otherwise the current index is kept. */
  function search(cm, jump) {
    const st = cm.state.fpFind;
    clearHighlights(cm);
    st.matches = [];
    const { re, error } = buildRegex({ query: st.q.value, caseSensitive: last.caseSensitive, word: last.word, regex: last.regex });
    st.box.classList.toggle('bad', !!error);
    st.q.title = error || '';
    if (!re) { st.cur = -1; st.count.textContent = error ? 'bad pattern' : ''; return; }
    const text = cm.getValue();
    let lo = 0, hi = text.length;
    if (st.inSel && st.scope) { lo = cm.indexFromPos(st.scope.from); hi = cm.indexFromPos(st.scope.to); }
    re.lastIndex = lo;
    let m;
    while ((m = re.exec(text)) && m.index < hi) {
      if (m[0] === '') { re.lastIndex++; continue; }       /* skip empty matches */
      if (m.index + m[0].length > hi) break;
      st.matches.push({ from: m.index, to: m.index + m[0].length, m: m });
      if (st.matches.length >= 20000) break;
    }
    /* highlight with marks: exactly the matches found, multi-line ones too */
    cm.operation(() => {
      st.hitMarks = st.matches.slice(0, 3000).map((x) =>
        cm.markText(cm.posFromIndex(x.from), cm.posFromIndex(x.to), { className: 'fp-find-hit' }));
    });
    if (!st.matches.length) { st.cur = -1; paintCount(cm); return; }
    if (jump || st.cur < 0 || st.cur >= st.matches.length) {
      const at = cm.indexFromPos(jump ? st.origin : cm.getCursor('from'));
      st.cur = st.matches.findIndex((x) => x.from >= at);
      if (st.cur < 0) st.cur = 0;
    }
    select(cm, jump);
  }

  function paintCount(cm) {
    const st = cm.state.fpFind;
    st.count.textContent = st.matches.length
      ? (st.cur + 1) + ' of ' + st.matches.length + (st.matches.length >= 20000 ? '+' : '')
      : (st.q.value ? 'No results' : '');
    st.box.classList.toggle('none', !!st.q.value && !st.matches.length);
  }

  /* Show the current match: selected in the editor (unless that would throw
     vim into visual mode), marked, and scrolled into view. */
  function select(cm, quiet) {
    const st = cm.state.fpFind;
    if (st.curMark) { st.curMark.clear(); st.curMark = null; }
    const x = st.matches[st.cur];
    if (x) {
      const from = cm.posFromIndex(x.from), to = cm.posFromIndex(x.to);
      st.curMark = cm.markText(from, to, { className: 'fp-find-cur' });
      if (inVim(cm)) cm.setCursor(from); else cm.setSelection(from, to);
      cm.scrollIntoView({ from, to }, 60);
    }
    paintCount(cm);
  }

  function step(cm, dir) {
    const st = cm.state.fpFind;
    if (!st || !st.matches.length) return false;
    st.cur = (st.cur + dir + st.matches.length) % st.matches.length;
    select(cm);
    return true;
  }

  function replaceOne(cm) {
    const st = cm.state.fpFind;
    if (cm.getOption('readOnly') || !st.matches.length) return;
    const x = st.matches[st.cur];
    const out = expand(st.r.value, x.m, last.regex);
    const idx = st.cur;
    cm.replaceRange(out, cm.posFromIndex(x.from), cm.posFromIndex(x.to), '+replace');
    /* keep the scope covering the same text */
    if (st.scope) st.scope.to = cm.posFromIndex(cm.indexFromPos(st.scope.to) + out.length - (x.to - x.from));
    st.origin = cm.posFromIndex(x.from + out.length);
    search(cm, true);
    if (st.matches.length && st.cur < 0) st.cur = Math.min(idx, st.matches.length - 1);
  }

  function replaceAll(cm) {
    const st = cm.state.fpFind;
    if (cm.getOption('readOnly') || !st.matches.length) return;
    const list = st.matches.slice();
    cm.operation(() => {
      for (let i = list.length - 1; i >= 0; i--) {
        const x = list[i];
        cm.replaceRange(expand(st.r.value, x.m, last.regex), cm.posFromIndex(x.from), cm.posFromIndex(x.to), '+replace');
      }
    });
    st.origin = cm.getCursor();
    search(cm, false);
    st.count.textContent = 'Replaced ' + list.length;
  }

  function openPanel(cm, withReplace) {
    const st = cm.state.fpFind || makePanel(cm);
    const sel = cm.getSelection();
    const multi = sel.indexOf('\n') >= 0;
    /* a one-line selection or the word under the cursor seeds the query;
       a multi-line selection becomes the scope instead */
    let seed = '';
    if (sel && !multi) seed = sel;
    else if (!sel) {
      const w = cm.findWordAt(cm.getCursor());
      const word = cm.getRange(w.anchor, w.head);
      if (/^[\w$]+$/.test(word) && !st.box.classList.contains('open')) seed = word;
    }
    st.scope = multi ? { from: cm.getCursor('from'), to: cm.getCursor('to') } : null;
    st.inSel = !!st.scope;
    st.origin = cm.getCursor('from');
    if (seed) { st.q.value = seed; last.query = seed; if (last.regex) st.q.value = last.query = escapeRe(seed); }
    else if (!st.q.value) st.q.value = last.query;
    if (!st.r.value) st.r.value = last.replace;
    if (inVim(cm) && cm.state.vim.visualMode) Vim.exitVisualMode(cm, true);
    st.box.classList.add('open');
    setReplace(cm, withReplace);
    st.syncToggles();
    search(cm, true);
    const target = withReplace && st.q.value ? st.r : st.q;
    target.focus(); target.select();
  }

  function closePanel(cm) {
    const st = cm.state.fpFind;
    if (!st) return;
    st.box.classList.remove('open');
    clearHighlights(cm);
    const x = st.matches[st.cur];
    cm.focus();
    if (x) cm.setCursor(cm.posFromIndex(x.from));
  }

  /* Ctrl+G / Shift+Ctrl+G and F3: walk the last search without the panel. */
  function findNext(cm, dir) {
    const st = cm.state.fpFind;
    if (!st || !st.q.value) return false;
    if (!st.box.classList.contains('open')) { st.origin = cm.getCursor(); search(cm, false); }
    return step(cm, dir);
  }

  /* ------------------------------------------------------------------ */
  function attach(cm, opts) {
    opts = opts || {};
    if (opts.onMode) cm.state.fpOnMode = opts.onMode;
    wireGlobals();
    defineVim();
    hookRegisters();
    keyLayer(cm);
    if (!active) active = cm;
  }

  return {
    attach: attach,
    find: (cm, withReplace) => openPanel(cm, !!withReplace),
    findNext: findNext,
    close: closePanel,
    /* exposed for tests */
    _toggleLines: toggleLines, _findPair: findPair, _expand: expand, _buildRegex: buildRegex, _adopt: adopt,
  };
})();
