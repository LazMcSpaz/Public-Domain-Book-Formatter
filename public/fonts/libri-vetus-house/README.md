# Libri Vetus House

The house font of Libri Vetus editions. It draws what no other face here can:

- the signs that printed as empty boxes (triangle, pentagram, six-pointed
  star, the two svastikas, ankh, circles, crosses, tau-rho, the downward
  wedge, the hieroglyph D21, Om, and three signs read into the nearest code
  point);
- capitals and figures with a bar over them (a letter followed by U+0304),
  set as one glyph with the bar centred above;
- the seven signs that printed in Cardo in the middle of Caslon text (⊕ ⊗ ∴
  ∞ Ⅎ ′ →), drawn ahead of Cardo when the book's face lacks them;
- raised small letters a to z, at their Unicode modifier-letter code points;
- the Russian alphabet, 33 capitals and 33 small letters;
- the Sanskrit letters Libre Caslon Text lacks (ṇ ṃ ḷ ṝ ḹ ṁ and their
  capitals), drawn ahead of Cardo with the rest of the Sanskrit letters when
  the book's face lacks one, in regular text only: the font has one style,
  so in a bold or italic word Cardo draws them, in its bold or italic (the
  owner's rulings, 12 December 2026);
- a letter followed by a bar (U+0304), a dot below (U+0323) or a dot above
  (U+0307), set as one letter (`ccmp`): the font's own where it has one (ā,
  ḍ, ṇ), else one put together from Libre Caslon Text's letter and mark;
- small capitals (`smcp` from the lower case, `c2sc` from capitals) made
  from Libre Caslon Text's capitals, for every letter it draws, the Sanskrit
  letters and the Russian alphabet.

It also carries every Latin letter Libre Caslon Text draws, its figures and
punctuation, so a line set in small capitals comes from one font. Its units per em and
vertical metrics are Libre Caslon Text's, so a sign that falls back to it
never moves a line.

## How it is made

Never edit this file by hand. It is built by `scripts/house-font/build.py`
from the outlines and rules in `scripts/house-font/` (decision 0053), and
building twice gives the same bytes. Change the outlines or the script, build
again and commit both.

## Licence

SIL Open Font License 1.1 (`OFL.txt`, which must stay beside the font: this
repository is public, so committing the file is redistribution). The signs
are our own drawings and tracings of public-domain pages. The letters are
built from Libre Caslon Text, whose copyright notice the font keeps. The
font does not use the name "Libre Caslon".

`test/house-font-coverage.test.ts` fails if the file, this README, the
licence, a promised code point or a promised feature goes missing;
`test/house-font-letters.test.ts` if a letter has no small capital, and
`test/house-font-winding.test.ts` if a sign or letter is drawn filled in.
