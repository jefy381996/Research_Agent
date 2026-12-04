/* The application, asked about itself.
 *
 * Every question about this tool used to get the same card. "Who are you",
 * "what is your purpose", "how do you work" and "where does your data come
 * from" are four different questions and they were given one answer, which
 * is the behaviour of a brochure rather than of something you are talking
 * to. Ask it twice and you learn it has one thing to say.
 *
 * Then the opposite fault, which was worse. The list of wordings that
 * counted as "about this tool" was eight patterns long, and anything else
 * fell through to the library. Measured on forty-five ordinary questions
 * somebody asks a tool they have just met, one reached an answer here. The
 * rest were refused - "Not in the library", three times in a row for three
 * ways of asking whether it can draw pictures - or, worse, answered with
 * quoted graphene papers: "are you free", "how fast are you" and "thanks"
 * all came back as passages out of the literature.
 *
 * So there are topics, matched in order from the most specific wording to
 * the least, each a different answer rather than the same answer rephrased,
 * and they cover what people actually ask: can you draw, can you talk, what
 * do you cost, where does my data go, can I bring my own, do you remember,
 * can I export, how do I see the source, what is the difference between the
 * two modes, how fast, how big, who made you, how are you different from a
 * general assistant, what will you not do, what should I ask, why did you
 * refuse, can you be wrong - and then the original seven.
 *
 * Underneath them is a net: a question addressed to this tool that reaches
 * a dead end in the library is answered here rather than refused. The
 * library can say "not in the library" about graphene. It cannot say it
 * about itself.
 *
 * Three rules hold across all of them. No figure for how much is held here -
 * nothing on this screen states one. Nothing names the model or who supplies
 * it. And nothing claims a capability the application does not have, because
 * the whole argument of this tool is that you can check what it tells you,
 * and the first thing worth checking is what it says about itself.
 */
(function (global) {
  "use strict";

  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const list = (items) => `<ul class="abt">${items
    .map((t) => `<li>${t}</li>`).join("")}</ul>`;

  /* Four questions this library demonstrably answers, used where a topic
     wants to end on something to try rather than on more about itself.
     They are the same four the rest of the application offers, which have
     each been put through the answering engine. */
  const TRY_LOOK = { q: "What does graphene look like?", why: "the honeycomb, to scale", draws: true };
  const TRY_HEAT = { q: "What is the thermal conductivity of graphene?", why: "a figure with its spread" };
  const TRY_AREA = { q: "What is the specific surface area of graphene?", why: "well covered here" };
  const TRY_CAP = { q: "What is the specific capacitance of graphene?", why: "well covered here" };

  /* Ordered: the first whose words match wins, so the specific questions are
     tested before the catch-alls. "What can you do" must not be swallowed by
     the rule that matches "what ... you", "are you better than ChatGPT" must
     not be swallowed by the rule that matches "are you ... ChatGPT", and
     "how big is your library" must be read before "your library". */
  const TOPICS = [
    {
      /* Whole-string only, so "hi" inside a word and "ok" inside a sentence
         are not greetings. Somebody who says hello is not asking a research
         question and was being handed quoted papers. */
      key: "greeting",
      test: /^\s*(?:hi|hey|hello|yo|hiya|howdy|sup|good\s+(?:morning|afternoon|evening|day)|thanks?|thank\s+you|thx|ty|cheers|nice|cool|great|ok|okay|bye|goodbye|see\s+ya)(?:\s+(?:there|again|all|everyone|mate|friend|you|a\s+lot|so\s+much|very\s+much))?[\s!.,?]*$/i,
      kicker: "hello",
      title: (q) => (/\b(?:thanks?|thank|thx|ty|cheers|nice|cool|great|ok|okay)\b/i.test(String(q))
        ? "Any time. Ask me something harder."
        : "Hello. Ask me about graphene."),
      body: `<p>Ask in your own words &mdash; a property, a comparison, how
        something has moved over the years, or what the material looks like.
        There is no syntax to learn and nothing to select first.</p>
        <p class="dim">Every figure you get back carries the sentence it was
        read out of and a link to the paper. Where the papers here do not
        cover your question, you will be told so rather than given something
        plausible.</p>`,
      spoken: (q) => (/\b(?:thanks?|thank|thx|ty|cheers)\b/i.test(String(q))
        ? "Any time. Ask me something harder — a property and its spread, a "
          + "comparison between two materials, or what graphene looks like."
        : "Hello. Ask me about graphene, in your own words — a property, a "
          + "comparison, or what the material looks like."),
      next: [TRY_LOOK, TRY_HEAT,
        { q: "What can you do?", why: "the short list" }],
    },
    {
      /* Three ways of asking this got three identical refusals on a live
         screen, which is what started this file's second rewrite.
       *
         Reached only by the net, never by the gate. "Show me a diagram of
         the lattice" is a request to be shown something, and the library
         has a drawing for it; a topic that explains what this tool can draw
         would be a worse answer than the drawing. So the library goes
         first, and this answers the ones it could not. */
      key: "images",
      netOnly: true,
      test: /\b(?:generate|create|make|produce|render|draw|sketch|paint|show|see|display)\b[^?.!]{0,24}\b(?:image|images|picture|pictures|photo|photos|drawing|drawings|diagram|diagrams|illustration|graphic|graphics|art|visual|visuals)\b|\b(?:image|images|picture|pictures|photo|photos|diagram|diagrams|graphic|graphics|visual|visuals|drawing|drawings)\b[^?.!]{0,20}\b(?:from\s+scratch|on\s+demand)\b|\b(?:can|do|will)\s+you\s+draw\b|\bwhy\s+(?:can(?:'|’)?t|cannot|can\s+not|no|don(?:'|’)?t)\s*(?:you\s+)?(?:generate|create|make|do|have|produce)?\s*(?:any\s+)?(?:image|images|picture|pictures|photo|photos|diagram|diagrams)\b|\b(?:do|have)\s+you\s+(?:have|got)\s+(?:any\s+)?(?:image|images|picture|pictures|diagram|diagrams)\b|\bare\s+you\s+able\s+to\s+(?:draw|generate|create)\b/i,
      kicker: "what it draws, and what it will not",
      /* "Why can't you" is told the reason first; "can you" is told what it
         can do first. The same two facts, led with differently, because the
         two questions want them in different orders. */
      title: (q) => (/\bwhy\b|\bcan(?:'|’)?t\b|\bcannot\b|\bno\s+(?:image|picture|diagram)/i.test(String(q))
        ? "It draws what it can stand behind, and nothing else."
        /* A literal dash, not an entity. Titles are escaped on the way to
           the screen, as everything written into HTML here is, so a topic
           that spells one out shows the reader "&mdash;". */
        : "Yes \u2014 three kinds of picture, none of them invented."),
      body: `<p>There are three kinds of picture here, and they are all drawn
        from something checkable:</p>
        ${list([
          "<b>The material itself</b> &mdash; the honeycomb built from the real bond length, the difference between one sheet and eight, and the four shapes a sample comes in. These are written out by hand for the subjects that have one.",
          "<b>The measurements</b> &mdash; the spread of everything published for a property, a comparison between material systems, a figure's movement year by year. Those are drawn from the rows behind the answer.",
          "<b>A chart the agent plotted</b> &mdash; in agent mode it can run an analysis over the measurements and show you the plot it produced.",
        ])}
        <p>What it will not do is invent a picture from a description. A
        drawing sitting beside a cited measurement has to be as checkable as
        the measurement, and a picture generated on demand is the one thing
        on this screen that could be confidently wrong without anybody
        noticing.</p>
        <p class="dim">Ask to see something and you get the drawing where one
        exists, and nothing where one does not.</p>`,
      spoken: (q) => (/\bwhy\b|\bcan(?:'|’)?t\b|\bcannot\b/i.test(String(q))
        ? "Because a drawing beside a cited measurement has to be as "
          + "checkable as the measurement. It draws the material itself, it "
          + "draws the measurements behind an answer, and in agent mode it "
          + "can show you a chart it plotted. What it will not do is invent "
          + "a picture from a description."
        : "Three kinds. It draws the material itself, built from the real "
          + "bond length. It draws the measurements behind an answer. And in "
          + "agent mode it can plot a chart from the rows it pulled. It will "
          + "not invent a picture from a description."),
      next: [TRY_LOOK,
        { q: "Show me the different forms of graphene", why: "four shapes, four sets of numbers", draws: true },
        { q: "How many layers make graphene?", why: "one, two, a few, many", draws: true }],
    },
    {
      key: "language",
      test: /\bwhat\s+languages?\b|\b(?:speak|understand|answer|reply|respond|write)\s+(?:in\s+)?(?:spanish|french|german|chinese|mandarin|hindi|urdu|arabic|japanese|korean|portuguese|russian|italian|dutch|another\s+language|other\s+languages?)\b|\bdo\s+you\s+(?:speak|support|understand)\s+\w+ese\b|\btranslate\s+(?:this|that|it|the\s+answer)\b/i,
      kicker: "which language",
      title: "English, because the papers it reads are in English.",
      body: `<p>The library is built out of published papers, and the
        measurements in it were read out of English sentences. The answer
        quotes those sentences, so the answer is in English too &mdash;
        translating a quotation would break the one thing this tool is for,
        which is that you can check what was actually written.</p>
        <p class="dim">A question typed in another language will usually not
        match anything here. Asked in English, it will.</p>`,
      spoken: "English. The measurements here were read out of English "
        + "sentences and the answer quotes those sentences, so translating "
        + "them would break the thing this tool is for.",
      next: [TRY_HEAT, TRY_AREA,
        { q: "Where does your data come from?", why: "how a figure gets in" }],
    },
    {
      key: "voice",
      test: /\b(?:can|do|could|will)\s+(?:you|i|we)\s+(?:talk|speak|listen|hear)\b|\bdo\s+you\s+(?:have|support)\s+(?:a\s+)?(?:voice|speech|microphone|mic)\b|\bvoice\s+(?:mode|chat|input|control)\b|\btalk\s+to\s+(?:you|it)\b|\bcan\s+you\s+(?:read|say)\s+(?:it|this|that|the\s+answer)\s+(?:out\s+)?loud\b|\bspeech\s+recognition\b/i,
      kicker: "talking to it",
      title: "Press the microphone and talk; it answers out loud.",
      body: `<p>Voice is one toggle, not a separate mode to learn. Press the
        microphone beside the question box and it listens; stop speaking and
        it answers, out loud, in the same words it would have written.</p>
        ${list([
          "<b>It reads the answer, not the screen.</b> A spoken answer is written to be heard &mdash; the figure and its spread, then what to ask next, phrased as something you can say back.",
          "<b>Your browser does the listening and the speaking</b> where it can. Where a hosted service is configured instead, the recording is forwarded to it and kept for the length of that one request, never stored and never used for anything else.",
          "<b>The microphone is released</b> the moment voice stops.",
        ])}
        <p class="dim">The question box still works while voice is on, and
        what you ask out loud appears in the same thread as what you type.</p>`,
      spoken: "Press the microphone beside the question box and talk. I "
        + "listen, and I answer out loud in the same words I would have "
        + "written. The microphone is released the moment voice stops.",
      next: [TRY_HEAT,
        { q: "What can you do?", why: "the short list" },
        { q: "Is my data private?", why: "what leaves this browser" }],
    },
    {
      /* Before `nature`, which owns "are you ... ChatGPT" and would answer
         what kind of thing this is instead of how it differs. */
      key: "versus",
      test: /\b(?:better|different|differ|worse|compare[ds]?|comparison)\b[^?.!]{0,24}\b(?:chatgpt|gpt|claude|gemini|copilot|perplexity|google|bing|an?\s+(?:\w+\s+)?(?:ai|llm|chatbot|assistant)|search\s+engine)\b|\bwhy\s+(?:not\s+)?(?:just\s+)?use\s+(?:chatgpt|google|gpt|a\s+search\s+engine|an?\s+\w*\s*(?:ai|assistant))\b|\bwhat(?:'|’)?s\s+(?:the\s+)?(?:point|advantage)\s+of\s+(?:you|this)\s+over\b|\binstead\s+of\s+(?:chatgpt|google)\b/i,
      kicker: "why not just ask a general assistant",
      title: "A general assistant gives you one number. This gives you the disagreement.",
      body: `<p>Ask any general assistant for graphene's thermal conductivity
        and you get a single figure. It is usually somewhere in the published
        range, and you cannot tell which paper it came from, what was
        measured, or whether anybody else got the same.</p>
        <p>The useful fact about published measurements is not the average. It
        is that many groups measured the same property, disagreed by orders of
        magnitude, and you can go and read any one of them.</p>
        ${list([
          "<b>The spread, not a number.</b> And the samples that are not comparable held apart, because a suspended sheet and the same carbon in a resin are both called graphene.",
          "<b>The sentence beside the figure.</b> Nothing is produced here that cannot be traced to one.",
          "<b>It refuses.</b> Where the papers do not cover your question you are told so, which is the one thing a general assistant will not do.",
        ])}
        <p class="dim">It is narrower on purpose. Ask it about anything other
        than this literature and it will have nothing for you.</p>`,
      spoken: "A general assistant gives you one number with nothing behind "
        + "it. This gives you the spread across everything published, the "
        + "samples that are not comparable held apart, and the sentence "
        + "beside every figure. And where the papers here do not cover your "
        + "question, it tells you so rather than inventing something.",
      next: [TRY_HEAT, { q: "What will you not do?", why: "where it stops" },
        { q: "How accurate are you?", why: "what every figure is checked against" }],
    },
    {
      key: "live",
      test: /\b(?:search|browse|access|use|go\s+on|look\s+at)\s+(?:the\s+)?(?:internet|web|google|online)\b|\b(?:internet|web|online)\s+access\b|\bare\s+you\s+(?:connected\s+to|online)\b|\b(?:latest|newest|recent|new|current|2025|2026)\s+(?:papers?|research|literature|studies|results?)\b|\bup\s+to\s+date\b|\bhow\s+(?:current|recent|fresh|old)\s+(?:is|are)\b|\breal\s*[- ]?time\b|\blive\s+(?:search|literature)\b/i,
      kicker: "beyond what is stored",
      title: "It answers from a stored library, and can go and look beyond it on request.",
      body: `<p>Every instant answer comes from papers already collected and
        read. That is deliberate: a figure can only be traced to its sentence
        if the sentence was there to be read, and an answer assembled live
        from a search engine cannot be checked the same way.</p>
        <p>Under any answer there is <b>Search live literature</b>. That one
        goes out to the open index at the moment you press it, reads whatever
        comes back with the same extractor, and shows you what those papers
        state.</p>
        ${list([
          "<b>Those results are leads, not library.</b> Nothing fetched that way is written into the library or counted in any figure.",
          "<b>The agent can do the same</b> as one of its steps, and the trail says when it did.",
        ])}
        <p class="dim">So: not connected to the open web for ordinary
        browsing, and able to go and look at the literature when you ask it
        to.</p>`,
      spoken: "Instant answers come from a stored library, so that every "
        + "figure can be traced to the sentence it was read from. Under any "
        + "answer there is a button to search the live literature, which "
        + "goes out to the open index at that moment and shows you what it "
        + "finds, marked as leads rather than added to the library.",
      next: [TRY_HEAT,
        { q: "Where does your data come from?", why: "how a figure gets in" },
        { q: "How accurate are you?", why: "what every figure is checked against" }],
    },
    {
      key: "cost",
      test: /\b(?:are|is)\s+(?:you|this|it)\s+free\b|\bfree\s+to\s+use\b|\bhow\s+much\s+(?:do(?:es)?|will)\s+(?:you|this|it)\s+cost\b|\bwhat\s+(?:do(?:es)?|will)\s+(?:you|this|it)\s+cost\b|\bdo\s+i\s+(?:have\s+to\s+)?pay\b|\b(?:price|pricing|subscription|paywall|credit\s*card|billing)\b|\bdo\s+i\s+need\s+(?:an?\s+)?(?:account|login|sign\s*-?\s*in|api\s+key)\b|\bcost\s+(?:me|anything)\b/i,
      kicker: "what it costs",
      title: "Nothing, and there is nothing to sign in to.",
      body: `<p>Instant answers are rules reading a stored library in your own
        browser. There is no account, no key to supply and no meter
        running.</p>
        <p>The agent is the only part that calls anything paid, and it runs on
        the server's own key rather than on yours &mdash; so it costs you
        nothing and asks you for nothing either. Where no key is configured on
        the server, the agent says so instead of pretending to think.</p>
        <p class="dim">Nothing you ask is billed, and nothing you ask is tied
        to a person, because there is no person to tie it to.</p>`,
      spoken: "Nothing. Instant answers are rules reading a stored library in "
        + "your own browser, with no account and no key to supply. The agent "
        + "runs on the server's own key, so it costs you nothing either.",
      next: [TRY_CAP,
        { q: "Is my data private?", why: "what leaves this browser" },
        { q: "What is the difference between instant and agent?", why: "two engines" }],
    },
    {
      key: "memory",
      test: /\b(?:do|will|can)\s+you\s+remember\b|\bremember\s+(?:me|this|that|our|what\s+i)\b|\b(?:conversation|chat)\s+history\b|\bprevious\s+(?:questions?|answers?|chats?|conversations?)\b|\b(?:can|how\s+do)\s+i\s+(?:save|keep|bookmark|revisit)\b|\bsave\s+(?:my\s+)?(?:answers?|results?|this)\b|\bnotebook\b/i,
      kicker: "what is kept between questions",
      title: "It keeps what you save, and nothing you do not.",
      body: `<p>Each question is answered on its own. Nothing you asked
        earlier changes what the next question returns, which is the
        behaviour that makes an answer reproducible: the same question gives
        the same answer, today and next month.</p>
        <p>What is kept is what you choose to keep. <b>Save to notebook</b>
        under any answer puts it in the notebook, with its figures and its
        sources, and it is there when you come back.</p>
        <p class="dim">The notebook lives in this browser, so it does not
        follow you to another one &mdash; and nothing in it is on a server
        under your name, because there is no name.</p>`,
      spoken: "Each question is answered on its own, so the same question "
        + "gives the same answer every time. What is kept is what you save: "
        + "Save to notebook under any answer keeps it, with its figures and "
        + "its sources, in this browser.",
      next: [{ q: "Can I export the data?", why: "CSV and spreadsheet" },
        { q: "Is my data private?", why: "what leaves this browser" }, TRY_HEAT],
    },
    {
      key: "privacy",
      test: /\b(?:store|storing|stored|save|saving|keep|keeping|log|logging|track|tracking|record|recording|sell|share|shared)\b[^?.!]{0,20}\b(?:my|the\s+user(?:'|’)?s?)\s+(?:data|questions?|information|answers?|queries|searches)\b|\bis\s+(?:my|this|it)\s+(?:data\s+)?(?:private|confidential|secure|safe|anonymous)\b|\bprivacy\b|\bdo\s+you\s+track\s+me\b|\bwhere\s+(?:does|do)\s+my\s+data\s+go\b|\bgdpr\b|\bcookies?\b/i,
      kicker: "where what you type goes",
      title: "There is no account here, so there is nobody for anything to be filed under.",
      body: `<p>Nothing identifies you. There is no login, no profile and no
        record of who asked what.</p>
        ${list([
          "<b>Your own data stays in this browser.</b> Paste a result set in and the server extracts it, hands it back and keeps nothing. The rows live in this browser's storage, which is why they do not follow you to another one.",
          "<b>Your notebook is the same</b> &mdash; saved answers are kept in this browser and nowhere else.",
          "<b>The question itself</b> goes to the server only when the agent is asked to run or you press the live search, because those happen there rather than here.",
          "<b>Voice recordings</b>, where a hosted service is doing the listening, are forwarded to it and kept for the length of that one request; none of them is stored.",
        ])}
        <p class="dim">A figure you supplied can never be counted as published
        evidence, because it was never on the server to count.</p>`,
      spoken: "There is no account here, so there is nobody for anything to "
        + "be filed under. Data you add and answers you save stay in this "
        + "browser. The server extracts what you paste, hands it back, and "
        + "keeps nothing.",
      next: [{ q: "Can I add my own data?", why: "paste it in" },
        { q: "Are you free?", why: "no account, no meter" }, TRY_AREA],
    },
    {
      key: "mydata",
      test: /\b(?:can|may|could)\s+i\s+(?:upload|add|import|paste|bring|give|supply|load|submit|put)\b|\b(?:upload|import)\s+(?:a\s+)?(?:file|pdf|csv|spreadsheet|excel|paper|data|results?)\b|\b(?:read|open|take|accept|handle|parse)\s+(?:a\s+|my\s+)?(?:pdf|csv|spreadsheet|docx?|file|attachment)\b|\bmy\s+own\s+(?:data|results?|measurements?|numbers?|paper)\b|\b(?:can|do)\s+you\s+(?:take|accept|read)\s+my\b/i,
      kicker: "bringing your own numbers",
      title: "Paste your results in and they are read the same way a paper is.",
      body: `<p>Under <i>My data</i> you can paste text &mdash; a results
        paragraph, a table, your own notes. The same extractor that reads
        published papers reads it: a number with a unit, attached to a
        material, in a sentence.</p>
        ${list([
          "<b>It answers alongside the library.</b> Ask a question the papers cannot answer and your own rows are checked before the question is handed any further.",
          "<b>It is never mistaken for published evidence.</b> Your rows are tagged as yours wherever they appear, and they are not counted in anything the library reports.",
          "<b>It stays in this browser</b>, and exports as a CSV so it can go with you.",
        ])}
        <p class="dim">Text, not files: paste the passage rather than the PDF.
        The extractor reads sentences, which is what makes every figure it
        keeps traceable to one.</p>`,
      spoken: "Yes. Under My data you can paste text — a results paragraph, "
        + "a table, your own notes — and the same extractor that reads "
        + "published papers reads it. Your rows answer alongside the library, "
        + "stay tagged as yours, and never count as published evidence.",
      next: [{ q: "Is my data private?", why: "what leaves this browser" },
        { q: "How accurate are you?", why: "what every figure is checked against" }, TRY_CAP],
    },
    {
      key: "export",
      test: /\b(?:export|download|save\s+as|extract\s+to|get\s+it\s+as)\b[^?.!]{0,20}\b(?:csv|excel|xlsx|spreadsheet|file|data|table|json)\b|\b(?:can|how\s+do)\s+i\s+(?:export|download)\b|\b(?:csv|xlsx|excel|spreadsheet)\s+(?:export|download|file)\b|\bexport\s+(?:the\s+)?(?:data|rows?|results?|measurements?|view)\b/i,
      kicker: "taking the numbers with you",
      title: "The measurements behind any view come out as a spreadsheet.",
      body: `<p>Whatever you have filtered the evidence down to can be
        exported as it stands &mdash; as a CSV or as a spreadsheet file
        &mdash; with the same columns you are looking at: the figure, the
        units it was reported in, the material, the form, the paper and the
        sentence.</p>
        <p>Data you added yourself exports on its own too, so a set you pasted
        in can go back out.</p>
        <p class="dim">The sentence and the paper come with every row on
        purpose. A column of numbers with nothing behind it is the thing this
        tool exists to replace.</p>`,
      spoken: "Yes. Whatever you have filtered the evidence down to exports "
        + "as a CSV or a spreadsheet, with the figure, the units it was "
        + "reported in, the paper and the sentence it came from. Data you "
        + "added yourself exports on its own as well.",
      next: [{ q: "Can I add my own data?", why: "paste it in" }, TRY_CAP,
        { q: "Where does your data come from?", why: "how a figure gets in" }],
    },
    {
      key: "citations",
      test: /\b(?:cite|citation|citations|reference|references|bibliograph)\w*\b|\b(?:show|see|find|get|read|open|link\s+to)\s+(?:me\s+)?(?:the\s+)?(?:sources?|papers?|references?|citations?|originals?)\b|\bwhere\s+(?:is|are)\s+(?:the\s+)?(?:sources?|papers?|references?)\b|\bcan\s+i\s+read\s+the\s+(?:paper|original|study)\b|\bdoi\b/i,
      kicker: "getting to the paper",
      title: "Every figure on screen opens to the sentence it was read out of.",
      body: `<p>A figure here is never on its own. Each one carries the
        sentence somebody wrote, the paper it was published in, and a link
        that opens it.</p>
        ${list([
          "<b>Under the answer</b>, the source count opens the list of papers behind it &mdash; title, journal, year, and the quoted sentence for each figure.",
          "<b>In the evidence table</b>, any row opens the same way, and the export carries the sentence and the paper with every row.",
          "<b>In agent mode</b>, the answer's references are listed under it and every figure it states has been checked back against one before you see it.",
        ])}
        <p class="dim">Definitions are quoted rather than paraphrased, and
        named with their licence, for the same reason.</p>`,
      spoken: "Every figure carries the sentence it was read out of and a "
        + "link to the paper. Under the answer, the source count opens the "
        + "list of papers behind it, with the quoted sentence for each "
        + "figure, and the export carries them too.",
      next: [TRY_HEAT,
        { q: "How accurate are you?", why: "what every figure is checked against" },
        { q: "Where does your data come from?", why: "how a figure gets in" }],
    },
    {
      key: "modes",
      test: /\b(?:agent|instant)\s+mode\b|\bdifference\s+between\s+(?:instant|agent|the\s+two\s+modes?)\b|\binstant\s+(?:and|or|vs\.?|versus)\s+agent\b|\bagent\s+(?:and|or|vs\.?|versus)\s+instant\b|\bwhich\s+mode\b|\bwhat\s+(?:is|are)\s+(?:the\s+)?(?:two\s+)?modes?\b|\bwhat\s+does\s+(?:the\s+)?agent\s+do\b/i,
      kicker: "the two engines",
      title: "Instant is rules over the library. Agent plans its own search.",
      body: `<p><b>Instant</b> matches your question against the stored
        library by rule &mdash; which property, which material, which
        conditions &mdash; and shows you what was measured, with its spread.
        No model is involved, it costs nothing, and the same question gives
        the same answer every time.</p>
        <p><b>Agent</b> is for the questions a rule cannot shape: why
        something happens, a figure nobody extracted, a comparison that needs
        several steps. It plans its own search, calls the same tools you could
        call, and writes the answer from what they return. Every figure it
        states is checked back against a source before you see it, and the
        badge on the answer says whether that check passed.</p>
        ${list([
          "<b>You rarely have to choose.</b> Ask in instant mode and a question the rules cannot answer is handed over by itself, with a line saying why.",
          "<b>The trail is the difference.</b> Instant shows you which rule fired; the agent shows you every step and tool call it made.",
        ])}`,
      spoken: "Instant matches your question against the stored library by "
        + "rule and shows you what was measured, with its spread — no model, "
        + "no cost, same answer every time. Agent plans its own search for "
        + "the questions a rule cannot shape, and every figure it states is "
        + "checked back against a source. Ask in instant mode and a question "
        + "the rules cannot answer is handed over by itself.",
      next: [{ q: "How do you work?", why: "how an answer is reached" },
        { q: "How accurate are you?", why: "what every figure is checked against" }, TRY_HEAT],
    },
    {
      key: "speed",
      test: /\bhow\s+(?:fast|quick|quickly|long|slow)\b|\b(?:why\s+)?(?:are|is)\s+(?:you|this|it)\s+(?:so\s+)?(?:fast|quick|slow)\b|\bresponse\s+time\b|\bhow\s+long\s+(?:does|will)\s+(?:it|this|you)\s+take\b|\btaking\s+(?:so\s+)?long\b/i,
      kicker: "how long an answer takes",
      title: "Instant is immediate. The agent takes as long as its steps take.",
      body: `<p>An instant answer is a pass over data already in this browser
        &mdash; no network call, no model, no queue. It appears as fast as the
        page can draw it, and the short trail underneath is revealed on
        purpose rather than because anything is still being computed.</p>
        <p>The agent is different and is honest about it: it plans, calls
        tools, reads what they return and sometimes goes round again. The
        steps appear as it takes them, and the footer under the answer says
        how many rounds it took and how many seconds.</p>
        <p class="dim">That is the trade. The rules are instant and cannot
        reason; the agent reasons and cannot be instant.</p>`,
      spoken: "An instant answer is immediate: it is a pass over data already "
        + "in this browser, with no network call and no model. The agent "
        + "takes as long as its steps take, shows them as it takes them, and "
        + "says in the footer how many rounds and how many seconds it used.",
      next: [{ q: "What is the difference between instant and agent?", why: "two engines" },
        TRY_HEAT, TRY_AREA],
    },
    {
      /* Before `sources`, which owns "your library" and would answer this
         with where the papers come from instead of how much there is. No
         figure appears in the answer, because no figure for the size of
         this library appears anywhere on screen. */
      key: "scale",
      test: /\bhow\s+(?:many|much)\s+(?:papers?|measurements?|studies|rows?|data|entries|records?|articles?)\b|\bhow\s+(?:big|large|small)\s+(?:is|are)\b|\b(?:size|scale)\s+of\s+(?:your|the|this)\s+(?:library|database|corpus|dataset|collection)\b|\bhow\s+(?:many|much)\s+(?:do\s+you|have\s+you)\b|\bnumber\s+of\s+papers\b/i,
      kicker: "how much is in here",
      title: "Enough to disagree with itself, which is the point.",
      body: `<p>A count would be the wrong answer, and a count is why so many
        tools look impressive and help nobody. What matters is not how many
        papers were swept up but whether the one property you asked about was
        measured often enough, by enough different groups, for the spread to
        mean something.</p>
        <p>So the answer is on the screen rather than in a headline: ask for a
        property and you are told how many measurements are behind the figure,
        where they sit, and how far apart they are. Where that number is too
        small to carry an argument, the answer says so.</p>
        ${list([
          "<b>Well covered:</b> thermal conductivity, electrical and sheet resistance, surface area, capacitance, capacity and cycling.",
          "<b>Thinly covered:</b> anything measured by a handful of groups &mdash; and you are told which it is when you ask.",
        ])}
        <p class="dim">The honest form of this question is “do you cover
        <i>my</i> property”, and that one has a real answer. Ask it.</p>`,
      spoken: "A count would be the wrong answer. What matters is whether the "
        + "property you asked about was measured often enough, by enough "
        + "groups, for the spread to mean anything — so every answer tells "
        + "you how many measurements are behind it and how far apart they "
        + "are. Ask for a property and you will see.",
      next: [TRY_HEAT, TRY_AREA,
        { q: "Where does your data come from?", why: "how a figure gets in" }],
    },
    {
      key: "maker",
      test: /\bwho\s+(?:made|built|created|wrote|developed|designed|owns|runs|is\s+behind)\s+(?:you|this|it)\b|\bwho(?:'|’)?s\s+behind\b|\bwhen\s+(?:were|was)\s+(?:you|this|it)\s+(?:made|built|created|launched|released)\b|\bwho\s+are\s+your\s+(?:makers?|creators?|developers?|owners?)\b|\bwhat\s+company\b/i,
      kicker: "where it came from",
      title: "No name on it, and nothing in the answers depends on one.",
      body: `<p>There is no byline here, and that is not modesty. The claim
        this tool makes is that you do not have to trust it &mdash; every
        figure carries the sentence it came from and the paper that published
        it, so what you are being asked to trust is the paper, not the
        application.</p>
        <p>The things actually worth knowing before relying on it are checkable
        rather than biographical: what it answers from, what it does to every
        figure before showing it, and what it refuses to do.</p>
        <p class="dim">The papers do have names on them, and every one is a
        click away.</p>`,
      spoken: "There is no name on it, and nothing in the answers depends on "
        + "one. Every figure carries the sentence it came from and the paper "
        + "that published it, so what you are asked to trust is the paper "
        + "rather than this application.",
      next: [{ q: "Where does your data come from?", why: "how a figure gets in" },
        { q: "How accurate are you?", why: "what every figure is checked against" },
        { q: "What will you not do?", why: "where it stops" }],
    },
    {
      /* Net-only, like `images`. Out-of-remit requests that the engine
         already recognises - a poem, a price, a recommendation - have their
         own refusal with the actual reason on it ("asks for creative
         writing, not evidence"), and that is a better answer than a general
         card about what this tool is for. This answers the ones the engine
         does not recognise: write me some code, do my homework, what is the
         weather. */
      key: "othertasks",
      netOnly: true,
      test: /\b(?:can|will|could)\s+you\s+(?:write|code|program|debug|translate|summari[sz]e|proofread|edit|book|order|email|browse|play|cook|calculate\s+my|do\s+my)\b|\bmy\s+homework\b|\bwrite\s+(?:me\s+)?(?:an?\s+)?(?:essay|code|program|script|poem|story|email|letter)\b|\b(?:weather|recipe|joke|news|stock|sports)\b|\bhelp\s+me\s+with\s+my\s+(?:homework|assignment|thesis|essay)\b/i,
      kicker: "what it is not for",
      title: "No. It does one thing, and this is not it.",
      body: `<p>This answers questions about graphene from measurements read
        out of published papers. It does not write code, write prose, do
        arithmetic you did not supply the numbers for, or stand in for a
        general assistant.</p>
        <p>What it will do that looks adjacent, and is not:</p>
        ${list([
          "<b>Arithmetic you can audit</b> &mdash; give it a voltage and a capacity and it returns the specific energy with the formula and the inputs on screen, so you can check it rather than trust it.",
          "<b>Reading your own text</b> &mdash; paste a results paragraph and it extracts the measurements in it the same way it reads a paper.",
          "<b>An analysis over the measurements</b> &mdash; in agent mode it can run one and show you the plot.",
        ])}
        <p class="dim">Narrow is the feature. A tool that answers everything
        can be checked on nothing.</p>`,
      spoken: "No. This answers questions about graphene from measurements "
        + "read out of published papers, and it does not write code or prose "
        + "or stand in for a general assistant. It will do arithmetic you "
        + "supply the numbers for, with the formula shown, and it will read "
        + "measurements out of text you paste in.",
      next: [TRY_HEAT, { q: "What can you do?", why: "the short list" },
        { q: "What will you not do?", why: "where it stops" }],
    },
    {
      key: "examples",
      test: /\bwhat\s+(?:should|can|could|might|do)\s+i\s+(?:ask|say|type|try)\b|\b(?:give|show)\s+me\s+(?:an?\s+)?(?:example|sample|idea|suggestion)s?\b|\bexample\s+(?:questions?|queries)\b|\bwhat\s+(?:kind|sort|type)s?\s+of\s+questions?\b|\bwhere\s+(?:do|should)\s+i\s+(?:start|begin)\b|\bhow\s+do\s+i\s+(?:use|start)\s+(?:this|you|it)\b/i,
      kicker: "where to start",
      title: "Ask for a figure, then ask what makes it disagree.",
      body: `<p>The questions this is best at, in the order worth asking
        them:</p>
        ${list([
          "<b>A property of a material</b> &mdash; “what is the thermal conductivity of graphene”. You get the range across everything published rather than one number.",
          "<b>Why the range is so wide</b> &mdash; “show me the different forms of graphene”. A suspended sheet and the same carbon in a resin are orders of magnitude apart.",
          "<b>A comparison</b> &mdash; “compare graphene and silicon anodes”, or how a figure has moved year by year.",
          "<b>Arithmetic</b> &mdash; give it a voltage and a capacity and ask for the specific energy.",
          "<b>What the material is</b> &mdash; “what does graphene look like” gets the structure drawn to scale.",
        ])}
        <p class="dim">Ask in your own words. There is no syntax, and a
        question it cannot answer gets told so rather than guessed at.</p>`,
      spoken: "Start with a property of a material — ask what the thermal "
        + "conductivity of graphene is, and you get the range across "
        + "everything published rather than one number. Then ask what makes "
        + "that range so wide. You can also compare two materials, ask how a "
        + "figure has moved year by year, or ask what graphene looks like.",
      next: [TRY_HEAT, TRY_LOOK,
        { q: "Compare graphene and silicon anodes", why: "two materials, side by side" }],
    },
    {
      key: "whyrefused",
      test: /\bwhy\s+(?:did|do|does|would|wont|won(?:'|’)?t|can(?:'|’)?t|cannot)\s+(?:you|it|this)\s+(?:refuse|not\s+answer|say\s+no|fail)\b|\bwhy\s+(?:don(?:'|’)?t|do\s+not|doesn(?:'|’)?t)\s+(?:you|it)\s+know\b|\bwhy\s+(?:no|not\s+an?)\s+answer\b|\bwhy\s+(?:is\s+it\s+)?not\s+in\s+(?:the\s+)?library\b|\bwhy\s+did\s+(?:you|it)\s+say\s+(?:that|no)\b/i,
      kicker: "why an answer did not come",
      title: "Because the sentence it would have needed is not in here.",
      body: `<p>A refusal here is not the tool giving up. It means the rules
        found nothing in the stored papers that states what you asked, and the
        alternative &mdash; producing a plausible figure anyway &mdash; is the
        one thing this is built not to do.</p>
        <p>Three different things cause it, and the card says which:</p>
        ${list([
          "<b>The subject is not covered.</b> Nothing in the library measures it, so the agent would reach the same place.",
          "<b>The subject is covered but the figure is not.</b> Then it is handed to the agent, which can search in ways a rule cannot, and to your own data if you have added any.",
          "<b>It is outside what measurements can answer</b> &mdash; advice, prices, predictions. Nobody published those.",
        ])}
        <p class="dim">Under any refusal there is still <b>Search live
        literature</b>, which goes out to the open index and shows you what it
        finds, marked as leads rather than as library.</p>`,
      spoken: "Because the sentence it would have needed is not in here, and "
        + "producing a plausible figure anyway is the one thing this is built "
        + "not to do. The card says which kind it was: the subject not "
        + "covered, the subject covered but not that figure, or something "
        + "measurements cannot answer at all.",
      next: [{ q: "What will you not do?", why: "where it stops" },
        { q: "What can you do?", why: "the short list" }, TRY_AREA],
    },
    {
      key: "fallible",
      test: /\b(?:can|do|could|might|will)\s+(?:you|it|this)\s+(?:be\s+wrong|make\s+mistakes?|get\s+it\s+wrong|lie|hallucinate|make\s+(?:things|stuff|it)\s+up|invent)\b|\bhow\s+often\s+(?:are|is)\s+(?:you|it)\s+wrong\b|\bdo\s+you\s+(?:ever\s+)?hallucinate\b|\b(?:are\s+you|is\s+it)\s+(?:ever\s+)?wrong\b|\bmade\s+up\b/i,
      kicker: "how it can still be wrong",
      title: "Yes, in one specific way, and that is why the sentence is always on screen.",
      body: `<p>It does not invent figures. Every number came out of a
        sentence somebody published, and five separate checks run over each
        one before you see it &mdash; against a stated range for the quantity,
        against its units, against the rest of its own row, against what the
        sentence was actually about, and against what everybody else
        reported.</p>
        <p>What none of that catches is the failure that matters: <b>a
        perfectly plausible figure read out of the wrong sentence.</b> A
        number about the electrolyte filed under the electrode, a composite's
        strength recorded as the sheet's. The checks see a sensible figure in
        a sensible unit and pass it.</p>
        <p>So the sentence sits beside every number and the paper is one
        click away. Where the measurements that survived still disagree by
        orders of magnitude, or are measuring different things under one name,
        the answer says so instead of handing you a median.</p>
        <p class="dim">Figures that fail a check are kept and marked rather
        than deleted, and left out of the headline figures. Deleting them
        would hide a disagreement, and the disagreement is often the useful
        part.</p>`,
      spoken: "It does not invent figures, and five checks run over each one "
        + "before you see it. What no check catches is a plausible figure "
        + "read out of the wrong sentence — a number about the electrolyte "
        + "filed under the electrode. That is why the sentence is beside "
        + "every number and the paper is one click away.",
      next: [{ q: "How accurate are you?", why: "what every figure is checked against" },
        { q: "Where does your data come from?", why: "how a figure gets in" }, TRY_HEAT],
    },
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
      next: [{ q: "What is the difference between instant and agent?", why: "two engines" },
        { q: "How do you work?", why: "how an answer is reached" }, TRY_HEAT],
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
      next: [{ q: "How accurate are you?", why: "what every figure is checked against" },
        { q: "Can I read the paper?", why: "every figure opens to one" }, TRY_HEAT],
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
      next: [{ q: "What is the difference between instant and agent?", why: "two engines" },
        { q: "How accurate are you?", why: "what every figure is checked against" }, TRY_CAP],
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
      next: [{ q: "Can you be wrong?", why: "the one failure checks miss" },
        { q: "Where does your data come from?", why: "how a figure gets in" }, TRY_HEAT],
    },
    {
      key: "limits",
      test: /\bwhat\s+(?:can(?:'|’)?t|cannot|can\s+not)\s+you\b|\byour\s+(?:limits?|limitations?|weakness)|\bwhat\s+(?:do|don(?:'|’)?t)\s+you\s+(?:not\s+)?know\b|\bwhat\s+will\s+you\s+not\s+do\b|\bwhat\s+won(?:'|’)?t\s+you\s+do\b/i,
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
      next: [{ q: "What can you do?", why: "the other side of it" },
        { q: "Why did you refuse?", why: "what a refusal means" }, TRY_AREA],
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
          "<b>Your own measurements</b> &mdash; paste them in and they answer alongside the library, tagged as yours.",
          "<b>A conversation out loud</b> &mdash; press the microphone and talk.",
        ])}
        <p class="dim">Ask in your own words. There is no syntax to learn and
        nothing to select first.</p>`,
      spoken: "You can ask for a property and its spread across everything "
        + "published, for a comparison between materials, for how a figure "
        + "has moved year by year, for battery arithmetic with the formula "
        + "shown, or for a drawing of the structure. You can paste in your "
        + "own measurements, and you can press the microphone and talk.",
      next: [TRY_LOOK, TRY_HEAT,
        { q: "What should I ask you?", why: "where to start" }],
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
      next: [TRY_HEAT,
        /* Not named. Nothing on this screen names a model or a vendor,
           including in a question it proposes that you ask. */
        { q: "How are you different from a general assistant?", why: "one number, or the disagreement" },
        { q: "What will you not do?", why: "where it stops" }],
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
      next: [{ q: "What can you do?", why: "the short list" },
        { q: "How do you work?", why: "how an answer is reached" }, TRY_LOOK],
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
    .map((t) => (t.netOnly ? null
      : t.test.source === "(?:)" || t.test.source === ".*"
        ? (t.opens ? t.opens.source : null) : t.test.source))
    .filter(Boolean).join("|"), "i");

  /* The net under the topics.
   *
     However many wordings are listed above, somebody will use one that is
     not. The pattern below is far looser than the gate - anything that
     speaks to this tool as a thing rather than naming a material - and it
     is deliberately not part of the gate, because on its own it would
     swallow "what do you have on sensors", which is a question about
     sensors.
   *
     It is consulted only where the library has already come up empty. At
     that point the choice is not between this answer and a better one; it
     is between this answer and "Not in the library", which is a thing this
     application may say about graphene and may not say about itself. */
  const ADDRESSED =
    /\b(?:you|your|yours|yourself|u|ur)\b|\bthis\s+(?:app|tool|thing|site|page|system|demo|assistant|agent|bot|product|program|software|website|chat)\b/i;

  function addressed(question) {
    return ADDRESSED.test(String(question || ""));
  }

  /* Does any topic's own wording match? "Why no images" names this tool
     nowhere - no "you", no "this app" - so the pattern above declines it,
     and it is still plainly a question about what this tool can do. A
     question that matches a topic written for it is evidence enough on its
     own. The catch-all is excluded because it matches everything. */
  function matched(question) {
    const q = String(question || "");
    return TOPICS.some((t) => t.test.source !== ".*" && t.test.test(q));
  }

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

  /* What to offer after an answer about this tool.
   *
     Every answer used to end on the same four graphene questions, whatever
     had been asked, so three different questions about the application
     produced three turns that looked identical from the kicker down. These
     come out of the topic instead: the next thing somebody asking that
     particular question usually wants, and at least one question the
     library can actually answer, so the row is never four more pages of
     the tool talking about itself. */
  function next(question, drawn) {
    const t = topicFor(question);
    /* Never offer to draw the picture already on screen. Which picture
       matters: the first version dropped every chip that draws anything as
       soon as one drawing had been placed, and the answer about what this
       tool can draw - whose suggestions are three drawings - ended with an
       empty row. */
    const same = (f) => drawn && f.draws && window.Diagrams
      && Diagrams.pick(f.q) === drawn;
    return (t.next || []).filter((f) => !same(f))
      .slice(0, 4).map((f) => ({ ...f }));
  }

  global.About = { card, spoken, next, topicFor, addressed, matched, TOPICS, GATE };
})(window);
