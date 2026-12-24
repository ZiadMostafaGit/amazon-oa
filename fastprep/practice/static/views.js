/* views.js — which page is showing, and how links and the Back button move
 * between them.
 *
 * There are five pages (Today, Path, Problems, Study, Find) and the workspace
 * ("solve"). Exactly one shows at a time. Every page opens through View.open(),
 * so no page has to know which others exist or how to hide them.
 *
 * Loaded before app.js; borrows $, el, state, openProblem, pushUrl from there
 * at call time. */
'use strict';

const View = {
  PAGES: {
    today:    { flag: 'todayOpen',  pane: '#todayView', btn: '#todayBtn' },
    path:     { flag: 'pathOpen',   pane: '#todayView', btn: '#pathBtn' },      // the same city, with one building open
    machines: { flag: 'wallOpen',   pane: '#wallView',  btn: '#wallBtn' },      // the same topics as a wall of machines
    problems: { flag: 'browseOpen', pane: null,         btn: '#menuBtn' },   // #drawer, see sync()
    learn:    { flag: 'learnOpen',  pane: '#learn',     btn: '#studyBtn' },      // the topics in order; the chapters are behind it
    study:    { flag: 'studyOpen',  pane: '#study',     btn: '#studyBtn' },
    find:     { flag: 'finderOpen', pane: '#finder',    btn: '#findBtn' },
  },
  shown: null,           // the page last painted, so arriving at a new one can be seen
  lastKey: null,         // what the address bar shows; a new key is a new history entry

  current() {
    const hit = Object.entries(this.PAGES).find(([, p]) => state[p.flag]);
    return hit ? hit[0] : 'solve';
  },

  key() {
    const v = this.current();
    if (v === 'solve') return 'solve:' + (state.current ? state.current.id : '');
    if (v === 'path') return 'path:' + (state.pathNode || '');
    if (v === 'machines') return 'machines:' + (state.wallNode || '');
    if (v === 'learn') return 'learn:' + (state.learnNode || '');
    return v === 'study' ? 'study:' + (state.topic || 'all') : v;
  },

  /* show one page (or 'solve', the workspace) and hide the rest */
  open(name) {
    Object.entries(this.PAGES).forEach(([k, p]) => { state[p.flag] = k === name; });
    if (name !== 'study') state.topic = '';
    if (name !== 'path') state.pathNode = '';
    if (name !== 'machines') state.wallNode = '';
    if (name !== 'learn') { state.learnNode = ''; Learn.stop(); }
    state.drawerOpen = false;
    this.sync();
  },

  /* close the page you are on: back to the problem, or home when there is none */
  leave() {
    if (!state.current) { Today.show(); return; }
    this.open('solve');
    pushUrl();
    if (state.editor) state.editor.refresh();
  },

  sync() {
    const now = this.current();
    const at = (this.PAGES[now] || {}).btn;
    Object.values(this.PAGES).forEach((p) => {
      $(p.btn).setAttribute('aria-pressed', p.btn === at ? 'true' : 'false');
    });
    const pane = (this.PAGES[now] || {}).pane;
    new Set(Object.values(this.PAGES).map(p => p.pane).filter(Boolean)).forEach(q => { $(q).hidden = q !== pane; });
    $('#workspace').hidden = now !== 'solve';
    document.body.classList.toggle('solving', now === 'solve');
    document.body.classList.toggle('walling', now === 'machines');
    document.body.classList.toggle('learning', now === 'learn');
    /* one problem browser, two places: a full page, or a drawer over the editor */
    const drawer = $('#drawer');
    const sliding = state.drawerOpen && drawer.hidden;
    drawer.classList.toggle('page', now === 'problems');
    drawer.hidden = now !== 'problems' && !state.drawerOpen;
    $('#scrim').hidden = !state.drawerOpen;
    Motion.mark();
    if (sliding) Motion.play(drawer, [{ transform: 'translateX(-100%)' }, { transform: 'none' }], { duration: 360 });
    const was = this.shown, city = (v) => v === 'today' || v === 'path';
    Wall.sync(now);
    City.sync(now, was);                      // the drawing follows: whole, at the edge of the workspace, or asleep
    if (was && was !== now && !city(now) && now !== 'machines' && !(now === 'solve' && city(was))) {
      const order = Object.keys(this.PAGES);
      if (now === 'solve') Motion.enter($('#workspace'), 0, 10);
      else {
        const from = order.indexOf(this.shown);
        Motion.enter($(this.PAGES[now].pane || '#drawer'), from < 0 ? 0 : order.indexOf(now) > from ? 22 : -22, from < 0 ? 10 : 0);
      }
    }
    this.shown = now;
  },

  /* Back and Forward: read the address and go there */
  route() {
    if (/[?&]id=/.test(location.search)) this.follow();
    else Motion.back(() => this.follow());
  },

  follow() {
    const before = queryString();
    clearFilters();
    state.sort = 'priority'; state.dir = '';
    const id = readUrl();
    $('#q').value = state.q;
    const v = state.wantTopic || state.wantTopicList ? 'study' : state.wantView || (id ? 'solve' : 'today');
    const node = new URLSearchParams(location.search).get('node') || '';
    this.lastKey = v === 'solve' ? 'solve:' + id : v === 'study' ? 'study:' + (state.wantTopic || 'all') : v === 'path' || v === 'machines' || v === 'learn' ? v + ':' + node : v;
    if (state.wantTopic) Study.open(state.wantTopic);
    else if (v === 'study') Study.openIndex();
    else if (v === 'machines') Wall.show(node);
    else if (v === 'learn') Learn.show(node);
    else if (v === 'path') node ? Path.show(node) : Today.show();
    else if (v === 'problems') Browse.show();
    else if (v === 'find') Finder.open();
    else if (v === 'today') Today.show();
    else if (state.current && state.current.id === id) this.leave();
    else openProblem(id);
    if (queryString() !== before) { renderSortControl(); renderFilters(); reload(); }
  },
};

/* A problem is always a real link: a plain click opens it here, and middle
   click, Ctrl/Cmd-click or "open in new tab" do what they do everywhere. */
function problemLink(id, cls, text) {
  const a = el('a', 'row-link' + (cls ? ' ' + cls : ''), text);
  a.href = '?id=' + encodeURIComponent(id);
  a.dataset.problem = id;
  a.onclick = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    e.preventDefault();
    Motion.last = a;
    openProblem(id);
  };
  return a;
}
