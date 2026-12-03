/* When one engine does not answer the question, the other gets a turn.
 *
 * The subtlety is what counts as "does not answer". Instant almost never
 * refuses: it picks whichever branch it can match and returns something. Asked
 * why silicon anodes crack, it returns a table of capacities; asked how much
 * graphene strengthens epoxy, it returns quoted prose with no figure in it.
 * Both look like answers and neither is one, and the first version of this
 * handoff escalated on outright refusals only, so in practice it never fired.
 *
 * So these cases test the shape of the answer against the shape of the
 * question, and the two guards that stop the switching running away: an
 * out-of-remit question is never escalated, and a handed-over run never hands
 * back.
 *
 * Run against a served instance:  node tests/handoff_ui.js [url]
 */
const { chromium } = require("playwright");
const URL = process.argv[2] || "http://127.0.0.1:8099/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* Which questions should be handed to the agent, and which Instant answers
   properly on its own. Checked against the predicate, with no model needed. */
const SHAPES = [
  // quoted passages are Instant reporting its own failure, whatever was asked
  [true,  "Do graphene separators suppress lithium dendrites?"],
  [true,  "What is C-rate?"],
  [true,  "How is graphene made?"],
  [true,  "Is graphene oxide toxic to human cells?"],
  [true,  "How much does graphene improve the strength of epoxy?"],
  [true,  "How does CVD growth differ from liquid exfoliation?"],
  // asked why; rules can only match and count
  [true,  "Why do silicon anodes crack during cycling?"],
  [true,  "What limits the cycle life of silicon graphene anodes?"],
  // asked which is better; needs weighing, not matching
  [true,  "What is the best electrolyte for a lithium-sulfur cell?"],

  // Instant answered the shape that was asked for; leave it alone
  [false, "What is graphene?"],
  [false, "Explain chemical vapor deposition"],
  [false, "What capacity do silicon graphene anodes reach?"],
  [false, "What thermal conductivity do graphene composites reach?"],
  [false, "Compare material systems on capacity in lithium-ion anodes"],
  [false, "How has capacity changed by year for graphene anodes?"],
  [false, "An electrode at 1200 mAh/g and 3.7 V, what is the energy density?"],

  // outside the remit: a decision the agent is held to as well, not a miss
  [false, "Which graphene company should I invest in?"],
  [false, "What will battery prices be in 2030?"],
  [false, "Write me a poem about the sea."],
  [false, "Should I buy a graphene battery?"],

  // outside the subject: nothing in the question touches the library's own
  // vocabulary, so the agent would spend a call to reach the same refusal
  [false, "How do I file a UK tax return?"],
  [false, "Who won the 2022 football world cup?"],
  [false, "What is the best pizza topping?"],

  // Tungsten is not an exception to that rule, it is the rule working. The
  // corpus holds "Atomic Tungsten on Graphene" and "Tungsten oxide/reduced
  // graphene oxide composite electrodes", so a tungsten question is about
  // something this library has papers on and the agent should look. It will
  // not find a melting point, and will say so - which is the right answer
  // arrived at properly rather than guessed at by a vocabulary that had
  // never heard of tungsten.
  [true,  "What is the melting point of tungsten?"],
];

/* End to end, with the agent reachable. */
/* A question is asked once, so a handed-over question is one turn, not two.
   It used to open a second block headed "Trying the agent instead." - present
   tense, never updated, and sitting under a full card painted for the attempt
   that had just failed. Three answer-shaped blocks for one question, and the
   thread still read as though it were trying after the answer had arrived.

   So the turn count is one throughout, and what is checked is the line inside
   it: that it appears when a handover happens, says nothing when one does
   not, and reaches the past tense once there is an answer under it. */
const FLOWS = [
  ["a near miss is handed to the agent", "instant",
   "Why do silicon anodes crack during cycling?", 1, "Researched further"],
  ["a good answer is left alone", "instant",
   "What capacity do silicon graphene anodes reach?", 1, null],
  ["an out-of-remit question is never handed over", "instant",
   "Write me a poem about the sea.", 1, null],
  // The last field says whether the agent is available for this flow. It used
  // to be whatever the server happened to be configured with, which is why
  // this one only passed on a deployment with no model key.
  ["the agent falls back when it cannot run", "agent",
   "What is an anode?", 1, "Answered from the library", false],
];

async function run(page, mode, question, wait) {
  await page.evaluate(() => { document.getElementById("thread").innerHTML = ""; });
  await page.locator(`.mode[data-mode="${mode}"]`).click().catch(() => {});
  await sleep(250);
  await page.fill("#ask", question);
  await page.click("#send");
  await sleep(wait);
  return page.evaluate(() => [...document.querySelectorAll("#thread .turn")].map((t) => {
    const h = t.querySelector(".handover");
    return {
      handoff: h ? h.innerText.replace(/\s+/g, " ").trim() : "",
      // "0" while it is working, "1" once there is an answer under it.
      done: h ? h.dataset.done : null,
      asked: !!t.querySelector(".qbub"),
      shown: !!t.querySelector(".defcard, .headline, .srcs, .prose, .refusal"),
      // The furniture of an answer: one set of it, under the answer that
      // stands, and none at all on an attempt that was handed over.
      acts: t.querySelectorAll(".acts").length,
    };
  }));
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

  /* What is under test is the routing, not the model. Served without a model
     key the agent never runs, so these flows were exercised against a stub;
     served with one it runs for real, calls a provider over the network, and
     the suite timed out - so it passed on a configuration that never ships
     and failed on the one that does. The agent endpoint is answered here
     instead, with the same stream of events the real one emits, so the suite
     tests the same thing whether a key is set or not. */
  let agentWorks = true;             // flipped by the flows that test failure
  await page.route("**/api/agent", async (route) => {
    const events = agentWorks
      ? [{ type: "start", model: "stub" },
         { type: "tool_call", name: "search_evidence" },
         { type: "tool_result", name: "search_evidence", rows: 3 },
         { type: "answer", markdown: "A stubbed answer, so routing can be tested.",
           refs: [] }]
      // What the server sends when it has no model key. The client falls back
      // to Instant on this, which is the behaviour the last flow is about.
      : [{ type: "error", code: "no_key",
           message: "GROQ_API_KEY is not set, so the agent cannot think." }];
    await route.fulfill({
      status: 200,
      contentType: "application/x-ndjson",
      body: events.map((e) => JSON.stringify(e)).join("\n") + "\n",
    });
  });

  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.DATA && window.DATA.rows
    && window.DATA.rows.length > 0, null, { timeout: 60000 });
  await sleep(1200);

  let pass = 0, total = 0;

  const shapes = await page.evaluate((cases) => cases.map(([want, q]) => {
    const a = window.build(q);
    return { want, q, kind: a.kind, wanted: a.wanted, got: worthEscalating(a) };
  }), SHAPES);
  for (const r of shapes) {
    total += 1;
    const ok = r.got === r.want;
    pass += ok ? 1 : 0;
    console.log(`  ${ok ? "PASS" : "FAIL"}  ${r.want ? "hand over" : "keep     "}`
      + `  ${String(r.wanted).padEnd(10)} ${String(r.kind).padEnd(12)} ${r.q.slice(0, 50)}`);
  }

  // What is under test is the routing, not the model: each flow below sets
  // the availability it is about.

  for (const [name, mode, q, wantTurns, wantHandoff, available] of FLOWS) {
    total += 1;
    // Set the condition the flow is about, rather than inheriting whatever
    // the server was started with. AGENT.available is what decides whether
    // the agent can actually run; agentCanTry only decides whether Instant
    // bothers to hand over.
    // Whether the agent answers is decided by the endpoint, not by a flag:
    // askAgent calls it and falls back on an error. Agent mode still has to
    // be selectable, so availability stays on and only the call fails.
    agentWorks = available !== false;
    await page.evaluate(() => {
      AGENT.available = true;
      window.agentCanTry = () => true;
    });
    const turns = await run(page, mode, q, 9000);
    const handoff = turns.find((t) => t.handoff);
    const ok = turns.length === wantTurns
      && (wantHandoff
            ? !!handoff && handoff.handoff.includes(wantHandoff) && handoff.done === "1"
            : !handoff)
      && turns.some((t) => t.shown)
      // One question, one bubble, and one set of actions under the answer.
      && turns.filter((t) => t.asked).length === 1
      && turns.reduce((n, t) => n + t.acts, 0) <= 1;
    pass += ok ? 1 : 0;
    console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}`);
    if (!ok) console.log(`        ${turns.length} turn(s), handoff `
      + `${handoff ? JSON.stringify(handoff.handoff.slice(0, 60)) + " done=" + handoff.done : "none"}`
      + `, acts ${turns.reduce((n, t) => n + t.acts, 0)}`);
  }

  /* The toggle has to show which engine is running. Leaving the Instant pill
     lit while the agent works tells the reader the opposite of the truth. */
  const modeOf = () => page.evaluate(() => ({
    instant: document.querySelector('.mode[data-mode="instant"]').getAttribute("aria-checked"),
    agent: document.querySelector('.mode[data-mode="agent"]').getAttribute("aria-checked"),
  }));
  total += 1;
  agentWorks = true;
  await page.evaluate(() => {
    AGENT.available = true;
    window.agentCanTry = () => true;
  });
  await run(page, "instant", "Why do silicon anodes crack during cycling?", 6000);
  const onAgent = await modeOf();
  const flipped = onAgent.agent === "true" && onAgent.instant === "false";
  pass += flipped ? 1 : 0;
  console.log(`  ${flipped ? "PASS" : "FAIL"}  the toggle moves to Agent when Instant hands over`);

  // Force the condition under test rather than relying on the deployment to
  // supply it. Deleting the stub left the real check in place, which answers
  // "is a model key set?" - so this passed on a server without one and failed
  // on a server with one, which is the configuration that actually ships.
  // The behaviour being tested is what happens when the agent cannot run.
  total += 1;
  agentWorks = false;
  await run(page, "agent", "What is an anode?", 8000);
  const backOnInstant = await modeOf();
  const flippedBack = backOnInstant.instant === "true" && backOnInstant.agent === "false";
  pass += flippedBack ? 1 : 0;
  console.log(`  ${flippedBack ? "PASS" : "FAIL"}  the toggle moves back when the agent falls back`);
  agentWorks = true;

  // A handed-over run must never hand back, however long we wait.
  total += 1;
  const chain = await run(page, "instant", "Why do silicon anodes crack during cycling?", 12000);
  const noLoop = chain.length <= 2;
  pass += noLoop ? 1 : 0;
  console.log(`  ${noLoop ? "PASS" : "FAIL"}  a handed-over run never hands back `
    + `(${chain.length} turns)`);

  console.log(`\nHandoff scorecard: ${pass}/${total}`);
  if (errors.length) console.log("console errors:\n  " + errors.slice(0, 5).join("\n  "));

  await browser.close();
  process.exit(pass === total && errors.length === 0 ? 0 : 1);
})();
