/* What the interface costs to look at, on a phone that is not fast.
 *
 * Animation is the one part of this project where "it feels fine" is a lie
 * told by a fast machine. The background lattice redraws every bond and every
 * node sixty times a second; on a desktop that is invisible and on a cheap
 * phone it is the whole budget. So this throttles the processor to something
 * like a mid-range phone, sits on each screen doing nothing, and measures
 * what the page spends while the user is simply reading.
 *
 * Three numbers matter, and the third is the one that is felt:
 *
 *   long tasks   - stretches over 50ms where the page cannot respond to a tap
 *   p95 frame    - the slow frames, not the average, because the average
 *                  hides every stutter that is actually noticed
 *   janky        - share of frames that missed 60fps
 *
 * Run against a served instance:  node tests/frame_cost.js [url] [--budget]
 * With --budget it exits non-zero if a screen is over the limits below, which
 * is how this becomes a test rather than a report.
 */
const { chromium } = require("playwright");

const URL = process.argv[2] && !process.argv[2].startsWith("--")
  ? process.argv[2] : "http://127.0.0.1:8080/";
const BUDGET = process.argv.includes("--budget");
const THROTTLE = 4;            // roughly a mid-range phone against this box
const SAMPLE_MS = 4000;
const SETTLE_MS = 1800;        // let boot animations finish first

// What a screen is allowed to cost while the reader is doing nothing.
// A frame at 60fps is 16.667ms and the clock jitters either side of it, so
// "slower than 16.7" counted half of a perfectly smooth page as dropped. A
// frame is late when it has missed its budget by half again.
const LATE = 25;
/* What to fail on, and what to merely report.
   Repeated runs of identical code on this box gave between 11% and 30%
   late frames, while the median never moved off 16.7ms and long tasks
   stayed at zero. The tail is measuring the machine - other work on the
   same host - more than it is measuring the page, so gating on it tightly
   would fail builds for reasons nobody can act on.
   So the gates are the two numbers that held still (a 60fps median, and
   stretches long enough to swallow a tap), plus a late-frame ceiling set
   loosely enough to be noise-proof and still catch what this exists to
   catch: before the background was rewritten, these screens ran at a
   33.3ms median with 74-84% of frames late and a 152ms stall. */
const LIMITS = { longTasks: 2, p95: 34, median: 20, late: 0.40 };

// Navigated by calling the app's own switcher rather than clicking: on a
// phone the navigation lives in a drawer, and opening it would measure the
// drawer rather than the screen.
const SCREENS = ["home", "evidence", "properties"];
const VIEW_OF = { home: "ask", evidence: "evidence", properties: "properties" };

const PROBE = `
  window.__frames = [];
  window.__long = [];
  (function sample(prev) {
    requestAnimationFrame((t) => {
      if (prev) window.__frames.push(t - prev);
      sample(t);
    });
  })(0);
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__long.push(e.duration);
    }).observe({ entryTypes: ["longtask"] });
  } catch (e) {}
`;

const pct = (xs, p) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))];
};

/* Two sizes of screen, because for a long time this only ever measured a
   390px phone - and a full-screen background costs in proportion to the
   screen it covers, so the desktop case was invisible. It was 50ms a frame
   there, and had been for as long as there was a background at all.

   That number is reported but gated loosely, and the reason is worth
   writing down rather than quietly tuning around: profiling it attributes
   0.5% of samples to this application's JavaScript and the rest to the
   browser's own rasterising, and this container has no graphics card. An
   empty full-screen canvas costs nothing here; one with anything drawn in
   it costs a whole frame. On a machine with a card that blending is free.
   So the desktop gate is set to catch a real regression - something that
   doubles it - rather than to assert a number this environment cannot
   measure honestly. */
const SIZES = [
  { name: "phone", w: 390, h: 844, dpr: 2, touch: true, gate: LIMITS },
  { name: "desktop", w: 1440, h: 900, dpr: 1, touch: false,
    gate: { longTasks: 4, p95: 120, median: 70, late: 1.01 } },
];

async function measure(browser, size) {
  const page = await browser.newPage({
    viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    isMobile: size.touch, hasTouch: size.touch,
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
  await page.addInitScript(PROBE);

  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.DATA && window.DATA.rows
    && window.DATA.rows.length > 0, null, { timeout: 90000 });

  // How much there is to draw, which is the thing to reduce.
  const scene = await page.evaluate(() => {
    const c = document.querySelector(".lat-sheet")
      || document.getElementById("lattice");
    return {
      canvases: document.querySelectorAll("canvas").length,
      lattice: c && c.width ? `${c.width}x${c.height}` : "none",
      keyframed: [...document.styleSheets].reduce((n, sheet) => {
        try {
          return n + [...sheet.cssRules].filter((r) => r.type === 7).length;
        } catch (e) { return n; }
      }, 0),
    };
  });

  console.log(`${size.name} ${size.w}x${size.h} at ${THROTTLE}x throttle`
    + ` - canvases ${scene.canvases}, ${scene.keyframed} keyframes`);

  const LIM = size.gate;
  let over = 0;
  for (const name of SCREENS) {
    await page.evaluate((v) => show(v), VIEW_OF[name]);
    await page.waitForTimeout(SETTLE_MS);
    await page.evaluate(() => { window.__frames = []; window.__long = []; });
    await page.waitForTimeout(SAMPLE_MS);
    const { frames, long } = await page.evaluate(() => ({
      frames: window.__frames, long: window.__long,
    }));
    const late = frames.filter((f) => f > LATE).length / Math.max(frames.length, 1);
    const p95 = pct(frames, 0.95);
    const longTotal = long.reduce((a, b) => a + b, 0);
    const median = pct(frames, 0.5);
    const bad = long.length > LIM.longTasks || p95 > LIM.p95
      || median > LIM.median || late > LIM.late;
    if (bad) over += 1;
    console.log(`  ${name.padEnd(13)} ${bad ? "OVER " : "ok   "}`
      + ` p95 ${p95.toFixed(1).padStart(6)}ms`
      + `  median ${median.toFixed(1).padStart(5)}ms`
      + `  late ${(late * 100).toFixed(0).padStart(3)}%`
      + `  long tasks ${String(long.length).padStart(2)}`
      + ` (${longTotal.toFixed(0)}ms)`);
  }

  console.log(`  budget: median under ${LIM.median}ms,`
    + ` at most ${LIM.longTasks} long tasks,`
    + ` p95 under ${LIM.p95}ms, under ${Math.round(LIM.late * 100)}% of frames`
    + ` later than ${LATE}ms`);
  if (over) console.log(`  ${over} screen(s) over budget`);
  await page.context().close();
  return over;
}

(async () => {
  const browser = await chromium.launch();
  let over = 0;
  for (const size of SIZES) {
    over += await measure(browser, size);
    console.log("");
  }
  await browser.close();
  process.exit(BUDGET && over ? 1 : 0);
})();
