/* Graphene Research Agent
   Runs entirely on its own data. No model, no network call at question time:
   the same question always produces the same answer, and every number it shows
   was read out of a sentence in a paper. */

let DATA = { rows: [], properties: [], property_families: [], passages: [],
             concepts: [], compounds: [], calculators: [], facets: {}, stats: {} };
let API = false;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (v, d = 0) => (v === null || v === undefined || v === "")
  ? null : Number(v).toLocaleString("en-GB", { maximumFractionDigits: d });
const NR = '<span class="nr">not reported</span>';

/* A property can run from 0.004 to 5,300 in the same column. Rounding the
   whole column to the median's precision printed the minimum as "0", which
   reads as "none" rather than "very small", so each figure keeps three
   significant digits of its own. */
const SUP = { "-": "\u207b", 0: "\u2070", 1: "\u00b9", 2: "\u00b2",
              3: "\u00b3", 4: "\u2074", 5: "\u2075", 6: "\u2076",
              7: "\u2077", 8: "\u2078", 9: "\u2079" };

/* Outside this window a decimal stops being readable in both directions at
   once. The cap of six places above rounded 1e-7 to "0.000000", which
   toLocaleString then printed as "0" - the very thing the note above says
   this function exists to prevent, and a detection limit of zero is not a
   result. At the other end a detectivity came out as
   "100,000,000,000,000,000 Jones", eighteen digits in the middle of a
   sentence. Jones is a unit nobody writes without an exponent, and neither
   is a picosecond response in seconds, so for those an exponent is not a
   fallback - it is the way the quantity is written.

   `spoken` because this same string is read out loud. A superscript is what
   a reader expects and what a speech engine garbles, so the listener gets
   the words instead. */
const sci = (n, mag, figs, spoken) => {
  const mant = Number((n / Math.pow(10, mag)).toPrecision(figs));
  const power = spoken
    ? "ten to the power " + (mag < 0 ? "minus " + Math.abs(mag) : mag)
    : "10" + String(mag).split("").map((c) => SUP[c]).join("");
  if (mant === 1) return power;
  return mant + (spoken ? " times " : " \u00d7 ") + power;
};

const sig = (v, figs = 3, spoken = false) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  if (n === 0) return "0";
  const mag = Math.floor(Math.log10(Math.abs(n)));
  if (mag >= 6 || mag <= -5) return sci(n, mag, figs, spoken);
  const places = Math.max(0, Math.min(6, figs - 1 - mag));
  return n.toLocaleString("en-GB", { maximumFractionDigits: places,
                                     minimumFractionDigits: 0 });
};

/* Give each child an index the stylesheet turns into a delay, so a list
   arrives in sequence rather than all at once. */
function stagger(root, selector, cap = 24) {
  if (!root) return;
  root.querySelectorAll(selector).forEach((el, i) => {
    el.style.setProperty("--i", Math.min(i, cap));
  });
}

/* Count a figure up to its value. The element keeps its unit markup; only the
   leading number is animated, and it lands exactly on the real value. */
function countUp(el, value, decimals) {
  if (!el || !Number.isFinite(value)) return;
  const reduce = window.matchMedia
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const render = (v) => { el.textContent = v.toLocaleString("en-GB",
    { minimumFractionDigits: decimals, maximumFractionDigits: decimals }); };
  if (reduce || Math.abs(value) < 0.01) { render(value); return; }
  const DUR = 780, t0 = performance.now();
  const tick = (now) => {
    const p = Math.min(1, (now - t0) / DUR);
    const eased = 1 - Math.pow(1 - p, 4);
    render(value * eased);
    if (p < 1) requestAnimationFrame(tick); else render(value);
  };
  requestAnimationFrame(tick);
}

/* ── vocabulary ─────────────────────────────────────────── */
const V = {
  partner: [["Si", /\bsilicon\b|\bsi\b|\bsiox\b/], ["S", /\bsulfur\b|\bsulphur\b|\bli-?s\b/],
    ["SnO2", /\bsno2?\b|tin\s+oxide/], ["Sn", /\btin\b/], ["Fe2O3", /\bfe2o3\b|hematite/],
    ["Fe3O4", /\bfe3o4\b|magnetite/], ["Co3O4", /\bco3o4\b/],
    ["MoS2", /\bmos2?\b|molybdenum\s+disulfide/], ["MnO2", /\bmno2?\b/], ["TiO2", /\btio2?\b/],
    ["LFP", /\blfp\b|lifepo4|iron\s+phosphate/], ["NMC", /\bnmc\b|\bncm\b/],
    ["LTO", /\blto\b|titanate/], ["V2O5", /\bv2o5\b/], ["Nb2O5", /\bnb2o5\b/],
    ["Li2S", /\bli2s\b/], ["Se", /\bselenium\b/], ["Sb", /\bantimony\b/], ["Bi", /\bbismuth\b/],
    ["Ge", /\bgermanium\b/], ["P", /black\s+phosphor|red\s+phosphor|phosphorene/],
    ["NiO", /\bnio\b/], ["CuO", /\bcuo\b/], ["ZnO", /\bzno\b/],
    ["CNT", /carbon\s+nanotube|\bcnts?\b/], ["hard carbon", /hard\s+carbon/]],
  graphene_form: [["rGO", /reduced\s+graphene\s+oxide|\brgo\b/],
    ["graphene oxide", /graphene\s+oxide|\bgo\b/],
    ["N-doped graphene", /(?:nitrogen|n)[\s-]*doped\s+graphene/],
    ["graphene aerogel", /aerogel|hydrogel/],
    ["3D graphene", /3\s*-?\s*d\s+graphene|three[\s-]*dimensional\s+graphene/],
    ["graphene foam", /graphene\s+foam/], ["holey graphene", /holey|porous\s+graphene/],
    ["graphene quantum dots", /quantum\s+dot/], ["CVD graphene", /\bcvd\b/],
    ["few-layer graphene", /few[\s-]*layer/],
    ["graphene nanosheets", /nanosheet|nanoplatelet/], ["graphene", /\bgraphene\b|\bgraphitic\b/]],
  battery_type: [["lithium-sulfur", /lithium[\s-]*sul[fp]hur|lithium[\s-]*sulfur|\bli[\s-]*s\b/],
    ["lithium-selenium", /lithium[\s-]*selenium/],
    ["lithium-air", /lithium[\s-]*(?:air|oxygen)|li[\s-]*o2/],
    ["lithium metal", /lithium\s+metal|dendrite/], ["solid-state", /solid[\s-]*state/],
    ["sodium-ion", /sodium[\s-]*ion|\bna[\s-]*ion\b|\bsibs?\b/],
    ["potassium-ion", /potassium[\s-]*ion|\bk[\s-]*ion\b/],
    ["zinc-ion", /zinc[\s-]*ion|\bzn[\s-]*ion\b/], ["magnesium-ion", /magnesium[\s-]*ion/],
    ["aluminium-ion", /alumini?um[\s-]*ion/],
    ["lithium-ion", /lithium[\s-]*ion|\bli[\s-]*ion\b|\blibs?\b/]],
  electrode_role: [["anode", /\banode/], ["cathode", /\bcathode/],
    ["separator", /separator|interlayer/], ["current collector", /current\s+collector/],
    ["electrolyte", /electrolyte\s+additive|solid\s+electrolyte/]],
};

const METRICS = [
  ["specific_capacity_mah_g", "mAh/g", "specific capacity", /capacit|mah|\bmah\/g\b/],
  // decay and loss were missing, so "capacity decay" matched nothing but the
  // broad capacity pattern and was answered in mAh/g.
  ["capacity_retention_pct", "%", "capacity retention",
    /retention|retain|stabilit|fade|decay|\bloss|degrad/],
  ["cycle_count", "cycles", "cycle life", /cycl|\blife\b|durab|longev/],
  ["current_density_ma_g", "mA/g", "current density", /current\s+density|\ba\/g\b|\bma\/g\b/],
  ["c_rate", "C", "C-rate", /c-?rate|rate\s+capab|\bfast\s+charg/],
  ["first_cycle_ce_pct", "%", "first-cycle coulombic efficiency", /coulombic|\bice\b|efficien/],
  ["areal_loading_mg_cm2", "mg/cm2", "areal loading", /loading|areal/],
];

/* Words that belong to one quantity and must not be read as another.
 *
   Three faults of one shape. "Capacity retention" is a percentage, and
   specific capacity's pattern is the single word "capacit", so it matched
   the word inside the phrase and won: "capacity retention by year for
   silicon anodes" came back as a chart of mAh/g, a different quantity in a
   different unit from the one asked about, with no sign the question had
   been misread. "First cycle coulombic efficiency" names the cycle it is
   measured on, and cycle life's pattern is "cycl", so a question about
   efficiency was answered with a cycle count - the same fault from the
   other direction. And "after 500 cycles" is a condition on a question, not
   the question: "capacity after 500 cycles" asks for capacity.

   Each entry says: if `owner` matched too, strip `phrase` and make `loser`
   prove itself on what is left. An owner of "*" means any other quantity
   will do, which is what a condition needs. Nothing is stripped unless two
   quantities matched in the first place, so "capacity at high current
   density" and "how many cycles" are left alone - there the words stand by
   themselves and the question is about what it says. The gap in the first
   pattern cannot itself hold a capacity word, or "specific capacity and
   capacity retention" is swallowed whole and loses the quantity it named
   first. */
const METRIC_CLAIMS = [
  { owner: "capacity_retention_pct", loser: "specific_capacity_mah_g",
    phrase: /\bcapacit(?:y|ance|ies)?\s+(?:(?!capacit)\w+\s+){0,2}(?:retention|retain\w*|fade|fading|loss\w*|decay\w*|degrad\w*)\b|\b(?:retention|fade|decay|degradation)\s+of\s+capacit\w*/g },
  { owner: "first_cycle_ce_pct", loser: "cycle_count",
    phrase: /\b(?:first|1st|initial)[\s-]*cycle\b/g },
  { owner: "*", loser: "cycle_count",
    phrase: /\b(?:after|over|within|for|beyond|past|up\s+to)\s+\d[\d,]*\s*(?:charge[-\s]?discharge\s+)?cycles?\b/g },
];

const OUT_OF_REMIT = [
  [/\bshould\s+(?:i|we|you)\b/, "asks for advice"],
  [/\b(?:invest|investment|investor|stock|shares|share\s+price|ticker|valuation)\b(?!igat)/, "asks about investment"],
  [/\b(?:company|companies|startup|supplier|vendor|manufacturer)\b/, "asks about companies, not measurements"],
  [/\b(?:forecast|predict|projection)\w*\b/, "asks for a prediction"],
  [/\bwill\b[^?]*\b20[2-9]\d\b/, "asks for a prediction"],
  [/\brecommend\w*\b/, "asks for a recommendation"],
  [/\b(?:buy|purchase|cheapest|price)\b/, "asks about commerce"],
  // Not a search that came up empty - a different job entirely. Naming it as
  // such keeps it from being handed to the agent as if it were a near miss.
  [/\b(?:write|compose|draft)\s+(?:me\s+)?(?:a|an|some)\s+(?:poem|song|story|joke|essay|rap|haiku|limerick|script)\b/,
   "asks for creative writing, not evidence"],
  [/\b(?:poem|haiku|limerick|sonnet)\b/, "asks for creative writing, not evidence"],
];

// Share of passages a term must appear in before the library claims coverage.
const COVERAGE_FLOOR = 0.008;
// How much of the question an entry's title must account for before the
// knowledge base answers rather than the papers. 560 is roughly 60 % coverage.
const CONCEPT_FLOOR = 560;
/* Enough of the question for an entry to be worth showing as the nearest
   thing held, well above the 35 to 60 a single shared word earns and well
   below the 300 and up a question actually about the entry earns. */
const NEAREST_FLOOR = 150;

/* Researchers and papers often use different words for the same thing. A
   paper writes "rate capability" or "at 1 C" where the question says
   "C-rate"; it writes "solid electrolyte interphase" where the question says
   "SEI". Expanding a term to its field variants finds the passage that was
   always there. Nothing is invented: the quote is still the paper's own. */
const SYNONYM = {
  "c-rate": ["c rate", "rate capability", "rate performance"],
  "crate": ["c rate", "rate capability"],
  "sei": ["solid electrolyte interphase", "solid-electrolyte interphase"],
  "interphase": ["interphase", "sei"],
  "ice": ["initial coulombic efficiency", "first-cycle coulombic efficiency"],
  "rgo": ["reduced graphene oxide"],
  "go": ["graphene oxide"],
  "lib": ["lithium-ion battery", "lithium ion battery"],
  "sib": ["sodium-ion battery", "sodium ion battery"],
  "cnt": ["carbon nanotube"],
  "cvd": ["chemical vapour deposition", "chemical vapor deposition"],
  "xrd": ["x-ray diffraction"],
  "xps": ["x-ray photoelectron"],
  "sem": ["scanning electron"],
  "tem": ["transmission electron"],
  "eis": ["impedance spectroscopy"],
  "cv": ["cyclic voltammetry"],
  "bet": ["specific surface area", "brunauer"],
  "cyclability": ["cycle life", "cycling stability"],
  "lifetime": ["cycle life"],
  "conductivity": ["conductivity", "conductive"],
};
const variants = (t) => [t].concat(SYNONYM[t] || []);
const anyIn = (low, t) => variants(t).some((v) => low.includes(v));

const GENERIC = new Set(("point high low good better performance material materials study "
  + "result results value values work paper show shows shown using used use new novel effect "
  + "effects based via well also more most than between during after before when where while "
  + "stop stops help helps make makes give gives many much long does reach reaches get gets "
  + "what which how the and for are with from about their there that this can tell me you "
  + "please does do is was were been have has had").split(" "));

/* One word, however the question happened to spell it.
 *
   The first version stripped "es" from anything that ended in it, so
   "anodes" became "anod" while "anode" stayed "anode" - two spellings of
   one word that no longer matched each other. Everything downstream counts
   words: the reference entry titled "Anode" was unreachable from "what are
   anodes", which came back as quoted passages, and "what are sensors" and
   "what are transistors" were refused outright while their singulars were
   answered. Asking in the plural lost the answer.

   So "es" is only a plural ending after a sibilant - boxes, dishes, glasses
   - and everywhere else the plural is a bare "s": anodes to anode, cycles
   to cycle, membranes to membrane. Words that end in "s" without being
   plural are left alone (stress, modulus, analysis), and nothing is stemmed
   below three letters. */
const stem = (t) => {
  const l = t.toLowerCase();
  const keep = (n) => l.length - n >= 3;
  if (l.endsWith("ies") && keep(3)) return l.slice(0, -3) + "y";
  if (l.endsWith("sses") && keep(2)) return l.slice(0, -2);
  if (/(?:ch|sh|[sxz])es$/.test(l) && keep(2)) return l.slice(0, -2);
  if (l.endsWith("s") && !/(?:ss|us|is)$/.test(l) && keep(1)) return l.slice(0, -1);
  return l;
};
const terms = (q) => {
  const seen = new Set(), out = [];
  /* Normalised here as well as where the question is read, because this is
     what scores a question against the library's own vocabulary, and a word
     the vocabulary does not recognise sends the whole question down another
     branch: "sulphur doped graphene" was answered with the entry for
     graphene while "sulfur doped graphene" got the papers that discuss it.
     Every decision that counts words now counts the same words. */
  (spellings(q.toLowerCase()).match(/[a-z0-9][a-z0-9\-\/]+/g) || []).forEach((t) => {
    if (GENERIC.has(t) || t.length <= 2) return;
    const r = stem(t);
    if (GENERIC.has(r) || seen.has(r)) return;
    seen.add(r); out.push(r);
  });
  return out;
};
const match1 = (list, text) => { for (const [l, re] of list) if (re.test(text)) return l; return null; };

/* ── statistics ─────────────────────────────────────────── */
function spread(a) {
  const s = a.slice().sort((x, y) => x - y);
  const q = (p) => { const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (i - lo); };
  return { n: s.length, min: s[0], max: s[s.length - 1], median: q(.5),
    p25: q(.25), p75: q(.75), values: s };
}

function pick(f) {
  const t = (s) => String(s || "").toLowerCase();
  return DATA.rows.filter((r) => {
    if (r.confidence === "unverified") return false;
    if (f.partner && !t(r.material_system).includes(t(f.partner))) return false;
    if (f.graphene_form && !f.partner && t(r.graphene_form) !== t(f.graphene_form)) return false;
    if (f.battery_type && t(r.battery_type) !== t(f.battery_type)) return false;
    if (f.electrode_role && t(r.electrode_role) !== t(f.electrode_role)) return false;
    return true;
  });
}

/* ── reference entries ──────────────────────────────────── */
const DEFINITIONAL = [
  /\bwhat\s+(?:is|are|was|were)\b/, /\bwhat'?s\b/, /^\s*define\b/i,
  /\bexplain\b/, /\bmeaning\s+of\b/, /\btell\s+me\s+about\b/,
  /\bwhat\s+does\b.*\bmean\b/, /\bhow\s+does\b.*\bwork\b/,
  /\bintroduction\s+to\b/, /\boverview\s+of\b/, /\bdifference\s+between\b/,
];
const isDefinitional = (q) => DEFINITIONAL.some((re) => re.test(q.toLowerCase()));

const STRIP = /^(?:what|whats|what's|who|define|explain|tell me about|the|a|an|is|are|does|do|meaning of|overview of|introduction to)\s+/i;

/* What a researcher actually types, or says.

   Nobody asks "what is chemical vapour deposition"; they ask what CVD is.
   The entries are stored under their full names, so the abbreviation
   matched nothing and the library said it had never heard of it - which
   is wrong, and is the worst possible thing for it to be wrong about,
   because an abbreviation is what somebody uses when they already know
   the field well enough to be testing you.

   Expanded before matching rather than stored as aliases, so one list
   covers typed questions, spoken ones, and anything added later. */
const SHORT_FOR = [
  /* "GO" on its own is left alone: it is graphene oxide to a chemist and
     a verb to everybody else, and "where did the capacity go" is not a
     question about an oxide. */
  [/\brgo\b/g, "reduced graphene oxide"],
  [/\bcvd\b/g, "chemical vapor deposition"],
  [/\bpvd\b/g, "physical vapor deposition"],
  [/\bcnts?\b/g, "carbon nanotube"],
  [/\bswcnts?\b/g, "single walled carbon nanotube"],
  [/\bmwcnts?\b/g, "multi walled carbon nanotube"],
  [/\bgnps?\b/g, "graphene nanoplatelet"],
  [/\bflg\b/g, "few layer graphene"],
  [/\btblg\b/g, "twisted bilayer graphene"],
  [/\bh-?bn\b/g, "hexagonal boron nitride"],
  [/\btmds?\b/g, "transition metal dichalcogenide"],
  [/\bqds?\b/g, "quantum dot"],
  [/\bsei\b/g, "solid electrolyte interphase"],
  [/\bxrd\b/g, "x-ray diffraction"],
  [/\bxps\b/g, "x-ray photoelectron spectroscopy"],
  [/\bsem\b/g, "scanning electron microscopy"],
  [/\btem\b/g, "transmission electron microscopy"],
  [/\bafm\b/g, "atomic force microscopy"],
  [/\bftir\b/g, "infrared spectroscopy"],
  [/\bdft\b/g, "density functional theory"],
  [/\bli-?ion\b/g, "lithium ion"],
  [/\bna-?ion\b/g, "sodium ion"],
  [/\bedlc\b/g, "electric double layer capacitor"],
  [/\bpdms\b/g, "polydimethylsiloxane"],
  [/\bpani\b/g, "polyaniline"],
];

/* British spellings, mapped towards the ones the entries use.
 *
   The reference entries come from an encyclopaedia written in American
   English, so "what is chemical vapour deposition" matched nothing and was
   refused, while "chemical vapor deposition" was answered from an entry
   that had been there all along - and so was "what is CVD", because the
   abbreviation above expands to the American spelling. A question refused
   over a letter reads as a library that does not hold the subject.

   The same fault as the apostrophe in "Young's modulus", and the fix is
   the same shape: normalise before matching rather than hold a second
   spelling of every title. One direction only, towards the entries, and
   only the words that actually turn up in this field. */
const SPELLINGS = [
  [/vapour/g, "vapor"], [/sulphur/g, "sulfur"], [/sulphate/g, "sulfate"],
  [/sulphide/g, "sulfide"], [/aluminium/g, "aluminum"], [/caesium/g, "cesium"],
  [/fibre/g, "fiber"], [/centre/g, "center"], [/metres/g, "meters"],
  [/metre/g, "meter"], [/litres/g, "liters"], [/litre/g, "liter"],
  [/colour/g, "color"], [/behaviour/g, "behavior"], [/favour/g, "favor"],
  [/ionisation/g, "ionization"], [/ionise/g, "ionize"],
  [/polarisation/g, "polarization"], [/oxidis/g, "oxidiz"],
  [/crystallis/g, "crystalliz"], [/stabilis/g, "stabiliz"],
  [/catalys(?=e|ed|ing)/g, "catalyz"], [/analys(?=e|ed|ing)/g, "analyz"],
  [/modelling/g, "modeling"], [/defence/g, "defense"],
];

/* The letter-level normalisation on its own, because it has to happen
   earlier than the rest.
 *
   Applied only inside the concept search, it half-fixed the fault and made
   a new one: "sulphur doped graphene" reached the entry for graphene while
   "sulfur doped graphene" was answered with the passages that discuss it -
   the same question, two kinds of answer, and the British spelling got the
   wrong one. The routing that chooses between them reads the question
   itself, not the concept search's copy of it, so it has to see the same
   letters. Normalised once, where the question is first read, and every
   decision after that is made on one spelling. */
function spellings(text) {
  let t = String(text || "");
  for (const [re, to] of SPELLINGS) t = t.replace(re, to);
  return t;
}

function spellOut(text) {
  let t = spellings(text);
  for (const [re, full] of SHORT_FOR) t = t.replace(re, full);
  return t;
}

/* What the encyclopaedia filed under another name.
 *
   "Graphene oxide" is seeded and fetched, and what comes back is titled
   "Graphite oxide" - the article it redirects to. The entry is here, filed
   correctly under graphene and carbon materials, and nobody asking for
   graphene oxide could reach it: "what is graphene oxide" was answered with
   the entry for graphene, which is a different material, and "what is
   reduced graphene oxide" with passages and no definition at all. Answering
   about the wrong material is worse than saying nothing.

   Applied only where a question is matched against the entries, never where
   it is routed, so "water permeance of graphene oxide membranes" is still a
   question about measurements of those membranes. The card names the entry
   it used and links to the article, so a reader sees which one answered. */
const SAME_ENTRY = [
  [/\breduced graphene oxide\b/g, "graphite oxide"],
  [/\bgraphene oxide\b/g, "graphite oxide"],
];

function conceptQuery(q) {
  let t = String(q).toLowerCase().replace(/[?.!]+\s*$/, "").trim();
  for (let i = 0; i < 4; i++) t = t.replace(STRIP, "").trim();
  t = spellOut(t);
  /* Only where the question is essentially the name itself.
   *
     An alias rewrites what a question is about, which is safe for "what is
     graphene oxide" and was not safe at all for "how did Zr/rGO run 7
     perform": that one became a question about graphite oxide, matched the
     entry strongly, and so the library no longer came up short - which is
     what hands a question over to the researcher's own data. Somebody
     asking how their own run went got an encyclopaedia entry instead of
     their run. Four words is the whole of a name and none of a sentence. */
  if (t.split(/\s+/).filter(Boolean).length <= 4)
    for (const [re, to] of SAME_ENTRY) t = t.replace(re, to);
  return t;
}

/* Whole-word containment. Plain substring matching made "melting point of
   tungsten" look like a question about tin, because "tin" sits inside
   "melting". */
const wordRe = new Map();
function hasWord(haystack, needle) {
  if (!needle) return false;
  let re = wordRe.get(needle);
  if (!re) {
    re = new RegExp(`(?:^|[^a-z0-9])${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:[^a-z0-9]|$)`, "i");
    wordRe.set(needle, re);
  }
  return re.test(haystack);
}

/* A reader's word for a field is hardly ever a title in here.
 *
 * "What is material engineering" was answered with quoted papers about
 * steric hindrance: the entry is filed as Materials science, no title
 * contains the phrase, and nothing scored. "Advanced materials",
 * "industrial applications" and "commercial applications" are not titles
 * at all and never will be. So each phrase a reader is likely to use for a
 * field names the entry that heads that field, and the pair is consulted
 * only when the titles themselves accounted for nothing - a real title
 * match still wins, because this scores barely over the floor.
 *
 * Longest phrase first: "mass production" must not be answered as
 * "production", and "optical sensors" must not be answered as "sensors". */
const DOMAIN_ENTRY = {
  "material engineering": "Materials science",
  "materials engineering": "Materials science",
  "advanced materials": "Materials science",
  "materials science": "Materials science",
  "metallurgy": "Materials science",
  "industrial applications": "Industrial processes",
  "industrial application": "Industrial processes",
  "industrial use": "Industrial processes",
  "industry": "Industrial processes",
  "mass production": "Mass production",
  "mass produced": "Mass production",
  "mass manufacture": "Mass production",
  "manufacturing": "Manufacturing",
  "commercial applications": "Commercialization",
  "commercial application": "Commercialization",
  "commercialisation": "Commercialization",
  "commercialization": "Commercialization",
  "commercial use": "Commercialization",
  "flexible displays": "Flexible display",
  "flexible display": "Flexible display",
  "rollable display": "Flexible display",
  "foldable screen": "Flexible display",
  "flexible electronics": "Flexible electronics",
  "displays": "Display device",
  "screens": "Display device",
  "advanced electronics": "Electronics",
  "electronics": "Electronics",
  "optical sensors": "Photodetector",
  "optical sensor": "Photodetector",
  "photonics": "Photonics",
  "optoelectronics": "Photonics",
  "energy storage": "Energy storage",
  "energy": "Energy storage",
  "renewable energy": "Renewable energy",
  "energy applications": "Energy storage",
  "nanotechnology": "Nanotechnology",
  "nanotech": "Nanotechnology",
  "nanomaterials": "Nanomaterials",
  "semiconductors": "Semiconductor",
  "semiconductor": "Semiconductor",
  "sensors": "Sensor",
  "sensing": "Sensor",
  "batteries": "Electric battery",
  "composites": "Composite material",
  "membranes": "Membrane technology",
  "technology transfer": "Technology transfer",
};
const DOMAIN_PHRASES = Object.keys(DOMAIN_ENTRY).sort((a, b) => b.length - a.length);
/* A field's own name is not an entry title. Nothing in here is titled
 * "Measuring and characterisation", so "tell me about measuring" found
 * nothing and was turned away while forty entries on the subject sat in
 * that field. These words name the field instead, and the field answers
 * with what it holds. The fields not listed here - electronics, displays,
 * semiconductors, photonics, energy, batteries, materials - are reached by
 * DOMAIN_ENTRY above, which has an entry of its own for each of them. */
const DOMAIN_FIELD = {
  "biomedical": "Biomedical and safety",
  "biomedicine": "Biomedical and safety",
  "biology": "Biomedical and safety",
  "biological": "Biomedical and safety",
  "biocompatibility": "Biomedical and safety",
  "medical": "Biomedical and safety",
  "medicine": "Biomedical and safety",
  "healthcare": "Biomedical and safety",
  "toxicity": "Biomedical and safety",
  "toxicology": "Biomedical and safety",
  "measuring": "Measuring and characterisation",
  "measurement": "Measuring and characterisation",
  "measurements": "Measuring and characterisation",
  "characterisation": "Measuring and characterisation",
  "characterization": "Measuring and characterisation",
  "metrology": "Measuring and characterisation",
  "microscopy": "Measuring and characterisation",
  "spectroscopy": "Measuring and characterisation",
  "making": "Making and processing",
  "processing": "Making and processing",
  "synthesis": "Making and processing",
  "fabrication": "Making and processing",
  "mechanics": "Mechanics and structure",
  "mechanical": "Mechanics and structure",
  "structural": "Mechanics and structure",
  "quantum": "Quantum and magnetism",
  "magnetism": "Quantum and magnetism",
  "magnetic": "Quantum and magnetism",
  "physics": "Properties and physics",
  "degradation": "Degradation and safety",
  "corrosion": "Degradation and safety",
  "electrode": "Electrode materials",
  "electrodes": "Electrode materials",
  "anode": "Electrode materials",
  "cathode": "Electrode materials",
  "electrolyte": "Electrolytes and interfaces",
  "electrolytes": "Electrolytes and interfaces",
  "battery chemistry": "Battery chemistries",
  "battery chemistries": "Battery chemistries",
  "energy conversion": "Energy conversion",
  "fuel cell": "Energy conversion",
  "fuel cells": "Energy conversion",
  "photovoltaic": "Energy conversion",
  "photovoltaics": "Energy conversion",
  "carbon materials": "Graphene and carbon materials",
  "coating": "Composites and coatings",
  "coatings": "Composites and coatings",
  "separation": "Membranes and separation",
  "filtration": "Membranes and separation",
  "desalination": "Membranes and separation",
  "standards": "Industry, production and standards",
  "detection": "Sensing and detection",
  "scale up": "Manufacturing and scale",
  "scaling up": "Manufacturing and scale",
  "research practice": "Commercialisation and research practice",
  "nanoscale": "Nanotechnology and nanoscale",
};
/* Every word of every stored field's own name, pointing at that field.
   Written from the data rather than by hand, so a field added later is
   reachable by its own name the day it appears: "anything on interfaces"
   and "anything on devices" were dead ends while Electrolytes and
   interfaces and Electronics and devices sat in the library. Where a word
   belongs to two fields - safety, energy, battery, materials - the larger
   shelf wins, because the reader asked broadly. */
function fieldWordIndex() {
  const size = new Map();
  for (const c of DATA.concepts || [])
    if (c.category) size.set(c.category, (size.get(c.category) || 0) + 1);
  const idx = {};
  for (const cat of size.keys()) {
    for (const w of cat.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/)) {
      /* Not GENERIC. "Materials" sits in there, because one shared word
         with a paper about materials means nothing - but it is half the
         name of the largest field in the library, and "anything on
         materials" was the one field name still turned away. A field's
         own name is held to a different standard than a scoring word. */
      if (w.length < 4 || w === "with" || w === "that") continue;
      if (!idx[w] || size.get(cat) > size.get(idx[w])) idx[w] = cat;
    }
  }
  return idx;
}
let FIELD_WORD = null;

/* The hand-written phrases first - they are the more specific - then any
   word a field's own name carries. */
function fieldFor(phrase) {
  if (DOMAIN_FIELD[phrase]) return DOMAIN_FIELD[phrase];
  if (!FIELD_WORD) FIELD_WORD = fieldWordIndex();
  return FIELD_WORD[phrase] || null;
}
function fieldPhrases() {
  if (!FIELD_WORD) FIELD_WORD = fieldWordIndex();
  return [...new Set([...Object.keys(DOMAIN_FIELD), ...Object.keys(FIELD_WORD)])]
    .sort((a, b) => b.length - a.length);
}

/* Words that only shape a question about coverage, and say nothing about
   its subject. What is left after the field's own name and these is the
   question's real subject - and if anything is left, the question is about
   that, not about the field. "What is separation anxiety" must not be
   answered with the membranes shelf; "what is covered under separation"
   must. */
const FIELD_SHAPE = new Set(["cover", "covered", "coverage", "know", "known",
  "knowledge", "have", "hold", "holds", "held", "got", "data", "info",
  "information", "entry", "entries", "anything", "everything", "something",
  "stuff", "topic", "topics", "field", "fields", "area", "areas", "domain",
  "domains", "subject", "subjects", "overview", "summary", "summarise",
  "summarize", "more", "else", "library", "app", "tool", "agent", "show",
  "list", "tell", "explain", "describe", "give", "about", "regarding",
  "related", "matter", "matters", "important", "work", "works", "mean",
  "means", "simply", "simple", "basics", "basic", "intro", "introduction",
  "why", "how", "what", "when", "where", "who", "which", "under", "within",
  "inside", "around", "there", "here", "any", "all", "some", "many", "much",
  "kind", "kinds", "type", "types", "sort", "example", "examples", "thing",
  "things", "briefly", "short", "quick", "please", "exactly", "actually",
  "general", "generally", "broadly", "future", "point", "use", "used",
  "uses", "useful", "good", "bad", "new", "old", "today", "now"]);

/* The entries a named field holds, broadest first, or null when the
   question names no field or names a subject of its own. Only ever a last
   resort: a question that names a single entry is answered by that entry,
   not by its whole field. */
function domainField(q) {
  for (const phrase of fieldPhrases()) {
    if (!hasWord(q, phrase)) continue;
    /* The field's name has to be what the question is about. A question
       with a subject of its own - a swimming pool's standards, a golf
       swing's physics - is not a question about this library's field, and
       handing it that field's shelf is worse than saying no. */
    const rest = terms(String(q).toLowerCase().split(phrase).join(" "))
      .filter((w) => !FIELD_SHAPE.has(w) && !fieldFor(w) && !DOMAIN_ENTRY[w]);
    if (rest.length) continue;
    const cat = fieldFor(phrase);
    /* Broadest first. A reader who asked about a whole field wants
       "Microscopy" ahead of "Scanning tunneling microscope", and the data
       carries no importance ranking, so the shape of the title stands in
       for one: fewer words, then shorter, then alphabetical so the order
       is the same on every load. */
    const held = (DATA.concepts || []).filter((c) => c.category === cat).sort((x, y) => {
      const wx = x.title.split(/[\s\-]+/).length, wy = y.title.split(/[\s\-]+/).length;
      return wx - wy || x.title.length - y.title.length || x.title.localeCompare(y.title);
    });
    if (held.length) return { category: cat, entries: held.slice(0, 4) };
  }
  return null;
}


function domainEntry(q) {
  for (const phrase of DOMAIN_PHRASES) {
    if (hasWord(q, phrase)) {
      return (DATA.concepts || []).find((c) => c.title === DOMAIN_ENTRY[phrase]) || null;
    }
  }
  return null;
}

function findConcepts(question, limit = 5) {
  if (!DATA || !DATA.concepts || !DATA.concepts.length) return [];
  const q = conceptQuery(question);
  const qt = terms(q);
  if (!q) return [];
  /* The same words, counted the same way, so the entry titled "Anode" is
     reached by "what are anodes" and not only by "what is an anode". The
     plural asked for the identical thing and was scored as a near miss,
     which left it under the floor and sent the question to quoted passages
     - or, for "what are sensors" and "what are transistors", to a refusal
     while their singulars were answered outright. */
  const qs = qt.join(" ");
  const scored = [];
  for (const c of DATA.concepts) {
    // Normalised the same way as the question, so an entry titled either
    // way is reachable from a question spelled either way.
    const title = spellOut(c.title.toLowerCase());
    const tt = terms(title);
    let score = 0;
    // Containment alone is far too loose: "what capacity do silicon graphene
    // anodes reach" contains "silicon", but it is not asking what silicon is.
    // Score by how much of the question the entry's title actually accounts for.
    if (title === q || (qs && tt.join(" ") === qs)) score = 1000;
    else if (hasWord(q, title))
      score = 200 + Math.round((title.length / Math.max(q.length, 1)) * 650);
    else if (hasWord(title, q))
      score = 150 + Math.round((q.length / Math.max(title.length, 1)) * 500);
    if (!score && tt.length) {
      const hit = tt.filter((w) => qt.includes(w)).length;
      if (hit === tt.length) score = 300 + hit * 10;
      else if (hit) score = hit * 40 - Math.abs(tt.length - hit) * 5;
    }
    if (!score && qt.length) {
      const sum = (c.summary || "").toLowerCase();
      const hit = qt.filter((w) => sum.includes(w)).length;
      if (hit === qt.length && qt.length >= 2) score = 60;
    }
    if (score > 0) scored.push({ c, score });
  }
  // No title accounted for the question: answer with the field it named,
  // if it named one. Scored just over the floor so it is used, and under
  // any genuine title match so it never displaces one.
  if (!scored.some((x) => x.score >= CONCEPT_FLOOR)) {
    const head = domainEntry(q);
    if (head) scored.push({ c: head, score: CONCEPT_FLOOR + 1 });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => ({ ...x.c, _score: x.score }));
}

function papersAbout(text, n = 5) {
  const t = terms(text);
  if (!t.length) return [];
  const out = [];
  for (const p of DATA.passages) {
    const title = (p.t || "").toLowerCase();
    const hit = t.filter((w) => title.includes(w)).length;
    if (hit >= Math.min(2, t.length)) out.push({ p, hit });
    if (out.length > 400) break;
  }
  out.sort((a, b) => b.hit - a.hit);
  return out.slice(0, n).map((x) => x.p);
}

function measurementsAbout(text, n = 4) {
  const t = terms(text);
  if (!t.length) return [];
  return DATA.rows.filter((r) => {
    const hay = `${r.material_system} ${r.graphene_form} ${r.battery_type} ${r.electrode_role}`.toLowerCase();
    return t.some((w) => hay.includes(w));
  }).sort((a, b) => (b.confidence === "verified") - (a.confidence === "verified")
      || (b.specific_capacity_mah_g || 0) - (a.specific_capacity_mah_g || 0)).slice(0, n);
}

/* ── question understanding ─────────────────────────────── */
const NUMUNIT = new RegExp(
  "(\\d+(?:[.,]\\d+)?)\\s*(mah\\s*\\/?\\s*g|mah\\s*g-?1|ah\\s*\\/?\\s*kg|a\\s*\\/?\\s*g|"
  + "ma\\s*\\/?\\s*g|mg\\s*\\/?\\s*cm2?|volts?|\\bv\\b|cycles?|%|\\bc\\b)", "gi");

function readQuantities(q) {
  const out = { voltage: null, capacity: null, current: null, cycles: null,
    percent: [], crate: null, numbers: [] };
  for (const m of String(q).matchAll(NUMUNIT)) {
    const v = Number(m[1].replace(",", "")), u = m[2].toLowerCase().replace(/\s+/g, "");
    out.numbers.push(v);
    if (/^(mah\/g|mahg-?1|ah\/kg)$/.test(u)) out.capacity = out.capacity ?? v;
    else if (u === "a/g") out.current = out.current ?? v * 1000;
    else if (u === "ma/g") out.current = out.current ?? v;
    else if (/^volts?$|^v$/.test(u)) out.voltage = out.voltage ?? v;
    else if (/^cycles?$/.test(u)) out.cycles = out.cycles ?? v;
    else if (u === "%") out.percent.push(v);
    else if (u === "c") out.crate = out.crate ?? v;
  }
  return out;
}

/* Asking what a material is for, however it is put. Narrow on purpose: a
   question naming a property wants that property's figure, and "application"
   is also the name of a column, so the words here are the ones a person uses
   rather than the ones a schema does. */
const WANTS_USES = /\bapplications?\b|\buses\b|\bused\s+for\b|\bwhat\s+(?:is|are)\s+\w+\s+(?:used|good)\s+for\b|\buse\s+cases?\b|\bwhere\s+is\s+\w+\s+used\b/i;

/* Counted out of the column the extractor already fills: what each sample was
   measured on. Returns null when there is too little to be worth a card. */
function usesAnswer(question, u) {
  const rows = (DATA.properties || []).filter(
    (r) => r.confidence === "verified" && r.application);
  if (rows.length < 40) return null;
  const by = new Map();
  for (const r of rows) {
    const k = r.application;
    if (!by.has(k)) by.set(k, { name: k, n: 0, props: new Map() });
    const g = by.get(k);
    g.n += 1;
    g.props.set(r.property_label, (g.props.get(r.property_label) || 0) + 1);
  }
  const groups = [...by.values()]
    .filter((g) => g.n >= 20)
    .map((g) => ({ name: g.name, n: g.n,
      // What is actually measured there, most first: the useful half of the
      // answer, because "composite" alone says nothing about why.
      measured: [...g.props.entries()].sort((a, b) => b[1] - a[1])
        .slice(0, 3).map(([label]) => label) }))
    .sort((a, b) => b.n - a.n);
  if (groups.length < 3) return null;
  /* The same shape as every other answer. An answer carrying only its own
     fields throws in the paths that run after one - they read facets and
     rows off it - and the thrower is a page that renders nothing at all. */
  return { kind: "uses", question, groups,
    /* Where the measurements sit is a fact about this corpus. If the
       question named a field the knowledge base covers, that entry is the
       part that answers what was asked, so it is carried along and put
       first - this card is only ever painted when no agent took the
       question, and a column count on its own reads as a non-answer. */
    field: domainEntry(conceptQuery(question)),
    facets: (u && u.facets) || {}, metrics: [], rows: [],
    papers: new Set(rows.map((r) => r.openalex_id)).size };
}

function understand(question) {
  const low = " " + spellings(question.toLowerCase()) + " ";
  const facets = {
    partner: match1(V.partner, low), graphene_form: match1(V.graphene_form, low),
    battery_type: match1(V.battery_type, low), electrode_role: match1(V.electrode_role, low),
  };
  /* "Capacity retention" is not a question about capacity. The word names
     the thing being retained, and the quantity asked for is a percentage.
     Specific capacity is first in the list and its pattern is deliberately
     broad, so it matched the word inside the phrase and won: "capacity
     retention by year for silicon anodes" came back as a chart of specific
     capacity in mAh/g - a different quantity, in a different unit, from the
     one asked about, with no sign that the question had been misread.

     Where every capacity word in the question sits inside one of these
     phrases, specific capacity never really matched. Removing the phrases
     and asking its own pattern again is the test, which leaves "capacity at
     high current density" alone - there the word stands by itself and the
     question is about capacity after all. The gap between the two words
     cannot itself hold a capacity word, or "specific capacity and capacity
     retention" is swallowed whole and loses the quantity it named first. */
  let metrics = METRICS.filter(([, , , re]) => re.test(low));
  if (metrics.length > 1) {
    /* Each claim strips the words it owns and makes the other quantity prove
       itself on what is left. A quantity that only matched a word sitting
       inside somebody else's name, or inside a condition, loses. */
    const have = new Set(metrics.map(([f]) => f));
    for (const claim of METRIC_CLAIMS) {
      if (!have.has(claim.loser)) continue;
      if (claim.owner !== "*" && !have.has(claim.owner)) continue;
      const loserRe = METRICS.find(([f]) => f === claim.loser)[3];
      if (loserRe.test(low.replace(claim.phrase, " "))) continue;
      metrics = metrics.filter(([f]) => f !== claim.loser);
      have.delete(claim.loser);
    }
  }
  const blocked = OUT_OF_REMIT.find(([re]) => re.test(low));
  const compare = /\bcompar|\bversus\b|\bvs\.?\b|\bwhich\b.*\b(better|best|highest|lowest|strongest)|\brank\b|\bagainst\b/.test(low);
  const trend = /\btrend|over\s+time|since\s+20\d\d|by\s+year|improv\w*\s+over|getting\s+better/.test(low);
  const quantities = readQuantities(question);
  const wantsCalc = /\bcalculat|\bwhat\s+is\s+the\s+energy|energy\s+density|\bfade\b|\bconvert\b|\bper\s+cycle\b/.test(low)
    || (quantities.voltage !== null && quantities.capacity !== null);
  return { facets, metrics, blocked: blocked ? blocked[1] : null, compare, trend,
    quantities, wantsCalc, low };
}

function renderLive(r) {
  if (!r.available)
    return `<h3>Live search unavailable</h3>
      <p class="sub" style="margin:0">${esc(r.reason || "the service did not answer")}.</p>`;
  const rows = (r.rows || []).slice(0, 8);
  const fresh = (r.papers || []).filter((p) => !p.already_in_library).slice(0, 6);
  return `<h3>Fetched from the literature just now</h3>
    <p class="sub" style="margin:0 0 14px">Searched <b>${esc(r.query)}</b> and read
      ${(r.papers || []).length} papers, <b>${r.new_to_library}</b> of them not in the
      library. ${esc(r.note || "")}</p>
    ${rows.length ? `<div class="srcs">${rows.map((row, i) => `
      <div class="src ${row.confidence === "flagged" ? "flagged" : ""}" style="--i:${i}">
        <div class="n">L${i + 1}</div><div>
        <div class="t">${esc(row.title || "")}</div>
        <div class="m"><span>${esc(row.journal || "")}</span><span>${row.year || ""}</span>
          <span>${esc(row.material_system || "")}</span>
          <span>${row.already_in_library ? "already stored" : "new"}</span></div>
        <div class="qt">${esc((row.source_quote || "").slice(0, 300))}</div>
      </div></div>`).join("")}</div>`
      : `<p class="sub" style="margin:0">No measurement could be read from these
         abstracts. The papers themselves are listed below.</p>`}
    ${fresh.length ? `<div class="csec" style="margin-top:18px">
      <h3>Papers new to the library</h3>
      ${fresh.map((p) => `<div class="cpaper" style="cursor:default">
        <b>${esc(p.title || "")}</b><span>${esc(p.journal || "")} \u00b7 ${p.year || ""}
        ${p.doi ? ` \u00b7 ${esc(p.doi)}` : ""}</span></div>`).join("")}</div>` : ""}`;
}

/* ── knowledge browser ──────────────────────────────────── */
let exCat = null;
function paintExplore(q = "") {
  const cats = [...new Set(DATA.concepts.map((c) => c.category))];
  $("excats").innerHTML = [`<button data-c="" aria-pressed="${!exCat}">All</button>`]
    .concat(cats.map((c) => `<button data-c="${esc(c)}" aria-pressed="${exCat === c}">${esc(c)}
      </button>`)).join("");
  const t = q.toLowerCase().trim();
  const list = DATA.concepts.filter((c) =>
    (!exCat || c.category === exCat)
    && (!t || c.title.toLowerCase().includes(t) || (c.summary || "").toLowerCase().includes(t)
        || (c.description || "").toLowerCase().includes(t)));
  $("exempty").hidden = list.length > 0;
  if (!list.length) {
    $("exgrid").innerHTML = "";
    $("exempty").innerHTML = `<strong>No entry matches that.</strong>
      The knowledge base covers graphene and carbon materials, batteries and
      energy, electronics, semiconductors, displays, photonics, sensing,
      membranes, nanotechnology, materials engineering, industrial production
      and the techniques used to measure all of it. Try a broader word.`;
    return;
  }
  const groups = {};
  list.forEach((c) => { (groups[c.category] = groups[c.category] || []).push(c); });
  $("exgrid").innerHTML = Object.entries(groups).map(([cat, items], gi) => `
    <div class="exgroup" style="--g:${gi}"><h3>${esc(cat)} \u00b7 ${items.length}</h3>
    <div class="excards">${items.map((c, i) => `<button class="excard" style="--i:${i}" data-concept="${esc(c.slug)}">
      <b>${esc(c.title)}</b>${c.description ? `<i>${esc(c.description)}</i>` : ""}
      <p>${esc((c.summary || "").slice(0, 190))}</p></button>`).join("")}</div></div>`).join("");
}
$("exq").addEventListener("input", deb((e) => paintExplore(e.target.value)));
$("excats").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  exCat = b.dataset.c || null; paintExplore($("exq").value);
});

/* ── the step between the library and the agent ──────────
   A researcher who has added their own results should not be told a question
   is unanswerable while the answer is sitting in the data they uploaded five
   minutes ago. So the order is: the library, then their own data, then the
   agent. Each step only runs because the one before it came up short.

   Their figures are never mixed into the library's. This is a separate answer,
   labelled as theirs, with its own count - because one measurement from one
   run is not the same kind of claim as a median over four hundred papers, and
   the screen should not pretend otherwise. */
/* Words every row in the library would match on, so matching on them alone
   means nothing. Built through terms() rather than written out, because
   terms() stems: it turns "anodes" into "anod", and a hand-written list
   containing "anode" let it straight through. That one slip attached a
   researcher's zirconium run to every question about anodes. */
const UNSPECIFIC = new Set(terms(
  "capacity capacities reach reaches measurement measurements data value "
  + "values figure figures number numbers anode anodes cathode cathodes "
  + "electrode electrodes battery batteries cell cells material materials "
  + "graphene sample samples result results performance show give gives "
  + "reported typical average median"));

function myAnswer(question) {
  const rows = myRows(), props = myProps();
  if (!rows.length && !props.length) return null;

  const u = understand(question);
  const low = spellings(question.toLowerCase());
  const fam = matchProperty(low);
  const qterms = terms(question).filter((w) => !UNSPECIFIC.has(w));

  /* Conservative on purpose. The first version counted any two matching
     words, so "what capacity do silicon graphene anodes reach" pulled up a
     researcher's zirconium run - it shared "capacity", "anode" and the
     graphene form, and nothing that mattered. A researcher who sees their own
     result attached to somebody else's question stops trusting the screen,
     and that costs more than a missed match. So: the subject has to agree. */
  const named = (field, want) => {
    if (!want) return true;                       // the question named nothing
    return String(field || "").toLowerCase().includes(String(want).toLowerCase());
  };

  // "graphene" is the catch-all form, not a specific one: rGO, graphene oxide
  // and CVD graphene are all graphene. It can neither exclude a row nor
  // select one.
  const form = u.facets.graphene_form === "graphene" ? null : u.facets.graphene_form;

  const fits = (r) => {
    const material = [r.material_system, r.material, r.graphene_form]
      .filter(Boolean).join(" ");

    // A question that names a material, chemistry or form excludes any row
    // that does not carry it.
    if (u.facets.partner && !named(material, u.facets.partner)) return false;
    if (form && !named(material, form)) return false;
    if (u.facets.battery_type && r.battery_type
        && r.battery_type !== u.facets.battery_type) return false;

    // A property question matches on the property, which is unambiguous.
    if (fam) return r.property_key === fam.key;

    // Then a positive signal is needed - the row has to actually carry what
    // the question named, not merely fail to contradict it. Without this,
    // "what is graphene" and any lithium-ion comparison pulled in every row
    // the researcher had ever added.
    if (u.facets.partner && named(material, u.facets.partner)) return true;
    if (form && named(material, form)) return true;
    if (u.facets.battery_type && r.battery_type === u.facets.battery_type) return true;

    // Or the question names the subject in words: the material, the
    // application, or the name the researcher gave the set.
    const hay = [material, r.application, r.title, r.source_quote]
      .filter(Boolean).join(" ").toLowerCase();
    return qterms.some((w) => anyIn(hay, w));
  };

  const ev = rows.filter(fits);
  const pr = props.filter(fits);
  if (!ev.length && !pr.length) return null;

  let stat = null;
  if (pr.length) {
    const key = pr[0].property_key;
    const same = pr.filter((r) => r.property_key === key);
    const values = same.map((r) => Number(r.value)).filter(Number.isFinite);
    if (values.length) {
      stat = { label: same[0].property_label, unit: same[0].unit,
               ...spread(values), rows: same };
    }
  }
  if (!stat && ev.length) {
    const [field, unit, label] = u.metrics[0] || METRICS[0];
    const s = metricStats(ev, field);
    if (s) stat = { label, unit, ...s, rows: ev };
  }

  return { kind: "mine", question, evidence: ev, properties: pr, stat,
           sets: new Set([...ev, ...pr].map((r) => r.setId)).size };
}

/* The same data, shown beside a library answer rather than instead of it.
   A strict cascade is not enough on its own: ask "what capacity do zirconium
   anodes reach" and the rules match on the graphene form alone, answer with a
   median over four hundred rGO papers, and never reach the researcher's own
   zirconium run at all. Whenever their data has something to say about the
   question, it says it - beside the library's answer, never blended into it. */
function myStrip(question) {
  const a = myAnswer(question);
  if (!a) return "";
  const s = a.stat;
  const n = a.evidence.length + a.properties.length;
  return `<div class="minestrip">
    <div class="mshead">
      <svg class="ic" viewBox="0 0 22 22"><use href="#i-flask"/></svg>
      <b>And in your own data</b>
      <span class="dim">${n} matching measurement${n === 1 ? "" : "s"}, not counted above</span>
    </div>
    ${s ? `<div class="msfig"><b>${sig(s.median)}</b><u>${esc(s.unit)}</u>
        <span>${s.n === 1 ? "your" : `median of your ${s.n}`}
          ${esc(s.label.toLowerCase())}${s.n > 1
            ? `, range ${sig(s.min)}&ndash;${sig(s.max)}` : ""}</span></div>` : ""}
    <div class="mcards">${
      a.evidence.slice(0, 4).map((r, i) => mcard(r, i)).join("")
      + a.properties.slice(0, 4).map((r, i) => prCard(r, i)).join("")}</div>
  </div>`;
}

/* Answer from the researcher's own data, in a turn of its own so it is never
   confused with the library's. */
async function askMine(question, why, into) {
  const a = myAnswer(question);
  if (!a) return false;
  busy = true; $("send").disabled = true;

  /* Into the turn the question was asked in, where one is given. The second
     block this used to open was the middle of three answer-shaped cards for
     a single question. */
  let turn = into || null;
  if (turn) {
    handover(turn, "mine", why);
  } else {
    turn = document.createElement("div");
    turn.className = "turn continued";
    turn.innerHTML = `<div class="out"></div>`;
    $("thread").appendChild(turn);
    handover(turn, "mine", why);
  }

  const out = turn.querySelector(".out");
  const n = a.evidence.length + a.properties.length;
  const s = a.stat;
  const blocks = [];
  blocks.push(`<div class="headline mine"><div class="lbl">from your own data
      &middot; ${a.sets} set${a.sets === 1 ? "" : "s"}</div>
    ${s ? `<div class="big">${sig(s.median)}<u>${esc(s.unit)}</u></div>
      <div class="sub">median ${esc(s.label.toLowerCase())} across the
        measurement${s.n === 1 ? "" : "s"} you added${s.n > 1
          ? ` &middot; range ${sig(s.min)}&ndash;${sig(s.max)} ${esc(s.unit)}` : ""}</div>`
     : `<div class="big txt">${n}</div>
        <div class="sub">matching measurement${n === 1 ? "" : "s"} in your own data</div>`}
    </div>`);
  blocks.push(`<div class="mcards">${
    a.evidence.slice(0, 6).map((r, i) => mcard(r, i)).join("")
    + a.properties.slice(0, 6).map((r, i) => prCard(r, i)).join("")}</div>`);
  blocks.push(`<div class="gap"><h3>What this is, and is not</h3><p>
    These are figures you added, read with the same extractor as the library
    and kept in this browser. They are not published evidence and are not
    counted as any. The library had no answer to this one.</p></div>`);

  out.innerHTML = blocks.join("");
  // Past tense now there is an answer under it.
  handoverDone(turn, "mine");
  animateBlocks(out);
  turn.scrollIntoView({ behavior: "smooth", block: "nearest" });
  out.addEventListener("click", (e) => {
    const card = e.target.closest("[data-id],[data-prid]");
    if (!card) return;
    const id = card.dataset.id || card.dataset.prid;
    const row = myRows().find((r) => r.id === id) || myProps().find((r) => r.id === id);
    if (row) { if (row.property_key) openProp(row); else openRow(row); }
  });

  busy = false; $("send").disabled = false; working(false);
  voiceAfterAnswer(s
    ? `In your own data, the median ${s.label.toLowerCase()} is ${sig(s.median)} ${s.unit}, from ${s.n} measurement${s.n === 1 ? "" : "s"} you added.`
    : `I found ${n} matching measurement${n === 1 ? "" : "s"} in your own data.`);
  return true;
}

/* ── asking out loud ─────────────────────────────────────
   Voice costs nothing here, and that is a design decision rather than a
   compromise. The browser listens and speaks; Instant answers by rule with no
   model behind it. So the loop - speak, hear an answer in under a second, be
   listened to again - runs unlimited and free, which a realtime audio model
   charging by the minute would not.

   The written answer with its citations stays on screen throughout. Speech is
   the way in and the way out; it is never the record. A spoken number cannot
   be clicked to see the sentence it came from, so the screen keeps that job. */

let VOICE = { on: false, last: "", busy: false,
              lastQuestion: "", pending: "",
              // Said at the start of a conversation, not at the start of
              // every turn in one.
              greeted: false };

/* What to say out loud. The screen can hold sixty cards; an ear cannot, so
   each kind of answer gets one or two sentences and the detail stays visible
   rather than being read out. */
/* One median over every shape of sample is true of none of them.
 *
   Graphene measured as a suspended sheet and the same carbon stirred into a
   polymer are both graphene and sit orders of magnitude apart, so the median
   across both is a number no sample has. Where the library can tell the
   shapes apart and the extremes disagree by more than a factor of three,
   that is said rather than left for the reader to find further down.

   Both the card and the spoken answer read it from here. They used to
   compute it separately, and only the card did: on screen the headline was
   followed by "that one figure is an average over very different samples",
   while voice mode read out the bare median and stopped - so somebody
   asking out loud for graphene's thermal conductivity was told 17 W/mK,
   which is true of a foam and wrong by two orders of magnitude for a sheet.
   A caveat that only appears in the version you can re-read is not a
   caveat. */
function formSplit(a) {
  const by = a && a.byForm;
  if (!by || by.length < 2) return null;
  const high = by[0], low = by[by.length - 1];
  if (!(high.median / Math.max(low.median, 1e-12) > 3)) return null;
  return { high, low };
}

/* Why one median is not the answer - by the shapes where they explain it,
   and by the sheer spread where they do not.
 *
   The shape test alone missed the worst case in the library. Tensile
   strength is reported from 0.25 to 134,000 MPa, and the two shapes with
   enough rows to count happened to sit within a quarter of each other, so
   nothing was said at all: the headline read 117 MPa for graphene, which is
   a composite's number, while the measurements of an actual sheet three
   orders of magnitude above it went unmentioned. Young's modulus had the
   same shape of fault - 3.5 GPa on screen for a material that is reported
   at around a thousand.

   A spread of three orders of magnitude is itself the caveat, whether or
   not the shapes on file explain it. Three rather than two because real
   quantities do vary: thermal conductivity across a foam and a sheet
   genuinely covers that much ground, and saying so is the point.

   Both the card and the spoken answer read it from here, for the reason in
   the note above: a caveat that only appears in the version you can re-read
   is not a caveat. */
function spreadCaveat(a) {
  const forms = formSplit(a);
  const s = a && a.stats;
  let spread = null;
  if (s && s.min > 0 && s.max > s.min) {
    const decades = Math.log10(s.max / s.min);
    if (decades >= 3)
      spread = { decades: Math.floor(decades), min: s.min, max: s.max };
  }
  /* Both, where both are true, and not one instead of the other.
   *
     Naming the shapes alone was its own kind of misleading on Young's
     modulus: the two shapes with enough rows to count were a film at 9.5
     and a composite at 1.75, so the caveat read as a tight bracket between
     them while the sheet measurements near a thousand - the ones somebody
     asking about graphene means - went unmentioned, because that group had
     too few rows to be named. A caveat that looks precise and is not is
     worse than none. The range is stated whenever it is wide, whether or
     not the shapes on file explain any of it. */
  return (forms || spread) ? { forms, spread } : null;
}

function spokenAnswer(a, opts = {}) {
  const n = (v, d) => fmt(v, d === undefined ? 0 : d);
  /* The suggestion is said at the end of whatever the answer was, in the
     words that will fetch it if the listener says them back - which in voice
     mode is the only way they can take it up, there being nothing to press.

     `bare` leaves it off. The screen writes the same sentences at the top of
     the answer and has buttons for what to ask next, so reading "you could
     also ask..." in print above a row of those buttons is the instruction
     for a medium this is not. */
  const next = opts.bare ? ""
    : (window.Followups && Followups.spoken(lastFollowups)) || "";
  switch (a.kind) {
    case "about":
      return (window.About ? About.spoken(a.question)
                           : "The answer is on screen.") + next;
    case "concept": {
      let first = String(a.concept.summary || "").split(/(?<=[.!?])\s+/)[0] || "";
      /* "Graphene. Graphene is a variety of the element carbon." The title
         is said first so a listener knows which entry was reached, and most
         entries open by naming themselves, so most of them said it twice. */
      const title = String(a.concept.title || "").trim();
      const opensWithTitle = title
        && first.toLowerCase().startsWith(title.toLowerCase());
      const extra = a.property
        ? ` This library measures it at a median of ${sig(a.property.stats.median)} ${a.property.family.unit}, across ${a.property.stats.n} measurements.`
        : "";
      return (opensWithTitle ? `${first}${extra}`
                             : `${a.concept.title}. ${first}${extra}`) + next;
    }
    case "property": {
      const s = a.stats, f = a.family;
      /* The split first, where there is one. A listener cannot scan down
         the page to the caveat, and the first number they hear is the one
         they will repeat - so it had better be a number that is true of
         some actual sample rather than the midpoint of two populations. */
      const cav = spreadCaveat(a);
      if (cav && cav.forms) {
        const sp = cav.forms;
        const lead = `Published ${f.label.toLowerCase()} depends on the shape of `
          + `the sample. Measured ${sp.high.name} the median is `
          + `${sig(sp.high.median)} ${f.unit}; ${sp.low.name}, `
          + `${sig(sp.low.median)}.`;
        /* The shapes on file do not always reach the ends of what was
           reported. Young's modulus names a film and a composite, nine and
           two, while the library also holds sheets near a thousand that had
           too few rows to be named - so a listener who heard only the two
           shapes heard a tight bracket that is wrong by three orders of
           magnitude. Where the spread is that wide it is said out loud too,
           for the reason the caveat exists at all. */
        if (cav.spread) {
          return `${lead} Across everything reported the figures run from `
            + `${sig(cav.spread.min)} to ${sig(cav.spread.max)}, so no single `
            + `number covers them; the median of all of them is `
            + `${sig(s.median)}.` + next;
        }
        return `${lead} Across every measurement in the library together the `
          + `median is ${sig(s.median)}, with half between ${sig(s.p25)} and `
          + `${sig(s.p75)}.` + next;
      }
      if (cav && cav.spread) {
        const sprd = cav.spread;
        /* Said before the median, not after it. The first number a listener
           hears is the one they will repeat, and the median of a population
           this wide is true of nothing in it. */
        return `Reported ${f.label.toLowerCase()} here spans ${sprd.decades} orders `
          + `of magnitude, from ${sig(sprd.min)} to ${sig(sprd.max)} ${f.unit}, so `
          + `these are not measurements of one material. The median across all `
          + `of them is ${sig(s.median)} ${f.unit} and half fall between `
          + `${sig(s.p25)} and ${sig(s.p75)}, but the figure you want depends on `
          + `which sample you mean.` + next;
      }
      return `Across the measurements in the library, the median `
        + `${f.label.toLowerCase()} is ${sig(s.median)} ${f.unit}. `
        + `Half of them fall between ${sig(s.p25)} and ${sig(s.p75)}.` + next;
    }
    case "quantitative": {
      if (!a.primary) return "I found matching measurements, but none of them state the figure you asked for.";
      const p = a.primary;
      return `Across the measurements, the median ${p.label.toLowerCase()} is `
        + `${n(p.median, p.median < 10 ? 2 : 0)} ${p.unit}, with half between `
        + `${n(p.p25)} and ${n(p.p75)}.` + next;
    }
    case "comparison": {
      const best = a.groups[0];
      return `The highest median ${a.label.toLowerCase()} is ${best.name}, at `
        + `${n(best.median, 1)} ${a.unit}, across ${best.n} measurements.` + next;
    }
    case "trend": {
      const first = a.years[0], last = a.years[a.years.length - 1];
      const dir = last.median >= first.median ? "risen" : "fallen";
      return `The median ${a.label.toLowerCase()} has ${dir} from `
        + `${n(first.median)} in ${first.name} to ${n(last.median)} ${a.unit} in ${last.name}.` + next;
    }
    case "calculation":
      return `That comes to ${n(a.calc.result, 2)} ${a.calc.unit}. The formula `
        + `and the inputs are on screen.` + next;
    case "passages":
      return `I did not extract a figure for that, but ${a.passages.length} papers `
        + `discuss it. They are quoted on screen.` + next;
    case "nearest": {
      if (a.field) {
        const held = (DATA.concepts || []).filter((c) => c.category === a.field).length;
        return `That names a whole field rather than one entry. The library holds `
          + `${held} reference entries under ${a.field}. ${a.entries.length} of them `
          + `are on screen. Name one, or a property, and the answer gets specific.` + next;
      }
      if (!a.entries.length) {
        return `The rules found no close match for that wording. The fields the `
          + `library covers are on screen.` + next;
      }
      return `${a.entries[0].title}. `
        + `${String(a.entries[0].summary || "").split(". ")[0]}. `
        + `No measurement was extracted for exactly that question. `
        + `What the library does hold on it is on screen.` + next;
    }
    case "uses": {
      const three = a.groups.slice(0, 3).map((g) => g.name);
      const where = `The measurements in this library are concentrated on `
        + `${three[0]}, ${three[1]} and ${three[2]}, across ${a.groups.length} `
        + `areas in all, which is where the published work is rather than a `
        + `list of what graphene is sold for.`;
      /* Lead with the field, not with the corpus. Asked about industrial
         applications, this opened on the word "composite" - a true fact
         about which column the measurements fall in, and not the thing
         asked about. Where the knowledge base covers the field by name,
         that sentence goes first and the corpus note second. */
      if (a.field) {
        const first = String(a.field.summary || "").split(". ")[0];
        return `${a.field.title}. ${first}${first.endsWith(".") ? "" : "."} `
          + `${where} The full list is on screen.` + next;
      }
      return `${where} The full list is on screen.` + next;
    }
    case "refused":
      return `I cannot answer that from this library. ${a.why || ""}`.trim() + next;
    default:
      return "The answer is on screen." + next;
  }
}

/* The agent answers in markdown; speak its first couple of sentences and let
   the screen carry the table, the working and the citations. */
function spokenAgentAnswer(text) {
  const plain = String(text || "")
    .replace(/\|[^\n]*\|/g, " ")          // tables are not for listening to
    .replace(/^[-*]\s+/gm, "")
    .replace(/\s+/g, " ").trim();
  const sentences = plain.split(/(?<=[.!?])\s+/).filter(Boolean);
  const said = sentences.slice(0, 2).join(" ") || "The answer is on screen.";
  // The same offer the rules make. Out loud it is the only way a listener
  // can be told there is more here, there being nothing to press.
  return said + ((window.Followups && Followups.spoken(lastFollowups)) || "");
}

/* ── the phone layout ─────────────────────────────────── */

/* The sections live in a drawer here rather than in a row along the bottom.
   The same buttons are used, moved rather than duplicated, so a tab still
   behaves identically and every test that drives them still drives them. */
const PHONE = () => window.matchMedia("(max-width:780px)").matches;

function drawer(open) {
  const root = document.documentElement, scrim = $("scrim"), btn = $("drawer-open");
  root.classList.toggle("drawer-open", open);
  if (scrim) scrim.hidden = !open;
  if (btn) btn.setAttribute("aria-expanded", String(open));
  // A drawer over the page should not let the page behind it scroll.
  document.body.style.overflow = open ? "hidden" : "";
  if (open) {
    const first = document.querySelector('.sitem[aria-selected="true"]') || $("side");
    if (first && first.focus) first.focus({ preventScroll: true });
  } else if (btn) { btn.focus({ preventScroll: true }); }
}

function wireMobile() {
  const open = $("drawer-open"), scrim = $("scrim");
  if (open) open.addEventListener("click", () => drawer(true));
  if (scrim) scrim.addEventListener("click", () => drawer(false));
  // Choosing a section closes the drawer, as it would in an application.
  document.querySelectorAll(".sitem").forEach((b) =>
    b.addEventListener("click", () => { if (PHONE()) drawer(false); }));

  const palm = $("pal-open-m"), pal = $("pal-open");
  if (palm && pal) palm.addEventListener("click", () => pal.click());

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (document.documentElement.classList.contains("drawer-open")) drawer(false);
  });

  window.matchMedia("(max-width:780px)").addEventListener("change", (m) => {
    if (!m.matches) drawer(false);
  });
  syncAppBar();
}

/* The bar says which section is open, because the drawer that said so is shut. */
function syncAppBar() {
  const t = $("abtitle");
  if (!t) return;
  const on = document.querySelector('.sitem[aria-selected="true"]');
  t.textContent = on ? on.textContent.trim() : "Ask";
}

/* ── what is new ──────────────────────────────────────── */

/* The thing a researcher wants on opening is not how large the library is -
   it is what has turned up since they last looked. The list is ordered by
   when the work was published rather than when it was collected, because the
   first is a fact about the field and the second is a fact about us. */
const SEEN_KEY = "gba.lastlook";

function lastLook() {
  try { return localStorage.getItem(SEEN_KEY) || ""; } catch (e) { return ""; }
}
function markLooked() {
  try { localStorage.setItem(SEEN_KEY, new Date().toISOString()); } catch (e) {}
}

function briefItems() {
  const b = (DATA && DATA.brief) || {};
  return Array.isArray(b.items) ? b.items : [];
}

/* A dot on the tab when something has arrived since the last visit. */
function markNew() {
  const dot = $("newdot");
  if (!dot) return;
  const since = lastLook();
  const items = briefItems();
  const fresh = !since
    ? items.length > 0
    : items.some((it) => (it.seen || "") > since);
  dot.hidden = !fresh;
}

function niceDate(iso) {
  if (!iso) return "";
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
  if (isNaN(d)) return esc(iso);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

function paintBrief() {
  const host = $("briefwrap");
  if (!host) return;
  const items = briefItems();
  const b = (DATA && DATA.brief) || {};
  const sub = $("brief-sub");
  if (sub) {
    sub.textContent = b.newest
      ? `The most recently published work in the library that reported a measurement. `
        + `Newest here: ${niceDate(b.newest)}.`
      : "The most recently published work in the library that reported a measurement.";
  }
  if (!items.length) {
    host.innerHTML = `<div class="refusal"><h3>Nothing to report yet</h3>
      <p>No recently published work in the library has a measurement attached.</p></div>`;
    return;
  }
  const since = lastLook();
  host.innerHTML = items.map((it, i) => {
    const isNew = since && (it.seen || "") > since;
    const value = it.value === null || it.value === undefined ? "" : sig(it.value);
    return `<article class="bitem" style="--i:${i}">
      <div class="bhead">
        <time datetime="${esc(it.d || "")}">${esc(niceDate(it.d))}</time>
        ${isNew ? '<span class="btag">new to you</span>' : ""}
      </div>
      <h3>${esc(it.t || "Untitled")}</h3>
      <p class="bjournal">${esc(it.j || "")}</p>
      ${value ? `<p class="bfig"><b>${esc(value)}</b><u>${esc(it.unit || "")}</u>
        <span>${esc(it.label || "")}${it.material ? ` &middot; ${esc(it.material)}` : ""}</span></p>` : ""}
      ${it.quote ? `<blockquote class="quote">${esc(String(it.quote).slice(0, 320))}</blockquote>` : ""}
      <p class="blink">${sourceLink({ doi: it.doi, openalex_id: it.i })}</p>
    </article>`;
  }).join("");
  markLooked();
  markNew();
}

/* The membrane in the voice bar. Built once, told what is happening, and
   handed the engine's own microphone level to follow while it listens. */
let MEM = null;
function membrane() {
  if (!MEM && window.Membrane) MEM = Membrane.mount($("vmem"));
  return MEM;
}

function vbar(show, text, state) {
  const bar = $("vbar");
  if (!bar) return;
  bar.hidden = !show;
  if (text !== undefined) $("vtext").textContent = text;
  const m = membrane();
  if (!m) return;
  if (!show) { m.stop(); return; }
  if (state) {
    m.state(state, state === "listening" && window.Voice ? Voice.level : null);
  }
}

function voiceSay(text, then) {
  VOICE.last = text;
  if (!VOICE.on) { if (then) then(); return; }
  Voice.speak(text, then);
}

/* Say the answer. Going back to listening afterwards is the engine's job,
   not this one's: the ears must not reopen until the speaking has actually
   stopped, and only the engine knows when that is. */
/* Nothing is read out while the agent works. Six progress lines in a row
   is a machine reading a log, and the useful half of it - "something is
   still happening" - is carried better by a sound than by words: the
   waiting tap says it without interrupting, without taking the channel
   the answer needs, and without anybody having to listen to it. */
/* Whether anything is being worked out, for the one structure on the
   opening screen that says so. It comes forward and settles back; it is
   not swapped for a different picture. */
function working(on) {
  document.documentElement.classList.toggle("working", !!on);
  const hero = document.getElementById("hero");
  // The headline makes way once there is a thread to read, but not before
  // the structure has had a moment to come forward.
  if (hero && on) setTimeout(() => {
    if (document.getElementById("thread").children.length) hero.hidden = true;
  }, 420);
}

function voiceAfterAnswer(sentence) {
  if (!VOICE.on) return;
  voiceSay(sentence);
}

function runVoiceCommand(cmd) {
  switch (cmd.kind) {
    /* Told to be quiet. Stopping talking is only half of it: the ears are
       shut for as long as anything is being said, so hushing it and leaving
       it there was a conversation that had gone deaf. */
    case "silence": Voice.hush(); vbar(true, "Stopped.", "listening"); return true;
    case "exit": stopVoice(); return true;
    case "repeat": voiceSay(VOICE.last || "I have not said anything yet."); return true;
    case "view": {
      show(cmd.arg);
      const label = document.querySelector(`.sitem[data-view="${cmd.arg}"]`);
      voiceSay(`Opening ${label ? label.textContent.replace(/\d[\d,]*$/, "").trim() : cmd.arg}.`);
      return true;
    }
    default: return false;
  }
}

/* "And for rGO?" means the previous question with one thing changed.
   Spoken, that is simply how people ask; typed, nobody does it. Voice.followUp
   spots the shape, and this works out what to change, because this is the side
   that knows what the library calls things.

   It only merges when it is sure: the words have to name something in the
   vocabulary, and the previous question has to be a real question. Anything
   else is treated as a new question, because guessing wrong here answers
   something the person did not ask while looking as though it did. The merged
   question is shown on screen, never applied silently. */
function mergeFollowUp(term, lastQuestion) {
  if (!term || !lastQuestion) return null;
  const now = understand(term);
  const before = understand(lastQuestion);

  const filled = Object.keys(now.facets).filter((k) => now.facets[k]);
  // Nothing recognised, or it carries its own metric: not a follow-up we can
  // resolve, so let it stand on its own.
  if (!filled.length || now.metrics.length) return null;
  if (!before.metrics.length && !Object.keys(before.facets).some((k) => before.facets[k]))
    return null;

  // The new term goes in as a placeholder, not as itself. Writing it in
  // directly meant the next entry in the vocabulary matched the word just
  // inserted and deleted it again - "tin" replaced "silicon", then the rule
  // for tin removed it, leaving a question about neither.
  const SLOT = "\u0001";
  let merged = lastQuestion;
  let substituted = false;
  filled.forEach((key) => {
    (V[key] || []).forEach(([, re]) => {
      const g = new RegExp(re.source, "gi");
      // The first mention becomes the new thing; later ones go, so the
      // question does not end up naming both.
      merged = merged.replace(g, () => {
        if (substituted) return " ";
        substituted = true;
        return SLOT;
      });
    });
  });
  if (!substituted) merged = merged.replace(/[.?!]+$/, "") + " " + SLOT;
  merged = merged.replace(SLOT, term).replace(/\s+/g, " ").trim();
  return merged.toLowerCase() === lastQuestion.toLowerCase() ? null : merged;
}

function heard(transcript) {
  // Correct here as well as in the recogniser callback. This is the entry
  // point every path ends up at, and a raw transcript reaching the engine
  // means "are gee oh" is searched for instead of rGO - which answers a
  // different question and looks like the library is wrong. fixTerms is
  // idempotent, so running it twice costs nothing.
  const text = Voice.fixTerms(String(transcript || "").trim());
  if (!text) return;
  const cmd = Voice.parseCommand(text);
  if (cmd && runVoiceCommand(cmd)) return;

  // A follow-up carries the previous question with it.
  let question = text;
  const term = Voice.followUp(text);
  if (term) {
    const merged = mergeFollowUp(Voice.fixTerms(term), VOICE.lastQuestion);
    if (merged) question = merged;
  }

  vbar(true, question === text ? text : `${text} → ${question}`);
  /* The question is not written on the voice screen. It goes in the thread
     and in the strip behind the sheet, both of which are there to be read
     afterwards; what is on screen during a conversation is the structure
     and the way out. */
  if (window.VStage && VStage.isOpen()) {
    VStage.state("working");
    VStage.caption("Working out an answer");
  }
  $("ask").value = question;

  // Speaking while an answer is still being worked out used to throw the
  // words away, which in a conversation reads as not being heard at all.
  // The most recent one is kept and asked as soon as the engine is free.
  if (VOICE.busy) {
    VOICE.pending = question;
    vbar(true, `One moment — then: ${question}`, "thinking");
    return;
  }
  runHeard(question);
}

function runHeard(question) {
  VOICE.busy = true;
  VOICE.lastQuestion = question;
  const engine = MODE === "agent" ? askAgent : ask;
  Promise.resolve(engine(question)).finally(() => {
    VOICE.busy = false;
    const next = VOICE.pending;
    VOICE.pending = "";
    if (next) runHeard(next);
  });
}

/* One toggle. It starts a conversation: it listens, answers out loud, and
   listens again, until it is pressed a second time. */
function startVoice() {
  const can = Voice.supported();
  if (!can.listen) {
    vbar(true, can.why, "thinking");
    markMic(false);
    return;
  }
  VOICE.on = true;
  markMic(true);
  working(true);
  vbar(true, "Listening…", "listening");
  /* The stage is not opened here. It opens when the engine says it is
     actually listening, because a microphone that never arrives - no
     device, permission refused, a browser that cannot - would otherwise
     leave a full-screen sheet over the application with nothing behind
     it and no way back. */
  Voice.listen({
    onPartial: (text) => vbar(true, text, "listening"),
    onHeard: heard,
    onState: (state, detail) => {
      /* The engine changes state on its own - it starts speaking when the
         answer arrives and goes back to listening when it stops - so the
         membrane follows this rather than only the places that set the
         text. Listening is the one state with something real to follow:
         it is handed the engine's own microphone level. */
      const m = membrane();
      if (m) {
        if (state === "speaking") m.state("speaking");
        else if (state === "listening" || state === "hearing") {
          m.state("listening", window.Voice ? Voice.level : null);
        } else if (state === "thinking") m.state("thinking");
        else if (state === "off") m.stop();
      }
      if (window.VStage && VOICE.on
          && (state === "listening" || state === "hearing") && !VStage.isOpen()) {
        // It is really listening now, so the conversation can take the screen.
        VStage.open(stopVoice);
        /* And says hello, once, at the start of the conversation rather than
           at the start of the page: the first thing anybody wants to know
           about a microphone is whether it is on, and a sheet that appears
           in silence does not answer that. Short, because an ear takes one
           sentence and the person is waiting to speak, not to be briefed. */
        if (!VOICE.greeted && window.Greeting) {
          VOICE.greeted = true;
          // Spoken only. The caption is set from the engine's state a few
          // lines below and overwrites anything put there here.
          voiceSay(Greeting.spoken());
        }
      }
      if (window.VStage && VStage.isOpen()) {
        /* A progress line and an answer are the same state to the engine
           and completely different to the person watching, so the stage
           asks which it is. This is why the answer never used to bring the
           structure back to the middle: the guard was "is the engine
           busy", and the engine is still busy at the moment the answer
           starts being read. */
        const justTalkingThrough = window.Voice && Voice.isNarrating
          && Voice.isNarrating();
        if (state === "speaking") {
          if (!justTalkingThrough) {
            VStage.state("speaking");
            /* A word, not the answer. The answer is being read aloud at
               this exact moment, and printing it underneath turns a
               conversation into a page with a voice over it - which is
               what this screen is for not being. */
            VStage.caption("Answering");
          }
        } else if (state === "listening" || state === "hearing") {
          if (!VOICE.busy) {
            VStage.state("listening", window.Voice ? Voice.level : null);
            VStage.caption("Listening\u2026");
          }
        } else if (state === "thinking" && !VOICE.busy) {
          VStage.caption("Working out what you said\u2026");
        }
      }
      if (state === "listening" && !VOICE.busy) vbar(true, "Listening…", "listening");
      if (state === "hearing") vbar(true, "I can hear you\u2026", "listening");
      if (state === "thinking") vbar(true, "Working out what you said\u2026", "thinking");
      if (state === "error") {
        const why = detail === "not-allowed"
          ? "Microphone blocked. Allow it in the address bar to ask out loud."
          : detail === "no-speech" ? "I did not catch that."
          : detail === "could-not-restart"
            ? "Listening stopped and would not restart. Press the microphone again."
          : `Listening stopped: ${detail}`;
        vbar(true, why, "thinking");
        /* Every one of these ends the conversation, and a conversation
           that has ended must not leave its screen up. */
        if (detail === "not-allowed" || detail === "unsupported"
            || detail === "could-not-start" || detail === "could-not-restart"
            || detail === "left-the-page" || detail === "went-quiet") {
          stopVoice();
        } else if (window.VStage && VStage.isOpen()) {
          VStage.caption(why);
        }
      }
    },
  });
}

function stopVoice() {
  VOICE.on = false;
  // So the next conversation is greeted too. It is the start of a
  // conversation that is worth marking, and this ends one.
  VOICE.greeted = false;
  Voice.stopListening();
  Voice.shutUp();
  markMic(false);
  vbar(false);
  working(false);
  if (window.VStage) VStage.close();
}

/* The button is the only thing that says whether it is listening, so it has
   to say it in more than one way: pressed, filled, and a live dot. */
function markMic(on) {
  const mic = $("mic");
  if (!mic) return;
  mic.setAttribute("aria-pressed", String(!!on));
  mic.setAttribute("aria-label", on ? "End voice chat" : "Start voice chat");
  mic.title = on ? "End voice chat" : "Start voice chat";
}

function wireVoice() {
  const mic = $("mic");
  if (!mic) return;
  const can = Voice.supported();

  if (!can.listen) {
    // Firefox has no recogniser. Say why rather than offering a dead button.
    mic.disabled = true;
    mic.title = can.why;
    mic.setAttribute("aria-label", can.why);
  }

  mic.addEventListener("click", () => {
    if (VOICE.on) { stopVoice(); return; }
    startVoice();
  });

  const stop = $("vstop");
  if (stop) stop.addEventListener("click", stopVoice);

  // Escape silences it from anywhere.
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && (VOICE.on || Voice.isSpeaking())) stopVoice();
  });

  // Chrome loads voices asynchronously; without this the first answer is mute.
  if (window.speechSynthesis) {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.onvoiceschanged = () => {};
  }
}

/* ── a researcher's own data ─────────────────────────────
   Read with the same two extractors the library was built with, under the
   same rule: one sentence per figure, and the sentence travels with it.

   It lives in this browser. The server extracts and returns; it stores
   nothing. There is no login here, so anything kept on the server would be
   readable by everyone holding the link, and unpublished results are exactly
   what a researcher would be adding. Keeping the server stateless also keeps
   the library honest: a figure somebody supplied can never be counted as
   published evidence, because it was never there to count.

   The cost is real and is stated on the screen: the data does not follow the
   researcher to another browser, so there is an export. */
const MY_KEY = "gba.mydata";
let MY = { sets: [] };

function myLoad() {
  try {
    const raw = localStorage.getItem(MY_KEY);
    MY.sets = raw ? JSON.parse(raw) : [];
  } catch (e) { MY.sets = []; }
  if (!Array.isArray(MY.sets)) MY.sets = [];
}

function mySave() {
  try {
    localStorage.setItem(MY_KEY, JSON.stringify(MY.sets));
    return true;
  } catch (e) {
    // Quota, or storage blocked outright in a private window.
    return false;
  }
}

/* Every row the researcher has added, shaped like a library row so the same
   cards and the same drawer render it, and tagged so it is never mistaken
   for one. */
function myRows() {
  const out = [];
  MY.sets.forEach((s) => (s.evidence || []).forEach((r, i) => {
    out.push({ ...r, id: `${s.id}-e${i}`, mine: true, setId: s.id,
               title: s.title, journal: "Your data", year: null,
               doi: null, openalex_id: `MINE-${s.id}` });
  }));
  return out;
}

function myProps() {
  const out = [];
  MY.sets.forEach((s) => (s.properties || []).forEach((r, i) => {
    out.push({ ...r, id: `${s.id}-p${i}`, mine: true, setId: s.id,
               title: s.title, journal: "Your data", year: null,
               doi: null, openalex_id: `MINE-${s.id}` });
  }));
  return out;
}

const myCount = () => myRows().length + myProps().length;

function myAddSet(result) {
  const set = {
    id: "D" + Date.now().toString(36),
    title: result.title || "untitled",
    addedAt: new Date().toISOString(),
    characters: result.characters || 0,
    pages: result.pages || null,
    evidence: result.evidence || [],
    properties: result.properties || [],
  };
  MY.sets.unshift(set);
  if (!mySave()) {
    MY.sets.shift();
    return { ok: false,
             error: "This browser would not store it — it may be full, or set to block site data." };
  }
  return { ok: true, set };
}

function myRemove(id) {
  MY.sets = MY.sets.filter((s) => s.id !== id);
  mySave();
  paintMine();
}

/* ---- adding ---- */

async function myExtractText() {
  const text = $("mdtext").value.trim();
  const title = $("mdtitle").value.trim() || "pasted text";
  if (text.length < 40) {
    myStat("Give at least a sentence or two.", true);
    return;
  }
  await myRun(() => fetch("api/extract/text", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, title }),
  }), () => { $("mdtext").value = ""; $("mdtitle").value = ""; });
}

async function myExtractPdf(file) {
  if (!file) return;
  if (!/\.pdf$/i.test(file.name)) { myStat("That is not a PDF.", true); return; }
  const form = new FormData();
  form.append("file", file, file.name);
  await myRun(() => fetch("api/extract/pdf", { method: "POST", body: form }));
}

async function myRun(send, onDone) {
  if (!API) {
    myStat("Reading your own data needs the full service, not the static copy.", true);
    return;
  }
  $("mdgo").disabled = true;
  myStat("Reading…");
  try {
    const res = await send();
    if (!res.ok) {
      let detail = `the server returned ${res.status}`;
      try { detail = (await res.json()).detail || detail; } catch (e) {}
      myStat(String(detail), true);
      return;
    }
    const result = await res.json();
    const found = (result.evidence || []).length + (result.properties || []).length;
    if (!found) {
      myStat("No figures were found in that. The extractor only takes a number "
             + "when one sentence states it with its unit.", true);
      return;
    }
    const added = myAddSet(result);
    if (!added.ok) { myStat(added.error, true); return; }
    if (onDone) onDone();
    myStat(`${found} figure${found === 1 ? "" : "s"} read from ${esc(result.title)}.`);
    paintMine();
  } catch (err) {
    myStat(String(err.message || err), true);
  } finally {
    $("mdgo").disabled = false;
  }
}

function myStat(msg, bad) {
  const el = $("mdstat");
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle("bad", !!bad);
}

/* ---- painting ---- */

function paintMine() {
  const host = $("mdsets");
  const empty = $("mdempty");
  if (!host) return;
  $("md-sub").textContent = MY.sets.length
    ? `${MY.sets.length} set${MY.sets.length === 1 ? "" : "s"}, `
      + `${myCount()} figure${myCount() === 1 ? "" : "s"}, read with the same `
      + `extractor the library was built with.`
    : "Read your own results with the same extractor the library was built with.";

  if (!MY.sets.length) {
    host.innerHTML = "";
    empty.hidden = false;
    empty.innerHTML = `<strong>Nothing added yet.</strong>
      Paste a results paragraph or drop a PDF above. Whatever is found appears
      here with the sentence it came from, exactly as library measurements do.`;
    return;
  }
  empty.hidden = true;
  host.innerHTML = MY.sets.map((s, gi) => {
    const ev = s.evidence || [], pr = s.properties || [];
    const when = new Date(s.addedAt);
    return `<section class="mdset" style="--g:${gi}">
      <header>
        <div>
          <h3>${esc(s.title)}</h3>
          <p class="dim">${ev.length} battery figure${ev.length === 1 ? "" : "s"}
            &middot; ${pr.length} propert${pr.length === 1 ? "y" : "ies"}
            &middot; ${fmt(s.characters)} characters${
              s.pages ? ` &middot; ${s.pages} pages` : ""}
            &middot; added ${when.toLocaleDateString("en-GB")}</p>
        </div>
        <div class="mdbtns">
          <button class="btn" data-mdexport="${s.id}">Export</button>
          <button class="btn" data-mddelete="${s.id}">Delete</button>
        </div>
      </header>
      <div class="mcards">
        ${ev.map((r, i) => mcard({ ...r, id: `${s.id}-e${i}`, mine: true,
            title: s.title, journal: "Your data" }, i)).join("")}
        ${pr.map((r, i) => prCard({ ...r, id: `${s.id}-p${i}`, mine: true,
            title: s.title, journal: "Your data" }, ev.length + i)).join("")}
      </div>
    </section>`;
  }).join("");
}

/* ---- export ---- */

function myExport(id) {
  const set = MY.sets.find((s) => s.id === id);
  if (!set) return;
  const lines = [[
    "set", "kind", "material", "property", "value", "unit", "as_reported",
    "cycles", "retention_pct", "current_ma_g", "confidence", "flags",
    "source_sentence",
  ].join(",")];
  const cell = (v) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  (set.evidence || []).forEach((r) => lines.push([
    set.title, "battery", r.material_system, "specific capacity",
    r.specific_capacity_mah_g, "mAh/g", r.capacity_as_reported,
    r.cycle_count, r.capacity_retention_pct, r.current_density_ma_g,
    r.confidence, (r.flags || []).join(";"), r.source_quote,
  ].map(cell).join(",")));
  (set.properties || []).forEach((r) => lines.push([
    set.title, "property", r.material, r.property_label, r.value, r.unit,
    r.value_as_reported, "", "", "", r.confidence,
    (r.flags || []).join(";"), r.source_quote,
  ].map(cell).join(",")));

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${set.title.replace(/[^\w.-]+/g, "-").slice(0, 60)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/* ---- wiring ---- */

function wireMine() {
  const drop = $("mddrop"), input = $("mdfile");
  if (!drop) return;
  $("mdpick").addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    myExtractPdf(input.files && input.files[0]);
    input.value = "";
  });
  ["dragenter", "dragover"].forEach((ev) =>
    drop.addEventListener(ev, (e) => {
      e.preventDefault(); drop.classList.add("over");
    }));
  ["dragleave", "drop"].forEach((ev) =>
    drop.addEventListener(ev, (e) => {
      e.preventDefault(); drop.classList.remove("over");
    }));
  drop.addEventListener("drop", (e) => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    myExtractPdf(f);
  });
  $("mdgo").addEventListener("click", myExtractText);

  $("mdsets").addEventListener("click", (e) => {
    const del = e.target.closest("[data-mddelete]");
    if (del) {
      const set = MY.sets.find((s) => s.id === del.dataset.mddelete);
      if (del.dataset.sure) { myRemove(del.dataset.mddelete); return; }
      // No browser confirm() in an artifact frame, and a destructive action
      // deserves a second press rather than a silent one.
      del.dataset.sure = "1";
      del.textContent = "Delete — sure?";
      setTimeout(() => {
        if (!del.isConnected) return;
        delete del.dataset.sure; del.textContent = "Delete";
      }, 4000);
      return;
    }
    const exp = e.target.closest("[data-mdexport]");
    if (exp) { myExport(exp.dataset.mdexport); return; }

    const card = e.target.closest("[data-id],[data-prid]");
    if (!card) return;
    const id = card.dataset.id || card.dataset.prid;
    const row = myRows().find((r) => r.id === id)
             || myProps().find((r) => r.id === id);
    if (!row) return;
    if (row.property_key) openProp(row); else openRow(row);
  });
}

/* ── telling a non-specialist what a screen is ──────────── */
/* A table of several thousand rows with a column called "coulombic efficiency" tells a
   chemist a great deal and a research director nothing at all. Each of these
   screens opens with the same three things in plain words: what it holds, what
   one row of it means, and what to do with it. It can be folded away, and the
   choice is remembered, so it never becomes furniture for someone who has read
   it once. */
const PRIMERS = {
  evidence: {
    title: "What this screen holds",
    lead: "Battery performance figures, pulled out of published papers one sentence at a time.",
    points: [
      ["One card is one measurement",
       "Someone built an electrode, measured it, and wrote the number in a paper. That number is the card. Nothing here is averaged, estimated or generated."],
      ["Click any card to see the proof",
       "It opens the exact sentence the number came from, with the figures highlighted, and a link to the paper. If you disagree with a number, you can go and argue with the author."],
      ["Capacity, in mAh/g, is the headline",
       "How much charge a gram of the material holds. Higher is better. Graphite, used in the battery in your phone, manages about 372."],
      ["Verified and flagged",
       "Every row is checked against physical limits and its own arithmetic. Rows that fail are kept and labelled, never deleted \u2014 hiding them would make the library look better than it is."],
    ],
  },
  properties: {
    title: "What this screen holds",
    lead: "What graphene measures at, outside the battery: heat, electricity, strength, light, filtration.",
    points: [
      ["Twelve properties, each in its own unit",
       "Thermal conductivity in W/mK, sheet resistance in ohms per square, stiffness in GPa. Use the buttons to pick one \u2014 comparing across units is meaningless."],
      ["The median is far below the famous number",
       "Graphene conducts heat at about 5,300 W/mK as a single sheet. The median here is nearer 10, because most papers measure graphene mixed into something else. Both are true. That is why everything is grouped before it is compared."],
      ["One card is one sentence of one paper",
       "Click it to read that sentence. The conditions \u2014 temperature, thickness, whether the sheet was suspended \u2014 are only whatever the sentence happened to state."],
    ],
  },
  sources: {
    title: "What this screen holds",
    lead: "Every paper that contributed at least one measurement, and how many it gave.",
    points: [
      ["These are the receipts",
       "Every paper listed here gave up at least one number. They are the ones worth checking."],
      ["Not every paper here is about graphene",
       "Most were found by a search that required graphene in the paper's title. Some were found only once the abstract was read as well, so that group includes papers that mention graphene rather than study it. A few come from searches that ask for battery work with no graphene term at all \u2014 deliberately, so the library can describe the field graphene sits in. Those are labelled with the material they were measured on, and none of them is used to answer a question about graphene."],
      ["Follow the DOI",
       "Each row links to the published paper. Nothing in this tool asks to be taken on trust."],
    ],
  },
  explore: {
    title: "What this screen holds",
    lead: "Plain definitions of the terms the rest of the tool uses, from open reference sources.",
    points: [
      ["Start here if a word is unfamiliar",
       "Anode, C-rate, chemical vapour deposition, Raman spectroscopy. Each entry says where it came from and links to the original."],
      ["Where a term is also measured, the numbers come too",
       'Ask "what is Young\u2019s modulus" and you get the definition and what this library measures it at.'],
    ],
  },
  calculator: {
    title: "What this screen holds",
    lead: "Twenty-eight working calculations, each showing its formula and its inputs.",
    points: [
      ["Nothing is hidden",
       "Every calculator prints the formula it used, the numbers you gave it, and a note on what the result does and does not mean."],
      ["The values shown are worked examples",
       "Replace them with yours. The result updates as you type."],
    ],
  },
};

function primerKey(view) { return "gba.primer." + view; }

// Primer copy is written once and read against a library that grows every
// week, so any figure in it is a token filled from the loaded data rather
// than a number typed into the sentence.
function primerFill(text) {
  const s = (DATA && DATA.stats) || {};
  const of = {
    papers: s.papers,
    measurements: (s.evidence_rows || 0) + (s.property_rows || 0),
    concepts: s.concepts,
    contributing: s.papers_with_measurement,
    titleMatched: s.title_matched,
    abstractOnly: s.abstract_only,
    contextOnly: s.context_only,
    contextRows: s.context_measurements,
  };
  return String(text).replace(
    /\{(papers|measurements|concepts|contributing|titleMatched|abstractOnly|contextOnly|contextRows)\}/g,
    (whole, key) => {
      const n = of[key];
      return (n === undefined || n === null) ? whole : fmt(n);
    });
}

function primerHTML(view) {
  const d = PRIMERS[view];
  if (!d) return "";
  const f = (t) => esc(primerFill(t));
  return `<section class="primer" data-primer="${view}">
    <button class="primer-x" aria-label="Hide this explanation">&times;</button>
    <h3>${f(d.title)}</h3>
    <p class="lead">${f(d.lead)}</p>
    <dl>${d.points.map(([k, v], i) => `<div style="--i:${i}">
      <dt>${f(k)}</dt><dd>${f(v)}</dd></div>`).join("")}</dl>
  </section>`;
}

function mountPrimer(view, host) {
  if (!host || !PRIMERS[view]) return;
  if (host.querySelector(`[data-primer="${view}"]`)) return;
  let hidden = false;
  try { hidden = localStorage.getItem(primerKey(view)) === "off"; } catch (e) {}
  const wrap = document.createElement("div");
  wrap.innerHTML = hidden
    ? `<button class="primer-show" data-primer-show="${view}">
         What am I looking at?</button>`
    : primerHTML(view);
  host.prepend(wrap.firstElementChild);
  // The explainer is built after the section opened, so it has to be told
  // to fold itself rather than waiting to be asked on the way in.
  foldForPhone();
}

document.addEventListener("click", (e) => {
  const x = e.target.closest(".primer-x");
  if (x) {
    const sec = x.closest(".primer");
    const view = sec.dataset.primer;
    sec.classList.add("folding");
    setTimeout(() => {
      const b = document.createElement("button");
      b.className = "primer-show";
      b.dataset.primerShow = view;
      b.textContent = "What am I looking at?";
      sec.replaceWith(b);
    }, 320);
    try { localStorage.setItem(primerKey(view), "off"); } catch (err) {}
    return;
  }
  const show = e.target.closest("[data-primer-show]");
  if (show) {
    const view = show.dataset.primerShow;
    const wrap = document.createElement("div");
    wrap.innerHTML = primerHTML(view);
    show.replaceWith(wrap.firstElementChild);
    foldForPhone();
    try { localStorage.removeItem(primerKey(view)); } catch (err) {}
  }
});

/* ── properties view ────────────────────────────────────── */
let prFam = null;

function prCard(r, i) {
  const cond = [r.application, r.graphene_form].filter(Boolean);
  return `<button class="mcard ${r.confidence === "flagged" ? "fl" : ""}${
      r.mine ? " mine" : ""}" style="--i:${i}" data-prid="${r.id}">
    ${r.mine ? `<span class="mtag">yours</span>` : ""}
    <div class="mhead"><span class="mmat">${esc(r.property_label)}</span>
      <span class="mchem">${esc(r.material || "graphene")}</span></div>
    <div class="mbig">${sig(r.value)}<u>${esc(r.unit)}</u></div>
    ${cond.length ? `<div class="mcond">${cond.map((c) =>
      `<span class="mchip">${esc(c)}</span>`).join("")}</div>` : ""}
    <div class="mpaper">${esc(r.title || "")}</div>
    <div class="mmeta"><span>${esc(r.journal || "")}</span><span>${r.year || ""}</span>
      ${r.confidence === "flagged"
        ? `<span class="mflag">&#9873; flagged</span>` : `<span>verified</span>`}</div>
  </button>`;
}

function paintProps(q = "") {
  const all = DATA.properties || [];
  const fams = DATA.property_families || [];
  const count = (k) => all.filter((r) => r.property_key === k).length;
  $("prfams").innerHTML = [`<button data-f="" aria-pressed="${!prFam}">All</button>`]
    .concat(fams.filter((f) => count(f.key)).map((f) =>
      `<button data-f="${esc(f.key)}" aria-pressed="${prFam === f.key}">${esc(f.label)}
        </button>`)).join("");

  const term = q.toLowerCase().trim();
  const list = all.filter((r) =>
    (!prFam || r.property_key === prFam)
    && (!term || (r.material || "").toLowerCase().includes(term)
        || (r.title || "").toLowerCase().includes(term)
        || (r.application || "").toLowerCase().includes(term)
        || (r.property_label || "").toLowerCase().includes(term)));

  const fam = prFam ? fams.find((f) => f.key === prFam) : null;
  if (fam && list.length >= 2) {
    const s = spread(list.filter((r) => r.confidence === "verified")
      .map((r) => Number(r.value)));
    $("prstat").innerHTML = `<div class="pstat">
      <div><b>${sig(s.median)}</b><u>${esc(fam.unit)}</u><span>median, verified rows</span></div>
      <div><b>${sig(s.p25)}&ndash;${sig(s.p75)}</b><u>${esc(fam.unit)}</u><span>middle half</span></div>
      <div><b>${sig(s.min)}&ndash;${sig(s.max)}</b><u>${esc(fam.unit)}</u><span>full range</span></div>
    </div>`;
  } else {
    $("prstat").innerHTML = "";
  }

  $("prempty").hidden = list.length > 0;
  if (!list.length) {
    $("prgrid").innerHTML = "";
    $("prempty").innerHTML = `<strong>No measurement matches that.</strong>
      Try a graphene form, an application, or clear the filter.`;
    return;
  }
  const CAP = 120;
  const shown = Math.min(CAP, list.length);
  const what = prFam
    ? `Measurements of ${fam.label.toLowerCase()}`
    : "Measurements across every property family here";
  $("pr-sub").textContent = list.length > CAP
    ? `${what}, highest first \u2014 narrow with the search box.`
    : `${what}, each read from one sentence of one paper.`;
  $("prgrid").innerHTML = list.slice(0, CAP).map((r, i) => prCard(r, i)).join("");
}

$("prq").addEventListener("input", deb((e) => paintProps(e.target.value)));
$("prfams").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  prFam = b.dataset.f || null; paintProps($("prq").value);
});
$("prgrid").addEventListener("click", (e) => {
  const b = e.target.closest("[data-prid]"); if (!b) return;
  const r = (DATA.properties || []).find((x) => String(x.id) === b.dataset.prid);
  if (r) openProp(r);
});

function openConcept(slug) {
  const c = DATA.concepts.find((x) => x.slug === slug);
  if (!c) return;
  const papers = papersAbout(c.title, 6);
  const rows = measurementsAbout(c.title, 5);
  const related = DATA.concepts.filter((x) => x.slug !== c.slug && x.category === c.category)
    .slice(0, 10);
  const calcs = (DATA.calculators || []).filter((k) =>
    terms(c.title).some((w) => `${k.label} ${k.description}`.toLowerCase().includes(w))).slice(0, 6);
  $("conceptbody").innerHTML = `<div class="cpage">
    <button class="btn cback" data-back><svg class="ic" viewBox="0 0 22 22" style="transform:rotate(180deg)"><use href="#i-arrow"/></svg>Knowledge base</button>
    <div class="ckicker">${esc(c.category || "")}</div>
    <h1 class="ctitle">${esc(c.title)}</h1>
    ${c.description ? `<p class="cdesc">${esc(c.description)}</p>` : ""}
    <div class="cbody">${esc(c.summary)}</div>
    <div class="cattr">From ${esc(c.source === "wikipedia" ? "Wikipedia" : c.source || "an open source")},
      licensed ${esc(c.licence || "")}. Stored verbatim so you can check it against the original.
      <a href="${esc(c.url)}" target="_blank" rel="noopener">Open the source</a>.</div>
    ${rows.length ? `<div class="csec"><h3>Measurements involving this</h3>
      <div class="srcs">${rows.map((r, i) => srcCard(r, i + 1)).join("")}</div></div>` : ""}
    ${papers.length ? `<div class="csec"><h3>Papers in the library</h3>
      ${papers.map((p) => `<button class="cpaper" data-pass="${esc(p.i)}">
        <b>${esc(p.t || "")}</b><span>${esc(p.j || "")} \u00b7 ${p.y || ""}</span></button>`).join("")}</div>` : ""}
    ${calcs.length ? `<div class="csec"><h3>Calculators</h3><div class="crel">
      ${calcs.map((k) => `<button data-calc="${esc(k.name)}">${esc(k.label)}</button>`).join("")}</div></div>` : ""}
    ${related.length ? `<div class="csec"><h3>More in ${esc(c.category || "this area")}</h3>
      <div class="crel">${related.map((r) => `<button data-concept="${esc(r.slug)}">${esc(r.title)}</button>`).join("")}</div></div>` : ""}
    <div class="csec"><h3>Ask about it</h3><div class="crel">
      <button data-ask="What is ${esc(c.title)}?">What is ${esc(c.title)}?</button>
      <button data-ask="${esc(c.title)} capacity">Measurements for ${esc(c.title)}</button>
    </div></div></div>`;
  show("concept");
  document.querySelector(".view[data-view=concept] .mid").scrollTop = 0;
}

document.addEventListener("click", async (e) => {
  const liveBtn = e.target.closest("[data-live]");
  if (liveBtn) {
    const host = liveBtn.closest(".out") || liveBtn.closest(".refusal")?.parentElement;
    liveBtn.disabled = true; liveBtn.textContent = "Searching the literature\u2026";
    let panel = document.createElement("div");
    panel.className = "card"; panel.style.marginTop = "16px";
    (host || document.body).appendChild(panel);
    try {
      const r = await fetch(`api/live?q=${encodeURIComponent(liveBtn.dataset.live)}`)
        .then((x) => x.json());
      panel.innerHTML = renderLive(r);
      animateBlocks(panel);
    } catch (err) {
      panel.innerHTML = `<h3>Live search</h3><p class="sub">Could not reach the
        literature service. ${esc(String(err.message || err))}</p>`;
    }
    liveBtn.textContent = "Searched";
    return;
  }
  const c = e.target.closest("[data-concept]");
  if (c) { openConcept(c.dataset.concept); return; }
  const back = e.target.closest("[data-back]");
  if (back) { show("explore"); return; }
  const k = e.target.closest("[data-calc]");
  if (k) { show("calculator"); setTimeout(() => {
    const card = document.querySelector(`.calc[data-n="${k.dataset.calc}"]`);
    if (card) { card.scrollIntoView({ block: "center" });
      card.style.borderColor = "var(--acc)"; } }, 60); return; }
  const q = e.target.closest("[data-ask]");
  if (q) { show("ask"); ask(q.dataset.ask); }
});

/* ── calculators ────────────────────────────────────────── */
const CALCS = [
  ["energy_density", "Specific energy of an electrode.", ["voltage_v", "capacity_mah_g"],
    /* No /1000: a capacity in mAh/g is an Ah/kg, so volts times mAh/g is
       already Wh/kg. See the long note in units.py - this copy had the same
       stray division and reported every specific energy a thousand times too
       small. */
    (i) => ["energy (Wh/kg) = voltage (V) x capacity (mAh/g)", i.voltage_v * i.capacity_mah_g, "Wh/kg"]],
  ["specific_capacity", "Capacity from a galvanostatic discharge.", ["current_ma", "time_h", "mass_g"],
    (i) => ["capacity (mAh/g) = current (mA) x time (h) / mass (g)", i.current_ma * i.time_h / i.mass_g, "mAh/g"]],
  ["c_rate", "C-rate from a current density.", ["current_ma_g", "capacity_mah_g"],
    (i) => ["C-rate = current (mA/g) / capacity (mAh/g)", i.current_ma_g / i.capacity_mah_g, "C"]],
  ["coulombic_efficiency", "Charge returned against charge put in.", ["discharge_mah_g", "charge_mah_g"],
    (i) => ["efficiency (%) = discharge / charge x 100", i.discharge_mah_g / i.charge_mah_g * 100, "%"]],
  ["capacity_fade_per_cycle", "Average loss per cycle.", ["initial_mah_g", "final_mah_g", "cycles"],
    (i) => ["fade (%/cycle) = (initial - final) / initial / cycles x 100",
      (i.initial_mah_g - i.final_mah_g) / i.initial_mah_g / i.cycles * 100, "%/cycle"]],
  ["capacity_retention", "How much capacity is left.", ["initial_mah_g", "final_mah_g"],
    (i) => ["retention (%) = final / initial x 100", i.final_mah_g / i.initial_mah_g * 100, "%"]],
  ["cell_to_pack", "Pack energy from cell energy.", ["cell_wh_kg", "pack_fraction"],
    (i) => ["pack (Wh/kg) = cell (Wh/kg) x packing fraction", i.cell_wh_kg * (i.pack_fraction || .75), "Wh/kg"]],
];
const CALC_BY = Object.fromEntries(CALCS.map((c) => [c[0], c]));

function runCalc(name, inputs) {
  const spec = CALC_BY[name];
  if (!spec) throw new Error("unknown calculation");
  const vals = {};
  for (const k of spec[2]) {
    const n = Number(inputs[k]);
    if (!Number.isFinite(n) || n <= 0) {
      if (k === "pack_fraction") { vals[k] = .75; continue; }
      throw new Error(`${k.replace(/_/g, " ")} must be a positive number`);
    }
    vals[k] = n;
  }
  const [formula, result, unit] = spec[3](vals);
  return { name, formula, inputs: vals, result: +result.toFixed(4), unit };
}

/* ── charts ─────────────────────────────────────────────── */
let tipEl = null;
function tip(html, x, y) {
  if (!tipEl) { tipEl = document.createElement("div"); tipEl.className = "ctip";
    document.body.appendChild(tipEl); }
  tipEl.innerHTML = html; tipEl.hidden = false;
  const r = tipEl.getBoundingClientRect();
  tipEl.style.left = Math.min(Math.max(8, x - r.width / 2), innerWidth - r.width - 8) + "px";
  tipEl.style.top = Math.max(8, y - r.height - 12) + "px";
}
const untip = () => { if (tipEl) tipEl.hidden = true; };

function trendline(points, unit, label) {
  const W = 560, H = 160, P = { t: 14, r: 16, b: 28, l: 44 };
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const ys = points.map((p) => p.value);
  const lo = Math.min(...ys) * .92, hi = Math.max(...ys) * 1.06;
  const X = (i) => P.l + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const Y = (v) => P.t + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const path = points.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p.value).toFixed(1)}`).join("");
  let dots = "", grid = "";
  [0, .5, 1].forEach((f) => { const gy = P.t + ih - f * ih;
    grid += `<line class="gl" x1="${P.l}" y1="${gy}" x2="${W - P.r}" y2="${gy}"></line>
      <text x="${P.l - 8}" y="${gy + 3}" text-anchor="end">${fmt(lo + f * (hi - lo), 0)}</text>`; });
  points.forEach((p, i) => {
    dots += `<g class="it" data-tip="${esc(`<b>${p.name}</b>median ${fmt(p.value, 0)} ${unit} &middot; ${p.n} measurements`)}">
      <circle cx="${X(i)}" cy="${Y(p.value)}" r="3.5" fill="var(--ink)"
        style="--i:${i}"></circle>
      <rect class="hit" x="${X(i) - 16}" y="${P.t}" width="32" height="${ih}"></rect>
      <text x="${X(i)}" y="${H - 9}" text-anchor="middle">${esc(p.name)}</text></g>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
    ${grid}<path d="${path}" data-draw fill="none" stroke="var(--ink)" stroke-width="1.75"
      stroke-linejoin="round" stroke-linecap="round"></path>${dots}</svg>`;
}

document.addEventListener("mousemove", (e) => {
  const g = e.target.closest ? e.target.closest("g.it[data-tip]") : null;
  if (g) tip(g.dataset.tip, e.clientX, e.clientY); else untip();
});
document.addEventListener("mouseleave", untip);

/* ── building an answer ─────────────────────────────────── */
const subject = (f) => [f.partner, f.graphene_form, f.electrode_role, f.battery_type]
  .filter(Boolean).join(" / ") || "the matching measurements";

function metricStats(rows, field) {
  const v = rows.filter((r) => r[field] !== null && r[field] !== undefined)
                .map((r) => Number(r[field])).filter(Number.isFinite);
  return v.length >= 2 ? spread(v) : (v.length === 1
    ? { n: 1, min: v[0], max: v[0], median: v[0], p25: v[0], p75: v[0], values: v } : null);
}

/* What shape the sample was in when somebody measured it.

   A suspended sheet and the same carbon stirred into an epoxy are not the
   same measurement: thermal conductivity reads 213 W/mK as a sheet and 2.2
   mixed into something, and one median over both is true of neither. The
   library records which, so an answer can separate them instead of printing
   an average of two different things. Named in words a reader can act on,
   not in the words a database uses. */
const FORM_LABEL = {
  sheet: "as a single sheet",
  film: "as a film or paper",
  foam: "as a foam or aerogel",
  composite: "mixed into something else",
  unknown: "shape not stated",
};
/* Five is where a median starts meaning anything. Below it the group is a
   handful of readings and is left out rather than printed as a figure. */
const FORM_MIN = 5;

function formGroups(rows) {
  return groupBy(rows, "sample_form", "value", FORM_MIN)
    .filter((g) => g.name !== "unknown")
    .map((g) => ({ ...g, form: g.name, name: FORM_LABEL[g.name] || g.name }));
}

function groupBy(rows, key, field, minN = 3) {
  const m = new Map();
  rows.forEach((r) => {
    const k = r[key]; if (!k || r[field] === null) return;
    if (!m.has(k)) m.set(k, []); m.get(k).push(Number(r[field]));
  });
  return [...m.entries()].filter(([, v]) => v.length >= minN)
    .map(([name, v]) => ({ name, ...spread(v) }))
    .sort((a, b) => b.median - a.median);
}

/* Enough of these terms close together, not merely present somewhere. A
   graphene paper can mention nuclear magnetic resonance in one sentence and a
   CVD reactor in another; that is not an answer about nuclear reactors. */
function coversInWindow(text, needed, window = 240) {
  const low = text.toLowerCase();
  const hits = [];
  for (const term of needed) {
    let at = low.indexOf(term);
    while (at >= 0) { hits.push([at, term]); at = low.indexOf(term, at + Math.max(1, term.length)); }
  }
  if (!hits.length) return 0;
  hits.sort((a, b) => a[0] - b[0]);
  let best = 0, left = 0;
  for (let right = 0; right < hits.length; right++) {
    while (hits[right][0] - hits[left][0] > window) left++;
    best = Math.max(best, new Set(hits.slice(left, right + 1).map((h) => h[1])).size);
  }
  return best;
}

/* ── physical properties ────────────────────────────────── */
/* The battery table answers "how much charge". A researcher asking about
   graphene as a material wants the thermal conductivity, the sheet resistance,
   the modulus. Those live in their own table with their own units, so the
   question has to say which property before a number can mean anything. */
const APP_WORDS = [
  ["composite", ["composite", "nanocomposite", "epoxy", "polymer", "filler", "matrix"]],
  ["membrane", ["membrane", "desalination", "filtration", "nanofiltration", "water"]],
  ["thermal management", ["thermal management", "heat dissipation", "heat spreader",
                          "thermal interface"]],
  ["supercapacitor", ["supercapacitor", "edlc", "pseudocapacit"]],
  ["transparent electrode", ["transparent", "touch screen", "flexible electrode"]],
  ["EMI shielding", ["shielding", "emi", "electromagnetic"]],
  ["sensor", ["sensor", "sensing", "biosensor"]],
  ["transistor", ["transistor", "fet", "device"]],
  ["coating", ["coating", "corrosion", "barrier"]],
];

function matchProperty(low) {
  const fams = DATA.property_families || [];
  let best = null;
  for (const f of fams) {
    /* How many of the family's own words the question used, then the longest.
       The same rule the server applies, and it has to be: an answer the
       interface builds and an answer the server builds have to be about the
       same property. Length alone cannot read "the detection limit for gas
       sensing" - both detection families carry that long shared phrase, and
       the word that settles it, "gas sensing", is the shorter one. The words
       a question may use are not the words a sentence must contain, so this
       reads asked_by and the extractor reads aliases. */
    const words = (f.asked_by && f.asked_by.length) ? f.asked_by : f.aliases;
    const hit = words.filter((a) => low.indexOf(a) >= 0);
    if (!hit.length) continue;
    const rank = [hit.length, Math.max.apply(null, hit.map((a) => a.length))];
    if (!best || rank[0] > best.rank[0]
        || (rank[0] === best.rank[0] && rank[1] > best.rank[1])) {
      best = { fam: f, rank: rank };
    }
  }
  return best ? best.fam : null;
}

function propertyAnswer(question, low, fam) {
  let rows = (DATA.properties || []).filter((r) => r.property_key === fam.key);
  if (!rows.length) return null;

  // Narrow by what the question is about, but never to nothing: a filter that
  // empties the set tells the reader less than the whole set does.
  let application = null;
  for (const [name, words] of APP_WORDS) {
    if (words.some((w) => low.includes(w))) {
      const sub = rows.filter((r) => r.application === name);
      if (sub.length >= 3) { rows = sub; application = name; }
      break;
    }
  }
  let material = null;
  const form = (DATA.facets.graphene_form || []).map((f) => f.value)
    .find((v) => v && low.includes(v.toLowerCase()));
  if (form) {
    const sub = rows.filter((r) => r.graphene_form === form);
    if (sub.length >= 3) { rows = sub; material = form; }
  }

  const verified = rows.filter((r) => r.confidence === "verified");
  const used = verified.length >= 3 ? verified : rows;
  const stats = metricStats(used, "value");
  if (!stats) return null;
  const byApp = groupBy(used, "application", "value", 3).slice(0, 7);
  const byForm = formGroups(used);
  const sorted = [...used].sort((a, b) => b.value - a.value);
  /* The reference entry for the property, where there is one, carried along
     with the figures rather than instead of them.
   *
     A question naming a material and a property is a question about the
     measurements, so they are the answer and the headline. But somebody who
     does not already know what Young's modulus is needs telling, and the
     entry used to be the whole answer or none of it: "What is the Young's
     modulus of graphene?" returned the definition over the measurements, and
     putting the measurements first threw the definition away. It goes under
     them now, which is the order the question asks for. */
  const entry = (findConcepts(fam.label, 1) || [])[0] || null;
  return {
    kind: "property", question, family: fam, application, material,
    concept: entry && entry._score >= CONCEPT_FLOOR ? entry : null,
    stats, byApp, byForm,
    rows: sorted,
    top: sorted.slice(0, 6),
    flagged: rows.length - verified.length,
    papers: new Set(used.map((r) => r.openalex_id)).size,
  };
}

/* Asked about itself.
 *
 * "What are you", "what can you do", "how does this work" are among the
 * first things anybody types into something they have not used, and every
 * one of them used to come back as a refusal - the worst possible first
 * impression for a tool whose argument is that it refuses honestly.
 *
 * What it says is what it does, in the order that matters to somebody
 * deciding whether to trust it: what it answers from, what it will not do,
 * and that every figure can be traced to the sentence it came from. It names
 * no figure for how much is held here, because nothing on this screen does.
 *
 * It is deliberately hard to trigger by accident. "What are you measuring
 * thermal conductivity on" is a question about thermal conductivity, and the
 * first version of this answered it with an introduction - so a question
 * that names a measurement is never about the tool. */
/* The patterns live beside the answers they reach, in about.js, and this
   is the union of them. Two lists - one deciding whether a question was
   about the application, one deciding which of its answers to give - drifted
   apart, and "what else can you do" and "what papers do you have" were
   recognised by the second and refused by the first. */
const ABOUT = About.GATE;

/* The words this library actually knows: the titles of its reference
   entries, the names of its property families, and what its samples were
   measured on. Used by the net below to tell "what do you have on sensors",
   which is a question about sensors, from "what do you have for me", which
   is a question about this tool. Counted once - it walks every row, and the
   library does not change between questions. */
let LIBRARY_WORDS = null;
function libraryWords() {
  if (LIBRARY_WORDS && LIBRARY_WORDS.from === DATA.concepts) return LIBRARY_WORDS.set;
  const set = new Set();
  const add = (s) => { for (const t of terms(s || "")) set.add(t); };
  for (const c of DATA.concepts || []) add(c.title);
  for (const f of DATA.property_families || []) { add(f.label); add(f.key); }
  for (const r of DATA.rows || []) add(r.application);
  LIBRARY_WORDS = { from: DATA.concepts, set };
  return set;
}

function namesSomethingHere(question) {
  const set = libraryWords();
  return terms(question).some((t) => set.has(t));
}

/* The net under the answering engine.
 *
 * The gate above is a list of wordings, and however long it gets, somebody
 * will ask in one that is not on it. Measured on forty-five ordinary
 * questions about this application, one reached the gate: "can you generate
 * images", "are you free", "do you store my data" and forty others fell
 * through to the library, which refused them - or, worse, answered them
 * with quoted graphene papers, because "free" and "fast" are words that
 * appear in the literature.
 *
 * So after the library has had its turn: if it came up empty, and the
 * question speaks to this application rather than naming anything this
 * library knows, it is answered as a question about this application. The
 * order matters. Asking first would swallow "what do you have on sensors";
 * asking last means the choice is only ever between this answer and a dead
 * end, and "Not in the library" is a thing this tool may say about graphene
 * and may not say about itself. */
const DEAD_END = new Set(["refused", "passages", "nearest"]);

function buildAnswer(question) {
  const a = libraryAnswer(question);
  if (!DEAD_END.has(a.kind) || a.blocked) return a;
  if (!window.About) return a;
  if (!About.addressed(question) && !About.matched(question)) return a;
  /* The word-overlap net is for the weak signal only.
   *
     It exists to stop "what do you have on sensors" being read as a
     question about this tool, and it works by asking whether any word in
     the question is a word the library knows. That test got looser as the
     reference entries grew: once Phase diagram, Image sensor and Magnetic
     resonance imaging were in here, "diagram" and "images" became library
     words, and "can you draw a diagram" and "can you generate images" were
     refused as graphene questions - the exact dead end this whole branch
     exists to prevent, reintroduced by adding knowledge.

     A matched topic is a different kind of evidence: a pattern written for
     that question, naming its words. Where one matches, it decides, and
     the net is left for questions that only speak to the tool in general
     terms. */
  if (!About.matched(question) && namesSomethingHere(question)) return a;
  /* "What do you have on measuring" speaks to the tool - "you have" - and
     names a field it holds forty entries under. The card about what this
     tool is answers the first half and throws away the second, so a named
     field beats it for the same reason a named entry does. */
  if (!About.matched(question) && domainField(conceptQuery(question))) return a;
  return aboutAnswer(question);
}

function aboutAnswer(question) {
  // The same shape as every other answer. The first version returned only
  // a kind, and the paths that run after an answer - escalation, the
  // researcher's own data, the trail - all read facets and rows off it and
  // threw before anything reached the screen.
  return { kind: "about", question, facets: understand(question).facets,
           metrics: [], rows: [], wanted: "about" };
}

function libraryAnswer(question) {
  const u = understand(question);

  /* A question naming anything measurable is about that thing, not about
     the tool: "what are you measuring thermal conductivity on" is a question
     about thermal conductivity, and the first version of this gate missed it
     because it checked the battery metrics and not the property families. */
  if (ABOUT.test(String(question || "")) && !u.metrics.length
      && !matchProperty(" " + String(question || "").toLowerCase() + " ")
      && !/\bgraphene\b|\brGO\b|\bgraphene oxide\b/i.test(question)) {
    return aboutAnswer(question);
  }

  /* Marked, because this refusal is an answer rather than a dead end: it
     already says what is wrong with the question, in the question's own
     terms. The net below leaves it alone - a request for a poem is better
     answered with "asks for creative writing, not evidence" than with a
     card about what this tool is for. */
  if (u.blocked) return { kind: "refused", question, reason: u.blocked, blocked: true,
    why: "The library holds measurements reported in papers, not advice, prices or predictions." };

  /* a calculation the researcher supplied the numbers for */
  if (u.wantsCalc) {
    const q = u.quantities;
    let calc = null;
    try {
      if (q.voltage !== null && q.capacity !== null)
        calc = runCalc("energy_density", { voltage_v: q.voltage, capacity_mah_g: q.capacity });
      else if (q.numbers.length >= 3 && /fade|per\s+cycle/.test(u.low))
        calc = runCalc("capacity_fade_per_cycle", { initial_mah_g: Math.max(q.numbers[0], q.numbers[1]),
          final_mah_g: Math.min(q.numbers[0], q.numbers[1]), cycles: q.cycles ?? q.numbers[2] });
      else if (q.numbers.length >= 2 && /retention|retain/.test(u.low))
        calc = runCalc("capacity_retention", { initial_mah_g: Math.max(q.numbers[0], q.numbers[1]),
          final_mah_g: Math.min(q.numbers[0], q.numbers[1]) });
    } catch (e) { calc = { error: e.message }; }
    if (calc && !calc.error) {
      const rows = pick(u.facets);
      const ctx = rows.length >= 3 ? metricStats(rows, "specific_capacity_mah_g") : null;
      return { kind: "calculation", question, calc, facets: u.facets, rows, context: ctx };
    }
    if (calc && calc.error) return { kind: "refused", question, reason: "could not be computed",
      why: calc.error + ". Give the numbers with their units, for example “1200 mAh/g at 3.7 V”." };
  }

  /* What it is used for.
   *
   * "What are the applications of graphene" came back as quoted papers - the
   * rules reporting that they had extracted nothing - and then waited for the
   * agent to rescue it. The library can answer it perfectly well: every
   * property row carries what the sample was measured on, and the question is
   * just that column counted. Asking a model to go and find out what is
   * already in the table is the wrong instinct. */
  if (WANTS_USES.test(u.low) && !u.metrics.length && !u.wantsCalc) {
    const uses = usesAnswer(question, u);
    if (uses) return uses;
  }

  /* a definition, before anything numeric */
  const defQ = isDefinitional(question);
  const hits = findConcepts(question);
  // A question that names a performance quantity wants the numbers, even when
  // it also names a material the knowledge base happens to have an entry for.
  const wantsNumber = u.metrics.length > 0 || u.compare || u.trend || u.wantsCalc;
  // A definitional question still needs the entry to account for most of what
  // was asked. "Solid electrolyte interphase" contains "electrolyte", but
  // answering with the entry for electrolytes would be the wrong answer stated
  // confidently; better to fall through and quote papers that are about it.
  const strongEnough = hits.length && hits[0]._score >= CONCEPT_FLOOR;
  const fam = matchProperty(u.low);
  /* Naming a material as well as a property the library measures makes this
     a measurement question, whatever shape the sentence takes.
   *
     wantsNumber above knows only the seven battery metrics, and the library
     keeps most of its measurements under the property families in
     properties.py - so
     naming one of those did not count as asking for a number, and a strong
     reference entry won instead. "Young's modulus of graphene" was answered
     with the definition of Young's modulus, over 155 measurements of it.
     Worse, "youngs modulus of graphene" was answered with the measurements,
     because without the apostrophe the entry's title no longer matched: the
     same question, spelled the way nobody spells it, got a different kind of
     answer altogether. Surface area and electron mobility went the same way.
   *
     A property with no material named is still a definitional question -
     "what is Young's modulus" gets the entry, with the numbers beside it,
     which is what somebody asking that wants. */
  const measuredHere = !!fam
    && (DATA.properties || []).some((r) => r.property_key === fam.key);
  /* Graphene and reduced graphene oxide only - the two this library holds
     measurements of. Graphite was in this list and it made things worse:
     "thermal conductivity of graphite" stopped getting the entry for
     graphite and started getting the library's graphene figures with no
     material named on them. A question about a material the library does
     not measure is better served by the entry and the agent than by
     somebody else's numbers. */
  const namesMaterial = /\bgraphene\b|\brgo\b/.test(u.low);
  /* Asking how something turned out is not asking what it is.
   *
     The branch below is taken when a question names no quantity the library
     indexes, on the grounds that such a question is probably about a thing
     rather than about a number. A question about how something performed
     names no quantity either, and it is not about a thing: "How did
     Si/graphene cell run 14 perform?" was answered with the entry for
     graphene. Worse than being unhelpful - a confident answer had been
     produced, so the question was never handed on to the researcher's own
     data, which was the only thing in the building that could answer it.

     Only the wordings that ask after an outcome. "How does this work" is
     not one of them and still reaches the entry, which is right. */
  const asksOutcome = /\bhow\s+(?:did|does|is|was|were|have|has)\b[^?]*\b(?:perform\w*|behav\w*|fare[ds]?|went|hold\s+up|held\s+up|turn\w*\s+out|compare[ds]?)\b|\bresults?\s+(?:of|for|from)\s+\w|\b(?:run|sample|batch|cell|trial)\s+\d+\b/
    .test(u.low);
  if (strongEnough && ((defQ && !u.wantsCalc) || !wantsNumber)
      && !(measuredHere && namesMaterial) && !asksOutcome) {
    const c = hits[0];
    // A term the library also measures gets its numbers alongside the
    // definition: "what is thermal conductivity" deserves both.
    const famForConcept = fam || matchProperty(c.title.toLowerCase());
    return { kind: "concept", question, concept: c,
      property: famForConcept ? propertyAnswer(question, u.low, famForConcept) : null,
      related: hits.slice(1, 5),
      papers: papersAbout(c.title, 4),
      measurements: measurementsAbout(c.title, 4),
      calculators: (DATA.calculators || []).filter((k) => {
        const hay = `${k.label} ${k.description}`.toLowerCase();
        return terms(c.title).some((w) => hay.includes(w));
      }).slice(0, 4) };
  }

  /* a physical property the library holds numbers for */
  if (fam) {
    const pa = propertyAnswer(question, u.low, fam);
    if (pa) return pa;
  }

  const hasFacet = Object.values(u.facets).some(Boolean);
  let rows = hasFacet ? pick(u.facets) : [];
  if (hasFacet && rows.length < 3)
    rows = pick({ partner: u.facets.partner, battery_type: u.facets.battery_type });
  if (hasFacet && rows.length < 3)
    rows = pick({ partner: u.facets.partner || undefined,
      graphene_form: u.facets.partner ? undefined : u.facets.graphene_form });

  /* comparison across material systems */
  if (u.compare && rows.length >= 6) {
    const field = (u.metrics[0] || METRICS[0])[0];
    const unit = (u.metrics[0] || METRICS[0])[1];
    const label = (u.metrics[0] || METRICS[0])[2];
    const groups = groupBy(rows, "material_system", field);
    if (groups.length >= 2)
      return { kind: "comparison", question, facets: u.facets, rows, groups: groups.slice(0, 9),
        field, unit, label };
  }

  /* how a metric has moved year on year */
  if (u.trend && rows.length >= 8) {
    const [field, unit, label] = u.metrics[0] || METRICS[0];
    const years = groupBy(rows, "year", field, 2)
      .map((g) => ({ ...g, name: String(g.name) }))
      .sort((a, b) => Number(a.name) - Number(b.name));
    if (years.length >= 3)
      return { kind: "trend", question, facets: u.facets, rows, years, field, unit, label };
  }

  /* the ordinary case: a quantity, across the matching measurements */
  if (u.metrics.length && rows.length >= 3) {
    const stats = {};
    const missing = [];
    u.metrics.forEach(([f, unit, label]) => {
      const s = metricStats(rows, f);
      if (s) stats[f] = { ...s, unit, label, field: f }; else missing.push(label);
    });
    const others = [];
    METRICS.forEach(([f, unit, label]) => {
      if (stats[f]) return;
      const s = metricStats(rows, f);
      if (s && s.n >= 3) others.push({ ...s, unit, label, field: f });
    });
    const primary = Object.values(stats)[0];
    if (primary) {
      const siblings = groupBy(DATA.rows.filter((r) =>
        (!u.facets.battery_type || r.battery_type === u.facets.battery_type)
        && (!u.facets.electrode_role || r.electrode_role === u.facets.electrode_role)
        && r.confidence !== "unverified"), "material_system", primary.field, 4).slice(0, 8);
      return { kind: "quantitative", question, facets: u.facets, rows, primary,
        secondary: others.slice(0, 5), missing, siblings };
    }
    return { kind: "quantitative", question, facets: u.facets, rows, primary: null,
      secondary: others.slice(0, 6), missing, siblings: [] };
  }

  /* a mechanism question: quote what the papers say */
  const t = terms(question);
  // Kept outside the block below so the nearest-match answer at the end can
  // show the quotations that were found but did not clear the coverage
  // floor. They are real sentences out of real papers either way; what the
  // floor decides is whether they are strong enough to be THE answer.
  let loose = [];
  // One term is enough when it is distinctive and the library demonstrably
  // covers it. "C-rate" is a single word, and a fundamental one.
  if (t.length >= 2 || (t.length === 1 && t[0].length >= 4)) {
    const freq = {};
    t.forEach((x) => { freq[x] = 0; });
    const hits = [];
    for (const p of DATA.passages) {
      const low = p.x.toLowerCase();
      const got = t.filter((x) => anyIn(low, x));
      got.forEach((x) => { freq[x] += 1; });
      // Enough of the question's terms, and close enough together to be about
      // it: a paper can mention nuclear magnetic resonance in one sentence and
      // a CVD reactor in another without being about nuclear reactors.
      if (got.length >= Math.min(2, t.length)
          && got.length / t.length >= .6
          && coversInWindow(p.x, t.flatMap(variants)) >= Math.min(2, t.length))
        hits.push({ p, n: got.length });
      if (hits.length > 300) break;
    }
    // The library must demonstrably cover the subject, not merely contain the
    // word. "Nuclear" and "reactor" each appear in under half a percent of
    // passages, as stray mentions of NMR and CVD reactors; "separator" and
    // "Raman" appear in several percent, because the field is actually about
    // them. Below the floor the honest answer is that we do not cover it.
    const floor = Math.max(8, Math.round(DATA.passages.length * COVERAGE_FLOOR));
    if (t.every((x) => freq[x] > 0)
        && Math.min(...t.map((x) => freq[x])) >= floor) {
      const rarest = t.reduce((a, b) => (freq[a] <= freq[b] ? a : b));
      const strong = hits.filter(({ p }) => anyIn(p.x.toLowerCase(), rarest))
        .sort((a, b) => b.n - a.n).slice(0, 6);
      if (strong.length >= 2)
        return { kind: "passages", question, facets: u.facets, passages: strong.map((h) => h.p) };
    }
    loose = hits.sort((a, b) => b.n - a.n).slice(0, 4).map((h) => h.p);
  }

  /* The last resort: an entry that scores well enough, whatever was asked.
   *
     It had no sense of the question at all, only of the score, and that is
     how "How did Si/graphene cell run 14 perform?" came back as the entry
     for graphene - and came back confident, so it was not handed on to the
     researcher's own data, which held the only answer. The gate on the
     branch further up had the same hole and was fixed there; this one is
     the same fault reached by a different road. */
  /* An entry that is only the quantity, where the question asked for that
     quantity OF something, is a definition standing in for a number.
     "What is the melting point of tungsten" is not answered by the entry
     for melting point: this library holds no melting points, and printing
     the definition says so in the most confident way available. A quantity
     this library does measure never reaches here - thermal conductivity,
     Young's modulus and the rest are answered by their property family
     further up - so this only ever catches the miss. */
  const definesOnly = hits.length && (() => {
    const t = hits[0].title.toLowerCase();
    const at = u.low.indexOf(t);
    return at >= 0 && /^\s*(?:of|for)\b\s*\S/.test(u.low.slice(at + t.length));
  })();
  if (hits.length && hits[0]._score >= 320 && !asksOutcome && !definesOnly) {
    const c = hits[0];
    return { kind: "concept", question, concept: c, related: hits.slice(1, 5),
      papers: papersAbout(c.title, 4), measurements: measurementsAbout(c.title, 4),
      calculators: [] };
  }

  /* No dead ends inside the subject.
   *
     Everything above either found a number, a definition or a quotation
     strong enough to stand as the answer. Where none of them did, what was
     printed was a card headed "Not in the library" - which for a question
     about this subject is both discouraging and untrue. The library holds
     824 reference entries across 26 fields and a hundred thousand papers.
     What it lacks is an extracted figure for this particular question, and
     saying that about the subject instead of about the question sends the
     reader away from a library that does cover it.

     So the nearest things it genuinely holds are gathered and shown, with
     the gap stated in the first line. Nothing here is invented and nothing
     is asserted as the answer: every entry carries its source link, every
     quotation is a sentence from a named paper, and the reader is told
     plainly that no measurement was extracted for what they asked. The
     refusal below still stands for a question that reaches none of it,
     which in practice means a question about something else. */
  /* It has to be the subject, not one shared word.
   *
     A single overlapping term scores 35 or 60 here, and on that alone "how
     do I file a UK tax return" reached Return on investment and "how do I
     build a nuclear reactor" reached Nuclear power - both of them nearby
     cards for questions this library has nothing to do with, which is the
     confident non-answer this whole file is written to avoid. A question
     actually about the subject scores in the hundreds, so the floor sits
     between the two. Two quoted passages, or a field named outright, are
     the other two ways to earn the card.

     definesOnly is excluded for the reason it exists: the entry for a
     quantity is not an answer to what that quantity is for something the
     library never measured. */
  const cq = conceptQuery(question);
  const field = domainEntry(cq);
  const strongNear = hits.length && hits[0]._score >= NEAREST_FLOOR && !definesOnly;
  const near = strongNear ? hits.slice(0, 4) : [];
  if (field && !near.some((c) => c.slug === field.slug)) near.unshift(field);
  /* The fourth way in: the question named one of the stored fields by its
     own name rather than by anything titled inside it. */
  const held = near.length ? null : domainField(cq);
  if (held) near.push(...held.entries);
  /* Quoted passages on their own are too thin a reason: the passage net
     matches on one shared word, so "the best mortgage rate" and "my code
     structure" each pulled four papers and would have been handed a card
     as though they were in scope. They count only once the question also
     named a material or a form this library actually holds. */
  const looseEnough = loose.length >= 2 && Object.values(u.facets).some(Boolean);
  if (strongNear || looseEnough || field || held) {
    return { kind: "nearest", question, facets: u.facets, rows: [],
      field: held ? held.category : null,
      entries: near.slice(0, 4), passages: loose.slice(0, 4),
      families: (DATA.property_families || []).filter((f) =>
        terms(f.label).some((x) => t.includes(x))).slice(0, 3) };
  }

  /* Nothing matched at all, and the question still speaks to this subject.
     Telling such a reader "Not in the library" states the opposite of the
     truth, so they get what the library does cover instead, by field, and
     can ask again inside it. */
  // Only where the question named a material or a form this library holds.
  // namesSomethingHere alone is one shared word, and "reactor" and "return"
  // are both titles in here now.
  if (Object.values(u.facets).some(Boolean)) {
    const byCat = new Map();
    for (const c of DATA.concepts || [])
      byCat.set(c.category, (byCat.get(c.category) || 0) + 1);
    return { kind: "nearest", question, facets: u.facets, rows: [],
      entries: [], passages: [], families: [],
      domains: [...byCat.entries()].map(([name, n]) => ({ name, n }))
        .filter((d) => d.name).sort((a, b) => b.n - a.n) };
  }

  return { kind: "refused", question, reason: "is not covered by the stored papers",
    why: "Nothing in the library matches closely enough to answer it.",
    facets: u.facets, searched: rows.length };
}

/* ── rendering an answer ────────────────────────────────── */
let refSeq = [];

/* A chart is drawn, not spelled out in a string, so the markup leaves a hole
   and the numbers wait here until the page exists to measure. Same shape as
   the citation sequence above it: an index in an attribute, a lookup after. */
let spreadSeq = [];
let askedToSee = null, diagramPlaced = false;
/* The same, for a question that asked for the structure in three dimensions
   rather than drawn flat. Null for every question that did not. */
let askedToTurn = null;
/* What the heading over that drawing says. "What that looks like" is right
   under an answer about a material and wrong under an answer about this
   tool, where there is no "that" on screen for it to refer to. */
let seeTitle = "What that looks like";
/* Kept so the spoken answer can offer one of them out loud, in the same
   words that will fetch it if the listener says them back. */
let lastFollowups = [];

function hole(kind, stats, alone) {
  spreadSeq.push({ kind, stats });
  // alone: the card around it exists for the chart, so if there is no chart
  // to draw the card goes too. Otherwise only the hole is taken out and the
  // tiles and sources beside it stay.
  return `<div class="spreadwrap" data-spread="${spreadSeq.length - 1}"${
    alone ? ` data-spread-alone="1"` : ""}></div>`;
}

/* The distribution of one measurement. */
function spreadHole(stats, alone) {
  if (!stats || !(stats.values || []).length) return "";
  return hole("spread", stats, alone);
}

/* Several groups set against each other. */
function rangeHole(items, unit, label, alone) {
  if (!items || items.length < 2) return "";
  return hole("ranges", { items, unit, label }, alone);
}

/* A picture of the material rather than of its numbers. Nothing is drawn
   for a subject nobody has written a drawing for, so this returns an empty
   string far more often than not, which is the intended behaviour. */
function diagramHole(name, data, alone) {
  if (!name || !window.Diagrams || !Diagrams.PLANS[name]) return "";
  diagramPlaced = true;
  return hole("diagram", { name, data }, alone);
}

/* Same hole, for a structure asked for in three dimensions. It waits for the
   document for the same reason every other drawing here does: it is built at
   the width it is about to occupy, and a host off the page has none. */
function solidHole(solid, params, alone) {
  if (!solid || !window.Solids || !Solids.SOLIDS[solid]) return "";
  diagramPlaced = true;
  return hole("solid", { solid, params: params || {} }, alone);
}

/* Called once the markup is in the document, because the drawing is built at
   the width it is about to occupy. A distribution it refuses to draw - fewer
   than four values, or every paper reporting the same number - takes its card
   with it rather than leaving a heading over an empty box. */
function drawSpreads(root) {
  if (!root || !window.Spread) return;
  for (const slot of root.querySelectorAll("[data-spread]")) {
    const want = spreadSeq[Number(slot.dataset.spread)];
    let drew = null;
    try {
      if (!want) drew = null;
      else if (want.kind === "diagram") {
        drew = window.Diagrams
          && Diagrams.draw(slot, want.stats.name, want.stats.data);
      } else if (want.kind === "solid") {
        drew = window.Solids && Solids.mount(slot, want.stats);
      } else if (want.kind === "ranges") {
        drew = window.Ranges && Ranges.draw(slot, want.stats);
      } else {
        drew = Spread.draw(slot, want.stats);
      }
    } catch (e) { drew = null; }
    if (!drew) (slot.dataset.spreadAlone ? slot.closest(".card") || slot : slot).remove();
    else if (want && want.kind === "diagram") offerSolid(slot, want.stats.name,
                                                         want.stats.data);
  }
}

/* ---- the offer to turn it by hand ---------------------------------------
   A flat drawing answers the question. This asks, under it and in plain
   words, whether the reader wants the same structure in three dimensions,
   and only where there is one to show: a question about a process route or
   a device stack has no lattice to turn, and the offer stays away rather
   than opening an empty box.

   It is a question, not an automatic reveal. The flat drawing is the one
   that was asked for and it keeps the top of the answer; the solid costs a
   few hundred nodes and a frame on every drag, and a reader who wanted a
   number should not have to scroll past a spinning lattice to reach it.

   The structure shown is the one the flat drawing was already about, built
   from the same lattice constants - not a second, differently-sourced
   picture that might disagree with the first. */
function offerSolid(slot, flatName, data) {
  if (!slot || !window.Solids) return;
  const solid = Solids.forFlat(flatName);
  if (!solid) return;

  /* Parameters the flat drawing was given and the solid understands by the
     same name. A stack drawn with five layers is turned with five layers;
     anything the solid does not take is left at its own default rather than
     guessed at. */
  const params = {};
  const take = (Solids.SOLIDS[solid] || {}).params || {};
  for (const k of Object.keys(take)) {
    if (data && data[k] != null) params[k] = data[k];
  }

  const row = document.createElement("div");
  row.className = "sol-offer";
  const ask = document.createElement("span");
  ask.textContent = "Want to turn this one in your hand?";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "See it in 3D";
  btn.setAttribute("aria-expanded", "false");
  const host = document.createElement("div");
  row.append(ask, btn);
  slot.appendChild(row);
  slot.appendChild(host);

  let turned = null;
  btn.addEventListener("click", () => {
    if (turned) {
      host.textContent = "";
      turned = null;
      row.classList.remove("is-open");
      btn.textContent = "See it in 3D";
      btn.setAttribute("aria-expanded", "false");
      ask.textContent = "Want to turn this one in your hand?";
      return;
    }
    try { turned = Solids.mount(host, { solid, params }); } catch (e) { turned = null; }
    if (!turned) {
      /* Nothing drawn means nothing offered. Saying so is better than a
         button that looks broken, and it should never happen: the structure
         was checked before the offer went up. */
      row.remove(); host.remove();
      return;
    }
    row.classList.add("is-open");
    btn.textContent = "Hide the 3D view";
    btn.setAttribute("aria-expanded", "true");
    ask.textContent = "Drag it to turn; scroll or pinch to zoom.";
    turned.svg.focus({ preventScroll: true });
  });
}
function refFor(row) {
  let i = refSeq.findIndex((r) => r.kind === "e" && r.row.id === row.id);
  if (i < 0) { refSeq.push({ kind: "e", row }); i = refSeq.length - 1; }
  return i + 1;
}
function refForProp(row) {
  let i = refSeq.findIndex((r) => r.kind === "r" && r.row.id === row.id);
  if (i < 0) { refSeq.push({ kind: "r", row }); i = refSeq.length - 1; }
  return i + 1;
}
function refForPassage(p) {
  let i = refSeq.findIndex((r) => r.kind === "p" && r.p.i === p.i);
  if (i < 0) { refSeq.push({ kind: "p", p }); i = refSeq.length - 1; }
  return i + 1;
}

/* Mark the figures a row claims, so the eye lands on them inside the
   sentence rather than hunting for them. */
function highlightText(quote, strings) {
  const needles = [];
  (strings || []).forEach((s) => {
    if (!s) return;
    String(s).split(/\s+/).forEach((tk) => { if (/^[\d.,]/.test(tk)) needles.push(tk.replace(/[^\d.,]/g, "")); });
  });
  const uniq = [...new Set(needles.filter((n) => n && n.length > 1))]
    .sort((a, b) => b.length - a.length);
  let html = esc(quote);
  uniq.forEach((n) => {
    const safe = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    html = html.replace(new RegExp(`(?<![\\d.])${safe}(?![\\d])`, "g"), (m) => `\u0001${m}\u0002`);
  });
  return html.replace(/\u0001/g, "<mark>").replace(/\u0002/g, "</mark>");
}

function highlight(quote, row) {
  const needles = [];
  const push = (v) => { if (v === null || v === undefined || v === "") return;
    const n = Number(v);
    needles.push(Number.isInteger(n) ? String(n) : String(+n.toFixed(2)).replace(/0+$/, "").replace(/\.$/, ""));
    needles.push(String(v).replace(/\.0+$/, "")); };
  ["specific_capacity_mah_g", "initial_capacity_mah_g", "capacity_retention_pct",
   "cycle_count", "c_rate", "first_cycle_ce_pct", "areal_loading_mg_cm2", "temperature_c"]
    .forEach((f) => push(row[f]));
  [row.capacity_as_reported, row.current_density_as_reported].forEach((s) => {
    if (s) String(s).split(/\s+/).forEach((tk) => { if (/^\d/.test(tk)) needles.push(tk); }); });
  const uniq = [...new Set(needles.filter(Boolean))].sort((a, b) => b.length - a.length);
  let html = esc(quote);
  uniq.forEach((n) => {
    const safe = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    html = html.replace(new RegExp(`(?<![\\d.])${safe}(?![\\d])`, "g"), (m) => `\u0001${m}\u0002`);
  });
  return html.replace(/\u0001/g, "<mark>").replace(/\u0002/g, "</mark>");
}

function srcCard(row, n) {
  const flags = row.flags || [];
  return `<div class="src ${row.confidence === "flagged" ? "flagged" : ""}" data-row="${row.id}">
    <div class="n">${n}</div><div>
      <div class="t">${esc(row.title || "")}</div>
      <div class="m"><span>${esc(row.journal || "")}</span><span>${row.year || ""}</span>
        <span>${esc(row.material_system || "")}</span><span>${esc(row.confidence)}</span></div>
      <div class="qt">${highlight((row.source_quote || "").slice(0, 320), row)}</div>
      ${flags.length ? `<div class="fl">&#9873; ${esc(String(flags[0]).split(":")[0].replace(/_/g, " "))}</div>` : ""}
    </div></div>`;
}

function propCard(r, n) {
  return `<div class="src ${r.confidence === "flagged" ? "flagged" : ""}" data-prow="${r.id}">
    <div class="n">${n}</div><div>
      <div class="t">${esc(r.title || "")}</div>
      <div class="m"><span>${esc(r.journal || "")}</span><span>${r.year || ""}</span>
        <span>${esc(r.material || r.graphene_form || "graphene")}</span>
        <span>${esc(r.confidence)}</span></div>
      <div class="qt">${highlightText((r.source_quote || "").slice(0, 320),
                                      [r.value_as_reported])}</div>
      ${r.flags ? `<div class="fl">&#9873; ${esc(String(r.flags).split(";")[0].replace(/_/g, " "))}</div>` : ""}
    </div></div>`;
}

function openProp(r) {
  const vals = [
    ["Property", r.property_label, 1], ["Value", `${fmt(r.value, r.value < 10 ? 3 : 1)} ${r.unit}`, 1],
    ["As the paper wrote it", r.value_as_reported],
    ["Material", r.material], ["Graphene form", r.graphene_form],
    ["Where it is used", r.application],
  ];
  openDrawer("Source", `
    <div class="m dim" style="font:450 12px var(--mono)">${esc(r.journal || "")}${r.year ? ` &middot; ${r.year}` : ""}
      &middot; ${sourceLink(r)}</div>
    <div style="font:500 15px/1.45 var(--sans);margin:8px 0 0;max-width:58ch">${esc(r.title || "")}</div>
    <h3>The sentence this row came from</h3>
    <blockquote class="quote">${highlightText(r.source_quote || "", [r.value_as_reported])}</blockquote>
    <p class="sub" style="font-size:12.5px">Read from the <b>abstract</b>.
      Confidence <b>${esc(r.confidence)}</b>. ${r.confidence === "verified"
        ? "The figure above appears in this sentence and sits inside the range this property occupies."
        : "The figure above appears in this sentence. A check flagged it; the reason is below."}</p>
    ${r.flags ? `<h3>Why it is flagged</h3><ul class="fls">${
      String(r.flags).split(";").map((f) => `<li>${esc(f.replace(/_/g, " "))}</li>`).join("")}</ul>` : ""}
    <h3>Extracted values</h3>
    <dl class="kv">${vals.filter(([, v]) => v !== null && v !== undefined && v !== "")
      .map(([k, v, s]) => `<dt>${esc(k)}</dt><dd class="${s ? "s" : ""}">${esc(v)}</dd>`).join("")}</dl>
    <h3>What this does and does not tell you</h3>
    <p class="sub" style="font-size:12.5px">One sentence of one paper, nothing averaged and nothing
      inferred. A property measured on a suspended single sheet and the same property measured on a
      polymer composite differ by three orders of magnitude and both are correct; the sentence is
      there so you can see which one you are reading.</p>`);
}

/* Every row has to lead somewhere a person can check.
   Nearly all of them carry a DOI, but about one in a thousand does not - a
   university repository deposit, a journal that never registered one - and
   the row with no DOI is not a rare one to meet: the measurements are sorted
   by size, and the largest figure in the library sits in a thesis with no
   DOI, so it is the first card anybody opens. OpenAlex has a page for every
   work it knows, which links on to the publisher, so that is the fallback and
   there is no row left that cannot be followed. */
function sourceLink(r) {
  const doi = (r.doi || "").trim();
  if (doi) {
    return `<a href="https://doi.org/${esc(doi)}" target="_blank" rel="noopener">${esc(doi)}</a>`;
  }
  const wid = (r.openalex_id || "").trim();
  if (wid) {
    return `<a href="https://openalex.org/${esc(wid)}" target="_blank" rel="noopener">`
      + `no DOI &mdash; open the record</a>`;
  }
  return '<span class="dim">no link available</span>';
}

function passageCard(p, n) {
  return `<div class="src" data-pass="${esc(p.i)}"><div class="n">${n}</div><div>
    <div class="t">${esc(p.t || "")}</div>
    <div class="m"><span>${esc(p.j || "")}</span><span>${p.y || ""}</span><span>abstract</span></div>
    <div class="qt">${esc(p.x.slice(0, 340))}&hellip;</div></div></div>`;
}

function topRows(rows, field, k = 5) {
  return rows.filter((r) => r[field] !== null)
    .sort((a, b) => (b.confidence === "verified") - (a.confidence === "verified")
      || Number(b[field]) - Number(a[field])).slice(0, k);
}

function metricCard(s) {
  return `<div class="metric"><div class="mv">${fmt(s.median, s.median < 10 ? 2 : 0)}<u>${esc(s.unit)}</u></div>
    <div class="mk">${esc(s.label)}</div>
    <div class="mr">${fmt(s.min, 0)}–${fmt(s.max, 0)}</div></div>`;
}

/* Somebody who asks to be shown something is asking it of the question, not
   of whichever shape of answer the question happens to produce. "What is the
   structure of graphene" came back as prose, which was the one branch with
   no drawing wired into it, so the picture that exists for exactly that
   question did not appear. The drawing is appended here instead, after any
   branch that wanted to place it somewhere particular has had its turn. */
/* The introduction, in the order somebody deciding whether to trust this
   needs it: what it answers from, what it will not do, and that every figure
   on screen can be opened to the sentence it was read out of. No count of
   what is held here appears in it, because no count appears anywhere. */
function aboutCard(question) {
  return window.About ? About.card(question) : "";
}

/* An answer is a reply, not a dossier.
 *
   Both engines answer the same questions and they did not look like the same
   application doing it. The agent writes a paragraph, hangs its sources on a
   disclosure and stops. The rules built a column of bordered cards - a number
   the size of a headline, the spread, the sources as a grid of cards, what
   the figures do not settle, the reference entry, the related entries, the
   related calculators - so the same question answered twice produced a chat
   reply one way and a printed report the other, and scrolling past six cards
   to reach the next question is not a conversation.

   Everything that was in those cards is still here. What changed is which of
   it is on screen when the answer arrives: the answer, in sentences, and the
   one picture that shows the spread behind it. The rest is one line away.

   FOLD marks a block as supporting rather than answering. It is a prefix on
   the string rather than a second array because every branch builds its
   blocks in order and that order is the reading order; tagging in place keeps
   it, where two arrays would have to be interleaved again by hand. */
const FOLD = "\u0000fold\u0000";
let pendingFold = "";

function assemble(blocks, a) {
  const main = [], more = [];
  for (const b of blocks) {
    const t = String(b || "");
    if (t.startsWith(FOLD)) { if (t.slice(FOLD.length).trim()) more.push(t.slice(FOLD.length)); }
    else if (t.trim()) main.push(t);
  }
  pendingFold = more.length
    ? `<details class="disclose"><summary>What this rests on
        <svg class="ic" viewBox="0 0 22 22"><use href="#i-chev"/></svg></summary>
        <div class="inner2">${more.join("")}</div></details>`
    : "";
  return leadProse(a) + main.join("");
}

/* The answer in sentences, which is the same sentences it says out loud.
 *
   Written once rather than twice on purpose. The spoken answer had to be
   written anyway, it already states the figure, the middle half and the
   caveat that the median is true of no single sample, and a screen version
   maintained separately is a screen version that disagrees with the voice by
   next month. What it leaves off is the spoken suggestion of what to ask
   next: out loud that is the only way to offer it, and in print it sits
   directly above the buttons that do the same thing. */
function leadProse(a) {
  const text = String(spokenAnswer(a, { bare: true }) || "").trim();
  if (!text) return "";
  // Two paragraphs at most. The caveat - that these are not measurements of
  // one material - is the half a reader skips, and it skips more easily out
  // of the back of a six-sentence block.
  const sent = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  const head = sent.slice(0, 2).join(" ");
  const rest = sent.slice(2).join(" ");
  return `<div class="prose"><p>${esc(head)}</p>${
    rest ? `<p>${esc(rest)}</p>` : ""}</div>`;
}

function renderAnswer(a) {
  // Cleared first: a stale list from the previous answer offered out loud
  // would be a suggestion about somebody else's question.
  lastFollowups = [];
  // Cleared before, not only after: the branch that builds it is the branch
  // that sets it, and a branch that returns without calling assemble - the
  // refusal does - would otherwise hand this answer the previous answer's
  // evidence.
  pendingFold = "";
  const out = renderAnswerBody(a);
  if (askedToTurn && !diagramPlaced) {
    /* Asked for in three dimensions, so that is what goes under the answer.
       The flat drawing is not also printed: two pictures of one structure
       read as two findings, and the solid carries the same lattice. */
    out.html += `<div class="card"><h3>Turn it in your hand</h3>`
      + solidHole(askedToTurn, null, true) + `</div>`;
  }
  if (askedToSee && !diagramPlaced) {
    out.html += `<div class="card"><h3>${esc(seeTitle)}</h3>`
      + diagramHole(askedToSee, null, true) + `</div>`;
  }
  // After the drawing, before the suggestions: a picture somebody asked to
  // see belongs with the answer, and the evidence belongs under both.
  out.html += pendingFold; pendingFold = "";
  out.html += nextQuestions(a);
  return out;
}

/* What to ask next. Every one of these has been put through the same path a
   typed question takes and came back with an answer, so none of them is a
   trap: a tool that proposes a question and then says "not in the library"
   when you take it up has spent the credibility it was building.

   This is not the row of chips that used to sit on the opening screen. That
   one was the application telling somebody what to want before they had
   asked anything. These come out of the answer in front of them. */
function nextQuestions(a) {
  /* An answer about this application offers what somebody who asked that
     particular question usually wants next. It used to offer the same four
     graphene questions under every one of them, which made three different
     questions about the tool produce three turns that looked identical from
     the kicker down - the row that was supposed to prove this is a
     conversation proving the opposite. */
  if (a.kind === "about" && window.About && About.next) {
    lastFollowups = About.next(a.question, diagramPlaced ? askedToSee : null);
    return followupRow(lastFollowups);
  }
  if (!window.Followups) return "";
  lastFollowups = Followups.suggest(a, a.question,
    { verify: buildAnswer, drawn: diagramPlaced });
  return followupRow(lastFollowups);
}

/* One renderer for both paths. The agent writes its own markup and the rules
   write theirs, and a row of suggestions built twice is a row that reads two
   different ways by next month. */
function followupRow(list) {
  if (!list || !list.length) return "";
  return `<div class="nextq"><h4>You could ask next</h4>
    <div class="nextq-row">${list.map((f, i) => `
      <button class="nextq-b${f.draws ? " draws" : ""}" style="--i:${i}"
        data-ask="${esc(f.q)}">
        ${f.draws ? `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"
            fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/></svg>` : ""}
        <span>${esc(f.q)}</span>
        ${f.why ? `<i>${esc(f.why)}</i>` : ""}</button>`).join("")}</div></div>`;
}

/* The reference entry, drawn one way wherever it appears.
 *
   It shows up in two places - as the whole of a definition answer, and under
   the figures of a property answer - and it was written out twice, which is
   how two copies of one thing drift apart. `sentences`, where given, is how
   much of the summary to show: under a measurement the entry is a footnote
   and the first two sentences are enough, while a definition answer is the
   entry and shows all of it.

   The description used to carry `margin-bottom:10px` inline, which is off
   the spacing scale and was overriding the 12px every other paragraph in
   this card already has. It is a class now and the card's own rule stands. */
function defCard(c, sentences) {
  const summary = sentences
    ? String(c.summary || "").split(/(?<=[.!?])\s+/).slice(0, sentences).join(" ")
    : c.summary;
  return `<div class="defcard"><div class="k">reference entry \u00b7 ${
    esc(c.category || "")}</div>
    <h3>${esc(c.title)}</h3>
    ${c.description ? `<p class="dim entrydesc">${esc(c.description)}</p>` : ""}
    <p>${esc(summary)}</p>
    <div class="src2">From ${esc(c.source === "wikipedia" ? "Wikipedia" : c.source || "an open source")},
      ${esc(c.licence || "")} \u00b7
      <a href="${esc(c.url)}" target="_blank" rel="noopener">read the full entry</a></div></div>`;
}

function renderAnswerBody(a) {
  /* Cleared for every question before any branch picks one, because the
     branches below return at different points and one that returns early
     would otherwise place the previous question's structure under this
     question's answer. The branch that wants one sets it. */
  askedToTurn = null;
  if (a.kind === "about") {
    refSeq = [];
    spreadSeq = [];
    diagramPlaced = false;
    /* Asked what it can draw, it draws. The answer describes three kinds of
       picture, and the shortest way to be believed about that is for one of
       them to be underneath it - which is also the right answer to "show me
       a diagram", where the words are a request and not a question about
       capability. "Can you generate images" names no subject, so the
       register has nothing to pick and the sheet itself is drawn: it is the
       one drawing that answers "what does this tool draw" on its own.
       Every other topic sets nothing, so nothing is drawn. */
    const wantsPicture = window.About && window.Diagrams
      && About.topicFor(a.question).key === "images";
    askedToSee = wantsPicture
      ? (Diagrams.pick(a.question) || "lattice") : null;
    if (wantsPicture) seeTitle = "One of the three, drawn now";
    /* The one answer that is not folded, and the one that does not get a
       paragraph in front of it. Everywhere else the card behind the
       disclosure supports an answer that is already on screen; here the card
       IS the answer - it is what shows when there is no agent to ask - so
       putting it away leaves two sentences and a line to open, and leading
       with a paragraph that says the same thing prints it twice. */
    return { html: aboutCard(a.question), refs: refSeq };
  }
  refSeq = [];
  spreadSeq = [];
  diagramPlaced = false;
  /* Set here, used by whichever branch below wants to place it itself. A
     question that asks to be shown something gets the drawing for it where
     one has been written, and nothing where one has not. */
  askedToSee = (window.Diagrams && Diagrams.pick(a.question)) || null;
  askedToTurn = (window.Solids && Solids.wantsTurned(a.question)) || null;
  /* A question that asked for three dimensions and named a structure gets
     the solid, so the flat drawing would be the same thing printed twice. */
  if (askedToTurn) askedToSee = null;
  seeTitle = "What that looks like";
  const blocks = [];

  if (a.kind === "refused") {
    /* "Not in the library" was the heading here, and it read as a door
       shut in the reader's face for anything the rules could not place.
       Only questions from outside the subject reach this card now, so it
       says that, and then says what is inside - by field, counted, from
       the data rather than from a sentence written once by hand. */
    const covered = (() => {
      const by = new Map();
      for (const c of DATA.concepts || [])
        if (c.category) by.set(c.category, (by.get(c.category) || 0) + 1);
      return [...by.entries()].sort((x, y) => y[1] - x[1]);
    })();
    blocks.push(`<div class="refusal"><h3>Outside what this covers</h3>
      <p>This question ${esc(a.reason)}. ${esc(a.why)}</p>
      <p class="dim">What is inside: measurements read out of published papers on graphene,
        alongside ${covered.reduce((n, [, k]) => n + k, 0)} reference entries across
        ${covered.length} fields${covered.length ? " — " + covered.slice(0, 8)
          .map(([n]) => esc(n)).join(", ") + " and more" : ""}. Ask inside one of those and
        the answer comes back with its source.</p>
      ${(() => {
        // Say what is actually about to happen. This used to be decided by
        // whether the agent was reachable, while the handover was decided by
        // something else, so the page could promise a second attempt that
        // never came.
        if (!worthEscalating(a))
          return `<p class="dim">Nothing in this question matches what the library
             covers, so the agent would not find it either.</p>`;
        if (myAnswer(a.question))
          return `<p class="dim">Your own data is being checked now.</p>`;
        if (agentCanTry(a.question))
          return `<p class="dim">The agent is being given the same question now; it can
             search in ways a rule cannot.</p>`;
        return `<p class="dim">The agent could search further, but it needs a model key set
             on the server before it can run.</p>`;
      })()}</div>`);
    return { html: blocks.join(""), refs: [] };
  }

  if (a.kind === "uses") {
    const most = a.groups[0].n;
    if (a.field) {
      blocks.push(FOLD + `<div class="card"><h3>${esc(a.field.title)}</h3>
        <p>${esc(a.field.summary || "")}</p>
        <p class="sub" style="margin:12px 0 0"><a href="${esc(a.field.url || "")}"
          target="_blank" rel="noopener">${esc(a.field.source || "reference")}</a>
          &middot; ${esc(a.field.licence || "")} &middot; ${esc(a.field.category || "")}</p></div>`);
    }
    /* Framed as what it is. This is only ever on screen when there was no
       agent to hand the question to, and leading it with "composite" as
       though that answered "what is graphene used for" overstated it by a
       mile: it is where published measurements are concentrated, which is a
       fact about the literature rather than about the world. */
    blocks.push(FOLD + `<div class="headline"><div class="lbl">what this library has measurements for</div>
      <div class="big">${a.groups.length}<u>areas</u></div>
      <div class="sub">across ${a.papers.toLocaleString("en-GB")} papers &middot; this is
        where the published measurements in here are concentrated, which is not the
        same as a survey of what graphene is sold for</div></div>`);

    /* A plain ranked list with a proportional bar. Counts are zero-anchored
       quantities and a bar is the right mark for them - unlike the medians
       elsewhere in here, which span orders of magnitude and are drawn as
       positions on a scale instead. One colour: the length is the whole
       message and painting the long ones differently says it twice. */
    blocks.push(FOLD + `<div class="card"><h3>Where the measurements are</h3>
      <ul class="uses">${a.groups.map((g, i) => `<li style="--i:${i}">
        <div class="u-h"><b>${esc(g.name)}</b>
          <span class="u-n">${g.n.toLocaleString("en-GB")}</span></div>
        <div class="u-bar"><i style="width:${Math.max(2, (g.n / most) * 100)}%"></i></div>
        <div class="u-m">${esc(g.measured.join(" \u00b7 "))}</div></li>`).join("")}</ul>
      <p class="sub" style="margin:16px 0 0">Counted from what each paper said it
        measured its sample on, so this is what the literature in here studies rather
        than what graphene could in principle be used for. The properties under each
        are the ones measured most often there.</p></div>`);
    return { html: assemble(blocks, a), refs: refSeq };
  }

  if (a.kind === "concept") {
    const c = a.concept;
    blocks.push(FOLD + defCard(c));

    /* A definition of a thing nobody has seen is a definition they cannot
       use. The drawing is chosen from what was asked and what the entry is
       about, and there is none for most entries, which is correct: a
       picture appears here only where one was written for this subject. */
    /* Unless the question asked to be shown a structure that only exists
       here in three dimensions. The entry's own prose is searched for a
       drawing as well as the question, which is right for most entries and
       wrong for this one: "show me a carbon nanotube" against a definition
       that says "a tube made of carbon" finds the flat lattice, and a
       honeycomb sheet under the word nanotube is a picture of a different
       object. The solid goes in instead, placed by the caller. */
    const picture = askedToTurn
      ? null
      : Diagrams.pick(`${a.question} ${c.title} ${c.description || ""}`);
    if (picture) {
      blocks.push(`<div class="card"><h3>What that looks like</h3>
        ${diagramHole(picture, { groups: [] }, true)}</div>`);
    }

    if (a.property) {
      const pr = a.property, f = pr.family, s = pr.stats;
      blocks.push(`<div class="card"><h3>What this library measures it at</h3>
        <div class="pstat"><div><b>${sig(s.median)}</b><u>${esc(f.unit)}</u>
            <span>median across the measurements</span></div>
          <div><b>${sig(s.p25)}&ndash;${sig(s.p75)}</b><u>${esc(f.unit)}</u>
            <span>middle half</span></div>
          <div><b>${sig(s.min)}&ndash;${sig(s.max)}</b><u>${esc(f.unit)}</u>
            <span>full range, ${pr.papers} papers</span></div></div>
        ${spreadHole({ ...s, unit: f.unit, label: f.label.toLowerCase(),
                       flagged: pr.flagged })}
        ${rangeHole(pr.byApp.map((g) => ({ name: g.name, value: g.median,
            n: g.n, p25: g.p25, p75: g.p75 })), f.unit,
            `${f.label} by what it was measured on`)}
        <div class="srcs" style="margin-top:14px">${pr.top.slice(0, 3)
          .map((r) => propCard(r, refForProp(r))).join("")}</div>
        <p class="sub" style="margin:12px 0 0">Measured on very different things. A suspended
          sheet and a polymer composite are both graphene and sit orders of magnitude apart.</p></div>`);
    }
    if (a.measurements.length) {
      blocks.push(FOLD + `<div class="card"><h3>What the measurements say about this</h3>
        <div class="srcs">${a.measurements.map((r) => srcCard(r, refFor(r))).join("")}</div></div>`);
    }
    if (a.papers.length) {
      blocks.push(FOLD + `<div class="csec"><h3>Papers in the library on this</h3>
        ${a.papers.map((p) => `<button class="cpaper" data-pass="${esc(p.i)}">
          <b>${esc(p.t || "")}</b><span>${esc(p.j || "")} \u00b7 ${p.y || ""}</span></button>`).join("")}</div>`);
    }
    if (a.calculators.length) {
      blocks.push(FOLD + `<div class="csec"><h3>Related calculators</h3><div class="crel">
        ${a.calculators.map((k) => `<button data-calc="${esc(k.name)}">${esc(k.label)}</button>`).join("")}
        </div></div>`);
    }
    if (a.related.length) {
      blocks.push(FOLD + `<div class="csec"><h3>Related entries</h3><div class="crel">
        ${a.related.map((r) => `<button data-concept="${esc(r.slug)}">${esc(r.title)}</button>`).join("")}
        </div></div>`);
    }
    return { html: assemble(blocks, a), refs: refSeq };
  }

  if (a.kind === "calculation") {
    const c = a.calc;
    blocks.push(`<div class="headline"><div class="lbl">${esc(c.name.replace(/_/g, " "))}</div>
      <div class="big">${fmt(c.result, 2)}<u>${esc(c.unit)}</u></div>
      <div class="sub"><b>${esc(c.formula)}</b></div>
      <div class="sub">${Object.entries(c.inputs).map(([k, v]) =>
        `${esc(k.replace(/_/g, " "))} = ${fmt(v, 3)}`).join(" &middot; ")}</div></div>`);
    if (a.context) {
      const pct = a.context.values.filter((v) => v <= (a.calc.inputs.capacity_mah_g || 0)).length
        / a.context.n * 100;
      blocks.push(FOLD + `<div class="card"><h3>How that input compares with the library</h3>
        ${spreadHole({ ...a.context, unit: "mAh/g", label: "specific capacity",
          mark: a.calc.inputs.capacity_mah_g
            ? { value: a.calc.inputs.capacity_mah_g, label: "yours" } : null }, true)}
        <p class="sub" style="margin:12px 0 0">Across the measurements of
          ${esc(subject(a.facets))}, the median is <b>${fmt(a.context.median, 0)} mAh/g</b>.
          ${a.calc.inputs.capacity_mah_g ? `Your ${fmt(a.calc.inputs.capacity_mah_g, 0)} mAh/g sits above
          ${fmt(pct, 0)}% of them.` : ""}</p></div>`);
    }
    blocks.push(FOLD + `<div class="gap">This figure comes from the formula above, not from any
      paper. The library is used only for the comparison.</div>`);
    return { html: assemble(blocks, a), refs: [] };
  }

  /* What is held, where nothing held was strong enough to be the answer.
     The first line says what is missing, so none of this reads as a claim
     to have answered the question. */
  if (a.kind === "nearest") {
    const domains = a.domains || [];
    const bits = [];
    if (a.entries.length) bits.push(`${a.entries.length} reference `
      + `${a.entries.length === 1 ? "entry" : "entries"}`);
    if (a.passages.length) bits.push(`${a.passages.length} `
      + `${a.passages.length === 1 ? "paper" : "papers"}`);
    blocks.push(FOLD + `<div class="prose"><p>${a.field
      ? `That names a whole field rather than one entry. The library holds
         ${(DATA.concepts || []).filter((c) => c.category === a.field).length} reference
         entries under <b>${esc(a.field)}</b>, the ${a.entries.length} broadest of them
         below, each carrying the source it was taken from. Name one of them, or a
         property, and the answer gets specific.`
      : bits.length
      ? `No measurement was extracted for exactly that question. The library does
         hold ${esc(bits.join(" and "))} on it, below, and the agent can read
         further than these rules can.`
      : `The rules found no close match for that wording. These are the fields the
         library covers; ask inside one of them, or let the agent take the question
         as it stands.`}</p></div>`);
    if (domains.length) {
      blocks.push(`<div class="card"><h3>What the library covers</h3>
        <p>${domains.map((d) => `${esc(d.name)} <span class="dim">${d.n}</span>`)
          .join(" &middot; ")}</p>
        <p class="sub" style="margin:12px 0 0">Reference entries per field, each one
          carrying the source it was taken from. Measurements sit alongside them under
          Properties and Measurements.</p></div>`);
    }
    if (a.entries.length) {
      blocks.push(`<div class="card"><h3>${a.field
        ? `Entries under ${esc(a.field)}` : "Closest entries in the knowledge base"}</h3>
        <ul class="abt">${a.entries.map((c) => {
          const first = String(c.summary || "").split(". ")[0];
          return `<li><b>${esc(c.title)}</b>${c.category
            ? ` <span class="dim">&middot; ${esc(c.category)}</span>` : ""}<br>
            ${esc(first)}${first.endsWith(".") ? "" : "."}
            ${c.url ? ` <a href="${esc(c.url)}" target="_blank" rel="noopener">source</a>` : ""}
            </li>`;
        }).join("")}</ul></div>`);
    }
    if (a.families.length) {
      blocks.push(`<div class="card"><h3>Measured properties that touch this</h3>
        <p>${a.families.map((f) => `${esc(f.label)} (${f.n || 0})`).join(" &middot; ")}</p>
        <p class="sub" style="margin:12px 0 0">Ask for one of these by name and the
          numbers come back with their spread.</p></div>`);
    }
    if (a.passages.length) {
      blocks.push(`<div class="srcs">${a.passages.map((pp) =>
        passageCard(pp, refForPassage(pp))).join("")}</div>`);
    }
    return { html: assemble(blocks, a), refs: refSeq };
  }

  if (a.kind === "passages") {
    blocks.push(FOLD + `<div class="prose"><p>No comparable numbers were extracted for this question.
      ${a.passages.length} papers discuss it directly, quoted below exactly as written.</p></div>`);
    blocks.push(`<div class="srcs">${a.passages.map((p) =>
      passageCard(p, refForPassage(p))).join("")}</div>`);
    return { html: assemble(blocks, a), refs: refSeq };
  }

  const papers = new Set(a.rows.map((r) => r.openalex_id)).size;
  const flagged = a.rows.filter((r) => r.confidence === "flagged").length;
  const years = a.rows.map((r) => r.year).filter(Boolean);

  if (a.kind === "comparison") {
    const items = a.groups.map((g, i) => ({ name: g.name, value: g.median, n: g.n,
      p25: g.p25, p75: g.p75, highlight: i === 0 }));
    const best = a.groups[0];
    blocks.push(FOLD + `<div class="headline"><div class="lbl">highest median ${esc(a.label)}</div>
      <div class="big txt">${esc(best.name)}</div>
      <div class="sub"><b>${fmt(best.median, 1)} ${esc(a.unit)}</b> across ${best.n} measurements
        &middot; middle half ${fmt(best.p25, 0)}–${fmt(best.p75, 0)}</div></div>`);
    blocks.push(`<div class="card"><h3>Median ${esc(a.label)} by material system</h3>
      ${rangeHole(items, a.unit, `Median ${a.label} by material system`, true)}
      <p class="sub" style="margin:12px 0 0">Only systems with three or more measurements are
        shown.</p></div>`);
    const cites = a.groups.slice(0, 4).flatMap((g) =>
      topRows(a.rows.filter((r) => r.material_system === g.name), a.field, 1));
    blocks.push(FOLD + `<div class="srcs">${cites.map((r) => srcCard(r, refFor(r))).join("")}</div>`);
    blocks.push(FOLD + gapBlock(a, papers, flagged, years));
    return { html: assemble(blocks, a), refs: refSeq };
  }

  if (a.kind === "trend") {
    const pts = a.years.map((y) => ({ name: y.name, value: y.median, n: y.n }));
    const first = pts[0], last = pts[pts.length - 1];
    const change = ((last.value - first.value) / first.value) * 100;
    blocks.push(FOLD + `<div class="headline"><div class="lbl">${esc(a.label)}, ${first.name} to ${last.name}</div>
      <div class="big">${change >= 0 ? "+" : ""}${fmt(change, 0)}<u>%</u></div>
      <div class="sub">median moved from <b>${fmt(first.value, 0)}</b> to
        <b>${fmt(last.value, 0)} ${esc(a.unit)}</b></div></div>`);
    blocks.push(`<div class="card"><h3>Median ${esc(a.label)} by publication year</h3>
      ${trendline(pts, a.unit, `Median ${a.label} by year`)}
      <p class="sub" style="margin:12px 0 0">Each point is the median of that year's
        measurements. A year with few papers moves a long way on little evidence.</p></div>`);
    blocks.push(FOLD + `<div class="srcs">${topRows(a.rows, a.field, 4)
      .map((r) => srcCard(r, refFor(r))).join("")}</div>`);
    blocks.push(FOLD + gapBlock(a, papers, flagged, years));
    return { html: assemble(blocks, a), refs: refSeq };
  }

  if (a.kind === "property") {
    const f = a.family, s = a.stats;
    const scope = a.application ? ` in ${a.application}s` : a.material ? ` for ${a.material}` : "";
    /* One median over every shape of sample is true of none of them. Where
       the library can tell them apart and they disagree by more than a
       factor of three, that is said before the figure rather than left for
       a reader to find further down - spokenAnswer works it out with
       spreadCaveat and leads with it, on screen and out loud both. */
    /* No headline here any more. It carried the median, the middle half,
       the full range and the two caveats, and every one of those is now in
       the sentences above it - printed twice, once the size of a poster.
       Its one remaining job was a spread slot reading data-spread="property",
       which indexes nothing in spreadSeq, so drawSpreads has been deleting
       it on arrival for as long as it has existed. `split` and `ends` are
       still read below. */

    /* The shape of the sample before what it was built for: a sheet and a
       composite differ by orders of magnitude, and an application only
       differs because of which shapes it tends to use. */
    const right = a.byForm.length >= 2
      ? `<div class="card"><h3>What shape the sample was in</h3>
          ${rangeHole(a.byForm.map((g) => ({ name: g.name, value: g.median,
             n: g.n, p25: g.p25, p75: g.p75 })), f.unit,
             `${f.label} by the shape of the sample`, true)}
          <p class="sub" style="margin:12px 0 0">Read from how each paper described its
            own sample, so a paper that did not say sits in none of these rows. A single
            suspended sheet and the same material in a polymer are both graphene and are
            not the same measurement.</p></div>`
      : a.byApp.length >= 2
      ? `<div class="card"><h3>By what it was measured on</h3>
          ${rangeHole(a.byApp.map((g) => ({ name: g.name, value: g.median,
             n: g.n, p25: g.p25, p75: g.p75 })), f.unit,
             `${f.label} by what it was measured on`, true)}
          <p class="sub" style="margin:12px 0 0">A single suspended sheet and the same material
            in a polymer sit orders of magnitude apart. Group before comparing.</p></div>`
      : `<div class="card"><h3>The highest reported</h3>
          <table class="mini"><tbody>${a.top.map((r) => `<tr>
            <th>${esc((r.title || r.material || "graphene").slice(0, 58))}${
              (r.title || "").length > 58 ? "&hellip;" : ""}
              <span class="dim" style="display:block;font:450 10.5px var(--mono)">${
                esc([r.material, r.application, r.year].filter(Boolean).join(" \u00b7 "))}</span></th>
            <td class="num">${sig(r.value)}
            <span class="dim">${esc(f.unit)}</span></td></tr>`).join("")}</tbody></table></div>`;

    blocks.push(`<div class="grid2">
      <div class="card"><h3>How the measurements are spread</h3>
        ${spreadHole({ ...s, unit: f.unit, label: f.label.toLowerCase(),
                       flagged: a.flagged }, true)}</div>
      ${right}</div>`);

    if (askedToSee === "forms" && a.byForm.length >= 2) {
      blocks.push(`<div class="card"><h3>The same carbon, four ways</h3>
        ${diagramHole("forms", { groups: a.byForm.map((g) => ({
            form: g.form, median: sig(g.median), n: g.n, unit: f.unit })) }, true)}</div>`);
    }

    if (a.byForm.length >= 2 && a.byApp.length >= 2) {
      blocks.push(FOLD + `<div class="card"><h3>By what it was measured on</h3>
        ${rangeHole(a.byApp.map((g) => ({ name: g.name, value: g.median,
           n: g.n, p25: g.p25, p75: g.p75 })), f.unit,
           `${f.label} by what it was measured on`, true)}
        <p class="sub" style="margin:12px 0 0">A different question from the one above:
          what the material was for, rather than what shape it was in.</p></div>`);
    }

    blocks.push(FOLD + `<div class="srcs">${a.top.slice(0, 4)
      .map((r) => propCard(r, refForProp(r))).join("")}</div>`);
    /* What the quantity is, under what it measured. A question naming a
       material and a property is answered with the figures - but a reader
       who does not know the quantity needs telling, and until now the entry
       was either the entire answer or thrown away. Below the measurements,
       where somebody who wanted it can find it and somebody who did not has
       already had their answer. */
    if (a.concept) {
      const c = a.concept;
      blocks.push(FOLD + defCard(c, 2));
    }
    blocks.push(FOLD + `<div class="gap"><h3>What this does not settle</h3><p>
      ${a.flagged ? `${a.flagged} of these were flagged by a check and are excluded from the
        figures above; they stay visible under Measurements. ` : ""}Every figure was read from one
      sentence of one abstract, so the measurement conditions &mdash; temperature, sample
      thickness, whether the sheet was suspended or supported &mdash; are only whatever that
      sentence happened to state. Open any card to read it.</p></div>`);
    return { html: assemble(blocks, a), refs: refSeq };
  }

  /* quantitative */
  const p = a.primary;
  if (p) {
    // Said in the sentences above, the same as a property answer.
    blocks.push(`<div class="grid2">
      <div class="card"><h3>How the measurements are spread</h3>
        ${spreadHole({ values: p.values, min: p.min, max: p.max, median: p.median,
                       p25: p.p25, p75: p.p75, unit: p.unit, label: p.label,
                       flagged }, true)}</div>
      <div class="card"><h3>Conditions reported alongside</h3>
        <div class="metrics">${a.secondary.length ? a.secondary.map(metricCard).join("")
          : `<p class="sub" style="margin:0">These papers report no other conditions.</p>`}</div></div>
    </div>`);
    if (a.siblings.length >= 2) {
      const here = subject(a.facets);
      const items = a.siblings.map((g) => ({ name: g.name, value: g.median, n: g.n,
        p25: g.p25, p75: g.p75,
        highlight: !!(a.facets.partner
          && g.name.toLowerCase().includes(String(a.facets.partner).toLowerCase())) }));
      blocks.push(`<div class="card"><h3>Set against other material systems</h3>
        ${rangeHole(items, p.unit, `Median ${p.label} across material systems`, true)}
        <p class="sub" style="margin:12px 0 0">The lit rows are the systems matching
          ${esc(here)}.</p></div>`);
    }
  } else {
    // "I found matching measurements, but none of them state the figure you
    // asked for" is the first thing on screen now, in words.
    if (a.secondary.length) blocks.push(FOLD + `<div class="card"><h3>What these papers do report</h3>
      <div class="metrics">${a.secondary.map(metricCard).join("")}</div></div>`);
  }
  const field = p ? p.field : "specific_capacity_mah_g";
  blocks.push(FOLD + `<div class="srcs">${topRows(a.rows, field, 5)
    .map((r) => srcCard(r, refFor(r))).join("")}</div>`);
  blocks.push(FOLD + gapBlock(a, papers, flagged, years));
  return { html: assemble(blocks, a), refs: refSeq };
}

function gapBlock(a, papers, flagged, years) {
  const bits = [];
  bits.push("Drawn from measurements read out of published papers");
  if (years.length) bits.push(`published <b>${Math.min(...years)}–${Math.max(...years)}</b>`);
  if (flagged) bits.push("some flagged by an automated check and kept, not hidden");
  let s = bits.join(", ") + ".";
  if (a.missing && a.missing.length)
    s += ` These papers do not state <b>${a.missing.map(esc).join(", ")}</b>.`;
  s += ` Nothing here is estimated: an absent value means the paper never gave one.`;
  return `<div class="gap">${s}</div>`;
}

/* Index everything that should arrive in sequence, measure each line so it
   can draw itself, and run the headline figure up to its value. */
function animateBlocks(root) {
  if (!root) return;
  stagger(root, ".src");
  stagger(root, ".metric");
  root.querySelectorAll("svg.chart").forEach((svg) => {
    svg.querySelectorAll(".bar").forEach((b, i) => b.style.setProperty("--i", i));
    svg.querySelectorAll("path[data-draw]").forEach((p) => {
      try { p.style.setProperty("--len", p.getTotalLength()); } catch (e) { /* no layout */ }
    });
  });
  const big = root.querySelector(".headline .big");
  if (big) {
    const first = big.firstChild;
    if (first && first.nodeType === 3) {
      const raw = first.textContent.trim().replace(/,/g, "");
      const value = Number(raw);
      if (Number.isFinite(value)) {
        const decimals = (raw.split(".")[1] || "").length;
        const span = document.createElement("span");
        big.replaceChild(span, first);
        countUp(span, value, decimals);
      }
    }
  }
}

/* ── views ──────────────────────────────────────────────── */
/* On a phone the filter rail took the top two hundred pixels and the
   explainer took everything below it, so a screen of measurements opened on
   no measurements. Both fold, and both say so, and neither folds on a
   screen with room for them. */
function foldForPhone() {
  const phone = window.matchMedia("(max-width:780px)").matches;
  const view = document.querySelector(".view:not([hidden]):not(.peeling)");
  if (!view) return;

  const rail = view.querySelector(".rail");
  if (rail) {
    let t = view.querySelector(".railtoggle");
    if (!t) {
      t = document.createElement("button");
      t.type = "button";
      t.className = "btn railtoggle";
      t.setAttribute("aria-expanded", "false");
      t.addEventListener("click", () => {
        const open = rail.classList.toggle("folded") === false;
        t.setAttribute("aria-expanded", String(open));
        t.textContent = open ? "Hide filters" : "Filters";
      });
      const head = view.querySelector(".pane-h");
      if (head) head.appendChild(t);
    }
    rail.classList.toggle("folded", phone);
    t.textContent = phone ? "Filters" : "Hide filters";
    t.setAttribute("aria-expanded", String(!phone));
  }

  for (const primer of view.querySelectorAll(".primer")) {
    let more = primer.querySelector(".foldmore");
    if (!more) {
      more = document.createElement("button");
      more.type = "button";
      more.className = "lnk foldmore";
      more.addEventListener("click", () => {
        const open = primer.classList.toggle("folded") === false;
        more.textContent = open ? "Less" : "What this screen holds";
        more.setAttribute("aria-expanded", String(open));
      });
      primer.appendChild(more);
    }
    primer.classList.toggle("folded", phone);
    more.textContent = "Less";
    more.setAttribute("aria-expanded", String(!phone));
    // Folded, the bar itself opens it - a one-line heading with a chevron
    // is obviously a thing to press, and a link underneath it is not.
    if (!primer.dataset.tapWired) {
      primer.dataset.tapWired = "1";
      primer.addEventListener("click", (ev) => {
        if (!primer.classList.contains("folded")) return;
        if (ev.target.closest(".primer-x")) return;
        primer.classList.remove("folded");
        more.setAttribute("aria-expanded", "true");
      });
    }
  }
}

window.matchMedia("(max-width:780px)").addEventListener("change", foldForPhone);

/* Every dot that meant "something is happening" becomes the structure. */
function hexspinAll(root) {
  if (!window.HexSpin) return;
  for (const el of (root || document).querySelectorAll("[data-hexspin]")) {
    const live = el.classList.contains("live");
    const svg = HexSpin.replace(el);
    if (svg) {
      svg.removeAttribute("data-hexspin");
      svg.classList.toggle("live", live);
    }
  }
}

/* One mark in the sidebar, put where the chosen section is. It does not
   travel: changing section is not an event. */
function markSection(v) {
  const nav = document.querySelector(".snav");
  if (!nav) return;
  let mark = nav.querySelector(".snav-mark");
  if (!mark) {
    mark = document.createElement("i");
    mark.className = "snav-mark";
    mark.setAttribute("aria-hidden", "true");
    nav.appendChild(mark);
    nav.classList.add("has-mark");
  }
  const on = nav.querySelector('.sitem[aria-selected="true"]');
  if (!on || !on.offsetHeight) { mark.classList.remove("on"); return; }
  mark.style.setProperty("--y",
    Math.round(on.offsetTop + (on.offsetHeight - mark.offsetHeight) / 2) + "px");
  mark.classList.add("on");
}

function show(v) {
  document.querySelectorAll(".sitem").forEach((t) =>
    t.setAttribute("aria-selected", String(t.dataset.view === v
      || (v === "concept" && t.dataset.view === "explore"))));
  document.querySelectorAll(".view").forEach((s) => { s.hidden = s.dataset.view !== v; });
  if (v === "calculator" && !calcsBuilt) buildCalcs($("calcq").value);
  if (v === "explore") paintExplore($("exq").value);
  if (v === "notebook") paintNotebook();
  if (v === "sources" && !$("sb").children.length) paintSources();
  if (v === "evidence" && !$("gb").children.length) reload();
  if (v === "properties") paintProps($("prq").value);
  if (v === "mydata") paintMine();
  if (v === "brief") paintBrief();
  foldForPhone();
  hexspinAll();
  syncAppBar();

  // Say in plain words what the screen is, before the data arrives.
  // .mid for the single-column screens; .pane for the two that carry a filter
  // rail beside them, where prepending to the section would break the row.
  const section = document.querySelector(`.view[data-view="${v}"]`);
  if (section) mountPrimer(v, section.querySelector(".mid")
                              || section.querySelector(".pane") || section);

  /* Last, and it has to be last. Peeling puts the section being left back
     on screen - it cannot animate while it is display:none - and every
     helper above asks for "the view that is not hidden" to decide what to
     fold and what to explain. Run before them, this folded the screen the
     reader was leaving and left the one they chose with its filter rail
     stacked above the data: on a 320px phone the first measurement ended
     up three and a half thousand pixels down the page. */
  markSection(v);
}
document.querySelectorAll(".sitem").forEach((t) =>
  t.addEventListener("click", () => show(t.dataset.view)));

/* ── ask flow ───────────────────────────────────────────── */
let busy = false;
function traceFor(a) {
  const s = [];
  s.push(["Parsing the question", Object.entries(a.facets || {}).filter(([, v]) => v)
    .map(([, v]) => v).join(", ") || "no material named", ""]);
  if (a.kind === "refused" && a.reason !== "is not covered by the stored papers")
    s.push(["Checking scope", "outside what measurements can answer", ""]);
  else if (a.kind === "concept") {
    s.push(["Searching the knowledge base", a.concept.title, "match"]);
    if (a.property)
      s.push(["Searching property measurements", a.property.family.label.toLowerCase(),
        `${a.property.stats.n}`]);
    s.push(["Linking papers and measurements", "",
      `${a.papers.length + a.measurements.length}`]);
  }
  else if (a.kind === "calculation")
    s.push(["Running the calculation", a.calc.name.replace(/_/g, " "),
      `${fmt(a.calc.result, 2)} ${a.calc.unit}`]);
  else if (a.kind === "property")
    s.push(["Identifying the property", a.family.label.toLowerCase(), a.family.unit],
      ["Searching property measurements",
        a.application || a.material || "all of graphene", `${a.stats.n}`],
      ["Grouping before comparing", "median per application", `${a.byApp.length}`],
      ["Collecting source sentences", "one per cited number", ""]);
  else if (a.kind === "passages")
    s.push(["Searching measurements", "no numeric match", "0"],
      ["Reading paper abstracts", "keyword match", ""]);
  else if (a.kind === "nearest")
    s.push(["Searching measurements", "no numeric match", "0"],
      ["Searching the knowledge base", "nearest entries", `${a.entries.length}`],
      ["Reading paper abstracts", "nearest passages", `${a.passages.length}`]);
  else if (a.kind === "refused")
    s.push(["Searching measurements", "no close match", ""],
      ["Reading paper abstracts", "no close match", ""]);
  else {
    s.push(["Searching measurements", subject(a.facets), ""]);
    if (a.kind === "comparison") s.push(["Grouping by material system", "median per group", ""]);
    if (a.kind === "trend") s.push(["Grouping by publication year", "median per year", ""]);
    if (a.kind === "quantitative" && a.primary)
      s.push(["Computing the spread", a.primary.label, ""]);
    if (a.kind === "quantitative" && a.siblings && a.siblings.length)
      s.push(["Comparing with other systems", "median per system", ""]);
    s.push(["Collecting source sentences", "one per cited number", ""]);
  }
  return s;
}

/* What shape of answer did the question ask for?
   Instant picks its branch from whatever it can match, so it will answer "why
   do silicon anodes crack" with a table of capacities and think it has
   succeeded. Recording the shape that was asked for lets the handoff see the
   difference between an answer and a near miss. */
const MECHANISM = new RegExp([
  "^\\s*(?:why|how (?:does|do|can|is|are)|what (?:causes?|limits?|makes|happens|prevents?|drives?))\\b",
  "\\b(?:mechanism|degrad\\w*|why does|why do|reason(?:s)? (?:for|behind)|root cause)\\b",
  "\\b(?:is|are) .{0,40}\\b(?:safe|toxic|stable|viable|practical|harmful|reversible)\\b",
].join("|"), "i");

/* "What is the best electrolyte for lithium-sulfur" opens like a definition
   and is nothing of the kind: it asks for a judgement across the evidence,
   which is exactly what rules cannot do and the agent can. */
const JUDGEMENT = /\b(?:best|better|worst|optimal|ideal|most (?:suitable|promising|effective|stable)|which .{0,30}\b(?:should|is better|performs better))\b/i;

function wantedKind(question) {
  const u = understand(question);
  if (u.blocked) return "blocked";
  if (u.wantsCalc) return "number";
  if (JUDGEMENT.test(question)) return "judgement";
  if (MECHANISM.test(question)) return "mechanism";
  if (u.metrics.length || u.compare || u.trend) return "number";
  if (isDefinitional(question)) return "definition";
  return "open";
}

/* The one the rest of the app calls. */
function build(question) {
  const a = buildAnswer(question);
  a.wanted = wantedKind(question);
  return a;
}

/* ── handing a question from one engine to the other ─────
   Instant answers by rule and never costs anything; the agent can plan, call
   fifteen tools and reach things a rule cannot. Neither is strictly better, so
   when one comes back empty the other gets a turn automatically.

   Two rules keep this from becoming a loop or a waste:
   - a handed-over run never hands back (the `from` flag), so the worst case is
     one attempt each;
   - a question refused as outside the remit - advice, prices, predictions -
     is NOT escalated. The agent is held to the same rule and would refuse it
     too, so passing it on would spend a model call to arrive at the same
     answer, and invites the agent to answer something it should not. */

/* The same normalisation the server uses for its answer cache, so a stored
   question is recognised whatever the spacing or trailing punctuation. */
function normQ(s) {
  return String(s || "").trim().toLowerCase()
    .replace(/\s+/g, " ").replace(/[?!.,;:'"]+$/, "").trim();
}

/* The library's own vocabulary: every word that appears in a reference entry
   title or category, a compound name, a property label, or one of the facet
   values the measurements are indexed by. A question that touches none of it
   is not a near miss, it is a different subject - and the agent, which is
   held to the same library, would refuse it too. */
/* Words that carry no subject. Kept short on purpose: this list only has to
   stop a question being judged on-subject because it contains "the". */
const STOPWORDS = new Set([
  "and", "the", "for", "with", "from", "into", "its", "are", "was", "were",
  "this", "that", "not", "non", "other", "per", "than", "used", "use", "uses",
  "based", "type", "types", "general", "related", "using", "via", "their",
  "high", "low", "new", "novel", "toward", "towards", "study", "studies",
  "review", "role", "between", "what", "which", "where", "when", "who", "whom",
  "how", "why", "does", "did", "can", "could", "should", "would", "will",
  "have", "has", "had", "been", "being", "there", "here", "about", "also",
  "more", "most", "much", "many", "some", "any", "all", "one", "two", "both",
  "you", "your", "yours", "our", "ours", "they", "them", "then", "them",
  "get", "got", "make", "made", "take", "give", "tell", "say", "said",
  "good", "best", "better", "worse", "worst", "big", "small", "long", "short",
  "world", "cup", "game", "games", "team", "won", "win", "year", "years",
  "day", "days", "week", "month", "time", "times", "people", "person",
  "like", "want", "need", "know", "think", "work", "works", "way", "ways",
  "thing", "things", "part", "parts", "kind", "sort", "each", "every",
]);

/* What subjects this library actually covers.
   The first version built this from metadata alone - reference entry titles,
   compound names, property labels, facet values - which came to 465 words and
   missed plenty of real subject matter. "Is pulmonary inflammation a risk" is
   a graphene toxicity question and matched none of it.

   Paper titles are a far better model of the subject, because they are the
   subject: 37,000 of them, written by the field about itself. A word has to
   appear in at least two of them to count, which drops one-off proper nouns
   and typos. Built once, in about twenty milliseconds. */
let DOMAIN_TERMS = null;
function domainTerms() {
  if (DOMAIN_TERMS) return DOMAIN_TERMS;
  const set = new Set();
  const add = (s) => String(s || "").toLowerCase().split(/[^a-z0-9]+/)
    .forEach((w) => { if (w.length >= 3 && !STOPWORDS.has(w)) set.add(w); });
  (DATA.concepts || []).forEach((c) => { add(c.title); add(c.category); });
  (DATA.compounds || []).forEach((c) => add(c.name));
  (DATA.property_families || []).forEach((f) => {
    add(f.label); (f.aliases || []).forEach(add);
  });
  Object.values(DATA.facets || {}).forEach((list) =>
    (list || []).forEach((v) => add(v.value)));

  const seen = new Map();
  (DATA.passages || []).forEach((p) => {
    String(p.t || "").toLowerCase().split(/[^a-z0-9]+/).forEach((w) => {
      if (w.length < 4 || STOPWORDS.has(w)) return;
      seen.set(w, (seen.get(w) || 0) + 1);
    });
  });
  seen.forEach((n, w) => { if (n >= 2) set.add(w); });

  DOMAIN_TERMS = set;
  return set;
}

function mentionsDomain(question) {
  const terms = domainTerms();
  return String(question).toLowerCase().split(/[^a-z0-9]+/)
    .some((w) => w.length >= 3 && !STOPWORDS.has(w) && terms.has(w));
}

/* Can the agent actually attempt this question? With a model key, anything.
   Without one it can only replay what it has already researched, so there is
   no point handing it something it will refuse for want of a key. */
function agentCanTry(question) {
  if (AGENT.available) return true;
  if (!AGENT.replay) return false;
  const q = normQ(question);
  return (AGENT.saved || []).some((s) => normQ(s.question) === q);
}

/* Did Instant actually answer the question, or did it merely produce
   something? These are different, and the first version of this handoff
   conflated them: it escalated only on an outright refusal, and Instant
   almost never refuses. It answers "why do silicon anodes crack" with a
   capacity table and "how much does graphene strengthen epoxy" with quoted
   prose, both of which look like answers and are not.

   So the test is whether the shape of the answer matches the shape of the
   question. Out-of-remit stays un-escalated: that is a decision the agent is
   held to as well, not a miss. */
const NUMERIC_KINDS = ["quantitative", "comparison", "trend", "calculation", "property"];

function worthEscalating(a) {
  if (a.wanted === "blocked") return false;        // the agent would refuse too

  /* A question about this tool goes to the agent, always.
   *
   * The rules can recognise that somebody is asking about the tool rather
   * than about graphene, and that is the whole of what they can do: every
   * such question gets the one card, because one card is what a rule has.
   * So "what do you do" and "what are your capabilities" and "can you read
   * my PDF" and "how recent is this" all came back as the same block of
   * text, which reads as a tool that has not understood the question -
   * exactly the impression this card was added to prevent.
   *
   * The agent has describe_self and can answer the question that was asked.
   * Where there is no agent to ask, the handover falls through and the card
   * is painted after all, which is the branch that already exists. */
  if (a.kind === "about") return true;

  if (a.kind === "refused") {
    if (a.reason === "could not be computed") return true;
    /* Nothing matched. This used to hand over only when the question named
     * something the library covers, on the reasoning that the agent would
     * spend a call to reach the same refusal.
     *
     * It reaches a different one. "Not in the library" is the right answer
     * to "what is the capacity of lithium titanate" and the wrong answer to
     * "who is the prime minister of India" - the second is not a gap in the
     * library, it is a question that was never about the library, and
     * answering it with a dead-end card about stored papers makes the tool
     * look broken rather than focused. The agent can say what it knows in a
     * sentence and point back at what this is for, which is what a person
     * sitting at the desk would do. */
    return a.reason === "is not covered by the stored papers";
  }

  /* Where the measurements are is not what the material is for.
   *
   * "What are the real world applications of graphene" was answered with a
   * count of the column recording what each sample was measured on - twelve
   * areas, composite at the top - and that is a true and useful thing that
   * is not what was asked. Somebody asking about real world applications is
   * asking about the world, not about which corner of it this corpus
   * happens to cover, and leading with the word "composite" tells them
   * close to nothing.
   *
   * Worse, answering it at all stopped the question going anywhere else.
   * The agent has fifteen tools, this library among them, and can give the
   * broad answer grounded in it; blocking that to print a column count is
   * the same mistake as the dead-end card, made by something that looks
   * more like an answer.
   *
   * So it hands over. Where there is no agent to hand to, the handover
   * falls through and this is painted after all - which is the branch that
   * already exists for exactly that - and it is framed as what it is. */
  if (a.kind === "uses") return true;

  // Quoted passages are not an answer, whatever was asked. This branch exists
  // for when the rules found nothing to extract, and it says so on screen:
  // "No comparable numbers were extracted for this question." Instant is
  // reporting its own failure, so it always goes to the agent, which reads
  // the same papers and writes the answer out of them.
  if (a.kind === "passages") return true;

  // The rules found the neighbourhood but not the answer, which is the
  // clearest case there is for handing over: the agent reads the same
  // entries and the same papers and can write the answer out of them.
  if (a.kind === "nearest") return true;

  // Asked for a figure and got a definition, or a table with no figure in it.
  if (a.wanted === "number") {
    if (a.kind === "concept") return true;
    if (a.kind === "quantitative" && !a.primary) return true;
    return false;
  }

  // Asked why, or which is better. Numbers do not answer either.
  if (a.wanted === "mechanism" || a.wanted === "judgement") {
    return NUMERIC_KINDS.includes(a.kind) || a.kind === "concept";
  }

  return false;
}

/* Say which near miss triggered the handoff, in the reader's terms. */
function escalationReason(a) {
  if (a.kind === "about") {
    return "That is a question about this tool, and the agent can answer the "
         + "one actually asked.";
  }
  if (a.kind === "refused") {
    if (a.reason === "could not be computed")
      return "The rules could not work that calculation out.";
    // Two different misses wearing one sentence. Saying "nothing in the
    // stored papers matched" about a question that was never about the
    // stored papers is the dead-end card again, in smaller type.
    return mentionsDomain(a.question)
      ? "Nothing in the stored papers matched closely enough by rule."
      : "That is outside what the library holds, so the agent is taking it.";
  }
  if (a.wanted === "mechanism") {
    return "That asks why something happens, and rules can only match and count.";
  }
  if (a.wanted === "judgement") {
    return "That asks which is better, which needs weighing rather than matching.";
  }
  if (a.kind === "passages") {
    return "The papers discuss this, but the rules extracted no answer from them.";
  }
  if (a.kind === "nearest") {
    return "The rules found what the library holds nearby, but not the answer itself.";
  }
  if (a.wanted === "number") {
    return "The rules found the subject but not the figure asked for.";
  }
  return "The rules could not answer this one.";
}

/* The toggle has to show which engine is actually running. When Instant hands
   a question to the agent, the agent is what is working - leaving the Instant
   pill lit tells the reader the opposite of what is happening. setMode's own
   guard is skipped here because the handoff has already established that the
   engine can run; this only reflects a decision that has been made. */
function syncMode(mode) {
  MODE = mode;
  document.querySelectorAll(".mode").forEach((bt) =>
    bt.setAttribute("aria-checked", String(bt.dataset.mode === mode)));
  const hint = $("hint");
  if (!hint) return;
  hint.textContent = mode === "agent"
    ? (AGENT.replay
        ? `Replaying ${AGENT.saved.length} researched questions, step by step. Free.`
        : `Plans its own steps across ${AGENT.tools} tools. Slower, costs a little.`)
    : "Rules only. Instant and free.";
}

/* Nothing on screen names whoever is doing the thinking. Error text comes
   straight back from a supplier and happily says so - "groq: model
   openai/gpt-oss-120b is decommissioned" - so anything shown to a reader
   goes through here first. It takes out supplier names and the
   maker/model slugs they use, and leaves the sentence otherwise intact. */
const SUPPLIERS = /\b(openai|anthropic|groq|together|mistral|cohere|deepseek|gemini|google|azure|bedrock|ollama|meta-llama|llama|gpt|claude|qwen)\b[-\w.\/:]*/gi;
function plainError(text) {
  return String(text || "")
    .replace(SUPPLIERS, "the service")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/* What you asked, set apart from what came back.
 *
 * A thread of research answers all set the same way reads as one long
 * document, and a reader scrolling back up cannot find where their own
 * question ended and the reply began. So the question is a bubble, sitting
 * on the right, which is where the thing a person typed sits in every
 * messaging application anybody has used.
 *
 * The answer does not get a bubble, and this is the one place the chat
 * metaphor is refused on purpose: these replies carry charts, tables of
 * measurements and panels of sources, and a column narrow enough to read as
 * a speech balloon is a column too narrow to put a distribution in. It gets
 * a mark on the left instead, and the full width it needs. Side and width
 * carry the difference; nothing has to be read to see it.
 */
function youSaid(question) {
  // The rule goes here rather than on the answer itself, because what sits
  // between them - the folded audit trail, the agent's steps - belongs to
  // the reply and read as part of the question when the line was below it.
  return `<div class="q"><div class="qbub">${esc(question)}</div></div>`
    + `<div class="areply" aria-hidden="true"></div>`;
}

/* One line, in the tense it is happening in.
 *
 * What was here was a banner at the head of a second turn, reading "Trying
 * the agent instead." - present tense, and it never changed. So after the
 * agent had answered, the thread still said it was trying, above an answer
 * that had arrived minutes ago. Worse, the attempt that failed was painted
 * first as a full card, with a Save to notebook button, a source count and
 * four questions to ask next: every piece of furniture that belongs to an
 * answer, hung on something that was not one.
 *
 * A question is asked once and should read as one exchange, so the handover
 * now happens inside the same turn and says so in a line: what is being done
 * while it is being done, and what was done once it is finished. The record
 * of the attempt is not lost - the trail beside it lists every step the
 * rules took - but a dead end stops being dressed as a result.
 */
/* What a stream that stopped mid-answer is called, so the one place that
   retries and the one that explains can agree about it. */
const DROPPED = "The connection dropped before the answer arrived.";

const HANDOVER = {
  agent: { now: "Looking further.",
           then: "Researched further, because the library had no answer by rule." },
  mine: { now: "Checking the data you added.",
          then: "Answered from the data you added." },
  /* Coming back from the agent, the line has to say that the agent was
     tried and did not finish. "Answered from the library." reads as a
     choice; a reader on a dropped connection sees the fallback, assumes
     it is the answer the tool meant to give, and concludes the tool is
     wrong. It was tried, it failed, and saying so is the difference
     between a worse answer and an apparently broken one. */
  instant: { now: "The agent could not finish. Falling back to the library.",
             then: "The agent could not finish, so this is what the library has." },
};

function handover(turn, to, why) {
  if (!turn) return null;
  let el = turn.querySelector(".handover");
  if (!el) {
    el = document.createElement("div");
    el.className = "handover";
    const mark = turn.querySelector(".areply");
    if (mark) mark.after(el); else turn.prepend(el);
  }
  const say = HANDOVER[to] || HANDOVER.agent;
  el.dataset.done = "0";
  el.innerHTML = `<span class="ho-i" aria-hidden="true"></span>`
    + `<span class="ho-t"><b>${esc(say.now)}</b>${
        why ? ` ${esc(plainError(why))}` : ""}</span>`;
  return el;
}

/* Past tense, once there is an answer under it. */
function handoverDone(turn, to) {
  const el = turn && turn.querySelector(".handover");
  if (!el) return;
  const say = HANDOVER[to] || HANDOVER.agent;
  el.dataset.done = "1";
  el.innerHTML = `<span class="ho-i" aria-hidden="true"></span>`
    + `<span class="ho-t">${esc(say.then)}</span>`;
}

async function ask(question, opts = {}) {
  if (busy || !question.trim()) return;
  // A question typed before the library landed is held, not refused:
  // somebody who typed it has already waited once.
  if (READY) { try { await READY; } catch (e) { return; } }
  // Spoken follow-ups refer to whatever was asked last, including a question
  // that was typed rather than said.
  if (!opts.from) VOICE.lastQuestion = question;
  busy = true;
  $("send").disabled = true;
  $("chips").hidden = true;
  working(true);

  /* The turn the question was asked in, not a new one. A question is asked
     once and reads as one exchange; opening a second block for the second
     attempt is what put three answer-shaped cards in the thread for one
     question. */
  let turn = opts.into || null;
  if (turn) {
    turn.querySelector(".out").innerHTML = "";
    /* A turn handed over from the agent may have had its working panels
       taken out, so the pieces this needs are put back rather than
       assumed: reaching for a .research that is no longer there threw on
       appendChild and left the answer unpainted and the box disabled. */
    const out = turn.querySelector(".out");
    if (!turn.querySelector(".research")) {
      out.insertAdjacentHTML("beforebegin",
        `<div class="research" aria-hidden="true"></div>`);
    }
    if (!turn.querySelector(".trace")) {
      out.insertAdjacentHTML("beforebegin",
        `<details class="trace"><summary class="trace-h">How it got there</summary>
         <div class="tl"></div></details>`);
    }
    // Coming back from the agent, the line names where the answer came from
    // in the end; coming from the library it was set before this was called.
    if (opts.from === "agent") handover(turn, "instant", opts.why || "");
  } else {
    turn = document.createElement("div");
    turn.className = "turn";
    turn.innerHTML = youSaid(question)
      + `<div class="research" aria-hidden="true"></div>
        <details class="trace"><summary class="trace-h">How it got there</summary>
        <div class="tl"></div></details>
      <div class="out"></div>`;
    $("thread").appendChild(turn);
    turn.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  hexspinAll(turn);

  const a = build(question);

  /* Say it now, not after the screen has finished. The trace below reveals
     one step every 130ms on purpose, which is worth watching and is dead
     air to listen to: measured on a throttled phone it was most of the
     943ms between hearing a question and the first word of the answer.
     The one thing the voice must not do is say an answer that is about to
     be replaced, so it waits when the library came up short and the
     question is about to be escalated. */
  const mayEscalate = !opts.from && worthEscalating(a);
  if (!mayEscalate) voiceAfterAnswer(spokenAnswer(a));

  /* While it is working, one structure turning and what it is doing in
     plain lines. The row of tool names and counts is the audit trail and
     belongs with the answer, folded, not in front of somebody waiting. */
  const steps = traceFor(a);
  const stage = window.ResearchAnim
    ? ResearchAnim.create(turn.querySelector(".research"), {
        first: steps[0] ? steps[0][0] : null,
        onSay: (line) => { if (window.VStage && VStage.isOpen()) VStage.step(line); } })
    : null;
  const list = turn.querySelector(".tl");
  for (let i = 0; i < steps.length; i++) {
    const [w, d, n] = steps[i];
    const row = document.createElement("div");
    row.className = "tr";
    row.innerHTML = `<span class="d"></span><span class="w">${esc(w)}${d ? ` <b>${esc(d)}</b>` : ""}</span>
      <span class="n">${esc(n)}</span>`;
    list.appendChild(row);
    if (i > 0) {
      if (stage) stage.step(w);
      if (window.VStage && VStage.isOpen()) VStage.step(w);
    }
    /* Forty milliseconds, not a hundred and thirty. The reveal was theatre
       and it was half a second of somebody waiting for an answer that was
       already computed. */
    await new Promise((r) => setTimeout(r, 40));
  }
  if (stage) stage.done();
  const researchEl = turn.querySelector(".research");
  if (researchEl) researchEl.remove();

  /* Painted only if it is going to stand. Where a handover is already
     decided, what goes on screen is the handover line and nothing else:
     a Save to notebook button, a source count and four questions to ask
     next are the furniture of an answer, and this is not one yet. */
  if (mayEscalate) {
    handover(turn, "agent", escalationReason(a));
    const why = escalationReason(a);
    if (await askMine(question, why, turn)) { $("ask").focus(); busy = false;
      $("send").disabled = false; working(false); return; }
    if (agentCanTry(question)) {
      /* Out loud, the mode toggle is not something anybody can see, and
         flipping it sends the next thing they say to the other engine
         too. Escalating answers this question; it does not move house. */
      if (!VOICE.on) syncMode("agent");
      busy = false; $("send").disabled = false;
      return askAgent(question, { from: "instant", why, into: turn });
    }
    /* Nowhere to hand over to after all - no data of their own and no
       agent - so the first answer stands and is painted now. Getting this
       branch wrong turns a visible dead end into a blank reply, which is
       worse than the card it replaces. */
    const ho = turn.querySelector(".handover");
    if (ho) ho.remove();
    voiceAfterAnswer(spokenAnswer(a));
  }

  const { html, refs } = renderAnswer(a);
  const out = turn.querySelector(".out");
  const mine = a.kind === "refused" ? "" : myStrip(question);
  out.innerHTML = html + mine + `<div class="acts">
    <button class="btn" data-save>Save to notebook</button>
    ${API ? `<button class="btn" data-live="${esc(question)}">Search live literature</button>`
          : ""}
    <span class="dim">${refs.length} source${refs.length === 1 ? "" : "s"}</span></div>`;
  drawSpreads(out);
  // Past tense now there is an answer under it, where a handover happened.
  if (opts.from) handoverDone(turn, opts.from === "agent" ? "instant" : "agent");
  animateBlocks(out);
  // The trail is a <details> now: it opens itself if anybody wants it.

  out.querySelector("[data-save]").addEventListener("click", (e) => {
    saveNote(question, out.innerText.slice(0, 900), refs.length);
    e.target.textContent = "Saved"; e.target.disabled = true;
  });
  const strip = out.querySelector(".minestrip");
  if (strip) strip.addEventListener("click", (e) => {
    const card = e.target.closest("[data-id],[data-prid]");
    if (!card) return;
    const id = card.dataset.id || card.dataset.prid;
    const row = myRows().find((r) => r.id === id) || myProps().find((r) => r.id === id);
    if (row) { if (row.property_key) openProp(row); else openRow(row); }
  });
  busy = false; $("send").disabled = false; working(false);

  /* The handover used to be decided here, after the dead end had already
     been painted as a card. It is decided before the paint now - see
     above - which is the whole of the fix: the only thing that reaches the
     screen is the one that is going to stand. */
  $("ask").focus();
}

$("thread").addEventListener("click", (e) => {
  const r = e.target.closest("[data-row]");
  if (r) { const row = DATA.rows.find((x) => String(x.id) === r.dataset.row);
    if (row) openRow(row); return; }
  const pr = e.target.closest("[data-prow]");
  if (pr) { const row = (DATA.properties || []).find((x) => String(x.id) === pr.dataset.prow);
    if (row) openProp(row); return; }
  const p = e.target.closest("[data-pass]");
  if (p) { const pa = DATA.passages.find((x) => x.i === p.dataset.pass);
    if (pa) openPassage(pa); }
});

const ta = $("ask");
ta.addEventListener("input", () => { ta.style.height = "auto";
  ta.style.height = Math.min(ta.scrollHeight, 170) + "px"; });
ta.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("form").requestSubmit(); } });
$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = ta.value.trim(); if (!q) return;
  ta.value = ""; ta.style.height = "auto";
  (MODE === "agent" ? askAgent : ask)(q);
});

const CHIPS = [
  "What is graphene?",
  "What thermal conductivity do graphene composites reach?",
  "What capacity do silicon graphene anodes reach in lithium-ion batteries?",
  "Sheet resistance of graphene transparent electrodes",
  "What is the Young's modulus of graphene?",
  "Compare material systems on capacity in lithium-ion anodes",
  "Water permeance of graphene oxide membranes",
  "An electrode at 1200 mAh/g and 3.7 V \u2014 what is the energy density?",
  "Explain chemical vapor deposition",
  "How has capacity changed by year for graphene anodes?",
];

/* ── drawer ─────────────────────────────────────────────── */
/* An overlay that vanishes on close feels broken however well it opened, so
   the exit is animated too and the element is hidden only once it finishes.
   The timeout is the fallback for reduced motion, where no animation runs. */
function closeOverlay(el, backdrop) {
  if (el.hidden || el.dataset.closing) return;
  el.dataset.closing = "1";
  el.classList.add("closing"); backdrop.classList.add("closing");
  let done = false;
  const finish = () => {
    if (done) return; done = true;
    el.hidden = true; backdrop.hidden = true;
    el.classList.remove("closing"); backdrop.classList.remove("closing");
    delete el.dataset.closing;
  };
  el.addEventListener("animationend", finish, { once: true });
  setTimeout(finish, 320);
}

function openDrawer(title, html) {
  $("dt").textContent = title; $("db").innerHTML = html;
  $("bd").hidden = false; $("drawer").hidden = false;
  $("drawer").classList.remove("closing"); $("bd").classList.remove("closing");
  stagger($("db"), ".src, mark");
  $("dclose").focus();
}
const closeDrawer = () => closeOverlay($("drawer"), $("bd"));
$("dclose").addEventListener("click", closeDrawer);
$("bd").addEventListener("click", closeDrawer);

function openRow(r) {
  const vals = [
    ["Material system", r.material_system, 1], ["Graphene form", r.graphene_form, 1],
    ["Electrode role", r.electrode_role, 1], ["Chemistry", r.battery_type, 1],
    ["Specific capacity", r.specific_capacity_mah_g !== null ? `${fmt(r.specific_capacity_mah_g, 2)} mAh/g` : null],
    ["As the paper wrote it", r.capacity_as_reported],
    ["Initial capacity", r.initial_capacity_mah_g !== null ? `${fmt(r.initial_capacity_mah_g, 2)} mAh/g` : null],
    ["Current density", r.current_density_ma_g !== null ? `${fmt(r.current_density_ma_g, 2)} mA/g` : null],
    ["As the paper wrote it", r.current_density_as_reported],
    ["C-rate", r.c_rate !== null ? `${fmt(r.c_rate, 2)} C` : null],
    ["Cycles", fmt(r.cycle_count)],
    ["Capacity retention", r.capacity_retention_pct !== null ? `${fmt(r.capacity_retention_pct, 2)} %` : null],
    ["First-cycle efficiency", r.first_cycle_ce_pct !== null ? `${fmt(r.first_cycle_ce_pct, 2)} %` : null],
    ["Voltage window", r.voltage_window_v], ["Electrolyte", r.electrolyte],
    ["Temperature", r.temperature_c !== null ? `${fmt(r.temperature_c, 1)} °C` : null],
    ["Areal loading", r.areal_loading_mg_cm2 !== null ? `${fmt(r.areal_loading_mg_cm2, 2)} mg/cm2` : null],
  ];
  openDrawer("Source", `
    <div class="m dim" style="font:450 12px var(--mono)">${esc(r.journal || "")}${r.year ? ` &middot; ${r.year}` : ""}
      &middot; ${sourceLink(r)}</div>
    <div style="font:500 15px/1.45 var(--sans);margin:8px 0 0;max-width:58ch">${esc(r.title || "")}</div>
    <h3>The sentence this row came from</h3>
    <blockquote class="quote">${highlight(r.source_quote || "", r)}</blockquote>
    <p class="sub" style="font-size:12.5px">Read from the <b>${esc(r.source_section || "abstract")}</b>.
      Confidence <b>${esc(r.confidence)}</b>. ${r.confidence === "verified"
        ? "Every number above appears in this sentence and passed all automated checks."
        : "Every number above appears in this sentence. A check flagged it; the reason is below."}</p>
    ${(r.flags || []).length ? `<h3>Why it is flagged</h3><ul class="fls">${
      (r.flags || []).map((f) => { const [k, ...rest] = String(f).split(":");
        return `<li>${esc(k.replace(/_/g, " "))}<span>${rest.length ? ": " + esc(rest.join(":")) : ""}</span></li>`;
      }).join("")}</ul>` : ""}
    <h3>Extracted values</h3>
    <dl class="kv">${vals.filter(([, v]) => v !== null && v !== undefined && v !== "")
      .map(([k, v, s]) => `<dt>${esc(k)}</dt><dd class="${s ? "s" : ""}">${esc(v)}</dd>`).join("")}</dl>
    <h3>What the checks cannot tell you</h3>
    <p class="sub" style="font-size:12.5px">They test physical plausibility, internal arithmetic,
      group outliers and unit sanity. They cannot tell whether a plausible number was measured
      under the conditions this row claims, cannot catch a paper that is itself wrong, and cannot
      judge whether a comparison is scientifically fair. Read the sentence.</p>`);
}

function openPassage(p) {
  openDrawer("Paper", `
    <div class="dim" style="font:450 12px var(--mono)">${esc(p.j || "")}${p.y ? ` &middot; ${p.y}` : ""}
      ${p.d ? ` &middot; <a href="https://doi.org/${esc(p.d)}" target="_blank" rel="noopener">${esc(p.d)}</a>` : ""}</div>
    <div style="font:500 15px/1.45 var(--sans);margin:8px 0 0;max-width:58ch">${esc(p.t || "")}</div>
    <h3>Abstract, as stored</h3><blockquote class="quote">${esc(p.x)}</blockquote>
    <p class="sub" style="font-size:12.5px">No measurement was extracted from this paper for the
      question asked. The text is shown unchanged so you can judge it yourself.</p>`);
}

/* ── evidence table ─────────────────────────────────────── */
const BHUE = { "lithium-ion": "var(--c1)", "sodium-ion": "var(--c2)", "lithium-sulfur": "var(--c3)" };
const FHUE = { rGO: "var(--c1)", "graphene oxide": "var(--c2)", graphene: "var(--c3)" };
const hue = (m, k) => m[k] || "var(--c0)";

/* How complete a measurement's record is. Sorting by capacity alone put the
   biggest numbers first, and the biggest numbers are where theoretical
   ceilings and computed predictions collect - three of the first five cards
   were one of those. The extractor now refuses them, but the ordering was
   still wrong on its own terms: a figure with its material, its current and
   its cycle count named is worth more to a reader than a bare large number,
   and should be what the screen opens on. Capacity remains one click away. */
const documented = (r) =>
  (r.material_system ? 3 : 0)
  + (r.current_density_ma_g !== null || r.c_rate !== null ? 2 : 0)
  + (r.cycle_count !== null ? 2 : 0)
  + (r.capacity_retention_pct !== null ? 1 : 0)
  + (r.first_cycle_ce_pct !== null ? 1 : 0)
  + (r.voltage_window_v ? 1 : 0)
  + (r.specific_capacity_mah_g !== null ? 1 : 0);

const T = { filters: { confidence: "verified" }, sort: "documented",
  dir: "desc", rows: [], total: 0, off: 0, lim: 60, capMax: 1, loading: false,
  layout: "cards" };

const COLS = [
  ["material_system", "Material", "", (r) =>
    `<span class="chip"><i class="dot" style="background:${hue(FHUE, r.graphene_form)}"></i>${esc(r.material_system || "-")}</span>`],
  ["battery_type", "Chemistry", "", (r) => r.battery_type
    ? `<span class="chip"><i class="dot" style="background:${hue(BHUE, r.battery_type)}"></i>${esc(r.battery_type)}</span>` : NR],
  ["electrode_role", "Role", "", (r) => esc(r.electrode_role || "") || NR],
  ["specific_capacity_mah_g", "Capacity", "num", (r) => {
    if (r.specific_capacity_mah_g === null) return NR;
    const v = Number(r.specific_capacity_mah_g);
    const pct = Math.max(2, Math.min(100, v / T.capMax * 100));
    const q = v > 2000 ? "q4" : v > 1000 ? "q3" : v > 400 ? "q2" : "q1";
    return `<span class="barcell"><span>${fmt(v, 1)}<span class="u">mAh/g</span></span>
      <span class="minibar ${q}" aria-hidden="true"><i style="width:${pct}%"></i></span></span>`; }],
  ["current_density_ma_g", "Current", "num", (r) => r.current_density_ma_g === null ? NR
    : `${fmt(r.current_density_ma_g, 1)}<span class="u">mA/g</span>`],
  ["c_rate", "Rate", "num", (r) => r.c_rate === null ? NR : `${fmt(r.c_rate, 2)}<span class="u">C</span>`],
  ["cycle_count", "Cycles", "num", (r) => r.cycle_count === null ? NR : fmt(r.cycle_count)],
  ["capacity_retention_pct", "Retention", "num", (r) => r.capacity_retention_pct === null ? NR
    : `${fmt(r.capacity_retention_pct, 1)}<span class="u">%</span>`],
  ["first_cycle_ce_pct", "First-cycle CE", "num", (r) => r.first_cycle_ce_pct === null ? NR
    : `${fmt(r.first_cycle_ce_pct, 1)}<span class="u">%</span>`],
  ["year", "Year", "num", (r) => r.year ? String(r.year) : NR],
  ["title", "Paper", "", (r) => `${r.confidence === "flagged"
    ? '<span style="color:var(--flag)" title="Flagged">&#9873;</span> ' : ""}${esc(r.title || "")}`],
];

function head() {
  $("gh").innerHTML = COLS.map(([k, l, c]) => {
    const on = T.sort === k;
    return `<th class="${c}" data-k="${k}" tabindex="0" role="columnheader"${
      on ? ` aria-sort="${T.dir === "desc" ? "descending" : "ascending"}"` : ""}>${esc(l)}${
      on ? `<span class="ar">${T.dir === "desc" ? "↓" : "↑"}</span>` : ""}</th>`;
  }).join("");
  $("gh").querySelectorAll("th").forEach((th) => {
    const go = () => { if (T.sort === th.dataset.k) T.dir = T.dir === "desc" ? "asc" : "desc";
      else { T.sort = th.dataset.k; T.dir = "desc"; } reload(); };
    th.addEventListener("click", go);
    th.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
  });
}

function keep(r, f) {
  const t = (s) => String(s || "").toLowerCase();
  if (f.confidence && r.confidence !== f.confidence) return false;
  if (f.material && !t(r.material_system).includes(t(f.material))) return false;
  if (f.graphene_form && r.graphene_form !== f.graphene_form) return false;
  if (f.electrode_role && r.electrode_role !== f.electrode_role) return false;
  if (f.battery_type && r.battery_type !== f.battery_type) return false;
  if (f.year_min != null && !(r.year >= f.year_min)) return false;
  if (f.year_max != null && !(r.year <= f.year_max)) return false;
  if (f.capacity_min != null && !(r.specific_capacity_mah_g >= f.capacity_min)) return false;
  if (f.capacity_max != null && !(r.specific_capacity_mah_g <= f.capacity_max)) return false;
  if (f.cycles_min != null && !(r.cycle_count >= f.cycles_min)) return false;
  if (f.q) { const s = t(f.q);
    if (!(t(r.title).includes(s) || t(r.source_quote).includes(s) || t(r.material_system).includes(s))) return false; }
  return true;
}

const sorted = (rows) => rows.slice().sort((a, b) => {
  if (T.sort === "documented") {
    const s = documented(b) - documented(a);
    // Ties broken by capacity, so the best-recorded big numbers lead.
    return s !== 0 ? s
      : (b.specific_capacity_mah_g || 0) - (a.specific_capacity_mah_g || 0);
  }
  const d = T.dir === "desc" ? -1 : 1, x = a[T.sort], y = b[T.sort];
  if (x === null || x === undefined) return 1;
  if (y === null || y === undefined) return -1;
  return typeof x === "string" ? d * x.localeCompare(y) : d * (x - y);
});

function reload() {
  T.off = 0; T.rows = [];
  $("gb").innerHTML = ""; $("mcards").innerHTML = "";
  head(); more();
}

/* One measurement as something a person can read, rather than a row of cells.
   The dense table is still a click away for anyone who wants it. */
function mcard(r, i) {
  const cond = [];
  if (r.current_density_ma_g !== null) cond.push(`${fmt(r.current_density_ma_g, 0)} mA/g`);
  if (r.c_rate !== null) cond.push(`${fmt(r.c_rate, 2)} C`);
  if (r.cycle_count !== null) cond.push(`${fmt(r.cycle_count)} cycles`);
  if (r.capacity_retention_pct !== null) cond.push(`${fmt(r.capacity_retention_pct, 0)}% kept`);
  if (r.first_cycle_ce_pct !== null) cond.push(`${fmt(r.first_cycle_ce_pct, 0)}% first cycle`);
  const headline = r.specific_capacity_mah_g !== null
    ? `${fmt(r.specific_capacity_mah_g, 0)}<u>mAh/g</u>`
    : (r.capacity_retention_pct !== null
        ? `${fmt(r.capacity_retention_pct, 0)}<u>% retained</u>` : `<span class="nr">no headline figure</span>`);
  return `<button class="mcard ${r.confidence === "flagged" ? "fl" : ""}${
      r.mine ? " mine" : ""}" style="--i:${i}" data-id="${r.id}">
    ${r.mine ? `<span class="mtag">yours</span>` : ""}
    <div class="mhead">${r.material_system
        ? `<span class="mmat">${esc(r.material_system)}</span>` : ""}
      <span class="mchem">${esc(r.battery_type || "chemistry not stated")}${
        r.electrode_role ? " \u00b7 " + esc(r.electrode_role) : ""}</span></div>
    <div class="mbig">${headline}</div>
    ${cond.length ? `<div class="mcond">${cond.map((c) =>
      `<span class="mchip">${esc(c)}</span>`).join("")}</div>` : ""}
    <div class="mpaper">${esc(r.title || "")}</div>
    <div class="mmeta"><span>${esc(r.journal || "")}</span><span>${r.year || ""}</span>
      ${r.confidence === "flagged"
        ? `<span class="mflag">&#9873; flagged</span>` : `<span>verified</span>`}</div>
  </button>`;
}

function setLayout(mode) {
  T.layout = mode;
  document.querySelectorAll("[data-grid]").forEach((b) =>
    b.setAttribute("aria-checked", String(b.dataset.grid === mode)));
  $("mcards").hidden = mode !== "cards";
  $("mtable").hidden = mode !== "table";
  $("mnote").innerHTML = mode === "cards"
    ? `Each card is one measurement, taken from one sentence of one paper. Click it
       to read that sentence. <button class="lnk" id="more">What the checks cover</button>`
    : `Every number was read from one sentence of one paper. An empty cell means the
       paper did not state the value.
       <button class="lnk" id="more">What the checks cover</button>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-grid]");
  if (b) setLayout(b.dataset.grid);
  const card = e.target.closest(".mcard");
  if (card) { const r = DATA.rows.find((x) => String(x.id) === card.dataset.id);
    if (r) openRow(r); }
});

function more() {
  if (T.loading) return; T.loading = true;
  const all = sorted(DATA.rows.filter((r) => keep(r, T.filters)));
  T.total = all.length;
  if (!T.off) { const top = all.find((r) => r.specific_capacity_mah_g !== null);
    T.capMax = Math.max(400, top ? Number(top.specific_capacity_mah_g) : 400); }
  const page = all.slice(T.off, T.off + T.lim);
  T.rows.push(...page); T.off += page.length;
  $("mcards").insertAdjacentHTML("beforeend", page.map((r, i) => mcard(r, i)).join(""));
  $("gb").insertAdjacentHTML("beforeend", page.map((r) =>
    `<tr class="${r.confidence === "flagged" ? "fl" : ""}" data-id="${r.id}" tabindex="0">${
      COLS.map(([, , c, f]) => `<td class="${c}">${f(r)}</td>`).join("")}</tr>`).join(""));
  $("rc").textContent = T.total === 1 ? "One measurement" : "Measurements";
  $("rd").textContent = T.total ? "" : "nothing matches these filters";
  $("ge").hidden = T.total !== 0;
  $("mtable").hidden = T.layout !== "table";
  $("mcards").hidden = T.layout !== "cards";
  if (!T.total) $("ge").innerHTML = `<strong>No measurements match these filters.</strong>
    Clear the narrowest one first — capacity range and minimum cycles exclude the most rows,
    because many papers do not state them.`;
  T.loading = false;
}

$("gw").addEventListener("scroll", (e) => {
  const el = e.target;
  if (el.scrollTop + el.clientHeight > el.scrollHeight - 420 && T.rows.length < T.total) more();
});
$("gb").addEventListener("click", (e) => {
  const tr = e.target.closest("tr");
  if (tr) { const r = DATA.rows.find((x) => String(x.id) === tr.dataset.id); if (r) openRow(r); } });
$("gb").addEventListener("keydown", (e) => {
  const tr = e.target.closest("tr"); if (!tr) return;
  if (e.key === "Enter") { e.preventDefault();
    const r = DATA.rows.find((x) => String(x.id) === tr.dataset.id); if (r) openRow(r); }
  if (e.key === "ArrowDown" && tr.nextElementSibling) { e.preventDefault(); tr.nextElementSibling.focus(); }
  if (e.key === "ArrowUp" && tr.previousElementSibling) { e.preventDefault(); tr.previousElementSibling.focus(); }
});

const FL = { confidence: "Confidence", battery_type: "Chemistry", graphene_form: "Graphene form",
  electrode_role: "Electrode role", material_system: "Material system" };
const FP = { confidence: "confidence", battery_type: "battery_type", graphene_form: "graphene_form",
  electrode_role: "electrode_role", material_system: "material" };

function paintFacets() {
  Object.keys(FL).forEach((k) => {
    const host = $("f-" + k); if (!host) return;
    const items = (((DATA || {}).facets || {})[k] || [])
      .slice(0, k === "material_system" ? 18 : 12);
    host.innerHTML = `<h3>${esc(FL[k])}</h3>` + items.map((it) => {
      const col = k === "battery_type" ? hue(BHUE, it.value) : k === "graphene_form" ? hue(FHUE, it.value)
        : k === "confidence" ? (it.value === "flagged" ? "var(--flag)" : "var(--c0)") : null;
      return `<button class="fi" data-f="${k}" data-v="${esc(it.value)}" aria-pressed="${
        String(T.filters[FP[k]] === it.value)}">${col ? `<i class="dot" style="background:${col}"></i>` : ""}
        <span>${k === "confidence" && it.value === "flagged" ? "&#9873; " : ""}${esc(it.value)}</span>
        </button>`;
    }).join("");
  });
  document.querySelectorAll(".fi").forEach((b) => b.addEventListener("click", () => {
    const p = FP[b.dataset.f], on = b.getAttribute("aria-pressed") === "true";
    document.querySelectorAll(`.fi[data-f="${b.dataset.f}"]`).forEach((o) => o.setAttribute("aria-pressed", "false"));
    if (on) delete T.filters[p]; else { b.setAttribute("aria-pressed", "true"); T.filters[p] = b.dataset.v; }
    reload();
  }));
}

// declared as a function so listeners registered earlier in the file can use it
function deb(fn, ms = 240) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
[["fq", "q"], ["fcmin", "capacity_min", Number], ["fcmax", "capacity_max", Number],
 ["fcyc", "cycles_min", Number], ["fymin", "year_min", Number], ["fymax", "year_max", Number]]
  .forEach(([id, p, cast = (v) => v]) => {
    const el = $(id);
    el.addEventListener("input", deb(() => { const v = el.value.trim();
      if (v === "") delete T.filters[p]; else T.filters[p] = cast(v); reload(); }));
  });

$("clear").addEventListener("click", () => {
  T.filters = {};
  document.querySelectorAll(".fi").forEach((b) => b.setAttribute("aria-pressed", "false"));
  ["fq", "fcmin", "fcmax", "fcyc", "fymin", "fymax"].forEach((i) => { $(i).value = ""; });
  $("preset").value = "default"; reload();
});
const PRESETS = { default: { confidence: "verified" }, all: {}, flagged: { confidence: "flagged" },
  biggest: { confidence: "verified" },
  longlife: { cycles_min: 500 }, silicon: { q: "si/", electrode_role: "anode" },
  sulfur: { q: "s/", electrode_role: "cathode" }, recent: { year_min: 2024 } };
const PRESET_SORT = { biggest: "specific_capacity_mah_g" };
$("preset").addEventListener("change", (e) => {
  T.filters = { ...PRESETS[e.target.value] };
  T.sort = PRESET_SORT[e.target.value] || "documented";
  T.dir = "desc";
  document.querySelectorAll(".fi").forEach((b) =>
    b.setAttribute("aria-pressed", String(T.filters[FP[b.dataset.f]] === b.dataset.v)));
  reload();
});

const XCOLS = ["material_system", "graphene_form", "electrode_role", "battery_type",
  "specific_capacity_mah_g", "capacity_as_reported", "current_density_ma_g", "c_rate",
  "cycle_count", "capacity_retention_pct", "first_cycle_ce_pct", "voltage_window_v",
  "electrolyte", "temperature_c", "areal_loading_mg_cm2", "confidence", "flags",
  "title", "year", "journal", "doi", "source_section", "source_quote"];
$("csv").addEventListener("click", () => {
  const rows = sorted(DATA.rows.filter((r) => keep(r, T.filters)));
  const cell = (v) => { const s = Array.isArray(v) ? v.join("; ") : (v ?? "");
    return /[",\n]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s); };
  const csv = [XCOLS.join(",")].concat(rows.map((r) => XCOLS.map((c) => cell(r[c])).join(","))).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url;
  a.download = "graphene-evidence.csv"; a.click(); URL.revokeObjectURL(url);
});
$("more").addEventListener("click", () => {
  const c = DATA.stats.checks || {};
  $("mnote").innerHTML = `Each row is scoped to a single sentence, so every number in it was
    reported together. Checks cover capacity above ${c.capacity_hard_max_mah_g ?? 5000} mAh/g,
    retention above 100%, cycles above ${(c.cycle_hard_max ?? 1e5).toLocaleString("en-GB")},
    temperature outside ${(c.temperature_range_c || [-40, 200]).join(" to ")} °C, voltage outside
    ${(c.voltage_range_v || [0, 5]).join("–")} V, retention arithmetic, group outliers beyond
    ${c.outlier_sigma ?? 3.5} robust sigma, and unit mix-ups. <b>They cannot</b> tell whether a
    plausible number was measured under the conditions a row claims, catch a paper that is itself
    wrong, or judge whether a comparison is fair. Rows that fail a check are flagged and kept,
    with the reason shown, never deleted.`;
});

/* ── calculators ────────────────────────────────────────── */
let calcsBuilt = false;
function buildCalcs(filter = "") {
  const all = DATA.calculators || [];
  const t = filter.toLowerCase().trim();
  const list = all.filter((c) => !t
    || c.label.toLowerCase().includes(t) || c.description.toLowerCase().includes(t)
    || c.group.toLowerCase().includes(t));
  const groups = {};
  list.forEach((c) => { (groups[c.group] = groups[c.group] || []).push(c); });
  $("calcs").innerHTML = Object.entries(groups).map(([g, items], gi) => `
    <div class="cgroup" style="--g:${gi}"><h3>${esc(g)} \u00b7 ${items.length}</h3>
    <div class="calcs">${items.map((c, ci) => `
      <div class="calc" style="--i:${ci}" data-n="${esc(c.name)}">
        <h3>${esc(c.label)}</h3><div class="d">${esc(c.description)}</div>
        <code class="fx">${esc(c.formula)}</code>
        <div class="ci">${c.inputs.map((i) => `<label class="fld">
          <span>${esc(i.label)}</span>
          <input type="number" step="any" data-i="${esc(i.name)}"
            value="${i.sample !== null && i.sample !== undefined ? esc(i.sample) : ""}"></label>`).join("")}
          <button class="btn pri" data-run>Calculate</button></div>
        <div class="co"></div>
        ${c.note ? `<div class="note2">${esc(c.note)}</div>` : ""}
      </div>`).join("")}</div></div>`).join("")
    || `<div class="empty"><strong>No calculator matches that.</strong>
        Try "capacity", "energy", "Raman" or "cell".</div>`;
  calcsBuilt = true;
}
$("calcq").addEventListener("input", deb((e) => buildCalcs(e.target.value)));
$("calcs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-run]"); if (!b) return;
  const card = b.closest(".calc"), out = card.querySelector(".co");
  const spec = (DATA.calculators || []).find((c) => c.name === card.dataset.n);
  if (!spec) return;
  const raw = {};
  card.querySelectorAll("[data-i]").forEach((el) => { raw[el.dataset.i] = el.value; });
  out.classList.add("on");
  let res;
  try { res = calcRun(spec.name, raw, spec); }
  catch (err) { out.innerHTML = `<div class="f">${esc(err.message)}</div>`; return; }
  let cmp = "";
  const capLike = ["theoretical_capacity", "specific_capacity"].includes(res.name)
    ? res.result : (res.inputs.capacity_mah_g || null);
  if (capLike) {
    const all = DATA.rows.filter((r) => r.specific_capacity_mah_g !== null
      && r.confidence !== "unverified").map((r) => Number(r.specific_capacity_mah_g));
    if (all.length) {
      const below = all.filter((v) => v <= capLike).length / all.length * 100;
      cmp = `<div class="cmp">${fmt(capLike, 0)} mAh/g sits above <b>${fmt(below, 0)}%</b>
        of the ${fmt(all.length)} measurements in the library
        (median ${fmt(spread(all).median, 0)} mAh/g).</div>`;
    }
  }
  out.innerHTML = `<div class="r">${fmt(res.result, 4)}<u>${esc(res.unit)}</u></div>
    <div class="cmp dim">${Object.entries(res.inputs).map(([k, v]) =>
      `${esc(k.replace(/_/g, " "))} = ${fmt(v, 4)}`).join("  &middot;  ")}</div>${cmp}`;
});

/* ── sources ────────────────────────────────────────────── */
function paintSources(q = "") {
  const by = new Map();
  DATA.rows.forEach((r) => {
    const cur = by.get(r.openalex_id) || { ...r, n: 0 };
    cur.n += 1; by.set(r.openalex_id, cur);
  });
  let rows = [...by.values()];
  if (q) { const t = q.toLowerCase();
    rows = rows.filter((r) => String(r.title || "").toLowerCase().includes(t)
      || String(r.journal || "").toLowerCase().includes(t)); }
  rows.sort((a, b) => b.n - a.n);
  $("sc").textContent = rows.length.toLocaleString("en-GB");
  $("sb").innerHTML = rows.slice(0, 700).map((r) => `<tr data-id="${r.id}">
    <td style="max-width:420px">${esc(r.title || "")}</td>
    <td class="num">${r.year ? String(r.year) : NR}</td>
    <td>${esc(r.journal || "") || NR}</td>
    <td>${esc(r.source_section || "abstract")}</td>
    <td>${esc(r.confidence)}</td><td class="num">${fmt(r.n)}</td>
    <td>${r.doi ? `<a href="https://doi.org/${esc(r.doi)}" target="_blank" rel="noopener">doi</a>` : NR}</td></tr>`).join("");
}
$("sq").addEventListener("input", deb((e) => paintSources(e.target.value.trim())));
$("sb").addEventListener("click", (e) => {
  const tr = e.target.closest("tr"); if (!tr || e.target.closest("a")) return;
  const r = DATA.rows.find((x) => String(x.id) === tr.dataset.id); if (r) openRow(r);
});

/* ── notebook ───────────────────────────────────────────── */
let notes = [];
const NKEY = "gba.notes.v1";
function loadNotes() { try { notes = JSON.parse(localStorage.getItem(NKEY) || "[]"); }
  catch (e) { notes = []; } }
function saveNote(q, a, n) {
  notes.unshift({ q, a, n, at: new Date().toISOString() });
  notes = notes.slice(0, 80);
  try { localStorage.setItem(NKEY, JSON.stringify(notes)); } catch (e) { /* private mode */ }
  paintNotebook();
}
function paintNotebook() {
  $("nbs").innerHTML = notes.length ? notes.map((n, i) => `<div class="nb">
    <div class="q2">${esc(n.q)}</div>
    <div class="a2">${esc(String(n.a).replace(/\s+/g, " ").slice(0, 440))}&hellip;</div>
    <div class="m2"><span>${n.n} sources</span><span>${esc(String(n.at).slice(0, 16).replace("T", " "))}</span>
      <button class="lnk" data-del="${i}">Remove</button></div></div>`).join("")
    : `<div class="empty"><strong>Nothing saved yet.</strong>Ask a question, then choose
       Save to notebook under the answer.</div>`;
}
$("nbs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-del]"); if (!b) return;
  notes.splice(Number(b.dataset.del), 1);
  try { localStorage.setItem(NKEY, JSON.stringify(notes)); } catch (err) {}
  paintNotebook();
});

/* ── palette, keyboard ─────────────────────────── */

let palItems = [], palIdx = 0;
const openPal = () => { $("palbd").hidden = false; $("pal").hidden = false;
  $("pal").classList.remove("closing"); $("palbd").classList.remove("closing");
  $("palin").value = ""; paintPal(""); $("palin").focus(); };
const closePal = () => closeOverlay($("pal"), $("palbd"));
function paintPal(term) {
  const t = term.toLowerCase();
  const base = [
    ["Ask the agent", "section", () => show("ask")],
    ["Knowledge base", "section", () => show("explore")],
    ["Evidence table", "section", () => show("evidence")],
    ["Calculators", "section", () => show("calculator")],
    ["Notebook", "section", () => show("notebook")],
    ["Sources", "section", () => show("sources")],
    ["Show flagged rows only", "filter", () => { T.filters = { confidence: "flagged" }; show("evidence"); reload(); }],
    ["Show verified rows only", "filter", () => { T.filters = { confidence: "verified" }; show("evidence"); reload(); }],
    ["Clear all filters", "filter", () => $("clear").click()],
    ["Export the current view", "export", () => $("csv").click()],
  ].filter(([l]) => !t || l.toLowerCase().includes(t));
  palItems = base.map(([label, hint, run]) => ({ label, hint, run }));
  if (term.trim().length > 1) {
    DATA.concepts.filter((c) => c.title.toLowerCase().includes(t)).slice(0, 6)
      .forEach((c) => palItems.unshift({ label: c.title, hint: "entry",
        run: () => openConcept(c.slug) }));
    (DATA.calculators || []).filter((c) => c.label.toLowerCase().includes(t)).slice(0, 4)
      .forEach((c) => palItems.push({ label: c.label, hint: "calculator",
        run: () => { show("calculator"); } }));
  }
  if (term.trim().length > 2) {
    palItems.unshift({ label: `Filter evidence for "${term}"`, hint: "filter",
      run: () => { T.filters = { ...T.filters, q: term }; $("fq").value = term; show("evidence"); reload(); } });
    palItems.push({ label: `Ask: "${term}"`, hint: "question", run: () => { show("ask"); ask(term); } });
  }
  palIdx = 0;
  $("pall").innerHTML = palItems.map((i, n) => `<li role="option" data-n="${n}"
    aria-selected="${n === 0}">${esc(i.label)}<span class="h">${esc(i.hint)}</span></li>`).join("");
}
$("palin").addEventListener("input", (e) => paintPal(e.target.value));
$("pall").addEventListener("click", (e) => { const li = e.target.closest("li");
  if (li) { palItems[Number(li.dataset.n)].run(); closePal(); } });
$("palin").addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault();
    palIdx = (palIdx + (e.key === "ArrowDown" ? 1 : -1) + palItems.length) % palItems.length;
    $("pall").querySelectorAll("li").forEach((li, n) => li.setAttribute("aria-selected", String(n === palIdx)));
    $("pall").children[palIdx]?.scrollIntoView({ block: "nearest" }); }
  if (e.key === "Enter" && palItems[palIdx]) { palItems[palIdx].run(); closePal(); }
});
$("pal-open").addEventListener("click", openPal);
$("palbd").addEventListener("click", closePal);
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPal(); }
  if (e.key === "Escape") { closePal(); closeDrawer(); }
  if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
    e.preventDefault(); show("ask"); $("ask").focus(); }
});

/* ── boot ───────────────────────────────────────────────── */
/* A 404 is not the library.
 *
   The fallback was `fetch("data.json").then((r) => r.json())` with no look
   at the status, and a service answers a missing file with a JSON body of
   its own - so a deployment without that file assigned {detail: "Not Found"}
   to the library and carried straight on. Nothing threw, so the message
   written for exactly this case never appeared. Instead the facets painted
   against rows that were not there, and the first question asked threw
   inside the concept search, which is what a visitor saw: a page that had
   loaded and did not work.

   Judged by status and then by shape, because a server that answers 200
   with an error page is the same fault wearing a different number. The
   shape test is `rows`, which every caller of this treats as present. */
async function loadLibrary(url, opts) {
  const r = await fetch(url, opts);
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  const d = await r.json();
  if (!d || !Array.isArray(d.rows)) throw new Error(`${url} did not return the library`);
  /* Everything the screen reads, present even when the library is older
     than the code that reads it. One place, rather than a guard at every
     use: a missing section means an empty one, never a thrown page. */
  for (const k of ["rows", "properties", "property_families", "passages",
                   "concepts", "compounds", "calculators"])
    if (!Array.isArray(d[k])) d[k] = [];
  for (const k of ["facets", "brief", "stats"])
    if (!d[k] || typeof d[k] !== "object") d[k] = {};
  return d;
}

async function loadData() {
  try {
    DATA = await loadLibrary("api/bundle", { headers: { accept: "application/json" } });
    API = true;
    return;
  } catch (e) { /* no service, or not one that serves the library: the file */ }
  DATA = await loadLibrary("data.json");
}

/* The library is ready, or is about to be. Anything that cannot answer
   without it waits on this rather than on the page having finished
   starting, because those stopped being the same moment. */
let READY = null;

/* Declared here and called from the foot of this file rather than run where
   it sits.
 *
 * It used to be an expression invoked in place, half way down the module,
 * and that was survivable only because the first thing it did was await a
 * fetch - which yielded long enough for the rest of the file to finish
 * evaluating. The moment the screen was built before the fetch rather than
 * after it, probeAgent ran while `let AGENT`, declared further down, was
 * still in its dead zone, and the page threw on load.
 *
 * Calling it at the end removes the whole class of that: everything this
 * function touches exists by the time it runs. */
async function start() {
  /* Nothing on the opening screen needs the library.
   *
   * The greeting, the mark that spins, the microphone, the sections, the
   * notebook - none of them reads a measurement, and every one of them used
   * to sit behind a twenty-five megabyte fetch while an unstyled line of
   * text saying "loading the library" occupied the top of the screen. On a
   * slow connection the first thing a visitor saw was that line, for
   * seconds, and the greeting and the mark only arrived once it left.
   *
   * So the screen is built first and the library is fetched underneath it.
   * What waits is only what cannot be done without it: the figures in the
   * sidebar, the accuracy panel, and answering a question - and a question
   * typed before the library lands is held rather than refused, because
   * somebody who typed it has already waited and should not be told to try
   * again. */
  document.title = "Graphene Research Agent";
  if (window.Greeting) Greeting.mount($("hero"));

  /* The structure on the opening screen. One of them, always there, which
     is why it can come forward when a question is asked instead of
     something else appearing somewhere else. */
  const orbHost = $("heroorb");
  if (orbHost && window.HexSpin && !orbHost.childElementCount) {
    orbHost.appendChild(HexSpin.make({ className: "live" }));
  }
  // show() is only reached when somebody changes section, and the first
  // screen is whichever one the markup leaves unhidden - so the dots that
  // ship in the page have to be replaced here, once, at the start.
  hexspinAll();
  // Built now rather than when a conversation starts, so the bar is whole
  // the instant it appears instead of filling in on its first frame.
  membrane();

  /* The opening screen used to offer six questions to pick from. It is a
     research tool, not a quiz: somebody who came here has a question of
     their own, and a row of suggestions in front of the box is the app
     telling them what to want. The box is the whole offer. */
  $("chips").addEventListener("click", (e) => { const b = e.target.closest("button");
    if (b) (MODE === "agent" ? askAgent : ask)(b.dataset.q); });
  loadNotes(); myLoad(); wireMine();
  wireVoice(); wireMobile(); markNew();
  // If the server can read an answer aloud it is simply used; there is no
  // choice to offer, because there is nothing a person could usefully pick.
  if (window.Voice) Voice.useHostedVoiceIfAvailable();
  // The opening sequence is one-shot. Clearing the class once it has played
  // stops every later tab switch from replaying the whole arrival.
  setTimeout(() => document.documentElement.classList.remove("booting"), 2200);

  /* Said quietly, under the greeting rather than over it, and only while it
     is true. It sits where an answer would go, which is the one part of the
     screen that really is waiting. */
  const note = document.createElement("p");
  note.className = "loadline";
  note.textContent = "Fetching the library\u2026";
  const thread = $("thread");
  if (thread) thread.appendChild(note);

  READY = loadData();
  try { await READY; }
  catch (e) {
    note.remove();
    $("thread").innerHTML = `<div class="refusal"><h3>The library could not be loaded</h3>
      <p>Reload the page. If it keeps failing the data file is missing from the deployment.</p></div>`;
    return;
  }
  note.remove();

  // No figure describing the size of the library appears anywhere on screen.
  // The hero carried a strip of them and the title carried a count; both are
  // gone. The figures are still in the data, because the engine needs them,
  // and nothing reads them out.
  paintAccuracy();
  paintFacets();
  head();
  /* After the library, not before it.
   *
   * This asks the server whether a model key is set, and the first thing it
   * does is `if (API)` - which is only true once loadData has answered. Moved
   * up with the rest of the wiring, it ran while that was still false, did
   * nothing at all, and left the agent button disabled on a deployment where
   * the agent was configured and working.
   *
   * The damage went further than the button: agentCanTry reads the same
   * flags, so a question the library could not answer stopped being handed
   * over as well, and simply stopped at the quoted passages. One skipped
   * call, three things apparently broken.
   *
   * It is not on the first-paint path - it decides whether one button is
   * enabled - so waiting costs nothing. */
  probeAgent();
  // Exposed so tests/scorecard_ui.js can drive the shipped engine directly.
  // Set here rather than at the top: loadData replaces the binding, so an
  // early assignment would hand everything the empty shape it starts as.
  window.DATA = DATA; window.build = build;
}

/* ═══════════════════ agent mode ═══════════════════
   The deterministic engine answers instantly and free. The agent plans for
   itself, calls tools, and can answer things nobody coded a rule for; it runs
   on the server's own key, so no visitor is ever asked to pay or sign in. */

let MODE = "instant";
let AGENT = { available: false, replay: false, saved: [], provider: null,
              model: null, tools: 0 };

async function probeAgent() {
  // Three states, not two. With a model key the agent reasons live. Without
  // one it can still replay any question it has already answered, because a
  // stored run is a finished answer and needs no key, no network and no
  // quota. Only a deployment with neither a key nor a stored run is dead.
  if (API) try {
    const s = await fetch("api/agent/status").then((r) => r.json());
    AGENT = { available: !!s.configured, replay: !s.configured && !!s.replayable,
              saved: s.saved || [], provider: s.provider, model: s.model,
              tools: s.tools || 0 };
  } catch (e) { AGENT.available = false; AGENT.replay = false; }

  const btn = document.querySelector('.mode[data-mode="agent"]');
  if (!btn) return;
  if (AGENT.available || AGENT.replay) {
    btn.disabled = false;
    btn.removeAttribute("style");
    btn.title = AGENT.replay
      ? "Replays the questions it has already researched"
      : `Plans its own steps across ${AGENT.tools} tools`;
    if (AGENT.replay) btn.classList.add("replayonly");
  } else {
    btn.disabled = true;
    btn.title = API ? "No model key is set on the server"
                    : "Agent mode needs the full service, not the static copy";
    btn.style.opacity = ".45"; btn.style.cursor = "not-allowed";
  }
}

/* The questions the agent has already researched. In replay mode these are
   the only ones that answer, so they are offered rather than left to guess. */
function agentChips() {
  // Nothing is suggested on the opening screen any more, in either mode.
  const box = $("chips");
  if (box) { box.innerHTML = ""; box.hidden = true; }
}

/* ── how much of this is right ──────────────────────────────
   Shown, not claimed. Rows are drawn at random and read one at a time against
   the sentence stored beside them; what goes on the screen is that count,
   with the sample size and the date beside it, because a small sample
   honestly labelled is worth more than a confident number with nothing behind
   it. Nothing else in this tool asks to be taken on trust, and neither does
   this. See audit_accuracy.py. */
function accuracyRows() {
  return (DATA && Array.isArray(DATA.accuracy)) ? DATA.accuracy : [];
}

function paintAccuracy() {
  // The sample size is shown and the size of the population is not. The
  // first is what makes the claim checkable; the second is the figure the
  // screen deliberately never states anywhere.
  const box = $("acc");
  if (!box) return;
  const audits = accuracyRows();
  if (!audits.length) { box.hidden = true; return; }
  const head = audits.find((a) => a.population === "battery") || audits[0];
  const when = (head.audited_at || "").slice(0, 10);
  box.hidden = false;
  box.innerHTML = `
    <button class="accbar" id="accbar" aria-expanded="false" aria-controls="accpanel">
      <span class="accnum">${head.right} of ${head.sample}</span>
      <span class="acctext">${esc(head.label.toLowerCase())} were right when
        read by hand against the sentence each came from.</span>
      <span class="accmore" id="accmore">How this is measured &rarr;</span>
    </button>
    <div class="accpanel" id="accpanel" hidden>
      <table>
        <thead><tr><th>What was checked</th><th>Right</th><th>When</th></tr></thead>
        <tbody>${audits.map((a) => `<tr>
          <td>${esc(a.label)}</td>
          <td class="n">${a.right} of ${a.sample}</td>
          <td>${esc((a.audited_at || "").slice(0, 10))}</td></tr>`).join("")}
        </tbody>
      </table>
      <div class="accnote">
        Rows are drawn at random and judged one at a time against the sentence
        stored beside them. Twenty rows is a small sample and the true figure
        could sit a few points either side &mdash; which is the point of
        printing the sample size rather than a round number. Rows that fail a
        check are kept and labelled, never deleted, and never used to answer a
        question. Anyone can repeat this: the tool that draws the sample is in
        the repository, and the same seed gives the same rows.
      </div>
    </div>`;
  $("accbar").addEventListener("click", () => {
    const panel = $("accpanel"), bar = $("accbar");
    const open = panel.hidden;
    panel.hidden = !open;
    bar.setAttribute("aria-expanded", String(open));
    $("accmore").innerHTML = open ? "Hide &uarr;" : "How this is measured &rarr;";
  });
}

function setMode(mode) {
  if (mode === "agent" && !(AGENT.available || AGENT.replay)) return;
  MODE = mode;
  document.querySelectorAll(".mode").forEach((b) =>
    b.setAttribute("aria-checked", String(b.dataset.mode === mode)));
  const hint = $("hint");
  if (hint) hint.textContent = mode === "agent"
    ? (AGENT.replay
        ? `Replaying ${AGENT.saved.length} researched questions, step by step. Free.`
        : `Plans its own steps across ${AGENT.tools} tools. Slower, costs a little.`)
    : "Rules only. Instant and free.";
  if (mode === "agent") agentChips();
  else if ($("chips")) {
    $("chips").innerHTML = "";
    $("chips").hidden = true;
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest(".mode");
  if (b && !b.disabled) setMode(b.dataset.mode);
});

/* ---- a small markdown renderer; the agent answers in markdown ---- */
function md(src, refs) {
  const lines = String(src || "").split("\n");
  let html = "", list = null, table = false;
  const closeList = () => { if (list) { html += `</${list}>`; list = null; } };
  const closeTable = () => { if (table) { html += "</tbody></table>"; table = false; } };
  const inline = (s) => {
    let t = esc(s);
    t = t.replace(/`([^`]+)`/g, "<code>$1</code>");
    t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    t = t.replace(/(?<!\w)\*([^*\n]+)\*(?!\w)/g, "<em>$1</em>");
    t = t.replace(/\[([EP]W?\d+)\]/g, (m, id) => {
      const n = refs.index.get(id);
      return n ? `<button class="cite" data-ref="${esc(id)}" title="Show the source">${n}</button>` : "";
    });
    return t;
  };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    if (/^\s*\|(.+)\|\s*$/.test(line)) {
      const cells = line.trim().slice(1, -1).split("|").map((c) => c.trim());
      if (/^[\s|:-]+$/.test(line)) continue;
      if (!table) { closeList(); html += "<table><tbody><tr>"
        + cells.map((c) => `<th>${inline(c)}</th>`).join("") + "</tr>"; table = true; continue; }
      html += "<tr>" + cells.map((c) => {
        const num = /^[\s]*[\d.,+\-]+\s*\S{0,8}$/.test(c);
        return `<td class="${num ? "num" : ""}">${inline(c)}</td>`;
      }).join("") + "</tr>";
      continue;
    }
    closeTable();
    if (!line.trim()) { closeList(); continue; }
    let m;
    if ((m = line.match(/^#{1,6}\s+(.*)$/))) { closeList(); html += `<h3>${inline(m[1])}</h3>`; continue; }
    if ((m = line.match(/^\s*[-*]\s+(.*)$/))) {
      if (list !== "ul") { closeList(); html += "<ul>"; list = "ul"; }
      html += `<li>${inline(m[1])}</li>`; continue;
    }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      if (list !== "ol") { closeList(); html += "<ol>"; list = "ol"; }
      html += `<li>${inline(m[1])}</li>`; continue;
    }
    closeList();
    html += `<p>${inline(line)}</p>`;
  }
  closeList(); closeTable();
  return html;
}

function agentRefs(text) {
  const index = new Map(), items = [];
  for (const id of [...String(text).matchAll(/\[([EP]W?\d+)\]/g)].map((m) => m[1])) {
    if (index.has(id)) continue;
    let item = null;
    if (id[0] === "E") {
      const row = DATA.rows.find((r) => "E" + r.id === id);
      if (row) item = { kind: "evidence", id, row };
    } else {
      const wid = id.slice(1);
      const p = DATA.passages.find((x) => x.i === wid);
      if (p) item = { kind: "passage", id, p };
    }
    index.set(id, index.size + 1);
    items.push(item || { kind: "unknown", id });
  }
  return { index, items };
}

/* The drawing and the suggestions, for an answer the agent wrote.
 *
 * This path builds its own markup from the agent's markdown and never goes
 * near renderAnswer, so everything bolted onto renderAnswer - the picture of
 * the structure, the questions to ask next - simply did not exist here. The
 * deployed application answers in agent mode, which is to say that the two
 * features most recently added to it were invisible to everybody using it.
 *
 * What is offered is worked out from the question rather than from the
 * agent's prose: the same question is put through the rule engine, which is
 * a couple of milliseconds and no network, and whatever that knows about the
 * subject - which property, which applications - is what the suggestions are
 * drawn from. Where it knows nothing, the generic branch offers what this
 * library is full of, which is still better than nothing.
 *
 * Every suggestion is checked the same way it is everywhere else, and the
 * drawing appears only where one has been written for the subject. */
function agentExtras(question, drewItsOwn) {
  if (!window.Followups && !window.Diagrams) return "";
  let basis = { kind: "agent", question };
  try {
    const shadow = buildAnswer(question);
    if (shadow && shadow.kind !== "refused") basis = shadow;
  } catch (e) { /* the rules know nothing about it; the generic branch does */ }

  let html = "";
  diagramPlaced = false;
  /* Worked out here rather than read from the library path's state: this
     runs for an agent answer, and the last thing the rules rendered may
     have been another question entirely. */
  const turnsInstead = window.Solids && Solids.wantsTurned(question);
  const picture = !drewItsOwn && !turnsInstead
    && window.Diagrams && Diagrams.pick(question);
  // Something is on screen either way, which is what the suggestions below
  // read to decide whether to offer "show me what that looks like".
  if (drewItsOwn) diagramPlaced = true;
  if (picture) {
    html += `<div class="card"><h3>What that looks like</h3>`
      + diagramHole(picture, basis.byForm && basis.byForm.length >= 2
          ? { groups: basis.byForm.map((g) => ({ form: g.form, median: sig(g.median),
              n: g.n, unit: basis.family && basis.family.unit })) } : null, true)
      + `</div>`;
  }
  lastFollowups = [];
  /* A question about this tool ends on the same suggestions whichever
     engine answered it. The generic row offers four questions about
     graphene, which under "can you generate images" is a change of
     subject rather than a conversation. */
  if (basis.kind === "about" && window.About && About.next) {
    lastFollowups = About.next(question, diagramPlaced ? picture : null);
    html += followupRow(lastFollowups);
  } else if (window.Followups) {
    lastFollowups = Followups.suggest(basis, question,
      { verify: buildAnswer, drawn: diagramPlaced });
    html += followupRow(lastFollowups);
  }
  return html;
}

function agentSources(refs) {
  const known = refs.items.filter((i) => i.kind !== "unknown");
  if (!known.length) return "";
  return `<details class="disclose"><summary>Sources
    <span class="dim">${known.length}</span>
    <svg class="ic" viewBox="0 0 22 22"><use href="#i-chev"/></svg></summary>
    <div class="inner2"><div class="srcs">${known.map((it) => {
      const n = refs.index.get(it.id);
      if (it.kind === "evidence") return srcCard(it.row, n);
      return `<div class="src" data-pass="${esc(it.p.i)}"><div class="n">${n}</div><div>
        <div class="t">${esc(it.p.t || "")}</div>
        <div class="m"><span>${esc(it.p.j || "")}</span><span>${it.p.y || ""}</span></div>
        <div class="qt">${esc(it.p.x.slice(0, 280))}&hellip;</div></div></div>`;
    }).join("")}</div></div></details>`;
}

async function askAgent(question, opts = {}) {
  if (READY) { try { await READY; } catch (e) { return; } }
  if (busy || !question.trim()) return;
  /* Asked about itself in agent mode, the agent answers.

     It could not, at first: it is told it has no knowledge of its own,
     which is the right rule for graphene and the wrong one for "who are
     you", and it refused on the one kind of question where refusing is
     useless. So every such question was sent to the written card instead -
     correct, instant, free, and word for word identical every time, which
     in a conversation reads as a tool with one thing to say.

     It has a tool for itself now, so the question goes to the agent like
     any other and comes back in words that fit the question that was
     asked. The card still answers in instant mode, and still answers here
     where there is no agent to ask - a call that cannot run would reach
     the same card a second later, by way of an error. */
  if (!opts.from && !agentCanTry(question)) {
    const a = buildAnswer(question);
    if (a.kind === "about" || a.blocked) return ask(question);
  }
  if (!opts.from) VOICE.lastQuestion = question;
  busy = true; $("send").disabled = true;
  $("chips").hidden = true;
  working(true);
  let failed = null;              // set when the run ends without an answer
  /* A stream that simply stops - which is what a weak connection does to a
     ten-second streamed POST - ends the read loop with no error and no
     answer. Nothing noticed, so the run fell through to the library and the
     line above it said "Answered from the library", as though that had been
     the choice. */
  let gotAnswer = false;

  /* Into the turn the question was asked in, where one is given, so a
     handed-over question stays one exchange. The steps panel is the one
     piece the instant turn does not already carry, so it is added. */
  const STEPS = `<details class="steps" hidden><summary><span class="sdot live"></span>
      <span class="slabel">Thinking</span>
      <svg class="ic" viewBox="0 0 22 22"><use href="#i-chev"/></svg></summary>
      <div class="body"></div></details>`;
  let turn = opts.into || null;
  if (turn) {
    turn.querySelector(".out").innerHTML = "";
    /* Put back ahead of the steps, where it sits in a turn the agent
       started. The instant turn takes its own animation down before it
       hands over and nothing put one back, so a question the rules could
       not answer - "what are the applications of graphene" is the common
       one - handed over to a still screen and left it still for as long as
       the agent took, which is the stretch that most needs something
       moving on it. */
    if (!turn.querySelector(".research")) {
      (turn.querySelector(".trace") || turn.querySelector(".out"))
        .insertAdjacentHTML("beforebegin",
          `<div class="research" aria-hidden="true"></div>`);
    }
    if (!turn.querySelector(".steps")) {
      turn.querySelector(".out").insertAdjacentHTML("beforebegin", STEPS);
    }
    handover(turn, "agent", opts.why || "");
  } else {
    turn = document.createElement("div");
    turn.className = "turn";
    turn.innerHTML = youSaid(question)
      + `<div class="research" aria-hidden="true"></div>` + STEPS
      + `<div class="out"></div>`;
    $("thread").appendChild(turn);
  }
  turn.scrollIntoView({ behavior: "smooth", block: "start" });
  hexspinAll(turn);

  const body = turn.querySelector(".steps .body");
  const label = turn.querySelector(".slabel");
  const stage = turn.querySelector(".research");
  let calls = 0;
  let paced = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  /* Roughly what each step costs when the agent is really thinking, so a
     replay reads at the speed of work rather than the speed of a disk. */
  /* A replayed answer is a recording, and it was being played back at the
     speed the work originally took - nearly four seconds of deliberate
     delay spread across six events, on top of whatever the page was doing.
     Enough is kept that the steps arrive one at a time and can be read;
     the rest was somebody waiting on purpose. */
  const PACE = { start: 90, thinking: 260, tool_call: 190, tool_result: 150,
                 correcting: 300, answer: 200 };
  const anim = window.ResearchAnim
    ? ResearchAnim.create(turn.querySelector(".research"), {
        onSay: (line) => { if (window.VStage && VStage.isOpen()) VStage.step(line); } })
    : { step() {}, done() {}, stop() {} };
  anim.live = true;      // true while the steps are on screen and growing
  /* The agent takes seconds, and in a voice conversation that is a silence
     with nothing in it. It gets a sound instead - but only for somebody who
     has already asked for audio; nothing makes a noise at a reader who is
     working in silence. */
  /* The sound runs whenever the agent is working, not only in a
     conversation. Agent mode is the slow one - tens of seconds of a
     screen that cannot say much - and a floor under it is the difference
     between waiting and wondering whether it has died. Instant mode stays
     silent: half a second does not need a soundtrack. */
  const waiting = window.Waiting || null;
  if (waiting) waiting.start();
  const hush = () => { if (waiting) waiting.stop(); };
  const SAYS = {
    describe_self: "Checking what it is and is not for",
    describe_library: "Checking what the library holds",
    search_measurements: "Searching the measurements",
    compare_materials: "Ranking material systems",
    trend_by_year: "Tracking change by year",
    search_literature: "Reading the papers",
    knowledge_lookup: "Looking up the fundamentals",
    compound_lookup: "Checking the chemistry",
    calculate: "Running the calculation",
    convert_units: "Converting units",
    sql_query: "Querying the library directly",
    live_search: "Fetching new work from OpenAlex",
    extract_from_text: "Reading the text you gave it",
    run_analysis: "Running its own analysis",
    draw_diagram: "Drawing what that looks like",
  };
  const out = turn.querySelector(".out");
  const figures = [];
  const step = (what, detail, result) => {
    const row = document.createElement("div");
    row.className = "step2";
    row.innerHTML = `<span class="sdot"></span>
      <span>${esc(what)} ${detail ? `<b>${esc(detail)}</b>` : ""}</span>
      <span class="r">${esc(result || "")}</span>`;
    body.appendChild(row);
    // Do NOT chase the step list while the sheet is still growing. Each
    // appended step used to scroll the thread down, and on a phone that
    // carried the animation clean off the top of the screen within four
    // seconds - the one thing the screen exists to show. Keep the question
    // and the sheet anchored; the steps can run off the bottom until the
    // answer arrives, at which point there is something worth scrolling to.
    if (!anim.live) {
      body.parentElement.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  try {
    const res = await fetch("api/agent", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done || failed) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n"); buf = lines.pop();
      for (const line of lines) {
        if (failed) break;
        if (!line.trim()) continue;
        let ev; try { ev = JSON.parse(line); } catch (e) { continue; }

        // A stored run arrives in a single burst. Rendering it as fast as it
        // is read would finish before the first frame is painted, and the
        // viewer would see nothing of the research the screen exists to show.
        // So a replay is played back, not dumped - each step at about the
        // pace the original took. It is the same run either way; only the
        // clock differs, and the answer says it is a replay.
        if (ev.replayed) {
          paced = true;
          await sleep(PACE[ev.type] || 320);
        }

        /* Every event, not only the tool calls. In a conversation the clock
           that decides an answer is never coming starts the moment the
           question was heard, and the first round of planning is the
           longest silent stretch of an agent run - so the first byte back
           is the one that most needs to say that this is alive. */
        if (window.Voice && Voice.keepAlive) Voice.keepAlive();

        /* What is doing the thinking is not the reader's business and not
           the client's either. It used to print the supplier's own name for
           the model here - "Working - openai/gpt-oss-120b" - which tells
           somebody being shown this product exactly which shelf it came off
           and nothing they can use. The step labels say what is being done,
           which is the part that matters. */
        if (ev.type === "start") label.textContent = paced ? "Replaying" : "Working";
        else if (ev.type === "thinking") {
          const t = document.createElement("div");
          t.className = "think"; t.textContent = ev.text.slice(0, 260) + "…";
          body.appendChild(t);
        }
        else if (ev.type === "tool_call") {
          step("Calling", ev.name, "");
          const saying = SAYS[ev.name] || "Working";
          anim.step(saying);
          if (window.VStage && VStage.isOpen()) VStage.step(saying);
          if (window.Voice && Voice.keepAlive) Voice.keepAlive();
          if (waiting) waiting.step();
          calls += 1;
        }
        else if (ev.type === "tool_result") {
          const last = body.querySelector(".step2:last-of-type .r");
          if (last) last.textContent = ev.summary || "";
        }
        else if (ev.type === "correcting") {
          step("Checking its own citations", "rewriting", "failed first pass");
          anim.step("Checking its own citations");
          if (window.VStage && VStage.isOpen()) VStage.step("Checking its own citations");
          if (window.Voice && Voice.keepAlive) Voice.keepAlive();
          if (waiting) waiting.step();
        }
        else if (ev.type === "answer") {
          gotAnswer = true;
          anim.live = false;
          anim.done();
          hush();                      // the wait is over before a word of it
          /* Worked out before a word is spoken, because what is said out
             loud ends with one of these and the list is built here. Said
             first, it read out whatever had been suggested after the
             previous question. */
          /* The agent composed a drawing of its own, so the stored one is
             not offered as well: two pictures of the same thing under one
             answer reads as padding, and the second one is the one nobody
             asked for. */
          const extras = agentExtras(question, (ev.diagrams || []).length > 0);
          voiceAfterAnswer(spokenAgentAnswer(ev.text));
          if (stage) { stage.classList.add("settled");
            setTimeout(() => stage.remove(), 700); }
          const v = ev.verification || {};
          const refs = agentRefs(ev.text);
          const clean = v.clean;
          /* An answer about this tool, or about something the library was
             never going to hold, reads no papers - so "every figure traced
             to a source" is a claim about sources it never had. The report
             says whether it was checked; the badge says the same. */
          const checked = v.checked !== false;
          out.innerHTML =
            `<div class="prose">${md(ev.text, refs)}</div>`
            + (ev.figures || []).map((f) =>
                `<div class="figwrap"><img alt="Chart produced by the analysis"
                  src="data:image/png;base64,${f.png_base64}"></div>`).join("")
            /* A hole per diagram, filled below once the markup is in the
               document: the drawings size themselves to the width they are
               given, and a host that is not on the page yet has no width.
               The same reason every chart in this application is a slot
               rather than a string. */
            + (ev.diagrams || []).map((_, i) =>
                `<div class="dgmhole" data-dgm="${i}"></div>`).join("")
            + agentSources(refs)
            // Before the footer, not after it: the drawing and the questions
            // are part of the answer, and "3 steps, 4s" ends it.
            + extras
            + `<div class="acts">
                 <button class="btn" data-save>Save to notebook</button>
                 ${ev.replayed ? `<span class="badge-v">Replayed, identical to before</span>` : ""}
                 <span class="badge-v ${!checked ? "" : clean ? "ok" : "warn"}">${
                   !checked ? "Answered without the library"
                   : clean ? "Every figure traced to a source"
                   : `${(v.numbers_unsupported || []).length} figure(s) unverified`}</span>
                 <span class="dim">${ev.rounds} steps · ${ev.seconds}s</span></div>`;
          label.textContent = `Worked for ${ev.seconds}s across ${ev.rounds} steps`;
          // Past tense now there is an answer under it. The line that said
          // "Trying the agent instead" never changed, so a thread that had
          // finished answering still read as though it were still trying.
          handoverDone(turn, "agent");
          turn.querySelector(".sdot").classList.remove("live");
          turn.querySelector(".steps").open = false;
          drawSpreads(out);
          /* Drawn from the spec the agent composed, by the same code the
             rules side uses. Nothing here is generated at the time of
             asking: the agent named pieces and gave them parameters, and a
             piece it named that does not exist drew nothing on purpose. */
          for (const hole of out.querySelectorAll("[data-dgm]")) {
            const spec = (ev.diagrams || [])[Number(hole.dataset.dgm)];
            const drew = spec && window.Primitives
              && Primitives.compose(hole, spec);
            if (!drew) hole.remove();
            /* The agent composes from parts, so the offer follows the first
               part that names a structure with a solid form. */
            else for (const part of (spec.parts || [])) {
              if (window.Solids && Solids.forFlat(part.primitive)) {
                offerSolid(hole, part.primitive, part.params || {});
                break;
              }
            }
          }
          /* Asked for in three dimensions, on this path too. The agent has
             no solid in its catalogue - it composes flat parts, and a tube
             is not one of them - so a question that said "in 3D" and named
             a structure would otherwise come back with prose and no
             picture, on the side of the application that gets the harder
             questions. */
          const turn3d = window.Solids && Solids.wantsTurned(question);
          if (turn3d && !out.querySelector(".sol-svg")) {
            const card = document.createElement("div");
            card.className = "card";
            card.innerHTML = "<h3>Turn it in your hand</h3>";
            const host = document.createElement("div");
            card.appendChild(host);
            out.insertBefore(card, out.querySelector(".acts"));
            let built = null;
            try { built = Solids.mount(host, { solid: turn3d }); } catch (e) {}
            if (!built) card.remove();
          }
          animateBlocks(out);
          out.querySelector("[data-save]")?.addEventListener("click", (e) => {
            saveNote(question, out.innerText.slice(0, 900), refs.items.length);
            e.target.textContent = "Saved"; e.target.disabled = true;
          });
        }
        else if (ev.type === "error") {
          anim.live = false;
          hush();
          anim.stop(); if (stage) stage.remove();
          turn.querySelector(".sdot").classList.remove("live");
          label.textContent = "Could not finish";
          // In replay mode a new question is not a failure, it is simply one
          // the agent has not been asked yet. Say that, and offer the ones it
          // has, rather than printing a key-is-missing error at a researcher.
          failed = ev.code === "no_model" && AGENT.replay
            ? "The agent has not researched this one, and will not guess."
            : (ev.message || "The agent could not finish.");
          // With a fallback coming, do not also print the agent's own error
          // page - the answer below it is the thing the reader wants.
          if (!opts.from) { break; }
          /* A run that ends here ends here: no answer is coming, so the
             line above must stop saying it is looking. Left alone it read
             "Looking further." over a page that had given up. */
          const ho = turn.querySelector(".handover");
          if (ho) ho.remove();
          if (ev.code === "no_model" && AGENT.replay) {
            out.innerHTML = `<div class="refusal"><h3>Not researched yet</h3>
              <p>This deployment replays questions the agent has already worked
                 through. It has not been asked this one, and it will not guess.</p>
              <p class="dim">These it has researched &mdash; each replays in full,
                 step by step:</p>
              <div class="chips inline">${AGENT.saved.map((s, i) =>
                `<button style="--i:${i}" class="agentchip" data-q="${esc(s.question)}">
                  <svg class="ic" viewBox="0 0 22 22"><use href="#i-spark"/></svg>
                  ${esc(s.question)}</button>`).join("")}</div>
              <p class="dim" style="margin-top:14px">To let it research anything,
                 set a model key on the server. Instant mode answers this question
                 now, by rule, and needs no model.</p></div>`;
            out.querySelectorAll("[data-q]").forEach((bq) =>
              bq.addEventListener("click", () => askAgent(bq.dataset.q)));
          } else {
            out.innerHTML = `<div class="refusal"><h3>The agent could not answer</h3>
              <p>${esc(ev.message)}</p>
              <p class="dim">Instant mode still works and needs no model.</p></div>`;
            voiceAfterAnswer("The agent could not finish that one.");
          }
        }
      }
    }
    if (!gotAnswer && !failed) {
      // The stream ended without saying why. On a phone that is almost
      // always the connection rather than the agent, and one more attempt
      // is cheaper than a wrong answer - but only one.
      failed = DROPPED;
    }
  } catch (err) {
    anim.live = false;
    hush();
    anim.stop(); if (stage) stage.remove();
    failed = String(err.message || err);
    /* Only where there is nothing to cover. An answer that arrived and was
       followed by an error is still an answer, and a failure card painted
       over it would be the one thing on screen that is untrue. */
    if (opts.from && !gotAnswer) {
      out.innerHTML = `<div class="refusal"><h3>The agent could not be reached</h3>
        <p>${esc(plainError(failed))}</p></div>`;
    }
  } finally {
    // However this turn ended, it is over and it must not still be ticking.
    hush();
    busy = false; $("send").disabled = false; working(false); working(false);
    /* One more go, into the same turn, when the connection dropped rather
       than the agent refusing. Only once, and only for a dropped stream:
       an agent that answered with an error has answered, and asking again
       spends a model call to be told the same thing. */
    if (failed === DROPPED && !opts.retried) {
      turn.querySelector(".steps")?.remove();
      turn.querySelector(".research")?.remove();
      return askAgent(question, { ...opts, retried: true, into: turn });
    }
    /* The library answers whenever the agent did not, whichever engine was
       asked first.
     *
       This used to run only when the agent had been asked directly. A
       question escalated from the library and then dropped mid-stream
       satisfied neither this branch nor the catch, so nothing was painted
       at all: an empty reply under a line still saying "Looking further."
       Falling back cannot loop, because the run it starts is marked as
       coming from the agent and a marked run never escalates. */
    if (failed && !gotAnswer) {
      /* The agent could not answer. The library always can, and costs
         nothing. The turn is kept either way and the answer lands in it:
         this used to delete the turn when the agent had shown no real
         working - a missing key produces an empty shell - and ask a fresh
         question underneath, which put the same question on the screen
         twice. What goes is the empty panel, not the exchange. */
      if (!body.children.length) {
        turn.querySelector(".steps")?.remove();
        turn.querySelector(".research")?.remove();
      } else {
        turn.querySelector(".sdot")?.classList.remove("live");
        label.textContent = "Stopped";
      }
      /* Out loud, the mode toggle is not something anybody can see, and
         flipping it mid-conversation means the next thing they say also
         goes to the wrong engine. The fall back answers this one question
         and the conversation stays where it was. */
      if (!VOICE.on) syncMode("instant");
      // Into the same turn, so a question the agent could not run reads as
      // one exchange rather than as having been asked twice.
      return ask(question, { from: "agent", why: failed, into: turn });
    }
    $("ask").focus();
  }
}

/* Last line of the file, so every declaration above exists before anything
   in here reaches for one. */
start();
