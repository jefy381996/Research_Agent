"""What the model may ask to have drawn, and nothing else.

The drawings live in web/primitives.js, built from the lattice outward so
their geometry is right by construction. This file is the other half of that
arrangement: it is the list of pieces the model is allowed to place, the
parameters each one takes, and the validation that turns a request for
something outside the list into a refusal rather than an improvisation.

Why a list at all. Every number this application states passes a citation
gate; a picture has no such gate, and nothing can check that a generated
hexagon has six sides or that a ribbon labelled armchair was cut armchair. A
model writing drawing code would produce diagrams that render exactly as
confidently when they are wrong, in front of readers who spot it at a glance.
So the model composes rather than draws, and the worst it can do is choose
the wrong correct picture - which a reader can see and argue with, instead of
a wrong picture they cannot.

The names here and the primitives in the stylesheet-side file are checked
against each other by tests/test_diagram_spec.py, because two lists that have
to agree and are written down twice are two lists that disagree by next
month.
"""
from __future__ import annotations

from typing import Any

# Every piece, what it is for, and what it takes. `enum` constrains a value to
# a set; `range` to an interval; `strings` is a short list of free labels;
# `rows` is a list of small objects, each with its own fields.
CATALOGUE: dict[str, dict[str, Any]] = {
    "sheet": {
        "shows": "A sheet of graphene seen from above: carbon in a honeycomb, "
                 "with the bond length and the repeat written on it. "
                 "Optionally with one atom missing or one atom swapped for "
                 "another element.",
        "params": {
            "defect": {"enum": ["none", "vacancy", "substitution"],
                       "default": "none",
                       "note": "vacancy removes one atom; substitution marks "
                               "one as a different element"},
            "dopant": {"strings": 1, "default": "N",
                       "note": "the element symbol, used only with "
                               "substitution"},
            "label": {"bool": True, "default": True,
                      "note": "write the bond length and repeat on the "
                              "drawing"},
            "cell": {"bool": True, "default": False,
                     "note": "mark the unit cell, the two lattice vectors "
                             "and the A and B atoms of the basis"},
        },
    },
    "ribbon": {
        "shows": "A nanoribbon with a named edge. The edge is produced by "
                 "cutting the lattice in that direction, so a ribbon labelled "
                 "zigzag is zigzag.",
        "params": {
            "edge": {"enum": ["zigzag", "armchair"], "default": "zigzag"},
            "width_atoms": {"range": [3, 14], "default": 7},
        },
    },
    "stack": {
        "shows": "Sheets stacked, seen from the side, with the spacing "
                 "between them written on it. The drawing that separates "
                 "graphene from few-layer graphene from graphite, and the "
                 "place to show something sitting between the sheets.",
        "params": {
            "layers": {"range": [1, 12], "default": 3},
            "stacking": {"enum": ["AA", "AB"], "default": "AB"},
            "between": {"strings": 1, "default": None,
                        "note": "an intercalant, e.g. Li+ - drawn between the "
                                "two lowest sheets"},
            "label": {"bool": True, "default": True},
        },
    },
    "pore": {
        "shows": "A pore cut through an otherwise impermeable sheet, with its "
                 "width written on it and what passes and what is held back "
                 "named. The membrane drawing.",
        "params": {
            "pore_nm": {"range": [0.1, 50.0], "default": 0.9},
            "passes": {"strings": 6, "default": [],
                       "note": "species that get through, e.g. [\"water\"]"},
            "blocked": {"strings": 6, "default": [],
                        "note": "species held back, e.g. [\"Na+\", \"Cl-\"]"},
        },
    },
    "oxide": {
        "shows": "A sheet seen edge-on with oxygen groups on it, as made or "
                 "after reduction. The drawing for graphene oxide and reduced "
                 "graphene oxide.",
        "params": {
            "groups": {"enum_list": ["hydroxyl", "epoxide", "carboxyl",
                                     "carbonyl"],
                       "default": ["hydroxyl", "epoxide", "carboxyl"]},
            "reduced": {"bool": True, "default": False},
        },
    },
    "device": {
        "shows": "Something built out of layers, in section, with each layer "
                 "named and its thickness given. Thicknesses are drawn to a "
                 "log scale and the drawing says so.",
        "params": {
            "layers": {"rows": {"name": "strings", "nm": "number"},
                       "max": 6,
                       "note": "top layer first, e.g. "
                               "[{\"name\": \"graphene\", \"nm\": 0.335}]"},
        },
    },
    "route": {
        "shows": "The steps of a process in order, as boxes and arrows. For "
                 "how something is made or measured, which is half of what "
                 "people ask to be shown.",
        "params": {
            "steps": {"rows": {"name": "strings", "note": "strings"},
                      "max": 5,
                      "note": "e.g. [{\"name\": \"methane\", "
                              "\"note\": \"carbon source\"}]"},
        },
    },
    "bands": {
        "shows": "The electronic bands, worked out from the tight-binding "
                 "model rather than sketched. Three views: the dispersion "
                 "along the usual path through the Brillouin zone, the "
                 "Dirac cone on its own, or the density of states. The "
                 "drawing for why graphene has no band gap, why it conducts "
                 "the way it does, and what doping moves.",
        "params": {
            "view": {"enum": ["path", "cone", "dos"], "default": "path",
                     "note": "path is the full dispersion through Gamma, M "
                             "and K; cone is the zoom in at K; dos is the "
                             "density of states"},
            "doping": {"enum": ["none", "electron", "hole"], "default": "none",
                       "note": "where the Fermi level sits; shown on the "
                               "cone view"},
        },
    },
    "zone": {
        "shows": "The Brillouin zone: reciprocal space, with Gamma, M, K and "
                 "K' marked and optionally the path between them. Pairs with "
                 "the bands view of the same name, and shows that the zone "
                 "is turned thirty degrees from the hexagons in real space.",
        "params": {
            "path": {"bool": True, "default": True,
                     "note": "draw the Gamma-M-K-Gamma path"},
        },
    },
    "moire": {
        "shows": "Two sheets twisted against each other, with the moire "
                 "period worked out from the angle. The drawing for twisted "
                 "bilayer graphene and the magic angle.",
        "params": {
            "twist_deg": {"range": [0.5, 30.0], "default": 5.0,
                          "note": "the twist in degrees; 1.1 is the magic "
                                  "angle, and at small angles the drawing "
                                  "says the pattern is wider than the view "
                                  "rather than showing a different angle"},
        },
    },
    "raman": {
        "shows": "A Raman spectrum with the D, G and 2D peaks where they "
                 "really sit. How a layer count and a defect density are "
                 "actually read off a sample, so the drawing for "
                 "characterisation questions.",
        "params": {
            "sample": {"enum": ["monolayer", "bilayer", "graphite",
                                "defective"],
                       "default": "monolayer",
                       "note": "which signature to draw; each one carries "
                               "the ratios that identify it"},
        },
    },
    "transfer": {
        "shows": "Resistance against gate voltage: the peak at charge "
                 "neutrality with carriers of opposite sign either side. The "
                 "drawing for field-effect and device questions. Shape only "
                 "- it carries no scale, because the scale is the device.",
        "params": {
            "doping": {"enum": ["none", "p", "n"], "default": "none",
                       "note": "shifts where the neutrality point sits"},
        },
    },
}

MAX_PARTS = 3


def catalogue_text() -> str:
    """The list as the model reads it, in its tool description."""
    lines = []
    for name, spec in CATALOGUE.items():
        lines.append(f"{name}: {spec['shows']}")
        for key, rule in spec["params"].items():
            bits = []
            if "enum" in rule:
                bits.append("one of " + ", ".join(rule["enum"]))
            if "enum_list" in rule:
                bits.append("any of " + ", ".join(rule["enum_list"]))
            if "range" in rule:
                bits.append(f"{rule['range'][0]} to {rule['range'][1]}")
            if "bool" in rule:
                bits.append("true or false")
            if "strings" in rule:
                bits.append("text" if rule["strings"] == 1
                            else f"up to {rule['strings']} short labels")
            if "rows" in rule:
                bits.append("a list of {" + ", ".join(rule["rows"]) + "}")
            if rule.get("note"):
                bits.append(rule["note"])
            lines.append(f"    {key}: " + "; ".join(bits))
    return "\n".join(lines)


def _clean_params(name: str, given: Any) -> tuple[dict, list[str]]:
    """Keep what the primitive understands; say what was dropped."""
    rules = CATALOGUE[name]["params"]
    out: dict[str, Any] = {}
    notes: list[str] = []
    given = given if isinstance(given, dict) else {}
    for key, value in given.items():
        if key not in rules:
            notes.append(f"{name}: ignored unknown parameter {key!r}")
            continue
        rule = rules[key]
        if "enum" in rule:
            if str(value) not in rule["enum"]:
                notes.append(f"{name}.{key}: {value!r} is not one of "
                             + ", ".join(rule["enum"]))
                continue
            out[key] = str(value)
        elif "enum_list" in rule:
            items = [str(v) for v in value] if isinstance(value, list) else []
            good = [v for v in items if v in rule["enum_list"]]
            if len(good) != len(items):
                notes.append(f"{name}.{key}: dropped values outside "
                             + ", ".join(rule["enum_list"]))
            if good:
                out[key] = good
        elif "range" in rule:
            try:
                n = float(value)
            except (TypeError, ValueError):
                notes.append(f"{name}.{key}: {value!r} is not a number")
                continue
            lo, hi = rule["range"]
            if not lo <= n <= hi:
                notes.append(f"{name}.{key}: {n} is outside {lo} to {hi}")
                continue
            out[key] = int(n) if float(n).is_integer() and hi > 1 else n
        elif "bool" in rule:
            out[key] = bool(value)
        elif "strings" in rule:
            if rule["strings"] == 1:
                out[key] = str(value)[:24]
            else:
                items = value if isinstance(value, list) else [value]
                out[key] = [str(v)[:24] for v in items][:rule["strings"]]
        elif "rows" in rule:
            rows = value if isinstance(value, list) else []
            keep = []
            for row in rows[:rule["max"]]:
                if not isinstance(row, dict):
                    continue
                r: dict[str, Any] = {}
                for field, kind in rule["rows"].items():
                    if field not in row or row[field] in (None, ""):
                        continue
                    if kind == "number":
                        try:
                            r[field] = float(row[field])
                        except (TypeError, ValueError):
                            continue
                    else:
                        r[field] = str(row[field])[:40]
                if r.get("name"):
                    keep.append(r)
            if not keep:
                notes.append(f"{name}.{key}: no usable rows")
            else:
                out[key] = keep
    return out, notes


def validate(parts: Any, caption: Any = "",
             claim: Any = "") -> dict[str, Any]:
    """Turn what the model asked for into a spec the drawing code can take.

    Returns {"ok": True, "spec": {...}} or {"ok": False, "error": "..."} with
    the error written for the model: it says what is not available and what
    is, so the next move is to answer in words rather than to try again with
    a different invented name.
    """
    if not isinstance(parts, list) or not parts:
        return {"ok": False,
                "error": "No parts given. A diagram is one to three parts, "
                         "each naming one of: " + ", ".join(CATALOGUE)}
    if len(parts) > MAX_PARTS:
        return {"ok": False,
                "error": f"At most {MAX_PARTS} parts in one diagram; "
                         f"{len(parts)} were given."}

    clean: list[dict] = []
    notes: list[str] = []
    for part in parts:
        if not isinstance(part, dict):
            return {"ok": False, "error": "Each part is an object with a "
                                          "'primitive' and its 'params'."}
        name = str(part.get("primitive") or "")
        if name not in CATALOGUE:
            # The whole call fails rather than the one part being skipped.
            # Dropping it silently would hand back a diagram missing the half
            # that was asked for, which is worse than no diagram: the answer
            # would describe something that is not on screen.
            return {"ok": False,
                    "error": f"There is no {name!r} to draw. What can be "
                             "drawn is: " + ", ".join(CATALOGUE)
                             + ". If none of them shows what was asked for, "
                               "say so in words and draw nothing."}
        params, dropped = _clean_params(name, part.get("params"))
        notes.extend(dropped)
        entry: dict[str, Any] = {"primitive": name, "params": params}
        if part.get("label"):
            entry["label"] = str(part["label"])[:60]
        clean.append(entry)

    spec: dict[str, Any] = {"parts": clean}
    if caption:
        spec["caption"] = str(caption)[:400]
    if claim:
        spec["claim"] = str(claim)[:200]
    return {"ok": True, "spec": spec, "notes": notes}
