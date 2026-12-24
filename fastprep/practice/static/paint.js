/* paint.js: every colour that changes with the colour set. There are three sets, each by day
 * and by night. Loaded in the head, before anything is drawn.
 *
 *   Paint.use(1)       wear another set; the page, the city and the machines follow at once
 *   Paint.DAY, .C ...  the set worn now, for what is drawn on a canvas
 *   'paint' (event)    said on window after a change, for whoever has to draw again
 *
 * A set is: the ground and the boards (day, night), the city (DAY, NIGHT, hues), the machines
 * (C), the Learn levels, and the solving screen (side: the title and the replay; hot: what you
 * run and where you are in a replay). One colour belongs to one topic everywhere. */
'use strict';
const Paint = (() => {
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), hex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
const W = '#ffffff', K = '#15141a', B = '#000000', BLUE = '#2336d8';

const SETS = [
  { name: 'Cobalt', say: 'Strong blue and yellow',
    day: { ground: '#d6e5fd', on: '#0c1550', ink: '#0f1642', accent: BLUE, press: BLUE, solved: '#ffc21a', solvedInk: '#7a5200', read: '#f2f6fd' },
    night: { ground: '#0c1238', on: '#eaeeff', board: '#182052', ink: '#eaeeff', accent: '#a7b8ff', press: '#ffc21a', onPress: K, solved: '#ffc21a', solvedInk: '#ffd25a' },
    cityDay: { ground: BLUE, on: W, press: '#ffc21a', onPress: K },
    side: { bg: BLUE, deep: '#1a2aae', on: W, soft: '#dde2ff', hot: '#ffc21a', hotx: K, fill: W, cut: BLUE, pink: '#ffa0b2', bad: '#ffc0b2' },
    sideN: { bg: '#2031c2', deep: '#17248f', on: W, soft: '#dde2ff', hot: '#ffc21a', hotx: K, fill: W, cut: '#2031c2', pink: '#ffa0b2', bad: '#ffc0b2' },
    DAY: { lo: '#1c2dc4', hi: '#2f45ea', board: '#3149ee', road: '#6f86ff', line: '#dfe5ff', white: W, coral: '#ffc21a', crane: '#0a1150', dark: '#111c86', plinth: '#eef1ff', tree: '#a9b9ff', flag: '#ff5a36' },
    NIGHT: { lo: '#060c28', hi: '#13265f', board: '#102052', road: '#234596', line: '#74a0ee', white: '#7fa9e0', coral: '#ffc21a', crane: '#e6ebff', dark: '#04061a', plinth: '#3a64b8', tree: '#345cae', flag: '#ffc21a' },
    bounce: [[.30, .36, .62], [.08, .11, .26]],
    hues: { yel: '#ffc21a', red: '#ff5a36', pink: '#ff9db5', green: '#1fcf86', sky: '#7fdcff', blue: '#12d3cf' },
    C: { red: '#de3216', blue: BLUE, yel: '#ffc21a', pink: '#ffa0b2', green: '#19b877', sky: '#7cc8ff' }, learn: ['yel', 'green', 'sky'] },
  { name: 'Sky', say: 'Light blue, soft and calm',
    day: { ground: '#bdd3fb', on: '#0d1b4c', ink: '#0d1b4c', accent: BLUE, press: BLUE, solved: '#ff5a26', solvedInk: '#b83410', read: '#f4f8ff' },
    night: { ground: '#0e1a3a', on: '#e8effe', board: '#1a2852', ink: '#e8effe', accent: '#9fc0ff', press: '#9fd0ff', onPress: '#0d1b4c', solved: '#ff7a4a', solvedInk: '#ffa07c' },
    side: { bg: '#a9c9ff', deep: '#8db4f8', on: '#0d1b4c', soft: '#2a3c76', hot: BLUE, hotx: W, fill: W, cut: '#0d1b4c', pink: '#ffb0be', bad: '#8f1a06' },
    sideN: { bg: '#1c3a80', deep: '#132a61', on: '#eaf1ff', soft: '#c3d4fb', hot: '#9fd0ff', hotx: '#0d1b4c', fill: '#eaf1ff', cut: '#1c3a80', pink: '#ffb0be', bad: '#ffc0b2' },
    DAY: { lo: '#b4ccf8', hi: '#cbddfd', board: '#cfe0ff', road: '#f4f8ff', line: '#5f83cf', white: W, coral: '#ff5a26', crane: '#0d1b4c', dark: '#3757a8', plinth: '#f6f9ff', tree: '#e8f0ff', flag: BLUE },
    NIGHT: { lo: '#0a1430', hi: '#1c2e60', board: '#1b2c5c', road: '#35509a', line: '#7e9ce0', white: '#8fa8dd', coral: '#ff7a4a', crane: '#e4edff', dark: '#060c20', plinth: '#5671b8', tree: '#4c67ae', flag: '#9fd0ff' },
    bounce: [[.40, .45, .54], [.08, .12, .24]],
    hues: { yel: '#ffc21a', red: '#f4431f', pink: '#ff8fa6', green: '#12b076', sky: '#2fa8f5', blue: BLUE },
    C: { red: '#d93a18', blue: BLUE, yel: '#ffd84d', pink: '#ffb3c0', green: '#18b79d', sky: '#6cc0ff' }, learn: ['sky', 'yel', 'pink'] },
  { name: 'Sun', say: 'Warm yellow and blue',
    day: { ground: '#ffd04a', on: K, ink: K, accent: BLUE, press: BLUE, solved: BLUE, solvedInk: BLUE, read: '#fffaec' },
    night: { ground: '#15171b', on: '#f4f1e8', board: '#23262c', ink: '#f3f1ea', accent: '#ffcf4d', press: '#ffc21a', onPress: K, solved: '#4b8fff', solvedInk: '#9cc2ff' },
    side: { bg: '#ffc21a', deep: '#eda900', on: K, soft: '#4a3800', hot: BLUE, hotx: W, fill: W, cut: K, pink: '#ff8f5a', bad: '#8e1f0c' },
    sideN: { bg: '#2c2f36', deep: '#1b1e23', on: '#ffd45c', soft: '#e6cb85', hot: '#ffc21a', hotx: K, fill: '#ffe9ad', cut: K, pink: '#ff9a6b', bad: '#ffb09e' },
    DAY: { lo: '#fbc531', hi: '#ffdb70', board: '#ffd860', road: '#fff4cf', line: '#a87400', white: '#fffdf6', coral: BLUE, crane: K, dark: '#a06f00', plinth: '#fffaf0', tree: '#fff0bd', flag: '#de3216' },
    NIGHT: { lo: '#0f1114', hi: '#282c32', board: '#2a2e35', road: '#464c56', line: '#8b939f', white: '#a2aab4', coral: '#3d86ff', crane: '#f3f1ea', dark: '#08080b', plinth: '#67707c', tree: '#5c6570', flag: '#ffc21a' },
    bounce: [[.50, .43, .26], [.14, .13, .16]],
    hues: { yel: '#ff8a1f', red: '#de3216', pink: '#ff6f4a', green: '#0f9d68', sky: '#3aa6ff', blue: BLUE },
    C: { red: '#de3216', blue: BLUE, yel: '#ffc21a', pink: '#ff9a4d', green: '#12a36c', sky: '#86cdff' }, learn: ['pink', 'yel', 'sky'] },
];
/* a blue that stays blue: too dark by night, lavender when it is mixed with white */
SETS.forEach(s => { s.huesN = { ...s.hues, blue: s.hues.blue === BLUE ? '#3d86ff' : s.hues.blue }; s.soft = Object.fromEntries(Object.entries(s.hues).map(([k, v]) => [k, v === BLUE ? '#a9cbff' : mix(W, v, .34)])); });

/* ---------------------------------------------------------------- the tokens */
const list = o => Object.entries(o).map(([k, v]) => '--' + k + ':' + v + ';').join('');
const ground = (g, dark) => list({ ground: g.ground, 'ground-hi': mix(g.ground, W, dark ? .07 : .2), 'ground-lo': mix(g.ground, B, dark ? .3 : .1), 'on-ground': g.on, 'on-ground-dim': mix(g.on, g.ground, .22), 'ground-line': mix(g.on, g.ground, .58), cast: mix(g.ground, B, dark ? .45 : .17), press: g.press, 'on-press': g.onPress || W, 'press-hi': mix(g.press, dark ? W : B, .16), 'key-press': mix(g.press, B, .38) });
const code = (d, dark, b) => dark ? { 'code-kw': d.accent, 'code-str': '#ffbc93', 'code-num': '#8fdccf', 'code-com': mix(d.ink, b, .36), 'code-def': '#ffe08a' } : { 'code-kw': BLUE, 'code-str': '#a33a08', 'code-num': '#0b6e58', 'code-com': '#616b83', 'code-def': d.ink };
function page(d, dark) {
  const b = dark ? d.board : W, bg = dark ? mix(d.ground, B, .16) : W, up = t => mix(b, dark ? d.ink : d.accent, t);
  return ground(d, dark) + list({ board: b, bg, pane: bg, raised: up(.045), 'raised-2': up(.1), line: up(.17), 'line-soft': up(.11), 'line-strong': mix(d.ink, b, .45),
    ink: d.ink, 'ink-strong': dark ? W : d.ink, 'ink-dim': mix(d.ink, b, .24), 'ink-faint': mix(d.ink, b, .36), accent: d.accent, 'accent-soft': mix(b, d.accent, dark ? .22 : .12), solved: d.solved, 'solved-ink': d.solvedInk,
    edge: mix(b, d.ground, dark ? .3 : .45), key: mix(b, dark ? B : d.ink, dark ? .4 : .22), veil: mix(d.ground, B, dark ? .5 : .3) + 'b0', ...code(d, dark, b) });
}
/* the solving screen, ruled in ink: words on a paper of the set's own white */
function paper(d, dark, b, board) {
  const up = t => mix(b, dark ? d.ink : mix(d.ink, d.accent, .4), t), strong = dark ? W : d.ink;
  return list({ bg: b, pane: b, board, raised: up(.055), 'raised-2': up(.12), line: up(.24), 'line-soft': up(.15), 'line-strong': dark ? mix(d.ink, b, .4) : d.ink, rule: dark ? mix(d.ink, b, .62) : d.ink,
    ink: d.ink, 'ink-strong': strong, 'ink-dim': mix(d.ink, b, .2), 'ink-faint': mix(d.ink, b, .32), accent: d.accent, 'accent-soft': mix(b, d.accent, dark ? .24 : .14), press: strong, 'press-hi': mix(strong, b, .16), 'on-press': dark ? K : W, solved: strong, 'solved-ink': strong,
    good: d.accent, 'good-soft': mix(b, d.accent, dark ? .22 : .13), bad: dark ? '#ff8468' : '#c12a10', 'bad-soft': dark ? '#4a1d14' : '#fde3dc', warn: dark ? '#ffc21a' : '#735000', 'warn-soft': dark ? '#3d3110' : '#fff0c4', ...code(d, dark, b) });
}
function solving(s, dark) {
  const d = dark ? s.night : s.day, m = dark ? s.sideN : s.side, at = ':root.look-machines' + (dark ? ':not(.is-light)' : '.is-light') + ' body.solving', work = dark ? mix(d.ground, B, .16) : W, read = dark ? mix(d.ground, d.board, .5) : d.read, veil = t => 'color-mix(in srgb,' + m.on + ' ' + t + '%,transparent)';
  return at + '{' + list({ 'm-side': m.bg, 'm-deep': m.deep, 'm-on': m.on, 'm-soft': m.soft, 'm-hot': m.hot, 'm-hotx': m.hotx, 'm-hot-hi': mix(m.hot, m.hotx === W ? B : W, .18), 'm-fill': m.fill, 'm-cut': m.cut, 'm-pink': m.pink, 'm-red': '#de3216', 'm-ink': K, 'm-step': mix(work, dark ? '#ffc21a' : '#ffcf3d', dark ? .24 : .5), read,
      ground: m.bg, 'ground-hi': m.bg, 'ground-lo': m.deep, 'on-ground': m.on, 'on-ground-dim': m.soft, 'ground-line': m.on, edge: 'transparent', cast: 'transparent', key: 'transparent', 'key-press': 'transparent', veil: mix(d.ground, B, .7) + 'a8' }) + paper(d, dark, work, dark ? d.board : W) + '}'
    + at + ' :is(#problemPane,#replay){' + list({ bg: m.bg, pane: m.bg, board: m.bg, raised: m.deep, 'raised-2': m.deep, line: veil(42), 'line-soft': veil(30), 'line-strong': m.on, rule: m.on, ink: m.on, 'ink-strong': m.on, 'ink-dim': m.soft, 'ink-faint': m.soft, accent: m.hot, 'accent-soft': m.deep, press: m.on, 'press-hi': m.soft, 'on-press': m.bg, solved: m.on, 'solved-ink': m.on,
      good: m.on, 'good-soft': m.deep, bad: m.bad, 'bad-soft': m.deep, warn: m.on, 'warn-soft': m.deep, 'on-ground': m.on, 'code-def': m.on }) + '}'
    + at + ' #problemPane .problem-body{' + paper(d, dark, read, dark ? work : W) + '--on-ground:' + d.ink + '}' + at + ' #problemPane :is(.code-view,.df){' + paper(d, dark, work, work) + '}';
}
/* a topic's page over a strong ground: what you read lies on boards */
const boards = s => { const at = ':root.is-light #todayView:not(.flat) ', d = s.day; return at + ':is(.ct-side,.cr){' + ground({ ...d, ground: d.ground }, false) + 'color:' + d.on + '}' + at + '.cr:not(.next){background:#fff}' + at + '.cr:not(.next):is(.on,.taught){background:' + d.ground + '}' + at + '.cr.next{background:' + s.cityDay.press + ';color:' + s.cityDay.onPress + '}'
  + '@media(max-width:900px){' + at + '.ct-side{' + ground(s.cityDay, false) + 'color:' + s.cityDay.on + '}}@media(min-width:901px){' + at + '.ct-side{left:14px;width:calc(27.7% - 18px);max-width:402px;padding:14px 16px;background:#fff;border-radius:4px}}'; };
function css(s) {
  const strong = s.cityDay || s.day, L = s.learn.map(k => s.C[k]), hues = h => list(Object.fromEntries(Object.entries(h).map(([k, v]) => ['h-' + k, v])));
  return ':root:root.is-light{' + page(s.day, false) + hues(s.hues) + '--solve-side:' + s.side.bg + ';--solve-work:#fff}:root:root:not(.is-light){' + page(s.night, true) + hues(s.huesN) + '--solve-side:' + s.sideN.bg + ';--solve-work:' + mix(s.night.ground, B, .16) + '}'
    + (s.cityDay ? ':root:root.is-light:has(#todayView:not([hidden])){' + ground(s.cityDay, false) + '}' + boards(s) : '')
    + ':root.is-light body:is(.walling,.learning),:root.is-light body:is(.walling,.learning) :is(#top,#nav,#searchBtn){' + ground(strong, false) + '}'
    + ':root.look-machines:root:root #learn{' + list({ l1: L[0], l2: L[1], l3: L[2], lx: K, desk: mix(W, s.day.ground, .5), dx: s.day.ink, ddim: mix(s.day.ink, W, .22), px: s.day.ink, pdim: mix(s.day.ink, W, .25), rule: s.day.ink, hot: BLUE }) + '}'
    + ':root.look-machines:root:root:not(.is-light) #learn{' + list({ desk: s.night.ground, dx: s.night.ink, ddim: mix(s.night.ink, s.night.ground, .2), paper: s.night.board, px: s.night.ink, pdim: mix(s.night.ink, s.night.board, .22) }) + '}'
    + ':root.is-light #learn .lt:not(.known){background:color-mix(in srgb,var(--c) 32%,#fff)}:root:not(.is-light) #learn .lt:not(.known) .on{fill:var(--c)}'
    + solving(s, false) + solving(s, true);
}

/* the machines by night, unlit. Named one by one: mixed with navy, red and pink turn to plum */
const DIM = { red: '#5a211a', pink: '#6b4032', yel: '#57461a', green: '#124a3a', sky: '#1c4a68', blue: '#1e3a86' };

/* ------------------------------------------------------------- which one is on */
/* the same six colours for a topic wherever it stands; no two neighbours on the wall share one */
const NAMES = 'yel red pink sky green blue yel blue pink red sky green yel pink red sky green yel blue red sky blue yel pink red green pink blue'.split(' ');
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { /* private window: it lasts until you close it */ } return null; };
const asked = /[?&]set=([1-3])/.exec(location.search), sheet = document.head.appendChild(document.createElement('style'));
const P = { SETS, NAMES, mix, at: 0,
  dark: () => !document.documentElement.classList.contains('is-light'),
  hueOf: i => NAMES[i % NAMES.length],
  /* an element that belongs to topic i */
  wear(e, i) { e.style.setProperty('--solved', 'var(--h-' + NAMES[i % NAMES.length] + ')'); },
  /* a machine's tile before anything is solved */
  pale: (k, dark) => { const s = SETS[P.at], c = s.C[k]; return dark ? DIM[k] : c === BLUE ? '#c4d8ff' : k === 'red' ? '#ffcdb9' : mix(W, c, .32); },
  use(i, quiet) { P.at = Math.max(0, Math.min(SETS.length - 1, i | 0)); Object.assign(P, SETS[P.at]); sheet.textContent = css(SETS[P.at]); document.documentElement.dataset.set = P.name.toLowerCase(); if (quiet) return; store('fp.set', String(P.at + 1)); dispatchEvent(new Event('paint')); } };
P.use(asked ? asked[1] - 1 : (+store('fp.set') || 1) - 1, true);
return P;
})();
