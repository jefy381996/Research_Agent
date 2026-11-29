/* The sign that something is happening.
 *
 * A pulsing dot says "wait" and nothing else, and every application on a
 * screen uses one. This is the arrangement graphene actually has: one
 * hexagon with six around it, which is the unit cell repeated once - the
 * smallest piece of the sheet that still looks like the sheet.
 *
 * It turns as a whole while each cell counters it slightly, and the
 * brightness runs round the ring, so it reads as a structure turning in
 * depth rather than a shape spinning on a page. Nothing is drawn per frame:
 * it is one small SVG and three CSS animations on transform and opacity.
 */
(function (global) {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  /* Hexagon centres: the middle one, then six at the corners of a hexagon.
     Flat-top cells, so neighbours sit at 0, 60, 120 ... degrees. */
  const R = 7.4;              // cell circumradius in the 48-unit box
  const RING = 12.8;          // how far the six sit from the middle

  function cell(cx, cy, r) {
    const pts = [];
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI / 3) * k;
      pts.push((cx + r * Math.cos(a)).toFixed(2) + ","
             + (cy + r * Math.sin(a)).toFixed(2));
    }
    const el = document.createElementNS(NS, "polygon");
    el.setAttribute("points", pts.join(" "));
    return el;
  }

  function make(opts) {
    const o = opts || {};
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 48 48");
    svg.setAttribute("class", "hexspin" + (o.className ? " " + o.className : ""));
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");

    // The middle cell, which only breathes.
    const mid = document.createElementNS(NS, "g");
    mid.setAttribute("class", "hexspin-mid");
    mid.appendChild(cell(24, 24, R));
    svg.appendChild(mid);

    // The six around it, turning as one.
    const ring = document.createElementNS(NS, "g");
    ring.setAttribute("class", "hexspin-ring");
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI / 3) * k + Math.PI / 6;
      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", "hexspin-cell");
      // Each cell lights in turn, so the brightness runs round the ring.
      g.style.setProperty("--k", String(k));
      g.appendChild(cell(24 + RING * Math.cos(a), 24 + RING * Math.sin(a), R * 0.82));
      ring.appendChild(g);
    }
    svg.appendChild(ring);
    return svg;
  }

  /* Swap a plain dot for the structure, keeping whatever classes the dot
     was carrying so the surrounding layout and its live state still work. */
  function replace(el) {
    if (!el || el.dataset.hexspun) return el;
    /* The dot's own classes are deliberately not carried over: they are
       what made it seven pixels and round. Only whether it was live
       matters, and the structure brings its own size. */
    const svg = make({ className: el.classList.contains("live") ? "live" : "" });
    svg.dataset.hexspun = "1";
    el.replaceWith(svg);
    return svg;
  }

  global.HexSpin = { make, replace };
})(window);
