"""What the agent can actually do.

Each entry is a JSON schema the model reads and a function that runs here.
Results are kept small on purpose: every tool result is re-sent to the model
on the next round, so a generous tool is an expensive one.

Nothing in here trusts the model's arguments. Everything is coerced, bounded
and, where it touches the database, read-only.
"""

from __future__ import annotations

import json
import os
import re
import sqlite3
import statistics

import calculators
import db
import diagram_spec
import properties
import extract_evidence as EX
import plausibility
import units

MAX_ROWS = 12
MAX_GROUPS = 20
QUOTE = 240


def _cap(value, default, ceiling):
    """The model may ask for a hundred rows. It does not get a hundred rows:
    every tool result is re-sent on the next round, so an over-generous tool
    is what pushes a conversation past the model's context window."""
    try:
        return max(1, min(int(value), ceiling))
    except (TypeError, ValueError):
        return default


def _spread(values):
    s = sorted(values)
    q = lambda p: s[min(len(s) - 1, max(0, int(round((len(s) - 1) * p))))]
    return {"n": len(s), "min": round(s[0], 2), "max": round(s[-1], 2),
            "median": round(statistics.median(s), 2),
            "p25": round(q(.25), 2), "p75": round(q(.75), 2)}


def _conn():
    return db.connect()


def _digest(row):
    return {
        "id": f"E{row['id']}", "material": row["material_system"],
        "form": row["graphene_form"], "role": row["electrode_role"],
        "chemistry": row["battery_type"],
        "capacity_mah_g": row["specific_capacity_mah_g"],
        "reported_as": row["capacity_as_reported"],
        "current_ma_g": row["current_density_ma_g"], "c_rate": row["c_rate"],
        "cycles": row["cycle_count"], "retention_pct": row["capacity_retention_pct"],
        "first_cycle_ce_pct": row["first_cycle_ce_pct"],
        "confidence": row["confidence"], "year": row["year"],
        "journal": row["journal"], "title": (row["title"] or "")[:110],
        "quote": (row["source_quote"] or "")[:QUOTE],
    }


# ── the tools ──────────────────────────────────────────────────────────────

def describe_self(**_):
    """What this application is, for a question about the application.

    The agent is told it has no knowledge of its own, which is the right
    rule for graphene and the wrong one for "who are you": asked about the
    interface it is answering through, it refused, correctly, on the one
    question where refusing is useless. The rules engine answers those from
    a written card, and that card is the same every time - which is fine
    for a reader and poor for a conversation.

    So the facts live here instead, and the agent writes the answer. They
    are facts rather than prose on purpose: the agent is meant to answer the
    question that was actually asked out of them, not to recite a paragraph.

    Two things are deliberately absent. No count of what the library holds,
    because no figure for that appears anywhere a reader can see. And no
    name for the model or whoever supplies it, for the same reason.
    """
    return {
        "what_it_is": "A research workbench for graphene. It answers from "
            "measurements read out of published papers, each kept with the "
            "sentence that states it and a link to the paper.",
        "two_engines": {
            "instant": "Rules matching the question against the stored "
                "library. No model, no cost, no network; the same question "
                "gives the same answer every time. It shows the spread "
                "across everything published rather than one number.",
            "agent": "This. Plans its own search, calls these tools, and "
                "writes the answer only from what they return. Every figure "
                "is checked back against a source before the reader sees "
                "it, and a badge on the answer says whether that passed.",
            "handover": "A question the rules cannot shape is handed here "
                "by itself, with a line on screen saying why.",
        },
        "what_it_can_do": [
            "a property and the spread of every published measurement of it",
            "samples held apart by form, because a suspended sheet and the "
            "same carbon in a resin are both called graphene and measure "
            "orders of magnitude apart",
            "a comparison between material systems, or a figure's movement "
            "year by year",
            "battery arithmetic, with the formula and the inputs shown",
            "hand-written drawings of the material: the honeycomb to scale, "
            "the layer counts, the four sample shapes",
            "charts of the measurements behind an answer, and in agent mode "
            "a chart plotted from an analysis run over the rows",
            "measurements read out of text the researcher pastes in",
            "a conversation out loud, through the microphone",
            "a live search of the open literature, on request, labelled as "
            "leads rather than library",
        ],
        "what_it_will_not_do": [
            "answer from outside this library; where the papers do not cover "
            "a question it says so rather than producing something plausible",
            "invent a picture from a description: a drawing beside a cited "
            "measurement has to be as checkable as the measurement",
            "give advice, prices or predictions, which nobody published",
            "state a figure it cannot show the source for",
            "write code or prose, translate, or stand in for a general "
            "assistant; it is narrow on purpose",
        ],
        "how_figures_are_checked": [
            "against a stated range for that quantity",
            "against the units it was reported in",
            "against the rest of its own row",
            "against what the sentence was actually about",
            "against what everybody else reported for the same quantity",
            "one that fails is marked rather than deleted, and left out of "
            "the headline figures while staying visible",
        ],
        "what_checks_cannot_catch": "A plausible figure read out of the "
            "wrong sentence - a number about the electrolyte filed under the "
            "electrode. That is why the sentence sits beside every number "
            "and the paper is one click away.",
        "where_the_data_comes_from": "Papers from open indexes: abstracts, "
            "and full text where the publisher allows it. A measurement is "
            "kept only when a sentence states it. Definitions are quoted "
            "from open reference sources, named and licensed.",
        "cost_and_accounts": "Free. No account, no sign-in, no key to "
            "supply. The agent runs on the server's own key, so a reader is "
            "never asked to pay.",
        "privacy": "No login, so nothing is filed under anybody. Data the "
            "researcher pastes in is extracted by the server and handed "
            "back; the server keeps none of it, and the rows live in that "
            "browser alone. The notebook is the same. Voice recordings, "
            "where a hosted service does the listening, are forwarded to "
            "it and kept for the length of that one request; none is "
            "stored.",
        "exports": "The evidence behind any view comes out as CSV or a "
            "spreadsheet, carrying the units as reported, the paper and the "
            "sentence with every row.",
        "who_made_it": "No name is on it. The claim is that nothing here "
            "has to be taken on trust: every figure carries the sentence it "
            "came from and the paper that published it.",
        "how_to_answer_from_this": "Answer the question that was asked, in "
            "your own words, briefly. Do not recite this list. State no "
            "figures and cite nothing - there is nothing here to cite.",
    }


def describe_library(**_):
    conn = _conn()
    try:
        one = lambda s: conn.execute(s).fetchone()[0]
        tables = {}
        for name in ("papers", "evidence", "concepts", "compounds",
                     "paper_sections", "chunks"):
            cols = [r[1] for r in conn.execute(f"PRAGMA table_info({name})")]
            tables[name] = {"rows": one(f"SELECT count(*) FROM {name}"),
                            "columns": cols}
        facets = {}
        for col in ("material_system", "battery_type", "graphene_form",
                    "electrode_role"):
            facets[col] = [r[0] for r in conn.execute(
                f"SELECT {col} FROM evidence WHERE {col} IS NOT NULL"
                f" GROUP BY 1 ORDER BY count(*) DESC LIMIT 25")]
        return {"tables": tables, "values_present": facets,
                "note": "Use sql_query for anything these tools do not cover. "
                        "Only SELECT is allowed."}
    finally:
        conn.close()


def search_measurements(material=None, graphene_form=None, battery_type=None,
                        electrode_role=None, confidence=None, min_capacity=None,
                        max_capacity=None, min_cycles=None, min_year=None,
                        limit=MAX_ROWS, **_):
    clauses, params = ["e.confidence != 'unverified'"], []
    def like(col, val):
        clauses.append(f"lower({col}) LIKE ?"); params.append(f"%{str(val).lower()}%")
    if material: like("e.material_system", material)
    if graphene_form: like("e.graphene_form", graphene_form)
    if battery_type: like("e.battery_type", battery_type)
    if electrode_role: like("e.electrode_role", electrode_role)
    if confidence in ("verified", "flagged"):
        clauses.append("e.confidence = ?"); params.append(confidence)
    for col, val, op in (("e.specific_capacity_mah_g", min_capacity, ">="),
                         ("e.specific_capacity_mah_g", max_capacity, "<="),
                         ("e.cycle_count", min_cycles, ">="),
                         ("p.year", min_year, ">=")):
        if val is not None:
            try:
                clauses.append(f"{col} {op} ?"); params.append(float(val))
            except (TypeError, ValueError):
                pass
    where = " AND ".join(clauses)
    conn = _conn()
    try:
        rows = conn.execute(
            f"SELECT e.*, p.year, p.journal, p.title, p.doi FROM evidence e"
            f" JOIN papers p ON p.openalex_id=e.openalex_id WHERE {where}"
            f" ORDER BY (e.confidence='verified') DESC,"
            f" e.specific_capacity_mah_g DESC", params).fetchall()
        if not rows:
            return {"matched": 0,
                    "note": "Nothing matches. Loosen a filter, or call "
                            "describe_library to see which values exist."}
        spread = {}
        for field, unit in (("specific_capacity_mah_g", "mAh/g"),
                            ("capacity_retention_pct", "%"),
                            ("cycle_count", "cycles"),
                            ("current_density_ma_g", "mA/g"),
                            ("c_rate", "C"), ("first_cycle_ce_pct", "%")):
            vals = [float(r[field]) for r in rows if r[field] is not None]
            if len(vals) >= 2:
                spread[field] = dict(_spread(vals), unit=unit)
        return {"matched": len(rows),
                "papers": len({r["openalex_id"] for r in rows}),
                "flagged": sum(1 for r in rows if r["confidence"] == "flagged"),
                "spread": spread,
                "rows": [_digest(r) for r in rows[:_cap(limit, MAX_ROWS, MAX_ROWS)]]}
    finally:
        conn.close()


def compare_materials(metric="specific_capacity_mah_g", battery_type=None,
                      electrode_role=None, min_group=3, limit=10, **_):
    allowed = {"specific_capacity_mah_g", "capacity_retention_pct", "cycle_count",
               "first_cycle_ce_pct", "current_density_ma_g", "c_rate"}
    if metric not in allowed:
        return {"error": f"metric must be one of {sorted(allowed)}"}
    clauses, params = [f"e.{metric} IS NOT NULL", "e.confidence != 'unverified'",
                       "e.material_system IS NOT NULL"], []
    if battery_type:
        clauses.append("lower(e.battery_type) LIKE ?"); params.append(f"%{battery_type.lower()}%")
    if electrode_role:
        clauses.append("lower(e.electrode_role) LIKE ?"); params.append(f"%{electrode_role.lower()}%")
    conn = _conn()
    try:
        groups = {}
        for row in conn.execute(
                f"SELECT e.material_system AS m, e.{metric} AS v, e.id FROM evidence e"
                f" WHERE {' AND '.join(clauses)}", params):
            groups.setdefault(row["m"], []).append((float(row["v"]), row["id"]))
        out = []
        for name, pairs in groups.items():
            if len(pairs) < int(min_group or 3):
                continue
            out.append(dict(_spread([v for v, _ in pairs]), material_system=name,
                            example_ids=[f"E{i}" for _, i in pairs[:3]]))
        out.sort(key=lambda g: -g["median"])
        return {"metric": metric, "groups": out[:_cap(limit, 10, MAX_GROUPS)]} if out else {
            "metric": metric, "groups": [],
            "note": "No material system has enough measurements of this metric."}
    finally:
        conn.close()


def trend_by_year(metric="specific_capacity_mah_g", material=None,
                  battery_type=None, min_per_year=2, **_):
    clauses, params = [f"e.{re.sub(r'[^a-z_]', '', metric)} IS NOT NULL",
                       "e.confidence != 'unverified'"], []
    if material:
        clauses.append("lower(e.material_system) LIKE ?"); params.append(f"%{material.lower()}%")
    if battery_type:
        clauses.append("lower(e.battery_type) LIKE ?"); params.append(f"%{battery_type.lower()}%")
    conn = _conn()
    try:
        years = {}
        for row in conn.execute(
                f"SELECT p.year AS y, e.{re.sub(r'[^a-z_]', '', metric)} AS v"
                f" FROM evidence e JOIN papers p ON p.openalex_id=e.openalex_id"
                f" WHERE {' AND '.join(clauses)} AND p.year IS NOT NULL", params):
            years.setdefault(int(row["y"]), []).append(float(row["v"]))
        out = [dict(_spread(v), year=y) for y, v in sorted(years.items())
               if len(v) >= int(min_per_year or 2)]
        return {"metric": metric, "years": out}
    finally:
        conn.close()


def search_literature(query, limit=6, **_):
    terms = [t for t in EX.normalise(str(query)).lower().split() if len(t) > 2]
    if not terms:
        return {"matched": 0, "note": "query too vague"}
    conn = _conn()
    try:
        rows = conn.execute(
            "SELECT openalex_id, title, year, journal, doi, abstract FROM papers"
            " WHERE abstract IS NOT NULL AND abstract != ''"
            " ORDER BY citations_per_year DESC LIMIT 9000").fetchall()
        scored = []
        for r in rows:
            low = (r["abstract"] or "").lower()
            hits = sum(1 for t in terms if t in low)
            if hits >= max(1, int(len(terms) * 0.6)):
                scored.append((hits, r))
        scored.sort(key=lambda x: -x[0])
        return {"matched": len(scored),
                "passages": [{"id": f"P{r['openalex_id']}", "title": r["title"],
                              "year": r["year"], "journal": r["journal"],
                              "doi": r["doi"], "text": (r["abstract"] or "")[:700]}
                             for _, r in scored[:_cap(limit, 6, 8)]]}
    finally:
        conn.close()


# Words that carry no subject. A question reaches knowledge_lookup whole,
# so without this "what is graphene used for in flexible displays" would be
# ranked partly on "is", "for" and "used", which nearly every entry contains.
_STOP = frozenset("""a an and are as at be by can do does for from has have how
in into is it its me of on or tell that the their them there these this to us
use used using was what when where which who why will with you your""".split())


def knowledge_lookup(term, limit=3, **_):
    """Reference entries for a term or a field, ranked.

    The index is asked first. It covers title, summary, description and
    category, so a question about a domain - "flexible displays", "mass
    production" - reaches the entries filed under it and not only one whose
    title repeats the phrase. All words are required first; where nothing
    holds all of them the same words are tried as alternatives, which is what
    lets a whole question come in here and still return something.

    A LIKE scan sits behind the index, because FTS5 tokenises on word
    boundaries: a part-word such as "nanotub" matches nothing in the index
    and plenty in a scan.
    """
    conn = _conn()
    try:
        cap = _cap(limit, 3, 12)
        cols = ("c.slug,c.title,c.category,c.summary,c.description,"
                "c.url,c.licence,c.source")
        rows = []
        plain = str(term).lower().strip()
        words = [w for w in re.findall(r"[0-9a-z]+", plain)
                 if w not in _STOP][:8]
        for joiner in (" AND ", " OR "):
            if not words:
                break
            match = joiner.join(f'"{w}"*' for w in words)
            try:
                rows = conn.execute(
                    f"SELECT {cols} FROM concepts_fts"
                    " JOIN concepts c ON c.rowid = concepts_fts.rowid"
                    " WHERE concepts_fts MATCH ?4"
                    # bm25 alone ranked "National Nanotechnology Initiative"
                    # above "Nanotechnology" for the word nanotechnology: it
                    # scores a field, and every entry in that domain carries
                    # the word in its category too. An entry whose title IS
                    # the question is what was asked for, so it goes first.
                    " ORDER BY CASE WHEN lower(c.title) = ?1 THEN 0"
                    "               WHEN lower(c.title) LIKE ?2 THEN 1"
                    "               ELSE 2 END,"
                    " bm25(concepts_fts, 10.0, 3.0, 2.0, 5.0)"
                    " LIMIT ?3", (plain, plain + "%", cap, match)).fetchall()
            except sqlite3.OperationalError:
                rows = []        # an index predating these columns: fall through
            if rows:
                break
        if not rows:
            like = f"%{str(term).lower()}%"
            rows = conn.execute(
                "SELECT slug,title,category,summary,description,url,licence,"
                "source FROM concepts WHERE lower(title) LIKE ?"
                " OR lower(summary) LIKE ? OR lower(description) LIKE ?"
                " OR lower(category) LIKE ? ORDER BY length(title) LIMIT ?",
                (like, like, like, like, cap)).fetchall()
        return {"matched": len(rows), "entries": [dict(r) for r in rows]} if rows else {
            "matched": 0, "note": "No reference entry covers that term."}
    finally:
        conn.close()


# What readers call a field, against what the library files it under. A
# question arrives as "industrial applications" or "advanced materials";
# neither phrase appears in any category name, so a LIKE on the category
# finds nothing and the whole domain stays invisible. Longest phrase wins,
# so "mass production" is not swallowed by "production".
_DOMAIN_ALIAS = {
    "industrial": "Industry, production and standards",
    "industry": "Industry, production and standards",
    "industrial applications": "Industry, production and standards",
    "mass production": "Industry, production and standards",
    "manufacturing": "Industry, production and standards",
    "production": "Industry, production and standards",
    "scale up": "Industry, production and standards",
    "standards": "Industry, production and standards",
    "commercial": "Commercialisation and research practice",
    "commercial applications": "Commercialisation and research practice",
    "commercialisation": "Commercialisation and research practice",
    "commercialization": "Commercialisation and research practice",
    "market": "Commercialisation and research practice",
    "business": "Commercialisation and research practice",
    "patents": "Commercialisation and research practice",
    "advanced materials": "Materials engineering",
    "material engineering": "Materials engineering",
    "materials": "Materials engineering",
    "metallurgy": "Materials engineering",
    "energy": "Energy systems and markets",
    "energy storage": "Energy systems and markets",
    "power": "Energy systems and markets",
    "grid": "Energy systems and markets",
    "electric vehicles": "Energy systems and markets",
    "energy conversion": "Energy conversion",
    "solar": "Energy conversion",
    "fuel cells": "Energy conversion",
    "hydrogen": "Energy conversion",
    "catalysis": "Energy conversion",
    "sensors": "Sensing and detection",
    "sensor": "Sensing and detection",
    "sensing": "Sensing and detection",
    "detection": "Sensing and detection",
    "biosensors": "Sensing and detection",
    "nanotechnology": "Nanotechnology and nanoscale",
    "nanotech": "Nanotechnology and nanoscale",
    "nanoscale": "Nanotechnology and nanoscale",
    "nanomaterials": "Nanotechnology and nanoscale",
    "semiconductors": "Semiconductor technology",
    "semiconductor": "Semiconductor technology",
    "chips": "Semiconductor technology",
    "transistors": "Semiconductor technology",
    "flexible displays": "Displays and flexible devices",
    "flexible display": "Displays and flexible devices",
    "displays": "Displays and flexible devices",
    "display": "Displays and flexible devices",
    "flexible electronics": "Displays and flexible devices",
    "wearables": "Displays and flexible devices",
    "screens": "Displays and flexible devices",
    "photonics": "Photonics and optics",
    "optical": "Photonics and optics",
    "optical sensors": "Photonics and optics",
    "optics": "Photonics and optics",
    "optoelectronics": "Photonics and optics",
    "lasers": "Photonics and optics",
    "electronics": "Electronics and devices",
    "advanced electronics": "Electronics and devices",
    "devices": "Electronics and devices",
    "shielding": "Electronics and devices",
    "batteries": "Battery fundamentals",
    "battery": "Battery fundamentals",
    "anodes": "Electrode materials",
    "cathodes": "Electrode materials",
    "electrolytes": "Electrolytes and interfaces",
    "chemistries": "Battery chemistries",
    "composites": "Composites and coatings",
    "coatings": "Composites and coatings",
    "membranes": "Membranes and separation",
    "water": "Membranes and separation",
    "filtration": "Membranes and separation",
    "desalination": "Membranes and separation",
    "biomedical": "Biomedical and safety",
    "medical": "Biomedical and safety",
    "health": "Biomedical and safety",
    "toxicity": "Biomedical and safety",
    "quantum": "Quantum and magnetism",
    "magnetism": "Quantum and magnetism",
    "spintronics": "Quantum and magnetism",
    "characterisation": "Measuring and characterisation",
    "metrology": "Measuring and characterisation",
    "toxicology": "Biomedical and safety",
    "biomedicine": "Biomedical and safety",
    "healthcare": "Biomedical and safety",
    "photovoltaics": "Energy conversion",
    "photovoltaic": "Energy conversion",
    "corrosion": "Degradation and safety",
    "structural": "Mechanics and structure",
    "characterization": "Measuring and characterisation",
    "measurement": "Measuring and characterisation",
    "microscopy": "Measuring and characterisation",
    "spectroscopy": "Measuring and characterisation",
    "synthesis": "Making and processing",
    "processing": "Making and processing",
    "fabrication": "Making and processing",
    "growth": "Making and processing",
    "mechanics": "Mechanics and structure",
    "mechanical": "Mechanics and structure",
    "strength": "Mechanics and structure",
    "defects": "Mechanics and structure",
    "graphene": "Graphene and carbon materials",
    "carbon": "Graphene and carbon materials",
    "2d materials": "Graphene and carbon materials",
    "physics": "Properties and physics",
    "properties": "Properties and physics",
    "degradation": "Degradation and safety",
    "recycling": "Industry, production and standards",
}


def _alias_domain(wanted):
    """The category a reader's word for a field belongs to, or None.

    Containment is tried one way before the other. Both ways at once, with
    the longest phrase winning, sent "energy" to Energy conversion, because
    "energy" sits inside the longer key "energy conversion" and that key was
    reached first. A phrase the reader actually typed beats one they only
    partly typed.
    """
    if len(wanted) < 3:
        return None
    keys = sorted(_DOMAIN_ALIAS, key=len, reverse=True)
    for phrase in keys:
        if phrase in wanted:
            return _DOMAIN_ALIAS[phrase]
    for phrase in keys:
        if wanted in phrase:
            return _DOMAIN_ALIAS[phrase]
    return None


def knowledge_domains(**_):
    """Every reference domain held here, with its size.

    A question about a field rather than a term is answered by browsing a
    domain, and a domain is browsed by name, so the names have to be
    obtainable without guessing them.
    """
    conn = _conn()
    try:
        rows = conn.execute(
            "SELECT category, count(*) n FROM concepts WHERE category IS NOT NULL"
            " GROUP BY category ORDER BY n DESC").fetchall()
        return {"domains": [{"domain": r["category"], "entries": r["n"]}
                            for r in rows],
                "total": sum(r["n"] for r in rows)}
    finally:
        conn.close()


def _browse_row(row):
    """One entry, cut to its first sentence.

    A whole domain comes back at once, so forty full summaries would crowd
    the measurements out of the same answer.
    """
    d = dict(row)
    text = (d.get("summary") or "").strip()
    stop = text.find(". ")
    d["summary"] = text[:stop + 1] if 0 < stop < 300 else text[:300]
    return d


def knowledge_browse(domain, limit=15, **_):
    """The entries filed under one reference domain.

    For a general question about a field - what graphene does in sensing,
    what governs mass production - where nothing in particular is being
    defined and a term lookup would hand back three entries out of forty.
    """
    conn = _conn()
    try:
        cap = _cap(limit, 15, 40)
        wanted = str(domain).lower().strip()
        # Which domains the word itself reaches. "energy" reaches two, and
        # answering with whichever happened to sort first would hand back
        # half of each under one name, so the two are separated here before
        # any entry is read.
        hit = [r[0] for r in conn.execute(
            "SELECT DISTINCT category FROM concepts WHERE lower(category)"
            " LIKE ? ORDER BY category", (f"%{wanted}%",))]
        mapped = _alias_domain(wanted)
        if mapped and (not hit or mapped in hit):
            pick = mapped
        elif len(hit) == 1:
            pick = hit[0]
        elif hit:
            # A word that belongs to two domains used to come back with the
            # two names and nothing else, which for "safety" - a word the
            # library has two shelves of - was a dead end dressed up as a
            # choice. Both shelves come back instead, each entry carrying
            # the domain it is filed under, and the caller can narrow it.
            spread, per = [], max(2, cap // len(hit))
            for cat in hit:
                spread += conn.execute(
                    "SELECT slug,title,category,description,summary,url FROM"
                    " concepts WHERE category = ? ORDER BY title LIMIT ?",
                    (cat, per)).fetchall()
            if spread:
                return {"domains": hit, "matched": len(spread),
                        "note": f"{domain!r} spans {len(hit)} domains; "
                                f"entries from each are below.",
                        "entries": [_browse_row(r) for r in spread]}
            return {"matched": 0, "domains": hit,
                    "note": f"{domain!r} spans more than one domain; name one."}
        else:
            pick = mapped
        if not pick:
            known = [r[0] for r in conn.execute(
                "SELECT DISTINCT category FROM concepts WHERE category IS NOT"
                " NULL ORDER BY category")]
            return {"matched": 0, "note": f"No domain named {domain!r}.",
                    "domains": known}
        rows = conn.execute(
            "SELECT slug,title,category,description,summary,url FROM concepts"
            " WHERE category = ? ORDER BY title LIMIT ?", (pick, cap)).fetchall()
        if not rows:
            known = [r[0] for r in conn.execute(
                "SELECT DISTINCT category FROM concepts WHERE category IS NOT"
                " NULL ORDER BY category")]
            return {"matched": 0, "note": f"No domain named {domain!r}.",
                    "domains": known}
        out = [_browse_row(r) for r in rows]
        return {"domain": rows[0]["category"], "matched": len(out),
                "entries": out}
    finally:
        conn.close()


def compound_lookup(name, **_):
    conn = _conn()
    try:
        like = f"%{str(name).lower()}%"
        rows = conn.execute(
            "SELECT name,formula,molecular_weight,iupac_name,smiles,url FROM compounds"
            " WHERE lower(name) LIKE ? OR lower(formula) LIKE ? LIMIT 5",
            (like, like)).fetchall()
        return {"matched": len(rows), "compounds": [dict(r) for r in rows]}
    finally:
        conn.close()


def calculate(name, inputs=None, **_):
    fn = calculators.REGISTRY.get(str(name))
    if not fn:
        return {"error": f"unknown calculation {name!r}",
                "available": sorted(calculators.REGISTRY)}
    try:
        clean = {k: float(v) for k, v in (inputs or {}).items()
                 if v not in ("", None)}
        return fn(**clean)
    except TypeError as exc:
        return {"error": f"wrong inputs: {exc}",
                "expected": [i["name"] for i in next(
                    c for c in calculators.catalogue() if c["name"] == name)["inputs"]]}
    except ValueError as exc:
        return {"error": str(exc)}


def convert_units(kind, value, unit, **_):
    fns = {"capacity": units.capacity_to_mah_g, "current": units.current_to_ma_g,
           "loading": units.loading_to_mg_cm2}
    if kind not in fns:
        return {"error": f"kind must be one of {sorted(fns)}"}
    try:
        return fns[kind](float(value), str(unit))
    except (TypeError, ValueError) as exc:
        return {"error": str(exc)}


_SQL_OK = re.compile(r"^\s*(select|with)\b", re.I)
_SQL_BAD = re.compile(
    r"\b(attach|detach|pragma|insert|update|delete|drop|create|alter|replace|"
    r"vacuum|reindex|commit|rollback|begin)\b", re.I)


def sql_query(sql, limit=50, **_):
    """Read-only SELECT over the library. Anything else is refused."""
    text = str(sql or "").strip().rstrip(";")
    if not _SQL_OK.match(text) or _SQL_BAD.search(text) or ";" in text:
        return {"error": "only a single read-only SELECT (or WITH) is allowed"}
    path = os.path.abspath(db.DB_PATH)
    try:
        conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=20)
        conn.row_factory = sqlite3.Row
    except sqlite3.Error as exc:
        return {"error": f"cannot open the library read-only: {exc}"}
    try:
        conn.execute("PRAGMA query_only = ON")
        rows = conn.execute(text).fetchmany(_cap(limit, 50, 100))
        return {"columns": [d[0] for d in (conn.execute(text).description or [])],
                "row_count": len(rows), "rows": [dict(r) for r in rows]}
    except sqlite3.Error as exc:
        return {"error": f"SQL error: {exc}"}
    finally:
        conn.close()


def live_search(query, limit=20, **_):
    import live
    result = live.search(str(query), limit=_cap(limit, 20, 25))
    result.pop("papers", None)
    rows = result.get("rows", [])[:8]
    for row in rows:
        row.pop("_derived", None)
        row["quote"] = (row.pop("source_quote", "") or "")[:QUOTE]
    result["rows"] = rows
    return result


def extract_from_text(text, title="pasted text", **_):
    """Read measurements out of text the researcher supplied."""
    body = str(text or "")
    if len(body) < 40:
        return {"error": "give at least a sentence or two of paper text"}
    rows, rejections = EX.rows_for_paper(
        {"openalex_id": "PASTED", "title": str(title), "abstract": body[:20000]},
        section="pasted text")
    plausibility.assess(rows)
    for row in rows:
        row.pop("_derived", None)
        row["quote"] = (row.pop("source_quote", "") or "")[:QUOTE]
    return {"found": len(rows), "rows": rows[:10],
            "rejected_fields": len(rejections),
            "note": "Read with the same extractor as the library. Not stored."}


def run_analysis(code, **_):
    """Run Python over the measurements. Returns printed output and any plot."""
    import sandbox
    result = sandbox.run(str(code or ""), sandbox.dataset())
    figures = result.pop("figures", [])
    result["figures_produced"] = len(figures)
    result["_figures"] = figures          # stripped before the model sees it
    return result


def draw_diagram(parts=None, caption="", claim="", _question="", **_):
    """Compose a diagram out of pieces whose geometry is already right.

    The model never writes drawing code. It names pieces from a fixed list
    and gives each one its parameters, and the browser draws them from the
    lattice outward - so the worst it can do is choose the wrong correct
    picture, which a reader can see and argue with, rather than a wrong
    picture they cannot.

    A part naming something that is not in the list fails the whole call. It
    would be easy to skip it and draw the rest, and that is the one thing
    that must not happen: the answer would describe two things with one of
    them missing from the screen.
    """
    checked = diagram_spec.validate(parts, caption, claim)
    if not checked["ok"]:
        return {"drawn": False, "error": checked["error"]}
    spec = checked["spec"]
    drew = [part["primitive"] for part in spec["parts"]]
    return {
        "drawn": True,
        "parts": drew,
        # The model is told what went on screen and nothing more; the spec
        # itself is stripped before it sees any of this, the same way a
        # figure from run_analysis is.
        "note": "Drawn and shown to the reader. Do not describe it again in "
                "detail - say what it shows in a line and move on. State no "
                "figures from it; the constants it writes on itself are "
                "properties of the material and carry no citation.",
        "dropped": checked["notes"] or None,
        # The one thing in this build that notices a correct drawing of
        # the wrong subject. It fires only when the question names a piece
        # outright, so it is nearly always silent and worth reading when it
        # is not.
        "check": diagram_spec.mismatch(_question, drew),
        "_diagrams": [spec],
    }


def _pdigest(row):
    return {
        "id": f"P{row['id']}", "property": row["property_label"],
        "value": row["value"], "unit": row["unit"],
        "reported_as": row["value_as_reported"],
        "material": row["material"], "form": row["graphene_form"],
        "application": row["application"], "confidence": row["confidence"],
        "flags": row["flags"], "year": row["year"], "journal": row["journal"],
        "title": (row["title"] or "")[:110],
        "quote": (row["source_quote"] or "")[:QUOTE],
    }


def list_properties(**_):
    """Which physical properties the library holds numbers for."""
    conn = _conn()
    try:
        rows = conn.execute(
            "SELECT property_key, property_label, unit, count(*) n,"
            " sum(confidence='verified') v, min(value) lo, max(value) hi,"
            " count(DISTINCT openalex_id) papers"
            " FROM properties GROUP BY property_key ORDER BY n DESC").fetchall()
        return {"properties": [
            {"key": r["property_key"], "label": r["property_label"],
             "unit": r["unit"], "measurements": r["n"], "verified": r["v"],
             "papers": r["papers"], "range": [r["lo"], r["hi"]]}
            for r in rows],
            "note": "Call search_properties with one of these keys. Ids look "
                    "like P123 and are cited the same way as E ids."}
    finally:
        conn.close()


def search_properties(property_key=None, material=None, application=None,
                      min_value=None, max_value=None, confidence=None,
                      limit=MAX_ROWS, **_):
    """Physical property measurements: thermal, electrical, mechanical, optical."""
    clauses, params = ["1=1"], []

    def like(col, val):
        clauses.append(f"lower({col}) LIKE ?"); params.append(f"%{str(val).lower()}%")

    if property_key:
        key = str(property_key).strip().lower().replace(" ", "_")
        known = set(properties.BY_KEY)
        if key not in known:
            # Accept a label or an alias as well as the key, because a model
            # asked for "thermal conductivity" long before it asked for the key.
            spoken = str(property_key).strip().lower()
            for fam in properties.FAMILIES:
                if spoken == fam["label"].lower() or spoken in fam["aliases"]:
                    key = fam["key"]
                    break
            else:
                return {"error": f"unknown property {property_key!r}",
                        "known": sorted(known)}
        clauses.append("r.property_key = ?"); params.append(key)
    if material: like("r.material", material)
    if application: like("r.application", application)
    if confidence in ("verified", "flagged"):
        clauses.append("r.confidence = ?"); params.append(confidence)
    for val, op in ((min_value, ">="), (max_value, "<=")):
        if val is not None:
            try:
                clauses.append(f"r.value {op} ?"); params.append(float(val))
            except (TypeError, ValueError):
                pass

    conn = _conn()
    try:
        rows = conn.execute(
            f"SELECT r.*, p.year, p.journal, p.title, p.doi FROM properties r"
            f" JOIN papers p ON p.openalex_id=r.openalex_id"
            f" WHERE {' AND '.join(clauses)}"
            f" ORDER BY (r.confidence='verified') DESC, r.value DESC",
            params).fetchall()
        if not rows:
            return {"matched": 0,
                    "note": "Nothing matches. Call list_properties to see which "
                            "properties the library holds."}
        out = {"matched": len(rows),
               "papers": len({r["openalex_id"] for r in rows}),
               "flagged": sum(1 for r in rows if r["confidence"] == "flagged")}
        # One property at a time has a meaningful spread; a mixed set does not.
        keys = {r["property_key"] for r in rows}
        if len(keys) == 1:
            vals = [float(r["value"]) for r in rows]
            out["spread"] = dict(_spread(vals), unit=rows[0]["unit"])
        else:
            out["properties_present"] = sorted(keys)
        out["rows"] = [_pdigest(r) for r in rows[:_cap(limit, MAX_ROWS, MAX_ROWS)]]
        return out
    finally:
        conn.close()


REGISTRY = {
    "describe_self": describe_self,
    "describe_library": describe_library,
    "search_measurements": search_measurements,
    "list_properties": list_properties,
    "search_properties": search_properties,
    "compare_materials": compare_materials,
    "trend_by_year": trend_by_year,
    "search_literature": search_literature,
    "knowledge_lookup": knowledge_lookup,
    "knowledge_domains": knowledge_domains,
    "knowledge_browse": knowledge_browse,
    "compound_lookup": compound_lookup,
    "calculate": calculate,
    "convert_units": convert_units,
    "sql_query": sql_query,
    "live_search": live_search,
    "extract_from_text": extract_from_text,
    "run_analysis": run_analysis,
    "draw_diagram": draw_diagram,
}


_DRAW_DESC = (
    "Draw a diagram, when a question asks to be shown something rather than "
    "told it. You do not write drawing code: you name one to three pieces "
    "from the list below and give each its parameters, and the geometry is "
    "built from the carbon lattice outward, so a sheet really is a honeycomb "
    "and a ribbon labelled armchair really was cut armchair.\n\n"
    "Two pieces side by side is how a before-and-after or a this-against-that "
    "is drawn; give each one a short `label` when you do that. `caption` is "
    "one or two sentences under the whole drawing, in your own words.\n\n"
    "If nothing in this list shows what was asked for, do not reach for the "
    "nearest thing and do not call this at all. Say in a sentence that this "
    "is not something it can draw, say what it can, and answer the question "
    "in words. A plausible wrong picture is worse here than no picture.\n\n"
    "WHAT CAN BE DRAWN\n" + diagram_spec.catalogue_text())


def _p(**props):
    return {"type": "object", "properties": props}


SCHEMAS = [
    ("describe_self", "What this application is, what it can and will not do, "
     "what it costs, what happens to what the reader types, and how its "
     "figures are checked. Call this for any question about this tool itself "
     "rather than about graphene - who you are, what you can do, can you draw "
     "a picture, is it free, where does my data go, why did you refuse - and "
     "for a request this tool does not serve. Nothing it returns is cited.",
     _p()),
    ("describe_library", "What the library contains: every table, its columns and "
     "row count, and the values actually present for material system, chemistry, "
     "graphene form and electrode role. Call this before writing SQL or when a "
     "search returns nothing.", _p()),
    ("search_measurements", "Search extracted measurements. Every filter is "
     "optional and matches loosely. Returns how many matched, the spread of each "
     "numeric field, and example rows with ids like E1234 and the sentence each "
     "came from. Cite those ids.",
     _p(material={"type": "string"}, graphene_form={"type": "string"},
        battery_type={"type": "string"}, electrode_role={"type": "string"},
        confidence={"type": "string", "enum": ["verified", "flagged"]},
        min_capacity={"type": "number"}, max_capacity={"type": "number"},
        min_cycles={"type": "number"}, min_year={"type": "number"},
        limit={"type": "number"})),
    ("list_properties", "Which physical properties the library holds numbers "
     "for - thermal conductivity, sheet resistance, Young's modulus, surface "
     "area, transmittance and so on - with the unit, the count and the range of "
     "each. Call this before search_properties when the question is not about "
     "a battery.", _p()),
    ("search_properties", "Search physical property measurements: thermal, "
     "electrical, mechanical, optical, membrane and shielding. Returns the "
     "spread and example rows with ids like P123 and the sentence each came "
     "from. Cite those ids exactly as search_measurements' E ids.",
     _p(property_key={"type": "string",
                      "description": "a key from list_properties, e.g. "
                                     "thermal_conductivity"},
        material={"type": "string"}, application={"type": "string"},
        min_value={"type": "number"}, max_value={"type": "number"},
        confidence={"type": "string", "enum": ["verified", "flagged"]},
        limit={"type": "number"})),
    ("compare_materials", "Median and quartiles of one metric for each material "
     "system, ranked. Use for 'which is better' questions.",
     {"type": "object", "properties": {
        "metric": {"type": "string", "enum": ["specific_capacity_mah_g",
            "capacity_retention_pct", "cycle_count", "first_cycle_ce_pct",
            "current_density_ma_g", "c_rate"]},
        "battery_type": {"type": "string"}, "electrode_role": {"type": "string"},
        "min_group": {"type": "number"}, "limit": {"type": "number"}},
      "required": ["metric"]}),
    ("trend_by_year", "Median of one metric per publication year.",
     {"type": "object", "properties": {
        "metric": {"type": "string"}, "material": {"type": "string"},
        "battery_type": {"type": "string"}}, "required": ["metric"]}),
    ("search_literature", "Keyword search across stored abstracts, for mechanism "
     "and explanation questions. Returns passages with ids like PW123 to cite.",
     {"type": "object", "properties": {"query": {"type": "string"},
      "limit": {"type": "number"}}, "required": ["query"]}),
    ("knowledge_lookup", "Reference entries for a term, a material, a method, "
     "an application or a whole field: what it is, from an open encyclopaedic "
     "source, with a link. Use for definitions and for any question that is "
     "not about a number - what something is, what it is used for, how it "
     "works, why it matters. You may pass the reader's question as the term.",
     {"type": "object", "properties": {"term": {"type": "string"},
      "limit": {"type": "number"}}, "required": ["term"]}),
    ("knowledge_domains", "The reference domains held here - electronics, "
     "photonics, sensing, nanotechnology, materials engineering, industrial "
     "production, energy systems, commercialisation and the rest - each with "
     "its entry count. Call this when a question is about a field rather than "
     "a term, then knowledge_browse the domain it names.", _p()),
    ("knowledge_browse", "Every reference entry filed under one domain, each "
     "cut to a sentence. Use for a broad question about an application area "
     "where no single term is being defined. Names come from "
     "knowledge_domains; a partial name matches.",
     {"type": "object", "properties": {"domain": {"type": "string"},
      "limit": {"type": "number"}}, "required": ["domain"]}),
    ("compound_lookup", "Chemical identity for a compound: formula, molecular "
     "weight, IUPAC name, from PubChem.",
     {"type": "object", "properties": {"name": {"type": "string"}},
      "required": ["name"]}),
    ("calculate", "Run one of the battery calculators and get its formula, inputs "
     "and result. Use for ALL arithmetic, and for textbook constants: "
     "theoretical_capacity(electrons, molar_mass_g_mol) gives graphite 372 mAh/g "
     "at n=1, M=72.06, silicon 3579 at n=3.75, M=28.085, lithium 3861 at n=1, "
     "M=6.941. Never compute in your head.",
     {"type": "object", "properties": {
        "name": {"type": "string", "enum": sorted(calculators.REGISTRY)},
        "inputs": {"type": "object"}}, "required": ["name", "inputs"]}),
    ("convert_units", "Convert a capacity, current density or areal loading into "
     "the unit the library stores.",
     {"type": "object", "properties": {
        "kind": {"type": "string", "enum": ["capacity", "current", "loading"]},
        "value": {"type": "number"}, "unit": {"type": "string"}},
      "required": ["kind", "value", "unit"]}),
    ("sql_query", "Run a read-only SELECT over the library for anything the other "
     "tools cannot express. Tables: papers, evidence, concepts, compounds. Call "
     "describe_library first for the columns. One statement, SELECT or WITH only.",
     {"type": "object", "properties": {"sql": {"type": "string"},
      "limit": {"type": "number"}}, "required": ["sql"]}),
    ("live_search", "Search OpenAlex right now for work outside the stored "
     "snapshot, and read measurements out of what comes back. Results are leads: "
     "say so when you use them.",
     {"type": "object", "properties": {"query": {"type": "string"},
      "limit": {"type": "number"}}, "required": ["query"]}),
    ("extract_from_text", "Pull measurements out of paper text the researcher "
     "pasted in, using the same extractor as the library.",
     {"type": "object", "properties": {"text": {"type": "string"},
      "title": {"type": "string"}}, "required": ["text"]}),
    ("run_analysis", "Run Python over the measurements for anything bespoke: "
     "custom statistics, correlations, charts. A DataFrame `measurements` is in "
     "scope with the columns describe_library lists, plus `concepts` and "
     "`compounds`. pandas, numpy and matplotlib are available. print() what you "
     "want to see, and call save_plot('name.png') to produce a chart. No network.",
     {"type": "object", "properties": {"code": {"type": "string"}},
      "required": ["code"]}),
    ("draw_diagram", _DRAW_DESC,
     {"type": "object", "properties": {
         "parts": {"type": "array", "items": {"type": "object", "properties": {
             "primitive": {"type": "string",
                           "enum": list(diagram_spec.CATALOGUE)},
             "params": {"type": "object"},
             "label": {"type": "string"}},
             "required": ["primitive"]}},
         "caption": {"type": "string"},
      }, "required": ["parts"]}),
]


def tool_specs() -> list[dict]:
    return [{"type": "function", "function": {
        "name": name, "description": desc, "parameters": schema}}
        for name, desc, schema in SCHEMAS]


# Tools that are given the reader's question as well as their arguments.
# Kept to a list rather than passed to everything, so a tool only sees it
# where seeing it is part of the job.
WANTS_QUESTION = {"draw_diagram"}


def run_tool(name: str, arguments: dict, question: str = "") -> dict:
    fn = REGISTRY.get(name)
    if not fn:
        return {"error": f"no such tool {name!r}"}
    args = dict(arguments or {})
    if name in WANTS_QUESTION:
        args["_question"] = question
    try:
        return fn(**args)
    except TypeError as exc:
        return {"error": f"bad arguments for {name}: {exc}"}
    except Exception as exc:                 # a tool failing never ends the turn
        return {"error": f"{type(exc).__name__}: {str(exc)[:200]}"}
