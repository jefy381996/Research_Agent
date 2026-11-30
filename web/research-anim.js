/* What the agent looks like while it is working.
 *
 * This used to be a sheet of graphene growing in open space: hexagonal faces
 * with real surface normals taken from a standing wave, rotated against a
 * fixed light, sorted back to front so near cells occluded far ones. It was
 * genuinely three-dimensional and it was beautiful on a desktop.
 *
 * Measured on a throttled phone it issued 433 canvas path operations every
 * frame, ran at 30fps, and missed 97% of its frame budget - and it did that
 * at the one moment the person is already waiting. An animation whose job is
 * to make waiting bearable should not be the reason the wait is slow.
 *
 * It was replaced by the list of steps the agent actually takes, with a thin
 * line travelling down it. That told the person waiting far more than the
 * sheet ever had, and it was free.
 *
 * A growing film of graphene was tried in front of it and taken out again.
 * It was honest - coverage is how a real deposition is measured - but it
 * was a panel with a border round it sitting in the middle of a thread of
 * text, and a box is a thing on the page rather than a thing happening.
 *
 * What is there instead is the step being worked on carrying the turning
 * structure, in the place the finished steps carry a plain marker. An icon
 * beside a line of text is all anybody needs to see that something is still
 * going on, and it costs one small SVG and three CSS animations.
 */
(function (global) {
  const IDLE = { step() {}, done() {}, stop() {}, resize() {} };

  /* What it says between one tool call and the next.

     A real step arrives every few seconds at best, and in between the line
     sat there repeating itself - "Searching the library", for eleven
     seconds, which reads as stuck rather than busy. So the line keeps
     talking: it says what it is doing, then something true about why that
     takes a moment, then what it is doing next.

     Every one of these is true of this library, which is the difference
     between telling somebody what is happening and padding. None of them
     states how big it is: no figure describing the size of the library
     appears anywhere on screen, and a progress line is still on screen. */
  const BETWEEN = [
    "There is a great deal of it to go through",
    "Reading the sentences the numbers came from",
    "Measurements only count if a paper actually said them",
    "Checking the figures against what is physically possible",
    "Different groups measure the same thing differently",
    "Matching the question to the right material system",
    "Worth getting right rather than getting fast",
    "Almost there",
  ];
  const PATTER_MS = 3400;

  function create(host, opts) {
    if (!host) return Object.assign({}, IDLE);

    host.textContent = "";
    /* The structure, once, large, above everything else - not a marker
       beside a row. What the agent is doing goes underneath it in plain
       lines, newest last, so the eye travels downward as the work goes on.
       No panel, no border, no tool names. */
    const orb = document.createElement("div");
    orb.className = "rorb";
    orb.setAttribute("aria-hidden", "true");
    if (window.HexSpin) orb.appendChild(HexSpin.make({ className: "live" }));
    host.appendChild(orb);
    const list = document.createElement("ol");
    list.className = "rsteps";
    const rail = document.createElement("i");
    rail.className = "rrail";
    rail.setAttribute("aria-hidden", "true");
    list.appendChild(rail);

    host.appendChild(list);

    let rows = [];
    let stopped = false;

    function add(text) {
      const li = document.createElement("li");
      li.className = "rstep is-now";
      li.textContent = text;
      // Only the last few are kept at all - this is one line that keeps
      // changing, not a list that keeps growing.
      while (rows.length > 3) { const old = rows.shift(); if (old) old.remove(); }

      // Entrance is staggered by position, and capped like every other
      // stagger in the stylesheet.
      li.style.setProperty("--i", String(rows.length));
      list.appendChild(li);
      rows.push(li);
      return li;
    }

    /* The line reaches the dot of the current step, not past it: with n
       steps on screen the last dot sits half a row short of the bottom. */
    function reach(full) {
      const n = rows.length;
      const p = full ? 1 : (n ? (n - 0.5) / n : 0);
      list.style.setProperty("--p", p.toFixed(4));
    }

    function settle() {
      for (const li of rows) {
        li.className = "rstep is-done";
        const spin = li.querySelector(".rspin");
        if (spin) spin.remove();
      }
    }

    add(opts && opts.first ? opts.first : "Reading the library");
    reach(false);

    /* The line keeps going on its own between steps, so nothing on screen
       is ever still while the agent is thinking. It never repeats itself
       twice running and it stops the moment there is an answer. */
    let patter = 0, nextLine = 0;
    const say = opts && typeof opts.onSay === "function" ? opts.onSay : null;
    function keepTalking() {
      clearTimeout(patter);
      if (stopped) return;
      patter = setTimeout(() => {
        if (stopped) return;
        const line = BETWEEN[nextLine % BETWEEN.length];
        nextLine += 1;
        settle();
        add(line);
        if (say) { try { say(line); } catch (e) {} }
        keepTalking();
      }, PATTER_MS);
    }
    keepTalking();

    return {
      /* Each step the agent finishes becomes a row, and the line follows. */
      step(label) {
        if (stopped) return;
        settle();
        add(typeof label === "string" && label ? label : "Working");
        reach(false);
        // A real step resets the patter, so it never lands on top of one.
        nextLine = 0;
        keepTalking();
      },
      done() {
        if (stopped) return;
        clearTimeout(patter);
        settle();
        reach(true);
        host.classList.add("is-done");
      },
      stop() {
        stopped = true;
        clearTimeout(patter);
        rows = [];
      },
      resize() {},
    };
  }

  global.ResearchAnim = { create };
})(window);
