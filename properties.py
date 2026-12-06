"""The properties graphene is actually famous for, and the bounds they live in.

The battery extractor answers "how much charge does this electrode hold".
A researcher asking about graphene will as often want the thermal conductivity,
the sheet resistance, the modulus or the surface area, and those numbers sit in
the same abstracts in the same form: a figure and a unit, in one sentence.

Each entry here is one property family. `patterns` are tried in order against a
normalised sentence; the first that matches wins. `scale` converts a matched
unit to the family's canonical unit, so 1 TPa and 1000 GPa become one number
that can be ranked. `low` and `high` are the range a real measurement falls in;
anything outside is kept but flagged, never dropped, because a flagged number a
reader can see beats a number quietly deleted.

The bounds are deliberately wide. They are there to catch a parse that went
wrong - a page number read as a modulus - not to rule on whether a result is
believable. That judgement belongs to the reader.
"""

from __future__ import annotations

# A figure as a paper writes it. Thousands are grouped with a comma, a space
# or nothing at all - "280,000", "68 000", "68000" - and a space-grouped figure
# cost ten real measurements before it was handled: "68 000" matched "000".
# A figure may be written with thousands separators or without them, and
# "\d{1,4}(?:[,\s]\d{3})*" only read the separated form: a mobility of
# "11900 cm2 V-1 s-1" matched the last four digits and stored 1900, and
# "250000" matched nothing at all and was lost in silence. The separated
# form is tried first so "11,900" is still read whole.
NUM = (r"((?:\d{1,3}(?:[,\s]\d{3})+|\d{1,7})(?:\.\d+)?"
       r"(?:\s*[x\u00d7]\s*10\s*-?\s*\d+)?)"
       # An uncertainty is not a value: "670 +- 5 L m-2 h-1 bar-1" stored 5,
       # because 5 is the number nearest the unit. Swallowing the "+- 5"
       # makes 670 the leftmost match, so the figure read is the one the
       # paper reported.
       r"(?:\s*(?:\u00b1|\+\s*/?\s*-)\s*\d+(?:[.,]\d+)?)?")


def _n(raw: str) -> float | None:
    """A matched figure as a number, including 1.5 x 10 4 scientific form."""
    import re
    raw = raw.strip()
    sci = re.match(r"^(.+?)\s*[x\u00d7]\s*10\s*(-?)\s*(\d+)$", raw)
    try:
        if sci:
            base = _n(sci.group(1))
            if base is None:
                return None
            exp = int(sci.group(3)) * (-1 if sci.group(2) else 1)
            return base * (10 ** exp)
        # A lone comma with two decimals is a decimal point ("1,5 V"); any
        # other comma, and every space, is a thousands separator.
        if raw.count(",") == 1 and len(raw.split(",")[-1]) != 3:
            raw = raw.replace(",", ".")
        return float(re.sub(r"[,\s]", "", raw))
    except ValueError:
        return None


# unit alternatives written once, because every family repeats the same noise:
# an optional per sign, optional spacing, optional -1 exponent.
PER = r"\s*(?:/|per|\s)\s*"
E1 = r"(?:\s*-\s*1)?"
E2 = r"(?:\s*-\s*2)?"

FAMILIES = [
    {
        "key": "thermal_conductivity",
        "label": "Thermal conductivity",
        "unit": "W/mK",
        "aliases": ["thermal conductivity", "heat conduction", "thermal transport"],
        "low": 0.005, "high": 6000,
        "patterns": [
            (NUM + r"\s*W" + PER + r"\(?\s*m\s*[.\-]?\s*K\s*\)?" + E1, 1.0),
            (NUM + r"\s*W\s*m" + E1 + r"\s*K" + E1, 1.0),
            (NUM + r"\s*W" + PER + r"mK", 1.0),
            (NUM + r"\s*W" + PER + r"\(?\s*c\s*m\s*[.\-]?\s*K\s*\)?" + E1, 100.0),
        ],
    },
    {
        # Electronic conduction through the material itself.
        "key": "electrical_conductivity",
        "shares_unit_with": "siemens",
        "label": "Electrical conductivity",
        "unit": "S/m",
        "aliases": ["electrical conductivity", "electric conductivity",
                    "electronic conductivity"],
        "low": 1e-8, "high": 1e9,
        "patterns": [
            (NUM + r"\s*S" + PER + r"c\s?m" + E1, 100.0),
            (NUM + r"\s*S" + PER + r"m" + E1 + r"(?![a-z])", 1.0),
            (NUM + r"\s*S\s*c\s?m" + E1, 100.0),
        ],
        "needs_alias": True,
    },
    {
        # Ion transport through an electrolyte or membrane. Same unit, a
        # different quantity entirely, and mixing the two made the first run
        # rank a polymer electrolyte against a graphene film.
        "key": "ionic_conductivity",
        "shares_unit_with": "siemens",
        "label": "Ionic conductivity",
        "unit": "S/m",
        "aliases": ["ionic conductivity", "ion conductivity",
                    "lithium-ion conductivity", "proton conductivity"],
        "low": 1e-10, "high": 1e4,
        "patterns": [
            (NUM + r"\s*S" + PER + r"c\s?m" + E1, 100.0),
            (NUM + r"\s*S" + PER + r"m" + E1 + r"(?![a-z])", 1.0),
            (NUM + r"\s*S\s*c\s?m" + E1, 100.0),
        ],
        "needs_alias": True,
    },
    {
        "key": "sheet_resistance",
        "label": "Sheet resistance",
        "unit": "ohm/sq",
        "aliases": ["sheet resistance", "surface resistance", "square resistance"],
        "low": 0.01, "high": 1e9,
        "patterns": [
            (NUM + r"\s*(?:Ω|ohm|ohms|Ohm)" + PER + r"(?:sq\.?(?:uare)?|□|sheet)", 1.0),
            (NUM + r"\s*(?:Ω|ohm|ohms|Ohm)\s*sq" + E1, 1.0),
            (NUM + r"\s*(?:Ω|ohm|ohms|Ohm)" + PER + r"□", 1.0),
        ],
    },
    {
        "key": "carrier_mobility",
        "label": "Carrier mobility",
        "unit": "cm2/Vs",
        "aliases": ["carrier mobility", "electron mobility", "hole mobility",
                    "field-effect mobility", "mobility of"],
        "low": 1e-4, "high": 1_000_000,
        "patterns": [
            (NUM + r"\s*cm\s*2" + PER + r"\(?\s*V\s*[.\-]?\s*s\s*\)?" + E1, 1.0),
            (NUM + r"\s*cm\s*2\s*V" + E1 + r"\s*s" + E1, 1.0),
        ],
    },
    {
        "key": "youngs_modulus",
        "shares_unit_with": "pascal",
        "label": "Young's modulus",
        "unit": "GPa",
        "aliases": ["young's modulus", "youngs modulus", "elastic modulus",
                    "tensile modulus", "stiffness"],
        "low": 1e-4, "high": 2000,
        "patterns": [
            (NUM + r"\s*TPa", 1000.0),
            (NUM + r"\s*GPa", 1.0),
            (NUM + r"\s*MPa", 0.001),
        ],
        "needs_alias": True,
    },
    {
        "key": "tensile_strength",
        "shares_unit_with": "pascal",
        "label": "Tensile strength",
        "unit": "MPa",
        "aliases": ["tensile strength", "fracture strength", "breaking strength",
                    "ultimate strength", "mechanical strength"],
        "low": 0.01, "high": 200_000,
        "patterns": [
            (NUM + r"\s*GPa", 1000.0),
            (NUM + r"\s*MPa", 1.0),
        ],
        "needs_alias": True,
    },
    {
        "key": "surface_area",
        "label": "Specific surface area",
        "unit": "m2/g",
        "aliases": ["surface area", "bet area", "specific area"],
        "low": 0.1, "high": 4000,
        "patterns": [
            # Lowercase, case-sensitively: m2/g is an area per gram, while
            # "Au 4 M 2 /G" is a chemical formula and 2 M is a molarity.
            # Compiled case-insensitively with the rest, "4 M 2 /G" came back
            # as four square metres per gram.
            (NUM + r"\s*(?-i:m)\s*2" + PER + r"(?-i:g)" + E1 + r"(?![a-z])", 1.0),
            (NUM + r"\s*(?-i:m)\s*2\s*(?-i:g)" + E1, 1.0),
        ],
    },
    {
        "key": "capacitance",
        "label": "Specific capacitance",
        "unit": "F/g",
        "aliases": ["specific capacitance", "capacitance", "supercapacitor"],
        "low": 0.1, "high": 5000,
        "patterns": [
            # (?-i:F) insists on the capital. These patterns are compiled
            # case-insensitively with the rest, and without this a
            # biosensor's "1 fg/mL" - one femtogram per millilitre - reads
            # as one farad per gram. Papers do write "292 Fg-1" with no
            # separator, so the separator cannot be what distinguishes them;
            # the case can, and SI spelling is what journals enforce.
            (NUM + r"\s*(?-i:F)" + PER + r"g" + E1 + r"(?![a-z])", 1.0),
            (NUM + r"\s*(?-i:F)\s*g" + E1, 1.0),
            (NUM + r"\s*(?-i:mF)" + PER + r"c?m\s*2", None),  # areal: other unit
        ],
    },
    {
        "key": "transmittance",
        "label": "Optical transmittance",
        "unit": "%",
        "aliases": ["transmittance", "transparency", "optical transmission"],
        "low": 0.1, "high": 100,
        "patterns": [(NUM + r"\s*%", 1.0)],
        "needs_alias": True,
    },
    {
        "key": "water_permeance",
        "label": "Water permeance",
        "unit": "L/m2/h/bar",
        "aliases": ["permeance", "water flux", "permeability", "water permeation"],
        "low": 0.001, "high": 1_000_000,
        "patterns": [
            (NUM + r"\s*L\s*m" + E2 + r"\s*h" + E1 + r"\s*bar" + E1, 1.0),
            # The same unit with its factors in the order the paper happened
            # to write them. "1112 L h-1 m-2 bar-1" is the permeance the first
            # pattern reads only as "L m-2 h-1 bar-1", and the hour and the
            # square metre are written either way round about equally often.
            (NUM + r"\s*L\s*h" + E1 + r"\s*m" + E2 + r"\s*bar" + E1, 1.0),
            (NUM + r"\s*L" + PER + r"\(?\s*m\s*2\s*h\s*bar\s*\)?", 1.0),
            (NUM + r"\s*LMH" + PER + r"bar", 1.0),
        ],
    },
    {
        "key": "emi_shielding",
        "label": "EMI shielding effectiveness",
        "unit": "dB",
        "aliases": ["shielding effectiveness", "emi shielding", "electromagnetic "
                    "interference", "shielding"],
        "low": 0.1, "high": 200,
        # "dB cm2 g-1" is specific shielding effectiveness: the same figure
        # divided by density and thickness, and a hundred times larger. It is
        # a different quantity, so the unit must end at dB.
        "patterns": [(NUM + r"\s*dB(?!\s*[.\u00b7/]?\s*(?:c?m|g|kg|per|/))", 1.0)],
        "needs_alias": True,
    },
    # ---------------------------------------------------------------- #
    # Semiconductors, photonics and sensing.                             #
    #                                                                    #
    # The twelve families above answer energy storage, composites and    #
    # membranes, which is where this library started. They answer almost #
    # nothing about a transistor, a photodetector or a gas sensor: a     #
    # reader asking about any of those got papers it could cite and no   #
    # figure it could quote.                                             #
    #                                                                    #
    # Seven things were considered and left out. Four never got as far   #
    # as a pattern, because each is a bare number with no unit to anchor #
    # it: a transistor's on/off ratio, an oxide's C/O ratio, a sensor's  #
    # sensitivity (which has no canonical unit at all - every paper      #
    # picks its own) and a production yield in percent. The number       #
    # nearest the phrase would be wrong often enough to matter, which is #
    # the one failure this file exists to avoid.                         #
    #                                                                    #
    # Three were written, measured against the corpus and then deleted,  #
    # which is the more useful record:                                   #
    #                                                                    #
    #   optical absorption - a percentage next to the word "absorption". #
    #     Half of what it found was water absorption, moisture uptake    #
    #     and, in one row, a filler loading: "the water absorption of    #
    #     the sample containing 0.5% GNPs" was stored as 0.5% absorbed   #
    #     light. A monolayer absorbs 2.3% of visible light, and that is  #
    #     a constant the drawings already state rather than a            #
    #     measurement worth a median.                                    #
    #                                                                    #
    #   single-crystal domain size - how large a crystal a growth run    #
    #     produced, which is what a production process is judged on. In  #
    #     8,000 abstracts it found ten rows and nine were somebody       #
    #     else's material: "crystallite size" and "grain size" are what  #
    #     every XRD paper calls the Scherrer width of its nanoparticles. #
    #     Narrowing the aliases to "domain size" left nothing. So the    #
    #     library holds no production figure at all, and says so,        #
    #     rather than holding ceria particle sizes labelled as graphene  #
    #     domains.                                                       #
    #                                                                    #
    #   contact resistance - one row in 8,000 abstracts. Papers report   #
    #     it in a table, not a summary.                                  #
    # ---------------------------------------------------------------- #
    {
        # Pristine graphene has no gap at all, which is the whole problem
        # with using it as a semiconductor. These are its derivatives:
        # oxides, quantum dots, ribbons, bilayers under a field.
        "key": "band_gap",
        "shares_unit_with": "electronvolt",
        "label": "Band gap",
        "unit": "eV",
        "aliases": ["band gap", "bandgap", "band-gap", "energy gap",
                    "optical gap", "transport gap", "gap opening"],
        "low": 0.0001, "high": 12,
        "patterns": [
            (NUM + r"\s*meV", 0.001),
            (NUM + r"\s*(?-i:eV)", 1.0),
        ],
        "needs_alias": True,
    },
    {
        # The other thing measured in electronvolts, and the reason the two
        # share a contested unit: "a work function of 4.5 eV opened a band
        # gap of 0.25 eV" must produce neither rather than one of them twice.
        "key": "work_function",
        "shares_unit_with": "electronvolt",
        "label": "Work function",
        "unit": "eV",
        "aliases": ["work function", "workfunction"],
        "low": 1.0, "high": 9.0,
        "patterns": [
            (NUM + r"\s*meV", 0.001),
            (NUM + r"\s*(?-i:eV)", 1.0),
        ],
        "needs_alias": True,
    },
    {
        "key": "photoresponsivity",
        "label": "Photoresponsivity",
        "unit": "A/W",
        "aliases": ["responsivity", "photoresponsivity", "photo-responsivity",
                    "photoresponse"],
        # Graphene detectors run from a few mA/W bare to 10^7 A/W in a
        # hybrid with quantum dots, which is most of the interest in them.
        "low": 1e-9, "high": 1e8,
        "patterns": [
            (NUM + r"\s*(?-i:mA)" + PER + r"(?-i:W)" + E1 + r"(?![a-z])", 0.001),
            (NUM + r"\s*(?:\u00b5|\u03bc|u)(?-i:A)" + PER + r"(?-i:W)" + E1, 1e-6),
            (NUM + r"\s*(?-i:A)" + PER + r"(?-i:W)" + E1 + r"(?![a-z])", 1.0),
            (NUM + r"\s*(?-i:A)\s*(?-i:W)" + E1, 1.0),
        ],
    },
    {
        "key": "detectivity",
        "label": "Specific detectivity",
        "unit": "Jones",
        "aliases": ["detectivity", "specific detectivity", "d*"],
        "low": 1e6, "high": 1e15,
        "patterns": [
            (NUM + r"\s*(?-i:J)ones", 1.0),
            (NUM + r"\s*cm\s*(?-i:Hz)\s*1?" + PER + r"?2?\s*(?-i:W)" + E1, 1.0),
        ],
        "needs_alias": True,
    },
    {
        # A sensor's or a detector's speed. Bare seconds are dangerous - a
        # sentence counts cycles, samples and minutes too - so the alias is
        # required and the match nearest it wins.
        "key": "response_time",
        "label": "Response time",
        "unit": "s",
        "aliases": ["response time", "recovery time", "rise time",
                    "fall time", "response/recovery"],
        "low": 1e-13, "high": 100_000,
        "patterns": [
            (NUM + r"\s*(?-i:ms)(?![a-z])", 0.001),
            (NUM + r"\s*(?:\u00b5|\u03bc|u)s(?![a-z])", 1e-6),
            (NUM + r"\s*(?-i:ns)(?![a-z])", 1e-9),
            (NUM + r"\s*(?-i:ps)(?![a-z])", 1e-12),
            (NUM + r"\s*s(?:ec(?:onds?)?)?(?![a-z])", 1.0),
            (NUM + r"\s*min(?:utes?)?(?![a-z])", 60.0),
        ],
        "needs_alias": True,
    },
    {
        # Gas sensing. Parts per million is unambiguous, which is why this
        # is split from the solution-phase limit below rather than forcing
        # a conversion that depends on the analyte.
        "key": "detection_limit_gas",
        "label": "Gas-phase detection limit",
        "unit": "ppm",
        "aliases": ["limit of detection", "detection limit", "lod",
                    "lowest detectable", "detect as low as"],
        "low": 1e-7, "high": 1_000_000,
        "patterns": [
            (NUM + r"\s*ppb(?![a-z])", 0.001),
            (NUM + r"\s*ppt(?![a-z])", 1e-6),
            (NUM + r"\s*ppm(?![a-z])", 1.0),
        ],
        "asked_by": ["detection limit", "limit of detection", "lod", "ppb", "ppm",
                     "gas sensing", "gas sensor", "detect gas",
                     "sense gas", "gas detection",
                     # The words this family's own label uses. A family that
                     # cannot be reached by its own name is not reachable at
                     # all: the interface offers the label as a suggestion and
                     # the agent is handed the label as the thing it answers.
                     # This one landed right, but only because a tie on
                     # "detection limit" goes to the family listed first.
                     "gas-phase", "gas phase"],
        "needs_alias": True,
    },
    {
        # Electrochemical and biosensing, where the limit is a concentration.
        # Bare "M" is left out on purpose: it is as often an electrolyte
        # molarity in the same sentence.
        "key": "detection_limit_solution",
        "label": "Solution-phase detection limit",
        "unit": "uM",
        "aliases": ["limit of detection", "detection limit", "lod",
                    "lowest detectable", "detect as low as"],
        "low": 1e-9, "high": 1e6,
        "patterns": [
            (NUM + r"\s*(?-i:pM)(?![a-z])", 1e-6),
            (NUM + r"\s*(?-i:nM)(?![a-z])", 0.001),
            (NUM + r"\s*(?:\u00b5|\u03bc|u)(?-i:M)(?![a-z])", 1.0),
            (NUM + r"\s*(?-i:mM)(?![a-z])", 1000.0),
            # A large part of the sensing literature writes a molarity as an
            # amount of substance per litre, and 103 abstracts said it that
            # way and were passed over: "a detection limit of 0.006 umol L-1"
            # is the same figure as "0.006 uM". The capital-M forms stay
            # first, so a sentence carrying both is read as it was before.
            # These are safe to spell case-insensitively, which the bare M
            # forms are not, because "mol" cannot be mistaken for a metre.
            (NUM + r"\s*pmol" + PER + r"L" + E1, 1e-6),
            (NUM + r"\s*nmol" + PER + r"L" + E1, 0.001),
            (NUM + r"\s*(?:\u00b5|\u03bc|u)mol" + PER + r"L" + E1, 1.0),
            (NUM + r"\s*mmol" + PER + r"L" + E1, 1000.0),
        ],
        "asked_by": ["detection limit", "limit of detection", "lod", "nanomolar",
                     "micromolar", "picomolar", "in solution",
                     "electrochemical sensing", "biosensor",
                     "aptasensor", "detect dopamine", "detect glucose",
                     # Its label was the one question it could not answer.
                     # "What is the solution-phase detection limit of
                     # graphene?" was answered with the gas-phase figure,
                     # because the only word the two families share is
                     # "detection limit" and a tie goes to the first listed -
                     # so the phase, which is the whole difference between
                     # them, counted for nothing.
                     "solution-phase", "solution phase"],
        "needs_alias": True,
    },
]

BY_KEY = {f["key"]: f for f in FAMILIES}


def catalogue() -> list[dict]:
    """What the library can answer about, for the interface and the agent."""
    return [{"key": f["key"], "label": f["label"], "unit": f["unit"],
             "aliases": f["aliases"],
             # What a question may use to pick this family, which is not the
             # same list as what a sentence must contain to be read. The
             # interface routes on this too, by the same rule as the server.
             "asked_by": list(f.get("asked_by") or f["aliases"]),
             "range": [f["low"], f["high"]]}
            for f in FAMILIES]
