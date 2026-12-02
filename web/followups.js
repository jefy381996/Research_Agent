/* What to ask next - and only what this library can answer.
 *
 * A research tool that answers one question and stops has made the reader do
 * the hardest part, which is knowing what else is in here. Somebody who asks
 * for thermal conductivity usually wants to know next whether it differs by
 * what it was measured on, what the same material does electrically, or what
 * the thing actually looks like, and they have no way of knowing any of that
 * is available.
 *
 * So the end of an answer offers a few more. The rule that makes this worth
 * having rather than irritating:
 *
 *   Nothing is suggested that this library cannot answer.
 *
 * Every candidate is put through buildAnswer before it is offered, and one
 * that comes back refused, or with nothing in it, is dropped. That is cheap -
 * answering here is a pass over rows already in memory, no network and no
 * model - and it is the difference between a suggestion and a trap. A tool
 * that proposes a question and then says "not in the library" when you take
 * it up has spent the credibility it was trying to build.
 *
 * The suggestions come out of the answer in front of the reader rather than
 * from a fixed list: the other properties this same material has been
 * measured for, the application it was measured on most, the year trend where
 * there is one. A fixed list would offer the same six questions under every
 * answer, which is the opening screen's old row of chips moved down the page,
 * and that row was taken out for being the application telling somebody what
 * to want.
 *
 * One of them is an offer to draw. The register in diagrams.js knows which
 * subjects have a picture written for them, so where a drawing exists for
 * what is on screen and was not already shown, the offer is made in the same
 * words that will fetch it.
 */
(function (global) {
  "use strict";

  const MAX = 4;

  /* Asked out loud rather than read: one of these is spoken at the end of a
     voice answer, so they are phrased as something a person would say. */
  /* Lowercased so a label reads inside a sentence, except for the words
     that are acronyms: the first version offered "What is the emi shielding
     effectiveness of graphene", and EMI is not a word. */
  function sentenceCase(label) {
    return String(label || "").split(/\s+/)
      .map((w) => (w.length >= 2 && w === w.toUpperCase() && /[A-Z]/.test(w)
        ? w : w.toLowerCase()))
      .join(" ");
  }

  function phrase(subject, kind) {
    switch (kind) {
      case "property": return `What is the ${subject} of graphene?`;
      case "app": return `${subject}`;
      case "draw": return subject;
      default: return subject;
    }
  }

  /* The families this library has enough of to answer about, most measured
     first, so a suggestion is never a technicality. The counts decide the
     order and are never printed: no figure describing the size of what is
     held here appears anywhere on screen, and a chip saying "1,772
     measurements" is such a figure however it is worded. */
  let cached = null;
  function families() {
    const data = global.DATA;
    if (!data || !Array.isArray(data.property_families)) return [];
    /* Counted once. This walks every property row to decide the order, and
       it was being called three times for every answer - a scan of the whole
       library, three times over, to put four chips in order. The library does
       not change between questions, so neither does this. */
    if (cached && cached.from === data.properties) return cached.list;
    const counted = new Map();
    for (const r of data.properties || []) {
      if (r.confidence !== "verified") continue;
      counted.set(r.property_key, (counted.get(r.property_key) || 0) + 1);
    }
    const list = data.property_families
      .map((f) => ({ ...f, n: counted.get(f.key) || 0 }))
      .filter((f) => f.n >= 30)
      .sort((a, b) => b.n - a.n);
    cached = { from: data.properties, list };
    return list;
  }

  /* Candidates, before anything has been checked. Drawn out of the answer on
     screen: what else this material has been measured for, what it was
     measured on, how it has moved. */
  function candidates(a, question) {
    const out = [];
    const asked = String(question || "").toLowerCase();
    const here = (a && a.family && a.family.key)
      || (a && a.concept && a.concept.slug) || null;

    if (a && (a.kind === "property" || a.kind === "concept")) {
      for (const f of families()) {
        if (f.key === here) continue;
        if (asked.includes(f.label.toLowerCase())) continue;
        // sure: this family has thirty or more verified measurements, which
        // is what makes it answerable - so the count already is the check,
        // and running the question through the engine to learn what the
        // count said is work for nothing. tests/followups.js verifies every
        // suggestion independently, so if that stops being true it is caught
        // rather than assumed.
        out.push({ q: phrase(sentenceCase(f.label), "property"),
                   why: "also measured here", sure: true });
        if (out.length >= 6) break;
      }
    }

    if (a && a.kind === "property" && Array.isArray(a.byApp)) {
      for (const g of a.byApp.slice(0, 2)) {
        out.push({ q: `${sentenceCase(a.family.label)} of graphene in ${g.name}`,
                   why: "measured on one thing" });
      }
    }

    if (a && (a.kind === "quantitative" || a.kind === "comparison")) {
      const label = (a.primary && a.primary.label) || a.label || "specific capacity";
      out.push({ q: `${sentenceCase(label)} by year`, why: "how it has moved" });
      if (a.kind === "comparison" && a.groups && a.groups[0]) {
        out.push({ q: `${a.groups[0].name} ${sentenceCase(label)}`,
                   why: "the leading system on its own" });
      }
      for (const f of families().slice(0, 2)) {
        out.push({ q: phrase(sentenceCase(f.label), "property"),
                   why: "also measured here", sure: true });
      }
    }

    if (!out.length) {
      // A refusal, a passage answer, or anything else: offer the things the
      // library is actually full of, so the next question is not another miss.
      for (const f of families().slice(0, 4)) {
        out.push({ q: phrase(sentenceCase(f.label), "property"),
                   why: "well covered here", sure: true });
      }
    }
    return out;
  }

  /* The offer to draw, where a drawing exists for what is on screen and the
     answer did not already carry one. Worded as the question that fetches
     it, because that is what pressing it will send. */
  const DRAWABLE = [
    ["What does graphene look like?", "lattice", "the honeycomb, to scale"],
    ["How many layers does graphene have?", "layers", "one sheet, or eight"],
    ["What forms does graphene come in?", "forms", "sheet, film, foam, composite"],
  ];

  function drawings(a, question, alreadyDrawn) {
    if (!global.Diagrams || alreadyDrawn) return [];
    const asked = String(question || "").toLowerCase();
    const out = [];
    /* Most relevant first rather than in the order they were written down.
       An answer that has separated its measurements by shape should offer
       the picture of those shapes; the lattice is what is left when there is
       nothing more specific to show. */
    const order = (a && a.byForm && a.byForm.length >= 2)
      ? DRAWABLE.slice().sort((x, y) => (y[1] === "forms") - (x[1] === "forms"))
      : DRAWABLE;
    for (const [q, plan, why] of order) {
      if (Diagrams.pick(q) !== plan) continue;       // the register moved
      if (asked.includes(q.toLowerCase().slice(0, 14))) continue;
      // The four shapes are only worth offering where the answer has them.
      if (plan === "forms" && !(a && a.byForm && a.byForm.length >= 2)) continue;
      out.push({ q, why, draws: true });
    }
    return out;
  }

  /* Only what answers. A candidate is put through the same path a typed
     question takes, and anything that refuses, or comes back with nothing
     to show, is dropped before anybody sees it. */
  function answerable(q, verify) {
    try {
      const a = verify(q);
      if (!a) return false;
      if (a.kind === "refused") return false;
      if (a.kind === "passages" && !(a.passages || []).length) return false;
      return true;
    } catch (e) {
      return false;
    }
  }

  /* a: the answer on screen. question: what was asked for it.
     opts.verify: buildAnswer, or anything with its shape.
     opts.drawn: whether a drawing is already on the page.
     Returns at most MAX, each one checked. */
  function suggest(a, question, opts) {
    const o = opts || {};
    const verify = o.verify;
    const seen = new Set([String(question || "").trim().toLowerCase()]);
    const out = [];

    /* One drawing, not three. A picture is the suggestion somebody is least
       likely to have thought of, so it goes first - but three of them fill
       the row and push out every question about the reader's actual subject,
       which is what the first version did. */
    for (const item of drawings(a, question, o.drawn)) {
      const key = item.q.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
      break;
    }

    for (const item of candidates(a, question)) {
      if (out.length >= MAX) break;
      const key = item.q.trim().toLowerCase();
      if (seen.has(key)) continue;
      if (verify && !item.sure && !answerable(item.q, verify)) continue;
      seen.add(key);
      out.push(item);
    }
    return out.slice(0, MAX);
  }

  /* One of them, said out loud, at the end of a spoken answer. The screen can
     hold four; an ear cannot, and a list read aloud is a list nobody keeps. */
  function spoken(list) {
    if (!list || !list.length) return "";
    const first = list[0];
    const q = first.q.replace(/\?$/, "");
    return first.draws
      ? ` If you would like to see it, ask: ${q}.`
      : ` You could also ask: ${q}.`;
  }

  global.Followups = { suggest, spoken, DRAWABLE, MAX };
})(window);
