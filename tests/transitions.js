/* Does changing section look like anything, and does it clean up after itself?
 *
 * Sections used to swap instantly: one display:none off, another on, with a
 * six-pixel fade nobody could see. What replaced it is exfoliation - graphite
 * is layers held together by very little, and graphene is what you get by
 * peeling one off, which is the method that won the prize. So the section you
 * leave comes away over the top while the one you chose drops into registry
 * behind it, travelling the way the sidebar is ordered.
 *
 * The risk in any transition like this is not how it looks. It is the layer
 * left behind: the outgoing section has to be taken out of flow to animate at
 * all, and if it is ever not torn down again it sits over the page as an
 * invisible sheet that eats clicks. That can happen three ways - the
 * animation never starts because the tab is hidden, somebody who asked for
 * less motion gets no animation to end, or a second change arrives before the
 * first has finished - so all three are checked here rather than hoped for.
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
  const peeling = [...document.querySelectorAll(".view.peeling")];
  const shown = [...document.querySelectorAll(".view:not([hidden])")];
  const coming = shown.filter((v) => !v.classList.contains("peeling"));
  const rd = (el) => {
    const m = new DOMMatrix(getComputedStyle(el).transform);
    return { v: el.dataset.view, y: Math.round(m.m42), scale: Math.round(m.a * 1000) / 1000,
             o: Math.round(Number(getComputedStyle(el).opacity) * 100) / 100 };
  };
  return {
    peeling: peeling.map(rd),
    coming: coming.map(rd),
    dir: getComputedStyle(document.getElementById("main")).getPropertyValue("--peel").trim(),
    clickThrough: peeling.map((p) => getComputedStyle(p).pointerEvents),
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
  // The opening sequence is one-shot and deliberately does not peel.
  await page.waitForFunction(() => !document.documentElement.classList.contains("booting"),
    null, { timeout: 10000 });
  await sleep(300);
  await page.addScriptTag({ content: "window.__state = " + STATE.toString() });

  /* ── there is a transition at all ──────────────────────────────────── */
  const down = await page.evaluate(async () => {
    show("notebook");
    await new Promise((r) => setTimeout(r, 30));
    return window.__state();
  });
  check("the section you left is still on screen, over the top",
    down.peeling.length === 1 && down.peeling[0].o > 0.5,
    JSON.stringify(down.peeling));
  check("the one you chose starts off its mark",
    down.coming.length === 1 && Math.abs(down.coming[0].y) > 6
      && down.coming[0].scale < 1, JSON.stringify(down.coming));
  check("and the layer coming away takes no clicks on its way out",
    down.clickThrough.every((p) => p === "none"), JSON.stringify(down.clickThrough));

  /* ── it travels the way the sidebar is ordered ─────────────────────── */
  check("going down the list, the new section rises from below",
    down.dir === "1" && down.coming[0].y > 0, `${down.dir} / ${down.coming[0].y}`);

  await sleep(700);
  const up = await page.evaluate(async () => {
    show("brief");
    await new Promise((r) => setTimeout(r, 30));
    return window.__state();
  });
  check("going back up it comes from above instead",
    up.dir === "-1" && up.coming[0].y < 0, `${up.dir} / ${up.coming[0].y}`);

  /* ── nothing is left behind ────────────────────────────────────────── */
  await sleep(800);
  const settled = await page.evaluate(() => window.__state());
  check("when it has settled there is exactly one section on screen",
    settled.peeling.length === 0 && settled.coming.length === 1,
    JSON.stringify(settled));
  check("and it is sitting square", settled.coming[0].y === 0
    && settled.coming[0].scale === 1 && settled.coming[0].o === 1,
    JSON.stringify(settled.coming));

  /* Changing section four times faster than one transition takes is the
     case that leaves sheets lying about if the teardown is only the
     animation ending. */
  await page.evaluate(async () => {
    for (const v of ["evidence", "properties", "sources", "mydata", "ask"]) {
      show(v);
      await new Promise((r) => setTimeout(r, 40));
    }
  });
  await sleep(900);
  const after = await page.evaluate(() => window.__state());
  check("changing section faster than it can finish leaves nothing behind",
    after.peeling.length === 0 && after.coming.length === 1
      && after.coming[0].v === "ask", JSON.stringify(after));

  /* The hard one: the tab is hidden, so the animation never runs and never
     ends. Only a timer can clear that up. */
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    Object.defineProperty(document, "visibilityState",
      { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    show("properties");
  });
  await sleep(900);
  const unseen = await page.evaluate(() => window.__state());
  check("a change nobody was watching still tears its layer down",
    unseen.peeling.length === 0, JSON.stringify(unseen.peeling));
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    Object.defineProperty(document, "visibilityState",
      { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });

  /* ── the mark in the sidebar travels ───────────────────────────────── */
  const mark = await page.evaluate(async () => {
    const m = document.querySelector(".snav-mark");
    if (!m) return null;
    show("ask");
    await new Promise((r) => setTimeout(r, 500));
    const a = getComputedStyle(m).transform;
    show("notebook");
    await new Promise((r) => setTimeout(r, 500));
    return { marks: document.querySelectorAll(".snav-mark").length,
             a, b: getComputedStyle(m).transform,
             moves: getComputedStyle(m).transitionProperty,
             on: m.classList.contains("on") };
  });
  check("the sidebar keeps one mark, not one per section",
    mark && mark.marks === 1, JSON.stringify(mark));
  check("and it is somewhere else once you have chosen",
    mark && mark.a !== mark.b && mark.on, JSON.stringify(mark));
  /* Changing tab is not an event worth animating - the page arriving is.
     The mark is simply where the chosen section is. */
  check("it gets there without a transition of its own",
    mark && mark.moves === "none", mark && mark.moves);

  /* ── it costs nothing ──────────────────────────────────────────────── */
  const props = await page.evaluate(() => {
    const out = {};
    for (const sheet of document.styleSheets) {
      let rules; try { rules = sheet.cssRules; } catch { continue; }
      for (const r of rules) {
        if (r.type !== CSSRule.KEYFRAMES_RULE || !/^view-(in|out)$/.test(r.name)) continue;
        out[r.name] = [...new Set([].concat(...[...r.cssRules].map((k) => [...k.style])))];
      }
    }
    return out;
  });
  check("both halves of it are transform and opacity only",
    Object.keys(props).length === 2
      && Object.values(props).every((ps) => ps.every((p) => p === "transform" || p === "opacity")),
    JSON.stringify(props));

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));
  await ctx.close();

  /* ── the layer coming away is not the live screen ──────────────────── */
  /* Peeling puts the section being left back on screen so it can animate,
     which makes it a .view that is not hidden - and every helper that folds
     a screen for a phone or explains it in a line asks for exactly that.
     Built the wrong way round, this folded the screen the reader was
     leaving and left the one they chose with its filter rail stacked above
     the data: on a 320px phone the first measurement ended up three and a
     half thousand pixels down.
     tests/layout_audit.js is what catches that, and it catches it every
     time - the regression was reproduced against it deliberately before
     this was written. These two are the cheap version: they say the screen
     you arrived at is the one that got folded, which is the property that
     mattered, without walking nine sizes to find out. */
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
      await new Promise((r) => setTimeout(r, 650));
      const section = document.querySelector(`.view[data-view="${v}"]`);
      const rail = section && section.querySelector(".rail");
      const first = section && section.querySelector(".mcard, .excard, .calc");
      out.push({
        v,
        folded: !rail || rail.classList.contains("folded"),
        hasToggle: !!(section && section.querySelector(".railtoggle")),
        firstCardY: first ? Math.round(first.getBoundingClientRect().top) : null,
      });
    }
    return out;
  });
  check("the section that arrived is the one folded for the phone",
    folded.every((f) => f.folded), JSON.stringify(folded));
  check("and its data starts inside the first screen, not below the fold",
    folded.every((f) => f.firstCardY === null || f.firstCardY < 760),
    JSON.stringify(folded));
  await small.close();

  /* ── somebody who asked for less motion ────────────────────────────── */
  const still = await browser.newContext({ reducedMotion: "reduce",
    viewport: { width: 1280, height: 860 } });
  const quiet = await still.newPage();
  await quiet.goto(URL, { waitUntil: "networkidle" });
  await quiet.waitForFunction(() => window.DATA && window.DATA.rows && window.DATA.rows.length > 0,
    null, { timeout: 90000 });
  await sleep(600);
  await quiet.addScriptTag({ content: "window.__state = " + STATE.toString() });
  await quiet.evaluate(() => { show("sources"); });
  await sleep(500);
  const calm = await quiet.evaluate(() => window.__state());
  check("with motion off the section simply changes, with no layer left over",
    calm.peeling.length === 0 && calm.coming.length === 1
      && calm.coming[0].v === "sources", JSON.stringify(calm));
  check("and it is not animated into place",
    calm.coming[0].y === 0 && calm.coming[0].o === 1, JSON.stringify(calm.coming));

  console.log(`\nTransitions: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
