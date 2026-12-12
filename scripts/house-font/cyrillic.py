"""The Russian alphabet, built from Libre Caslon Text.

Part 1 made the seven letters _The People of the Blue Mountains_ uses (Т е
и н р ф ы); part 2 adds the rest, 33 capitals and 33 small letters in all.
Letters shaped like Latin ones are Caslon's own (А В Е К М Н О Р С Т Х, а е о
р с у х). The rest are put together from Caslon's parts, with Caslon's stress:
heavy uprights and light joins.

Part 1's seven:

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


def alphabet(gset, font):
    """{code point: (path, advance)} for the whole alphabet, capitals and small letters.

    Part 1's seven come from letters() unchanged.
    """
    c = lambda name: caslon.copy(gset, font, name)  # noqa: E731
    caps = {
        0x0410: c("A"),
        0x0411: be(gset),
        0x0412: c("B"),
        0x0413: ghe(gset),
        0x0414: de(gset),
        0x0415: c("E"),
        0x0401: c("Edieresis"),
        0x0416: zhe(gset),
        0x0417: ze(gset, font),
        0x0418: cap_i(gset),
        0x0419: cap_short_i(gset),
        0x041A: c("K"),
        0x041B: el(gset),
        0x041C: c("M"),
        0x041D: c("H"),
        0x041E: c("O"),
        0x041F: pe(gset),
        0x0420: c("P"),
        0x0421: c("C"),
        0x0423: cap_u(gset),
        0x0424: cap_ef(gset),
        0x0425: c("X"),
        0x0426: tse(gset),
        0x0427: che(gset),
        0x0428: sha(gset),
        0x0429: shcha(gset),
        0x042A: hard_sign(gset),
        0x042B: cap_yeru(gset),
        0x042C: soft_sign(gset),
        0x042D: cap_e(gset),
        0x042E: yu(gset),
        0x042F: ya(gset),
    }
    small = {
        0x0430: c("a"),
        0x0431: be_small(gset),
        0x0432: low_scaled(caps[0x0412]),
        0x0433: low_sliced(caps[0x0413][0]),
        0x0434: low_scaled(caps[0x0414]),
        0x0451: c("edieresis"),
        0x0436: low_scaled(caps[0x0416]),
        0x0437: low_scaled(caps[0x0417]),
        0x0439: short_i(gset),
        0x043A: low_scaled(caps[0x041A]),
        0x043B: low_scaled(caps[0x041B]),
        0x043C: low_scaled(caps[0x041C]),
        0x043E: c("o"),
        0x043F: low_sliced(caps[0x041F][0]),
        0x0441: c("c"),
        0x0442: low_sliced(c("T")[0]),
        0x0443: c("y"),
        0x0445: c("x"),
        0x0446: low_sliced(caps[0x0426][0]),
        0x0447: low_scaled(caps[0x0427]),
        0x0448: low_sliced(caps[0x0428][0]),
        0x0449: low_sliced(caps[0x0429][0]),
        0x044A: low_hard_sign(gset),
        0x044C: _sb(_soft_sign(gset)),
        0x044D: low_scaled(caps[0x042D]),
        0x044E: low_scaled(caps[0x042E]),
        0x044F: low_scaled(caps[0x042F]),
    }
    return {**caps, **small, **letters(gset, font)}


# --- Parts -----------------------------------------------------------------
#
# Caslon's capitals measured: stems 105 wide (x 134 to 240 in E, F, B; 136 to
# 240 in H), hairlines about 42, cap height 770, round letters 780 at the top.

CAP_HAIR = 42


def _h_stem(gset, top=True, bottom=True):
    """H's left stem, with its serifs: x 46 to 330, the stem itself 136 to 240."""
    h = geom.minus(geom.from_glyph(gset, "H"), geom.rect(239, 370, 619, 440))
    s = geom.intersect(h, geom.rect(-50, -50, 429, 900))
    if not top:
        s = geom.union(geom.intersect(s, geom.rect(-50, -50, 900, 700)), geom.rect(136, 690, 240, 770))
    if not bottom:
        s = geom.union(geom.intersect(s, geom.rect(-50, 70, 900, 900)), geom.rect(136, 0, 240, 80))
    return s


def _stem_at(gset, x, top=True, bottom=True):
    """An H stem whose left edge is at x."""
    return geom.translate(_h_stem(gset, top, bottom), x - 136, 0)


def _cap_sb(path, left=50, right=46):
    return _sb(path, left, right)


def _bowl(gset):
    """A capital's lower bowl, from Caslon's b, its left edge at x = 0: 0 to 440 high."""
    b = geom.from_glyph(gset, "b")
    bowl = geom.intersect(b, geom.rect(186, -50, 700, 600))
    bowl = geom.thicken(geom.scale(bowl, 1.12, 0.8), 0, 6)
    x0, y0, _, _ = geom.bounds(bowl)
    return geom.translate(bowl, -x0, -y0 - 6)


def be(gset):
    """Б: E's stem and top arm, over the bowl of Ь."""
    e = geom.from_glyph(gset, "E")
    top = geom.intersect(e, geom.rect(-50, 560, 900, 900))  # clear of the middle arm
    return _cap_sb(geom.union(top, soft_sign(gset, bare=True)))


def ghe(gset):
    """Г: F without its middle arm."""
    f = geom.from_glyph(gset, "F")
    return _cap_sb(geom.minus(f, geom.rect(241, 250, 700, 560)), 50, 20)


def de(gset):
    """Д: a light left leg and a heavy right stem under a top bar, on a base
    that runs out past both and drops below the line at each end."""
    stem = geom.intersect(_stem_at(gset, 560, bottom=False), geom.rect(560, 40, 900, 900))
    stem = geom.intersect(stem, geom.rect(560, -50, 900, 900))
    top = geom.rect(250, 770 - CAP_HAIR, 666, 770)
    serif = geom.intersect(_stem_at(gset, 560), geom.rect(450, 700, 900, 900))
    leg = geom.bar((300, 760), (150, 45), 62, 74)
    base = geom.rect(40, 0, 750, 54)
    drops = geom.union(
        geom.polygon([(40, 54), (40, -170), (70, -170), (100, 0)]),
        geom.polygon([(750, 54), (750, -170), (720, -170), (690, 0)]),
    )
    return _cap_sb(geom.union(stem, top, serif, leg, base, drops), 30, 30)


def zhe(gset):
    """Ж: K's arms on both sides of one stem."""
    k = geom.from_glyph(gset, "K")
    arms = geom.intersect(k, geom.rect(241, -50, 900, 900))
    left = geom.mirror_x(arms, 188)
    return _cap_sb(geom.union(_h_stem(gset), arms, left), 30, 30)


def ze(gset, font):
    """З: Caslon's figure three, which is drawn to the height of the capitals."""
    return caslon.copy(gset, font, "three")


def _stems_pair(gset):
    """H without its bar: the two stems of И, П, Ц."""
    return geom.minus(geom.from_glyph(gset, "H"), geom.rect(239, 370, 619, 440))


def cap_i(gset):
    """И: H's two stems, and a light diagonal from the foot of the left to the head of the right."""
    diag = geom.bar((240 - 30, -40), (618 + 30, 810), 50)
    diag = geom.intersect(diag, geom.rect(238, 0, 620, 770))
    return geom.union(_stems_pair(gset), diag), 857


def cap_short_i(gset):
    """Й: И with the capital breve over it."""
    path, adv = cap_i(gset)
    breve = geom.from_glyph(gset, "breve.cap")
    bx0, _, bx1, _ = geom.bounds(breve)
    return geom.union(path, geom.translate(breve, 429 - (bx0 + bx1) / 2, 0)), adv


def el(gset):
    """Л: a light left leg ending in a foot, under a top bar, and a heavy right stem."""
    stem = _stem_at(gset, 520)
    top = geom.rect(250, 770 - CAP_HAIR, 560, 770)
    leg = geom.bar((300, 760), (140, 50), 60, 72)
    foot = geom.polygon([(60, 0), (60, 34), (110, 60), (190, 60), (190, 0)])
    return _cap_sb(geom.union(stem, top, leg, foot), 40, 46)


def pe(gset):
    """П: H's two stems under a top bar."""
    return geom.union(_stems_pair(gset), geom.rect(136, 770 - CAP_HAIR, 724, 770)), 857


def cap_u(gset):
    """У: Caslon's y, raised to sit on the line and opened to a capital's width."""
    y = geom.from_glyph(gset, "y")
    y = geom.scale(y, 1.2, 770 / 790)
    _, y0, _, _ = geom.bounds(y)
    return _cap_sb(geom.translate(y, 0, -y0), 20, 20)


def cap_ef(gset):
    """Ф: a stem with its serifs through an O made smaller."""
    o = geom.from_glyph(gset, "O")
    o = geom.thicken(geom.scale(o, 0.86, 0.66), 5, 5)
    ox0, oy0, ox1, oy1 = geom.bounds(o)
    o = geom.translate(o, 188 - (ox0 + ox1) / 2, 385 - (oy0 + oy1) / 2)
    return _cap_sb(geom.union(_h_stem(gset), o), 40, 40)


def _base(x0, x1):
    return geom.rect(x0, 0, x1, 48)


def tse(gset):
    """Ц: H's two stems on a base that runs out to the right and drops below the line."""
    stems = geom.intersect(_stems_pair(gset), geom.rect(-50, 40, 900, 900))
    stems = geom.union(stems, geom.intersect(_stems_pair(gset), geom.rect(-50, -50, 136, 60)))
    drop = geom.polygon([(780, 48), (790, -170), (765, -170), (735, 0)])
    return _cap_sb(geom.union(stems, _base(46, 790), drop, geom.rect(136, 0, 240, 60), geom.rect(618, 0, 724, 60)), 50, 30)


def che(gset):
    """Ч: a full right stem, and a short left one joined to it by the bowl of Caslon's u."""
    right = _stem_at(gset, 560)
    u = geom.from_glyph(gset, "u")
    bowl = geom.intersect(u, geom.rect(-50, -50, 402, 470))  # u's left stem and its bowl
    bowl = geom.translate(geom.thicken(geom.scale(bowl, 1.12, 1.0), 2, 2), 0, 270)
    _, _, bx1, _ = geom.bounds(bowl)
    dx = 568 - bx1
    bowl = geom.translate(bowl, dx, 0)
    # The left stem's head is H's, set on u's stem (x 98, now at 98 * 1.12 + dx).
    head = geom.intersect(_stem_at(gset, 98 * 1.12 + dx - 4), geom.rect(-500, 560, 2000, 900))
    return _cap_sb(geom.union(right, bowl, head), 40, 46)


def _three_stems(gset, gap=300):
    xs = [136, 136 + 105 + gap, 136 + 2 * (105 + gap)]
    stems = geom.union(*[geom.intersect(_stem_at(gset, x, bottom=False), geom.rect(-50, 40, 2000, 900)) for x in xs])
    stems = geom.union(stems, *[geom.rect(x, 0, x + 106, 60) for x in xs])
    return stems, xs


def sha(gset):
    """Ш: three of H's stems on a base."""
    stems, xs = _three_stems(gset)
    return _cap_sb(geom.union(stems, _base(46, xs[-1] + 106 + 90)), 50, 46)


def shcha(gset):
    """Щ: Ш with the base run out to the right and dropped below the line."""
    stems, xs = _three_stems(gset)
    end = xs[-1] + 106 + 150
    drop = geom.polygon([(end, 48), (end + 10, -170), (end - 15, -170), (end - 45, 0)])
    return _cap_sb(geom.union(stems, _base(46, end + 10), drop), 50, 30)


def soft_sign(gset, bare=False):
    """Ь: H's stem with the bowl of b below, opened to a capital's size."""
    stem = _h_stem(gset, bottom=False)
    stem = geom.intersect(stem, geom.rect(-50, 40, 900, 900))
    bowl = geom.translate(_bowl(gset), 200, 0)
    foot = geom.rect(46, 0, 260, 48)
    path = geom.union(stem, bowl, foot, geom.rect(136, 0, 240, 60))
    return path if bare else _cap_sb(path)


def hard_sign(gset):
    """Ъ: Ь with T's left arm reaching out from the head of its stem."""
    t = geom.from_glyph(gset, "T")
    arm = geom.intersect(t, geom.rect(-50, 540, 330, 900))
    arm = geom.translate(arm, 136 - 326, 0)
    ss = geom.minus(soft_sign(gset, bare=True), geom.rect(-50, 700, 135, 900))
    return _cap_sb(geom.union(ss, arm), 30, 46)


def cap_yeru(gset):
    """Ы: Ь and a stem."""
    ss = soft_sign(gset, bare=True)
    _, _, x1, _ = geom.bounds(ss)
    return _cap_sb(geom.union(ss, _stem_at(gset, x1 + 60 + 90)))


def cap_e(gset):
    """Э: Caslon's C turned to face the other way, with a bar into its bowl."""
    c = geom.mirror_x(geom.from_glyph(gset, "C"), 387)
    bar = geom.rect(280, 385 - CAP_HAIR / 2 - 3, 640, 385 + CAP_HAIR / 2 + 3)
    return _cap_sb(geom.union(c, bar), 40, 50)


def yu(gset):
    """Ю: a stem, a bar, and Caslon's O narrowed, its sides fattened back."""
    o = geom.thicken(geom.scale(geom.from_glyph(gset, "O"), 0.84, 1), 9, 0)
    ox0, _, _, _ = geom.bounds(o)
    o = geom.translate(o, 420 - ox0, 0)
    bar = geom.rect(240, 385 - CAP_HAIR / 2, 440, 385 + CAP_HAIR / 2)
    return _cap_sb(geom.union(_h_stem(gset), bar, o), 50, 40)


def ya(gset):
    """Я: Caslon's R turned to face the other way."""
    r = geom.from_glyph(gset, "R")
    return _cap_sb(geom.mirror_x(r, 400), 30, 50)


# --- Small letters ---------------------------------------------------------


def low_sliced(cap):
    """A small letter from a capital of upright stems, as н is made from H:
    two slices taken out of the stems, so serifs and bars keep their weight,
    then narrowed to the stems of the lower case. The upper slice is taken
    just below the foot of a drop serif (T's and F's end at 550), so the
    serif is shortened, never cut in two."""
    a = geom.intersect(cap, geom.rect(-500, -500, 2500, 122))
    b = geom.translate(geom.intersect(cap, geom.rect(-500, 238, 2500, 545)), 0, -116)
    c = geom.translate(geom.intersect(cap, geom.rect(-500, 669, 2500, 900)), 0, -240)
    return _sb(geom.scale(geom.union(a, b, c), NARROW, 1))


def low_scaled(cap):
    """A small letter from a capital of diagonals and curves, as a small
    capital is made, but to the x-height and the weight of the lower case."""
    path, adv = cap
    ry = 3.0
    s = (caslon.X_HEIGHT - 2 * ry) / caslon.CAP_HEIGHT
    rx = max(0.0, (caslon.LC_STEM - caslon.CAP_STEM * s) / 2)
    small = geom.thicken(geom.scale(path, s), rx, ry)
    return _sb(small)


def be_small(gset):
    """б: Caslon's figure six, its bowl opened to the lower case's o and its
    stroke brought down to the height of the capitals."""
    six = geom.from_glyph(gset, "six")
    cut, bowl_top, top = 470, 529, 780
    k = (top - bowl_top) / (777 - cut)
    low = geom.scale(geom.intersect(six, geom.rect(-50, -50, 900, cut)), 1.04, bowl_top / cut)
    high = geom.intersect(six, geom.rect(-50, cut, 900, 900))
    high = geom.translate(geom.scale(high, 1.04, k), 0, bowl_top - cut * k)
    whole = geom.union(low, high)
    # The figure's strokes are a capital's (120 across the bowl); brought to
    # the lower case's by taking 8 units off each side of every upright.
    whole = geom.intersect(geom.translate(whole, 8, 0), geom.translate(whole, -8, 0))
    return _sb(whole, 48, 30)


def short_i(gset):
    """й: и with Caslon's breve over it."""
    path, adv = i_letter(gset)
    x0, _, x1, _ = geom.bounds(path)
    breve = geom.from_glyph(gset, "breve")
    bx0, _, bx1, _ = geom.bounds(breve)
    return geom.union(path, geom.translate(breve, (x0 + x1) / 2 - (bx0 + bx1) / 2, 0)), adv


def low_hard_sign(gset):
    """ъ: ь with an arm from the head of its stem, from Caslon's T made small."""
    t = geom.from_glyph(gset, "T")
    arm = geom.intersect(t, geom.rect(-50, 540, 330, 900))
    arm = geom.scale(geom.translate(arm, -326, -770), NARROW * 0.8, 0.8)
    ss = _soft_sign(gset)
    sx0, _, _, _ = geom.bounds(geom.intersect(ss, geom.rect(-50, 300, 900, 400)))
    arm = geom.translate(arm, sx0 + 2, 530)
    ss = geom.minus(ss, geom.rect(-50, 450, sx0, 900))
    return _sb(geom.union(ss, arm), 20, 21)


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
