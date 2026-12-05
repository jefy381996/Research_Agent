/* What the literature actually reports, drawn.
 *
 * An answer here already ends in five numbers - the lowest, the quarter point,
 * the middle, the three-quarter point and the highest - and prints them as a
 * sentence. A sentence makes them sound like one finding. They are not: they
 * are four hundred findings by four hundred groups who did not agree, and the
 * disagreement is the most useful thing on the page.
 *
 * So the values are drawn. Where a general assistant gives one number and no
 * way to check it, this gives the shape of the whole field, and the outlier
 * that would slide past in prose becomes a bar standing on its own with
 * nothing near it.
 *
 * Three things here are decided by the data rather than by taste:
 *
 *   The scale. Thermal conductivity in this library runs from 0.02 to 2,570
 *   W/mK - five orders of magnitude, because a suspended sheet and the same
 *   material in a polymer are not the same measurement. On a linear axis that
 *   is one bar at the left and a blank page, which is why the chart this
 *   replaces threw away the highest and lowest 5% of every property and said
 *   so in a footnote. A range spanning more than two orders is drawn spaced by
 *   factors of ten instead, nothing is discarded, and the chart says in words
 *   that it has done so rather than letting somebody read it as linear.
 *
 *   The width. It is measured off the page and drawn at that size, one unit
 *   per pixel, so the type is the size the type is meant to be. Stretching a
 *   fixed drawing to fit stretches its lettering with it.
 *
 *   The bar count. Few enough that each one holds a real count, many enough to
 *   show a shape, never more bars than there are values, and never so many
 *   that a bar is thinner than the gap beside it.
 *
 * It is one series, so there is no legend and every bar is the same colour:
 * the title says what is plotted, and painting the tall ones differently from
 * the short ones would be colour saying something the height already says.
 * Only three numbers are written on it - the middle and the two extremes -
 * because a number on every bar is read as noise and skipped.
 */
(function (global) {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  const GAP = 2;                  // the surface gap between bars
  const MIN_BAR = 3;              // below this a bar is a hair, not a count
  const MAX_BARS = 30;
  const FALLBACK_W = 680;         // if the page cannot say how wide it is yet

  const el = (name, attrs) => {
    const n = document.createElementNS(NS, name);
    for (const k in attrs) if (attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
    return n;
  };
  const text = (parent, attrs, str) => {
    const t = el("text", attrs);
    t.textContent = str;
    parent.appendChild(t);
    return t;
  };

  /* The same exponent the answer above the chart uses. A detectivity axis
     ended at "60,000,000,000,000" and opened at "8.0e-7", two notations for
     one quantity in one picture, neither of them the "6 × 10⁷" in the
     sentence beside it. Jones and a picosecond are only ever written with an
     exponent, so this is most of what the newer families need. */
  const SUP = "\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079";
  function power(v) {
    const e = Math.floor(Math.log10(Math.abs(v)));
    const mant = Number((v / Math.pow(10, e)).toPrecision(2));
    const sup = String(e).replace("-", "\u207b")
      .replace(/\d/g, (d) => SUP[+d]);
    return (mant === 1 ? "" : mant + " \u00d7 ") + "10" + sup;
  }

  /* Readable at a glance, not to five decimals: 0.02, 3.4, 1,183, 2,570. */
  function sig(v) {
    const x = Math.abs(v);
    if (!isFinite(v)) return "–";
    if (x === 0) return "0";
    if (x < 1e-5 || x >= 1e6) return power(v);
    if (x < 1) return String(Number(v.toPrecision(2)));
    if (x < 100) return String(Math.round(v * 10) / 10);
    return Math.round(v).toLocaleString("en-GB");
  }
  const n0 = (v) => (Math.abs(v) >= 1e6
    ? power(v) : Math.round(v).toLocaleString("en-GB"));

  /* 0.01, 0.1, 1, 10, 100, 1k, 10k - short, because these sit between the
     lowest and the highest and must not crowd either. */
  function decade(e) {
    if (e >= 3) return `${Math.pow(10, e - 3)}k`.replace("000k", "M");
    if (e >= 0) return String(Math.pow(10, e));
    return String(Math.pow(10, e));
  }

  /* A range of more than two orders of magnitude is not a linear range. */
  function scaleFor(lo, hi) {
    const safeLo = lo > 0 ? lo : null;
    const log = safeLo !== null && hi / safeLo > 100;
    if (!log) {
      const span = (hi - lo) || 1;
      return { log: false, to: (v) => (v - lo) / span, from: (t) => lo + t * span };
    }
    const a = Math.log10(safeLo), b = Math.log10(hi), span = (b - a) || 1;
    return { log: true,
             to: (v) => (Math.log10(Math.max(v, safeLo)) - a) / span,
             from: (t) => Math.pow(10, a + t * span) };
  }

  function bin(values, scale, count) {
    const bars = new Array(count).fill(0);
    for (const v of values) {
      let i = Math.floor(scale.to(v) * count);
      if (i < 0) i = 0;
      if (i >= count) i = count - 1;
      bars[i] += 1;
    }
    return bars;
  }

  /* s: { values, min, max, median, p25, p75, unit, label, flagged, mark }
     mark is an optional { value, label } - the one reading the reader brought
     with them, which is the only reason to draw a second line.
     Returns the <figure>, or null when there is no distribution to draw. */
  function draw(host, s) {
    if (!host || !s) return null;
    const values = (s.values || []).filter((v) => typeof v === "number" && isFinite(v));
    if (values.length < 4) return null;    // three points is not a distribution

    const lo = typeof s.min === "number" ? s.min : Math.min(...values);
    const hi = typeof s.max === "number" ? s.max : Math.max(...values);
    if (!(hi > lo)) return null;           // every paper reported the same number

    const unit = s.unit || "";
    const name = s.label || "reported values";
    const mark = s.mark && isFinite(s.mark.value) && s.mark.value > 0 ? s.mark : null;

    /* Measured, not assumed: drawn one unit per pixel at the width it will
       occupy, so nothing about the lettering is scaled. */
    const avail = Math.round(host.getBoundingClientRect().width);
    const W = Math.max(260, avail || FALLBACK_W);
    const H = W < 420 ? 150 : 188;
    const PAD = { l: 8, r: 8, t: mark ? 48 : 30, b: 34 };
    const PLOT_H = H - PAD.t - PAD.b;
    const plotW = W - PAD.l - PAD.r;

    const sc = scaleFor(lo, hi);
    /* How many bars. Enough that each holds a real count - a bar per three
       values - but on a scale spaced by factors of ten that is the wrong
       constraint on its own: thirty-five readings spread over seven orders of
       magnitude become ten fat bars, each swallowing most of a decade, and a
       scatter of findings is drawn as a smooth distribution it is not. So a
       wide range asks for three bars per factor of ten as well, and a sparse
       field is allowed to look sparse, which is the truth about it. */
    const perDecade = sc.log ? Math.ceil((Math.log10(hi) - Math.log10(lo)) * 3) : 0;
    const count = Math.max(6, Math.min(MAX_BARS,
      Math.max(Math.floor(values.length / 3), perDecade),
      Math.floor(plotW / (MIN_BAR + GAP))));
    const bars = bin(values, sc, count);
    const tallest = Math.max.apply(null, bars) || 1;

    host.textContent = "";
    const fig = document.createElement("figure");
    fig.className = "spread";

    const cap = document.createElement("figcaption");
    cap.className = "spread-cap";
    cap.innerHTML = `What <b>${n0(values.length)} published measurements</b> say about `
      + `${escape_(name)}`
      + (sc.log ? ` <span class="spread-scale">— spaced by factors of ten, because the `
                + `highest is ${n0(hi / Math.max(lo, 1e-12))}&times; the lowest</span>` : "");
    fig.appendChild(cap);

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "spread-svg", role: "img" });
    svg.appendChild(el("title", {})).textContent =
      `${name}: middle value ${sig(s.median)} ${unit}, half of all reports between `
      + `${sig(s.p25)} and ${sig(s.p75)}, lowest ${sig(lo)}, highest ${sig(hi)}`
      + (mark ? `, and ${mark.label || "your value"} at ${sig(mark.value)}` : "") + ".";

    const x = (t) => PAD.l + t * plotW;
    const base = PAD.t + PLOT_H;

    /* The middle half, behind everything: where most of the field sits. */
    const a = x(sc.to(s.p25)), b = x(sc.to(s.p75));
    svg.appendChild(el("rect", { x: a, y: PAD.t, width: Math.max(b - a, 1),
                                 height: PLOT_H, class: "spread-mid" }));

    /* The baseline, hairline and recessive. */
    svg.appendChild(el("line", { x1: PAD.l, y1: base, x2: W - PAD.r, y2: base,
                                 class: "spread-axis" }));

    /* On a scale spaced by factors of ten, saying so in the caption is not
       enough: with only the two ends written down, the middle of the picture
       could be anything, and a reader measuring by eye reads it as linear and
       is wrong by orders of magnitude. So the powers of ten are drawn. On a
       plain scale they are not - the ends are enough to interpolate between,
       and lines nobody needs are lines in the way. */
    const decades = [];
    if (sc.log) {
      const first = Math.ceil(Math.log10(lo)), last = Math.floor(Math.log10(hi));
      const every = Math.ceil((last - first + 1) / 6) || 1;   // keep it to ~6
      for (let e = first; e <= last; e += every) decades.push(e);
    }
    for (const e of decades) {
      const dx = x(sc.to(Math.pow(10, e)));
      if (dx < PAD.l + 2 || dx > W - PAD.r - 2) continue;
      svg.appendChild(el("line", { x1: dx, y1: PAD.t, x2: dx, y2: base,
                                   class: "spread-grid" }));
      const t = text(svg, { x: dx, y: base + 18, class: "spread-lab spread-decade",
                            "text-anchor": "middle" }, decade(e));
      t.dataset.optional = "1";
    }

    const slot = plotW / count;
    const barW = Math.max(1, slot - GAP);
    const marks = [];
    for (let i = 0; i < count; i++) {
      if (!bars[i]) continue;
      const h = Math.max(2, (bars[i] / tallest) * PLOT_H);
      const bx = PAD.l + i * slot + GAP / 2;
      const top = base - h;
      // Rounded at the data end, square where it meets the baseline.
      const r = Math.min(4, barW / 2, h);
      const d = `M${bx} ${base} L${bx} ${top + r}`
        + ` Q${bx} ${top} ${bx + r} ${top}`
        + ` L${bx + barW - r} ${top}`
        + ` Q${bx + barW} ${top} ${bx + barW} ${top + r}`
        + ` L${bx + barW} ${base} Z`;
      const bar = el("path", { d, class: "spread-bar", tabindex: "0",
                               style: `--i:${marks.length}` });
      const from = sc.from(i / count), to = sc.from((i + 1) / count);
      bar.dataset.note = `${n0(bars[i])} measurement${bars[i] === 1 ? "" : "s"} between `
        + `${sig(from)} and ${sig(to)} ${unit}`;
      // A bar can be two pixels wide; the thing you point at should not be.
      const hit = el("rect", { x: PAD.l + i * slot, y: PAD.t,
                               width: slot, height: PLOT_H, class: "spread-hit" });
      hit.dataset.note = bar.dataset.note;
      const g = el("g", { class: "spread-barg" });
      g.appendChild(bar); g.appendChild(hit);
      svg.appendChild(g);
      marks.push({ g, bar, note: bar.dataset.note });
    }

    /* The middle value: the one line the eye should find first. */
    const mx = x(sc.to(s.median));
    svg.appendChild(el("line", { x1: mx, y1: PAD.t - 6, x2: mx, y2: base,
                                 class: "spread-median" }));
    const clamp = (v) => Math.min(Math.max(v, 54), W - 54);
    text(svg, { x: clamp(mx), y: PAD.t - 12, class: "spread-lab-mid",
                "text-anchor": "middle" }, `median ${sig(s.median)} ${unit}`);

    /* And, only in the calculator, the reading the reader brought: dashed and
       named, so it is told apart by its shape and its label and never by its
       colour alone. */
    if (mark) {
      const kx = x(Math.max(0, Math.min(1, sc.to(mark.value))));
      svg.appendChild(el("line", { x1: kx, y1: PAD.t - 24, x2: kx, y2: base,
                                   class: "spread-mark" }));
      svg.appendChild(el("circle", { cx: kx, cy: PAD.t - 24, r: 3.2,
                                     class: "spread-mark-d" }));
      text(svg, { x: clamp(kx), y: PAD.t - 32, class: "spread-lab-mark",
                  "text-anchor": "middle" },
           `${mark.label || "yours"} ${sig(mark.value)}`);
    }

    text(svg, { x: PAD.l, y: base + 18, class: "spread-lab",
                "text-anchor": "start" }, sig(lo));
    text(svg, { x: W - PAD.r, y: base + 18, class: "spread-lab",
                "text-anchor": "end" }, `${sig(hi)} ${unit}`);

    fig.appendChild(svg);

    /* The band behind the bars means something, and a shaded area that means
       something without saying so is colour doing a label's job. */
    const key = document.createElement("p");
    key.className = "spread-key";
    key.innerHTML = `<span class="spread-key-band" aria-hidden="true"></span>`
      + `<span>Height is how many measurements landed in that range, the tallest bar `
      + `${n0(tallest)}. The shaded band is the middle half of what has been published: `
      + `a quarter of all reports fall below it and a quarter above.</span>`;
    fig.appendChild(key);

    /* What it does not vouch for. A count, in words, never colour alone. */
    if (s.flagged) {
      const note = document.createElement("p");
      note.className = "spread-flag";
      note.innerHTML = `<span class="spread-flag-i" aria-hidden="true"></span>`
        + `<span>${n0(s.flagged)} more failed a check and are left out of the shape `
        + `above. They stay visible under Measurements.</span>`;
      fig.appendChild(note);
    }

    /* Everything in the picture, in words, for anyone the picture does not
       reach - a screen reader, a printout, or somebody who wants the numbers. */
    const details = document.createElement("details");
    details.className = "spread-table";
    const row = (k, v) => `<tr><th>${k}</th><td class="num">${v}</td></tr>`;
    details.innerHTML = `<summary>The numbers behind this</summary>
      <table class="mini"><tbody>
        ${row("Lowest reported", `${sig(lo)} ${escape_(unit)}`)}
        ${row("A quarter are below", `${sig(s.p25)} ${escape_(unit)}`)}
        ${row("Middle value", `${sig(s.median)} ${escape_(unit)}`)}
        ${row("A quarter are above", `${sig(s.p75)} ${escape_(unit)}`)}
        ${row("Highest reported", `${sig(hi)} ${escape_(unit)}`)}
        ${row("Measurements", n0(values.length))}
        ${mark ? row(escape_(mark.label || "Your value"),
                     `${sig(mark.value)} ${escape_(unit)}`) : ""}
      </tbody></table>`;
    fig.appendChild(details);

    host.appendChild(fig);
    declutter(svg, W);
    wireHover(fig, svg, marks);
    return fig;
  }

  /* Where two pieces of lettering would sit on top of each other, one of
     them goes. Which one is not a judgement call: the lowest, the highest and
     the middle are the chart's three facts and stay; a power of ten is a
     convenience and is the one that can be spared. Measured once the drawing
     is in the page, because the width of a word is a fact about the font and
     the screen, not something to estimate from its letter count. */
  function declutter(svg, width) {
    const all = [...svg.querySelectorAll("text")];

    /* First, nothing hangs off the edge. A label is centred on the thing it
       names, so a median at one end of the axis puts half its words outside
       the picture. The first version of this reserved a fixed fifty-four
       pixels for it, which held until the words were "median 374 mAh/g" and
       then did not. The width of a word is a fact about the font and the
       screen, so it is measured rather than guessed at, and the label is
       nudged back inside by exactly what hangs out. */
    if (width) {
      for (const t of all) {
        const b = box(t);
        if (!b) continue;
        const x = Number(t.getAttribute("x")) || 0;
        if (b.x < 0) t.setAttribute("x", x - b.x);
        else if (b.x + b.w > width) t.setAttribute("x", x - (b.x + b.w - width));
      }
    }

    const kept = all.filter((t) => !t.dataset.optional).map(box);
    for (const t of all) {
      if (!t.dataset.optional) continue;
      const b = box(t);
      if (!b) continue;
      if (kept.some((k) => k && hits(k, b))) { t.remove(); continue; }
      kept.push(b);
    }
    function box(t) {
      try { const b = t.getBBox();
        return { x: b.x - 4, y: b.y, w: b.width + 8, h: b.height }; } catch (e) { return null; }
    }
    function hits(a, b) {
      return Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x)
          && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y);
    }
  }

  function escape_(v) {
    return String(v == null ? "" : v).replace(/[&<>"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }

  /* Whatever is open, across every chart on the page. One listener for the
     document rather than one per figure, because answers accumulate down the
     page and each one of them has a chart in it. */
  let open = null;
  const shut = () => { if (open) open.close(); };
  document.addEventListener("pointerdown", (e) => {
    if (open && !open.fig.contains(e.target)) shut();
  }, true);

  /* A chart on a screen is something people point at, so it answers when
     they do. One tip, moved rather than rebuilt.

     A finger is not a mouse. Lifting it fires the same leave event that a
     mouse fires on its way off the chart, so the first version of this
     answered a tap by showing the count and taking it away again in the same
     frame. A touch therefore leaves the tip up until the next tap lands
     somewhere else, which is what a reader expects of a thing they tapped. */
  function wireHover(fig, svg, marks) {
    if (!marks.length) return;
    const tip = document.createElement("div");
    tip.className = "spread-tip";
    tip.hidden = true;
    fig.appendChild(tip);

    let shown = null;
    const place = (m) => {
      const r = m.bar.getBoundingClientRect(), f = fig.getBoundingClientRect();
      // Kept inside the figure: a tip that leaves the card is a tip nobody reads.
      const half = tip.offsetWidth / 2;
      const cx = r.left - f.left + r.width / 2;
      tip.style.left = Math.round(Math.min(Math.max(cx, half + 4),
                                           Math.max(half + 4, f.width - half - 4))) + "px";
      tip.style.top = Math.round(r.top - f.top) + "px";
    };
    const show = (m) => {
      if (shown === m) return;
      if (open && open.fig !== fig) shut();
      if (shown) shown.g.classList.remove("is-on");
      shown = m;
      m.g.classList.add("is-on");
      tip.textContent = m.note;
      tip.hidden = false;
      place(m);
      // Measuring an element that was display:none a moment ago can read zero,
      // and a tip half off the card is worse than one that arrives a frame late.
      requestAnimationFrame(() => { if (shown === m) place(m); });
      open = { fig, close: hide };
    };
    const hide = () => {
      if (shown) shown.g.classList.remove("is-on");
      shown = null;
      tip.hidden = true;
      if (open && open.fig === fig) open = null;
    };

    for (const m of marks) {
      m.g.addEventListener("pointerenter", () => show(m));
      m.g.addEventListener("pointerdown", () => show(m));
      // focusin rather than focus, because what carries the tab stop is the
      // mark in one chart and the group around it in another, and this hears
      // either of them.
      m.g.addEventListener("focusin", () => show(m));
      m.g.addEventListener("focusout", hide);
    }
    svg.addEventListener("pointerleave", (e) => {
      if (!e.pointerType || e.pointerType === "mouse" || e.pointerType === "pen") hide();
    });
  }

  /* The reading, the scale, the powers of ten, the collision pass and the
     tooltip are shared with the comparison chart beside this one, so the two
     agree about the axis rather than each inventing one. */
  global.Spread = { draw, scaleFor, sig, decade, declutter, tipFor: wireHover };
})(window);
