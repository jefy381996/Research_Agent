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

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));

  console.log(`\nRouting: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
