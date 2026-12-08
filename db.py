"""SQLite schema and connection helpers.

SQLite rather than Postgres: the corpus is a few thousand papers, FTS5 gives
full-text search with no extension to install, the database is a single file
that ships with the repo, and the whole application deploys as one unit. The
schema mirrors the brief's table design so a move to Postgres is a port of
this file alone.
"""

from __future__ import annotations

import json
import os
import sys
import shutil
import sqlite3

DB_PATH = os.environ.get("DB_PATH", "data/research_agent.db")

SCHEMA = """
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS papers (
    openalex_id        TEXT PRIMARY KEY,
    doi                TEXT UNIQUE,
    title              TEXT NOT NULL,
    year               INTEGER,
    publication_date   TEXT,
    journal            TEXT,
    publisher          TEXT,
    authors            TEXT,
    cited_by_count     INTEGER DEFAULT 0,
    citations_per_year REAL DEFAULT 0,
    abstract           TEXT,
    oa_status          TEXT,
    licence            TEXT,
    full_text_reusable TEXT,
    pdf_url            TEXT,
    landing_url        TEXT,
    source             TEXT DEFAULT 'openalex',
    source_queries     TEXT,
    is_preprint        TEXT DEFAULT 'no',
    fetched_at         TEXT,
    -- When this paper first entered the library. fetched_at is rewritten on
    -- every reload, so it cannot answer "what is new since last week": after
    -- the second collection every paper claimed to have arrived that day.
    -- This one is written on insert and never updated.
    first_seen         TEXT
);
CREATE INDEX IF NOT EXISTS idx_papers_year ON papers(year);
CREATE INDEX IF NOT EXISTS idx_papers_first_seen ON papers(first_seen);
CREATE INDEX IF NOT EXISTS idx_papers_cpy  ON papers(citations_per_year DESC);
CREATE INDEX IF NOT EXISTS idx_papers_reuse ON papers(full_text_reusable);

CREATE TABLE IF NOT EXISTS paper_sections (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    openalex_id TEXT NOT NULL REFERENCES papers(openalex_id) ON DELETE CASCADE,
    section     TEXT NOT NULL,
    content     TEXT NOT NULL,
    UNIQUE(openalex_id, section)
);

CREATE TABLE IF NOT EXISTS chunks (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    openalex_id TEXT NOT NULL REFERENCES papers(openalex_id) ON DELETE CASCADE,
    section     TEXT,
    ordinal     INTEGER,
    text        TEXT NOT NULL,
    UNIQUE(openalex_id, section, ordinal)
);
CREATE INDEX IF NOT EXISTS idx_chunks_paper ON chunks(openalex_id);

CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
    text,
    content='chunks',
    content_rowid='id',
    tokenize='unicode61 remove_diacritics 2'
);

CREATE TABLE IF NOT EXISTS evidence (
    id                        INTEGER PRIMARY KEY AUTOINCREMENT,
    openalex_id               TEXT NOT NULL REFERENCES papers(openalex_id) ON DELETE CASCADE,
    material_system           TEXT,
    graphene_form             TEXT,
    electrode_role            TEXT,
    battery_type              TEXT,
    specific_capacity_mah_g   REAL,
    capacity_as_reported      TEXT,
    initial_capacity_mah_g    REAL,
    current_density_ma_g      REAL,
    current_density_as_reported TEXT,
    c_rate                    REAL,
    cycle_count               INTEGER,
    capacity_retention_pct    REAL,
    first_cycle_ce_pct        REAL,
    voltage_window_v          TEXT,
    electrolyte               TEXT,
    temperature_c             REAL,
    areal_loading_mg_cm2      REAL,
    source_quote              TEXT NOT NULL,
    source_section            TEXT,
    confidence                TEXT,
    flags                     TEXT,
    extracted_at              TEXT,
    -- Identity is a content hash, not a tuple of columns: SQLite treats every
    -- NULL as distinct, so a UNIQUE tuple containing a NULL never conflicts
    -- and a re-run would insert the same finding again.
    row_hash                  TEXT NOT NULL UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_ev_paper ON evidence(openalex_id);
CREATE INDEX IF NOT EXISTS idx_ev_conf  ON evidence(confidence);
CREATE INDEX IF NOT EXISTS idx_ev_mat   ON evidence(material_system);
CREATE INDEX IF NOT EXISTS idx_ev_type  ON evidence(battery_type);
CREATE INDEX IF NOT EXISTS idx_ev_cap   ON evidence(specific_capacity_mah_g DESC);

CREATE TABLE IF NOT EXISTS concepts (
    slug        TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    category    TEXT,
    summary     TEXT NOT NULL,
    description TEXT,
    url         TEXT,
    source      TEXT,
    licence     TEXT,
    fetched_at  TEXT
);
CREATE INDEX IF NOT EXISTS idx_concepts_cat ON concepts(category);

CREATE VIRTUAL TABLE IF NOT EXISTS concepts_fts USING fts5(
    title, summary, description, category,
    content='concepts', content_rowid='rowid',
    tokenize='unicode61 remove_diacritics 2'
);

CREATE TABLE IF NOT EXISTS compounds (
    cid              INTEGER PRIMARY KEY,
    name             TEXT NOT NULL,
    formula          TEXT,
    molecular_weight REAL,
    smiles           TEXT,
    iupac_name       TEXT,
    exact_mass       REAL,
    charge           INTEGER,
    url              TEXT,
    source           TEXT,
    licence          TEXT,
    fetched_at       TEXT
);
CREATE INDEX IF NOT EXISTS idx_compounds_name ON compounds(name);

CREATE TABLE IF NOT EXISTS mp_reference (
    material_id        TEXT PRIMARY KEY,
    formula            TEXT,
    working_ion        TEXT,
    average_voltage    REAL,
    gravimetric_capacity REAL,
    volumetric_capacity  REAL,
    energy_density     REAL,
    max_volume_change  REAL,
    source             TEXT
);

CREATE TABLE IF NOT EXISTS user_documents (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    filename    TEXT NOT NULL,
    uploaded_at TEXT,
    page_count  INTEGER,
    char_count  INTEGER
);

CREATE TABLE IF NOT EXISTS properties (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    openalex_id    TEXT NOT NULL,
    property_key   TEXT NOT NULL,
    property_label TEXT NOT NULL,
    value          REAL NOT NULL,
    unit           TEXT NOT NULL,
    value_as_reported TEXT,
    material       TEXT,
    graphene_form  TEXT,
    -- What shape the sample was in: sheet, film, foam, composite, unknown.
    -- A suspended sheet and the same carbon in an epoxy are not the same
    -- measurement, and pooling them produces a median true of neither.
    -- See sample_form.py; it is an axis to group by, never a filter.
    sample_form    TEXT,
    application    TEXT,
    source_quote   TEXT NOT NULL,
    source_section TEXT,
    confidence     TEXT,
    flags          TEXT,
    extracted_at   TEXT,
    row_hash       TEXT UNIQUE,
    FOREIGN KEY (openalex_id) REFERENCES papers(openalex_id)
);
CREATE INDEX IF NOT EXISTS idx_prop_paper ON properties(openalex_id);
CREATE INDEX IF NOT EXISTS idx_prop_key   ON properties(property_key);
CREATE INDEX IF NOT EXISTS idx_prop_conf  ON properties(confidence);
CREATE INDEX IF NOT EXISTS idx_prop_val   ON properties(property_key, value DESC);
CREATE INDEX IF NOT EXISTS idx_prop_form  ON properties(property_key, sample_form);

CREATE TABLE IF NOT EXISTS agent_cache (
    qhash       TEXT PRIMARY KEY,
    question    TEXT NOT NULL,
    provider    TEXT,
    model       TEXT,
    events_json TEXT NOT NULL,
    created_at  TEXT,
    hits        INTEGER DEFAULT 0,
    last_hit    TEXT
);
CREATE INDEX IF NOT EXISTS idx_cache_created ON agent_cache(created_at DESC);

CREATE TABLE IF NOT EXISTS run_log (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    run_type       TEXT NOT NULL,
    started_at     TEXT,
    finished_at    TEXT,
    records_added  INTEGER DEFAULT 0,
    records_updated INTEGER DEFAULT 0,
    errors_json    TEXT
);
"""

# Keep the FTS index in step with the chunks table.
TRIGGERS = """
CREATE TRIGGER IF NOT EXISTS chunks_ai AFTER INSERT ON chunks BEGIN
    INSERT INTO chunks_fts(rowid, text) VALUES (new.id, new.text);
END;
CREATE TRIGGER IF NOT EXISTS chunks_ad AFTER DELETE ON chunks BEGIN
    INSERT INTO chunks_fts(chunks_fts, rowid, text) VALUES ('delete', old.id, old.text);
END;
CREATE TRIGGER IF NOT EXISTS concepts_ai AFTER INSERT ON concepts BEGIN
    INSERT INTO concepts_fts(rowid, title, summary, description, category)
    VALUES (new.rowid, new.title, new.summary, new.description, new.category);
END;
CREATE TRIGGER IF NOT EXISTS concepts_ad AFTER DELETE ON concepts BEGIN
    INSERT INTO concepts_fts(concepts_fts, rowid, title, summary, description, category)
    VALUES ('delete', old.rowid, old.title, old.summary, old.description, old.category);
END;
CREATE TRIGGER IF NOT EXISTS concepts_au AFTER UPDATE ON concepts BEGIN
    INSERT INTO concepts_fts(concepts_fts, rowid, title, summary, description, category)
    VALUES ('delete', old.rowid, old.title, old.summary, old.description, old.category);
    INSERT INTO concepts_fts(rowid, title, summary, description, category)
    VALUES (new.rowid, new.title, new.summary, new.description, new.category);
END;
CREATE TRIGGER IF NOT EXISTS chunks_au AFTER UPDATE ON chunks BEGIN
    INSERT INTO chunks_fts(chunks_fts, rowid, text) VALUES ('delete', old.id, old.text);
    INSERT INTO chunks_fts(rowid, text) VALUES (new.id, new.text);
END;
"""


# What ships is an archive, and what runs is unpacked from it on first use.
#
# A git host refuses a file over a hundred megabytes, and that limit was
# costing the library real data: make_shippable threw away the least-cited
# abstracts, three and a half thousand of them, until the file fitted. A
# SQLite database of text compresses about five times over, so five hundred
# megabytes of library now fits in ninety of repository and nothing has to be
# thrown away to ship it.
#
# zstd is preferred because it unpacks in a tenth of a second where lzma takes
# twenty, which matters when a host is waiting on a health check; lzma is the
# fallback because it needs nothing installed. Beyond what even a compressed
# file can carry, DB_URL names a download instead - a release asset has no
# hundred megabyte limit - and the archive in the repository stays as the copy
# that always works.
ARCHIVES = (".zst", ".xz")


def _unpack(archive: str, into: str) -> None:
    """Write the archive out beside itself, atomically."""
    tmp = into + ".unpacking"
    if archive.endswith(".zst"):
        import zstandard
        with open(archive, "rb") as src, open(tmp, "wb") as dst:
            zstandard.ZstdDecompressor().copy_stream(src, dst)
    else:
        import lzma
        with lzma.open(archive, "rb") as src, open(tmp, "wb") as dst:
            shutil.copyfileobj(src, dst, 1 << 20)
    os.replace(tmp, into)


def ensure_file(path: str) -> str:
    """Make sure a packed file is unpacked, if an archive sits beside it.

    Used for the library and for data/papers.csv, the raw collection, which
    outgrew the same hundred-megabyte limit. Does nothing when the file is
    already there and no newer archive sits beside it, so it is free to call
    on every open.
    """
    here = os.path.exists(path)
    for suffix in ARCHIVES:
        archive = path + suffix
        if not os.path.exists(archive):
            continue
        if here and os.path.getmtime(path) >= os.path.getmtime(archive):
            return path                      # already unpacked, and current
        try:
            _unpack(archive, path)
            return path
        except Exception as exc:             # a broken archive must not hide
            if here:                         # a database that already works
                print(f"could not unpack {archive}: {exc}", file=sys.stderr)
                return path
            raise
    return path


def ensure_database(path: str | None = None) -> str:
    """The library, unpacked if it is only here as an archive."""
    return ensure_file(path or DB_PATH)


def connect(path: str | None = None) -> sqlite3.Connection:
    path = path or DB_PATH
    parent = os.path.dirname(os.path.abspath(path))
    os.makedirs(parent, exist_ok=True)
    ensure_database(path)
    conn = sqlite3.connect(path, timeout=60)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    # Wait for a busy writer rather than failing the run outright. Collection
    # and extraction are routinely in flight at the same time.
    conn.execute("PRAGMA busy_timeout = 60000")
    return conn


def init(path: str | None = None) -> sqlite3.Connection:
    """Create everything, idempotently, migrating an older database."""
    conn = connect(path)
    dropped = _migrate(conn)
    conn.executescript(SCHEMA)
    conn.executescript(TRIGGERS)
    _reindex_concepts(conn, force=dropped)
    conn.commit()
    return conn


def _reindex_concepts(conn, force=False):
    """Rebuild the concept index when it cannot answer for the rows held.

    The index is external-content FTS5: it keeps no copy of the text, and
    `count(*)` on it is answered from the content table, so an empty index
    counts the same as a full one. After the table is dropped and recreated -
    the only way to change an FTS5 column set - a search against it raises
    "database disk image is malformed" rather than returning nothing, so the
    probe below is what separates a stale index from a working one. Without
    the rebuild every concept already stored is unsearchable.
    """
    try:
        held = conn.execute("SELECT count(*) FROM concepts").fetchone()[0]
    except sqlite3.OperationalError:
        return
    if not held:
        return
    if not force:
        try:
            conn.execute("SELECT rowid FROM concepts_fts WHERE concepts_fts"
                         " MATCH 'graphene' LIMIT 1").fetchone()
            return
        except sqlite3.DatabaseError:
            pass               # stale index, left by an interrupted migration
    conn.execute("INSERT INTO concepts_fts(concepts_fts) VALUES('rebuild')")
    conn.commit()
    print(f"migration: concept index rebuilt over {held} entries")


def _migrate(conn):
    """Bring an older database up to the current schema.

    Returns True when the concept index was dropped, because an FTS5 column
    change is a drop and the caller has to rebuild the index afterwards -
    the recreated table starts empty whatever the content table holds.
    """
    present = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='evidence'"
    ).fetchone()
    if present:
        # Evidence is fully reproducible from `papers` in a few seconds, so
        # dropping and re-extracting beats a column backfill.
        columns = {r[1] for r in conn.execute("PRAGMA table_info(evidence)")}
        if "row_hash" not in columns:
            conn.execute("DROP TABLE evidence")
            conn.commit()
            print("migration: evidence table rebuilt for row_hash identity")

    # sample_form is added in place rather than by rebuilding: unlike
    # evidence, properties are expensive to re-extract, and the column is
    # derived from text each row already holds, so label_forms.py can fill it
    # at any time.
    # The concept index gained description and category so that a question
    # about a field ("flexible displays", "mass production") reaches entries
    # whose title names neither. FTS5 cannot take a column in place, so the
    # old index and its triggers go and the schema below rebuilds both.
    dropped = False
    fts = conn.execute(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='concepts_fts'"
    ).fetchone()
    if fts and "description" not in (fts[0] or ""):
        for trig in ("concepts_ai", "concepts_ad", "concepts_au"):
            conn.execute(f"DROP TRIGGER IF EXISTS {trig}")
        conn.execute("DROP TABLE concepts_fts")
        conn.commit()
        dropped = True
        print("migration: concept index widened to description and category")

    props = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='properties'"
    ).fetchone()
    if props:
        have = {r[1] for r in conn.execute("PRAGMA table_info(properties)")}
        if "sample_form" not in have:
            conn.execute("ALTER TABLE properties ADD COLUMN sample_form TEXT")
            conn.commit()
            print("migration: properties gained sample_form; run label_forms.py")

    return dropped


def log_run(conn, run_type, started_at, finished_at, added=0, updated=0, errors=None):
    conn.execute(
        "INSERT INTO run_log(run_type, started_at, finished_at, records_added,"
        " records_updated, errors_json) VALUES (?,?,?,?,?,?)",
        (run_type, started_at, finished_at, added, updated,
         json.dumps(errors or [])),
    )
    conn.commit()
