/* attempts.js: what you did before on this problem, and how your code scales.
 *
 *   Attempts.show(host)    earlier runs and solves, with a line by line difference
 *   Growth.ask()           after every test passes: time it at growing sizes
 *
 * The server keeps the code of the last run in each language and of every
 * accepted solve; other runs have only their score, and say so by offering no
 * comparison. */
'use strict';

const Lines = {
  /* the shortest set of changed lines, as [' ' | '-' | '+', text, lineA, lineB] */
  diff(a, b) {
    const A = a.replace(/\s+$/, '').split('\n'), B = b.replace(/\s+$/, '').split('\n');
    let s = 0, e = 0;
    while (s < A.length && s < B.length && A[s] === B[s]) s++;
    while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
    const x = A.slice(s, A.length - e), y = B.slice(s, B.length - e), out = [];
    for (let i = 0; i < s; i++) out.push([' ', A[i], i + 1, i + 1]);
    if (x.length * y.length > 4e6) {                    // too long to compare line by line
      x.forEach((t, i) => out.push(['-', t, s + i + 1, 0])); y.forEach((t, i) => out.push(['+', t, 0, s + i + 1]));
    } else {
      const w = y.length + 1, L = new Uint32Array((x.length + 1) * w);
      for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i * w + j] = x[i] === y[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
      let i = 0, j = 0;
      while (i < x.length || j < y.length) {
        if (i < x.length && j < y.length && x[i] === y[j]) { out.push([' ', x[i], s + i + 1, s + j + 1]); i++; j++; }
        else if (i < x.length && (j >= y.length || L[(i + 1) * w + j] >= L[i * w + j + 1])) { out.push(['-', x[i], s + i + 1, 0]); i++; }
        else { out.push(['+', y[j], 0, s + j + 1]); j++; }
      }
    }
    for (let i = 0; i < e; i++) out.push([' ', A[A.length - e + i], A.length - e + i + 1, B.length - e + i + 1]);
    return out;
  },
  /* drawn with the unchanged stretches folded to one line */
  view(rows, KEEP) {
    const box = el('div', 'df'), near = new Set();
    KEEP = KEEP || 3;
    rows.forEach((r, i) => { if (r[0] !== ' ') for (let k = i - KEEP; k <= i + KEEP; k++) near.add(k); });
    for (let i = 0; i < rows.length; i++) {
      if (!near.has(i)) {
        let n = i; while (n < rows.length && !near.has(n)) n++;
        const from = i, to = n, b = el('button', 'df-gap', (to - from) + (to - from === 1 ? ' line' : ' lines') + ' the same');
        b.onclick = () => { b.replaceWith(...rows.slice(from, to).map((r) => this.row(r))); };
        box.append(b); i = n - 1; continue;
      }
      box.append(this.row(rows[i]));
    }
    return box;
  },
  row([how, text, a, b]) {
    const r = el('div', 'df-r' + (how === '+' ? ' add' : how === '-' ? ' del' : ''));
    r.append(el('span', 'df-n', String(b || a || '')), el('span', 'df-m', how === ' ' ? '' : how), el('code', null, text || ' '));
    return r;
  },
};

const Attempts = {
  host: null, id: null, open: null,

  async show(host) {
    const d = state.current;
    this.host = host; this.id = d.id;
    if (!host.childNodes.length) host.append(el('p', 'hint', 'Looking...'));
    let out;
    try { out = await api('api/attempts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ problemId: d.id }) }); }
    catch (e) { host.textContent = ''; host.append(el('p', 'hint', e.message)); return; }
    if (state.current !== d || !host.isConnected) return;
    this.paint(this.merge(out));
  },

  /* one line for each thing that happened, the newest first; a run and the
     solve it became are the same moment */
  merge(o) {
    const list = o.solves.map((s) => ({ at: s.at, language: s.language, code: s.code, solved: true, via: s.via }));
    const near = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) < 3000;
    o.runs.forEach((r) => {
      const s = list.find((x) => x.solved && x.total == null && x.language === r.language && near(x.at, r.at));
      if (s) { s.passed = r.passed; s.total = r.total; } else list.push(Object.assign({}, r));
    });
    o.last.forEach((l) => {
      if (!l.code) return;
      const r = list.find((x) => x.language === l.language && near(x.at, l.at)) ;
      if (r) r.code = r.code || l.code; else if (l.at) list.push(Object.assign({}, l));
    });
    return list.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  },

  when(iso) {
    const t = new Date(iso), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
    const clock = t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return days === 0 ? 'Today ' + clock : days === 1 ? 'Yesterday ' + clock
      : t.toLocaleDateString([], { day: 'numeric', month: 'short', year: t.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) + ', ' + clock;
  },
  lang(id) { return ((state.current.languages || []).find((l) => l.id === id) || { label: { java: 'Java', rust: 'Rust' }[id] || id }).label; },

  paint(list) {
    const host = this.host;
    host.textContent = '';
    if (!list.length) { host.append(el('p', 'hint', 'Nothing yet. Every run and submission of this problem will be listed here.')); return; }
    const box = el('div', 'at');
    list.forEach((a) => {
      const row = el('div', 'at-r'), t = el('time', null, this.when(a.at)); t.dateTime = a.at;
      const score = a.solved ? 'Accepted' : a.total != null ? a.passed + ' of ' + a.total + ' passed' : 'Saved';
      row.append(t, el('span', 'at-l', this.lang(a.language)), el('span', 'at-s' + (a.solved ? ' solved' : a.total != null && a.passed === a.total ? ' all' : ''), score));
      if (a.code) {
        const b = el('button', 'btn small', 'Compare'); b.setAttribute('aria-expanded', 'false');
        b.onclick = () => this.toggle(a, row, b);
        row.append(b);
      }
      box.append(row);
    });
    host.append(box);
    if (list.some((a) => !a.code)) host.append(el('p', 'hint', 'The code is kept for the last run in each language and for every accepted one. The other runs keep only their score.'));
  },

  toggle(a, row, btn) {
    const was = this.open;
    if (was) { was.box.remove(); was.btn.setAttribute('aria-expanded', 'false'); this.open = null; if (was.btn === btn) return; }
    const box = el('div', 'at-d'), now = this.current(a.language), rows = Lines.diff(now, a.code);
    const add = rows.filter((r) => r[0] === '+').length, del = rows.filter((r) => r[0] === '-').length, bar = el('div', 'rowbtns');
    const n = (k, w) => k + ' line' + (k === 1 ? '' : 's') + ' ' + w;
    bar.append(el('p', null, !here ? 'The editor no longer has this language. Your code is kept here to read and copy.' : add + del ? 'Going back to this would add ' + n(add, '') + 'and remove ' + n(del, '').trim() + '.' : 'This is the same as the code you have now.'));
    const here = state.current.languages.some((l) => l.id === a.language);
    if (add + del && here) {
      const b = el('button', 'btn small primary', 'Restore this code');
      b.onclick = () => { this.restore(a); this.toggle(a, row, btn); };
      bar.append(b);
    }
    box.append(bar);
    if (add + del && here) box.append(Lines.view(rows)); else { const p = el('pre'); p.textContent = a.code; box.append(p); }
    row.after(box); btn.setAttribute('aria-expanded', 'true');
    this.open = { box, btn };
  },

  current(lang) {
    if (lang === state.lang && state.editor) return state.editor.getValue();
    const key = state.current.id + ':' + lang, sub = ((state.current.progress || {}).submissions || {})[lang];
    return state.buffers[key] != null ? state.buffers[key] : (sub && sub.code) || (state.current.languages.find((l) => l.id === lang) || {}).starter || '';
  },
  /* one edit, so one undo takes it back */
  restore(a) {
    if (a.language !== state.lang) Bench.language(a.language);
    Bench.replace(a.code);
    Bench.say('That code is in the editor again. Ctrl+Z takes it back.');
  },
};

/* ------------------------------------------------------------- how it scales */
const Growth = {
  data: null, id: null, code: '',
  has(id) { return !!this.data && this.id === id && state.lang === 'python' && state.editor && state.editor.getValue() === this.code; },

  async ask() {
    const d = state.current, code = state.editor.getValue();
    if (state.lang !== 'python' || !d.solution || !d.solution.verified || this.has(d.id)) return;
    let out;
    try { out = await api('api/growth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ problemId: d.id, language: 'python', code }) }); }
    catch (e) { return; }
    if (state.current !== d || !(out.points || []).length || !state.editor || state.editor.getValue() !== code) return;
    this.data = out; this.id = d.id; this.code = code;
    if (!Tests.form) Tests.paint();
  },

  ms(x) { return x >= 100 ? Math.round(x) + ' ms' : x >= 10 ? x.toFixed(0) + ' ms' : x.toFixed(1) + ' ms'; },
  card() {
    const g = this.data, p = g.points, last = p[p.length - 1], W = 230, H = 84, L = 6, B = 16;
    const box = el('figure', 'gr'), x = (n) => L + (W - 2 * L) * n / last.n, top = Math.max(...p.map((q) => q.ms)), y = (m) => H - B - (H - B - 10) * m / top;
    const say = el('figcaption'), k = g.perDoubling;
    say.append(el('b', null, 'Twice the input takes ' + (k < 1.15 ? 'about the same time.' : k > 1.85 && k < 2.15 ? 'about twice as long.' : 'about ' + k.toFixed(1) + ' times as long.')),
      el('span', null, 'Measured from ' + p[0].n.toLocaleString() + ' to ' + last.n.toLocaleString() + ' ' + (g.unit || 'values') + '. The largest took ' + this.ms(last.ms) + '.'));
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', p.map((q) => q.n + ' ' + (g.unit || 'values') + ', ' + this.ms(q.ms)).join('; '));
    svg.innerHTML = '<path class="ax" d="M' + L + ' ' + (H - B) + 'H' + (W - L) + '"/><path class="ln" d="M' + p.map((q) => x(q.n).toFixed(1) + ' ' + y(q.ms).toFixed(1)).join('L') + '"/>' +
      p.map((q) => '<circle cx="' + x(q.n).toFixed(1) + '" cy="' + y(q.ms).toFixed(1) + '" r="3.500"><title>' + q.n.toLocaleString() + ' ' + (g.unit || 'values') + ', ' + this.ms(q.ms) + '</title></circle>').join('') +
      '<text x="' + L + '" y="' + (H - 3) + '">0</text><text x="' + (W - L) + '" y="' + (H - 3) + '" text-anchor="end">' + last.n.toLocaleString() + '</text>';
    box.append(svg, say);
    return box;
  },
};
