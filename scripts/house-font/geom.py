"""Shapes for the house font, as skia-pathops paths.

Every glyph is built as a path here, overlaps are removed, and the
result is drawn into a TrueType glyph. Coordinates are font units
(1000 to the em), y pointing up, baseline at 0.
"""

import math

import pathops
from fontTools.misc.roundTools import otRound
from fontTools.misc.transform import Transform
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen

OP = pathops.PathOp


def empty():
    return pathops.Path()


def union(*paths):
    paths = [p for p in paths if p is not None]
    if not paths:
        return empty()
    out = paths[0]
    for p in paths[1:]:
        out = pathops.op(out, p, OP.UNION, fix_winding=False)
    return out


def minus(a, *bs):
    for b in bs:
        a = pathops.op(a, b, OP.DIFFERENCE, fix_winding=False)
    return a


def intersect(a, b):
    return pathops.op(a, b, OP.INTERSECTION, fix_winding=False)


def polygon(points):
    """A closed straight-sided shape through the points, in order."""
    p = pathops.Path()
    pen = p.getPen()
    pen.moveTo(points[0])
    for pt in points[1:]:
        pen.lineTo(pt)
    pen.closePath()
    return p


def rect(x0, y0, x1, y1):
    return polygon([(x0, y0), (x0, y1), (x1, y1), (x1, y0)])


def ellipse(cx, cy, rx, ry, n=16):
    """An ellipse from n quadratic arcs (n=16 is within a unit at 1000 em)."""
    p = pathops.Path()
    pen = p.getPen()
    step = 2 * math.pi / n
    k = 1 / math.cos(step / 2)
    pen.moveTo((cx + rx, cy))
    for i in range(n):
        a0, a1 = i * step, (i + 1) * step
        am = (a0 + a1) / 2
        ctrl = (cx + rx * k * math.cos(am), cy + ry * k * math.sin(am))
        end = (cx + rx * math.cos(a1), cy + ry * math.sin(a1))
        pen.qCurveTo(ctrl, end)
    pen.closePath()
    return p


def circle(cx, cy, r):
    return ellipse(cx, cy, r, r)


def ring(cx, cy, r_out, r_in):
    return minus(circle(cx, cy, r_out), circle(cx, cy, r_in))


def bar(p0, p1, w0, w1=None):
    """A straight stroke from p0 to p1, w0 wide at p0 and w1 wide at p1."""
    w1 = w0 if w1 is None else w1
    (x0, y0), (x1, y1) = p0, p1
    dx, dy = x1 - x0, y1 - y0
    n = math.hypot(dx, dy) or 1
    nx, ny = -dy / n, dx / n
    return polygon(
        [
            (x0 + nx * w0 / 2, y0 + ny * w0 / 2),
            (x1 + nx * w1 / 2, y1 + ny * w1 / 2),
            (x1 - nx * w1 / 2, y1 - ny * w1 / 2),
            (x0 - nx * w0 / 2, y0 - ny * w0 / 2),
        ]
    )


def transform(path, t):
    """The path moved by a fontTools Transform."""
    out = pathops.Path()
    path.draw(TransformPen(out.getPen(), t))
    return out


def translate(path, dx, dy):
    return transform(path, Transform(1, 0, 0, 1, dx, dy))


def scale(path, sx, sy=None, cx=0, cy=0):
    sy = sx if sy is None else sy
    t = Transform().translate(cx, cy).scale(sx, sy).translate(-cx, -cy)
    return transform(path, t)


def rotate(path, degrees, cx=0, cy=0):
    t = Transform().translate(cx, cy).rotate(math.radians(degrees)).translate(-cx, -cy)
    return transform(path, t)


def mirror_x(path, cx):
    return transform(path, Transform(-1, 0, 0, 1, 2 * cx, 0))


def from_glyph(glyph_set, name):
    """A glyph of another font, components flattened, as a path."""
    rec = DecomposingRecordingPen(glyph_set)
    glyph_set[name].draw(rec)
    p = pathops.Path()
    rec.replay(p.getPen())
    return p


def thicken(path, rx, ry, steps=16):
    """Fatten every stroke: rx more on each side across, ry up and down.

    The union of the shape moved round an ellipse of radii rx and ry is
    a good stand-in for an outline offset, and it keeps the corners.
    """
    if rx <= 0 and ry <= 0:
        return path
    parts = [path]
    for i in range(steps):
        a = 2 * math.pi * i / steps
        parts.append(translate(path, rx * math.cos(a), ry * math.sin(a)))
    return clean(union(*parts))


def bounds(path):
    return path.bounds  # (xMin, yMin, xMax, yMax)


def clean(path):
    """Overlaps removed, contours turned the TrueType way, points rounded."""
    rounded = pathops.Path()
    pen = rounded.getPen()
    rec = DecomposingRecordingPen(None)
    path.draw(rec)
    for op, pts in rec.value:
        getattr(pen, op)(*[pt if pt is None else (otRound(pt[0]), otRound(pt[1])) for pt in pts])
    return pathops.simplify(rounded, fix_winding=True, keep_starting_points=False)


def tt_glyph(path):
    """A TrueType glyph from a path (overlaps removed first)."""
    pen = TTGlyphPen(None)
    clean(path).draw(pen)
    g = pen.glyph()
    g.recalcBounds(None)
    return g
