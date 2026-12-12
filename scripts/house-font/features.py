"""The OpenType features of the house font, written as feature-file text.

- smcp: lower case to small capitals.
- c2sc: capitals to small capitals.
- ccmp: a capital or figure followed by U+0304 becomes one barred glyph; a
  letter followed by U+0304, U+0323 or U+0307 becomes one letter
  (marks.py).
- mark: U+0304 placed over the centre of a capital or figure (for an
  engine that does not apply ccmp, or a letter ccmp does not cover).

A letter and its mark under smcp or c2sc: those lookups run before ccmp
(fontkit applies a stage's lookups in the order they are listed), so each
starts with a lookup of its own that turns the pair straight into the
letter's small capital, where it has one.
"""


ENCLOSE_X = -560  # the centre of the box drawn by signs.enclosing_square


def feature_text(smcp, c2sc, barred, bases, mark_anchor, enclose, marked=(), marked_sc=((), ())):
    """The feature file.

    smcp, c2sc: lists of (from glyph, to glyph).
    barred: list of (base glyph, barred glyph).
    marked: list of ([glyphs], glyph): a letter and its marks, and the one
      glyph ccmp makes of them.
    marked_sc: (for smcp, for c2sc), each a list of ([glyphs], small capital).
    bases: list of (glyph, anchor x, anchor y) for mark positioning.
    mark_anchor: (x, y) of the anchor on U+0304.
    enclose: (glyph, x, y): where U+20DE, the box, is centred on the triangle.
    """
    lines = ["languagesystem DFLT dflt;", "languagesystem latn dflt;", "languagesystem cyrl dflt;", ""]
    sc_smcp, sc_c2sc = marked_sc
    lines.append("feature smcp {")
    lines += _lookup("smcp_marked", sc_smcp)
    lines += [f"    sub {a} by {b};" for a, b in smcp]
    lines.append("} smcp;\n")
    lines.append("feature c2sc {")
    lines += _lookup("c2sc_marked", sc_c2sc)
    lines += [f"    sub {a} by {b};" for a, b in c2sc]
    lines.append("} c2sc;\n")
    lines.append("feature ccmp {")
    lines += [f"    sub {a} uni0304 by {b};" for a, b in barred]
    lines.append("    sub uni25B3 uni20DE by uni25B3_uni20DE;")
    lines += [f"    sub {' '.join(seq)} by {b};" for seq, b in marked]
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
    marks = " ".join(sorted({"uni0304", "uni20DE"} | {g for seq, _ in marked for g in seq[1:]}))
    lines.append(f"    GlyphClassDef [{base_names} uni25B3 uni25B3_uni20DE], , [{marks}], ;")
    lines.append("} GDEF;")
    return "\n".join(lines) + "\n"


def _lookup(name, subs):
    """A named lookup of ligature substitutions, or nothing when there are none."""
    if not subs:
        return []
    out = [f"    lookup {name} {{"]
    out += [f"        sub {' '.join(seq)} by {b};" for seq, b in subs]
    out.append(f"    }} {name};")
    return out
