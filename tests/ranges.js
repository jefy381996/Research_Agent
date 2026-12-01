/* Can you read all of the rows, or only the top three?
 *
 * Thermal conductivity by what it was measured on is energy storage at 1,532
 * W/mK and coating at 0.21. Drawn as bars from zero - which is what was here
 * - the top one fills the chart and the bottom four are two-pixel hairlines
 * indistinguishable from each other and from nothing. Seven rows, three of
 * them readable, and the three that were readable were also the three that
 * mattered least: the top row rests on three measurements and the row under
 * it on ninety-five.
 *
 * So what is checked here is not that it looks right but that it can be
 * read. Every row's dot is somewhere a reader can tell apart from every
 * other row's dot. Nothing is clipped by the edge. The count each row rests
 * on is on the chart rather than behind a hover. And colour is identity:
 * where the headline names a row, that row is lit; where nothing names one,
 * nothing is lit, and the ranking is carried by the order alone.
 *
 * The scale is the other half. A bar promises its length is its value, so it
 * cannot go on an axis spaced by factors of ten without lying. A dot on an
 * axis promises nothing, which is the whole reason these are dots - and the
 * test refuses to let them turn back into bars.
 *
 * Run against a served instance:  node tests/ranges.js [url]
 */
const { chromium, devices } = require("playwright");
const URL = process.argv[2] || "http://127.0.0.1:8099/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, total = 0;
const fails = [];
function check(label, ok, detail) {
  total += 1;
  if (ok) { pass += 1; console.log("  PASS  " + label); }
  else { console.log("  FAIL  " + label + (detail ? "  " + detail : ""));
         fails.push(label + (detail ? " :: " + detail : "")); }
}

/* Each shape of answer that sets groups against each other, and whether
   anything on the page names a row for colour to pick out. */
const ASKS = [
  { key: "property",   q: "What is the thermal conductivity of graphene?", lit: 0 },
  { key: "comparison", q: "Which graphene composite has the highest specific capacity?", lit: 1 },
  { key: "siblings",   q: "graphene silicon composite capacity", lit: "some" },
];

async function ask(page, q) {
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.DATA && window.DATA.rows && window.DATA.rows.length > 0,
    null, { timeout: 90000 });
  await page.fill("#ask", q);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1200);
}

const READ = () => {
  const f = [...document.querySelectorAll(".rng")].pop();
  if (!f) return null;
  const svg = f.querySelector(".rng-svg");
  const vb = svg.getAttribute("viewBox").split(" ").map(Number);
  const r = svg.getBoundingClientRect();
  return {
    viewBox: vb,
    scaleX: +(r.width / vb[2]).toFixed(4),
    fits: Math.round(r.width) <= Math.round(f.getBoundingClientRect().width) + 1,
    cap: (f.querySelector(".rng-cap") || { textContent: "" }).textContent
      .replace(/\s+/g, " ").trim(),
    grid: f.querySelectorAll(".rng-grid").length,
    bars: f.querySelectorAll("rect.bar, .rng-bar").length,
    lit: f.querySelectorAll(".rng-row.is-lit").length,
    rows: [...f.querySelectorAll(".rng-row")].map((g) => ({
      name: g.querySelector(".rng-name").textContent,
      val: g.querySelector(".rng-val").textContent,
      n: (g.querySelector(".rng-n") || { textContent: "" }).textContent,
      cx: +g.querySelector(".rng-dot").getAttribute("cx"),
      r: +g.querySelector(".rng-dot").getAttribute("r"),
      tab: g.getAttribute("tabindex"),
    })),
    labs: [...f.querySelectorAll("text")].map((t) => {
      const b = t.getBBox();
      return { s: t.textContent, x: b.x, y: b.y, w: b.width, h: b.height };
    }),
    table: [...f.querySelectorAll(".rng-table tr")].length,
  };
};

function labelsClear(info) {
  for (let i = 0; i < info.labs.length; i++) {
    const A = info.labs[i];
    if (A.x < -1 || A.x + A.w > info.viewBox[2] + 1) return `"${A.s}" runs off the drawing`;
    for (let j = i + 1; j < info.labs.length; j++) {
      const B = info.labs[j];
      if (Math.min(A.x + A.w, B.x + B.w) > Math.max(A.x, B.x)
       && Math.min(A.y + A.h, B.y + B.h) > Math.max(A.y, B.y))
        return `"${A.s}" and "${B.s}" overlap`;
    }
  }
  return null;
}

(async () => {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const errors = [];

  for (const [name, w, h] of [["desktop", 1280, 900], ["phone", 390, 844]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));

    for (const a of ASKS) {
      await ask(page, a.q);
      const info = await page.evaluate(READ);
      const at = `${a.key} @ ${name}`;
      if (!info) { check(`${at}: a comparison is drawn`, false, "none found"); continue; }

      check(`${at}: a comparison is drawn`, info.rows.length >= 2, `${info.rows.length} rows`);
      check(`${at}: these are dots on an axis, not bars from zero`, info.bars === 0,
        `${info.bars} bars`);
      check(`${at}: drawn at the width it occupies`,
        Math.abs(info.scaleX - 1) <= 0.02 && info.fits,
        `scale ${info.scaleX}, fits ${info.fits}`);
      check(`${at}: no lettering collides`, labelsClear(info) === null, labelsClear(info) || "");

      /* Every row is readable, which is the whole point: no dot clipped by
         an edge, and no two rows landing on each other. */
      const clipped = info.rows.filter((r) => r.cx < r.r || r.cx > info.viewBox[2] - r.r);
      check(`${at}: no row's mark is sliced by the edge`, clipped.length === 0,
        JSON.stringify(clipped.map((r) => r.name)));
      const spread = Math.max(...info.rows.map((r) => r.cx))
                   - Math.min(...info.rows.map((r) => r.cx));
      check(`${at}: the rows are spread across the axis, not piled at one end`,
        spread > info.viewBox[2] * 0.4,
        `${Math.round(spread)} of ${info.viewBox[2]}px`);

      /* What each row rests on, on the chart rather than behind a hover. */
      check(`${at}: every row says how many measurements it rests on`,
        info.rows.every((r) => /^\s*\(\d[\d,]*\)$/.test(r.n)),
        JSON.stringify(info.rows.map((r) => r.n)));

      /* Colour is identity. Where the headline names a row it is lit; where
         nothing names one, nothing is, and order carries the ranking. */
      if (a.lit === 0) check(`${at}: nothing is lit by rank alone`, info.lit === 0, `${info.lit} lit`);
      else if (a.lit === 1) check(`${at}: the row the headline names is lit`, info.lit === 1, `${info.lit} lit`);
      else check(`${at}: the rows matching the question are lit`, info.lit >= 1, `${info.lit} lit`);

      check(`${at}: largest first, because that is what order is for`,
        info.rows.every((r, i) => i === 0
          || Number(r.val.replace(/[^\d.]/g, "")) <= Number(info.rows[i - 1].val.replace(/[^\d.]/g, ""))
          || r.cx <= info.rows[i - 1].cx),
        JSON.stringify(info.rows.map((r) => r.val)));

      check(`${at}: every row is in the table underneath too`,
        info.table === info.rows.length, `${info.table} of ${info.rows.length}`);

      if (/factors of ten/.test(info.cap))
        check(`${at}: and the powers of ten are drawn, not just named`, info.grid >= 2,
          `${info.grid} drawn`);
    }
    await page.close();
  }

  /* A range inside two orders of magnitude needs none of that. */
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(URL, { waitUntil: "networkidle" });
    const plain = await page.evaluate(() => {
      const host = document.createElement("div");
      host.style.width = "600px";
      document.body.appendChild(host);
      const fig = Ranges.draw(host, { unit: "GPa", label: "stiffness", items: [
        { name: "one", value: 90, p25: 70, p75: 99, n: 12 },
        { name: "two", value: 60, p25: 44, p75: 71, n: 8 },
        { name: "three", value: 31, p25: 22, p75: 40, n: 5 },
      ] });
      const out = { cap: !!fig.querySelector(".rng-cap"),
                    grid: fig.querySelectorAll(".rng-grid").length };
      host.remove();
      return out;
    });
    check("a range under two orders is drawn plainly",
      !plain.cap && plain.grid === 0, JSON.stringify(plain));

    const refused = await page.evaluate(() => {
      const host = document.createElement("div");
      document.body.appendChild(host);
      const one = Ranges.draw(host, { unit: "GPa", items: [{ name: "only", value: 5 }] });
      const flat = Ranges.draw(host, { unit: "GPa", items: [
        { name: "a", value: 5 }, { name: "b", value: 5 }] });
      host.remove();
      return { one, flat };
    });
    check("one row, or rows that all read the same, is not a comparison",
      refused.one === null && refused.flat === null, JSON.stringify(refused));
    await page.close();
  }

  /* The ways in that are not a mouse. */
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.on("pageerror", (e) => errors.push("keyboard: " + e.message));
    await ask(page, ASKS[0].q);
    const kb = await page.evaluate(() => {
      const row = document.querySelector(".rng-row");
      row.focus();
      const tip = document.querySelector(".rng .spread-tip");
      return { takes: document.activeElement === row, open: tip && !tip.hidden,
               says: tip ? tip.textContent : "" };
    });
    check("a row can be reached by keyboard and says what a hover says",
      kb.takes && kb.open && /middle value/.test(kb.says), JSON.stringify(kb));
    await page.close();

    const phone = await browser.newPage({ ...devices["iPhone 13"] });
    phone.on("pageerror", (e) => errors.push("touch: " + e.message));
    await ask(phone, ASKS[0].q);
    await phone.waitForTimeout(300);
    // Scrolled to first: this chart sits in the second card, which on a phone
    // is below the fold, and a tap at coordinates nobody can see lands on
    // whatever happens to be there instead.
    const row = phone.locator(".rng-row").nth(2);
    await row.scrollIntoViewIfNeeded();
    await row.tap();
    await sleep(300);
    const tap = await phone.evaluate(() => {
      const tip = document.querySelector(".rng .spread-tip");
      if (!tip) return { open: false };
      const t = tip.getBoundingClientRect(), f = tip.closest(".rng").getBoundingClientRect();
      return { open: !tip.hidden, says: tip.textContent,
               inside: t.left >= f.left - 1 && t.right <= f.right + 1 };
    });
    check("a tap shows the row and leaves it up", tap.open && /middle value/.test(tap.says || ""),
      JSON.stringify(tap));
    check("and the tip stays inside the card", tap.inside, JSON.stringify(tap));
    await phone.close();
  }

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));

  console.log(`\nRanges: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
