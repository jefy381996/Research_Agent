#!/usr/bin/env python3
"""Flag the rows that are about a different material.

A library built by searching for graphene fills up with papers comparing it
against the other two-dimensional materials, and the extractor files those
comparisons under whatever the paper is about. The result is verified rows
that read

    Young's modulus of graphene = 167 MPa

from a sentence that says Ti3C2Tx MXene, and

    thermal conductivity = 49 W/mK

from one about suspended WSe2. Every one of those sets a median it has no
business in, and no amount of better charting fixes a wrong number.

This walks the library once and applies plausibility.check_subject to rows
that currently answer questions. It adds a flag; it never deletes a row and
never changes a stored value. A flagged row keeps its sentence, stays
searchable under Measurements, and stops setting medians - so if the check is
wrong about a row, the row is still there and the flag names exactly why it
was set.

Why this is a vocabulary test and not a reading.

The sibling script, judge_rows.py, asks a model whether a sentence says what
a row claims, and its docstring explains at length why three rounds of
pattern guards failed at that question. This is a narrower question and
patterns do answer it: not "did these authors measure this", which is about
attribution, but "which material is this sentence about", which is about
which words are in it. The test fires only where a rival material is named
and no form of graphene is named anywhere in the sentence, so a graphene
composite that also mentions hBN is left alone.

It was measured rather than assumed. Thirty rows it flags were read by hand
across two samples. The first pass scored twelve of fifteen, and all three
failures were the same fault - Cu-GOH, G-gPDA-CNT and RGOp are graphene, and
the vocabulary was demanding word boundaries that papers do not write. With
the boundaries loosened on the right-hand side, a fresh sample drawn on a
seed not used while tuning read sixteen of sixteen correct.

Two patterns in the vocabulary were wrong in the other direction and both
were caught the same way, by running them rather than reading them: a
case-insensitive \\bG\\b matches the g of "F/g", "A g-1" and "m2/g", which is
most sentences here, and GP matches the GPa of every modulus in the library.
Either one makes the check believe nearly everything is about graphene and
do nothing at all, silently. tests/test_subject_check.py holds both.

    python recheck_subject.py --dry-run     say what would change
    python recheck_subject.py               flag them
    python recheck_subject.py --undo        take the flag off again
"""

import argparse
import collections
import json
import re
import sqlite3
import statistics
import sys
from datetime import datetime, timezone

import db
import plausibility

FLAG = "subject_is_not_graphene"
TABLES = ("properties", "evidence")


def rows_of(conn, table):
    return conn.execute(
        f"SELECT row_hash, source_quote, confidence, flags FROM {table}"
    ).fetchall()


def would_flag(row):
    return bool(plausibility.check_subject({"source_quote": row["source_quote"]}))


# The two tables do not agree about this column and never have: evidence
# holds a JSON array, which build_demo.py parses with json.loads, and
# properties holds a semicolon-joined string, which the interface splits on
# ";" to list the reasons. Writing the wrong one into evidence stops the
# static build dead, so each table is written in its own shape.
AS_JSON = {"evidence": True, "properties": False}


def read_flags(existing):
    """Whatever shape the cell is in, as a list of reasons."""
    if not existing:
        return []
    text = existing.strip()
    if text.startswith("["):
        try:
            loaded = json.loads(text)
        except ValueError:
            loaded = None
        if isinstance(loaded, list):
            return [str(x) for x in loaded]
    return [p for p in re.split(r";\s*", text) if p]


def write_flags(flags, as_json):
    return json.dumps(flags) if as_json else ";".join(flags)


def add_flag(existing, reason, as_json):
    flags = read_flags(existing)
    if any(f.startswith(FLAG) for f in flags):
        return None                      # already carries it; nothing to do
    return write_flags(flags + [reason], as_json)


def drop_flag(existing, as_json):
    flags = read_flags(existing)
    kept = [f for f in flags if not f.startswith(FLAG)]
    if len(kept) == len(flags):
        return None
    return write_flags(kept, as_json), bool(kept)


def medians_before_after(conn):
    """What the figures the application prints would become.

    The point of the exercise is not a count of rows but whether the numbers
    a reader is shown move toward the ones a materials scientist would
    recognise, so this prints both.
    """
    out = []
    rows = conn.execute(
        "SELECT property_key, property_label, value, unit, source_quote, confidence"
        " FROM properties WHERE confidence='verified' AND value IS NOT NULL"
    ).fetchall()
    by_key = collections.defaultdict(list)
    for r in rows:
        by_key[(r["property_key"], r["property_label"], r["unit"])].append(r)
    for (key, label, unit), group in sorted(by_key.items(),
                                            key=lambda kv: -len(kv[1])):
        if len(group) < 12:
            continue
        kept = [r["value"] for r in group if not would_flag(r)]
        if not kept or len(kept) == len(group):
            continue
        out.append((label, unit, len(group), statistics.median([r["value"] for r in group]),
                    len(kept), statistics.median(kept)))
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--db", default=None)
    p.add_argument("--dry-run", action="store_true",
                   help="say what would change and change nothing")
    p.add_argument("--undo", action="store_true",
                   help="remove the flag this script added, everywhere")
    p.add_argument("--show", type=int, default=0,
                   help="print N flagged sentences, to judge by eye")
    args = p.parse_args()

    conn = db.init(args.db)
    conn.row_factory = sqlite3.Row

    if args.undo:
        total = 0
        for table in TABLES:
            for row in conn.execute(
                    f"SELECT row_hash, flags, confidence FROM {table}"
                    f" WHERE flags LIKE '%{FLAG}%'").fetchall():
                dropped = drop_flag(row["flags"], AS_JSON[table])
                if not dropped:
                    continue
                flags, any_left = dropped
                conn.execute(
                    f"UPDATE {table} SET flags=?, confidence=? WHERE row_hash=?",
                    (flags, "flagged" if any_left else "verified", row["row_hash"]))
                total += 1
        conn.commit()
        print(f"took the flag off {total:,} rows")
        conn.close()
        return

    print("what the figures on screen would become\n")
    moved = medians_before_after(conn)
    if moved:
        print(f"  {'property':<30} {'n':>6} {'median':>12}   ->"
              f" {'n':>6} {'median':>12}")
        for label, unit, n0, m0, n1, m1 in moved:
            print(f"  {label[:30]:<30} {n0:>6,} {m0:>12,.4g}   ->"
                  f" {n1:>6,} {m1:>12,.4g}  {unit}")
    else:
        print("  nothing moves")

    print()
    changed = collections.Counter()
    pending = collections.defaultdict(list)
    for table in TABLES:
        rows = rows_of(conn, table)
        for row in rows:
            if row["confidence"] == "unverified" or not would_flag(row):
                continue
            reasons = plausibility.check_subject({"source_quote": row["source_quote"]})
            flags = add_flag(row["flags"], reasons[0], AS_JSON[table])
            if flags is None:
                continue
            pending[table].append((flags, row["row_hash"]))
            changed[table] += 1
        print(f"  {table:<12} {changed[table]:>6,} of {len(rows):,} rows to flag")

    if args.show:
        print("\n  --- a sample of what is being flagged ---")
        shown = 0
        for row in conn.execute(
                "SELECT property_label, value, unit, source_quote FROM properties"
                " WHERE confidence='verified'"):
            if shown >= args.show or not would_flag(row):
                continue
            print(f"\n  {row['property_label']} = {row['value']:g} {row['unit']}")
            print(f"    {(row['source_quote'] or '')[:180]}")
            shown += 1

    if args.dry_run:
        print("\n  dry run: nothing written")
        conn.close()
        return

    for table, updates in pending.items():
        conn.executemany(
            f"UPDATE {table} SET flags=?, confidence='flagged' WHERE row_hash=?",
            updates)
    conn.commit()
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    db.log_run(conn, "recheck_subject", now, now, sum(changed.values()), 0)
    print(f"\n  flagged {sum(changed.values()):,} rows."
          f" Every one keeps its sentence and stays under Measurements;"
          f" --undo reverses this exactly.")
    conn.close()


if __name__ == "__main__":
    sys.exit(main())
