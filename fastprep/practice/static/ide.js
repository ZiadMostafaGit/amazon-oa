/* ide.js — the editor's language server features for Rust (rust-analyzer),
 * Go (gopls), Java (jdtls) and Python (pyright), each kept running on the
 * server (rustide.py, lsp.py, idespecs.py):
 *
 *   completion   typed, from the real types: methods of what `.` is on,
 *                fields, paths, and names not imported yet (with their import
 *                added for you). Filtered as you type, refreshed behind.
 *   signature    the parameter list of the call you are typing, the current
 *                argument in bold.
 *   hover        the type and docs of the name under the mouse (after a
 *                pause), or under the cursor with K in Vim.
 *   quick fix    Ctrl+. : the exact fixes for the diagnostics on this line
 *                (compiler, Clippy, ruff...), then the server's own fixes and
 *                refactorings here.
 *   definition   gd in Vim (F12 otherwise) jumps to where a name is defined.
 *
 * Every request is best-effort: when a server is starting or slow,
 * completion falls back to the editor's own completer.
 */
'use strict';

window.IDE = (function () {
  const MATCH_OK = /[A-Za-z_0-9]/;

  function wordStart(line, ch) {
    let st = ch;
    while (st && MATCH_OK.test(line.charAt(st - 1))) st--;
    return st;
  }

  /* 0 exact-case prefix, 1 any-case prefix, 2 subsequence; -1 no match */
  function score(prefix, name) {
    if (!prefix) return 0;
    if (name.startsWith(prefix)) return 0;
    const lp = prefix.toLowerCase(), ln = name.toLowerCase();
    if (ln.startsWith(lp)) return 1;
    if (ln.charAt(0) !== lp.charAt(0)) return -1;
    let j = 0;
    for (let i = 0; i < ln.length && j < lp.length; i++) if (ln.charAt(i) === lp.charAt(j)) j++;
    return j === lp.length ? 2 : -1;
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  /* the servers' markdown, the parts that matter: code blocks, `code`,
     paragraphs. Links keep their text. */
  function md(text) {
    const out = [];
    const parts = String(text || '').split(/```(\w*)\n?/);
    for (let i = 0; i < parts.length; i++) {
      if (i % 2 === 1) continue;                   /* the fence's language */
      const body = parts[i];
      if (!body.trim()) continue;
      if (i > 0 && (i / 2) % 2 === 1) {
        out.push('<pre>' + esc(body.replace(/\n+$/, '')) + '</pre>');
      } else {
        body.split(/\n\s*\n/).forEach((p) => {
          if (!p.trim() || /^---+$/.test(p.trim())) return;
          let h = esc(p.trim())
            .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
            .replace(/\[`([^`]+)`\]/g, '`$1`')
            .replace(/`([^`]+)`/g, '<code>$1</code>')
            .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
          out.push('<p>' + h + '</p>');
        });
      }
    }
    return out.join('');
  }

  /* apply [{from:[l,c], to:[l,c], text}] bottom-up, so earlier ones stay put */
  function applyEdits(cm, edits) {
    const sorted = edits.slice().sort((a, b) => (b.from[0] - a.from[0]) || (b.from[1] - a.from[1]));
    cm.operation(() => {
      for (const e of sorted) {
        cm.replaceRange(e.text, CodeMirror.Pos(e.from[0], e.from[1]), CodeMirror.Pos(e.to[0], e.to[1]), '+lsp');
      }
    });
  }

  function insertUse(cm, use) {
    /* fallback when resolve fails: `use a::b::C;` after the last top-level use */
    const line = use.replace(/^use\s+/, '').replace(/;?\s*$/, '');
    if (!line) return;
    let at = 0;
    for (let i = 0; i < Math.min(cm.lineCount(), 200); i++) {
      if (/^use\s/.test(cm.getLine(i))) at = i + 1;
    }
    cm.replaceRange('use ' + line + ';\n', CodeMirror.Pos(at, 0), null, '+lsp');
  }

  function attach(cm, call, opts) {
    opts = opts || {};
    const st = { cache: null, seq: 0, hoverTimer: null, tip: null, sig: null, sigTimer: null, docEl: null, docGen: 0 };
    cm.state.lsp = st;

    /* ------------------------------------------------------------ completion */
    function build(res, cur, prefix, from) {
      const list = [];
      for (const it of res.items) {
        const sc = score(prefix, it.filter || it.label);
        if (sc < 0) continue;
        list.push({ it, sc });
      }
      const name = (it) => it.filter || it.label;
      list.sort((a, b) => (a.sc - b.sc) ||
                (a.it.sort < b.it.sort ? -1 : a.it.sort > b.it.sort ? 1 : 0) ||
                (name(a.it).length - name(b.it).length) ||
                (a.it.label < b.it.label ? -1 : a.it.label > b.it.label ? 1 : 0));
      if (!list.length) return null;
      const fromPos = CodeMirror.Pos(cur.line, from);
      const hints = list.slice(0, 80).map(({ it }) => ({
        text: it.text, displayText: it.label, item: it,
        className: it.deprecated ? 'lsp-deprecated' : '',
        hint: (cm2) => pick(cm2, it, res),
        render(el) {
          const k = document.createElement('span');
          k.className = 'lsp-kind lsp-k-' + (it.kind || 'x');
          k.textContent = (it.kind || '').slice(0, 2);
          el.appendChild(k);
          el.appendChild(document.createTextNode(it.label));
          const extra = it.import ? it.import : it.detail;
          if (extra) {
            const d = document.createElement('span');
            d.className = 'hk lsp-detail';
            d.textContent = extra.length > 48 ? extra.slice(0, 46) + '…' : extra;
            el.appendChild(d);
          }
        },
      }));
      const data = { list: hints, from: fromPos, to: cur };
      CodeMirror.on(data, 'select', (h, node) => showDoc(h && h.item, node, res));
      CodeMirror.on(data, 'close', () => hideDoc());
      return data;
    }

    function pick(cm2, it, res) {
      const cur = cm2.getCursor(), line = cm2.getLine(cur.line);
      const from = it.from && it.from[0] === cur.line ? Math.min(it.from[1], cur.ch) : wordStart(line, cur.ch);
      let to = cur.ch;
      while (to < line.length && MATCH_OK.test(line.charAt(to))) to++;      /* the rest of the word */
      /* don't double the parentheses when they are already typed */
      let text = it.text, cursorAt = it.cursor;
      if (/\(\);?$/.test(text) && line.charAt(to) === '(') {
        text = text.replace(/\(\);?$/, '');
        cursorAt = null;
      }
      cm2.operation(() => {
        cm2.replaceRange(text, CodeMirror.Pos(cur.line, from), CodeMirror.Pos(cur.line, to), 'complete');
        if (cursorAt != null) {
          const base = cm2.indexFromPos(CodeMirror.Pos(cur.line, from));
          cm2.setCursor(cm2.posFromIndex(base + cursorAt));
        }
        /* edits above the line we replaced (an import) are still where they were */
        const above = (it.edits || []).filter((e) => e.from[0] < cur.line);
        if (above.length) applyEdits(cm2, above);
      });
      if (it.resolve) {
        call('resolve', { code: res.code, item: it.resolve }).then((r) => {
          const edits = (r && r.edits || []).filter((e) => e.from[0] < cur.line);
          if (edits.length) applyEdits(cm2, edits);
          else if (it.import && opts.lang === 'rust') insertUse(cm2, it.import);
        }).catch(() => { if (it.import && opts.lang === 'rust') insertUse(cm2, it.import); });
      }
      if (cursorAt != null && /\($/.test(text.slice(0, cursorAt))) setTimeout(() => signature(cm2), 0);
    }

    function lspHint(cm2, callback) {
      const cur = cm2.getCursor(), line = cm2.getLine(cur.line);
      const from = wordStart(line, cur.ch), prefix = line.slice(from, cur.ch);
      if (/^\d/.test(prefix)) return callback(null);
      const before = line.slice(0, from);
      const c = st.cache;
      let answered = false;
      /* the last answer, filtered for what has been typed since: instant */
      if (c && c.line === cur.line && c.from === from && c.before === before) {
        const quick = build(c.res, cur, prefix, from);
        if (quick) { callback(quick); answered = true; }
      }
      const seq = ++st.seq, code = cm2.getValue();
      const local = () => (opts.fallback ? opts.fallback(cm2) : null);
      const timer = setTimeout(() => {
        if (!answered && seq === st.seq) { answered = true; callback(local()); }
      }, 1500);
      call('complete', { code, line: cur.line, ch: cur.ch }).then((res) => {
        clearTimeout(timer);
        if (seq !== st.seq) return;
        if (!res || !res.items) { if (!answered) callback(local()); return; }
        res.code = code;
        st.cache = { line: cur.line, from, before, res };
        const now = cm2.getCursor();
        if (now.line !== cur.line) return;
        const nowLine = cm2.getLine(now.line), nowFrom = wordStart(nowLine, now.ch);
        if (nowFrom !== from) return;
        callback(build(res, now, nowLine.slice(nowFrom, now.ch), from) || (answered ? null : local()));
        answered = true;
      }).catch(() => { clearTimeout(timer); if (!answered && seq === st.seq) callback(local()); });
    }
    lspHint.async = true;

    function showDoc(it, node, res) {
      hideDoc();
      if (!it || !node) return;
      /* some servers (pyright) only give the signature and docs on request */
      if (!it.doc && it.resolve && !it.resolved && res) {
        it.resolved = true;
        const gen = ++st.docGen;
        call('resolve', { code: res.code, item: it.resolve, docOnly: true }).then((r) => {
          if (!r) return;
          if (r.detail && !it.detail) it.detail = r.detail;
          if (r.doc) it.doc = r.doc;
          if (gen === st.docGen && node.isConnected && node.classList.contains('CodeMirror-hint-active')) showDoc(it, node, null);
        }).catch(() => {});
      }
      if (!it.doc && !it.detail) return;
      const list = node.parentNode;
      if (!list) return;
      const box = document.createElement('div');
      box.className = 'lsp-doc';
      box.innerHTML = (it.detail ? '<pre>' + esc(it.detail) + '</pre>' : '') +
                      (it.import ? '<p class="lsp-muted">' + esc(it.import) + ' (added when you pick it)</p>' : '') +
                      (it.doc ? md(it.doc) : '');
      document.body.appendChild(box);
      const r = list.getBoundingClientRect();
      const w = 360;
      let left = r.right + 4;
      if (left + w > window.innerWidth - 8) left = Math.max(8, r.left - w - 4);
      box.style.left = left + window.scrollX + 'px';
      box.style.top = r.top + window.scrollY + 'px';
      st.docEl = box;
    }
    function hideDoc() { if (st.docEl) { st.docEl.remove(); st.docEl = null; } }

    /* ------------------------------------------------------------ tooltips */
    function tooltip(html, pos, cls) {
      hideTip();
      const t = document.createElement('div');
      t.className = 'lsp-tip ' + (cls || '');
      t.innerHTML = html;
      document.body.appendChild(t);
      const c = cm.charCoords(pos, 'page');
      const h = t.offsetHeight;
      t.style.left = Math.max(8, Math.min(c.left, window.innerWidth - t.offsetWidth - 8)) + 'px';
      t.style.top = (c.top - h - 4 > window.scrollY ? c.top - h - 4 : c.bottom + 4) + 'px';
      st.tip = t;
      return t;
    }
    function hideTip() { if (st.tip) { st.tip.remove(); st.tip = null; } }

    function hover(pos, fromKey) {
      const line = cm.getLine(pos.line) || '';
      if (!MATCH_OK.test(line.charAt(pos.ch)) && !MATCH_OK.test(line.charAt(pos.ch - 1))) return;
      call('hover', { code: cm.getValue(), line: pos.line, ch: pos.ch }).then((r) => {
        if (r && r.hover && r.hover.trim()) tooltip(md(r.hover), pos, 'lsp-hover');
        else if (fromKey) tooltip('<p class="lsp-muted">nothing known about this</p>', pos, 'lsp-hover');
      }).catch(() => {});
    }

    const wrap = cm.getWrapperElement();
    wrap.addEventListener('mousemove', (e) => {
      clearTimeout(st.hoverTimer);
      if (st.tip && st.tip.classList.contains('lsp-hover') && !st.tip.contains(e.target)) hideTip();
      if (cm.state.completionActive) return;
      st.hoverTimer = setTimeout(() => {
        const pos = cm.coordsChar({ left: e.clientX, top: e.clientY }, 'window');
        const c = cm.charCoords(pos, 'window');
        if (Math.abs(c.top - e.clientY) > 30 || e.clientX > c.right + 12) return;   /* past the text */
        /* a lint mark here shows its own tooltip */
        if (cm.findMarksAt(pos).some((m) => m.__annotation)) return;
        hover(pos, false);
      }, 650);
    });
    wrap.addEventListener('mouseleave', () => { clearTimeout(st.hoverTimer); });
    cm.on('keydown', (c, e) => { if (e.key === 'Escape') { hideTip(); hideSig(); } else if (st.tip && st.tip.classList.contains('lsp-hover')) hideTip(); });
    cm.on('scroll', () => { hideTip(); hideSig(); hideDoc(); });
    cm.on('blur', () => { hideSig(); });

    /* ------------------------------------------------------------ signature */
    let sigGen = 0;
    function hideSig() { sigGen++; if (st.sig) { st.sig.remove(); st.sig = null; } }
    function signature(c) {
      const cur = c.getCursor(), gen = ++sigGen;
      call('signature', { code: c.getValue(), line: cur.line, ch: cur.ch }).then((r) => {
        if (gen !== sigGen) return;                   /* closed, or asked again since */
        const s = r && r.signature;
        if (!s || !s.label) { if (st.sig) { st.sig.remove(); st.sig = null; } return; }
        let html = esc(s.label);
        const p = s.params && s.active != null ? s.params[s.active] : null;
        if (p && p.length === 2) {
          html = esc(s.label.slice(0, p[0])) + '<b>' + esc(s.label.slice(p[0], p[1])) + '</b>' + esc(s.label.slice(p[1]));
        }
        if (st.sig) st.sig.remove();
        const t = document.createElement('div');
        t.className = 'lsp-tip lsp-sig';
        t.innerHTML = '<pre>' + html + '</pre>' + (s.doc ? md(s.doc) : '');
        document.body.appendChild(t);
        const now = c.getCursor();
        const co = c.charCoords(now, 'page');
        t.style.left = Math.max(8, Math.min(co.left - 20, window.innerWidth - t.offsetWidth - 8)) + 'px';
        t.style.top = Math.max(window.scrollY + 4, co.top - t.offsetHeight - 4) + 'px';
        st.sig = t;
      }).catch(() => { if (gen === sigGen) hideSig(); });
    }
    /* on the key, not inputRead: auto-closed brackets insert `()` without one */
    cm.on('keyup', (c, e) => {
      if (e.key === '(' || e.key === ',') signature(c);
      else if (e.key === ')') hideSig();
    });
    cm.on('cursorActivity', (c) => {
      if (!st.sig) return;
      clearTimeout(st.sigTimer);
      st.sigTimer = setTimeout(() => signature(c), 200);
    });

    /* ------------------------------------------------------------ quick fix */
    function quickFix(c) {
      const cur = c.getCursor();
      const fixes = [];
      const lint = c.state.lint;
      const seen = new Set();
      if (lint && lint.marked) {
        const near = lint.marked.map((m) => ({ m, a: m.__annotation, r: m.find() }))
          .filter((x) => x.a && x.r && x.a.fixes && x.a.fixes.length &&
                         x.r.from.line <= cur.line && x.r.to.line >= cur.line)
          .sort((x, y) => Math.abs(x.r.from.ch - cur.ch) - Math.abs(y.r.from.ch - cur.ch));
        for (const x of near) {
          for (const f of x.a.fixes) {
            if (seen.has(f.title)) continue;
            seen.add(f.title);
            fixes.push({ title: f.title, edits: f.edits, kind: 'fix' });
          }
        }
      }
      const show = (list) => {
        if (!list.length) {
          tooltip('<p class="lsp-muted">no fixes or assists here</p>', cur, 'lsp-hover');
          return;
        }
        c.showHint({
          completeSingle: false, closeOnUnfocus: true,
          hint: () => ({
            from: cur, to: cur,
            list: list.map((f) => ({
              text: '', displayText: f.title,
              hint: (cm2) => applyEdits(cm2, f.edits),
              render(el) {
                const k = document.createElement('span');
                k.className = 'lsp-kind lsp-k-' + (f.kind === 'fix' ? 'fix' : 'assist');
                k.textContent = f.kind === 'fix' ? 'fix' : '↻';
                el.appendChild(k);
                el.appendChild(document.createTextNode(f.title));
              },
            })),
          }),
          extraKeys: { Tab: (cm2, h) => h.pick(), Enter: (cm2, h) => h.pick() },
        });
      };
      const sel = c.listSelections()[0];
      const a = sel.anchor, h = sel.head;
      const [s, e] = CodeMirror.cmpPos(a, h) <= 0 ? [a, h] : [h, a];
      call('actions', { code: c.getValue(), line: s.line, ch: s.ch, endLine: e.line, endCh: e.ch })
        .then((r) => {
          for (const x of (r && r.actions) || []) {
            if (!seen.has(x.title)) { seen.add(x.title); fixes.push({ title: x.title, edits: x.edits, kind: x.kind.startsWith('quickfix') ? 'fix' : 'assist' }); }
          }
          show(fixes);
        }).catch(() => show(fixes));
    }

    /* ------------------------------------------------------------ definition */
    function gotoDef(c) {
      const cur = c.getCursor();
      call('definition', { code: c.getValue(), line: cur.line, ch: cur.ch }).then((r) => {
        if (r && r.at) {
          c.setCursor(CodeMirror.Pos(r.at[0], r.at[1]));
          c.scrollIntoView(null, 80);
        } else {
          tooltip('<p class="lsp-muted">' + (r && r.external ? 'defined outside your code (the standard library or the runner) - K shows its docs'
                                                              : 'no definition found') + '</p>', cur, 'lsp-hover');
        }
      }).catch(() => {});
    }

    cm.addKeyMap({
      'Ctrl-.': (c) => quickFix(c),
      'Cmd-.': (c) => quickFix(c),
      F12: (c) => gotoDef(c),
      'Shift-Ctrl-Space': (c) => signature(c),
    });

    st.hint = lspHint;
    st.hover = () => hover(cm.getCursor(), true);
    st.gotoDef = () => gotoDef(cm);
    st.quickFix = () => quickFix(cm);
    return st;
  }

  /* Vim: K hover, gd definition, gra quick fix (Neovim's LSP defaults) */
  function vimKeys() {
    const Vim = window.CodeMirror && CodeMirror.Vim;
    if (!Vim || vimKeys.done) return;
    vimKeys.done = true;
    Vim.defineAction('fpLspHover', (cm) => { if (cm.state.lsp) cm.state.lsp.hover(); });
    Vim.defineAction('fpLspDef', (cm) => { if (cm.state.lsp) cm.state.lsp.gotoDef(); });
    Vim.defineAction('fpLspFix', (cm) => { if (cm.state.lsp) cm.state.lsp.quickFix(); });
    Vim.mapCommand('K', 'action', 'fpLspHover', {}, { context: 'normal' });
    Vim.mapCommand('gd', 'action', 'fpLspDef', {}, { context: 'normal' });
    Vim.mapCommand('gra', 'action', 'fpLspFix', {}, { context: 'normal' });
  }

  return { attach, vimKeys, _md: md, _score: score };
})();
window.RustLSP = window.IDE;
