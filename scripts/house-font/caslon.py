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
SC_STEM = 84

# Raised letters: the lower case made smaller, standing at cap height.
SUP_SCALE = 0.60
SUP_TOP = CAP_HEIGHT + 10


def load():
    font = TTFont(CASLON)
    return font, font.getGlyphSet(), font.getBestCmap()


def copied_codepoints(cmap):
    """The code points copied as they are: figures, punctuation and every Latin letter.

    Every letter Libre Caslon Text draws comes along (part 2: the Sanskrit
    letters with dots, the other accented letters, the ligatures), so a heading
    set in the house small capitals finds each of them here. Its one Greek
    letter, mu, stays out: Greek is Cardo's.
    """
    keep = []
    for cp in sorted(cmap):
        if 0x20 <= cp <= 0x7E or 0xA0 <= cp <= 0x17F:
            keep.append(cp)
        elif 0x2010 <= cp <= 0x2026 or cp in (0x2030, 0x2039, 0x203A):
            keep.append(cp)
        elif unicodedata.category(chr(cp)).startswith("L") and "LATIN" in unicodedata.name(chr(cp), ""):
            keep.append(cp)
        elif cp in MODIFIERS:
            keep.append(cp)
    return keep


# The modifier letters Caslon draws (apostrophe, circumflex, caron): letters to
# Unicode, marks to a reader, with no case and so no small capital.
MODIFIERS = (0x02BC, 0x02C6, 0x02C7)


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
    return small_cap_from(*copy(gset, font, name))


def small_cap_from(path, adv):
    """A small capital made from a capital drawn here (a path and its advance)."""
    ry = 3.0
    s = (SC_HEIGHT - 2 * ry) / CAP_HEIGHT
    # Stems and hairlines a little under the lower case's (93 and 40):
    # set solid, small capitals read darker than lower case of the same
    # stem, judged by eye on the specimen.
    rx = max(0.0, (SC_STEM - CAP_STEM * s) / 2)
    return _shrink_and_restore(path, adv, s, rx, ry, SC_TRACK)


def small_cap_run(gset, font, names, glyphs):
    """One glyph holding the small capitals of several letters side by side.

    For a letter whose small capital is two (ß is SS) or a ligature of two or
    three (ﬁ is FI). One glyph, not a one-to-many substitution, so it copies
    out of a PDF as the letter it came from. names: capital glyph names, or
    glyphs already drawn (looked up in glyphs).
    """
    out, x = geom.empty(), 0
    for name in names:
        path, adv = glyphs[name] if name in glyphs else small_cap(gset, font, name)
        out = geom.union(out, geom.translate(path, x, 0))
        x += adv
    return out, x


def raised(gset, font, name):
    """A raised small letter made from the lower-case glyph called name."""
    s = SUP_SCALE
    rx, ry = 4.0, 3.0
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


def small_cap_pairs(cmap, extra=()):
    """(lower-case code point, capital code point) for every copied letter.

    smcp turns the first into the small capital, c2sc the second. extra: more
    code points the font carries (letters drawn here, not copied).
    """
    pairs = []
    copied = set(copied_codepoints(cmap)) | set(extra)
    for cp in sorted(copied):
        ch = chr(cp)
        if not unicodedata.category(ch) == "Ll":
            continue
        up = ch.upper()
        # A letter that is its own capital (kra) is not a pair: it is in SMALL_CAP_AS.
        if len(up) == 1 and up != ch and ord(up) in copied and up.lower() == ch:
            pairs.append((cp, ord(up)))
    return pairs


def lone_capitals(cmap, extra=()):
    """Capitals whose small letter is not one character (İ is i and a dot):
    c2sc still turns each into its own small capital."""
    copied = set(copied_codepoints(cmap)) | set(extra)
    paired = {up for _, up in small_cap_pairs(cmap, extra)}
    return [cp for cp in sorted(copied) if unicodedata.category(chr(cp)) == "Lu" and cp not in paired]


# Small letters with no capital of their own in Caslon, and the small capital
# each takes: the glyph names of the capitals it is set as.
SMALL_CAP_AS = {
    0x00DF: ("S", "S"),  # ß: SS, as German sets it in capitals
    0x0131: ("I",),  # dotless i
    0x0237: ("J",),  # dotless j
    0x0138: ("K",),  # kra, which is its own capital: drawn as a small K
    0x0149: ("apostrophe", "N"),  # ŉ
    0xFB00: ("F", "F"),
    0xFB01: ("F", "I"),
    0xFB02: ("F", "L"),
    0xFB03: ("F", "F", "I"),
    0xFB04: ("F", "F", "L"),
    0xFB06: ("S", "T"),
}

# Title-case digraphs (Dž, Lj, Nj, Dz): under both features, the small capital
# of the digraph whose small letter is given.
TITLE_CASE = {0x01C5: 0x01C6, 0x01C8: 0x01C9, 0x01CB: 0x01CC, 0x01F2: 0x01F3}


def barred(gset, font, name, bar_y, thick):
    """A capital or figure with a bar centred over it.

    The Glossary (leaves 121, 170, 224, 376) sets the bar over a letter about
    as wide as the letter, and over a run of figures as one unbroken rule:
    so a figure's bar runs the full width of the figure and joins its
    neighbour's. Measured again in part 2 on eight letters (leaves 121, 170,
    198, 248, 320, 360, 376, 387): the bar spans 82% to 108% of the letter's
    ink, 96% on average, centred. Drawn at 86% (at least 320 units), within
    that; the specimen sets it beside a bar of 60% for the owner to rule.
    """
    path, adv = copy(gset, font, name)
    x0, _, x1, _ = geom.bounds(path)
    if name in FIGURES:
        left, right = 0, adv
    else:
        cx, half = (x0 + x1) / 2, max(160, (x1 - x0) * 0.43)
        left, right = cx - half, cx + half
    return geom.union(path, geom.rect(left, bar_y, right, bar_y + thick)), adv


FIGURES = {"zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"}
