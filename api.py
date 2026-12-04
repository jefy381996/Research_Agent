"""FastAPI application: evidence, answering, calculators, upload, export.

One service owns the API and serves the interface, so the whole product
deploys as a single unit with no build step and no second origin to configure.
"""

from __future__ import annotations

import io
import json
import os
import time
from contextlib import asynccontextmanager
import tempfile
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException, Query, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import (FileResponse, JSONResponse, StreamingResponse,
                               Response)

import answer as answer_engine
import build_index
import calculators
import properties as properties_mod
import db
import plausibility
import search as search_engine
import units

def _ensure_index() -> None:
    """Rebuild the search index if it is not there.

    The chunk and section tables hold a second and third copy of every
    abstract, which trebles the shipped database and pushes it past what a git
    host will take. They are derived, and rebuild from the abstracts in a few
    seconds, so the repository carries the source and the service builds the
    rest on first boot.
    """
    try:
        conn = db.init()
    except Exception as exc:
        print(f"[startup] database unavailable: {exc}", flush=True)
        return
    try:
        chunks = conn.execute("SELECT count(*) FROM chunks").fetchone()[0]
        papers = conn.execute(
            "SELECT count(*) FROM papers WHERE abstract IS NOT NULL"
            " AND abstract != ''").fetchone()[0]
    finally:
        conn.close()
    if chunks or not papers:
        return
    print(f"[startup] building the search index over {papers} abstracts...", flush=True)
    started = time.time()
    try:
        import build_index, sys as _sys
        argv, _sys.argv = _sys.argv, ["build_index"]
        try:
            build_index.main()
        finally:
            _sys.argv = argv
        print(f"[startup] index ready in {time.time() - started:.1f}s", flush=True)
    except Exception as exc:
        print(f"[startup] index build failed: {type(exc).__name__}: {exc}", flush=True)


@asynccontextmanager
async def lifespan(_app):
    _ensure_index()
    yield


app = FastAPI(
    lifespan=lifespan,
    title="Graphene Research Agent",
    description=("Comparable figures extracted from the graphene literature — "
                 "batteries, electronics, sensors, membranes and more — each "
                 "carrying the sentence it came from."),
    version="1.0.0",
)

ALLOWED_ORIGINS = [o for o in os.environ.get(
    "ALLOWED_ORIGINS", "http://localhost:8000,http://127.0.0.1:8000"
).split(",") if o]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "web")

SORTABLE = {
    "specific_capacity_mah_g", "capacity_retention_pct", "cycle_count",
    "current_density_ma_g", "c_rate", "first_cycle_ce_pct", "year",
    "citations_per_year", "material_system", "battery_type", "title",
    "areal_loading_mg_cm2", "temperature_c",
}

EVIDENCE_COLUMNS = [
    "id", "openalex_id", "material_system", "graphene_form", "electrode_role",
    "battery_type", "specific_capacity_mah_g", "capacity_as_reported",
    "initial_capacity_mah_g", "current_density_ma_g",
    "current_density_as_reported", "c_rate", "cycle_count",
    "capacity_retention_pct", "first_cycle_ce_pct", "voltage_window_v",
    "electrolyte", "temperature_c", "areal_loading_mg_cm2", "confidence",
    "flags", "source_quote", "source_section", "title", "year", "journal",
    "doi",
]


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


# Computed once. /api/bundle is hit on every page load and this walks every
# paper row; the database does not change while the service is up.
_PROV = None


def _provenance(conn):
    """How each paper was found, which is not what it is about.

    Most searches require a graphene term in the title. The `abs-*` searches
    read the abstract too, so they also find papers that merely mention it.
    Two searches collect battery work with no graphene requirement at all, on
    purpose, so the library can describe the field graphene sits in. The total
    on its own overstates what this is, so the split travels with it.
    """
    global _PROV
    if _PROV is not None:
        return _PROV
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
    _PROV = {"title_matched": title_matched, "abstract_only": abstract_only,
             "context_only": context, "context_measurements": context_rows,
             "papers_with_measurement": contributing}
    return _PROV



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


def _conn():
    return db.connect()


# --- interface --------------------------------------------------------------

@app.get("/", include_in_schema=False)
def index():
    path = os.path.join(STATIC_DIR, "index.html")
    if not os.path.exists(path):
        return JSONResponse({"detail": "interface not built"}, status_code=404)
    return FileResponse(path)


@app.get("/data.json", include_in_schema=False)
def data_json():
    """Static fallback payload, when one has been built into web/."""
    path = os.path.join(STATIC_DIR, "data.json")
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="no static bundle built")
    return FileResponse(path, media_type="application/json")


@app.get("/api/bundle", summary="Everything the interface needs, in one call")
def bundle():
    """The evidence table, the stored abstracts, the facets and the counts.

    The interface asks for this first and falls back to a static data.json, so
    the same build runs against a live database or as files on a CDN.
    """
    conn = _conn()
    try:
        rows = []
        for record in conn.execute("""
            SELECT e.id, e.openalex_id, e.material_system, e.graphene_form,
                   e.electrode_role, e.battery_type, e.specific_capacity_mah_g,
                   e.capacity_as_reported, e.initial_capacity_mah_g,
                   e.current_density_ma_g, e.current_density_as_reported,
                   e.c_rate, e.cycle_count, e.capacity_retention_pct,
                   e.first_cycle_ce_pct, e.voltage_window_v, e.electrolyte,
                   e.temperature_c, e.areal_loading_mg_cm2, e.confidence,
                   e.flags, e.source_quote, e.source_section,
                   p.title, p.year, p.journal, p.doi
            FROM evidence e JOIN papers p ON p.openalex_id = e.openalex_id"""):
            row = dict(record)
            try:
                row["flags"] = json.loads(row["flags"] or "[]")
            except (TypeError, ValueError):
                row["flags"] = []
            rows.append(row)

        # The browser gets a bounded sample of the abstracts, not all of them.
        # Papers behind a measurement come first, because those are the ones an
        # answer is most likely to need to quote; the most-cited of the rest
        # fill whatever is left. The budget is a ceiling on the total, which it
        # was not before: every cited paper was added unconditionally, so at a
        # hundred thousand papers the payload grew without limit.
        cited = {r["openalex_id"] for r in rows}
        budget = int(os.environ.get("PASSAGE_BUDGET", "6000"))
        preferred, filler = [], []
        for r in conn.execute(
                "SELECT openalex_id, title, year, journal, doi, abstract FROM papers"
                " WHERE abstract IS NOT NULL AND abstract != ''"
                " ORDER BY citations_per_year DESC"):
            bucket = preferred if r["openalex_id"] in cited else filler
            if len(bucket) >= budget:
                if len(preferred) >= budget:
                    break
                continue
            bucket.append({"i": r["openalex_id"], "t": r["title"], "y": r["year"],
                           "j": r["journal"], "d": r["doi"],
                           "x": (r["abstract"] or "")[:1200]})
        passages = preferred[:budget]
        passages += filler[:max(0, budget - len(passages))]

        def facet(column):
            return [{"value": r[0], "count": r[1]} for r in conn.execute(
                f"SELECT {column}, count(*) FROM evidence"
                f" WHERE {column} IS NOT NULL AND {column} != ''"
                f" GROUP BY 1 ORDER BY 2 DESC LIMIT 40")]

        props = [dict(r) for r in conn.execute(
            """SELECT r.id, r.property_key, r.property_label, r.value, r.unit,
                      r.value_as_reported, r.material, r.graphene_form,
                      -- What shape the sample was in. The interface groups by
                      -- this, and it was added to build_demo.py and not here,
                      -- so the deployed application - which loads this bundle
                      -- rather than the static file - never received it and
                      -- silently went on averaging a suspended sheet together
                      -- with an epoxy.
                      r.sample_form,
                      r.application, r.confidence, r.flags, r.source_quote,
                      p.title, p.year, p.journal, p.doi, r.openalex_id
               FROM properties r JOIN papers p ON p.openalex_id = r.openalex_id
               ORDER BY r.property_key, r.value DESC""")]

        concepts = [dict(r) for r in conn.execute(
            "SELECT slug, title, category, summary, description, url, source,"
            " licence FROM concepts ORDER BY category, title")]
        compounds = [dict(r) for r in conn.execute(
            "SELECT cid, name, formula, molecular_weight, smiles, iupac_name,"
            " url FROM compounds ORDER BY name")]
        return {
            "rows": rows,
            "properties": props,
            "property_families": properties_mod.catalogue(),
            "passages": passages,
            "concepts": concepts,
            "compounds": compounds,
            "calculators": calculators.catalogue(),
            "facets": {k: facet(k) for k in ("confidence", "battery_type",
                                             "graphene_form", "electrode_role",
                                             "material_system")},
            "brief": brief(conn),
            "stats": get_stats(),
        }
    finally:
        conn.close()


STATIC_SUFFIXES = {".js": "application/javascript", ".css": "text/css",
                   ".svg": "image/svg+xml", ".png": "image/png",
                   ".webmanifest": "application/manifest+json",
                   ".ico": "image/x-icon"}


@app.get("/{filename}", include_in_schema=False)
def static_file(filename: str):
    """Serve the interface's own files, and nothing outside web/."""
    suffix = os.path.splitext(filename)[1].lower()
    if suffix not in STATIC_SUFFIXES:
        raise HTTPException(status_code=404, detail="not found")
    path = os.path.normpath(os.path.join(STATIC_DIR, filename))
    if not path.startswith(os.path.abspath(STATIC_DIR) + os.sep) \
            or not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="not found")
    return FileResponse(path, media_type=STATIC_SUFFIXES[suffix])


# --- evidence ---------------------------------------------------------------

def _evidence_query(material, graphene_form, electrode_role, battery_type,
                    confidence, year_min, year_max, capacity_min, capacity_max,
                    cycles_min, q, sort, direction, limit, offset):
    clauses, params = ["1=1"], []
    if material:
        clauses.append("e.material_system = ?"); params.append(material)
    if graphene_form:
        clauses.append("e.graphene_form = ?"); params.append(graphene_form)
    if electrode_role:
        clauses.append("e.electrode_role = ?"); params.append(electrode_role)
    if battery_type:
        clauses.append("e.battery_type = ?"); params.append(battery_type)
    if confidence:
        clauses.append("e.confidence = ?"); params.append(confidence)
    if year_min is not None:
        clauses.append("p.year >= ?"); params.append(year_min)
    if year_max is not None:
        clauses.append("p.year <= ?"); params.append(year_max)
    if capacity_min is not None:
        clauses.append("e.specific_capacity_mah_g >= ?"); params.append(capacity_min)
    if capacity_max is not None:
        clauses.append("e.specific_capacity_mah_g <= ?"); params.append(capacity_max)
    if cycles_min is not None:
        clauses.append("e.cycle_count >= ?"); params.append(cycles_min)
    if q:
        clauses.append("(lower(p.title) LIKE ? OR lower(e.source_quote) LIKE ?"
                       " OR lower(e.material_system) LIKE ?)")
        like = f"%{q.lower()}%"
        params += [like, like, like]

    if sort not in SORTABLE:
        sort = "specific_capacity_mah_g"
    prefix = "p." if sort in ("year", "citations_per_year", "title") else "e."
    direction = "ASC" if str(direction).lower() == "asc" else "DESC"
    where = " AND ".join(clauses)
    paper_columns = ("title", "year", "journal", "doi")
    select_list = ", ".join(
        ("p." if column in paper_columns else "e.") + column
        for column in EVIDENCE_COLUMNS)
    sql = (f"SELECT {select_list}"
           f" FROM evidence e JOIN papers p ON p.openalex_id = e.openalex_id"
           f" WHERE {where}"
           f" ORDER BY {prefix}{sort} IS NULL, {prefix}{sort} {direction},"
           f" e.id ASC LIMIT ? OFFSET ?")
    count_sql = (f"SELECT count(*) FROM evidence e"
                 f" JOIN papers p ON p.openalex_id = e.openalex_id WHERE {where}")
    return sql, count_sql, params


@app.get("/api/evidence", summary="Query the evidence table")
def get_evidence(
    material: str | None = None,
    graphene_form: str | None = None,
    electrode_role: str | None = None,
    battery_type: str | None = None,
    confidence: str | None = None,
    year_min: int | None = None,
    year_max: int | None = None,
    capacity_min: float | None = None,
    capacity_max: float | None = None,
    cycles_min: int | None = None,
    q: str | None = None,
    sort: str = "specific_capacity_mah_g",
    direction: str = "desc",
    limit: int = Query(100, ge=1, le=2000),
    offset: int = Query(0, ge=0),
):
    conn = _conn()
    try:
        sql, count_sql, params = _evidence_query(
            material, graphene_form, electrode_role, battery_type, confidence,
            year_min, year_max, capacity_min, capacity_max, cycles_min, q,
            sort, direction, limit, offset)
        total = conn.execute(count_sql, params).fetchone()[0]
        rows = conn.execute(sql, params + [limit, offset]).fetchall()
        out = []
        for row in rows:
            item = dict(row)
            try:
                item["flags"] = json.loads(item.get("flags") or "[]")
            except (TypeError, ValueError):
                item["flags"] = []
            out.append(item)
        return {"total": total, "limit": limit, "offset": offset, "rows": out}
    finally:
        conn.close()


@app.get("/api/facets", summary="Filter rail values with counts")
def get_facets():
    conn = _conn()
    try:
        def facet(column):
            return [{"value": r[0], "count": r[1]} for r in conn.execute(
                f"SELECT {column}, count(*) FROM evidence"
                f" WHERE {column} IS NOT NULL AND {column} != ''"
                f" GROUP BY 1 ORDER BY 2 DESC LIMIT 40")]
        years = conn.execute(
            "SELECT p.year, count(*) FROM evidence e"
            " JOIN papers p ON p.openalex_id=e.openalex_id"
            " WHERE p.year IS NOT NULL GROUP BY 1 ORDER BY 1").fetchall()
        return {
            "material_system": facet("material_system"),
            "graphene_form": facet("graphene_form"),
            "electrode_role": facet("electrode_role"),
            "battery_type": facet("battery_type"),
            "confidence": facet("confidence"),
            "year": [{"value": r[0], "count": r[1]} for r in years],
        }
    finally:
        conn.close()


@app.get("/api/stats", summary="Corpus and evidence counts")
def get_stats():
    conn = _conn()
    try:
        one = lambda s: conn.execute(s).fetchone()[0]
        return {
            "papers": one("SELECT count(*) FROM papers"),
            # Abstracts, not paper_sections: the shipped database has its
            # derived index stripped, so counting that reported nought.
            "papers_with_text": one(
                "SELECT count(*) FROM papers WHERE abstract IS NOT NULL"
                " AND abstract != ''"),
            **_provenance(conn),
            "papers_reusable": one(
                "SELECT count(*) FROM papers WHERE full_text_reusable='yes'"),
            "evidence_rows": one("SELECT count(*) FROM evidence"),
            "verified": one("SELECT count(*) FROM evidence WHERE confidence='verified'"),
            "flagged": one("SELECT count(*) FROM evidence WHERE confidence='flagged'"),
            "unverified": one(
                "SELECT count(*) FROM evidence WHERE confidence='unverified'"),
            "material_systems": one(
                "SELECT count(DISTINCT material_system) FROM evidence"),
            "property_rows": one("SELECT count(*) FROM properties"),
            "property_families": one(
                "SELECT count(DISTINCT property_key) FROM properties"),
            "property_verified": one(
                "SELECT count(*) FROM properties WHERE confidence='verified'"),
            "year_range": list(conn.execute(
                "SELECT min(year), max(year) FROM papers WHERE year IS NOT NULL"
            ).fetchone()),
            "chunks": one("SELECT count(*) FROM chunks"),
            "concepts": one("SELECT count(*) FROM concepts"),
            "compounds": one("SELECT count(*) FROM compounds"),
            "calculators": len(calculators.REGISTRY),
            "checks": {
                "capacity_hard_max_mah_g": plausibility.CAPACITY_HARD_MAX,
                "cycle_hard_max": plausibility.CYCLE_HARD_MAX,
                "temperature_range_c": [plausibility.TEMP_MIN, plausibility.TEMP_MAX],
                "voltage_range_v": [plausibility.VOLTAGE_MIN, plausibility.VOLTAGE_MAX],
                "outlier_sigma": plausibility.OUTLIER_SIGMA,
            },
            "theoretical_reference_mah_g": plausibility.THEORETICAL,
        }
    finally:
        conn.close()


@app.get("/api/paper/{openalex_id}", summary="One paper with its evidence")
def get_paper(openalex_id: str):
    conn = _conn()
    try:
        paper = conn.execute("SELECT * FROM papers WHERE openalex_id=?",
                             (openalex_id,)).fetchone()
        if not paper:
            raise HTTPException(status_code=404, detail="paper not found")
        item = dict(paper)
        try:
            item["authors"] = json.loads(item.get("authors") or "[]")
        except (TypeError, ValueError):
            item["authors"] = []
        rows = conn.execute(
            "SELECT * FROM evidence WHERE openalex_id=? ORDER BY id",
            (openalex_id,)).fetchall()
        item["evidence"] = []
        for row in rows:
            ev = dict(row)
            try:
                ev["flags"] = json.loads(ev.get("flags") or "[]")
            except (TypeError, ValueError):
                ev["flags"] = []
            item["evidence"].append(ev)
        return item
    finally:
        conn.close()


@app.get("/api/sources", summary="Every paper with licence and text status")
def get_sources(limit: int = Query(500, ge=1, le=7000), offset: int = 0,
                q: str | None = None):
    conn = _conn()
    try:
        clauses, params = ["1=1"], []
        if q:
            clauses.append("(lower(p.title) LIKE ? OR lower(p.journal) LIKE ?)")
            params += [f"%{q.lower()}%"] * 2
        where = " AND ".join(clauses)
        total = conn.execute(
            f"SELECT count(*) FROM papers p WHERE {where}", params).fetchone()[0]
        rows = conn.execute(f"""
            SELECT p.openalex_id, p.title, p.year, p.journal, p.doi, p.licence,
                   p.oa_status, p.full_text_reusable, p.fetched_at,
                   p.citations_per_year, p.source,
                   (SELECT count(*) FROM paper_sections s
                     WHERE s.openalex_id=p.openalex_id) AS stored_sections,
                   (SELECT count(*) FROM evidence e
                     WHERE e.openalex_id=p.openalex_id) AS evidence_rows
            FROM papers p WHERE {where}
            ORDER BY p.citations_per_year DESC LIMIT ? OFFSET ?
        """, params + [limit, offset]).fetchall()
        return {"total": total, "rows": [dict(r) for r in rows]}
    finally:
        conn.close()


# --- ask --------------------------------------------------------------------

@app.post("/api/ask", summary="Ask a question, answered only from the library")
def ask(payload: dict):
    question = (payload or {}).get("question", "").strip()
    if not question:
        raise HTTPException(status_code=400, detail="question is required")

    def stream():
        conn = _conn()
        try:
            for event in answer_engine.answer_stream(question, conn=conn):
                yield json.dumps(event) + "\n"
        except Exception as exc:
            yield json.dumps({"type": "error", "message": str(exc)}) + "\n"
        finally:
            conn.close()

    return StreamingResponse(stream(), media_type="application/x-ndjson")


@app.get("/api/search", summary="Retrieval only, no answering")
def get_search(q: str, limit: int = Query(10, ge=1, le=50)):
    return {"query": q, "results": search_engine.search(q, limit=limit)}


# --- calculators and units --------------------------------------------------

@app.get("/api/calculators", summary="Every calculator, with inputs and notes")
def get_calculators():
    return {"calculators": calculators.catalogue(),
            "groups": list(calculators.GROUPS),
            "capacity_units": units.ALL_CAPACITY_UNITS,
            "current_units": units.ALL_CURRENT_UNITS}


@app.get("/api/concepts", summary="Reference entries, searchable")
def get_concepts(q: str | None = None, category: str | None = None,
                 limit: int = Query(300, ge=1, le=1000)):
    conn = _conn()
    try:
        clauses, params = ["1=1"], []
        if category:
            clauses.append("category = ?"); params.append(category)
        if q:
            clauses.append("(lower(title) LIKE ? OR lower(summary) LIKE ?)")
            params += [f"%{q.lower()}%"] * 2
        rows = conn.execute(
            f"SELECT slug, title, category, summary, description, url, source,"
            f" licence FROM concepts WHERE {' AND '.join(clauses)}"
            f" ORDER BY category, title LIMIT ?", params + [limit]).fetchall()
        return {"total": len(rows), "rows": [dict(r) for r in rows]}
    finally:
        conn.close()


@app.get("/api/compounds", summary="Chemical identity and properties")
def get_compounds(q: str | None = None):
    conn = _conn()
    try:
        if q:
            rows = conn.execute(
                "SELECT * FROM compounds WHERE lower(name) LIKE ?"
                " OR lower(formula) LIKE ? ORDER BY name",
                [f"%{q.lower()}%"] * 2).fetchall()
        else:
            rows = conn.execute("SELECT * FROM compounds ORDER BY name").fetchall()
        return {"total": len(rows), "rows": [dict(r) for r in rows]}
    finally:
        conn.close()


@app.post("/api/calculate", summary="Run a calculator")
def post_calculate(payload: dict):
    name = (payload or {}).get("name")
    inputs = (payload or {}).get("inputs") or {}
    fn = calculators.REGISTRY.get(name)
    if not fn:
        raise HTTPException(status_code=404,
                            detail=f"unknown calculator: {name}")
    try:
        clean = {k: float(v) for k, v in inputs.items() if v not in ("", None)}
        result = fn(**clean)
    except TypeError as exc:
        raise HTTPException(status_code=400, detail=f"bad inputs: {exc}")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    reference = None
    if name == "energy_density":
        conn = _conn()
        try:
            rows = conn.execute(
                "SELECT material_id, formula, working_ion, average_voltage,"
                " gravimetric_capacity, energy_density FROM mp_reference"
                " ORDER BY abs(coalesce(energy_density,0) - ?) LIMIT 3",
                (result["result"],)).fetchall()
            reference = [dict(r) for r in rows] or None
        finally:
            conn.close()
    return {"calculator": name, **result, "reference": reference}


@app.post("/api/convert", summary="Convert between units")
def post_convert(payload: dict):
    kind = (payload or {}).get("kind")
    value = (payload or {}).get("value")
    unit = (payload or {}).get("unit")
    handlers = {
        "capacity": units.capacity_to_mah_g,
        "current": units.current_to_ma_g,
        "loading": units.loading_to_mg_cm2,
    }
    if kind not in handlers:
        raise HTTPException(status_code=400,
                            detail=f"kind must be one of {sorted(handlers)}")
    try:
        return handlers[kind](float(value), unit)
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# --- my library -------------------------------------------------------------

def _read_pdf(raw: bytes, filename: str) -> tuple[str, int]:
    """Text out of a PDF, and the page count. The file is never kept."""
    import pymupdf
    tmp_dir = tempfile.mkdtemp(prefix="extract-")
    tmp_path = os.path.join(tmp_dir, "document.pdf")
    try:
        with open(tmp_path, "wb") as fh:
            fh.write(raw)
        try:
            document = pymupdf.open(tmp_path)
        except Exception as exc:
            raise HTTPException(status_code=400,
                                detail=f"could not read the PDF: {exc}")
        pages = document.page_count
        text = "\n".join(page.get_text() for page in document)
        document.close()
        return text, pages
    finally:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        if os.path.isdir(tmp_dir):
            os.rmdir(tmp_dir)


def _extract(text: str, title: str, pages: int | None = None) -> dict:
    """Read a researcher's own text with the same two extractors the library
    was built with, and return what they found.

    Nothing is written anywhere. This deployment has no login, so anything
    stored on the server would be readable by everyone holding the link, and
    unpublished work is exactly what a researcher would be uploading. The rows
    go back to the browser that asked for them and live there.

    The same consequence matters for the library's own integrity: a number a
    researcher supplied must never be countable as published evidence. Keeping
    the server stateless makes that true by construction rather than by a flag
    somebody has to remember to check.
    """
    import extract_evidence
    import extract_properties

    body = (text or "").strip()
    if len(body) < 40:
        raise HTTPException(status_code=422,
                            detail="give at least a sentence or two of text")

    paper = {"openalex_id": "MINE", "title": title or "untitled",
             "abstract": body[:400_000]}

    rows, rejected = extract_evidence.rows_for_paper(paper, section="your text")
    plausibility.assess(rows)
    for row in rows:
        row.pop("_derived", None)
        row["flags"] = row.get("flags") or []

    props = extract_properties.rows_for_paper(paper)
    for row in props:
        row.pop("openalex_id", None)
        row.pop("row_hash", None)
        row["flags"] = [f for f in str(row.get("flags") or "").split(";") if f]

    return {
        "title": title or "untitled",
        "characters": len(body),
        "pages": pages,
        "evidence": rows,
        "properties": props,
        "rejected_fields": len(rejected),
        "stored": False,
        "note": ("Read with the same extractors as the library, under the same "
                 "rule: every figure comes from one sentence, and that sentence "
                 "comes back with it. Nothing was saved on the server."),
    }


@app.post("/api/extract/text", summary="Read measurements out of text you supply")
def post_extract_text(payload: dict):
    """Paste an abstract, a results paragraph, or a whole section."""
    return _extract(str(payload.get("text") or ""),
                    str(payload.get("title") or "pasted text"))


# ── speech through a service, for the people whose machine cannot do it ──
#
# The on-device engine is free and private but needs a capable machine; the
# browser's own is instant but flat and, in Chrome, not local either. This is
# the third option: a hosted recogniser and a hosted voice, reached through
# this service rather than from the page.
#
# The key never goes to the browser. A page that held it would hand it to
# everyone who opened the page, so the audio is posted here and this process
# holds the credential. That is the whole reason these two endpoints exist
# rather than the browser calling the vendor directly.

MAX_AUDIO_BYTES = 12 * 1024 * 1024
# Terms the recogniser is told to expect. A general recogniser writes
# "graphing" for "graphene"; naming the vocabulary up front costs nothing.
ASR_PROMPT = ("Graphene, reduced graphene oxide, rGO, graphene oxide, CVD, "
              "lithium-ion, sodium-ion, lithium-sulfur, anode, cathode, "
              "specific capacity, mAh/g, coulombic efficiency, supercapacitor, "
              "thermal conductivity, sheet resistance, Young's modulus.")

# One key, not six settings. Whoever runs this supplies a single credential
# and the hearing, the speaking and the thinking all follow it. OPENAI_API_KEY
# is preferred when both are present, because a Groq free key cannot run the
# agent - eight thousand tokens a minute against a tool list that is fifteen
# hundred on its own, re-sent every round - and a reader whose questions fail
# is worse served than one who waits a moment longer for them to work.
#
# Every model id below was read off the supplier's own API reference rather
# than remembered, because the names move: "tts-1" and "whisper-1" are still
# accepted but marked superseded, and the speech endpoint takes only four
# models, none of which is the realtime one its price list advertises.
#   speech  -> tts-1, tts-1-hd, gpt-4o-mini-tts, gpt-4o-mini-tts-2025-12-15
#   hearing -> gpt-transcribe, gpt-4o-transcribe, gpt-4o-mini-transcribe,
#              gpt-4o-mini-transcribe-2025-12-15, whisper-1,
#              gpt-4o-transcribe-diarize
# Every one is still an environment variable, so moving supplier again stays
# configuration rather than code.
_OPENAI = bool(os.environ.get("OPENAI_API_KEY", "").strip())
_GROQ = bool(os.environ.get("GROQ_API_KEY", "").strip())

if _OPENAI:
    _ASR_URL = "https://api.openai.com/v1/audio/transcriptions"
    _ASR_KEY_ENV, _ASR_MODEL = "OPENAI_API_KEY", "gpt-transcribe"
    _SPEAK_URL = "https://api.openai.com/v1/audio/speech"
    _SPEAK_KEY_ENV, _SPEAK_MODEL = "OPENAI_API_KEY", "gpt-4o-mini-tts"
    _SPEAK_VOICE, _SPEAK_FORMAT = "alloy", "mp3"
elif _GROQ:
    _ASR_URL = "https://api.groq.com/openai/v1/audio/transcriptions"
    _ASR_KEY_ENV, _ASR_MODEL = "GROQ_API_KEY", "whisper-large-v3-turbo"
    _SPEAK_URL = "https://api.groq.com/openai/v1/audio/speech"
    _SPEAK_KEY_ENV, _SPEAK_MODEL = "GROQ_API_KEY", "canopylabs/orpheus-v1-english"
    _SPEAK_VOICE, _SPEAK_FORMAT = "troy", "wav"
else:
    _ASR_URL = _SPEAK_URL = ""
    _ASR_KEY_ENV, _ASR_MODEL = "ASR_API_KEY", ""
    _SPEAK_KEY_ENV, _SPEAK_MODEL = "TTS_API_KEY", ""
    _SPEAK_VOICE, _SPEAK_FORMAT = "alloy", "mp3"

ASR_URL = os.environ.get("ASR_URL", _ASR_URL)
ASR_KEY_ENV = os.environ.get("ASR_KEY_ENV", _ASR_KEY_ENV)
# GROQ_ASR_MODEL is still read, so an existing deployment keeps its setting.
ASR_MODEL = os.environ.get("ASR_MODEL", os.environ.get("GROQ_ASR_MODEL", _ASR_MODEL))
TTS_URL = os.environ.get("TTS_URL", _SPEAK_URL)
TTS_KEY_ENV = os.environ.get("TTS_KEY_ENV", _SPEAK_KEY_ENV)
TTS_MODEL = os.environ.get("TTS_MODEL", _SPEAK_MODEL)
# alloy, ash, ballad, coral, echo, fable, onyx, nova, sage, shimmer, verse,
# marin and cedar are what the speech endpoint documents.
TTS_VOICE = os.environ.get("TTS_VOICE", _SPEAK_VOICE)
# Suppliers disagree about this and one of them accepts only wav, so it is a
# setting like everything else here rather than a constant in the request.
TTS_FORMAT = os.environ.get("TTS_FORMAT", _SPEAK_FORMAT)
TTS_MEDIA = {"wav": "audio/wav", "mp3": "audio/mpeg", "ogg": "audio/ogg",
             "flac": "audio/flac", "opus": "audio/opus"}


def _why_refused(resp):
    """What the supplier said, in its own words.

    A bare status code sent me looking in the wrong place for an hour: the
    model had been decommissioned and the reply said so plainly. These
    messages are about model names and account terms and never contain the
    credential, which is held by this process and never echoed back."""
    try:
        body = resp.json()
    except Exception:
        return (resp.text or "")[:200].strip() or "no reason given"
    if isinstance(body, dict):
        err = body.get("error")
        if isinstance(err, dict):
            return str(err.get("message") or err)[:300]
        if err:
            return str(err)[:300]
    return str(body)[:300]


def _voice_services():
    """Which hosted halves are configured. Neither is required."""
    return {
        "listen": bool(ASR_URL and os.environ.get(ASR_KEY_ENV, "").strip()),
        "speak": bool(TTS_URL and os.environ.get(TTS_KEY_ENV, "").strip()),
        "listen_model": ASR_MODEL if (
            ASR_URL and os.environ.get(ASR_KEY_ENV, "").strip()) else "",
        "speak_voice": TTS_VOICE if TTS_URL else "",
    }


@app.get("/api/voice/status", summary="Which hosted speech services are configured")
def voice_status():
    return _voice_services()


@app.post("/api/voice/transcribe", summary="Turn recorded speech into text")
def voice_transcribe(file: UploadFile = File(...)):
    """Audio in, words out.

    The recording is forwarded to the transcription service and kept only
    for the length of this request - nothing about it is stored, and it is
    not used for anything else. It is not claimed that it never touches
    disk: the multipart parser spools a body over a megabyte to a
    temporary file before this function sees it, and that file is
    discarded when the request ends. A thirty-second recording is well
    under that, but "never written to disk" is an absolute, and an
    absolute in a privacy claim has to be true of every case."""
    key = os.environ.get(ASR_KEY_ENV, "").strip()
    if not (ASR_URL and key):
        raise HTTPException(status_code=503,
                            detail="no transcription service is configured")
    raw = file.file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="empty recording")
    if len(raw) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="recording too large")
    try:
        import requests
        resp = requests.post(
            ASR_URL,
            headers={"Authorization": f"Bearer {key}"},
            files={"file": (file.filename or "speech.wav", raw,
                            file.content_type or "audio/wav")},
            data={"model": ASR_MODEL, "response_format": "json",
                  "language": "en", "prompt": ASR_PROMPT},
            timeout=45)
    except Exception as exc:
        raise HTTPException(status_code=502,
                            detail=f"the transcription service did not answer: "
                                   f"{type(exc).__name__}")
    if resp.status_code != 200:
        raise HTTPException(status_code=502,
                            detail=f"transcription refused ({resp.status_code}): "
                                   f"{_why_refused(resp)}")
    try:
        text = (resp.json() or {}).get("text", "")
    except ValueError:
        raise HTTPException(status_code=502, detail="unreadable reply")
    return {"text": (text or "").strip()}


def _speak_stream(text):
    """Audio out, forwarded as it arrives rather than collected first.

    The supplier starts sending about half a second in and finishes at about
    one and eight tenths. Waiting for the last byte before playing the first
    one therefore cost a second of silence on every single answer, which is
    the difference between a conversation and a wait."""
    key = os.environ.get(TTS_KEY_ENV, "").strip()
    if not (TTS_URL and key):
        raise HTTPException(status_code=503, detail="no voice service is configured")
    if not isinstance(text, str) or not text.strip():
        raise HTTPException(status_code=400, detail="nothing to say")
    text = text[:4000]
    try:
        import requests
        resp = requests.post(
            TTS_URL,
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            json={"model": TTS_MODEL, "voice": TTS_VOICE, "input": text,
                  "response_format": TTS_FORMAT},
            timeout=45, stream=True)
    except Exception as exc:
        raise HTTPException(status_code=502,
                            detail=f"the voice service did not answer: {type(exc).__name__}")
    if resp.status_code != 200:
        raise HTTPException(status_code=502,
                            detail=f"voice refused ({resp.status_code}): "
                                   f"{_why_refused(resp)}")

    def chunks():
        try:
            for part in resp.iter_content(chunk_size=8192):
                if part:
                    yield part
        finally:
            resp.close()

    return StreamingResponse(
        chunks(),
        media_type=TTS_MEDIA.get(TTS_FORMAT, "audio/mpeg"),
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


@app.get("/api/voice/speak", summary="Read an answer out loud")
def voice_speak_get(text: str = Query("", max_length=4000)):
    """The same thing as a plain address, so an audio element can play it
    while it is still arriving. A browser cannot stream from a POST."""
    return _speak_stream(text)


@app.post("/api/voice/speak", summary="Read an answer out loud")
def voice_speak(payload: dict):
    """Kept so anything already calling this keeps working."""
    return _speak_stream((payload or {}).get("text", ""))


@app.post("/api/extract/pdf", summary="Read measurements out of a PDF you supply")
def post_extract_pdf(file: UploadFile = File(...)):
    """The PDF is read in a temporary file and deleted; it is never stored."""
    if not (file.filename or "").lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="only PDF files are accepted")
    raw = file.file.read()
    if len(raw) > 40 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="file larger than 40 MB")
    text, pages = _read_pdf(raw, file.filename or "document.pdf")
    if not text.strip():
        raise HTTPException(
            status_code=422,
            detail="no text layer found; this looks like a scanned PDF")
    return _extract(text, file.filename or "document.pdf", pages)


# --- export -----------------------------------------------------------------

EXPORT_COLUMNS = [
    "material_system", "graphene_form", "electrode_role", "battery_type",
    "specific_capacity_mah_g", "capacity_as_reported", "current_density_ma_g",
    "c_rate", "cycle_count", "capacity_retention_pct", "first_cycle_ce_pct",
    "voltage_window_v", "electrolyte", "temperature_c",
    "areal_loading_mg_cm2", "confidence", "flags", "title", "year", "journal",
    "doi", "source_section", "source_quote",
]


def _export_rows(params):
    conn = _conn()
    try:
        sql, _, values = _evidence_query(
            params.get("material"), params.get("graphene_form"),
            params.get("electrode_role"), params.get("battery_type"),
            params.get("confidence"), params.get("year_min"),
            params.get("year_max"), params.get("capacity_min"),
            params.get("capacity_max"), params.get("cycles_min"),
            params.get("q"), params.get("sort", "specific_capacity_mah_g"),
            params.get("direction", "desc"), 50000, 0)
        return [dict(r) for r in conn.execute(sql, values + [50000, 0])]
    finally:
        conn.close()


@app.get("/api/export.csv", summary="Export the current view as CSV")
def export_csv(material: str | None = None, graphene_form: str | None = None,
               electrode_role: str | None = None, battery_type: str | None = None,
               confidence: str | None = None, year_min: int | None = None,
               year_max: int | None = None, capacity_min: float | None = None,
               capacity_max: float | None = None, cycles_min: int | None = None,
               q: str | None = None, sort: str = "specific_capacity_mah_g",
               direction: str = "desc"):
    import csv
    rows = _export_rows(locals())
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=EXPORT_COLUMNS,
                            extrasaction="ignore")
    writer.writeheader()
    for row in rows:
        row["flags"] = "; ".join(json.loads(row.get("flags") or "[]"))
        writer.writerow({c: row.get(c, "") for c in EXPORT_COLUMNS})
    return Response(
        buffer.getvalue(), media_type="text/csv",
        headers={"Content-Disposition":
                 'attachment; filename="graphene-evidence.csv"'})


@app.get("/api/export.xlsx", summary="Export the current view as XLSX")
def export_xlsx(material: str | None = None, graphene_form: str | None = None,
                electrode_role: str | None = None, battery_type: str | None = None,
                confidence: str | None = None, year_min: int | None = None,
                year_max: int | None = None, capacity_min: float | None = None,
                capacity_max: float | None = None, cycles_min: int | None = None,
                q: str | None = None, sort: str = "specific_capacity_mah_g",
                direction: str = "desc"):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font
    from openpyxl.utils import get_column_letter

    rows = _export_rows(locals())
    book = Workbook()
    sheet = book.active
    sheet.title = "Evidence"
    sheet.append(EXPORT_COLUMNS)
    for cell in sheet[1]:
        cell.font = Font(bold=True)
    for row in rows:
        flags = "; ".join(json.loads(row.get("flags") or "[]"))
        sheet.append([flags if c == "flags" else row.get(c)
                      for c in EXPORT_COLUMNS])
    widths = {"source_quote": 90, "title": 60, "flags": 40,
              "material_system": 20, "doi": 28, "journal": 32}
    for index, column in enumerate(EXPORT_COLUMNS, start=1):
        sheet.column_dimensions[get_column_letter(index)].width = \
            widths.get(column, 16)
    for row in sheet.iter_rows(min_row=2):
        for cell in row:
            cell.alignment = Alignment(vertical="top", wrap_text=False)
    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = sheet.dimensions

    notes = book.create_sheet("How to read this")
    for line in [
        ["Graphene Research Agent export"],
        ["Generated", datetime.now(timezone.utc).isoformat(timespec="seconds")],
        [],
        ["Every number in a row was read from the sentence in source_quote."],
        ["An empty cell means the paper did not state that value. Nothing is"],
        ["estimated, averaged or converted from a value a paper did not give,"],
        ["except where a unit conversion is noted in the as-reported column."],
        [],
        ["confidence=verified", "passed every automated check"],
        ["confidence=flagged", "failed a check; the reason is in flags"],
        [],
        ["The checks test physical plausibility, internal arithmetic, group"],
        ["outliers and unit sanity. They cannot tell whether a plausible"],
        ["number was measured under the conditions the row claims, cannot"],
        ["catch a paper that is itself wrong, and cannot judge whether a"],
        ["comparison is scientifically fair."],
    ]:
        notes.append(line)
    notes.column_dimensions["A"].width = 74
    notes.column_dimensions["B"].width = 44

    stream = io.BytesIO()
    book.save(stream)
    stream.seek(0)
    return Response(
        stream.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument."
                   "spreadsheetml.sheet",
        headers={"Content-Disposition":
                 'attachment; filename="graphene-evidence.xlsx"'})


@app.get("/api/live", summary="Search the literature beyond the stored snapshot")
def get_live(q: str, limit: int = Query(25, ge=1, le=50),
             since: int = Query(2019, ge=1900, le=2100)):
    """Query OpenAlex now and extract what the results state.

    Nothing is written to the library: these are leads, fetched at question
    time and read with the same extractor, and the response says so.
    """
    import live
    if not (q or "").strip():
        raise HTTPException(status_code=400, detail="q is required")
    result = live.search(q, limit=limit, since=since)
    for row in result.get("rows", []):
        row.pop("_derived", None)
        if isinstance(row.get("flags"), str):
            try:
                row["flags"] = json.loads(row["flags"])
            except (TypeError, ValueError):
                row["flags"] = []
    return result


@app.get("/api/agent/status", summary="Whether the reasoning agent can run")
def agent_status():
    import llm, agent, agent_tools, agent_cache
    state = llm.status()
    saved = agent_cache.saved()
    state.update({"tools": len(agent_tools.tool_specs()),
                  "max_rounds": agent.MAX_ROUNDS,
                  "tool_names": sorted(agent_tools.REGISTRY),
                  # Stored runs replay with no key and no quota, so the agent
                  # can be demonstrated on a deployment that has neither.
                  "saved": saved,
                  "replayable": bool(saved)})
    return state


@app.post("/api/agent", summary="Ask the reasoning agent, streamed")
def agent_ask(payload: dict):
    """Each line of the response is one event: a tool call, a result, the
    agent's thinking, or the finished answer with its verification report."""
    import agent
    question = ((payload or {}).get("question") or "").strip()
    if not question:
        raise HTTPException(status_code=400, detail="question is required")
    history = (payload or {}).get("history") or []

    def stream():
        try:
            for event in agent.run(question, history=history):
                yield json.dumps(event, default=str) + "\n"
        except Exception as exc:
            yield json.dumps({"type": "error", "code": "crashed",
                              "message": f"{type(exc).__name__}: {exc}"}) + "\n"

    return StreamingResponse(stream(), media_type="application/x-ndjson")


@app.get("/api/accuracy", summary="How much of the library is right, measured")
def accuracy():
    """The latest audit of each population.

    Every research tool claims to be accurate; this one says how accurate and
    how it knows. Rows are drawn at random and read one at a time against the
    sentence stored beside them. The sample size and the date travel with the
    figure, because a small sample honestly labelled is worth more than a
    confident number with nothing behind it.
    """
    conn = _conn()
    try:
        rows = conn.execute(
            "SELECT population, label, rows_total, sample, right_, unclear,"
            "       audited_at, judged_by, note FROM accuracy_audit a"
            " WHERE audited_at = (SELECT max(audited_at) FROM accuracy_audit b"
            "                     WHERE b.population = a.population)"
            " ORDER BY rows_total DESC").fetchall()
    except Exception:
        return {"audits": [], "note": "no audit has been run against this copy"}
    finally:
        conn.close()
    return {"audits": [
        {"population": r["population"], "label": r["label"],
         "rows": r["rows_total"], "sample": r["sample"], "right": r["right_"],
         "unclear": r["unclear"], "audited_at": r["audited_at"],
         "by": r["judged_by"], "note": r["note"] or ""} for r in rows]}


@app.get("/api/health", summary="Liveness and corpus readiness")
def health():
    conn = _conn()
    try:
        evidence = conn.execute("SELECT count(*) FROM evidence").fetchone()[0]
        return {"status": "ok" if evidence else "empty", "evidence_rows": evidence}
    finally:
        conn.close()
