/* share.js — "I solved this": one clean image of the problem and your code.
 *
 * Drawn straight onto a canvas, not screenshotted, so it is sharp and laid out
 * on purpose: a header (title, company, difficulty, your verdict), the problem
 * on the left (the original source screenshots when the bank has them,
 * otherwise the statement, examples and constraints), your code on the right
 * with its syntax colours.
 *
 * Sizing is the point: the code column is as wide as your longest line needs
 * (within limits), fonts shrink only as far as stays readable on a phone, and
 * whatever still does not fit is cut with a plain word about it rather than shrunk
 * into a blur.
 *
 * Loaded before app.js; borrows $, el, state, url, cleanTitle, openModal and
 * closeModal at call time. */
'use strict';

const Share = {
  theme: null,

  /* the site's own colours, for either time of day: the page is asked for them, so
     there is one place where a colour is decided (skin.css) */
  colours(name) {
    const root = document.documentElement, was = root.classList.contains('is-light');
    root.classList.toggle('is-light', name === 'light');
    const css = getComputedStyle(root), v = (n) => css.getPropertyValue('--' + n).trim();
    const T = { bg: v('board'), ground: v('ground'), cast: v('cast'), edge: v('edge'), onGround: v('on-ground'), panel: v('raised'), line: v('ink'), ink: v('ink-strong'), dim: v('ink-dim'),
      off: v('line'), solved: v('solved'), inlineBg: v('raised-2'), press: v('press'), onPress: v('on-press') };
    const kw = v('code-kw'), str = v('code-str'), num = v('code-num'), com = v('code-com'), def = v('code-def');
    T.tok = { keyword: kw, meta: kw, string: str, 'string-2': str, number: num, atom: num, comment: com, def: def, builtin: def, type: def, 'variable-3': def };
    root.classList.toggle('is-light', was);
    return T;
  },

  SANS: '"Hanken Grotesk", system-ui, sans-serif',
  MONO: '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace',

  /* ---------------------------------------------------------------- open */
  async open() {
    const d = state.current;
    if (!d || !state.editor) return;
    if (!this.theme) this.theme = document.documentElement.classList.contains('is-light') ? 'light' : 'dark';
    const card = el('div', 'modal-card share');
    const top = el('div', 'card-head'), close = el('button', 'btn', 'Close');
    const status = el('p', 'hint', 'Drawing it'); status.setAttribute('role', 'status');
    top.append(el('h2', null, 'Share what you solved'), close);
    const img = el('img', 'share-img'); img.alt = 'The image you would share';
    card.append(top, status, img);
    const bar = el('div', 'rowbtns');
    const dl = el('button', 'btn primary', 'Download PNG');
    const cp = el('button', 'btn', 'Copy image');
    const sh = el('button', 'btn', 'Send it');
    const th = el('button', 'btn ghost', '');
    const src = el('button', 'btn ghost', '');
    bar.append(dl, cp);
    if (navigator.canShare) bar.append(sh);
    bar.append(th, src);
    card.append(bar);
    openModal(card);

    let blob = null, useShots = (d.images || []).length > 0;
    const draw = async () => {
      th.textContent = this.theme === 'dark' ? 'Make it day' : 'Make it night';
      src.hidden = !(d.images || []).length;
      src.textContent = useShots ? 'Use the text instead' : 'Use the screenshot';
      status.textContent = 'Drawing it';
      try {
        const canvas = await this.render(d, this.theme, useShots);
        blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
        if (img.src) URL.revokeObjectURL(img.src);
        img.src = URL.createObjectURL(blob);
        status.textContent = 'A picture of ' + canvas.width + ' by ' + canvas.height + ' points.';
      } catch (e) {
        status.textContent = 'Could not draw the image: ' + e.message;
      }
    };
    const name = () => (d.id || 'solved') + '.png';
    dl.onclick = () => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name(); a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    cp.onclick = async () => {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        cp.textContent = 'Copied'; setTimeout(() => { cp.textContent = 'Copy image'; }, 1500);
      } catch (e) { cp.textContent = 'Copying is not allowed here'; }
    };
    sh.onclick = async () => {
      const file = new File([blob], name(), { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: cleanTitle(d.title) }); } catch (e) { /* cancelled */ }
      } else { sh.textContent = 'Sending does not work here'; }
    };
    th.onclick = () => { this.theme = this.theme === 'dark' ? 'light' : 'dark'; draw(); };
    src.onclick = () => { useShots = !useShots; draw(); };
    close.onclick = () => closeModal();
    await draw();
  },

  /* ----------------------------------------------------------- the drawing */
  async render(d, themeName, useShots) {
    const T = this.colours(themeName);
    try {
      await Promise.all([document.fonts.load('700 40px "Hanken Grotesk"'), document.fonts.load('400 20px "Hanken Grotesk"'),
                         document.fonts.load('400 20px "JetBrains Mono"')]);
    } catch (e) { /* fall back to system fonts */ }

    const W = 2000, PAD = 98, GAP = 44, CAP = 2600;     // content height cap
    const probe = document.createElement('canvas').getContext('2d');

    /* 1. the code: tokens with colours, from the live editor */
    const code = this.codeLines();
    const maxChars = Math.max(20, ...code.map(l => l.reduce((n, t) => n + t.text.length, 0)));
    // code column: wide enough for the longest line at 19px, between 640 and 1000 px
    probe.font = '19px ' + this.MONO;
    const chW19 = probe.measureText('m').width;
    const shots = useShots && (d.images || []).length > 0;
    // screenshots need width to stay readable, so they take more of the page
    const codeW = Math.round(Math.min(shots ? 840 : 1000, Math.max(shots ? 600 : 640, maxChars * chW19 + 56)));
    const leftW = W - 2 * PAD - GAP - codeW;

    /* 2. the problem column */
    let left;
    if (shots) left = await this.shotsBlock(d, leftW, 3200);
    if (!left) left = this.textBlock(d, leftW, CAP, T);

    /* 3. code size: as large as fits next to the problem, never below 14px */
    const codeAvail = Math.max(left.h, 760, Math.min(CAP, code.length * 19 * 1.5 + 60));
    let f = 19;
    const fitAt = (fs) => {
      probe.font = fs + 'px ' + this.MONO;
      const cw = probe.measureText('m').width, cols = Math.floor((codeW - 48) / cw);
      let rows = 0;
      code.forEach(l => { const n = l.reduce((a, t) => a + t.text.length, 0); rows += Math.max(1, Math.ceil(n / cols)); });
      return { rows, cols, cw, lh: Math.round(fs * 1.5) };
    };
    let m = fitAt(f);
    while (f > 14 && m.rows * m.lh + 48 > codeAvail) { f--; m = fitAt(f); }
    const codeH = Math.min(codeAvail, m.rows * m.lh + 56);

    /* 4. the canvas */
    const HEAD = 250, FOOT = 126;
    const bodyH = Math.max(left.h, codeH);
    const H = HEAD + bodyH + FOOT;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    // the ground, and one board lying on it
    g.fillStyle = T.ground; g.fillRect(0, 0, W, H);
    this.round(g, 62, 74, W - 100, H - 134, 8, T.cast, true);
    this.round(g, 44, 50, W - 100, H - 116, 8, T.edge, true);
    this.round(g, 44, 44, W - 100, H - 116, 8, T.bg, true);

    // header
    g.fillStyle = T.ink; g.font = '700 58px ' + this.SANS; g.textBaseline = 'alphabetic';
    if ('letterSpacing' in g) g.letterSpacing = '-2.4px';
    g.fillText(this.ellipsize(g, cleanTitle(d.title || d.id), W - 2 * PAD - 480), PAD, PAD + 42);
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    g.font = '500 24px ' + this.SANS;
    let x = PAD; const y2 = PAD + 88;
    const diff = (d.difficulty || '').toLowerCase(), steps = { easy: 1, medium: 2, hard: 3 }[diff];
    if (steps) {                                       // difficulty as a height, as on the site
      for (let i = 0; i < 3; i++) { g.fillStyle = i < steps ? T.ink : T.off; const h = [7, 12, 18][i]; g.fillRect(x + i * 9, y2 - h, 7, h); }
      g.fillStyle = T.ink; g.fillText(pretty(diff), x + 36, y2); x += 36 + g.measureText(pretty(diff)).width + 34;
    }
    g.fillStyle = T.dim;
    const meta = [d.company, (d.problemTypes || [])[0]].filter(Boolean).join(', ');
    if (meta) g.fillText(meta, x, y2);
    // the verdict, on a plate at the right: coral when it is solved
    const lang = (d.languages.find(l => l.id === state.lang) || {}).label || state.lang;
    const sub = ((d.progress || {}).submissions || {})[state.lang];
    const solved = (d.progress || {}).status === 'solved';
    const badge = (solved ? 'Solved in ' : 'My solution in ') + lang + (sub && sub.total ? ', ' + sub.passed + ' of ' + sub.total + ' tests' : '');
    g.font = '680 23px ' + this.SANS;
    const bw = g.measureText(badge).width + 40;
    this.round(g, W - PAD - bw, PAD + 2, bw, 52, 5, solved ? T.solved : T.press, true);
    g.fillStyle = solved ? (themeName === 'light' ? T.ink : T.ground) : T.onPress; g.fillText(badge, W - PAD - bw + 20, PAD + 36);
    g.fillStyle = T.line; g.fillRect(PAD, HEAD - 36, W - 2 * PAD, 3);

    // left: problem
    left.draw(g, PAD, HEAD, T);

    // right: code panel
    const cx = PAD + leftW + GAP, cy = HEAD;
    this.round(g, cx, cy, codeW, codeH, 5, T.panel, true);
    g.save();
    g.beginPath(); g.rect(cx, cy, codeW, codeH); g.clip();
    g.font = f + 'px ' + this.MONO; g.textBaseline = 'alphabetic';
    let row = 0; const maxRows = Math.floor((codeH - 48) / m.lh);
    let cut = false;
    outer:
    for (let li = 0; li < code.length; li++) {
      let col = 0;
      const lead = (code[li][0] && code[li][0].text.match(/^\s*/)[0].length) || 0;
      for (const tok of code[li]) {
        let s = tok.text;
        while (s.length) {
          if (col >= m.cols) { row++; col = Math.min(lead + 2, m.cols - 10); }
          if (row >= maxRows) { cut = true; break outer; }
          const take = s.slice(0, m.cols - col);
          g.fillStyle = T.tok[tok.type] || T.ink;
          g.fillText(take, cx + 24 + col * m.cw, cy + 24 + (row + 1) * m.lh - m.lh * 0.28);
          col += take.length; s = s.slice(take.length);
        }
      }
      row++;
      if (row >= maxRows && li < code.length - 1) { cut = true; break; }
    }
    g.restore();
    if (cut) this.fade(g, cx + 1, cy + codeH - 70, codeW - 2, 69, T.panel, 'There is more code', T);

    // footer
    g.font = '680 22px ' + this.SANS; g.fillStyle = T.onGround;
    g.fillText('FastPrep', 44, H - 22);
    const when = shortDate(new Date().toISOString());
    g.fillText(when, W - 62 - g.measureText(when).width, H - 22);
    return c;
  },

  codeLines() {
    const cm = state.editor.cm;
    const out = [];
    if (!cm) return (state.editor.getValue() || '').split('\n').map(t => [{ text: t, type: null }]);
    let last = cm.lineCount() - 1;
    while (last > 0 && !cm.getLine(last).trim()) last--;
    for (let i = 0; i <= last; i++) {
      const toks = cm.getLineTokens(i, true);
      const line = toks.length ? toks.map(t => ({ text: t.string.replace(/\t/g, '    '),
        type: (t.type || '').split(' ')[0] || null })) : [{ text: '', type: null }];
      out.push(line);
    }
    return out;
  },

  /* the source screenshots, stacked, as large as the column allows */
  async shotsBlock(d, w, cap) {
    const imgs = [];
    for (let i = 0; i < d.images.length && i < 6; i++) {
      try { imgs.push(await this.loadImage(url('api/images/' + encodeURIComponent(d.id) + '/' + i))); }
      catch (e) { /* skip a missing one */ }
    }
    if (!imgs.length) return null;
    const gap = 16;
    // each screenshot fills the column (never upscaled past 1.4x: blown up is blurry);
    // if they do not all fit, later ones are dropped rather than everything shrunk
    // into something nobody can read
    const scales = imgs.map(im => Math.min(1.4, w / im.naturalWidth));
    let total = 0, keep = 0;
    for (let i = 0; i < imgs.length; i++) {
      const hh = imgs[i].naturalHeight * scales[i] + (i ? gap : 0);
      if (keep && total + hh > cap) break;
      total += hh; keep++;
    }
    const dropped = imgs.length - keep;
    imgs.length = keep;
    const h = Math.min(cap, total);
    return {
      h: h,
      draw: (g, x, y, T) => {
        g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
        let yy = y, cut = false;
        imgs.forEach((im, i) => {
          const dw = im.naturalWidth * scales[i], dh = im.naturalHeight * scales[i];
          if (yy > y + h) { cut = true; return; }
          g.fillStyle = '#ffffff'; g.fillRect(x, yy, dw, dh);
          g.drawImage(im, x, yy, dw, dh);
          g.strokeStyle = T.line; g.lineWidth = 2; g.strokeRect(x + 1, yy + 1, dw - 2, dh - 2);
          if (yy + dh > y + h) cut = true;
          yy += dh + gap;
        });
        g.restore();
        if (cut || dropped) this.fade(g, x, y + h - 70, w, 70, T.bg,
          dropped ? dropped + ' more screenshot' + (dropped > 1 ? 's' : '') + ' in the source' : 'It goes on in the source', T);
      },
    };
  },

  loadImage(src) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im); im.onerror = rej; im.src = src;
    });
  },

  /* the statement (the clarified one when there is one), examples, constraints */
  textBlock(d, w, cap, T) {
    const fx = d.fix || {};
    const blocks = [];
    const parse = (html, kind) => {
      const box = document.createElement('div'); box.innerHTML = html || '';
      const walk = (node, list) => {
        node.childNodes.forEach(n => {
          if (n.nodeType === 3) { if (n.textContent.trim() && !list) blocks.push({ kind: 'p', runs: [{ t: n.textContent }] }); return; }
          const tag = n.tagName;
          if (tag === 'UL' || tag === 'OL') { walk(n, true); return; }
          if (tag === 'PRE') { blocks.push({ kind: 'pre', text: n.textContent.trim() }); return; }
          if (['P', 'LI', 'DIV', 'H3', 'H4', 'BLOCKQUOTE'].includes(tag)) {
            if (tag === 'DIV' && n.querySelector('p,li,ul,ol,pre')) { walk(n, list); return; }
            blocks.push({ kind: tag === 'LI' || list ? 'li' : 'p', runs: this.runs(n) });
            return;
          }
          if (!list) blocks.push({ kind: 'p', runs: this.runs(n) });
        });
      };
      walk(box, false);
    };
    blocks.push({ kind: 'h', text: 'Problem' });
    parse(fx.statement || d.problemStatement, 'statement');
    (d.examples || []).slice(0, 2).forEach((ex, i) => {
      blocks.push({ kind: 'h', text: 'Example ' + (i + 1) });
      const ins = (ex.inputText || []).map(it => it.inputName + ' = ' + it.inputValue).join('\n');
      blocks.push({ kind: 'pre', text: 'Input:  ' + ins.replace(/\n/g, '\n        ') + '\nOutput: ' + (ex.outputText || '') });
    });
    const cons = fx.constraints || d.constraints;
    if (cons) { blocks.push({ kind: 'h', text: 'Constraints' }); parse(cons, 'constraints'); }

    // lay out at 21px; shrink to 17px if it would not fit; cut beyond that
    const probe = document.createElement('canvas').getContext('2d');
    let fs = 21, laid;
    for (; fs >= 17; fs--) { laid = this.layout(probe, blocks, w, fs); if (laid.h <= cap) break; }
    if (fs < 17) { fs = 17; laid = this.layout(probe, blocks, w, fs); }
    const h = Math.min(cap, laid.h);
    return {
      h: h,
      draw: (g, x, y, T2) => {
        g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
        laid.ops.forEach(op => op(g, x, y, T2));
        g.restore();
        if (laid.h > cap) this.fade(g, x, y + h - 70, w, 70, T2.bg, 'The full statement is longer', T2);
      },
    };
  },

  runs(node) {
    const out = [];
    const rec = (n, style) => {
      if (n.nodeType === 3) { if (n.textContent) out.push(Object.assign({ t: n.textContent }, style)); return; }
      if (n.nodeType !== 1) return;
      const s = Object.assign({}, style);
      if (n.tagName === 'CODE') s.code = true;
      if (n.tagName === 'B' || n.tagName === 'STRONG') s.bold = true;
      if (n.tagName === 'SUP') { out.push(Object.assign({ t: '^' + n.textContent }, s)); return; }
      if (n.tagName === 'BR') { out.push({ t: '\n' }); return; }
      n.childNodes.forEach(c => rec(c, s));
    };
    node.childNodes.forEach(c => rec(c, {}));
    return out;
  },

  layout(g, blocks, w, fs) {
    const ops = [], lh = Math.round(fs * 1.55);
    let y = 0;
    const fontOf = (r) => r.code ? (fs - 2) + 'px ' + this.MONO : (r.bold ? '600 ' : '400 ') + fs + 'px ' + this.SANS;
    blocks.forEach(b => {
      if (b.kind === 'h') {
        y += Math.round(fs * 0.6);
        const yy = y;
        ops.push((c, x, y0, T) => { c.font = '700 ' + (fs + 1) + 'px ' + this.SANS; c.fillStyle = T.ink; c.fillText(b.text, x, y0 + yy + fs); });
        y += lh + 2;
        return;
      }
      if (b.kind === 'pre') {
        g.font = (fs - 2) + 'px ' + this.MONO;
        const cw = g.measureText('m').width, cols = Math.max(10, Math.floor((w - 28) / cw));
        const lines = [];
        b.text.split('\n').forEach(l => { do { lines.push(l.slice(0, cols)); l = l.slice(cols); } while (l.length); });
        const bh = lines.length * Math.round(fs * 1.4) + 24, yy = y;
        ops.push((c, x, y0, T) => {
          this.round(c, x, y0 + yy, w, bh, 10, T.panel, true);
          c.font = (fs - 2) + 'px ' + this.MONO; c.fillStyle = T.ink;
          lines.forEach((l, i) => c.fillText(l, x + 14, y0 + yy + 12 + (i + 1) * Math.round(fs * 1.4) - fs * 0.35));
        });
        y += bh + Math.round(fs * 0.7);
        return;
      }
      // a paragraph or list item: wrap word by word across mixed fonts
      const indent = b.kind === 'li' ? Math.round(fs * 1.3) : 0;
      const words = [];
      b.runs.forEach(r => r.t.split(/(\s+)/).forEach(p => { if (p) words.push(Object.assign({}, r, { t: p })); }));
      let line = [], lw = 0;
      const lines = [];
      const push = () => { lines.push(line); line = []; lw = 0; };
      words.forEach(wd => {
        if (wd.t === '\n') { push(); return; }
        if (/^\s+$/.test(wd.t)) { if (line.length) { g.font = fontOf(wd); const sw = g.measureText(' ').width; line.push({ t: ' ', w: sw }); lw += sw; } return; }
        g.font = fontOf(wd);
        const ww = g.measureText(wd.t).width + (wd.code ? 8 : 0);
        if (lw + ww > w - indent && line.length) { while (line.length && line[line.length - 1].t === ' ') line.pop(); push(); }
        line.push(Object.assign({}, wd, { w: ww })); lw += ww;
      });
      if (line.length) push();
      if (!lines.length) return;
      const yy = y;
      ops.push((c, x, y0, T) => {
        if (b.kind === 'li') { c.fillStyle = T.dim; c.beginPath(); c.arc(x + fs * 0.45, y0 + yy + lh * 0.55, 3.5, 0, 7); c.fill(); }
        lines.forEach((ln, i) => {
          let xx = x + indent; const by = y0 + yy + i * lh + fs;
          ln.forEach(wd => {
            if (wd.code) {
              this.round(c, xx, by - fs * 0.95, wd.w, fs * 1.3, 5, T.inlineBg, true);
              c.font = fontOf(wd); c.fillStyle = T.ink; c.fillText(wd.t, xx + 4, by);
            } else if (wd.t !== ' ') {
              c.font = fontOf(wd); c.fillStyle = T.ink; c.fillText(wd.t, xx, by);
            }
            xx += wd.w;
          });
        });
      });
      y += lines.length * lh + Math.round(fs * 0.55);
    });
    return { ops: ops, h: y };
  },

  /* ---------------------------------------------------------- small helpers */
  round(g, x, y, w, h, r, color, fill) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
    if (fill) { g.fillStyle = color; g.fill(); } else { g.strokeStyle = color; g.lineWidth = 2; g.stroke(); }
  },

  fade(g, x, y, w, h, color, label, T) {
    const grad = g.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, color + '00'); grad.addColorStop(0.55, color); grad.addColorStop(1, color);
    g.fillStyle = grad; g.fillRect(x, y, w, h);
    g.font = '500 17px ' + this.SANS; g.fillStyle = T.dim;
    g.fillText(label, x + 16, y + h - 16);
  },

  ellipsize(g, text, maxW) {
    if (g.measureText(text).width <= maxW) return text;
    while (text.length > 4 && g.measureText(text + '…').width > maxW) text = text.slice(0, -1);
    return text + '…';
  },
};
