/* gocomplete.js — Go completion over the whole standard library.
 *
 * The API comes from go-std.json, dumped from the Go toolchain the runner uses
 * (tools/gostd): every public std package with its funcs, types (fields,
 * methods, constructors), consts and vars, each with its signature.
 *
 * `strings.` lists the package; `import "con` lists package paths. After `x.`
 * it works out x's type from the buffer - `x := strings.Builder{}`, `var wg
 * sync.WaitGroup`, `h := &IntHeap{}`, `q := list.New()`, func params and
 * receivers, `for i, v := range xs`, `a, err := strconv.Atoi(s)` - follows the
 * chain (`q.Front().Next()`, `root.Left.Val`, `grid[i]`) and offers that type's
 * fields and methods only (embedded fields' methods included). Anywhere else it
 * offers keywords, builtins, types, package names and every name in the buffer.
 */
'use strict';

window.GoComplete = (function () {
  let STD = null, loading = null;
  const NAMES = {};             // package name -> [import paths], best first

  function preload() {
    if (STD || loading) return;
    loading = fetch('go-std.json?v=' + encodeURIComponent(window.__V__ || ''))
      .then(r => r.json())
      .then(d => {
        STD = d.pkgs || {};
        const pref = ['math/rand', 'container/list', 'container/heap', 'text/template', 'html/template'];
        for (const path of Object.keys(STD)) (NAMES[STD[path].name] = NAMES[STD[path].name] || []).push(path);
        for (const n of Object.keys(NAMES)) NAMES[n].sort((a, b) =>
          (pref.includes(b) - pref.includes(a)) || a.split('/').length - b.split('/').length || a.length - b.length);
      })
      .catch(() => { loading = null; });
  }

  const KEYWORDS = ['break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else',
    'fallthrough', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface', 'map', 'package',
    'range', 'return', 'select', 'struct', 'switch', 'type', 'var'];
  const BUILTINS = {
    append: '(slice []T, elems ...T) []T', cap: '(v Type) int', clear: '(t map|slice)',
    close: '(c chan<- T)', complex: '(r, i float64) complex128', copy: '(dst, src []T) int',
    delete: '(m map[K]V, key K)', imag: '(c complex128) float64', len: '(v Type) int',
    make: '(t Type, size ...int) Type', max: '(x T, y ...T) T', min: '(x T, y ...T) T',
    new: '(Type) *Type', panic: '(v any)', print: '(args ...Type)', println: '(args ...Type)',
    real: '(c complex128) float64', recover: '() any',
  };
  const TYPES = ['bool', 'byte', 'rune', 'int', 'int8', 'int16', 'int32', 'int64', 'uint', 'uint8',
    'uint16', 'uint32', 'uint64', 'uintptr', 'float32', 'float64', 'complex64', 'complex128',
    'string', 'error', 'any', 'comparable'];
  const CONSTS = ['true', 'false', 'nil', 'iota'];
  const NODE = {
    TreeNode: [['Val', 'int'], ['Left', '*TreeNode'], ['Right', '*TreeNode']],
    ListNode: [['Val', 'int'], ['Next', '*ListNode']],
  };
  // imported for you by the runner when used (golang.AUTO)
  const AUTO = { fmt: 'fmt', sort: 'sort', strings: 'strings', strconv: 'strconv', math: 'math',
    bits: 'math/bits', rand: 'math/rand', big: 'math/big', heap: 'container/heap', list: 'container/list',
    ring: 'container/ring', sync: 'sync', atomic: 'sync/atomic', time: 'time', unicode: 'unicode',
    utf8: 'unicode/utf8', bytes: 'bytes', bufio: 'bufio', os: 'os', errors: 'errors', slices: 'slices',
    maps: 'maps', cmp: 'cmp', regexp: 'regexp', context: 'context', reflect: 'reflect', runtime: 'runtime' };

  /* ---- buffer -------------------------------------------------------- */
  function mask(s) {
    const o = s.split('');
    let i = 0;
    const n = s.length;
    while (i < n) {
      const c = s[i];
      let j;
      if (c === '/' && s[i + 1] === '/') { j = s.indexOf('\n', i); if (j < 0) j = n; }
      else if (c === '/' && s[i + 1] === '*') { j = s.indexOf('*/', i + 2); j = j < 0 ? n : j + 2; }
      else if (c === '"' || c === "'") {
        j = i + 1;
        while (j < n && s[j] !== c && s[j] !== '\n') j += s[j] === '\\' ? 2 : 1;
        j = Math.min(j + 1, n);
      } else if (c === '`') { j = s.indexOf('`', i + 1); j = j < 0 ? n : j + 1; }
      else { i++; continue; }
      for (let k = i; k < j; k++) if (o[k] !== '\n') o[k] = ' ';
      i = j;
    }
    return o.join('');
  }

  function imports(src) {
    const out = {};
    const add = (alias, path) => {
      const parts = path.split('/');
      let name = parts[parts.length - 1];
      if (/^v\d+$/.test(name) && parts.length > 1) name = parts[parts.length - 2];
      if (STD && STD[path]) name = STD[path].name;
      if (alias !== '_' && alias !== '.') out[alias || name] = path;
    };
    for (const m of src.matchAll(/\bimport\s+(?:([\w.]+)\s+)?"([^"\n]+)"/g)) add(m[1], m[2]);
    for (const g of src.matchAll(/\bimport\s*\(([^)]*)\)/g))
      for (const m of g[1].matchAll(/^[ \t]*(?:([\w.]+)[ \t]+)?"([^"\n]+)"/gm)) add(m[1], m[2]);
    return out;
  }

  // the package a name refers to: imported, or what the runner would import
  function pkgPath(ctx, name) {
    if (ctx.imp[name]) return STD && STD[ctx.imp[name]] ? ctx.imp[name] : null;
    if (ctx.locals.has(name)) return null;
    if (AUTO[name]) return AUTO[name];
    return NAMES[name] ? NAMES[name][0] : null;
  }

  function splitTop(s, sep) {
    const out = [];
    let depth = 0, cur = '';
    for (const ch of s) {
      if ('([{'.includes(ch)) depth++;
      else if (')]}'.includes(ch)) depth--;
      if (ch === sep && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
    }
    if (cur.trim()) out.push(cur);
    return out.map(x => x.trim()).filter(Boolean);
  }

  function balanced(s, i) {           // index after the bracket group opening at s[i]
    const open = s[i], close = { '(': ')', '[': ']', '{': '}' }[open];
    let d = 0;
    for (let k = i; k < s.length; k++) {
      if (s[k] === open) d++;
      else if (s[k] === close && --d === 0) return k + 1;
    }
    return s.length;
  }

  // "a, b int, s string" -> [[a,int],[b,int],[s,string]]
  function params(list) {
    const parts = splitTop(list, ','), out = [];
    let pending = [];
    for (const p of parts) {
      const m = p.match(/^([A-Za-z_]\w*)\s+(.+)$/);
      if (m && !['chan', 'func', 'map', 'struct', 'interface'].includes(m[1])) {
        for (const n of pending) out.push([n, m[2]]);
        pending = [];
        out.push([m[1], m[2].replace(/^\.\.\./, '[]')]);
      } else if (/^[A-Za-z_]\w*$/.test(p)) pending.push(p);
    }
    return out;
  }

  // "[T any](s []T, f func(T) bool) (int, bool)" -> { tparams, results: [...] }
  function parseSig(sig) {
    let s = sig.trim(), tparams = new Set();
    if (s[0] === '[') {
      const e = balanced(s, 0);
      for (const p of splitTop(s.slice(1, e - 1), ',')) { const m = p.match(/^(\w+)/); if (m) tparams.add(m[1]); }
      s = s.slice(e).trim();
    }
    if (s[0] !== '(') return { tparams, results: [] };
    const e = balanced(s, 0);
    let rest = s.slice(e).trim();
    if (!rest) return { tparams, results: [] };
    if (rest[0] === '(') rest = rest.slice(1, balanced(rest, 0) - 1);
    else return { tparams, results: [rest] };
    return { tparams, results: splitTop(rest, ',').map(r => {
      const m = r.match(/^([a-z_]\w*)\s+(.+)$/);
      return m && !['chan', 'func', 'map', 'struct', 'interface'].includes(m[1]) ? m[2] : r;
    }) };
  }

  // bare exported names in a std signature belong to that package
  function qualify(t, pkg, tparams) {
    return t.replace(/(^|[^\w.])([A-Z]\w*)/g, (m, pre, id) => tparams && tparams.has(id) ? m : pre + pkg + '.' + id);
  }

  /* ---- your declarations --------------------------------------------- */
  function userDecls(M) {
    const types = {}, funcs = {};
    for (const m of M.matchAll(/^type\s+(\w+)(\s*\[[^\]]*\])?\s+struct\s*\{/gm)) {
      const body = M.slice(m.index + m[0].length - 1, balanced(M, m.index + m[0].length - 1));
      const fields = [];
      for (const line of body.slice(1, -1).split(/[\n;]/)) {
        const l = line.trim();
        if (!l) continue;
        const f = l.match(/^([\w,\s]+?)\s+([^\s].*)$/);
        if (f && /^[\w\s,]+$/.test(f[1]) && !/^[*\w.]+$/.test(l)) {
          for (const n of f[1].split(',')) fields.push([n.trim(), f[2].trim()]);
        } else if (/^\*?[\w.]+$/.test(l)) fields.push([l.replace(/^\*/, '').split('.').pop(), l, true]);
      }
      types[m[1]] = { fields: fields, methods: [], under: 'struct' };
    }
    for (const m of M.matchAll(/^type\s+(\w+)\s+(?!struct\b)([^\n{=]+)$/gm))
      if (!types[m[1]]) types[m[1]] = { fields: [], methods: [], under: m[2].trim() };
    for (const m of M.matchAll(/^func\s*\(\s*\w*\s*\*?\s*(\w+)[^)]*\)\s*(\w+)\s*(\([^)]*\)[^{\n]*)/gm)) {
      if (!types[m[1]]) types[m[1]] = { fields: [], methods: [], under: '' };
      types[m[1]].methods.push([m[2], m[3].trim()]);
    }
    for (const m of M.matchAll(/^func\s+(\w+)\s*(\[[^\]]*\])?\s*(\([^)]*\)[^{\n]*)/gm)) funcs[m[1]] = (m[2] || '') + m[3].trim();
    return { types, funcs };
  }

  // the type a name has at offset `off`: its nearest declaration before it
  function varType(ctx, name, off) {
    const M = ctx.M.slice(0, off);
    let best = null;
    const keep = (pos, get) => { if (!best || pos > best.pos) best = { pos, get }; };
    const re = new RegExp('(?:^|[^\\w.])((?:[\\w]+\\s*,\\s*)*' + name + '(?:\\s*,\\s*[\\w]+)*)\\s*:=\\s*([^\\n;]*)', 'g');
    for (const m of M.matchAll(re)) {
      const lhs = m[1].split(',').map(x => x.trim()), idx = lhs.indexOf(name), rhs = m[2].trim();
      if (idx < 0) continue;
      keep(m.index, () => {
        if (/^range\s/.test(rhs)) {
          const t = exprType(ctx, rhs.slice(6).replace(/\s*\{\s*$/, ''), m.index);
          return rangeTypes(t)[idx] || null;
        }
        const parts = splitTop(rhs, ',');
        if (parts.length > 1) return exprType(ctx, parts[idx] || '', m.index);
        return exprType(ctx, rhs, m.index, idx);
      });
    }
    for (const m of M.matchAll(new RegExp('\\bvar\\s+((?:\\w+\\s*,\\s*)*' + name + '(?:\\s*,\\s*\\w+)*)\\s+([^=\\n;]+?)?\\s*(?:=\\s*([^\\n;]*))?(?:$|[\\n;])', 'gm'))) {
      keep(m.index, () => m[2] && m[2].trim() ? m[2].trim() : m[3] ? exprType(ctx, m[3].trim(), m.index) : null);
    }
    // params, receivers and closure params of every func header before here
    for (const m of M.matchAll(/\bfunc\b/g)) {
      let p = m.index + 4;
      const skip = () => { while (M[p] === ' ' || M[p] === '\t') p++; };
      const groups = [];
      skip();
      if (M[p] === '(') {                    // a receiver, or a closure's params
        const e = balanced(M, p);
        groups.push(M.slice(p + 1, e - 1));
        p = e;
        skip();
      }
      const w = M.slice(p).match(/^\w+/);    // a named func: name, [type params], (params)
      if (w) {
        p += w[0].length;
        skip();
        if (M[p] === '[') { p = balanced(M, p); skip(); }
        if (M[p] === '(') groups.push(M.slice(p + 1, balanced(M, p) - 1));
      }
      for (const g of groups) for (const [n, t] of params(g)) if (n === name) keep(m.index, () => t);
    }
    return best ? best.get() : null;
  }

  function rangeTypes(t) {
    if (!t) return [];
    t = t.trim();
    let m;
    if ((m = t.match(/^map\[(.+?)\](.+)$/))) return [m[1], m[2]];
    if ((m = t.match(/^(?:\[\d*\]|\[\.\.\.\])(.+)$/))) return ['int', m[1]];
    if (t === 'string') return ['int', 'rune'];
    if ((m = t.match(/^(?:<-)?chan(?:<-)?\s+(.+)$/))) return [m[1]];
    if (/^u?int\d*$/.test(t)) return [t];
    return [];
  }

  function elemType(t) {
    if (!t) return null;
    t = t.trim().replace(/^\*/, '');
    let m;
    if ((m = t.match(/^map\[.+?\](.+)$/))) return m[1];
    if ((m = t.match(/^\[\d*\](.+)$/))) return m[1];
    if (t === 'string') return 'byte';
    return null;
  }

  /* ---- expressions --------------------------------------------------- */
  function tokens(s) {
    const out = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[A-Za-z_]/.test(c)) { const m = s.slice(i).match(/^\w+/)[0]; out.push({ k: 'id', v: m }); i += m.length; }
      else if (/\d/.test(c)) { const m = s.slice(i).match(/^[\d.eE_xX]+/)[0]; out.push({ k: 'num', v: m }); i += m.length; }
      else if ('([{'.includes(c)) { const e = balanced(s, i); out.push({ k: c, v: s.slice(i + 1, e - 1) }); i = e; }
      else if (c === '"' || c === '`') { out.push({ k: 'str' }); i = s.length; }
      else { out.push({ k: c }); i++; }
    }
    return out;
  }

  // the type of an expression; `nth` picks a result of a multi-value call
  function exprType(ctx, text, off, nth) {
    text = (text || '').trim();
    if (!text) return null;
    if (/^"|^`/.test(text)) return 'string';
    if (/^'/.test(text)) return 'rune';
    const t = tokens(text);
    if (!t.length) return null;
    let i = 0, type = null, ptr = false;
    if (t[0].k === '&') { ptr = true; i = 1; }
    const tk = t[i];
    if (!tk) return null;
    if (tk.k === 'num') return /[.eE]/.test(tk.v) && !/^0x/i.test(tk.v) ? 'float64' : 'int';
    if (tk.k === 'str') return 'string';
    if (tk.k === '[' || tk.k === 'id' && (tk.v === 'map' || tk.v === 'chan')) {   // []int{...} / map[K]V{...}
      const lit = text.slice(ptr ? 1 : 0).replace(/\{[\s\S]*$/, '').trim();
      return (ptr ? '*' : '') + lit;
    }
    if (tk.k !== 'id') return null;
    const w = tk.v;
    const next = t[i + 1];
    if (w === 'new' && next && next.k === '(') { type = '*' + next.v.trim(); i += 2; }
    else if (w === 'make' && next && next.k === '(') { type = splitTop(next.v, ',')[0]; i += 2; }
    else if ((w === 'append' || w === 'min' || w === 'max') && next && next.k === '(') { type = exprType(ctx, splitTop(next.v, ',')[0], off); i += 2; }
    else if (w === 'len' || w === 'cap' || w === 'copy') return 'int';
    else if (TYPES.includes(w) && next && next.k === '(') { type = w; i += 2; }
    else if (next && next.k === '.' && t[i + 2] && t[i + 2].k === 'id' && !ctx.locals.has(w) && pkgPath(ctx, w)) {
      const path = pkgPath(ctx, w), P = STD[path], name = t[i + 2].v, after = t[i + 3];
      i += 3;
      const fn = (P.f || []).find(f => f.n === name);
      if (fn && after && after.k === '(') {
        const ps = parseSig(fn.s);
        type = ps.results[nth && i + 1 >= t.length ? nth : 0];
        type = type ? qualify(type, P.name, ps.tparams) : null;
        i++;
      } else if (P.t && P.t[name]) {
        type = (ptr ? '*' : '') + P.name + '.' + name;
        if (after && (after.k === '{' || after.k === '(')) i++;
      } else {
        const v = (P.v || []).concat(P.c || []).find(x => x.n === name);
        type = v && v.t ? qualify(v.t, P.name) : null;
      }
    } else if (ctx.user.funcs[w] && next && next.k === '(') {
      const ps = parseSig(ctx.user.funcs[w]);
      type = ps.results[nth && i + 2 >= t.length ? nth : 0] || null;
      i += 2;
    } else if ((ctx.user.types[w] || NODE[w]) && next && next.k === '{') { type = (ptr ? '*' : '') + w; i += 2; }
    else { type = varType(ctx, w, off); i++; }
    // the chain: .field, .Method(...), [index]
    while (type && i < t.length) {
      const k = t[i];
      if (k.k === '[') { type = elemType(type); i++; continue; }
      if (k.k === '.' && t[i + 1] && t[i + 1].k === 'id') {
        const name = t[i + 1].v, call = t[i + 2] && t[i + 2].k === '(';
        const mem = membersFor(ctx, type).find(e => e.name === name);
        if (!mem) return null;
        if (call) {
          const ps = parseSig(mem.sig || '');
          type = ps.results[nth && i + 3 >= t.length ? nth : 0] || null;
          if (type && mem.pkg) type = qualify(type, mem.pkg, ps.tparams);
          i += 3;
        } else {
          type = mem.type ? (mem.pkg ? qualify(mem.type, mem.pkg) : mem.type) : null;
          i += 2;
        }
        continue;
      }
      if (k.k === '.' && t[i + 1] && t[i + 1].k === '(') { type = t[i + 1].v.trim(); i += 2; continue; }  // x.(T)
      return null;
    }
    return type;
  }

  // fields and methods of a type: {name, label, sig?, type?, pkg?}
  function membersFor(ctx, type, depth) {
    if (!type || (depth || 0) > 3) return [];
    const t = type.trim().replace(/^\*/, '').replace(/\[.*\]$/, '');
    const out = [];
    if (NODE[t] && !ctx.user.types[t]) for (const [n, ft] of NODE[t]) out.push({ name: n, label: ft, type: ft });
    const u = ctx.user.types[t];
    if (u) {
      for (const [n, ft, emb] of u.fields) {
        out.push({ name: n, label: ft, type: ft });
        if (emb) for (const e of membersFor(ctx, ft, (depth || 0) + 1)) out.push(e);
      }
      for (const [n, sig] of u.methods) out.push({ name: n, label: sig, sig: sig });
      if (u.under && u.under !== 'struct' && !/^(\[|map\b|chan\b|func\b)/.test(u.under))
        for (const e of membersFor(ctx, u.under, (depth || 0) + 1)) out.push(e);
    }
    const m = t.match(/^(\w+)\.(\w+)$/);
    if (m && STD) {
      const path = pkgPath(ctx, m[1]), P = path && STD[path], T = P && P.t && P.t[m[2]];
      if (T) {
        for (const f of T.f || []) {
          out.push({ name: f.n, label: qualify(f.t, P.name), type: f.t, pkg: P.name });
          if (f.n === f.t.replace(/^\*/, '').split('.').pop())    // embedded: its methods are promoted
            for (const e of membersFor(ctx, f.t.includes('.') ? f.t : qualify(f.t, P.name), (depth || 0) + 1)) out.push(e);
        }
        for (const fn of T.m || []) out.push({ name: fn.n, label: fn.s, sig: fn.s, pkg: P.name, doc: fn.d });
      }
    }
    if (t === 'error') out.push({ name: 'Error', label: '() string', sig: '() string' });
    return out;
  }

  /* ---- hint ---------------------------------------------------------- */
  function pkgMembers(P) {
    const out = [];
    for (const f of P.f || []) out.push({ text: f.n, label: f.s.length > 60 ? f.s.slice(0, 57) + '...' : f.s });
    for (const n of Object.keys(P.t || {})) {
      const T = P.t[n];
      out.push({ text: n, label: T.k === 'struct' || T.k === 'interface' ? T.k : 'type' });
    }
    for (const c of P.c || []) out.push({ text: c.n, label: c.t ? 'const ' + c.t : 'const' });
    for (const v of P.v || []) out.push({ text: v.n, label: v.t ? 'var ' + v.t : 'var' });
    return out;
  }

  function hint(cm) {
    preload();
    const cur = cm.getCursor(), line = cm.getLine(cur.line);
    const before = line.slice(0, cur.ch);
    const src = cm.getValue();

    // import "con|  -> package paths
    const im = before.match(/^\s*(?:import\s+)?(?:[\w.]+\s+)?"([\w./]*)$/);
    if (im && STD) {
      const M0 = mask(src), off0 = cm.indexFromPos(cur);
      const inGroup = /\bimport\s*\([^)]*$/.test(M0.slice(0, off0 - im[1].length - 1));
      if (/^\s*import\b/.test(line) || inGroup) {
        const from = CodeMirror.Pos(cur.line, cur.ch - im[1].length);
        const list = Object.keys(STD).filter(p => p.startsWith(im[1]) || p.includes('/' + im[1]))
          .sort((a, b) => a.length - b.length || a.localeCompare(b)).slice(0, 300)
          .map(p => item(p, STD[p].d ? STD[p].d.slice(0, 50) : ''));
        return list.length ? { list: list, from: from, to: cur } : null;
      }
    }

    let start = cur.ch;
    while (start && /\w/.test(line.charAt(start - 1))) start--;
    const word = line.slice(start, cur.ch);
    if (/^\d/.test(word)) return null;
    const from = CodeMirror.Pos(cur.line, start);
    const off = cm.indexFromPos(from);
    const M = mask(src);
    const ctx = { M: M, imp: imports(src), user: userDecls(M), locals: new Set() };
    // names declared as variables shadow packages (h := ...; h.Push is not a package)
    for (const m of M.matchAll(/(?:^|[^\w.])(\w+)\s*(?:,\s*\w+\s*)*:=/g)) ctx.locals.add(m[1]);
    for (const m of M.matchAll(/\bvar\s+(\w+)/g)) ctx.locals.add(m[1]);

    let items = null, mode = 'word';
    if (M[off - 1] === '.') {
      mode = 'member';
      let p = off - 1;                     // the receiver expression, back to its start
      while (p > 0) {
        const c = M[p - 1];
        if (/\w/.test(c) || c === '.') { p--; continue; }
        if (')]}'.includes(c)) {
          const open = { ')': '(', ']': '[', '}': '{' }[c];
          let d = 0, k = p - 1;
          for (; k >= 0; k--) { if (M[k] === c) d++; else if (M[k] === open && --d === 0) break; }
          p = k;
          continue;
        }
        if (c === '&' && !/[\w)\]]/.test(M[p - 2] || '')) { p--; }
        break;
      }
      const recv = M.slice(p, off - 1).trim();
      if (!recv) return null;
      if (/^\w+$/.test(recv) && !ctx.locals.has(recv) && !varType(ctx, recv, off) && STD) {
        const path = pkgPath(ctx, recv);
        if (path) items = pkgMembers(STD[path]);
      }
      if (!items) {
        const type = exprType(ctx, recv, off);
        const ms = membersFor(ctx, type);
        if (ms.length) items = ms.map(e => ({ text: e.name, label: e.label || '' }));
        else if (!word) return null;
      }
    }
    if (!items) {
      if (!word) return null;
      mode = 'word';
      const pool = [];
      for (const k of KEYWORDS) pool.push({ text: k, label: 'keyword' });
      for (const k of Object.keys(BUILTINS)) pool.push({ text: k, label: BUILTINS[k] });
      for (const k of TYPES) pool.push({ text: k, label: 'type' });
      for (const k of CONSTS) pool.push({ text: k, label: 'const' });
      for (const n of Object.keys(ctx.user.funcs)) pool.push({ text: n, label: 'func ' + ctx.user.funcs[n] });
      for (const n of Object.keys(ctx.user.types)) pool.push({ text: n, label: 'type' });
      for (const n of Object.keys(NODE)) pool.push({ text: n, label: 'struct' });
      for (const n of Object.keys(ctx.imp)) pool.push({ text: n, label: 'package ' + ctx.imp[n] });
      for (const n of Object.keys(AUTO)) pool.push({ text: n, label: 'package ' + AUTO[n] + ' (auto import)' });
      for (const n of Object.keys(NAMES)) pool.push({ text: n, label: 'package ' + NAMES[n][0] });
      const local = src.slice(0, off) + ' ' + src.slice(off + word.length);
      for (const w of mask(local).match(/[A-Za-z_]\w+/g) || []) pool.push({ text: w, label: '' });
      items = pool;
    }

    const seen = new Set(), exact = [], loose = [];
    const lw = word.toLowerCase();
    for (const it of items) {
      if (seen.has(it.text)) continue;
      seen.add(it.text);
      if (mode === 'word' && it.text === word) continue;
      if (it.text.startsWith(word)) exact.push(it);
      else if (word && it.text.toLowerCase().includes(lw)) loose.push(it);
    }
    if (!exact.length && !loose.length) return null;
    const byLen = (a, b) => a.text.length - b.text.length || a.text.localeCompare(b.text);
    const byName = (a, b) => a.text.toLowerCase().localeCompare(b.text.toLowerCase()) || a.text.localeCompare(b.text);
    const list = (mode === 'word' ? exact.sort(byLen) : exact.sort(byName)).concat(loose.sort(byLen))
      .slice(0, mode === 'word' ? 50 : 400)
      .map(it => item(it.text, it.label));
    return { list: list, from: from, to: cur };
  }

  function item(text, label) {
    return { text: text, label: label, render(el) {
      el.appendChild(document.createTextNode(text));
      if (label) { const b = document.createElement('span'); b.className = 'hk'; b.textContent = label; el.appendChild(b); }
    } };
  }

  // for tests: complete as if the cursor were at the end of `src`
  function at(src) {
    const lines = src.split('\n');
    const cm = {
      getCursor: () => CodeMirror.Pos(lines.length - 1, lines[lines.length - 1].length),
      getLine: (n) => lines[n], getValue: () => src,
      indexFromPos: (p) => lines.slice(0, p.line).reduce((a, l) => a + l.length + 1, 0) + p.ch,
    };
    const r = hint(cm);
    return r ? r.list.map(x => x.text) : [];
  }

  return { hint: hint, preload: preload, at: at, mask: mask,
    ready: () => !!STD, load: () => { preload(); return loading; } };
})();
