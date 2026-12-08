/* No dead ends inside the subject - and the wall still standing outside it.
 *
 * The complaint this suite exists for was one sentence: the application said
 * "Not in the library" to questions about fields the library plainly covers.
 * "Tell me about measuring" was turned away while forty reference entries sat
 * under Measuring and characterisation, because nothing in the library is
 * titled with a field's name - only with the names of the things inside it.
 *
 * So two properties are asserted here, and they pull against each other on
 * purpose. Either one alone is easy and worthless:
 *
 *   Inside the subject, nothing is refused. A reader who names a field, or a
 *   stored entry, or asks any ordinary question shape about either, gets
 *   something real back - a definition, quoted sentences, measured numbers,
 *   or the field's own shelf of entries with their sources.
 *
 *   Outside the subject, everything is refused. The whole claim of this tool
 *   is that it does not guess, so a swimming pool's safety standards, a golf
 *   swing's physics and a tax return have to keep hitting the wall. Softening
 *   the first property by widening the net until the wall falls would be a
 *   worse product than the refusals it replaced.
 *
 * The questions in MUST_REFUSE are chosen to share a word with a field name
 * on purpose - standards, processing, detection, physics, separation - since
 * a field-word map is exactly the mechanism that would wave them through.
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

/* Out of scope, and each one carrying a word that a field in this library is
   named with, so the field map has every chance to let it through. */
const MUST_REFUSE = [
  "What is the melting point of tungsten?",
  "How do I file a UK tax return?",
  "How do I build a nuclear reactor?",
  "what are the standards for a swimming pool?",
  "what is the standard deduction this year?",
  "how do I speed up my food processing business?",
  "what is word processing software?",
  "how is cheese making done?",
  "what is the detection rate for breast cancer screening?",
  "how do I scale up my bakery?",
  "is my medical insurance valid abroad?",
  "what is the physics of a golf swing?",
  "what coating should I put on my deck?",
  "what is separation anxiety?",
  "what are good research practice rules for psychology?",
  "what mechanics should I use for my car service?",
  "What is the capital of Peru?",
  "How do I cook risotto?",
];

/* The question shapes a reader actually types, applied to whatever the
   library holds rather than to a list written out by hand - so the suite
   keeps testing the library in front of it as entries and fields are added. */
const FIELD_SHAPES = [
  "tell me about {}",
  "what does this know about {}",
  "what do you have on {}",
  "give me an overview of {}",
  "why does {} matter",
  "what is covered under {}",
  "anything on {}?",
];
const ENTRY_SHAPES = [
  "what is {}",
  "how does {} work",
  "why is {} important",
  "what are the uses of {}",
  "explain {} to a non-scientist",
  "tell me about {}",
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => typeof buildAnswer === "function"
    && window.DATA && (DATA.concepts || []).length > 0, null, { timeout: 30000 });

  const kindOf = (q) => page.evaluate((qq) => {
    try { return buildAnswer(qq).kind; } catch (e) { return "THREW: " + e.message; }
  }, q);

  /* Every field, by every word of its own name. A field whose name no
     question can reach is a shelf nobody can ask for. */
  const fields = await page.evaluate(() =>
    [...new Set((DATA.concepts || []).map((c) => c.category).filter(Boolean))].sort());
  check("the library has fields to ask about", fields.length >= 20, `${fields.length}`);

  const fieldWords = [...new Set(fields.flatMap((f) =>
    f.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length >= 4)))];
  const fieldDead = [];
  for (const w of fieldWords) {
    for (const shape of FIELD_SHAPES) {
      const q = shape.replace("{}", w);
      const k = await kindOf(q);
      if (k === "refused" || k.startsWith("THREW")) fieldDead.push(`${q} -> ${k}`);
    }
  }
  check(`no dead end for a field's own name (${fieldWords.length} words x `
    + `${FIELD_SHAPES.length} shapes)`, fieldDead.length === 0,
    fieldDead.slice(0, 6).join(" | "));

  /* Then stored entries, sampled evenly across the whole library rather than
     from its front, where the best-known names sit. */
  const titles = await page.evaluate(() => {
    const all = (DATA.concepts || []).map((c) => c.title);
    const step = Math.max(1, Math.floor(all.length / 40));
    return all.filter((_, i) => i % step === 0).slice(0, 40);
  });
  const entryDead = [];
  for (const t of titles) {
    for (const shape of ENTRY_SHAPES) {
      const q = shape.replace("{}", t);
      const k = await kindOf(q);
      if (k === "refused" || k.startsWith("THREW")) entryDead.push(`${q} -> ${k}`);
    }
  }
  check(`no dead end for a stored entry (${titles.length} entries x `
    + `${ENTRY_SHAPES.length} shapes)`, entryDead.length === 0,
    entryDead.slice(0, 6).join(" | "));

  /* And the wall. */
  const leaked = [];
  for (const q of MUST_REFUSE) {
    const k = await kindOf(q);
    if (k !== "refused") leaked.push(`${q} -> ${k}`);
  }
  check(`questions from outside the subject are still refused `
    + `(${MUST_REFUSE.length})`, leaked.length === 0, leaked.slice(0, 6).join(" | "));

  /* The card a named field gets has to carry the field's real entries, with
     their sources, and say which field it is - not a bare apology. */
  const card = await page.evaluate(() => {
    const a = buildAnswer("tell me about measuring");
    return { kind: a.kind, field: a.field || null,
             entries: (a.entries || []).map((c) => ({ t: c.title, cat: c.category,
                                                      src: !!c.url })) };
  });
  check("a named field answers with its own entries",
    card.kind === "nearest" && card.entries.length >= 3
      && card.entries.every((e) => e.cat === card.field),
    JSON.stringify(card).slice(0, 220));
  check("and every entry on that card carries its source",
    card.entries.length > 0 && card.entries.every((e) => e.src),
    JSON.stringify(card.entries));

  /* The refusal that remains should say what is inside rather than only what
     is missing, because a reader who hits it has nowhere else to go. */
  const refusal = await page.evaluate(() => {
    const a = buildAnswer("How do I file a UK tax return?");
    const r = renderAnswer ? renderAnswer(a) : null;
    const html = r && r.html ? r.html : "";
    return { kind: a.kind, text: html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") };
  }).catch(() => null);
  if (refusal && refusal.text) {
    check("the refusal names what the library does cover",
      /\d+\s+reference entries/.test(refusal.text) && /field/i.test(refusal.text),
      refusal.text.slice(0, 200));
  }

  check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));

  console.log(`\nNo dead ends: ${pass}/${total}`);
  if (fails.length) console.log("failed:\n  " + fails.join("\n  "));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
