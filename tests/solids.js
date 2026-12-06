/* Is the solid true, does it turn, and does it appear only where the thing
 * it shows is the thing that was asked about?
 *
 * The flat drawings have a test of their own, and it exists because a picture
 * borrows the credibility of the measured numbers beside it while having no
 * paper behind it to check. A solid is that problem twice over. It has more
 * geometry to get wrong, it looks more authoritative for having depth, and a
 * reader who can turn it will turn it - so a face that is only right from the
 * angle it first loaded at gets found immediately, by them rather than here.
 *
 * Four things, in order of what a wrong one would cost.
 *
 * The geometry. Every bond is 0.142 nm, every sheet is 0.335 nm from the
 * next, and a nanotube's diameter is the one its indices give. The tube is
 * the interesting case: rolled into three dimensions its bonds come out
 * SHORT, because a bond around the rim is drawn as the chord under its arc,
 * so the test undoes the roll and asserts the bond there, where it must be
 * exact. A tube whose seam does not close shows up as interior atoms with
 * two bonds instead of three.
 *
 * It turns, by hand, on a phone. A drag is dispatched as real pointer events
 * and the atoms have to move; touch-action has to be none, or the same drag
 * scrolls the page instead and the feature is dead on the device where it is
 * hardest to notice. Depth order has to be redone as it turns, or a rotation
 * reads as a flat scatter that happens to be moving.
 *
 * It is offered for the right things. "See it in 3D" under a flat drawing
 * must lead to the same object, not a related one: the mapping is checked in
 * both directions, and the four near-misses that were tempting to include -
 * pore, ribbon, oxide, Brillouin zone - are asserted absent.
 *
 * It is not offered on a guess. The words that fire the router are checked
 * against the phrases that nearly match them: a tube furnace is in half the
 * CVD papers in this library and is not a nanotube, an anode is in most of
 * the battery half and is not a request for a picture.
 *
 * Run against a served instance:  node tests/solids.js [url]
 */
const { chromium } = require("playwright");
const URL = process.argv[2] || "http://127.0.0.1:8099/";

let pass = 0, total = 0;
const fails = [];
function check(label, ok, detail) {
  total += 1;
  if (ok) { pass += 1; console.log("  PASS  " + label); }
  else { console.log("  FAIL  " + label + (detail ? "  " + detail : ""));
         fails.push(label + (detail ? " :: " + detail : "")); }
}

/* What somebody types, and the structure it should turn. The nulls are the
   point of the list: every one of them is a phrase that nearly matches a
   trigger word and must not fire it. */
const ASKED = [
  ["show me a carbon nanotube", "tube"],
  ["what is the chirality of a (10,0) tube", "tube"],
  ["how does graphite stack", "stack"],
  ["is it ABA or ABC stacked", "stack"],
  ["what is the unit cell of graphene", "cell"],
  ["lattice constant of graphene", "cell"],
  ["twisted bilayer at the magic angle", "twist"],
  ["what is the moire period", "twist"],
  ["where does lithium intercalate", "intercalate"],
  ["how wide is the gallery when lithium goes in", "intercalate"],
  /* Each of these contains a word that used to fire and should not. */
  ["grown in a tube furnace at 1000 C", null],
  /* "graphite" is a real name for this structure - graphite IS stacked
     graphene - so naming it is right. Naming is not placing: most of the
     battery half of the library says "graphite", and what keeps a picture
     out of those answers is the gate below, not this list. */
  ["specific capacity of a graphite anode", "stack"],
  ["on the basis of these measurements", null],
  ["the sample was rotated during the scan", null],
  ["what is stage 2 of the synthesis", null],
  ["what is the tensile strength of graphene", null],
  ["who discovered graphene", null],
];

/* And which of those the reader is offered in three dimensions outright,
   rather than behind a button: it takes the structure AND the form. */
const TURNED = [
  ["show me a carbon nanotube in 3D", "tube"],
  ["can I rotate the graphite stacking", "stack"],
  ["unit cell of graphene, three dimensional", "cell"],
  ["let me turn the twisted bilayer in my hand", "twist"],
  /* Asked to be shown a structure that nothing flat stands in for. There
     is no flat nanotube and no flat gallery - rolled and stacked are what
     those ARE - so it is the solid or no picture at all, and a question
     that plainly asked for one gets the solid. */
  ["show me a carbon nanotube", "tube"],
  ["draw a nanotube", "tube"],
  ["what does a cnt look like", "tube"],
  ["show me where lithium goes between the layers", "intercalate"],
  /* Named a structure that DOES have a flat drawing, and asked to be shown
     it: the flat drawing is the better first answer and lands without a
     frame of work, so it goes first and the solid waits behind the offer
     under it. */
  ["what is the unit cell of graphene", null],
  ["show me the graphene unit cell", null],
  ["show me how graphite stacks", null],
  /* Named a flatless structure but asked for no picture at all. */
  ["chirality of a (10,0) nanotube", null],
  /* Says 3D, names nothing: there is nothing to build. */
  ["can you do 3d images", null],
  ["rotate it", null],
  /* The ordinary battery question, which is most of them: a structure is
     named in passing and no picture was asked for. */
  ["specific capacity of a graphite anode", null],
  ["cycle life of a graphite electrode", null],
];

(async () => {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const errors = [];

  for (const [name, w, h] of [["desktop", 1280, 900], ["phone", 390, 844]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
    await page.goto(URL, { waitUntil: "networkidle" });
    await page.waitForFunction(() => !!window.Solids, null, { timeout: 30000 });

    if (name === "desktop") {
      /* ── the router, in both directions ────────────────────────────── */
      const got = await page.evaluate((asked) =>
        asked.map(([q]) => window.Solids.wants(q) || null), ASKED);
      const wrong = ASKED.map(([q, want], i) => ({ q, want, got: got[i] }))
        .filter((r) => r.got !== r.want);
      check("every question names the structure it is about, and no other",
        wrong.length === 0,
        wrong.map((r) => `"${r.q}" wanted ${r.want} got ${r.got}`).join(" | "));

      const turned = await page.evaluate((asked) =>
        asked.map(([q]) => window.Solids.wantsTurned(q) || null), TURNED);
      const wrongT = TURNED.map(([q, want], i) => ({ q, want, got: turned[i] }))
        .filter((r) => r.got !== r.want);
      check("a solid is placed only where the question asked for one",
        wrongT.length === 0,
        wrongT.map((r) => `"${r.q}" wanted ${r.want} got ${r.got}`).join(" | "));

      /* ── the offer leads to the same object ────────────────────────── */
      const mapped = await page.evaluate(() => {
        const S = window.Solids;
        return {
          lattice: S.forFlat("lattice"), sheet: S.forFlat("sheet"),
          layers: S.forFlat("layers"), stack: S.forFlat("stack"),
          moire: S.forFlat("moire"),
          pore: S.forFlat("pore"), ribbon: S.forFlat("ribbon"),
          oxide: S.forFlat("oxide"), zone: S.forFlat("zone"),
          forms: S.forFlat("forms"), route: S.forFlat("route"),
          device: S.forFlat("device"), bands: S.forFlat("bands"),
        };
      });
      check("a flat drawing is offered the solid of the same structure",
        mapped.lattice === "cell" && mapped.sheet === "cell"
        && mapped.layers === "stack" && mapped.stack === "stack"
        && mapped.moire === "twist", JSON.stringify(mapped));
      /* The four near-misses, and the three that are not structures at all.
         Each of these would have put a different object under the button
         than the one the reader was looking at. */
      const over = ["pore", "ribbon", "oxide", "zone", "forms", "route",
                    "device", "bands"].filter((k) => mapped[k] !== null);
      check("a drawing with no solid of its own is offered nothing",
        over.length === 0, "offered for " + over.join(", "));

      /* ── the geometry ──────────────────────────────────────────────── */
      const geom = await page.evaluate(() => {
        const S = window.Solids, F = S.FACTS, out = {};
        const d3 = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
        out.flatWorst = 0;
        for (const n of S.names()) {
          if (n === "tube") continue;
          const m = S.build(n, {});
          for (const [i, j] of m.bonds) {
            out.flatWorst = Math.max(out.flatWorst,
              Math.abs(d3(m.atoms[i], m.atoms[j]) - F.bond));
          }
        }
        /* The tube, measured where it must be exact: undo the roll. An atom
           sits on a cylinder about z, so the arc R*dphi is the length the
           flat sheet had before it was rolled. */
        const t = S.build("tube", { n: 6, m: 6 });
        const rim = (a) => Math.hypot(a.x, a.y);
        const R = t.atoms.reduce((s, a) => s + rim(a), 0) / t.atoms.length;
        out.offCylinder = Math.max(...t.atoms.map((a) => Math.abs(rim(a) - R)));
        out.unrolledWorst = 0; out.shortest = Infinity;
        for (const [i, j] of t.bonds) {
          const p = t.atoms[i], q = t.atoms[j];
          let dphi = Math.atan2(p.y, p.x) - Math.atan2(q.y, q.x);
          while (dphi > Math.PI) dphi -= 2 * Math.PI;
          while (dphi < -Math.PI) dphi += 2 * Math.PI;
          out.unrolledWorst = Math.max(out.unrolledWorst,
            Math.abs(Math.hypot(R * dphi, p.z - q.z) - F.bond));
          out.shortest = Math.min(out.shortest, d3(p, q));
        }
        out.chord = 2 * R * Math.sin(F.bond / (2 * R));
        /* The seam. Every atom away from the two cut ends has three
           neighbours, or the ring did not close where the strip wrapped. */
        const deg = t.atoms.map(() => 0);
        for (const [i, j] of t.bonds) { deg[i]++; deg[j]++; }
        const zs = t.atoms.map((a) => a.z);
        const lo = Math.min(...zs) + 0.08, hi = Math.max(...zs) - 0.08;
        const inner = t.atoms.map((a, i) => i).filter((i) => zs[i] > lo && zs[i] < hi);
        out.interior = inner.length;
        out.threeBonded = inner.filter((i) => deg[i] === 3).length;
        /* Diameters against the indices, and the published figures. */
        out.diam = [[10, 0, 0.783], [5, 5, 0.678], [9, 3, 0.847]].map(([n, m, want]) => {
          const b = S.build("tube", { n, m });
          const r = b.atoms.reduce((s, a) => s + Math.hypot(a.x, a.y), 0) / b.atoms.length;
          return { n, m, want, drawn: 2 * r };
        });
        /* Sheets, and the AB cell two layers tall. */
        const st = S.build("stack", { layers: 3, stacking: "AB" });
        const lev = [...new Set(st.atoms.map((a) => +a.z.toFixed(6)))].sort((a, b) => a - b);
        out.gaps = lev.slice(1).map((z, i) => +(z - lev[i]).toFixed(6));
        out.cRepeat = F.cRepeat;
        /* The magic angle, from the angle alone. */
        out.moire = S.build("twist", { angle: 1.1 }).facts.moire;
        out.gallery = S.build("intercalate", {}).facts.gallery;
        return out;
      });
      check("every bond in a flat structure is exactly 0.142 nm",
        geom.flatWorst < 1e-12, `worst ${geom.flatWorst.toExponential(2)} nm`);
      check("every atom of a tube sits on one cylinder",
        geom.offCylinder < 1e-12, `worst ${geom.offCylinder.toExponential(2)} nm`);
      check("every bond of a tube is exactly 0.142 nm once unrolled",
        geom.unrolledWorst < 1e-12, `worst ${geom.unrolledWorst.toExponential(2)} nm`);
      check("the shortest drawn bond is the rim chord the radius predicts",
        Math.abs(geom.shortest - geom.chord) < 1e-9,
        `drawn ${geom.shortest.toFixed(5)} chord ${geom.chord.toFixed(5)}`);
      check("the tube seam closes - every interior atom has three bonds",
        geom.interior > 40 && geom.threeBonded === geom.interior,
        `${geom.threeBonded} of ${geom.interior}`);
      const badD = geom.diam.filter((d) => Math.abs(d.drawn - d.want) > 0.0012);
      check("a tube is as wide across as its indices say",
        badD.length === 0,
        badD.map((d) => `(${d.n},${d.m}) drawn ${d.drawn.toFixed(3)} published ${d.want}`).join(" | "));
      check("sheets are 0.335 nm apart and the AB cell is 0.670 nm tall",
        geom.gaps.every((g) => Math.abs(g - 0.335) < 1e-9)
        && Math.abs(geom.cRepeat - 0.670) < 1e-9, JSON.stringify(geom.gaps));
      /* The defining property of Bernal stacking, and the first thing a
         material scientist looks for: half the atoms of a sheet sit over
         atoms of the one below and half sit over the empty centre of a
         ring. A sheet shifted by any other amount passes every spacing
         check here and fails this one. Measured away from the edges, where
         a partner atom may simply have been clipped off the patch. */
      const bernal = await page.evaluate(() => {
        const m = window.Solids.build("stack", { layers: 2, stacking: "AB", width: 5 });
        const zs = [...new Set(m.atoms.map((a) => +a.z.toFixed(6)))].sort((a, b) => a - b);
        const lo = m.atoms.filter((a) => Math.abs(a.z - zs[0]) < 1e-9);
        const hi = m.atoms.filter((a) => Math.abs(a.z - zs[1]) < 1e-9);
        const xs = lo.map((a) => a.x), ys = lo.map((a) => a.y);
        const pad = 0.30;
        const inner = hi.filter((a) =>
          a.x > Math.min(...xs) + pad && a.x < Math.max(...xs) - pad
          && a.y > Math.min(...ys) + pad && a.y < Math.max(...ys) - pad);
        let over = 0, centre = 0;
        for (const u of inner) {
          const d = Math.min(...lo.map((l) => Math.hypot(u.x - l.x, u.y - l.y)));
          if (d < 1e-9) over++;
          else if (Math.abs(d - 0.142) < 1e-9) centre++;
        }
        return { n: inner.length, over, centre };
      });
      check("AB stacking puts half the sheet over atoms and half over rings",
        bernal.n >= 8 && bernal.over === bernal.centre
        && bernal.over + bernal.centre === bernal.n, JSON.stringify(bernal));

      check("the magic angle gives the moire repeat it is known for",
        Math.abs(geom.moire - 12.8) < 0.1, `${geom.moire.toFixed(2)} nm`);
      /* The arrows are the part a material scientist reads first, and an
         arrow that starts near the right atom rather than on it, or that is
         drawn to a length nobody chose, is wrong in a way the eye forgives
         and the physics does not. */
      const vecs = await page.evaluate(() => {
        const m = window.Solids.build("cell", {});
        const d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
        return m.vectors.map((v) => ({
          name: v.name,
          len: d(v.from, v.to),
          onAtom: Math.min(...m.atoms.filter((a) => a.key).map((a) => d(a, v.from))),
        }));
      });
      check("each lattice vector starts on an atom of the basis",
        vecs.every((v) => v.onAtom < 1e-12), JSON.stringify(vecs));
      check("a1 and a2 are 0.246 nm and c is 0.670 nm",
        Math.abs(vecs[0].len - 0.24595) < 1e-4
        && Math.abs(vecs[1].len - 0.24595) < 1e-4
        && Math.abs(vecs[2].len - 0.670) < 1e-9,
        vecs.map((v) => `${v.name} ${v.len.toFixed(4)}`).join(" "));

      /* The claim the intercalation drawing actually makes. Not the count
         of atoms on screen - a slab of three sheets has two galleries, so
         counting gives about one lithium to nine carbons rather than the
         bulk one to six - but the spacing, which is the same in a slab as
         in the bulk and is what sqrt(3) x sqrt(3) R30 means. */
      const liLat = await page.evaluate(() => {
        const m = window.Solids.build("intercalate", {});
        const li = m.atoms.filter((a) => a.guest);
        let near = Infinity;
        for (let i = 0; i < li.length; i++) {
          for (let j = i + 1; j < li.length; j++) {
            if (Math.abs(li[i].z - li[j].z) > 1e-9) continue;
            near = Math.min(near, Math.hypot(li[i].x - li[j].x, li[i].y - li[j].y));
          }
        }
        return { near, want: window.Solids.FACTS.lattice * Math.sqrt(3), n: li.length };
      });
      check("the guests sit on the sqrt(3) x sqrt(3) net, 0.426 nm apart",
        liLat.n >= 4 && Math.abs(liLat.near - liLat.want) < 1e-9,
        `${liLat.near.toFixed(4)} nm, wanted ${liLat.want.toFixed(4)}`);

      check("intercalation opens the gallery to 0.370 nm",
        Math.abs(geom.gallery - 0.370) < 1e-9, String(geom.gallery));
    }

    /* ── every structure, mounted at this width ─────────────────────── */
    for (const solid of ["stack", "tube", "cell", "twist", "intercalate"]) {
      const info = await page.evaluate(([name_, width]) => {
        const host = document.createElement("div");
        host.style.width = width + "px";
        document.body.appendChild(host);
        const built = window.Solids.mount(host, { solid: name_ });
        if (!built) { host.remove(); return null; }
        const svg = built.svg;
        const vb = svg.getAttribute("viewBox").split(" ").map(Number);
        const boxes = [...svg.querySelectorAll("circle")].map((c) => ({
          x: +c.getAttribute("cx"), y: +c.getAttribute("cy"),
          r: +c.getAttribute("r"),
        }));
        /* Turned right round, in steps, and measured at every one: a box
           sized to the angle it loaded at clips as soon as it moves. */
        let worstOut = 0;
        for (let k = 0; k < 16; k++) {
          built.set((k / 16) * Math.PI * 2, -0.9 + (k % 4) * 0.45, 1);
          for (const c of svg.querySelectorAll("circle")) {
            const x = +c.getAttribute("cx"), y = +c.getAttribute("cy");
            const r = +c.getAttribute("r");
            worstOut = Math.max(worstOut,
              -(x - r), (x + r) - vb[2], -(y - r), (y + r) - vb[3]);
          }
        }
        built.set(0.62, -0.42, 1);
        const out = {
          vb, worstOut,
          atoms: built.model.atoms.length,
          circles: svg.querySelectorAll("circle").length,
          bonds: built.model.bonds.length,
          lines: svg.querySelectorAll(".sol-bonds line").length,
          role: svg.getAttribute("role"),
          aria: (svg.getAttribute("aria-label") || "").length,
          cap: (built.fig.querySelector("figcaption") || { textContent: "" })
            .textContent.trim(),
          touch: getComputedStyle(svg).touchAction,
          tab: svg.getAttribute("tabindex"),
          /* Depth order is redone every frame, so the first child after a
             half turn is not the first child before it. */
          firstBefore: svg.querySelector(".sol-atoms circle").getAttribute("cx"),
        };
        /* Read each atom's own place, not the slot it was painted into. The
           circles are re-sorted by depth every frame, so a half turn of a
           symmetric structure hands back the same list of numbers in the
           reverse order - which is the view changing, and would read here
           as the view standing still. */
        const snap = () => built.model.atoms.map((a) => {
          const q = window.Solids.project(a, built.view);
          return q.x.toFixed(2) + ":" + q.y.toFixed(2);
        }).join(",");
        const before = snap();
        built.set(1.35, -0.11, 1);
        out.turnMoves = before !== snap();
        /* And what is on the page is that projection, so the test above is
           about the drawing and not only about the arithmetic behind it. */
        const painted = new Set([...svg.querySelectorAll(".sol-atoms circle")]
          .map((c) => c.getAttribute("cx") + ":" + c.getAttribute("cy")));
        out.paintMatches = built.model.atoms.every((a) => {
          const q = window.Solids.project(a, built.view);
          return painted.has(q.x.toFixed(2) + ":" + q.y.toFixed(2));
        });
        const orderBefore = [...svg.querySelectorAll(".sol-atoms circle")]
          .map((c) => c.getAttribute("cy")).join(",");
        built.set(0.62, 0.42, 1);
        out.resortsOnTurn = orderBefore !==
          [...svg.querySelectorAll(".sol-atoms circle")]
            .map((c) => c.getAttribute("cy")).join(",");
        host.remove();
        return out;
      }, [solid, name === "phone" ? 340 : 700]);

      if (!info) { check(`${name}: ${solid} mounts`, false, "mount returned null"); continue; }
      check(`${name}: ${solid} draws one circle per atom and one line per bond`,
        info.circles === info.atoms && info.lines === info.bonds,
        `${info.circles}/${info.atoms} circles, ${info.lines}/${info.bonds} lines`);
      check(`${name}: ${solid} stays inside its box through a full turn`,
        info.worstOut <= 1.5, `overflows by ${info.worstOut.toFixed(1)}px`);
      check(`${name}: ${solid} moves when it is turned`, info.turnMoves);
      check(`${name}: ${solid} is drawn where its atoms project to`,
        info.paintMatches);
      check(`${name}: ${solid} is re-sorted by depth as it turns`,
        info.resortsOnTurn);
      check(`${name}: ${solid} says what it is to a screen reader`,
        info.role === "img" && info.aria > 40 && info.cap.length > 40,
        `role ${info.role}, aria ${info.aria}, caption ${info.cap.length}`);
      check(`${name}: ${solid} takes a finger instead of scrolling the page`,
        info.touch === "none", `touch-action ${info.touch}`);
      check(`${name}: ${solid} can be reached and turned by keyboard`,
        info.tab === "0");
    }

    /* ── what a drag costs ──────────────────────────────────────────── */
    /* Every frame re-projects every atom, sorts them by depth and moves
       them in the document. The tube is the heaviest - 156 atoms and 222
       bonds - and a drag that cannot keep up turns the one feature whose
       whole point is that it responds to the hand into the one that
       stutters. Measured on the structure that costs the most, at the
       width this device gives it. */
    const cost = await page.evaluate(() => {
      const host = document.createElement("div");
      host.style.width = "600px";
      document.body.appendChild(host);
      const built = window.Solids.mount(host, { solid: "tube" });
      built.paint();                                 // warm, so the first
      const t0 = performance.now();                  // frame is not counted
      for (let k = 0; k < 60; k++) built.set(k * 0.05, -0.3, 1);
      const ms = (performance.now() - t0) / 60;
      const out = { ms, atoms: built.model.atoms.length,
                    bonds: built.model.bonds.length };
      host.remove();
      return out;
    });
    /* 16.7 ms is one frame at 60 Hz. Half of that leaves room for the rest
       of the page, and this runs in a headless browser on CI hardware that
       is slower than a laptop, so passing here means passing there. */
    check(`${name}: a drag costs less than half a frame`,
      cost.ms < 8,
      `${cost.ms.toFixed(2)} ms/frame for ${cost.atoms} atoms and ${cost.bonds} bonds`);
    console.log(`        (${cost.ms.toFixed(2)} ms per frame, ${cost.atoms} atoms)`);

    /* ── a real drag, with real pointer events ──────────────────────── */
    const dragged = await page.evaluate(async () => {
      const host = document.createElement("div");
      host.style.width = "600px";
      document.body.appendChild(host);
      const built = window.Solids.mount(host, { solid: "stack" });
      const svg = built.svg;
      const box = svg.getBoundingClientRect();
      const before = { yaw: built.view.yaw, pitch: built.view.pitch };
      const at = (x, y) => ({
        pointerId: 1, clientX: x, clientY: y, bubbles: true, isPrimary: true,
      });
      const mid = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      svg.setPointerCapture = () => {};
      svg.releasePointerCapture = () => {};
      svg.dispatchEvent(new PointerEvent("pointerdown", at(mid.x, mid.y)));
      const turning = svg.classList.contains("is-turning");
      svg.dispatchEvent(new PointerEvent("pointermove", at(mid.x + 160, mid.y + 40)));
      const moved = { yaw: built.view.yaw, pitch: built.view.pitch };
      svg.dispatchEvent(new PointerEvent("pointerup", at(mid.x + 160, mid.y + 40)));
      const stopped = !svg.classList.contains("is-turning");
      /* And the pitch cannot be driven past the pole, where the structure
         would turn inside out. */
      svg.dispatchEvent(new PointerEvent("pointerdown", at(mid.x, mid.y)));
      svg.dispatchEvent(new PointerEvent("pointermove", at(mid.x, mid.y - 4000)));
      const extreme = built.view.pitch;
      svg.dispatchEvent(new PointerEvent("pointerup", at(mid.x, mid.y - 4000)));
      host.remove();
      return { before, moved, turning, stopped, extreme };
    });
    check(`${name}: a drag turns the structure`,
      Math.abs(dragged.moved.yaw - dragged.before.yaw) > 0.2
      && Math.abs(dragged.moved.pitch - dragged.before.pitch) > 0.05,
      JSON.stringify(dragged));
    check(`${name}: it shows it is being turned, and stops when let go`,
      dragged.turning && dragged.stopped);
    check(`${name}: it cannot be turned past the pole and inside out`,
      Math.abs(dragged.extreme) < Math.PI / 2,
      `pitch reached ${dragged.extreme.toFixed(3)}`);

    await page.close();
  }

  await browser.close();
  check("no page errors", errors.length === 0, errors.join(" | "));
  console.log(`\n${pass}/${total} checks passed`);
  if (fails.length) { console.log("\nfailures:"); fails.forEach((f) => console.log("  - " + f)); }
  process.exit(fails.length ? 1 : 0);
})();
