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

    return {
      /* Each step the agent finishes becomes a row, and the line follows. */
      step(label) {
        if (stopped) return;
        settle();
        add(typeof label === "string" && label ? label : "Working");
        reach(false);
      },
      done() {
        if (stopped) return;
        settle();
        reach(true);
        host.classList.add("is-done");
      },
      stop() {
        stopped = true;
        rows = [];
      },
      resize() {},
    };
  }

  global.ResearchAnim = { create };
})(window);
