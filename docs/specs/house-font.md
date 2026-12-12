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

---

# Part 2

Asked for by the owner on 12 December 2026 ("you have work to do with the font that you could do on your own"), which approved the outline this part is written from. It covers the brief's Part 2 and what part 1 left undone.

## What it does (plain English, for the owner)

The house font grows, and the places that still printed boxes go through it:

- **Small capitals for every letter the house face draws.** The house look now sets running heads and chapter titles in the house small capitals, so a letter with no small capital would print as a box there. Today none of your headings has one; new books will, above all Sanskrit words in Theosophical titles (ḍ ṅ ṛ ṣ ṭ ā ī ū, and the rest). Every accented letter Libre Caslon Text draws gets one, made from Caslon's own capitals as before. The Sanskrit letters Caslon lacks (ṇ ṃ ḷ ṝ ḹ ṁ) are added, made from Caslon's letters and its own dot and bar, with their capitals and small capitals.
- **The whole Russian alphabet,** capitals and small letters, 33 of each, and their small capitals. Letters that look like Latin ones are Caslon's own; the rest are put together from Caslon's strokes. The seven letters part 1 made stay exactly as they are.
- **Seven signs that print today in a second face (Cardo)** in the middle of Caslon text: ⊕ ⊗ ∴ ∞ Ⅎ ′ →. Each is drawn from the page where your editions print it, and the house font now draws them ahead of Cardo. A book whose own face has the sign (a book set in Cardo, for one) keeps its own. Two of them, ∞ and →, are printed by none of your editions (they appear only in our notes), so they are drawn to the house face and marked "not compared with its page".
- **The bar over a letter** is drawn as _The Theosophical Glossary_ prints it. You were told the page prints it over about 60% of the letter. Measured on the page, on all eight barred letters the book prints, it spans 82% to 108% of the letter, 96% on average; part 1 draws it at 86%, which is within that, so it is left as it is. The specimen shows the page, the bar as built and a bar of 60% side by side, so you can rule.
- **One question for you: Sanskrit letters in running text.** The Sanskrit letters Libre Caslon Text lacks (ṇ ṃ ḷ ṝ ḹ ṁ) are now in the house font, which sets them in small-capital headings. In running text they are still set in Cardo, a second face in the middle of a word, because the outline you approved did not ask to move them. Should they switch to the house font there too? Until you say so, they stay in Cardo. **Ruled on 12 December 2026:** "Switch the Sanskrit letters to the house font." Done in the follow-up below.
- **Running heads, title pages and contents lines** now go through the same fallback as the text, so a sign there prints instead of being named as a box.
- **The design questions offer the house font** as a small-capitals face.
- **A new test catches a sign drawn filled in** where the page has an open space inside it. Part 1 had such a fault and every test passed.

What does not change: a book that uses none of the new characters lays out exactly as before, page for page. That is proved by exporting the shelf's editions before and after.

## Done when (how we'll know it works; how the owner can try it)

- A test lists every letter Libre Caslon Text draws and fails if the house font has no small capital for it (under `smcp` for a small letter, `c2sc` for a capital), unless the letter is on a short list of exclusions, each with its reason.
- A test checks the Russian alphabet: 33 capitals and 33 small letters, each with a small capital under both features, the seven letters of part 1 unchanged.
- The seven signs are in the font; set in Libre Caslon Text they are drawn from the house font, not Cardo; set in a face that has them, from that face. Greek and Hebrew still go to Cardo.
- A test rasterises every glyph of the font, compares its holes with what the page or Caslon's own letter has, and fails on a sign or letter drawn filled in. With part 1's winding fault put back, it fails.
- The bar over a capital is measured on the page, and the specimen sets the page, the bar as built and a 60% bar side by side; the bar is changed only if the owner rules so.
- A sign in a running head, on a title page or in the contents prints from the house font, and the export names nothing as a box; a head with no such sign is set exactly as before.
- The small-capitals question offers the house font.
- **Nothing else moves.** Every public-domain edition on the shelf is exported before and after and compared page by page (the text and the place of every line); the published ones (named in the shelf's `KDP-listings.md`) are among them. Any book that changes is named, with the reason; a published one is reported to the owner, not re-exported.
- The specimen on the shelf (`imprint/house-font/`) shows each new sign beside the page it was drawn from, the new small capitals, the Russian alphabet beside Caslon, and the two bar widths side by side.
- Each new test fails with its fault put back. `npm run verify` passes.
- **The owner tries it:** he opens the specimen on the shelf, looks at the two bar widths and says which is right, and says whether the Sanskrit letters in running text should move from Cardo to the house font.

## Modules touched

- `scripts/house-font/`: the letters, the Russian alphabet, the signs, the bar, the specimen.
- `public/fonts/libri-vetus-house/`: the font and its README.
- `src/core/layout/` (`house-font.ts`, `break-lines.ts`, `paginate.ts`): the seven signs ahead of Cardo; running heads, title-page and contents lines through the fallback.
- `src/core/style/editable.ts`: the small-capitals question.
- `scripts/lib/epub-house-font.ts` (through `houseStretches`): the e-book sets the seven signs in the house font too.
- `test/`: the tests above.
- The shelf's `imprint/house-font/`: crops, `sources.json` and the specimen, and nothing else there.

## Rules/decisions that apply

- Part 1's, above; above all 0053 (built only by `build.py`, building twice gives the same file) and 0016 (report, never drop).
- Published books must not change. Re-exporting a live book is the owner's call.
- This repository is public: no book text and no crops here.

## What the build found (12 December 2026)

- **The bar.** The Glossary's bar spans 82% to 108% of the letter (leaves 121, 170, 198, 248, 320, 360, 376, 387), not about 60%. The font's 86% is kept until the owner rules.
- **∞ and →** are printed by no edition on the shelf: they appear only in readers' notes and rulings. They are drawn to the house face and marked "not compared with its page".
- **Ⅎ** is set on its page (Glossary, leaf 121) as a turned sort, hanging below the line, and is drawn so.
- **⊗** is printed badly on its page (leaf 376); it is drawn as the text describes it, a cross within the circle.
- **Live books.** None of the four published books (shelf `KDP-listings.md`) prints one of the seven signs in a face that lacks it: _The Mahatma Letters_ is set in Cardo, which keeps its own.
- **Kra.** Part 1 made the small capital of ĸ from the small letter, so it stood short; it is now a small K. No book prints it.
- **A mark after a capital.** Part 1's font could not lay out a capital or figure followed by U+20DE (A⃞), or the triangle followed by U+0304 (△̄): the export stopped. No book prints either. Each mark now has a lookup of its own; every glyph, and every sequence that laid out before, is unchanged.

## Out of scope

- Moving the Sanskrit letters Caslon lacks (ṇ and the rest) from Cardo to the house font in running text. The brief asks for it ("a letter from a second font in the middle of a word shows"), but the outline the owner approved does not, so in the text they stay in Cardo for now; the house font draws them in small-capital headings. It is put to the owner above, beside the bar width. (Ruled on 12 December 2026, and done in the follow-up below.)
- The bar over a small letter, from the brief's Part 2: no edition on the shelf prints one today.
- The planets, the zodiac and the alchemical signs (the brief's Part 3).
- Greek and Hebrew, which stay in Cardo.
- Opening the e-book on a device.

---

# Part 2 follow-up: the Sanskrit letters in running text

The owner's ruling of 12 December 2026, on part 2's question: "Switch the Sanskrit letters to the house font." And his second ruling, the same day, on this part's question about bold and italic: keep Cardo for a Sanskrit letter in a bold or italic word, and use the house font only in regular text.

## What it does (plain English, for the owner)

In running text, a Sanskrit letter the book's face cannot draw used to come from Cardo, a second typeface in the middle of a word: _The Theosophical Glossary_ shows it with ṇ. Now it comes from the house font, which builds each letter from the house face's own letter and its own dot or bar, so it matches the text.

- **Which letters:** the Sanskrit letters with a dot below, a dot above or a bar, small and capital: ā ī ū ṛ ṝ ḷ ḹ ṃ ṁ ḥ ṅ ñ ṭ ḍ ṇ ś ṣ. A book set in Libre Caslon Text keeps Caslon's own ā ī ū ṛ ṭ ḍ ṣ ś ḥ ṅ ñ; only the six it lacks (ṇ ṃ ḷ ṝ ḹ ṁ and their capitals) move.
- **A letter typed with its dot or bar after it** (n followed by a separate dot, which some texts carry) is set as one letter by the house font, never split between two faces.
- **What stays:** anything the book's own face draws, so a book set in Cardo keeps Cardo's letters; Greek and Hebrew, which stay in Cardo.
- **Everywhere the text goes:** running text, headings, running heads, the contents and title pages, and the e-book. In the e-book, the letters with a dot and ṝ ḹ are set in the house font, since a reader's own face may lack them; ā ī ū ñ ś are left to the reader's face, which has them all.
- **One question for you: bold and italic.** The house font has one style. In a bold or italic word it sets the letter upright and regular, the house face's own letter but not its weight or slant; Cardo matched the weight and slant but not the letter. The Glossary prints its one such letter in a bold headword, so that is where you will see it. The specimen (section 8) shows both. Until you say otherwise it is the house font, as your ruling said.
- **Ruled on 12 December 2026:** shown the Glossary's bold headword with ṇ, where the house font's ṇ stood lighter than the letters round it, you said yes to keeping the old typeface (Cardo, which has bold and italic) for Sanskrit letters in bold or italic words, and using the house font only in regular. So:
  - **In a bold or italic word,** a Sanskrit letter the book's face lacks comes from Cardo's bold or italic, as it did before this work. The Glossary's headword prints its bold ṇ as it did before. Where Cardo's italic has no such letter (ṝ ḹ and their capitals), the house font draws it, as it did before too.
  - **A letter typed with its dot or bar after it** still comes from the house font in any style. Cardo would draw the letter and its separate mark, and the tools that write the PDF cannot put that mark over the letter; only the house font, which makes the two one letter, prints it right. No edition on the shelf types a letter this way today.
  - **In the e-book,** a Sanskrit letter inside a bold or italic stretch, a heading or a table's heading cell (which a reader's device sets bold) is left to the reader's own face, as before this work; a letter typed with its mark is still set in the house font.
  - **In regular text** nothing changes: the house font, as your first ruling said.

What does not change: a book that uses none of these letters, or whose own face draws them, lays out exactly as before, byte for byte.

## Done when (how we'll know it works; how the owner can try it)

- A test lists the Sanskrit letters (core's `HOUSE_SANSKRIT`) and fails if the house font lacks one; another fails if any Latin letter followed by U+0304, U+0323 or U+0307 does not lay out as one glyph, the font's own letter where it has one, with its mark over or under it.
- Set in a face that lacks them, the letters go to the house font ahead of Cardo; set in a face that has them, they stay; Greek and Hebrew stay in Cardo; a letter and its mark are never parted (unit tests with made-up faces, and the real faces through the PDF writer).
- The e-book sets the letters with a dot, ṝ ḹ and a letter typed with its mark in the house font, and leaves ā ī ū ñ ś alone.
- **After the ruling on styles:** in a bold, an italic or a word marked both (which the engine sets in bold, having no bold italic), a Sanskrit letter the face lacks goes to Cardo in that style, and to the house font only where Cardo's style lacks it; a letter typed with its mark goes to the house font in every style; a regular word beside it is unchanged. Tested with made-up faces and with the real faces through the PDF writer. The e-book leaves a Sanskrit letter in `<b>`, `<strong>`, `<i>`, `<em>`, a heading or a `<th>` unwrapped, and still wraps a typed pair, a sign or a raised letter there.
- The specimen on the shelf (`imprint/house-font/specimen.pdf`, section 8) sets made-up lines twice, Cardo then the house font, and a bold and an italic word as they are now set: in Cardo.
- **Nothing else moves.** The shelf's editions are exported before and after (`drive.mjs proof`) and compared byte for byte, the time of writing left out; the published ones are among them. Any book that changes is named, with where.
- Each new test fails with its fault put back. `npm run verify` passes.
- **The owner tries it:** he opens section 8 of the specimen, and says whether a Sanskrit letter in a bold or italic word should come from the house font, upright, or from Cardo, slanted or bold. (Ruled on 12 December 2026: from Cardo. Section 8 now shows the bold and italic rows in Cardo.)

## Modules touched

- `src/core/layout/house-font.ts`: the letters (`HOUSE_SANSKRIT`, `isMarkedLetter`, `isSanskritLetter`), sent ahead of Cardo through `isHouseFirst`, which reads the run's style, and the e-book's list (`houseStretches`, which reads it too). `break-lines.ts`: the run's style handed to `isHouseFirst`. `measure.ts`: comments.
- `scripts/lib/epub-house-font.ts` (`markHouseSigns`): reads the bold and italic elements open round each stretch of text.
- `scripts/house-font/`: `marks.py` (new), `build.py`, `features.py`, `specimen.py`; the font and its README.
- `test/`: `house-font-sanskrit` and `house-font-sanskrit-pdf` (new), `house-font-fallback`, `house-font-coverage`, `house-font-winding`, `house-font-pdf`, `epub-house-font`; the fixtures `fixtures/made-up-faces.ts` and `fixtures/house-font-pdf.ts` (new), which the fallback, Sanskrit and PDF tests share.
- The shelf's `imprint/house-font/`: the specimen and its README, and nothing else there.

## Rules/decisions that apply

- Part 1's and part 2's, above: 0053 (built only by `build.py`; two builds give the same bytes), 0016.
- Published books must not change; a live book that changes is reported, not exported again.
- This repository is public: made-up words only.

## What the build found (12 December 2026)

- **pdf-lib draws glyphs, not mark positions.** A letter followed by a combining mark prints right only when the font's `ccmp` makes the two one glyph, so the font now does so for every Latin letter with U+0304 (small letters), U+0323 and U+0307: its own letter where it has one, and 86 letters put together from Caslon's letter and mark where it has not. A capital or figure with U+0304 stays the barred letter part 1 made. Every glyph the font had is unchanged.
- **A typed pair goes to the house font even where the face has the letter.** Caslon has ā but no separate bar, so a typed a with its bar cannot be drawn by Caslon; the house font makes it ā. No edition on the shelf types a Sanskrit letter this way today.
- **pdf.js copies a glyph made from a letter and its mark out with a space after it,** as it already did after a barred F̄. The page is drawn without one.
- **Glyph numbers.** A book embeds the house font whole, and its pages name each glyph by number. Sorted in among the others, the new glyphs renumbered glyphs part 2 had (the triangle went from 712 to 787), so the one page of _The Mahatma Letters_ that prints a house-font sign was written differently though it drew the same. The new glyphs now come after all the others, and a test keeps it so; every glyph part 2 had keeps its number, outline and advance.
- **A book that embeds the house font still changes in the file, not on the page.** Its PDF and e-book carry the whole font, which has grown, so the embedded font (with its width table and text map) differs even where every page is drawn the same.
- **The shelf's editions, before and after** (exported from `c4503f6` and from this work with `drive.mjs proof`, compared byte for byte with the time of writing left out):
  - the same to the byte: _The Lost Keys of Masonry_, _The Manuscript Lectures_ and _The Human Aura and The Astral World_ (all three published), _Clairvoyance and Occult Powers_ and _Isis Unveiled_ Vol. I;
  - every page the same, only the embedded house font different: _The Mahatma Letters_ (published), _The Initiates of the Flame_, _A Modern Panarion_, _Isis Unveiled_ Vol. II and both volumes of _The Secret Doctrine_. None prints a Sanskrit letter its face lacks; each embeds the house font for a sign, a raised letter or its small capitals;
  - _The Theosophical Glossary_: one line on its page 79, where the headword with ṇ now takes the house font's ṇ in place of Cardo's bold one, and the embedded house font. (Before the ruling on styles; see below.)
  - The e-books of the five published or near-published books checked (the four published and the Glossary) are the same apart from the time of writing, except that _The Mahatma Letters_' and the Glossary's carry the new font file, and the Glossary's sets that ṇ in the house font.
- **After the ruling on styles** (exported from `main` at `2cd3222` and from this branch with main merged in, a scratch copy of each book, with `drive.mjs proof` and `epub-of.ts`):
  - _The Lost Keys of Masonry_ (published): the PDF and the e-book the same to the byte.
  - _The Theosophical Glossary_: every page drawn the same as on main. Page 79 sets the bold ṇ from Cardo's bold again, as main does, and the house font no longer appears on that page. The only difference left is the embedded house font file (with its width table and text map), which has grown on this branch. Its e-book is the same as main's except for the font file: the bold headword's ṇ is no longer wrapped.
  - The font is unchanged by the ruling: `build.py` gives the same bytes as the committed file.
- **Small capitals.** Under `smcp` and `c2sc` a typed pair turns straight into its small capital where the letter has one (ṇ, ā, Ṇ); the 86 letters put together here (none of them Sanskrit) have none, so under small capitals such a pair is the plain letter's small capital with the mark after it.
