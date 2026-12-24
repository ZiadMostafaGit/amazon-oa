/* path.js: one topic, opened. The building itself is drawn by city.js; this fills
 * the words beside it: what the technique does, what to read, what it needs and
 * unlocks, its techniques in order, and why each problem is there.
 *
 * Loaded before app.js; borrows $, el, state, Study and City from there. */
'use strict';

const Path = {
  last: null,            // the topic that was open last, for the p key

  /* a topic by name; without one, the topic of the problem you are on or the one in the address, or the whole city */
  show(id) {
    const on = View.current() === 'solve' && state.current && state.current.path;
    id = id || (on && on.node) || new URLSearchParams(location.search).get('node');
    if (!id) return Today.show();
    state.pathNode = this.last = id;
    View.open('path');
    state.pathNode = id;
    pushUrl();
    const p = new URLSearchParams(location.search); p.set('node', id);
    history.replaceState(history.state, '', '?' + p.toString());
    return City.topic(id);
  },

  close() { Today.show(); },

  toggle() {
    if (state.pathOpen) { Today.show(); return; }
    const on = View.current() === 'solve' && state.current && state.current.path, nx = City.next && City.next.at;
    const id = (on && on.node) || this.last || (nx && nx.t.id);
    if (id) this.show(id); else City.load().then(() => { const n = City.next && City.next.at; n ? this.show(n.t.id) : Today.show(); });
  },

  /* ------------------------------------------------------------ the words */
  fill(t, info) {
    const n = t.node, head = $('#cityTopic .ct-head');
    head.textContent = '';
    const bar = el('div', 'ct-bar'), back = el('button', 'btn ct-back', 'Whole city');
    back.onclick = () => Today.show();
    bar.append(back);
    const go = (o, word, d) => {
      const b = el('button', 'iconbtn ct-go');
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
      b.setAttribute('aria-label', o ? word + ' topic: ' + o.title : 'No ' + word.toLowerCase() + ' topic');
      if (o) b.title = word + ': ' + o.title; else b.disabled = true;
      b.onclick = () => this.show(o.id);
      return b;
    };
    const step = el('span', 'ct-step');
    step.append(go(info.prev, 'Previous', 'M15 18l-6-6 6-6'), el('span', 'ct-at', 'Topic ' + t.n + ' of ' + info.of), go(info.next, 'Next', 'M9 6l6 6-6 6'));
    bar.append(step);
    head.append(bar);

    const top = el('div', 'ct-top'), say = el('div');
    const h = el('h1', null, t.title); h.id = 'cityTopicTitle'; h.tabIndex = -1;
    const weeks = n.weeks || [];
    say.append(h, el('p', 'ct-count', info.solved + ' of ' + t.p.length + ' solved' + (weeks.length ? ', week ' + weeks.join(' and ') : '')));
    top.append(this.sign(t), say);
    head.append(top);

    const about = el('button', 'linkbtn ct-about', 'About this topic'); about.onclick = () => $('#todayView').classList.toggle('about');
    const rest = el('div', 'ct-rest'), shut = el('button', 'btn small ct-shut', 'Close'); shut.onclick = () => $('#todayView').classList.remove('about'); rest.append(shut); head.append(about, rest);
    const m = Machines.M[t.id];
    if (m) rest.append(el('p', 'ct-how', m.how));

    const list = (word, all) => {
      if (!all.length) return;
      const p = el('p', 'ct-kin', word + ' ');
      all.forEach((o, i) => { const s = el('span'), b = el('button', 'linkbtn', o.title); b.onclick = () => this.show(o.id); s.append(b, i < all.length - 1 ? ', ' : ''); p.append(s); });
      rest.append(p);
    };
    list('Needs', info.needs); list('Unlocks', info.unlocks);

    if ((n.chapters || []).length) {
      const read = el('div', 'ct-read');
      read.append(el('h2', null, 'Read first'));
      n.chapters.forEach((c) => {
        const b = el('button', 'chip' + (c.hasArticle ? '' : ' empty'), c.title);
        b.title = c.hasArticle ? 'Open the chapter' : 'No chapter written yet: the problems still teach it';
        b.onclick = () => Study.open(c.slug);
        read.append(b);
      });
      rest.append(read);
    }
    if ((n.techniques || []).length) {
      const box = el('div', 'ct-tech'), ol = el('ol');
      box.append(el('h2', null, 'Techniques, in order'), ol);
      n.techniques.forEach(q => {
        const mine = t.p.filter(p => p.teaches === q), got = mine.filter(p => p.status === 'solved').length;
        const li = el('li'), b = el('button');
        b.append(el('span', null, q), el('span', 'ct-tn', mine.length ? got + '/' + mine.length : ''));
        b.title = mine.length ? 'Shows the problems that teach it' : 'Taught inside the practice problems';
        b.onpointerenter = b.onfocus = () => City.teach(q); b.onpointerleave = b.onblur = () => City.teach(null);
        b.onclick = () => City.teach(q);
        li.append(b); ol.append(li);
      });
      rest.append(box);
    }
    head.scrollTop = 0;
  },

  /* the machine that is this technique: it runs once when you arrive, and again when asked */
  sign(t) {
    const m = Machines.M[t.id], b = el('button', 'ct-sign'), cv = el('canvas');
    b.setAttribute('aria-label', 'Run the machine for ' + t.title);
    b.append(cv);
    if (!m) { b.hidden = true; return b; }
    let raf = 0, t0 = 0;
    const stop = () => { cancelAnimationFrame(raf); raf = 0; if (cv.isConnected) Sign.draw(cv, t.id, m.rest); };
    const tick = (now) => {
      if (!cv.isConnected || document.hidden) { raf = 0; return; }
      const p = (now - t0) / (m.T * 900);
      if (p >= 1) { stop(); return; }
      Sign.draw(cv, t.id, (m.rest + p) % 1);
      raf = requestAnimationFrame(tick);
    };
    const run = () => { if (raf || !Motion.on) return; t0 = performance.now(); raf = requestAnimationFrame(tick); };
    b.onclick = run; b.onpointerenter = run;
    requestAnimationFrame(stop);
    setTimeout(() => { if (cv.isConnected && View.current() === 'path') run(); }, 700);
    this.redraw = () => { if (!raf) stop(); };
    new MutationObserver((_, o) => { if (!cv.isConnected) o.disconnect(); else if (!raf) stop(); }).observe(document.documentElement, { attributeFilter: ['class'] });
    return b;
  },

  /* why this problem is on the ladder */
  why(t, i) {
    const box = $('#cityWhy'), p = t.p[i];
    box.textContent = '';
    box.append(el('h2', null, cleanTitle(p.title)));
    if (p.why) box.append(el('p', null, p.why));
    const bar = el('div', 'cw-acts');
    bar.append(problemLink(p.id, 'btn primary', p.status === 'solved' ? (City.isDue(p.id) ? 'Solve it again' : 'Open it') : p.status ? 'Continue' : 'Solve it'));
    box.append(bar);
  },
};
