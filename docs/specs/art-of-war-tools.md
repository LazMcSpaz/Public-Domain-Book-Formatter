# Spec: four tools from the Art of War reading

Written after the fact: these four were made in the chat that read _The Art of War_, on its own branch, and brought onto `main` together. This spec says what each does, so the review and the owner have one place to check them against.

## What it does (plain English, for the owner)

**1. Windows file names, and a crop sheet cut from boxes (`boxsheets`).**

- On Windows the tools took the whole path (`C:\Users\…\scan.pdf`) as a scan's name, so a reading taken there was filed under a name no other computer gave the same scan. A scan is now named by its own file name on every computer.
- `drive.mjs boxsheets <list> <folder>` makes sheets of small pictures cut from the scan, one for each place in the list, each with a red ring round the place and a short label above it. The places are given by their position on the page, not by their spelling, because the places worth looking at are often the ones the OCR spelt as nonsense or missed. A helper agent then types what each ring holds. A list with a mistake in it is refused whole before anything is cut. The sheets show the book's print, so they are never written inside the tools, and a run that stops early leaves no empty folder behind.

**2. Where each line sits, from the second reader (`second --boxes`).**

`drive.mjs second` runs a second OCR engine over the pages, to compare with our reading. With `--boxes <file>` it also writes where each line sits on the page and how sure the engine was of it, so `boxsheets` can cut a picture of each place the two readings disagree. Pages already read are read again for this, because only their text was kept.

**3. A new kind of passage: commentary.**

Some books print a commentary under each passage, in smaller type, in the body of the page: in _The Art of War_ the translator's notes sit under each numbered paragraph. That is neither a footnote (no mark, not at the foot) nor a quotation. The new kind, `commentary`, is set at 0.85 of the body size, on the full width with no indent, hyphenated and carried over a page turn like ordinary prose. The e-book gives it a smaller style of its own, and the app's editor and reading view show it small too. Its final look is settled at the design gate.

On its own branch it was first called `note`. In a book file `note` already means the editor's own footnote, so it was renamed before reaching `main`. Anything saved under the old name (the passages themselves, and any change that turned a passage into one or added one) is read as commentary. The editor's footnotes are never touched. The book file's version goes from 23 to 24, so an app open in a tab from before this change refuses a book with commentary in it instead of quietly dropping it on its next save.

**4. A book's catalogue card, written one way at every door (`shelf-card.ts`).**

Each book on the shelf has a small card (`about.json`) that the shelf's list reads: how many pages, how many are read, how many notes and corrections. Five things write it: the app's save, the app's queue of waiting changes, `drive.mjs card`, `shelf-new-book.ts` and the new `scripts/shelf-card.ts`. They now all build it with the same function and lay it out the same way, so a card written by one is never rewritten as a whole new file by another. `shelf-card.ts` writes the card alone, with no browser and no other sheet touched, for a book whose rulings sheet is written by hand.

## Done when (how we'll know it works; how the owner can try it)

- Every book already published lays out to the same PDF and e-book, byte for byte, before and after.
- `second --boxes` writes the boxes file; `boxsheets` cuts ringed, labelled sheets from it; both refuse a folder inside the tools.
- A test passage marked as commentary prints smaller, flush left, hyphenated, and joins across a page turn; the editor shows it small.
- A book saved under the old name `note` opens with its commentary intact, and its footnotes unchanged.
- A card written by any of the five doors is the same file as the others would write, apart from the time.
- The owner can try it: open a book in the editor, pick a paragraph and choose "Commentary (small type)" from the kind list; it shrinks at once, and the next proof shows it smaller on the page.

## Modules touched

- `src/core/transcribe/schema.ts`: the `commentary` kind; `withCurrentKind` and `currentKindName`, the old name read as the new.
- `src/core/layout/paginate.ts`, `src/core/assemble/`, `src/core/coherence/page-turns.ts`, `src/core/speech/script.ts`: commentary set, joined, checked and read aloud like prose.
- `src/core/project/saved-run.ts`: schema 24; old changes naming `note` kept as commentary.
- `src/core/edits/book-edits.ts`: the same, for scripts that read a book file directly.
- `src/core/sync/card.ts`: `catalogueCard` and `cardText`.
- `src/core/witness/box-sheets.ts`: the list, the sheets, each crop and its ring, and the order pages are rendered and let go in.
- `scripts/drive.mjs`: file names, `second --boxes`, `boxsheets`, `card`; `scripts/lib/second-options.mjs`; `scripts/shelf-card.ts`, `scripts/shelf-new-book.ts`; `scripts/epub-of.ts`; `scripts/batch.mjs`.
- `src/app/BookEditor.tsx`, `src/app/ProofSheet.tsx`, `src/app/styles.css`; `src/platform/browser/shelf*.ts`.
- `docs/reference/commands.md`, `docs/BRIEF-reading.md`.

## Rules/decisions that apply

- Root CLAUDE.md: published books must not change; the shelf is the source of truth; book text never goes in this repository.
- `src/core/CLAUDE.md`: a card is built by `catalogueCard` and written by `cardText` at every door; a block kind never takes a name an edit kind has.
- `scripts/CLAUDE.md`: never reimplement core logic in a script; a script that writes book work refuses the tools repository.
- `src/core/project/saved-run.ts`: bump the schema on any shape change an older app would drop.
- No new package.

## Out of scope

- Commentary's final look (size, spacing) for a given book: the design gate.
- Renaming the commentary blocks already stored as `note` in the Art of War book: they are read correctly, and the next save writes the new name.
- Splitting `drive.mjs`.
