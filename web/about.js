/* The application, asked about itself.
 *
 * Every question about this tool used to get the same card. "Who are you",
 * "what is your purpose", "how do you work" and "where does your data come
 * from" are four different questions and they were given one answer, which
 * is the behaviour of a brochure rather than of something you are talking
 * to. Ask it twice and you learn it has one thing to say.
 *
 * So there are topics, matched in order from the most specific wording to
 * the least, each a different answer rather than the same answer rephrased:
 * what it is, what it is for, what it can do, how it reaches an answer,
 * where the material comes from, what it will not do, and what it actually
 * is under the surface. The last one exists because somebody will ask, and
 * the only answer worth giving is the true one.
 *
 * Two rules hold across all of them. No figure for how much is held here -
 * nothing on this screen states one. And nothing claims a capability the
 * application does not have, because the whole argument of this tool is that
 * you can check what it tells you, and the first thing worth checking is
 * what it says about itself.
 */
(function (global) {
  "use strict";

  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const list = (items) => `<ul class="abt">${items
    .map((t) => `<li>${t}</li>`).join("")}</ul>`;

  /* Ordered: the first whose words match wins, so the specific questions are
     tested before the catch-alls. "What can you do" must not be swallowed by
     the rule that matches "what ... you". */
  const TOPICS = [
    {
      key: "nature",
      /* "What are you" asks what kind of thing this is, which is this
         topic; "who are you" asks what it is called, which is `identity`.
         They were both answered by `identity`, in the same words. The
         lookahead keeps "what are you for" with purpose and "what are you
         capable of" with capabilities, both of which read the same first
         three words. */
      test: /\b(?:are\s+you\s+(?:an?\s+)?(?:ai|a\s*i\b|bot|robot|human|real|chatgpt|gpt|llm|language\s+model|machine))\b|\bare\s+you\s+(?:really\s+)?(?:a\s+)?person\b|\bwhat\s+model\s+(?:are|is)\s+(?:you|this|it)\b|\bwhich\s+model\s+(?:are|is|do|does)\s+(?:you|this|it)\b|\bwhat\s+are\s+you\b(?!\s+(?:capable|able|for|doing|going|good))/i,
      kicker: "what is behind this",
      /* Asked which model it is, it answers about the model; asked what it
         is, it answers what kind of thing it is. The same two engines
         either way - what changes is which one the question was about. */
      title: (q) => (/\bmodel\b/i.test(String(q))
        ? "Two engines, and only one of them is a model."
        : "Not a person, and not a model pretending to know things."),
      body: `<p>Most of what you see here is not a model at all. Instant
        answers are rules reading a stored library: they match your question
        against measurements already extracted from papers, count them, and
        show you the sentence each came from. No model is involved, and the
        same question gives the same answer every time.</p>
        <p>The agent is different. When the rules cannot answer, a language
        model plans the search, calls the same tools you could call, and
        writes the answer. It is told to answer only from what those tools
        return, and every figure it states is checked back against a source
        before you see it &mdash; the badge on the answer says whether that
        check passed.</p>
        <p class="dim">So: not a person, and not a model pretending to know
        things. A library with a reader in front of it.</p>`,
      spoken: (q) => (/\bmodel\b/i.test(String(q))
        ? "Only one of the two engines here is a model. Most answers are "
          + "rules reading a stored library, with no model involved at all. "
          + "When the rules cannot answer, a language model plans the search "
          + "and writes the answer from what the tools return, and every "
          + "figure it states is checked against a source first."
        : "Not a person, and not a model pretending to know things: a "
          + "library with a reader in front of it. Most answers are rules "
          + "reading that library, with no model involved at all. When the "
          + "rules cannot answer, a language model plans the search and "
          + "writes the answer from what the tools return."),
    },
    {
      key: "sources",
      test: /\b(?:where|what)\s+(?:does|do|is)\s+(?:your|the)\s+(?:data|information|numbers?|figures?)\b|\byour\s+(?:data|sources?|papers?|library|corpus|database)\b|\bwhere\s+(?:do|does)\s+(?:you|this|it)\s+get\b|\b(?:data|information)\s+come\s+from\b|\bwhat\s+(?:data|papers?|sources?|library)\s+(?:do|does|are)\s+(?:you|your|this|it)\b/i,
      kicker: "where this comes from",
      title: "Measurements read out of published papers, one sentence at a time.",
      body: `<p>Papers are collected from open indexes, their abstracts and,
        where the publisher allows it, their full text. A measurement is only
        kept when a sentence actually states it &mdash; a number with a unit,
        attached to a material, in a sentence somebody wrote.</p>
        ${list([
          "<b>Every figure keeps its sentence</b> and a link to the paper, so you can read what was really said rather than what was extracted.",
          "<b>Definitions</b> come from open reference sources, named and licensed, and are shown as quotations rather than paraphrased.",
          "<b>Nothing is invented</b> to fill a gap. Where a figure is not in the papers here, you are told so.",
        ])}
        <p class="dim">Measurements that fail a check are kept and marked
        rather than deleted, so you can see what was not vouched for.</p>`,
      spoken: "Measurements read out of published papers, one sentence at a "
        + "time. A figure is only kept when a sentence actually states it, "
        + "and every figure keeps that sentence and a link to the paper.",
    },
    {
      key: "method",
      test: /\bhow\s+(?:do|does|did|would)\s+(?:you|this|it)\s+(?:work|answer|know|decide|find)\b|\bhow\s+(?:does\s+)?(?:this|it)\s+work\b|\bhow\s+are\s+you\s+built\b|\bhow\s+do\s+you\s+get\b/i,
      kicker: "how an answer is reached",
      title: "Rules first, and a researcher only when the rules fall short.",
      body: `<p>Your question is matched against the library by rule: which
        property, which material, which conditions. If that finds
        measurements, you get them instantly and free &mdash; with their
        spread, not a single number, because the published figures rarely
        agree.</p>
        <p>When the rules cannot answer &mdash; a question about why
        something happens, or one needing a figure nobody extracted &mdash;
        it is handed to the agent, which plans its own steps across the same
        tools and writes the answer from what they return. The line above
        the answer tells you which happened.</p>
        ${list([
          "<b>Every step is shown</b> under <i>How it got there</i>, so a surprising answer can be taken apart.",
          "<b>Figures are checked</b> back against a source before the answer appears.",
        ])}`,
      spoken: "Rules first. Your question is matched against the library, and "
        + "if that finds measurements you get them instantly. When the rules "
        + "cannot answer, it is handed to the agent, which plans its own "
        + "steps and writes the answer from what the tools return. The line "
        + "above the answer tells you which happened.",
    },
    {
      /* Asked before `limits`, which used to own it.
       *
         "How accurate are you?" and "What can't you do?" were answered with
         the same words, and they are not the same question: one asks what is
         done to the figures, the other what the tool refuses to do. Two
         questions sharing one answer is the fault this whole file was
         written to remove, so it was worth a topic of its own. */
      key: "accuracy",
      test: /\bhow\s+(?:accurate|reliable|trustworthy|correct|good)\s+(?:are\s+you|is\s+(?:this|it|the\s+data))\b|\bcan\s+i\s+trust\b|\bhow\s+do\s+(?:i|you)\s+know\s+(?:it|this|the\s+(?:figures?|numbers?))\s+(?:is|are)\s+(?:right|correct|accurate)\b|\bare\s+(?:the\s+)?(?:figures?|numbers?)\s+(?:right|correct|accurate|reliable)\b|\bhow\s+is\s+(?:it|this)\s+checked\b|\bwhat\s+checks?\b/i,
      kicker: "what is done to every figure",
      title: "Every figure is checked, and the ones that fail are marked rather than dropped.",
      body: `<p>A figure is only kept when a sentence actually states it, and
        that sentence is kept with it. Then each one is checked, before you
        ever see it:</p>
        ${list([
          "<b>Against a stated range for that quantity.</b> A thermal conductivity of a million does not belong to any material.",
          "<b>Against the units it was reported in</b>, so a figure in one unit is not read as another.",
          "<b>Against the rest of its own row</b> &mdash; a capacity and a current that contradict each other.",
          "<b>Against the sentence's subject</b>, so a number about the electrolyte is not filed under the electrode.",
          "<b>Against what everybody else reported</b> for the same quantity, which is how a lone figure far from the rest gets noticed.",
        ])}
        <p>A figure that fails is kept and marked, not deleted, and it is left
        out of the headline figures while staying visible under Measurements.
        Deleting it would hide a disagreement, and a disagreement between
        papers is often the useful part.</p>
        <p class="dim">What none of this can catch: a perfectly plausible
        figure read out of the wrong sentence. That is why the sentence is on
        screen beside every number, and why the paper is one click away.</p>`,
      spoken: "Every figure is checked before you see it: against a stated "
        + "range for that quantity, against the units it was reported in, "
        + "against the rest of its own row, against what the sentence was "
        + "actually about, and against what everybody else reported. One "
        + "that fails is marked rather than deleted, and left out of the "
        + "headline figures. What no check catches is a plausible figure read "
        + "from the wrong sentence, which is why the sentence is always on "
        + "screen.",
    },
    {
      key: "limits",
      test: /\bwhat\s+(?:can(?:'|’)?t|cannot|can\s+not)\s+you\b|\byour\s+(?:limits?|limitations?|weakness)|\bwhat\s+(?:do|don(?:'|’)?t)\s+you\s+(?:not\s+)?know\b/i,
      kicker: "what this will not do",
      title: "It refuses more often than a search engine, on purpose.",
      body: `<p>The value here is not breadth. It is that a figure can be
        traced to the sentence it came from, which only holds if nothing is
        produced that cannot be traced.</p>
        ${list([
          "<b>It will not answer from outside this library.</b> If the papers here do not cover your question, you are told that rather than given something plausible.",
          "<b>It will not give advice, prices or predictions.</b> Those are not measurements and nobody published them.",
          "<b>It will not state a figure it cannot show you the source for.</b>",
        ])}
        <p>What it cannot tell you either: whether a plausible number was
        measured under the conditions a paper claims, whether a paper is
        itself wrong, or whether two measurements are fairly comparable. Those
        need reading the paper, which is why the link is always there.</p>`,
      spoken: "It refuses more often than a search engine, on purpose. It will "
        + "not answer from outside this library, will not give advice or "
        + "prices, and will not state a figure it cannot show you the source "
        + "for. If the papers here do not cover your question, it says so.",
    },
    {
      key: "capabilities",
      test: /\bwhat\s+can\s+you\s+do\b(?!\s+(?:with|for|about|to|on|using)\b)|\bwhat\s+do\s+you\s+do\b|\bwhat\s+are\s+you\s+(?:capable|able)\b|\byour\s+(?:capabilities|features|abilities)\b|\bwhat\s+else\s+can\s+you\b/i,
      kicker: "what you can ask for",
      title: "A figure, its spread, a comparison, a trend, or a picture.",
      body: `${list([
          "<b>A property</b> &mdash; and the range across everything published, not one number, because the field rarely agrees.",
          "<b>Samples separated</b> &mdash; a suspended sheet and the same carbon stirred into a resin are both graphene and sit orders of magnitude apart.",
          "<b>A comparison</b> between material systems, or how a figure has moved year by year.",
          "<b>Battery arithmetic</b>, with the formula and the inputs shown so you can check it.",
          "<b>A drawing</b> of the structure, where one has been written for the subject.",
          "<b>A conversation out loud</b> &mdash; press the microphone and talk.",
        ])}
        <p class="dim">Ask in your own words. There is no syntax to learn and
        nothing to select first.</p>`,
      spoken: "You can ask for a property and its spread across everything "
        + "published, for a comparison between materials, for how a figure "
        + "has moved year by year, for battery arithmetic with the formula "
        + "shown, or for a drawing of the structure. You can also press the "
        + "microphone and talk.",
    },
    {
      key: "purpose",
      test: /\byour\s+(?:purpose|point|goal|aim|job|reason)\b|\bwhat\s+are\s+you\s+for\b|\bwhy\s+(?:do\s+you\s+exist|were\s+you\s+(?:made|built))\b|\bwhat\s+is\s+(?:the\s+)?(?:point|purpose)\s+of\s+(?:this|you)\b|\bwhat\s+problem\b/i,
      kicker: "what this is for",
      title: "So you never have to take a number on trust.",
      body: `<p>Ask a general assistant for graphene's thermal conductivity
        and it gives you one number with nothing behind it. The number is
        usually somewhere in the published range, and you have no way to tell
        which paper it came from, what was measured, or whether anyone else
        got the same.</p>
        <p>The useful thing about published measurements is not the average.
        It is that many groups measured the same property and disagreed,
        and that you can go and read any one of them. That
        disagreement is what gets averaged away, and it is the part a
        researcher needs.</p>
        <p class="dim">So this shows the spread rather than a single figure,
        separates measurements that are not comparable, and puts the source
        sentence beside every number.</p>`,
      spoken: "So you never have to take a number on trust. Ask a general "
        + "assistant for a property and you get one figure with nothing "
        + "behind it. The useful thing about published measurements is that "
        + "groups disagree and you can go and read any one of them, so this "
        + "shows the spread rather than a single number, and the source "
        + "sentence beside each one.",
    },
    {
      key: "identity",
      test: /.*/,                     // the catch-all, so it must come last
      /* The catch-all cannot be part of the gate - it matches everything -
         so the wordings that mean "this is a question about the tool" and
         nothing more specific are listed here instead. */
      opens: /\b(?:who|what)\s+(?:are|r)\s+(?:you|u)\b|\bwhat\s+(?:is|are)\s+(?:this|your)\b|\bwhat\s+do\s+you\s+do\b|\btell\s+me\s+about\s+(?:you|yourself|this)\b|\bintroduce\s+yourself\b|\byour\s+name\b|^\s*(?:help|about)\s*[?!.]*\s*$/i,
      kicker: "about this tool",
      title: "I answer questions about graphene from measurements read out of published papers.",
      body: `<p>Every figure comes with the sentence it was taken from and a
        link to the paper. Ask for a property and you get the range across
        everything published rather than one number, with the samples that
        are not comparable held apart.</p>
        ${list([
          "<b>Ask in your own words.</b> There is no syntax and nothing to select first.",
          "<b>Ask what it can do</b>, how it works, where its data comes from, or what it will not do &mdash; each has its own answer.",
        ])}
        <p class="dim">If the papers here do not cover your question, you will
        be told so rather than given something plausible.</p>`,
      spoken: "I answer questions about graphene from measurements read out of "
        + "published papers, and every figure comes with the sentence it was "
        + "taken from. Ask me what I can do, how I work, or where my data "
        + "comes from, and each has its own answer.",
    },
  ];

  /* Is this a question about the tool at all?
   *
     Built out of the topics above rather than written beside them. There
     were two lists before - one deciding whether a question was about the
     application, one deciding which answer it got - and they drifted, so
     "what else can you do" and "what papers do you have" were recognised by
     the second and refused by the first. A question that has an answer here
     must be able to reach it, and one list cannot disagree with itself. */
  const GATE = new RegExp(TOPICS
    .map((t) => (t.test.source === "(?:)" || t.test.source === ".*"
      ? (t.opens ? t.opens.source : null) : t.test.source))
    .filter(Boolean).join("|"), "i");

  /* Which of them a question is asking. Always returns one: the last is a
     catch-all, because a question that reached here is about this tool and
     deserves an answer rather than a shrug. */
  function topicFor(question) {
    const q = String(question || "");
    for (const t of TOPICS) if (t.test.test(q)) return t;
    return TOPICS[TOPICS.length - 1];
  }

  /* A topic's title, body or spoken line may be a function of the question
     instead of a fixed string. One topic covers more than one way of asking
     - "what are you" and "what model are you" are both about what is behind
     this - and the honest answer to both is the same fact led with
     differently, rather than two topics saying one thing twice or one topic
     answering only the question it was named for. */
  const read = (v, q) => (typeof v === "function" ? v(q) : v);

  function card(question) {
    const t = topicFor(question);
    return `<div class="about" data-topic="${esc(t.key)}">
      <div class="k">${esc(t.kicker)}</div>
      <h3>${esc(read(t.title, question))}</h3>
      ${read(t.body, question)}</div>`;
  }

  function spoken(question) {
    const t = topicFor(question);
    return read(t.spoken, question);
  }

  global.About = { card, spoken, topicFor, TOPICS, GATE };
})(window);
