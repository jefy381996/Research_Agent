/* What a voice conversation looks like while it is happening.
 *
 * Talking to a screen and watching a thin bar at the bottom of it is the
 * wrong shape. For as long as the conversation lasts the conversation is the
 * whole application, so it takes the whole screen: everything behind it goes
 * all but out of sight, and one structure sits in the middle doing exactly
 * one of three things, which are the only three things there are.
 *
 *   listening  it is in the middle and it moves when you do. The size comes
 *              from the microphone, so the thing on screen is the room.
 *   working    you have finished, so it draws back and keeps turning.
 *   speaking   the answer is being read, so it comes forward again.
 *
 * It is the same structure throughout - it never cuts to a different picture,
 * it moves - because a conversation is one continuous thing and the screen
 * should say so. Everything it does is a transform or an opacity.
 *
 * Nothing here is written down. It used to print what it heard, then the
 * steps it was taking, then the whole answer as text - and in a conversation
 * that is the wrong channel twice over: the answer is being read aloud at
 * the same moment, so the screen was competing with the voice for the same
 * sentence, and a wall of it under a moving structure is something to read
 * rather than something to listen to. The structure says which of the three
 * things is happening, the voice says the rest, and the one piece of text
 * left is the way out. What was said is still written in the thread
 * underneath, waiting, for when the conversation ends.
 */
(function (global) {
  "use strict";

  let root = null, orb = null, caption = null, onStop = null;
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
    /* The caption is for a reader who cannot see the structure turning. It
       is one word - which of the three states this is - and the stylesheet
       takes it off the screen rather than out of the page, so a screen
       reader still says what is going on while nobody else has anything to
       read. It is never the answer: the answer is being spoken. */
    root.innerHTML = '<div class="vstage-in">'
      + '<div class="vstage-orb" aria-hidden="true"></div>'
      + '<p class="vstage-cap" id="vstage-cap" aria-live="polite"></p>'
      + '<button type="button" class="btn vstage-stop">End voice chat</button>'
      + '</div>';
    document.body.appendChild(root);
    orb = root.querySelector(".vstage-orb");
    caption = root.querySelector(".vstage-cap");
    if (global.HexSpin) orb.appendChild(HexSpin.make({ className: "live" }));
    root.querySelector(".vstage-stop").addEventListener("click", () => {
      if (onStop) onStop();
    });
    /* Two ways out, and tapping the empty space is no longer one of them.
       It was there when the only control on the sheet was a faint "Stop"
       link that could be missed; the way out is now a labelled button in
       the middle of the screen, and the empty space around it is most of a
       phone. Ending a conversation by brushing the screen is the fault
       that makes somebody start it again, which is the fault this screen
       was changed to stop. */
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
      caption.textContent = "";
      api.state("listening");
      hold(true);
      return root;
    },
    close() {
      listenTo(null);
      if (!root) return;
      root.hidden = true;
      caption.textContent = "";
      hold(false);
    },
    isOpen: () => !!root && !root.hidden,
    /* "listening" takes a function returning the microphone level. The
       other two states are on their own. */
    state(name, read) {
      build();
      root.dataset.state = name;
      listenTo(name === "listening" ? read : null);
      return name;
    },
    at: () => (root ? root.dataset.state : "off"),
    /* Kept, and does nothing.

       The engine calls this with every step it takes, and it used to draw
       them down the screen. Six lines of "Searching the measurements" under
       a turning structure, while a voice reads an answer, is a log with a
       conversation going on beside it. The structure already says that
       something is being worked out, and a sound says it too. The calls
       stay rather than being hunted down at every call site, and the same
       lines are still drawn in the thread, which is where somebody who
       wants to read them will look. */
    step() {},
    /* Which of the three states this is, in a word, for a reader who cannot
       see it. Never the answer, and never what was heard. */
    caption(text) {
      build();
      caption.textContent = String(text || "");
    },
    clearSteps() {},
    level: () => smoothed,
    isHolding: () => holding,
  };

  global.VStage = api;
})(window);
