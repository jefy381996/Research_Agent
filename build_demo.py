#!/usr/bin/env python3
"""Build the static mirror in demo/ from the database.

The mirror is the same interface and the same data as the live service, with
the evidence table and the stored abstracts embedded so the page needs no
backend. It is for sharing a working link without deploying anything. PDF
upload is the one feature it cannot offer, because that needs the service.

Run after the pipeline, then serve the folder:
    python build_demo.py
    python -m http.server 8001 --directory demo
"""

from __future__ import annotations

import argparse
import json
import os
from collections import Counter

import calculators
import properties
import db

EVIDENCE_SQL = """
SELECT e.id, e.openalex_id, e.material_system, e.graphene_form, e.electrode_role,
       e.battery_type, e.specific_capacity_mah_g, e.capacity_as_reported,
       e.initial_capacity_mah_g, e.current_density_ma_g,
       e.current_density_as_reported, e.c_rate, e.cycle_count,
       e.capacity_retention_pct, e.first_cycle_ce_pct, e.voltage_window_v,
       e.electrolyte, e.temperature_c, e.areal_loading_mg_cm2, e.confidence,
       e.flags, e.source_quote, e.source_section,
       p.title, p.year, p.journal, p.doi
FROM evidence e JOIN papers p ON p.openalex_id = e.openalex_id
"""

ABSTRACT_LIMIT = 1200
MAX_PASSAGES = 6000     # most-cited first; the browser bundle stays under ~10 MB



# The only two of the sixty-two searches that do not require a graphene term.
NO_GRAPHENE_SEARCHES = frozenset({
    "battery-basics", "beyond-lithium",
    # The materials graphene is weighed against. They ask for no
    # graphene term, so a paper found only by one of these is about
    # something else and must not answer a question about graphene.
    "mxene",
    "mxene-properties",
    "mos2",
    "dichalcogenide",
    "boron-nitride",
    "phosphorene",
    "silicon-anode",
    "hard-carbon",
    "lfp-cathode",
    "nmc-cathode",
    "solid-electrolyte",
    "zinc-ion",
    "potassium-ion",
    "carbon-nanotube",
})


def provenance(conn):
    """How each paper was found, which is not the same as what it is about.

    Most searches require a graphene term in the title, so the paper is about
    graphene. The `abs-*` searches also read the abstract and so additionally
    find papers that mention it. Two searches collect battery work with no
    graphene requirement at all, deliberately, so the library can describe the
    field graphene sits in. Reporting the total without this split overstates
    what the library is, so the numbers travel with it.
    """
    title_matched = abstract_only = 0
    for (sq,) in conn.execute("SELECT source_queries FROM papers"):
        parts = [q for q in (sq or "").split("|") if q]
        if parts and all(q.startswith("abs-") for q in parts):
            abstract_only += 1
        else:
            title_matched += 1
    # Counted from how the paper was found, not from its text. Reading the
    # text gave a different answer before and after shipping, because the
    # abstracts that do not fit the size budget are dropped: a paper that
    # named graphene only in a dropped abstract then looked as though it
    # never named it. Two of the sixty-two searches - battery-basics and
    # beyond-lithium - ask for no graphene term at all, deliberately, so the
    # library can describe the field graphene sits in. Papers found only by
    # those are the ones that may have nothing to do with graphene, and that
    # is a fact about the search, which pruning cannot change.
    context = 0
    context_rows = 0
    for (sq,) in conn.execute("SELECT source_queries FROM papers"):
        parts = {q for q in (sq or "").split("|") if q}
        if parts and parts <= NO_GRAPHENE_SEARCHES:
            context += 1
    for table in ("evidence", "properties"):
        for (sq,) in conn.execute(
                f"SELECT p.source_queries FROM {table} e"
                f" JOIN papers p ON p.openalex_id = e.openalex_id"):
            parts = {q for q in (sq or "").split("|") if q}
            if parts and parts <= NO_GRAPHENE_SEARCHES:
                context_rows += 1
    contributing = conn.execute(
        "SELECT count(*) FROM (SELECT openalex_id FROM evidence"
        " UNION SELECT openalex_id FROM properties)").fetchone()[0]
    return {"title_matched": title_matched, "abstract_only": abstract_only,
            "context_only": context, "context_measurements": context_rows,
            "papers_with_measurement": contributing}


BRIEF_LIMIT = 24

BRIEF_SQL = """
    SELECT p.openalex_id, p.title, p.journal, p.publication_date, p.doi,
           p.first_seen, p.year,
           e.property_label AS label, e.value AS value, e.unit AS unit,
           e.source_quote AS quote, e.material AS material
      FROM papers p
      JOIN (
        SELECT openalex_id, property_label, value, unit, source_quote, material,
               confidence, extracted_at
          FROM properties
        UNION ALL
        SELECT openalex_id, 'specific capacity', specific_capacity_mah_g, 'mAh/g',
               source_quote, material_system, confidence, extracted_at
          FROM evidence WHERE specific_capacity_mah_g IS NOT NULL
      ) e ON e.openalex_id = p.openalex_id
     WHERE p.publication_date IS NOT NULL AND p.publication_date != ''
       AND e.confidence = 'verified'
     GROUP BY p.openalex_id
     ORDER BY p.publication_date DESC, p.openalex_id
     LIMIT ?
"""


def brief(conn, limit=BRIEF_LIMIT):
    """The most recently published work in the library that reported a number.

    Not a count of anything - the client does not want the size of the library
    on screen, and a count is the least interesting thing about new work
    anyway. What is useful is which papers are new, what each one measured,
    and the sentence it said it in, so a researcher can see in ten seconds
    whether any of it matters to them.

    Ordered by publication date rather than by when it was collected, because
    "published last week" is a fact about the field and "collected last week"
    is a fact about us.
    """
    out = []
    for r in conn.execute(BRIEF_SQL, (limit,)):
        row = dict(r)
        out.append({
            "i": row["openalex_id"], "t": row["title"], "j": row["journal"],
            "d": row["publication_date"], "doi": row["doi"],
            "seen": row["first_seen"], "y": row["year"],
            "label": row["label"], "value": row["value"], "unit": row["unit"],
            "quote": row["quote"], "material": row["material"],
        })
    newest = out[0]["d"] if out else None
    return {"items": out, "newest": newest}


def accuracy(conn):
    """The most recent audit of each population, newest first."""
    try:
        rows = conn.execute(
            "SELECT population, label, rows_total, sample, right_, unclear,"
            "       audited_at, judged_by, note FROM accuracy_audit a"
            " WHERE audited_at = (SELECT max(audited_at) FROM accuracy_audit b"
            "                     WHERE b.population = a.population)"
            " ORDER BY rows_total DESC").fetchall()
    except Exception:
        return []                      # no audit has been run in this copy
    return [{"population": r["population"], "label": r["label"],
             "rows": r["rows_total"], "sample": r["sample"],
             "right": r["right_"], "unclear": r["unclear"],
             "audited_at": r["audited_at"], "by": r["judged_by"],
             "note": r["note"] or ""} for r in rows]


def main():
    parser = argparse.ArgumentParser(description="Build the static mirror.")
    parser.add_argument("--db", default=None)
    parser.add_argument("--out", default="web/data.json")
    parser.add_argument("--max-passages", type=int, default=MAX_PASSAGES)
    parser.add_argument("--passage-chars", type=int, default=ABSTRACT_LIMIT)
    args = parser.parse_args()

    conn = db.connect(args.db)
    rows = []
    for record in conn.execute(EVIDENCE_SQL):
        row = dict(record)
        row["flags"] = json.loads(row["flags"] or "[]")
        rows.append(row)
    if not rows:
        raise SystemExit("The evidence table is empty. Run the pipeline first.")

    def facet(column):
        counts = Counter(r[column] for r in rows if r[column])
        return [{"value": k, "count": v} for k, v in counts.most_common(40)]

    # Every paper that produced a measurement is kept, then the most-cited of
    # the rest fill the budget, so nothing cited by an answer is ever missing.
    cited = {r["openalex_id"] for r in rows}
    passages, seen = [], set()
    # A ceiling on the total, not a floor with every cited paper on top of it.
    # The static copy has to stay inside what a browser will download and what
    # an artifact host will take, and at a hundred thousand papers the old rule
    # had no upper bound at all. Papers behind a measurement go in first.
    preferred, filler = [], []
    for record in conn.execute(
            "SELECT openalex_id, title, year, journal, doi, abstract FROM papers"
            " WHERE abstract IS NOT NULL AND abstract != ''"
            " ORDER BY citations_per_year DESC"):
        wid = record["openalex_id"]
        if wid in seen:
            continue
        seen.add(wid)
        bucket = preferred if wid in cited else filler
        if len(bucket) >= args.max_passages:
            if len(preferred) >= args.max_passages:
                break
            continue
        bucket.append({"i": wid, "t": record["title"], "y": record["year"],
                       "j": record["journal"], "d": record["doi"],
                       "x": record["abstract"][:args.passage_chars]})
    passages = preferred[:args.max_passages]
    passages += filler[:max(0, args.max_passages - len(passages))]

    one = lambda sql: conn.execute(sql).fetchone()[0]
    concepts = [dict(r) for r in conn.execute(
        "SELECT slug, title, category, summary, description, url, source, licence"
        " FROM concepts ORDER BY category, title")]
    compounds = [dict(r) for r in conn.execute(
        "SELECT cid, name, formula, molecular_weight, smiles, iupac_name, url"
        " FROM compounds ORDER BY name")]

    props = [dict(r) for r in conn.execute(
        """SELECT r.id, r.property_key, r.property_label, r.value, r.unit,
                  r.value_as_reported, r.material, r.graphene_form, r.application,
                  r.sample_form,
                  r.confidence, r.flags, r.source_quote, r.openalex_id,
                  p.title, p.year, p.journal, p.doi
           FROM properties r JOIN papers p ON p.openalex_id = r.openalex_id
           ORDER BY r.property_key, r.value DESC""")]

    payload = {
        "rows": rows,
        "properties": props,
        "property_families": properties.catalogue(),
        "passages": passages,
        "concepts": concepts,
        "compounds": compounds,
        "calculators": calculators.catalogue(),
        "facets": {k: facet(k) for k in ("confidence", "battery_type",
                                         "graphene_form", "electrode_role",
                                         "material_system")},
        "brief": brief(conn),
        # How much of this is right, measured rather than claimed. Rows are
        # drawn at random and read against their own stored sentence; the
        # count, the sample size and the date travel with the figure so the
        # screen can say how it knows. See audit_accuracy.py.
        "accuracy": accuracy(conn),
        "stats": {
            "papers": one("SELECT count(*) FROM papers"),
            # Abstracts, not paper_sections: the derived index is stripped
            # before shipping and rebuilt on boot, so counting it here
            # reported nought papers with text in every static build.
            "papers_with_text": one(
                "SELECT count(*) FROM papers WHERE abstract IS NOT NULL"
                " AND abstract != ''"),
            **provenance(conn),
            "papers_reusable": one(
                "SELECT count(*) FROM papers WHERE full_text_reusable='yes'"),
            "evidence_rows": len(rows),
            "verified": sum(1 for r in rows if r["confidence"] == "verified"),
            "flagged": sum(1 for r in rows if r["confidence"] == "flagged"),
            "material_systems": len({r["material_system"] for r in rows
                                     if r["material_system"]}),
            "year_range": list(conn.execute(
                "SELECT min(year), max(year) FROM papers WHERE year IS NOT NULL"
            ).fetchone()),
            "property_rows": len(props),
            "property_families": len({r["property_key"] for r in props}),
            "property_verified": sum(1 for r in props if r["confidence"] == "verified"),
            "concepts": one("SELECT count(*) FROM concepts"),
            "compounds": one("SELECT count(*) FROM compounds"),
            "calculators": len(calculators.REGISTRY),
            "checks": {
                "capacity_hard_max_mah_g": 5000, "cycle_hard_max": 100000,
                "temperature_range_c": [-40, 200], "voltage_range_v": [0, 5],
                "outlier_sigma": 3.5,
            },
        },
    }

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, separators=(",", ":"), ensure_ascii=False)
    size = os.path.getsize(args.out) / 1_048_576
    print(f"Evidence rows embedded : {len(rows)}")
    print(f"Property rows embedded : {len(props)}")
    print(f"Abstracts embedded     : {len(passages)}")
    print(f"Concepts embedded      : {len(concepts)}")
    print(f"Compounds embedded     : {len(compounds)}")
    print(f"Calculators embedded   : {len(payload['calculators'])}")
    print(f"Written                : {args.out} ({size:.2f} MB)")
    conn.close()


if __name__ == "__main__":
    main()
