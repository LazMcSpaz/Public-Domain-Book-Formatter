# Spec: three layout faults that block _The Theosophical Glossary_

Built on the managing editor's brief of 12 December 2026, from the checker's findings on the Glossary at 10 pt (the shelf's ledger, 28 November 2026). The owner has still to confirm the plain-English summary below.

## What it does (plain English, for the owner)

**Hebrew reads right to left.** The table under "Tetraktys" printed each Hebrew word backwards, its first letter at the left. It was never right in the printed file: the 13 November fix turned each Hebrew word round, and the program that writes the PDF turns a Hebrew word round as well, so the two turns cancelled out. Only the engine's own text was tested, never the PDF, so nobody saw it. The engine now leaves the word as it is read, and the PDF prints it right to left. The column of Hebrew is also lined up on its right, where each word begins, as the 1892 page sets it. This is a fix, not a setting: none of the five other books in the shelf's KDP listings has any Hebrew.

**Two new settings for where a page ends.** Both are off unless a book's design turns them on, because each moves pages, and a book already printed must come out the same if it is exported again.

- **Let the text run on past a picture** (`floatPictures`). When a picture will not fit in what is left of a page, the page used to end there, leaving white under the text (half a page on two of the Glossary's pages). With this on, the picture waits: the text after it fills the page, and the picture goes at the top of the next page. A picture moves one page at most and never into the next chapter. To keep that true, only one picture waits at a time, and only when nothing else needs the next page first: where a plate, or a second picture too big to go under the first, comes up on the same page, the page ends short as before. A second picture that fits under the first goes there, and the page ends where the text reached it. A full-page plate already waited like this.
- **Never leave the first line of a paragraph alone at the foot of a page** (`keepFirstLines`). The engine already keeps a paragraph's first line off the foot of a page and its last line off the top of the next. A paragraph of three lines with two lines free cannot have both, and the engine used to give up the first rule, so the first line stood alone. In a glossary that line holds the headword, which was left at the foot with its entry overleaf. With this on, the whole paragraph goes to the next page, and the page ends up to two lines short.

The two settings are turned on for the Glossary alone, through its design answers. Whether they belong in the house look is the owner's question (below).

## Done when (how we'll know it works; how the owner can try it)

- A made-up table of Hebrew, laid out with the real fonts and written to a PDF, prints every word with its first letter at the right, each point over its own letter, and the column lined up on the right (`test/hebrew-direction-pdf.test.ts`).
- On made-up books walked down the page a line at a time (`test/layout-keeps.test.ts`): without `floatPictures` some page ends more than five lines short before a picture, and with it the page fills and the picture heads the next page, never past a chapter opening; without `keepFirstLines` a three-line paragraph leaves its first line alone, and with it no first line and no last line stands alone, and a heading over the paragraph is never left at the foot.
- Pictures and plates reached close together, walked the same way (`test/layout-float-close.test.ts`: two pictures in a row; plate, picture, plate, picture; a picture with a plate a few lines after it): every picture lies inside the text block with no text over it, none is lost, they keep the order of the text, and each lands one page from its entry at most, or as far as a plate taking a leaf first sends it with the setting off. A three-line entry with a footnote mark in its second line never leaves its first line alone, though the note's room leaves one line free.
- A saved profile keeps both settings (`test/style-profile.test.ts`).
- Both settings are off in the default and every shipped look, a book's design answers turn them on, and the house look may name them (the same file).
- Each test fails when its fault is put back.
- The five other books in the shelf's KDP listings export byte for byte the same, dates aside, before and after.
- **The owner tries it:** open the Glossary trial PDF the session names, and look at the table under "Tetraktys", the pages before the pictures, and the foot of each page.

## Tried on the Glossary (12 December 2026)

A copy of the book in a scratch folder, its design with the two settings added, proofed at 10 pt; the shelf was not touched.

- **Pages:** 337, as before. All 30 pictures placed, none dropped; the one warning the small table under "U." has always given; nothing printed as a box.
- **The Hebrew table** reads right to left, yod at the right of every row, the column lined up on the right as the scan has it (looked at on the page).
- **Pages ending short before a picture:** 13 before (12, and the opening page of "C"), 2 after. The page before the last picture of "C" ends short because the chapter ends three lines after that picture's entry and the picture will not fit under them, so it takes the next page on its own. The page before the uræus ends two lines short because of the headword rule, not the picture: the three-line entry "Ur" goes whole to the next page.
- **Headwords alone at the foot of a page:** 7 before (and one second paragraph's first line), none after. The price: nine pages end about two lines short where a three-line entry went whole to the next page.
- **The five other books in the shelf's KDP listings** export byte for byte the same, dates aside, before and after.

## Modules touched

- `src/core/layout/break-lines.ts`: the engine no longer turns a Hebrew word round (`visualOrder` removed).
- `src/core/layout/paginate.ts`: a right-to-left column of a table set to the right; the waiting pictures and the first-line rule wired into the page loop.
- `src/core/layout/keeps.ts` (new): the two rules and their settings, and `mayWait`, which lets a picture wait only where nothing else needs the next page first.
- `src/core/model/types.ts`, `src/core/style/*`: the two settings, off in every shipped look, a question each.
- Tests, `docs/process/export.md`, `src/core/layout/CLAUDE.md`, the cleanup plan.

## Rules/decisions that apply

- Published books must not reflow: anything that moves a line or a page is a setting a book's design turns on, never a new default (the house look spec).
- The book's design answers live in its book file; a trial changes a copy in a scratch folder, never the shelf.
- This repository is public: made-up text and made-up Hebrew in every test.

## Questions for the owner

- Should the house look carry the two settings, so every new book gets them? Neither touches a book already set.

## Out of scope

- A Hebrew phrase of several words still prints its words in reading order from left to right; no book here prints one yet.
- The dot triangle in the Glossary's table and the two short rules over its totals (the checker's other findings on that table).
- The bars over letters and the signs no face carries, reported separately.
