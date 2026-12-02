/* Saying hello, once, and meaning it.
 *
 * An opening screen that says the same seven words to everybody at every
 * hour is a poster. This says something that is true at the moment somebody
 * arrives - what time it is where they are, and whether they have been here
 * before - and then gets out of the way.
 *
 * It is deliberately small. The row of suggested questions that used to sit
 * here was taken out for being the application telling somebody what to
 * want, and a greeting that went on to offer advice, or boast about how much
 * is in the library, would be the same mistake wearing a friendlier face. So:
 * one line of greeting, the sentence that was already there, and nothing
 * that needs reading twice.
 *
 * The motion is a reveal rather than an entrance. Each word rises a few
 * pixels into place a beat after the one before it, which is a transform and
 * an opacity and nothing else, capped so the last word is never more than a
 * few hundred milliseconds behind the first. Somebody who has asked for less
 * motion gets the finished sentence with no movement at all, because the
 * sentence is the point and the movement is not.
 *
 * It runs once per load. A greeting that replays every time you come back to
 * the tab is a greeting you start waiting for.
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

  /* Whether they have been here before. Stored per browser, never sent
     anywhere, and wrapped because a private window throws on the attempt
     rather than returning nothing. */
  const SEEN = "ga-seen";
  function returning() {
    try {
      const had = localStorage.getItem(SEEN);
      localStorage.setItem(SEEN, "1");
      return !!had;
    } catch (e) {
      return false;                    // a first visit is the safe assumption
    }
  }

  function line() {
    const hour = new Date().getHours();
    return returning()
      ? `${partOfDay(hour)}. Welcome back.`
      : `${partOfDay(hour)}.`;
  }

  /* Word by word, so the sentence assembles rather than appearing. Each word
     is its own element because a transform applies to an element and there
     is nothing smaller to apply it to. */
  function paint(host, text) {
    host.textContent = "";
    const words = String(text).split(/\s+/).filter(Boolean);
    words.forEach((w, i) => {
      const span = document.createElement("span");
      span.className = "greet-w";
      span.style.setProperty("--i", String(i));
      span.textContent = w;
      host.appendChild(span);
      if (i < words.length - 1) host.appendChild(document.createTextNode(" "));
    });
    return host;
  }

  /* Mounted above whatever the hero already says, not instead of it. */
  function mount(hero) {
    if (!hero || hero.querySelector(".greet")) return null;
    const el = document.createElement("p");
    el.className = "greet";
    paint(el, line());
    hero.insertBefore(el, hero.firstChild);
    return el;
  }

  global.Greeting = { mount, line, partOfDay, paint };
})(window);
