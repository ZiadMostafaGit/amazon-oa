/* motion.js — how things move.
 *
 * One rule: movement shows where something came from or where it went. A
 * problem's title travels from its row to its page and back, the list slides
 * into its new order, the mark under the nav goes to the page you picked.
 * Nothing loops, nothing waits for you, and with "reduce motion" set in the
 * system none of this runs: every call here still makes its change, at once.
 *
 * Loaded before app.js; borrows $ and state from there at call time. */
'use strict';

const Motion = {
  OUT: 'cubic-bezier(.16,1,.3,1)',
  last: null,            // the problem link that was clicked, so the right row travels
  dir: 1,                // which way the last step went
  quiet: false,          // inside a morph the panes must not animate as well

  get on() {
    return !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  },

  play(node, frames, opts) {
    if (!node || !this.on || !node.animate) return null;
    return node.animate(frames, Object.assign({ duration: 320, easing: this.OUT, fill: 'backwards' }, opts));
  },

  /* a page arriving: from the side it sits on in the nav */
  enter(node, x, y) {
    if (this.quiet) return;
    this.play(node, [{ opacity: 0, transform: 'translate(' + (x || 0) + 'px,' + (y || 0) + 'px)' },
                     { opacity: 1, transform: 'none' }]);
  },

  /* hiding and showing a pane restarts its CSS animations: once something has
     landed, say so, and coming back to the page is quiet */
  rest(node, ms) { setTimeout(() => node.classList.add('still'), ms); },

  /* true the first time in this tab: for drawings that should be seen once */
  once(key) {
    try {
      if (sessionStorage.getItem('fp:seen:' + key)) return false;
      sessionStorage.setItem('fp:seen:' + key, '1');
    } catch (e) { return false; }
    return this.on;
  },

  /* ------------------------------------------------ one thing, two places */
  onScreen(node) {
    if (!node || !node.getClientRects().length) return false;
    const r = node.getBoundingClientRect();
    return r.width > 0 && r.bottom > 52 && r.top < innerHeight;
  },

  /* the title and logo of a problem wherever it is listed on this page */
  listed(id) {
    const all = [...document.querySelectorAll('a[data-problem="' + CSS.escape(id) + '"]')];
    const a = [this.last, ...all].find(n => n && n.isConnected && n.dataset.problem === id && this.onScreen(n));
    if (!a) return { id };
    const box = a.closest('.hero,.result,.trow,.prow') || a;
    const title = box.querySelector('.hero-title,.r-name,.trow-title,.pt');
    return { id, title: this.onScreen(title) ? title : null, logo: box.querySelector('.co-mark') };
  },

  /* ...and on its own page */
  opened() {
    return { title: $('#problem h1'), logo: $('#problem .co-mark') };
  },

  /* make the change, with `before` travelling to wherever `after()` finds it */
  morph(before, change, after) {
    if (before.id && City.where(before.id) && City.live) return City.enter(before.id, change);
    if (!before.title || !this.on || !document.startViewTransition) { change(); return Promise.resolve(); }
    const root = document.documentElement;
    const name = (set, on) => ['title', 'logo'].forEach(k => {
      if (set[k]) set[k].style.viewTransitionName = on ? 'problem-' + k : '';
    });
    let landed = {};
    root.classList.add('vt');
    name(before, true);
    const vt = document.startViewTransition(() => {
      name(before, false);
      this.quiet = true;
      try { change(); } finally { this.quiet = false; }
      if (City.live) { vt.skipTransition(); return; }          // the city has its own way back
      landed = after();
      name(landed, true);
    });
    const tidy = () => { name(landed, false); root.classList.remove('vt'); };
    vt.ready.catch(() => { /* skipped by a newer one: the change was still made */ });
    vt.finished.then(tidy, tidy);
    return vt.updateCallbackDone;
  },

  /* leaving a problem for a page: its title goes back to its row, if it has one */
  back(change) {
    const id = View.current() === 'solve' && state.current && state.current.id;
    if (!id) { change(); return; }
    this.last = null;
    this.morph(this.opened(), change, () => this.listed(id));
  },

  /* -------------------------------------------------- lists that reorder */
  rects(host) {
    const at = new Map();
    if (this.on) host.querySelectorAll('[data-id]').forEach(n => at.set(n.dataset.id, n.getBoundingClientRect().top));
    return at;
  },

  /* rows that stayed slide to their new place; new ones fade in */
  settle(host, was) {
    if (!was.size || !this.onScreen(host)) return;
    let fresh = 0;
    for (const n of host.querySelectorAll('[data-id]')) {
      const top = n.getBoundingClientRect().top;
      if (top > innerHeight) break;
      const old = was.get(n.dataset.id);
      if (old == null) this.play(n, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: Math.min(fresh++ * 14, 180) });
      else if (Math.abs(old - top) > 1) {
        const from = Math.max(-innerHeight, Math.min(innerHeight, old - top));
        this.play(n, [{ transform: 'translateY(' + from + 'px)' }, { transform: 'none' }], { duration: 380 });
      }
    }
  },

  /* ------------------------------------------------------- the nav's mark */
  mark() {
    const on = $('#nav .navbtn[aria-pressed="true"]'), m = $('#navMark');
    const first = !m.classList.contains('on');
    if (!on) { m.classList.remove('on'); return; }
    if (first) m.style.transition = 'none';             // appear in place, do not fly in
    m.style.setProperty('--x', on.offsetLeft + 'px');
    m.style.setProperty('--w', on.offsetWidth + 'px');
    if (first) { void m.offsetWidth; m.style.transition = ''; }
    m.classList.add('on');
  },

  /* -------------------------------------------------- light and dark */
  /* the new theme opens out from the button that asked for it */
  theme(change, from) {
    if (!this.on || !document.startViewTransition || City.live) { change(); return; }     // over the city the sun itself goes down
    const r = from.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const root = document.documentElement;
    root.classList.add('vt-theme');
    const vt = document.startViewTransition(change);
    const tidy = () => root.classList.remove('vt-theme');
    vt.ready.then(() => root.animate(
      { clipPath: ['circle(0 at ' + x + 'px ' + y + 'px)', 'circle(' + far + 'px at ' + x + 'px ' + y + 'px)'] },
      { duration: 520, easing: 'cubic-bezier(.4,0,.1,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
    vt.finished.then(tidy, tidy);
  },

  wire() {
    new ResizeObserver(() => this.mark()).observe($('#nav'));
    if (document.fonts) document.fonts.ready.then(() => this.mark());
  },
};

/* ------------------------------------------------------------ the test rail */
/* One cell per test, in order. It fills as the verdict lands, stays above the
   output, and each cell is a button that goes to its test. */
const Rail = {
  sizes: {},             // how many tests a problem had last time, to draw the right number while waiting

  key(include) { return (state.current ? state.current.id : '') + ':' + (include || 'all'); },

  waiting(include) {
    const d = state.current || {};
    const n = this.sizes[this.key(include)] || (d.progress && d.progress.total) || (d.cases || []).length || 5;
    const r = el('div', 'rail waiting');
    r.setAttribute('role', 'status');
    r.setAttribute('aria-label', 'Running the tests');
    for (let i = 0; i < Math.min(n, 60); i++) { const c = el('i', 'rail-cell'); c.style.setProperty('--i', i); r.append(c); }
    r.style.setProperty('--n', Math.min(n, 60));
    return r;
  },

  /* boxes[i] is the card that explains results[i] */
  done(results, boxes, include) {
    const known = results.filter(t => t.ok != null);
    City.progress(known.filter(t => t.ok).length, known.length);
    this.sizes[this.key(include)] = results.length;
    const r = el('div', 'rail');
    r.setAttribute('role', 'group');
    r.setAttribute('aria-label', 'Tests');
    const gap = Math.min(45, 520 / Math.max(1, results.length));
    results.forEach((t, i) => {
      const how = t.ok == null ? 'ran' : t.ok ? 'pass' : 'fail';
      const c = el('button', 'rail-cell ' + how);
      c.title = (t.label || 'Case ' + (i + 1)) + ': ' + { ran: 'ran', pass: 'passed', fail: 'failed' }[how];
      c.setAttribute('aria-label', c.title);
      c.style.setProperty('--d', Math.round(i * gap) + 'ms');
      c.onclick = () => this.goTo(boxes[i]);
      r.append(c);
    });
    return r;
  },

  goTo(box) {
    if (!box) return;
    box.scrollIntoView({ block: 'center', behavior: Motion.on ? 'smooth' : 'auto' });
    Motion.play(box, [{ background: 'var(--accent-soft)' }, {}], { duration: 900, easing: 'ease-out' });
  },
};

/* What an accepted submission earns: the facts, and the way on. */
function acceptedCard(out) {
  const d = state.current, res = out.results || [];
  City.accepted({ id: d.id, out });                  // the floor is set in the city; this card stays here to come back to
  const card = el('div', 'accepted');
  card.innerHTML = '<svg class="acc-mark" viewBox="0 0 48 48" aria-hidden="true">' +
    '<circle cx="24" cy="24" r="21" pathLength="1"/><path d="M15 24.5l6.2 6.2L33.5 18" pathLength="1"/></svg>';
  const say = el('div', 'acc-say');
  say.append(el('h3', null, 'Accepted'));
  const slow = res.filter(r => r.big && r.ms != null).sort((a, b) => b.ms - a.ms)[0];
  say.append(el('p', null, 'All ' + out.total + ' tests passed' +
    (slow ? '. The slowest large input took ' + Math.round(slow.ms) + ' ms of ' + slow.limitMs + ' ms.' : '.')));
  if (out.review && out.review.due) say.append(el('p', null, 'Solve it again from memory on ' + shortDate(out.review.due) + '.'));
  card.append(say);
  const next = d.path && d.path.next;
  if (!(state.mock && state.mock.active)) {
    const go = el('button', 'btn primary acc-next');
    go.append(el('span', null, next ? 'Next: ' + cleanTitle(next.title) : 'See what is next'));
    go.onclick = () => next ? openProblem(next.id) : Today.show();
    card.append(go);
  }
  return card;
}
