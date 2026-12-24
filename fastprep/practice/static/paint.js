/* paint.js: three colour sets to compare, on the real pages. Loaded in the head, before
 * anything is drawn. A bar at the foot of the page switches between them. For testing only:
 * once one is chosen its values move into skin.css, city.js, machines.js and learn.css. */
'use strict';
const Paint = (() => {
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), hex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
const W = '#ffffff', K = '#15141a';

const SETS = [
  { name: 'Cobalt', say: 'A blue city, pale blue pages',
    day: { ground: '#d6e5fd', on: '#0c1550', ink: '#0f1642', accent: '#2336d8', press: '#2336d8', solved: '#ffc21a', solvedInk: '#7a5200' },
    night: { ground: '#0c1238', on: '#eaeeff', board: '#182052', ink: '#eaeeff', accent: '#a7b8ff', press: '#ffc21a', onPress: K, solved: '#ffc21a', solvedInk: '#ffd25a' },
    cityDay: { ground: '#2336d8', on: '#ffffff', press: '#ffc21a', onPress: K },
    DAY: { lo: '#1c2dc4', hi: '#2f45ea', board: '#3149ee', road: '#6f86ff', line: '#dfe5ff', white: '#ffffff', coral: '#ffc21a', crane: '#0a1150', dark: '#111c86', plinth: '#eef1ff', tree: '#a9b9ff', flag: '#ff5a36' },
    NIGHT: { lo: '#060c28', hi: '#13265f', board: '#102052', road: '#234596', line: '#74a0ee', white: '#7fa9e0', coral: '#ffc21a', crane: '#e6ebff', dark: '#04061a', plinth: '#3a64b8', tree: '#345cae', flag: '#ffc21a' },
    hues: { yel: '#ffc21a', red: '#ff5a36', pink: '#ff9db5', green: '#1fcf86', sky: '#7fdcff', blue: '#12d3cf' },
    C: { red: '#de3216', blue: '#2336d8', yel: '#ffc21a', pink: '#ffa0b2', green: '#19b877', sky: '#7cc8ff' }, learn: ['yel', 'green', 'sky'], wall: '#0f1642' },
  { name: 'Sky', say: 'A light blue city, soft and calm',
    day: { ground: '#bdd3fb', on: '#0d1b4c', ink: '#0d1b4c', accent: '#2336d8', press: '#2336d8', solved: '#ff5a26', solvedInk: '#b83410' },
    night: { ground: '#0e1a3a', on: '#e8effe', board: '#1a2852', ink: '#e8effe', accent: '#9fc0ff', press: '#9fd0ff', onPress: '#0d1b4c', solved: '#ff7a4a', solvedInk: '#ffa07c' },
    DAY: { lo: '#b4ccf8', hi: '#cbddfd', board: '#cfe0ff', road: '#f4f8ff', line: '#5f83cf', white: '#ffffff', coral: '#ff5a26', crane: '#0d1b4c', dark: '#3757a8', plinth: '#f6f9ff', tree: '#e8f0ff', flag: '#2336d8' },
    NIGHT: { lo: '#0a1430', hi: '#1c2e60', board: '#1b2c5c', road: '#35509a', line: '#7e9ce0', white: '#8fa8dd', coral: '#ff7a4a', crane: '#e4edff', dark: '#060c20', plinth: '#5671b8', tree: '#4c67ae', flag: '#9fd0ff' },
    hues: { yel: '#ffc21a', red: '#f4431f', pink: '#ff8fa6', green: '#12b076', sky: '#2fa8f5', blue: '#2336d8' },
    C: { red: '#f0431f', blue: '#2336d8', yel: '#ffc928', pink: '#ffa3b1', green: '#1bb67c', sky: '#6cc0ff' }, learn: ['sky', 'yel', 'pink'], wall: '#0d1b4c' },
  { name: 'Sun', say: 'A yellow city, blue for what you solve',
    day: { ground: '#ffd04a', on: K, ink: K, accent: '#2336d8', press: '#2336d8', solved: '#2336d8', solvedInk: '#2336d8' },
    night: { ground: '#15171b', on: '#f4f1e8', board: '#23262c', ink: '#f3f1ea', accent: '#ffcf4d', press: '#ffc21a', onPress: K, solved: '#4b8fff', solvedInk: '#9cc2ff' },
    DAY: { lo: '#fbc531', hi: '#ffdb70', board: '#ffd860', road: '#fff4cf', line: '#a87400', white: '#fffdf6', coral: '#2336d8', crane: K, dark: '#a06f00', plinth: '#fffaf0', tree: '#fff0bd', flag: '#de3216' },
    NIGHT: { lo: '#0f1114', hi: '#282c32', board: '#2a2e35', road: '#464c56', line: '#8b939f', white: '#a2aab4', coral: '#3d86ff', crane: '#f3f1ea', dark: '#08080b', plinth: '#67707c', tree: '#5c6570', flag: '#ffc21a' },
    hues: { yel: '#ff8a1f', red: '#de3216', pink: '#ff6f4a', green: '#0f9d68', sky: '#3aa6ff', blue: '#2336d8' },
    C: { red: '#de3216', blue: '#2336d8', yel: '#ffc21a', pink: '#ff9a4d', green: '#12a36c', sky: '#86cdff' }, learn: ['yel', 'sky', 'pink'], wall: K },
];

const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
const asked = /[?&]set=([1-3])/.exec(location.search), at = asked ? +asked[1] - 1 : Math.max(0, Math.min(2, (+store('fp.set') || 1) - 1)), S = SETS[at];
store('fp.set', String(at + 1));

function ground(g, dark) { return '--ground:' + g.ground + ';--ground-hi:' + mix(g.ground, W, dark ? .07 : .2) + ';--ground-lo:' + mix(g.ground, '#000000', dark ? .3 : .1) + ';--on-ground:' + g.on + ';--on-ground-dim:' + mix(g.on, g.ground, .22) + ';--ground-line:' + mix(g.on, g.ground, .58) + ';--cast:' + mix(g.ground, '#000000', dark ? .45 : .17) + ';--press:' + g.press + ';--on-press:' + (g.onPress || W) + ';--press-hi:' + mix(g.press, dark ? W : '#000000', .16) + ';--key-press:' + mix(g.press, '#000000', .38) + ';'; }
function tokens(d, dark) {
  const b = dark ? d.board : W, up = (t) => mix(b, dark ? d.ink : d.accent, t);
  return ground(d, dark) + '--board:' + b + ';--bg:' + (dark ? mix(d.ground, '#000000', .16) : W) + ';--pane:' + (dark ? mix(d.ground, '#000000', .16) : W) + ';--raised:' + up(.045) + ';--raised-2:' + up(.1) + ';--line:' + up(.17) + ';--line-soft:' + up(.11) + ';--line-strong:' + mix(d.ink, b, .45)
    + ';--ink:' + d.ink + ';--ink-strong:' + (dark ? W : d.ink) + ';--ink-dim:' + mix(d.ink, b, .24) + ';--ink-faint:' + mix(d.ink, b, .36) + ';--accent:' + d.accent + ';--accent-soft:' + mix(b, d.accent, dark ? .22 : .12) + ';--solved:' + d.solved + ';--solved-ink:' + d.solvedInk
    + ';--edge:' + mix(b, d.ground, dark ? .3 : .45) + ';--key:' + mix(b, dark ? '#000000' : d.ink, dark ? .4 : .22) + ';--veil:' + mix(d.ground, '#000000', dark ? .5 : .3) + 'b0;'
    + (dark ? '--code-kw:' + d.accent + ';--code-str:#ffbc93;--code-num:#8fdccf;--code-com:' + mix(d.ink, b, .4) + ';--code-def:#ffe08a;' : '--code-kw:#2336d8;--code-str:#a33a08;--code-num:#0b6e58;--code-com:#667089;--code-def:' + d.ink + ';');
}
const L = S.learn.map(k => S.C[k]);
document.head.append(Object.assign(document.createElement('style'), { textContent:
  ':root:root.is-light{' + tokens(S.day, false) + '}:root:root:not(.is-light){' + tokens(S.night, true) + '}'
  + (S.cityDay ? ':root:root.is-light:has(#todayView:not([hidden])){' + ground(S.cityDay, false) + '}' : '')
  + ':root.look-machines:root:root #learn{--l1:' + L[0] + ';--l2:' + L[1] + ';--l3:' + L[2] + ';--desk:' + mix(W, S.day.ground, S.n3 ? .3 : .55) + '}'
  + ':root.look-machines:root:root:not(.is-light) #learn{--desk:' + mix(S.night.ground, K, .35) + '}'
  + ':root #learn .lt:not(.known){background:color-mix(in srgb,var(--c) 30%,var(--paper))}:root:not(.is-light) #learn .lt:not(.known){background:' + mix(S.night.board || '#182052', S.night.ground, .25) + '}'
  + (S.cityDay ? ':root.is-light #todayView:not(.flat) :is(.ct-side,.cr){--on-ground:' + S.day.on + ';--on-ground-dim:' + mix(S.day.on, W, .22) + ';--ground-line:' + mix(S.day.on, W, .6) + ';--ground-hi:#e6effe;--press:#2336d8;--on-press:#fff;color:' + S.day.on + '}:root.is-light #todayView:not(.flat) .cr:not(.next){background:#fff}:root.is-light #todayView:not(.flat) .cr:not(.next):is(.on,.taught){background:#d6e5fd}:root.is-light #todayView:not(.flat) .cr.next{background:#ffc21a;color:#15141a}@media(max-width:900px){:root.is-light #todayView:not(.flat) .ct-side{--on-ground:#fff;--on-ground-dim:#dfe5ff;--ground-hi:#4257ee;--ground-line:#93a2ff;color:#fff}}@media(min-width:901px){:root.is-light #todayView:not(.flat) .ct-side{left:14px;width:calc(27.7% - 18px);max-width:402px;padding:14px 16px;background:#fff;border-radius:4px}}' : '')
  + ':is(.nm,.ix){--solved:var(--hd)}:root:not(.is-light) :is(.nm,.ix){--solved:var(--hn)}'
  + '#paintbar{position:fixed;z-index:99;left:57%;top:9px;transform:translateX(-50%);display:flex;align-items:center;gap:2px;padding:3px;background:#15141a;color:#fff;font:600 14px/1 Archivo,sans-serif;box-shadow:0 0 0 2px #fff}#paintbar button{display:flex;align-items:center;gap:7px;height:34px;padding:0 10px;white-space:nowrap;background:none;color:#fff;font:inherit;cursor:pointer}#paintbar button[aria-pressed=true]{background:#fff;color:#15141a}#paintbar i{display:flex}#paintbar i b{width:12px;height:18px}@media(max-width:1340px){#paintbar i{display:none!important}}@media(max-width:900px){#paintbar{left:50%;top:auto;bottom:72px}#paintbar button{padding:0 9px}#paintbar i{display:none}}' }));

/* the same six colours for a topic wherever it stands: its tile, its building */
const NAMES = 'yel red pink sky green blue yel blue pink red sky green yel pink red sky green yel blue red sky blue yel pink red green pink blue'.split(' ');
addEventListener('DOMContentLoaded', () => {
  if (/[?&]nobar/.test(location.search) || store('fp.nobar')) return;
  const bar = document.createElement('div'); bar.id = 'paintbar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Colour set');
  SETS.forEach((s, i) => { const b = document.createElement('button'), sw = document.createElement('i'); [(s.cityDay || s.day).ground, s.C.blue, s.day.solved, s.C.green].forEach(c => { const x = document.createElement('b'); x.style.background = c; sw.append(x); }); b.append(sw, (i + 1) + ' ' + s.name); b.title = s.say; b.setAttribute('aria-pressed', String(i === at)); b.onclick = () => { store('fp.set', String(i + 1)); location.reload(); }; bar.append(b); });
  document.body.append(bar);
});
const bounce = [[[.30, .36, .62], [.08, .11, .26]], [[.40, .45, .54], [.08, .12, .24]], [[.50, .43, .26], [.14, .13, .16]]][at];
return { ...S, night: { ...S.hues, blue: at ? '#3d86ff' : S.hues.blue }, NAMES, bounce, wear: (e, i) => { const k = NAMES[i % NAMES.length]; e.style.setProperty('--hd', S.hues[k]); e.style.setProperty('--hn', k === 'blue' && at ? '#3d86ff' : S.hues[k]); }, mix, soft: (c) => c === S.C.blue ? '#c4d8ff' : c === S.C.red ? '#ffcdb9' : mix(W, c, .32), n: at + 1 };
})();
