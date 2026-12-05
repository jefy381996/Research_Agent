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
    host.remove();
    return { atoms, bonds, labels, dims, holes, layers, box,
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
