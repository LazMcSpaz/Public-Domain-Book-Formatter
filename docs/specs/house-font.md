# Spec: the house font, part 1

The brief is [docs/briefs/house-font.md](../briefs/house-font.md). This spec covers its Part 1.

## What it does (plain English, for the owner)

Some signs in your books print as empty boxes, because no font the tools carry can draw them: the triangle in _The Mahatma Letters_, the ankh and the tau-rho in _The Theosophical Glossary_, a dozen more in _The Secret Doctrine_. The letters with a bar over them in the _Glossary_ print in the wrong face with the bar missing. And the house face has no small capitals, so they are borrowed from another face.

This adds one small font of our own, the **Libri Vetus House** font:

- **Every sign on the brief's list**, each drawn from the page where the book prints it.
- **Letters and figures with a bar over them**, set as one letter with the bar centred above.
- **Raised small letters** a to z, for Mʳ, Sᵗ and Dʳ.
- **The seven Russian letters** _The People of the Blue Mountains_ uses.
- **Small capitals** made from the house face's own capitals, so they match it.

How the tools use it:

- A character the book's face cannot draw is tried in Cardo, as now, and then in the house font. Anything that prints correctly today is untouched.
- A letter or figure with a bar over it always goes to the house font. A raised small letter (a to z) is drawn by the book's own face when that face has it; only when it does not is the house font tried, ahead of Cardo, so a raised "ts" never comes from two faces (settled in the build, 28 and 29 November 2026; the owner has not been asked).
- A book gets the new small capitals only when its look names the house font for them. The house look on the shelf is not changed by this work: that waits for your word, after you have seen a sample page.
- The e-book carries the font too, so a Kindle shows the signs.

What does not change: a published book that uses none of these characters lays out exactly as before, page for page.

## Done when (how we'll know it works; how the owner can try it)

- `python3 scripts/house-font/build.py` builds `public/fonts/libri-vetus-house/LibriVetusHouse-Regular.ttf` from the outlines in the repository, and building twice gives the same file.
- The font has a glyph for every code point in the brief's Part 1, the capitals, figures and punctuation a small-capitals line needs, and the features `smcp` and `c2sc`. A test lists the code points and fails if one is missing.
- A barred letter (a capital or figure followed by U+0304) sets as one cluster in the house font with the bar centred over it, and copies out of the PDF as the letter then the mark. The font offers this both ways (a `ccmp` substitution and mark positioning), so the engine can use whichever it applies.
- Set in the house look, a made-up page holding every Part 1 character exports with an empty unprintable report, and each character is drawn from the house font (checked in the PDF's fonts, not by eye alone).
- A look that names the house font as its small-capitals face sets running heads and small-capital headings from it; a look that does not is unchanged.
- **Nothing else moves.** For at least three books that use none of these characters, the layout before and after is identical (the same breaks on every page), and the test that proves it fails when the fallback order is changed.
- The EPUB embeds the font and applies it only to the characters it is for; a test opens the packed file and finds the font and the rule.
- A specimen sheet (PDF or PNG) shows every sign beside the crop of the page it was drawn from, with the leaf named, and every small capital and raised letter beside the house face. Signs whose page could not be reached are marked "not compared with its page".
- Each new test fails when its fault is put back. `npm run verify` passes.
- **The owner tries it:** he opens the specimen sheet and a sample page set with the new small capitals, in the chat. If he approves, the house look is changed on the shelf and the books that had boxes are exported again.

## Modules touched

- `scripts/house-font/` (new): the build script, the outlines, the tracing helper, a CLAUDE.md.
- `public/fonts/libri-vetus-house/` (new): the font, `OFL.txt`, a README.
- `src/core/layout/` (`measure.ts`, `break-lines.ts`): the second fallback step, and the barred-letter cluster.
- `src/platform/browser/` (`fonts.ts`, `font-widths.ts`, `pdf-out.ts`): loading and embedding the font; the unprintable report.
- `scripts/epub-of.ts` and whatever it calls: the embedded font.
- `test/`: the tests above.
- `harness/rules.json`, `docs/decisions/README.md`, `docs/reference/commands.md`, the folder CLAUDE.md files: as the change needs.

## Rules/decisions that apply

- 0053 (this font is built by a script), 0042 (a vendored face keeps its licence and README), 0019 (every printed glyph has a width), 0004 (measure with the engine that draws), 0003 (one renderer), 0002 (the core stays pure), 0016 (report, never drop), 0039 and 0040 (pdf-lib and fontkit).
- This repository is public: scan crops and the comparison sheet go on the shelf (`imprint/house-font/`), never here. Tests use made-up text.
- The house look file on the shelf changes only on the owner's say.

## Out of scope

- The brief's Part 2 (the whole Russian alphabet, the signs that print in Cardo, Sanskrit letters) and Part 3 (planets, zodiac, alchemical signs).
- Italic and bold styles of the house font. A sign in italic or bold text is drawn upright from the one style.
- Changing any book, any export on the shelf, or `imprint/house-look.json`.
- Greek and Hebrew, which stay in Cardo.
- Signs in running heads and on title-page lines: those lines do not go through the fallback (nor does Cardo today), so a sign there still prints as a box. The export's unprintable report names it.
