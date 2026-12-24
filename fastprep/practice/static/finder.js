/* Find this problem: paste a statement from anywhere and get the bank's
 * closest problems, scored and explained.
 *
 * Loaded before app.js; borrows $, el, esc, api, state and openProblem. */
'use strict';

const Finder = {
  open() {
    View.open('find');
    pushUrl();
    setTimeout(() => $('#findText').focus(), 0);
  },

  close() { View.leave(); },

  toggle() { state.finderOpen ? this.close() : this.open(); },

  async find() {
    const text = $('#findText').value;
    const host = $('#findResults');
    const hint = $('#findHint');
    if (text.trim().length < 8) { hint.textContent = 'Paste a little more than that.'; return; }
    hint.textContent = 'Looking through every problem.';
    host.classList.add('busy');
    $('#findGo').disabled = true;
    let out;
    try {
      out = await api('api/match', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text, limit: 12 }),
      });
    } catch (e) {
      hint.textContent = 'The search did not answer: ' + e.message;
      $('#findGo').disabled = false; host.classList.remove('busy');
      return;
    }
    $('#findGo').disabled = false; host.classList.remove('busy');
    const q = out.query || {};
    const used = [q.terms + ' words'];
    if (q.literals) used.push(q.literals + ' example values');
    if (q.magnitudes && q.magnitudes.length) used.push('the limits ' + q.magnitudes.join(', '));
    hint.textContent = 'Compared ' + used.join(', ') + ' with ' + q.candidates + ' likely problems.' +
      (q.topics && q.topics.length ? ' It reads like ' + q.topics.slice(0, 3).map(t => pretty(t).toLowerCase()).join(', ') + '.' : '');
    this.paint(out.results || []);
    if (matchMedia('(max-width:900px)').matches) $('#finderPane').scrollIntoView({ behavior: Motion.on ? 'smooth' : 'auto' });
  },

  /* before anything is searched, the board says what the search listens to */
  blank() {
    const host = $('#findResults'); host.textContent = '';
    const box = el('div', 'find-blank');
    box.append(el('h2', null, 'What gives a problem away'));
    const list = el('ol');
    [['Example values', 'The same numbers in the same example is as good as a name.'], ['Wording', 'With the company story taken out: carts, robots and servers do not count.'],
      ['The title', 'If you remember any of it.'], ['The function', 'Its name, and what goes in and out.'], ['The limits', 'n up to 10^5 narrows it more than you would think.']]
      .forEach(([a, b]) => { const li = el('li'); li.append(el('b', null, a), el('span', null, b)); list.append(li); });
    box.append(list); host.append(box);
  },

  paint(results) {
    const host = $('#findResults');
    host.textContent = '';
    if (!results.length) {
      const no = el('div', 'nothing');
      no.append(el('h2', null, 'Nothing in the bank looks like that'), el('p', null, 'No wording, value or function in it is shared with any problem. If you have its examples, add them and look again.'));
      host.append(no);
      return;
    }
    const best = results[0];
    const top = el('div', 'find-says');
    top.append(el('h2', null, best.score >= 70 ? 'This is it, most likely' : best.score < 35 ? 'No close match' : 'It could be one of these'));
    if (best.score < 35) top.append(el('p', null, 'These are the nearest, but none is clearly the same. It may not be in the bank, or the text needs its examples or limits.'));
    host.append(top);
    const list = el('ol', 'find-list');
    results.forEach((r) => {
      const card = el('li', 'find-card ' + labelClass(r.label));
      const score = el('div', 'find-score'); score.title = r.score + ' of 100';
      const bar = el('span', 'find-bar-track'), fill = el('i'); fill.style.transform = 'scaleY(' + Math.max(.03, r.score / 100) + ')';
      bar.append(fill); score.append(el('b', null, String(r.score)), bar);
      const mid = el('div', 'find-mid');
      const line = el('div', 'find-meta');
      if (r.company) line.append(companyLabel(r.company));
      if (r.difficulty) line.append(el('span', 'lvl ' + r.difficulty, pretty(r.difficulty)));
      if (r.status) { const s = el('span', 'find-status'); s.append(el('span', 'floor ' + r.status), STATUS_WORD[r.status] || pretty(r.status)); line.append(s); }
      mid.append(problemLink(r.id, 'find-title r-name', cleanTitle(r.title) || r.title), el('span', 'find-label', pretty(r.label)), line);
      if (r.why && r.why.length) {
        const why = el('ul', 'find-why');
        r.why.forEach(w => why.append(el('li', null, w)));
        mid.append(why);
      }
      if (r.also && r.also.length) {
        const also = el('div', 'find-also');
        also.append(el('span', null, 'Also asked at'));
        r.also.forEach(a => { const b = problemLink(a.id, 'chip', a.company || a.id); b.title = 'Score ' + a.score; also.append(b); });
        mid.append(also);
      }
      card.append(score, mid);
      list.append(card);
    });
    host.append(list);
    $('#finderPane').scrollTop = 0;
  },

  wire() {
    $('#findBtn').onclick = () => this.toggle();
    $('#finderCloseBtn').onclick = () => this.close();
    $('#findGo').onclick = () => this.find();
    $('#findClear').onclick = () => { $('#findText').value = ''; this.blank(); $('#findHint').textContent = 'Ctrl+Enter searches.'; $('#findText').focus(); };
    this.blank();
    $('#findText').addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); this.find(); }
    });
  },
};

function labelClass(label) {
  if (label === 'same problem') return 'same';
  if (label === 'probably the same') return 'probable';
  if (label === 'related') return 'related';
  return 'weak';
}
