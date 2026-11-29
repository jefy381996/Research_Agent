/* Does the voice bar show anything, and is it showing the truth?
 *
 * "It can hear you" is a question people ask of every voice interface and
 * almost none of them answer. A ring that pulses on a timer answers it with
 * a lie: it looks exactly the same whether the microphone is working, muted,
 * or pointed at a silent room. So the thing worth testing is not that the
 * membrane moves - a screenshot shows that - but that it moves BECAUSE of
 * the microphone, and stops when the microphone does.
 *
 * It is driven here by handing it a level that the test controls, which is
 * exactly how the application drives it, and then measuring the rings on
 * screen. A membrane wired to nothing passes every other check and fails
 * these.
 *
 * The modes are the other half. A graphene drumhead is not a string: its
 * modes are 1, 1.593, 2.136, 2.296, 2.917 - zeros of Bessel functions, not
 * whole numbers - and if those ever became harmonics the thing would read as
 * a pulse rather than a sheet, which is the entire visual idea.
 *
 * Run against a served instance:  node tests/membrane.js [url]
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

/* The total size of the rings on screen, which is what a person sees. */
const SPREAD = () => {
  let sum = 0;
  for (const r of document.querySelectorAll("#vmem .vmem-r")) {
    const m = new DOMMatrix(getComputedStyle(r).transform);
    sum += Math.hypot(m.a, m.b) * Number(getComputedStyle(r).opacity);
  }
  return Math.round(sum * 1000) / 1000;
};

const open = () => {
  const bar = document.getElementById("vbar");
  bar.hidden = false;
  window.__m = Membrane.mount(document.getElementById("vmem"));
  return !!window.__m;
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
  await sleep(500);

  /* ── it exists, and it is a membrane ───────────────────────────────── */
  check("the module is there", await page.evaluate(() => typeof window.Membrane === "object"));
  check("the bar builds it without being asked twice", await page.evaluate(open));

  const rings = await page.evaluate(() => [...document.querySelectorAll("#vmem .vmem-r")]
    .map((r) => ({
      g: parseFloat(getComputedStyle(r).getPropertyValue("--g")),
      lag: getComputedStyle(r).getPropertyValue("--lag").trim(),
      sides: r.querySelector("polygon").getAttribute("points").trim().split(/\s+/).length,
    })));
  check("there are five rings, one per mode", rings.length === 5, JSON.stringify(rings));
  check("every ring is a hexagon", rings.every((r) => r.sides === 6),
    JSON.stringify(rings.map((r) => r.sides)));

  /* A drumhead is not a string. If these ever came out as whole-number
     ratios the picture would be a pulse, not a sheet. */
  const modes = await page.evaluate(() => window.Membrane.MODES);
  check("the modes are a drumhead's, not a string's",
    modes.length === 5 && modes[0] === 1
      && modes.slice(1).every((m) => Math.abs(m - Math.round(m)) > 0.05),
    JSON.stringify(modes));
  check("the middle of the sheet moves furthest, as a drumhead does",
    rings.every((r, i) => i === 0 || r.g < rings[i - 1].g),
    JSON.stringify(rings.map((r) => r.g)));
  check("and the higher modes settle faster",
    rings.every((r, i) => i === 0 || parseInt(r.lag, 10) < parseInt(rings[i - 1].lag, 10)),
    JSON.stringify(rings.map((r) => r.lag)));

  /* ── it follows the microphone ─────────────────────────────────────── */
  await page.evaluate(() => {
    window.__lvl = 0;
    window.__m.state("listening", () => window.__lvl);
  });
  await sleep(500);
  const quiet = await page.evaluate(SPREAD);

  await page.evaluate(() => { window.__lvl = 0.18; });
  await sleep(700);
  const loud = await page.evaluate(SPREAD);
  check("speaking at it opens the rings", loud > quiet * 1.15,
    `silent ${quiet} -> loud ${loud}`);

  await page.evaluate(() => { window.__lvl = 0; });
  await sleep(1400);
  const settled = await page.evaluate(SPREAD);
  check("and they settle again when the room goes quiet", settled < loud * 0.9,
    `loud ${loud} -> settled ${settled}`);

  /* A sheet responds at once and rings down slowly, so the two directions
     must not take the same time. */
  await page.evaluate(() => { window.__lvl = 0.2; });
  await sleep(120);
  const risingAt = await page.evaluate(() => window.__m.level());
  await page.evaluate(() => { window.__lvl = 0; });
  await sleep(120);
  const fallingAt = await page.evaluate(() => window.__m.level());
  check("it rises faster than it falls, the way a struck sheet does",
    risingAt > 0.15 && fallingAt > 0.15,
    `after 120ms up: ${risingAt}, after 120ms down from ~1: ${fallingAt}`);

  /* ── the states are different pictures ─────────────────────────────── */
  const states = {};
  for (const s of ["listening", "speaking", "thinking"]) {
    await page.evaluate((x) => window.__m.state(x, x === "listening" ? () => 0 : null), s);
    await sleep(250);
    states[s] = await page.evaluate(() => ({
      at: document.getElementById("vmem").dataset.state,
      anim: [...new Set([...document.querySelectorAll("#vmem .vmem-r")]
        .map((r) => getComputedStyle(r).animationName))],
    }));
  }
  check("listening is driven, not animated", states.listening.anim.every((a) => a === "none"),
    JSON.stringify(states.listening));
  check("speaking rings on its own",
    states.speaking.anim.some((a) => a !== "none"), JSON.stringify(states.speaking));
  check("working it out is its own picture again",
    states.thinking.anim.some((a) => a !== "none")
      && states.thinking.anim.join() !== states.speaking.anim.join(),
    JSON.stringify([states.thinking, states.speaking]));

  /* ── it stops ──────────────────────────────────────────────────────── */
  await page.evaluate(() => { window.__lvl = 0.3; window.__m.state("listening", () => window.__lvl); });
  await sleep(400);
  await page.evaluate(() => window.__m.stop());
  await sleep(400);
  const after = await page.evaluate(() => ({
    level: window.__m.level(),
    at: document.getElementById("vmem").dataset.state,
  }));
  check("stopping it stops the following, not just the picture",
    after.level === 0 && after.at === "off", JSON.stringify(after));

  /* A page that keeps reading the microphone after the conversation ends
     is the visual half of not giving the device back. */
  const stillReading = await page.evaluate(async () => {
    let reads = 0;
    window.__m.state("listening", () => { reads += 1; return 0.2; });
    await new Promise((r) => setTimeout(r, 300));
    window.__m.stop();
    const at = reads;
    await new Promise((r) => setTimeout(r, 400));
    return reads - at;
  });
  check("and it reads the microphone no more once it is stopped",
    stillReading === 0, `${stillReading} read(s) after stop`);

  /* ── the rings are moved, not drawn ────────────────────────────────── */
  check("the bar draws no canvas",
    await page.evaluate(() => document.querySelectorAll("#vbar canvas").length) === 0);
  const props = await page.evaluate(() => {
    const out = {};
    for (const sheet of document.styleSheets) {
      let rules; try { rules = sheet.cssRules; } catch { continue; }
      for (const r of rules) {
        if (r.type !== CSSRule.KEYFRAMES_RULE || !r.name.startsWith("vmem-")) continue;
        out[r.name] = [...new Set([].concat(...[...r.cssRules].map((k) => [...k.style])))];
      }
    }
    return out;
  });
  check("and everything it does is a transform or a fade",
    Object.keys(props).length >= 2
      && Object.values(props).every((ps) => ps.every((p) => p === "transform" || p === "opacity")),
    JSON.stringify(props));

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));

  /* ── somebody who asked for less motion ────────────────────────────── */
  await ctx.close();
  const still = await browser.newContext({ reducedMotion: "reduce",
    viewport: { width: 1000, height: 760 } });
  const calmPage = await still.newPage();
  await calmPage.goto(URL, { waitUntil: "networkidle" });
  await calmPage.waitForFunction(() => window.DATA && window.DATA.rows && window.DATA.rows.length > 0,
    null, { timeout: 90000 });
  await sleep(400);
  await calmPage.evaluate(open);
  await calmPage.evaluate(() => window.__m.state("speaking"));
  await sleep(300);
  const calm = await calmPage.evaluate(() => ({
    anim: [...new Set([...document.querySelectorAll("#vmem .vmem-r")]
      .map((r) => getComputedStyle(r).animationName))],
    visible: [...document.querySelectorAll("#vmem .vmem-r")]
      .every((r) => Number(getComputedStyle(r).opacity) > 0.1),
  }));
  check("nothing rings for anyone who asked for less motion",
    calm.anim.every((a) => a === "none"), JSON.stringify(calm));
  check("but the sheet is still drawn", calm.visible, JSON.stringify(calm));

  console.log(`\nMembrane: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
