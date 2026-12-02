/* Comparing groups whose medians are four orders of magnitude apart.
 *
 * "Thermal conductivity by what it was measured on" is energy storage at
 * 1,532 W/mK and coating at 0.21. Drawn as bars from zero, the top one fills
 * the chart and the bottom four are two-pixel hairlines indistinguishable
 * from each other and from nothing. Seven rows, three of them readable.
 *
 * The fix is not a log axis on bars. A bar says "this length is this value",
 * so its length has to be proportional to it; stretch a bar onto a log axis
 * and the proportion is a lie, which is worse than the hairline. A position
 * on an axis has no such promise to break. So these are not bars: each group
 * is a dot at its middle value with a line through it spanning the middle
 * half of its measurements, and the axis beneath them can be spaced by
 * factors of ten without anything claiming to be proportional to anything.
 *
 * It is a better picture of the data besides. A bar chart of medians says
 * seven groups disagree; this says how much each one disagrees with itself,
 * which is usually the more useful quarrel - a group whose middle half spans
 * two decades has not measured one thing seven times, and the chart should
 * not let that pass as a single number.
 *
 * Colour is identity, never rank: the group the question was about is lit,
 * and the order of the rows says which is largest, because that is what
 * order is for.
 */
(function (global) {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  const ROW = 38;                 // name and figure above, the range below
  const AXIS = 26;                // room under the rows for the scale
  const TOP = 6;
  const FALLBACK_W = 680;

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
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /* The same reading, the same scale and the same powers of ten as the
     distribution chart below it, so the two agree about the axis. */
  const sig = (v) => (global.Spread ? Spread.sig(v) : String(v));
  const decade = (e) => (global.Spread ? Spread.decade(e) : String(Math.pow(10, e)));

  /* s: { items:[{name, value, p25, p75, n, highlight}], unit, label } */
  function draw(host, s) {
    if (!host || !s) return null;
    const items = (s.items || []).filter((i) => i && isFinite(i.value));
    if (items.length < 2) return null;           // one row is not a comparison

    const unit = s.unit || "";
    const ends = [];
    for (const i of items) {
      ends.push(i.value);
      if (isFinite(i.p25)) ends.push(i.p25);
      if (isFinite(i.p75)) ends.push(i.p75);
    }
    const lo = Math.min.apply(null, ends), hi = Math.max.apply(null, ends);
    if (!(hi > lo)) return null;

    const avail = Math.round(host.getBoundingClientRect().width);
    const W = Math.max(260, avail || FALLBACK_W);
    const H = TOP + items.length * ROW + AXIS;
    // Wide enough that a dot sitting on the lowest or the highest value is
    // drawn whole rather than sliced by the edge of the picture.
    const PAD = { l: 8, r: 8 };
    const plotW = W - PAD.l - PAD.r;
    const sc = (global.Spread ? Spread.scaleFor : fallbackScale)(lo, hi);
    const x = (v) => PAD.l + Math.max(0, Math.min(1, sc.to(v))) * plotW;

    host.textContent = "";
    const fig = document.createElement("figure");
    fig.className = "rng";

    /* No caption repeating the heading above it. The one thing worth saying
       here is the thing a reader cannot see: that the axis is spaced by
       factors of ten, and how far apart the ends are. */
    if (sc.log) {
      const cap = document.createElement("figcaption");
      cap.className = "rng-cap";
      cap.innerHTML = `Spaced by factors of ten, because the largest of these is `
        + `<b>${Math.round(hi / Math.max(lo, 1e-12)).toLocaleString("en-GB")}&times;</b> `
        + `the smallest.`;
      fig.appendChild(cap);
    }

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "rng-svg", role: "img" });
    svg.appendChild(el("title", {})).textContent = `${s.label || "Compared"}: `
      + items.map((i) => `${i.name} ${sig(i.value)} ${unit}`).join(", ") + ".";

    /* The powers of ten first, behind everything, where the scale needs them. */
    if (sc.log) {
      const from = Math.ceil(Math.log10(lo)), to = Math.floor(Math.log10(hi));
      const every = Math.ceil((to - from + 1) / 6) || 1;
      for (let e = from; e <= to; e += every) {
        const gx = x(Math.pow(10, e));
        if (gx < PAD.l + 2 || gx > W - PAD.r - 2) continue;
        svg.appendChild(el("line", { x1: gx, y1: TOP, x2: gx, y2: TOP + items.length * ROW,
                                     class: "rng-grid" }));
        const t = text(svg, { x: gx, y: H - 8, class: "rng-tick", "text-anchor": "middle" },
                       decade(e));
        t.dataset.optional = "1";
      }
    }
    svg.appendChild(el("line", { x1: PAD.l, y1: TOP + items.length * ROW,
                                 x2: W - PAD.r, y2: TOP + items.length * ROW,
                                 class: "rng-axis" }));
    text(svg, { x: PAD.l, y: H - 8, class: "rng-tick", "text-anchor": "start" }, sig(lo));
    text(svg, { x: W - PAD.r, y: H - 8, class: "rng-tick", "text-anchor": "end" },
         `${sig(hi)} ${unit}`);

    /* One row per group: who it is and what it reads, then the range. Names
       sit on their own line rather than in a left-hand column, because a
       column wide enough for "thermal management" leaves a phone nothing to
       draw the scale in, and a column narrow enough for a phone cuts the
       name in half. */
    const rows = [];
    items.forEach((it, i) => {
      const y = TOP + i * ROW;
      const g = el("g", { class: "rng-row" + (it.highlight ? " is-lit" : ""),
                          style: `--i:${i}` });
      text(g, { x: PAD.l, y: y + 12, class: "rng-name" }, it.name);
      /* The value, and beside it how many measurements it rests on. That
         second number decides whether the first one means anything - the
         highest row here is often three readings and the row under it
         ninety-five - and leaving it in a tooltip hides the thing a reader
         most needs in order to not be misled by the ranking. */
      const val = text(g, { x: W - PAD.r, y: y + 12, class: "rng-val",
                            "text-anchor": "end" }, sig(it.value));
      if (it.n) {
        const n = el("tspan", { class: "rng-n" });
        n.textContent = ` (${it.n.toLocaleString("en-GB")})`;
        val.appendChild(n);
      }

      const my = y + 26;
      const a = isFinite(it.p25) ? it.p25 : it.value;
      const b = isFinite(it.p75) ? it.p75 : it.value;
      if (b > a) {
        g.appendChild(el("line", { x1: x(a), y1: my, x2: x(b), y2: my,
                                   class: "rng-span" }));
      }
      g.appendChild(el("circle", { cx: x(it.value), cy: my, r: 5, class: "rng-dot" }));

      const hit = el("rect", { x: 0, y, width: W, height: ROW, class: "rng-hit" });
      g.appendChild(hit);
      g.dataset.note = `${it.name}: middle value ${sig(it.value)} ${unit}`
        + (it.n ? `, from ${it.n.toLocaleString("en-GB")} measurement${it.n === 1 ? "" : "s"}` : "")
        + (b > a ? `, middle half ${sig(a)}–${sig(b)}` : "");
      g.setAttribute("tabindex", "0");
      svg.appendChild(g);
      rows.push(g);
    });

    fig.appendChild(svg);

    const key = document.createElement("p");
    key.className = "rng-key";
    key.innerHTML = `<span class="rng-key-m" aria-hidden="true"></span>`
      + `<span>The dot is the middle value and the line through it is the middle `
      + `half of that group's measurements, so a long line is a group that has not `
      + `measured one thing. The figure in brackets is how many measurements the `
      + `row rests on${items.some((i) => i.highlight)
          ? `, and the lit row is the one you asked about` : ""}.</span>`;
    fig.appendChild(key);

    const details = document.createElement("details");
    details.className = "rng-table";
    details.innerHTML = `<summary>The numbers behind this</summary>
      <table class="mini"><tbody>
        ${items.map((i) => `<tr><th>${esc(i.name)}</th>
          <td class="num">${sig(i.value)} ${esc(unit)}${
            isFinite(i.p25) && i.p75 > i.p25
              ? ` <span class="dim">(${sig(i.p25)}–${sig(i.p75)})</span>` : ""}${
            i.n ? ` <span class="dim">&middot; ${i.n}</span>` : ""}</td></tr>`).join("")}
      </tbody></table>`;
    fig.appendChild(details);

    host.appendChild(fig);
    if (global.Spread && Spread.declutter) Spread.declutter(svg, W);
    wire(fig, svg, rows);
    return fig;
  }

  function fallbackScale(lo, hi) {
    const span = (hi - lo) || 1;
    return { log: false, to: (v) => (v - lo) / span, from: (t) => lo + t * span };
  }

  function wire(fig, svg, rows) {
    if (!global.Spread || !Spread.tipFor) return;
    Spread.tipFor(fig, svg, rows.map((g) => ({ g, bar: g.querySelector(".rng-dot"),
                                               note: g.dataset.note })));
  }

  global.Ranges = { draw };
})(window);
