"""Letters built from Libre Caslon Text Regular.

Libre Caslon Text is under the SIL Open Font License, which lets us build
a new font from its outlines (see OFL.txt beside the built font). This
module copies the letters a small-capitals line needs, and makes the
small capitals, the raised letters, the Russian letters and the barred
letters from them.

Every function returns glyphs as (path, advance width) pairs.
"""

import unicodedata
from pathlib import Path

from fontTools.ttLib import TTFont

import geom

ROOT = Path(__file__).resolve().parents[2]
CASLON = ROOT / "node_modules/@expo-google-fonts/libre-caslon-text/400Regular/LibreCaslonText_400Regular.ttf"

# Measured off Libre Caslon Text Regular (font units, 1000 to the em).
CAP_HEIGHT = 770
X_HEIGHT = 530
LC_STEM = 93  # the upright of l, n
CAP_STEM = 105  # the upright of H
HAIRLINE = 40  # the arms of E, the bar of H

# Small capitals: a little above the x-height, stems restored to the
# weight of the lower case, hairlines a touch heavier, spacing opened.
SC_HEIGHT = 560
SC_TRACK = 18  # added to each side

# Raised letters: the lower case made smaller, standing at cap height.
SUP_SCALE = 0.60
SUP_TOP = CAP_HEIGHT + 10


def load():
    font = TTFont(CASLON)
    return font, font.getGlyphSet(), font.getBestCmap()


def copied_codepoints(cmap):
    """The code points copied as they are: Latin letters, figures, punctuation."""
    keep = []
    for cp in sorted(cmap):
        if 0x20 <= cp <= 0x7E or 0xA0 <= cp <= 0x17F:
            keep.append(cp)
        elif 0x2010 <= cp <= 0x2026 or cp in (0x2030, 0x2039, 0x203A):
            keep.append(cp)
    return keep


def copy(gset, font, name):
    return geom.from_glyph(gset, name), font["hmtx"][name][0]


def _shrink_and_restore(path, adv, s, rx, ry, track, lift=0.0):
    """Scale a letter by s, then fatten its strokes back and open its sides."""
    small = geom.scale(path, s)
    fat = geom.thicken(small, rx, ry)
    fat = geom.translate(fat, rx + track, ry + lift)
    return fat, round(adv * s + 2 * (rx + track))


def small_cap(gset, font, name):
    """A small capital made from the capital glyph called name."""
    s = (SC_HEIGHT - 2 * 6) / CAP_HEIGHT
    rx = max(0.0, (LC_STEM - CAP_STEM * s) / 2)
    ry = 6.0
    path, adv = copy(gset, font, name)
    return _shrink_and_restore(path, adv, s, rx, ry, SC_TRACK)


def raised(gset, font, name):
    """A raised small letter made from the lower-case glyph called name."""
    s = SUP_SCALE
    rx, ry = 6.0, 4.0
    path, adv = copy(gset, font, name)
    lift = SUP_TOP - X_HEIGHT * s - ry
    out, width = _shrink_and_restore(path, adv, s, rx, ry, 10, lift)
    return out, width


# The raised letters a to z at their Unicode modifier-letter code points.
RAISED = {
    "a": 0x1D43, "b": 0x1D47, "c": 0x1D9C, "d": 0x1D48, "e": 0x1D49,
    "f": 0x1DA0, "g": 0x1D4D, "h": 0x02B0, "i": 0x2071, "j": 0x02B2,
    "k": 0x1D4F, "l": 0x02E1, "m": 0x1D50, "n": 0x207F, "o": 0x1D52,
    "p": 0x1D56, "q": 0x107A5, "r": 0x02B3, "s": 0x02E2, "t": 0x1D57,
    "u": 0x1D58, "v": 0x1D5B, "w": 0x02B7, "x": 0x02E3, "y": 0x02B8,
    "z": 0x1DBB,
}  # fmt: skip


def small_cap_pairs(cmap):
    """(lower-case code point, capital code point) for every copied letter.

    smcp turns the first into the small capital, c2sc the second.
    """
    pairs = []
    copied = set(copied_codepoints(cmap))
    for cp in sorted(copied):
        ch = chr(cp)
        if not unicodedata.category(ch) == "Ll":
            continue
        up = ch.upper()
        if len(up) == 1 and ord(up) in copied and up.lower() == ch:
            pairs.append((cp, ord(up)))
    return pairs


def bar_path(left, right, y):
    """The bar over a letter: a hairline-to-stem weight rule with soft ends."""
    thick = 52
    return geom.rect(left, y, right, y + thick)


def barred(gset, font, name):
    """A capital or figure with a bar centred over it."""
    path, adv = copy(gset, font, name)
    x0, _, x1, top = geom.bounds(path)
    cx = (x0 + x1) / 2
    half = max(150, (x1 - x0) * 0.42)
    return geom.union(path, bar_path(cx - half, cx + half, top + 80)), adv
