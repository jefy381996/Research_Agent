/* What a voice conversation looks like.
 *
 * A graphene membrane is a real object and a famous one: a sheet one atom
 * thick stretched over a hole, which rings when you drive it. It is the
 * stiffest material ever measured and the lightest, so it rings high, and
 * because it is a drumhead rather than a string its modes are inharmonic -
 * the circular membrane goes 1, 1.593, 2.136, 2.296, 2.917, not 1, 2, 3.
 * That is the whole reason a struck sheet sounds like a sheet and not like
 * a beep, and it is why these rings move at the ratios they do.
 *
 * While it is listening the membrane is driven by the microphone itself:
 * the level the engine already computes for deciding whether anybody is
 * talking is the same number that drives this, so speaking at the screen
 * moves it and silence settles it. That is the one moment where a picture
 * has something real to say - "it can hear you" is a question people ask
 * of every voice interface and almost none of them answer.
 *
 * While it is speaking the membrane rings on its own instead. Measuring the
 * outgoing audio means routing it through an analyser, and the one thing
 * that must not break in this application is the speaking, so it is not
 * worth a picture. The rings run at speech cadence and nobody watching can
 * tell the difference.
 *
 * It costs one style write per frame while listening, and nothing at all
 * while speaking: the rings are five small shapes, and every state they are
 * in is a transform.
 */
(function (global) {
  "use strict";

  /* The first five modes of a circular membrane. Not harmonics: the ratios
     are the zeros of Bessel functions, which is why they are these numbers
     and not whole ones. */
  const MODES = [1, 1.593, 2.136, 2.296, 2.917];
  const RING_MS = 320;        // how long the fundamental takes to settle

  const IDLE = { state() {}, drive() {}, stop() {}, level: () => 0 };

  function mount(host) {
    if (!host) return Object.assign({}, IDLE);
    const NS = "http://www.w3.org/2000/svg";
    host.textContent = "";

    for (let i = 0; i < MODES.length; i++) {
      const ring = document.createElement("i");
      ring.className = "vmem-r";
      const spread = 0.30 + i * 0.175;
      ring.style.setProperty("--r", spread.toFixed(3));
      /* The middle of a drumhead moves furthest, so the gain falls as the
         mode rises, and the higher modes settle faster. */
      ring.style.setProperty("--g", (0.46 / MODES[i]).toFixed(3));
      ring.style.setProperty("--lag", Math.round(RING_MS / MODES[i]) + "ms");
      ring.style.setProperty("--n", String(i));
      ring.style.setProperty("--beat", (1.9 / MODES[i]).toFixed(3) + "s");
      ring.style.setProperty("--o", (0.80 - i * 0.12).toFixed(2));
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", "-50 -50 100 100");
      const poly = document.createElementNS(NS, "polygon");
      const pts = [];
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        pts.push((46 * Math.cos(a)).toFixed(1) + "," + (46 * Math.sin(a)).toFixed(1));
      }
      poly.setAttribute("points", pts.join(" "));
      svg.appendChild(poly);
      ring.appendChild(svg);
      host.appendChild(ring);
    }

    let raf = 0;
    let smoothed = 0;
    let reading = null;
    let where = "off";

    /* The raw level jumps about far more than a membrane would, so it is
       followed rather than copied: fast to rise, because a sheet responds
       at once, and slow to fall, because a sheet rings down. */
    const RISE = 0.5, FALL = 0.12;

    function follow() {
      if (!reading) { raf = 0; return; }
      const raw = Math.max(0, Math.min(1, reading() * 5.5));
      smoothed += (raw - smoothed) * (raw > smoothed ? RISE : FALL);
      host.style.setProperty("--lvl", smoothed.toFixed(4));
      raf = requestAnimationFrame(follow);
    }

    function listenTo(fn) {
      reading = fn || null;
      if (reading && !raf) raf = requestAnimationFrame(follow);
      if (!reading && raf) { cancelAnimationFrame(raf); raf = 0; }
      if (!reading) { smoothed = 0; host.style.setProperty("--lvl", "0"); }
    }

    return {
      /* "listening" takes a function returning the microphone level, and
         follows it. Every other state is on its own. */
      state(name, read) {
        where = String(name || "off");
        host.dataset.state = where;
        listenTo(where === "listening" ? read : null);
      },
      drive(v) {
        smoothed = Math.max(0, Math.min(1, Number(v) || 0));
        host.style.setProperty("--lvl", smoothed.toFixed(4));
      },
      stop() { listenTo(null); where = "off"; host.dataset.state = "off"; },
      level: () => smoothed,
      at: () => where,
    };
  }

  global.Membrane = { mount, MODES };
})(window);
