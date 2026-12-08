# Graphene Research Agent

A research workbench for graphene — batteries, electronics, sensors, membranes,
composites, coatings, thermal transport, photonics, catalysis, biomedicine,
toxicity and production. It answers from stored data and nothing else:
reference entries for the fundamentals, measurements pulled out of published
papers, and calculators you can audit.

**285 reference entries · 23,377 measurements · 104,649 papers · 34 compounds ·
28 calculators.** The measurements come in two halves: 12,172 battery
performance figures — capacity, retention, cycle life, rate, efficiency — and
11,205 material properties across nineteen families, from thermal conductivity,
sheet resistance and Young's modulus to band gap and work function for
semiconductors, photoresponsivity, detectivity and response time for
photodetectors, and detection limits in gas and in solution for sensors.
15,618 of them are verified; the rest carry a flag
saying what is doubtful about them, and the answering engine serves verified
rows only.

Most were read from abstracts. 2,591 came from the full text of 1,168
open-access papers, fetched from the Europe PMC open-access subset into a
separate file that is not shipped: the body is forty thousand characters where
an abstract is twelve hundred, and the conditions a researcher asks for — at
what current, after how many cycles — are in the body. About 29% of the gold
and diamond open-access papers tried could be retrieved in full.

The library is no longer only graphene. Fourteen searches cover the materials
it is weighed against — MXene, the dichalcogenides, hexagonal boron nitride,
black phosphorus, silicon anodes, hard carbon, LFP and NMC cathodes, solid
electrolytes, zinc-ion, potassium-ion and carbon nanotubes — because a tool
that only knows graphene cannot answer the question a researcher actually
asks, which is how it compares. Those searches ask for no graphene term at
all, and a paper found only by one of them is labelled with the material it
was measured on and never answers a question about graphene.

### How much of it is right

Measured, not asserted. Rows are drawn at random and judged one at a time
against the sentence stored beside them, in samples of about twenty:

| | the value | the material |
|---|---|---|
| Battery findings | 19 of 20 | 17 of 18 |
| Material properties | 17 of 20 | |
| Battery findings read from full papers | 12 of 15 | |
| Material properties read from full papers | flagged, never used to answer | |

Twenty rows is a small sample and the interval around each figure is wide, so
these are the order of the thing and not a precise rate. What the audits are
really for is finding the classes of error, and every round has found some.

The second audit is the one worth reading. The library had just grown from
83,409 papers to 104,649 by adding the materials graphene is weighed against,
and accuracy **fell**: 61 of 73 rows across the four populations, against 66
of 73 the day before. Not because the new papers are worse, but because they
compare. A graphene paper reports what a graphene electrode did; a paper about
MXene or hard carbon spends half its abstract setting its figure against
somebody else's, and a sentence full of comparisons is full of numbers that
are not the result. Twelve wrong rows gave six classes of error — bounds read
as values, controls read as results, credits in wordings the guard did not
know, other fields' durability tests, changes read as values, and listed pairs
read by proximity. Fixing them took the battery rows to 19 of 20 and the
property rows to 17 of 20 on fresh samples.

Three rounds of audit and fixing over one day took it from 61 of 73 to 65 of
73 — back to where the graphene-only library stood at 66 of 73, while being a
quarter larger and covering fourteen materials it could not answer about
before. Every round was the same shape: read the rows, find what classes of
sentence the new papers contain that the old ones did not, and guard those.

The lesson is worth keeping: more data made the library less accurate, and
only measuring it again showed that. Every widening from here gets audited.

The material label is a separate question from the value, and a weaker one: a
row can carry the right number against the wrong material, which matters to
anyone filtering by material. A label is taken from the sentence where the
sentence names one. Where it does not, the paper is the fallback and has to
mean it — a name in the title is the paper's subject, but a name said once
somewhere in an abstract is as often the counter-electrode or a line of
background. That slice was judged 8 of 12 right, and in every wrong case the
name was said exactly once, while every multiply-named one was right. So a
name found only in the abstract now has to be said twice; otherwise the row
keeps the less specific label it can support, which is worth more than a
precise label that is false.

An abstract is the authors' own claims about their own sample, which is why it
reads so much more cleanly than a body. A body also holds other groups'
numbers, standards' minimums, textbook constants and control samples. Guards
refuse the classes that recur — a figure credited to another paper, a baseline
in a from-to comparison, a control, a general claim, a value every paper in
the field quotes — and three rounds of them did not close the gap on the
property rows, because the tail is long: an error bar, a modulus quoted beside
a strength, "are reported as", "agrees with a value of". So those rows are
stored flagged rather than verified. They stay searchable and each carries its
sentence, and none of them can answer a question. Closing that gap wants a
reader that can judge a sentence, not another pattern.

### Asking a model to check the rows

Patterns could not close the gap on the rows read from bodies, so the obvious
next move was to put each row to a model: one question, against the one
sentence that row came from — do these authors say they measured this property
on their own material at this value? The model is a filter over text that is
already here, never a source. It cannot introduce a number or reach a paper,
and the worst a wrong answer does is trust or distrust a single row whose
sentence is stored beside it either way.

Which direction that is worth using was then measured, on twenty-seven rows
already judged by hand, and the answer was not the expected one.

As a **promoter** it is too loose. It passed 2 of the 18 rows judged wrong and
recovered 5 of the 9 judged right, which over the 577 flagged rows is about
235 promoted at 91% — leaving the answer path at 94.9% against 95% now. All of
the risk of putting a model in the trust path for no measurable gain. So
`--promote` exists, is off, and stays off unless those rates improve.

As a **demoter** it earns its place. Twice it refused a row this project had
accepted, and both times it was right: "the specific surface area of the V2O5
and V2O5/RGO composite were 31.12 and 52.17" filed under V2O5, and a sw-GS/PW
composite's conductivity filed under rGO. Both are material labels, already
the weakest axis. In a small sample of rows that currently answer questions it
refused a sheet resistance belonging to a PPy-jute supercapacitor and a solar
efficiency stored as an optical transmittance. Refusing a row costs recall and
nothing else, because the row keeps its sentence and stays searchable.

It is also not deterministic: asked the same row twice at temperature zero it
changed its answer, so a verdict counts only where two independent asks agree.

What limits this is the budget rather than the reading. The free tier allows
8,000 tokens a minute and about a thousand requests in five and a half hours,
and counts what a request reserves rather than what it uses. Four rows to a
call, asked twice, is a row every few seconds at best: the 577 flagged rows
are a half-hour job and the 7,273 rows that answer questions are an overnight
one. So `judge_rows.py` writes each verdict as it arrives and skips what it
has already judged — it is meant to be started, left, and started again.

What the audits found, each of which had reached the shipped library:

- A femtogram is not a farad. 58 rows were biosensor detection limits —
  "1.0 fg/mL" — filed as specific capacitance, because the unit patterns are
  compiled case-insensitively and f is the lowercase of F.
- An uncertainty is not a value. "670 ± 5 L m⁻²h⁻¹bar⁻¹" stored 5, and
  "617 ± 5 mAh g⁻¹" stored 5, because 5 is the number nearest the unit.
- `round(x, 6)` is six decimal places, so a conductivity of 4.85×10⁻¹¹ S/cm
  became exactly 0.0.
- A pattern that cannot span a thousands separator matches the trailing group
  on its own: "after 10,000 cycles" captured "000", and 314 rows carried a
  cycle count of zero beside a real retention figure.
- The same shape in the property patterns read only the separated form, so a
  mobility of "11900 cm² V⁻¹s⁻¹" stored 1900 and "250000" was lost in silence.
- A retention percentage is a battery figure only if what was retained is a
  capacity and what it survived was charge cycling. Flexibility tests, a
  stretching test and a solar cell's stability were all stored as capacity
  retention; 471 rows retained a capacitance rather than a capacity and now
  say so.
- A capacity can be a setting rather than a result: "a cutoff specific
  capacity of 600 mAh/g" is the number the experimenter chose.
- Matched case-insensitively, `\bGO\b` matches the verb "go", so "we then go
  on to measure the sample" was labelled graphene oxide.
- PubMed leaves "[Formula: see text]" where a formula stood. It was shown to
  anyone reading the source quote of 18 rows, and in one it split a number.
- A gas-adsorption durability test is not a battery's. "evaluates the
  CO2-adsorption relevance and cycling stability of graphene oxide–silica"
  had put one in the battery table.

Of the 83,409 papers, 68,037 were matched by a search requiring a graphene
term in the title, and 15,372 only by one that reads the abstract as well — so
the second group includes papers that mention graphene rather than study it.
A further 6,283 came from `battery-basics` and `beyond-lithium`, the only two
of the sixty-two searches that ask for no graphene term at all, deliberately,
so the library can describe the field graphene sits in. They account for 1,466
of the measurements, each labelled with the material it was measured on, and
none of them is used to answer a question about graphene. These figures are
counted from how each paper was found rather than from its text, because the
abstracts that do not fit the size budget are dropped before shipping, and a
paper that named graphene only in a dropped abstract would otherwise look as
though it never named it. The same split is shown on the Papers tab in the
app, so it travels with the total rather than sitting only here.

Two ways to ask. **Instant** runs on rules alone: no model,
no network, the same answer every time. **Agent** gives a language model
fifteen tools over the same data, checks every number and every citation it
produces against what the tools actually returned, and makes it correct itself
once before you see the answer.

The two hand over to each other, and the test is whether the shape of the
answer matches the shape of the question rather than whether Instant refused.
Instant almost never refuses: asked *why* silicon anodes crack it returns a
table of capacities, and asked *how much* graphene strengthens epoxy it returns
quoted prose with no figure in it. Both look like answers. Neither is one, and
both now go to the agent, as does a question about which option is better.

Any answer that comes back as quoted passages goes too, whatever was asked.
That branch exists for when the rules found nothing to extract, and it says so
on screen — "No comparable numbers were extracted for this question" — so it is
Instant reporting its own failure, and the agent reads the same papers and
writes the answer out of them. The toggle follows whichever engine is actually
running, rather than the one that was picked.

A researcher's own data sits between the two. The order is: the library,
then whatever they have added, then the agent — each step running only because
the one before it came up short. Their figures also appear *beside* a library
answer whenever both have something to say, in their own frame with their own
count, never blended into the median.

That matching is deliberately conservative. The question has to agree with the
row on subject — the material, the chemistry, the property — not merely share
a word with it. An early version counted any two matching words and attached a
researcher's zirconium run to a question about silicon anodes, because they
shared "capacity", "anode" and a graphene form. A researcher who sees their own
result against somebody else's question stops trusting the screen, which costs
more than a missed match.

Going the other way, when the agent cannot run - no key, no quota, or a
question it has not researched - Instant answers instead, and the agent's
working stays on screen if it got far enough to show any.

Three guards keep this from running away. A handed-over run never hands back,
so a question costs at most one attempt from each engine. A question refused as
outside the remit is never escalated: advice, prices, predictions and creative
writing are decisions the agent is held to as well, not misses. And a question
that matched nothing is escalated only when it touches the subject, which is
modelled from the paper titles themselves: 37,000 of them, written by the field
about itself. A tax question or a football result stops at the first refusal
instead of spending a model call to reach the same answer, while a question
about tungsten does go to the agent, because the corpus holds *Atomic Tungsten
on Graphene* and the agent should look.

## Run it

```bash
pip install -r requirements.txt
```

```bash
cp .env.example .env    # then add your OpenAlex key
```

```bash
python collect_papers.py --out data/papers.csv
```

```bash
python load_papers.py && python extract_evidence.py && python build_index.py
```

```bash
python -m uvicorn api:app --port 8000
```

Open <http://localhost:8000>. The database ships with the repository, so to
look at the interface only, the last command is the one you need.

```bash
python -m unittest discover -s tests && python scorecard.py
```

## A shareable link, with nothing to deploy

`build_demo.py` writes a static mirror into `demo/`: the same interface and the
same data, with the evidence table and the stored abstracts embedded so the
page needs no backend. Filtering, the source drawer, asking, refusing and CSV
export all work. Uploading your own PDF is the one feature it cannot offer,
because that needs the running service.

```bash
python build_demo.py && python -m http.server 8001 --directory demo
```

A published copy is at <https://claude.ai/artifact/QuP8gNZpF5guDB4NvsjFoW>. It
is private until it is shared from the page's Share menu, so share it before
sending the link to anyone.

## Where the data comes from

| Source | What it gives | Licence |
|---|---|---|
| [OpenAlex](https://openalex.org) | 83,409 paper records, 2019 onward, 18,699 of them shipping with their abstract | CC0 |
| [Wikipedia](https://en.wikipedia.org) | 285 reference entries across 19 categories, stored verbatim with a link to each original | CC BY-SA 4.0 |
| [PubChem](https://pubchem.ncbi.nlm.nih.gov) | 34 compounds: formula, mass, structure | public domain |
| This repository | 23,377 measurements extracted from the papers (12,172 battery, 11,205 material property), and 28 calculators | the repository's licence |
| [Europe PMC](https://europepmc.org) | open-access full text for 1,168 of those papers, read for measurements and not shipped | the publishers' open-access licences |

All of it is open and checkable. Nothing is paid for, and nothing is behind a
login. Every reference entry shows which source it came from and links to it,
so a reader can go and disagree with it.

## How it works

| Stage | Script | What it does |
|---|---|---|
| Collect papers | `collect_papers.py` | 42 title-anchored OpenAlex searches across applications, fundamentals and characterisation, unioned and de-duplicated on the work id |
| Collect knowledge | `collect_knowledge.py` | Reference entries from Wikipedia and compound data from PubChem, paced and retried |
| Load | `load_papers.py` | CSV into SQLite, matched on the work id |
| Full text | `fetch_text.py` | Downloads, extracts and **deletes** PDFs for papers whose licence permits it |
| Extract | `extract_evidence.py` | Reads battery performance figures out of sentences |
| Extract | `extract_properties.py` | Reads the material-property families out of the same sentences (`properties.py` holds the units and bounds) |
| Label | `label_forms.py` | Records what shape each measured sample was in — sheet, film, foam, composite. **Run it after either extractor**: they replace their rows, and the rows they write carry no form, which takes away the split between a sheet and a foam |
| Re-check | `recheck_guards.py` | Applies guards written since a row was made to the quote stored with it, and deletes what they refuse. No value is ever changed |
| Check | `plausibility.py` | Physical bounds, internal arithmetic, group outliers, unit sanity |
| Index | `build_index.py` | 500-word chunks with 50-word overlap, FTS5 |
| Search | `search.py` | BM25 with domain synonym expansion. No AI in this file |
| Answer | `answer.py` | Quantitative synthesis with citations, or refusal |
| Serve | `api.py` | The API and the interface, as one deployable unit |

The agent adds five more files, used only when **Agent** mode is on:

| Part | File | What it does |
|---|---|---|
## The sheet behind the opening screen

Stack two hexagonal lattices at a small relative angle and they interfere:
where the atoms of one fall between the atoms of the other the sheet reads
open, where they line up it reads dense, and that beat is enormously larger
than either lattice. It is called a **moire**, and at a twist of about 1.1
degrees — the magic angle — twisted bilayer graphene stops being two sheets
of carbon and becomes a superconductor.

What was there before was a honeycomb in perspective, which is a pattern
rather than a phenomenon: chicken wire, and the background of every chemistry
stock photograph.

It is **drawn, not simulated**, and that is the whole of the engineering. The
beat between two lattices twisted by θ is itself a hexagonal lattice, of
period `a / 2·sin(θ/2)` and turned by half the twist — so there is no need to
lay one lattice over another and hope the interference comes out. At 1.1° the
beat is about fifty times the lattice, which is why the beat is what you see
and the lattice is only texture.

The twist is one number that scrolling, navigation and a slow breath all
write to. Each section has its own angle, taken from its name, so moving
between sections re-registers the two sheets.

### What it cost to get there

Four approaches were measured before one was cheap enough, and the useful
findings are the negative ones:

| | |
|---|---|
| **Two tiled background images** | 50ms a frame, standing still. No arrangement of layer size, containment or promotion moved it — repeatedly blitting a small tile across a large area is simply expensive. |
| **Three canvas layers** | 16.7ms each, exactly one frame apiece, and additive. An *empty* full-screen canvas costs nothing, so it is per-layer blending. |
| **One canvas, repainting** | 70ms blocks every 0.85s — and the cause was not the drawing. It built a radial gradient and filled two million pixels with it **on every repaint**. |
| **One canvas, everything pre-rendered** | zero long tasks, 1% late. |

The lattice is laid down two columns at a time rather than in one go, because
1,400 hexagons at once was a 165ms block — long enough that a tap during it
would go unanswered. The first attempt at slicing used twelve columns, which
is 300 hexagons, which is itself a long task: the slicing was right and the
slice was far too big.

The sheet shows only on the opening screen. Everywhere else it is behind an
opaque panel where it cannot be seen — and a full-screen layer is still
composited behind a scrolling list even when something solid is drawn over
it, which cost 33ms of every frame scrolling the measurements.

### One number this repository cannot measure honestly

`tests/frame_cost.js` now measures a 1440px desktop as well as a 390px phone,
because it only ever measured the phone and a full-screen background costs in
proportion to the screen it covers. The desktop case was invisible, and it was
50ms a frame — and had been for as long as there was a background at all, not
as a result of this work.

That number is reported but gated loosely, on purpose. Profiling attributes
**0.5% of samples to this application's JavaScript** and the rest to the
browser's own rasterising, and the container this runs in has no graphics
card. An empty full-screen canvas costs nothing here; one with anything drawn
in it costs a whole frame. On a machine with a card, that blending is free.
The gate is therefore set to catch a regression that doubles it, rather than
to assert a number this environment cannot measure.

## One palette, and one height

The interface is dark, and only dark. A light theme was a second palette to
keep correct, a second set of contrast figures to check, and a second thing
for a demo to get wrong. Graphene is carbon; carbon on a lit screen is a
dark interface.

Every control a finger lands on is `--ctl` tall — 44px where the browser
reports a coarse pointer, 40px where it reports a fine one. Which applies is
decided by the input device rather than the width of the window, because a
tablet held in two hands is 1024 pixels wide and is still being poked with a
thumb.

`tests/layout_audit.js` measures nine screen sizes, from a 320px phone to a
1920px desktop, across all nine sections — 81 measurements — and reports:

| | |
|---|---|
| **overflow** | anything past the edge of the window |
| **small-target** | controls under the size the pointing device needs |
| **row-centres** | controls side by side whose centres do not line up |
| **ragged-left/right** | cards in a column with different edges |
| **short-bar** | a filled bar stopping short of its column |
| **clipped** | text overflowing the box it was given |
| **tiny-text** | anything under 11px |
| **icon-sizes** | icons of different sizes in the same place |
| **overlap** | two things a finger can hit in the same place |
| **uneven-gaps** | unequal spacing between sibling cards |

It found 298 real faults the first time it ran. The composer held three
different control heights — 37, 48 and 56 — bottom-aligned so nothing lined
up with anything, and the Ask button's label wrapped onto two lines at 320px
and was then squeezed narrower than the word "Ask". A hundred and fifty-eight
controls were too small for a thumb. The measurements pane overflowed its
window at exactly 1024px. The empty state was 200px narrower than the cards
above it.

It now reports nothing, and runs in CI.

### One spacing scale

Underneath the alignment was a quieter problem. The stylesheet used
**thirty-three different pixel values** for padding, margin and gap, and only
a third of them sat on any scale at all: 13 in one place, 15 in another, 17
in a third, with 5, 9 and 11 scattered through the rest. Each was reasonable
on its own and none of them agreed with any other, which is what "it looks
slightly cheap and I cannot say why" usually turns out to be.

There are now **thirteen**, and they are a scale:

    2  4  6  8  12  16  20  24  28  32  40  48  64

Two-pixel steps where the eye can tell them apart, four through the middle,
eight once the gaps are large enough that four stops reading as a change.
283 declarations moved onto it, none by more than two pixels.

And two tiers of box rather than four. The card types had arrived at four
different paddings separately — `16px`, `16px 20px`, `20px`, `20px 24px` —
so a card now takes `--pad-card`, a panel of prose takes `--pad-panel`, and a
bar takes `--pad-bar`. Each is wider than it is tall by one step, because
text wants more room at its sides than above it.

`tests/test_spacing_scale.py` holds the line.

Two things it is careful not to claim. It measures geometry, not beauty — a
page can be perfectly aligned and still look wrong. And it only sees what is
on screen: an element scrolled below the fold has a rectangle that happily
overlaps the bar at the bottom of the window, which is not a fault, so the
audit asks whether a finger put on a control would actually reach it.

## Speaking and listening

One way, and nobody is asked to choose it.

**With no key**, both halves are the browser's own: free, nothing downloaded,
and a flat voice that writes "graphing" for graphene.

**With `OPENAI_API_KEY` set** (or `GROQ_API_KEY`), both halves become the
hosted ones automatically.
There is nothing else to configure and no button to press: `/api/voice/status`
reports what is available and the page uses the best it is offered. The page
never sees the credential, because a page holding one would hand it to
everyone who opened the page.

What the key buys, measured by sending recorded speech through
`/api/voice/transcribe`:

| spoken | browser | hosted |
|---|---|---|
| "are gee oh" | "are gee oh" | **rGO** |
| "see vee dee grown graphene" | "CVD" rarely | **CVD-grown graphene** |
| "lithium sulfur cells" | "lithium sulphur" | **lithium-sulfur** |

It costs about £0.03 per hour of talking, and silence is never sent, so a
microphone left open in a quiet room bills nothing.

The audio is played as it arrives rather than after it has all arrived. The
supplier starts sending about half a second in and finishes at about two
seconds, so waiting for the last byte cost a second and a half of silence
after every question; the first word now comes at about one second. It is
played at 1.18x, because the voice reads at about 110 words a minute where
ordinary speech is nearer 150 — the supplier accepts a speed setting and
ignores it, so the browser does it.

### The sound of it still working

An instant answer takes about half a second and needs no sound. The agent
takes seconds — it calls tools, reads what comes back, checks its own
citations — and in a voice conversation that is a long flat silence in which
the only reasonable thought is that the thing has died.

So the wait has a sound, and the sound carries information: a soft tap every
two and a half seconds while it works, and a brighter one each time a step
finishes, so progress can be heard without looking.

It is a struck sheet, and that is not decoration. A suspended sheet of
graphene is a real resonator — a drum one atom thick — so the tap is built
the way a drum actually sounds. A circular membrane's modes are not
whole-number multiples of its fundamental, and it is that inharmonic set,
with the higher modes dying first, that stops a struck sheet sounding like a
bell or a notification. The test checks those ratios rather than trusting
them: 1.00, 1.59, 2.14, 2.30, 2.92.

Nothing is heard by anyone who has not already pressed the microphone, it
begins only after 2.2 seconds so short waits stay silent, and every way out
of an agent turn silences it — including the `finally`, so no branch added
later can leave it ticking.

The end of an answer is watched for rather than waited for. The supplier
sends a WAV header declaring two billion frames, because it does not know
the length when it starts sending, so a browser can finish the audio and
still believe there are twenty-four hours left — and the event that puts the
ears back never arrives. From the outside that looks like "it only speaks
one line": the first answer plays and the conversation never resumes.

Two things the supplier requires, and neither is in this repository:

1. A key from <https://platform.openai.com>, set as `OPENAI_API_KEY`. One
   key does the thinking, the hearing and the speaking; the hearing uses
   `gpt-transcribe` and the speaking `gpt-4o-mini-tts`, both read off the
   supplier's own API reference rather than remembered, because the names
   move and the speech endpoint accepts only four of them.
2. A key from <https://console.groq.com> as `GROQ_API_KEY` does the same job
   and is used when no OpenAI key is present. Its free tier cannot run the
   agent: eight thousand tokens a minute against a tool list that is fifteen
   hundred on its own, re-sent every round. For the voice it also needs the
   model's terms accepted once in that console; until that is done, listening
   works and speaking falls back to the browser's own voice. Either way
   `/api/voice/speak` returns the supplier's own explanation rather than a
   bare status code, because a bare status code sent this author looking in
   the wrong place for an hour.

The model names are not hard-coded. `playai-tts`, which this originally used,
was decommissioned by the supplier between one commit and the next; the model
and voice are both environment variables for exactly that reason.

There used to be three engines offered side by side in the composer, one of
them a 39&ndash;156 MB model downloaded into the browser. It was removed. A
choice between engines is not a choice anybody can make well, the download
was the single heaviest thing the application did on a cheap phone, and two
of the three were worse than the one that was free.

The reading voice is optional and provider-agnostic. Any service speaking the
OpenAI `audio/speech` shape works:

| Setting | What it is |
|---|---|
| `TTS_URL` | the address to post to, e.g. `https://api.openai.com/v1/audio/speech` |
| `TTS_API_KEY` | the key for it (`TTS_KEY_ENV` renames the variable if you need to) |
| `TTS_MODEL` | the model, default `gpt-4o-mini-tts` on an OpenAI key |
| `TTS_VOICE` | the voice, default `alloy` |

With none of these set, the browser's own voice reads the answers and nothing
is broken.

| Provider | `llm.py` | One interface over Groq, OpenAI, Anthropic and Gemini. Switching provider is one environment variable |
| Tools | `agent_tools.py` | Fifteen read-only tools over the same database. Every limit is clamped server-side, and `sql_query` accepts a single read-only `SELECT` on a read-only connection |
| Sandbox | `sandbox.py` | Runs analysis the agent writes itself, under CPU, memory, file-size and process limits, in its own session, as an unprivileged user, with no keys in the environment |
| Loop | `agent.py` | Plans, calls tools, then checks its own answer: every number must appear in a tool result and every citation must be an id a tool issued. One round of self-correction, then the unsupported sentences are struck |
| Cache | `agent_cache.py` | Stores whole runs keyed on the question, provider and model, so a demo question replays instantly and identically. A run containing an error is never cached |

Every script is safe to re-run. A failure on one paper never stops a run, and
every run writes to `run_log`.

## Why extraction is deterministic

Each row is scoped to **a single sentence**. A row exists only when that
sentence states a capacity or a retention figure, and every other number in
the row is read from the same sentence. Two consequences follow by
construction rather than by audit:

- every number carries the sentence it came from, because that is where it was
  found;
- a row is internally coherent, because its numbers were reported together.

Text verification still runs over every row and the full table is tested for
it, so the rule is enforced rather than assumed. A unit conversion is treated
as a derivation, not an extraction: a value converted from A/g to mA/g is
checked against the as-reported string it came from, and the interface shows
both.

Nothing is inferred. Two capacities in one sentence are usually a rate
comparison at two currents, not a start and an end, so an initial capacity is
recorded only where the sentence states the pair. A capacity introduced as a
theoretical limit is not stored as a measurement.

An LLM pass is available behind `LLM_PROVIDER`, and may only rephrase text
already retrieved. It cannot introduce a fact. The default path needs no model,
no key and no network, and returns the same answer every time.

## Asking out loud

One button, beside the Ask button. Press it and it listens; speak, and the
answer is read back; it listens again. Press it a second time and it stops.
There is nothing else to set.

**It cannot hear itself.** The recogniser is not running while an answer is
being spoken, so an echo is not something that has to be detected — it cannot
be produced. Two earlier versions tried to detect it: the first treated its own
sentence as an interruption and asked itself its own question, and the second
compared what came back against what was being said, which let through
anything the recogniser had mangled. The rule is now that the ears are shut,
and `tests/voice_live.js` proves it by driving a whole turn and finding
nothing attached to listen with.

**Interrupting still works**, by loudness rather than by words. The browser's
echo canceller removes most of what the speakers are doing; what is left is
measured while we speak and treated as the floor; anything well above that
floor for a quarter of a second is a person, and the answer stops. If the
microphone cannot be opened for this, interrupting is lost and nothing else
is — which is the right way round.

Three parts do the work that is not audio, and they are the ones with tests:

| Part | Problem it solves |
|---|---|
| `sayable()` | A screen reads `1,842 mAh/g`; a person says "one thousand eight hundred and forty two milliamp hours per gram". Citation markers, markdown and table pipes never reach the voice |
| `fixTerms()` | A recogniser hears "are gee oh" and the library calls it `rGO`. Also "lithium sulphur", "see rate", "c v d", "graphine" |
| `parseCommand()` | "Show me the measurements" is an instruction; "what capacity do silicon anodes reach" is a question. Telling them apart, and never mistaking one for the other |

Each kind of answer has a spoken form of one or two sentences, because a screen
can hold sixty cards and an ear cannot. The written answer with its citations
stays on screen throughout: speech is the way in and the way out, never the
record, because a spoken number cannot be clicked to see the sentence it came
from.

Two limits, said in the interface rather than left to be found. Listening does
not exist in Firefox at all, so the button is disabled there with the reason on
it; speaking works everywhere. And in Chrome the audio goes to Google's
recogniser — free, but not local, which is worth saying plainly in an app whose
other promise is that your own data never leaves the browser.

## A researcher's own data

A researcher can read their own results with the same two extractors the
library was built with: paste a results paragraph, or drop a PDF. The figures
come back under the same rule — one sentence per figure, and that sentence
travels with it — and appear as cards that open to show it, exactly as library
measurements do.

**The server stores none of it.** It extracts and returns; the rows live in the
browser that asked for them. This deployment has no login, so anything written
to the database would be readable by everyone holding the link, and unpublished
results are precisely what a researcher would be adding. `/api/extract/text`
and `/api/extract/pdf` write nothing, no PDF is retained, and
`tests/test_user_data.py` compares every table's row count across a call to
prove it.

That also keeps the library honest. A figure somebody supplied can never be
counted as published evidence, because it was never stored to be counted — the
totals do not move, and every supplied row is tagged *yours* wherever it
appears. The cost is stated on the screen: the data does not follow the
researcher to another browser, so there is a CSV export.

The agent does not see this data yet. Instant mode and the Measurements and
Properties screens do.

## Properties, and why they needed their own rules

A battery figure is unambiguous: `372 mAh/g` can only be a capacity. A material
property often is not. `5 GPa` is a modulus or a strength depending on the
words around it, `97%` is a transmittance only if the sentence says so, and
`S/cm` is electronic conduction through a film or ionic conduction through an
electrolyte — two different quantities sharing a unit.

So families with a unit of their own (W/mK, Ω/sq, cm²/V·s, m²/g, F/g,
L m⁻² h⁻¹ bar⁻¹) are matched on the unit alone. The rest must name the property
in the same sentence, and the figure taken is the one nearest that mention. When
a sentence names two properties that *share* a unit, neither is taken: there is
nothing in the text that says which figure belongs to which. A sentence naming a
strength and a conductivity still yields both, because those cannot be confused.

Three further distinctions, each added after the extractor got one wrong:

- **`dB` must end at `dB`.** `20906 dB cm² g⁻¹` is specific shielding
  effectiveness — the same figure divided by density and thickness, and a
  hundred times larger. Read as plain dB it put an impossible number at the top
  of the table.
- **Space-grouped thousands are one number.** `68 000 cm² V⁻¹ s⁻¹` matched
  `000` and stored a carrier mobility of zero.
- **A modelling word has to be near the figure.** "Theoretical calculations
  confirmed…" at the start of a long sentence does not make a capacitance
  measured at the end of it a simulation. The flag now needs the word within
  ninety characters of the number.

Known values come back out: graphene's thermal conductivity peaks near
5,300 W/mK, its Young's modulus near 1 TPa, its transmittance at 97.7%, and
carrier mobility reaches 250,000 cm² V⁻¹ s⁻¹ in encapsulated devices. Those are
in the test suite, so if they stop appearing something upstream has broken.

Medians, though, sit far below those peaks — thermal conductivity's median is
about 10 W/mK — because most papers measure graphene *in* something: a polymer,
a composite, a film. That is not an error. It is why the interface groups by
application before it compares.

## What the checks cover, and what they cannot

Covered: capacity above 5,000 mAh/g, retention above 100%, cycle counts above
100,000, temperatures outside −40 to 200 °C, voltage windows outside 0–5 V,
first-cycle efficiency above 100%, retention arithmetic that does not match its
own start and end values, group outliers beyond 3.5 robust sigma, and
magnitudes that suggest an F/g value read as mAh/g.

**Not covered.** These checks cannot tell whether a plausible number was
measured under the conditions a row claims. They cannot catch a paper that is
itself wrong. They cannot judge whether a comparison is scientifically fair.
No battery chemist has reviewed this data. Every row carries `verified`,
`flagged` or `unverified`, flagged rows are visible from the filter rail rather
than hidden, and each one says why it was flagged.

## What it answers

Six shapes of question, decided by rules rather than by a model:

| Ask | Example | What comes back |
|---|---|---|
| A definition | *What is graphene?* | The reference entry, its source, and papers and measurements that touch it — and, where the library also measures the term, its median and spread |
| A material property | *What thermal conductivity do graphene composites reach?* | Median and spread in the property's own unit, grouped by what it was measured on, with the sentence behind each figure |
| A number | *What capacity do silicon graphene anodes reach?* | The median and spread across matching measurements, a distribution chart, and the sentence behind each figure |
| A comparison | *Compare material systems on capacity* | Ranked medians per material system |
| A trend | *How has capacity changed by year?* | Median by publication year |
| A calculation | *1200 mAh/g at 3.7 V, what energy density?* | The formula, the inputs, the result, and where it sits against the library |

Anything else is refused, and it says what it searched.

## Asking questions

The answering engine reports the spread of real measurements and cites the
sentence behind each one. When retrieval is thin it says what it searched and
what it could not find, and stops. It will not answer from outside the stored
papers, and it declines questions about advice, prices, companies and
predictions, which measurements cannot answer however well the words match.

Two scorecards run in CI, because the API and the interface each have an
engine and only one of them is what a visitor meets:

- `scorecard.py` — 30 fixed questions against the API's engine, 15 that must be
  answered and 15 that must be refused.
- `tests/scorecard_ui.js` — 34 questions driven through the real page in a real
  browser, covering definitions, battery numbers, material properties,
  comparisons, trends, calculations, quoted passages and refusals.
- `tests/voice_ui.js` — 50 cases over what is spoken, what is heard and what
  counts as a command. The audio itself cannot be tested in a headless browser;
  everything either side of it can, and that is where the mistakes are.
- `tests/mydata_ui.js` — 19 cases covering a researcher's own data, including
  the two that matter: the library's totals must not move, and a second browser
  must see nothing of the first one's unpublished work.
- `tests/norefuse.js` — the two halves of scope, asserted against each other.
  Inside the subject nothing may be refused: every word of every field's own
  name and a sample of stored entries, each asked seven and six ways, must come
  back with something real. Outside it everything must still be refused, and
  those questions are chosen to share a word with a field name — a swimming
  pool's *standards*, a golf swing's *physics*, *separation* anxiety — because
  that is exactly what would slip through a field-word map.
- `tests/handoff_ui.js` — 31 cases covering which engine answers when: which
  near misses are handed over, which good answers are left alone, that the
  toggle follows the engine that is running, and the guards — out-of-remit and
  off-subject questions must not be escalated, and a handed-over run must never
  hand back.

Both fail the build on drift in either direction.

### Where the lines are drawn

Three rules stop the tool answering questions it only appears to cover, each
added after it got one wrong:

- **Whole-word matching.** "The melting point of tungsten" once matched the
  entry for tin, because *tin* sits inside *mel**tin**g*.
- **Proximity.** Terms must appear near each other, not merely somewhere in the
  same abstract. A paper can mention nuclear magnetic resonance in one sentence
  and a CVD reactor in another without being about nuclear reactors.
- **A coverage floor.** A term must appear in at least 0.8% of passages before
  the library claims to cover it. *Nuclear* and *reactor* appear in under half
  a percent; *separator* and *Raman* in several percent.

## CSV columns

`data/papers.csv` is the collected corpus.

| Column | Meaning |
|---|---|
| `openalex_id` | OpenAlex work id. The primary key, and the de-duplication key |
| `doi` | DOI without the resolver prefix. Empty for 63 of these works |
| `title`, `year`, `publication_date` | As recorded by OpenAlex |
| `journal`, `publisher` | Primary location |
| `authors` | Up to 20 names, `; ` separated, then `et al.` |
| `cited_by_count` | Citations recorded at collection time |
| `citations_per_year` | `cited_by_count / (current year − publication year + 1)` |
| `is_oa`, `oa_status` | Open access state: gold, green, hybrid, bronze, diamond, closed |
| `licence` | OpenAlex licence string, empty where none is recorded |
| `full_text_reusable` | `yes` for CC BY, CC BY-SA, CC0 and public domain; `restricted` for NC and ND terms; `unknown` for open access with no stated licence; `no` for closed. A lead, not legal clearance |
| `pdf_url`, `landing_page_url` | Best open-access location |
| `abstract` | Rebuilt from OpenAlex's inverted index. Empty for 3,303 works |
| `is_preprint` | `no` throughout this corpus |
| `source_queries` | Which of the ten searches found this paper, `\|` separated |
| `retrieved_at` | UTC timestamp of collection |

`data/scorecard.csv` records each fixed question, whether it was answered or
refused, and whether that matched the expectation.

The evidence columns are documented in the schema in `db.py` and in the
"How to read this" sheet of any Excel export.

## Deliberate departures from the brief

Three, each made for a one-week delivery with no second chance at the demo.

1. **SQLite with FTS5, not Neon Postgres with pgvector.** The corpus is a few
   thousand papers, the database is a single file that ships with the
   repository, and the product deploys as one unit rather than three. The
   schema in `db.py` mirrors the specified Postgres design, so the move is a
   port of one file.
2. **A deterministic extractor rather than Gemini.** It makes the
   source-sentence rule true by construction, gives the same answer on every
   run, and removes a network dependency and an API key from the critical
   path. The LLM hook remains, behind one environment variable, as specified.
3. **One FastAPI service serving the interface, not Next.js on a second
   origin.** No build step, no second deployment, and the design direction is
   met directly rather than by overriding a component library's defaults.

Deferred work, and the reasoning behind each deferral, is in `TODO.md`.

## Secrets

Keys live in `.env`, which is git-ignored, and in GitHub Secrets. No key
appears in the code, in a commit, in the workflow file, or in any output.

To add the OpenAlex key for the weekly refresh: open the repository on GitHub,
then **Settings** → **Secrets and variables** → **Actions** → **New repository
secret**. Name it `OPENALEX_API_KEY`, paste the key as the value, and save.
Add `MP_API_KEY` the same way if you want Materials Project reference data. The
workflow reads both from the environment and never writes them anywhere.

## Weekly refresh

`.github/workflows/collect.yml` runs at 03:00 UTC every Sunday, and on demand
from the Actions tab. It runs the whole chain, then the tests and the
scorecard, and commits the refreshed data only if it actually changed. If any
step fails, or the collection returns fewer than 3,000 papers, or the evidence
table holds fewer than 800 rows, the run fails and commits nothing.
