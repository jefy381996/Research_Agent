"""Every field in the library has to be reachable by its own name.

The browser engine and the agent's tools both answer general questions about
a field, and they failed on the same thing for the same reason: nothing in
the library is *titled* with a field's name. "Measuring and characterisation"
is a shelf holding forty entries, and asking for it by name found none of
them, because the lookup went looking for an entry called that.

So this asserts the property rather than a list of words: take every field
the data actually holds, take every word of its own name, and require that
each one reaches entries. A field added later is covered by the same test on
the day it appears, and a field whose name stops resolving fails the build
instead of quietly becoming a dead end.

The counterpart on the interface side is tests/norefuse.js, which asserts the
same property through the real page - and, in the same file, that questions
from outside the subject are still refused.
"""
import unittest

import agent_tools
import db


def _field_words(categories):
    """Every word of every field's own name, four letters or more.

    Short words carry no field - "and" is in most of these names - and a
    three-letter span matches too much of the table to mean anything.
    """
    out = set()
    for cat in categories:
        for word in "".join(c if c.isalpha() else " " for c in cat.lower()).split():
            if len(word) >= 4:
                out.add(word)
    return sorted(out)


class TestDomainBrowse(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        conn = db.connect()
        try:
            cls.fields = [r[0] for r in conn.execute(
                "SELECT DISTINCT category FROM concepts"
                " WHERE category IS NOT NULL AND category <> ''"
                " ORDER BY category")]
        finally:
            conn.close()

    def test_the_library_has_fields(self):
        self.assertGreaterEqual(len(self.fields), 20, self.fields)

    def test_every_field_answers_to_its_own_name(self):
        """Its full name, exactly as the data spells it."""
        empty = []
        for cat in self.fields:
            got = agent_tools.knowledge_browse(cat)
            if not got.get("entries"):
                empty.append((cat, got.get("note")))
        self.assertEqual(empty, [], f"{len(empty)} of {len(self.fields)} fields")

    def test_every_word_of_every_field_name_reaches_entries(self):
        """And any single word out of that name.

        "Anything on interfaces", "anything on devices", "anything on
        materials" - each of them was a dead end while the field it names
        sat in the library. A word shared by two fields, such as safety,
        must come back with entries from both rather than with the two
        names and nothing to read.
        """
        words = _field_words(self.fields)
        self.assertGreater(len(words), 30, words)
        empty = []
        for word in words:
            got = agent_tools.knowledge_browse(word)
            if not got.get("entries"):
                empty.append((word, got.get("note")))
        self.assertEqual(empty, [], f"{len(empty)} of {len(words)} field words")

    def test_a_word_in_two_fields_returns_both(self):
        got = agent_tools.knowledge_browse("safety")
        cats = {e["category"] for e in got.get("entries") or []}
        self.assertGreaterEqual(len(cats), 2, got.get("note"))
        self.assertTrue(all("safety" in c.lower() for c in cats), cats)

    def test_every_entry_carries_the_field_it_is_filed_under(self):
        got = agent_tools.knowledge_browse("Measuring and characterisation")
        self.assertTrue(got.get("entries"))
        for entry in got["entries"]:
            self.assertEqual(entry["category"], "Measuring and characterisation")
            self.assertTrue(entry.get("url"), entry["title"])
            self.assertTrue(entry.get("summary"), entry["title"])

    def test_a_name_no_field_has_is_still_a_name_no_field_has(self):
        """The widening must not reach everything.

        A browser that answers for any word at all is no more use than one
        that answers for none, so a word the library files nothing under
        has to come back empty - with the list of real fields, so the
        caller can pick one.
        """
        got = agent_tools.knowledge_browse("astrology")
        self.assertFalse(got.get("entries"))
        self.assertEqual(got.get("matched"), 0)
        self.assertGreaterEqual(len(got.get("domains") or []), 20)


if __name__ == "__main__":
    unittest.main()
