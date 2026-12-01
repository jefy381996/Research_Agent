/* What a voice conversation looks like while it is happening.
 *
 * Talking to a screen and watching a thin bar at the bottom of it is the
 * wrong shape. For as long as the conversation lasts the conversation is the
 * whole application, so it takes the whole screen: everything behind it goes
 * soft, and one structure sits in the middle doing exactly one of three
 * things, which are the only three things there are.
 *
 *   listening  it is in the middle and it moves when you do. The size comes
 *              from the microphone, so the thing on screen is the room.
 *   working    you have finished, so it slides up out of the way and the
 *              steps appear underneath it, one after another, downward.
 *   speaking   the answer is being read, so it comes back to the middle.
 *
 * It is the same structure throughout - it never cuts to a different picture,
 * it moves - because a conversation is one continuous thing and the screen
 * should say so. Everything it does is a transform or an opacity.
 */
(function (global) {
  "use strict";

  let root = null, orb = null, steps = null, caption = null, onStop = null;
  let raf = 0, reading = null, smoothed = 0;
  let heldAt = 0, holding = false;

  /* Holding the screen still.

     touch-action and overflow:hidden stop the page scrolling, and on most
     browsers that is the whole job. Safari on a phone is the exception: it
     ignores touch-action for pinching, so the sheet could still be zoomed
     into and dragged half off the screen - a fixed element is fixed to the
     page, and a pinch moves the window over the page rather than the page
     under the window, so the thing meant to fill the screen ends up beside
     it instead.

     These refuse the gesture itself, and only while a conversation is on
     screen. Everywhere else pinch-zoom still works, which somebody reading
     a table of measurements will want. */
  function refuse(e) { if (holding) e.preventDefault(); }
  function refuseTwoFingers(e) {
    if (holding && e.touches && e.touches.length > 1) e.preventDefault();
  }
  const PINCH = ["gesturestart", "gesturechange", "gestureend"];

  function hold(on) {
    if (on === holding) return;
    holding = on;
    const doc = document.documentElement;
    if (on) {
      // Remembered because hiding the overflow sends the page to the top on
      // some browsers, and coming back to the wrong place reads as the
      // application having lost the answer.
      heldAt = window.scrollY || window.pageYOffset || 0;
      doc.classList.add("talking");
      for (const ev of PINCH) {
        document.addEventListener(ev, refuse, { passive: false });
      }
      document.addEventListener("touchmove", refuseTwoFingers, { passive: false });
    } else {
      doc.classList.remove("talking");
      for (const ev of PINCH) document.removeEventListener(ev, refuse);
      document.removeEventListener("touchmove", refuseTwoFingers);
      window.scrollTo(0, heldAt);
    }
  }

  /* Fast to rise and slow to fall, because that is what a struck sheet
     does, and because a level that drops to nothing between syllables
     makes the thing on screen stutter rather than breathe. */
  const RISE = 0.45, FALL = 0.11;

  function build() {
    if (root) return root;
    root = document.createElement("div");
    root.className = "vstage";
    root.id = "vstage";
    root.hidden = true;
    root.dataset.state = "listening";
    root.innerHTML = '<div class="vstage-in">'
      + '<div class="vstage-orb" aria-hidden="true"></div>'
      + '<p class="vstage-cap" id="vstage-cap" aria-live="polite"></p>'
      + '<ol class="vstage-steps"></ol>'
      + '<button type="button" class="lnk vstage-stop">Stop</button></div>';
    document.body.appendChild(root);
    orb = root.querySelector(".vstage-orb");
    steps = root.querySelector(".vstage-steps");
    caption = root.querySelector(".vstage-cap");
    if (global.HexSpin) orb.appendChild(HexSpin.make({ className: "live" }));
    root.querySelector(".vstage-stop").addEventListener("click", () => {
      if (onStop) onStop();
    });
    /* Three ways out, because one way out of a full-screen sheet is one
       way too few: the button, the empty space around it, and Escape. */
    root.addEventListener("click", (e) => {
      if (e.target === root && onStop) onStop();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && api.isOpen() && onStop) onStop();
    });
    return root;
  }

  function follow() {
    if (!reading || !root) { raf = 0; return; }
    const raw = Math.max(0, Math.min(1, reading() * 5.5));
    smoothed += (raw - smoothed) * (raw > smoothed ? RISE : FALL);
    root.style.setProperty("--lvl", smoothed.toFixed(4));
    raf = requestAnimationFrame(follow);
  }

  function listenTo(fn) {
    reading = fn || null;
    if (reading && !raf) raf = requestAnimationFrame(follow);
    if (!reading && raf) { cancelAnimationFrame(raf); raf = 0; }
    if (!reading && root) { smoothed = 0; root.style.setProperty("--lvl", "0"); }
  }

  const api = {
    open(stop) {
      build();
      onStop = stop || null;
      root.hidden = false;
      steps.innerHTML = "";
      caption.textContent = "";
      api.state("listening");
      hold(true);
      return root;
    },
    close() {
      listenTo(null);
      if (!root) return;
      root.hidden = true;
      steps.innerHTML = "";
      caption.textContent = "";
      hold(false);
    },
    isOpen: () => !!root && !root.hidden,
    /* "listening" takes a function returning the microphone level. The
       other two states are on their own. */
    state(name, read) {
      build();
      const was = root.dataset.state;
      root.dataset.state = name;
      listenTo(name === "listening" ? read : null);
      // Coming back to listening is a new turn, so the last one's steps go.
      if (name === "listening" && was !== "listening") steps.innerHTML = "";
      return name;
    },
    at: () => (root ? root.dataset.state : "off"),
    /* One line per step, downward, the newest one lit. No panel, no
       border, no tool names: what is being done, in words. */
    step(text) {
      build();
      const said = String(text || "").trim();
      if (!said) return;
      for (const li of steps.children) li.className = "vstage-step is-past";
      const li = document.createElement("li");
      li.className = "vstage-step is-now";
      li.textContent = said;
      steps.appendChild(li);
      // Only the last few are worth keeping on screen.
      while (steps.children.length > 5) steps.removeChild(steps.firstChild);
    },
    /* What it heard, or what it is about to say. */
    caption(text) {
      build();
      caption.textContent = String(text || "");
    },
    clearSteps() { if (steps) steps.innerHTML = ""; },
    level: () => smoothed,
    isHolding: () => holding,
  };

  global.VStage = api;
})(window);
