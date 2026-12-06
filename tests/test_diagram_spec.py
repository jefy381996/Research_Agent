"""The two lists that have to agree, and the refusals that have to hold.

A diagram has no citation gate. Nothing can check that a drawn hexagon has
six sides the way verify() checks that a number carries a source, so the
model is not allowed to draw - it names pieces from a catalogue and the
drawing code, whose geometry is right by construction, draws them. That
arrangement is only as good as two guarantees, and this file is both of
them.

The first is that the catalogue the model reads and the primitives that
exist are the same list. They are written down in two languages, in two
files, and two lists that have to agree are two lists that disagree by next
month: the model would offer a reader a picture that silently never arrives.

The second is that a request for something outside the list fails the whole
call. Skipping the part would hand back a diagram missing the half that was
asked for, under an answer that describes both halves - a worse outcome than
no diagram, because the reader cannot see what is absent.
"""
import json
import os
import re
import unittest

import diagram_spec

JS = os.path.join(os.path.dirname(__file__), "..", "web", "primitives.js")


def js_source():
    with open(JS, encoding="utf-8") as fh:
        return fh.read()


def js_primitives(src):
    """The primitives that actually exist, as `P.name = {` declares them."""
    return set(re.findall(r"^  P\.([a-z_]+) = \{", src, re.M))


def js_body(src, name):
    """The source of one primitive, from its declaration to the next."""
    start = src.index("  P.%s = {" % name)
    after = [m.start() for m in re.finditer(r"^  P\.[a-z_]+ = \{", src, re.M)
             if m.start() > start]
    return src[start:(after[0] if after else len(src))]


class TestNameParity(unittest.TestCase):
    """The catalogue and the drawing code name the same pieces."""

    def setUp(self):
        self.src = js_source()
        self.drawn = js_primitives(self.src)

    def test_some_primitives_were_found(self):
        # Guards the regex itself: a rename of the registry would otherwise
        # make every check below pass against an empty set.
        self.assertGreaterEqual(len(self.drawn), 5)

    def test_every_catalogued_name_can_be_drawn(self):
        missing = sorted(set(diagram_spec.CATALOGUE) - self.drawn)
        self.assertEqual(missing, [],
                         "offered to the model but not drawable: %s" % missing)

    def test_every_drawable_name_is_catalogued(self):
        hidden = sorted(self.drawn - set(diagram_spec.CATALOGUE))
        self.assertEqual(hidden, [],
                         "drawable but never offered: %s" % hidden)

    def test_every_catalogued_parameter_is_read_by_its_primitive(self):
        """A parameter the drawing ignores is a promise to the model it breaks."""
        for name, spec in diagram_spec.CATALOGUE.items():
            body = js_body(self.src, name)
            for key in spec["params"]:
                self.assertIn("p.%s" % key, body,
                              "%s.%s is offered but %s never reads it"
                              % (name, key, name))

    def test_the_catalogue_text_names_every_piece(self):
        text = diagram_spec.catalogue_text()
        for name in diagram_spec.CATALOGUE:
            self.assertIn(name + ":", text)
        # And says what each one takes, not only that it exists.
        self.assertIn("width_atoms", text)
        self.assertIn("zigzag", text)


class TestRefusals(unittest.TestCase):
    """What the model asks for that cannot be drawn draws nothing."""

    def test_unknown_primitive_fails_the_whole_call(self):
        out = diagram_spec.validate([{"primitive": "buckyball"}])
        self.assertFalse(out["ok"])
        self.assertIn("buckyball", out["error"])

    def test_the_refusal_says_what_can_be_drawn_instead(self):
        out = diagram_spec.validate([{"primitive": "nanotube"}])
        for name in diagram_spec.CATALOGUE:
            self.assertIn(name, out["error"])

    def test_the_refusal_tells_the_model_to_answer_in_words(self):
        # Without this the model tries another invented name, and the loop
        # spends its turns guessing at a list it has already been given.
        out = diagram_spec.validate([{"primitive": "nanotube"}])
        self.assertIn("draw nothing", out["error"])

    def test_one_bad_part_loses_the_good_ones_too(self):
        out = diagram_spec.validate([{"primitive": "sheet"},
                                     {"primitive": "quasicrystal"}])
        self.assertFalse(out["ok"])
        self.assertNotIn("spec", out)

    def test_no_parts_is_a_refusal(self):
        for empty in ([], None, "sheet", {}):
            out = diagram_spec.validate(empty)
            self.assertFalse(out["ok"], repr(empty))

    def test_a_part_that_is_not_an_object_is_a_refusal(self):
        out = diagram_spec.validate(["sheet"])
        self.assertFalse(out["ok"])

    def test_too_many_parts_is_a_refusal(self):
        parts = [{"primitive": "sheet"}] * (diagram_spec.MAX_PARTS + 1)
        out = diagram_spec.validate(parts)
        self.assertFalse(out["ok"])
        self.assertIn(str(diagram_spec.MAX_PARTS), out["error"])

    def test_the_most_parts_allowed_is_accepted(self):
        parts = [{"primitive": "sheet"}] * diagram_spec.MAX_PARTS
        self.assertTrue(diagram_spec.validate(parts)["ok"])


class TestParameters(unittest.TestCase):
    """What survives validation is something the drawing code can take."""

    def one(self, name, params):
        out = diagram_spec.validate([{"primitive": name, "params": params}])
        self.assertTrue(out["ok"], out.get("error"))
        return out["spec"]["parts"][0]["params"], out["notes"]

    def test_a_bare_primitive_needs_no_parameters(self):
        out = diagram_spec.validate([{"primitive": "sheet"}])
        self.assertTrue(out["ok"])
        self.assertEqual(out["spec"]["parts"][0]["params"], {})

    def test_an_enum_value_outside_the_set_is_dropped_and_reported(self):
        params, notes = self.one("ribbon", {"edge": "spiral"})
        self.assertNotIn("edge", params)
        self.assertTrue(any("edge" in n for n in notes))

    def test_a_good_enum_value_is_kept(self):
        params, _ = self.one("ribbon", {"edge": "armchair"})
        self.assertEqual(params["edge"], "armchair")

    def test_a_number_outside_its_range_is_dropped_and_reported(self):
        params, notes = self.one("stack", {"layers": 400})
        self.assertNotIn("layers", params)
        self.assertTrue(any("layers" in n for n in notes))

    def test_a_number_in_range_arrives_as_a_number(self):
        params, _ = self.one("stack", {"layers": "4"})
        self.assertEqual(params["layers"], 4)

    def test_a_fractional_size_keeps_its_fraction(self):
        params, _ = self.one("pore", {"pore_nm": 0.34})
        self.assertAlmostEqual(params["pore_nm"], 0.34)

    def test_a_number_that_is_not_a_number_is_dropped(self):
        params, notes = self.one("stack", {"layers": "a few"})
        self.assertNotIn("layers", params)
        self.assertTrue(notes)

    def test_an_unknown_parameter_is_dropped_rather_than_passed_on(self):
        params, notes = self.one("sheet", {"colour": "red"})
        self.assertNotIn("colour", params)
        self.assertTrue(any("colour" in n for n in notes))

    def test_a_list_parameter_keeps_only_known_values(self):
        params, notes = self.one("oxide",
                                 {"groups": ["hydroxyl", "glitter"]})
        self.assertEqual(params["groups"], ["hydroxyl"])
        self.assertTrue(notes)

    def test_a_list_parameter_with_nothing_known_in_it_is_dropped(self):
        params, _ = self.one("oxide", {"groups": ["glitter"]})
        self.assertNotIn("groups", params)

    def test_free_labels_are_capped_in_number_and_length(self):
        params, _ = self.one("pore", {"passes": ["x" * 90] * 20})
        self.assertLessEqual(len(params["passes"]), 6)
        self.assertTrue(all(len(s) <= 24 for s in params["passes"]))

    def test_a_single_label_given_as_a_list_still_works(self):
        params, _ = self.one("pore", {"passes": "water"})
        self.assertEqual(params["passes"], ["water"])

    def test_rows_keep_their_fields(self):
        params, _ = self.one("device", {"layers": [
            {"name": "graphene", "nm": 0.335},
            {"name": "SiO2", "nm": "90"}]})
        self.assertEqual([r["name"] for r in params["layers"]],
                         ["graphene", "SiO2"])
        self.assertEqual(params["layers"][1]["nm"], 90.0)

    def test_rows_are_capped(self):
        rows = [{"name": "layer %d" % i, "nm": 1} for i in range(20)]
        params, _ = self.one("device", {"layers": rows})
        self.assertLessEqual(len(params["layers"]), 6)

    def test_a_row_without_a_name_is_dropped(self):
        params, _ = self.one("device", {"layers": [
            {"nm": 1}, {"name": "graphene", "nm": 0.335}]})
        self.assertEqual(len(params["layers"]), 1)

    def test_rows_that_are_all_unusable_are_reported(self):
        params, notes = self.one("device", {"layers": ["graphene"]})
        self.assertNotIn("layers", params)
        self.assertTrue(any("layers" in n for n in notes))


class TestSpecShape(unittest.TestCase):
    """What comes out is what the drawing code is built to read."""

    def test_the_spec_carries_caption_and_claim_when_given(self):
        out = diagram_spec.validate([{"primitive": "sheet"}],
                                    caption="A sheet", claim="0.142 nm")
        self.assertEqual(out["spec"]["caption"], "A sheet")
        self.assertEqual(out["spec"]["claim"], "0.142 nm")

    def test_caption_and_claim_are_absent_rather_than_empty(self):
        out = diagram_spec.validate([{"primitive": "sheet"}])
        self.assertNotIn("caption", out["spec"])
        self.assertNotIn("claim", out["spec"])

    def test_long_text_is_cut_rather_than_refused(self):
        out = diagram_spec.validate([{"primitive": "sheet"}],
                                    caption="c" * 900, claim="m" * 900)
        self.assertLessEqual(len(out["spec"]["caption"]), 400)
        self.assertLessEqual(len(out["spec"]["claim"]), 200)

    def test_a_part_label_is_kept_and_capped(self):
        out = diagram_spec.validate([{"primitive": "sheet",
                                      "label": "l" * 200}])
        self.assertLessEqual(len(out["spec"]["parts"][0]["label"]), 60)

    def test_the_spec_survives_the_trip_to_the_browser(self):
        # It is serialised onto the answer event, so it has to be JSON.
        out = diagram_spec.validate(
            [{"primitive": "stack", "params": {"layers": 3,
                                               "between": "Li+"},
              "label": "graphite"},
             {"primitive": "pore", "params": {"pore_nm": 0.9,
                                              "passes": ["water"]}}],
            caption="Two things at once")
        again = json.loads(json.dumps(out["spec"]))
        self.assertEqual(again, out["spec"])
        self.assertEqual(len(again["parts"]), 2)


class TestNamedIn(unittest.TestCase):
    """The one thing that notices a right picture of the wrong subject."""

    def test_a_question_naming_a_piece_finds_it(self):
        for text, want in [
                ("show me the Dirac cone", "bands"),
                ("draw the Brillouin zone", "zone"),
                ("what does the Raman spectrum look like", "raman"),
                ("explain the magic angle", "moire"),
                ("draw a nanoribbon", "ribbon"),
                ("show me the unit cell", "sheet"),
                ("what is a nanopore membrane for", "pore"),
                ("what is reduced graphene oxide", "oxide"),
                ("how far apart are the layers, interlayer spacing", "stack"),
                ("show me a transfer curve", "transfer")]:
            self.assertIn(want, diagram_spec.named_in(text), text)

    def test_a_question_naming_nothing_finds_nothing(self):
        # Silence is the normal case. A classifier that guessed a topic from
        # every question would spend its life telling the model it was wrong.
        for text in ["what is the tensile strength of graphene",
                     "how many papers mention thermal conductivity",
                     "what is graphene",
                     "who is the prime minister of india",
                     "summarise the library",
                     ""]:
            self.assertEqual(diagram_spec.named_in(text), [], text)

    def test_the_terms_match_on_word_boundaries(self):
        # "does" must not read as "dos", and "import" must not read as "port".
        self.assertEqual(diagram_spec.named_in("what does graphene do"), [])
        self.assertEqual(diagram_spec.named_in("imports and exports"), [])

    def test_a_mismatch_is_reported(self):
        note = diagram_spec.mismatch("show me the Dirac cone", ["sheet"])
        self.assertIsNotNone(note)
        self.assertIn("bands", note)
        self.assertIn("sheet", note)

    def test_drawing_what_was_asked_for_says_nothing(self):
        self.assertIsNone(
            diagram_spec.mismatch("show me the Dirac cone", ["bands", "zone"]))

    def test_an_unasked_question_says_nothing_whatever_is_drawn(self):
        self.assertIsNone(diagram_spec.mismatch("what is graphene", ["stack"]))

    def test_drawing_nothing_where_a_piece_was_named_is_reported(self):
        self.assertIsNotNone(diagram_spec.mismatch("draw a nanopore", []))


class TestTheTool(unittest.TestCase):
    """The note reaches the model, which is the only point of having it."""

    def test_the_result_carries_the_note(self):
        import agent_tools
        out = agent_tools.run_tool(
            "draw_diagram", {"parts": [{"primitive": "sheet"}]},
            question="show me the Dirac cone")
        self.assertTrue(out["drawn"])
        self.assertIn("bands", out["check"])

    def test_and_is_quiet_when_there_is_nothing_to_say(self):
        import agent_tools
        out = agent_tools.run_tool(
            "draw_diagram", {"parts": [{"primitive": "bands"}]},
            question="show me the Dirac cone")
        self.assertIsNone(out["check"])

    def test_a_tool_that_does_not_want_the_question_never_sees_it(self):
        # run_tool passes it to a named few; handing it to everything would
        # mean every tool signature had to tolerate it.
        import agent_tools
        self.assertEqual(agent_tools.WANTS_QUESTION, {"draw_diagram"})


class TestFixtures(unittest.TestCase):
    """The measurement is only as good as the question set behind it."""

    def setUp(self):
        import audit_diagrams
        self.A = audit_diagrams

    def test_every_expected_piece_exists(self):
        for fix in self.A.FIXTURES:
            for name in fix["ok"]:
                self.assertIn(name, diagram_spec.CATALOGUE,
                              f"{fix['q']}: no such piece {name!r}")

    def test_the_set_covers_both_kinds_of_failure(self):
        positive = [f for f in self.A.FIXTURES if f["ok"]]
        negative = [f for f in self.A.FIXTURES if not f["ok"]]
        self.assertGreaterEqual(len(positive), 25)
        # Without these, the score rewards drawing something every time.
        self.assertGreaterEqual(len(negative), 8)

    def test_most_questions_do_not_name_their_answer(self):
        """Otherwise the score measures keyword matching, not judgement."""
        unnamed = [f for f in self.A.FIXTURES
                   if f["ok"] and not diagram_spec.named_in(f["q"])]
        self.assertGreaterEqual(len(unnamed), 12)

    def test_every_piece_is_asked_for_by_something(self):
        asked = set()
        for fix in self.A.FIXTURES:
            asked |= fix["ok"]
        missing = sorted(set(diagram_spec.CATALOGUE) - asked)
        self.assertEqual(missing, [], f"never put to the test: {missing}")

    def test_the_verdicts(self):
        V = self.A.verdict
        self.assertEqual(V({"ok": {"bands"}}, ["bands"]), "hit")
        self.assertEqual(V({"ok": {"bands"}}, ["sheet"]), "wrong")
        self.assertEqual(V({"ok": {"bands"}}, ["bands", "raman"]), "wrong")
        self.assertEqual(V({"ok": {"bands"}}, []), "missed")
        self.assertEqual(V({"ok": {"sheet"}, "skip": True}, []), "hit")
        self.assertEqual(V({"ok": set()}, []), "hit")
        self.assertEqual(V({"ok": set()}, ["sheet"]), "spurious")

    def test_a_piece_is_recognised_however_it_is_written_down(self):
        """Every failure this audit has found so far was its own reading."""
        for raw, want in [("bands", "bands"),
                          ("bands(view=cone)", "bands"),
                          (" Bands ", "bands"),
                          ('"ribbon"', "ribbon"),
                          ("stack, layers=4", "stack"),
                          ("", "")]:
            self.assertEqual(self.A.piece_name(raw), want, repr(raw))

    def test_a_reply_that_says_nothing_is_not_an_answer(self):
        # Counted apart from the rate, because a truncated reply scored as
        # "drew nothing" is this file inventing a failure and billing it to
        # the model. It did exactly that, for six questions, twice.
        self.assertEqual(self.A.verdict({"ok": {"bands"}}, []), "missed")

    def test_the_prompt_it_measures_is_the_shipped_one(self):
        text = self.A.instructions()
        self.assertIn("SHOWING RATHER THAN TELLING", text)
        for name in diagram_spec.CATALOGUE:
            self.assertIn(name + ":", text)

    def test_the_question_it_asks_adds_no_permission_of_its_own(self):
        """One invented clause cost thirteen false failures."""
        self.assertNotIn("in words alone", self.A.ASK)
        self.assertIn("only when no piece", self.A.ASK)


if __name__ == "__main__":
    unittest.main()
