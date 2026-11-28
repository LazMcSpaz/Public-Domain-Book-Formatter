# Brief: the Libri Vetus house font

**Purpose.** A small font of our own, drawn to match the house text face, Libre Caslon Text. It does three jobs:

1. It draws every character no font we have can draw, so nothing in an edition prints as an empty box.
2. It gives the house face real small capitals, which Libre Caslon Text does not have. Today they are borrowed from EB Garamond and do not match.
3. Later, it redraws the few characters that print today in a second face (Cardo) in the middle of Caslon text.

Each symbol is traced from the page where a book prints it, or drawn from that page, to the weight and proportions of Libre Caslon Text.

## What changed from the first brief (28 November 2026)

- **Small capitals are in.** The owner ruled so on 28 November 2026.
- **Letters and figures with a bar over them are must-have.** The first brief listed the bar as a Sanskrit mark that already prints. In _The Theosophical Glossary_ every use of it sits on a capital letter or a figure, and all of them print wrongly today: the letter drops into a third face and the bar is lost.
- **Letters may be built from Libre Caslon Text's own outlines.** Small capitals, raised letters and Russian letters cannot be traced from a page. Libre Caslon Text is under the SIL Open Font License, which allows a new font to be built from it as long as the new font is also under that licence, keeps the original copyright notice and does not use the name "Libre Caslon". See Licence, below.
- **The work is in three parts**, so the boxes are fixed first.

## Part 1: this build

### Signs that print as empty boxes today

Measured on 28 November 2026 against each book's own text face and the fallback face, Cardo.

| Sign | Code point | Name                                                 | Books                                                 |
| ---- | ---------- | ---------------------------------------------------- | ----------------------------------------------------- |
| △    | U+25B3     | triangle                                             | _The Secret Doctrine_ I and II, _The Mahatma Letters_ |
| ⛤    | U+26E4     | pentagram                                            | _The Secret Doctrine_ I and II                        |
| ✡    | U+2721     | six-pointed star                                     | _The Secret Doctrine_ I and II                        |
| 卐   | U+5350     | svastika                                             | _The Secret Doctrine_ II                              |
| 卍   | U+534D     | svastika, facing the other way                       | _The Secret Doctrine_ II                              |
| ☥    | U+2625     | ankh                                                 | _The Secret Doctrine_ II, _The Theosophical Glossary_ |
| ⊙    | U+2299     | circle with a point                                  | _The Secret Doctrine_ II                              |
| ⦶    | U+29B6     | circle with an upright bar                           | _The Secret Doctrine_ I and II                        |
| ✕    | U+2715     | saltire cross                                        | _The Secret Doctrine_ II, _Isis Unveiled_ II          |
| ✚    | U+271A     | Greek cross                                          | _The Secret Doctrine_ II                              |
| ✠    | U+2720     | Maltese cross                                        | _Isis Unveiled_ II                                    |
| ⳨    | U+2CE8     | tau-rho monogram                                     | _The Theosophical Glossary_                           |
| ∨    | U+2228     | downward wedge                                       | _The Theosophical Glossary_                           |
| 𓂋    | U+1308B    | hieroglyph D21 (mouth)                               | _The Secret Doctrine_ II                              |
| ॐ    | U+0950     | Om                                                   | _The Initiates of the Flame_                          |
| ➰   | U+27B0     | stand-in (see below)                                 | _The Secret Doctrine_ II                              |
| ⬭    | U+2B2D     | stand-in (see below)                                 | _The Secret Doctrine_ II                              |
| ⃞    | U+20DE     | a sign printed inside a square; stand-in (see below) | _The Secret Doctrine_ II                              |

**The three stand-ins.** For each of the last three, a reader picked the nearest code point for a printed sign that has no exact match. Draw what the page shows, not the standard shape, and record the leaf each comes from.

### Letters and figures with a bar over them

A capital letter or a figure followed by the combining macron (U+0304), as _The Theosophical Glossary_ prints the Roman numeral letters: F, K, M, P, T, V, X, Z and the figures 9 and 0. Each must print as one letter in the house face with the bar centred over it at the height the page shows, and must copy out of the PDF as the letter followed by the mark.

### Raised letters

ᵗ (U+1D57), from _The Mahatma Letters_, and the rest of the raised small letters a to z, for period abbreviations such as Mʳ, Sᵗ and Dʳ. Built from Libre Caslon Text's lower case, made smaller and thickened to the weight of the text.

### Russian letters

Т е и н р ф ы (U+0422, U+0435, U+0438, U+043D, U+0440, U+0444, U+044B), from _The People of the Blue Mountains_. Built from Libre Caslon Text's letters.

### Small capitals

- Small capitals for A to Z, for Æ and Œ, for the accented capitals a heading is likely to meet, and for the ampersand.
- Built from Libre Caslon Text's capitals: reduced to stand a little above the height of the lower case, the strokes thickened to the weight of the lower case, and the spacing opened.
- The font also carries Libre Caslon Text's capitals, figures and ordinary punctuation, so a line set in small capitals comes from one font.
- Turned on by naming the house font as a look's small-capitals face (`smallCapsFont`). The house look itself (`imprint/house-look.json` on the shelf) changes only on the owner's say, after he has seen a sample page.

## Part 2: next

- **The whole Russian alphabet,** upper and lower case, because more Russian is likely in Blavatsky.
- **Signs that print today in Cardo:** ⊕ U+2295, ⊗ U+2297, ∴ U+2234, ∞ U+221E, Ⅎ U+2132, ′ U+2032, → U+2192.
- **Sanskrit letters:** ṇ (U+1E47) and the bar over a small letter, in _The Theosophical Glossary_. A letter from a second font in the middle of a word shows.
- **Greek and Hebrew stay in Cardo.** That was settled in cleanup task 19, and they are out of scope unless the owner wants them matched too.

## Part 3: later (nothing on the shelf uses them yet)

- The planets: ☉ ☽ ☿ ♀ ♂ ♃ ♄.
- The zodiac: ♈ to ♓.
- The alchemical elements: 🜁 🜂 🜃 🜄.

## Not part of this font

- **Diagrams,** such as the Proem's circles in _The Secret Doctrine_. They are cut from the scan as pictures.
- **The Theosophical seal.** It is an image, used on the covers.
- **Characters met only in books that are not Libri Vetus editions.**

## Licence

- The font is released under the SIL Open Font License, because this repository is public.
- Signs are our own drawings, or tracings from public-domain pages.
- Small capitals, raised letters, Russian letters, and the capitals, figures and punctuation the font carries are built from Libre Caslon Text, which is under the same licence. The font keeps that font's copyright notice beside its own and does not use the name "Libre Caslon".
- Never copy outlines from a font under any other licence.

## How it fits the tools

- **Where it sits in the layout.** Today a missing character falls back from the book's face to Cardo (`GLYPH_FALLBACK_FAMILY` in `src/core/layout/measure.ts`). The house font becomes the next step: book face, then Cardo, then the house font. That way nothing that prints correctly today changes. A barred letter is the one exception: the letter and its bar go to the house font together.
- **How to tell it's working.** `unprintableIn` in `src/platform/browser/font-widths.ts` names every character still printing as a box. The aim is for that report to be empty for every edition.
- **PDF.** Embed it the same way as the other faces (`src/platform/browser/fonts.ts`).
- **EPUB.** The EPUB embeds no fonts at all today, so on a Kindle these symbols depend on the reader's device and may still show as boxes. Embed the house font in the EPUB and apply it only to these characters. KDP allows embedded fonts.
- **Published books must not change.** A book that contains none of these characters, and does not name the house font for its small capitals, must lay out exactly as before. Prove that by comparing layouts before and after.
- **How the font is built.** By a script in this repository, from outlines kept beside it, so the font can be built again and added to. The tool is recorded in decision 0053.
- **The usual build steps.** A spec first (`docs/specs/house-font.md`). A builder does the work and a separate reviewer checks it.

## Done when

- The unprintable report is empty for every edition named above, exported in the house look.
- The checker has compared each symbol side by side with its scan crop.
- The EPUB shows every symbol in an e-reader.
- The owner has seen a sheet of every symbol beside its printed original, and a sample page set with the new small capitals, and approved both.
