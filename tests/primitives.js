/* Is the drawing right, measured rather than looked at.
 *
 * This suite is the reason the model is allowed near a diagram at all.
 *
 * Every number this application states passes a citation gate. A picture has
 * no such gate: nothing in a browser notices that a hexagon has five sides,
 * that a bond sits at 100 degrees instead of 120, or that a ribbon labelled
 * armchair was cut zigzag. A wrong diagram renders exactly as confidently as
 * a right one, and the people this is being shown to spot it in a second.
 *
 * So the primitives are not drawn by eye and they are not checked by eye.
 * They are built from the lattice outward, and what is checked here are the
 * properties a wrong one breaks:
 *
 *   - every bond in a sheet the same length, to within half a percent
 *   - every interior atom bonded to exactly three neighbours
 *   - the angles between those bonds 120 degrees
 *   - a ribbon's edge the kind its label claims
 *   - the nanometre figure written on a drawing equal to the distance
 *     actually drawn, scaled
 *   - a pore with no carbon inside its rim
 *   - a spec naming a primitive that does not exist drawing nothing at all
 *
 * The last one matters as much as the rest: the promise is that a request
 * this cannot show is refused rather than improvised, and a composer that
 * quietly skips an unknown piece and draws the others has broken it.
 *
 * Run against a served instance:  node tests/primitives.js [url]
 */
const { chromium } = require("playwright");
const URL = process.argv[2] || "http://127.0.0.1:8099/";

let pass = 0, total = 0;
const fails = [];
function check(name, ok, detail) {
  total += 1;
  if (ok) { pass += 1; console.log(`  PASS  ${name}`); }
  else { fails.push(name); console.log(`  FAIL  ${name}${detail ? `  ${detail}` : ""}`); }
}

(async () => {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(URL, { waitUntil: "networkidle" });

  /* Draw into a host of a known width and read the geometry back out of the
     SVG, which is the only honest way to check a drawing: what is measured
     is what was painted, not what the code meant to paint. */
  const draw = (spec, width) => page.evaluate(([spec, width]) => {
    const host = document.createElement("div");
    host.style.width = `${width || 760}px`;
    document.body.appendChild(host);
    const fig = window.Primitives.compose(host, spec);
    if (!fig) { host.remove(); return null; }
    const svg = fig.querySelector("svg");
    const atoms = [...svg.querySelectorAll("circle.dgm-atom")].map((c) => ({
      x: +c.getAttribute("cx"), y: +c.getAttribute("cy"),
      sub: c.getAttribute("data-sub"),
      other: c.classList.contains("is-other"),
    }));
    const bonds = [...svg.querySelectorAll("line.dgm-bond")].map((l) => ({
      x1: +l.getAttribute("x1"), y1: +l.getAttribute("y1"),
      x2: +l.getAttribute("x2"), y2: +l.getAttribute("y2"),
    }));
    const labels = [...svg.querySelectorAll("text")].map((t) => t.textContent);
    const dims = [...svg.querySelectorAll(".dgm-dimlab")].map((t) => t.textContent);
    const holes = [...svg.querySelectorAll("circle.dgm-hole")].map((c) => ({
      x: +c.getAttribute("cx"), y: +c.getAttribute("cy"), r: +c.getAttribute("r"),
    }));
    const layers = [...svg.querySelectorAll("line.dgm-layer")].map((l) => ({
      x1: +l.getAttribute("x1"), y1: +l.getAttribute("y1"),
      x2: +l.getAttribute("x2"), y2: +l.getAttribute("y2"),
    }));
    const box = svg.getAttribute("viewBox");
    /* Everything the plots are made of, read back the same way the lattice
       is: out of the finished SVG, in its own coordinates. */
    const pt = (s) => s.trim().split(/\s+/).map((q) => {
      const [x, y] = q.split(",").map(Number); return { x, y };
    });
    const curves = [...svg.querySelectorAll("polyline,polygon")].map((c) => ({
      cls: c.getAttribute("class") || "", tag: c.tagName.toLowerCase(),
      pts: pt(c.getAttribute("points") || ""),
    }));
    const texts = [...svg.querySelectorAll("text")].map((c) => ({
      t: c.textContent, x: +c.getAttribute("x"), y: +c.getAttribute("y"),
      cls: c.getAttribute("class") || "",
    }));
    const rules = [...svg.querySelectorAll("line")].map((c) => ({
      x1: +c.getAttribute("x1"), y1: +c.getAttribute("y1"),
      x2: +c.getAttribute("x2"), y2: +c.getAttribute("y2"),
      cls: c.getAttribute("class") || "",
      layer: (c.closest("g.dgm-moire") || { className: {} })
        .getAttribute ? (c.closest("g.dgm-moire") || {}).getAttribute?.("class") || "" : "",
    }));
    const rings = [...svg.querySelectorAll("ellipse")].map((c) => ({
      cx: +c.getAttribute("cx"), cy: +c.getAttribute("cy"),
      rx: +c.getAttribute("rx"), cls: c.getAttribute("class") || "",
    }));
    host.remove();
    return { atoms, bonds, labels, dims, holes, layers, box,
             curves, texts, rules, rings,
             caption: (fig.querySelector("figcaption") || {}).textContent || "" };
  }, [spec, width]);

  const lengths = (bonds) =>
    bonds.map((b) => Math.hypot(b.x2 - b.x1, b.y2 - b.y1));

  /* ── a sheet is a sheet ──────────────────────────────────────────── */
  {
    const r = await draw({ parts: [{ primitive: "sheet", params: {} }] });
    check("a sheet draws", !!r && r.atoms.length > 40 && r.bonds.length > 40,
      r ? `${r.atoms.length} atoms, ${r.bonds.length} bonds` : "nothing");
    if (r) {
      const L = lengths(r.bonds);
      const lo = Math.min(...L), hi = Math.max(...L);
      check("every bond in it is the same length",
        (hi - lo) / hi < 0.005, `${lo.toFixed(3)} to ${hi.toFixed(3)}`);

      /* Three neighbours, and at 120 degrees to each other. An atom with
         four bonds or with two at 90 is not carbon in a honeycomb, and both
         are what a drawing built by eye produces. */
      const geom = await page.evaluate((bonds) => {
        const key = (x, y) => `${x.toFixed(2)},${y.toFixed(2)}`;
        const at = new Map();
        for (const b of bonds) {
          for (const [x, y, ox, oy] of [[b.x1, b.y1, b.x2, b.y2],
                                        [b.x2, b.y2, b.x1, b.y1]]) {
            const k = key(x, y);
            if (!at.has(k)) at.set(k, { x, y, to: [] });
            at.get(k).to.push({ x: ox, y: oy });
          }
        }
        const all = [...at.values()];
        const three = all.filter((a) => a.to.length === 3);
        let worst = 0;
        for (const a of three) {
          const angs = a.to.map((t) => Math.atan2(t.y - a.y, t.x - a.x) * 180 / Math.PI)
            .sort((p, q) => p - q);
          for (let i = 0; i < 3; i++) {
            const d = ((angs[(i + 1) % 3] - angs[i] + 360) % 360);
            worst = Math.max(worst, Math.abs(d - 120));
          }
        }
        const over = all.filter((a) => a.to.length > 3).length;
        return { total: all.length, three: three.length, over, worst };
      }, r.bonds);
      check("no atom has more than three bonds", geom.over === 0,
        `${geom.over} of ${geom.total}`);
      check("most of them have exactly three, which is what a sheet is",
        geom.three / geom.total > 0.55,
        `${geom.three} of ${geom.total}`);
      check("and those three sit at 120 degrees to each other",
        geom.worst < 0.6, `worst off by ${geom.worst.toFixed(2)} degrees`);

      /* The figure written on the drawing has to be the distance in the
         drawing. Both dimensions are read off and checked against each
         other through the one scale: 0.246 nm is 0.142 x sqrt(3), so if the
         two drawn lengths are not in that ratio one of the labels is a
         decoration. */
      check("it writes the bond length and the repeat on itself",
        r.dims.some((d) => /0\.142 nm/.test(d))
        && r.dims.some((d) => /0\.246 nm/.test(d)),
        JSON.stringify(r.dims));
      const drawnBond = lengths(r.bonds)[0];
      const repeat = await page.evaluate(() => {
        const host = document.createElement("div");
        host.style.width = "760px";
        document.body.appendChild(host);
        const fig = window.Primitives.compose(host,
          { parts: [{ primitive: "sheet", params: {} }] });
        const g = fig.querySelector("svg");
        const d = [...g.querySelectorAll(".dgm-dim")];
        // the horizontal one is the repeat
        const horiz = d.map((grp) => {
          const l = grp.querySelector("line");
          return { w: Math.abs(+l.getAttribute("x2") - +l.getAttribute("x1")),
                   h: Math.abs(+l.getAttribute("y2") - +l.getAttribute("y1")) };
        }).filter((o) => o.w > o.h)[0];
        host.remove();
        return horiz ? horiz.w : null;
      });
      check("and the two figures are drawn in the ratio they claim",
        repeat !== null
        && Math.abs(repeat / drawnBond - Math.sqrt(3)) / Math.sqrt(3) < 0.01,
        `drawn ratio ${(repeat / drawnBond).toFixed(4)}, should be ${Math.sqrt(3).toFixed(4)}`);
    }
  }

  /* ── a defect is on a lattice site, not between two ──────────────── */
  {
    const plain = await draw({ parts: [{ primitive: "sheet", params: {} }] });
    const gone = await draw({ parts: [{ primitive: "sheet",
                                        params: { defect: "vacancy" } }] });
    check("a vacancy removes exactly one atom",
      !!plain && !!gone && plain.atoms.length - gone.atoms.length === 1,
      `${plain && plain.atoms.length} then ${gone && gone.atoms.length}`);
    check("and the bonds that reached it go with it",
      !!plain && !!gone && plain.bonds.length - gone.bonds.length === 3,
      `${plain && plain.bonds.length} then ${gone && gone.bonds.length}`);
    check("and it says what is missing",
      !!gone && gone.labels.some((t) => /atom missing/i.test(t)),
      gone ? JSON.stringify(gone.labels.slice(0, 4)) : "");

    const sub = await draw({ parts: [{ primitive: "sheet",
                                       params: { defect: "substitution", dopant: "N" } }] });
    check("a substitution keeps the atom and marks it",
      !!sub && !!plain && sub.atoms.length === plain.atoms.length
      && sub.atoms.filter((a) => a.other).length === 1,
      sub ? `${sub.atoms.filter((a) => a.other).length} marked` : "");
    check("and names the element it was swapped for",
      !!sub && sub.labels.includes("N"), sub ? JSON.stringify(sub.labels.slice(0, 4)) : "");
    if (sub) {
      const L = lengths(sub.bonds);
      check("a doped sheet is still a sheet",
        (Math.max(...L) - Math.min(...L)) / Math.max(...L) < 0.005,
        `${Math.min(...L).toFixed(3)} to ${Math.max(...L).toFixed(3)}`);
    }
  }

  /* ── the edge is the one it is labelled ──────────────────────────── */
  {
    /* A zigzag edge alternates between two heights as it runs; an armchair
       edge runs in pairs at the same height. Measured along the topmost
       atoms rather than asserted by the code that drew them, because the
       whole claim of this file is that the label comes from the geometry. */
    const edgeOf = (atoms) => {
      const ys = atoms.map((a) => a.y);
      const top = Math.min(...ys);
      const near = atoms.filter((a) => a.y < top + 1).map((a) => a.x);
      const band = atoms.filter((a) => a.y < top + 12)
        .sort((p, q) => p.x - q.x);
      // distinct heights in the outermost band
      const levels = [...new Set(band.map((a) => Math.round(a.y)))].sort((p, q) => p - q);
      return { levels: levels.length, flat: near.length, band: band.length };
    };
    const zz = await draw({ parts: [{ primitive: "ribbon",
                                      params: { edge: "zigzag", width_atoms: 7 } }] });
    const ac = await draw({ parts: [{ primitive: "ribbon",
                                      params: { edge: "armchair", width_atoms: 7 } }] });
    check("both ribbons draw", !!zz && !!ac && zz.atoms.length > 20 && ac.atoms.length > 20,
      `${zz && zz.atoms.length} / ${ac && ac.atoms.length}`);
    if (zz && ac) {
      for (const [name, r] of [["zigzag", zz], ["armchair", ac]]) {
        const L = lengths(r.bonds);
        check(`every bond in the ${name} ribbon is the same length`,
          (Math.max(...L) - Math.min(...L)) / Math.max(...L) < 0.005,
          `${Math.min(...L).toFixed(3)} to ${Math.max(...L).toFixed(3)}`);
      }
      const z = edgeOf(zz.atoms), a = edgeOf(ac.atoms);
      /* The two edges differ in the one way that defines them: along a
         zigzag edge the outermost atoms sit at two alternating heights,
         along an armchair edge the outermost pair sits level. */
      check("the zigzag edge alternates between two heights",
        z.levels >= 2, JSON.stringify(z));
      check("and the armchair edge is not the same shape",
        a.levels !== z.levels || a.flat !== z.flat,
        `zigzag ${JSON.stringify(z)} armchair ${JSON.stringify(a)}`);
      check("each ribbon says which edge it is",
        zz.labels.some((t) => /zigzag/i.test(t))
        && ac.labels.some((t) => /armchair/i.test(t)),
        JSON.stringify([zz.labels[0], ac.labels[0]]));
      check("and no atom is left floating with no bond at all",
        zz.atoms.length > 0 && ac.atoms.length > 0
        && zz.bonds.length >= zz.atoms.length - 2
        && ac.bonds.length >= ac.atoms.length - 2,
        `zigzag ${zz.atoms.length}/${zz.bonds.length}, armchair ${ac.atoms.length}/${ac.bonds.length}`);
    }
  }

  /* ── stacking is drawn, not claimed ──────────────────────────────── */
  {
    const aa = await draw({ parts: [{ primitive: "stack",
                                      params: { layers: 4, stacking: "AA" } }] });
    const ab = await draw({ parts: [{ primitive: "stack",
                                      params: { layers: 4, stacking: "AB" } }] });
    check("a stack draws one line per sheet",
      !!aa && aa.layers.length === 4, aa ? `${aa.layers.length}` : "");
    if (aa && ab) {
      const lefts = (r) => r.layers.map((l) => Math.round(l.x1));
      check("AA stacking puts every sheet in line",
        new Set(lefts(aa)).size === 1, JSON.stringify(lefts(aa)));
      check("and AB really offsets every other one, rather than saying so",
        new Set(lefts(ab)).size === 2, JSON.stringify(lefts(ab)));
      check("the spacing between sheets is written on it",
        ab.dims.some((d) => /0\.335 nm/.test(d)), JSON.stringify(ab.dims));
    }
    const one = await draw({ parts: [{ primitive: "stack", params: { layers: 1 } }] });
    check("one sheet is called graphene",
      !!one && one.labels.some((t) => /^graphene$/i.test(t)),
      one ? JSON.stringify(one.labels) : "");
    const bulk = await draw({ parts: [{ primitive: "stack", params: { layers: 12 } }] });
    check("and twelve is not",
      !!bulk && bulk.labels.some((t) => /graphite, not graphene/i.test(t)),
      bulk ? JSON.stringify(bulk.labels) : "");
  }

  /* ── a pore is a hole in the carbon, not a circle drawn over it ──── */
  {
    const r = await draw({ parts: [{ primitive: "pore",
      params: { pore_nm: 0.9, passes: ["water"], blocked: ["Na+", "Cl-"] } }] });
    check("a pore draws", !!r && r.holes.length === 1 && r.atoms.length > 30,
      r ? `${r.atoms.length} atoms, ${r.holes.length} holes` : "nothing");
    if (r) {
      const h = r.holes[0];
      const inside = r.atoms.filter((a) => Math.hypot(a.x - h.x, a.y - h.y) < h.r - 1);
      check("and there is no carbon inside it", inside.length === 0,
        `${inside.length} atoms inside the rim`);
      check("its width is written on it",
        r.dims.some((d) => /0\.9 nm/.test(d)), JSON.stringify(r.dims));
      check("and it says what gets through and what does not",
        r.labels.some((t) => /through: water/i.test(t))
        && r.labels.some((t) => /held back: Na\+, Cl-/i.test(t)),
        JSON.stringify(r.labels.filter((t) => /through|held/.test(t))));
    }
  }

  /* ── oxide, and what reduction takes off ─────────────────────────── */
  {
    const go = await draw({ parts: [{ primitive: "oxide", params: {} }] });
    const rgo = await draw({ parts: [{ primitive: "oxide", params: { reduced: true } }] });
    check("graphene oxide draws its groups",
      !!go && go.labels.filter((t) => /^(OH|O|COOH|C=O)$/.test(t)).length >= 4,
      go ? `${go.labels.filter((t) => /^(OH|O|COOH|C=O)$/.test(t)).length}` : "");
    check("and reducing it leaves fewer of them",
      !!go && !!rgo
      && rgo.labels.filter((t) => /^(OH|O|COOH|C=O)$/.test(t)).length
         < go.labels.filter((t) => /^(OH|O|COOH|C=O)$/.test(t)).length,
      `${go && go.labels.filter((t) => /^(OH|O|COOH|C=O)$/.test(t)).length} then ${
        rgo && rgo.labels.filter((t) => /^(OH|O|COOH|C=O)$/.test(t)).length}`);
    check("the two are named differently",
      !!go && !!rgo && go.labels.some((t) => /^graphene oxide$/i.test(t))
      && rgo.labels.some((t) => /^reduced graphene oxide$/i.test(t)),
      JSON.stringify([go && go.labels.slice(-2), rgo && rgo.labels.slice(-2)]));
  }

  /* ── a device, and a route ───────────────────────────────────────── */
  {
    const d = await draw({ parts: [{ primitive: "device", params: { layers: [
      { name: "graphene", nm: 0.335 },
      { name: "silicon dioxide", nm: 300 },
      { name: "silicon", nm: 500000 }] } }] });
    check("a device section names every layer",
      !!d && ["graphene", "silicon dioxide", "silicon"]
        .every((n) => d.labels.includes(n)),
      d ? JSON.stringify(d.labels.slice(0, 6)) : "");
    check("and says the scale it drew them on, since it is not linear",
      !!d && d.labels.some((t) => /log scale/i.test(t)), "");

    const route = await draw({ parts: [{ primitive: "route", params: { steps: [
      { name: "methane", note: "carbon source" },
      { name: "copper at 1000 C", note: "the sheet grows" },
      { name: "transfer", note: "off the copper" }] } }] });
    check("a route draws its steps in order",
      !!route && ["methane", "copper at 1000 C", "transfer"]
        .every((n) => route.labels.includes(n)),
      route ? JSON.stringify(route.labels.slice(0, 6)) : "");
  }

  /* ── two pieces side by side, which is what "before and after" is ── */
  {
    const r = await draw({ caption: "Before and after.", parts: [
      { primitive: "oxide", params: {}, label: "as made" },
      { primitive: "oxide", params: { reduced: true }, label: "after reduction" },
    ] }, 900);
    check("two pieces can sit side by side",
      !!r && r.labels.includes("as made") && r.labels.includes("after reduction"),
      r ? JSON.stringify(r.labels.slice(0, 4)) : "nothing");
    check("and the caption is carried with them",
      !!r && /Before and after/.test(r.caption), r ? r.caption : "");
  }

  /* ── and the refusal, which is the point of the whole arrangement ── */
  {
    const bad = await draw({ parts: [{ primitive: "quantum_dot_lattice", params: {} }] });
    check("a primitive that does not exist draws nothing",
      bad === null, JSON.stringify(bad && bad.labels));
    /* The half that could be drawn is not drawn either. An answer that
       says "on the left a sheet, on the right a nanotube" over a picture of
       a sheet alone is worse than the same answer over no picture: the
       reader sees something that looks complete. */
    const mixed = await draw({ parts: [
      { primitive: "sheet", params: {} },
      { primitive: "not_a_thing", params: {} }] });
    check("and one unknown piece takes the known one with it",
      mixed === null, mixed ? `${mixed.atoms.length} atoms drawn anyway` : "");
    const empty = await draw({ parts: [] });
    check("a spec with nothing in it draws nothing", empty === null, "");
  }

  /* ── the bands, which are a formula and not a shape ───────────────
     A band structure is the easiest drawing in this whole set to fake and
     the hardest to catch: two swooping curves look like graphene to almost
     everyone. So what is checked is the physics the curves are supposed to
     carry - that they touch at K and nowhere else, and that the width at
     Gamma is three times the width at M, which is what the tight-binding
     model says and what a hand-drawn pair of curves never gets right. */
  {
    const r = await draw({ parts: [{ primitive: "bands",
                                     params: { view: "path" } }] }, 760);
    const up = r && r.curves.find((c) => c.cls === "dgm-curve");
    const dn = r && r.curves.find((c) => /is-lower/.test(c.cls));
    check("the dispersion draws two bands",
      !!up && !!dn && up.pts.length > 200, r ? r.curves.length : "nothing");
    if (up && dn) {
      // The tick labels say where Gamma, M and K are along the axis.
      const tickAt = (name, nth) => {
        const hits = r.texts.filter((q) => q.t === name
          && /ticklab/.test(q.cls));
        return hits.length ? hits[nth || 0].x : null;
      };
      const gap = (x) => {
        const near = (c) => c.pts.reduce((best, q) =>
          Math.abs(q.x - x) < Math.abs(best.x - x) ? q : best);
        return Math.abs(near(up).y - near(dn).y);
      };
      const atG = gap(tickAt("Γ", 0));
      const atM = gap(tickAt("M"));
      const atK = gap(tickAt("K"));
      check("the two bands meet at K and nowhere else",
        atK < atG * 0.02 && atM > atG * 0.2,
        `K ${atK.toFixed(1)}px, M ${atM.toFixed(1)}px, Γ ${atG.toFixed(1)}px`);
      /* 6t at Gamma against 2t at M: the ratio the model fixes, and the
         single number that says these came out of the formula. */
      check("and the bandwidth at Γ is three times the gap at M",
        Math.abs(atG / atM - 3) < 0.04, (atG / atM).toFixed(3));
      check("the second Γ closes the path",
        Math.abs(gap(tickAt("Γ", 1)) - atG) < 1.5, "");
    }

    /* The density of states is counted over the zone rather than drawn, so
       it has to come out with nothing at the Dirac point and a pile-up at
       the van Hove energy. Both fall out of the counting or neither does. */
    const d = await draw({ parts: [{ primitive: "bands",
                                     params: { view: "dos" } }] }, 760);
    const dc = d && d.curves.find((c) => /dgm-curve/.test(c.cls));
    if (dc) {
      const ys = dc.pts.map((q) => q.y);
      const mid = (Math.min(...ys) + Math.max(...ys)) / 2;
      const base = Math.min(...dc.pts.map((q) => q.x));
      const wide = Math.max(...dc.pts.map((q) => q.x)) - base;
      const atZero = dc.pts.reduce((b, q) =>
        Math.abs(q.y - mid) < Math.abs(b.y - mid) ? q : b);
      check("the density of states vanishes at the Dirac point",
        (atZero.x - base) < wide * 0.08,
        `${(((atZero.x - base) / wide) * 100).toFixed(1)}% of the way out`);
      /* The widest point should sit at +-t. Measured against the tick
         marks rather than their labels: a label carries a few pixels of
         baseline offset for vertical centring, which is enough to swamp the
         thing being checked and was quietly eating most of the tolerance
         here - the check passed by a third of a pixel. */
      const ticks = d.rules
        .filter((q) => /dgm-axis/.test(q.cls) && Math.abs(q.y1 - q.y2) < 0.01
                    && Math.abs(q.x2 - q.x1) < 6)
        .map((q) => q.y1).sort((a, b) => a - b);
      const peak = dc.pts.reduce((b, q) => (q.x > b.x ? q : b));
      // 3t, t, 0, -t, -3t down the axis, so the second and fourth are +-t.
      const vh = ticks.length === 5 ? [ticks[1], ticks[3]] : [];
      check("and piles up at the van Hove energy",
        vh.length === 2 && Math.min(...vh.map((y) => Math.abs(y - peak.y)))
          < Math.abs(vh[0] - vh[1]) * 0.015,
        `peak at y ${peak.y.toFixed(1)}, ±t at ${vh.map((y) => y.toFixed(1))}`);
    } else check("the density of states draws", false, "nothing");

    const cone = await draw({ parts: [{ primitive: "bands",
      params: { view: "cone", doping: "electron" } }] }, 760);
    check("the cone draws two cones meeting at a point",
      !!cone && cone.rings.filter((q) => /dgm-cone/.test(q.cls)).length === 2,
      cone ? `${cone.rings.length} rims` : "nothing");
    check("and a doped Fermi level is drawn off the point",
      !!cone && cone.rings.some((q) => /dgm-fermi/.test(q.cls)),
      cone ? cone.rings.map((q) => q.cls).join(",") : "");
    const flat = await draw({ parts: [{ primitive: "bands",
      params: { view: "cone", doping: "none" } }] }, 760);
    check("while an undoped one sits exactly on it",
      !!flat && !flat.rings.some((q) => /dgm-fermi/.test(q.cls)), "");
  }

  /* ── the Brillouin zone, which is a construction not a hexagon ─────
     Drawn by clipping reciprocal space against its own lattice, so the
     thing worth checking is that what came out is a regular hexagon in the
     right orientation. Thirty degrees off is the classic error, it looks
     entirely plausible, and it is wrong in a way a physicist spots before
     they have finished reading the caption. */
  {
    const r = await draw({ parts: [{ primitive: "zone", params: {} }] }, 760);
    const zone = r && r.curves.find((c) => /dgm-zone/.test(c.cls));
    check("the zone is a hexagon", !!zone && zone.pts.length === 6,
      zone ? `${zone.pts.length} corners` : "nothing");
    if (zone && zone.pts.length === 6) {
      const cx = zone.pts.reduce((s, q) => s + q.x, 0) / 6;
      const cy = zone.pts.reduce((s, q) => s + q.y, 0) / 6;
      const rad = zone.pts.map((q) => Math.hypot(q.x - cx, q.y - cy));
      check("a regular one",
        (Math.max(...rad) - Math.min(...rad)) / Math.max(...rad) < 0.01,
        `${Math.min(...rad).toFixed(1)} to ${Math.max(...rad).toFixed(1)}`);
      /* The lattice is built with its basis bond vertical, which puts the
         real-space hexagons point-up: their corners sit at 30 degrees off
         the horizontal. The zone's corners must therefore sit on it. */
      const ang = zone.pts
        .map((q) => ((Math.atan2(q.y - cy, q.x - cx) * 180) / Math.PI + 360) % 60);
      const off = Math.max(...ang.map((a) => Math.min(a, 60 - a)));
      check("turned 30° from the hexagons in real space, as it claims",
        off < 1.5, `corners ${off.toFixed(2)}° off`);
      const names = r.texts.map((q) => q.t);
      check("with K and K' alternating round it, and Γ and M named",
        names.filter((t) => t === "K").length === 3
        && names.filter((t) => t === "K′").length === 3
        && names.includes("Γ") && names.includes("M"),
        JSON.stringify(names.slice(0, 10)));
    }
  }

  /* ── the moire, which has to be a real superposition ───────────────
     The whole content of a twisted-bilayer picture is that the big pattern
     is not drawn: it is what two lattices do. So the two layers must really
     differ by the stated angle, and the period written on the drawing must
     be the period in the drawing - a1 over two sine half-theta, measured in
     pixels against the bonds beside it. */
  {
    const turn = 9;
    const r = await draw({ parts: [{ primitive: "moire",
      params: { twist_deg: turn } }] }, 760);
    const layer = (which) => (r ? r.rules.filter((q) =>
      /dgm-bond/.test(q.cls) && new RegExp(`dgm-moire ${which}`).test(q.layer))
      : []);
    const A = layer("a"), B = layer("b");
    check("a moire draws both lattices", A.length > 100 && B.length > 100,
      `${A.length} and ${B.length} bonds`);
    if (A.length && B.length) {
      const tilt = (set) => {
        const a = set.map((q) => {
          const d = ((Math.atan2(q.y2 - q.y1, q.x2 - q.x1) * 180) / Math.PI + 180) % 60;
          return d;
        }).sort((u, v) => u - v);
        return a[Math.floor(a.length / 2)];
      };
      check(`and the second really is turned ${turn}°`,
        Math.abs(((tilt(B) - tilt(A) + 60) % 60) - turn) < 0.5,
        `${((tilt(B) - tilt(A) + 60) % 60).toFixed(2)}°`);
      const len = (q) => Math.hypot(q.x2 - q.x1, q.y2 - q.y1);
      const bondPx = A.map(len).sort((u, v) => u - v)[Math.floor(A.length / 2)];
      const pxPerNm = bondPx / 0.142;
      const want = 0.246 / (2 * Math.sin((turn * Math.PI) / 360));
      const dim = r.rules.filter((q) => Math.abs(q.y1 - q.y2) < 0.01
        && Math.abs(q.x2 - q.x1) > 20 && !/bond|guide|axis/.test(q.cls));
      const drawn = dim.length ? Math.max(...dim.map((q) => Math.abs(q.x2 - q.x1))) : 0;
      check("and the period written on it is the period drawn on it",
        Math.abs(drawn / pxPerNm - want) / want < 0.02,
        `drew ${(drawn / pxPerNm).toFixed(3)} nm, formula gives ${want.toFixed(3)}`);
      check("and the figure it writes is that same number",
        r.labels.some((t) => t.includes(want.toFixed(2))),
        JSON.stringify(r.labels.slice(0, 4)));
    }
    /* At the magic angle the beat is thirteen nanometres across. Showing a
       bigger angle instead, unannounced, is the one dishonest thing this
       drawing could do, so it says the period is wider than the view. */
    const magic = await draw({ parts: [{ primitive: "moire",
      params: { twist_deg: 1.1 } }] }, 760);
    check("at the magic angle it says the pattern is wider than the view",
      !!magic && magic.labels.some((t) => /wider than this view/.test(t))
      && magic.labels.some((t) => /magic angle/.test(t)),
      magic ? JSON.stringify(magic.labels.slice(0, 3)) : "nothing");
  }

  /* ── the Raman spectrum, where the positions are the facts ─────────
     D, G and 2D sit where they sit. Read back through the drawing's own
     axis ticks, because a peak labelled G at the wrong wavenumber is a
     drawing that would mislead the one kind of reader who looks closely. */
  {
    const r = await draw({ parts: [{ primitive: "raman",
      params: { sample: "defective" } }] }, 760);
    const tick = (n) => r.texts.find((q) => q.t === String(n)
      && /ticklab/.test(q.cls));
    const t1 = r && tick(1500), t2 = r && tick(2500);
    check("a spectrum draws its axis", !!t1 && !!t2, "");
    if (t1 && t2) {
      const cm = (x) => 1500 + ((x - t1.x) / (t2.x - t1.x)) * 1000;
      const peak = (name) => r.texts.find((q) => q.t === name && /dgm-fig/.test(q.cls));
      for (const [name, want, tol] of [["D", 1350, 25], ["G", 1582, 25],
                                       ["2D", 2690, 40]]) {
        const q = peak(name);
        check(`the ${name} peak is drawn at ${want} cm⁻¹`,
          !!q && Math.abs(cm(q.x) - want) < tol,
          q ? `${cm(q.x).toFixed(0)}` : "missing");
      }
    }
    const mono = await draw({ parts: [{ primitive: "raman",
      params: { sample: "monolayer" } }] }, 760);
    const gph = await draw({ parts: [{ primitive: "raman",
      params: { sample: "graphite" } }] }, 760);
    const named = (res, n) => res.texts.find((q) => q.t === n && /dgm-fig/.test(q.cls));
    check("a clean monolayer has no D peak at all",
      !!mono && !named(mono, "D"), "");
    /* The diagnostic itself: 2D over G above one is a layer, below one is
       a stack. If the drawing does not carry that, it is decoration. */
    check("and its 2D peak stands above its G, while graphite's does not",
      !!mono && !!gph
      && named(mono, "2D").y < named(mono, "G").y
      && named(gph, "2D").y > named(gph, "G").y,
      mono && gph ? `mono ${named(mono, "2D").y.toFixed(0)}/${named(mono, "G").y.toFixed(0)}`
        + ` graphite ${named(gph, "2D").y.toFixed(0)}/${named(gph, "G").y.toFixed(0)}` : "");
  }

  /* ── the transfer curve, whose shape is the whole claim ────────────── */
  {
    const r = await draw({ parts: [{ primitive: "transfer", params: {} }] }, 760);
    const c = r && r.curves.find((q) => /dgm-curve/.test(q.cls));
    check("a transfer curve draws", !!c && c.pts.length > 100, "");
    if (c) {
      const top = c.pts.reduce((b, q) => (q.y < b.y ? q : b));
      const mid = (Math.min(...c.pts.map((q) => q.x))
                 + Math.max(...c.pts.map((q) => q.x))) / 2;
      check("peaking at the neutrality point, which is marked",
        Math.abs(top.x - mid) < 4
        && r.texts.some((q) => q.t === "Dirac point" && Math.abs(q.x - top.x) < 4),
        `peak at ${top.x.toFixed(1)}, middle ${mid.toFixed(1)}`);
      check("and falling away on both sides, which is the ambipolar claim",
        c.pts[0].y > top.y + 10 && c.pts[c.pts.length - 1].y > top.y + 10,
        "");
      check("named holes on one side and electrons on the other",
        r.labels.includes("holes") && r.labels.includes("electrons"), "");
    }
    const pd = await draw({ parts: [{ primitive: "transfer",
      params: { doping: "p" } }] }, 760);
    const nd = await draw({ parts: [{ primitive: "transfer",
      params: { doping: "n" } }] }, 760);
    const apex = (res) => res.curves.find((q) => /dgm-curve/.test(q.cls))
      .pts.reduce((b, q) => (q.y < b.y ? q : b)).x;
    check("p doping moves the neutrality point one way and n the other",
      !!pd && !!nd && apex(pd) > apex(nd), "");
  }

  /* ── and the unit cell, which is what a honeycomb picture hides ───── */
  {
    const r = await draw({ parts: [{ primitive: "sheet",
      params: { cell: true } }] }, 760);
    check("a sheet can show its unit cell and basis",
      !!r && r.labels.includes("A") && r.labels.includes("B")
      && r.labels.some((t) => /a₁/.test(t)) && r.labels.some((t) => /a₂/.test(t)),
      r ? JSON.stringify(r.labels.slice(0, 8)) : "nothing");
    check("and writes the repeat once rather than twice",
      !!r && r.labels.filter((t) => /0\.246/.test(t)).length === 1,
      r ? JSON.stringify(r.labels.filter((t) => /0\.246/.test(t))) : "");
    if (r) {
      /* The rhombus is the lattice vectors, so its sides must be the
         lattice constant - measured in the same drawing as the bonds. */
      const cell = r.curves.find((q) => /dgm-cellfill/.test(q.cls));
      const L = lengths(r.bonds);
      const bondPx = L.sort((a, c2) => a - c2)[Math.floor(L.length / 2)];
      const side = cell && Math.hypot(cell.pts[1].x - cell.pts[0].x,
                                      cell.pts[1].y - cell.pts[0].y);
      check("and the cell it shades is one lattice vector across",
        !!cell && Math.abs(side / bondPx - Math.sqrt(3)) < 0.02,
        cell ? (side / bondPx).toFixed(4) : "no cell");
    }
  }

  /* ── nothing written on a drawing falls off the edge of it ────────
     The lattice is meant to run out of the frame: a sheet that stops
     neatly at both sides reads as a flake, not as a sheet. Text is not.
     A label half outside the viewBox is simply cut off, and the one that
     was cut off read "0." beside a stack of four sheets - a number the
     reader completes themselves, wrongly. Measured at three widths
     because the apparatus and the drawing compete for room, and it is the
     narrow column that loses. */
  {
    const over = (spec, width) => page.evaluate(([spec, width]) => {
      const host = document.createElement("div");
      host.style.width = `${width}px`;
      document.body.appendChild(host);
      const fig = window.Primitives.compose(host, spec);
      if (!fig) { host.remove(); return null; }
      const svg = fig.querySelector("svg");
      const [, , W, H] = svg.getAttribute("viewBox").split(/\s+/).map(Number);
      let worst = 0, culprit = "";
      for (const el of svg.querySelectorAll("text")) {
        // In the part's own coordinates, which is where the viewBox is.
        const b = el.getBBox();
        const g = el.closest("g.dgm-part");
        const m = g ? (g.getAttribute("transform") || "")
          .match(/translate\(([-\d.]+) ([-\d.]+)\)/) : null;
        const dx = m ? +m[1] : 0, dy = m ? +m[2] : 0;
        const out = Math.max(-(b.x + dx), (b.x + dx + b.width) - W,
                             -(b.y + dy), (b.y + dy + b.height) - H);
        if (out > worst) { worst = out; culprit = el.textContent; }
      }
      host.remove();
      return { worst: Math.round(worst), culprit };
    }, [spec, width]);

    const widths = [360, 640, 900];
    const cases = {
      sheet: { defect: "substitution", dopant: "N" },
      ribbon: { edge: "armchair", width_atoms: 9 },
      stack: { layers: 4, between: "Li+" },
      pore: { pore_nm: 0.9, passes: ["water"], blocked: ["Na+", "Cl-"] },
      oxide: { groups: ["hydroxyl", "epoxide", "carboxyl"] },
      device: { layers: [{ name: "graphene", nm: 0.335 },
                         { name: "hBN", nm: 20 },
                         { name: "SiO2", nm: 90 }] },
      route: { steps: [{ name: "methane", note: "carbon source" },
                       { name: "copper at 1000 C", note: "catalyst" },
                       { name: "transfer", note: "onto the target" }] },
      bands: { view: "path" },
      zone: { path: true },
      moire: { twist_deg: 7 },
      raman: { sample: "defective" },
      transfer: { doping: "p" },
    };
    const names = await page.evaluate(() => window.Primitives.names());
    check("every primitive has a case here",
      names.every((n) => n in cases),
      names.filter((n) => !(n in cases)).join(", "));
    for (const [name, params] of Object.entries(cases)) {
      let worst = 0, where = "";
      for (const w of widths) {
        // Alone, and beside another piece, which halves the room it gets.
        for (const spec of [
          { parts: [{ primitive: name, params, label: "a label of some length" }] },
          { parts: [{ primitive: name, params },
                    { primitive: "oxide", params: {} }] },
        ]) {
          const r = await over(spec, w);
          if (r && r.worst > worst) { worst = r.worst; where = `${w}px "${r.culprit}"`; }
        }
      }
      check(`nothing written on a ${name} falls outside it`, worst <= 1,
        `${worst}px out at ${where}`);
    }
  }

  /* ── and the whole way through: spec on the wire, drawing on screen ──
     Everything above tests the drawing code directly. This tests the join:
     the agent puts a spec on its answer event, the page makes a hole per
     spec, and the hole is filled after the markup lands - because a host
     that is not in the document yet has no width to draw into, and a
     drawing with no width is a drawing nobody sees. */
  {
    const seen = await page.evaluate(async () => {
      const was = { available: AGENT.available, replay: AGENT.replay,
                    saved: AGENT.saved };
      const realFetch = window.fetch;
      const reply = (diagrams) => JSON.stringify({ type: "start" }) + "\n"
        + JSON.stringify({ type: "answer",
            text: "Here is what that looks like.",
            verification: { clean: true, checked: false },
            diagrams, rounds: 1, seconds: 1 }) + "\n";
      let next = [];
      AGENT.available = true; AGENT.replay = false; AGENT.saved = [];
      window.fetch = function (u, ...rest) {
        const url = String(u);
        if (url.includes("api/agent") && !url.includes("status")) {
          return Promise.resolve(new Response(reply(next)));
        }
        return realFetch.call(this, u, ...rest);
      };
      const run = async (diagrams) => {
        next = diagrams;
        document.getElementById("thread").innerHTML = "";
        await ask("draw me the lattice");
        for (let i = 0; i < 80; i++) {
          if (document.querySelector(".out .prose")) break;
          await new Promise((r) => setTimeout(r, 50));
        }
        const o = [...document.querySelectorAll(".out")].pop();
        // Scoped to the slots: an agent answer already carries a drawing
        // of its own, and counting every figure in the turn would pass
        // whether or not the spec ever arrived.
        return {
          figures: o ? o.querySelectorAll(".dgmhole > figure.dgm").length : 0,
          atoms: o ? o.querySelectorAll(".dgmhole circle.dgm-atom").length : 0,
          holes: o ? o.querySelectorAll(".dgmhole").length : 0,
          prose: !!(o && o.querySelector(".prose")),
        };
      };
      try {
        return {
          drew: await run([{ parts: [{ primitive: "sheet", params: {} }] }]),
          two: await run([{ parts: [{ primitive: "sheet", params: {} }] },
                          { parts: [{ primitive: "stack", params: {} }] }]),
          bad: await run([{ parts: [{ primitive: "not_a_thing" }] }]),
        };
      } finally { window.fetch = realFetch; Object.assign(AGENT, was); }
    });

    check("a spec on the answer event draws on screen",
      seen.drew.figures === 1 && seen.drew.atoms > 40,
      JSON.stringify(seen.drew));
    check("and the slot holds the drawing rather than sitting beside it",
      seen.drew.holes === 1, JSON.stringify(seen.drew));
    check("two specs draw two drawings",
      seen.two.figures === 2, JSON.stringify(seen.two));
    /* The empty slot is taken out rather than left behind: a blank gap
       under an answer reads as something that failed to load. */
    check("a spec that cannot be drawn leaves no gap behind",
      seen.bad.figures === 0 && seen.bad.holes === 0 && seen.bad.prose,
      JSON.stringify(seen.bad));
  }

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));

  console.log(`\nPrimitives: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(pass === total ? 0 : 1);
})();
