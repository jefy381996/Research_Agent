"""The non-battery numbers, and the ways they go wrong.

Every case here is a sentence the extractor read incorrectly at some point, or
one that proves a bound. Textbook values are included on purpose: if graphene's
thermal conductivity stops coming out near 5,000 W/mK, something upstream broke.
"""
import unittest

import extract_properties as X
import properties as P


def one(sentence, title="graphene paper", abstract=""):
    rows = X.rows_for_sentence(sentence, title, abstract or sentence)
    return {r["property_key"]: r for r in rows}


class TestNumbers(unittest.TestCase):
    def test_space_grouped_thousands_are_one_number(self):
        """"68 000" matched "000" and stored a mobility of zero."""
        self.assertEqual(P._n("68 000"), 68000.0)
        self.assertEqual(P._n("280,000"), 280000.0)

    def test_scientific_notation(self):
        self.assertAlmostEqual(P._n("1.5 x 10 4"), 15000.0)
        self.assertAlmostEqual(P._n("5 × 10 -4"), 0.0005)

    def test_a_lone_comma_with_two_decimals_is_a_decimal_point(self):
        self.assertEqual(P._n("1,5"), 1.5)
        self.assertEqual(P._n("2,630"), 2630.0)


class TestKnownValues(unittest.TestCase):
    def test_graphene_thermal_conductivity(self):
        r = one("Thermal conductivity of single-layer graphene was up to "
                "5200 W/mK at room temperature.")
        self.assertIn("thermal_conductivity", r)
        self.assertEqual(r["thermal_conductivity"]["value"], 5200.0)
        self.assertEqual(r["thermal_conductivity"]["unit"], "W/mK")

    def test_a_modulus_in_tpa_becomes_gpa(self):
        r = one("Nanoindentation gives an in-plane Young's modulus of 1.0 TPa.")
        self.assertEqual(r["youngs_modulus"]["value"], 1000.0)

    def test_conductivity_in_s_per_cm_becomes_s_per_m(self):
        r = one("The film shows an electrical conductivity of 1.5 S cm-1.")
        self.assertEqual(r["electrical_conductivity"]["value"], 150.0)


class TestAmbiguity(unittest.TestCase):
    def test_modulus_and_strength_in_one_sentence_yield_neither(self):
        """Both are in GPa; nothing says which figure belongs to which."""
        r = one("The film shows a Young's modulus of 1.0 TPa and a tensile "
                "strength of 130 GPa.")
        self.assertNotIn("youngs_modulus", r)
        self.assertNotIn("tensile_strength", r)

    def test_a_strength_and_a_conductivity_do_not_block_each_other(self):
        """Different units, so each figure has exactly one home."""
        r = one("The graphene framework exhibits remarkable tensile strength "
                "(34.8 MPa) and high electrical conductivity (1.6 x 10 4 S m-1).")
        self.assertEqual(r["tensile_strength"]["value"], 34.8)
        self.assertEqual(r["electrical_conductivity"]["value"], 16000.0)

    def test_ionic_conductivity_is_not_electrical_conductivity(self):
        r = one("The ionic conductivity of the hybrid electrolyte reaches "
                "1.54 x 10 -5 S cm-1 at 24 C.")
        self.assertIn("ionic_conductivity", r)
        self.assertNotIn("electrical_conductivity", r)

    def test_a_bare_percentage_is_not_a_transmittance(self):
        r = one("The electrode retained 92% of its capacity after 500 cycles.")
        self.assertNotIn("transmittance", r)

    def test_an_absorbance_percentage_is_not_a_transmittance(self):
        r = one("Peak absorbance is tuned from 24.3% to near 100% while the "
                "transmittance window stays open.")
        self.assertNotIn("transmittance", r)

    def test_specific_shielding_in_db_cm2_g_is_a_different_quantity(self):
        r = one("The film shows an absolute shielding effectiveness of "
                "20906 dB cm2 g-1.")
        self.assertNotIn("emi_shielding", r)

    def test_plain_shielding_in_db_is_kept(self):
        r = one("The composite reaches a shielding effectiveness of 62 dB in "
                "the X-band.")
        self.assertEqual(r["emi_shielding"]["value"], 62.0)


class TestFlags(unittest.TestCase):
    def test_above_the_single_sheet_area_is_flagged_not_dropped(self):
        r = one("A specific surface area of 3200 m2 g-1 was measured by BET.")
        self.assertEqual(r["surface_area"]["confidence"], "flagged")
        self.assertIn("2630", r["surface_area"]["flags"])

    def test_a_modelled_figure_is_flagged(self):
        r = one("Molecular dynamics predicts a thermal conductivity of "
                "3200 W/mK for the sheet.")
        self.assertEqual(r["thermal_conductivity"]["confidence"], "flagged")
        self.assertIn("modelled_not_measured", r["thermal_conductivity"]["flags"])

    def test_a_modelling_word_far_from_the_figure_does_not_flag_it(self):
        r = one("Theoretical calculations confirmed the hybrid's affinity for "
                "sodium ions, and the electrodes were then measured in a "
                "three-electrode cell where the specific capacitance reached "
                "338.1 F g-1 at 1 A g-1 with good rate capability throughout.")
        self.assertEqual(r["capacitance"]["confidence"], "verified")


class TestContract(unittest.TestCase):
    def test_every_figure_is_readable_in_its_own_sentence(self):
        s = ("The membranes achieve a water permeance of 2647 L m-2 h-1 bar-1 "
             "while maintaining 99.9% rejection.")
        row = X.rows_for_sentence(s, "t", s)[0]
        row["openalex_id"] = "W1"
        self.assertTrue(X.verify_text(row))
        self.assertIn(row["value_as_reported"].split()[0], row["source_quote"])

    def test_the_same_row_hashes_the_same_twice(self):
        s = "The sheet resistance was 55 ohm/sq."
        a = X.rows_for_sentence(s, "t", s)[0]
        b = X.rows_for_sentence(s, "t", s)[0]
        a["openalex_id"] = b["openalex_id"] = "W1"
        self.assertEqual(X.row_hash(a), X.row_hash(b))

    def test_a_different_value_hashes_differently(self):
        s1 = "The sheet resistance was 55 ohm/sq."
        s2 = "The sheet resistance was 120 ohm/sq."
        a = X.rows_for_sentence(s1, "t", s1)[0]
        b = X.rows_for_sentence(s2, "t", s2)[0]
        a["openalex_id"] = b["openalex_id"] = "W1"
        self.assertNotEqual(X.row_hash(a), X.row_hash(b))

    def test_a_sentence_with_no_property_yields_nothing(self):
        self.assertEqual(
            X.rows_for_sentence("Graphene was prepared by chemical vapour "
                                "deposition on copper foil.", "t", ""), [])

    # --- a femtogram is not a farad ------------------------------------
    #
    # 58 rows in the library were biosensor detection limits filed as
    # specific capacitance: "1.0 fg/mL" read as one farad per gram. The
    # patterns are compiled case-insensitively, and f is the lowercase of F.
    # The separator cannot be the discriminator, because papers really do
    # write "292 Fg-1" with nothing between the F and the g - so these tests
    # run in both directions, and the four that must survive matter as much
    # as the three that must not.

    def test_a_femtogram_per_millilitre_is_not_a_capacitance(self):
        for text in (
            "The dashed lines indicate the response to TNF-alpha (1 fg/ml).",
            "The limit of detection of the immunosensor is 1.0 fg/mL.",
            "Characterised across a concentration range from 1 to 1000 fg/ml.",
            "A detection limit of 21 fg mL -1 over a linear range was found.",
        ):
            rows = [r for r in X.rows_for_sentence(text, "t", text)
                    if r["property_key"] == "capacitance"]
            self.assertEqual(rows, [], text)

    def test_farads_per_gram_still_read_with_no_separator(self):
        for text, want in (
            ("The electrode gave a specific capacitance of 292 Fg-1.", 292.0),
            ("A specific capacitance of 2119.28 Fg -1 was reached.", 2119.28),
            ("The film showed a specific capacitance of 481 F/g in KOH.", 481.0),
            ("Specific capacitance of 467.3 F g-1 at 1 A g-1.", 467.3),
        ):
            rows = [r for r in X.rows_for_sentence(text, "t", text)
                    if r["property_key"] == "capacitance"]
            self.assertEqual(len(rows), 1, text)
            self.assertAlmostEqual(rows[0]["value"], want, places=2)

    def test_a_chemical_formula_is_not_a_surface_area(self):
        # m2/g is lowercase. "Au 4 M 2 /G" is a formula and "2 M" is a
        # molarity; read case-insensitively, the formula came back as four
        # square metres per gram.
        text = ("ENRR was performed with the working electrode (either"
                " Au 4 M 2 (SR) 8 or Au 4 M 2 /G (M = Pt, Pd)).")
        rows = [r for r in X.rows_for_sentence(text, "t", text)
                if r["property_key"] == "surface_area"]
        self.assertEqual(rows, [])

    def test_square_metres_per_gram_still_read_in_every_spelling(self):
        for text, want in (
            ("A high specific surface area of 2630 m 2 g -1 was measured.", 2630.0),
            ("The surface area reached 367.2 m 2 /g after activation.", 367.2),
            ("A BET area of 1520 m2/g was obtained for the aerogel.", 1520.0),
        ):
            rows = [r for r in X.rows_for_sentence(text, "t", text)
                    if r["property_key"] == "surface_area"]
            self.assertEqual(len(rows), 1, text)
            self.assertAlmostEqual(rows[0]["value"], want, places=2)

    # --- a figure may be written without separators ---------------------

    def test_a_five_digit_figure_keeps_its_leading_digit(self):
        # "\d{1,4}(?:[,\s]\d{3})*" read only the separated form, so a mobility
        # of 11900 matched the last four digits and stored 1900.
        for text, want in (
            ("The Hall sensors show mobilities up to 11900 cm2 V-1 s-1.", 11900.0),
            ("The film reached a thermal conductivity of 12500 W m-1 K-1.", 12500.0),
            ("An electrical conductivity of 10524 S m-1 was measured.", 10524.0),
        ):
            rows = X.rows_for_sentence(text, "t", text)
            self.assertEqual(len(rows), 1, text)
            self.assertAlmostEqual(rows[0]["value"], want, places=1)

    def test_a_six_digit_figure_is_not_lost_in_silence(self):
        text = "A carrier mobility of 250000 cm2 V-1 s-1 was measured."
        rows = [r for r in X.rows_for_sentence(text, "t", text)
                if r["property_key"] == "carrier_mobility"]
        self.assertEqual(len(rows), 1)
        self.assertAlmostEqual(rows[0]["value"], 250000.0, places=1)

    def test_separated_thousands_are_still_read_whole(self):
        for text in ("The mobility reached 11,900 cm2 V-1 s-1 for the device.",
                     "The mobility reached 11 900 cm2 V-1 s-1 for the device."):
            rows = [r for r in X.rows_for_sentence(text, "t", text)
                    if r["property_key"] == "carrier_mobility"]
            self.assertEqual(len(rows), 1, text)
            self.assertAlmostEqual(rows[0]["value"], 11900.0, places=1)

    def test_a_list_of_figures_takes_the_one_at_the_unit(self):
        text = "Surface areas of 285, 261, and 228 m 2 /g were measured."
        rows = [r for r in X.rows_for_sentence(text, "t", text)
                if r["property_key"] == "surface_area"]
        self.assertEqual(len(rows), 1)
        self.assertAlmostEqual(rows[0]["value"], 228.0, places=1)

    # --- what the second audit found ------------------------------------
    #
    # The guards below were written for the rows read from paper bodies and
    # used only there. The audit found all four classes in the rows read from
    # abstracts, where none of them had ever been applied.

    def test_a_change_is_not_a_value(self):
        # "an increase of 0.06 S/cm" is how far the number moved.
        text = ("Remarkably, the conductivity of the MXene-coated fibre"
                " exhibits a notable increase of 0.06 S/cm after coating.")
        self.assertEqual(X.rows_for_sentence(text, "t", text), [])

    def test_a_bound_in_the_background_is_not_a_measurement(self):
        # Stored as 900 S/m: eleven orders of magnitude out, from a sentence
        # explaining why LiFePO4 needs help.
        text = ("To increase the ionic and the electronic conductivity"
                " (<10 -9 S/cm) of olivine LiFePO 4 , studies were done.")
        rows = [r for r in X.rows_for_sentence(text, "t", text)
                if r["property_key"] == "electrical_conductivity"]
        self.assertEqual(rows, [])

    def test_a_control_sample_is_not_the_composite(self):
        text = ("All samples show an improvement compared to pure rGO and"
                " MoS 2 , which were 82.5 Ohm/sq and 48.9 Ohm/sq.")
        self.assertEqual(X.rows_for_sentence(text, "t", text), [])

    def test_the_near_end_of_a_from_to_pair_is_not_the_result(self):
        text = ("The specific surface area increased from 115.2 m 2 /g for"
                " the untreated sample after activation.")
        self.assertEqual(X.rows_for_sentence(text, "t", text), [])

    def test_the_far_end_of_a_from_to_pair_still_is(self):
        text = ("The surface area of the micropores increased from 115.2 to"
                " 367.2 m 2 /g after the second activation.")
        rows = [r for r in X.rows_for_sentence(text, "t", text)
                if r["property_key"] == "surface_area"]
        self.assertEqual(len(rows), 1)
        self.assertAlmostEqual(rows[0]["value"], 367.2, places=1)

    def test_ordinary_measurements_are_untouched(self):
        for text, key in (
            ("The electrodes showed a maximum transmittance of 90%.", "transmittance"),
            ("M-TiO 2 @rGO presented a surface area of 174 m 2 g -1 .", "surface_area"),
            ("The film exhibits a thermal conductivity of 4.7 W/mK.", "thermal_conductivity"),
            ("The electrodes showed a sheet resistance down to 35 Ohm/sq.", "sheet_resistance"),
            ("An electrical conductivity of 1800 S/cm was measured.", "electrical_conductivity"),
        ):
            rows = [r for r in X.rows_for_sentence(text, "t", text)
                    if r["property_key"] == key]
            self.assertEqual(len(rows), 1, text)

    # --- a pair cannot be read by proximity -----------------------------
    #
    # "the modulus and ultimate strength are as high as 17 GPa and 250 MPa"
    # lists two things and two figures, and they pair by order. The reader
    # takes the figure nearest the property it is looking for, which always
    # pairs with the first item, so it read the modulus as the strength. The
    # same shape put graphene oxide's 59 MPa on reduced graphene oxide.

    def test_the_second_of_a_pair_goes_with_the_second_item(self):
        text = ("The absolute values for modulus and ultimate strength are as"
                " high as 17 GPa and 250 MPa at a GO content of 0.07 vol%.")
        rows = [r for r in X.rows_for_sentence(text, "t", text)
                if r["property_key"] == "tensile_strength"]
        self.assertEqual(len(rows), 1)
        # 250 MPa is the ultimate strength; 17 GPa is the modulus.
        self.assertAlmostEqual(rows[0]["value"], 250.0, places=1)

    def test_an_ambiguous_pair_is_refused_rather_than_guessed(self):
        # Two materials, two figures, and nothing in the sentence says which
        # is which without parsing the list. A row lost cannot be wrong.
        text = ("The maximum tensile strength of 1% GO and rGO-reinforced PVA"
                " nanocomposites was found to be ~59 MPa and ~68 MPa.")
        rows = [r for r in X.rows_for_sentence(text, "t", text)
                if r["property_key"] == "tensile_strength"]
        self.assertEqual(rows, [])

    def test_a_comparison_list_is_not_a_pair(self):
        # The paper's own figure, with others quoted after it for contrast.
        text = ("The 5.6%Co-NGA achieves a specific capacitance of 2092 F/g,"
                " surpassing that of NGA (390 F/g) and GA (239 F/g).")
        rows = [r for r in X.rows_for_sentence(text, "t", text)
                if r["property_key"] == "capacitance"]
        self.assertEqual(len(rows), 1)
        self.assertAlmostEqual(rows[0]["value"], 2092.0, places=1)

    def test_a_from_to_still_reads_from_the_far_end(self):
        text = ("The rGO effect on the electrical conductivity is measured,"
                " and DC conductivity increases from 1.28 x 10 -9 to"
                " 82.4 x 10 -9 S/cm with more GO.")
        rows = [r for r in X.rows_for_sentence(text, "t", text)
                if r["property_key"] == "electrical_conductivity"]
        self.assertEqual(len(rows), 1)
        self.assertAlmostEqual(rows[0]["value"], 8.24e-06, places=12)

    # --- an uncertainty is not a value ----------------------------------

    def test_an_error_bar_is_not_the_measurement(self):
        # "670 +- 5 L m-2 h-1 bar-1" stored 5: the number nearest the unit.
        text = ("PGO membranes show higher water permeance (~670 +- 5 L m -2"
                " h -1 bar -1 ) than pristine GO-based membranes.")
        rows = [r for r in X.rows_for_sentence(text, "t", text)
                if r["property_key"] == "water_permeance"]
        self.assertEqual(len(rows), 1)
        self.assertAlmostEqual(rows[0]["value"], 670.0, places=1)

    def test_an_error_bar_written_with_the_sign_is_not_the_measurement(self):
        text = ("An electrical conductivity of 1800 \u00b1 40 S/cm was"
                " measured for the film.")
        rows = [r for r in X.rows_for_sentence(text, "t", text)
                if r["property_key"] == "electrical_conductivity"]
        self.assertEqual(len(rows), 1)
        self.assertAlmostEqual(rows[0]["value"], 180000.0, places=1)

    def test_a_figure_with_no_uncertainty_is_unaffected(self):
        text = "The BET surface area was 224.10 m 2 g -1 for the composite."
        rows = [r for r in X.rows_for_sentence(text, "t", text)
                if r["property_key"] == "surface_area"]
        self.assertAlmostEqual(rows[0]["value"], 224.10, places=2)

    # --- a tiny measurement is not a zero -------------------------------

    def test_a_value_below_a_millionth_survives_storage(self):
        text = "The electronic conductivity is 4.85x10 -11 S cm -1 here."
        rows = [r for r in X.rows_for_sentence(text, "t", text)
                if r["property_key"] == "electrical_conductivity"]
        self.assertEqual(len(rows), 1)
        # 4.85e-11 S/cm is 4.85e-9 S/m. round(x, 6) made that 0.0.
        self.assertGreater(rows[0]["value"], 0.0)
        self.assertAlmostEqual(rows[0]["value"], 4.85e-9, places=12)

    def test_no_row_carries_a_value_of_zero_or_less(self):
        for text in ("The conductivity is 4.85x10 -11 S cm -1.",
                     "A sheet resistance of 55 ohm/sq was measured.",
                     "The thermal conductivity reached 2000 W/mK."):
            for row in X.rows_for_sentence(text, "t", text):
                self.assertGreater(row["value"], 0.0, f"{row['property_key']}"
                                                      f" from {text!r}")

    def test_every_family_has_a_unit_and_a_sane_range(self):
        for fam in P.FAMILIES:
            self.assertTrue(fam["unit"], fam["key"])
            self.assertLess(fam["low"], fam["high"], fam["key"])
            self.assertTrue(fam["aliases"], fam["key"])


class TestTheFarEndOfARange(unittest.TestCase):
    """A number closing a range somebody stated is not a result.

    Every sentence here was read wrongly before the guard existed. Two of them
    were out by four and nine orders of magnitude, because papers write the
    minus sign of an exponent as an en dash: "10\u20133 S cm\u20131" is a thousandth
    of a siemens per centimetre, and it was stored as three.
    """

    def test_a_dash_range_does_not_yield_its_top(self):
        """1.4 is the top of the linear domain; 0.051 is the detection limit.
        The guard removes the first, and the match nearest the words finds
        the second."""
        got = one("The linear domain was 0.5\u20131.4 \u03bcM and the limit of "
                  "detection of 0.051 \u03bcM dopamine.")
        self.assertIn("detection_limit_solution", got)
        self.assertAlmostEqual(got["detection_limit_solution"]["value"], 0.051)

    def test_refusing_the_right_figure_does_not_produce_a_wrong_one(self):
        """A family is tried under each of its unit patterns in turn. When a
        guard refused the figure nearest the property's name, the next
        pattern went looking for another one - so this sentence stored 2,400
        seconds as a response time, marked verified, and it was the library's
        reported maximum. The sentence says the response time is under 20
        milliseconds; 2,400 seconds is how long the device went on cycling.
        """
        got = one("Additionally, it demonstrates a fast response time "
                  "(<20 ms) and robust continuous cycling stability over "
                  "2400 s.")
        self.assertNotIn("response_time", got)

    def test_but_the_other_half_of_a_pair_is_still_found(self):
        """The narrower refusal. Here the nearest figure is refused because
        it belongs to the other property the sentence names, and the figure
        that was asked for is in the next unit along."""
        got = one("The absolute values for modulus and ultimate strength are "
                  "as high as 17 GPa and 250 MPa at a GO content of 0.07 vol%.")
        self.assertIn("tensile_strength", got)
        self.assertAlmostEqual(got["tensile_strength"]["value"], 250.0, places=1)

    def test_a_written_exponent_is_not_a_range(self):
        """Half the units in this library carry an exponent written out as
        "-1", and a figure sitting next to one looks exactly like a figure
        sitting next to a range. The symmetric guard - refusing the *near*
        end of a range - was measured before it was written and would have
        deleted 105 correct sheet resistances, among them "2.2 ohm/sq, which
        is among the lowest values ever achieved", to fix eight detection
        limits: "2.2 \u03a9 sq -1" is a figure followed by a dash and a digit. It
        was not written. These are the shapes that have to survive the two
        guards that were.
        """
        from extract_evidence import closes_a_range, split_exponent
        shapes = [
            ("a sheet resistance of 147 \u00b1 5 \u03a9 sq -1 , a thickness of 43 \u00b5m",
             "147 \u00b1 5 \u03a9 sq"),
            # This case is narrowed deliberately. The sentence it came from
            # read "R s lay between 13.98 and 2.08 ohm sq -1", which carries
            # the exponent this test is about and, incidentally, a span
            # written with "and" - and a span's far end is refused now, by
            # measurement: twenty-five rows in the library were the top of
            # one and all twenty-five were wrong. What the case is here to
            # pin is that "ohm sq -1" beside a figure is not a range, so the
            # exponent is kept and the span is not.
            ("EC ranging from 12.5 to 2.65 S cm -1 , and R s was "
             "2.08 \u03a9 sq -1", "2.08 \u03a9 sq"),
            ("thermal conductivity of 0.681 W m -1 K -1 at 300 K",
             "0.681 W m -1 K -1"),
            ("surface area of 1143 m 2 g -1 and a pore volume",
             "1143 m 2 g -1"),
            ("capacitance of 264 F g -1 at 0.4 A g -1", "264 F g"),
            ("a mobility of 58,000 cm 2 V -1 s -1 , and the carrier "
             "concentration", "58,000 cm 2 V -1 s -1"),
            ("responsivity of 1.82 A W -1 which are the best results",
             "1.82 A W -1"),
            ("detectivity of 1.4 \u00d7 10 10 cm Hz1/2 W -1 at 1550 nm",
             "1.4 \u00d7 10 10 cm Hz1/2 W -1"),
        ]
        for sentence, figure in shapes:
            self.assertFalse(closes_a_range(sentence, figure), figure)
            self.assertFalse(split_exponent(sentence, figure), figure)

    def test_a_span_written_with_and_does_not_yield_its_top(self):
        """A span is as often written "between X and Y" as "X to Y", and the
        figure the pattern reaches is the top of it. Twenty-five rows in the
        library were one of these and every one was read by hand: all were
        wrong. Among them "the linear concentration range was between 1.0 and
        800.0 uM and limit of detection was calculated to be 0.3 uM", which
        stood as the largest detection limit this library held."""
        for sentence, key in (
            ("This electrode worked linearly within the concentration range "
             "between 5 and 25 \u03bcM with an LOD value of 2.25 \u03bcM.",
             "detection_limit_solution"),
            ("The linear concentration range was between 1.0 and 800.0 \u03bcM "
             "and limit of detection was calculated to be 0.3 \u03bcM.",
             "detection_limit_solution"),
            ("The splitting tensile strength of the RS-UHPC ranged between "
             "13.37 and 17.32 MPa.", "tensile_strength"),
            ("The obtained material exhibits an exceptionally low sheet "
             "resistance between 7.5 and 10 ohm sq-1.", "sheet_resistance"),
            ("The bandgap of lead sulfide quantum dots was size-tuned "
             "between 0.86 and 1.39 eV.", "band_gap"),
            ("The very different thermal conductivity of the GNPs (ranging "
             "between 400 and 5000 W/(m\u00b7K)) and the graphite.",
             "thermal_conductivity"),
        ):
            self.assertNotIn(key, one(sentence), sentence)

    def test_an_ordinary_pair_is_left_to_the_pair_guard(self):
        """"between" or "from" has to open the span, so a listed pair is
        untouched by it: "detection limits of 2.0 and 2.5 nmol/L" is two
        figures, not a range, and is refused for its own reason."""
        from extract_evidence import closes_a_range
        for sentence, figure in (
            ("low detection limits of 2.0 and 2.5 nmol/L, respectively",
             "2.5 nmol/L"),
            ("the modulus and ultimate strength are as high as 17 GPa and "
             "250 MPa", "250 MPa"),
            ("surface area of 1143 m 2 g -1 and a pore volume",
             "1143 m 2 g -1"),
        ):
            self.assertFalse(closes_a_range(sentence, figure), figure)

    def test_a_span_is_not_a_change(self):
        """Both are written "X to Y". A verb of change before it means Y is
        what the paper achieved, and that reading is older than this guard."""
        got = one("The surface area of the micropores increased from 115.2 "
                  "to 367.2 m 2 /g after the second activation.")
        self.assertAlmostEqual(got["surface_area"]["value"], 367.2, places=1)

    def test_a_worded_range_does_not_yield_its_top(self):
        got = one("Grain size was in the range of 20 to 35 nm and the band "
                  "gap from 1.1 to 2.0 eV.")
        self.assertNotIn("band_gap", got)

    def test_an_en_dash_exponent_is_not_a_mantissa(self):
        """Stored as 300 S/m, and 700 S/m for the second one: the pattern
        cannot see the 10, so it read the exponent as the whole value."""
        for text in ("The bromides have high lithium ion conductivity "
                     "(>10\u20133 S cm\u20131).",
                     "Li 6 PS 5 I shows poor ionic conductivity of "
                     "10 \u20137 S cm \u20131, which comes from site ordering.",
                     "Volumetric electrical conductivity reached from "
                     "10\u221216 to 10\u22123 S/m after adding XGNPs."):
            got = one(text)
            self.assertNotIn("ionic_conductivity", got, text)
            self.assertNotIn("electrical_conductivity", got, text)

    def test_up_to_is_still_a_result(self):
        """"up to" carries no digits, so the guard must not fire on it."""
        got = one("The biosensor showed a low detection limit of up to "
                  "0.033 mM with a fast response.")
        self.assertIn("detection_limit_solution", got)
        self.assertAlmostEqual(got["detection_limit_solution"]["value"], 33.0)

    def test_a_plain_result_survives(self):
        got = one("The LOD was 0.18 \u03bcM by differential pulse voltammetry.")
        self.assertIn("detection_limit_solution", got)

    def test_scientific_notation_is_not_a_range(self):
        got = one("A detectivity of 1.1 \u00d7 10 9 Jones was achieved.")
        self.assertIn("detectivity", got)
        self.assertAlmostEqual(got["detectivity"]["value"], 1.1e9, places=3)


class TestTheNewFamilies(unittest.TestCase):
    """One sentence per family, taken from the corpus, read correctly."""

    CASES = [
        ("band_gap", "The energy band gap determined by Tauc's relation was "
                     "found to be 2.2 eV.", 2.2),
        ("work_function", "Employing graphene with a work function of 4.55 eV "
                          "significantly improves Voc.", 4.55),
        ("photoresponsivity", "The composite photodetector can reach a high "
                              "responsivity of 8.4 \u00d7 10 2 A/W.", 840.0),
        ("photoresponsivity", "The highest photoresponsivity of GFS was "
                              "1.3 mA/W.", 0.0013),
        ("detectivity", "Photodetectors with high detectivity "
                        "(~1.4 \u00d7 10 10 cm Hz1/2 W\u22121) are demonstrated.", 1.4e10),
        ("response_time", "Response time for NO2 was 4.9 min.", 294.0),
        ("response_time", "A fast rise time of 320 \u03bcs was achieved at 532 nm.",
         0.00032),
        ("detection_limit_gas", "A low detection limit of 100 ppb and an "
                                "excellent selectivity toward NO.", 0.1),
        ("detection_limit_solution", "The aptasensor exhibited a detection "
                                     "limit as low as 0.4 nM.", 0.0004),
    ]

    def test_each_reads_correctly(self):
        for key, sentence, want in self.CASES:
            got = one(sentence)
            self.assertIn(key, got, f"{key} missed: {sentence!r}")
            if want is not None:
                self.assertAlmostEqual(
                    got[key]["value"], want, places=6,
                    msg=f"{key} from {sentence!r}")

    def test_a_molar_concentration_is_not_a_detection_limit(self):
        """This family had no alias requirement, so every concentration in
        the corpus became a detection limit: 87% of the gas rows and a third
        of the solution rows were salinity, dosing and dye concentrations."""
        for text in (
            "The effects of NaCl salinity stress (0, 100, and 200 mM) on the "
            "growth of Capsicum annum L.",
            "The PL intensity increased linearly with the progesterone "
            "concentration range (10\u2013900 nM).",
            "Gas mixtures containing 50 ppm of CO were used to purge the cell.",
        ):
            got = one(text)
            self.assertNotIn("detection_limit_solution", got, text)
            self.assertNotIn("detection_limit_gas", got, text)

    def test_an_ambiguous_unit_always_requires_its_own_name(self):
        """The rule that would have caught it. A percentage, an electronvolt,
        a second, a part per million and a molarity all appear in abstracts
        for reasons that have nothing to do with the property being measured,
        so a family carrying one of those units may never match on the unit
        alone. A unit nothing else uses - W/mK, Jones, A/W - needs no name."""
        ambiguous = {"%", "eV", "s", "ppm", "uM", "GPa", "MPa", "nm", "um"}
        for fam in P.FAMILIES:
            if fam["unit"] in ambiguous:
                self.assertTrue(
                    fam.get("needs_alias"),
                    f"{fam['key']} is measured in {fam['unit']}, which means "
                    f"many things, so it must require its own name")


class TestTheWayTheUnitWasWritten(unittest.TestCase):
    """A measurement the library already understood, spelled the way a
    different journal spells it. Each shape below was counted in the corpus
    before it was added, and each was passed over in silence until then:
    nothing warns you that a unit went unread, because an unread unit looks
    exactly like a paper that reported nothing."""

    MOLAR = [
        # (sentence, expected value in uM)
        ("The calibration gave a detection limit of 0.006 \u03bcmol L -1.", 0.006),
        ("A low detection limit of 4.95 nmol\u00b7L \u22121 was achieved.", 0.00495),
        ("The low detection limit could reach 94.87 nmol/L.", 0.09487),
        ("The sensor presented a detection limit of 0.016 mmol L\u22121.", 16.0),
        ("A limit of detection of 25 pmol/L was obtained.", 2.5e-5),
    ]

    def test_a_molarity_written_as_an_amount_per_litre(self):
        for sentence, want in self.MOLAR:
            got = one(sentence)
            self.assertIn("detection_limit_solution", got, sentence)
            self.assertAlmostEqual(got["detection_limit_solution"]["value"],
                                   want, places=9, msg=sentence)

    def test_the_short_spelling_is_unchanged(self):
        """The capital-M patterns are tried first, so a sentence carrying
        both forms is read exactly as it was before these were added."""
        got = one("The sensor exhibited a detection limit of 0.04 \u03bcM "
                  "for synephrine.")
        self.assertAlmostEqual(got["detection_limit_solution"]["value"], 0.04)

    def test_a_reagent_concentration_is_still_not_a_detection_limit(self):
        """The whole reason this family requires its own name. Adding four
        more ways to write a molarity widens what could be mistaken for a
        detection limit, so the sentences that must stay empty are pinned
        here next to the ones that must now be read."""
        for text in (
            "The electrolyte was 1 mol/L LiPF6 in EC/DEC.",
            "Samples were incubated with 1.5 mmol L-1 TMB for 20 min.",
            "Salinity was adjusted to 200 mmol/L NaCl.",
        ):
            self.assertNotIn("detection_limit_solution", one(text), text)

    def test_a_permeance_with_its_factors_the_other_way_round(self):
        """L m-2 h-1 bar-1 and L h-1 m-2 bar-1 are one unit. Only the first
        was read, and the hour-first spelling is about as common."""
        for sentence, want in (
            ("The membrane showed a water permeance of 670 L m-2 h-1 bar-1.",
             670.0),
            ("The water permeability attains 5762.92 L h\u22121 m\u22122 bar\u22121.",
             5762.92),
        ):
            got = one(sentence)
            self.assertIn("water_permeance", got, sentence)
            self.assertAlmostEqual(got["water_permeance"]["value"], want,
                                   places=4, msg=sentence)


class TestWhichFamilyAQuestionAsksFor(unittest.TestCase):
    """Routing is not extraction. A family can be asked for by words it would
    never be extracted on, and two families can share every extraction alias.
    """

    ROUTES = [
        ("what is the ionic conductivity of the electrolyte",
         "ionic_conductivity"),
        ("electrical conductivity of graphene films",
         "electrical_conductivity"),
        ("thermal conductivity of graphene", "thermal_conductivity"),
        ("what band gap can be opened in bilayer graphene", "band_gap"),
        ("work function of graphene", "work_function"),
        ("photoresponsivity of graphene photodetectors", "photoresponsivity"),
        ("specific detectivity", "detectivity"),
        ("how fast is the response time", "response_time"),
        ("detection limit for gas sensing of NO2", "detection_limit_gas"),
        ("what ppb can a gas sensor detect", "detection_limit_gas"),
        ("lowest detection limit for dopamine in solution",
         "detection_limit_solution"),
        ("detection limit of an electrochemical sensing biosensor",
         "detection_limit_solution"),
    ]

    def test_every_question_reaches_its_own_family(self):
        import answer
        for question, key in self.ROUTES:
            fam = answer._match_property(question)
            self.assertIsNotNone(fam, question)
            self.assertEqual(fam["key"], key, question)

    def test_the_longest_alias_is_not_enough_on_its_own(self):
        """Both detection families carry "detection limit", so length alone
        hands a gas question to whichever family is listed first."""
        import answer
        shared = set(P.FAMILIES[0]["aliases"])
        pairs = [(a, b) for a in P.FAMILIES for b in P.FAMILIES
                 if a is not b
                 and set(a.get("asked_by") or a["aliases"])
                 & set(b.get("asked_by") or b["aliases"])]
        self.assertTrue(pairs, "the case this rule exists for is gone; if "
                               "no two families share a word any more, the "
                               "count-then-length rule can be simplified")
        del shared
        self.assertEqual(
            answer._match_property("detection limit for gas sensing")["key"],
            "detection_limit_gas")

    def test_no_family_is_unreachable(self):
        """Asserting a question reaches *something* is not enough: it has to
        reach the family it was built from. This asserted only that the match
        was not None, and so passed while the solution-phase detection limit
        answered every question about itself with the gas-phase one."""
        import answer
        for fam in P.FAMILIES:
            word = sorted(fam.get("asked_by") or fam["aliases"], key=len)[-1]
            fam2 = answer._match_property(f"what is the {word} of graphene")
            self.assertIsNotNone(fam2, fam["key"])
            self.assertEqual(fam2["key"], fam["key"],
                             f"{fam['key']} asked for by its own longest "
                             f"word {word!r} answers as {fam2['key']}")

    def test_every_family_answers_to_its_own_label(self):
        """The label is not decoration. It is what the interface offers as a
        suggestion and what the agent is told it can answer, so a family that
        does not route from its own label is a question the app shows you and
        then answers with something else. Two families sharing an alias is
        enough to cause it: the phase, which was the whole difference between
        the two detection limits, was in neither family's asked_by."""
        import answer
        for fam in P.FAMILIES:
            question = f"what is the {fam['label'].lower()} of graphene"
            got = answer._match_property(question)
            self.assertIsNotNone(got, question)
            self.assertEqual(got["key"], fam["key"], question)


class TestWhatTheAgentIsToldItHas(unittest.TestCase):
    """The agent only looks for what its own prompt says is here.

    The list was written out by hand and named twelve families for as long as
    there were twelve, then went on naming twelve. A question about a band gap
    went to the literature search instead of the measurements, because the one
    list the model could see said band gaps were not in the library.
    """

    def test_the_prompt_names_every_family(self):
        import agent
        for fam in P.FAMILIES:
            head = fam["label"].split()[0].lower()
            self.assertIn(head.rstrip("'\u2019s"), agent.SYSTEM.lower(),
                          f"{fam['key']} is in the library and not in the "
                          f"agent's prompt")

    def test_nothing_is_named_that_is_not_there(self):
        """The reverse: a family removed from the library has to leave the
        prompt with it, or the agent searches for something it cannot find."""
        import agent
        for gone in ("optical absorption", "domain size", "crystallite"):
            self.assertNotIn(gone, agent.SYSTEM.lower(), gone)

    def test_a_stored_label_matches_the_family_it_belongs_to(self):
        """The label is written onto every row at extraction, so renaming a
        family in properties.py does not rename it in the library: the
        catalogue said "Gas-phase detection limit" while every row in the
        table still said "Detection limit, gas phase", and the interface
        reads the row. Nothing warned. This does.
        """
        import sqlite3
        import db as dbmod
        try:
            conn = dbmod.init()
        except Exception as exc:                       # no library present
            self.skipTest(f"no database: {exc}")
        conn.row_factory = sqlite3.Row
        want = {f["key"]: f["label"] for f in P.FAMILIES}
        rows = conn.execute(
            "SELECT DISTINCT property_key, property_label FROM properties"
        ).fetchall()
        conn.close()
        if not rows:
            self.skipTest("library has no property rows")
        for r in rows:
            self.assertIn(r["property_key"], want,
                          f"{r['property_key']} is in the library and not in "
                          f"properties.py")
            self.assertEqual(r["property_label"], want[r["property_key"]],
                             f"{r['property_key']} was renamed in "
                             f"properties.py and not in the library")

    def test_the_catalogue_carries_the_words_a_question_may_use(self):
        """The interface routes on this, so it has to be shipped."""
        for entry in P.catalogue():
            self.assertTrue(entry.get("asked_by"), entry["key"])


if __name__ == "__main__":
    unittest.main()
