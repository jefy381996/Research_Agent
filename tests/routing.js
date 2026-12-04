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

  /* ── asked about itself, in either mode ──────────────────────────────
     Instant answers from the written card, which is what a deterministic
     engine is for. Agent mode asks the agent.

     It did not, at first - it could not: the agent is told it has no
     knowledge of its own, the right rule for graphene and the wrong one
     for "who are you", so every such question was routed to the card
     instead. Correct, instant, free, and word for word identical however
     the question was put, which in a conversation reads as a tool with one
     thing to say. It has a tool for itself now and answers in its own
     words.

     The card is still what answers where there is no agent to ask, which
     is this suite's own usual condition, so both halves are checked: the
     fall back against whatever is serving, the handover against a stub.
     The stub matters - the old check here asserted that the agent was
     never called, and passed on a server with no agent to call. */
  const about = await page.evaluate(async () => {
    const was = { available: AGENT.available, replay: AGENT.replay,
                  saved: AGENT.saved };
    const realFetch = window.fetch;
    const QS = ["who are you", "can you generate images"];
    /* Two questions, because they arrive by different roads. "Who are you"
       is on the list of wordings the gate knows; "can you generate images"
       is not, and is caught by the net under the answering engine. */

    /* Half one: nothing to ask. The card answers, and the agent is not
       called at all - a question about this interface is not worth a
       failed request and the second it costs. */
    AGENT.available = false; AGENT.replay = false; AGENT.saved = [];
    let called = 0;
    const seen = [];
    window.fetch = function (u, ...rest) {
      if (String(u).includes("api/agent")) called += 1;
      return realFetch.call(this, u, ...rest);
    };
    try {
      for (const q of QS) {
        await askAgent(q);
        const o = [...document.querySelectorAll(".out")].pop();
        const el = o && o.querySelector(".about");
        seen.push({ q, topic: el ? el.getAttribute("data-topic") : null,
                    spoken: (spokenAnswer(buildAnswer(q)) || "").slice(0, 60) });
      }
    } finally { window.fetch = realFetch; }
    const last = [...document.querySelectorAll(".out")].pop();
    const card = !!(last && last.querySelector(".about"));

    /* Half two: an agent to ask. Stubbed, because what is under test is
       where the question goes, not what a model says when it gets there. */
    const nd = (evs) => evs.map((e) => JSON.stringify(e)).join("\n") + "\n";
    const RUN = [
      { type: "start" },
      { type: "tool_call", name: "describe_self" },
      { type: "tool_result", name: "describe_self", summary: "" },
      { type: "answer",
        text: "It is a research workbench for graphene, and this is the half "
            + "of it that plans its own steps.",
        verification: { clean: true }, rounds: 1, seconds: 1 },
    ];
    AGENT.available = true;
    let asked = 0;
    window.fetch = function (u, ...rest) {
      const url = String(u);
      if (url.includes("api/agent") && !url.includes("status")) {
        asked += 1;
        return Promise.resolve(new Response(nd(RUN)));
      }
      return realFetch.call(this, u, ...rest);
    };
    const live = [];
    try {
      for (const q of QS) {
        document.getElementById("thread").innerHTML = "";
        await askAgent(q);
        const o = [...document.querySelectorAll(".out")].pop();
        live.push({ q, prose: !!(o && o.querySelector(".prose")),
                    card: !!(o && o.querySelector(".about")),
                    chips: o ? [...o.querySelectorAll(".nextq-b")]
                      .map((b) => b.dataset.ask) : [],
                    want: (About.next(q) || []).map((f) => f.q) });
      }
    } finally { window.fetch = realFetch; Object.assign(AGENT, was); }
    return { called, seen, card, asked, live };
  });

  check("and in agent mode too, each of them reaches its own topic",
    about.seen.length === 2 && about.seen[0].topic === "identity"
    && about.seen[1].topic === "images",
    JSON.stringify(about.seen.map((s) => `${s.q} -> ${s.topic}`)));
  check("and says that topic's own words out loud, not another topic's",
    new Set(about.seen.map((s) => s.spoken)).size === 2
    && about.seen.every((s) => s.spoken.length > 40),
    JSON.stringify(about.seen.map((s) => s.spoken)));
  check("with no agent to ask, the written card answers rather than nothing",
    about.called === 0 && about.card,
    JSON.stringify({ called: about.called, card: about.card }));
  check("and where there is an agent, it is asked - not the card again",
    about.asked === 2 && about.live.length === 2
    && about.live.every((r) => r.prose && !r.card),
    JSON.stringify({ asked: about.asked,
      live: about.live.map((r) => ({ q: r.q, prose: r.prose, card: r.card })) }));
  /* What to ask after a question about this tool does not depend on which
     engine answered it. The agent's own row is built elsewhere and offered
     four questions about graphene, which under "can you generate images"
     is a change of subject rather than a conversation. */
  check("and it ends on that topic's own suggestions, not four about graphene",
    about.live.every((r) => r.want.length > 0
      && r.chips.join("|") === r.want.join("|")),
    JSON.stringify(about.live.map((r) => ({ q: r.q, got: r.chips, want: r.want }))));

  /* ── instant mode hands both of these on as well ─────────────────────
     The two engines are a speed choice, not a subject choice, and this is
     where that broke down. Asked "what do you do" with Instant lit, the
     card answered - correct, and identical to the card for "what are your
     capabilities", which is how somebody tapping through the demo learns
     it has one thing to say about itself. And asked who runs a country, it
     printed "Not in the library", which is true of the library and reads
     as a tool that does not know what a question is.

     Both hand over now. The rules still run first and still answer every
     question they can actually answer; these are the two cases where what
     they produce is a placeholder rather than an answer, and a placeholder
     is worth the second it costs to ask something that can do better. */
  const inst = await page.evaluate(async () => {
    const was = { available: AGENT.available, replay: AGENT.replay,
                  saved: AGENT.saved };
    const realFetch = window.fetch;
    const nd = (evs) => evs.map((e) => JSON.stringify(e)).join("\n") + "\n";
    const run = (text) => nd([
      { type: "start" },
      { type: "answer", text, verification: { clean: true, checked: false },
        rounds: 1, seconds: 1 },
    ]);
    const QS = [
      // The two from the report, word for word, plus the one that is not
      // about this tool at all.
      "what do you do",
      "what are your capabilities",
      "who is the prime minister of india",
    ];
    AGENT.available = true; AGENT.replay = false; AGENT.saved = [];
    let asked = 0;
    window.fetch = function (u, ...rest) {
      const url = String(u);
      if (url.includes("api/agent") && !url.includes("status")) {
        asked += 1;
        return Promise.resolve(new Response(run("Answered by the agent.")));
      }
      return realFetch.call(this, u, ...rest);
    };
    const rows = [];
    try {
      for (const q of QS) {
        document.getElementById("thread").innerHTML = "";
        await ask(q);
        // The handover is a second request inside the same turn, so wait
        // for the prose rather than for ask() to return.
        for (let i = 0; i < 60; i++) {
          if (document.querySelector(".out .prose")) break;
          await new Promise((r) => setTimeout(r, 50));
        }
        const o = [...document.querySelectorAll(".out")].pop();
        rows.push({ q,
          prose: !!(o && o.querySelector(".prose")),
          card: !!(o && o.querySelector(".about")),
          refusal: !!(o && o.querySelector(".refusal")),
          handover: !!document.querySelector(".handover") });
      }
    } finally { window.fetch = realFetch; Object.assign(AGENT, was); }
    return { asked, rows };
  });

  check("in instant mode, a question about this tool goes to the agent too",
    inst.rows.slice(0, 2).every((r) => r.prose && !r.card),
    JSON.stringify(inst.rows.slice(0, 2)));
  check("and a question the library was never going to hold goes with it",
    inst.rows[2] && inst.rows[2].prose && !inst.rows[2].refusal,
    JSON.stringify(inst.rows[2]));
  check("all three were actually asked, rather than answered from a card",
    inst.asked === 3, JSON.stringify({ asked: inst.asked }));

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
    /* The twenty below are the ones a live screen was refused on. Three
       ways of asking whether it can draw pictures got three identical
       "Not in the library" cards; "are you free", "how fast are you" and
       "thanks" were answered with quoted graphene papers, because free and
       fast and thanks are words that appear in the literature. Measured on
       forty-five ordinary questions about this tool, one reached an answer
       about this tool. */
    ["can you generate images", "images"],
    ["why can't you generate images", "images"],
    ["can you draw a diagram", "images"],
    ["can you speak", "voice"],
    ["do you have voice", "voice"],
    ["what languages do you speak", "language"],
    ["can you search the internet", "live"],
    ["do you have internet access", "live"],
    ["are you free", "cost"],
    ["how much do you cost", "cost"],
    ["do you store my data", "privacy"],
    ["is my data private", "privacy"],
    ["can i upload my own data", "mydata"],
    ["can you read a pdf", "mydata"],
    ["do you remember our conversation", "memory"],
    ["can you save my answers", "memory"],
    ["can you export to excel", "export"],
    ["how do i see the sources", "citations"],
    ["can you cite sources", "citations"],
    ["what is agent mode", "modes"],
    ["what is the difference between instant and agent", "modes"],
    ["how fast are you", "speed"],
    ["how many papers do you have", "scale"],
    ["how big is your library", "scale"],
    ["who made you", "maker"],
    ["who built you", "maker"],
    ["are you better than chatgpt", "versus"],
    ["why not just use google", "versus"],
    ["can you write code", "othertasks"],
    ["can you help me with my homework", "othertasks"],
    ["what should i ask you", "examples"],
    ["give me an example question", "examples"],
    ["why did you refuse", "whyrefused"],
    ["why don't you know that", "whyrefused"],
    ["can you be wrong", "fallible"],
    ["do you make mistakes", "fallible"],
    ["hello", "greeting"],
    ["hi there", "greeting"],
    ["thanks", "greeting"],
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
      /* Two readings of the same card. `shown` strips the tags out of the
         markup, which is what the rules below search; `text` is what a
         browser actually puts on the screen, where an entity in the body is
         a dash and an entity in an escaped title is still four characters
         of punctuation nobody wanted to read. */
      const host = document.createElement("div");
      host.innerHTML = html || "";
      return { q, topic, kind,
               shown: (html || "").replace(/<[^>]+>/g, " ")
                 .replace(/\s+/g, " ").trim(),
               text: host.textContent.replace(/\s+/g, " ").trim(),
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

  /* Titles and kickers are escaped on the way to the screen, like every
     other string written into HTML here, so a topic that spells out an
     entity shows the reader the entity. One did: "Yes &mdash; three kinds
     of picture" was the heading on a live screen. */
  const entity = self.got.filter((g) => /&[a-z]+;|&#\d/.test(g.text));
  check("no answer shows an HTML entity instead of the character",
    entity.length === 0,
    entity.map((g) => `${g.topic}: ${(g.text.match(/&[a-z]+;/) || [])[0]}`)
      .join(" | "));

  /* And each of them ends somewhere different.
   *
     Every answer about this tool used to end on the same four graphene
     questions, so three different questions produced three turns that were
     identical from the kicker down - the row meant to prove this is a
     conversation proving it is a brochure with one page. */
  const ends = await page.evaluate((qs) => {
    const seen = {};
    for (const q of qs) {
      const a = buildAnswer(q);
      const html = renderAnswer(a).html;
      const row = (html.match(/data-ask="([^"]*)"/g) || [])
        .map((m) => m.slice(10, -1)).join(" | ");
      seen[About.topicFor(q).key] = row;
    }
    return seen;
  }, ["what can you do", "can you generate images", "are you free",
      "is my data private", "how fast are you", "who made you"]);
  const rows = Object.values(ends);
  check("and a different question about it ends on a different suggestion",
    new Set(rows).size === rows.length && rows.every((r) => r.length > 0),
    JSON.stringify(ends).slice(0, 200));

  /* ── and a question about the material is still about the material ──
   *
     The net that catches a question about this tool is deliberately loose -
     anything that says "you" to it - so the guard that keeps it off the
     library is the only thing standing between "what do you have on
     sensors" and an introduction. These all speak to the tool and all name
     something it holds, and every one of them must reach the library. */
  const NOT_ABOUT = [
    "can you tell me about anodes",
    "what do you know about thermal conductivity",
    "do you have data on supercapacitors",
    "what are you measuring thermal conductivity on",
    "do you have anything on sensors",
    "can you show me how capacity has changed over time",
    "do you have numbers for sheet resistance",
    "can you tell me the cycle life of graphene anodes",
    "can you compare MXene and graphene",
    "show me the different forms of graphene",
    "can you make a picture of graphene",
    "what is the price of graphene",
    "write me a poem about the sea",
  ];
  const stolen = await page.evaluate((qs) => qs
    .map((q) => ({ q, kind: buildAnswer(q).kind }))
    .filter((r) => r.kind === "about"), NOT_ABOUT);
  check("a question that names something in the library still reaches it",
    stolen.length === 0,
    stolen.map((r) => `"${r.q}"`).join(" | "));

  /* ── asking in the plural does not lose the answer ──────────────────
   *
     The word normaliser stripped "es" from anything ending in it, so
     "anodes" became "anod" while "anode" stayed "anode" - two spellings of
     one word that no longer matched each other. "What is a sensor" was
     answered from the reference entry; "what are sensors" was refused
     outright, and so were transistors and semiconductors, while anodes,
     cathodes, electrodes and electrolytes came back as quoted passages.
     Nothing in the interface hinted that the singular would have worked. */
  const PAIRS = [["what is an anode", "what are anodes"],
    ["what is a cathode", "what are cathodes"],
    ["what is an electrolyte", "what are electrolytes"],
    ["what is a sensor", "what are sensors"],
    ["what is a transistor", "what are transistors"],
    ["what is a semiconductor", "what are semiconductors"],
    ["what is an electrode", "what are electrodes"],
    ["what is a supercapacitor", "what are supercapacitors"]];
  const plural = await page.evaluate((pairs) => pairs.map(([one, many]) => {
    const k = (q) => { const a = buildAnswer(q);
      return a.kind + (a.concept ? `:${a.concept.title}` : ""); };
    return { one, many, a: k(one), b: k(many) };
  }), PAIRS);
  const split = plural.filter((r) => r.a !== r.b);
  check("the plural of a question is answered like its singular",
    split.length === 0,
    split.map((r) => `"${r.one}" ${r.a} but "${r.many}" ${r.b}`).join(" | "));
  check("and both of them reach the entry rather than a refusal",
    plural.every((r) => r.a.startsWith("concept")),
    plural.filter((r) => !r.a.startsWith("concept"))
      .map((r) => `"${r.one}" -> ${r.a}`).join(" | "));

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
             highMed: sp && sig(sp.high.median), lowMed: sp && sig(sp.low.median),
             median: a.stats.median };
  });
  /* What is checked is the claim, not the sentence it was first written in.
     The card used to say "that one figure is an average over very different
     samples" above the figure; the answer now opens in the words it also
     says out loud, which name the two shapes and give each one's median.
     Pinning the old string would have made rewording the answer look like
     losing the caveat, which is the opposite of what this check is for: so
     it asks whether a reader is told which shapes disagree and by how
     much. */
  check("where one median covers samples that disagree, the answer says so",
    caveat.split && caveat.shown.includes(caveat.high)
      && caveat.shown.includes(caveat.low)
      && caveat.shown.includes(caveat.highMed)
      && caveat.shown.includes(caveat.lowMed),
    `split=${caveat.split} shown=${String(caveat.shown).slice(0, 160)}`);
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

  /* ── and a wide spread is stated, in both versions, for every family ──
   *
     The check above names one family. This one is the rule across all of
     them, because naming the shapes was not enough on its own.

     Young's modulus is reported here from 0.0001 to 950 GPa. The two shapes
     with enough rows to be named were a film at 9.5 and a composite at
     1.75, so the caveat read as a tight bracket between them - precise, and
     wrong by three orders of magnitude for the material somebody asking
     "Young's modulus of graphene" has in mind. Tensile strength had no
     caveat at all: it runs from 0.25 to 134,000 MPa, and its two named
     shapes happened to sit within a quarter of each other, so the trigger
     never fired and the headline read 117 MPa, which is a composite's
     number. A caveat that looks precise and is not is worse than none.

     So: wherever the measurements of a family span three orders of
     magnitude or more, both the card and the spoken answer have to say so.
     Three rather than two because real quantities do vary that much - a
     foam and a sheet genuinely differ by that - and saying so is the point
     rather than the exception. */
  const SPREADS = await page.evaluate(() => {
    const fams = (DATA.property_families || []).map((f) => f.label);
    return fams.map((label) => {
      const a = buildAnswer(`${label} of graphene`);
      if (!a || a.kind !== "property" || !a.stats) return { label, skipped: true };
      const s = a.stats;
      const decades = s.min > 0 && s.max > s.min
        ? Math.log10(s.max / s.min) : 0;
      const shown = renderAnswer(a).html.replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ");
      const spoken = spokenAnswer(a) || "";
      /* The range has to be stated as a range, so both ends are looked for
         rather than a form of words that could be written without them. */
      const ends = [s.min, s.max].map((v) => sig(v));
      return { label, decades, n: s.n,
               /* Several forms of words make this claim and all of them
                  make it. The screen and the voice carry the same sentences
                  now, and that sentence says either that the figures span
                  so many orders of magnitude or that no single number
                  covers them - both of which tell a reader the median is
                  true of nothing, which is the whole of the point. */
               cardSaysSpan: /orders of magnitude|no single number covers them|not measurements of one material/i
                 .test(shown),
               cardHasEnds: ends.every((e) => shown.includes(e)),
               spokenSaysRange: ends.every((e) => spoken.includes(e))
                 || /orders of magnitude/i.test(spoken),
               spokenLen: spoken.length };
    });
  });
  const wide = SPREADS.filter((r) => !r.skipped && r.decades >= 3);
  const silentCard = wide.filter((r) => !(r.cardSaysSpan && r.cardHasEnds));
  check(`a spread of three decades or more is stated on screen (${wide.length} families)`,
    wide.length > 0 && silentCard.length === 0,
    silentCard.map((r) => `${r.label}: ${r.decades.toFixed(1)} decades, unstated`)
      .join(" | ") || `${wide.length} wide families`);
  const silentVoice = wide.filter((r) => !r.spokenSaysRange);
  check("and said out loud as well, which is where it used to be dropped",
    silentVoice.length === 0,
    silentVoice.map((r) => `${r.label}: ${r.spokenLen} characters, no range`)
      .join(" | "));
  /* And the converse, so the warning keeps meaning something: a family
     whose measurements agree is not told it spans orders of magnitude. */
  const narrow = SPREADS.filter((r) => !r.skipped && r.decades < 3);
  const overWarned = narrow.filter((r) => r.cardSaysSpan);
  check("while a family whose measurements agree is not warned about",
    overWarned.length === 0,
    overWarned.map((r) => `${r.label}: ${r.decades.toFixed(1)} decades, warned`)
      .join(" | "));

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

  /* And the same fault one letter wide, across the Atlantic.
   *
     The reference entries are written in American English, so "what is
     chemical vapour deposition" was refused outright while "chemical vapor
     deposition" was answered from an entry that was there all along - and
     so was "what is CVD", because the abbreviation expands to the American
     spelling. A question refused over a letter reads as a library that does
     not hold the subject, and this field is full of these words. */
  const BRITISH = [
    ["What is chemical vapour deposition?", "What is chemical vapor deposition?"],
    ["what is CVD?", "What is chemical vapor deposition?"],
    ["sulphur doped graphene", "sulfur doped graphene"],
    ["what is ionisation energy", "what is ionization energy"],
  ];
  const spellings = await page.evaluate((pairs) => pairs.map(([brit, amer]) => {
    const a = buildAnswer(brit), b = buildAnswer(amer);
    return { brit, amer, aKind: a.kind, bKind: b.kind,
             aTitle: (a.concept && a.concept.title) || null,
             bTitle: (b.concept && b.concept.title) || null };
  }), BRITISH);
  const diverged = spellings.filter((r) => r.aKind !== r.bKind
    || r.aTitle !== r.bTitle);
  check("a question spelled the British way is the same question",
    diverged.length === 0,
    diverged.map((r) => `"${r.brit}" -> ${r.aKind}/${r.aTitle}`
      + ` but "${r.amer}" -> ${r.bKind}/${r.bTitle}`).join(" | "));
  /* Parity, not coverage. "Ionisation energy" is refused, and so is
     "ionization energy", because the library holds no entry for it - that
     is the right answer to both and asserting otherwise would be asserting
     what the library ought to contain. What must never differ is the
     answer between two spellings of one question. The CVD pair is the one
     that proves something is reachable, because that entry does exist. */
  const cvd = spellings[0];
  check("and the entry a British spelling was refused over is reached",
    cvd.aKind === "concept" && /vapor deposition/i.test(cvd.aTitle || ""),
    `${cvd.aKind} / ${cvd.aTitle}`);

  /* An entry the encyclopaedia filed under another name.
   *
     "Graphene oxide" is seeded, fetched, and comes back titled "Graphite
     oxide" - the article it redirects to. So the entry was here all along,
     and the questions that want it reached the entry for graphene instead,
     which is a different material: a wrong definition rather than none. */
  const oxide = await page.evaluate(() => {
    const qs = ["what is graphene oxide", "what is reduced graphene oxide",
                "what is rGO", "what is graphite oxide"];
    return {
      entries: qs.map((q) => {
        const a = buildAnswer(q);
        return { q, kind: a.kind, title: (a.concept && a.concept.title) || null };
      }),
      /* And the alias must not swallow a question about measurements of
         those membranes, which is what it would do if it were applied
         where the question is routed rather than where it is matched. */
      membrane: (() => {
        const a = buildAnswer("water permeance of graphene oxide membranes");
        return { kind: a.kind, family: a.family && a.family.key };
      })(),
    };
  });
  const wrongEntry = oxide.entries.filter((e) =>
    e.kind !== "concept" || !/graphite oxide/i.test(e.title || ""));
  check("the oxide entry is reached by the names people use for it",
    wrongEntry.length === 0,
    wrongEntry.map((e) => `"${e.q}" -> ${e.kind}/${e.title}`).join(" | "));
  check("and a question about measuring those membranes is still that",
    oxide.membrane.kind === "property"
      && oxide.membrane.family === "water_permeance",
    JSON.stringify(oxide.membrane));

  /* Asking how something turned out is not asking what it is.
   *
     "How did Si/graphene cell run 14 perform?" came back as the entry for
     graphene, from a last-resort branch that read the score of the best
     entry and nothing about the question. It came back confident, so the
     question was never handed on - and a researcher's own run is the one
     thing only their own data can answer. Both roads to that branch are
     gated now, and a question about an outcome must stay escalatable. */
  const OUTCOME = [
    "How did Si/graphene cell run 14 perform?",
    "How did Zr/rGO run 7 perform?",
    "how did sample 3 behave",
    "results of batch 12",
  ];
  const outcomes = await page.evaluate((qs) => qs.map((q) => {
    const a = buildAnswer(q);
    return { q, kind: a.kind,
             escalatable: typeof worthEscalating === "function"
               ? worthEscalating(a) : null };
  }), OUTCOME);
  const asserted = outcomes.filter((r) => r.kind === "concept");
  check("a question about how something performed is not given a definition",
    asserted.length === 0,
    asserted.map((r) => `"${r.q}" -> ${r.kind}`).join(" | "));
  /* Open to being answered elsewhere, but only where there is somewhere
     for it to go. "How did sample 3 behave" and "results of batch 12" name
     nothing this library holds - no material, no quantity - so they are as
     unanswerable here as a question about the capital of France, and the
     agent is held to the same library. Refusing those outright is right.
     What must not happen is a question that does name the subject being
     closed off, which is what a confident definition did to it. */
  const named = outcomes.filter((r) => /graphene|rgo/i.test(r.q));
  check("and one that names the subject stays open to be answered elsewhere",
    named.length >= 2 && named.every((r) => r.escalatable !== false),
    named.filter((r) => r.escalatable === false)
      .map((r) => `"${r.q}"`).join(" | "));
  /* While "how does it work" is a question about a thing and still is. */
  const howWorks = await page.evaluate(() => {
    const a = buildAnswer("how does chemical vapour deposition work");
    return { kind: a.kind, title: (a.concept && a.concept.title) || null };
  });
  check("while asking how something works still reaches its entry",
    howWorks.kind === "concept" && /vapor deposition/i.test(howWorks.title || ""),
    JSON.stringify(howWorks));

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));

  console.log(`\nRouting: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
