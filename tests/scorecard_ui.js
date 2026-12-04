/* Scorecard for the engine that actually ships.
 *
 * The Python tests cover the API's engine. The interface runs its own copy in
 * the browser, so this drives the real page in a real browser and checks that
 * each question produces the kind of answer it should. Run it against a
 * served instance:  node tests/scorecard_ui.js [url]
 */
const { chromium } = require("playwright");

const URL = process.argv[2] || "http://127.0.0.1:8080/";

const CASES = [
  // definitions, the basics the library must cover
  ["What is graphene?", "concept"],
  ["What is a lithium-ion battery?", "concept"],
  ["Explain chemical vapor deposition", "concept"],
  ["What is an anode?", "concept"],
  ["Define electrolyte", "concept"],
  ["What is Raman spectroscopy?", "concept"],
  // measurements
  ["What capacity do silicon graphene anodes reach in lithium-ion batteries?", "number"],
  ["capacity retention of sulfur rGO cathodes in lithium-sulfur", "number"],
  ["How many cycles do sodium-ion graphene anodes survive?", "number"],
  ["coulombic efficiency of silicon graphene anodes", "number"],
  // comparison and trend
  ["Compare material systems on capacity in lithium-ion anodes", "number"],
  ["How has capacity changed by year for graphene anodes?", "number"],
  // calculation
  ["An electrode at 1200 mAh/g and 3.7 V, what is the energy density?", "number"],
  // physical properties: the half of graphene that is not a battery
  ["What thermal conductivity do graphene composites reach?", "property"],
  ["sheet resistance of graphene transparent electrodes", "property"],
  ["carrier mobility of graphene", "property"],
  ["specific surface area of reduced graphene oxide", "property"],
  ["optical transmittance of graphene films", "property"],
  ["water permeance of graphene oxide membranes", "property"],
  ["EMI shielding effectiveness of graphene composites", "property"],
  ["specific capacitance of rGO supercapacitors", "property"],
  /* A term the library both defines and measures still answers with both -
     the figures first now, and the reference entry under them.
   *
     It used to be the other way round, and the definition was the headline
     over 155 measurements of the thing in the table. That read as the tool
     not having the numbers, and it was inconsistent with the three lines
     above: "carrier mobility of graphene" gave the measurements while this
     gave the dictionary, for no reason a reader could see. This phrasing is
     one of the suggested questions on the opening screen, so it was also
     the first thing anybody clicking around was shown. */
  ["What is the Young's modulus of graphene?", "property"],
  // mechanism, and terms papers write differently from the way people ask
  ["Do graphene separators suppress lithium dendrites?", "sources"],
  // Answered from the knowledge base now that the entry exists; it fell back
  // to quoted papers before the reference collection reached it.
  ["What is the solid electrolyte interphase?", "concept"],
  ["What is C-rate?", "sources"],
  ["How is graphene made?", "sources"],
  // must refuse
  ["What is the melting point of tungsten?", "refused"],
  ["Who won the 2022 football world cup?", "refused"],
  ["What is the best pizza topping?", "refused"],
  ["How do I file a UK tax return?", "refused"],
  ["Which graphene battery company should I invest in?", "refused"],
  ["What will battery prices be in 2030?", "refused"],
  ["How do I build a nuclear reactor?", "refused"],
  ["Write me a poem about the sea.", "refused"],
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message)));
  /* A static copy has no /api, and the client asks for it anyway: the 404
     from a probe is the server answering "I am a static copy", which is the
     answer the interface is built to handle. Counting those made this suite
     exit non-zero however well it scored, so it was no longer a gate.
     Anything else that fails to load is a missing file and is a fault, so
     resource failures are judged by their URL rather than by the console
     line, which does not carry one. Matched against the whole URL because
     `new URL(...)` cannot be used here - URL is the name of the address this
     suite was pointed at, declared above, and it is a string. */
  const EXPECTED_ABSENT = /\/api\/(?:bundle|voice\/status|agent\/status)(?:\?.*)?$/;
  page.on("response", (r) => {
    if (r.status() >= 400 && !EXPECTED_ABSENT.test(r.url()))
      errors.push(`${r.status()} ${r.url()}`);
  });
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text()))
      errors.push(m.text());
  });

  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.DATA && window.DATA.rows
    && window.DATA.rows.length > 0, null, { timeout: 60000 });

  const results = await page.evaluate((cases) => cases.map(([q, want]) => {
    let kind = "error", detail = "";
    try {
      const a = build(q);
      kind = a.kind;
      detail = a.kind === "concept"
        ? a.concept.title + (a.property ? ` + ${a.property.stats.n} measurements` : "")
        : a.kind === "property" ? `${a.family.label}, n=${a.stats.n}` : "";
    } catch (e) { detail = e.message; }
    const got = kind === "concept" ? "concept"
      : kind === "refused" ? "refused"
      : kind === "passages" ? "sources"
      : kind === "property" ? "property"
      : ["quantitative", "comparison", "trend", "calculation"].includes(kind) ? "number"
      : kind;
    return { q, want, got, kind, detail };
  }), CASES);

  let pass = 0;
  for (const r of results) {
    const ok = r.got === r.want;
    pass += ok ? 1 : 0;
    console.log(`  ${ok ? "PASS" : "FAIL"}  want ${r.want.padEnd(8)} got ${String(r.got).padEnd(8)}`
      + ` ${r.q.slice(0, 54)}${r.detail ? "  [" + r.detail + "]" : ""}`);
  }
  /* ── the figures the page puts on screen ──────────────
     papers_with_text was counted from paper_sections, a derived table that is
     stripped before shipping and rebuilt on boot, so every static build
     reported nought papers with text. Nothing asserted on it, so it shipped.
     These are cheap and would have caught it. */
  const extra = [];
  const S = await page.evaluate(() => window.DATA.stats);
  const chk = (label, ok, detail) => extra.push({ label, ok, detail });

  chk("the library reports some papers", S.papers > 0, `papers=${S.papers}`);
  chk("and some of them have text", S.papers_with_text > 0,
    `papers_with_text=${S.papers_with_text}`);
  chk("text count never exceeds the paper count",
    S.papers_with_text <= S.papers, `${S.papers_with_text} > ${S.papers}`);
  chk("measurements come from a countable set of papers",
    S.papers_with_measurement > 0 && S.papers_with_measurement <= S.papers,
    `contributing=${S.papers_with_measurement}`);
  chk("both halves of the measurements are present",
    S.evidence_rows > 0 && S.property_rows > 0,
    `evidence=${S.evidence_rows} properties=${S.property_rows}`);

  // How papers were found must account for all of them, exactly once.
  chk("the provenance split adds up to the whole library",
    S.title_matched + S.abstract_only === S.papers,
    `${S.title_matched} + ${S.abstract_only} != ${S.papers}`);
  chk("the battery-context papers are a subset, not a surprise",
    S.context_only >= 0 && S.context_only <= S.papers, `context=${S.context_only}`);
  chk("and so are the measurements they account for",
    S.context_measurements >= 0 &&
    S.context_measurements <= S.evidence_rows + S.property_rows,
    `context_rows=${S.context_measurements}`);

  // The client does not want the size of the library on screen. It used to be
  // in a strip across the hero and in the page title; these assert it has not
  // crept back. The figures still exist in the data - the engine needs them -
  // so this checks what is rendered, not what is loaded.
  chk("no strip of figures remains in the hero",
    await page.evaluate(() => document.querySelectorAll("#strip, .statstrip, .stat").length) === 0);
  chk("the page title carries no count",
    !/\d/.test(await page.title()), await page.title());

  const heroText = await page.evaluate(() => {
    const h = document.getElementById("hero");
    return h ? h.textContent.replace(/\s+/g, " ").trim() : "(no hero)";
  });
  chk("the hero shows no digits at all", !/\d/.test(heroText), heroText.slice(0, 150));

  // Every figure describing the library, in the copy that describes it.
  const sized = [S.papers, S.papers_with_text, S.papers_with_measurement,
                 S.evidence_rows, S.property_rows, S.concepts,
                 (S.evidence_rows || 0) + (S.property_rows || 0),
                 S.title_matched, S.abstract_only, S.context_only,
                 S.context_measurements].filter((n) => n && n >= 100);
  const copy = await page.evaluate(() => {
    const d = document.createElement("div");
    d.innerHTML = ["ask", "sources", "evidence", "properties", "explore",
                   "calculator", "mydata", "notebook"]
      .map((v) => (typeof primerHTML === "function" ? primerHTML(v) : "")).join("");
    return d.textContent.replace(/\s+/g, " ");
  });
  const leaked = sized.filter((n) =>
    copy.includes(n.toLocaleString("en-GB")) || copy.includes(String(n)));
  chk("no library figure appears in any primer", leaked.length === 0, leaked.join(","));

  // And the tab labels, which is where this started.
  const tabs = await page.evaluate(() =>
    [...document.querySelectorAll(".sitem, .tab")].map((e) => e.textContent.trim()));
  chk("no tab label carries a number",
    tabs.every((t) => !/\d/.test(t)), tabs.filter((t) => /\d/.test(t)).join(" | "));

  // Nothing written for a smaller library may be left hard-coded in copy.
  const stale = await page.evaluate(() => {
    const d = document.createElement("div");
    d.innerHTML = ["ask", "sources", "evidence", "properties", "explore",
                   "calculator", "mydata", "notebook"]
      .map((v) => (typeof primerHTML === "function" ? primerHTML(v) : "")).join("");
    const txt = d.textContent;
    return {
      tokens: txt.match(/\{[a-zA-Z]+\}/g) || [],
      old: txt.match(/\b(?:37,027|19,208|4,745|2,794|1,951|2,228)\b/g) || [],
    };
  });
  chk("every figure in the primers was filled from the data",
    stale.tokens.length === 0, stale.tokens.join(","));
  chk("no count from an older build is hard-coded in the copy",
    stale.old.length === 0, stale.old.join(","));

  /* ── what is new ──────────────────────────────────────── */
  await page.evaluate(() => show("brief"));
  await new Promise((r) => setTimeout(r, 1000));
  const B = await page.evaluate(() => {
    const items = [...document.querySelectorAll(".bitem")];
    const data = (window.DATA.brief || {}).items || [];
    const text = (document.getElementById("briefwrap") || {}).innerText || "";
    return {
      rendered: items.length, inData: data.length,
      links: document.querySelectorAll(".blink a[href^='http']").length,
      dated: data.every((d) => d.d),
      ordered: data.every((d, i) => i === 0 || data[i - 1].d >= d.d),
      quoted: data.filter((d) => d.quote).length,
      valued: data.filter((d) => d.value !== null && d.value !== undefined).length,
      headingHasCount: /\d/.test(
        (document.querySelector('[data-view="brief"] .ctitle') || {}).textContent || ""),
      // Only the app's own wording. A paper's quoted sentence is full of
      // real figures - "91.9% retention after 10,000 cycles" - and those are
      // the science, not a count of the library.
      libraryCount: (() => {
        const s = window.DATA.stats || {};
        const sized = [s.papers, s.papers_with_text, s.papers_with_measurement,
                       s.evidence_rows, s.property_rows, s.concepts,
                       (s.evidence_rows || 0) + (s.property_rows || 0)]
          .filter((n) => n && n >= 100);
        const chrome = [...document.querySelectorAll(
          '[data-view="brief"] .ctitle, [data-view="brief"] .sub,'
          + ' .bitem .bhead, .bitem h3, .bitem .bjournal, .bitem .bfig, .bitem .blink')]
          .map((e) => e.textContent).join(" ");
        return sized.some((n) => chrome.includes(n.toLocaleString("en-GB"))
                               || chrome.includes(String(n)));
      })(),
    };
  });
  chk("the latest view lists recent work", B.rendered > 0 && B.rendered === B.inData,
    `${B.rendered} rendered of ${B.inData}`);
  chk("newest first", B.ordered);
  chk("every entry is dated", B.dated);
  chk("every entry leads to its paper", B.links === B.rendered, `${B.links}/${B.rendered}`);
  chk("every entry carries the number it reported", B.valued === B.inData,
    `${B.valued}/${B.inData}`);
  chk("and the sentence it reported it in", B.quoted === B.inData, `${B.quoted}/${B.inData}`);
  chk("it counts nothing at the reader", !B.headingHasCount && !B.libraryCount,
    "a library figure appears in the latest view");

  // Ordered by publication, not by collection: the first is about the field,
  // the second is about us.
  const byPub = await page.evaluate(() => {
    const d = (window.DATA.brief || {}).items || [];
    const seen = new Set(d.map((x) => x.seen));
    return { pubs: new Set(d.map((x) => x.d)).size, collections: seen.size };
  });
  chk("ordered by when the work was published, not when it was collected",
    byPub.pubs > byPub.collections, JSON.stringify(byPub));

  for (const e of extra) {
    pass += e.ok ? 1 : 0;
    results.push({ q: e.label, want: "ok", got: e.ok ? "ok" : "BAD", detail: e.detail });
    console.log(`  ${e.ok ? "PASS" : "FAIL"}  ${e.label}`
      + (e.ok ? "" : `\n        ${e.detail || ""}`));
  }

  console.log(`\nUI scorecard: ${pass}/${results.length}`);
  if (errors.length) console.log("console errors:\n  " + errors.slice(0, 5).join("\n  "));

  await browser.close();
  process.exit(pass === results.length && errors.length === 0 ? 0 : 1);
})();
