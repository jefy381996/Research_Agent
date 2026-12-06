/* The structures that only make sense in three dimensions, turned by hand.
 *
 * primitives.js draws the plane: a sheet from above, a ribbon, a Brillouin
 * zone. Four things a material scientist asks for are not in the plane and
 * cannot be faked there - how graphite stacks, what rolling a sheet into a
 * nanotube does, where lithium sits between the layers, and what a twist
 * angle actually looks like. Drawn flat they become a caption claiming a
 * structure rather than a structure.
 *
 * THE SAME BARGAIN AS THE FLAT ONES. The model does not draw. It names one
 * of the structures below and gives its parameters, and the coordinates are
 * computed from the lattice. Nothing here is modelled by eye, because a
 * picture has no citation gate: a nanotube with the wrong number of atoms
 * round its circumference renders exactly as confidently as a right one, in
 * front of the one audience that counts them.
 *
 * THE CONSTRUCTION. The lattice is the one primitives.js uses, lifted into
 * z so the flat drawings and these agree atom for atom:
 *
 *     a1 = (sqrt(3) b, 0, 0)         b = 0.142 nm, the C-C bond
 *     a2 = (sqrt(3) b / 2, 3b/2, 0)  60 degrees from a1, same length
 *     A  = i a1 + j a2               one sublattice
 *     B  = A + (0, b, 0)             the other, one bond along y
 *
 * Stacking adds z in steps of 0.335 nm and slides alternate sheets by one
 * bond, which is the Bernal shift rather than a drawing of one. A tube is
 * made by rolling that sheet: the chiral vector C = n a1 + m a2 becomes the
 * circumference, so the diameter is |C|/pi and the chiral angle is a
 * consequence of n and m, not a label.
 *
 * WHAT IS CHECKED. tests/solids.js measures the model rather than looking at
 * it, and to the last digit rather than to a tolerance: every bond in a flat
 * structure is 0.142 nm exactly, the interlayer spacing and the c repeat are
 * 0.335 and 0.670 nm exactly, the lattice vectors start on an atom of the
 * basis and are 0.246 and 0.670 nm long, the tube diameter is
 * a sqrt(n2+nm+m2)/pi and matches the published figure for (10,0), (5,5),
 * (6,6) and (9,3), the chiral angle is 0 degrees for (n,0) and 30 for (n,n),
 * and every interior atom of a tube has three neighbours, which is what says
 * the seam closed.
 *
 * The tube is the one place a tolerance would have hidden something. Rolled
 * into three dimensions its bonds measure SHORT - a bond that curves round
 * the rim is drawn as the chord under its arc, 0.1413 instead of 0.1420 nm
 * on the tightest tube here - and a half-percent tolerance would have passed
 * that without ever saying why. So the test undoes the roll and asserts
 * 0.142 nm there, where it must be exact, and separately asserts that the
 * shortest drawn bond is the chord 2R sin(b/2R) predicts. Both hold, which
 * says the shortening is the geometry of rolling and not a slipped atom.
 *
 * The projection is separate and exposed, so a test can measure in
 * nanometres and never in pixels.
 *
 * TURNING IT. Dragging yaws and pitches the view, the wheel and a pinch
 * zoom, and the geometry is recomputed each frame - there is no library and
 * no canvas, only the same SVG the flat drawings use, so the result stays
 * inspectable and themed like everything else.
 */
(function (global) {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";

  const SQ3 = Math.sqrt(3);

  /* Constants of the material. Stated as such wherever one is written down.
     `lattice` is derived rather than quoted: the literature rounds the bond
     to 0.142 nm and the repeat to 0.246 nm, and those two are not the same
     lattice - sqrt(3) * 0.142 is 0.24595. Quoting the rounded one put a
     figure on screen that was 0.02% away from the distance actually drawn,
     and the same 0.02% into every tube diameter computed from it. Small, but
     the whole claim of these drawings is that the number written down is the
     distance measured, so it is derived here and rounded only for display. */
  const BOND = 0.142;
  const FACTS = {
    bond: BOND,              // nm, carbon-carbon in the plane
    lattice: SQ3 * BOND,     // nm, |a1|; reads as 0.246
    interlayer: 0.335,       // nm, graphite, between sheets
    cRepeat: 2 * 0.335,      // nm, the AB cell is two layers tall
    gallery: 0.370,          // nm, spacing opened by intercalated lithium
  };
  /* Rounded for the eye, never for the geometry. */
  const nm = (v, dp) => Number(v).toFixed(dp == null ? 3 : dp);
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
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
  };
  const pick = (v, allowed, dflt) =>
    allowed.indexOf(String(v)) >= 0 ? String(v) : dflt;

  /* --- the lattice ------------------------------------------------------ */

  const A1 = { x: SQ3 * FACTS.bond, y: 0 };
  const A2 = { x: (SQ3 * FACTS.bond) / 2, y: (3 * FACTS.bond) / 2 };

  /* One sheet's atoms, as lattice indices i over a1 and j over a2. Both
     sublattices, so a bond is a real pair and not a line to the next cell. */
  function sheet(iFrom, iTo, jFrom, jTo, z, shift) {
    const dx = (shift && shift.x) || 0;
    const dy = (shift && shift.y) || 0;
    const out = [];
    for (let i = iFrom; i <= iTo; i++) {
      for (let j = jFrom; j <= jTo; j++) {
        const x = i * A1.x + j * A2.x + dx;
        const y = i * A1.y + j * A2.y + dy;
        out.push({ x, y, z, el: "C", sub: "A" });
        out.push({ x, y: y + FACTS.bond, z, el: "C", sub: "B" });
      }
    }
    return out;
  }

  /* Trim a sheet to a rectangle, so an edge is a cut through the lattice and
     a drawing is not quietly showing half-bonded atoms all round its rim. */
  const inside = (p, w, h) =>
    p.x >= -1e-9 && p.x <= w + 1e-9 && p.y >= -1e-9 && p.y <= h + 1e-9;

  /* Bonds by distance, which is the only honest way: if the construction is
     wrong the bonds come out wrong too, rather than being drawn where they
     were meant to go. `period` wraps the search round a tube's seam. */
  function bondsOf(atoms, period) {
    const near = FACTS.bond * 1.08;
    const out = [];
    for (let i = 0; i < atoms.length; i++) {
      for (let j = i + 1; j < atoms.length; j++) {
        if (dist(atoms[i], atoms[j], period) <= near) out.push([i, j]);
      }
    }
    return out;
  }
  function dist(p, q, period) {
    let dx = p.x - q.x;
    if (period) {
      // the seam: the shortest way round, not across the middle
      dx = dx - period * Math.round(dx / period);
    }
    const dy = p.y - q.y, dz = p.z - q.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  const centre = (atoms) => {
    const n = atoms.length || 1;
    let x = 0, y = 0, z = 0;
    for (const a of atoms) { x += a.x; y += a.y; z += a.z; }
    return { x: x / n, y: y / n, z: z / n };
  };
  function recentre(atoms) {
    const c = centre(atoms);
    for (const a of atoms) { a.x -= c.x; a.y -= c.y; a.z -= c.z; }
    return atoms;
  }
  const span = (atoms) => {
    let r = 0;
    for (const a of atoms) {
      r = Math.max(r, Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z));
    }
    return r || 1;
  };

  /* --- the structures --------------------------------------------------- */

  const SOLIDS = {};

  /* Graphite, and why "graphene" and "graphite" are not the same word. The
     Bernal slide is applied to the coordinates, so a drawing labelled AB has
     every other sheet moved by one bond and a reader can turn it edge-on and
     see the atoms line up. */
  SOLIDS.stack = {
    says: "Sheets stacked the way graphite stacks them.",
    named_by: ["stack", "graphite", "bernal", "bilayer", "trilayer",
               "few-layer", "interlayer", "aba", "abc"],
    params: {
      layers: { range: [1, 5], default: 3 },
      stacking: { enum: ["AB", "AA", "ABC"], default: "AB" },
      width: { range: [2, 5], default: 3 },
    },
    build(p) {
      const n = Math.round(num(p.layers, 1, 5, 3));
      const stacking = pick(p.stacking, ["AB", "AA", "ABC"], "AB");
      const cells = Math.round(num(p.width, 2, 5, 3));
      const w = cells * A1.x, h = cells * A1.x * 0.9;
      const atoms = [];
      for (let k = 0; k < n; k++) {
        /* AB moves alternate sheets one bond along y, which is the shift that
           puts a B atom of one sheet over an A atom of the next. ABC walks
           the same bond three ways before repeating. AA does not move. */
        const step = stacking === "AB" ? (k % 2 ? FACTS.bond : 0)
                   : stacking === "ABC" ? (k % 3) * FACTS.bond
                   : 0;
        const one = sheet(-1, cells + 1, -1, cells + 1,
                          k * FACTS.interlayer, { x: 0, y: step });
        for (const a of one) {
          if (inside({ x: a.x, y: a.y - step }, w, h)) {
            a.layer = k;
            atoms.push(a);
          }
        }
      }
      recentre(atoms);
      return {
        atoms, bonds: bondsOf(atoms),
        dims: n > 1 ? [{ kind: "z", nm: FACTS.interlayer,
                         label: `${nm(FACTS.interlayer)} nm` }] : [],
        label: n === 1 ? "one sheet - graphene"
             : n === 2 ? `two sheets, ${stacking} stacked`
             : `${n} sheets, ${stacking} stacked`,
        note: n === 1 ? "one atom thick"
            : n <= 4 ? "few-layer graphene" : "approaching graphite",
        facts: { layers: n, stacking, interlayer: FACTS.interlayer,
                 cRepeat: +(stacking === "AB" ? FACTS.cRepeat
                        : stacking === "ABC" ? 3 * FACTS.interlayer
                        : FACTS.interlayer).toFixed(6) },
      };
    },
  };

  /* A nanotube, rolled rather than drawn. (n,m) fixes the diameter and the
     chiral angle, and both are reported from the coordinates that came out,
     not from the formula that went in. */
  SOLIDS.tube = {
    says: "A sheet rolled into a nanotube, with the chirality it was given.",
    /* "tube" on its own is left out: a tube furnace is standard kit in
       every CVD paper here, and a question about one is not a question
       about a nanotube. */
    named_by: ["nanotube", "cnt", "swcnt", "carbon tube", "rolled sheet",
               "chirality", "chiral vector", "armchair tube", "zigzag tube"],
    params: {
      n: { range: [3, 12], default: 6 },
      m: { range: [0, 12], default: 6 },
      length: { range: [1, 3], default: 1.6 },
    },
    build(p) {
      const n = Math.round(num(p.n, 3, 12, 6));
      let m = Math.round(num(p.m, 0, 12, 6));
      if (m > n) m = n;                       // (n,m) is defined for m <= n
      const a = FACTS.lattice;
      const circumference = a * Math.sqrt(n * n + n * m + m * m);
      const radius = circumference / (2 * Math.PI);
      const length = num(p.length, 1, 3, 1.6);

      /* The chiral vector becomes the circumference; the axis is what is
         left of the plane. Every atom is placed by its coordinates along
         those two, so rolling is exact and not an approximation of it. */
      const C = { x: n * A1.x + m * A2.x, y: n * A1.y + m * A2.y };
      const cLen = Math.hypot(C.x, C.y);
      const cu = { x: C.x / cLen, y: C.y / cLen };
      const tu = { x: -cu.y, y: cu.x };

      const reach = Math.ceil((cLen + length) / (a * 0.8)) + 2;
      const flat = sheet(-reach, reach, -reach, reach, 0, null);
      const rolled = [];
      for (const q of flat) {
        const u = q.x * cu.x + q.y * cu.y;     // round the tube
        const v = q.x * tu.x + q.y * tu.y;     // along it
        if (u < -1e-9 || u >= cLen - 1e-9) continue;
        if (v < -length / 2 || v > length / 2) continue;
        rolled.push({ u, v, el: "C", sub: q.sub });
      }
      /* Bonds are found on the unrolled strip, wrapping at the seam, so the
         ring closes with real bonds instead of a gap where the cut was.
         Measured in three dimensions those bonds come out SHORT, because a
         bond that curves round the rim is drawn as the chord under its arc:
         on the tightest tube here it reads 0.1413 instead of 0.1420 nm, and
         2R sin(b/2R) accounts for the difference to the last digit. That is
         what rolling a sheet does, not a flaw in the placing, and undoing
         the roll returns every bond to 0.142 nm exactly. */
      const strip = rolled.map((q) => ({ x: q.u, y: q.v, z: 0 }));
      const bonds = bondsOf(strip, cLen);

      const atoms = rolled.map((q) => {
        const ang = (2 * Math.PI * q.u) / cLen;
        return { x: radius * Math.cos(ang), y: radius * Math.sin(ang),
                 z: q.v, el: "C", sub: q.sub, ring: q.v };
      });
      recentre(atoms);

      const kind = m === 0 ? "zigzag" : m === n ? "armchair" : "chiral";
      const angle = Math.atan2(SQ3 * m, 2 * n + m) * 180 / Math.PI;
      return {
        atoms, bonds,
        axis: "z",
        dims: [{ kind: "d", nm: 2 * radius,
                 label: `${(2 * radius).toFixed(3)} nm across` }],
        label: `(${n},${m}) nanotube - ${kind}`,
        note: `${(2 * radius).toFixed(3)} nm diameter, `
            + `${angle.toFixed(1)}° chiral angle`,
        facts: { n, m, kind, diameter: 2 * radius, radius,
                 chiralAngle: angle, circumference: cLen },
      };
    },
  };

  /* The unit cell, which is the answer to "what repeats". Two atoms and
     three vectors, and everything else in the material follows from them. */
  SOLIDS.cell = {
    says: "The hexagonal unit cell, its two lattice vectors and its basis.",
    /* "basis" is left out - it reads as "on the basis of" far more often
       than as the crystallographic basis - and so is "brillouin", because
       the zone is reciprocal space and this cell is not a picture of it. */
    named_by: ["unit cell", "lattice vector", "primitive cell", "lattice constant",
               "crystal structure", "space group", "two atoms per"],
    params: { stacked: { bool: true, default: true } },
    build(p) {
      const twoLayer = p.stacked !== false;
      const atoms = [
        { x: 0, y: 0, z: 0, el: "C", sub: "A", key: true },
        { x: 0, y: FACTS.bond, z: 0, el: "C", sub: "B", key: true },
      ];
      if (twoLayer) {
        atoms.push({ x: 0, y: FACTS.bond, z: FACTS.interlayer,
                     el: "C", sub: "A", key: true });
        atoms.push({ x: 0, y: 2 * FACTS.bond, z: FACTS.interlayer,
                     el: "C", sub: "B", key: true });
      }
      /* The cell is shown inside enough lattice to read it, but only the
         basis atoms are marked - the rest is context, drawn faint. */
      /* Enough lattice to see the cell sitting in a honeycomb, and no more:
         at four cells across, the sixty-odd context atoms were the picture
         and the cell was somewhere inside them. */
      const around = [];
      for (const q of sheet(-1, 1, -1, 1, 0, null)) around.push(q);
      if (twoLayer) {
        for (const q of sheet(-1, 1, -1, 1, FACTS.interlayer,
                              { x: 0, y: FACTS.bond })) around.push(q);
      }
      const all = atoms.concat(around.filter((q) =>
        !atoms.some((k) => dist(k, q) < 1e-6)));
      recentre(all);
      const o = all[0];
      return {
        atoms: all,
        bonds: bondsOf(all),
        vectors: [
          { from: o, to: { x: o.x + A1.x, y: o.y + A1.y, z: o.z }, name: "a₁" },
          { from: o, to: { x: o.x + A2.x, y: o.y + A2.y, z: o.z }, name: "a₂" },
        ].concat(twoLayer ? [{ from: o,
            to: { x: o.x, y: o.y, z: o.z + FACTS.cRepeat }, name: "c" }] : []),
        dims: [{ kind: "a", nm: FACTS.lattice,
                 label: `a = ${nm(FACTS.lattice)} nm` }],
        label: twoLayer ? "hexagonal cell, two sheets tall" : "the sheet's cell",
        note: twoLayer
          ? `a = ${nm(FACTS.lattice)} nm, c = ${nm(FACTS.cRepeat)} nm, two atoms per sheet`
          : `a = ${nm(FACTS.lattice)} nm, two atoms in the basis`,
        facts: { a: FACTS.lattice, c: twoLayer ? FACTS.cRepeat : null,
                 basis: twoLayer ? 4 : 2 },
      };
    },
  };

  /* A twist, which is a real rotation of one sheet about c. The moire the
     flat drawing shows is what this looks like from directly above. */
  SOLIDS.twist = {
    says: "Two sheets with one turned, which is where the moire comes from.",
    /* "rotated" is left out: a rotated stage, a rotated sample and
       rotated axes all read the same and none of them is a twisted
       bilayer. */
    named_by: ["twist", "magic angle", "moire", "moir\u00e9",
               "twisted bilayer", "superlattice"],
    params: { angle: { range: [0.5, 30], default: 1.1 },
              width: { range: [2, 6], default: 4 } },
    build(p) {
      const deg = num(p.angle, 0.5, 30, 1.1);
      const cells = Math.round(num(p.width, 2, 6, 4));
      const w = cells * A1.x, h = cells * A1.x * 0.9;
      const th = (deg * Math.PI) / 180;
      const atoms = [];
      for (const q of sheet(-1, cells + 1, -1, cells + 1, 0, null)) {
        if (inside(q, w, h)) { q.layer = 0; atoms.push(q); }
      }
      /* The second sheet is rotated about the centre of the first, so the
         pattern is a consequence of the angle rather than a texture. */
      const cx = w / 2, cy = h / 2;
      for (const q of sheet(-2, cells + 2, -2, cells + 2, FACTS.interlayer, null)) {
        const dx = q.x - cx, dy = q.y - cy;
        const x = cx + dx * Math.cos(th) - dy * Math.sin(th);
        const y = cy + dx * Math.sin(th) + dy * Math.cos(th);
        if (inside({ x, y }, w, h)) {
          atoms.push({ x, y, z: q.z, el: "C", sub: q.sub, layer: 1 });
        }
      }
      recentre(atoms);
      /* The moire repeat follows from the angle: L = a / (2 sin(theta/2)). */
      const moire = FACTS.lattice / (2 * Math.sin(th / 2));
      return {
        atoms,
        bonds: bondsOf(atoms.filter((a) => a.layer === 0))
          .concat(bondsOf(atoms.filter((a) => a.layer === 1))
            .map(([i, j]) => {
              const base = atoms.filter((a) => a.layer === 0).length;
              return [i + base, j + base];
            })),
        dims: [{ kind: "z", nm: FACTS.interlayer,
                 label: `${nm(FACTS.interlayer)} nm` }],
        label: `two sheets, turned ${deg}°`,
        note: `moiré repeat ${moire < 100 ? moire.toFixed(1) : ">100"} nm`
            + (Math.abs(deg - 1.1) < 0.05 ? " - the magic angle" : ""),
        facts: { angle: deg, moire, interlayer: FACTS.interlayer },
      };
    },
  };

  /* Intercalation, which is the thing a battery does. The gallery opens:
     drawn at the spacing lithium actually makes, not at graphite's. */
  SOLIDS.intercalate = {
    says: "Lithium between the sheets, and the gap it opens to get there.",
    /* "anode" and "stage" are left out. Most of the battery half of this
       library says one or the other, and a question about anode capacity is
       a question about a number, not a request for a picture. */
    named_by: ["intercalat", "lic6", "gallery", "lithium between",
               "guest species", "between the sheets", "between the layers"],
    params: { guest: { strings: 1, default: "Li" },
              layers: { range: [2, 4], default: 3 },
              width: { range: [2, 4], default: 3 } },
    build(p) {
      const guest = String(p.guest || "Li").slice(0, 3) || "Li";
      const n = Math.round(num(p.layers, 2, 4, 3));
      const cells = Math.round(num(p.width, 2, 4, 3));
      const w = cells * A1.x, h = cells * A1.x * 0.9;
      const gap = FACTS.gallery;
      const atoms = [];
      for (let k = 0; k < n; k++) {
        for (const q of sheet(-1, cells + 1, -1, cells + 1, k * gap, null)) {
          if (inside(q, w, h)) { q.layer = k; atoms.push(q); }
        }
      }
      /* LiC6. The claim that can be checked by looking is the lattice: the
         guests sit on their own net with a repeat of a * sqrt(3) = 0.426 nm,
         which is the sqrt(3) x sqrt(3) R30 superlattice lithium actually
         takes, one guest to every six carbons of the sheet beside it. They
         are placed on that net rather than sprinkled, because the spacing is
         the whole claim.
         What is NOT claimed is the count in the picture. This is a slab of
         three sheets with two galleries between them, so counting every atom
         on screen gives about one lithium to nine carbons, not the bulk one
         to six - the outer two sheets have a filled gallery on one side only.
         That is what a finite slab of LiC6 looks like, and the caption says
         the spacing rather than a ratio so that nobody is invited to count
         their way to a number the drawing was never making. */
      const gl = FACTS.lattice * SQ3;
      const guests = [];
      for (let k = 0; k + 1 < n; k++) {
        for (let i = 0; i * gl <= w; i++) {
          for (let j = 0; j * gl <= h; j++) {
            const x = i * gl + (j % 2 ? gl / 2 : 0);
            if (x > w) continue;
            guests.push({ x, y: j * gl, z: (k + 0.5) * gap,
                          el: guest, guest: true });
          }
        }
      }
      const all = atoms.concat(guests);
      recentre(all);
      return {
        atoms: all,
        bonds: bondsOf(atoms),
        dims: [{ kind: "z", nm: gap, label: `${nm(gap)} nm` }],
        label: `${guest} between ${n} sheets`,
        note: `the gallery opens from ${nm(FACTS.interlayer)} to ${nm(gap)} nm`,
        facts: { guest, layers: n, gallery: gap,
                 opened: +(gap - FACTS.interlayer).toFixed(3),
                 guests: guests.length },
      };
    },
  };

  const names = () => Object.keys(SOLIDS);
  function build(name, params) {
    const plan = SOLIDS[name];
    if (!plan) return null;
    const model = plan.build(params || {});
    model.solid = name;
    model.says = plan.says;
    return model;
  }

  /* --- the view --------------------------------------------------------- */

  /* Weak perspective, so depth reads without the geometry becoming a lie:
     a point's scale is f/(f - z) after rotation, which is a real projection
     and not a radius fudged by eye. Exposed because tests measure through
     it, and because a measurement in pixels proves nothing on its own. */
  function project(pt, view) {
    const { yaw, pitch, zoom, scale, cx, cy, depth } = view;
    const cy_ = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    // yaw about the vertical axis, then pitch about the horizontal one
    const x1 = pt.x * cy_ + pt.z * sy;
    const z1 = -pt.x * sy + pt.z * cy_;
    const y2 = pt.y * cp - z1 * sp;
    const z2 = pt.y * sp + z1 * cp;
    const k = depth / (depth - z2);
    return { x: cx + x1 * scale * zoom * k,
             y: cy - y2 * scale * zoom * k,
             z: z2, k };
  }

  /* Ball and stick only reads as one if the sticks show. A carbon drawn at
     0.040 nm against a 0.142 nm bond leaves 0.062 nm of gap, which at this
     scale and with the depth shading over it closes up into a single mass.
     About a quarter of the bond is the proportion that still reads as atoms
     joined by bonds rather than as a cloud. */
  const RADIUS = { C: 0.034, Li: 0.052, N: 0.033, O: 0.031, B: 0.034 };
  /* Context - the lattice drawn around a cell so the cell can be seen in
     it - is drawn smaller as well as fainter, or it competes with the thing
     it is there to place. */
  const CONTEXT = 0.72;

  function mount(host, spec) {
    if (!host) return null;
    const name = spec && spec.solid;
    const model = build(name, (spec && spec.params) || {});
    if (!model) return null;

    const avail = Math.round(host.getBoundingClientRect().width);
    const W = Math.max(260, avail || 640);
    /* Tall enough that the structure is not a small thing in a letterbox.
       A turning solid needs its height more than its width - it swings
       through the same diagonal either way - and 0.62 of a wide column was
       giving a 300 px ball in a 360 px strip with empty sides. */
    const H = Math.max(260, Math.min(430, Math.round(W * 0.68)));

    host.textContent = "";
    const fig = document.createElement("figure");
    fig.className = "dgm sol";

    const svg = el("svg", {
      viewBox: `0 0 ${W} ${H}`, class: "dgm-svg sol-svg",
      role: "img", tabindex: "0",
      "aria-label": `${model.label}. ${model.says} `
        + "Drag to turn it, or use the arrow keys.",
    });

    const r = span(model.atoms);
    const view = {
      yaw: 0.62, pitch: -0.42, zoom: 1,
      /* 0.42 of the shorter side leaves room for the structure to swing
         through its longest diagonal without clipping as it turns, which a
         box sized to the first orientation does not. */
      scale: (Math.min(W, H) * 0.46) / r,
      cx: W / 2, cy: H / 2 + 6, depth: r * 5.2,
    };

    const gBond = el("g", { class: "sol-bonds" }, svg);
    const gAtom = el("g", { class: "sol-atoms" }, svg);
    const gVec = el("g", { class: "sol-vectors" }, svg);

    const bondEls = model.bonds.map(() =>
      el("line", { class: "dgm-bond" }, gBond));
    /* Some structures mark the atoms that ARE the answer - the two in the
       basis, say - and draw the rest as context. Where none are marked,
       every atom is the answer and all are drawn alike. */
    const hasKey = model.atoms.some((a) => a.key);
    const atomEls = model.atoms.map((a) => el("circle", {
      class: "dgm-atom"
        + (a.guest ? " is-guest" : a.layer ? " is-upper" : "")
        + (hasKey && !a.key ? " is-context" : ""),
    }, gAtom));
    const vecEls = (model.vectors || []).map((v) => ({
      line: el("line", { class: "sol-vec" }, gVec),
      lab: text(gVec, { class: "dgm-dimlab" }, v.name),
    }));

    /* Painted back to front each frame. Depth sorting is what makes a
       rotation read as a solid rather than as a flat scatter that happens to
       move, and it has to be redone whenever the view changes. */
    function paint() {
      const pts = model.atoms.map((a) => project(a, view));
      const order = model.atoms.map((_, i) => i)
        .sort((i, j) => pts[i].z - pts[j].z);
      order.forEach((i, rank) => {
        const p = pts[i];
        const a = model.atoms[i];
        const rr = (RADIUS[a.el] || 0.034)
          * (hasKey && !a.key ? CONTEXT : 1)
          * view.scale * view.zoom * p.k;
        const n = atomEls[i];
        n.setAttribute("cx", p.x.toFixed(2));
        n.setAttribute("cy", p.y.toFixed(2));
        n.setAttribute("r", Math.max(1.2, rr).toFixed(2));
        /* Further away is fainter. One pass of the same ordering, so the
           cue and the overlap agree with each other. */
        n.setAttribute("opacity",
          (0.45 + 0.55 * (rank / Math.max(1, order.length - 1))).toFixed(3));
        gAtom.appendChild(n);
      });
      model.bonds.forEach(([i, j], k) => {
        const p = pts[i], q = pts[j];
        const n = bondEls[k];
        n.setAttribute("x1", p.x.toFixed(2)); n.setAttribute("y1", p.y.toFixed(2));
        n.setAttribute("x2", q.x.toFixed(2)); n.setAttribute("y2", q.y.toFixed(2));
        n.setAttribute("opacity",
          (0.30 + 0.60 * Math.min(1, Math.max(0, (p.z + q.z) / (4 * r) + 0.5)))
            .toFixed(3));
      });
      (model.vectors || []).forEach((v, k) => {
        const p = project(v.from, view), q = project(v.to, view);
        vecEls[k].line.setAttribute("x1", p.x.toFixed(2));
        vecEls[k].line.setAttribute("y1", p.y.toFixed(2));
        vecEls[k].line.setAttribute("x2", q.x.toFixed(2));
        vecEls[k].line.setAttribute("y2", q.y.toFixed(2));
        vecEls[k].lab.setAttribute("x", (q.x + 7).toFixed(2));
        vecEls[k].lab.setAttribute("y", (q.y + 4).toFixed(2));
      });
    }

    text(svg, { x: W / 2, y: H - 20, "text-anchor": "middle",
                class: "dgm-lab" }, model.label);
    text(svg, { x: W / 2, y: H - 5, "text-anchor": "middle",
                class: "dgm-sub" }, model.note);

    /* Dragging. Pointer events cover mouse, pen and one finger with the same
       code; a second finger pinches. The handler is on the svg and capture
       is taken, so a drag that leaves the figure keeps turning instead of
       stopping halfway and leaving the structure at an angle nobody chose. */
    let drag = null;
    const points = new Map();
    const PITCH_LIMIT = Math.PI / 2 - 0.05;

    svg.addEventListener("pointerdown", (e) => {
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (points.size === 1) {
        drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch };
        svg.setPointerCapture(e.pointerId);
        svg.classList.add("is-turning");
      }
      e.preventDefault();
    });
    svg.addEventListener("pointermove", (e) => {
      if (!points.has(e.pointerId)) return;
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (points.size >= 2) { pinch(); return; }
      if (!drag) return;
      /* A drag across the figure is about one turn: tying the rate to the
         width means the same gesture does the same thing on a phone and on
         a desktop, which a fixed radians-per-pixel does not. */
      view.yaw = drag.yaw + ((e.clientX - drag.x) / W) * Math.PI * 2;
      view.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT,
        drag.pitch + ((e.clientY - drag.y) / H) * Math.PI));
      paint();
    });
    const release = (e) => {
      points.delete(e.pointerId);
      if (!points.size) { drag = null; svg.classList.remove("is-turning"); }
      base = null;
    };
    svg.addEventListener("pointerup", release);
    svg.addEventListener("pointercancel", release);

    let base = null;
    function pinch() {
      const [a, b] = [...points.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (!base) { base = { d, zoom: view.zoom }; return; }
      view.zoom = Math.max(0.5, Math.min(3, base.zoom * (d / base.d)));
      paint();
    }
    svg.addEventListener("wheel", (e) => {
      e.preventDefault();
      view.zoom = Math.max(0.5, Math.min(3,
        view.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08)));
      paint();
    }, { passive: false });

    /* The same turning without a pointer. A structure that can only be read
       by dragging it cannot be read with a keyboard at all. */
    svg.addEventListener("keydown", (e) => {
      const step = Math.PI / 18;
      const map = { ArrowLeft: [-step, 0], ArrowRight: [step, 0],
                    ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (map[e.key]) {
        view.yaw += map[e.key][0];
        view.pitch = Math.max(-PITCH_LIMIT,
          Math.min(PITCH_LIMIT, view.pitch + map[e.key][1]));
        paint(); e.preventDefault();
      } else if (e.key === "+" || e.key === "=") {
        view.zoom = Math.min(3, view.zoom * 1.12); paint(); e.preventDefault();
      } else if (e.key === "-") {
        view.zoom = Math.max(0.5, view.zoom / 1.12); paint(); e.preventDefault();
      }
    });

    paint();
    fig.appendChild(svg);

    const cap = document.createElement("figcaption");
    cap.className = "dgm-cap";
    cap.textContent = `${model.says} Drag to turn it; scroll or pinch to zoom.`
      + ` Built from the lattice: bonds ${nm(FACTS.bond)} nm`
      + (model.facts.interlayer ? `, sheets ${nm(model.facts.interlayer)} nm apart` : "")
      + ".";
    fig.appendChild(cap);
    host.appendChild(fig);

    return {
      fig, svg, model,
      view,
      set(yaw, pitch, zoom) {
        if (yaw != null) view.yaw = yaw;
        if (pitch != null) view.pitch = pitch;
        if (zoom != null) view.zoom = zoom;
        paint();
      },
      paint,
    };
  }

  /* Which structure a question is asking to see turned. Named parts only -
     the same rule the flat drawings use, so a question that names nothing
     here gets no offer rather than a guess. */
  function wants(question) {
    const q = String(question || "").toLowerCase();
    let best = null;
    for (const name of names()) {
      for (const word of SOLIDS[name].named_by) {
        if (q.indexOf(word) >= 0 && (!best || word.length > best.len)) {
          best = { name, len: word.length };
        }
      }
    }
    return best && best.name;
  }

  /* The 3D structure that goes with a flat drawing, for the offer made under
     an answer that already drew one. A sheet seen from above has a stack
     behind it; a moire has a twist; a unit cell has a cell. */
  /* Only where the solid is the SAME object the flat drawing was about.
     Five tempting entries are deliberately absent, because each would put a
     different thing under the button than the one asked about: a membrane
     pore turned into a bare stack has no pore in it; a ribbon is its edges
     and a unit cell shows none of them; graphene oxide without its groups
     is not graphene oxide; a Brillouin zone is reciprocal space, so
     answering it with a real-space cell is not a second view of one object
     but a quiet swap of two; and the forms drawing is a comparison of
     counts, not a structure at all. A reader who clicks "see it in 3D" is
     owed the thing they were just reading about, so where that is not what
     we have, no button appears. */
  const FOR_FLAT = {
    lattice: "cell", sheet: "cell", layers: "stack", stack: "stack",
    moire: "twist", twist: "twist",
  };
  const forFlat = (flat) => FOR_FLAT[String(flat)] || null;

  /* Asked for in so many words. The offer under a flat drawing covers the
     ordinary case; this covers somebody who said what they wanted, so the
     answer opens with the solid instead of a button that leads to it.

     Both halves have to be there. "Show me the unit cell" names a
     structure but not a form, and the flat drawing is the better first
     answer to it - it is still, and lands without a frame of work - so the
     solid waits behind the offer under it. "Rotate it" names a form but no
     structure, so there is nothing to build.
     One exception, below: a structure that has no flat drawing at all. */
  const TURNING = [
    "3d", "3-d", "three dimension", "three-dimension",
    "rotat", "rotate", "turn it", "turn the", "spin",
    "in my hand", "by hand", "free hand", "freehand", "from every angle",
    "all sides", "all angles", "solid model", "ball and stick",
  ];
  /* Asking to be SHOWN something, in whatever words. Weaker than asking for
     three dimensions, and used only where there is no flat drawing to fall
     back on. */
  const SHOWING = [
    "show", "draw", "sketch", "illustrat", "picture", "image", "diagram",
    "visuali", "what does", "what do", "look like", "see the", "let me see",
  ];
  /* A structure nothing flat stands in for: the tube and the gallery.
     Rolled is what a nanotube IS, and sitting between two sheets is what an
     intercalated guest IS, so a drawing of either in the plane is a caption
     claiming a structure rather than a structure. Derived from the map
     above rather than listed a second time, so the two cannot drift
     apart - add a flat drawing for the tube one day and this stops
     claiming there is none. */
  const flatless = (name) =>
    Object.keys(SOLIDS).indexOf(name) >= 0
    && Object.values(FOR_FLAT).indexOf(name) < 0;

  function wantsTurned(question) {
    const q = String(question || "").toLowerCase();
    const named = wants(question);
    if (!named) return null;
    if (TURNING.some((w) => q.indexOf(w) >= 0)) return named;
    /* Asked to be shown a structure that has no flat form. The flat
       drawing would normally go first and the solid behind a button, but
       here there is no flat drawing: the choice is this or no picture at
       all for a question that plainly asked for one. */
    if (flatless(named) && SHOWING.some((w) => q.indexOf(w) >= 0)) return named;
    return null;
  }

  global.Solids = { FACTS, SOLIDS, build, mount, names, project, wants,
                    wantsTurned, forFlat, flatless, bondsOf, sheet, A1, A2 };
})(window);
