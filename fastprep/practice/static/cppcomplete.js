/* cppcomplete.js — C++ completion that knows what a name is.
 *
 * After `st.` it looks up how `st` was declared in the buffer (a parameter,
 * a local, a member, `auto x = vector<int>(...)`), and offers that type's
 * members only: a stack gets push/pop/top, never push_front. Indexing is
 * followed (`grid[i].` is the row type, `mp[k].` the mapped type), and so
 * are `->` on TreeNode / ListNode. Anywhere else it offers keywords, STL
 * types and algorithms, and every name already in the buffer.
 */
'use strict';

window.CppComplete = (function () {
  const SEQ = ['size', 'empty', 'clear', 'begin', 'end', 'rbegin', 'rend', 'swap'];
  const MEMBERS = {
    vector: SEQ.concat(['push_back', 'pop_back', 'emplace_back', 'back', 'front', 'insert', 'erase',
      'resize', 'reserve', 'assign', 'at', 'data', 'capacity', 'cbegin', 'cend', 'emplace', 'shrink_to_fit']),
    deque: SEQ.concat(['push_back', 'push_front', 'pop_back', 'pop_front', 'emplace_back',
      'emplace_front', 'back', 'front', 'insert', 'erase', 'resize', 'assign', 'at']),
    list: SEQ.concat(['push_back', 'push_front', 'pop_back', 'pop_front', 'emplace_back',
      'emplace_front', 'back', 'front', 'insert', 'erase', 'remove', 'reverse', 'sort', 'splice',
      'unique', 'merge']),
    stack: ['push', 'pop', 'top', 'empty', 'size', 'emplace', 'swap'],
    queue: ['push', 'pop', 'front', 'back', 'empty', 'size', 'emplace', 'swap'],
    priority_queue: ['push', 'pop', 'top', 'empty', 'size', 'emplace', 'swap'],
    set: SEQ.concat(['insert', 'erase', 'find', 'count', 'contains', 'lower_bound', 'upper_bound',
      'emplace', 'equal_range']),
    map: SEQ.concat(['insert', 'erase', 'find', 'count', 'contains', 'lower_bound', 'upper_bound',
      'emplace', 'at', 'equal_range', 'try_emplace', 'insert_or_assign']),
    unordered_set: SEQ.slice(0, 5).concat(['insert', 'erase', 'find', 'count', 'contains', 'emplace',
      'reserve', 'bucket_count', 'load_factor']),
    unordered_map: SEQ.slice(0, 5).concat(['insert', 'erase', 'find', 'count', 'contains', 'emplace',
      'at', 'reserve', 'try_emplace', 'insert_or_assign']),
    string: SEQ.concat(['length', 'push_back', 'pop_back', 'back', 'front', 'substr', 'find',
      'rfind', 'find_first_of', 'find_last_of', 'find_first_not_of', 'insert', 'erase', 'replace',
      'append', 'compare', 'c_str', 'data', 'resize', 'reserve', 'at', 'starts_with', 'ends_with']),
    pair: ['first', 'second', 'swap'],
    tuple: [],
    bitset: ['set', 'reset', 'flip', 'test', 'count', 'any', 'none', 'all', 'size', 'to_string',
      'to_ulong', 'to_ullong'],
    array: SEQ.concat(['fill', 'back', 'front', 'at', 'data']),
    TreeNode: ['val', 'left', 'right'],
    ListNode: ['val', 'next'],
    iterator: ['first', 'second'],
  };
  MEMBERS.multiset = MEMBERS.set;
  MEMBERS.multimap = MEMBERS.map;
  MEMBERS.unordered_multiset = MEMBERS.unordered_set;
  MEMBERS.unordered_multimap = MEMBERS.unordered_map;

  const KEYWORDS = ('auto bool break case catch char class const constexpr continue default delete ' +
    'do double else enum false float for if inline int long namespace new nullptr operator private ' +
    'public return short signed sizeof static struct switch template this throw true try typedef ' +
    'typename unsigned using void while').split(' ');
  const TYPES = Object.keys(MEMBERS).filter(k => k !== 'iterator')
    .concat(['size_t', 'int64_t', 'uint64_t', 'function']);
  const FUNCS = ('sort stable_sort reverse unique accumulate iota min max min_element max_element ' +
    'swap fill memset abs gcd lcm greater less to_string stoi stol stoll stod lower_bound ' +
    'upper_bound binary_search next_permutation prev_permutation partial_sum count count_if ' +
    'find find_if all_of any_of none_of make_pair make_tuple tie get numeric_limits isdigit isalpha ' +
    'isalnum islower isupper tolower toupper sqrt pow floor ceil log2 hypot __builtin_popcount ' +
    '__builtin_popcountll __builtin_clz __builtin_ctz INT_MAX INT_MIN LLONG_MAX LLONG_MIN cout cin ' +
    'endl move emplace_back push_back').split(' ');

  /* ---- types ---------------------------------------------------------- */
  // Split "map<string, vector<int>>" into {name: "map", args: ["string", "vector<int>"]}.
  function parseType(t) {
    t = (t || '').replace(/\bstd::/g, '').replace(/\bconst\b/g, '').trim();
    const lt = t.indexOf('<');
    if (lt < 0) return { name: t.replace(/[&*\s]/g, ''), args: [], ptr: /\*/.test(t) };
    const name = t.slice(0, lt).trim();
    const inner = t.slice(lt + 1, t.lastIndexOf('>'));
    const args = [];
    let depth = 0, cur = '';
    for (const ch of inner) {
      if (ch === '<') depth++;
      if (ch === '>') depth--;
      if (ch === ',' && depth === 0) { args.push(cur.trim()); cur = ''; continue; }
      cur += ch;
    }
    if (cur.trim()) args.push(cur.trim());
    return { name: name, args: args, ptr: /\*\s*$/.test(t) };
  }

  // What indexing one level into a value of this type gives.
  function indexInto(t) {
    const p = parseType(t);
    if (['vector', 'deque', 'array'].includes(p.name)) return p.args[0] || '';
    if (['map', 'unordered_map'].includes(p.name)) return p.args[1] || '';
    if (p.name === 'string') return 'char';
    return '';
  }
  // What `.front()`, `.top()`, `*it` etc. give - used for chained calls.
  function elementOf(t) {
    const p = parseType(t);
    if (['map', 'unordered_map', 'multimap'].includes(p.name)) return 'pair<' + p.args.join(',') + '>';
    return p.args[0] || '';
  }

  const TYPE_RE = '((?:const\\s+)?(?:std::)?[A-Za-z_]\\w*(?:\\s*<[^;(){}]*>)?)\\s*[&*]*\\s*';
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  // Find how `name` was declared, looking at the text before the cursor first.
  function declaredType(text, name) {
    const re = new RegExp(TYPE_RE + '\\b' + escapeRe(name) + '\\b\\s*(?=[;=,(){\\[:])', 'g');
    let m, best = '';
    while ((m = re.exec(text))) {
      const t = m[1].trim();
      const head = parseType(t).name;
      if (['return', 'else', 'case', 'new', 'delete', 'throw', 'using', 'namespace'].includes(head)) continue;
      if (head === 'auto') {
        // auto x = vector<int>(n)  /  auto x = make_pair(..)  /  auto x = other
        const rest = text.slice(m.index + m[0].length);
        const rhs = (rest.match(/^\s*=\s*([^;]+)/) || [])[1] || '';
        const ctor = rhs.match(/^\s*((?:std::)?[A-Za-z_]\w*\s*(?:<[^;(){}]*>)?)\s*[({]/);
        if (ctor && MEMBERS[parseType(ctor[1]).name]) { best = ctor[1]; continue; }
        if (/^\s*make_pair\b/.test(rhs)) { best = 'pair<auto,auto>'; continue; }
        const other = rhs.match(/^\s*([A-Za-z_]\w*)\s*$/);
        if (other && other[1] !== name) { const t2 = declaredType(text, other[1]); if (t2) best = t2; }
        continue;
      }
      best = t;
    }
    // range-for: for (auto& x : container)
    const rf = new RegExp('for\\s*\\(\\s*(?:const\\s+)?auto\\s*[&*]*\\s*' + escapeRe(name) + '\\s*:\\s*([A-Za-z_]\\w*)', 'g');
    while ((m = rf.exec(text))) {
      const ct = declaredType(text.slice(0, m.index), m[1]);
      if (ct) best = parseType(ct).name === 'string' ? 'char' : elementOf(ct);
    }
    return best;
  }

  // The type of the expression just before a `.` or `->` at `end`.
  function receiverType(text, end) {
    // walk back over  name [..] [..] . name() ...  keeping only simple shapes
    const before = text.slice(0, end);
    const m = before.match(/([A-Za-z_]\w*)((?:\s*\[[^\[\]]*\])*)((?:\s*(?:\.|->)\s*[A-Za-z_]\w*\s*(?:\(\s*\))?)*)\s*$/);
    if (!m) return '';
    let t = declaredType(text, m[1]);
    if (!t) return '';
    const idx = (m[2].match(/\[/g) || []).length;
    for (let k = 0; k < idx; k++) t = indexInto(t);
    // follow members like  .first  .front()  .top()  ->left
    const steps = m[3].match(/[A-Za-z_]\w*\s*(\(\s*\))?/g) || [];
    for (const s of steps) {
      const nm = s.replace(/[\s()]/g, '');
      const p = parseType(t);
      if (p.name === 'pair') t = nm === 'first' ? p.args[0] : nm === 'second' ? p.args[1] : '';
      else if (['front', 'back', 'top'].includes(nm)) t = elementOf(t);
      else if (p.name === 'TreeNode' && ['left', 'right'].includes(nm)) t = 'TreeNode*';
      else if (p.name === 'ListNode' && nm === 'next') t = 'ListNode*';
      else t = '';
      if (!t) return '';
    }
    return t;
  }

  function membersFor(t) {
    const p = parseType(t);
    return MEMBERS[p.name] || null;
  }

  /* ---- the hint function ---------------------------------------------- */
  function hint(cm) {
    const cur = cm.getCursor(), line = cm.getLine(cur.line);
    let start = cur.ch;
    while (start && /\w/.test(line.charAt(start - 1))) start--;
    const word = line.slice(start, cur.ch);
    const from = CodeMirror.Pos(cur.line, start);
    const text = cm.getValue();
    const offset = cm.indexFromPos(from);
    const before = line.slice(0, start);

    let pool = null, kind = 'member';
    const dot = before.match(/(\.|->)\s*$/);
    if (dot) {
      const t = receiverType(text, offset - dot[0].length);
      pool = t ? membersFor(t) : null;
      if (pool) kind = parseType(t).name;
      if (!pool && !word) return null;            // unknown type: say nothing rather than guess
    } else if (/::\s*$/.test(before)) {
      pool = TYPES.concat(FUNCS);
      kind = 'std';
    }
    if (!pool) {
      if (!word) return null;
      const local = text.match(/[A-Za-z_]\w{1,}/g) || [];
      pool = KEYWORDS.concat(TYPES, FUNCS, local);
      kind = '';
    }
    const seen = new Set(), exact = [], loose = [];
    const lw = word.toLowerCase();
    for (const w of pool) {
      if (seen.has(w) || (w === word && kind === '')) continue;
      seen.add(w);
      if (w.startsWith(word)) exact.push(w);
      else if (word && w.toLowerCase().includes(lw)) loose.push(w);
    }
    if (!exact.length && !loose.length) return null;
    const byLen = (a, b) => a.length - b.length || a.localeCompare(b);
    const list = (kind ? exact.sort() : exact.sort(byLen)).concat(loose.sort(byLen)).slice(0, 50)
      .map(w => ({ text: w, render(el) {
        el.appendChild(document.createTextNode(w));
        if (kind) { const b = document.createElement('span'); b.className = 'hk'; b.textContent = kind; el.appendChild(b); }
      } }));
    return { list: list, from: from, to: cur };
  }

  return { hint: hint, declaredType: declaredType, receiverType: receiverType, parseType: parseType };
})();
