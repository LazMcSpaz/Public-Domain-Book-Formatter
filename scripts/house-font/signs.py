"""The signs, drawn by rule.

Regular geometric signs are drawn here from measurements taken off the
page that prints each one (the proportions are noted beside each). The
irregular ones are traced: their outlines are kept in outlines/*.json
and read by load_traced().

Every sign returns (path, advance width). Sizes are font units.
"""

import json
import math
from pathlib import Path

import geom

HERE = Path(__file__).resolve().parent
OUTLINES = HERE / "outlines"

CAP = 770  # cap height of the house face
STROKE = 64  # an outline sign's stroke: between hairline (40) and stem (93)
SIDE = 60  # side bearing


def _fit(path, adv=None):
    """Give a path even side bearings."""
    x0, _, x1, _ = geom.bounds(path)
    path = geom.translate(path, SIDE - x0, 0)
    return path, adv if adv is not None else round(x1 - x0 + 2 * SIDE)


def _star_points(cx, cy, r_out, r_in, n, start=90):
    pts = []
    for i in range(2 * n):
        r = r_out if i % 2 == 0 else r_in
        a = math.radians(start + 180 * i / n)
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def triangle():
    """△ an outline triangle standing on the baseline, cap high."""
    h, w = CAP, CAP * 1.155  # equilateral
    outer = geom.polygon([(0, 0), (w / 2, h), (w, 0)])
    # Inset by the stroke: the inner triangle's incentre matches.
    r_in = h / 3
    k = (r_in - STROKE) / r_in
    inner = geom.scale(outer, k, k, w / 2, r_in)
    return _fit(geom.minus(outer, inner))


def pentagram():
    """⛤ a five-pointed star drawn in outline, point up, inside a circle."""
    cx, cy, r = 0, CAP / 2, CAP / 2 + 20
    ringed = geom.ring(cx, cy, r, r - STROKE * 0.8)
    pts = [(cx + r * math.cos(math.radians(90 + 144 * i)),
            cy + r * math.sin(math.radians(90 + 144 * i))) for i in range(5)]  # fmt: skip
    lines = [geom.bar(pts[i], pts[(i + 1) % 5], STROKE * 0.8) for i in range(5)]
    return _fit(geom.intersect(geom.union(ringed, *lines), geom.circle(cx, cy, r)))


def hexagram():
    """✡ two interlaced outline triangles."""
    cx, cy, r = 0, CAP / 2, CAP / 2 + 40

    def tri(start):
        pts = [(cx + r * math.cos(math.radians(start + 120 * i)),
                cy + r * math.sin(math.radians(start + 120 * i))) for i in range(3)]  # fmt: skip
        outer = geom.polygon(pts)
        k = (r / 2 - STROKE * 0.8) / (r / 2)
        return geom.minus(outer, geom.scale(outer, k, k, cx, cy))

    return _fit(geom.union(tri(90), tri(-90)))


def svastika(facing_right=True):
    """卐 or 卍: a cross whose arms turn at right angles."""
    s = CAP
    w = STROKE * 1.4
    c = s / 2
    parts = [geom.rect(c - w / 2, 0, c + w / 2, s), geom.rect(0, c - w / 2, s, c + w / 2)]
    # 卐 (U+5350): the top arm turns right, the right arm down, and so on.
    parts += [
        geom.rect(c - w / 2, s - w, s, s),
        geom.rect(s - w, 0, s, c + w / 2),
        geom.rect(0, 0, c + w / 2, w),
        geom.rect(0, c - w / 2, w, s),
    ]
    p = geom.union(*parts)
    if not facing_right:
        p = geom.mirror_x(p, c)
    return _fit(p)


def circle_point():
    """⊙ a circle with a point at its centre."""
    r = CAP / 2
    p = geom.union(geom.ring(0, r, r, r - STROKE), geom.circle(0, r, STROKE * 1.1))
    return _fit(p)


def circle_bar():
    """⦶ a circle crossed by an upright bar."""
    r = CAP / 2
    p = geom.union(geom.ring(0, r, r, r - STROKE), geom.rect(-STROKE / 2, 0, STROKE / 2, CAP))
    return _fit(p)


def saltire():
    """✕ a heavy diagonal cross."""
    s = CAP * 0.8
    w = STROKE * 1.5
    p = geom.union(geom.bar((0, 0), (s, s), w), geom.bar((0, s), (s, 0), w))
    return _fit(geom.intersect(p, geom.rect(0, 0, s, s)))


def greek_cross():
    """✚ a heavy cross of equal arms."""
    s = CAP * 0.8
    w = s * 0.3
    c = s / 2
    return _fit(geom.union(geom.rect(c - w / 2, 0, c + w / 2, s), geom.rect(0, c - w / 2, s, c + w / 2)))


def maltese_cross():
    """✠ four arms widening outward, each notched at its end."""
    s = CAP
    c = s / 2
    arm = geom.polygon([(c, c), (c - s * 0.38, s), (c, s * 0.86), (c + s * 0.38, s)])
    parts = [geom.rotate(arm, 90 * i, c, c) for i in range(4)]
    return _fit(geom.union(*parts))


def wedge():
    """∨ a downward wedge: a heavy left stroke and a light right one."""
    h, w = 530, 520
    left = geom.bar((0, h), (w / 2, 0), 90, 60)
    right = geom.bar((w / 2, 0), (w, h), 40, 40)
    p = geom.intersect(geom.union(left, right), geom.rect(-100, 0, w + 100, h))
    return _fit(p)


def macron_mark():
    """U+0304: the bar alone, no advance, centred on x = 0 at cap height.

    It hangs over the letter before it: GPOS moves it to the letter's
    centre, and without GPOS it sits over the letter's right-hand edge.
    """
    half, y, thick = 200, CAP + 80, 52
    return geom.rect(-half, y, half, y + thick), 0


def placeholder():
    """A plain square, for a sign not drawn yet."""
    return _fit(geom.minus(geom.rect(0, 0, CAP, CAP), geom.rect(STROKE, STROKE, CAP - STROKE, CAP - STROKE)))


def load_traced(name):
    """A traced sign from outlines/<name>.json, or None if not traced yet.

    The file holds {"advance": n, "contours": [[[x, y, on], ...], ...]}:
    points in font units, on = 1 for a point on the curve, 0 for a
    quadratic control point (the TrueType convention).
    """
    f = OUTLINES / f"{name}.json"
    if not f.exists():
        return None
    data = json.loads(f.read_text())
    p = geom.empty()
    pen = p.getPen()
    for contour in data["contours"]:
        _draw_tt_contour(pen, contour)
    return p, data["advance"]


def _draw_tt_contour(pen, pts):
    """Draw one TrueType contour (on/off points) with a segment pen."""
    n = len(pts)
    start = next((i for i, q in enumerate(pts) if q[2]), None)
    if start is None:  # all off-curve: start at a midpoint
        a, b = pts[0], pts[1]
        pts = [[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1]] + pts[1:] + [pts[0]]
        start, n = 0, len(pts)
    ring = pts[start:] + pts[:start]
    pen.moveTo(tuple(ring[0][:2]))
    off = []
    for q in ring[1:] + [ring[0]]:
        if q[2]:
            if off:
                pen.qCurveTo(*[tuple(o[:2]) for o in off], tuple(q[:2]))
                off = []
            else:
                pen.lineTo(tuple(q[:2]))
        else:
            off.append(q)
    if off:
        pen.qCurveTo(*[tuple(o[:2]) for o in off], tuple(ring[0][:2]))
    pen.closePath()
