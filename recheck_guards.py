"""Re-check rows already in the table against the guards added since.

    python3 recheck_guards.py [db] [--apply]


The quote each row was read from is stored with it, so a guard written later
can be applied without reading any paper again. Nothing here changes a value:
a row the guard rejects is a row that should not have been made.
"""
import sqlite3
import sys

import db as dbmod
from extract_evidence import closes_a_range, normalise, split_exponent

db = dbmod.init(sys.argv[1] if len(sys.argv) > 1
                and not sys.argv[1].startswith("-") else None)
db.row_factory = sqlite3.Row
rows = db.execute(
    "SELECT id, property_key, value, unit, value_as_reported, source_quote,"
    " coalesce(source_section,'abstract') sec, confidence"
    " FROM properties WHERE source_quote IS NOT NULL").fetchall()

doomed, why = [], {}
for r in rows:
    q = normalise(r["source_quote"] or "")
    fig = (r["value_as_reported"] or "").strip()
    if not fig:
        continue
    if closes_a_range(q, fig):
        doomed.append(r); why[r["id"]] = "closes a range"
    elif split_exponent(q, fig):
        doomed.append(r); why[r["id"]] = "exponent read as mantissa"

print(f"{len(rows)} rows checked, {len(doomed)} now rejected")
from collections import Counter
print(Counter((r["sec"], why[r["id"]]) for r in doomed))
print(Counter(r["property_key"] for r in doomed).most_common(8))
print()
for r in doomed[:6]:
    print(f"  [{r['sec']}/{r['confidence']}] {r['property_key']}: "
          f"{r['value']} {r['unit']}  <- {r['value_as_reported']!r}"
          f"  ({why[r['id']]})")
    print(f"     {(r['source_quote'] or '')[:200]}")

if "--apply" in sys.argv:
    db.executemany("DELETE FROM properties WHERE id = ?",
                   [(r["id"],) for r in doomed])
    db.commit()
    print(f"\ndeleted {len(doomed)}")

# Bounds move too. A family's low and high are a judgement about what is
# physically possible, and when that judgement is corrected the rows already
# in the table keep the verdict they were given under the old one: tightening
# detectivity's ceiling from 1e17 to 1e15 left a dozen impossible figures in
# the verified set, where they set the headline maximum and stretched the
# stated spread to fourteen orders of magnitude.
#
# Only the out-of-range flag is recomputed. Every other flag on a row was
# written by a pass this script cannot repeat - a reader judging body text, a
# subject check - so each one is carried across untouched.
import properties as P                                    # noqa: E402

BOUNDS = {f["key"]: (f["low"], f["high"]) for f in P.FAMILIES}
changed = []
for r in db.execute("SELECT id, property_key, value, flags, confidence"
                    " FROM properties").fetchall():
    bounds = BOUNDS.get(r["property_key"])
    if not bounds or r["value"] is None:
        continue
    tag = f"{r['property_key']}_out_of_range"
    others = [f for f in str(r["flags"] or "").split(";") if f.strip()
              and f.strip() != tag]
    out = not (bounds[0] <= float(r["value"]) <= bounds[1])
    kept = ([tag] if out else []) + others
    flags = ";".join(kept) or None
    confidence = "flagged" if kept else "verified"
    if (flags, confidence) != (r["flags"], r["confidence"]):
        changed.append((flags, confidence, r["id"]))

print(f"\n{len(changed)} rows re-judged against the current bounds")
if changed and "--apply" in sys.argv:
    db.executemany("UPDATE properties SET flags = ?, confidence = ? WHERE id = ?",
                   changed)
    db.commit()
    print(f"updated {len(changed)}")
