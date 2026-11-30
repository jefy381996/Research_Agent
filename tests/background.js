/* Does the background ever stutter, and is there anything to look at?
 *
 * "It shows with pauses" had two causes, and neither is visible in a
 * screenshot. The sheet was laid down two columns of hexagons per frame, so
 * you watched it arrive over a second; and every time the twist moved - which
 * was continuously - a full-screen canvas was cleared, blitted, stroked and
 * veiled again. Both are repaints, and a repaint is the only thing in a
 * background that can stutter.
 *
 * So the thing to test is not how it looks. It is that after start-up the
 * page never draws anything again: every frame of motion is a transform the
 * compositor already knows how to do. That is checked by counting the draw
 * calls themselves, which is the only way to catch a repaint creeping back in
 * one declaration at a time.
 *
 * The rest is the seam. Sliding one sheet over another by exactly one lattice
 * vector leaves the two in the same arrangement they started in, which is why
 * the loop can run forever without a jump - and is also why a round number
 * typed into the stylesheet instead of the real vector would put a visible
 * tick in the background every seventy-one seconds.
 *
 * Run against a served instance:  node tests/background.js [url]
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

/* Count every call that puts ink on a canvas, before any page script runs. */
const COUNT_PAINTS = () => {
  window.__paint = { calls: 0, by: {} };
  const P = CanvasRenderingContext2D.prototype;
  for (const name of ["stroke", "fill", "fillRect", "drawImage", "clearRect",
                      "strokeRect", "fillText", "putImageData"]) {
    const original = P[name];
    if (typeof original !== "function") continue;
    P[name] = function (...args) {
      window.__paint.calls += 1;
      window.__paint.by[name] = (window.__paint.by[name] || 0) + 1;
      return original.apply(this, args);
    };
  }
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  const longTasks = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  await page.addInitScript(COUNT_PAINTS);
  await page.addInitScript(() => {
    window.__long = [];
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) window.__long.push(Math.round(e.duration));
    }).observe({ entryTypes: ["longtask"] });
  });
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.DATA && window.DATA.rows && window.DATA.rows.length > 0,
    null, { timeout: 90000 });
  // The sheets are laid down at idle, so give them room to have been.
  await page.waitForFunction(() => document.getElementById("lattice")
    .classList.contains("lat-on"), null, { timeout: 20000 });
  await sleep(600);

  /* ── it is actually there ──────────────────────────────────────────── */
  const built = await page.evaluate(() => ({
    canvases: document.querySelectorAll("#lattice canvas").length,
    flakes: document.querySelectorAll("#lattice .lat-flake").length,
    twist: window.Lattice && Lattice.twist(),
    beat: window.Lattice && Math.round(Lattice.periodOf(Lattice.twist())),
    w: document.querySelector("#lattice canvas").getBoundingClientRect().width,
  }));
  check("two sheets, not one", built.canvases === 2, JSON.stringify(built));
  check("there are loose flakes in front of them", built.flakes >= 4, String(built.flakes));
  check("the sheets are turned against each other",
    built.twist > 0.5 && built.twist < 15, String(built.twist));
  check("the beat is big enough to see and small enough to repeat",
    built.beat > 120 && built.beat < 420, built.beat + "px across a 1280px screen");
  check("the sheets cover the window", built.w >= 1280, String(Math.round(built.w)));

  /* ── the painting is over ──────────────────────────────────────────── */
  const atRest = await page.evaluate(() => window.__paint.calls);
  check("the sheets were painted at all", atRest > 0, String(atRest));
  await sleep(3500);
  const later = await page.evaluate(() => window.__paint.calls);
  check("and nothing is painted again, ever", later === atRest,
    `${later - atRest} more draw calls in three and a half seconds: `
    + JSON.stringify(await page.evaluate(() => window.__paint.by)));

  /* Scrolling and changing section used to repaint it. They are slides now. */
  await page.evaluate(() => {
    const el = document.querySelector(".view:not([hidden]) .mid, .view:not([hidden]) .scroll");
    if (el) { el.scrollTop = 220; el.dispatchEvent(new Event("scroll", { bubbles: true })); }
  });
  await sleep(500);
  const beforeSection = await page.evaluate(() => window.__paint.calls);
  check("reading down the page does not repaint it", beforeSection === atRest,
    `${beforeSection - atRest} draw calls`);

  const moved = await page.evaluate(() => {
    const before = document.querySelector(".lat-reg").style.transform;
    show("concept");
    return { before, after: document.querySelector(".lat-reg").style.transform };
  });
  await sleep(500);
  check("changing section does not repaint it",
    await page.evaluate(() => window.__paint.calls) === atRest);
  check("but it does re-register the sheets", moved.before !== moved.after,
    JSON.stringify(moved));

  /* The application's own start-up has two blocks of its own - parsing the
     library and building the first screen - and they are there whether this
     file runs or not, so counting long tasks measures them and not this.
     What this owns is the size of the pieces it cuts its work into, and a
     piece longer than a frame is a dropped frame wherever it lands. */
  const worst = await page.evaluate(() => Lattice.worstChunk());
  check("no single piece of the sheet takes longer than a frame",
    worst > 0 && worst < 16, worst + "ms for the longest piece");
  check("and nothing anywhere blocked the page for a quarter of a second",
    await page.evaluate(() => window.__long.filter((d) => d > 250).length) === 0,
    JSON.stringify(await page.evaluate(() => window.__long)));

  /* ── the loop is seamless ──────────────────────────────────────────── */
  const seam = await page.evaluate(() => {
    const host = document.getElementById("lattice");
    const s = getComputedStyle(host);
    const read = (n) => parseFloat(s.getPropertyValue(n));
    const v = Lattice.vectors();
    const near = (a, b) => Math.abs(a - b) < 0.05;
    return {
      matches: near(read("--v1x"), v.v1.x) && near(read("--v1y"), v.v1.y)
            && near(read("--v2x"), v.v2.x) && near(read("--v2y"), v.v2.y),
      css: [read("--v1x"), read("--v1y"), read("--v2x"), read("--v2y")],
      js: [v.v1.x, v.v1.y, v.v2.x, v.v2.y],
    };
  });
  check("the slide the stylesheet runs is the real lattice vector",
    seam.matches, JSON.stringify(seam));

  const vectorsAreLattice = await page.evaluate(() => {
    /* Each slide must map the sheet onto itself, or the loop ticks. Both
       vectors are checked against the sheet's own basis, turned with it. */
    const v = Lattice.vectors();
    const t = Lattice.twist() * Math.PI / 180;
    const A = Lattice.bond();
    const basis = [[0, Math.sqrt(3) * A], [1.5 * A, Math.sqrt(3) * A / 2]];
    const turned = basis.map(([x, y]) =>
      [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)]);
    const whole = (p) => {
      // solve p = m*b0 + n*b1 and check m, n came out whole
      const [b0, b1] = turned;
      const det = b0[0] * b1[1] - b0[1] * b1[0];
      const m = (p[0] * b1[1] - p[1] * b1[0]) / det;
      const n = (b0[0] * p[1] - b0[1] * p[0]) / det;
      return Math.abs(m - Math.round(m)) < 1e-6 && Math.abs(n - Math.round(n)) < 1e-6;
    };
    return whole([v.v1.x, v.v1.y]) && whole([v.v2.x, v.v2.y]);
  });
  check("and that vector really does put the sheet back where it started",
    vectorsAreLattice);

  /* ── everything that moves is a transform ──────────────────────────── */
  const props = await page.evaluate(() => {
    const out = {};
    for (const sheet of document.styleSheets) {
      let rules; try { rules = sheet.cssRules; } catch { continue; }
      for (const r of rules) {
        if (r.type !== CSSRule.KEYFRAMES_RULE || !r.name.startsWith("lat-")) continue;
        out[r.name] = [...new Set([].concat(...[...r.cssRules].map((k) => [...k.style])))];
      }
    }
    return out;
  });
  /* The sheets are a texture, not an event. They were given a slow drift
     and a breath, and both were taken out again: with writing over the top
     of it, anything moving back there is something competing with the
     thing being read. What is left is painted twice and then still. */
  const names = Object.keys(props);
  check("nothing in the background runs on a loop any more",
    names.length === 0, JSON.stringify(names));
  check("and nothing on screen is animating it either",
    await page.evaluate(() => [...document.querySelectorAll("#lattice, #lattice *")]
      .every((e) => getComputedStyle(e).animationName === "none")));

  /* ── it stands down when it cannot be seen ─────────────────────────── */
  const hidden = await page.evaluate(() => {
    show("evidence");
    const host = document.getElementById("lattice");
    return {
      gone: getComputedStyle(host).display === "none",
      still: host.classList.contains("lat-still"),
    };
  });
  check("behind a screen of data it is not drawn at all", hidden.gone,
    JSON.stringify(hidden));
  check("and its animations are stopped, not merely invisible", hidden.still);

  await page.evaluate(() => { show("ask"); });
  await sleep(300);
  const back = await page.evaluate(() => {
    const host = document.getElementById("lattice");
    return { shown: getComputedStyle(host).display !== "none",
             running: !host.classList.contains("lat-still") };
  });
  check("coming back to the opening screen starts it again",
    back.shown && back.running, JSON.stringify(back));

  const whileAnswering = await page.evaluate(() => {
    Lattice.cover(true);
    return getComputedStyle(document.getElementById("lattice")).display === "none";
  });
  check("an answer on screen stands it down", whileAnswering);
  await page.evaluate(() => Lattice.cover(false));

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));

  /* ── somebody who asked for less motion ────────────────────────────── */
  await ctx.close();
  const still = await browser.newContext({ reducedMotion: "reduce",
    viewport: { width: 1280, height: 800 } });
  const quiet = await still.newPage();
  await quiet.goto(URL, { waitUntil: "networkidle" });
  await quiet.waitForFunction(() => window.DATA && window.DATA.rows && window.DATA.rows.length > 0,
    null, { timeout: 90000 });
  await quiet.waitForFunction(() => document.getElementById("lattice")
    .classList.contains("lat-on"), null, { timeout: 20000 });
  await sleep(400);
  const calm = await quiet.evaluate(() => {
    const moving = [...document.querySelectorAll("#lattice .lat-d1, #lattice .lat-d2, "
      + "#lattice .lat-flake, #lattice .lat-flake-spin")]
      .map((e) => getComputedStyle(e).animationName);
    return {
      moving: [...new Set(moving)],
      drawn: document.querySelectorAll("#lattice canvas").length,
      visible: Number(getComputedStyle(document.getElementById("lattice")).opacity),
    };
  });
  check("nothing in it moves for anyone who asked for less motion",
    calm.moving.every((n) => n === "none"), JSON.stringify(calm));
  check("but the sheets are still there to be seen",
    calm.drawn === 2 && calm.visible > 0.9, JSON.stringify(calm));

  console.log(`\nBackground: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
