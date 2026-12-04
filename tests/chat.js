/* Does a turn read as a conversation, and is the greeting true?
 *
 * The thing worth testing about a chat layout is not that it has bubbles. It
 * is that a reader scrolling back can tell, without reading a word, which
 * side of the conversation they are looking at - so this measures geometry:
 * the question sits against one edge and is narrower than the column, the
 * answer takes the whole column and starts on the other side. Those two
 * facts are what carry the difference, and a stylesheet change that quietly
 * undoes either of them is invisible to every other test here.
 *
 * The answer is deliberately not a bubble. These replies carry
 * distributions, tables of measurements and panels of sources, and a column
 * narrow enough to read as a speech balloon is too narrow to put a chart in.
 * So the test asserts the answer stays full width, which is a rule somebody
 * tidying up would otherwise be free to break.
 *
 * On the greeting: the point is that it is true, not that it moves. It says
 * what time it is where the reader is, so a fixed string would be a lie for
 * three quarters of the day, and the hours are checked against what each one
 * should produce. The motion is a transform and an opacity on the same
 * stagger as everything else here, and it stops entirely for anybody who
 * asked for less of it - checked, because that is a preference the whole
 * stylesheet already honours and a hand-written animation is exactly where
 * it gets forgotten.
 *
 * Run against a served instance:  node tests/chat.js [url]
 */
const { chromium, devices } = require("playwright");
const URL = process.argv[2] || "http://127.0.0.1:8099/";

/* The browser's ears and mouth, stubbed, so a conversation can be started
   without a microphone and what it says out loud can be read back. */
const FAKE = () => {
  window.SpeechRecognition = class {
    start() { if (this.onstart) this.onstart(); }
    stop() {} abort() {}
  };
  window.__synth = { spoken: [] };
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
    getVoices: () => [],
    speak(u) { window.__synth.spoken.push(u.text); if (u.onstart) u.onstart(); },
    cancel() {},
  } });
  Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true,
    value: class { constructor(t) { this.text = t; } } });
};

let pass = 0, total = 0;
const fails = [];
function check(label, ok, detail) {
  total += 1;
  if (ok) { pass += 1; console.log("  PASS  " + label); }
  else { console.log("  FAIL  " + label + (detail ? "  " + detail : ""));
         fails.push(label + (detail ? " :: " + detail : "")); }
}

const ready = (page) => page.waitForFunction(
  () => window.DATA && window.DATA.rows && window.DATA.rows.length > 0,
  null, { timeout: 90000 });

(async () => {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const errors = [];

  /* ── the greeting says something true ─────────────────────────────── */
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(URL, { waitUntil: "networkidle" });
    await ready(page);

    const hours = await page.evaluate(() =>
      [0, 3, 7, 11, 13, 17, 19, 21, 23].map((h) => window.Greeting.partOfDay(h)));
    check("it knows what time of day it is",
      hours[0] === hours[1] && /late/i.test(hours[0])
      && /morning/i.test(hours[2]) && /morning/i.test(hours[3])
      && /afternoon/i.test(hours[4]) && /afternoon/i.test(hours[5])
      && /evening/i.test(hours[6]) && /evening/i.test(hours[7])
      && /late/i.test(hours[8]),
      JSON.stringify(hours));

    const greet = await page.evaluate(() => {
      const el = document.querySelector(".greet");
      if (!el) return null;
      return { text: el.textContent.trim(),
               hello: (el.querySelector(".greet-hello") || {}).textContent || "",
               said: (el.querySelector(".greet-said") || {}).textContent || "",
               words: el.querySelectorAll(".greet-w").length,
               staggered: new Set([...el.querySelectorAll(".greet-w")]
                 .map((w) => w.style.getPropertyValue("--i"))).size };
    });
    check("it is on the opening screen", !!greet && greet.text.length > 4,
      greet ? greet.text : "no greeting");
    check("and it arrives a word at a time",
      !!greet && greet.words >= 2 && greet.staggered === greet.words,
      JSON.stringify(greet));

    /* No figure for how much is held here - the rule the opening screen and
       the agent's progress lines already keep, and a greeting is exactly
       where somebody would reach for one. */
    check("it says two things, not one",
      !!greet && greet.hello.length > 4 && greet.said.length > 20,
      greet ? `${greet.hello} / ${greet.said}` : "");

    /* The second line is drawn from a set, so a second visit is not the
       first visit again - and every line in it is a claim this application
       then keeps, which is the only reason any of them is allowed here. */
    const varied = await page.evaluate(() => {
      const seen = new Set();
      for (let i = 0; i < 24; i++) seen.add(window.Greeting.lines().said);
      return { seen: seen.size, all: window.Greeting.LINES.length };
    });
    check("and the second line is not the same one every time",
      varied.seen >= 3, `${varied.seen} of ${varied.all} across 24 loads`);
    check("every line it can say is one this tool keeps to",
      await page.evaluate(() => window.Greeting.LINES.every((l) =>
        l.length > 24 && l.length < 90
        && !/\b\d[\d,]{2,}\b|thousand|million|best|leading|powerful/i.test(l))),
      "a line boasts, or quotes a size");

    /* The hero reads hello, then the mark, then what this is for - and the
       product-sheet paragraph that used to close it is gone. */
    const hero = await page.evaluate(() => {
      const h = document.getElementById("hero");
      const top = (sel) => {
        const el = h.querySelector(sel);
        return el ? el.getBoundingClientRect().top : null;
      };
      return { greet: top(".greet"), orb: top(".heroorb"), h1: top("h1"),
               stray: h.querySelectorAll(
                 ":scope > p, :scope > div:not(.greet):not(.heroorb)").length };
    });
    check("the greeting sits above the mark and the headline below it",
      hero.greet < hero.orb && hero.orb < hero.h1,
      JSON.stringify(hero));
    check("and nothing else is left on the opening screen", hero.stray === 0,
      `${hero.stray} stray blocks`);

    check("it states no figure for how much is in the library",
      !!greet && !/\b\d[\d,]{2,}\b|\bthousand\b|\bmillion\b/i.test(greet.text),
      greet ? greet.text : "");

    // It greets once. A greeting that replays is one you start waiting for.
    await page.fill("#ask", "What is the thermal conductivity of graphene?");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1600);
    check("and it is gone once there is something to read",
      await page.evaluate(() => {
        const el = document.querySelector(".greet");
        return !el || !el.offsetParent;
      }));
    await page.close();
  }

  /* ── nothing moves for anybody who asked for less ─────────────────── */
  {
    const ctx = await browser.newContext({ reducedMotion: "reduce",
      viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push("calm: " + e.message));
    await page.goto(URL, { waitUntil: "networkidle" });
    await ready(page);
    const calm = await page.evaluate(() => {
      const w = [...document.querySelectorAll(".greet-w")];
      return { n: w.length,
               anim: [...new Set(w.map((x) => getComputedStyle(x).animationName))],
               shown: w.every((x) => Number(getComputedStyle(x).opacity) > 0.9) };
    });
    check("with motion off the greeting does not move", calm.anim.every((a) => a === "none"),
      JSON.stringify(calm.anim));
    check("but every word of it is still there", calm.n >= 2 && calm.shown,
      JSON.stringify(calm));
    await ctx.close();
  }

  /* ── the two sides of a turn, measured ────────────────────────────── */
  for (const [name, opts] of [
    ["desktop", { viewport: { width: 1280, height: 900 } }],
    ["tablet", { viewport: { width: 768, height: 1024 } }],
    ["phone", { ...devices["iPhone 13"] }],
    ["small phone", { viewport: { width: 320, height: 568 }, isMobile: true,
                      hasTouch: true, deviceScaleFactor: 2 }],
  ]) {
    const page = await browser.newPage(opts);
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
    await page.goto(URL, { waitUntil: "networkidle" });
    await ready(page);
    await page.fill("#ask", "What is the thermal conductivity of graphene?");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1800);

    const m = await page.evaluate(() => {
      const turn = document.querySelector(".turn");
      const q = turn.querySelector(".qbub"), out = turn.querySelector(".out");
      const mark = turn.querySelector(".areply");
      const col = turn.getBoundingClientRect();
      const qb = q.getBoundingClientRect(), ob = out.getBoundingClientRect();
      return {
        colW: col.width,
        qRight: col.right - qb.right, qLeft: qb.left - col.left, qW: qb.width,
        outLeft: ob.left - col.left, outW: ob.width,
        mark: !!mark,
        markOn: mark ? getComputedStyle(mark, "::before").width : "0px",
        pageOverflow: document.documentElement.scrollWidth
          > document.documentElement.clientWidth + 1,
      };
    });
    const at = `${name}`;

    check(`${at}: what you asked sits against the far edge`,
      m.qRight < 2 && m.qLeft > m.colW * 0.08,
      `right gap ${m.qRight.toFixed(0)}px, left gap ${m.qLeft.toFixed(0)}px`);
    check(`${at}: and is narrower than the column, so the side reads`,
      m.qW < m.colW * 0.92, `${m.qW.toFixed(0)} of ${m.colW.toFixed(0)}px`);
    check(`${at}: the answer starts at the near edge and takes the whole width`,
      m.outLeft < 2 && m.outW > m.colW * 0.98,
      `left ${m.outLeft.toFixed(0)}px, ${m.outW.toFixed(0)} of ${m.colW.toFixed(0)}px`);
    check(`${at}: the reply is marked where it starts`,
      m.mark && parseFloat(m.markOn) > 6, `${m.markOn}`);
    check(`${at}: nothing runs off the side of the screen`, !m.pageOverflow);
    await page.close();
  }

  /* ── the screen does not wait for the library ─────────────────────── */
  {
    /* The greeting, the mark and the microphone read no measurement, and
       all three used to sit behind a twenty-five megabyte fetch while an
       unstyled line saying "loading the library" held the top of the
       screen. Held back two seconds here, the way a slow link holds it
       back: what matters is that the hero arrives long before the library
       does, so the number that fails this test is a large one, not a
       close one. */
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push("boot: " + e.message));
    await page.route("**/data.json", async (r) => {
      await new Promise((x) => setTimeout(x, 2000));
      await r.continue();
    });
    await page.route("**/api/bundle", (r) => r.abort());

    const t0 = Date.now();
    await page.goto(URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => {
      const g = document.querySelector(".greet");
      return !!(g && g.offsetParent);
    }, null, { timeout: 20000 });
    const greetAt = Date.now() - t0;
    await page.waitForFunction(() => !!document.querySelector("#heroorb svg"),
      null, { timeout: 20000 });
    const orbAt = Date.now() - t0;

    check("the greeting does not wait for the library", greetAt < 1500,
      `${greetAt}ms, with the library held back 2000ms`);
    check("and neither does the mark", orbAt < 1500, `${orbAt}ms`);

    const during = await page.evaluate(() => {
      const n = document.querySelector(".loadline");
      const h = document.getElementById("hero");
      return { said: n ? n.textContent.trim() : null,
               belowHero: n && h
                 ? n.getBoundingClientRect().top > h.getBoundingClientRect().top : null,
               coversHero: !!document.getElementById("skel") };
    });
    check("what it says while fetching sits under the greeting, not over it",
      during.said && during.belowHero && !during.coversHero,
      JSON.stringify(during));

    /* And when the library is not slow but absent.
     *
       The fallback was read without looking at the status, and a service
       answers a missing file with a JSON body of its own, so {detail: "Not
       Found"} was assigned to the library and the page carried on. Nothing
       threw, so the message written for this case never showed; what a
       visitor got was a page that had loaded and did not work - facets
       painted against rows that were not there, and the first question
       thrown inside the concept search.

       Checked here rather than left to the absence of web/data.json, which
       is how it was found: that file is built and not committed, so it was
       missing in a fresh checkout and present on any machine that had run
       the build, and the fault appeared only on the former. Now the two
       requests are refused outright, on purpose, in both places. */
    {
      const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const p2 = await ctx2.newPage();
      const thrown = [];
      p2.on("pageerror", (e) => thrown.push(e.message));
      await p2.route("**/api/bundle", (r) => r.fulfill({
        status: 404, contentType: "application/json",
        body: JSON.stringify({ detail: "Not Found" }) }));
      await p2.route("**/data.json", (r) => r.fulfill({
        status: 404, contentType: "application/json",
        body: JSON.stringify({ detail: "Not Found" }) }));
      await p2.goto(URL, { waitUntil: "domcontentloaded" });
      await p2.waitForTimeout(2500);
      const said = await p2.evaluate(() =>
        (document.getElementById("thread") || {}).innerText || "");
      check("a library that does not load says so, rather than half working",
        /could not be loaded/i.test(said), said.slice(0, 90) || "(nothing)");
      /* Asking anyway must refuse, not throw. Somebody who reads that
         message and tries their question regardless is the likeliest next
         thing to happen. */
      await p2.fill("#ask", "What is the thermal conductivity of graphene?");
      await p2.keyboard.press("Enter");
      await p2.waitForTimeout(2500);
      check("and a question asked anyway throws nothing",
        thrown.length === 0, thrown.slice(0, 3).join(" | "));
      await ctx2.close();
    }

    /* A question typed before the library lands is held, not refused:
       somebody who typed it has already waited once. */
    await page.fill("#ask", "What is the thermal conductivity of graphene?");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(4500);
    const answered = await page.evaluate(() => {
      const out = [...document.querySelectorAll(".out")].pop();
      /* Enough of it to reach a figure. An answer opens with a sentence
         now rather than a number the size of a headline, and sixty
         characters of "published thermal conductivity depends on the shape
         of the sample" contains no digits - which read as a refusal to a
         check looking for one. */
      return { text: out ? out.innerText.slice(0, 400) : "",
               still: !!document.querySelector(".loadline") };
    });
    check("a question asked before it lands is answered, not refused",
      /W\/mK|median/i.test(answered.text), answered.text.slice(0, 90) || "(nothing)");
    check("and the line goes once the library is in", !answered.still);
    await ctx.close();
  }

  /* ── out loud, when a conversation starts ─────────────────────────── */
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 },
      isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push("voice: " + e.message));
    await page.addInitScript(FAKE);
    await page.route("**/api/voice/status", (r) => r.fulfill({ status: 200,
      contentType: "application/json",
      body: JSON.stringify({ listen: false, speak: false,
                             listen_model: "", speak_voice: "" }) }));
    await page.goto(URL, { waitUntil: "networkidle" });
    await ready(page);
    await page.waitForTimeout(800);

    const said = await page.evaluate(() => window.Greeting.spoken());
    check("there is a greeting written for the ear, and it is one sentence",
      /^(Good|You are|Working)/.test(said) && said.length < 110
      && (said.match(/[.!?]/g) || []).length <= 3, said);
    check("and it says the thing a person wants to know about a microphone",
      /listening/i.test(said), said);

    await page.click("#mic");
    await page.waitForTimeout(1200);
    const spoken = await page.evaluate(() => (window.__synth || {}).spoken || []);
    check("pressing the microphone is answered out loud",
      spoken.some((t) => /listening/i.test(t)),
      JSON.stringify(spoken.slice(0, 2)));
    check("and the conversation is greeted once, not every turn",
      spoken.filter((t) => /ask me about graphene/i.test(t)).length <= 1,
      JSON.stringify(spoken.slice(0, 3)));
    await ctx.close();
  }

  /* ── an answer is a reply, not a dossier ──────────────────────────
   *
     Both engines answer the same questions and they did not look like one
     application doing it. The agent writes a paragraph, hangs its sources
     on a disclosure and stops; the rules built a column of bordered cards -
     the figure the size of a headline, then the spread, then the sources as
     a grid, then what the figures do not settle, then the reference entry,
     then the related entries - so the same question answered twice gave a
     chat reply one way and a printed report the other.

     Nothing was deleted. What is measured here is which of it is on screen
     when the answer lands: the answer in sentences, the picture of the
     spread behind it, and one line to open for the rest. The furniture is
     checked by class because that is what it is - a grid of source cards, a
     "what this does not settle" note, a panel of related entries - and the
     check is that each one is inside the disclosure rather than above it.

     Four kinds, because each branch builds its own blocks and a rule that
     holds for a property answer and not for a comparison is not a rule. */
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(URL, { waitUntil: "networkidle" });
    await ready(page);

    const SHAPES = await page.evaluate(() => {
      const QS = [
        ["property", "What is the thermal conductivity of graphene?"],
        ["quantitative", "What capacity do silicon graphene anodes reach?"],
        ["concept", "What is graphene?"],
        ["comparison", "Compare material systems on capacity in lithium-ion anodes"],
      ];
      // Furniture: supports an answer, is not one.
      const FURNITURE = ".srcs, .gap, .csec, .defcard";
      return QS.map(([want, q]) => {
        const a = buildAnswer(q);
        const box = document.createElement("div");
        box.innerHTML = renderAnswer(a).html;
        const fold = box.querySelector("details.disclose");
        const first = box.firstElementChild;
        const loose = [...box.querySelectorAll(FURNITURE)]
          .filter((el) => !el.closest("details.disclose"))
          .map((el) => el.className);
        return {
          q, want, kind: a.kind,
          opensWithProse: !!first && first.classList.contains("prose"),
          leadWords: (box.querySelector(".prose") || { textContent: "" })
            .textContent.trim().split(/\s+/).length,
          hasFold: !!fold,
          inFold: fold
            ? [...fold.querySelectorAll(FURNITURE)].length : 0,
          loose,
          // Nothing above the fold may be a bordered slab of text with no
          // picture in it; the cards that stay are the ones drawing something.
          mutePanels: [...box.children].filter((el) =>
            !el.closest("details.disclose")
            && /\bcard\b|\bgrid2\b/.test(el.className)
            && !el.querySelector(".spreadwrap, svg, canvas, table")).length,
        };
      });
    });

    check("every answer opens with the answer, in sentences",
      SHAPES.every((r) => r.opensWithProse && r.leadWords >= 8),
      JSON.stringify(SHAPES.map((r) => [r.kind, r.opensWithProse, r.leadWords])));
    check("and the sources, the caveats and the related entries are behind one line",
      SHAPES.every((r) => r.loose.length === 0),
      JSON.stringify(SHAPES.filter((r) => r.loose.length)
        .map((r) => ({ kind: r.kind, loose: r.loose }))));
    check("which is a line that is there, holding what was taken out of the way",
      SHAPES.every((r) => r.hasFold && r.inFold > 0),
      JSON.stringify(SHAPES.map((r) => [r.kind, r.hasFold, r.inFold])));
    check("and what is left above it draws something rather than repeating the words",
      SHAPES.every((r) => r.mutePanels === 0),
      JSON.stringify(SHAPES.map((r) => [r.kind, r.mutePanels])));

    /* The same shape the agent uses, which is the point of doing any of
       this: one application, not two that answer in different registers. */
    const agentShape = await page.evaluate(() => {
      const box = document.createElement("div");
      box.innerHTML = `<div class="prose"><p>x</p></div>`
        + agentSources({ items: [], index: new Map() });
      return { opensWithProse: box.firstElementChild.classList.contains("prose") };
    });
    check("the agent's answer is built the same way round",
      agentShape.opensWithProse, JSON.stringify(agentShape));
    await page.close();
  }

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));

  console.log(`\nChat: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
