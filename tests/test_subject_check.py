"""The check that asks which material a sentence is actually about.

A library built by searching for graphene fills up with papers comparing it
against the other two-dimensional materials, and the extractor files those
comparisons under whatever the paper is about. Eleven per cent of the rows
that answered questions were reporting MXene, MoS2, WS2, WSe2, CNT or hBN
numbers.

The check is a vocabulary test, and the two ways a vocabulary test fails are
both silent, which is why they are written down here rather than remembered.

It can be too generous about what counts as graphene, and then it never fires
and nothing says so. Two patterns did exactly that and both were found by
running them: case-insensitively, \\bG\\b matches the g of "F/g", "A g-1" and
"m2/g" - most sentences in this library - and GP matches the GPa of every
modulus and strength in it.

It can be too strict, and then it takes real graphene rows out of the
answers. Papers glue these abbreviations to the rest of a material's name,
so Cu-GOH, G-gPDA-CNT and RGOp are all graphene and all were being flagged
until the right-hand word boundary came off.

Sparing a row that should have been caught costs a check. Catching a row that
should have been spared costs a measurement, so the vocabulary leans toward
sparing on purpose, and these cases hold it there.
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import plausibility


def fires(sentence):
    return bool(plausibility.check_subject({"source_quote": sentence}))


class TestSubjectCheck(unittest.TestCase):

    # --- the rows it exists to catch, read out of the library ------------
    NOT_GRAPHENE = [
        "Ti3C2Tx MXene results in an exceptionally high ultimate tensile"
        " strength (167 +/- 8 MPa)",
        "The suspended 1L WSe 2 possesses a thermal conductivity of 49 W/(m K).",
        "The MoS2@CC electrode exhibits a high specific capacitance of 947 F g-1",
        "The surface square resistance of the SWCNT/PET film decreased to 140",
        "The composites with 29% wt. of exfoliated hBN showed a thermal"
        " conductivity of 0.721 W m-1 K-1",
        "the Py-Ti 3 C 2 in 1 M H 2 SO 4 is 4-5 times higher (~110 F g-1)",
        "The papers demonstrated a maximum elastic modulus of 6.1 GPa with"
        " 10 wt% CNT loading.",
        "MXene film modulus of 302 GPa",
    ]

    # --- graphene rows, including the ones written in ways a word
    #     boundary throws away --------------------------------------------
    GRAPHENE = [
        "composites with oriented hBN and Gr through a thin rectangular die",
        "At an optimized filler loading (22.5 wt % Cu-GOH and 2.5 wt % MXene)",
        "The G-gPDA-CNT film showed an in-plane thermal conductivity of 1597",
        "a 15-um-thick CFO-CNTs/RGOp film exhibits an EMI SE of 38.7 dB",
        "the rGO/MXene film showed 40 dB",
        "Single-crystal graphene membranes had a Young's modulus of 0.95 TPa",
        "the GO paper had a capacitance of 300 F g-1",
    ]

    # --- sentences with no rival material in them at all ------------------
    NO_RIVAL = [
        "The as-prepared composite exhibited a specific capacitance of 290 F g-1",
        "the device shows better capacitance (40 F g-1) with high energy",
        "",
    ]

    def test_it_catches_the_other_two_dimensional_materials(self):
        for s in self.NOT_GRAPHENE:
            with self.subTest(s=s[:48]):
                self.assertTrue(fires(s), "should have been flagged")

    def test_it_spares_graphene_however_the_paper_spells_it(self):
        for s in self.GRAPHENE:
            with self.subTest(s=s[:48]):
                self.assertFalse(fires(s), "a graphene row was flagged")

    def test_it_stays_quiet_when_no_rival_is_named(self):
        for s in self.NO_RIVAL:
            with self.subTest(s=s[:48]):
                self.assertFalse(fires(s))

    def test_a_per_gram_unit_is_not_graphene(self):
        """\\bG\\b, case-insensitive, matches the g in F/g - and then the
        check believes every sentence here is about graphene and does
        nothing, without ever saying so."""
        for unit in ("947 F/g", "1 A g-1", "259 m2/g", "100 mAh g-1"):
            with self.subTest(unit=unit):
                self.assertFalse(
                    plausibility.GRAPHENE_ABBR.search(unit),
                    f"{unit!r} is a unit, not graphene")

    def test_gigapascals_are_not_graphene(self):
        """GP matches the GPa of every modulus and strength in the library."""
        for unit in ("6.1 GPa", "302 GPa", "0.95 TPa"):
            with self.subTest(unit=unit):
                self.assertFalse(plausibility.GRAPHENE_ABBR.search(unit),
                                 f"{unit!r} is a unit, not graphene")

    def test_the_check_only_adds_flags(self):
        """It names its reason, and the reason says which material it saw."""
        flags = plausibility.check_subject(
            {"source_quote": "Ti3C2Tx MXene reached 167 MPa"})
        self.assertEqual(len(flags), 1)
        self.assertTrue(flags[0].startswith("subject_is_not_graphene"))
        # Whichever name comes first in the sentence, so a reader can see
        # why without opening the paper.
        self.assertIn("Ti3C2", flags[0])

    def test_it_is_part_of_the_standard_assessment(self):
        """A row extracted tomorrow is checked without anybody remembering to."""
        rows = plausibility.assess([{
            "source_quote": "The MoS2@CC electrode exhibits 947 F g-1",
            "specific_capacity_mah_g": 400, "material_system": "MoS2",
        }])
        self.assertEqual(rows[0]["confidence"], "flagged")
        self.assertTrue(any("subject_is_not_graphene" in f
                            for f in rows[0]["flags"]))


if __name__ == "__main__":
    unittest.main()
