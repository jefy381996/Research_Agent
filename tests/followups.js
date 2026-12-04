/* What to ask next, and who is answering.
 *
 * Two features with one thing in common: both of them talk about the tool
 * rather than about a measurement, so both can be confidently wrong in a way
 * no citation catches.
 *
 * The suggestions carry one guarantee and it is the whole reason they are
 * worth having:
 *
 *   Nothing is offered that this library will then refuse.
 *
 * A tool that proposes a question and answers "not in the library" when you
 * take it up has spent the credibility it was building, and it is a trap a
 * fixed list of chips falls into on the first day the data changes. So every
 * suggestion goes through buildAnswer before it is shown, and this test takes
 * every suggestion the application makes across a range of questions and puts
 * each one through buildAnswer again, independently.
 *
 * The introduction is checked for what it must not say as much as for what it
 * does. No figure describing the size of the library appears anywhere on this
 * screen - a rule the opening screen and the agent's progress lines already
 * keep - and an introduction is exactly where somebody would reach for one.
 *
 * It must also be hard to trigger by accident. "What are you measuring
 * thermal conductivity on" is a question about thermal conductivity, and the
 * first version of this answered it with an introduction.
 *
 * Run against a served instance:  node tests/followups.js [url]
 */
const { chromium } = require("playwright");
const URL = process.argv[2] || "http://127.0.0.1:8099/";

let pass = 0, total = 0;
const fails = [];
function check(label, ok, detail) {
  total += 1;
  if (ok) { pass += 1; console.log("  PASS  " + label); }
  else { console.log("  FAIL  " + label + (detail ? "  " + detail : ""));
         fails.push(label + (detail ? " :: " + detail : "")); }
}

/* A spread of what people type: measurements, comparisons, a definition, a
   calculation, a refusal, and the tool asked about itself. */
const QUESTIONS = [
  "What is the thermal conductivity of graphene?",
  "What is the specific capacity of graphene anodes?",
  "Which graphene composite has the highest specific capacity?",
  "What is the Young's modulus of graphene?",
  "energy density of a 1200 mAh/g anode at 3.7 V",
  "price of graphene in 2030",
  "who are you",
  "specific capacitance of rGO",
];

const ABOUT_YES = ["who are you", "what are you?", "what can you do",
                   "what is this", "how does this work", "tell me about yourself",
                   "introduce yourself", "help", "what do you do"];
const ABOUT_NO = ["thermal conductivity of graphene", "what is graphene",
                  "what are you measuring thermal conductivity on",
                  "who discovered graphene", "specific capacity"];

(async () => {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.DATA && window.DATA.rows
    && window.DATA.rows.length > 0, null, { timeout: 90000 });

  /* ── the guarantee ──────────────────────────────────────────────── */
  const trap = await page.evaluate((qs) => {
    const bad = [];
    for (const q of qs) {
      const a = buildAnswer(q);
      renderAnswer(a);                       // this is what fills the row
      const list = window.Followups.suggest(a, q,
        { verify: buildAnswer, drawn: false });
      for (const f of list) {
        const got = buildAnswer(f.q);
        if (!got || got.kind === "refused")
          bad.push(`"${q}" offered "${f.q}" which came back ${got && got.kind}`);
      }
    }
    return bad;
  }, QUESTIONS);
  check("nothing is offered that the library then refuses", trap.length === 0,
    trap.slice(0, 3).join(" | "));

  /* ── and there is something to offer, on every kind of answer ───── */
  const counts = await page.evaluate((qs) => qs.map((q) => {
    const a = buildAnswer(q);
    renderAnswer(a);
    const list = window.Followups.suggest(a, q, { verify: buildAnswer, drawn: false });
    return { q, n: list.length, kind: a.kind,
             draws: list.filter((f) => f.draws).length,
             dup: new Set(list.map((f) => f.q.toLowerCase())).size !== list.length,
             self: list.some((f) => f.q.trim().toLowerCase() === q.trim().toLowerCase()) };
  }), QUESTIONS);
  const empty = counts.filter((c) => c.n === 0);
  check("every answer has something to offer after it", empty.length === 0,
    empty.map((c) => `${c.kind}: "${c.q}"`).join(" | "));
  check("no suggestion repeats another", !counts.some((c) => c.dup));
  check("no suggestion is the question that was just asked",
    !counts.some((c) => c.self));
  check("at most one of them is a drawing",
    counts.every((c) => c.draws <= 1),
    counts.filter((c) => c.draws > 1).map((c) => c.q).join(" | "));

  /* ── the introduction ───────────────────────────────────────────── */
  const about = await page.evaluate(([yes, no]) => ({
    fires: yes.map((q) => buildAnswer(q).kind === "about"),
    quiet: no.map((q) => buildAnswer(q).kind === "about"),
  }), [ABOUT_YES, ABOUT_NO]);
  check("asked about itself, it introduces itself",
    about.fires.every(Boolean),
    ABOUT_YES.filter((_, i) => !about.fires[i]).join(" | "));
  check("a question about a measurement is never about the tool",
    !about.quiet.some(Boolean),
    ABOUT_NO.filter((_, i) => about.quiet[i]).join(" | "));

  /* Asked twice, answered twice. Every question about this tool used to get
     one card, so "what can you do" and "what will you not do" - two
     opposite questions - returned the same paragraphs. Ask it twice and you
     learn it has one thing to say, which is the behaviour of a brochure. */
  async function selfCard(question) {
    await page.fill("#ask", question);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1400);
    return page.evaluate(() => {
      const out = [...document.querySelectorAll(".out")].pop();
      const el = out.querySelector(".about");
      return el ? { text: el.innerText, topic: el.dataset.topic,
                    items: el.querySelectorAll("li").length,
                    chips: out.querySelectorAll(".nextq-b").length } : null;
    });
  }

  const card = await selfCard("what can you do");
  check("and the introduction is on screen", !!card && card.items >= 6,
    card ? `${card.items} points` : "no card");
  check("asked what it can do, it answers with what it can do",
    !!card && card.topic === "capabilities"
    && /spread|comparison|drawing/i.test(card.text),
    card ? `${card.topic}: ${card.text.slice(0, 60)}` : "no card");
  check("it offers somewhere to go next", !!card && card.chips > 0,
    card ? `${card.chips} chips` : "");

  const limits = await selfCard("what can't you do?");
  check("asked what it will not do, it says what it will not do",
    !!limits && limits.topic === "limits" && /will not/i.test(limits.text)
    && /outside this library/i.test(limits.text),
    limits ? `${limits.topic}: ${limits.text.slice(0, 60)}` : "no card");
  check("and that is a different answer, not the same one reworded",
    !!limits && !!card && limits.text !== card.text);

  /* No figure describing the size of the library, anywhere on this screen.
     An introduction is exactly where somebody would reach for one. */
  const SIZE = /\b\d[\d,]{3,}\b|\bthousand\b|\bmillion\b|\bhundreds? of\b/i;
  const sized = [card, limits].filter(Boolean).filter((c) => SIZE.test(c.text));
  check("no answer about itself states a figure for how much is held here",
    sized.length === 0,
    sized.map((c) => `${c.topic}: ${(c.text.match(SIZE) || [""])[0]}`).join(" | "));

  /* ── said out loud ──────────────────────────────────────────────── */
  const spoken = await page.evaluate(() => {
    const out = [];
    for (const q of ["who are you", "What is the thermal conductivity of graphene?"]) {
      const a = buildAnswer(q);
      renderAnswer(a);
      out.push(spokenAnswer(a));
    }
    return out;
  });
  check("the introduction is spoken too",
    /answer questions about graphene/i.test(spoken[0]) && spoken[0].length > 180,
    spoken[0].slice(0, 70));
  check("and one suggestion is offered out loud, not four",
    /You could also ask|If you would like to see it/.test(spoken[0])
    && /You could also ask|If you would like to see it/.test(spoken[1])
    && (spoken[1].match(/You could also ask|If you would like/g) || []).length === 1,
    spoken[1].slice(-90));
  check("nothing spoken names a figure for the size of the library",
    !/\b\d[\d,]{3,}\b|\bthousand\b|\bmillion\b/i.test(spoken[0]),
    spoken[0].slice(0, 60));

  /* ── pressing one actually asks it ──────────────────────────────── */
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.DATA && window.DATA.rows.length,
    null, { timeout: 90000 });
  await page.fill("#ask", "What is the thermal conductivity of graphene?");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1400);
  const wanted = await page.locator(".nextq-b").last().getAttribute("data-ask");
  await page.locator(".nextq-b").last().click();
  await page.waitForTimeout(1500);
  const asked = await page.evaluate(() =>
    [...document.querySelectorAll(".turn .q, .qtext, .you")].pop()?.innerText || "");
  const answered = await page.evaluate(() =>
    document.querySelectorAll(".out").length);
  check("pressing a suggestion asks it", answered >= 2,
    `${answered} answers after pressing "${wanted}"`);

  /* ── agent mode ────────────────────────────────────────────────────
     The agent writes its own markup from its own markdown and never goes
     near renderAnswer, so everything bolted onto renderAnswer was invisible
     to it - and the deployed application answers in agent mode, which means
     the two features most recently added to it reached nobody. The drawing
     and the row are built by agentExtras, which is checked here without
     needing a model key or the server: it takes a question and returns
     markup. */
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.DATA && window.DATA.rows.length,
    null, { timeout: 90000 });
  const agent = await page.evaluate(() => {
    const out = {};
    for (const q of ["How does graphene improve thermal conductivity in composites?",
                     "Compare silicon and tin graphene anodes on capacity.",
                     "What is the structure of graphene?"]) {
      const html = agentExtras(q);
      out[q] = { row: /nextq-b/.test(html), draws: /data-spread/.test(html),
                 chips: (html.match(/data-ask="/g) || []).length };
    }
    out.spoken = spokenAgentAnswer("Graphene raises the conductivity of a composite. "
      + "Loading matters more than the grade.");
    return out;
  });
  const noRow = Object.keys(agent).filter((k) => k !== "spoken" && !agent[k].row);
  check("an agent answer offers somewhere to go next too", noRow.length === 0,
    noRow.join(" | "));
  check("and draws, where a drawing exists for what was asked",
    agent["What is the structure of graphene?"].draws
    && agent["How does graphene improve thermal conductivity in composites?"].draws,
    JSON.stringify(agent["What is the structure of graphene?"]));
  check("an agent answer says the offer out loud as well",
    /You could also ask|If you would like to see it/.test(agent.spoken),
    agent.spoken.slice(-80));

  /* The shape of a sample is what the application groups by, and it reaches
     the browser through the bundle the server builds - which is a different
     query from the static file, and did not carry it. Every row on the
     deployed application read "shape not stated", silently. */
  const forms = await page.evaluate(() =>
    (window.DATA.properties || []).filter((r) => r.sample_form).length);
  check("the data carries what shape each sample was in", forms > 100,
    `${forms} rows`);

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));

  console.log(`\nFollow-ups: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
