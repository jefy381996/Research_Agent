"""One spacing scale, enforced.

The stylesheet used thirty-three different pixel values for padding, margin
and gap, and only a third of them sat on any scale at all: 13 in one place,
15 in another, 17 in a third, 9 and 11 and 5 scattered through the rest. Each
was reasonable on its own and none of them agreed with any other, which is
what "it looks slightly cheap and I cannot say why" usually turns out to be.

None of it is visible in a screenshot and all of it comes back one
declaration at a time, so it is checked here rather than remembered.
"""
import os
import re
import unittest

CSS = os.path.join(os.path.dirname(__file__), "..", "web", "app.css")

# Two-pixel steps where the eye can tell them apart, four in the middle,
# eight once the gaps are large enough that four stops reading as a change.
SCALE = {2, 4, 6, 8, 12, 16, 20, 24, 28, 32, 40, 48, 64}

SPACING = (r'(?:padding|margin|gap|row-gap|column-gap)'
           r'(?:-(?:top|right|bottom|left|block|inline))?')

# A box holds one of two things and is padded accordingly, rather than being
# decided one card at a time.
TIERS = {
    "--pad-card": "16px 20px",
    "--pad-panel": "24px 28px",
    "--pad-bar": "12px 20px",
}


def read():
    with open(CSS, encoding="utf-8") as fh:
        return re.sub(r"/\*.*?\*/", "", fh.read(), flags=re.S)


class TestSpacingScale(unittest.TestCase):
    def setUp(self):
        self.css = read()

    def test_every_space_is_on_the_scale(self):
        """A value off the scale is a value nobody chose deliberately."""
        offenders = []
        for m in re.finditer(r"(?<![\w-])(" + SPACING + r")\s*:\s*([^;}]+)", self.css):
            prop, value = m.group(1), m.group(2)
            # calc() does arithmetic with these numbers: a 15px inside a
            # centring calculation is not a spacing step.
            if "calc(" in value or "var(" in value:
                continue
            for tok in re.findall(r"-?(\d+(?:\.\d+)?)px", value):
                n = abs(float(tok))
                if n and n not in SCALE:
                    line = self.css[: m.start()].count("\n") + 1
                    offenders.append(f"line {line}: {prop}:{value.strip()} ({n:g}px)")
        self.assertEqual(offenders, [], "spacing off the scale:\n  " + "\n  ".join(offenders))

    def test_the_scale_is_written_down(self):
        """Somebody adding a rule has to be able to find the scale."""
        for step in (2, 4, 8, 16, 24, 32, 64):
            self.assertIn(str(step), self.css)
        self.assertIn("--pad-card", self.css, "the padding tiers are not declared")

    def test_there_are_two_tiers_of_box_not_four(self):
        """A card, a panel, a bar. Four different paddings is not a system."""
        for token, want in TIERS.items():
            m = re.search(re.escape(token) + r"\s*:\s*([^;}]+)", self.css)
            self.assertIsNotNone(m, f"{token} is not declared")
            self.assertEqual(m.group(1).strip(), want,
                             f"{token} should be {want}")

    def test_boxes_use_the_tiers_rather_than_their_own_numbers(self):
        """The four card types had four paddings, arrived at separately."""
        cards = [".excard", ".calc", ".src", ".primer"]
        for sel in cards:
            m = re.search(r"(?m)^" + re.escape(sel) + r"\{((?:[^{}]|\n)*?)\}", self.css)
            self.assertIsNotNone(m, f"{sel} not found")
            body = m.group(1)
            pad = re.search(r"(?<![\w-])padding\s*:\s*([^;}]+)", body)
            if not pad:
                continue
            self.assertIn("--pad-", pad.group(1),
                          f"{sel} sets its own padding ({pad.group(1).strip()}) "
                          f"instead of using a tier")


if __name__ == "__main__":
    unittest.main()
