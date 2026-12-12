# Spec: three layout faults that block _The Theosophical Glossary_

Built on the managing editor's brief of 12 December 2026, from the checker's findings on the Glossary at 10 pt (the shelf's ledger, 28 November 2026). The owner was told the summary below in chat on 12 December 2026 and ruled on its two questions the same day.

## What it does (plain English, for the owner)

**Hebrew reads right to left.** The table under "Tetraktys" printed each Hebrew word backwards, its first letter at the left. It was never right in the printed file: the 13 November fix turned each Hebrew word round, and the program that writes the PDF turns a Hebrew word round as well, so the two turns cancelled out. Only the engine's own text was tested, never the PDF, so nobody saw it. The engine now leaves the word as it is read, and the PDF prints it right to left. The column of Hebrew is also lined up on its right, where each word begins, as the 1892 page sets it. This is a fix, not a setting: none of the five other books in the shelf's KDP listings has any Hebrew.

**Two new settings for where a page ends.** Both are off unless a book's design turns them on, because each moves pages, and a book already printed must come out the same if it is exported again.

- **Let the text run on past a picture** (`floatPictures`). When a picture will not fit in what is left of a page, the page used to end there, leaving white under the text (half a page on two of the Glossary's pages). With this on, the picture waits: the text after it fills the page, and the picture goes at the top of the very next page, never into the next chapter. Only one picture waits at a time, and only when nothing else needs the next page first: where a plate, or a second picture too big to go under the first, comes up on the same page, the page ends short as before. A second picture that fits under the first goes there, and the page ends where the text reached it; but if a picture or a plate set at the same spot in the text as that second one would not fit as well, the first does not wait. Because the text after a waiting picture moves up, a later picture or plate can land on another page than it does with this off, usually earlier: in the Glossary one of the 30 pictures lands a page earlier, and the rest on the same page. A full-page plate already waited like this.
- **Never leave the first line of a paragraph alone at the foot of a page** (`keepFirstLines`). The engine already keeps a paragraph's first line off the foot of a page and its last line off the top of the next. A paragraph of three lines with two lines free cannot have both, and the engine used to give up the first rule, so the first line stood alone. In a glossary that line holds the headword, which was left at the foot with its entry overleaf. With this on, the whole paragraph goes to the next page, and the page ends up to two lines short.

The two settings are turned on for the Glossary alone, through its design answers. Whether they belong in the house look is the owner's question (below).

## Done when (how we'll know it works; how the owner can try it)

- A made-up table of Hebrew, laid out with the real fonts and written to a PDF, prints every word with its first letter at the right, each point over its own letter, and the column lined up on the right (`test/hebrew-direction-pdf.test.ts`).
- On made-up books walked down the page a line at a time (`test/layout-keeps.test.ts`): without `floatPictures` some page ends more than five lines short before a picture, and with it the page fills and the picture heads the next page, never past a chapter opening; without `keepFirstLines` a three-line paragraph leaves its first line alone, and with it no first line and no last line stands alone, and a heading over the paragraph is never left at the foot; nor is the first line left alone when a footnote mark in the paragraph's second line takes room for its note.
- Pictures and plates reached close together, walked the same way (`test/layout-float-close.test.ts`: two pictures in a row, apart or at the same spot; plate, picture, plate, picture; a picture with a plate a few lines after it; a picture that waits for a small one to go under it, with a third picture or a plate at the small one's spot): every picture lies inside the text block with no text over it, none is lost, they keep the order of the text (a picture that fits where it is reached may still go before a plate waiting for its leaf, as it always could); a picture that waits heads the next page, and every picture or plate whose entry is on the page it waited on lands on that next page at the latest; and each picture lands within one page of where it lands with the setting off.
  - That last holds in these walks and in the Glossary, not in every book. A picture that did not wait can land two or three pages from its entry where an earlier wait moved the text up, so that a later picture or a plate falls at the foot of a page. In made-up books with many plates a picture has landed up to three pages earlier than with the setting off, and once five pages later, behind five plates set at one spot, as it could after any change to the text above it.
- A saved profile keeps both settings (`test/style-profile.test.ts`).
- Both settings are off in the default and every shipped look, a book's design answers turn them on, and the house look may name them (the same file).
- Each test fails when its fault is put back.
- The five other books in the shelf's KDP listings export byte for byte the same, dates aside, before and after.
- **The owner tries it:** open the Glossary trial PDF the session names, and look at the table under "Tetraktys", the pages before the pictures, and the foot of each page.

## Tried on the Glossary (12 December 2026, again after each review)

A copy of the book in a scratch folder, proofed at 10 pt with its own design, then with the two settings added to that design; the shelf was not touched. The last run is the code as it now stands, where one picture waits at a time, only where nothing else needs the next page, and only if every picture at the same spot as one going under it fits too. Both files are the same, byte for byte apart from dates, as the run before that last change, so the figures below stand.

- **Pages:** 337 both ways. All 30 pictures placed, none dropped; the one warning the small table under "U." has always given; nothing printed as a box.
- **Where each picture lands:** with `floatPictures` alone, or with both settings, 29 of the 30 pictures land on the same page as with the settings off, and one a page earlier.
- **The Hebrew table** (page 272 of the book) reads right to left, yod at the right of every row, and the column is lined up on the right, as the scan has it (looked at on the page).
- **Pages ending two lines or more short before a picture:** 13 with the settings off (12, and the opening page of "C"), 2 with them on. The file is the same, byte for byte apart from dates, as the first trial's: no picture in the Glossary has another picture or a plate close enough behind it to stop it waiting.
  - The end of "C" (pages 79 to 82, looked at): with the settings off, page 79 ended 23 lines short before the crosses. Now the text runs on to fill page 79 and the crosses head page 80. The entry of the last picture of "C" ends three lines below them, the picture will not fit under those lines, and the chapter ends there, so the picture takes page 81 on its own and page 80 ends about 14 lines short. Page 82 is the blank before "D", as before.
  - Page 294 ends about two lines short because of the headword rule, not the picture: a three-line entry goes whole to the next page.
- **Headwords alone at the foot of a page:** 7 with the settings off (and one second paragraph's first line), none with them on. The price: nine pages end about two lines short where a three-line entry went whole to the next page.
- **The five other books in the shelf's KDP listings** export byte for byte the same, dates aside, from before this work (050792d) and from the code after the first review; _The Lost Keys of Masonry_ and _The Mahatma Letters_ among them, the two with pictures and plates. The last change touches only a book with `floatPictures` on, which none of them has, and _The Lost Keys of Masonry_ exports the same again from 050792d and from the code as it now stands.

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

## The owner's rulings (12 December 2026)

- A three-line entry with only two lines free moves whole to the next page, leaving that page about two lines short, rather than splitting and leaving its last line alone at the top of the next page: "Yes".
- The house look carries both settings, so every new book gets them: "Yes". `imprint/house-look.json` on the shelf now names `floatPictures` and `keepFirstLines`; a book with a design of its own keeps its own.

## Out of scope

- A Hebrew phrase of several words still prints its words in reading order from left to right; no book here prints one yet.
- The dot triangle in the Glossary's table and the two short rules over its totals (the checker's other findings on that table).
- The bars over letters and the signs no face carries, reported separately.
