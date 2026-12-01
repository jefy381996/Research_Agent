/* Is the chart telling the truth, and can everybody read it?
 *
 * The thing this replaced was a linear histogram with a workaround bolted on:
 * thermal conductivity in this library runs from 0.02 to 5,300 W/mK, which on
 * a linear axis is one bar and a blank page, so the old chart threw away the
 * highest and lowest 5% of every property and explained itself in a footnote.
 * A chart that discards its own outliers is the wrong chart for a library
 * whose entire claim is that it shows you the disagreement.
 *
 * So two things are checked here that no screenshot checks.
 *
 * That the scale is chosen by the data. More than two orders of magnitude and
 * it is spaced by factors of ten, with the powers of ten drawn, because
 * saying "logarithmic" in a caption and leaving the middle of the picture
 * unlabelled lets a reader measure by eye and be wrong by a factor of a
 * thousand. Under two orders it is plain, and the gridlines nobody needs are
 * not drawn.
 *
 * That nothing is discarded. The count in the caption is the count in the
 * data, and the ends of the axis are the real minimum and maximum.
 *
 * Then the three ways in, because a chart that only answers a mouse is a
 * chart half the people looking at it cannot read: hover, keyboard focus, and
 * a tap - a finger lifting fires the same event a mouse fires on its way off,
 * so a tap used to show the count and take it away in the same frame. And the
 * table underneath, which is the version that survives a screen reader, a
 * printout and a colourblind reader all at once.
 *
 * Run against a served instance:  node tests/spread.js [url]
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

/* Every shape of answer that ends in a distribution. */
const ASKS = [
  { key: "property",  q: "What is the thermal conductivity of graphene?", log: true },
  { key: "measured",  q: "What is the specific capacity of graphene anodes?", log: true },
  { key: "reference", q: "What is the Young's modulus of graphene?", log: true },
  { key: "calculator", q: "energy density of a 1200 mAh/g anode at 3.7 V", mark: true },
];

async function ask(page, q) {
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.DATA && window.DATA.rows && window.DATA.rows.length > 0,
    null, { timeout: 90000 });
  await page.fill("#ask", q);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1200);
}

/* Everything in here runs in the page, so it carries its own numbers. */
const READ = () => {
  const f = [...document.querySelectorAll(".spread")].pop();
  if (!f) return null;
  const svg = f.querySelector(".spread-svg");
  const vb = svg.getAttribute("viewBox").split(" ").map(Number);
  const r = svg.getBoundingClientRect();
  return {
    cap: f.querySelector(".spread-cap").textContent.replace(/\s+/g, " ").trim(),
    viewBox: vb,
    scaleX: +(r.width / vb[2]).toFixed(4),
    bars: f.querySelectorAll(".spread-bar").length,
    grid: f.querySelectorAll(".spread-grid").length,
    mark: f.querySelectorAll(".spread-mark").length,
    key: !!f.querySelector(".spread-key"),
    table: [...f.querySelectorAll(".spread-table tr")]
      .map((t) => t.innerText.replace(/\s+/g, " ").trim()),
    labs: [...f.querySelectorAll("text")].map((t) => {
      const b = t.getBBox();
      return { s: t.textContent, x: b.x, y: b.y, w: b.width, h: b.height };
    }),
    // Every bar sits on the baseline and none of them touch each other.
    gaps: (() => {
      const xs = [...f.querySelectorAll(".spread-bar")].map((p) => p.getBBox());
      const out = [];
      for (let i = 1; i < xs.length; i++) out.push(+(xs[i].x - (xs[i - 1].x + xs[i - 1].width)).toFixed(2));
      return out;
    })(),
    fits: Math.round(r.width) <= Math.round(f.getBoundingClientRect().width) + 1,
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

  /* ── every answer that ends in numbers, at two widths ───────────────── */
  for (const [name, w, h] of [["desktop", 1280, 900], ["phone", 390, 844]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));

    for (const a of ASKS) {
      await ask(page, a.q);
      const info = await page.evaluate(READ);
      if (!info) { check(`${a.key} @ ${name}: a chart is drawn`, false, "none found"); continue; }

      check(`${a.key} @ ${name}: a chart is drawn`, info.bars >= 4, `${info.bars} bars`);
      check(`${a.key} @ ${name}: drawn at the width it occupies`,
        Math.abs(info.scaleX - 1) <= 0.02 && info.fits,
        `scale ${info.scaleX}, fits ${info.fits}`);
      check(`${a.key} @ ${name}: no lettering collides`,
        labelsClear(info) === null, labelsClear(info) || "");
      check(`${a.key} @ ${name}: the bars are separated by surface, not by a border`,
        info.gaps.length === 0 || info.gaps.every((g) => g >= 1.5),
        `gaps ${[...new Set(info.gaps)].join(",")}`);
      check(`${a.key} @ ${name}: the band says in words what it is`, info.key);

      if (a.log) {
        check(`${a.key} @ ${name}: a range of orders is spaced by factors of ten`,
          /factors of ten/.test(info.cap), info.cap.slice(0, 70));
        check(`${a.key} @ ${name}: and the powers of ten are drawn, not just named`,
          info.grid >= 2, `${info.grid} drawn`);
      }
      if (a.mark) {
        check(`${a.key} @ ${name}: the reader's own figure is on the chart`,
          info.mark === 1 && info.labs.some((l) => /^yours /.test(l.s)),
          JSON.stringify(info.labs.map((l) => l.s)));
      }

      /* Nothing discarded. Every bar says how many measurements it holds,
         so they are added up and compared with the count in the caption: if
         a value had fallen outside the axis, or been trimmed off an end to
         keep the middle readable, the two would not agree. And the numbers
         written at the ends of the axis are checked against the ones in the
         table underneath, which is where the real minimum and maximum are. */
      const sums = await page.evaluate(() => {
        const f = [...document.querySelectorAll(".spread")].pop();
        const held = [...f.querySelectorAll(".spread-bar")]
          .reduce((n, b) => n + Number((b.dataset.note.match(/^([\d,]+) /) || [])[1]
            .replace(/,/g, "")), 0);
        const d = f.querySelector(".spread-table");
        const cell = (re) => ([...d.querySelectorAll("tr")]
          .find((r) => re.test(r.textContent)) || { textContent: "" })
          .textContent.replace(/\s+/g, " ").trim();
        // The two ends of the axis, which are not the powers of ten between them.
        const foot = [...f.querySelectorAll("text")]
          .filter((t) => (t.getAttribute("class") || "") === "spread-lab");
        return { held, lowest: cell(/Lowest/), highest: cell(/Highest/),
                 ends: [foot[0] && foot[0].textContent,
                        foot[foot.length - 1] && foot[foot.length - 1].textContent] };
      });
      const said = Number((info.cap.match(/What ([\d,]+) published/) || [])[1]
        .replace(/,/g, ""));
      check(`${a.key} @ ${name}: every measurement is on the chart`,
        sums.held === said, `bars hold ${sums.held}, caption says ${said}`);
      check(`${a.key} @ ${name}: the axis ends at the real lowest and highest`,
        sums.lowest.includes(sums.ends[0]) && sums.highest.includes(sums.ends[1].split(" ")[0]),
        `drawn ${sums.ends.join(" .. ")} | table ${sums.lowest} .. ${sums.highest}`);
    }
    await page.close();
  }

  /* ── a plain range gets a plain axis ────────────────────────────────── */
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(URL, { waitUntil: "networkidle" });
    const plain = await page.evaluate(() => {
      const host = document.createElement("div");
      host.style.width = "600px";
      document.body.appendChild(host);
      const values = [];
      for (let i = 0; i < 200; i++) values.push(40 + (i % 50) * 1.2);   // 40..99
      const fig = Spread.draw(host, { values, min: 40, max: 99, median: 70,
        p25: 55, p75: 85, unit: "GPa", label: "stiffness" });
      const out = { cap: fig.querySelector(".spread-cap").textContent,
                    grid: fig.querySelectorAll(".spread-grid").length };
      host.remove();
      return out;
    });
    check("a range under two orders is drawn plainly",
      !/factors of ten/.test(plain.cap) && plain.grid === 0, JSON.stringify(plain));

    /* And three points are not a distribution. */
    const refused = await page.evaluate(() => {
      const host = document.createElement("div");
      document.body.appendChild(host);
      const a = Spread.draw(host, { values: [1, 2, 3], min: 1, max: 3, median: 2, p25: 1, p75: 3 });
      const b = Spread.draw(host, { values: [7, 7, 7, 7, 7], min: 7, max: 7, median: 7, p25: 7, p75: 7 });
      host.remove();
      return { three: a, flat: b };
    });
    check("three readings are not drawn as a distribution",
      refused.three === null && refused.flat === null, JSON.stringify(refused));
    await page.close();
  }

  /* ── the three ways in ──────────────────────────────────────────────── */
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.on("pageerror", (e) => errors.push("keyboard: " + e.message));
    await ask(page, ASKS[0].q);
    const kb = await page.evaluate(() => {
      const bar = document.querySelector(".spread-bar");
      bar.focus();
      const tip = document.querySelector(".spread-tip");
      return { takes: document.activeElement === bar, open: !tip.hidden,
               says: tip.textContent,
               lit: bar.closest(".spread-barg").classList.contains("is-on") };
    });
    check("a bar can be reached by keyboard and says the same as a hover",
      kb.takes && kb.open && /measurement/.test(kb.says) && kb.lit, JSON.stringify(kb));

    const table = await page.evaluate(() => {
      const d = document.querySelector(".spread-table");
      d.open = true;
      return [...d.querySelectorAll("tr")].map((r) => r.innerText.replace(/\s+/g, " ").trim());
    });
    check("every number in the picture is also in words",
      table.length >= 6 && /Lowest/.test(table[0]) && /Highest/.test(table[4]),
      JSON.stringify(table.slice(0, 2)));
    await page.close();

    const phone = await browser.newPage({ ...devices["iPhone 13"] });
    phone.on("pageerror", (e) => errors.push("touch: " + e.message));
    await ask(phone, ASKS[0].q);
    await phone.waitForTimeout(300);
    // Scrolled to first: an answer grows and shrinks above this chart, so a
    // tap at fixed coordinates lands on whatever is there instead.
    const bar = phone.locator(".spread-hit").nth(8);
    await bar.scrollIntoViewIfNeeded();
    await bar.tap();
    await sleep(300);
    const tap = await phone.evaluate(() => {
      const tip = document.querySelector(".spread-tip");
      const t = tip.getBoundingClientRect();
      const f = tip.closest(".spread").getBoundingClientRect();
      return { open: !tip.hidden, says: tip.textContent,
               inside: t.left >= f.left - 1 && t.right <= f.right + 1 };
    });
    check("a tap shows the count and leaves it up", tap.open && /measurement/.test(tap.says),
      JSON.stringify(tap));
    check("and the tip stays inside the card", tap.inside, JSON.stringify(tap));
    await phone.close();
  }

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));

  console.log(`\nSpread: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
