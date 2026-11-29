/* Two sheets of graphene, one turned slightly against the other.
 *
 * Stack two hexagonal lattices at a small relative angle and they interfere:
 * where the atoms of one fall between the atoms of the other the sheet reads
 * open, where they line up it reads dense, and that beat is enormously larger
 * than either lattice. It is called a moire, and at a twist of about 1.1
 * degrees - the magic angle - twisted bilayer graphene stops being two sheets
 * of carbon and becomes a superconductor. It is the most talked-about result
 * in the field this decade.
 *
 * What was here before was a single honeycomb in perspective, which is a
 * pattern rather than a phenomenon: chicken wire, and the background of every
 * chemistry stock photograph. This is the same material doing the thing that
 * made people care about it.
 *
 * It is drawn rather than simulated, and that is the whole of the engineering.
 * The beat between two hexagonal lattices twisted by theta is itself a
 * hexagonal lattice, of period a / (2 sin(theta/2)) and turned by half the
 * twist. So there is no need to lay one lattice over another and hope the
 * interference comes out: the superlattice can be painted directly, once, and
 * a change of twist is then a change of scale - and a scale on a finished
 * picture costs the processor nothing.
 *
 * The first attempt did lay two tiled images over each other. Measured on a
 * throttled desktop that cost 50ms of every frame standing still, and no
 * arrangement of layer size, containment or promotion moved it: repeatedly
 * blitting a small tile across a large area is simply expensive. Painting
 * once and transforming is the approach that measured no dropped frames at
 * all before, and does again.
 *
 * It is deliberately quiet. A moving interference pattern at high contrast is
 * a known migraine and seizure trigger, so this one is low-contrast, slow, and
 * switched off entirely for anybody who has asked for reduced motion.
 */
(function (global) {
  "use strict";

  const host = document.getElementById("lattice");
  if (!host) return;

  const reduce = global.matchMedia
    && global.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* The only screens not drawn on an opaque panel, and so the only ones
     where any of this can be seen at all. */
  const SHOWS_THE_SHEET = new Set(["ask", "concept"]);

  const A = 22;               // the lattice constant, in pixels
  const TWIST_MIN = 1.1;      // the magic angle
  const TWIST_MAX = 2.2;      // and far enough off it for the beat to halve
  const BREATH_MS = 62000;    // one slow breath between the two
  const BLEED = 0.10;         // enough margin that turning shows no edge

  const rad = (d) => d * Math.PI / 180;
  /* The moire of two hexagonal lattices twisted by theta has this period.
     At 1.1 degrees it is about fifty times the lattice itself, which is why
     the beat is the thing you see and the lattice is only texture. */
  const periodOf = (deg) => A / (2 * Math.sin(rad(deg) / 2));

  const css = (n, f) => getComputedStyle(document.documentElement)
    .getPropertyValue(n).trim() || f;

  /* ---- one canvas ----------------------------------------------------
     Three full-screen layers - the lattice, the beat and a vignette - cost
     exactly one frame each on a machine with no graphics card, measured:
     16.7ms apiece, 50ms together, standing still. A real machine blends
     them on the card for nothing, but three layers is the wrong shape
     anyway, so there is one.

     The lattice never changes with the twist, and it is 1,400 hexagons; the
     beat changes constantly and is twelve. So the lattice is drawn once
     into an off-screen canvas and blitted, and a repaint is that blit plus
     twelve hexagons plus a gradient. */

  const view = document.createElement("canvas");
  view.className = "lat-c";
  view.setAttribute("aria-hidden", "true");
  host.appendChild(view);
  const cache = document.createElement("canvas");
  /* The vignette never changes either, and building a radial gradient and
     filling two million pixels with it on every repaint was most of a
     70ms block. It is drawn once and blitted like the lattice. */
  const veil = document.createElement("canvas");

  let w = 0, h = 0, cw = 0, ch = 0, dpr = 1;

  /* Columns `from` up to `to`, so a big lattice can be laid down over
     several frames instead of in one 165ms block that swallows a tap. */
  function hexes(ctx, r, stroke, width, alpha, from, to) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.globalAlpha = alpha;
    const stepX = 1.5 * r;
    const stepY = Math.sqrt(3) * r;
    const first = from === undefined ? -1 : from;
    const last = to === undefined ? Infinity : to;
    for (let i = first; i * stepX < cw + r && i < last; i++) {
      for (let j = -1; j * stepY < ch + r; j++) {
        const x = i * stepX;
        const y = j * stepY + (Math.abs(i % 2) === 1 ? stepY / 2 : 0);
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI / 3) * k;
          const px = x + r * Math.cos(a);
          const py = y + r * Math.sin(a);
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function size() {
    if (laying) { cancelAnimationFrame(laying); laying = 0; }
    dpr = Math.min(2, global.devicePixelRatio || 1);
    w = global.innerWidth;
    h = global.innerHeight;
    cw = Math.round(w * (1 + BLEED * 2));
    ch = Math.round(h * (1 + BLEED * 2));
    for (const c of [view, cache, veil]) {
      c.width = Math.round(cw * dpr);
      c.height = Math.round(ch * dpr);
    }
    view.style.width = cw + "px";
    view.style.height = ch + "px";
    view.style.left = -Math.round(w * BLEED) + "px";
    view.style.top = -Math.round(h * BLEED) + "px";

    // The lattice: texture, never the subject, and never redrawn.
    const g = cache.getContext("2d");
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cw, ch);
    layDown(g, 0);

    const v = veil.getContext("2d");
    if (!v) return;
    v.setTransform(dpr, 0, 0, dpr, 0, 0);
    v.clearRect(0, 0, cw, ch);
    const bg = css("--bg", "#131210");
    const grad = v.createRadialGradient(cw / 2, ch * 0.42, 0,
                                        cw / 2, ch * 0.42, Math.max(cw, ch) * 0.62);
    grad.addColorStop(0, bg);
    grad.addColorStop(0.45, bg);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    v.globalAlpha = 0.82;
    v.fillStyle = grad;
    v.fillRect(0, 0, cw, ch);
    v.globalAlpha = 1;
  }

  /* Laying 1,400 hexagons down in one go was a 165ms block - long enough
     that a tap during it would have gone unanswered. A slice at a time,
     repainting what has been laid so far, costs nothing anybody can feel
     and the sheet arrives over about a second. */
  /* Two columns is about fifty hexagons, which measures well under a
     frame. Twelve was three hundred, and three hundred hexagon strokes in
     one go is itself a long task - the slicing was right and the slice
     was far too big. */
  const SLICE = 2;            // columns per frame
  let laying = 0;

  function layDown(g, from) {
    const line = css("--lattice-line", "rgba(150,160,168,.125)");
    const stepX = 1.5 * A;
    const columns = Math.ceil((cw + A) / stepX) + 2;
    hexes(g, A, line, 1, 1, from - 1, from + SLICE);
    if (from + SLICE < columns) {
      laying = requestAnimationFrame(() => layDown(g, from + SLICE));
    } else {
      // Only now is there anything worth showing, and composing after
      // every slice meant a hundred full repaints instead of one.
      laying = 0;
      painted = -1;
      compose();
    }
  }

  /* The beat, over the lattice, under a vignette that keeps the middle of
     the page calm enough to read on. */
  function paint(deg) {
    const g = view.getContext("2d");
    if (!g) return;
    const bg0 = css("--bg", "#131210");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    /* Opaque, not a veil. A layer the compositor can see through forces it
       to blend against everything underneath on every frame; a layer it
       cannot see through lets it skip all of that. Measured, that is the
       difference between one dropped frame and none. So this canvas is the
       page's background rather than something laid over it. */
    g.globalAlpha = 1;
    g.fillStyle = bg0;
    g.fillRect(0, 0, cw, ch);
    g.drawImage(cache, 0, 0, cw, ch);

    const node = css("--lattice-node", "rgba(150,160,168,.17)");
    const r = periodOf(deg);
    g.save();
    // The superlattice turns by half the twist.
    g.translate(cw / 2, ch / 2);
    g.rotate(rad(deg / 2));
    g.translate(-cw / 2, -ch / 2);
    hexes(g, r, node, Math.max(8, r * 0.11), 0.55);
    hexes(g, r, node, Math.max(2, r * 0.03), 0.4);
    g.restore();

    g.globalAlpha = 1;
    g.drawImage(veil, 0, 0, cw, ch);
  }

  /* ---- the twist ------------------------------------------------------
     One number, written by whoever has something to say about it: the
     section being read, how far down it the reader is, and a slow breath
     when neither is saying anything. */

  const SECTION_SPAN = 0.55;  // how far apart two sections sit
  const SCROLL_SPAN = 0.7;    // how far a full page of reading turns it

  let twist = TWIST_MIN;
  let section = "ask";
  let covered = false;        // is there an answer drawn on top of it
  let base = TWIST_MIN;
  let scrolled = 0;
  let breath = 0;
  let breathing = false;
  let raf = 0, t0 = 0;

  const showing = () => SHOWS_THE_SHEET.has(section) && !covered;

  let painted = -1;
  /* A repaint is cheap but not free, and the breath takes a minute to cross
     a degree, so there is no sense redrawing it sixty times a second for a
     change nobody could see. */
  const STEP = 0.015;         // degrees worth redrawing for

  function compose() {
    const deg = Math.max(TWIST_MIN,
      Math.min(TWIST_MAX, base + scrolled * SCROLL_SPAN + breath));
    twist = deg;
    host.style.setProperty("--twist", deg.toFixed(3) + "deg");
    if (Math.abs(deg - painted) < STEP) return;
    painted = deg;
    paint(deg);
  }

  /* Each section sits at its own angle, taken from its name so it is the
     same angle every time it is opened. */
  function angleFor(name) {
    let x = 2166136261;
    for (let i = 0; i < name.length; i++) {
      x ^= name.charCodeAt(i);
      x = Math.imul(x, 16777619) >>> 0;
    }
    return TWIST_MIN + (x % 1000) / 1000 * SECTION_SPAN;
  }

  function breathe(now) {
    if (!breathing) { raf = 0; return; }
    if (!t0) t0 = now;
    const phase = ((now - t0) % BREATH_MS) / BREATH_MS;
    // A sine rather than a sawtooth, so it eases at both ends instead of
    // snapping back through every angle it has just come through.
    breath = (TWIST_MAX - TWIST_MIN) * 0.5
      * ((1 - Math.cos(phase * Math.PI * 2)) / 2);
    compose();
    raf = requestAnimationFrame(breathe);
  }

  function startBreathing() {
    if (reduce || raf || !showing()) return;
    breathing = true; t0 = 0;
    raf = requestAnimationFrame(breathe);
  }

  function stopBreathing() {
    breathing = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function apply() {
    const seen = showing();
    host.classList.toggle("lat-off", !seen);
    if (seen) startBreathing(); else stopBreathing();
  }

  /* ---- reading turns the crystal ------------------------------------- */

  let pending = 0;
  function onScroll(ev) {
    const el = ev.target;
    if (!el || el === document || !el.closest) return;
    // Running down a list of filters is not reading the page.
    if (el.closest(".rail, .side, .drawer, .pal")) return;
    const max = el.scrollHeight - el.clientHeight;
    const k = max > 40 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 0;
    if (pending) return;
    pending = requestAnimationFrame(() => { pending = 0; scrolled = k; compose(); });
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopBreathing(); else apply();
  });
  global.addEventListener("resize", () => { size(); painted = -1; compose(); },
    { passive: true });
  if (!reduce) {
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
  }

  function begin() {
    size();
    apply();
    compose();
  }
  if (global.requestIdleCallback) requestIdleCallback(begin, { timeout: 1200 });
  else setTimeout(begin, 120);

  global.Lattice = {
    twist: () => twist,
    setTwist: (deg) => { stopBreathing(); base = deg; scrolled = 0; breath = 0; compose(); },
    release: () => startBreathing(),
    isBreathing: () => breathing,
    isShowing: () => showing(),
    range: () => [TWIST_MIN, TWIST_MAX],
    periodOf,
    angleFor,
    /* A section opens: the sheets re-register to its own angle, and the
       reader starts again at the top. */
    section: (name) => {
      section = String(name || "");
      base = angleFor(section);
      scrolled = 0;
      apply();
      compose();
      return base;
    },
    /* The sheet is the opening screen's subject. The moment there is an
       answer to read it is behind a scrolling column of text, where it
       cannot be looked at - so it stands down until the reader comes back
       to an empty page. */
    cover: (yes) => { covered = !!yes; apply(); },
  };
})(window);
