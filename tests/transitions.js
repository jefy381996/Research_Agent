/* Changing section, and what has to be true afterwards.
 *
 * There was an animation here once: the section being left peeled away over
 * the top while the one chosen dropped in behind it. It is gone, because a
 * section is a place and not an event - sliding one up as another drops in
 * reads as the page stretching, and it is in the way of somebody who is
 * simply looking for the measurements screen.
 *
 * What is left is worth checking anyway, because the things that broke while
 * that animation existed were never the animation. They were the state it
 * left behind: a layer still on screen, the wrong section folded for a
 * phone, a mark in two places at once. None of those show up in a
 * screenshot and all of them are cheap to reintroduce.
 *
 * Run against a served instance:  node tests/transitions.js [url]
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

const STATE = () => {
  const shown = [...document.querySelectorAll(".view:not([hidden])")];
  return {
    shown: shown.map((v) => v.dataset.view),
    anim: shown.map((v) => getComputedStyle(v).animationName),
    offset: shown.map((v) => Math.round(new DOMMatrix(getComputedStyle(v).transform).m42)),
    opacity: shown.map((v) => Math.round(Number(getComputedStyle(v).opacity) * 100) / 100),
  };
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.DATA && window.DATA.rows && window.DATA.rows.length > 0,
    null, { timeout: 90000 });
  await page.waitForFunction(() => !document.documentElement.classList.contains("booting"),
    null, { timeout: 10000 });
  await sleep(300);
  await page.addScriptTag({ content: "window.__state = " + STATE.toString() });

  /* ── it just changes ───────────────────────────────────────────────── */
  const at = await page.evaluate(async () => {
    show("notebook");
    await new Promise((r) => setTimeout(r, 30));
    return window.__state();
  });
  check("the section you chose is there at once, with nothing running",
    at.shown.length === 1 && at.shown[0] === "notebook"
      && at.anim[0] === "none", JSON.stringify(at));
  check("and it is sitting square, not arriving from somewhere",
    at.offset[0] === 0 && at.opacity[0] === 1, JSON.stringify(at));

  /* ── nothing is left behind ────────────────────────────────────────── */
  await page.evaluate(async () => {
    for (const v of ["evidence", "properties", "sources", "mydata", "ask"]) {
      show(v);
      await new Promise((r) => setTimeout(r, 30));
    }
  });
  await sleep(400);
  const after = await page.evaluate(() => window.__state());
  check("changing section five times fast leaves exactly one on screen",
    after.shown.length === 1 && after.shown[0] === "ask", JSON.stringify(after));
  check("and no layer from the old animation survives anywhere",
    await page.evaluate(() => document.querySelectorAll(".view.peeling").length) === 0);

  /* ── the mark is simply where the selection is ─────────────────────── */
  const mark = await page.evaluate(async () => {
    show("ask");
    await new Promise((r) => setTimeout(r, 200));
    const m = document.querySelector(".snav-mark");
    if (!m) return null;
    const a = getComputedStyle(m).transform;
    show("notebook");
    await new Promise((r) => setTimeout(r, 200));
    return { marks: document.querySelectorAll(".snav-mark").length,
             moved: a !== getComputedStyle(m).transform,
             travels: getComputedStyle(m).transitionProperty,
             on: m.classList.contains("on") };
  });
  check("the sidebar keeps one mark, not one per section",
    mark && mark.marks === 1, JSON.stringify(mark));
  check("it is somewhere else once you have chosen", mark && mark.moved && mark.on,
    JSON.stringify(mark));
  check("and it gets there without travelling", mark && mark.travels === "none",
    mark && mark.travels);

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));
  await ctx.close();

  /* ── the section that arrived is the one folded for the phone ──────────
     This is the one that actually bit. While the old animation existed the
     section being left was put back on screen so it could move, which made
     it a view that was not hidden - and every helper that folds a screen
     for a phone asks for exactly that, taking the first in document order.
     So the screen being left got folded and the one chosen kept its filter
     rail stacked above the data: on a 320px phone the first measurement
     ended up three and a half thousand pixels down. */
  const small = await browser.newContext({
    viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true });
  const phone = await small.newPage();
  await phone.goto(URL, { waitUntil: "networkidle" });
  await phone.waitForFunction(() => window.DATA && window.DATA.rows && window.DATA.rows.length > 0,
    null, { timeout: 90000 });
  await sleep(700);
  const folded = await phone.evaluate(async () => {
    const out = [];
    for (const v of ["evidence", "properties", "explore"]) {
      show(v);
      await new Promise((r) => setTimeout(r, 500));
      const section = document.querySelector(`.view[data-view="${v}"]`);
      const rail = section && section.querySelector(".rail");
      const first = section && section.querySelector(".mcard, .excard, .calc");
      out.push({ v, folded: !rail || rail.classList.contains("folded"),
                 firstCardY: first ? Math.round(first.getBoundingClientRect().top) : null });
    }
    return out;
  });
  check("the section that arrived is the one folded for the phone",
    folded.every((f) => f.folded), JSON.stringify(folded));
  check("and its data starts inside the first screen",
    folded.every((f) => f.firstCardY === null || f.firstCardY < 760),
    JSON.stringify(folded));
  await small.close();

  /* ── and none of it moves for anyone who asked for less motion ─────── */
  const still = await browser.newContext({ reducedMotion: "reduce",
    viewport: { width: 1280, height: 860 } });
  const quiet = await still.newPage();
  await quiet.goto(URL, { waitUntil: "networkidle" });
  await quiet.waitForFunction(() => window.DATA && window.DATA.rows && window.DATA.rows.length > 0,
    null, { timeout: 90000 });
  await sleep(600);
  await quiet.addScriptTag({ content: "window.__state = " + STATE.toString() });
  await quiet.evaluate(() => { show("sources"); });
  await sleep(300);
  const calm = await quiet.evaluate(() => window.__state());
  check("with motion off it is the same, one section and no leftovers",
    calm.shown.length === 1 && calm.shown[0] === "sources"
      && calm.offset[0] === 0 && calm.opacity[0] === 1, JSON.stringify(calm));

  console.log(`\nChanging section: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
