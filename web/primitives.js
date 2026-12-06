/* The pieces a graphene diagram is made of.
 *
 * The three drawings in diagrams.js answer three fixed questions and nothing
 * else: ask for a nanoribbon, a membrane pore or an oxidised sheet and you
 * got no picture at all. The obvious fix - let the model write the drawing
 * code - is the one thing this application must not do. Every number it
 * states passes a citation gate; a picture has no such gate, and nothing can
 * check that a generated hexagon has six sides, that a bond sits at 120
 * degrees, or that a ribbon labelled armchair is armchair. A wrong diagram
 * ships looking exactly as confident as a right one, in front of people who
 * spot it in a second.
 *
 * So the model does not draw. It composes. These are parameterised pieces
 * whose geometry is built from the lattice outward, and the model chooses
 * which of them to place, with what parameters and what labels. The geometry
 * is then right by construction rather than right by luck, and a request
 * nothing here can show is refused rather than improvised.
 *
 * THE CONSTRUCTION. Every sheet comes from the Bravais lattice and its
 * two-atom basis, never from tiling hexagons:
 *
 *     a1 = (sqrt(3) b, 0)          one lattice vector, horizontal
 *     a2 = (sqrt(3) b / 2, 3b/2)   the other, up and to the right
 *     A  = m a1 + n a2             one sublattice
 *     B  = A + (0, b)              the other, one bond straight up
 *
 * which puts every basis bond vertical, every zigzag chain horizontal and
 * the armchair direction vertical. That matters because a crop along a
 * straight line then produces a real edge: cutting horizontally gives
 * zigzag, cutting vertically gives armchair, and which one a drawing is
 * labelled with is a fact about the geometry rather than about how the
 * hexagons happened to be laid down. Tiling hexagons - which is how the
 * first lattice in this project was built, and which is fine for a sheet
 * that runs off every edge - gives a ragged border instead, and a ribbon
 * cannot be cut out of it honestly.
 *
 * WHAT IS CHECKED. tests/primitives.js measures the drawings rather than
 * looking at them: every bond the same length to within half a percent,
 * every interior atom bonded to exactly three neighbours, every ribbon edge
 * the kind it is labelled, every stated nanometre figure matching the
 * distance actually drawn. Those are the properties a wrong diagram breaks,
 * and they are the reason this can be let near a model at all.
 */
(function (global) {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";

  /* Constants of the material, not measurements out of the library. They are
     stated as such wherever a drawing writes one down. */
  const FACTS = {
    bond: 0.142,        // nm, carbon-carbon in the plane
    lattice: 0.246,     // nm, |a1| = bond * sqrt(3)
    interlayer: 0.335,  // nm, between stacked sheets
  };

  const el = (name, attrs, parent) => {
    const n = document.createElementNS(NS, name);
    for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) {
      n.setAttribute(k, attrs[k]);
    }
    if (parent) parent.appendChild(n);
    return n;
  };
  const text = (parent, attrs, str) => {
    const t = el("text", attrs, parent);
    t.textContent = String(str == null ? "" : str);
    return t;
  };

  const num = (v, lo, hi, dflt) => {
    const n = Number(v);
    if (!isFinite(n)) return dflt;
    return Math.min(hi, Math.max(lo, n));
  };
  const pick = (v, allowed, dflt) =>
    allowed.indexOf(String(v)) >= 0 ? String(v) : dflt;
  const list = (v) => (Array.isArray(v) ? v : []).map((s) => String(s)).slice(0, 6);

  /* ------------------------------------------------------------------ *
   * The lattice, once.                                                  *
   * ------------------------------------------------------------------ */

  /* Atoms of both sublattices over a range of cells, as plain coordinates.
     `keep` decides what survives, and it is the only thing that makes one
     drawing a sheet and another a ribbon. */
  function sheetAtoms(b, cells, keep) {
    const a1 = { x: Math.sqrt(3) * b, y: 0 };
    const a2 = { x: (Math.sqrt(3) * b) / 2, y: 1.5 * b };
    const atoms = [];
    for (let n = -cells; n <= cells; n++) {
      for (let m = -cells; m <= cells; m++) {
        const ax = m * a1.x + n * a2.x;
        const ay = m * a1.y + n * a2.y;
        const A = { x: ax, y: ay, sub: "A" };
        const B = { x: ax, y: ay + b, sub: "B" };
        if (!keep || keep(A)) atoms.push(A);
        if (!keep || keep(B)) atoms.push(B);
      }
    }
    return atoms;
  }

  /* Bonds are found by distance rather than by index, so a bond only exists
     where two atoms that survived the crop are really a bond apart. An edge
     atom therefore loses its dangling bonds for free, which is what makes a
     cropped edge honest. */
  function bondsOf(atoms, b) {
    const out = [];
    const tol = b * 0.02;
    /* Bucketed by a grid one bond wide, because the sheet in a wide drawing
       runs to a couple of thousand atoms and every pair is four million
       comparisons for something a reader never notices. */
    const cell = b * 1.05;
    const grid = new Map();
    atoms.forEach((a, i) => {
      const k = `${Math.floor(a.x / cell)},${Math.floor(a.y / cell)}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    });
    atoms.forEach((a, i) => {
      const gx = Math.floor(a.x / cell), gy = Math.floor(a.y / cell);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const near = grid.get(`${gx + dx},${gy + dy}`);
          if (!near) continue;
          for (const j of near) {
            if (j <= i) continue;
            const o = atoms[j];
            const d = Math.hypot(a.x - o.x, a.y - o.y);
            if (Math.abs(d - b) <= tol) out.push({ i, j, d });
          }
        }
      }
    });
    return out;
  }

  function paint(g, atoms, bonds, r, cls) {
    for (const bd of bonds) {
      el("line", { x1: atoms[bd.i].x, y1: atoms[bd.i].y,
                   x2: atoms[bd.j].x, y2: atoms[bd.j].y,
                   class: "dgm-bond" }, g);
    }
    for (const a of atoms) {
      el("circle", { cx: a.x, cy: a.y, r, class: cls || (a.mark ? "dgm-atom is-other" : "dgm-atom"),
                     "data-sub": a.sub }, g);
    }
  }

  /* Shift a set of atoms so its drawn extent sits inside the box. */
  function fit(atoms, box, padY) {
    if (!atoms.length) return atoms;
    const xs = atoms.map((a) => a.x), ys = atoms.map((a) => a.y);
    const ox = box.x + (box.w - (Math.max(...xs) - Math.min(...xs))) / 2 - Math.min(...xs);
    const oy = box.y + (padY === undefined ? 0 : padY) - Math.min(...ys);
    for (const a of atoms) { a.x += ox; a.y += oy; }
    return atoms;
  }

  /* A measured dimension, drawn the same way everywhere: a line with a tick
     at each end and the figure beside it. */
  function dimH(g, x1, x2, y, label, below) {
    const d = el("g", { class: "dgm-dim" }, g);
    el("line", { x1, y1: y, x2, y2: y }, d);
    el("line", { x1, y1: y - 4, x2: x1, y2: y + 4 }, d);
    el("line", { x1: x2, y1: y - 4, x2, y2: y + 4 }, d);
    text(d, { x: (x1 + x2) / 2, y: below ? y + 16 : y - 8,
              "text-anchor": "middle", class: "dgm-dimlab" }, label);
    return d;
  }
  function dimV(g, y1, y2, x, label) {
    const d = el("g", { class: "dgm-dim" }, g);
    el("line", { x1: x, y1, x2: x, y2 }, d);
    el("line", { x1: x - 4, y1, x2: x + 4, y2: y1 }, d);
    el("line", { x1: x - 4, y1: y2, x2: x + 4, y2 }, d);
    text(d, { x: x + 8, y: (y1 + y2) / 2 + 4, class: "dgm-dimlab" }, label);
    return d;
  }

  /* ------------------------------------------------------------------ *
   * The primitives.                                                     *
   *                                                                     *
   * Each one: `draw(g, box, params)` into a group, and `says` - the one  *
   * sentence the drawing asserts, which becomes its label where the      *
   * caller gives none.                                                   *
   * ------------------------------------------------------------------ */
  const P = {};

  /* A sheet of graphene, optionally with one thing wrong with it.
     The defects are the three a reader of this literature meets: an atom
     missing, an atom swapped for a different element, and the oxygen groups
     that make graphene oxide - that last one has its own primitive. */
  P.sheet = {
    says: "A sheet of graphene: carbon in a honeycomb, every atom bonded to "
        + "three neighbours.",
    height: (w) => (w < 420 ? 200 : 230),
    draw: (g, box, p) => {
      const defect = pick(p.defect, ["none", "vacancy", "substitution"], "none");
      const dopant = String(p.dopant || "N").slice(0, 2);
      const labelled = p.label !== false;
      const cellOn = !!p.cell;
      const rows = cellOn ? 4 : 5;
      const b = (box.h - (labelled ? 46 : 14)) / (1.5 * (rows - 1) + 2);
      const cells = Math.ceil(box.w / (Math.sqrt(3) * b)) + 2;
      const top = -b, bottom = 1.5 * b * (rows - 1) + b;
      const atoms = sheetAtoms(b, cells,
        (a) => a.y >= top - 0.01 && a.y <= bottom + 0.01
            && Math.abs(a.x) <= box.w / 2 + Math.sqrt(3) * b);
      fit(atoms, box, labelled ? 22 : 10);

      /* The defect is placed on the atom nearest the middle, found rather
         than guessed at, so it lands on a real lattice site. A vacancy
         drawn between sites is the exact kind of wrong this file exists to
         prevent. */
      const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
      let hit = -1, best = Infinity;
      atoms.forEach((a, i) => {
        const d = Math.hypot(a.x - cx, a.y - cy);
        if (d < best) { best = d; hit = i; }
      });
      let shown = atoms;
      if (defect === "vacancy" && hit >= 0) {
        shown = atoms.filter((_, i) => i !== hit);
      } else if (defect === "substitution" && hit >= 0) {
        atoms[hit].mark = true;
      }
      const bonds = bondsOf(shown, b);
      const r = Math.max(2.4, b * 0.16);
      paint(cellOn ? el("g", { class: "dgm-faint" }, g) : g, shown, bonds, r);

      if (defect === "vacancy" && hit >= 0) {
        el("circle", { cx: atoms[hit].x, cy: atoms[hit].y, r: r * 2.2,
                       class: "dgm-hole" }, g);
        text(g, { x: atoms[hit].x, y: atoms[hit].y - r * 3.2,
                  "text-anchor": "middle", class: "dgm-sub" }, "atom missing");
      }
      if (defect === "substitution" && hit >= 0) {
        text(g, { x: atoms[hit].x, y: atoms[hit].y - r * 3.0,
                  "text-anchor": "middle", class: "dgm-sub" }, dopant);
      }

      /* The unit cell: the two lattice vectors and the two-atom basis they
         repeat. It is drawn from the same a1 and a2 the atoms were built
         from, so the rhombus lands on real lattice sites rather than on a
         pair of atoms that looked about right - and it shows the thing a
         honeycomb picture hides, which is that the repeating unit holds two
         atoms and not one. */
      if (cellOn) {
        const a1 = { x: Math.sqrt(3) * b, y: 0 };
        const a2 = { x: (Math.sqrt(3) * b) / 2, y: 1.5 * b };
        let origin = null, od = Infinity;
        for (const a of shown) {
          if (a.sub !== "A") continue;
          const want = { x: a.x + (a1.x + a2.x) / 2, y: a.y + a2.y / 2 };
          const d = Math.hypot(want.x - cx, want.y - cy);
          if (d < od) { od = d; origin = a; }
        }
        if (origin) {
          const O = { x: origin.x, y: origin.y };
          const corner = (u, v) => ({ x: O.x + u * a1.x + v * a2.x,
                                      y: O.y + u * a1.y + v * a2.y });
          el("polygon", { points: [corner(0, 0), corner(1, 0), corner(1, 1),
                                   corner(0, 1)]
                            .map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`)
                            .join(" "), class: "dgm-cellfill" }, g);
          const head = arrowId(g);
          for (const [vec, name, dx, dy] of [[a1, "a\u2081", 0, -8],
                                             [a2, "a\u2082", -14, 6]]) {
            el("line", { x1: O.x, y1: O.y, x2: O.x + vec.x, y2: O.y + vec.y,
                         class: "dgm-vec", "marker-end": `url(#${head})` }, g);
            text(g, { x: O.x + vec.x * 0.55 + dx, y: O.y + vec.y * 0.55 + dy,
                      "text-anchor": "middle",
                      class: "dgm-fig dgm-overlat" }, name);
          }
          /* The basis, named. A and B are not interchangeable: every claim
             about sublattice symmetry starts here. */
          /* The B inside this cell belongs to the lattice point one a1
             along. Which B it is, is bookkeeping; that one is inside at all
             is not, and the first version of this drew a rhombus with only
             an A in it - a unit cell saying the opposite of what the
             drawing exists to say. */
          for (const [q, name] of [[O, "A"],
                                   [{ x: O.x + a1.x, y: O.y + b }, "B"]]) {
            const near = shown.find((a) =>
              Math.hypot(a.x - q.x, a.y - q.y) < b * 0.1);
            if (!near) continue;
            const B = name === "B";
            el("circle", { cx: near.x, cy: near.y, r: r * 1.6,
                           class: B ? "dgm-atom is-other" : "dgm-atom" }, g);
            // A to the left of its atom, B to the right of its own, so
            // neither sits on the vector running between them.
            text(g, { x: near.x + (B ? r * 2.8 : -r * 2.8), y: near.y + 4,
                      "text-anchor": B ? "start" : "end",
                      class: "dgm-lab dgm-overlat" }, name);
          }
          if (labelled) {
            dimH(g, O.x, O.x + a1.x, box.y + box.h - 18,
                 `|a\u2081| = ${FACTS.lattice} nm`, true);
          }
        }
      }

      if (labelled) {
        /* Measured between two atoms that really are a bond apart, found in
           the set that was drawn, so the figure written on the drawing is
           the distance in the drawing. */
        const vert = bonds
          .map((bd) => ({ bd, dx: Math.abs(shown[bd.i].x - shown[bd.j].x) }))
          .filter((o) => o.dx < 0.01)
          .map((o) => ({ ...o, d: Math.abs(shown[o.bd.i].x - cx) }))
          .sort((u, v) => u.d - v.d)[0];
        if (vert) {
          const A = shown[vert.bd.i], B = shown[vert.bd.j];
          const at = A.x + b * 0.8;
          el("line", { x1: A.x, y1: (A.y + B.y) / 2, x2: at, y2: (A.y + B.y) / 2,
                       class: "dgm-lead" }, g);
          dimV(g, Math.min(A.y, B.y), Math.max(A.y, B.y), at, `${FACTS.bond} nm`);
        }
        const bottomY = Math.max(...shown.map((a) => a.y));
        const row = shown.filter((a) => Math.abs(a.y - bottomY) < 0.01)
          .map((a) => a.x).sort((u, v) => u - v);
        const span = Math.sqrt(3) * b;
        let a0 = null;
        for (const x of row) {
          if (row.some((y) => Math.abs(y - (x + span)) < 0.5)
              && (a0 === null || Math.abs(x + span / 2 - cx) < Math.abs(a0 + span / 2 - cx))) {
            a0 = x;
          }
        }
        // The lattice vector already carries the repeat where it is drawn,
        // and two figures for one distance is a reader checking them.
        if (a0 !== null && !cellOn) {
          dimH(g, a0, a0 + span, box.y + box.h - 18, `${FACTS.lattice} nm`, true);
        }
      }
      return { facts: labelled ? [FACTS.bond, FACTS.lattice] : [] };
    },
  };

  /* A nanoribbon, cut along one direction or the other.
     The edge is produced by the crop rather than drawn on afterwards: a
     horizontal cut of this lattice gives zigzag, a vertical one gives
     armchair, so the ribbon is built in the orientation its edge needs and
     then turned to lie across the drawing. */
  P.ribbon = {
    says: "A nanoribbon. Which way the sheet was cut decides what the edge "
        + "is, and the two edges do not behave alike.",
    height: (w) => (w < 420 ? 190 : 205),
    draw: (g, box, p) => {
      const edge = pick(p.edge, ["zigzag", "armchair"], "zigzag");
      const width = Math.round(num(p.width_atoms, 3, 14, 7));
      const b = Math.max(7, (box.h - 70) / (width * 0.95));
      const long = box.w - 24;

      /* Built with the ribbon running along x in both cases. For zigzag the
         crop is horizontal and the lattice is used as it stands. For
         armchair the whole construction is rotated a quarter turn, because
         the armchair direction of this lattice is vertical - rotating the
         result is honest where relabelling it would not be. */
      const across = width * 0.75 * b;
      const cells = Math.ceil((Math.max(long, across) / (Math.sqrt(3) * b))) + 3;
      const half = across / 2;
      const keep = (a) => a.y >= -half - 0.01 && a.y <= half + 0.01;
      let atoms = sheetAtoms(b, cells, keep);
      if (edge === "armchair") {
        atoms = sheetAtoms(b, cells, (a) => Math.abs(a.x) <= half + 0.01)
          .map((a) => ({ x: a.y, y: a.x, sub: a.sub }));
      }
      const span = long / 2;
      atoms = atoms.filter((a) => Math.abs(a.x) <= span);
      const bonds = bondsOf(atoms, b);
      /* An atom left with no bond at all is a crop artefact, not a ribbon:
         drop it rather than draw a carbon floating beside the sheet. */
      const used = new Set();
      for (const bd of bonds) { used.add(bd.i); used.add(bd.j); }
      const kept = atoms.filter((_, i) => used.has(i));
      const remap = new Map();
      atoms.forEach((a, i) => { if (used.has(i)) remap.set(i, remap.size); });
      const rebonds = bonds.map((bd) => ({ i: remap.get(bd.i), j: remap.get(bd.j) }));
      fit(kept, box, 26);
      paint(g, kept, rebonds, Math.max(2.2, b * 0.16));

      /* Only where the composer has not already labelled this piece. Put
         side by side under "zigzag" and "armchair", both of them also wrote
         "zigzag edge" underneath, which reads as a drawing that cannot hear
         itself. */
      if (!p._labelled) {
        text(g, { x: box.x + box.w / 2, y: box.y + 16, "text-anchor": "middle",
                  class: "dgm-lab" },
             edge === "zigzag" ? "zigzag edge" : "armchair edge");
      }
      text(g, { x: box.x + box.w / 2, y: box.y + box.h - 10,
                "text-anchor": "middle", class: "dgm-sub" },
           `${width} atoms across`);
      return { edge };
    },
  };

  /* Sheets stacked, seen from the side. The one drawing that explains why a
     paper saying "graphene" may be describing four different materials, and
     the one place an intercalant belongs. */
  P.stack = {
    says: "Sheets stacked, held by nothing but their attraction to each "
        + "other.",
    height: () => 190,
    draw: (g, box, p) => {
      const n = Math.round(num(p.layers, 1, 12, 3));
      const stacking = pick(p.stacking, ["AA", "AB"], "AB");
      const between = p.between ? String(p.between).slice(0, 18) : null;
      const labelled = p.label !== false;

      /* Centred on what it actually draws rather than dropped on the floor
         of the box. Four sheets at a capped 22px gap used a third of the
         height they were given and left the rest empty above them. */
      const room = box.h - 76;
      const gap = n > 1 ? Math.min(26, room / (n - 1)) : 0;
      const floor = box.y + 30 + (room + gap * (n - 1)) / 2;
      /* The sheets are only part of what is drawn: to their right sit the
         leader lines, the spacing dimension and its label, and the name of
         whatever is sitting between them. Sizing the sheets to the box and
         centring them left that apparatus hanging over the edge, where the
         viewBox cut it in half - which is how "0.335 nm" came to read
         "0." beside a column of lines. So the gutter is reserved first and
         the whole block, sheets and apparatus together, is centred in what
         is left. */
      const gutter = Math.max(
        labelled && n > 1 ? (between ? 150 : 100) : 0,
        between ? 86 : 0);
      const w = Math.min(box.w - 24 - gutter, 320);
      const x0 = box.x + 12 + Math.max(0, box.w - 24 - gutter - w) / 2;
      /* AB stacking slides every other sheet by one bond. Drawn as a real
         offset rather than as a caption claiming one. */
      const slide = stacking === "AB" ? Math.min(14, w * 0.045) : 0;

      for (let k = 0; k < n; k++) {
        const y = floor - k * gap;
        const dx = stacking === "AB" && k % 2 ? slide : 0;
        el("line", { x1: x0 + dx, y1: y, x2: x0 + w + dx, y2: y,
                     class: "dgm-layer" }, g);
        if (between && n > 1 && k === 0) {
          const my = y - gap / 2;
          for (let i = 1; i <= 4; i++) {
            el("circle", { cx: x0 + (w * i) / 5, cy: my, r: 3.4,
                           class: "dgm-guest" }, g);
          }
          text(g, { x: x0 + w + 12, y: my + 4, class: "dgm-sub" }, between);
        }
      }
      if (labelled && n > 1) {
        const x = x0 + w + (between ? 76 : 26);
        el("line", { x1: x0 + w + 4, y1: floor, x2: x, y2: floor, class: "dgm-lead" }, g);
        el("line", { x1: x0 + w + 4, y1: floor - gap, x2: x, y2: floor - gap,
                     class: "dgm-lead" }, g);
        dimV(g, floor - gap, floor, x, `${FACTS.interlayer} nm`);
      }
      text(g, { x: box.x + box.w / 2, y: box.y + box.h - 22,
                "text-anchor": "middle", class: "dgm-lab" },
           n === 1 ? "one sheet"
         : n === 2 ? `two sheets, ${stacking} stacked`
         : `${n} sheets, ${stacking} stacked`);
      text(g, { x: box.x + box.w / 2, y: box.y + box.h - 6,
                "text-anchor": "middle", class: "dgm-sub" },
           n === 1 ? "graphene" : n <= 10 ? "few-layer graphene" : "graphite, not graphene");
      return { layers: n, stacking };
    },
  };

  /* A sheet with a hole in it, and what the hole does. The membrane
     argument: the sheet is impermeable, so the pore is the whole device. */
  P.pore = {
    says: "A pore in an otherwise impermeable sheet. Nothing crosses the "
        + "carbon; everything crosses the hole.",
    height: (w) => (w < 420 ? 220 : 240),
    draw: (g, box, p) => {
      const nm = num(p.pore_nm, 0.1, 50, 0.9);
      const passes = list(p.passes);
      const blocked = list(p.blocked);
      const cx = box.x + box.w / 2, cy = box.y + box.h / 2 - 6;
      const rad = Math.min(box.h * 0.2, box.w * 0.12, 54);

      /* Big enough to read as a honeycomb. At box.h / 22 the hexagons came
         out four pixels across, the bonds were wider than the holes, and the
         sheet the pore is cut in read as a grey texture rather than as
         carbon - which is the one thing this drawing has to show. */
      const b = Math.max(9, box.h / 13);
      const cells = Math.ceil(box.w / (Math.sqrt(3) * b)) + 2;
      /* The hole is cut out of the lattice, not drawn on top of it: atoms
         inside the radius are never generated, so the carbon really does
         stop at the rim. */
      const atoms = sheetAtoms(b, cells, () => true);
      fit(atoms, { x: box.x, y: box.y, w: box.w, h: box.h }, 0);
      const mid = { x: box.x + box.w / 2, y: box.y + box.h / 2 - 6 };
      const inBox = atoms.filter((a) =>
        a.x >= box.x - b && a.x <= box.x + box.w + b
        && a.y >= box.y + 12 && a.y <= box.y + box.h - 34
        && Math.hypot(a.x - mid.x, a.y - mid.y) > rad);
      paint(g, inBox, bondsOf(inBox, b), Math.max(2, b * 0.16));

      el("circle", { cx, cy, r: rad, class: "dgm-hole" }, g);
      dimH(g, cx - rad, cx + rad, cy, `${nm} nm`);

      const say = (arr, cls, y) => {
        if (!arr.length) return;
        text(g, { x: box.x + 4, y, class: cls },
             `${cls === "dgm-pass" ? "through" : "held back"}: ${arr.join(", ")}`);
      };
      say(passes, "dgm-pass", box.y + box.h - 18);
      say(blocked, "dgm-blocked", box.y + box.h - 2);
      return { pore_nm: nm };
    },
  };

  /* Graphene oxide, and what reducing it does. Drawn edge-on because that is
     the only view in which the groups are on a surface rather than in the
     way of the lattice. */
  P.oxide = {
    says: "Oxygen groups on the sheet. They are what makes graphene oxide "
        + "disperse in water, and what has to come off again to carry "
        + "current.",
    height: () => 200,
    draw: (g, box, p) => {
      const reduced = p.reduced === true;
      const groups = list(p.groups).length
        ? list(p.groups) : ["hydroxyl", "epoxide", "carboxyl"];
      const SHORT = { hydroxyl: "OH", epoxide: "O", carboxyl: "COOH",
                      carbonyl: "C=O" };
      const y = box.y + box.h / 2 - 8;
      const x0 = box.x + 30, x1 = box.x + box.w - 30;
      el("line", { x1: x0, y1: y, x2: x1, y2: y, class: "dgm-layer" }, g);

      /* Fewer of them after reduction, and the ones that stay are the ones
         that are hard to remove - which is the actual finding, and the
         reason reduced graphene oxide is not graphene. */
      const want = reduced ? Math.max(1, Math.round(groups.length / 3)) : groups.length * 2;
      const span = x1 - x0;
      for (let i = 0; i < want; i++) {
        const name = groups[i % groups.length];
        const gx = x0 + (span * (i + 0.5)) / want;
        const up = i % 2 === 0;
        const gy = up ? y - 26 : y + 26;
        el("line", { x1: gx, y1: y, x2: gx, y2: gy, class: "dgm-stem" }, g);
        el("circle", { cx: gx, cy: gy, r: 4.2, class: "dgm-guest" }, g);
        text(g, { x: gx, y: up ? gy - 9 : gy + 15, "text-anchor": "middle",
                  class: "dgm-sub" }, SHORT[name] || name);
      }
      text(g, { x: box.x + box.w / 2, y: box.y + box.h - 20,
                "text-anchor": "middle", class: "dgm-lab" },
           reduced ? "reduced graphene oxide" : "graphene oxide");
      text(g, { x: box.x + box.w / 2, y: box.y + box.h - 4,
                "text-anchor": "middle", class: "dgm-sub" },
           reduced ? "most of the oxygen gone, the sheet not fully mended"
                   : "oxygen on both faces and at the edges");
      return { reduced, groups: want };
    },
  };

  /* A thing built out of layers, seen in section. Thicknesses are drawn in
     proportion where they are given, so a 1 nm sheet on a 300 nm oxide looks
     like one. */
  P.device = {
    says: "What it is built out of, in section.",
    height: (w, p) => 56 + 30 * Math.min(6, ((p && p.layers) || []).length || 3),
    draw: (g, box, p) => {
      const rows = (Array.isArray(p.layers) ? p.layers : []).slice(0, 6)
        .map((r) => ({ name: String((r && r.name) || "layer").slice(0, 28),
                       nm: Number(r && r.nm) > 0 ? Number(r.nm) : null }));
      if (!rows.length) rows.push({ name: "graphene", nm: 0.335 });
      const x0 = box.x + 8, w = Math.min(box.w - 210, 340);
      const top = box.y + 22;
      const band = Math.min(30, (box.h - 44) / rows.length);

      /* Drawn in proportion only where every row gives a thickness, and on
         a log scale, because a 300 nm oxide under a 0.3 nm sheet on a linear
         scale is a drawing of the oxide with nothing on it. Said on the
         drawing, because a scale a reader cannot see is a scale that misleads
         them. */
      const all = rows.every((r) => r.nm);
      const lg = (v) => Math.log10(v * 1000 + 10);
      const tot = all ? rows.reduce((s, r) => s + lg(r.nm), 0) : 0;
      let y = top;
      rows.forEach((r, i) => {
        const hgt = all ? Math.max(10, ((box.h - 44) * lg(r.nm)) / tot) : band;
        el("rect", { x: x0, y, width: w, height: hgt - 3, rx: 2,
                     class: i === 0 ? "dgm-solid" : "dgm-matrix" }, g);
        /* The name and the thickness go on one line where the band is too
           thin to hold two. On a log scale a 0.335 nm sheet gets about ten
           pixels, and two stacked labels in ten pixels land on the labels of
           the layer underneath - which is how a drawing of three layers
           becomes a drawing of a collision. A leader line carries the eye
           from the band to its label, since on a thin band the two are no
           longer level by accident. */
        const ly = y + hgt / 2 + 1;
        if (hgt >= 30) {
          text(g, { x: x0 + w + 16, y: ly - 5, class: "dgm-lab" }, r.name);
          if (r.nm) text(g, { x: box.x + box.w - 4, y: ly - 5, "text-anchor": "end",
                              class: "dgm-sub" }, `${r.nm} nm`);
        } else {
          /* Two elements rather than a tspan inside one: a tspan reads back
             as part of its parent's text, so "graphene" and "0.335 nm" came
             out of the DOM as "graphene0.335 nm" - which a reader never sees
             and anything measuring the drawing does.

             The figure goes in a column of its own against the right edge
             rather than after the name. Measuring the name to place it is
             the obvious thing and it does not work: getComputedTextLength
             on a <text> whose <svg> is not in the document yet returns
             zero, so every figure landed on top of its own name. A fixed
             column needs no measurement, and lines the thicknesses up with
             each other into the bargain. */
          text(g, { x: x0 + w + 16, y: ly + 4, class: "dgm-lab" }, r.name);
          if (r.nm) {
            text(g, { x: box.x + box.w - 4, y: ly + 4, "text-anchor": "end",
                      class: "dgm-sub" }, `${r.nm} nm`);
          }
          el("line", { x1: x0 + w + 2, y1: ly, x2: x0 + w + 12, y2: ly,
                       class: "dgm-lead" }, g);
        }
        y += hgt;
      });
      if (all) {
        text(g, { x: x0, y: box.y + box.h - 4, class: "dgm-sub" },
             "thicknesses to a log scale, or the thin layers would not be visible");
      }
      return { rows: rows.length };
    },
  };

  /* A route, as steps. Not a picture of the material but of what is done to
     it, which is half of what anybody asks to be shown. */
  P.route = {
    says: "The steps, in order.",
    height: (w, p) => {
      const n = Math.min(5, ((p && p.steps) || []).length || 3);
      return w < 560 ? 40 + 62 * n : 128;
    },
    draw: (g, box, p) => {
      const steps = (Array.isArray(p.steps) ? p.steps : []).slice(0, 5)
        .map((s) => ({ name: String((s && s.name) || "step").slice(0, 26),
                       note: s && s.note ? String(s.note).slice(0, 38) : "" }));
      if (!steps.length) return { steps: 0 };
      const down = box.w < 560;
      const arrow = arrowId(g);

      if (down) {
        const h = 46, gap = 16;
        steps.forEach((s, i) => {
          const y = box.y + 8 + i * (h + gap);
          el("rect", { x: box.x + 8, y, width: box.w - 16, height: h, rx: 6,
                       class: "dgm-box" }, g);
          text(g, { x: box.x + 18, y: y + 20, class: "dgm-lab" }, s.name);
          if (s.note) text(g, { x: box.x + 18, y: y + 36, class: "dgm-sub" }, s.note);
          if (i < steps.length - 1) {
            el("line", { x1: box.x + box.w / 2, y1: y + h + 2,
                         x2: box.x + box.w / 2, y2: y + h + gap - 2,
                         class: "dgm-arrow", "marker-end": `url(#${arrow})` }, g);
          }
        });
      } else {
        const gap = 22;
        const w = (box.w - 16 - gap * (steps.length - 1)) / steps.length;
        steps.forEach((s, i) => {
          const x = box.x + 8 + i * (w + gap);
          el("rect", { x, y: box.y + 26, width: w, height: 62, rx: 6,
                       class: "dgm-box" }, g);
          text(g, { x: x + w / 2, y: box.y + 50, "text-anchor": "middle",
                    class: "dgm-lab" }, s.name);
          if (s.note) {
            text(g, { x: x + w / 2, y: box.y + 68, "text-anchor": "middle",
                      class: "dgm-sub" }, s.note);
          }
          if (i < steps.length - 1) {
            el("line", { x1: x + w + 4, y1: box.y + 57, x2: x + w + gap - 4,
                         y2: box.y + 57, class: "dgm-arrow",
                         "marker-end": `url(#${arrow})` }, g);
          }
        });
      }
      return { steps: steps.length };
    },
  };

  let seq = 0;
  function arrowId(g) {
    const id = `prm-arrow-${++seq}`;
    const defs = el("defs", {}, g);
    const m = el("marker", { id, viewBox: "0 0 8 8", refX: 7, refY: 4,
                             markerWidth: 6, markerHeight: 6,
                             orient: "auto-start-reverse" }, defs);
    el("path", { d: "M0 0 L8 4 L0 8 z", class: "dgm-head" }, m);
    return id;
  }

  /* ------------------------------------------------------------------ *
   * Reciprocal space, and the things measured rather than seen.         *
   *                                                                     *
   * Everything above is a picture of where the atoms are. What follows  *
   * is a picture of what they do, and it is drawn to the same standard: *
   * the bands come out of the tight-binding formula, the density of     *
   * states out of counting them, the Brillouin zone out of the lattice  *
   * vectors, the moire out of two lattices really superimposed. Nothing *
   * here is a curve drawn to look about right.                          *
   * ------------------------------------------------------------------ */

  /* The nearest-neighbour tight-binding energy, in units of the hopping t.
     Castro Neto et al., Rev. Mod. Phys. 81, 109 (2009), with `a` the
     carbon-carbon distance. The whole of graphene's electronic reputation
     is in this one line: at K the square root closes on zero, so the bands
     meet at a point instead of across a gap. */
  function tb(kx, ky, a) {
    const f = 2 * Math.cos(Math.sqrt(3) * ky * a)
            + 4 * Math.cos((Math.sqrt(3) / 2) * ky * a) * Math.cos(1.5 * kx * a);
    return Math.sqrt(Math.max(0, 3 + f));
  }
  const T_EV = 2.8;                       // eV, the hopping everyone quotes
  const V_F = "10⁶ m/s";             // the slope of the cone

  /* An inset to plot into, with room for the labels around it. */
  function panel(box, m) {
    return { x: box.x + m.l, y: box.y + m.t,
             w: Math.max(40, box.w - m.l - m.r),
             h: Math.max(40, box.h - m.t - m.b) };
  }
  function axes(g, pl, opts) {
    const o = opts || {};
    const d = el("g", { class: "dgm-axis" }, g);
    if (o.y !== false) el("line", { x1: pl.x, y1: pl.y, x2: pl.x, y2: pl.y + pl.h }, d);
    if (o.x !== false) el("line", { x1: pl.x, y1: pl.y + pl.h, x2: pl.x + pl.w, y2: pl.y + pl.h }, d);
    return d;
  }
  function poly(g, pts, cls, close) {
    return el(close ? "polygon" : "polyline", {
      points: pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" "),
      class: cls }, g);
  }

  P.bands = {
    says: "The electronic bands of graphene, from the tight-binding model: "
        + "they meet at a point, so there is no gap to open.",
    height: (w, p) => (String(p && p.view) === "cone" ? 250 : 232),
    draw: (g, box, p) => {
      const view = pick(p.view, ["path", "cone", "dos"], "path");
      const doping = pick(p.doping, ["none", "electron", "hole"], "none");
      const a = 1;                       // bond length; the units cancel
      const shift = doping === "electron" ? 0.42 : doping === "hole" ? -0.42 : 0;

      /* ---- the cone, which is the picture people mean ---- */
      if (view === "cone") {
        const cx = box.x + box.w / 2, cy = box.y + box.h / 2 - 4;
        const rx = Math.min(box.w * 0.26, 118), ry = rx * 0.3;
        const hh = Math.min(box.h * 0.3, 84);
        for (const s of [-1, 1]) {        // -1 above the page, +1 below
          const my = cy + s * hh;
          el("ellipse", { cx, cy: my, rx, ry, class: "dgm-cone" }, g);
          el("line", { x1: cx - rx, y1: my, x2: cx, y2: cy, class: "dgm-cone" }, g);
          el("line", { x1: cx + rx, y1: my, x2: cx, y2: cy, class: "dgm-cone" }, g);
        }
        /* The Fermi level: a plane through the cone, which is the whole of
           what doping does. At neutrality it passes through the point, and
           the material has carriers of neither kind and no gap either. */
        const fy = cy - (shift / 0.42) * (hh * 0.55);
        const frx = Math.max(2, rx * Math.abs(fy - cy) / hh);
        el("line", { x1: box.x + 10, y1: fy, x2: box.x + box.w - 92, y2: fy,
                     class: "dgm-guide" }, g);
        if (frx > 3) {
          el("ellipse", { cx, cy: fy, rx: frx, ry: frx * 0.3,
                          class: "dgm-fermi" }, g);
        }
        text(g, { x: box.x + box.w - 88, y: fy + 4, class: "dgm-dimlab" },
             doping === "none" ? "E_F" : `E_F (${doping}s)`);
        el("circle", { cx, cy, r: 3.2, class: "dgm-atom" }, g);
        el("line", { x1: cx + 5, y1: cy, x2: cx + 34, y2: cy + 26,
                     class: "dgm-lead" }, g);
        text(g, { x: cx + 38, y: cy + 30, class: "dgm-sub" }, "Dirac point");
        text(g, { x: box.x + 10, y: box.y + 16, class: "dgm-sub" },
             `E = ħ v_F |k|,  v_F ≈ ${V_F}`);
        if (!p._labelled) {
          text(g, { x: box.x + box.w / 2, y: box.y + box.h - 6,
                    "text-anchor": "middle", class: "dgm-lab" },
               doping === "none" ? "at charge neutrality"
                                 : `${doping}-doped`);
        }
        return { view, doping };
      }

      /* ---- the density of states, counted rather than sketched ---- */
      if (view === "dos") {
        const pl = panel(box, { l: 46, r: 16, t: 14, b: 34 });
        const N = 300, bins = 80, raw = new Array(bins).fill(0);
        /* Over one reciprocal cell, which covers the Brillouin zone exactly
           once. The van Hove peaks at +-t are not drawn in: they appear
           because that is where the counting piles up. */
        const b1 = { x: (2 * Math.PI) / 3, y: (2 * Math.PI) / 3 * Math.sqrt(3) };
        const b2 = { x: (2 * Math.PI) / 3, y: -(2 * Math.PI) / 3 * Math.sqrt(3) };
        for (let i = 0; i < N; i++) {
          for (let j = 0; j < N; j++) {
            const u = (i + 0.5) / N, v = (j + 0.5) / N;
            const e = tb(u * b1.x + v * b2.x, u * b1.y + v * b2.y, a);
            const k = Math.min(bins - 1, Math.floor((e / 3) * bins));
            raw[k] += 1;
          }
        }
        /* Counting is noisy and the noise looks like structure, which on a
           density of states is the one thing a reader must not be shown.
           Smoothed three bins wide, far finer than the features: the van
           Hove peak is still a peak and the linear part is still linear. */
        const hist = raw.map((_, k) =>
          (raw[Math.max(0, k - 1)] + raw[k] + raw[Math.min(bins - 1, k + 1)]) / 3);
        const top = Math.max(...hist);
        const ex = (e) => pl.y + pl.h / 2 - (e / 3) * (pl.h / 2);
        const dx = (v) => pl.x + (v / top) * pl.w * 0.92;
        const curve = [];
        for (let s = -1; s <= 1; s += 2) {
          for (let k = bins - 1; k >= 0; k--) {
            const e = ((k + 0.5) / bins) * 3 * s;
            curve.push({ x: dx(hist[k]), y: ex(e) });
          }
          if (s < 0) curve.reverse();
        }
        curve.sort((A, B) => A.y - B.y);
        poly(g, curve, "dgm-curve", false);
        axes(g, pl, { x: false });
        for (const [e, lab] of [[3, "3t"], [1, "t"], [0, "0"], [-1, "−t"],
                                [-3, "−3t"]]) {
          const y = ex(e);
          el("line", { x1: pl.x - 4, y1: y, x2: pl.x, y2: y, class: "dgm-axis" }, g);
          text(g, { x: pl.x - 7, y: y + 4, "text-anchor": "end",
                    class: "dgm-ticklab" }, lab);
        }
        el("line", { x1: pl.x, y1: ex(0), x2: pl.x + pl.w, y2: ex(0),
                     class: "dgm-guide" }, g);
        text(g, { x: pl.x + pl.w, y: ex(0) - 6, "text-anchor": "end",
                  class: "dgm-sub" }, "zero at the Dirac point");
        text(g, { x: pl.x + pl.w, y: ex(1) - 6, "text-anchor": "end",
                  class: "dgm-sub" }, "van Hove");
        text(g, { x: box.x + box.w / 2, y: box.y + box.h - 16,
                  "text-anchor": "middle", class: "dgm-ticklab" },
             "density of states");
        text(g, { x: box.x + box.w / 2, y: box.y + box.h - 2,
                  "text-anchor": "middle", class: "dgm-sub" },
             `energy in units of t ≈ ${T_EV} eV`);
        return { view, bins };
      }

      /* ---- the full dispersion along the usual path ---- */
      const pl = panel(box, { l: 42, r: 14, t: 16, b: 40 });
      const G = { x: 0, y: 0 };
      const M = { x: (2 * Math.PI) / (3 * a), y: 0 };
      const K = { x: (2 * Math.PI) / (3 * a), y: (2 * Math.PI) / (3 * Math.sqrt(3) * a) };
      const legs = [[G, M], [M, K], [K, G]];
      const lens = legs.map(([u, v]) => Math.hypot(v.x - u.x, v.y - u.y));
      const total = lens.reduce((s, n) => s + n, 0);
      const ey = (e) => pl.y + pl.h / 2 - (e / 3) * (pl.h / 2 - 6);
      const up = [], dn = [];
      let done = 0;
      legs.forEach(([u, v], li) => {
        const steps = 90;
        for (let i = 0; i <= steps; i++) {
          const f = i / steps;
          const e = tb(u.x + (v.x - u.x) * f, u.y + (v.y - u.y) * f, a);
          const x = pl.x + ((done + lens[li] * f) / total) * pl.w;
          up.push({ x, y: ey(e) });
          dn.push({ x, y: ey(-e) });
        }
        done += lens[li];
      });
      poly(g, up, "dgm-curve", false);
      poly(g, dn, "dgm-curve is-lower", false);
      axes(g, pl, { x: false });
      for (const [e, lab] of [[3, "3t"], [0, "0"], [-3, "−3t"]]) {
        const y = ey(e);
        el("line", { x1: pl.x - 4, y1: y, x2: pl.x, y2: y, class: "dgm-axis" }, g);
        text(g, { x: pl.x - 7, y: y + 4, "text-anchor": "end",
                  class: "dgm-ticklab" }, lab);
      }
      el("line", { x1: pl.x, y1: ey(0), x2: pl.x + pl.w, y2: ey(0),
                   class: "dgm-guide" }, g);
      let at = 0;
      [["Γ", 0], ["M", lens[0]], ["K", lens[0] + lens[1]], ["Γ", total]]
        .forEach(([lab, d]) => {
          const x = pl.x + (d / total) * pl.w;
          el("line", { x1: x, y1: pl.y, x2: x, y2: pl.y + pl.h,
                       class: "dgm-guide" }, g);
          text(g, { x, y: pl.y + pl.h + 15, "text-anchor": "middle",
                    class: "dgm-ticklab" }, lab);
          at += 1;
        });
      text(g, { x: pl.x + pl.w, y: ey(0) - 7, "text-anchor": "end",
                class: "dgm-sub" }, "bands meet at K — no gap");
      text(g, { x: box.x + box.w / 2, y: box.y + box.h - 4,
                "text-anchor": "middle", class: "dgm-sub" },
           `nearest-neighbour tight binding, t ≈ ${T_EV} eV`);
      return { view, points: up.length };
    },
  };

  /* The Brillouin zone, built the way a Brillouin zone is defined: the
     region of reciprocal space closer to one lattice point than to any
     other. Drawn by clipping, not by placing a hexagon where one looks
     right - and the thing that makes it worth drawing is that it comes out
     turned thirty degrees from the hexagons in real space. */
  P.zone = {
    says: "The Brillouin zone of graphene, with the corners where the bands "
        + "meet.",
    height: () => 248,
    draw: (g, box, p) => {
      const path = p.path !== false;
      const b = 1;
      const a1 = { x: Math.sqrt(3) * b, y: 0 };
      const a2 = { x: (Math.sqrt(3) * b) / 2, y: 1.5 * b };
      /* b_i from a_i by inverting the lattice matrix, so the two are the
         same lattice seen two ways rather than two drawings that have to be
         kept in step by hand. */
      const det = a1.x * a2.y - a1.y * a2.x;
      const TP = 2 * Math.PI;
      const b1 = { x: (TP * a2.y) / det, y: (-TP * a2.x) / det };
      const b2 = { x: (-TP * a1.y) / det, y: (TP * a1.x) / det };

      const Gs = [];
      for (let m = -2; m <= 2; m++) {
        for (let n = -2; n <= 2; n++) {
          if (!m && !n) continue;
          Gs.push({ x: m * b1.x + n * b2.x, y: m * b1.y + n * b2.y });
        }
      }
      const R = Math.max(...Gs.map((v) => Math.hypot(v.x, v.y)));
      let cell = [{ x: -R, y: -R }, { x: R, y: -R }, { x: R, y: R }, { x: -R, y: R }];
      for (const v of Gs) {              // keep what is nearer to the origin
        const len = Math.hypot(v.x, v.y);
        const nx = v.x / len, ny = v.y / len, half = len / 2;
        const inside = (q) => q.x * nx + q.y * ny <= half + 1e-9;
        const cut = (A, B) => {
          const dA = A.x * nx + A.y * ny - half, dB = B.x * nx + B.y * ny - half;
          const t = dA / (dA - dB);
          return { x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t };
        };
        const out = [];
        for (let i = 0; i < cell.length; i++) {
          const A = cell[i], B = cell[(i + 1) % cell.length];
          if (inside(A)) { out.push(A); if (!inside(B)) out.push(cut(A, B)); }
          else if (inside(B)) out.push(cut(A, B));
        }
        cell = out;
      }
      /* Duplicate corners from successive clips, dropped so the hexagon has
         six vertices and the K points can be counted off them. */
      const uniq = [];
      for (const q of cell) {
        if (!uniq.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < 1e-6)) uniq.push(q);
      }
      uniq.sort((A, B) => Math.atan2(A.y, A.x) - Math.atan2(B.y, B.x));

      const span = Math.max(...uniq.map((q) => Math.hypot(q.x, q.y)));
      const s = Math.min((box.w - 150) / (2 * span), (box.h - 74) / (2 * span));
      const cx = box.x + box.w / 2 - 28, cy = box.y + 22 + (box.h - 74) / 2;
      const to = (q) => ({ x: cx + q.x * s, y: cy + q.y * s });

      poly(g, uniq.map(to), "dgm-zone", true);

      const corners = uniq.map(to);
      corners.forEach((q, i) => {
        el("circle", { cx: q.x, cy: q.y, r: 3.4, class: "dgm-atom" }, g);
        const out = Math.hypot(q.x - cx, q.y - cy) || 1;
        text(g, { x: q.x + ((q.x - cx) / out) * 15,
                  y: q.y + ((q.y - cy) / out) * 15 + 4,
                  "text-anchor": "middle", class: "dgm-fig" },
             i % 2 ? "K′" : "K");
      });
      const mid = { x: (corners[0].x + corners[1].x) / 2,
                    y: (corners[0].y + corners[1].y) / 2 };
      el("circle", { cx: mid.x, cy: mid.y, r: 2.8, class: "dgm-kpt" }, g);
      const mo = Math.hypot(mid.x - cx, mid.y - cy) || 1;
      text(g, { x: mid.x + ((mid.x - cx) / mo) * 13,
                y: mid.y + ((mid.y - cy) / mo) * 13 + 4,
                "text-anchor": "middle", class: "dgm-sub" }, "M");
      el("circle", { cx, cy, r: 3, class: "dgm-atom" }, g);
      text(g, { x: cx - 13, y: cy + 4, "text-anchor": "end",
                class: "dgm-fig" }, "Γ");

      if (path) {
        poly(g, [{ x: cx, y: cy }, mid, corners[1], { x: cx, y: cy }],
             "dgm-kpath", false);
      }
      text(g, { x: box.x + box.w - 6, y: box.y + box.h - 20,
                "text-anchor": "end", class: "dgm-sub" },
           "turned 30° from the");
      text(g, { x: box.x + box.w - 6, y: box.y + box.h - 6,
                "text-anchor": "end", class: "dgm-sub" },
           "hexagons in real space");
      if (!p._labelled) {
        text(g, { x: box.x + 6, y: box.y + 14, class: "dgm-lab" },
             "reciprocal space");
      }
      return { corners: uniq.length, path };
    },
  };

  /* Two sheets, one turned. The pattern is not drawn: it is what two real
     lattices do when they are laid over each other, which is the only
     honest way to show a moire at all. */
  P.moire = {
    says: "Two sheets twisted against each other. The large pattern is the "
        + "beat between the two lattices, not a third lattice.",
    height: () => 250,
    draw: (g, box, p) => {
      const deg = num(p.twist_deg, 0.5, 30, 5);
      const rad = (deg * Math.PI) / 180;
      const lam = FACTS.lattice / (2 * Math.sin(rad / 2));   // nm, exactly
      const plot = { x: box.x, y: box.y + 6, w: box.w, h: box.h - 54 };

      /* Aim to show about one and a half beats, but never more lattice than
         can be drawn: at a degree or so the beat is thirteen nanometres and
         would be fifty thousand atoms. Where it does not fit, the drawing
         says so instead of quietly showing a different angle. */
      const MAX_CELLS = 26;
      const wantNm = Math.min(1.6 * lam, MAX_CELLS * FACTS.lattice);
      const fits = 1.1 * lam <= MAX_CELLS * FACTS.lattice;
      const pxPerNm = plot.w / wantNm;
      const bpx = FACTS.bond * pxPerNm;
      const cells = Math.ceil(plot.w / (Math.sqrt(3) * bpx)) + 3;
      const half = Math.hypot(plot.w, plot.h) / 2;

      const cx = plot.x + plot.w / 2, cy = plot.y + plot.h / 2;
      const clip = `moire${Math.random().toString(36).slice(2, 8)}`;
      const cp = el("clipPath", { id: clip }, g);
      el("rect", { x: plot.x, y: plot.y, width: plot.w, height: plot.h }, cp);
      const inner = el("g", { "clip-path": `url(#${clip})` }, g);

      for (const [turn, cls] of [[0, "dgm-moire a"], [rad, "dgm-moire b"]]) {
        const raw = sheetAtoms(bpx, cells,
          (q) => Math.abs(q.x) <= half && Math.abs(q.y) <= half);
        const bonds = bondsOf(raw, bpx);
        const co = Math.cos(turn), si = Math.sin(turn);
        const pts = raw.map((q) => ({ x: cx + q.x * co - q.y * si,
                                      y: cy + q.x * si + q.y * co }));
        const layer = el("g", { class: cls }, inner);
        for (const bd of bonds) {
          el("line", { x1: pts[bd.i].x, y1: pts[bd.i].y,
                       x2: pts[bd.j].x, y2: pts[bd.j].y,
                       class: "dgm-bond" }, layer);
        }
      }
      el("rect", { x: plot.x, y: plot.y, width: plot.w, height: plot.h,
                   class: "dgm-frame" }, g);

      const magic = deg >= 1.0 && deg <= 1.2;
      text(g, { x: box.x + 4, y: box.y + box.h - 24, class: "dgm-lab" },
           `twisted ${deg}°${magic ? " — the magic angle" : ""}`);
      text(g, { x: box.x + 4, y: box.y + box.h - 8, class: "dgm-sub" },
           fits ? `the pattern repeats every ${lam.toFixed(lam < 10 ? 2 : 1)} nm`
                : `repeats every ${lam.toFixed(1)} nm — wider than this view`);
      if (fits) {
        const x1 = cx - (lam * pxPerNm) / 2, x2 = cx + (lam * pxPerNm) / 2;
        dimH(g, x1, x2, plot.y + plot.h - 6,
             `${lam.toFixed(lam < 10 ? 2 : 1)} nm`);
      }
      return { deg, lam, fits };
    },
  };

  /* The Raman spectrum, which is how a sheet is actually told apart from a
     stack or from a mess. The peak positions are the material's; the
     heights carry the standard diagnostics and nothing finer, and the
     drawing says so rather than implying an intensity axis it does not
     have. */
  const RAMAN = {
    monolayer: { peaks: [["G", 1582, 16, 0.34], ["2D", 2690, 28, 1.0]],
                 reads: "sharp 2D, taller than G, no D — one clean layer" },
    bilayer: { peaks: [["G", 1582, 17, 0.62], ["2D", 2700, 58, 0.66]],
               reads: "2D broadened and about as tall as G — two layers" },
    graphite: { peaks: [["G", 1582, 18, 1.0], ["2D", 2722, 72, 0.44]],
                reads: "2D shorter than G — bulk graphite" },
    defective: { peaks: [["D", 1350, 36, 0.54], ["G", 1582, 21, 0.72],
                         ["2D", 2690, 46, 0.5]],
                 reads: "a D peak at all means broken symmetry — defects" },
  };
  P.raman = {
    says: "A Raman spectrum, which is how a layer count and a defect density "
        + "are actually read off a sample.",
    height: () => 240,
    draw: (g, box, p) => {
      const sample = pick(p.sample, Object.keys(RAMAN), "monolayer");
      const set = RAMAN[sample];
      const pl = panel(box, { l: 16, r: 14, t: 26, b: 62 });
      const LO = 1150, HI = 2950;
      const X = (cm) => pl.x + ((cm - LO) / (HI - LO)) * pl.w;
      const Y = (v) => pl.y + pl.h - v * (pl.h - 18);

      const pts = [];
      for (let i = 0; i <= 420; i++) {
        const cm = LO + ((HI - LO) * i) / 420;
        let v = 0;
        for (const [, c, w, h] of set.peaks) {
          v += h / (1 + ((cm - c) / (w / 2)) ** 2);   // Lorentzian lines
        }
        pts.push({ x: X(cm), y: Y(Math.min(1.08, v)) });
      }
      poly(g, pts, "dgm-curve", false);
      axes(g, pl, { y: false });
      for (const cm of [1500, 2000, 2500]) {
        el("line", { x1: X(cm), y1: pl.y + pl.h, x2: X(cm), y2: pl.y + pl.h + 4,
                     class: "dgm-axis" }, g);
        text(g, { x: X(cm), y: pl.y + pl.h + 16, "text-anchor": "middle",
                  class: "dgm-ticklab" }, String(cm));
      }
      for (const [name, c, , h] of set.peaks) {
        text(g, { x: X(c), y: Y(Math.min(1.08, h)) - 7, "text-anchor": "middle",
                  class: "dgm-fig", "data-peak": name }, name);
      }
      text(g, { x: pl.x + pl.w / 2, y: pl.y + pl.h + 31,
                "text-anchor": "middle", class: "dgm-ticklab" }, "Raman shift (cm⁻¹), 514 nm");
      text(g, { x: box.x + 4, y: box.y + 14, class: "dgm-lab" },
           p._labelled ? set.reads : `${sample}: ${set.reads}`);
      text(g, { x: pl.x + pl.w / 2, y: pl.y + pl.h + 46,
                "text-anchor": "middle", class: "dgm-sub" },
           "heights show the ratios that matter, not an intensity scale");
      return { sample, peaks: set.peaks.map((q) => q[0]) };
    },
  };

  /* Resistance against gate voltage: the measurement that says the carriers
     change sign rather than run out. The shape is the physics and the scale
     is the device, so the scale is left off rather than invented. */
  P.transfer = {
    says: "Resistance against gate voltage. The peak is charge neutrality, "
        + "and either side of it the carriers are of the opposite sign.",
    height: () => 226,
    draw: (g, box, p) => {
      const doping = pick(p.doping, ["none", "p", "n"], "none");
      const vd = doping === "p" ? 0.3 : doping === "n" ? -0.3 : 0;
      const pl = panel(box, { l: 36, r: 14, t: 24, b: 50 });
      const X = (v) => pl.x + ((v + 1) / 2) * pl.w;
      const Y = (r) => pl.y + pl.h - r * (pl.h - 16);

      const pts = [];
      for (let i = 0; i <= 300; i++) {
        const v = -1 + (2 * i) / 300;
        /* Conductivity rises linearly with carrier density away from
           neutrality and never reaches zero there - the minimum
           conductivity, which is the whole surprise of the measurement. */
        const sigma = Math.hypot(0.16, 2.4 * (v - vd));
        pts.push({ x: X(v), y: Y(1 / sigma / (1 / 0.16)) });
      }
      poly(g, pts, "dgm-curve", false);
      axes(g, pl, {});
      el("line", { x1: X(vd), y1: pl.y, x2: X(vd), y2: pl.y + pl.h,
                   class: "dgm-guide" }, g);
      text(g, { x: X(vd), y: pl.y - 6, "text-anchor": "middle",
                class: "dgm-fig" }, "Dirac point");
      text(g, { x: X(vd) - 14, y: pl.y + pl.h - 10, "text-anchor": "end",
                class: "dgm-sub" }, "holes");
      text(g, { x: X(vd) + 14, y: pl.y + pl.h - 10, class: "dgm-sub" },
           "electrons");
      text(g, { x: pl.x - 6, y: pl.y + 10, "text-anchor": "end",
                class: "dgm-ticklab" }, "R");
      text(g, { x: pl.x + pl.w, y: pl.y + pl.h + 16, "text-anchor": "end",
                class: "dgm-ticklab" }, "gate voltage");
      text(g, { x: box.x + 4, y: box.y + box.h - 20, class: "dgm-lab" },
           doping === "none" ? "undoped: neutral at zero gate"
             : `${doping}-doped: neutral ${doping === "p" ? "above" : "below"} zero gate`);
      text(g, { x: box.x + 4, y: box.y + box.h - 4, class: "dgm-sub" },
           "shape only — the scale is set by the device");
      return { doping, vd };
    },
  };

  /* ------------------------------------------------------------------ *
   * Composing.                                                          *
   *                                                                     *
   * A spec names one to three primitives and what to label each. Two go  *
   * side by side where there is room, which is what makes "before and    *
   * after" and "this against that" drawable at all.                      *
   * ------------------------------------------------------------------ */
  function compose(host, spec) {
    if (!host || !spec) return null;
    const parts = (Array.isArray(spec.parts) ? spec.parts : []).slice(0, 3);
    if (!parts.length) return null;
    /* One piece this cannot draw loses the whole drawing, which is the same
       rule the server applies before the spec ever gets here. Drawing the
       other half would put a picture on screen under an answer that
       describes two, and a reader cannot see what is missing. Both ends
       enforce it because a spec can reach this one without passing the
       other: a saved answer replayed after the catalogue has moved on. */
    if (!parts.every((p) => p && P[p.primitive])) return null;

    const avail = Math.round(host.getBoundingClientRect().width);
    const W = Math.max(260, avail || 640);
    const side = parts.length === 2 && W >= 620;
    const colW = side ? Math.floor((W - 24) / 2) : W;

    const boxes = [];
    let y = 0;
    for (const part of parts) {
      const plan = P[part.primitive];
      const labelled = !!part.label;
      const h = plan.height(colW, part.params || {}) + (labelled ? 22 : 0);
      boxes.push({ x: 0, y: side ? 0 : y, w: colW, h });
      if (!side) y += h + 16;
    }
    const H = side ? Math.max(...boxes.map((b) => b.h))
                   : Math.max(0, y - 16);

    host.textContent = "";
    const fig = document.createElement("figure");
    fig.className = "dgm";
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "dgm-svg",
                            role: "img",
                            "aria-label": spec.claim || parts
                              .map((p) => P[p.primitive].says).join(" ") });

    try {
      parts.forEach((part, i) => {
        const box = boxes[i];
        const g = el("g", {
          transform: `translate(${side ? i * (colW + 24) : 0} ${box.y})`,
          class: `dgm-part is-${part.primitive}`,
        }, svg);
        let inner = { x: 0, y: 0, w: box.w, h: box.h };
        if (part.label) {
          text(g, { x: box.w / 2, y: 14, "text-anchor": "middle",
                    class: "dgm-part-lab" }, String(part.label).slice(0, 60));
          inner = { x: 0, y: 22, w: box.w, h: box.h - 22 };
        }
        P[part.primitive].draw(g, inner,
          Object.assign({}, part.params || {}, { _labelled: !!part.label }));
      });
    } catch (e) {
      return null;                   // a drawing that threw is not shown
    }

    fig.appendChild(svg);
    const cap = String(spec.caption || "").slice(0, 400);
    if (cap) {
      const c = document.createElement("figcaption");
      c.className = "dgm-cap";
      c.textContent = cap;
      fig.appendChild(c);
    }
    host.appendChild(fig);
    return fig;
  }

  global.Primitives = { P, FACTS, compose, names: () => Object.keys(P),
                        sheetAtoms, bondsOf };
})(window);
