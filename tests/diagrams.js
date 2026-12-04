/* Are the pictures of the material true, and do they appear only where one
 * was written?
 *
 * Every other drawing in this application comes from the library, and if it
 * is wrong a reader can open the paper behind it. These do not. They are
 * pictures of graphene itself, written out by hand, standing beside measured
 * numbers and borrowing their credibility - which makes them the one part of
 * the interface that could be confidently wrong with nothing to check it
 * against. So they are checked here instead.
 *
 * Three things.
 *
 * The drawing is to scale. The caption under the lattice says it is drawn to
 * the bond length and the repeat, so the test measures the drawn bond and the
 * drawn repeat and asserts the ratio between them is the square root of three
 * - which is what it is in the material. A lattice drawn by eye passes every
 * other check here and fails this one.
 *
 * It appears only when asked for. A question with no drawing written for it
 * must get none: a missing picture is a cheap mistake and an invented one is
 * not. So the register is checked in both directions, on the questions people
 * type rather than on the words a developer had in mind - the first version
 * matched \bform\b and \blayer\b, and drew nothing at all for "what forms" and
 * "how many layers".
 *
 * It fits in its box. The labels are placed by arithmetic over a measured
 * width, so they are measured back out of the page, at a phone's width as
 * well as a desktop's.
 *
 * Run against a served instance:  node tests/diagrams.js [url]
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

/* What somebody types, and what should be drawn for it. The nulls matter as
   much as the rest: most questions get no picture. */
const ASKED = [
  ["What is the structure of graphene?", "lattice"],
  ["what does graphene look like", "lattice"],
  ["show me graphene", "lattice"],
  ["bond length of graphene", "lattice"],
  ["draw the lattice", "lattice"],
  ["How many layers does graphene have?", "layers"],
  ["is it a monolayer or bilayer?", "layers"],
  ["graphite vs graphene", "layers"],
  ["What forms does graphene come in?", "forms"],
  ["thermal conductivity of graphene composites", "forms"],
  ["thermal conductivity of graphene", null],
  ["specific capacity of silicon anodes", null],
  ["capacity retention after 500 cycles", null],
  ["who discovered graphene", null],
  /* The words people use rather than the three a developer thought of.
     Every one of these came back with nothing the first time it was tried,
     and "illustrate the layers" drew a lattice, because the rule for the
     verb was tested before the rule for the subject. */
  ["give me visual structure of graphene", "lattice"],
  ["image of graphene", "lattice"],
  ["sketch graphene", "lattice"],
  ["can you draw graphene", "lattice"],
  ["how is graphene arranged", "lattice"],
  ["graphene atomic structure", "lattice"],
  ["visualise graphene", "lattice"],
  ["picture of graphene lattice", "lattice"],
  ["illustrate the layers", "layers"],
  ["graphene morphology", "forms"],
];

(async () => {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const errors = [];

  for (const [name, w, h] of [["desktop", 1280, 900], ["phone", 390, 844]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
    await page.goto(URL, { waitUntil: "networkidle" });
    await page.waitForFunction(() => !!window.Diagrams, null, { timeout: 30000 });

    if (name === "desktop") {
      /* ── the register, in both directions ─────────────────────────── */
      const picked = await page.evaluate((asked) =>
        asked.map(([q]) => window.Diagrams.pick(q) || null), ASKED);
      const wrong = ASKED
        .map(([q, want], i) => ({ q, want, got: picked[i] }))
        .filter((r) => r.got !== r.want);
      check("every question gets the drawing written for it, and no other",
        wrong.length === 0,
        wrong.map((r) => `"${r.q}" wanted ${r.want} got ${r.got}`).join(" | "));

      check("a subject nobody has drawn gets nothing rather than a guess",
        (await page.evaluate(() => {
          const host = document.createElement("div");
          document.body.appendChild(host);
          const out = window.Diagrams.draw(host, "band-structure", null);
          const n = host.children.length;
          host.remove();
          return out === null && n === 0;
        })), "an unwritten plan drew something");
    }

    /* ── every drawing, at this width ───────────────────────────────── */
    for (const plan of ["lattice", "layers", "forms"]) {
      const info = await page.evaluate(([name_, width]) => {
        const host = document.createElement("div");
        host.style.width = width + "px";
        document.body.appendChild(host);
        const fig = window.Diagrams.draw(host, name_, {
          groups: [{ form: "sheet", median: "625", n: 20, unit: "W/mK" },
                   { form: "film", median: "85.6", n: 64, unit: "W/mK" },
                   { form: "composite", median: "3.4", n: 131, unit: "W/mK" }],
        });
        if (!fig) { host.remove(); return null; }
        const svg = fig.querySelector("svg");
        const vbOf = (n) => n.getAttribute("viewBox").split(" ").map(Number);
        const vb = vbOf(svg);
        const out = {
          vb,
          role: svg.getAttribute("role"),
          aria: (svg.getAttribute("aria-label") || "").length,
          cap: (fig.querySelector("figcaption") || { textContent: "" })
            .textContent.trim().length,
          marks: svg.querySelectorAll("line,circle,path,rect").length,
          inner: svg.querySelectorAll("script,style,foreignObject").length,
          /* Measured against the page rather than with getBBox, which
             reports a label's box in its own group's coordinates - so four
             panels each translated into place all read as sitting on top of
             one another, and the first version of this test said so. */
          labs: (() => {
            const r = svg.getBoundingClientRect();
            const k = vbOf(svg)[2] / r.width;
            return [...svg.querySelectorAll("text")].map((t) => {
              const b = t.getBoundingClientRect();
              return { s: t.textContent,
                       x: (b.left - r.left) * k, y: (b.top - r.top) * k,
                       w: b.width * k, h: b.height * k };
            });
          })(),
        };
        host.remove();
        return out;
      }, [plan, name === "phone" ? 342 : 640]);

      const at = `${plan} @ ${name}`;
      if (!info) { check(`${at}: it draws`, false, "returned null"); continue; }

      check(`${at}: it draws`, info.marks > 4, `${info.marks} marks`);
      check(`${at}: it says what it shows, for a reader who cannot see it`,
        info.role === "img" && info.aria > 20 && info.cap > 40,
        `role ${info.role}, aria ${info.aria} chars, caption ${info.cap}`);
      check(`${at}: nothing is scripted or styled inside the drawing`,
        info.inner === 0, `${info.inner} found`);

      const off = info.labs.filter((l) =>
        l.x < -1 || l.x + l.w > info.vb[2] + 1 || l.y + l.h > info.vb[3] + 1);
      check(`${at}: no lettering leaves the drawing`, off.length === 0,
        off.map((l) => `"${l.s}"`).join(" "));

      const over = [];
      for (let i = 0; i < info.labs.length; i++) {
        for (let j = i + 1; j < info.labs.length; j++) {
          const A = info.labs[i], B = info.labs[j];
          if (Math.min(A.x + A.w, B.x + B.w) > Math.max(A.x, B.x)
           && Math.min(A.y + A.h, B.y + B.h) > Math.max(A.y, B.y))
            over.push(`"${A.s}"/"${B.s}"`);
        }
      }
      check(`${at}: no two labels sit on each other`, over.length === 0,
        over.join(" "));
    }

    /* ── nothing painted leaves the card ────────────────────────────── */
    /* The lattice is built two columns wider than its box on purpose, so
       that it is cropped rather than ending in a ragged border. That only
       works if something does the cropping. Nothing did: the drawing was
       styled overflow:visible, so the honeycomb painted forty to fifty-six
       pixels past both sides of its card - over the rounded corner, off the
       edge of the screen - at every width from a phone to a desktop, and
       what was meant to read as "this sheet continues" read as a picture
       that had escaped.

       Measured as the two facts that have to hold together: the geometry
       overshoots, and the box clips. Asserting only the second would pass
       just as well on a drawing that had quietly stopped overshooting, and
       then nobody would know why the rule was there. */
    const bleed = await page.evaluate((width) => {
      const host = document.createElement("div");
      host.style.width = width + "px";
      document.body.appendChild(host);
      const out = {};
      for (const plan of ["lattice", "layers", "forms"]) {
        const fig = window.Diagrams.draw(host, plan, null);
        const svg = fig.querySelector("svg");
        const vb = svg.getAttribute("viewBox").split(" ").map(Number);
        const b = svg.getBBox();
        out[plan] = {
          past: Math.max(0, -b.x, b.x + b.width - vb[2],
                         -b.y, b.y + b.height - vb[3]),
          clips: getComputedStyle(svg).overflow !== "visible",
        };
      }
      host.remove();
      return out;
    }, name === "phone" ? 342 : 640);

    check(`drawings @ ${name}: the box clips what is drawn past it`,
      Object.values(bleed).every((d) => d.clips),
      Object.entries(bleed).filter(([, d]) => !d.clips)
        .map(([k]) => k).join(", "));
    check(`lattice @ ${name}: and the sheet is still drawn past it, to be cropped`,
      bleed.lattice.past > 8,
      `${bleed.lattice.past.toFixed(1)} units past the edge`);

    /* ── the lattice is drawn to the distances it claims ────────────── */
    const scale = await page.evaluate((width) => {
      const host = document.createElement("div");
      host.style.width = width + "px";
      document.body.appendChild(host);
      const fig = window.Diagrams.draw(host, "lattice", null);
      const svg = fig.querySelector("svg");
      // The shortest bond drawn is one carbon-carbon bond.
      const bonds = [...svg.querySelectorAll(".dgm-bond")].map((l) =>
        Math.hypot(+l.getAttribute("x2") - +l.getAttribute("x1"),
                   +l.getAttribute("y2") - +l.getAttribute("y1")));
      // The horizontal rule under the drawing is the repeat it is labelled.
      const dims = [...svg.querySelectorAll(".dgm-dim")];
      const flat = dims.map((g) => [...g.querySelectorAll("line")]
        .map((l) => Math.abs(+l.getAttribute("x2") - +l.getAttribute("x1")))
        .sort((a, b) => b - a)[0]).sort((a, b) => b - a)[0];
      const out = { bond: Math.min(...bonds), repeat: flat,
                    atoms: svg.querySelectorAll(".dgm-atom").length };
      host.remove();
      return out;
    }, name === "phone" ? 342 : 640);

    const ratio = scale.repeat / scale.bond;
    check(`lattice @ ${name}: it is drawn to the distances it claims`,
      Math.abs(ratio - Math.sqrt(3)) < 0.03,
      `the repeat is ${ratio.toFixed(3)} bonds; 0.246/0.142 is ${Math.sqrt(3).toFixed(3)}`);
    check(`lattice @ ${name}: it is a sheet, not a handful of atoms`,
      scale.atoms > 40, `${scale.atoms} atoms`);

    await page.close();
  }

  /* ── and in a real answer, from a real question ───────────────────── */
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.on("pageerror", (e) => errors.push("answer: " + e.message));
    await page.goto(URL, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.DATA && window.DATA.rows
      && window.DATA.rows.length > 0, null, { timeout: 90000 });
    await page.fill("#ask", "What is the structure of graphene?");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1500);
    check("a question that asks to be shown something is shown it",
      (await page.locator(".dgm").count()) === 1,
      `${await page.locator(".dgm").count()} drawings`);

    /* And it stays inside the card it was put in. The check above would
       have passed with the honeycomb running off both sides of the screen,
       because it counts figures rather than looking at them. */
    const inside = await page.evaluate(() => {
      const fig = document.querySelector(".dgm");
      const svg = fig.querySelector("svg");
      const card = fig.closest(".card") || fig.parentElement;
      const r = svg.getBoundingClientRect(), c = card.getBoundingClientRect();
      return { over: Math.max(0, c.left - r.left, r.right - c.right),
               w: Math.round(r.width) };
    });
    check("and it stays inside the card it was put in",
      inside.over <= 0.5, `${inside.over.toFixed(1)}px past the card`);

    await page.goto(URL, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.DATA && window.DATA.rows
      && window.DATA.rows.length > 0, null, { timeout: 90000 });
    await page.fill("#ask", "capacity retention after 500 cycles");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1500);
    check("a question that did not ask gets no picture",
      (await page.locator(".dgm").count()) === 0,
      `${await page.locator(".dgm").count()} drawings`);
    await page.close();
  }

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));

  console.log(`\nDiagrams: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
