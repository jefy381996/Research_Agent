/* Does a question reach the thing that can answer it?
 *
 * Three faults found together on the deployed application, and all three were
 * invisible here because every other suite runs against a static file server
 * where there is no /api at all - so the agent is correctly absent, the agent
 * button is correctly disabled, and a suite that asserts "the button is
 * disabled" passes while the deployment it is standing in for is broken.
 *
 * That is the blind spot this file exists for. Its checks are written as
 * conditionals against whatever is serving: where the server says the agent
 * is available, the interface must agree; where it says nothing, nothing is
 * claimed. The same file then passes on the static copy and fails on a
 * deployment whose agent has been switched off by a boot-order mistake.
 *
 * The three:
 *
 *   probeAgent asks the server whether a model key is set, and opens with
 *   `if (API)` - true only once the library has loaded. Moved up with the
 *   rest of the start-up wiring it ran before that, did nothing at all, and
 *   left the agent button disabled on a deployment where the agent was
 *   configured and working. agentCanTry reads the same flags, so handing a
 *   question over stopped too: one skipped call, three things apparently
 *   broken.
 *
 *   Agent mode never goes near buildAnswer, so "who are you" was sent to a
 *   model told to answer only out of this library. It refused, correctly, on
 *   the one question where refusing is the wrong answer. It passed in
 *   testing by accident: with no key the agent errors and the fall back to
 *   the library answers it, so the bug only appears where it matters.
 *
 *   "What are the applications of graphene" came back as quoted papers -
 *   the rules reporting that they had extracted nothing - and then waited
 *   for the agent. Every property row carries what the sample was measured
 *   on, so the question is that column counted, and asking a model to find
 *   out what is already in the table is the wrong instinct.
 *
 * Run against either:  node tests/routing.js [url]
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

/* What each question must be routed to. The nulls are as load-bearing as the
   rest: a question naming a property wants that property's figures, and the
   words for "what is it for" overlap with the name of a column. */
const ROUTES = [
  ["what are applications of graphene", "uses"],
  ["applications of graphene", "uses"],
  ["what is graphene used for", "uses"],
  ["uses of graphene", "uses"],
  ["who are you", "about"],
  ["what can you do", "about"],
  ["what is graphene", "concept"],
  ["what is thermal conductivity", "property"],
  ["thermal conductivity of graphene", "property"],
  ["what is the specific capacity of graphene anodes", "quantitative"],
  /* A property the library measures, with a material named, is a question
     about the measurements - however the sentence is shaped. These were
     answered with the dictionary entry for the property, over the hundreds
     of measurements of it sitting in the table. */
  ["young's modulus of graphene", "property"],
  ["youngs modulus of graphene", "property"],
  ["what is the young's modulus of graphene", "property"],
  ["specific surface area of graphene", "property"],
  ["electron mobility of graphene", "property"],
  /* And with no material named it is a definitional question after all, so
     the entry stands - with the numbers beside it, checked below. */
  ["what is young's modulus", "concept"],
  ["what is an anode", "concept"],
];

(async () => {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(URL, { waitUntil: "networkidle", timeout: 120000 });
  await page.waitForFunction(() => window.DATA && window.DATA.rows
    && window.DATA.rows.length > 0, null, { timeout: 120000 });
  await page.waitForTimeout(1200);

  /* ── the agent button tells the truth about the server ─────────────── */
  const agent = await page.evaluate(async () => {
    let said = null;
    try {
      const r = await fetch("api/agent/status");
      if (r.ok) said = await r.json();
    } catch (e) { /* a static copy has no such endpoint, which is an answer */ }
    const btn = document.querySelector('.mode[data-mode="agent"]');
    return { said, disabled: btn.disabled, title: btn.title,
             flags: (() => { try { return JSON.parse(JSON.stringify(AGENT)); }
                             catch (e) { return null; } })() };
  });
  const serverHasAgent = !!(agent.said
    && (agent.said.configured || agent.said.replayable));
  if (serverHasAgent) {
    check("where the server has an agent, the button offers it",
      agent.disabled === false,
      `server says configured=${agent.said.configured} `
      + `replayable=${agent.said.replayable}, button disabled=${agent.disabled} `
      + `(${agent.title})`);
    check("and the interface has actually asked it",
      !!agent.flags && (agent.flags.available || agent.flags.replay),
      JSON.stringify(agent.flags));
    /* With a key, any question can be handed over. In replay there is no
       key and only the questions already researched can be, so the saved
       list is what is asked about - testing an arbitrary question against a
       replay server asserts a thing that is correctly false. */
    const canTry = await page.evaluate(async () => {
      const r = await fetch("api/agent/status");
      const s = await r.json();
      const q = s.configured
        ? "Why do silicon anodes crack during cycling?"
        : ((s.saved || [])[0] || {}).question;
      return { q, got: q ? agentCanTry(q) : null, configured: !!s.configured };
    });
    check("so a question the agent could take is handed over, not stopped",
      canTry.got === true,
      `${canTry.configured ? "with a key" : "in replay"}, `
      + `agentCanTry(${JSON.stringify(canTry.q)}) = ${canTry.got}`);
  } else {
    check("where there is no agent, the button says so rather than offering it",
      agent.disabled === true, `disabled=${agent.disabled}`);
    console.log("  note  no agent on this server, so its flows are not checked here");
  }

  /* ── every question reaches the thing that can answer it ───────────── */
  const routed = await page.evaluate((rs) => rs.map(([q]) => {
    try { return buildAnswer(q).kind; } catch (e) { return "threw: " + e.message; }
  }), ROUTES);
  const wrong = ROUTES.map(([q, want], i) => ({ q, want, got: routed[i] }))
    .filter((r) => r.got !== r.want);
  check("every question reaches the thing that can answer it",
    wrong.length === 0,
    wrong.map((r) => `"${r.q}" wanted ${r.want} got ${r.got}`).join(" | "));

  /* ── what it is used for is answered, not handed on ────────────────── */
  const uses = await page.evaluate(() => {
    const a = buildAnswer("what are the applications of graphene");
    if (a.kind !== "uses") return { kind: a.kind };
    return { kind: a.kind, groups: a.groups.length,
             escalates: worthEscalating(a),
             named: a.groups.every((g) => g.name && g.n >= 20),
             measured: a.groups.every((g) => g.measured.length >= 1),
             ordered: a.groups.every((g, i) => i === 0 || g.n <= a.groups[i - 1].n),
             headline: (renderAnswer(a).html.match(/<div class="sub">([\s\S]*?)<\/div>/) || [])[1]
               ? renderAnswer(a).html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
               : "",
             spoken: spokenAnswer(a) };
  });
  /* It is offered to the agent, not kept. Where the measurements are is a
     fact about this corpus, and somebody asking what graphene is used for in
     the real world is asking about the world - the agent has this library
     among its tools and can give the broad answer grounded in it. Where
     there is no agent the handover falls through and this is painted after
     all, which is the branch below. */
  check("it is offered to the agent rather than kept", uses.escalates === true,
    JSON.stringify({ kind: uses.kind, escalates: uses.escalates }));
  check("and where there is no agent it is the answer, framed as what it is",
    /where the published measurements|not the same as a survey/i.test(uses.headline || "")
    && !/^composite/i.test((uses.headline || "").trim()),
    (uses.headline || "").slice(0, 100));
  check("with enough areas to be worth a card, each one named and counted",
    uses.groups >= 3 && uses.named && uses.measured, JSON.stringify(uses));
  check("most measured first, because that is what the order is for",
    uses.ordered === true);
  check("and it says the same out loud, with the same caveat",
    /concentrated on/i.test(uses.spoken || "")
    && /rather than a list of what graphene is sold for/i.test(uses.spoken || ""),
    (uses.spoken || "").slice(0, 110));

  /* ── asked about itself, in either mode ────────────────────────────── */
  const about = await page.evaluate(async () => {
    // Agent mode must answer this itself. Counted rather than mocked: what
    // matters is that the agent is never called, whether or not it would
    // have worked.
    let called = 0;
    const real = window.fetch;
    window.fetch = function (u, ...rest) {
      if (String(u).includes("api/agent")) called += 1;
      return real.call(this, u, ...rest);
    };
    try {
      await askAgent("who are you");
    } finally { window.fetch = real; }
    const out = [...document.querySelectorAll(".out")].pop();
    return { called, card: !!(out && out.querySelector(".about")) };
  });
  check("asked about itself in agent mode, it answers rather than asking a model",
    about.called === 0 && about.card,
    JSON.stringify(about));

  /* ── and a different question about itself gets a different answer ───
     One card for every question about this tool is the behaviour of a
     brochure: ask twice and you learn it has one thing to say. Each of
     these is a different question and must reach its own topic, written
     and spoken, and the wordings are the ones people actually use rather
     than the ones the patterns were written around. */
  const SELF = [
    ["who are you", "identity"],
    /* "What are you" asks what kind of thing this is; "who are you" asks
       what it is called. They used to share one answer. */
    ["what are you", "nature"],
    ["tell me about yourself", "identity"],
    ["what can you do", "capabilities"],
    ["what else can you do", "capabilities"],
    ["what are your capabilities", "capabilities"],
    ["how do you work", "method"],
    ["how does this work", "method"],
    ["how do you know that", "method"],
    ["where does your data come from", "sources"],
    ["what papers do you have", "sources"],
    ["what are your sources", "sources"],
    ["what is your purpose", "purpose"],
    ["what are you for", "purpose"],
    ["why do you exist", "purpose"],
    ["what can't you do", "limits"],
    ["what are your limitations", "limits"],
    /* How the figures are checked is not the same question as what the
       tool refuses to do, and the two were answered in the same words. */
    ["how accurate are you", "accuracy"],
    ["can i trust this", "accuracy"],
    ["how do i know the figures are right", "accuracy"],
    ["are the numbers reliable", "accuracy"],
    ["are you an ai", "nature"],
    ["are you chatgpt", "nature"],
    ["what model are you", "nature"],
  ];
  const self = await page.evaluate((qs) => {
    const got = qs.map(([q]) => {
      let topic = null, spoken = null, html = null, kind = null;
      try {
        topic = About.topicFor(q).key;
        spoken = About.spoken(q);
        kind = buildAnswer(q).kind;
        html = renderAnswer(buildAnswer(q)).html;
      } catch (e) { topic = "threw: " + e.message; }
      return { q, topic, kind,
               shown: (html || "").replace(/<[^>]+>/g, " ")
                 .replace(/\s+/g, " ").trim(),
               spokenLen: (spoken || "").length, spoken };
    });
    return { got, topics: About.TOPICS.map((t) => t.key) };
  }, SELF);

  const misrouted = SELF.map(([q, want], i) => ({ q, want, got: self.got[i] }))
    .filter((r) => r.got.topic !== r.want);
  check("each question about this tool reaches its own topic",
    misrouted.length === 0,
    misrouted.map((r) => `"${r.q}" wanted ${r.want} got ${r.got.topic}`).join(" | "));

  check("and every one of them is routed as a question about itself",
    self.got.every((g) => g.kind === "about"),
    self.got.filter((g) => g.kind !== "about")
      .map((g) => `"${g.q}" -> ${g.kind}`).join(" | "));

  /* Distinct, not rephrased. Measured on the spoken line, which is one
     sentence and has nowhere to hide a difference.
   *
     Counted as "no two different topics may say the same thing" rather than
     "as many answers as topics". Two wordings of one question share a topic
     on purpose - "what can you do" and "what else can you do" - while one
     topic may answer two ways of asking it, because "what are you" and
     "what model are you" are both about what is behind this and the honest
     answer to both is the same fact led with differently. Counting would
     have called the first a failure and the second a pass. */
  const bySpoken = new Map();
  for (const g of self.got) {
    if (!bySpoken.has(g.spoken)) bySpoken.set(g.spoken, new Set());
    bySpoken.get(g.spoken).add(g.topic);
  }
  const shared = [...bySpoken.entries()].filter(([, topics]) => topics.size > 1);
  check("and no two different questions about it share an answer",
    shared.length === 0,
    shared.map(([, t]) => [...t].join(" = ")).join(" | "));

  check("every one of them actually says something",
    self.got.every((g) => g.spokenLen > 40),
    self.got.filter((g) => g.spokenLen <= 40)
      .map((g) => `"${g.q}" said ${g.spokenLen} characters`).join(" | "));

  check("every topic is reachable by something somebody would say",
    self.topics.every((k) => self.got.some((g) => g.topic === k)),
    self.topics.filter((k) => !self.got.some((g) => g.topic === k)).join(", "));

  /* The two rules that hold across all of them: no figure for how much is
     held here, and nothing on screen naming the model behind the agent. */
  const SIZE = /\b\d[\d,.]*\s*(?:k|m|thousand|million)?\s*(?:papers?|rows?|measurements?|records?|entries|sources?)\b/i;
  const NAMES = /\b(?:gpt|openai|chatgpt|claude|anthropic|gemini|llama|mistral|o[134](?:-mini)?\b)/i;
  const leaky = self.got.filter((g) => SIZE.test(g.shown) || NAMES.test(g.shown)
    || SIZE.test(g.spoken || "") || NAMES.test(g.spoken || ""));
  check("none of them quotes the size of the library or names a model",
    leaky.length === 0,
    leaky.map((g) => `${g.topic}: ${g.shown.slice(0, 80)}`).join(" | "));

  /* ── every kind of answer says itself out loud ──────────────────────
   *
     spokenAnswer ends in a `default` branch that returns "The answer is on
     screen." - a sentence true of any answer, which is what makes it
     dangerous. An edit to the `about` case took the seven cases after it
     with it, every measurement answer fell through to that default, and
     voice mode stopped reading out a single number. Nothing failed: the
     written answers were untouched, the spoken ones were a plausible
     sentence, and no suite listened.
   *
     So one question per kind, and for each the spoken answer must carry
     what makes it an answer. The second column is the fixture that proves
     the kind is reachable at all - if a phrasing stops reaching its kind
     this fails too, which is the other half of the same bug. */
  const SPOKEN = [
    ["what is graphene", "concept", /graphene/i],
    ["thermal conductivity of graphene", "property", /\d/],
    ["what is the specific capacity of graphene anodes", "quantitative", /\d/],
    ["compare specific capacity between silicon and tin anodes", "comparison", /\d/],
    ["capacity retention by year for silicon anodes", "trend", /\d/],
    ["what is the energy density at 3.7 V and 500 mAh/g", "calculation", /\d/],
    ["capacity of a 3.7 V 2000 mAh cell", "passages", /\d/],
    ["what are the applications of graphene", "uses", /concentrated on/i],
    ["who are you", "about", /published papers/i],
    ["write me a poem about the sea", "refused", /cannot answer/i],
  ];
  const said = await page.evaluate((rs) => rs.map(([q]) => {
    try {
      const a = buildAnswer(q);
      renderAnswer(a);                      // follow-ups are picked here
      return { kind: a.kind, spoken: spokenAnswer(a) };
    } catch (e) { return { kind: "threw", spoken: e.message }; }
  }), SPOKEN);

  const unreachable = SPOKEN.map(([q, kind], i) => ({ q, kind, got: said[i].kind }))
    .filter((r) => r.got !== r.kind);
  check("each kind of answer is still reachable by something somebody would ask",
    unreachable.length === 0,
    unreachable.map((r) => `"${r.q}" wanted ${r.kind} got ${r.got}`).join(" | "));

  /* The generic line, which must never be the whole of what is said. */
  const GENERIC = /^The answer is on screen\./;
  const mute = SPOKEN.map(([q, kind, wants], i) => ({ q, kind, s: said[i].spoken }))
    .filter((r) => GENERIC.test(r.s || ""));
  check("and none of them is read out as \"the answer is on screen\"",
    mute.length === 0,
    mute.map((r) => r.kind).join(", "));

  const thin = SPOKEN.map(([q, kind, wants], i) => ({ q, kind, wants, s: said[i].spoken }))
    .filter((r) => !r.wants.test(r.s || ""));
  check("and each says the thing that makes it an answer",
    thin.length === 0,
    thin.map((r) => `${r.kind}: ${String(r.s).slice(0, 60)}`).join(" | "));

  /* ── the caveat is in both versions or it is not a caveat ──────────
   *
     One median across every shape of sample is true of none of them. The
     card says so: "that one figure is an average over very different
     samples", with the sheet and the foam named and numbered. The spoken
     answer said the bare median and stopped, so asking out loud for
     graphene's thermal conductivity got 17 W/mK - right for an aerogel and
     wrong by two orders of magnitude for a sheet, which is the single worst
     answer this tool can give because it sounds like an answer. */
  const caveat = await page.evaluate(() => {
    const a = buildAnswer("thermal conductivity of graphene");
    const sp = formSplit(a);
    const { html } = renderAnswer(a);
    const shown = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    return { split: !!sp, shown, spoken: spokenAnswer(a),
             high: sp && sp.high.name, low: sp && sp.low.name,
             median: a.stats.median };
  });
  check("where one median covers samples that disagree, the card says so",
    caveat.split && /average over\s+very different samples/i.test(caveat.shown),
    `split=${caveat.split}`);
  if (caveat.split) {
    check("and the spoken answer says it too, naming both samples",
      caveat.spoken.includes(caveat.high) && caveat.spoken.includes(caveat.low),
      caveat.spoken.slice(0, 120));
    /* The first figure a listener hears is the one they will repeat, so it
       has to be true of some actual sample rather than the midpoint of two
       populations that were never one population. */
    const first = (caveat.spoken.match(/[\d][\d,.]*/) || [""])[0];
    check("and the first figure spoken is not the figure that is true of nothing",
      first !== "" && Math.abs(parseFloat(first.replace(/,/g, ""))
        - caveat.median) > 1e-9,
      `first spoken figure ${first}, pooled median ${caveat.median}`);
  }

  /* ── the question is answered in the quantity it asked about ───────
   *
     "Capacity retention by year for silicon anodes" came back as a chart of
     specific capacity in mAh/g. Both metrics matched - the word capacity is
     inside the phrase - and specific capacity, first in the list and with
     the broadest pattern, won. The answer was a real chart of real
     measurements in the wrong units for the question, which is the kind of
     wrong answer nobody catches by looking at it.
   *
     The right-hand column is the quantity each question is about. The last
     four are the ones that must not move: a bare capacity word stands for
     itself, and a question naming both keeps the one it named first. */
  const METRIC_OF = [
    ["capacity retention by year for silicon anodes", "capacity retention"],
    ["capacity retention of silicon graphene anodes", "capacity retention"],
    ["capacity fade per cycle for silicon anodes", "capacity retention"],
    ["how much capacity is retained after cycling silicon anodes", "capacity retention"],
    ["capacity decay of silicon graphene anodes", "capacity retention"],
    ["cycle life of silicon graphene anodes", "cycle life"],
    ["coulombic efficiency of silicon anodes", "first-cycle coulombic efficiency"],
    ["what is the specific capacity of graphene anodes", "specific capacity"],
    ["specific capacity of silicon anodes", "specific capacity"],
    ["capacity at high current density for silicon anodes", "specific capacity"],
    ["specific capacity and capacity retention of silicon anodes", "specific capacity"],
    /* The cycle a quantity is measured on is not a question about cycles.
       "First cycle coulombic efficiency" was answered with a cycle count,
       because cycle life's pattern is the four letters "cycl" and they sit
       inside the name of the quantity being asked for. */
    ["first cycle coulombic efficiency of graphene anodes",
      "first-cycle coulombic efficiency"],
    ["initial cycle coulombic efficiency of silicon anodes",
      "first-cycle coulombic efficiency"],
    ["1st cycle efficiency of graphene anodes",
      "first-cycle coulombic efficiency"],
    /* Nor is a condition on the question the question. */
    ["capacity after 500 cycles for silicon anodes", "specific capacity"],
    ["capacity retention of graphene anodes after 500 cycles",
      "capacity retention"],
    ["coulombic efficiency after 100 cycles for graphene anodes",
      "first-cycle coulombic efficiency"],
    /* While a question that really is about cycles still is. */
    ["how many cycles do silicon graphene anodes last", "cycle life"],
    ["cycle life of graphene anodes at high current density", "cycle life"],
  ];
  const quantities = await page.evaluate((rs) => rs.map(([q]) => {
    try { return (understand(q).metrics[0] || [])[2] || null; }
    catch (e) { return "threw: " + e.message; }
  }), METRIC_OF);
  const mixed = METRIC_OF.map(([q, want], i) => ({ q, want, got: quantities[i] }))
    .filter((r) => r.got !== r.want);
  check("each question is answered in the quantity it asked about",
    mixed.length === 0,
    mixed.map((r) => `"${r.q}" wanted ${r.want} got ${r.got}`).join(" | "));

  /* And the unit on screen follows from that, which is the part a reader
     would actually notice: a retention answer is a percentage. */
  const retention = await page.evaluate(() => {
    const a = buildAnswer("capacity retention of silicon graphene anodes");
    return { kind: a.kind, unit: (a.primary || {}).unit || a.unit || null,
             label: (a.primary || {}).label || a.label || null,
             spoken: spokenAnswer(a) };
  });
  check("so a question about retention is answered as a percentage",
    retention.unit === "%" && /retention/i.test(retention.label || ""),
    JSON.stringify(retention).slice(0, 160));

  /* ── spelling a property two ways gives one answer ─────────────────
   *
     The reference entry is titled "Young's modulus" with an apostrophe, so
     it matched the question that had one and not the question that did not:
     "young's modulus of graphene" was answered with a definition and
     "youngs modulus of graphene" with the measurements. Two spellings of
     one question, two different kinds of answer, and the one a person
     actually types got the worse of them. */
  const spelling = await page.evaluate(() => {
    const one = buildAnswer("young's modulus of graphene");
    const two = buildAnswer("youngs modulus of graphene");
    const def = buildAnswer("what is young's modulus");
    return { a: one.kind, b: two.kind,
             sameFigure: !!(one.stats && two.stats
               && one.stats.median === two.stats.median),
             median: one.stats && one.stats.median,
             defKind: def.kind,
             defHasNumbers: !!(def.property && def.property.stats
               && def.property.stats.n > 0) };
  });
  check("a property spelled with or without its apostrophe is one question",
    spelling.a === "property" && spelling.b === "property" && spelling.sameFigure,
    JSON.stringify(spelling));
  check("and with no material named, the definition still answers - with its numbers",
    spelling.defKind === "concept" && spelling.defHasNumbers,
    JSON.stringify(spelling));

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));

  console.log(`\nRouting: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
