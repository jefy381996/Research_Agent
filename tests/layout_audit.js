/* Whether the interface is actually aligned, on every size of screen.
 *
 * "It looks fine" is a claim about one window on one machine. This measures
 * the things that are wrong when an interface looks slightly cheap and
 * nobody can say why: a row of controls whose centres do not line up, two
 * cards in a column with different left edges, an icon a pixel larger than
 * the one beside it, a button too small for a thumb, a line of text
 * overflowing the box it was given, two things overlapping.
 *
 * Nine screen sizes from a small phone to a desktop, every section of the
 * application, every time.
 *
 * Run against a served instance:
 *   node tests/layout_audit.js [url]            report everything
 *   node tests/layout_audit.js [url] --budget   fail if anything is wrong
 */
const { chromium } = require("playwright");
const URL = process.argv[2] && !process.argv[2].startsWith("--")
  ? process.argv[2] : "http://127.0.0.1:8099/";
const BUDGET = process.argv.includes("--budget");
const VERBOSE = process.argv.includes("--verbose");

const SCREENS = [
  { name: "phone 320", w: 320, h: 568, mobile: true },
  { name: "phone 360", w: 360, h: 740, mobile: true },
  { name: "phone 390", w: 390, h: 844, mobile: true },
  { name: "phone 414", w: 414, h: 896, mobile: true },
  { name: "tablet 768", w: 768, h: 1024, mobile: true },
  { name: "tablet 1024", w: 1024, h: 768, mobile: true },
  { name: "laptop 1280", w: 1280, h: 800, mobile: false },
  { name: "desktop 1440", w: 1440, h: 900, mobile: false },
  { name: "desktop 1920", w: 1920, h: 1080, mobile: false },
];

const VIEWS = ["ask", "brief", "explore", "evidence", "properties",
               "calculator", "sources", "mydata", "notebook"];

const AUDIT = () => {
  /* Everything in here runs in the page, so it carries its own numbers. It
     returns findings, not opinions: each one names the element, what was
     expected and what was measured.

     A thumb needs 44 by 44. Anything inside a sentence is exempt, because
     making a word in a paragraph 44px tall breaks the paragraph. */
  /* What a target has to be depends on what is pointing at it, not on how
     wide the window is: a tablet held in two hands is 1024 pixels wide and
     is still being poked with a thumb. 44 is what Apple and Google both ask
     for; a mouse is precise enough for less, and WCAG's own floor is 24. */
  const coarse = matchMedia("(pointer:coarse)").matches
    || matchMedia("(pointer:none)").matches;
  const TOUCH = coarse ? 44 : 32;
  const TINY_TEXT = 11;      // below this nobody reads it on a phone
  const out = [];
  const seen = new Set();
  const say = (kind, el, detail) => {
    const where = el ? (el.id ? "#" + el.id
      : el.className && typeof el.className === "string"
        ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".")
        : el.tagName.toLowerCase()) : "";
    const key = kind + "|" + where + "|" + detail;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ kind, where, detail });
  };

  const view = document.querySelector(".view:not([hidden])");
  if (!view) return [{ kind: "no-view", where: "", detail: "nothing is showing" }];

  const vis = (el) => {
    const s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden" || s.opacity === "0") return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  /* Laid out is not the same as on screen. Something scrolled below the
     fold still has a rectangle, and that rectangle happily "overlaps" the
     bar at the bottom of the window - which is not a fault, it is simply
     out of sight. The question that matters for a control is whether a
     finger put on it would reach it, so that is the question asked. */
  const onScreen = (el) => {
    const r = el.getBoundingClientRect();
    if (r.bottom <= 0 || r.top >= window.innerHeight) return false;
    if (r.right <= 0 || r.left >= window.innerWidth) return false;
    return true;
  };
  const reachable = (el) => {
    if (!vis(el) || !onScreen(el)) return false;
    const r = el.getBoundingClientRect();
    const x = Math.min(window.innerWidth - 1, Math.max(1, r.left + r.width / 2));
    const y = Math.min(window.innerHeight - 1, Math.max(1, r.top + r.height / 2));
    const hit = document.elementFromPoint(x, y);
    return !!hit && (hit === el || el.contains(hit) || hit.contains(el));
  };
  const box = (el) => el.getBoundingClientRect();
  const inProse = (el) => !!el.closest("p, li, .qt, .sent, .quote, .prose, .sub, .hintline, .dim, .foot");

  /* 1. nothing runs off the side */
  const docW = document.documentElement.scrollWidth;
  if (docW > window.innerWidth + 1) {
    const wide = [...view.querySelectorAll("*")].filter((el) => {
      const r = box(el);
      return vis(el) && (r.right > window.innerWidth + 1 || r.left < -1);
    });
    say("overflow", wide[0] || view,
      `page is ${docW}px wide in a ${window.innerWidth}px window`
      + (wide.length ? `; ${wide.length} element(s) past the edge` : ""));
  }

  /* 2. every control a finger has to hit */
  const controls = [...view.querySelectorAll(
    'button, a[href], input, select, textarea, [role="button"], [role="radio"], [tabindex]:not([tabindex="-1"])')]
    .filter(reachable);
  for (const el of controls) {
    if (inProse(el)) continue;
    const r = box(el);
    if (r.height < TOUCH - 0.5 || r.width < 24) {
      say("small-target", el, `${Math.round(r.width)}x${Math.round(r.height)},`
        + ` wants ${TOUCH} tall for a ${coarse ? "thumb" : "pointer"}`);
    }
  }

  /* 3. text that does not fit the box it was given.

     Three things look like this and are not faults: a box that scrolls, a
     box inside something that scrolls (a wide table is meant to be dragged
     sideways), and a line deliberately cut short with an ellipsis. */
  const scrolls = (el) => {
    const s = getComputedStyle(el);
    return s.overflowX === "auto" || s.overflowX === "scroll"
        || s.overflow === "auto" || s.overflow === "scroll";
  };
  const insideAScroller = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (scrolls(p)) return true;
    }
    return false;
  };
  for (const el of [...view.querySelectorAll("*")].filter((e) => vis(e) && onScreen(e))) {
    const s = getComputedStyle(el);
    if (s.overflow === "visible" && s.overflowX === "visible") continue;
    if (scrolls(el) || insideAScroller(el)) continue;
    if (s.textOverflow === "ellipsis") continue;          // cut on purpose
    if (el.scrollWidth > el.clientWidth + 2) {
      say("clipped", el, `content ${el.scrollWidth}px in a ${el.clientWidth}px box`);
    }
  }

  /* 4. nothing too small to read */
  for (const el of [...view.querySelectorAll("*")].filter((e) => vis(e) && onScreen(e))) {
    if (!el.textContent || !el.textContent.trim()) continue;
    if (el.children.length) continue;                    // only leaves hold text
    const px = parseFloat(getComputedStyle(el).fontSize);
    if (px && px < TINY_TEXT) say("tiny-text", el, `${px.toFixed(1)}px`);
  }

  /* 5. controls sitting in a row should share a centre line */
  const rows = new Map();
  for (const el of controls) {
    const r = box(el);
    const parent = el.parentElement;
    if (!parent) continue;
    const key = parent;
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push({ el, r });
  }
  for (const [parent, kids] of rows) {
    if (kids.length < 2) continue;
    const ps = getComputedStyle(parent);
    if (ps.display !== "flex" && ps.display !== "inline-flex" && ps.display !== "grid") continue;
    if (ps.flexDirection === "column") continue;
    /* Only those actually on the same line. Allowing a whole element height
       of slack put a tall wrapped chip and the chip on the line below it in
       the same "row", and then reported their centres as misaligned - which
       they are, because they are not in a row at all. Two things share a
       line when their vertical extents genuinely overlap. */
    const first = kids[0];
    const line = kids.filter((k) => {
      const overlap = Math.min(k.r.bottom, first.r.bottom) - Math.max(k.r.top, first.r.top);
      return overlap >= Math.min(k.r.height, first.r.height) * 0.6;
    });
    if (line.length < 2) continue;
    const centres = line.map((k) => k.r.top + k.r.height / 2);
    const spread = Math.max(...centres) - Math.min(...centres);
    if (spread > 1.5) {
      say("row-centres", parent,
        `${line.length} controls, centres differ by ${spread.toFixed(1)}px`);
    }
  }

  /* 6a. a filled bar must not stop short of the column it sits in.
     Capping the measure of a bar rather than of the sentence inside it
     leaves the background ending in mid-air, which reads as a rendering
     fault rather than as a considered line length. */
  for (const el of [...view.querySelectorAll(".note, .empty, .pane-h, .phead")].filter(vis)) {
    const s2 = getComputedStyle(el);
    const bg = s2.backgroundColor;
    if (!bg || bg === "transparent" || /rgba\(0, 0, 0, 0\)/.test(bg)) continue;
    const parent = el.parentElement;
    if (!parent) continue;
    const a = box(el), b = box(parent);
    const pad = parseFloat(getComputedStyle(parent).paddingRight) || 0;
    const short = (b.right - pad) - a.right;
    if (short > 2) say("short-bar", el, `filled bar stops ${short.toFixed(0)}px short of its column`);
  }

  /* 6. cards stacked in a column should share their edges */
  for (const sel of [".excards", ".mcards", ".srcs", ".calcs", ".exgroup", ".cpage", ".mid"]) {
    for (const group of view.querySelectorAll(sel)) {
      // Only things that are actually cards. A heading or a paragraph in
      // the same column is allowed its own measure.
      const kids = [...group.children].filter(vis).filter((k) => {
        const s = getComputedStyle(k);
        return s.display !== "inline" && !/^(H[1-6]|P|HR|SCRIPT|STYLE)$/.test(k.tagName);
      });
      if (kids.length < 2) continue;
      const lefts = kids.map((k) => box(k).left);
      const rights = kids.map((k) => box(k).right);
      // Cards laid out in a row have different lefts on purpose.
      const sameRow = Math.abs(box(kids[0]).top - box(kids[1]).top) < 4;
      if (sameRow) continue;
      const dl = Math.max(...lefts) - Math.min(...lefts);
      const dr = Math.max(...rights) - Math.min(...rights);
      if (dl > 1) say("ragged-left", group, `${kids.length} cards, left edges differ by ${dl.toFixed(1)}px`);
      if (dr > 1) say("ragged-right", group, `${kids.length} cards, right edges differ by ${dr.toFixed(1)}px`);
    }
  }

  /* 7. icons in the same place should be the same size */
  const iconsBy = new Map();
  for (const ic of [...view.querySelectorAll(".ic")].filter((e) => vis(e) && onScreen(e))) {
    const host = ic.closest("button, a, .sitem, .mode, .btn, li, .excard") || ic.parentElement;
    const kind = host ? (host.className || host.tagName) : "loose";
    const key = String(kind).trim().split(/\s+/).slice(0, 2).join(".");
    if (!iconsBy.has(key)) iconsBy.set(key, []);
    iconsBy.get(key).push(box(ic));
  }
  for (const [kind, list] of iconsBy) {
    if (list.length < 2) continue;
    const ws = list.map((r) => Math.round(r.width));
    const spread = Math.max(...ws) - Math.min(...ws);
    if (spread > 1) say("icon-sizes", null, `${kind}: icons from ${Math.min(...ws)} to ${Math.max(...ws)}px`);
  }

  /* 8. two things a finger can hit must not sit on top of each other */
  const hit = controls.map((el) => ({ el, r: box(el) }));
  for (let i = 0; i < hit.length; i++) {
    for (let j = i + 1; j < hit.length; j++) {
      const a = hit[i], b = hit[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      // A pixel or two is a border meeting a border. A quarter of a finger
      // in both directions is two things in the same place.
      if (ox > 6 && oy > 6) {
        say("overlap", a.el, `overlaps ${b.el.id ? "#" + b.el.id : b.el.tagName.toLowerCase()}`
          + ` by ${Math.round(ox)}x${Math.round(oy)}px`);
      }
    }
  }

  /* 8b. a screen of measurements should open on a measurement.

     This is the fault that nine screen sizes of geometry could not see,
     because everything it measures was correctly aligned: on a phone the
     filter rail took the top two hundred pixels and the explainer took
     everything below it, so the first card sat nine hundred pixels down a
     seven hundred pixel window. Perfectly aligned, and nothing to read. */
  if (window.innerWidth <= 780) {
    const card = view.querySelector(".mcard,.excard,.calc,.src,.cpaper,.mdset");
    if (card) {
      const top = box(card).top;
      if (top > window.innerHeight) {
        say("nothing-to-read", card,
          `the first card is ${Math.round(top)}px down a ${window.innerHeight}px window`);
      }
    }
  }

  /* 9. gaps between sibling cards should be even */
  for (const sel of [".excards", ".mcards", ".srcs", ".calcs"]) {
    for (const group of view.querySelectorAll(sel)) {
      const kids = [...group.children].filter(vis).map(box);
      if (kids.length < 3) continue;
      const col = kids.filter((r, i) => i === 0 || Math.abs(r.left - kids[0].left) < 2);
      if (col.length < 3) continue;
      const gaps = [];
      for (let i = 1; i < col.length; i++) gaps.push(col[i].top - col[i - 1].bottom);
      /* A grid with fractional track sizes rounds one row a pixel or two
         differently from the next, which is the browser and not the design.
         A real inconsistency is a step of the scale, and the smallest step
         is four. */
      const spread = Math.max(...gaps) - Math.min(...gaps);
      if (spread > 3.5) say("uneven-gaps", group, `gaps from ${Math.min(...gaps).toFixed(0)} to ${Math.max(...gaps).toFixed(0)}px`);
    }
  }

  return out;
};

(async () => {
  const browser = await chromium.launch();
  const all = [];
  let checked = 0;

  for (const screen of SCREENS) {
    const ctx = await browser.newContext({
      viewport: { width: screen.w, height: screen.h },
      deviceScaleFactor: 2, isMobile: screen.mobile, hasTouch: screen.mobile,
    });
    const page = await ctx.newPage();
    await page.goto(URL, { waitUntil: "networkidle" });
    await page.waitForFunction(
      () => window.DATA && window.DATA.rows && window.DATA.rows.length > 0,
      null, { timeout: 90000 });
    await page.waitForTimeout(1200);

    for (const v of VIEWS) {
      await page.evaluate((x) => show(x), v);
      /* Measure a settled page. Cards arrive on a stagger, and an element
         caught halfway through its entrance is a few pixels above where it
         will end up - which reads as a row whose centres do not line up,
         intermittently, for no reason anybody could find. Wait for every
         animation that ends to have ended; the ones that never end (the
         sheet behind the page, a pulsing dot) are left out of the count. */
      await page.waitForFunction(() => {
        const live = document.getAnimations().filter((a) => {
          if (a.playState !== "running") return false;
          const t = a.effect && a.effect.getTiming ? a.effect.getTiming() : {};
          return t.iterations !== Infinity;
        });
        return live.length === 0;
      }, null, { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(250);
      const found = await page.evaluate(AUDIT);
      checked += 1;
      for (const f of found) all.push({ screen: screen.name, view: v, ...f });
    }
    await ctx.close();
  }

  const byKind = new Map();
  for (const f of all) {
    if (!byKind.has(f.kind)) byKind.set(f.kind, []);
    byKind.get(f.kind).push(f);
  }

  console.log(`Layout audit: ${SCREENS.length} screen sizes x ${VIEWS.length} sections`
    + ` = ${checked} measured\n`);
  if (!all.length) {
    console.log("  nothing out of place\n");
  } else {
    for (const [kind, list] of [...byKind].sort((a, b) => b[1].length - a[1].length)) {
      console.log(`  ${kind.padEnd(14)} ${String(list.length).padStart(4)}`);
      const show_ = VERBOSE ? list : list.slice(0, 4);
      for (const f of show_) {
        console.log(`      ${f.screen.padEnd(12)} ${f.view.padEnd(11)} ${f.where.padEnd(26)} ${f.detail}`);
      }
      if (!VERBOSE && list.length > 4) console.log(`      ... and ${list.length - 4} more`);
    }
    console.log(`\n  ${all.length} finding(s) in total`);
  }

  await browser.close();
  process.exit(BUDGET && all.length ? 1 : 0);
})();
