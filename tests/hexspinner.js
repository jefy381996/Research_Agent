/* Is the waiting sign the sheet, and does it actually turn?
 *
 * A pulsing round dot is what every application on a screen uses to say
 * "wait", and it says nothing else. The replacement is the arrangement
 * graphene really has - one hexagon with six around it - turning as a
 * structure, with the brightness running round the ring.
 *
 * What is worth testing is not that it looks nice, which a screenshot
 * answers, but the four things that break quietly:
 *   - a dot somewhere was missed and still sits there round and pulsing
 *   - the structure is wrong (not seven cells), so it is just a blob
 *   - it is not actually moving, which no static check would notice
 *   - replacing runs twice and leaves two of them stacked
 *
 * Run against a served instance:  node tests/hexspinner.js [url]
 */
const { chromium } = require("playwright");
const URL = process.argv[2] || "http://127.0.0.1:8099/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, total = 0;
const fails = [];
function check(label, ok, detail) {
  total += 1;
  if (ok) { pass += 1; console.log("  PASS  " + label); }
  else { fails.push(label); console.log("  FAIL  " + label + (detail ? "\n        " + detail : "")); }
}

/* Build a turn the way the agent builds one, without calling the agent. */
const ADD_TURN = () => {
  const turn = document.createElement("div");
  turn.className = "turn";
  turn.innerHTML = `<div class="q"><div class="av">You</div><div class="t">q</div></div>
    <details class="steps" open><summary><span class="sdot live" data-hexspin></span>
      <span class="slabel">Thinking</span></summary><div class="body"></div></details>`;
  document.getElementById("thread").appendChild(turn);
  hexspinAll(turn);
  return turn.querySelectorAll(".hexspin").length;
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 760 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.DATA && window.DATA.rows && window.DATA.rows.length > 0,
    null, { timeout: 90000 });
  await sleep(900);

  /* ── nothing was left behind ───────────────────────────────────────── */
  check("no placeholder dot is left unreplaced",
    await page.evaluate(() => document.querySelectorAll("[data-hexspin]").length) === 0,
    "still marked: " + await page.evaluate(() =>
      [...document.querySelectorAll("[data-hexspin]")].map((e) => e.className).join(", ")));

  /* The voice bar used to carry this spinner. It carries a membrane now -
     a thing that follows the microphone - which says more in that one place
     than "working" did. The spinner belongs where nothing is being heard. */
  check("the voice bar carries a membrane rather than a spinner or a dot",
    await page.evaluate(() => {
      const bar = document.getElementById("vbar");
      return !!bar.querySelector(".vmem .vmem-r")
        && !bar.querySelector(".hexspin") && !bar.querySelector(".vdot");
    }));

  /* Everything below needs something that is actually working, so there has
     to be a turn on the page. */
  check("a turn added after the page loaded gets the structure",
    await page.evaluate(ADD_TURN) === 1);

  /* ── the structure is the unit cell ────────────────────────────────── */
  const shape = await page.evaluate(() => {
    const s = document.querySelector(".hexspin");
    if (!s) return null;
    const cells = s.querySelectorAll(".hexspin-ring .hexspin-cell");
    const mid = s.querySelectorAll(".hexspin-mid polygon");
    const sides = [...s.querySelectorAll("polygon")].map(
      (p) => p.getAttribute("points").trim().split(/\s+/).length);
    return { ring: cells.length, mid: mid.length, sides: [...new Set(sides)] };
  });
  check("six cells around one", shape && shape.ring === 6 && shape.mid === 1,
    JSON.stringify(shape));
  check("every cell has six sides", shape && shape.sides.length === 1 && shape.sides[0] === 6,
    JSON.stringify(shape && shape.sides));

  /* ── it is really turning ──────────────────────────────────────────── */
  const live = await page.evaluate(() => {
    const s = document.querySelector(".hexspin.live .hexspin-ring");
    return s ? getComputedStyle(s).transform : "none";
  });
  await sleep(500);
  const live2 = await page.evaluate(() => {
    const s = document.querySelector(".hexspin.live .hexspin-ring");
    return s ? getComputedStyle(s).transform : "none";
  });
  check("the ring is in a different place half a second later",
    live !== "none" && live !== live2, `${live} -> ${live2}`);

  /* One structure, not all of them: there is a large one on the opening
     screen as well as the small one on a turn, and they are the same
     thing at different sizes. */
  check("the brightness runs round the ring rather than all at once",
    await page.evaluate(() => {
      const one = document.querySelector(".turn .hexspin.live");
      if (!one) return false;
      const cells = [...one.querySelectorAll(".hexspin-cell")];
      const d = cells.map((c) => getComputedStyle(c).animationDelay);
      return new Set(d).size === cells.length && cells.length === 6;
    }));

  /* ── it costs nothing to run ───────────────────────────────────────── */
  const props = await page.evaluate(() => {
    const names = new Set(["hex-turn", "hex-breathe", "hex-light"]);
    const out = [];
    for (const sheet of document.styleSheets) {
      let rules; try { rules = sheet.cssRules; } catch { continue; }
      for (const r of rules) {
        if (r.type !== CSSRule.KEYFRAMES_RULE || !names.has(r.name)) continue;
        for (const k of r.cssRules) {
          for (const p of k.style) out.push(p);
        }
      }
    }
    return [...new Set(out)];
  });
  check("it only moves and fades, so a phone never repaints for it",
    props.length > 0 && props.every((p) => p === "transform" || p === "opacity"),
    props.join(", "));

  /* ── running it twice does not stack two of them ───────────────────── */
  const before = await page.evaluate(() => document.querySelectorAll(".hexspin").length);
  await page.evaluate(() => { hexspinAll(); hexspinAll(); });
  const after = await page.evaluate(() => document.querySelectorAll(".hexspin").length);
  check("running the replacement again changes nothing", before === after,
    `${before} -> ${after}`);

  /* ── it fits where it is put ───────────────────────────────────────── */
  /* The one that sits beside a line of text has to fit beside a line of
     text. The one on the opening screen and the one on the voice stage
     are the subject of their own space and are sized on purpose, so they
     are measured against what holds them rather than against a row. */
  const fits = await page.evaluate(() => {
    const bad = [];
    for (const s of document.querySelectorAll(".hexspin")) {
      const r = s.getBoundingClientRect();
      const host = s.parentElement;
      const row = host.getBoundingClientRect();
      const ownsItsSpace = host.classList.contains("heroorb")
        || host.classList.contains("vstage-orb") || host.classList.contains("rorb");
      if (!ownsItsSpace && r.height > 26) bad.push("too big: " + Math.round(r.height));
      if (row.height && r.height > row.height + 1) {
        bad.push("taller than what holds it: " + Math.round(r.height)
                 + " in " + Math.round(row.height));
      }
    }
    return bad;
  });
  check("it never outgrows what holds it", fits.length === 0, fits.slice(0, 3).join(" | "));

  /* ── somebody who asked for less motion ────────────────────────────── */
  await ctx.close();
  const still = await browser.newContext({ reducedMotion: "reduce" });
  const quiet = await still.newPage();
  await quiet.goto(URL, { waitUntil: "networkidle" });
  await quiet.waitForFunction(() => window.DATA && window.DATA.rows && window.DATA.rows.length > 0,
    null, { timeout: 90000 });
  await sleep(700);
  await quiet.evaluate(ADD_TURN);
  await sleep(200);
  const calm = await quiet.evaluate(() => {
    const s = document.querySelector(".hexspin.live");
    if (!s) return null;
    const ring = s.querySelector(".hexspin-ring");
    const cell = s.querySelector(".hexspin-cell");
    return {
      spins: getComputedStyle(ring).animationName,
      visible: Number(getComputedStyle(cell).opacity),
      drawn: s.getBoundingClientRect().height,
    };
  });
  check("it stops for anyone who asked for less motion",
    calm && calm.spins === "none", JSON.stringify(calm));
  check("but it is still there to be seen",
    calm && calm.visible > 0.3 && calm.drawn > 8, JSON.stringify(calm));

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));

  console.log(`\nSpinner: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
