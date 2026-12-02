/* Saying hello, once, and meaning it.
 *
 * An opening screen that says the same seven words to everybody at every
 * hour is a poster. This says two things that are true at the moment
 * somebody arrives: what time it is where they are, and one line about what
 * they have walked into - drawn from a set rather than fixed, so the second
 * visit is not the first visit again.
 *
 * Every line in that set is true of this library and none of them is a
 * boast. That is the whole constraint. The row of suggested questions that
 * used to sit on this screen was taken out for being the application telling
 * somebody what to want, and a greeting that sold itself, or quoted how much
 * is held here, would be the same mistake wearing a friendlier face. None of
 * them states a figure for the size of the library, because nothing on this
 * screen does.
 *
 * The motion is a reveal rather than an entrance: each word rises and
 * settles a beat after the one before it, which is a transform and an
 * opacity and nothing else, capped so the last word is never far behind the
 * first. Somebody who asked for less motion gets the finished sentences with
 * no movement at all, because the sentences are the point.
 *
 * It greets once per load. A greeting that replays every time you come back
 * to the tab is a greeting you start waiting for. And it greets out loud
 * too, when a conversation starts, in one short sentence - the first thing
 * anybody wants to know about a microphone is whether it is listening.
 */
(function (global) {
  "use strict";

  /* Local time, so it is true where the reader is rather than where the
     server is. Rough edges on purpose: nobody needs "good early afternoon". */
  function partOfDay(hour) {
    if (hour < 5) return "You are up late";
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    if (hour < 22) return "Good evening";
    return "Working late";
  }

  /* The second line. Each one says something about how this answers, which
     is the one thing worth knowing before the first question - and each is
     a claim the application then keeps. */
  const LINES = [
    "Every number here came out of a paper, and you can read the sentence.",
    "Ask for a figure and you will get the disagreement around it too.",
    "The literature rarely agrees. That is the interesting part.",
    "A suspended sheet and the same carbon in an epoxy are not one number.",
    "If the papers here do not cover it, you will be told so.",
    "No figure appears without the sentence it was read out of.",
    "Published measurements, their spread, and where each one came from.",
    "Medians hide arguments. This one shows them.",
  ];

  /* Not random: stepped, so a second visit is a second line rather than a
     coin toss that lands on the first one again. Stored per browser, never
     sent anywhere, and wrapped because a private window throws on the
     attempt rather than returning nothing. */
  const SEEN = "ga-greet";
  function nth() {
    try {
      const n = (parseInt(localStorage.getItem(SEEN), 10) || 0) + 1;
      localStorage.setItem(SEEN, String(n));
      return n;
    } catch (e) {
      return Math.floor(Date.now() / 86400000);   // the day, failing that
    }
  }

  function lines(at) {
    const hour = (at || new Date()).getHours();
    const n = nth();
    return {
      hello: `${partOfDay(hour)}.`,
      said: LINES[Math.abs(n) % LINES.length],
      returning: n > 1,
    };
  }

  /* Word by word, so a sentence assembles rather than appearing. Each word
     is its own element because a transform applies to an element and there
     is nothing smaller to apply one to. `from` continues the count across
     two lines, so the second starts where the first left off. */
  function paint(host, text, from) {
    const words = String(text).split(/\s+/).filter(Boolean);
    words.forEach((w, i) => {
      const span = document.createElement("span");
      span.className = "greet-w";
      span.style.setProperty("--i", String((from || 0) + i));
      span.textContent = w;
      host.appendChild(span);
      if (i < words.length - 1) host.appendChild(document.createTextNode(" "));
    });
    return (from || 0) + words.length;
  }

  /* Mounted above everything else the hero holds. */
  function mount(hero) {
    if (!hero || hero.querySelector(".greet")) return null;
    const said = lines();
    const box = document.createElement("div");
    box.className = "greet";

    const a = document.createElement("p");
    a.className = "greet-hello";
    const used = paint(a, said.hello, 0);
    box.appendChild(a);

    const b = document.createElement("p");
    b.className = "greet-said";
    paint(b, said.said, used);
    box.appendChild(b);

    hero.insertBefore(box, hero.firstChild);
    return box;
  }

  /* Out loud, when a conversation starts. Shorter than the written one: an
     ear takes one sentence, and the person is waiting to find out whether
     the microphone is on, not to be told about the library. */
  function spoken(at) {
    const hour = (at || new Date()).getHours();
    /* Full stops rather than a dash. Everything read out loud goes through
       a sanitiser that turns en and em dashes into the word "to", which is
       right for "0.02 to 5,300 W/mK" and turned this into "I am listening
       to ask me about graphene." */
    return `${partOfDay(hour)}. I am listening. Ask me about graphene.`;
  }

  global.Greeting = { mount, lines, spoken, partOfDay, paint, LINES };
})(window);
