"""The signs, drawn by rule.

Regular signs are drawn here, to the proportions and stroke of the page
that prints each one (noted beside each), sized to sit in a line of
Libre Caslon Text. The irregular ones are traced: their outlines are kept
in outlines/*.json and read by load_traced().

Every sign returns (path, advance width). Sizes are font units: cap
height 770, x-height 530, lower-case stem 93, hairline 40.
"""

import json
import math
from pathlib import Path

import geom

HERE = Path(__file__).resolve().parent
OUTLINES = HERE / "outlines"

CAP = 770
LINE = 58  # the stroke of an outline sign: the page's signs sit between hairline and stem
SIDE = 60  # side bearing


def _fit(path, side=SIDE):
    """Even side bearings."""
    x0, _, x1, _ = geom.bounds(path)
    return geom.translate(path, side - x0, 0), round(x1 - x0 + 2 * side)


def _outline(points, t):
    """A closed polygon drawn as a stroke t wide, inside its own edges."""
    outer = geom.polygon(points)
    # A convex polygon scaled about its incentre insets every edge evenly.
    n = len(points)
    lengths = [math.dist(points[i], points[(i + 1) % n]) for i in range(n)]
    if n == 3:
        a, b, c = lengths[1], lengths[2], lengths[0]  # sides opposite each point
        per = a + b + c
        cx = (a * points[0][0] + b * points[1][0] + c * points[2][0]) / per
        cy = (a * points[0][1] + b * points[1][1] + c * points[2][1]) / per
        area = abs(geom.polygon(points).area)
        r = 2 * area / per
    else:  # regular polygon: centre of the points, apothem
        cx = sum(p[0] for p in points) / n
        cy = sum(p[1] for p in points) / n
        r = math.dist((cx, cy), points[0]) * math.cos(math.pi / n)
    k = (r - t) / r
    return geom.minus(outer, geom.scale(outer, k, k, cx, cy))


def _regular(n, cx, cy, r, start=90):
    return [(cx + r * math.cos(math.radians(start + 360 * i / n)), cy + r * math.sin(math.radians(start + 360 * i / n))) for i in range(n)]


def triangle():
    """△ The Mahatma Letters (leaf 106) and The Secret Doctrine I (leaf 158) set
    it on the baseline and up to cap height, a little wider than it is tall,
    in an even stroke between hairline and stem."""
    return _fit(_outline([(0, -10), (450, 795), (900, -10)], LINE))


def pentagram():
    """⛤ The Secret Doctrine I (leaf 158), II (leaves 48, 477): five straight
    strokes joining the points of a star, no circle, about cap height."""
    r, cy = 455, 345
    pts = _regular(5, 0, cy, r)
    strokes = [geom.bar(pts[i], pts[(i + 2) % 5], 50) for i in range(5)]
    hull = geom.polygon(pts)
    return _fit(geom.intersect(geom.union(*strokes), hull))


def hexagram():
    """✡ The Secret Doctrine I (leaf 419) and II (leaf 48): two outline
    triangles laid over each other, with a point at the centre."""
    r, cy = 495, 365
    up = _outline(_regular(3, 0, cy, r, 90), 50)
    down = _outline(_regular(3, 0, cy, r, -90), 50)
    return _fit(geom.union(up, down, geom.circle(0, cy, 55)))


def svastika(facing_right=True, dots=False):
    """卐 The Secret Doctrine II (leaf 112): square, about cap height, in heavy
    even strokes. U+534D is a stand-in: its only use (leaf 569) prints the
    leaf-112 sign, facing the same way, with a point in each quarter, and
    that is what is drawn for it (dots=True)."""
    s, w = 760, 84
    c = s / 2
    parts = [
        geom.rect(c - w / 2, 0, c + w / 2, s),
        geom.rect(0, c - w / 2, s, c + w / 2),
        geom.rect(c - w / 2, s - w, s, s),  # the top arm turns right
        geom.rect(s - w, 0, s, c + w / 2),  # the right arm turns down
        geom.rect(0, 0, c + w / 2, w),  # the bottom arm turns left
        geom.rect(0, c - w / 2, w, s),  # the left arm turns up
    ]
    p = geom.union(*parts)
    if dots:
        q = (c + w / 2 + s - w) / 2  # the middle of an open quarter
        lo = (w + c - w / 2) / 2
        for x, y in ((lo, q), (q, q), (lo, lo), (q, lo)):
            p = geom.union(p, geom.circle(x, y, 44))
    if not facing_right:
        p = geom.mirror_x(p, c)
    return _fit(p)


def _teardrop(cy, r, tip):
    """A circle of radius r at height cy drawn out to a point at height tip below it."""
    d = cy - tip
    a = math.acos(r / d)
    tl = (-r * math.sin(a), cy - r * math.cos(a))
    tr = (r * math.sin(a), cy - r * math.cos(a))
    return geom.union(geom.circle(0, cy, r), geom.polygon([(0, tip), tl, (0, cy), tr]))


def ankh():
    """☥ The Secret Doctrine II (leaf 560, also 43) prints it heavy and taller
    than the capitals: a tall teardrop loop over a cross-bar with flared ends,
    on a stem that widens to its foot. Drawn at the house face's stem weight,
    from the baseline to a little above cap height."""
    loop = geom.minus(_teardrop(700, 112, 440), _teardrop(708, 54, 540))
    loop = geom.scale(loop, 1, 1.3, 0, 440)  # a tall loop, as the page draws it
    arm = geom.union(
        geom.rect(-250, 400, 250, 478),
        geom.polygon([(-250, 400), (-300, 378), (-300, 500), (-250, 478)]),
        geom.polygon([(250, 400), (300, 378), (300, 500), (250, 478)]),
    )
    stem = geom.polygon([(-46, 450), (46, 450), (66, 0), (-66, 0)])
    return _fit(geom.union(loop, arm, stem))


def circle_point():
    """⊙ A circle with a point at its centre, as The Secret Doctrine II sets the
    circle-and-point (leaf 477) and the eye in the third-eye sign (leaf 561)."""
    r, cy = 375, 345
    return _fit(geom.union(geom.ring(0, cy, r, r - 56), geom.circle(0, cy, 70)))


def circle_bar():
    """⦶ The Secret Doctrine II (leaf 48): a large circle with an upright bar
    from rim to rim; the page sets it larger than a capital, so it reaches
    below the line."""
    r, cy, t = 440, 330, 54
    ring = geom.ring(0, cy, r, r - t)
    upright = geom.intersect(geom.rect(-30, cy - r, 30, cy + r), geom.circle(0, cy, r - t / 2))
    return _fit(geom.union(ring, upright))


def saltire():
    """✕ The Secret Doctrine II (leaf 570): a heavy diagonal cross. The page's
    strokes are heavier than a stem; here they are even, a little over the
    capital stem."""
    s = 680
    a = geom.bar((0, -20), (s, s - 20), 125)
    b = geom.bar((0, s - 20), (s, -20), 125)
    return _fit(geom.union(a, b))


def cube_cross():
    """✚ The Secret Doctrine II (leaf 48) prints, for "the cube unfolded", six
    outline squares: one at the head, three across, two below."""
    s, t = 230, 46
    cells = [(1, 3), (0, 2), (1, 2), (2, 2), (1, 1), (1, 0)]
    rings = []
    for cx, cy in cells:
        x0, y0 = cx * s, cy * s - 160
        rings.append(geom.minus(geom.rect(x0, y0, x0 + s + t, y0 + s + t), geom.rect(x0 + t, y0 + t, x0 + s, y0 + s)))
    return _fit(geom.union(*rings))


def maltese_cross():
    """✠ Isis Unveiled II (leaf 406; not compared with its page): four arms
    meeting at the centre, each widening outward to a V notch, so the cross
    has eight points; white diagonals between the arms keep it a cross at
    text size."""
    s = 780
    c = s / 2
    arm = geom.polygon([(c, c), (c - s * 0.25, s), (c, s * 0.84), (c + s * 0.25, s)])
    return _fit(geom.union(*[geom.rotate(arm, 90 * i, c, c) for i in range(4)]))


def tau_rho(gset=None, font=None):
    """⳨ The Glossary (leaves 155, 230): the tau and the resh united, a stem at
    the house face's weight with a small plain loop at its top right, and a
    cross-bar below the loop."""
    t = 92
    stem = geom.rect(-t / 2, 0, t / 2, 790)
    loop = geom.minus(geom.ellipse(t / 2 - 10, 678, 128, 112), geom.ellipse(t / 2 - 4, 678, 66, 56))
    loop = geom.intersect(loop, geom.rect(0, 500, 400, 800))
    foot = geom.rect(-118, 0, 118, 34)
    bar = geom.rect(-215, 330, 215, 376)
    return _fit(geom.union(stem, loop, foot, bar))


def wedge(gset, font):
    """∨ The Glossary (leaf 14) has no printed sign here: the mark is a pencil
    stroke in the margin. Drawn as Caslon's v with its serifs taken off."""
    v = geom.from_glyph(gset, "v")
    v = geom.intersect(v, geom.rect(-50, -50, 900, 455))
    return _fit(v, 50)


def ru(gset=None, font=None):
    """⬭ The Secret Doctrine II (leaf 560): the Ru, a lens lying on its side,
    pointed at both ends, the lower curve heavier than the upper."""
    w, h, cy = 1180, 420, 270  # the page's is about three letters wide
    rad = (w * w / 4 + h * h / 4) / h  # radius of each arc through the tips
    outer = geom.intersect(geom.circle(0, cy - (rad - h / 2), rad), geom.circle(0, cy + (rad - h / 2), rad))
    inner = geom.translate(geom.scale(outer, 0.88, 0.58, 0, cy), 0, 14)
    return _fit(geom.minus(outer, inner))


def boxed_triangle():
    """△⃞ The Secret Doctrine II (leaf 48): a small triangle inside a box wider
    than it is tall, the box in a heavier stroke."""
    box = geom.minus(geom.rect(0, -40, 1040, 770), geom.rect(70, 20, 970, 710))
    tri = geom.translate(_outline([(0, 0), (255, 450), (510, 0)], 50), 265, 140)
    return _fit(geom.union(box, tri))


def enclosing_square():
    """U+20DE alone: the box as a mark with no advance, drawn round the sign
    before it (mark positioning centres it on a triangle)."""
    box = geom.minus(geom.rect(-1040, -40, 0, 770), geom.rect(-970, 20, -70, 710))
    return geom.translate(box, -SIDE + 20, 0), 0


def macron_mark():
    """U+0304: the bar alone, no advance, centred on x = 0 at the height the
    Glossary prints it over a capital (leaves 121, 170, 376). GPOS moves it
    to the letter's centre; without GPOS it hangs over the letter's right edge."""
    half, y, thick = 200, BAR_Y, BAR_THICK
    return geom.rect(-half, y, half, y + thick), 0


BAR_Y = 877  # the bottom of the bar: the Glossary leaves a gap of about a seventh of the cap height
BAR_THICK = 88  # the page prints it near the weight of a stem


# --- Part 2: the signs that printed in Cardo --------------------------------

# The Glossary sets its circle signs (leaves 285 and 376) a little larger than
# a capital and low in the line: about 1.05 cap heights across, a fifth of a
# cap height below the line. The ring is near two thirds of the page's stem.
GLOSS_R, GLOSS_CY, GLOSS_LINE = 400, 245, 70


def circle_cross():
    """⊕ The Glossary (leaf 285): a circle cut into four by an upright cross,
    the cross running from rim to rim. A Modern Panarion (leaf 412) prints the
    same sign larger, as a figure; the line's size is the Glossary's."""
    r, cy, t = GLOSS_R, GLOSS_CY, GLOSS_LINE
    ring = geom.ring(0, cy, r, r - t)
    inside = geom.circle(0, cy, r - t / 2)
    cross = geom.union(geom.rect(-t / 2 + 3, cy - r, t / 2 - 3, cy + r), geom.rect(-r, cy - t / 2 + 3, r, cy + t / 2 - 3))
    return _fit(geom.union(ring, geom.intersect(cross, inside)))


def circle_saltire():
    """⊗ The Glossary (leaf 376) prints it badly, a closed loop with a stroke
    through it; the words beside it describe a circle with the cross of the
    letter X inside, and it is drawn so: the circle of ⊕ with a saltire."""
    r, cy, t = GLOSS_R, GLOSS_CY, GLOSS_LINE
    ring = geom.ring(0, cy, r, r - t)
    inside = geom.circle(0, cy, r - t / 2)
    d = r * 0.75
    cross = geom.union(geom.bar((-d, cy - d), (d, cy + d), t - 6), geom.bar((-d, cy + d), (d, cy - d), t - 6))
    return _fit(geom.union(ring, geom.intersect(cross, inside)))


def therefore(gset, font):
    """∴ The Glossary (leaf 211, after a word): three of Caslon's full stops,
    two on the line about two thirds of a capital apart and one over their
    middle, its centre at three fifths of the cap height."""
    dot = geom.from_glyph(gset, "period")
    x0, y0, x1, y1 = geom.bounds(dot)
    dot = geom.translate(dot, -(x0 + x1) / 2, -y0)
    h = y1 - y0
    return _fit(geom.union(geom.translate(dot, -265, 0), geom.translate(dot, 265, 0), geom.translate(dot, 0, 444 - h / 2)))


def infinity():
    """∞ No edition on the shelf prints it (it appears only in our notes), so
    it is drawn to the house face: two loops on the line of the minus sign,
    heavy at their sides and light where they cross, as a broad pen draws."""
    cy = 340
    outer = geom.union(geom.ellipse(-222, cy, 235, 190), geom.ellipse(222, cy, 235, 190))
    holes = geom.union(geom.ellipse(-210, cy, 148, 140), geom.ellipse(210, cy, 148, 140))
    return _fit(geom.minus(outer, holes))


def turned_f(gset, font):
    """Ⅎ The Glossary (leaf 121) sets its double F as an F and then the same
    sort turned upside down in the line: as tall as the F, but hanging, its
    head about three eighths of the cap height below the F's and its foot as
    far below the line. Caslon's F, turned by half a circle (so its strokes
    keep their stress) and hung the same way."""
    f = geom.from_glyph(gset, "F")
    x0, y0, x1, y1 = geom.bounds(f)
    f = geom.rotate(f, 180, (x0 + x1) / 2, (y0 + y1) / 2)
    return _fit(geom.translate(f, 0, -TURNED_DROP), 50)


TURNED_DROP = 280  # leaf 121: the turned F's head 25 pixels below the F's, of 68


def prime():
    """′ A Modern Panarion (leaf 330, the minutes of a latitude): a straight
    wedge, heavy at the top and leaning right, from the cap height down to half
    of it."""
    return _fit(geom.polygon([(118, 770), (232, 770), (66, 380), (28, 386)]), 40)


def arrow(gset, font):
    """→ No edition on the shelf prints it (it appears only in our notes), so
    it is drawn to the house face: Caslon's minus sign for the shaft, with a
    solid head at the stem's weight."""
    m = geom.from_glyph(gset, "minus")
    _, y0, _, y1 = geom.bounds(m)
    cy, t = (y0 + y1) / 2, y1 - y0
    shaft = geom.rect(0, cy - t / 2, 700, cy + t / 2)
    head = geom.polygon([(820, cy), (560, cy + 170), (610, cy), (560, cy - 170)])
    return _fit(geom.union(shaft, head))


def placeholder():
    """A plain square outline, for a glyph not drawn yet (and .notdef)."""
    return _fit(geom.minus(geom.rect(0, 0, 600, CAP), geom.rect(LINE, LINE, 600 - LINE, CAP - LINE)))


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
    start = next((i for i, q in enumerate(pts) if q[2]), None)
    if start is None:  # all off-curve: start at a midpoint
        a, b = pts[0], pts[1]
        pts = [[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1]] + pts[1:] + [pts[0]]
        start = 0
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
