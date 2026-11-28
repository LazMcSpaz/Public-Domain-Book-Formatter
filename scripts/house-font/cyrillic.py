"""The seven Russian letters, built from Libre Caslon Text.

Т, е and р are Caslon's T, e and p. н, и, ы and ф are put together from
Caslon's own parts at x-height, with Caslon's stress: heavy uprights,
light joins.
"""

import caslon
import geom


def letters(gset, font):
    """{code point: (path, advance)} for the seven letters."""
    out = {
        0x0422: caslon.copy(gset, font, "T"),
        0x0435: caslon.copy(gset, font, "e"),
        0x0440: caslon.copy(gset, font, "p"),
    }
    out[0x043D] = en(gset, font)
    out[0x0438] = i_letter(gset, font)
    out[0x044B] = yeru(gset, font)
    out[0x0444] = ef(gset, font)
    return out


def en(gset, font):
    """н: placeholder, the small capital H at x-height."""
    return caslon.small_cap(gset, font, "H")


def i_letter(gset, font):
    """и: placeholder, the small capital N turned."""
    path, adv = caslon.small_cap(gset, font, "N")
    return geom.mirror_x(path, adv / 2), adv


def yeru(gset, font):
    """ы: placeholder."""
    return caslon.small_cap(gset, font, "B")


def ef(gset, font):
    """ф: placeholder."""
    return caslon.copy(gset, font, "o")
