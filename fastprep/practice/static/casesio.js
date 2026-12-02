/* casesio.js — test cases in and out as text.
 *
 * parse(text, params, outType) reads many cases at once, in any of:
 *
 *   JSON, objects keyed by parameter name (expected and note optional):
 *     [ {"nums": [1,2,3], "k": 2, "expected": 5, "note": "small"},
 *       {"nums": [], "k": 0} ]
 *   JSON, positional arrays: [ [[1,2,3], 2, 5], [[], 0] ]   (inputs..., expected?)
 *   JSON, {"input": {...} or [...], "output": ...} items, or {"cases": [...]}
 *   One value per line, cases separated by a blank line (an extra last line
 *   is the expected output) - LeetCode's testcase box, pasted as is.
 *   Statement style:  Input: nums = [1,2,3], k = 2
 *                     Output: 5
 *
 * Every bank value is JSON, so a value becomes its JSON text; a string given
 * for a non-string parameter is taken as that JSON text ("nums": "[1,2]").
 *
 * dump(cases, params) writes cases back out as the first format, one case
 * per line, so they can be copied, edited and pasted back in.
 */
'use strict';

(function (root) {
  const STRINGY = /^(String|char|Character)$/;
  const EXPECTED = ['expected', 'output', 'answer', 'out', 'expectedOutput'];

  /* a value typed as text (line and statement formats) is already JSON text */
  function Raw(text) { this.text = text; }

  function raw(value, type, what) {
    if (value instanceof Raw) {
      const t = value.text.trim();
      try { JSON.parse(t); return t; } catch (e) { /* fall through */ }
      if (STRINGY.test(type || '')) return JSON.stringify(t);       /* an unquoted string */
      throw new Error(what + ': ' + clip(t) + ' is not valid JSON');
    }
    if (typeof value === 'string' && !STRINGY.test(type || '')) {
      const t = value.trim();
      try { JSON.parse(t); } catch (e) { throw new Error(what + ': ' + clip(t) + ' is not valid JSON'); }
      return t;
    }
    if (value === undefined) throw new Error(what + ' is missing');
    return JSON.stringify(value);
  }

  function rawExpected(value, outType) {
    if (value === undefined || value === null) return '';
    if (value instanceof Raw) return value.text.trim();
    if (typeof value === 'string' && !STRINGY.test(outType || '')) return value.trim();
    return JSON.stringify(value);
  }

  function clip(s) { s = String(s); return s.length > 60 ? s.slice(0, 57) + '...' : s; }

  /* one case from a JSON item */
  function fromItem(item, params, outType, n) {
    const where = 'case ' + n;
    const N = params.length;
    let named = null, positional = null, expected, note = '';
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const input = item.input !== undefined ? item.input : item.inputs;
      if (input !== undefined) {
        if (Array.isArray(input) && input.length && input.every((v) => v instanceof Raw)) positional = input;
        else if (Array.isArray(input) && !(N === 1 && !isNamedList(input))) positional = input;
        else if (input && typeof input === 'object' && !Array.isArray(input)) named = input;
        else positional = [input];
      } else {
        named = {};
        Object.keys(item).forEach((k) => {
          if (EXPECTED.includes(k) || k === 'note') return;
          named[k] = item[k];
        });
      }
      EXPECTED.forEach((k) => { if (item[k] !== undefined && expected === undefined) expected = item[k]; });
      if (item.note != null) note = String(item.note);
    } else if (Array.isArray(item) && N > 1) {
      positional = item;
    } else {
      positional = [item];                       /* one parameter: the item is its value */
    }
    const inputs = [];
    if (named) {
      const extra = Object.keys(named).filter((k) => !params.some((p) => p.name === k));
      if (extra.length) {
        throw new Error(where + ': unknown ' + (extra.length > 1 ? 'inputs ' : 'input ') + extra.join(', ') +
                        ' (this problem takes ' + params.map((p) => p.name).join(', ') + ')');
      }
      params.forEach((p) => {
        if (!(p.name in named)) throw new Error(where + ': missing ' + p.name);
        inputs.push({ name: p.name, type: p.type, rawValue: raw(named[p.name], p.type, where + ', ' + p.name) });
      });
    } else {
      if (positional.length !== N && positional.length !== N + 1) {
        throw new Error(where + ': expected ' + N + ' value' + (N === 1 ? '' : 's') +
                        ' (' + params.map((p) => p.name).join(', ') + ')' +
                        ' or ' + (N + 1) + ' with the expected output, got ' + positional.length);
      }
      params.forEach((p, i) => inputs.push({ name: p.name, type: p.type,
                                             rawValue: raw(positional[i], p.type, where + ', ' + p.name) }));
      if (positional.length === N + 1 && expected === undefined) expected = positional[N];
    }
    return { inputs, expected: rawExpected(expected, outType), note };
  }

  function isNamedList(a) { return a.every((x) => x && typeof x === 'object' && 'name' in x); }

  /* "nums = [1, 2], k = 3" -> [["nums", "[1, 2]"], ["k", "3"]], or null */
  function assignments(line) {
    const parts = [];
    let depth = 0, q = null, cur = '';
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { cur += c; if (c === '\\') { cur += line[++i] || ''; } else if (c === q) q = null; continue; }
      if (c === '"' || c === "'") { q = c; cur += c; continue; }
      if ('[{('.includes(c)) depth++;
      if (']})'.includes(c)) depth--;
      if (c === ',' && depth === 0) { parts.push(cur); cur = ''; continue; }
      cur += c;
    }
    parts.push(cur);
    const out = [];
    for (const p of parts) {
      const m = /^\s*([A-Za-z_]\w*)\s*=\s*([\s\S]*)$/.exec(p);
      if (m) out.push([m[1], m[2].trim()]);
      else if (out.length) out[out.length - 1][1] += ',' + p;      /* a comma inside a bare value */
      else return null;
    }
    return out.length ? out : null;
  }

  function fromText(text, params, outType) {
    const N = params.length;
    const cases = [];
    const lines = text.replace(/\r/g, '').split('\n');

    /* statement style: Input: ... / Output: ... */
    if (lines.some((l) => /^\s*Input\s*:/i.test(l))) {
      let cur = null;
      const flush = () => { if (cur) cases.push(cur); cur = null; };
      lines.forEach((l) => {
        let m;
        if ((m = /^\s*Input\s*:\s*(.*)$/i.exec(l))) {
          flush();
          cur = { named: {}, expected: undefined, n: cases.length + 1 };
          addAssign(cur, m[1]);
        } else if ((m = /^\s*Output\s*:\s*(.*)$/i.exec(l)) && cur) {
          cur.expected = new Raw(m[1]);
        } else if (cur && cur.expected === undefined && /=/.test(l) && !/^\s*Explanation/i.test(l)) {
          addAssign(cur, l);                       /* inputs continued on the next line */
        }
      });
      flush();
      return cases.map((c) => fromItem(Object.assign({}, c.named,
        c.expected !== undefined ? { expected: c.expected } : {}), params, outType, c.n));
    }

    /* blocks separated by blank lines; or one block of N lines per case */
    const blocks = [];
    let b = [];
    lines.forEach((l) => { if (l.trim()) b.push(l.trim()); else if (b.length) { blocks.push(b); b = []; } });
    if (b.length) blocks.push(b);
    if (blocks.length === 1 && N && blocks[0].length > N + 1 && blocks[0].length % N === 0 &&
        !blocks[0].some((l) => assignments(l))) {
      const one = blocks.pop();
      for (let i = 0; i < one.length; i += N) blocks.push(one.slice(i, i + N));
    }
    return blocks.map((blk, k) => {
      const n = k + 1;
      const named = {};
      let any = false;
      const values = [];
      blk.forEach((l) => {
        const a = assignments(l);
        if (a && a.every(([name]) => params.some((p) => p.name === name) || EXPECTED.includes(name) || name === 'note')) {
          a.forEach(([name, v]) => { named[name] = new Raw(v); any = true; });
        } else values.push(l);
      });
      if (any) {
        if (values.length === 1 && !EXPECTED.some((e) => e in named)) named.expected = new Raw(values[0]);
        else if (values.length) throw new Error('case ' + n + ': cannot read ' + clip(values[0]));
        return fromItem(named, params, outType, n);
      }
      return fromItem({ input: values.slice(0, N).map((v) => new Raw(v)),
                        expected: values[N] === undefined ? undefined : new Raw(values[N]) }, params, outType, n);
    });

    function addAssign(cur, s) {
      const a = assignments(s);
      if (!a) throw new Error('case ' + cur.n + ': cannot read ' + clip(s));
      a.forEach(([name, v]) => { cur.named[name] = new Raw(v); });
    }
  }

  /* -> {cases: [{inputs, expected, note}], error} */
  function parse(text, params, outType) {
    const t = (text || '').trim();
    if (!t) return { cases: [], error: null };
    let data, jsonError = null;
    try { data = JSON.parse(t); } catch (e) { jsonError = e.message; }
    try {
      if (jsonError === null) {
        let items = data;
        if (data && !Array.isArray(data) && typeof data === 'object') {
          items = Array.isArray(data.cases) ? data.cases : Array.isArray(data.tests) ? data.tests : [data];
        } else if (!Array.isArray(data)) {
          items = [data];
        }
        return { cases: items.map((it, i) => fromItem(it, params, outType, i + 1)), error: null };
      }
      return { cases: fromText(t, params, outType), error: null };
    } catch (e) {
      /* it looked like JSON but wasn't: the JSON error is the useful one */
      if (jsonError && /^[\[{]/.test(t) && /[\]}]\s*$/.test(t) && t.indexOf('\n\n') < 0 &&
          /^\s*[\[{]\s*$|^\s*\{/m.test(t.split('\n')[0] + '\n' + (t.split('\n')[1] || ''))) {
        return { cases: [], error: 'not valid JSON: ' + jsonError };
      }
      return { cases: [], error: e.message };
    }
  }

  function value(rawText) {
    try { return JSON.parse(rawText); } catch (e) { return rawText; }
  }

  /* cases in the runner's shape -> the JSON format above, one case per line */
  function dump(cases) {
    const rows = cases.map((c) => {
      const o = {};
      (c.inputs || []).forEach((i) => { o[i.name] = value(i.rawValue); });
      if (c.expectedRaw != null && c.expectedRaw !== '') o.expected = value(c.expectedRaw);
      if (c.note) o.note = c.note;
      return '  ' + JSON.stringify(o);
    });
    return '[\n' + rows.join(',\n') + '\n]\n';
  }

  /* a starter for the bulk box, from the problem's first example */
  function template(example) {
    if (!example) return '[\n]\n';
    return dump([example, Object.assign({}, example, { note: 'another case' })]);
  }

  const api = { parse, dump, template, assignments };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CasesIO = api;
})(typeof window !== 'undefined' ? window : this);
