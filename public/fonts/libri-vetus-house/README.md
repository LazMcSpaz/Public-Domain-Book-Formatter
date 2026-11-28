# Libri Vetus House

The house font of Libri Vetus editions. It draws what no other face here can:

- the signs that printed as empty boxes (triangle, pentagram, six-pointed
  star, the two svastikas, ankh, circles, crosses, tau-rho, the downward
  wedge, the hieroglyph D21, Om, and three signs read into the nearest code
  point);
- capitals and figures with a bar over them (a letter followed by U+0304),
  set as one glyph with the bar centred above;
- raised small letters a to z, at their Unicode modifier-letter code points;
- the seven Russian letters Т е и н р ф ы;
- small capitals (`smcp` from the lower case, `c2sc` from capitals) made
  from Libre Caslon Text's capitals.

It also carries Libre Caslon Text's Latin letters, figures and punctuation, so
a line set in small capitals comes from one font. Its units per em and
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
licence, a promised code point or a promised feature goes missing.
