"""What shape the graphene was in when somebody measured it.

Ask this library for graphene's thermal conductivity and it answers 5.75
W/mK. Graphene is famous for about two thousand. Neither number is a
mistake: a suspended sheet and the same carbon stirred into an epoxy are not
the same measurement, and the library is overwhelmingly about the epoxy. Six
hundred and fifty-six verified measurements, and when they are separated by
what was actually measured they read

    as a sheet     213 W/mK      (33)
    as a film     14.4           (99)
    in a composite 2.6          (324)
    as a foam      1.1           (41)

Pooling those into one median produces a number that is true of nothing. It
is also the number a materials scientist spots as wrong in about four
seconds, which is why this exists.

So this is not a filter and it throws nothing away. It is an axis. Every row
keeps its place in the full distribution; the figures the application leads
with are the ones for the form the reader asked about, and a form with too
few measurements behind it is reported as too few rather than as a median.

How it decides, and what that is worth.

It reads the sentence the number came from, plus the material, form and
application the extractor recorded, and takes the first form whose words it
finds. The order is most-specific-object first, and that order matters:
"composite" is very often incidental background in a sentence that measures
a film - "the composite paper attained 22.6 dB" is a paper - so composite is
tested last, after sheet, foam and film.

Read by hand over fourteen rows it labelled, eleven or twelve were right.
Both failures were somebody else's problem rather than this one: a sentence
about monolayer h-BAs that mentions graphene in passing, and graphene's
theoretical surface area of 2,630 m2/g quoted as motivation in a paper about
something else. The first wants the subject check in plausibility.py, the
second wants a reader - judge_rows.py - and neither is a form mistake.

Eighty-five per cent is not good enough to gate an answer on and is far more
than good enough to group one by, which is the only thing done with it. The
application says these labels come from how the sample was described, not
from any ground truth, because that is what they are.
"""

from __future__ import annotations

import re

# Ordered. The first whose words appear wins, most specific physical object
# first, because the less specific words turn up as background in sentences
# that measure the more specific thing.
RULES = (
    # A single sheet, or few enough layers to still behave like one. These
    # are the measurements people mean when they say "graphene".
    ("sheet", re.compile(
        r"\bmonolayer|\bsingle[-\s]layer|\bsuspended\b|\bsingle[-\s]cryst"
        r"|\bfew[-\s]layer|\bbilayer\b|\btrilayer\b|\bCVD[-\s]grown"
        r"|\bpristine graphene|\bexfoliated monolayer", re.I)),
    # Air with a little carbon in it: aerogels, foams, sponges, gels. Their
    # numbers are low for reasons that have nothing to do with graphene.
    ("foam", re.compile(
        r"\baerogel|\bfoam\b|\bsponge\b|\bhydrogel|\bxerogel|\bscaffold"
        r"|\b3D (?:porous )?network", re.I)),
    # A macroscopic object made of many flakes: films, papers, fibres,
    # membranes, coatings. Usually the best real-world numbers in here.
    ("film", re.compile(
        r"\bfilms?\b|\bpapers?\b|\bmembranes?\b|\bcoatings?\b|\blaminate"
        r"|buckypaper|\bfree[-\s]?standing|\bfibres?\b|\bfibers?\b"
        r"|\byarn\b|\btextile\b", re.I)),
    # Graphene dispersed in something else, where the number belongs to the
    # mixture and not to the graphene.
    ("composite", re.compile(
        r"\b(?:nano)?composites?\b|\bmatrix\b|reinforc|\bfillers?\b"
        r"|\bwt\.?\s?%|\bvol\.?\s?%|\bepoxy|\bPVA\b|\bPDMS\b|\bPMMA\b"
        r"|\bPVDF\b|\bpolymers?\b|\bcement|\bconcrete|\bmortar|\bresin\b"
        r"|\brubber\b|\bPLA\b|\bPU\b|\bdispersed in\b", re.I)),
)

FORMS = tuple(name for name, _ in RULES) + ("unknown",)

# What each one is called on screen, in words a reader who is not a materials
# scientist can act on.
LABELS = {
    "sheet": "as a single sheet",
    "film": "as a film or paper",
    "foam": "as a foam or aerogel",
    "composite": "mixed into something else",
    "unknown": "not stated",
}

# Below this a group is a handful of readings, not a figure. Reporting a
# median of three is how "graphene's stiffness is 850 GPa" gets printed from
# one measurement.
MIN_GROUP = 5


def classify(row) -> str:
    """One of sheet, foam, film, composite, unknown.

    Takes anything that reads like a mapping: a sqlite3.Row, a dict, or a
    row object with .keys(). Reads the sentence first and the extractor's
    own labels after, because the sentence is the evidence and the labels
    are a guess made from it.
    """
    def get(key):
        try:
            value = row[key]
        except (KeyError, IndexError, TypeError):
            return ""
        return "" if value is None else str(value)

    hay = " ".join(filter(None, (
        get("source_quote"), get("material"),
        get("graphene_form"), get("application"))))
    if not hay.strip():
        return "unknown"
    for name, pattern in RULES:
        if pattern.search(hay):
            return name
    return "unknown"
