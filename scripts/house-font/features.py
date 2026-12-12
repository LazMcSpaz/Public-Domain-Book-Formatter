"""The OpenType features of the house font, written as feature-file text.

- smcp: lower case to small capitals.
- c2sc: capitals to small capitals.
- ccmp: a capital or figure followed by U+0304 becomes one barred glyph.
- mark: U+0304 placed over the centre of a capital or figure (for an
  engine that does not apply ccmp, or a letter ccmp does not cover).
"""


ENCLOSE_X = -560  # the centre of the box drawn by signs.enclosing_square


def feature_text(smcp, c2sc, barred, bases, mark_anchor, enclose):
    """The feature file.

    smcp, c2sc: lists of (from glyph, to glyph).
    barred: list of (base glyph, barred glyph).
    bases: list of (glyph, anchor x, anchor y) for mark positioning.
    mark_anchor: (x, y) of the anchor on U+0304.
    enclose: (glyph, x, y): where U+20DE, the box, is centred on the triangle.
    """
    lines = ["languagesystem DFLT dflt;", "languagesystem latn dflt;", "languagesystem cyrl dflt;", ""]
    lines.append("feature smcp {")
    lines += [f"    sub {a} by {b};" for a, b in smcp]
    lines.append("} smcp;\n")
    lines.append("feature c2sc {")
    lines += [f"    sub {a} by {b};" for a, b in c2sc]
    lines.append("} c2sc;\n")
    lines.append("feature ccmp {")
    lines += [f"    sub {a} uni0304 by {b};" for a, b in barred]
    lines.append("    sub uni25B3 uni20DE by uni25B3_uni20DE;")
    lines.append("} ccmp;\n")
    mx, my = mark_anchor
    lines.append(f"markClass uni0304 <anchor {mx} {my}> @TOP;")
    lines.append(f"markClass uni20DE <anchor {ENCLOSE_X} 0> @BOX;\n")
    # One lookup per mark, so each lookup lists only the bases that have an
    # anchor for its mark. In one lookup every base needs an anchor for every
    # mark class; a missing one is left empty, and fontkit fails on it (A
    # followed by U+20DE, or the triangle followed by U+0304) where HarfBuzz
    # skips it. The anchors themselves are as they were.
    lines.append("feature mark {")
    lines.append("    lookup mark_bar {")
    for g, x, y in bases:
        lines.append(f"        pos base {g} <anchor {x} {y}> mark @TOP;")
    lines.append("    } mark_bar;")
    g, x, y = enclose
    lines.append("    lookup mark_box {")
    lines.append(f"        pos base {g} <anchor {x} {y}> mark @BOX;")
    lines.append("    } mark_box;")
    lines.append("} mark;\n")
    base_names = " ".join(sorted({g for g, _, _ in bases} | {b for _, b in barred}))
    lines.append("table GDEF {")
    lines.append(f"    GlyphClassDef [{base_names} uni25B3 uni25B3_uni20DE], , [uni0304 uni20DE], ;")
    lines.append("} GDEF;")
    return "\n".join(lines) + "\n"
