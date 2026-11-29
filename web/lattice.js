/* Two sheets of graphene, really laid over each other, really sliding.
 *
 * Stack two hexagonal lattices at a small relative angle and they interfere:
 * where the atoms of one fall between the atoms of the other the sheet reads
 * open, where they line up it reads dense, and that beat is enormously larger
 * than either lattice. It is called a moire, and twisted bilayer graphene is
 * the most talked-about result in the field this decade.
 *
 * The version before this one cheated. Because the beat of two lattices is
 * itself a lattice, it painted the beat directly and changed its scale to
 * animate - which meant repainting a full-screen canvas every time the angle
 * moved. That is what "it shows with pauses" was: a 1,400-hexagon lattice
 * laid down two columns per frame at start-up, so you watched it arrive, and
 * then a full-screen clear, blit, twelve big strokes and a vignette every
 * fiftieth of a degree for the rest of the session. The picture was also
 * static in the way that matters - the same twelve rings, breathing.
 *
 * This one does the honest thing and it is cheaper, because of one fact
 * about moire: sliding one sheet by a single lattice vector moves the beat
 * by a whole beat period, and leaves the two sheets in exactly the same
 * arrangement they started in. So a slow, looping SLIDE of forty pixels
 * drives the beat across three hundred, forever, seamlessly - and a slide is
 * a transform. The compositor does it. Nothing is repainted, ever, after the
 * two sheets are laid down once at idle.
 *
 * What moves, then, is all transform and opacity:
 *   - the top sheet slides along both of its own lattice vectors, on two
 *     periods that share no common multiple, so the beat never repeats
 *   - a few loose flakes drift in front of it with their own parallax
 *   - a soft field of light wanders behind the whole thing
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

  const A = 12;               // the carbon-carbon bond, in pixels
  const TWIST = 6;            // degrees between the sheets
  const BLEED = 0.09;         // margin enough that sliding shows no edge

  const rad = (d) => d * Math.PI / 180;
  /* The moire of two hexagonal lattices twisted by theta has this period.
     It goes by the lattice constant - the distance between one cell and the
     next, which is root three times the bond - not by the bond itself. At
     six degrees that is about two hundred pixels, which puts six beats
     across a screen: the scale at which the beat is the subject and the
     mesh is only texture. */
  const LATTICE = Math.sqrt(3) * A;
  const periodOf = (deg) => LATTICE / (2 * Math.sin(rad(deg) / 2));

  const css = (n, f) => getComputedStyle(document.documentElement)
    .getPropertyValue(n).trim() || f;

  /* The lattice vectors of the top sheet: the two shortest slides that put
     it back exactly where it was. Everything that moves is a multiple of
     these, which is why every loop is seamless. */
  const STEP_Y = LATTICE;
  const V1 = { x: -STEP_Y * Math.sin(rad(TWIST)), y: STEP_Y * Math.cos(rad(TWIST)) };
  const V2 = {
    x: 1.5 * A * Math.cos(rad(TWIST)) - (STEP_Y / 2) * Math.sin(rad(TWIST)),
    y: 1.5 * A * Math.sin(rad(TWIST)) + (STEP_Y / 2) * Math.cos(rad(TWIST)),
  };

  /* ---- the two sheets -------------------------------------------------
     Each is one canvas, painted once. The honeycomb goes into a single
     Path2D and is stroked in one call: the old code opened and stroked a
     path per hexagon, fourteen hundred times, which is why it had to be
     sliced across a second of frames to avoid swallowing a tap. One path
     costs a few milliseconds and needs no slicing, so nothing is watched
     arriving - the sheets are laid down off-screen and faded in whole. */

  const under = document.createElement("canvas");
  under.className = "lat-c lat-under";
  const over = document.createElement("canvas");
  over.className = "lat-c lat-over";

  /* The top sheet carries the drift, so it is nested inside the two things
     that move it and the one thing that re-registers it. */
  const reg = document.createElement("div");    // section and scroll
  reg.className = "lat-reg";
  const d1 = document.createElement("div");     // slide along V1
  d1.className = "lat-d1";
  const d2 = document.createElement("div");     // slide along V2
  d2.className = "lat-d2";
  d2.appendChild(over);
  d1.appendChild(d2);
  reg.appendChild(d1);

  const flakes = document.createElement("div");
  flakes.className = "lat-flakes";

  host.appendChild(under);
  host.appendChild(reg);
  host.appendChild(flakes);

  let w = 0, h = 0, cw = 0, ch = 0, dpr = 1;

  const ATOM = 1.45;          // how big a carbon reads at this scale

  /* ---- laying a sheet down --------------------------------------------
     Two Path2Ds per slice: the bonds, and the atoms sitting on the ends of
     them. Each cell contributes four of its six edges - the two it shares
     with the neighbours already drawn are left to them - and two of its six
     corners, for the same reason. So the sheet is drawn once rather than
     twice or three times over.
     The atoms are what make the beat legible. Two line lattices laid over
     each other beat as broad bands, which read as a smudge; two lattices of
     dots beat as a lattice of bright spots, which is what a micrograph of
     twisted bilayer graphene actually shows. */

  /* How far past the edge a sheet has to reach so that turning it shows no
     corner. A rectangle turned by theta needs exactly this much and no
     more; asking for half the diagonal, as a first attempt did, painted
     seven times the area for nothing. */
  function grid(r, width, height, turn) {
    const stepX = 1.5 * r;
    const stepY = Math.sqrt(3) * r;
    const c = Math.abs(Math.cos(rad(turn || 0)));
    const sn = Math.abs(Math.sin(rad(turn || 0)));
    const padX = Math.ceil((width * c + height * sn - width) / 2) + 4;
    const padY = Math.ceil((width * sn + height * c - height) / 2) + 4;
    return {
      stepX, stepY,
      i0: Math.floor(-padX / stepX) - 2,
      i1: Math.ceil((width + padX) / stepX) + 2,
      j0: Math.floor(-padY / stepY) - 2,
      j1: Math.ceil((height + padY) / stepY) + 2,
    };
  }

  function slice(r, g, from, to) {
    const bonds = new Path2D();
    const atoms = new Path2D();
    const pt = [];
    for (let k = 0; k < 6; k++) {
      pt.push([r * Math.cos((Math.PI / 3) * k), r * Math.sin((Math.PI / 3) * k)]);
    }
    for (let i = from; i < to; i++) {
      const odd = Math.abs(i % 2) === 1;
      for (let j = g.j0; j < g.j1; j++) {
        const x = i * g.stepX;
        const y = j * g.stepY + (odd ? g.stepY / 2 : 0);
        // Vertices 4..7 - the left-hand half of the ring. The right-hand
        // half is the left-hand half of the cells to the right of it.
        bonds.moveTo(x + pt[4][0], y + pt[4][1]);
        for (let k = 5; k <= 7; k++) {
          const v = pt[k % 6];
          bonds.lineTo(x + v[0], y + v[1]);
        }
        // and the single bond that joins this ring to the one below
        bonds.moveTo(x + pt[1][0], y + pt[1][1]);
        bonds.lineTo(x + pt[2][0], y + pt[2][1]);
        // the two carbons of this cell that no neighbour has drawn
        for (const k of [1, 2]) {
          atoms.moveTo(x + pt[k][0] + ATOM, y + pt[k][1]);
          atoms.arc(x + pt[k][0], y + pt[k][1], ATOM, 0, Math.PI * 2);
        }
      }
    }
    return { bonds, atoms };
  }

  /* ---- the quiet middle, and the light ---------------------------------
     The page has to stay readable across the middle, and the beat has to be
     brighter in one part of the screen than another or it is wallpaper.
     Both were their own full-screen layers, and on a machine with no
     graphics card each one costs a full-screen blend every frame whether
     anything moved or not.
     They are part of the sheets now. Each is built two hundred pixels wide
     and stretched over the canvas, because a gradient that soft is the same
     picture at any size, and computing one across three million pixels cost
     more than laying the whole lattice down. */

  const MASK_W = 200;

  /* An oval, not a circle. A page is wider than it is tall and the reading
     sits across the middle of it, so a circle wide enough to cover the text
     also reaches the top and bottom corners and puts out the one part of
     the beat there was room to see. */
  function oval(g, cx, cy, rx, ry, stops) {
    g.save();
    g.translate(cx, cy);
    g.scale(1, ry / rx);
    g.translate(-cx, -cy);
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, rx);
    for (const [at, colour] of stops) grad.addColorStop(at, colour);
    g.fillStyle = grad;
    g.fillRect(cx - rx * 2, cy - rx * 2, rx * 4, rx * 4);
    g.restore();
  }

  function mask(aspect, draw) {
    const c = document.createElement("canvas");
    c.width = MASK_W;
    c.height = Math.max(2, Math.round(MASK_W * aspect));
    const g = c.getContext("2d");
    if (g) draw(g, c.width, c.height);
    return c;
  }

  let glowMask = null, holeMask = null, holeTint = null;

  function masks(width, height) {
    const aspect = height / width;
    glowMask = mask(aspect, (g, mw, mh) => {
      oval(g, mw * 0.34, mh * 0.26, mw * 0.62, mh * 0.72, [
        [0, css("--lattice-glow-soft", "rgba(142,187,220,.075)")],
        [0.55, css("--lattice-glow-far", "rgba(142,187,220,.022)")],
        [1, "rgba(0,0,0,0)"],
      ]);
    });
    holeMask = mask(aspect, (g, mw, mh) => {
      oval(g, mw / 2, mh * 0.40, mw * 0.74, mh * 0.62, [
        [0, "rgba(0,0,0,1)"], [0.24, "rgba(0,0,0,1)"], [1, "rgba(0,0,0,0)"],
      ]);
    });
    /* The same shape in the page's own colour, for the sheet that has to
       stay opaque: cutting a hole in that one would make a window. */
    holeTint = mask(aspect, (g, mw, mh) => {
      g.drawImage(holeMask, 0, 0);
      g.globalCompositeOperation = "source-in";
      g.fillStyle = css("--bg", "#131210");
      g.fillRect(0, 0, mw, mh);
      g.globalCompositeOperation = "source-over";
    });
  }

  const QUIET = 0.87;         // how far down the middle of the page goes

  /* ---- the work, cut into pieces --------------------------------------
     Laying a whole sheet in one go measured a 145ms block - long enough to
     swallow a tap - and two sheets is two of them. The difference from the
     version before this one is that slicing is now invisible: the sheets
     are built behind an opacity of zero and faded in whole, so nobody
     watches them arrive. */

  function sheetJobs(canvas, deg, line, atom, opaque) {
    const pad = deg ? Math.ceil(Math.max(Math.abs(V1.x), Math.abs(V1.y),
                                         Math.abs(V2.x), Math.abs(V2.y)) * 2) + 8 : 0;
    const width = cw + pad * 2;
    const height = ch + pad * 2;
    const g0 = grid(A, width, height, deg);
    const jobs = [];
    let g = null;

    jobs.push(() => {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = width + "px";
      canvas.style.height = height + "px";
      canvas.style.left = -(Math.round(w * BLEED) + pad) + "px";
      canvas.style.top = -(Math.round(h * BLEED) + pad) + "px";
      g = canvas.getContext("2d");
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, width, height);
      if (opaque) {
        /* The bottom sheet is the page's background rather than something
           laid over it. A layer the compositor can see through forces it
           to blend against everything underneath on every frame; one it
           cannot see through lets it skip all of that. */
        g.fillStyle = css("--bg", "#131210");
        g.fillRect(0, 0, width, height);
        g.drawImage(glowMask, 0, 0, width, height);
      }
      g.save();
      if (deg) {
        g.translate(width / 2, height / 2);
        g.rotate(rad(deg));
        g.translate(-width / 2, -height / 2);
      }
      g.strokeStyle = line;
      g.lineWidth = 1;
      g.lineJoin = "round";
      g.lineCap = "round";
      g.fillStyle = atom;
    });

    /* Six columns is a few hundred bonds, which measures comfortably inside
       a frame on a throttled phone. */
    const COLS = 6;
    for (let i = g0.i0; i < g0.i1; i += COLS) {
      const from = i;
      jobs.push(() => {
        if (!g) return;
        const s = slice(A, g0, from, Math.min(from + COLS, g0.i1));
        g.stroke(s.bonds);
        g.fill(s.atoms);
      });
    }

    jobs.push(() => {
      if (!g) return;
      g.restore();
      g.globalAlpha = QUIET;
      if (opaque) {
        g.drawImage(holeTint, 0, 0, width, height);
      } else {
        g.globalCompositeOperation = "destination-out";
        g.drawImage(holeMask, 0, 0, width, height);
        g.globalCompositeOperation = "source-over";
      }
      g.globalAlpha = 1;
    });
    return jobs;
  }

  /* ---- loose flakes ---------------------------------------------------
     Single cells that have come away from the sheet, drifting in front of
     it at their own sizes and speeds. They are what the eye lands on: a
     lattice is texture and the beat is slow, and neither gives the screen a
     foreground. Six small elements turning is nothing to a compositor. */

  const FLAKES = [
    { x: 11, y: 22, s: 104, dur: 61, delay: 0, spin: 97, dir: 1, o: 0.55 },
    { x: 78, y: 16, s: 64, dur: 83, delay: -14, spin: 131, dir: -1, o: 0.42 },
    { x: 64, y: 71, s: 142, dur: 97, delay: -31, spin: 149, dir: 1, o: 0.32 },
    { x: 26, y: 78, s: 76, dur: 71, delay: -47, spin: 113, dir: -1, o: 0.46 },
    { x: 91, y: 47, s: 52, dur: 53, delay: -22, spin: 89, dir: 1, o: 0.5 },
    { x: 43, y: 8, s: 44, dur: 67, delay: -58, spin: 103, dir: -1, o: 0.38 },
  ];

  function buildFlakes() {
    const NS = "http://www.w3.org/2000/svg";
    for (const f of FLAKES) {
      const wrap = document.createElement("div");
      wrap.className = "lat-flake";
      wrap.style.left = f.x + "%";
      wrap.style.top = f.y + "%";
      wrap.style.setProperty("--s", f.s + "px");
      wrap.style.setProperty("--o", String(f.o));
      wrap.style.setProperty("--dur", f.dur + "s");
      wrap.style.setProperty("--delay", f.delay + "s");
      const spin = document.createElement("div");
      spin.className = "lat-flake-spin";
      spin.style.setProperty("--spin", f.spin + "s");
      spin.style.setProperty("--dir", f.dir === 1 ? "normal" : "reverse");
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", "0 0 100 100");
      const poly = document.createElementNS(NS, "polygon");
      const pts = [];
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        pts.push((50 + 46 * Math.cos(a)).toFixed(1) + "," + (50 + 46 * Math.sin(a)).toFixed(1));
      }
      poly.setAttribute("points", pts.join(" "));
      svg.appendChild(poly);
      spin.appendChild(svg);
      wrap.appendChild(spin);
      flakes.appendChild(wrap);
    }
  }

  /* ---- laying it down --------------------------------------------------
     A queue of small pieces of work with a budget, run in the time the
     browser has spare. Nobody is waiting for the background - it is the
     last thing on the page that matters - so it has no business competing
     for frames with the list of measurements being built in front of it.
     Asking for idle time rather than for animation frames is the whole
     difference between adding fifty milliseconds to the opening of the app
     and adding none. */

  let built = false;
  let job = 0;
  let viaIdle = false;
  /* The longest single piece of work the queue has ever run. This is the
     number that decides whether the background can stutter: a chunk longer
     than a frame is a dropped frame, wherever in the page it happens to
     land, and it is the only part of this that a long-task count cannot
     tell apart from the application's own start-up. */
  let worst = 0;

  const idle = global.requestIdleCallback
    ? (fn) => global.requestIdleCallback(fn, { timeout: 900 })
    : null;

  function cancel() {
    if (!job) return;
    if (viaIdle && global.cancelIdleCallback) global.cancelIdleCallback(job);
    else if (!viaIdle) cancelAnimationFrame(job);
    job = 0;
  }

  function run(jobs, done) {
    cancel();
    const tick = (deadline) => {
      const t0 = performance.now();
      /* However little time is left, do one piece: a queue that can decline
         to start is a queue that never finishes on a busy page. */
      const spare = () => (deadline && deadline.timeRemaining
        ? deadline.timeRemaining() > 2
        : performance.now() - t0 < 5);
      do {
        const a = performance.now();
        (jobs.shift())();
        worst = Math.max(worst, performance.now() - a);
      } while (jobs.length && spare());
      if (!jobs.length) { job = 0; done(); return; }
      viaIdle = !!idle;
      job = idle ? idle(tick) : requestAnimationFrame(tick);
    };
    viaIdle = !!idle;
    job = idle ? idle(tick) : requestAnimationFrame(tick);
  }

  function size() {
    dpr = Math.min(2, global.devicePixelRatio || 1);
    w = global.innerWidth;
    h = global.innerHeight;
    cw = Math.round(w * (1 + BLEED * 2));
    ch = Math.round(h * (1 + BLEED * 2));
    masks(cw, ch);
    /* Two sheets at the same weight. Where their lines and their atoms
       coincide the two add up, and that coincidence is the beat. */
    const line = css("--lattice-line", "rgba(150,160,168,.17)");
    const atom = css("--lattice-node", "rgba(168,186,200,.24)");
    host.style.setProperty("--v1x", V1.x.toFixed(2) + "px");
    host.style.setProperty("--v1y", V1.y.toFixed(2) + "px");
    host.style.setProperty("--v2x", V2.x.toFixed(2) + "px");
    host.style.setProperty("--v2y", V2.y.toFixed(2) + "px");
    if (!built) { buildFlakes(); built = true; }
    run([...sheetJobs(under, 0, line, atom, true),
         ...sheetJobs(over, TWIST, line, atom, false)],
        () => host.classList.add("lat-on"));
  }

  /* ---- re-registering --------------------------------------------------
     One offset, written by whoever has something to say about it: the
     section being read, and how far down it the reader is. Both are slides
     of the top sheet, which is what re-registering two sheets means - and
     a slide of forty pixels moves the beat by a whole period, so a section
     change is a visibly different arrangement without a single repaint. */

  const SECTION_SPAN = 1.0;   // in lattice vectors
  const SCROLL_SPAN = 0.85;

  let section = "ask";
  let covered = false;
  let basePhase = 0;
  let scrolled = 0;

  const showing = () => SHOWS_THE_SHEET.has(section) && !covered;

  function compose() {
    const k = basePhase + scrolled * SCROLL_SPAN;
    reg.style.transform =
      `translate3d(${(V2.x * k).toFixed(2)}px,${(V2.y * k).toFixed(2)}px,0)`;
    host.style.setProperty("--phase", k.toFixed(3));
  }

  /* Each section sits at its own registration, taken from its name so it is
     the same arrangement every time it is opened. */
  function angleFor(name) {
    let x = 2166136261;
    for (let i = 0; i < name.length; i++) {
      x ^= name.charCodeAt(i);
      x = Math.imul(x, 16777619) >>> 0;
    }
    return (x % 1000) / 1000 * SECTION_SPAN;
  }

  function apply() {
    const seen = showing();
    host.classList.toggle("lat-off", !seen);
    /* Nothing animates while nobody can see it. The sheets are behind an
       opaque panel on every other screen, and a compositor that is still
       sliding them there is spending a phone's battery on a picture of
       nothing. */
    host.classList.toggle("lat-still", !seen);
  }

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
    host.classList.toggle("lat-still", document.hidden || !showing());
  });
  let resizing = 0;
  global.addEventListener("resize", () => {
    /* A resize is the one thing that does repaint, because the sheets are
       cut to the window. Dragging a window edge fires it continuously, so
       it waits for the dragging to stop. */
    clearTimeout(resizing);
    resizing = setTimeout(size, 180);
  }, { passive: true });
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
    twist: () => TWIST,
    bond: () => A,
    worstChunk: () => Math.round(worst * 10) / 10,
    phase: () => basePhase + scrolled * SCROLL_SPAN,
    setPhase: (k) => { basePhase = k; scrolled = 0; compose(); },
    isShowing: () => showing(),
    isStill: () => host.classList.contains("lat-still"),
    vectors: () => ({ v1: { ...V1 }, v2: { ...V2 } }),
    range: () => [0, SECTION_SPAN + SCROLL_SPAN],
    periodOf,
    angleFor,
    /* A section opens: the sheets re-register to its own arrangement, and
       the reader starts again at the top. */
    section: (name) => {
      section = String(name || "");
      basePhase = angleFor(section);
      scrolled = 0;
      apply();
      compose();
      return basePhase;
    },
    /* The sheet is the opening screen's subject. The moment there is an
       answer to read it is behind a scrolling column of text, where it
       cannot be looked at - so it stands down until the reader comes back
       to an empty page. */
    cover: (yes) => { covered = !!yes; apply(); },
  };
})(window);
