"""The Sanskrit letters Libre Caslon Text lacks, built from its own parts.

Caslon draws ḍ ḥ ṅ ṛ ṣ ṭ and ā ī ū ś ñ, but not ṇ ṃ ḷ ṝ ḹ ṁ. Each is put
together here the way Caslon puts together its own accented letters: its
base letter, with its own dot below, dot above or bar (macron) placed where
Caslon places them. A mark below sits under the middle of the letter's ink,
as Caslon sets its comma below (Ņ ņ Ļ ļ); a mark over a letter Caslon already
accents (ṛ, Ṛ) is centred on Caslon's own mark.

Each returns (path, advance), and its capital comes with it, so the small
capitals are made from the capitals as every other one is.
"""

import geom

# code point: (base glyph, [(mark glyph, centre x, rise)]). The centre is
# where the mark's middle goes; None means the middle of the base's ink.
# The rise lifts a mark drawn for x-height over a taller letter.
LETTERS = {
    0x1E47: ("n", [("dotbelow", 310, 0)]),  # ṇ  (ņ's comma sits at 310)
    0x1E46: ("N", [("dotbelow", 441, 0)]),  # Ṇ  (Ņ's comma at 441)
    0x1E43: ("m", [("dotbelow", None, 0)]),  # ṃ
    0x1E42: ("M", [("dotbelow", None, 0)]),  # Ṃ
    0x1E37: ("l", [("dotbelow", 145, 0)]),  # ḷ  (ļ's comma at 145)
    0x1E36: ("L", [("dotbelow", 344, 0)]),  # Ḷ  (Ļ's comma at 344)
    0x1E5D: ("uni1E5B", [("macron", 185, 0)]),  # ṝ: Caslon's ṛ, with its bar
    0x1E5C: ("uni1E5A", [("macron.cap", 376, 0)]),  # Ṝ: Caslon's Ṛ, with its bar
    0x1E39: ("l", [("dotbelow", 145, 0), ("macron.cap", 145, 0)]),  # ḹ: over the ascender
    0x1E38: ("L", [("dotbelow", 344, 0), ("macron.cap", 200, 0)]),  # Ḹ: over the stem
    0x1E41: ("m", [("dotaccent", 469, 0)]),  # ṁ  (as ṅ sits on n)
    0x1E40: ("M", [("dotaccent.cap", None, 0)]),  # Ṁ
}


def letters(gset, font):
    """{code point: (path, advance)} for the letters above."""
    out = {}
    for cp, (base, marks) in LETTERS.items():
        path = geom.from_glyph(gset, base)
        adv = font["hmtx"][base][0]
        x0, _, x1, _ = geom.bounds(path)
        for mark, centre, rise in marks:
            m = geom.from_glyph(gset, mark)
            mx0, _, mx1, _ = geom.bounds(m)
            at = (x0 + x1) / 2 if centre is None else centre
            path = geom.union(path, geom.translate(m, at - (mx0 + mx1) / 2, rise))
        out[cp] = (path, adv)
    return out
