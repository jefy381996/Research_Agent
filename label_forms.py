#!/usr/bin/env python3
"""Fill in what shape each measured sample was in.

Reads every property row and records whether the sentence describes a single
sheet, a film or paper, a foam, something graphene was mixed into, or does
not say. The reasoning is in sample_form.py; this only walks the library and
writes the answer down.

It changes no value and discards no row. The column it fills is an axis the
application groups by, so that "what is graphene's thermal conductivity"
stops being answered with one median that is true of nothing.

    python label_forms.py --dry-run    show the split, write nothing
    python label_forms.py              write it
"""

import argparse
import collections
import sqlite3
import statistics
import sys
from datetime import datetime, timezone

import db
import sample_form

BATCH = 2000


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--db", default=None)
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--only-missing", action="store_true",
                   help="leave rows that already carry a form alone")
    args = p.parse_args()

    conn = db.init(args.db)
    conn.row_factory = sqlite3.Row

    sql = ("SELECT row_hash, source_quote, material, graphene_form, application,"
           " property_label, value, unit, confidence, sample_form FROM properties")
    if args.only_missing:
        sql += " WHERE sample_form IS NULL"
    rows = conn.execute(sql).fetchall()
    print(f"{len(rows):,} property rows\n")

    labelled = [(sample_form.classify(r), r) for r in rows]
    tally = collections.Counter(f for f, _ in labelled)
    for name in sample_form.FORMS:
        n = tally.get(name, 0)
        if n:
            print(f"  {name:<10} {n:>7,}  ({100*n/len(rows):.0f}%)"
                  f"   {sample_form.LABELS[name]}")

    # The point of the exercise: what the figures on screen become.
    print("\n  what separating them does to the figures a reader is shown\n")
    by_prop = collections.defaultdict(list)
    for form, r in labelled:
        if r["confidence"] == "verified" and r["value"] is not None:
            by_prop[(r["property_label"], r["unit"])].append((form, r["value"]))
    for (label, unit), members in sorted(by_prop.items(), key=lambda kv: -len(kv[1]))[:8]:
        if len(members) < 40:
            continue
        pooled = statistics.median([v for _, v in members])
        groups = collections.defaultdict(list)
        for form, v in members:
            groups[form].append(v)
        parts = []
        for name in sample_form.FORMS:
            vals = groups.get(name)
            if vals and len(vals) >= sample_form.MIN_GROUP:
                parts.append(f"{name} {statistics.median(vals):,.4g} ({len(vals)})")
        print(f"  {label} ({unit})")
        print(f"      pooled {pooled:,.4g}  ->  " + "   ".join(parts))

    if args.dry_run:
        print("\n  dry run: nothing written")
        conn.close()
        return 0

    updates = [(form, r["row_hash"]) for form, r in labelled
               if form != (r["sample_form"] or None)]
    for i in range(0, len(updates), BATCH):
        conn.executemany("UPDATE properties SET sample_form=? WHERE row_hash=?",
                         updates[i:i + BATCH])
    conn.commit()
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    db.log_run(conn, "label_forms", now, now, 0, len(updates))
    print(f"\n  wrote a form onto {len(updates):,} rows")
    conn.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
