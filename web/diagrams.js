/* Pictures of the material, drawn rather than fetched.
 *
 * The charts next to these draw what the literature reports. These draw the
 * thing it reports about, and they exist because three of this library's
 * recurring arguments cannot be made in a sentence:
 *
 *   What graphene is. One sheet of carbon, one atom thick, every atom bonded
 *   to three neighbours 0.142 nm away. Prose can say that; a reader who has
 *   not seen it still cannot picture it.
 *
 *   Why the measurements disagree. A paper writes "graphene" for one layer,
 *   for two, for eight, and sometimes for something a chemist would call
 *   graphite. Those are different materials with different numbers, and the
 *   word does not change.
 *
 *   What shape the sample was in. The same carbon as a suspended sheet, as a
 *   stack of flakes pressed into a film, as a foam, or stirred into an epoxy
 *   gives numbers orders of magnitude apart. The application now separates
 *   them; this shows a reader what it has separated.
 *
 * Nothing here is generated at the time of asking. Every drawing is written
 * out by hand, and a question with no drawing for it gets no drawing - the
 * picture beside a cited measurement has to be as trustworthy as the
 * measurement, and a picture invented on demand is the one part of this
 * application that could be confidently wrong without anybody noticing.
 *
 * The geometry is real where it can be. The lattice is built from the bond
 * length rather than drawn by eye, so its hexagons close and its proportions
 * are the material's rather than a decorator's.
 */
(function (global) {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";

  /* The numbers written on these drawings, with their sources. They are
     constants of the material, not measurements out of the library, so they
     live here and are stated as such on screen. */
  const FACTS = {
    bond: 0.142,        // nm, carbon-carbon in the plane
    lattice: 0.246,     // nm, |a1|, which is bond * sqrt(3)
    interlayer: 0.335,  // nm, between stacked sheets
  };

  const el = (name, attrs, parent) => {
    const n = document.createElementNS(NS, name);
    for (const k in attrs) if (attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  };
  const text = (parent, attrs, str) => {
    const t = el("text", attrs, parent);
    t.textContent = str;
    return t;
  };
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /* One arrowhead definition per drawing, referenced by fragment id. Ids are
     made unique because several answers can be on the page at once and two
     fragments with the same id make the second one point at the first. */
  let seq = 0;
  function arrowDefs(svg) {
    const id = `dgm-arrow-${++seq}`;
    const defs = el("defs", {}, svg);
    const marker = el("marker", {
      id, viewBox: "0 0 8 8", refX: 7, refY: 4,
      markerWidth: 6, markerHeight: 6, orient: "auto-start-reverse",
    }, defs);
    el("path", { d: "M0 0 L8 4 L0 8 z", class: "dgm-head" }, marker);
    return id;
  }

  /* A measured dimension: a line with a tick at each end and the figure
     above it. The thing a drawing of a material is for. */
  function dimension(svg, x1, y, x2, label, opts) {
    const o = opts || {};
    const g = el("g", { class: "dgm-dim" }, svg);
    el("line", { x1, y1: y, x2, y2: y }, g);
    el("line", { x1, y1: y - 4, x2: x1, y2: y + 4 }, g);
    el("line", { x1: x2, y1: y - 4, x2, y2: y + 4 }, g);
    text(g, { x: (x1 + x2) / 2, y: o.below ? y + 15 : y - 7,
              "text-anchor": "middle", class: "dgm-dimlab" }, label);
    return g;
  }

  /* ------------------------------------------------------------------ *
   * The lattice.                                                        *
   *                                                                     *
   * Built from the bond length outward rather than drawn by eye: the    *
   * hexagons close, and the distance written on the drawing is the      *
   * distance in the drawing.                                            *
   * ------------------------------------------------------------------ */
  function hexGrid(bond, cols, rows) {
    const dx = Math.sqrt(3) * bond;          // centre to centre, across
    const dy = 1.5 * bond;                   // centre to centre, down
    const atoms = new Map();                 // deduped: a vertex is shared
    const bonds = new Map();                 // by three hexagons
    const key = (x, y) => `${x.toFixed(2)},${y.toFixed(2)}`;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = (c + (r % 2 ? 0.5 : 0)) * dx;
        const cy = r * dy;
        const pts = [];
        for (let k = 0; k < 6; k++) {
          // Pointy-top: a vertex straight up, which is how graphene is drawn
          // everywhere and so the orientation a reader expects.
          const a = (Math.PI / 180) * (90 + 60 * k);
          const x = cx + bond * Math.cos(a), y = cy - bond * Math.sin(a);
          atoms.set(key(x, y), { x, y });
          pts.push({ x, y });
        }
        for (let k = 0; k < 6; k++) {
          const a = pts[k], b = pts[(k + 1) % 6];
          const kk = [key(a.x, a.y), key(b.x, b.y)].sort().join("|");
          if (!bonds.has(kk)) bonds.set(kk, { a, b });
        }
      }
    }
    return { atoms: [...atoms.values()], bonds: [...bonds.values()], dx, dy };
  }

  function lattice(svg, W, H) {
    /* The bond length comes from the height, and the number of columns from
       the width, so the sheet fills whatever box it is given rather than
       floating in the middle of one. Two extra columns are generated and
       run past both edges, because graphene is not a fragment with a ragged
       border - a crop says "this continues" and a neat edge says "this is
       the whole thing", and only one of those is true.

       The crop is done by the box: the drawing is clipped to its viewBox in
       the stylesheet. That was not true at first, and the overshoot painted
       straight over the card and off the screen instead of being cut off by
       it, which is the opposite of what these two columns are for. */
    const rows = 5;
    const bond = (H - 56) / (1.5 * (rows - 1) + 2);
    const span = Math.sqrt(3) * bond;
    const cols = Math.max(3, Math.ceil(W / span) + 1);
    const grid = hexGrid(bond, cols, rows);
    const xs = grid.atoms.map((a) => a.x), ys = grid.atoms.map((a) => a.y);
    const ox = (W - (Math.max(...xs) - Math.min(...xs))) / 2 - Math.min(...xs);
    const oy = 28 - Math.min(...ys);

    const sheet = el("g", { class: "dgm-lattice" }, svg);
    for (const b of grid.bonds) {
      el("line", { x1: b.a.x + ox, y1: b.a.y + oy, x2: b.b.x + ox, y2: b.b.y + oy,
                   class: "dgm-bond" }, sheet);
    }
    for (const a of grid.atoms) {
      el("circle", { cx: a.x + ox, cy: a.y + oy, r: Math.max(2.6, bond * 0.16),
                     class: "dgm-atom" }, sheet);
    }

    /* Two measurements, on the two things the material is made of: the bond
       between neighbouring atoms, and the repeat that bond implies. Both are
       put near the middle, where the drawing is not running off an edge. */
    const midX = W / 2;
    const vert = grid.bonds
      .filter((b) => Math.abs(b.a.x - b.b.x) < 0.01)
      .map((b) => ({ b, d: Math.abs(b.a.x + ox - midX) }))
      .sort((p, q) => p.d - q.d)[0];
    if (vert) {
      const x = vert.b.a.x + ox;
      const y1 = Math.min(vert.b.a.y, vert.b.b.y) + oy;
      const y2 = Math.max(vert.b.a.y, vert.b.b.y) + oy;
      const at = x + bond * 0.78;
      const g = el("g", { class: "dgm-dim" }, svg);
      el("line", { x1: at, y1, x2: at, y2 }, g);
      el("line", { x1: at - 4, y1, x2: at + 4, y2: y1 }, g);
      el("line", { x1: at - 4, y1: y2, x2: at + 4, y2 }, g);
      el("line", { x1: x, y1: (y1 + y2) / 2, x2: at, y2: (y1 + y2) / 2,
                   class: "dgm-lead" }, svg);
      text(g, { x: at + 8, y: (y1 + y2) / 2 + 4, class: "dgm-dimlab" },
           `${FACTS.bond} nm`);
    }

    /* The repeat, measured between two atoms that really are one repeat
       apart rather than between two points that look about right: the ends
       are found in the grid, so the figure written on the drawing is the
       distance in the drawing. */
    const bottom = Math.max(...ys);
    const row = grid.atoms.filter((a) => Math.abs(a.y - bottom) < 0.01)
      .map((a) => a.x + ox).sort((p, q) => p - q);
    let a0 = row[0], a1 = row[row.length - 1];
    for (const x of row) {
      const mate = row.find((y) => Math.abs(y - (x + span)) < 0.5);
      if (mate !== undefined && Math.abs((x + span / 2) - midX)
          < Math.abs((a0 + span / 2) - midX)) { a0 = x; a1 = mate; }
    }
    if (a1 - a0 > span * 1.5) { a0 = row[0]; a1 = a0 + span; }
    dimension(svg, a0, H - 24, a1, `${FACTS.lattice} nm`, { below: true });
    return svg;
  }

  /* ------------------------------------------------------------------ *
   * How many layers, and what each count is called.                     *
   *                                                                     *
   * The argument this one makes: a paper writes "graphene" for all four  *
   * of these, and they are not the same material. It is the reason the   *
   * measurements in this library disagree by orders of magnitude before  *
   * anybody has made a mistake.                                          *
   * ------------------------------------------------------------------ */
  const STACKS = [
    { n: 1, name: "graphene", note: "one atom thick" },
    { n: 2, name: "bilayer", note: "two sheets" },
    { n: 5, name: "few-layer", note: "up to about ten" },
    { n: 12, name: "graphite", note: "bulk, not graphene" },
  ];

  function layers(svg, W, H) {
    /* Four across on a desktop and two by two on a phone. Four across at
       342px gives each stack 85 pixels, and "bulk, not graphene" is wider
       than that, so the words underneath two of them sat on each other. */
    const cols = W < 460 ? 2 : STACKS.length;
    const rowsN = Math.ceil(STACKS.length / cols);
    const pad = 12;
    const slot = (W - pad * 2) / cols;
    const band = H / rowsN;
    const tallest = Math.max(...STACKS.map((s) => s.n));
    const labels = 46;                   // room under each stack for the words
    const gap = Math.min(9, (band - labels - 18) / (tallest - 1));

    STACKS.forEach((s, i) => {
      const cx = pad + slot * ((i % cols) + 0.5);
      const baseY = Math.floor(i / cols) * band + (band - labels);
      const w = Math.min(slot * 0.56, 86);
      const g = el("g", { class: "dgm-stack"
        + (i === STACKS.length - 1 ? " is-other" : "") }, svg);
      for (let k = 0; k < s.n; k++) {
        el("line", { x1: cx - w / 2, y1: baseY - k * gap,
                     x2: cx + w / 2, y2: baseY - k * gap, class: "dgm-layer" }, g);
      }
      text(g, { x: cx, y: baseY + 24, "text-anchor": "middle",
                class: "dgm-lab" }, s.name);
      text(g, { x: cx, y: baseY + 40, "text-anchor": "middle",
                class: "dgm-sub" }, s.note);
    });

    /* The spacing, measured once on the first stack that has two sheets,
       with a leader out to the side - a dimension squeezed against the thing
       it measures reads as a stray mark rather than as a figure. Only where
       there is room beside it, which on a phone there is not. */
    if (cols === STACKS.length) {
      const cx2 = pad + slot * 1.5, w2 = Math.min(slot * 0.56, 86);
      const baseY = band - labels;
      const g = el("g", { class: "dgm-dim" }, svg);
      const x = cx2 + w2 / 2 + 26;
      el("line", { x1: x, y1: baseY - gap, x2: x, y2: baseY }, g);
      el("line", { x1: x - 4, y1: baseY - gap, x2: x + 4, y2: baseY - gap }, g);
      el("line", { x1: x - 4, y1: baseY, x2: x + 4, y2: baseY }, g);
      el("line", { x1: cx2 + w2 / 2 + 3, y1: baseY - gap, x2: x, y2: baseY - gap,
                   class: "dgm-lead" }, svg);
      el("line", { x1: cx2 + w2 / 2 + 3, y1: baseY, x2: x, y2: baseY,
                   class: "dgm-lead" }, svg);
      text(g, { x: x + 8, y: baseY - gap / 2 + 4, class: "dgm-dimlab" },
           `${FACTS.interlayer} nm`);
    }
    return svg;
  }

  /* ------------------------------------------------------------------ *
   * The four shapes a sample comes in.                                  *
   *                                                                     *
   * Drawn beside the figures each one actually produced, because the    *
   * point is not that they look different but that they measure         *
   * different - and a reader who sees 625 next to a single sheet and    *
   * 3.4 next to a block of epoxy does not need the sentence.            *
   * ------------------------------------------------------------------ */
  const SHAPES = {
    sheet: (g, w, h) => {
      // One sheet seen at an angle, rippled, because a free sheet never is
      // flat - the ripple is why a suspended sheet is hard to measure.
      const d = `M${w * 0.1} ${h * 0.56} Q${w * 0.3} ${h * 0.34} ${w * 0.5} ${h * 0.46}`
        + ` T${w * 0.9} ${h * 0.34} L${w * 0.9} ${h * 0.52}`
        + ` Q${w * 0.7} ${h * 0.64} ${w * 0.5} ${h * 0.64}`
        + ` T${w * 0.1} ${h * 0.74} Z`;
      el("path", { d, class: "dgm-solid" }, g);
    },
    film: (g, w, h) => {
      // Flakes pressed flat, with the breaks between them left open: a film
      // is many sheets laid end to end, which is why it carries heat along
      // itself far better than through itself. The first version let the
      // segments overlap, so they merged into solid rules and the breaks -
      // the entire point - disappeared.
      const rows = 6;
      const runs = [[0.04, 0.30], [0.35, 0.57], [0.62, 0.96]];
      for (let i = 0; i < rows; i++) {
        const y = h * 0.3 + i * (h * 0.082);
        const shift = ((i % 3) - 1) * 0.1;
        for (const [a, b] of runs) {
          const x1 = w * Math.max(0.03, a + shift);
          const x2 = w * Math.min(0.97, b + shift);
          if (x2 - x1 < 6) continue;
          el("line", { x1, y1: y, x2, y2: y, class: "dgm-flake" }, g);
        }
      }
    },
    foam: (g, w, h) => {
      // Mostly air, held open by short struts between neighbours. Light,
      // enormous surface, and it carries almost nothing - which the figure
      // beside it shows. Only neighbours are joined: long struts across the
      // whole panel read as a drawing mistake rather than as a foam.
      const pts = [[.14,.30],[.40,.22],[.66,.30],[.88,.22],
                   [.26,.50],[.52,.46],[.78,.52],
                   [.12,.72],[.38,.76],[.64,.70],[.90,.74]];
      const links = [[0,1],[1,2],[2,3],[0,4],[1,4],[1,5],[2,5],[2,6],[3,6],
                     [4,5],[5,6],[4,7],[4,8],[5,8],[5,9],[6,9],[6,10],
                     [7,8],[8,9],[9,10]];
      for (const [a, b] of links) {
        el("line", { x1: pts[a][0] * w, y1: pts[a][1] * h,
                     x2: pts[b][0] * w, y2: pts[b][1] * h, class: "dgm-strut" }, g);
      }
      for (const p of pts) {
        el("circle", { cx: p[0] * w, cy: p[1] * h, r: 2.8, class: "dgm-atom" }, g);
      }
    },
    composite: (g, w, h) => {
      // Flakes adrift in something else. They rarely touch, which is the
      // whole reason the figure beside this one collapses.
      el("rect", { x: w * 0.07, y: h * 0.26, width: w * 0.86, height: h * 0.5,
                   rx: 5, class: "dgm-matrix" }, g);
      const fl = [[.18,.38,16],[.38,.33,-14],[.58,.42,24],[.78,.34,-9],
                  [.24,.58,-22],[.46,.64,12],[.66,.57,-18],[.84,.62,8]];
      const len = Math.min(w * 0.11, 14);
      for (const [x, y, a] of fl) {
        el("line", { x1: x * w - len, y1: y * h, x2: x * w + len, y2: y * h,
                     class: "dgm-flake",
                     transform: `rotate(${a} ${x * w} ${y * h})` }, g);
      }
    },
  };

  const SHAPE_ORDER = ["sheet", "film", "foam", "composite"];
  const SHAPE_NAME = {
    sheet: "a single sheet", film: "a film or paper",
    foam: "a foam or aerogel", composite: "mixed into something else",
  };

  /* groups: [{ form, median, n }] - whatever the answer actually has. */
  function forms(svg, W, H, groups) {
    const have = SHAPE_ORDER.filter((f) => SHAPES[f]);
    const cols = W < 460 ? 2 : 4;
    const rowsN = Math.ceil(have.length / cols);
    const cw = W / cols, ch = H / rowsN;
    // The words sit in a fixed band under every panel, so all four read off
    // one baseline and nothing runs out of the drawing into the caption.
    const words = 58;
    const art = ch - words;
    const byForm = new Map((groups || []).map((g) => [g.form, g]));

    have.forEach((form, i) => {
      const cx = (i % cols) * cw, cy = Math.floor(i / cols) * ch;
      const g = el("g", { transform: `translate(${cx} ${cy})`,
                          class: "dgm-form" }, svg);
      SHAPES[form](g, cw, art);
      const base = art + 16;
      text(g, { x: cw / 2, y: base, "text-anchor": "middle",
                class: "dgm-lab" }, SHAPE_NAME[form]);
      const found = byForm.get(form);
      text(g, { x: cw / 2, y: base + 19, "text-anchor": "middle",
                class: found ? "dgm-fig" : "dgm-sub" },
           found ? `${found.median} ${found.unit || ""}`.trim()
                 : "none in this answer");
      if (found && found.n) {
        text(g, { x: cw / 2, y: base + 35, "text-anchor": "middle",
                  class: "dgm-sub" },
             `${found.n} measurement${found.n === 1 ? "" : "s"}`);
      }
    });
    return svg;
  }

  /* ------------------------------------------------------------------ *
   * The register. A question with nothing written for it gets nothing.  *
   * ------------------------------------------------------------------ */
  const PLANS = {
    lattice: {
      height: (W) => (W < 420 ? 230 : 260),
      claim: "Graphene is one sheet of carbon atoms in a honeycomb, every atom"
           + " bonded to three neighbours 0.142 nm away.",
      caption: "One sheet of carbon, one atom thick. Each atom is bonded to three"
             + " neighbours; the pattern repeats every 0.246 nm. Drawn to those"
             + " distances, which are constants of the material rather than"
             + " measurements out of this library.",
      draw: (svg, W, H) => lattice(svg, W, H),
    },
    layers: {
      height: (W) => (W < 460 ? 320 : 172),
      claim: "One, two, a few and many sheets are different materials, and papers"
           + " call all of them graphene.",
      caption: "Sheets sit 0.335 nm apart, held by nothing but their attraction to"
             + " each other. Papers write “graphene” for any of these, which"
             + " is one reason measurements of the same property disagree by orders"
             + " of magnitude before anybody has made a mistake.",
      draw: (svg, W, H) => layers(svg, W, H),
    },
    forms: {
      height: (W) => (W < 460 ? 330 : 210),
      claim: "The same carbon measured as a sheet, a film, a foam and a composite"
           + " gives figures orders of magnitude apart.",
      caption: "The same carbon, four ways. These are not four materials with four"
             + " names — they are one material in four shapes, and the shape is"
             + " usually worth more than the chemistry to whatever you are building.",
      draw: (svg, W, H, data) => forms(svg, W, H, data && data.groups),
    },
  };

  /* What a question is asking to be shown, or nothing. Deliberately narrow:
     a drawing appears when somebody has asked for the thing it draws, and the
     cost of staying quiet is a missing picture, which is the cheap mistake. */
  const WANTS = [
    /* Ordered by how specific the words are, not by how they were written
       down. The subject comes before the verb: "illustrate the layers" is a
       question about layers, and with the verb rule first it drew a lattice.

       Plurals matter and the first version forgot them - \blayer\b does not
       match "layers" and \bform\b does not match "forms", which are the
       words somebody actually types, and both drew nothing at all. */
    [/\b(?:layers?|monolayers?|bilayers?|few[-\s]layer|graphite|thickness)\b/i,
     "layers"],
    [/\b(?:forms?|shapes?|morpholog\w*|aerogels?|foams?|composites?|films?|powders?)\b/i,
     "forms"],
    [/\b(?:structures?|lattices?|honeycombs?|hexagons?|unit cells?|bond lengths?|arrangements?|arranged)\b/i,
     "lattice"],
    [/\bgraphene\b[^?.!]{0,30}\b(?:looks?|appears?)\s+like\b/i, "lattice"],
    [/\b(?:what|which)\s+is\s+graphene\b/i, "lattice"],
    /* Last, and only as a fallback: somebody who says "draw it" or "show me"
       and nothing more specific is asking to see the material itself. The
       words people actually use for that are wider than the three this
       started with - image, sketch and render all drew nothing. */
    [/\b(?:show|draw|drawing|picture|image|sketch|diagram|render|visuali[sz]e|visual|illustrate|illustration)\b/i,
     "lattice"],
  ];

  function pick(question) {
    const q = String(question || "");
    for (const [pattern, name] of WANTS) if (pattern.test(q)) return name;
    return null;
  }

  /* host: where it goes. name: a key of PLANS. data: whatever that plan wants.
     Returns the <figure>, or null when there is nothing written for it. */
  function draw(host, name, data) {
    const plan = PLANS[name];
    if (!host || !plan) return null;

    const avail = Math.round(host.getBoundingClientRect().width);
    const W = Math.max(240, avail || 640);
    const H = plan.height(W);

    host.textContent = "";
    const fig = document.createElement("figure");
    fig.className = "dgm";

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "dgm-svg",
                            role: "img", "aria-label": plan.claim });
    arrowDefs(svg);
    try {
      plan.draw(svg, W, H, data);
    } catch (e) {
      return null;                        // a drawing that threw is not shown
    }
    fig.appendChild(svg);

    const cap = document.createElement("figcaption");
    cap.className = "dgm-cap";
    cap.textContent = plan.caption;
    fig.appendChild(cap);

    host.appendChild(fig);
    return fig;
  }

  global.Diagrams = { draw, pick, FACTS, PLANS };
})(window);
