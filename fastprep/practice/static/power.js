/* power.js: what the editor can do beyond typing, and the menu that lists it.
 *
 *   Power.modeFor(mode)   a CodeMirror mode with its brackets coloured in pairs
 *   Power.attach(cm)      folding, indent guides, the pinned function header,
 *                         snippet stops, and the extra keys
 *   Power.prefs           the settings, remembered in this browser
 *   Commands              every action of the solving screen: add(), open()
 *
 * Nothing here knows about problems or the server; app.js registers the actions
 * that do. */
'use strict';

const Power = (function () {
  const CM = window.CodeMirror;
  if (!CM) return { prefs: {}, attach() {}, modeFor: (m) => m, set() {}, on() {}, patterns: () => [] };
  const Pos = CM.Pos;
  const inCommandMode = (cm) => !!(cm.state.vim && !cm.state.vim.insertMode && /^vim/.test(cm.getOption('keyMap')));

  /* ------------------------------------------------------------- settings */
  const DEFAULTS = { wrap: false, guides: true, counts: true, autocomplete: true, brackets: true, sticky: true, writeRuns: false };
  const prefs = {}, listeners = [];
  Object.keys(DEFAULTS).forEach((k) => {
    let v = null;
    try { v = localStorage.getItem('fp:ed:' + k); } catch (e) { /* private mode */ }
    prefs[k] = v == null ? DEFAULTS[k] : v === '1';
  });
  function set(key, on) {
    prefs[key] = !!on;
    try { localStorage.setItem('fp:ed:' + key, on ? '1' : '0'); } catch (e) { /* private mode */ }
    listeners.forEach((f) => f(key, !!on));
  }

  /* ------------------------------------------------ brackets, in pairs */
  /* The language's own mode does the work; this only adds a depth to each
     bracket it reads outside strings and comments. innerMode keeps folding,
     comments and vim's text objects talking to the real mode. */
  CM.defineMode('fp-code', (config, parser) => {
    const base = CM.getMode(config, parser.base);
    const m = Object.create(base);
    m.startState = (col) => ({ base: CM.startState(base, col), depth: 0 });
    m.copyState = (s) => ({ base: CM.copyState(base, s.base), depth: s.depth });
    m.innerMode = (s) => ({ mode: base, state: s.base });
    m.indent = (s, after, line) => (base.indent ? base.indent(s.base, after, line) : CM.Pass);
    m.blankLine = (s) => { if (base.blankLine) base.blankLine(s.base); };
    m.token = (stream, s) => {
      const style = base.token(stream, s.base);
      const t = stream.current();
      if (t.length !== 1 || (style && /comment|string/.test(style))) return style;
      const add = (d) => (style ? style + ' ' : '') + 'pair' + (((d % 3) + 3) % 3);
      if (t === '(' || t === '[' || t === '{') return add(s.depth++);
      if (t === ')' || t === ']' || t === '}') { s.depth = Math.max(0, s.depth - 1); return add(s.depth); }
      return style;
    };
    return m;
  });

  /* --------------------------------------------------- where the cursor is */
  const indentOf = (text, tab) => text.match(/^[ \t]*/)[0].replace(/\t/g, ' '.repeat(tab || 4)).length;
  const HEAD = {
    python: /^\s*(async\s+def|def)\s+([A-Za-z_]\w*)/,
    rust: /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+|const\s+|unsafe\s+)*(fn)\s+([A-Za-z_]\w*)/,
    go: /^\s*(func)\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/,
    cpp: /^\s*(?!(?:if|for|while|switch|return|else|do|using|typedef|struct|class|namespace|case)\b)([\w:<>,\s*&~\[\]]+?[\s*&])([A-Za-z_~]\w*)\s*\([^;]*$/,
  };
  HEAD.java = HEAD.cpp;

  /* the outermost function around a line, so an inner function that shares its
     variables is part of it: {from, to, name, line} or null */
  function functionAt(cm, line) {
    const re = HEAD[cm.state.fpLang] || HEAD.python, tab = cm.getOption('tabSize');
    let limit = Infinity, found = null;
    for (let i = line; i >= 0; i--) {
      const text = cm.getLine(i);
      if (!text.trim()) continue;
      const ind = indentOf(text, tab);
      if (ind >= limit && i !== line) continue;
      const m = re.exec(text);
      if (m && (i === line || ind < limit)) found = { from: i, name: m[2], ind };
      if (i !== line || !m) limit = Math.min(limit, i === line && !m ? ind : ind);
      if (ind === 0) break;
    }
    if (!found) return null;
    let to = found.from;
    for (let i = found.from + 1; i < cm.lineCount(); i++) {
      const text = cm.getLine(i);
      if (!text.trim()) continue;
      const ind = indentOf(text, tab);
      if (ind < found.ind || (ind === found.ind && !/^\s*[)\]}{]/.test(text))) break;
      to = i;
    }
    return { from: found.from, to, name: found.name };
  }

  /* ---------------------------------------------------------------- rename */
  /* every use of a name in one function: not a property, not text, not the
     name of a keyword argument in a call */
  function uses(cm, name, span) {
    const out = [];
    for (let l = span.from; l <= span.to; l++) {
      const text = cm.getLine(l);
      if (text.indexOf(name) < 0) continue;
      cm.getLineTokens(l).forEach((t) => {
        if (t.string !== name || /comment|string/.test(t.type || '')) return;
        const before = text.slice(0, t.start).replace(/\s+$/, ''), after = text.slice(t.end);
        if (/(\.|->|::)$/.test(before)) return;
        if (cm.state.fpLang === 'python' && /^\s*=(?!=)/.test(after) && /[(,]$/.test(before) && !HEAD.python.test(text) &&
            /\(/.test(text.slice(0, t.start))) return;
        out.push({ from: Pos(l, t.start), to: Pos(l, t.end) });
      });
    }
    return out;
  }

  function rename(cm) {
    const w = cm.findWordAt(cm.getCursor('from')), name = cm.getRange(w.anchor, w.head);
    if (!/^[A-Za-z_]\w*$/.test(name) || /keyword|comment|string/.test(cm.getTokenTypeAt(w.head) || '')) {
      say(cm, 'Put the cursor on a variable to rename it.'); return;
    }
    const fn = functionAt(cm, w.anchor.line) || { from: 0, to: cm.lastLine(), name: '' };
    const all = uses(cm, name, fn);
    if (!all.length) { say(cm, 'Nothing to rename here.'); return; }
    const marks = all.map((r) => cm.markText(r.from, r.to, { className: 'fp-same' }));
    const box = document.createElement('div');
    box.className = 'fp-rename';
    const inp = document.createElement('input');
    inp.value = name; inp.spellcheck = false; inp.setAttribute('aria-label', 'New name for ' + name);
    const note = document.createElement('span');
    const where = all.length + (all.length === 1 ? ' place' : ' places') + (fn.name ? ' in ' + fn.name : '');
    note.textContent = where;
    box.append(inp, note);
    const at = cm.charCoords(w.anchor, 'local');
    cm.addWidget(w.anchor, box, true);
    box.style.left = Math.max(0, at.left) + 'px';
    let done = false;
    const close = () => { if (done) return; done = true; marks.forEach((m) => m.clear()); box.remove(); cm.focus(); };
    const problem = (v) => (!/^[A-Za-z_]\w*$/.test(v) ? 'A name is letters, digits and _.'
      : v !== name && uses(cm, v, fn).length ? v + ' is already used here.' : '');
    inp.oninput = () => { const p = problem(inp.value); note.textContent = p || where; box.classList.toggle('bad', !!p); };
    inp.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const v = inp.value.trim();
      if (problem(v)) return;
      close();
      if (v !== name) cm.operation(() => all.slice().reverse().forEach((r) => cm.replaceRange(v, r.from, r.to, 'rename')));
    };
    inp.onblur = () => setTimeout(close, 120);
    inp.focus(); inp.select();
  }

  /* ------------------------------------------------------- many cursors */
  function selectNext(cm, all) {
    if (!cm.somethingSelected()) {
      const w = cm.findWordAt(cm.getCursor());
      cm.setSelection(w.anchor, w.head);
      if (!all) return;
    }
    const sels = cm.listSelections(), text = cm.getRange(sels[0].from(), sels[0].to());
    if (!text) return;
    if (all) {
      const found = [], c = cm.getSearchCursor(text, Pos(0, 0));
      while (c.findNext()) found.push({ anchor: c.from(), head: c.to() });
      if (found.length) cm.setSelections(found);
      return;
    }
    const last = sels[sels.length - 1];
    let c = cm.getSearchCursor(text, last.to());
    if (!c.findNext()) { c = cm.getSearchCursor(text, Pos(0, 0)); if (!c.findNext()) return; }
    if (sels.some((s) => CM.cmpPos(s.from(), c.from()) === 0)) { say(cm, 'Every ' + text + ' is selected.'); return; }
    cm.addSelection(c.from(), c.to());
    cm.scrollIntoView({ from: c.from(), to: c.to() }, 60);
  }

  function addCursor(cm, dir) {
    const sels = cm.listSelections(), edge = dir < 0 ? sels[0] : sels[sels.length - 1];
    const line = edge.head.line + dir;
    if (line < 0 || line > cm.lastLine()) return;
    cm.addSelection(Pos(line, Math.min(edge.head.ch, cm.getLine(line).length)));
  }

  /* the lines of every selection, up or down past their neighbour */
  function moveLines(cm, dir) {
    const blocks = [];
    cm.listSelections().slice().sort((x, y) => CM.cmpPos(x.from(), y.from())).forEach((s) => {
      let a = s.from().line, b = s.to().line;
      if (b > a && s.to().ch === 0) b--;
      const last = blocks[blocks.length - 1];
      if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b); else blocks.push([a, b]);
    });
    if (blocks[0][0] + dir < 0 || blocks[blocks.length - 1][1] + dir > cm.lastLine()) return;
    const sels = cm.listSelections().map((s) => ({ anchor: Pos(s.anchor.line + dir, s.anchor.ch), head: Pos(s.head.line + dir, s.head.ch) }));
    cm.operation(() => {
      (dir > 0 ? blocks.reverse() : blocks).forEach(([a, b]) => {
        const text = cm.getRange(Pos(a, 0), Pos(b)), by = cm.getLine(dir > 0 ? b + 1 : a - 1);
        if (dir > 0) cm.replaceRange(by + '\n' + text, Pos(a, 0), Pos(b + 1), '+swapLine');
        else cm.replaceRange(text + '\n' + by, Pos(a - 1, 0), Pos(b), '+swapLine');
      });
      cm.setSelections(sels, 0, { origin: '+swapLine' });
      cm.scrollIntoView();
    });
  }

  function duplicate(cm, dir) {
    cm.operation(() => {
      const sels = cm.listSelections().map((s) => [s.from().line, s.to().line]);
      const seen = new Set();
      sels.reverse().forEach(([a, b]) => {
        if (seen.has(a)) return;
        seen.add(a);
        const text = cm.getRange(Pos(a, 0), Pos(b));
        if (dir > 0) cm.replaceRange(text + '\n', Pos(a, 0), Pos(a, 0), '+duplicate');
        else cm.replaceRange('\n' + text, Pos(b), Pos(b), '+duplicate');
      });
    });
  }

  /* -------------------------------------------------------------- folding */
  const foldOpts = { widget: () => { const s = document.createElement('span'); s.className = 'CodeMirror-foldmarker'; s.textContent = '...'; return s; } };
  const fold = (cm) => cm.foldCode(foldLine(cm), foldOpts, 'fold');
  const unfold = (cm) => { cm.foldCode(cm.getCursor(), foldOpts, 'unfold'); cm.findMarksAt(Pos(cm.getCursor().line)).forEach((m) => m.__isFold && m.clear()); };
  /* on a line that opens nothing, fold the block around it */
  function foldLine(cm) {
    const cur = cm.getCursor(), here = indentOf(cm.getLine(cur.line), 4);
    const finder = CM.fold.auto;
    if (finder(cm, Pos(cur.line, 0))) return Pos(cur.line, 0);
    for (let i = cur.line - 1; i >= 0; i--) {
      const t = cm.getLine(i);
      if (t.trim() && indentOf(t, 4) < here && finder(cm, Pos(i, 0))) return Pos(i, 0);
    }
    return Pos(cur.line, 0);
  }
  function foldToggle(cm) {
    const at = foldLine(cm);
    const open = cm.findMarks(Pos(at.line, 0), Pos(at.line, cm.getLine(at.line).length + 1)).filter((m) => m.__isFold);
    if (open.length) open.forEach((m) => m.clear()); else cm.foldCode(at, foldOpts, 'fold');
  }
  function foldAll(cm) {                     // every function body, not every if
    const re = HEAD[cm.state.fpLang] || HEAD.python;
    cm.operation(() => { for (let i = cm.lastLine(); i >= 0; i--) if (re.test(cm.getLine(i))) cm.foldCode(Pos(i, 0), foldOpts, 'fold'); });
  }
  const unfoldAll = (cm) => cm.operation(() => cm.getAllMarks().forEach((m) => m.__isFold && m.clear()));

  /* ------------------------------------------------------------- patterns */
  /* The shapes interviews keep asking for. Typed as KEY then Tab, or picked from
     the menu. {{name}} is a place to stop: Tab goes to the next one. */
  const PATTERNS = {
    python: {
      bs: ['Binary search: first index that fits', 'lo, hi = 0, {{len(nums)}}\nwhile lo < hi:\n    mid = (lo + hi) // 2\n    if {{nums[mid] >= target}}:\n        hi = mid\n    else:\n        lo = mid + 1\n'],
      win: ['Sliding window', 'left = 0\nbest = 0\nfor right in range(len({{nums}})):\n    {{# take nums[right] into the window}}\n    while {{False}}:\n        {{# drop nums[left] from the window}}\n        left += 1\n    best = max(best, right - left + 1)\n'],
      tp: ['Two pointers from both ends', 'left, right = 0, len({{nums}}) - 1\nwhile left < right:\n    if {{nums[left] + nums[right] < target}}:\n        left += 1\n    else:\n        right -= 1\n'],
      bfs: ['Breadth-first search on a grid', 'from collections import deque\nrows, cols = len({{grid}}), len(grid[0])\nqueue = deque([({{0}}, {{0}}, 0)])\nseen = {(queue[0][0], queue[0][1])}\nwhile queue:\n    r, c, dist = queue.popleft()\n    for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):\n        nr, nc = r + dr, c + dc\n        if 0 <= nr < rows and 0 <= nc < cols and (nr, nc) not in seen and {{grid[nr][nc] == 0}}:\n            seen.add((nr, nc))\n            queue.append((nr, nc, dist + 1))\n'],
      dfs: ['Depth-first search on a graph', 'seen = set()\n\ndef dfs(node):\n    seen.add(node)\n    for nxt in {{graph}}[node]:\n        if nxt not in seen:\n            dfs(nxt)\n'],
      topo: ['Topological order', 'from collections import deque\ngraph = [[] for _ in range({{n}})]\nneeds = [0] * n\nfor a, b in {{edges}}:\n    graph[a].append(b)\n    needs[b] += 1\nqueue = deque(i for i in range(n) if needs[i] == 0)\norder = []\nwhile queue:\n    node = queue.popleft()\n    order.append(node)\n    for nxt in graph[node]:\n        needs[nxt] -= 1\n        if needs[nxt] == 0:\n            queue.append(nxt)\n'],
      uf: ['Union find', 'parent = list(range({{n}}))\n\ndef find(x):\n    while parent[x] != x:\n        parent[x] = parent[parent[x]]\n        x = parent[x]\n    return x\n\ndef union(a, b):\n    a, b = find(a), find(b)\n    if a == b:\n        return False\n    parent[a] = b\n    return True\n'],
      topk: ['The k largest with a heap', 'import heapq\nheap = []\nfor x in {{nums}}:\n    heapq.heappush(heap, x)\n    if len(heap) > {{k}}:\n        heapq.heappop(heap)\n'],
      mono: ['Monotonic stack: next greater value', 'answer = [-1] * len({{nums}})\nstack = []\nfor i, x in enumerate(nums):\n    while stack and nums[stack[-1]] < x:\n        answer[stack.pop()] = x\n    stack.append(i)\n'],
      pre: ['Prefix sums', 'prefix = [0]\nfor x in {{nums}}:\n    prefix.append(prefix[-1] + x)\n# the sum of nums[i:j] is prefix[j] - prefix[i]\n'],
      memo: ['Recursion that remembers', 'from functools import cache\n\n@cache\ndef go({{i}}):\n    if {{i == 0}}:\n        return 0\n    return {{go(i - 1)}}\n'],
      dij: ['Shortest paths (Dijkstra)', 'import heapq\ndist = {{{start}}: 0}\nheap = [(0, {{start}})]\nwhile heap:\n    d, node = heapq.heappop(heap)\n    if d > dist[node]:\n        continue\n    for nxt, w in {{graph}}[node]:\n        if d + w < dist.get(nxt, float("inf")):\n            dist[nxt] = d + w\n            heapq.heappush(heap, (d + w, nxt))\n'],
    },
    cpp: {
      bs: ['Binary search: first index that fits', 'int lo = 0, hi = {{nums.size()}};\nwhile (lo < hi) {\n    int mid = lo + (hi - lo) / 2;\n    if ({{nums[mid] >= target}}) hi = mid;\n    else lo = mid + 1;\n}\n'],
      win: ['Sliding window', 'int left = 0, best = 0;\nfor (int right = 0; right < (int){{nums}}.size(); right++) {\n    {{// take nums[right] into the window}}\n    while ({{false}}) {\n        {{// drop nums[left] from the window}}\n        left++;\n    }\n    best = max(best, right - left + 1);\n}\n'],
      bfs: ['Breadth-first search on a grid', 'int rows = {{grid}}.size(), cols = grid[0].size();\nqueue<pair<int, int>> q;\nvector<vector<int>> dist(rows, vector<int>(cols, -1));\nq.push({ {{0}}, {{0}} });\ndist[q.front().first][q.front().second] = 0;\nwhile (!q.empty()) {\n    auto [r, c] = q.front(); q.pop();\n    for (auto [dr, dc] : vector<pair<int, int>>{ {1, 0}, {-1, 0}, {0, 1}, {0, -1} }) {\n        int nr = r + dr, nc = c + dc;\n        if (nr < 0 || nc < 0 || nr >= rows || nc >= cols || dist[nr][nc] != -1) continue;\n        dist[nr][nc] = dist[r][c] + 1;\n        q.push({nr, nc});\n    }\n}\n'],
      uf: ['Union find', 'vector<int> parent({{n}});\niota(parent.begin(), parent.end(), 0);\nfunction<int(int)> find = [&](int x) { return parent[x] == x ? x : parent[x] = find(parent[x]); };\nauto unite = [&](int a, int b) { a = find(a); b = find(b); if (a == b) return false; parent[a] = b; return true; };\n'],
      topk: ['The k largest with a heap', 'priority_queue<int, vector<int>, greater<int>> heap;\nfor (int x : {{nums}}) {\n    heap.push(x);\n    if ((int)heap.size() > {{k}}) heap.pop();\n}\n'],
      mono: ['Monotonic stack: next greater value', 'vector<int> answer({{nums}}.size(), -1), st;\nfor (int i = 0; i < (int)nums.size(); i++) {\n    while (!st.empty() && nums[st.back()] < nums[i]) {\n        answer[st.back()] = nums[i];\n        st.pop_back();\n    }\n    st.push_back(i);\n}\n'],
      pre: ['Prefix sums', 'vector<long long> prefix(1, 0);\nfor (long long x : {{nums}}) prefix.push_back(prefix.back() + x);\n'],
    },
    java: {
      bs: ['Binary search: first index that fits', 'int lo = 0, hi = {{nums.length}};\nwhile (lo < hi) {\n    int mid = lo + (hi - lo) / 2;\n    if ({{nums[mid] >= target}}) hi = mid;\n    else lo = mid + 1;\n}\n'],
      win: ['Sliding window', 'int left = 0, best = 0;\nfor (int right = 0; right < {{nums}}.length; right++) {\n    {{// take nums[right] into the window}}\n    while ({{false}}) {\n        {{// drop nums[left] from the window}}\n        left++;\n    }\n    best = Math.max(best, right - left + 1);\n}\n'],
      topk: ['The k largest with a heap', 'PriorityQueue<Integer> heap = new PriorityQueue<>();\nfor (int x : {{nums}}) {\n    heap.offer(x);\n    if (heap.size() > {{k}}) heap.poll();\n}\n'],
      mono: ['Monotonic stack: next greater value', 'int[] answer = new int[{{nums}}.length];\nArrays.fill(answer, -1);\nDeque<Integer> stack = new ArrayDeque<>();\nfor (int i = 0; i < nums.length; i++) {\n    while (!stack.isEmpty() && nums[stack.peek()] < nums[i]) answer[stack.pop()] = nums[i];\n    stack.push(i);\n}\n'],
      pre: ['Prefix sums', 'long[] prefix = new long[{{nums}}.length + 1];\nfor (int i = 0; i < nums.length; i++) prefix[i + 1] = prefix[i] + nums[i];\n'],
    },
    rust: {
      bs: ['Binary search: first index that fits', 'let (mut lo, mut hi) = (0usize, {{nums.len()}});\nwhile lo < hi {\n    let mid = lo + (hi - lo) / 2;\n    if {{nums[mid] >= target}} { hi = mid; } else { lo = mid + 1; }\n}\n'],
      topk: ['The k largest with a heap', 'let mut heap = std::collections::BinaryHeap::new();\nfor &x in {{nums}}.iter() {\n    heap.push(std::cmp::Reverse(x));\n    if heap.len() > {{k}} as usize { heap.pop(); }\n}\n'],
      pre: ['Prefix sums', 'let mut prefix = vec![0i64];\nfor &x in {{nums}}.iter() { let last = prefix[prefix.len() - 1]; prefix.push(last + x as i64); }\n'],
    },
  };
  const patterns = (lang) => Object.entries(PATTERNS[lang] || {}).map(([key, p]) => ({ key, label: p[0], body: p[1] }));

  function insertPattern(cm, body, from, to) {
    const at = from || cm.getCursor(), pad = cm.getLine(at.line).match(/^\s*/)[0];
    /* a pattern starts on its own line, at this line's indentation */
    const alone = !cm.getLine(at.line).slice(0, at.ch).trim() && !cm.getLine(at.line).slice((to || at).ch).trim();
    const lines = body.replace(/\n$/, '').split('\n').map((l, i) => (l && (i || !alone) ? pad + l : l));
    const text = (alone ? '' : '\n') + lines.join('\n');
    const start = alone ? Pos(at.line, pad.length) : Pos(at.line, cm.getLine(at.line).length);
    const end = alone ? Pos(at.line, cm.getLine(at.line).length) : start;
    const stops = [];
    let clean = '', i = 0;
    const re = /\{\{(\{?[^{}]*(?:\[[^\]]*\][^{}]*)?)\}\}/g;
    let m;
    while ((m = re.exec(text))) {
      clean += text.slice(i, m.index);
      let word = m[1];
      if (word[0] === '{') { clean += '{'; word = word.slice(1); }
      stops.push([clean.length, clean.length + word.length]);
      clean += word; i = m.index + m[0].length;
    }
    clean += text.slice(i);
    cm.operation(() => {
      cm.replaceRange(clean, start, end, '+pattern');
      const base = cm.indexFromPos(start);
      endStops(cm);
      cm.state.fpStops = stops.map(([a, b]) => cm.markText(cm.posFromIndex(base + a), cm.posFromIndex(base + b),
        { className: 'fp-stop', clearWhenEmpty: false, inclusiveLeft: true, inclusiveRight: true }));
      nextStop(cm);
    });
    cm.focus();
  }
  function endStops(cm) { (cm.state.fpStops || []).forEach((m) => m.clear()); cm.state.fpStops = null; }
  function nextStop(cm) {
    const list = cm.state.fpStops;
    if (!list) return false;
    while (list.length) {
      const m = list.shift(), r = m.find();
      m.clear();
      if (r) { cm.setSelection(r.from, r.to); if (!list.length) cm.state.fpStops = null; return true; }
    }
    cm.state.fpStops = null;
    return false;
  }
  /* Tab: the next stop, or the pattern whose key was just typed */
  function tab(cm) {
    if (inCommandMode(cm)) return false;
    if (cm.state.fpStops && nextStop(cm)) return true;
    const cur = cm.getCursor(), before = cm.getLine(cur.line).slice(0, cur.ch);
    if (cm.somethingSelected()) return false;
    const p = (PATTERNS[cm.state.fpLang] || {})[before.trim()];
    if (!p) return false;
    insertPattern(cm, p[1], Pos(cur.line, before.length - before.trim().length), cur);
    return true;
  }

  /* --------------------------------------------- small things on the page */
  function say(cm, text) {
    if (cm.state.fpSay) cm.state.fpSay(text);
  }

  function attach(cm, opts) {
    opts = opts || {};
    cm.state.fpLang = opts.lang || 'python';
    cm.state.fpSay = opts.say;
    const wrap = cm.getWrapperElement();

    /* a line down each level of indentation, drawn by the line itself */
    cm.on('renderLine', (c, line, node) => {
      const lead = line.text.match(/^ */)[0].length, levels = Math.floor((line.text.trim() ? lead - 1 : lead) / 4) + (lead ? 1 : 0);
      if (lead >= 4) node.style.setProperty('--ind', levels);
      node.classList.toggle('fp-ind', lead >= 4);
    });

    /* the function you are inside, once its first line has scrolled away */
    const pin = document.createElement('button');
    pin.className = 'fp-pin'; pin.type = 'button'; pin.tabIndex = -1; pin.hidden = true;
    pin.title = 'Go to the first line of this function';
    wrap.append(pin);
    let pinned = -1, waiting = false;
    const paintPin = () => {
      waiting = false;
      if (!wrap.offsetHeight) { pinned = -2; pin.hidden = true; return; }      // not shown yet: nothing can be measured
      const top = cm.lineAtHeight(cm.getScrollInfo().top + 4, 'local');
      const fn = prefs.sticky && top > 0 ? functionAt(cm, Math.min(top, cm.lastLine())) : null;
      const at = fn && fn.from < top && fn.to > top ? fn.from : -1;
      if (at === pinned) return;
      pinned = at;
      pin.hidden = at < 0;
      if (at >= 0) {
        pin.textContent = cm.getLine(at).trim();
        indent();
      }
    };
    /* the gutter grows with the line counts of a replay, and from nothing when a hidden editor is shown */
    const indent = () => { pin.style.paddingLeft = (cm.getGutterElement().offsetWidth + 4) + 'px'; };
    if (window.ResizeObserver) new ResizeObserver(() => { if (pinned >= 0) indent(); else if (pinned === -2) later(); }).observe(cm.getGutterElement());
    const later = () => { if (!waiting) { waiting = true; requestAnimationFrame(paintPin); } };
    pin.onclick = () => { const l = pinned; cm.setCursor(Pos(l, 0)); cm.scrollIntoView(Pos(Math.max(0, l - 1), 0)); cm.focus(); };
    cm.on('scroll', later);
    cm.on('change', () => { if (pinned >= 0) { pinned = -2; later(); } });

    const apply = () => {
      wrap.classList.toggle('fp-guides', prefs.guides);
      wrap.classList.toggle('fp-pairs', prefs.brackets);
      cm.setOption('lineWrapping', prefs.wrap);
      pinned = -2; later();
    };
    apply();
    listeners.push(() => { if (wrap.isConnected) apply(); });

    const cmd = (f) => (c) => (inCommandMode(c) ? CM.Pass : f(c));
    cm.addKeyMap({
      F2: rename,
      'Ctrl-D': cmd((c) => selectNext(c)), 'Cmd-D': (c) => selectNext(c),
      'Shift-Ctrl-L': (c) => selectNext(c, true),
      'Ctrl-Alt-Up': (c) => addCursor(c, -1), 'Ctrl-Alt-Down': (c) => addCursor(c, 1),
      'Alt-Down': (c) => moveLines(c, 1), 'Alt-Up': (c) => moveLines(c, -1),
      'Shift-Alt-Down': (c) => duplicate(c, 1), 'Shift-Alt-Up': (c) => duplicate(c, -1),
      'Shift-Ctrl-[': fold, 'Shift-Ctrl-]': unfold,
      'Alt-Z': () => set('wrap', !prefs.wrap),
      Esc: (c) => {
        if (c.state.fpStops) endStops(c);
        if (inCommandMode(c) || c.state.vim || c.listSelections().length < 2) return CM.Pass;
        const p = c.listSelections()[0]; c.setSelection(p.anchor, p.head);
      },
    });
  }

  /* vim's own keys for the same things */
  if (CM.Vim) {
    const V = CM.Vim;
    [['za', 'fpFoldToggle', foldToggle], ['zc', 'fpFold', fold], ['zo', 'fpUnfold', unfold],
     ['zM', 'fpFoldAll', foldAll], ['zR', 'fpUnfoldAll', unfoldAll], ['grn', 'fpRename', (cm) => setTimeout(() => rename(cm), 0)]]
      .forEach(([keys, name, f]) => { V.defineAction(name, (cm) => f(cm)); V.mapCommand(keys, 'action', name, {}, { context: 'normal' }); });
    /* :w saves, and runs the tests too for whoever asks for it in the settings; :submit submits */
    V.defineEx('write', 'w', (cm) => { const f = prefs.writeRuns ? cm.state.fpRun : cm.state.fpSave; if (f) f(); });
    V.defineEx('submit', 'sub', (cm) => { if (cm.state.fpSubmit) cm.state.fpSubmit(); });
  }

  return {
    prefs, set, on: (f) => listeners.push(f), modeFor: (mode) => ({ name: 'fp-code', base: mode }),
    attach, tab, patterns, insertPattern, rename, selectNext, addCursor, duplicate, moveLines,
    fold, unfold, foldToggle, foldAll, unfoldAll, functionAt, _uses: uses,
  };
})();

window.Power = Power;       // editor.js asks for it by name, and works without it

/* ------------------------------------------------------------ the menu */
/* Every action of the solving screen in one list you can type into. An action
   that cannot run now says why instead of vanishing. */
const Commands = {
  list: [],
  box: null,

  add(group, items) { items.forEach((a) => this.list.push(Object.assign({ group }, a))); },
  clear() { this.list = []; },

  open() {
    if (this.box) { this.close(); return; }
    const back = document.activeElement;
    const box = el('div', 'cmdk'), card = el('div', 'cmdk-card');
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Editor actions');
    const inp = el('input');
    inp.placeholder = 'Type an action: rename, fold, random, C++...';
    inp.setAttribute('role', 'combobox'); inp.setAttribute('aria-expanded', 'true'); inp.setAttribute('aria-controls', 'cmdkList');
    inp.setAttribute('aria-label', 'Search the actions'); inp.spellcheck = false; inp.autocomplete = 'off';
    const list = el('div', 'cmdk-list'); list.id = 'cmdkList'; list.setAttribute('role', 'listbox');
    card.append(inp, list); box.append(card);
    let rows = [], at = 0;
    const mark = () => {
      rows.forEach((r, i) => { r.node.classList.toggle('on', i === at); r.node.setAttribute('aria-selected', i === at); });
      if (rows[at]) { inp.setAttribute('aria-activedescendant', rows[at].node.id); rows[at].node.scrollIntoView({ block: 'nearest' }); }
    };
    const run = (r) => {
      if (!r || r.why) return;
      this.close();
      if (back && back.isConnected && back.focus) back.focus();
      r.a.run();
    };
    const paint = () => {
      const words = inp.value.toLowerCase().split(/\s+/).filter(Boolean);
      const score = (a) => {
        const t = a.label.toLowerCase(), all = t + ' ' + a.group.toLowerCase() + ' ' + (a.also || '') + ' ' + (a.key || '').toLowerCase();
        if (!words.every((w) => all.includes(w))) return -1;
        return words.length ? (t.startsWith(words[0]) ? 0 : t.includes(words[0]) ? 1 : 2) : 0;
      };
      let hits = this.list.map((a, i) => ({ a, i, s: score(a) })).filter((x) => x.s >= 0);
      if (words.length) hits.sort((x, y) => x.s - y.s || x.i - y.i);
      list.textContent = ''; rows = []; at = 0;
      let group = null;
      hits.forEach(({ a }, n) => {
        if (!words.length && a.group !== group) { group = a.group; list.append(el('div', 'cmdk-group', group)); }
        const why = a.off ? a.off() : '';
        const b = el('div', 'cmdk-row' + (why ? ' off' : ''));
        b.id = 'cmdk-' + n; b.setAttribute('role', 'option');
        if (why) b.setAttribute('aria-disabled', 'true');
        b.append(el('span', 'cmdk-t', a.label));
        if (why) b.append(el('span', 'cmdk-why', why));
        else if (a.on) b.append(el('span', 'cmdk-state', a.on() ? 'On' : 'Off'));
        if (a.key) { const k = el('kbd', null, a.key); b.append(k); }
        const r = { node: b, a, why };
        b.onmousemove = () => { const i = rows.indexOf(r); if (i !== at) { at = i; mark(); } };
        b.onclick = () => run(r);
        rows.push(r); list.append(b);
      });
      if (!rows.length) list.append(el('p', 'cmdk-none', 'No action matches. Try a shorter word.'));
      mark();
    };
    inp.oninput = paint;
    inp.onkeydown = (e) => {
      e.stopPropagation();
      const move = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
      if (move && rows.length) { e.preventDefault(); at = Math.max(0, Math.min(rows.length - 1, at + move)); mark(); }
      else if (e.key === 'Enter') { e.preventDefault(); run(rows[at]); }
      else if (e.key === 'Escape' || e.key === 'F1') { e.preventDefault(); this.close(); if (back && back.focus) back.focus(); }
      else if (e.key === 'Tab') e.preventDefault();
    };
    box.onmousedown = (e) => { if (e.target === box) { e.preventDefault(); this.close(); if (back && back.focus) back.focus(); } };
    document.body.append(box);
    this.box = box;
    paint(); inp.focus();
  },

  close() { if (this.box) { this.box.remove(); this.box = null; } },
};
