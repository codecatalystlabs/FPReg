/* Power BI-style visuals, drawn as SVG with no charting library.

   Each `.visual` element on a page becomes a Visual. It owns the title, the
   legend, the plot, the "show as a table" view and focus mode. Callers hand it
   a spec with update(); it redraws itself whenever its box changes size, so the
   same code serves a phone, a desktop card and focus mode.

   Text is measured before it is placed: axis labels are thinned or shortened
   to fit rather than overlapping. A plot is one tab stop; the arrow keys move
   between its values, and every value has its own spoken description. */
const Visuals = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const nf = new Intl.NumberFormat('en-GB');
  const pf = new Intl.NumberFormat('en-GB', { style: 'percent', maximumFractionDigits: 1 });
  const num = (n) => nf.format(n);
  /** Share of a total. A partial share never rounds to "0%" or "100%". */
  const share = (part, total) => {
    if (!total) return '–';
    const f = part / total;
    if (f > 0 && f < 0.0005) return '<0.1%';
    if (f < 1 && f > 0.9995) return '>99.9%';
    return pf.format(f);
  };

  /** Theme data colours, in Power BI's default order. Assign by entity, never by rank. */
  const COLORS = [1, 2, 3, 4, 5, 6, 7, 8].map(i => `var(--pbi-c${i})`);

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const svg = (tag, attrs, parent) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  };
  const label = (parent, str, attrs) => {
    const t = svg('text', attrs, parent);
    t.textContent = str;
    return t;
  };
  const icon = (name) => {
    const i = el('i', 'ph ' + name);
    i.setAttribute('aria-hidden', 'true');
    return i;
  };
  const px = (v) => Math.round(v) + 0.5; // 1px lines land on the pixel grid

  /* ---- Text measurement ------------------------------------------------ */
  let ctx = null;
  let family = '';
  function measure(str, size = 12) {
    if (!ctx) ctx = document.createElement('canvas').getContext('2d');
    if (!family) family = getComputedStyle(document.body).fontFamily;
    ctx.font = `400 ${size}px ${family}`;
    return ctx.measureText(String(str)).width;
  }
  /** Shorten to fit `max` px, ending in an ellipsis. */
  function fit(str, max) {
    str = String(str);
    if (measure(str) <= max) return str;
    let lo = 0, hi = str.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (measure(str.slice(0, mid).trimEnd() + '…') <= max) lo = mid; else hi = mid - 1;
    }
    return lo ? str.slice(0, lo).trimEnd() + '…' : '';
  }

  /** Shorten from the middle, keeping more of the end: for names that differ only there. */
  function fitMiddle(str, max) {
    str = String(str);
    if (measure(str) <= max) return str;
    const cut = (keep) => {
      const head = Math.floor(keep * 0.4);
      return str.slice(0, head).trimEnd() + '…' + str.slice(str.length - (keep - head)).trimStart();
    };
    let lo = 0, hi = str.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (measure(cut(mid)) <= max) lo = mid; else hi = mid - 1;
    }
    return lo > 1 ? cut(lo) : fit(str, max);
  }
  /** Up to two lines within `max` px, broken at the space that balances them best. */
  function wrap2(str, max) {
    str = String(str);
    if (measure(str) <= max) return [str];
    const words = str.split(' ');
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
      const w = Math.max(measure(a), measure(b));
      if (!best || w < best.w) best = { a, b, w };
    }
    return best ? [fit(best.a, max), fit(best.b, max)] : [fit(str, max)];
  }

  /* ---- Value axis ------------------------------------------------------ */
  /** 0 to a round top in whole steps of 1, 2 or 5 × 10ⁿ, about `target` gridlines. */
  function axis(max, target) {
    const raw = Math.max(max, 1) / target;
    const pow = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = Math.max(1, [1, 2, 5, 10].find(m => m * pow >= raw) * pow);
    const top = Math.max(step, Math.ceil(max / step) * step);
    const ticks = [];
    for (let t = 0; t <= top; t += step) ticks.push(t);
    return { top, ticks };
  }
  /** Axis display units, the way Power BI abbreviates them: 1,500 becomes 1.5K. */
  function axisNum(n) {
    const short = (v, unit) => (Math.round(v * 10) / 10) + unit;
    if (n >= 1e6) return short(n / 1e6, 'M');
    if (n >= 1e3) return short(n / 1e3, 'K');
    return String(n);
  }

  /* ---- Tooltip: one node, moved into whichever visual is showing it ------ */
  const tip = el('div', 'pbi-tip');
  tip.setAttribute('aria-hidden', 'true');
  function showTip(host, anchor, c) {
    // Inside the visual, so it also shows above the focus-mode dialog.
    if (tip.parentNode !== host) host.appendChild(tip);
    const rows = el('div', 'pbi-tip__rows');
    const row = (r, cls) => {
      const k = el('span', 'pbi-tip__label');
      if (r.color) {
        const dot = el('span', 'pbi-tip__dot');
        dot.style.background = r.color;
        k.appendChild(dot);
      }
      k.append(r.label);
      const line = el('div', 'pbi-tip__row' + (cls ? ' ' + cls : ''));
      line.append(k, el('strong', null, r.value));
      rows.appendChild(line);
    };
    c.rows.forEach(r => row(r));
    if (c.total != null) row({ label: 'Total', value: c.total }, 'is-total');
    tip.replaceChildren(el('div', 'pbi-tip__title', c.title), rows);
    if (c.note) tip.appendChild(el('div', 'pbi-tip__note', c.note));

    const w = tip.offsetWidth, h = tip.offsetHeight, gap = 12;
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    let left = anchor.right + gap;
    if (left + w > vw - 8) left = anchor.left - gap - w;
    if (left < 8) left = Math.max(8, Math.min(vw - w - 8, anchor.left + (anchor.right - anchor.left) / 2 - w / 2));
    const top = Math.max(8, Math.min(anchor.top, vh - h - 8));
    tip.style.left = Math.round(left) + 'px';
    tip.style.top = Math.round(top) + 'px';
    tip.dataset.show = '';
  }
  const hideTip = () => { delete tip.dataset.show; };

  /* ---- Marks ----------------------------------------------------------- */
  /** A value in a plot: a link when it drills through to its entries, otherwise a described group. */
  function mark(parent, href, description) {
    const m = svg(href ? 'a' : 'g', { class: 'pbi-mark', 'aria-label': description, tabindex: '-1' }, parent);
    if (href) m.setAttribute('href', href);
    else m.setAttribute('role', 'img');
    return m;
  }
  /** Hover and focus show the tooltip and dim the other marks, as selecting a value does in Power BI. */
  function bind(v, m, anchorEl, content) {
    const on = () => {
      v.plot.classList.add('has-active');
      m.classList.add('is-active');
      const box = anchorEl.getBoundingClientRect();
      showTip(v.root, box.width || box.height ? box : m.getBoundingClientRect(), content);
    };
    const off = () => {
      v.plot.classList.remove('has-active');
      m.classList.remove('is-active');
      hideTip();
    };
    m.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') on(); });
    m.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && document.activeElement !== m) off(); });
    m.addEventListener('focus', on);
    m.addEventListener('blur', off);
    // Touch has no hover: a tap on a value that is not a link shows its tooltip.
    if (m.tagName !== 'a') m.addEventListener('click', () => m.focus());
  }
  /** One tab stop per plot; arrow keys, Home and End move between its values. */
  function rove(plot, marks, vertical) {
    if (!marks.length) return;
    marks[0].setAttribute('tabindex', '0');
    plot.addEventListener('keydown', (e) => {
      const i = marks.indexOf(document.activeElement);
      if (i < 0) return;
      const next = vertical ? ['ArrowDown', 'ArrowRight'] : ['ArrowRight', 'ArrowDown'];
      const prev = vertical ? ['ArrowUp', 'ArrowLeft'] : ['ArrowLeft', 'ArrowUp'];
      let j = i;
      if (next.includes(e.key)) j = Math.min(marks.length - 1, i + 1);
      else if (prev.includes(e.key)) j = Math.max(0, i - 1);
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = marks.length - 1;
      else if (e.key === 'Escape') { marks[i].blur(); return; }
      else return;
      e.preventDefault();
      if (j === i) return;
      marks[i].setAttribute('tabindex', '-1');
      marks[j].setAttribute('tabindex', '0');
      marks[j].focus();
    });
  }

  function describe(s, c, i, totals) {
    const many = s.series.length > 1;
    const parts = s.series.map(se => many ? `${se.name} ${num(se.values[i])}` : `${num(se.values[i])} ${s.unit || ''}`.trim());
    return `${c.tip || c.label}: ${parts.join(', ')}`
      + (many ? `. Total ${num(totals[i])}` : '')
      + (c.href ? '. Opens these entries.' : '');
  }
  function tipFor(s, c, i, totals) {
    const many = s.series.length > 1;
    return {
      title: c.tip || c.label,
      rows: s.series.map(se => ({ color: se.color, label: se.name, value: num(se.values[i]) })),
      total: many ? num(totals[i]) : null,
      note: c.href ? 'Select to open these entries' : null,
    };
  }

  /* ---- Column and line charts (categories on X) -------------------------- */
  function drawCartesian(v, W, H) {
    const s = v.spec, cats = s.categories, series = s.series, n = cats.length;
    const line = s.type === 'line';
    const stacked = !line && s.mode !== 'clustered';
    const totals = cats.map((_, i) => series.reduce((a, se) => a + se.values[i], 0));
    const max = Math.max(...(stacked ? totals : series.flatMap(se => se.values)), 0);
    const ax = axis(max, H < 210 ? 3 : 5);
    const titles = W >= 420;

    const tickW = Math.max(...ax.ticks.map(t => measure(axisNum(t))));
    const mL = Math.ceil(tickW) + 10 + (titles && s.yTitle ? 20 : 0);
    const mR = line ? 14 : 6;
    const mT = line ? 10 : 20;
    const mB = 24 + (titles && s.xTitle ? 20 : 0);
    const x0 = mL, x1 = W - mR, y0 = mT, y1 = H - mB;
    const pw = x1 - x0, ph = y1 - y0, band = pw / n;
    const y = (val) => y1 - (val / ax.top) * ph;

    const back = svg('g', { 'aria-hidden': 'true' }, v.plot);
    ax.ticks.forEach(t => {
      svg('line', { class: 'pbi-grid', x1: x0, x2: x1, y1: px(y(t)), y2: px(y(t)) }, back);
      label(back, axisNum(t), { class: 'pbi-axis-label', x: x0 - 8, y: y(t), 'text-anchor': 'end', 'dominant-baseline': 'central' });
    });
    if (titles && s.yTitle) label(back, s.yTitle, { class: 'pbi-axis-title', transform: `translate(12 ${y0 + ph / 2}) rotate(-90)`, 'text-anchor': 'middle' });
    if (titles && s.xTitle) label(back, s.xTitle, { class: 'pbi-axis-title', x: x0 + pw / 2, y: H - 5, 'text-anchor': 'middle' });

    // Category labels: thin a date axis to every nth label; give a named axis
    // its short names (the register's codes) when the full ones do not fit.
    const widest = Math.max(...cats.map(c => measure(c.label)));
    const shorten = s.xFit === 'shorten' && widest + 8 > band;
    const every = shorten ? 1 : Math.max(1, Math.ceil((widest + 12) / band));
    cats.forEach((c, i) => {
      if ((s.xAnchor === 'end' ? n - 1 - i : i) % every) return;
      const text = shorten ? fit(c.short || c.label, band - 4) : c.label;
      const half = measure(text) / 2;
      const cx = Math.max(half + 1, Math.min(W - half - 1, x0 + band * (i + 0.5)));
      label(back, text, { class: 'pbi-axis-label', x: cx, y: y1 + 16, 'text-anchor': 'middle' });
    });

    if (line) {
      const lines = svg('g', { 'aria-hidden': 'true' }, v.plot);
      series.forEach(se => {
        const pts = se.values.map((val, i) => `${(x0 + band * (i + 0.5)).toFixed(1)} ${y(val).toFixed(1)}`);
        if (n > 1) svg('path', { class: 'pbi-line', d: 'M' + pts.join('L'), style: `stroke:${se.color}` }, lines);
      });
    }

    // 20% inner padding between columns, as Power BI spaces them.
    const bw = Math.min(band * 0.8, 120);
    const marksG = svg('g', null, v.plot);
    const marks = cats.map((c, i) => {
      const m = mark(marksG, c.href, describe(s, c, i, totals));
      svg('rect', { class: 'pbi-hit', x: x0 + band * i, y: 1, width: band, height: y1 + 21 }, m);
      const cx = x0 + band * (i + 0.5);
      const shapes = svg('g', { class: 'pbi-shapes' }, m);
      if (line) {
        svg('line', { class: 'pbi-guide', x1: px(cx), x2: px(cx), y1: y0, y2: y1 }, m);
        series.forEach(se => svg('circle', {
          class: 'pbi-dot' + (n === 1 ? ' is-fixed' : ''), cx, cy: y(se.values[i]), r: 4.5, style: `fill:${se.color}`,
        }, shapes));
      } else if (stacked) {
        let base = 0;
        series.forEach(se => {
          const val = se.values[i];
          if (!val) return;
          const top = Math.round(y(base + val)), bottom = Math.round(y(base));
          svg('rect', { class: 'pbi-shape', x: Math.round(cx - bw / 2), y: top, width: Math.round(bw), height: Math.max(bottom - top, 1), style: `fill:${se.color}` }, shapes);
          base += val;
        });
      } else {
        const w = bw / series.length;
        series.forEach((se, k) => {
          const val = se.values[i];
          if (!val) return;
          const top = Math.round(y(val));
          svg('rect', { class: 'pbi-shape', x: cx - bw / 2 + w * k, y: top, width: w, height: Math.max(Math.round(y1) - top, 1), style: `fill:${se.color}` }, shapes);
        });
      }
      bind(v, m, shapes, tipFor(s, c, i, totals));
      return m;
    });

    // Data labels, only when every one of them fits above its column.
    if (!line) {
      const each = stacked ? totals.map((t, i) => [t, x0 + band * (i + 0.5), bw])
        : cats.flatMap((_, i) => series.map((se, k) => [se.values[i], x0 + band * (i + 0.5) - bw / 2 + (bw / series.length) * (k + 0.5), bw / series.length]));
      // A stack's label may use the gap beside its column, less a clear space between neighbours.
      if (each.every(([val, , room]) => !val || measure(num(val)) <= (stacked ? band - 6 : room + 2))) {
        const labels = svg('g', { 'aria-hidden': 'true' }, v.plot);
        each.forEach(([val, cx]) => {
          if (val) label(labels, num(val), { class: 'pbi-data-label', x: cx, y: y(val) - 5, 'text-anchor': 'middle' });
        });
      }
    }
    rove(v.plot, marks, false);
  }

  /* ---- Bar chart (categories on Y) --------------------------------------- */
  function drawBar(v, W, H) {
    const s = v.spec, cats = s.categories, series = s.series, n = cats.length;
    const totals = cats.map((_, i) => series.reduce((a, se) => a + se.values[i], 0));
    const ax = axis(Math.max(...totals, 0), W < 420 ? 3 : 5);
    const titles = W >= 420;

    const mT = 4;
    const mB = 22 + (titles && s.xTitle ? 20 : 0);
    const y0 = mT, y1 = H - mB, ph = y1 - y0, band = ph / n;
    // Category names take up to a third of the width, on two lines when the
    // rows are tall enough: names that differ only at the end stay distinct.
    const labMax = Math.max(84, W * 0.34);
    const names = cats.map(c => (band >= 30 ? wrap2(c.label, labMax) : [fit(c.label, labMax)]));
    // Two different names must not shorten to the same text: keep their endings instead.
    const shown = names.map(lines => lines.join('\n'));
    names.forEach((lines, i) => {
      const clash = shown.some((text, k) => k !== i && text === shown[i] && cats[k].label !== cats[i].label);
      if (clash) names[i] = [fitMiddle(cats[i].label, labMax)];
    });
    const labW = Math.ceil(Math.max(...names.flat().map(line => measure(line))));
    const mL = labW + 10 + (titles && s.yTitle ? 20 : 0);
    const mR = Math.ceil(Math.max(...totals.map(t => measure(num(t))))) + 12;
    const x0 = mL, x1 = W - mR, pw = x1 - x0;
    const x = (val) => x0 + (val / ax.top) * pw;

    const back = svg('g', { 'aria-hidden': 'true' }, v.plot);
    ax.ticks.forEach(t => {
      svg('line', { class: 'pbi-grid', x1: px(x(t)), x2: px(x(t)), y1: y0, y2: y1 }, back);
      label(back, axisNum(t), { class: 'pbi-axis-label', x: x(t), y: y1 + 16, 'text-anchor': 'middle' });
    });
    if (titles && s.yTitle) label(back, s.yTitle, { class: 'pbi-axis-title', transform: `translate(12 ${y0 + ph / 2}) rotate(-90)`, 'text-anchor': 'middle' });
    if (titles && s.xTitle) label(back, s.xTitle, { class: 'pbi-axis-title', x: x0 + pw / 2, y: H - 5, 'text-anchor': 'middle' });

    const bh = Math.min(band * 0.8, 56);
    const marksG = svg('g', null, v.plot);
    const marks = cats.map((c, i) => {
      const m = mark(marksG, c.href, describe(s, c, i, totals));
      const cy = y0 + band * (i + 0.5);
      svg('rect', { class: 'pbi-hit', x: 1, y: y0 + band * i, width: W - 2, height: band }, m);
      names[i].forEach((line, k) => label(m, line, {
        class: 'pbi-axis-label', x: x0 - 8, y: cy + (k - (names[i].length - 1) / 2) * 14, 'text-anchor': 'end', 'dominant-baseline': 'central',
      }));
      const shapes = svg('g', { class: 'pbi-shapes' }, m);
      let base = 0;
      series.forEach(se => {
        const val = se.values[i];
        if (!val) return;
        const left = Math.round(x(base)), right = Math.round(x(base + val));
        svg('rect', { class: 'pbi-shape', x: left, y: Math.round(cy - bh / 2), width: Math.max(right - left, 1), height: Math.round(bh), style: `fill:${se.color}` }, shapes);
        base += val;
      });
      label(m, num(totals[i]), { class: 'pbi-data-label', x: x(totals[i]) + 6, y: cy, 'dominant-baseline': 'central' });
      bind(v, m, shapes, tipFor(s, c, i, totals));
      return m;
    });
    rove(v.plot, marks, true);
  }

  /* ---- Donut chart ------------------------------------------------------- */
  function drawDonut(v, W, H) {
    const s = v.spec;
    const slices = s.slices.filter(sl => sl.value > 0);
    const total = slices.reduce((a, sl) => a + sl.value, 0);
    const text = (sl) => `${num(sl.value)} (${share(sl.value, total)})`;
    const labW = Math.ceil(Math.max(...slices.map(sl => measure(text(sl))))) + 26;
    // Detail labels sit outside the ring; a narrow visual drops them and keeps the legend.
    const withLabels = W - 2 * labW >= 120;
    const R = Math.max(40, Math.min((W - (withLabels ? 2 * labW : 16)) / 2, (H - (withLabels ? 44 : 16)) / 2));
    const r = R * 0.6;
    const cx = W / 2, cy = H / 2;
    const at = (a, rad) => [cx + rad * Math.sin(a), cy - rad * Math.cos(a)];
    const p = (pt) => pt[0].toFixed(2) + ' ' + pt[1].toFixed(2);

    let a0 = 0;
    const arcs = slices.map(sl => {
      const a1 = a0 + (sl.value / total) * Math.PI * 2;
      const arc = { sl, a0, a1, mid: (a0 + a1) / 2 };
      a0 = a1;
      return arc;
    });

    const marksG = svg('g', null, v.plot);
    const marks = arcs.map(arc => {
      const { sl } = arc;
      const part = share(sl.value, total);
      const m = mark(marksG, sl.href, `${sl.name}: ${num(sl.value)} ${s.unit || ''}, ${part}` + (sl.href ? '. Opens these entries.' : ''));
      // A full ring cannot be one arc: draw it as two halves.
      const spans = arc.a1 - arc.a0 > Math.PI * 2 - 1e-6 ? [[0, Math.PI], [Math.PI, Math.PI * 2]] : [[arc.a0, arc.a1]];
      const d = spans.map(([s0, s1]) => {
        const large = s1 - s0 > Math.PI ? 1 : 0;
        return `M${p(at(s0, R))}A${R} ${R} 0 ${large} 1 ${p(at(s1, R))}L${p(at(s1, r))}A${r} ${r} 0 ${large} 0 ${p(at(s0, r))}Z`;
      }).join('');
      const shape = svg('path', { class: 'pbi-shape pbi-slice', d, style: `fill:${sl.color}` }, m);
      bind(v, m, shape, {
        title: sl.name,
        rows: [{ color: sl.color, label: s.measure || 'Entries', value: num(sl.value) }, { label: 'Share', value: part }],
        note: sl.href ? 'Select to open these entries' : null,
      });
      return m;
    });

    if (withLabels) {
      const labels = svg('g', { 'aria-hidden': 'true' }, v.plot);
      const placed = arcs.map(arc => {
        const right = Math.sin(arc.mid) >= 0;
        const elbow = at(arc.mid, R + 12);
        return { arc, right, from: at(arc.mid, R + 2), elbow, y: elbow[1] };
      });
      // Keep labels on the same side at least a line apart.
      [true, false].forEach(side => {
        const col = placed.filter(l => l.right === side).sort((a, b) => a.y - b.y);
        col.forEach((l, i) => { if (i && l.y - col[i - 1].y < 16) l.y = col[i - 1].y + 16; });
      });
      placed.forEach(l => {
        const dir = l.right ? 1 : -1;
        // Every label on a side starts at the same column, clear of the other leaders.
        const end = [cx + dir * (R + 22), l.y];
        svg('polyline', { class: 'pbi-leader', points: `${p(l.from)} ${l.elbow[0].toFixed(2)} ${l.y.toFixed(2)} ${p(end)}` }, labels);
        label(labels, text(l.arc.sl), { class: 'pbi-data-label', x: end[0] + dir * 4, y: l.y, 'text-anchor': l.right ? 'start' : 'end', 'dominant-baseline': 'central' });
      });
    }
    rove(v.plot, marks, false);
  }

  const RENDER = { column: drawCartesian, line: drawCartesian, bar: drawBar, donut: drawDonut };

  /* ---- Focus mode: one shared dialog the visual moves into ---------------- */
  let focusDialog = null;
  let focused = null;
  function dialog() {
    if (focusDialog) return focusDialog;
    const d = el('dialog', 'pbi-focus');
    d.setAttribute('aria-label', 'Focus mode');
    const back = el('button', 'pbi-focus__back');
    back.type = 'button';
    back.append(icon('ph-caret-left'), 'Back to report');
    back.addEventListener('click', () => d.close());
    const slot = el('div', 'pbi-focus__slot');
    d.append(back, slot);
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => { if (focused) focused.leaveFocus(); });
    document.body.appendChild(d);
    focusDialog = d;
    return d;
  }

  /* ---- Visual ------------------------------------------------------------ */
  class Visual {
    constructor(root) {
      this.root = root;
      this.titleEl = root.querySelector('.visual__title');
      this.subEl = root.querySelector('.visual__sub');
      this.legendEl = root.querySelector('.visual__legend');
      this.body = root.querySelector('.visual__body');
      this.spec = null;
      this.view = 'chart';
      this.blocked = true; // nothing to draw until the first update()
      this.plot = null;
      this.buildTools(root.querySelector('.visual__tools'));
      this.frame = 0;
      new ResizeObserver(() => {
        cancelAnimationFrame(this.frame);
        this.frame = requestAnimationFrame(() => this.draw());
      }).observe(this.body);
    }

    buildTools(host) {
      const button = (name, text) => {
        const b = el('button', 'visual__tool');
        b.type = 'button';
        b.append(icon(name), el('span', 'sr-only', text));
        b.title = text;
        b.disabled = true;
        host.appendChild(b);
        return b;
      };
      this.tableBtn = button('ph-table', 'Show as a table');
      this.focusBtn = button('ph-corners-out', 'Focus mode');
      this.tableBtn.addEventListener('click', () => this.setView(this.view === 'chart' ? 'table' : 'chart'));
      this.focusBtn.addEventListener('click', () => (focused === this ? dialog().close() : this.enterFocus()));
    }
    setTool(btn, name, text) {
      btn.firstChild.className = 'ph ' + name;
      btn.lastChild.textContent = text;
      btn.title = text;
    }

    /** First load keeps the skeleton; a reload keeps the last render, dimmed. */
    loading() { this.root.setAttribute('aria-busy', 'true'); }

    update(spec) {
      this.spec = spec;
      this.blocked = false;
      this.root.setAttribute('aria-busy', 'false');
      if (spec.title) this.titleEl.textContent = spec.title;
      if (this.subEl) {
        this.subEl.textContent = spec.sub || '';
        this.subEl.hidden = !spec.sub;
      }
      const empty = !!spec.empty;
      this.tableBtn.disabled = empty || !spec.table;
      this.focusBtn.disabled = empty;
      this.buildLegend(empty ? null : spec.legend);
      if (empty) {
        this.message({ icon: spec.empty.icon || 'ph-chart-bar', title: spec.empty.title, text: spec.empty.text });
        return;
      }
      this.blocked = false;
      this.body.classList.remove('is-message');
      if (this.view === 'table') this.drawTable(); else this.draw();
    }

    /** The request failed: say so in place, with a way to try again. */
    fail({ title, text, retry }) {
      this.root.setAttribute('aria-busy', 'false');
      this.tableBtn.disabled = this.focusBtn.disabled = true;
      this.buildLegend(null);
      this.message({ icon: 'ph-warning', title, text, retry, error: true });
    }

    message({ icon: name, title, text, retry, error }) {
      this.blocked = true;
      hideTip();
      const box = el('div', 'dash-state' + (error ? ' is-error' : ''));
      const ic = el('div', 'state-icon');
      ic.appendChild(icon(name));
      box.append(ic, el('div', 'state-title', title), el('div', 'state-text', text));
      if (retry) {
        const b = el('button', 'btn btn-outline-secondary');
        b.type = 'button';
        b.append(icon('ph-arrow-clockwise'), 'Try again');
        b.addEventListener('click', retry);
        box.appendChild(b);
      }
      this.body.classList.add('is-message');
      this.body.classList.remove('is-table');
      this.body.replaceChildren(box);
    }

    buildLegend(legend) {
      if (!this.legendEl) return;
      this.hasLegend = !!legend;
      // The table names its own columns, so the legend only shows with the chart.
      this.legendEl.hidden = !legend || this.view === 'table';
      if (!legend) return;
      const list = el('ul', 'pbi-legend__items');
      legend.items.forEach(it => {
        const li = el('li');
        const dot = el('span', 'pbi-legend__dot');
        dot.style.background = it.color;
        dot.setAttribute('aria-hidden', 'true');
        li.append(dot, it.name);
        list.appendChild(li);
      });
      this.legendEl.replaceChildren(el('span', 'pbi-legend__title', legend.title), list);
    }

    setView(view) {
      this.view = view;
      const table = view === 'table';
      this.setTool(this.tableBtn, table ? 'ph-chart-bar' : 'ph-table', table ? 'Show as a chart' : 'Show as a table');
      this.tableBtn.setAttribute('aria-pressed', String(table));
      if (this.legendEl) this.legendEl.hidden = !this.hasLegend || table;
      if (this.blocked) return;
      if (table) this.drawTable(); else this.draw();
    }

    draw() {
      const s = this.spec;
      if (!s || this.blocked || this.view !== 'chart') return;
      const W = Math.floor(this.body.clientWidth), H = Math.floor(this.body.clientHeight);
      if (W < 80 || H < 80) return;
      // Redrawing replaces the marks: put keyboard focus back where it was.
      const held = this.plot ? [...this.plot.querySelectorAll('.pbi-mark')].indexOf(document.activeElement) : -1;
      hideTip();
      this.body.classList.remove('is-table');
      this.plot = svg('svg', {
        class: 'pbi-plot', width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'group',
        'aria-label': `${s.title}. ${s.describe || ''} Use the arrow keys to move between values.`.replace(/\s+/g, ' '),
      });
      RENDER[s.type](this, W, H);
      this.body.replaceChildren(this.plot);
      if (held >= 0) {
        const marks = this.plot.querySelectorAll('.pbi-mark');
        const m = marks[Math.min(held, marks.length - 1)];
        if (m) {
          marks[0].setAttribute('tabindex', '-1');
          m.setAttribute('tabindex', '0');
          m.focus();
        }
      }
    }

    drawTable() {
      const t = this.spec.table;
      hideTip();
      const wrap = el('div', 'pbi-table-wrap');
      wrap.tabIndex = 0;
      wrap.setAttribute('role', 'region');
      wrap.setAttribute('aria-label', `${this.spec.title}, as a table`);
      const table = el('table', 'pbi-table');
      const row = (cells, tag) => {
        const tr = el('tr');
        cells.forEach((c, i) => {
          const cell = el(tag === 'th' || i === 0 ? 'th' : 'td', null, typeof c === 'number' ? num(c) : c);
          if (cell.tagName === 'TH') cell.scope = tag === 'th' ? 'col' : 'row';
          tr.appendChild(cell);
        });
        return tr;
      };
      const head = el('thead');
      head.appendChild(row(t.head, 'th'));
      const body = el('tbody');
      t.rows.forEach(r => body.appendChild(row(r, 'td')));
      table.append(head, body);
      if (t.total) {
        const foot = el('tfoot');
        foot.appendChild(row(t.total, 'td'));
        table.appendChild(foot);
      }
      wrap.appendChild(table);
      const exp = el('button', 'pbi-export');
      exp.type = 'button';
      exp.append(icon('ph-download-simple'), 'Export data');
      exp.addEventListener('click', () => this.exportCsv());
      this.plot = null;
      this.body.classList.add('is-table');
      this.body.replaceChildren(wrap, exp);
    }

    exportCsv() {
      const t = this.spec.table;
      const cell = (c) => {
        const str = String(c);
        return /[",\n]/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str;
      };
      const lines = [t.head, ...t.rows].concat(t.total ? [t.total] : []).map(r => r.map(cell).join(','));
      const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      const a = el('a');
      a.href = url;
      a.download = (this.spec.file || this.spec.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    enterFocus() {
      const d = dialog();
      // A same-sized stand-in keeps the report from reflowing underneath.
      this.holder = el('div', this.root.className + ' is-holder');
      this.holder.style.height = this.root.offsetHeight + 'px';
      this.holder.setAttribute('aria-hidden', 'true');
      this.root.replaceWith(this.holder);
      d.querySelector('.pbi-focus__slot').appendChild(this.root);
      this.root.dataset.focus = '';
      this.setTool(this.focusBtn, 'ph-corners-in', 'Exit focus mode');
      focused = this;
      d.showModal();
    }
    leaveFocus() {
      delete this.root.dataset.focus;
      this.holder.replaceWith(this.root);
      this.holder = null;
      focused = null;
      this.setTool(this.focusBtn, 'ph-corners-out', 'Focus mode');
      this.focusBtn.focus();
    }
  }

  // Webfonts change text widths: redraw once they are in.
  const all = [];
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { family = ''; all.forEach(v => v.draw()); });
  }

  return {
    COLORS, num, share,
    mount(root) {
      const v = new Visual(typeof root === 'string' ? document.getElementById(root) : root);
      all.push(v);
      return v;
    },
  };
})();
