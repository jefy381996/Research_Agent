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
 * sheet ever had, and it was free. But it is a list, and a list is not
 * something to watch: for the seconds between one tool call and the next
 * there was nothing happening on the screen at all.
 *
 * So the sheet is back, and this time it is the thing graphene really does.
 * Graphene is grown by chemical vapour deposition: carbon lands on a metal
 * surface, islands nucleate at separate points, each island grows outward
 * with its own grain orientation, and the film is finished when the islands
 * have met and merged into one continuous sheet. The fraction of the surface
 * covered is the standard measure of how far a growth has got.
 *
 * That is exactly the shape of this problem, so coverage is progress. Each
 * step the agent finishes nucleates more islands and grows the ones already
 * there; finishing merges them into a sheet. Nobody has to be told what the
 * picture means, because it is going up as the work goes on.
 *
 * It costs what the list cost. There is no canvas and no loop: the islands
 * are fourteen small shapes, each step writes fourteen transforms, and the
 * growth between steps is a CSS transition running long and slow - so the
 * screen is never still even when the agent has been quiet for six seconds.
 */
(function (global) {
  const IDLE = { step() {}, done() {}, stop() {}, resize() {}, coverage: () => 0 };

  /* Where the islands nucleate, how big each one grows, which way its
     lattice happens to be turned, and how far into the growth it appears.
     Laid out by hand on a jittered grid so that at full coverage they have
     all met, which is what a finished film looks like: not a tiling, but
     grains that ran into each other. */
  const ISLANDS = [
    { x: 8,  y: 30, s: 1.00, r: 11,  t: 0.00 },
    { x: 23, y: 66, s: 0.86, r: -22, t: 0.00 },
    { x: 38, y: 24, s: 1.06, r: 7,   t: 0.06 },
    { x: 54, y: 62, s: 0.92, r: -14, t: 0.10 },
    { x: 69, y: 28, s: 1.00, r: 25,  t: 0.14 },
    { x: 85, y: 64, s: 0.88, r: -8,  t: 0.18 },
    { x: 16, y: 76, s: 0.74, r: 17,  t: 0.26 },
    { x: 46, y: 18, s: 0.70, r: -27, t: 0.30 },
    { x: 61, y: 82, s: 0.82, r: 4,   t: 0.34 },
    { x: 92, y: 26, s: 0.76, r: -19, t: 0.40 },
    { x: 31, y: 44, s: 0.66, r: 29,  t: 0.48 },
    { x: 76, y: 48, s: 0.72, r: -5,  t: 0.56 },
    { x: 4,  y: 58, s: 0.62, r: 21,  t: 0.64 },
    { x: 50, y: 40, s: 0.58, r: -12, t: 0.72 },
  ];
  const SPAN = 0.34;          // how much of the growth one island takes

  function buildFilm(host) {
    const NS = "http://www.w3.org/2000/svg";
    const film = document.createElement("div");
    film.className = "cvd";
    film.setAttribute("aria-hidden", "true");

    const grains = [];
    for (const g of ISLANDS) {
      const cell = document.createElement("i");
      cell.className = "cvd-i";
      cell.style.left = g.x + "%";
      cell.style.top = g.y + "%";
      cell.style.setProperty("--s", String(g.s));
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
      cell.appendChild(svg);
      film.appendChild(cell);
      grains.push({ el: cell, g });
    }

    /* Carbon arriving. One soft band crossing the surface, so there is
       something moving even when the agent has been quiet for six seconds. */
    const feed = document.createElement("i");
    feed.className = "cvd-feed";
    feed.setAttribute("aria-hidden", "true");
    film.appendChild(feed);

    host.appendChild(film);

    let covered = 0;
    function setCoverage(p) {
      covered = Math.max(0, Math.min(1, p));
      film.style.setProperty("--cov", covered.toFixed(3));
      for (const { el, g } of grains) {
        const k = Math.max(0, Math.min(1, (covered - g.t) / SPAN));
        /* Islands grow from a point, so there is nothing to see until
           there is something to see. */
        el.style.transform = "translate(-50%,-50%) rotate(" + g.r + "deg) scale("
          + (k * g.s).toFixed(4) + ")";
      }
      film.classList.toggle("is-sheet", covered >= 0.999);
    }
    setCoverage(0);
    return { el: film, setCoverage, coverage: () => covered };
  }

  function create(host, opts) {
    if (!host) return Object.assign({}, IDLE);

    host.textContent = "";
    const film = buildFilm(host);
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
      for (const li of rows) li.className = "rstep is-done";
    }

    add(opts && opts.first ? opts.first : "Reading the library");
    reach(false);

    /* Nobody knows in advance how many steps a question will take, so the
       coverage cannot be a fraction of a total. It approaches one without
       reaching it, the way a growth actually slows as the surface fills and
       there is less bare metal left to land on - each step closes a fixed
       share of what is left. Only finishing merges the film. */
    let taken = 1;
    const RATE = 0.74;
    const grown = () => 1 - Math.pow(RATE, taken);
    film.setCoverage(grown());

    return {
      /* Each step the agent finishes becomes a row, the line follows, and
         more of the surface is covered. */
      step(label) {
        if (stopped) return;
        settle();
        add(typeof label === "string" && label ? label : "Working");
        reach(false);
        taken += 1;
        film.setCoverage(grown());
      },
      done() {
        if (stopped) return;
        settle();
        reach(true);
        film.setCoverage(1);
      },
      stop() {
        stopped = true;
        rows = [];
      },
      resize() {},
      coverage: () => film.coverage(),
    };
  }

  global.ResearchAnim = { create };
})(window);
