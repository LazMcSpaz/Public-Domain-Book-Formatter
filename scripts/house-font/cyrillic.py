"""The seven Russian letters of part 1, built from Libre Caslon Text.

The rest of the alphabet is `russian.py`'s; these seven are kept exactly as
they were, since _The People of the Blue Mountains_ prints them.

Т, е and р are Caslon's T, e and p. н, и, ы and ф are put together from
Caslon's own parts, at x-height, with Caslon's stress: heavy uprights and
light joins.

- н is Caslon's H brought down to x-height by taking out two slices of its
  stems (so the serifs and the bar keep their own thickness), then narrowed
  so its stems match the lower case.
- и is the same two stems without the bar, joined by a light diagonal from
  the foot of the left stem to the head of the right (it is not a turned N,
  whose diagonal is the heavy stroke).
- ы is ь (a stem with a bowl taken from Caslon's b, lowered) and a stem.
- ф is a stem from ascender to descender, with Caslon's serifs, through the
  two halves of Caslon's o.
"""

from fontTools.misc.transform import Transform

import caslon
import geom

NARROW = 0.88  # H's stems (105) brought to the lower case's (93)


def letters(gset, font):
    """{code point: (path, advance)} for the seven letters of part 1."""
    return {
        0x0422: caslon.copy(gset, font, "T"),
        0x0435: caslon.copy(gset, font, "e"),
        0x0440: caslon.copy(gset, font, "p"),
        0x043D: en(gset),
        0x0438: i_letter(gset),
        0x044B: yeru(gset),
        0x0444: ef(gset),
    }


def _low_h(gset, with_bar=True):
    """Caslon's H at x-height: slices of the stems taken out above and below the bar."""
    h = geom.from_glyph(gset, "H")
    if not with_bar:
        h = geom.minus(h, geom.rect(239, 370, 619, 440))
    a = geom.intersect(h, geom.rect(-50, -50, 950, 122))
    b = geom.translate(geom.intersect(h, geom.rect(-50, 238, 950, 562)), 0, -120)
    c = geom.translate(geom.intersect(h, geom.rect(-50, 678, 950, 900)), 0, -240)
    return geom.scale(geom.union(a, b, c), NARROW, 1)


def _sb(path, left=None, right=None):
    """Side bearings: Caslon's n has about 31 and 21."""
    x0, _, x1, _ = geom.bounds(path)
    left = 31 if left is None else left
    right = 21 if right is None else right
    return geom.translate(path, left - x0, 0), round(x1 - x0 + left + right)


def en(gset):
    """н"""
    return _sb(_low_h(gset))


# The inner edges of the stems once narrowed (H's 240 and 618).
LEFT_IN, RIGHT_IN = 240 * NARROW, 618 * NARROW


def i_letter(gset):
    """и: two heavy stems, a light diagonal rising from left foot to right head."""
    stems = _low_h(gset, with_bar=False)
    diag = geom.bar((LEFT_IN - 30, -40), (RIGHT_IN + 30, 570), 54)
    diag = geom.intersect(diag, geom.rect(LEFT_IN - 2, 0, RIGHT_IN + 2, 530))
    return _sb(geom.union(stems, diag))


def _stem(gset):
    """One stem of н, with its serifs."""
    return geom.intersect(_low_h(gset, with_bar=False), geom.rect(-50, -50, (LEFT_IN + RIGHT_IN) / 2, 700))


def _soft_sign(gset):
    """ь: a stem with Caslon's b-bowl, lowered to three fifths of the x-height."""
    b = geom.from_glyph(gset, "b")
    bowl = geom.intersect(b, geom.rect(186, -50, 700, 600))
    bowl = geom.thicken(geom.scale(bowl, 0.92, 0.64), 4, 9)
    bowl = geom.translate(bowl, LEFT_IN - 186 * 0.92 - 4, 9)
    return geom.union(_stem(gset), bowl)


def yeru(gset):
    """ы: ь and a stem."""
    soft = _soft_sign(gset)
    _, _, x1, _ = geom.bounds(soft)
    stem = _stem(gset)
    sx0, _, _, _ = geom.bounds(stem)
    return _sb(geom.union(soft, geom.translate(stem, x1 + 50 - sx0, 0)))


def ef(gset):
    """ф: a stem with serifs at both ends through the halves of an o."""
    o = geom.from_glyph(gset, "o")
    mid = 308  # o's centre line
    p = geom.from_glyph(gset, "p")
    foot = geom.intersect(p, geom.rect(-50, -300, 700, -214))  # p's descender serif
    fx0, _, fx1, _ = geom.bounds(foot)
    foot = geom.translate(foot, -(fx0 + fx1) / 2, 0)
    head = geom.transform(foot, Transform(1, 0, 0, -1, 0, 530))  # mirrored: -250 goes to 780
    stem = geom.rect(-47, -232, 47, 762)
    left = geom.translate(geom.intersect(o, geom.rect(-50, -50, mid, 600)), -mid - 47 + 8, 0)
    right = geom.translate(geom.intersect(o, geom.rect(mid, -50, 700, 600)), -mid + 47 - 8, 0)
    return _sb(geom.union(stem, foot, head, left, right), 45, 45)
