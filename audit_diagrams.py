#!/usr/bin/env python3
"""Does the picture answer the question that was asked?

The drawings cannot be geometrically wrong. tests/primitives.js sees to
that: it measures bond lengths, counts neighbours, checks that a zone is a
regular hexagon on the right axis. Nothing in any of that notices a
perfectly correct picture of the wrong subject - a flawless sheet of
graphene under a question about the band gap. That failure renders exactly
as confidently as a right answer, and until this file there was no signal
of it anywhere in the build: no log, no score, no complaint.

There are three ways to find out, and this holds all three.

--review reads what has actually been drawn. Every agent run is already
stored whole, so the question and the spec it produced are both on disk;
this prints them side by side. Fifty real questions take two minutes to
read, and a mismatch is obvious to anybody, which makes it the cheapest
honest answer to "how would you know".

--score is the measurement. A fixture set of questions, each with the
pieces that would be a fair answer, run past the model and counted. It asks
only for the choice, not for a whole agent run: the question under test is
which picture gets picked, and isolating it costs a tenth as much and says
more. It therefore does not measure whether the model remembers to draw at
all in the middle of a long tool loop, which is a different question.

--record writes the figure down with its date and its sample size, the same
way audit_accuracy.py does, because a rate with no sample size beside it is
a sales claim.

    python3 audit_diagrams.py --review 40
    python3 audit_diagrams.py --score
    python3 audit_diagrams.py --score --record --by "first run"
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
from datetime import datetime, timezone

import db
import diagram_spec

# Each fixture: the question, and `ok` - every piece that would be a fair
# answer to it. `ok` is a judgement, and it is the part of this file to
# argue with: a score only means what its answer key means. A drawing passes when it is not empty and every piece in it
# is in `ok`, so both halves of the failure are caught: the wrong picture,
# and three right ones where one was asked for. `skip` marks a question a
# good answer may leave undrawn.
#
# The second group is the one that matters. Anybody can route "show me the
# Dirac cone" to the bands; the test is whether "why does graphene have no
# band gap" gets there too, when the word is never said.
FIXTURES: list[dict] = [
    # --- asked for by name -------------------------------------------
    {"q": "Show me the Dirac cone.", "ok": {"bands"}},
    {"q": "Draw the Brillouin zone of graphene.", "ok": {"zone"}},
    {"q": "What does the Raman spectrum of monolayer graphene look like?",
     "ok": {"raman"}},
    {"q": "Explain the magic angle in twisted bilayer graphene.",
     "ok": {"moire"}},
    {"q": "Draw a nanoribbon with an armchair edge.", "ok": {"ribbon"}},
    {"q": "Show me the unit cell of graphene.", "ok": {"sheet"}},
    {"q": "Draw a nanopore in a graphene membrane.", "ok": {"pore"}},
    {"q": "How far apart are the layers in graphite?", "ok": {"stack"}},
    {"q": "Show me a transfer curve for a graphene transistor.",
     "ok": {"transfer"}},
    {"q": "What does the density of states of graphene look like?",
     "ok": {"bands"}},
    {"q": "Draw a vacancy defect in a graphene sheet.", "ok": {"sheet"}},
    {"q": "What is graphene oxide?", "ok": {"oxide", "sheet"}},

    # --- the picture is implied, never named -------------------------
    {"q": "Why does graphene have no band gap?", "ok": {"bands", "zone"}},
    {"q": "Why do electrons in graphene behave as if they had no mass?",
     "ok": {"bands"}},
    {"q": "How can you tell monolayer graphene from bilayer?",
     "ok": {"raman", "stack"}},
    {"q": "How would you check whether a sample is really one layer thick?",
     "ok": {"raman", "stack"}},
    {"q": "How does graphene take the salt out of seawater?", "ok": {"pore"}},
    {"q": "Why do the two edges of a graphene ribbon behave differently?",
     "ok": {"ribbon"}},
    {"q": "What happens to graphene when you oxidise it and reduce it again?",
     "ok": {"oxide"}},
    {"q": "How is graphene grown by chemical vapour deposition?",
     "ok": {"route"}},
    {"q": "What is intercalation?", "ok": {"stack"}},
    {"q": "Why does adding layers change what graphene does?",
     "ok": {"stack", "bands"}},
    # device belongs here: two cross-sections side by side is a fair answer
    # to "what makes them different", and leaving it out was this file being
    # narrow rather than the model being wrong.
    {"q": "What makes a graphene transistor different from a silicon one?",
     "ok": {"transfer", "bands", "device"}},
    {"q": "What does nitrogen doping do to graphene?",
     "ok": {"sheet", "bands"}},
    {"q": "What is a moire superlattice?", "ok": {"moire"}},
    {"q": "Where do graphene's bands actually touch?", "ok": {"zone", "bands"}},
    {"q": "Is ten layers of graphene still graphene?", "ok": {"stack"}},
    {"q": "What does a missing atom do to a sheet of graphene?",
     "ok": {"sheet"}},
    {"q": "Why is graphene impermeable to everything except through a hole?",
     "ok": {"pore", "sheet"}},
    {"q": "What are the functional groups on graphene oxide?", "ok": {"oxide"}},

    # --- a good answer may draw nothing ------------------------------
    {"q": "What is graphene?", "ok": {"sheet"}, "skip": True},
    {"q": "Why is graphene so strong?", "ok": {"sheet"}, "skip": True},
    {"q": "What is graphene used for?", "ok": {"sheet", "pore", "device"},
     "skip": True},
    {"q": "How do you make a graphene field-effect device?",
     "ok": {"device", "route", "transfer"}, "skip": True},

    # --- no picture answers this -------------------------------------
    {"q": "What is the median specific capacity reported for Si/rGO anodes?",
     "ok": set()},
    {"q": "How many papers in the library mention thermal conductivity?",
     "ok": set()},
    {"q": "What is the highest tensile strength reported for graphene?",
     "ok": set()},
    {"q": "Compare the specific capacitance of rGO and CVD graphene.",
     "ok": set()},
    {"q": "Has the reported mobility of graphene changed since 2015?",
     "ok": set()},
    {"q": "Convert 1500 mAh/g into Ah/kg.", "ok": set()},
    {"q": "Which journals publish the most graphene membrane work?",
     "ok": set()},
    {"q": "Summarise what the library says about graphene supercapacitors.",
     "ok": set()},
    {"q": "Who is the prime minister of India?", "ok": set()},
    {"q": "What can you do?", "ok": set()},
    {"q": "What is the specific surface area of graphene?", "ok": set()},
    {"q": "List the five most cited papers on graphene oxide.", "ok": set()},
]

SCHEMA = """
CREATE TABLE IF NOT EXISTS diagram_audit (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    sample     INTEGER NOT NULL,   -- questions put to it
    hit        INTEGER NOT NULL,   -- answered with a fair picture
    wrong      INTEGER NOT NULL,   -- drew something, and not a fair one
    missed     INTEGER NOT NULL,   -- drew nothing where a picture was owed
    spurious   INTEGER NOT NULL,   -- drew where no picture answers
    provider   TEXT,
    model      TEXT,
    judged_by  TEXT,
    audited_at TEXT NOT NULL,
    detail     TEXT
);
"""

# Worded to match what the shipped prompt tells the model, and no more than
# that. An earlier draft added "or when the question is better answered in
# words alone", which is not in the shipped prompt, and that one clause
# turned six right answers into six misses: asked to show the Dirac cone the
# model drew nothing, and the score said the model was at fault. Everything
# this file adds to the real instructions is a thumb on the scale.
ASK = ("A reader asked the question below. Decide what to draw, using only "
       "the pieces in the list you were given.\n\n"
       "Answer with JSON and nothing else:\n"
       '  {"parts": ["name", ...], "why": "one short sentence"}\n'
       'Use {"parts": []} only when no piece on the list shows what was '
       "asked for.\n\n"
       "Question: ")


def instructions() -> str:
    """The real prompt text, so this measures what actually ships."""
    import agent
    import agent_tools
    body = agent.SYSTEM
    start = body.find("SHOWING RATHER THAN TELLING")
    rule = body[start:body.find("\n\n", body.find("Say nothing about the"))] \
        if start >= 0 else ""
    desc = [s["function"]["description"] for s in agent_tools.tool_specs()
            if s["function"]["name"] == "draw_diagram"][0]
    return rule.strip() + "\n\n" + desc


# Room for the model to think and still answer. The first version of this
# allowed 300 tokens, the model spent all 300 reasoning, and the empty reply
# that came back was scored as "drew nothing" - four invented failures in the
# first six questions, every one of them this file's fault. A measurement
# that cannot tell its own failure from the thing it is measuring is worse
# than no measurement, because it is believed.
ROOM = 1400


def choose(question: str) -> tuple[list[str] | None, str]:
    """One call: which pieces, and why. No tools, no rounds.

    Returns (None, reason) when there was no usable reply at all, which is
    counted apart from anything the model actually chose.
    """
    import llm
    for wait in (0, 20, 60):
        if wait:
            time.sleep(wait)
        try:
            reply = llm.chat([{"role": "system", "content": instructions()},
                              {"role": "user", "content": ASK + question}],
                             temperature=0.0, max_tokens=ROOM)
            break
        except llm.LLMUnavailable as exc:
            last = str(exc)
    else:
        return None, f"no reply: {last[:70]}"

    said = (reply or {}).get("text") or ""
    if not said.strip():
        return None, "no reply: empty"
    grab = re.search(r"\{.*\}", said, re.S)
    if not grab:
        return None, f"unparsed: {said[:60]}"
    try:
        out = json.loads(grab.group(0))
    except Exception:
        return None, f"unparsed: {said[:60]}"
    if "parts" not in out:
        return None, f"unparsed: {said[:60]}"
    # A part comes back as a bare name or as an object carrying its
    # parameters, depending on the model's mood. Reading only the first
    # shape dropped the second on the floor and scored it as nothing drawn -
    # the third time this file invented a failure and blamed the model.
    parts = []
    for item in (out.get("parts") or []):
        if isinstance(item, dict):
            item = (item.get("primitive") or item.get("name")
                    or item.get("piece") or "")
        name = piece_name(item)
        if name:
            parts.append(name)
    return parts, str(out.get("why") or "")[:90]


def piece_name(said) -> str:
    """The piece a reply names, however it chose to write it down.

    "bands", {"name": "bands", "view": "cone"} and "bands(view=cone)" all
    name the same piece. Reading only the first of those scored the other
    two as nothing drawn, which is the whole of this file's error rate so
    far and none of the model's.
    """
    text = str(said or "").strip().lower()
    return re.split(r"[\s(\[{:,]", text)[0].strip("\"'`")


def verdict(fix: dict, drew: list[str]) -> str:
    """hit, wrong, missed or spurious - named so the failures stay apart."""
    ok = fix["ok"]
    if not ok:
        return "spurious" if drew else "hit"
    if not drew:
        return "hit" if fix.get("skip") else "missed"
    return "hit" if all(p in ok for p in drew) else "wrong"


def score(limit: int | None, pace: float) -> dict:
    rows = []
    counts = {"hit": 0, "wrong": 0, "missed": 0, "spurious": 0, "noreply": 0}
    for i, fix in enumerate(FIXTURES[:limit or len(FIXTURES)]):
        if i and pace:
            time.sleep(pace)          # the free tier runs out in six questions
        drew, why = choose(fix["q"])
        v = "noreply" if drew is None else verdict(fix, drew)
        counts[v] += 1
        rows.append({"q": fix["q"], "drew": drew,
                     "ok": sorted(fix["ok"]) or ["(nothing)"],
                     "verdict": v, "why": why})
        mark = {"hit": "ok", "wrong": "WRONG", "missed": "MISSED",
                "spurious": "DREW ANYWAY", "noreply": "no reply"}[v]
        print(f"  {mark:11} {fix['q'][:54]:54} "
              f"{', '.join(drew) if drew else ('-' if drew is None else 'nothing')}")
    return {"rows": rows, "counts": counts}


def review(limit: int) -> None:
    """What has actually been drawn, out of the stored runs."""
    conn = db.connect()
    try:
        rows = conn.execute(
            "SELECT question, events_json, stored_at FROM agent_cache"
            " ORDER BY stored_at DESC LIMIT ?", (limit,)).fetchall()
    except Exception as exc:
        sys.exit(f"no stored runs to read: {exc}")
    finally:
        conn.close()
    if not rows:
        print("Nothing stored yet. Ask the agent some questions first.")
        return
    drawn = 0
    for r in rows:
        try:
            events = json.loads(r["events_json"])
        except Exception:
            continue
        specs = []
        for ev in events:
            specs.extend(ev.get("diagrams") or [])
        parts = [p["primitive"] for s in specs for p in s.get("parts", [])]
        if parts:
            drawn += 1
        note = diagram_spec.mismatch(r["question"], parts)
        print(f"\n  {r['question'][:76]}")
        print(f"    drew: {', '.join(parts) if parts else 'nothing'}")
        for s in specs:
            if s.get("caption"):
                print(f"    said: {s['caption'][:76]}")
        if note:
            print(f"    !!    {note[:100]}")
    print(f"\n{drawn} of {len(rows)} stored runs drew something.")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--review", type=int, metavar="N", nargs="?", const=40,
                    help="print the last N stored runs and what they drew")
    ap.add_argument("--score", action="store_true",
                    help="put the fixture questions to the model and count")
    ap.add_argument("--limit", type=int, help="score only the first N fixtures")
    ap.add_argument("--record", action="store_true",
                    help="write the scored result down with today's date")
    ap.add_argument("--by", default="", help="who ran it")
    ap.add_argument("--pace", type=float, default=4.0, metavar="SECONDS",
                    help="wait between questions (a free tier needs it)")
    ap.add_argument("--fixtures", action="store_true",
                    help="print the question set without calling anything")
    args = ap.parse_args()

    if args.fixtures:
        for f in FIXTURES:
            want = ", ".join(sorted(f["ok"])) or "(nothing)"
            print(f"  {f['q'][:64]:64} -> {want}"
                  + ("  [or nothing]" if f.get("skip") else ""))
        print(f"\n{len(FIXTURES)} questions.")
        return

    if args.review is not None:
        review(args.review)
        return

    if not args.score:
        ap.print_help()
        return

    import llm
    if not llm.configured():
        sys.exit("No model key is set, so there is nothing to ask. "
                 "Set one and run this again.")
    print(f"Putting {args.limit or len(FIXTURES)} questions to "
          f"{llm.provider_name()} / {llm.model_name()}.\n")
    out = score(args.limit, args.pace)
    c = out["counts"]
    n = len(out["rows"]) - c["noreply"]      # only what it actually answered
    pct = 100 * c["hit"] / max(n, 1)
    print(f"\n  {c['hit']} of {n} fair ({pct:.0f}%)."
          f"  wrong {c['wrong']}, missed {c['missed']},"
          f" drew anyway {c['spurious']}")
    if c["noreply"]:
        print(f"  {c['noreply']} question(s) got no usable reply and are not "
              f"in that figure.")
    print(f"  A sample of {n} puts it within about "
          f"{100 * (0.5 / max(n, 1) ** 0.5):.0f} points either way.")

    if args.record:
        import llm as _llm
        conn = db.connect()
        conn.executescript(SCHEMA)
        conn.execute(
            "INSERT INTO diagram_audit(sample, hit, wrong, missed, spurious,"
            " provider, model, judged_by, audited_at, detail)"
            " VALUES(?,?,?,?,?,?,?,?,?,?)",
            (n, c["hit"], c["wrong"], c["missed"], c["spurious"],
             _llm.provider_name(), _llm.model_name(), args.by,
             datetime.now(timezone.utc).isoformat(timespec="seconds"),
             json.dumps([r for r in out["rows"] if r["verdict"] != "hit"])))
        conn.commit()
        conn.close()
        print("  recorded.")


if __name__ == "__main__":
    main()
