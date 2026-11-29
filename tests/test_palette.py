"""One palette, measured rather than judged.

Graphite is warm where it is thick and cool-silver where it is burnished, so
the page is warm charcoal and every raised surface is cooler. That
temperature shift is the single thing that most separates this from the
blue-black every dark product ships, and it is the first thing that would be
lost by somebody tidying the hex codes into a neat ramp.

The rule that matters most is the scarcity of the copper. It marks the one
thing a person can do; the moment it appears on a selected tab as well, it
stops meaning anything. It got to nine places once already.
"""
import os
import re
import unittest

CSS = os.path.join(os.path.dirname(__file__), "..", "web", "app.css")


def read():
    with open(CSS, encoding="utf-8") as fh:
        return fh.read()


def tokens(css):
    root = re.search(r"(?m)^:root\{\n(.*?)\n\}\n", css, re.S)
    assert root, ":root block not found"
    out = {}
    for m in re.finditer(r"--([\w-]+)\s*:\s*([^;}]+)", root.group(1)):
        out[m.group(1)] = m.group(2).strip()
    return out


def rgb(h):
    h = h.lstrip("#")
    return [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]


def lum(h):
    c = [(x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4) for x in rgb(h)]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def contrast(a, b):
    la, lb = lum(a), lum(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def warmth(h):
    """Positive is warm, negative is cool: red against blue."""
    r, _, b = rgb(h)
    return r - b


def lab(h):
    r, g, b = [(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in rgb(h)]
    x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
    y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
    f = lambda t: t ** (1 / 3) if t > 0.008856 else (7.787 * t + 16 / 116)
    fx, fy, fz = f(x), f(y), f(z)
    return (116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz))


def delta_e(a, b):
    la, aa, ba = lab(a)
    lb, ab, bb = lab(b)
    return ((la - lb) ** 2 + (aa - ab) ** 2 + (ba - bb) ** 2) ** 0.5


# text, background, the ratio it has to clear
PAIRS = [
    ("ink", "surf", 4.5), ("ink", "bg", 4.5),
    ("ink-2", "surf", 4.5), ("ink-2", "bg", 4.5),
    ("ink-2", "surf-2", 4.5), ("ink-2", "surf-3", 4.5),
    ("ink-3", "surf", 3.0), ("ink-3", "bg", 3.0),
    ("acc", "surf", 4.5), ("acc", "bg", 4.5),
    ("acc", "surf-2", 4.5), ("acc", "surf-3", 4.5),
    ("acc-hi", "surf", 4.5), ("acc-ink", "acc", 4.5),
    ("acc-fill-ink", "acc-fill", 4.5), ("acc-fill-ink", "acc-fill-hi", 4.5),
    ("acc-fill", "surf", 3.0), ("focus", "surf", 3.0), ("focus", "bg", 3.0),
    ("flag", "surf", 4.5), ("flag", "bg", 4.5),
    ("good", "surf", 4.5), ("good", "bg", 4.5),
    ("c1", "surf", 3.0), ("c2", "surf", 3.0), ("c3", "surf", 3.0),
]


class TestPalette(unittest.TestCase):
    def setUp(self):
        self.css = read()
        self.t = tokens(self.css)

    def test_every_pairing_clears_aa(self):
        """Judged by eye, two of the first choices failed at 2.92 and 4.11."""
        bad = []
        for fg, bgk, need in PAIRS:
            self.assertIn(fg, self.t, f"--{fg} is missing")
            self.assertIn(bgk, self.t, f"--{bgk} is missing")
            r = contrast(self.t[fg], self.t[bgk])
            if r < need:
                bad.append(f"{fg} on {bgk}: {r:.2f} needs {need}")
        self.assertEqual(bad, [], "contrast failures:\n  " + "\n  ".join(bad))

    def test_the_copper_marks_one_thing(self):
        """It reached nine places once: the brand, selected tabs, pressed
        filters, a hovering citation. A colour that marks everything marks
        nothing, and this one is supposed to mean 'the thing you can do'."""
        uses = len(re.findall(r"var\(--acc-fill\)", self.css))
        self.assertLessEqual(
            uses, 2,
            f"copper is used as a fill in {uses} places; it marks the primary "
            f"action and should appear once, with its hover state")
        self.assertIn(".btn.pri{background:var(--acc-fill)", self.css,
                      "the primary action is not the thing wearing the copper")

    def test_the_copper_cannot_be_mistaken_for_the_warning(self):
        """An action a tired reader reads as a warning is a defect."""
        d = delta_e(self.t["acc-fill"], self.t["flag"])
        self.assertGreaterEqual(
            d, 30, f"copper and flag are only dE {d:.1f} apart; under 30 they "
                   f"read as shades of one colour rather than two colours")

    def test_the_page_is_warm_and_the_surfaces_are_cool(self):
        """Graphite is warm in thick layers and cool-silver where burnished.
        A tidy-minded edit that neutralises this takes the palette straight
        back to the blue-black every dark product ships."""
        self.assertGreater(warmth(self.t["bg"]), 0.004,
                           "the page has lost its warmth")
        self.assertLess(warmth(self.t["surf"]), -0.004,
                        "the raised surfaces have lost their coolness")
        self.assertLess(warmth(self.t["surf-2"]), 0,
                        "surf-2 should be on the cool side like surf")

    def test_a_link_is_a_different_colour_from_the_prose(self):
        """At dE 10 the accent was only a lighter grey, so links inside a
        paragraph did not announce themselves at all."""
        d = delta_e(self.t["acc"], self.t["ink-2"])
        self.assertGreaterEqual(
            d, 15, f"the accent is only dE {d:.1f} from body text; a link has "
                   f"to be a different colour, not a lighter grey")

    def test_there_is_only_one_theme(self):
        """A second palette is a second set of contrast figures to keep
        correct and a second thing for a demo to get wrong."""
        self.assertNotIn("prefers-color-scheme", self.css)
        self.assertNotIn('data-theme', self.css)
        self.assertEqual(len(re.findall(r"(?m)^:root\{", self.css)), 1)


if __name__ == "__main__":
    unittest.main()
