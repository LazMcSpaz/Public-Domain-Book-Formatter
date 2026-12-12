"""Build the Libri Vetus House font.

    python3 scripts/house-font/build.py [--out <file.ttf>]

Writes public/fonts/libri-vetus-house/LibriVetusHouse-Regular.ttf from the
outlines and rules in this folder. Building twice gives the same bytes.
How to install the libraries it needs is in this folder's CLAUDE.md.
"""

import argparse
import io
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from fontTools.feaLib.builder import addOpenTypeFeaturesFromString  # noqa: E402
from fontTools.fontBuilder import FontBuilder  # noqa: E402

import caslon  # noqa: E402
import features  # noqa: E402
import geom  # noqa: E402
import marks  # noqa: E402
import russian  # noqa: E402
import sanskrit  # noqa: E402
import signs  # noqa: E402

ROOT = HERE.parents[1]
OUT = ROOT / "public/fonts/libri-vetus-house/LibriVetusHouse-Regular.ttf"
FAMILY = "Libri Vetus House"
VERSION = "1.000"
# Fixed timestamps, so a rebuild gives the same file (1 Jan 2026, in the
# seconds-since-1904 the head table counts in).
TIMESTAMP = 3849984000

COPYRIGHT = (
    "Copyright 2026 The Libri Vetus House Project Authors. "
    "Letters built from Libre Caslon Text, "
    "Copyright 2012 The Libre Caslon Text Project Authors "
    "(https://github.com/impallari/Libre-Caslon-Text)."
)
LICENSE = (
    "This Font Software is licensed under the SIL Open Font License, Version 1.1. "
    "This license is available with a FAQ at: https://openfontlicense.org"
)

# The signs of the brief: code point, glyph name, how it is made.
# A traced sign is read from outlines/<name>.json when that file exists,
# and drawn by its rule (or a placeholder square) until it does.
SIGNS = [
    (0x25B3, "uni25B3", signs.triangle),
    (0x26E4, "uni26E4", signs.pentagram),
    (0x2721, "uni2721", signs.hexagram),
    (0x5350, "uni5350", lambda: signs.svastika(True)),
    (0x534D, "uni534D", lambda: signs.svastika(True, dots=True)),  # stand-in, leaf 569
    (0x2625, "uni2625", signs.ankh),
    (0x2299, "uni2299", signs.circle_point),
    (0x29B6, "uni29B6", signs.circle_bar),
    (0x2715, "uni2715", signs.saltire),
    (0x271A, "uni271A", signs.cube_cross),
    (0x2720, "uni2720", signs.maltese_cross),
    (0x2CE8, "uni2CE8", "tau_rho"),
    (0x2228, "uni2228", "wedge"),
    (0x1308B, "u1308B", signs.placeholder),  # traced: outlines/u1308B.json
    (0x0950, "uni0950", signs.placeholder),  # traced: outlines/uni0950.json
    (0x27B0, "uni27B0", signs.placeholder),  # traced: outlines/uni27B0.json
    (0x2B2D, "uni2B2D", signs.ru),
    (0x20DE, "uni20DE", signs.enclosing_square),
    # Part 2: the signs that printed in Cardo, now drawn ahead of it.
    (0x2295, "uni2295", signs.circle_cross),
    (0x2297, "uni2297", signs.circle_saltire),
    (0x2234, "uni2234", "therefore"),
    (0x221E, "uni221E", signs.infinity),
    (0x2132, "uni2132", "turned_f"),
    (0x2032, "uni2032", signs.prime),
    (0x2192, "uni2192", "arrow"),
]

# Letters and figures that take a precomposed barred glyph.
BARRED_BASES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"

# Glyphs added after part 2 (a letter and its dot or bar, and the two marks),
# numbered after the rest so no glyph a book already prints is renumbered.
LATER = set()


def collect():
    """Every glyph: name -> (path, advance), and the cmap and features."""
    font, gset, cmap = caslon.load()
    glyphs, cmap_out = {}, {}

    # Libre Caslon Text's own letters, figures and punctuation, as they are.
    for cp in caslon.copied_codepoints(cmap):
        name = cmap[cp]
        if name not in glyphs:
            glyphs[name] = caslon.copy(gset, font, name)
        cmap_out[cp] = name

    # Letters drawn here from Caslon's parts: the Sanskrit letters it lacks,
    # and the Russian alphabet.
    drawn = {}
    for cp, glyph in [*sanskrit.letters(gset, font).items(), *russian.alphabet(gset, font).items()]:
        name = f"uni{cp:04X}"
        glyphs[name] = drawn[name] = glyph
        cmap_out[cp] = name

    # Small capitals, for every letter with a capital, made from the capital.
    smcp, c2sc = [], []
    for lower, upper in caslon.small_cap_pairs(cmap, [int(n[3:], 16) for n in drawn]):
        lname, uname = cmap_out[lower], cmap_out[upper]
        sc = lname + ".sc"
        glyphs[sc] = caslon.small_cap_from(*drawn[uname]) if uname in drawn else caslon.small_cap(gset, font, uname)
        smcp.append((lname, sc))
        c2sc.append((uname, sc))
    for upper in caslon.lone_capitals(cmap, [int(n[3:], 16) for n in drawn]):
        uname = cmap_out[upper]
        glyphs[uname + ".sc"] = caslon.small_cap_from(*drawn[uname]) if uname in drawn else caslon.small_cap(gset, font, uname)
        c2sc.append((uname, uname + ".sc"))
    glyphs["ampersand.sc"] = caslon.small_cap(gset, font, "ampersand")
    smcp.append(("ampersand", "ampersand.sc"))
    c2sc.append(("ampersand", "ampersand.sc"))
    # Small letters with no capital of their own: ß, the ligatures, and the rest.
    for cp, caps in sorted(caslon.SMALL_CAP_AS.items()):
        lname = cmap[cp]
        if len(caps) == 1:
            smcp.append((lname, caps[0].lower() + ".sc"))
            continue
        sc = lname + ".sc"
        glyphs[sc] = caslon.small_cap_run(gset, font, caps, {})
        smcp.append((lname, sc))
    # Title-case digraphs: the small capital of the digraph, under both.
    for cp, lower in sorted(caslon.TITLE_CASE.items()):
        smcp.append((cmap[cp], cmap[lower] + ".sc"))
        c2sc.append((cmap[cp], cmap[lower] + ".sc"))

    # Raised letters.
    for letter, cp in caslon.RAISED.items():
        name = f"uni{cp:04X}" if cp <= 0xFFFF else f"u{cp:05X}"
        glyphs[name] = caslon.raised(gset, font, letter)
        cmap_out[cp] = name

    # The signs.
    for cp, name, rule in SIGNS:
        if isinstance(rule, str):  # drawn from Caslon's parts
            glyphs[name] = getattr(signs, rule)(gset, font)
        else:
            glyphs[name] = signs.load_traced(name) or rule()
        cmap_out[cp] = name
    glyphs["uni25B3_uni20DE"] = signs.boxed_triangle()

    # The bar: a mark of its own, and a barred glyph for each base.
    glyphs["uni0304"] = signs.macron_mark()
    cmap_out[0x0304] = "uni0304"
    barred, bases = [], []
    for ch in BARRED_BASES:
        base = cmap[ord(ch)]
        bname = base + ".bar"
        glyphs[bname] = caslon.barred(gset, font, base, signs.BAR_Y, signs.BAR_THICK)
        barred.append((base, bname))
        path, adv = glyphs[base]
        x0, _, x1, top = geom.bounds(path)
        bases.append((base, round((x0 + x1) / 2), round(max(top, signs.CAP))))

    # A letter and the mark typed after it (U+0304, U+0323, U+0307), set as
    # one letter: the font's own where it has one, else drawn in marks.py.
    for mark in (0x0307, 0x0323):
        glyphs[f"uni{mark:04X}"] = marks.lone_mark(gset, mark)
        cmap_out[mark] = f"uni{mark:04X}"
        LATER.add(f"uni{mark:04X}")
    marked, new = marks.sequences(cmap_out, cmap)
    for name, ch, mark in new:
        glyphs[name] = marks.composed(gset, font, ch, mark)
        LATER.add(name)
    # The same pairs under smcp and c2sc, straight to the small capital of
    # the letter they make, where it has one.
    to_smcp, to_c2sc = dict(smcp), dict(c2sc)
    marked_smcp = [(seq, to_smcp[g]) for seq, g in marked if g in to_smcp]
    marked_c2sc = [(seq, to_c2sc[g]) for seq, g in marked if g in to_c2sc and g not in to_smcp]

    tri = geom.bounds(glyphs["uni25B3"][0])
    enclose = ("uni25B3", round((tri[0] + tri[2]) / 2), 0)
    fea = features.feature_text(
        smcp, c2sc, barred, bases, (0, signs.CAP), enclose, marked, (marked_smcp, marked_c2sc)
    )
    return font, glyphs, cmap_out, fea


def build():
    src, glyphs, cmap, fea = collect()
    # A book embeds the font whole and its pages name each glyph by number, so
    # a glyph a book prints keeps its number: the glyphs added after part 2
    # come after the others instead of being sorted in among them.
    first = sorted(n for n in glyphs if n != ".notdef" and n not in LATER)
    order = [".notdef"] + first + sorted(LATER)
    notdef = signs.placeholder()
    tt = {".notdef": geom.tt_glyph(notdef[0])}
    metrics = {".notdef": (notdef[1], 0)}
    for name in order[1:]:
        path, adv = glyphs[name]
        g = geom.tt_glyph(path)
        tt[name] = g
        metrics[name] = (adv, getattr(g, "xMin", 0) if g.numberOfContours else 0)

    fb = FontBuilder(src["head"].unitsPerEm, isTTF=True)
    fb.font.recalcTimestamp = False
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(tt)
    fb.setupHorizontalMetrics(metrics)
    hh = src["hhea"]
    fb.setupHorizontalHeader(ascent=hh.ascent, descent=hh.descent, lineGap=hh.lineGap)
    fb.setupNameTable(
        {
            "copyright": COPYRIGHT,
            "familyName": FAMILY,
            "styleName": "Regular",
            "uniqueFontIdentifier": f"{VERSION};LibriVetusHouse-Regular",
            "fullName": f"{FAMILY} Regular",
            "version": f"Version {VERSION}",
            "psName": "LibriVetusHouse-Regular",
            "licenseDescription": LICENSE,
            "licenseInfoURL": "https://openfontlicense.org",
        }
    )
    o = src["OS/2"]
    fb.setupOS2(
        sTypoAscender=o.sTypoAscender,
        sTypoDescender=o.sTypoDescender,
        sTypoLineGap=o.sTypoLineGap,
        usWinAscent=o.usWinAscent,
        usWinDescent=o.usWinDescent,
        sCapHeight=o.sCapHeight,
        sxHeight=o.sxHeight,
        usWeightClass=400,
        fsType=0,
        fsSelection=o.fsSelection,
        achVendID="LVHF",
        version=4,
    )
    p = src["post"]
    fb.setupPost(underlinePosition=p.underlinePosition, underlineThickness=p.underlineThickness)
    fb.setupHead(unitsPerEm=src["head"].unitsPerEm, created=TIMESTAMP, modified=TIMESTAMP, fontRevision=float(VERSION))
    addOpenTypeFeaturesFromString(fb.font, fea)
    fb.font["head"].created = TIMESTAMP
    fb.font["head"].modified = TIMESTAMP
    buf = io.BytesIO()
    fb.font.save(buf)
    return buf.getvalue()


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", default=str(OUT))
    args = ap.parse_args()
    data = build()
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(data)
    print(f"wrote {out} ({len(data)} bytes)")


if __name__ == "__main__":
    main()
