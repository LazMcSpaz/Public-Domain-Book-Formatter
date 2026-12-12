"""A letter and the mark typed after it, set as one letter.

A transliteration is sometimes typed as the plain letter followed by a
combining mark: n then U+0323 for ṇ, a then U+0304 for ā, m then U+0307 for
ṁ. The engine sends such a pair to the house font whole (core's
`isMarkedLetter`), and the font's ccmp feature turns it into one glyph: the
letter the font already has where there is one (Caslon's ā, ḍ, ṅ, and the
Sanskrit letters of sanskrit.py), and otherwise a letter put together here
from Caslon's letter and its own mark. pdf-lib draws the glyphs a layout
gives it and ignores where mark positioning would move a mark, so a pair
prints right only when ccmp makes it one glyph.

A capital or figure followed by U+0304 is not here: that is a barred letter
(caslon.barred), as the Glossary prints its numerals, and it stays so.

The two marks are also in the cmap on their own (U+0323, U+0307), with no
advance and drawn to the left of their origin, over or under the letter
before them, for a reader that does not apply ccmp.
"""

import unicodedata

import geom

# The marks: code point -> (Caslon's mark for a short letter, for a tall one).
# dotbelow serves both: nothing hangs from the baseline but a descender.
MARKS = {
    0x0304: ("macron", "macron.cap"),
    0x0307: ("dotaccent", "dotaccent.cap"),
    0x0323: ("dotbelow", "dotbelow"),
}
ABOVE = (0x0304, 0x0307)

# Measured off Libre Caslon Text Regular: the top of its short lower case
# (o, x with overshoot) and of its capitals. Caslon sets each mark above a
# letter at a fixed gap over these, and the gaps are kept here.
LC_TOP = 540
CAP_TOP = 770
# A letter whose ink under a mark stands higher than this takes the mark
# drawn for capitals (an ascender, t's top, f's hook).
TALL = LC_TOP + 30
# The gap Caslon leaves under its dot below (its top at -127, a round
# letter's foot at -10), kept under a descender too.
BELOW_GAP = 117
# Where a lone mark is drawn, left of its origin: over the middle of a
# lower-case letter of average width (n is 611 units).
LONE_CENTRE = -300

# Letters whose dot over them is their own (i, j): the mark goes on the
# dotless form instead, as Caslon's ī does.
DOTLESS = {"i": "dotlessi", "j": "uni0237"}

LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"


def pairs():
    """Every (letter, mark) the font sets as one: A to Z and a to z with the
    dot below and the dot above, a to z with the bar. Sorted."""
    out = []
    for ch in LETTERS:
        for mark in sorted(MARKS):
            if mark == 0x0304 and ch.isupper():
                continue  # a barred capital: caslon.barred
            out.append((ch, mark))
    return out


def _ink_in(path, x0, x1):
    """The base's ink between x0 and x1: (bottom, top), or None if there is none."""
    strip = geom.rect(x0, -2000, x1, 2000)
    part = geom.intersect(path, strip)
    if part.area == 0:
        return None
    b = geom.bounds(part)
    return b[1], b[3]


def _foot_centre(path):
    """The middle of a letter's foot: its ink from just under the baseline to
    the first 60 units up, where a dot below is hung."""
    band = geom.intersect(path, geom.rect(-2000, -20, 2000, 60))
    x0, _, x1, _ = geom.bounds(band if band.area else path)
    return (x0 + x1) / 2


def composed(gset, font, ch, mark):
    """(path, advance) of the letter ch with the mark under or over it.

    Above: the mark centred over the letter's ink, at Caslon's height for a
    short letter (as ā ė), or at its height over a capital, lifted to keep the
    same gap over the letter's top (an ascender). Below: the dot under
    the middle of the letter's foot, at Caslon's height (as ḍ ṣ), dropped
    under a descender with the same gap.
    """
    gname = font.getBestCmap()[ord(ch)]
    base = DOTLESS.get(ch, gname) if mark in ABOVE else gname
    path = geom.from_glyph(gset, base)
    adv = font["hmtx"][gname][0]
    bx0, _, bx1, _ = geom.bounds(path)
    short, tall = MARKS[mark]
    if mark in ABOVE:
        centre = (bx0 + bx1) / 2
        m = geom.from_glyph(gset, short)
        my0 = geom.bounds(m)[1]
        # Over the whole letter, an ascender beside the mark included (ḃ ḋ
        # ḣ as Unicode's own charts draw them).
        top = geom.bounds(path)[3]
        if ch.islower() and top <= TALL:
            gap, name = my0 - LC_TOP, short
        else:
            name = tall
            gap = geom.bounds(geom.from_glyph(gset, tall))[1] - CAP_TOP
        m = geom.from_glyph(gset, name)
        mx0, my0, mx1, _ = geom.bounds(m)
        lift = max(0, top + gap - my0)
        m = geom.translate(m, centre - (mx0 + mx1) / 2, lift)
    else:
        centre = _foot_centre(path)
        m = geom.from_glyph(gset, short)
        mx0, _, mx1, my1 = geom.bounds(m)
        half = (mx1 - mx0) / 2
        ink = _ink_in(path, centre - half, centre + half)
        bottom = ink[0] if ink else 0
        drop = min(0, bottom - BELOW_GAP - my1)
        m = geom.translate(m, centre - (mx0 + mx1) / 2, drop)
    return geom.union(path, m), adv


def lone_mark(gset, mark):
    """(path, 0): the mark alone, no advance, its middle at LONE_CENTRE."""
    m = geom.from_glyph(gset, MARKS[mark][0])
    mx0, _, mx1, _ = geom.bounds(m)
    return geom.translate(m, LONE_CENTRE - (mx0 + mx1) / 2, 0), 0


def glyph_name(ch, mark, cmap_out, cmap):
    """The glyph a pair becomes: the font's own letter when it has one (its
    precomposed form, by Unicode's composition), else a new one named for the
    pair. The second value says whether it must be drawn here."""
    one = unicodedata.normalize("NFC", ch + chr(mark))
    if len(one) == 1 and ord(one) in cmap_out:
        return cmap_out[ord(one)], False
    return f"{cmap[ord(ch)]}_uni{mark:04X}", True


# ṝ and ḹ typed with both marks after r or l, or with the bar after ṛ or ḷ:
# each becomes the letter sanskrit.py draws.
TWO_MARKS = {
    0x1E5D: ("r", 0x1E5B),  # ṝ: r, or ṛ
    0x1E5C: ("R", 0x1E5A),  # Ṝ
    0x1E39: ("l", 0x1E37),  # ḹ
    0x1E38: ("L", 0x1E36),  # Ḹ
}


def sequences(cmap_out, cmap):
    """Every sequence ccmp turns into one glyph for a pair, as
    ([glyph names], glyph), and the new glyphs to draw as [(name, ch, mark)]."""
    subs, new = [], []
    for ch, mark in pairs():
        name, draw = glyph_name(ch, mark, cmap_out, cmap)
        subs.append(([cmap[ord(ch)], f"uni{mark:04X}"], name))
        if draw:
            new.append((name, ch, mark))
    for target, (plain, dotted) in sorted(TWO_MARKS.items()):
        t = cmap_out[target]
        subs.append(([cmap[ord(plain)], "uni0323", "uni0304"], t))
        subs.append(([cmap_out[dotted], "uni0304"], t))
    return subs, new
