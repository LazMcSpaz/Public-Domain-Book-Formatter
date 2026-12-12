# Spec: adding a section from a file (`drive.mjs section add`)

The owner made this a priority on 12 December 2026, passing on the KDP chat's request, because two approved introductions wait on it: a chat session had no way to put an approved introduction into a book.

## What it does (plain English, for the owner)

The editor's own pieces in a book (an introduction, a note on the edition, an afterword, a glossary) are called sections. Until now only the app's "Edit the book" screen could start a new one, and a chat session holding an introduction the owner had approved could only replace a section that was already there.

Now a session can add one from a file:

- `section add --title "<title>" --front --from <file> --id intro` puts it last in the front matter, after the contents and before the first chapter, numbered in roman and listed in the contents and the e-book. `--back` puts it last in the back matter. `--before <id>` or `--after <id>` puts it next to a section the book already has.
- The text goes in exactly as the file has it: a new paragraph at each blank line, italics kept. With `--lines`, each line is a paragraph, which is how Etsu writes drafts. A file of several lines with no blank line between them is refused, saying how to fix it, because it would print as one paragraph.
- It refuses rather than guesses: a missing title, a place naming no section, a name already used, an empty name, a missing or empty file, or a title the same part of the book already has. Running it twice adds one section, not two.
- `section drop <id>` takes a section back out, such as one added by mistake, and says what it removed.
- `section` alone lists the sections as the book prints them: the front matter first, then the back.
- Changing a section's text no longer moves it after the sections that followed it.

Nothing changes in a published book: the same book file prints the same PDF, byte for byte.

## Done when (how we'll know it works; how the owner can try it)

- On a book loaded in the driver, `section add` with an approved introduction reports the number of paragraphs the draft has, and `proof` shows it opening after the contents with a roman page number, listed in the contents.
- Running the same command again is refused and names the section to replace instead.
- `section drop <id>` removes it, and `section` lists what is left, front matter first.
- `node scripts/book-files.mjs <book-dir>` writes the introduction (the section named `intro`) to `introduction.md`, even with a foreword placed before it.
- `npm run verify` passes, and a published book proofs to the same PDF fingerprint before and after.
- The owner can ask a session: "Put the introduction I approved into the book, and show me the page it opens on."

## Modules touched

- `src/core/edits/sections.ts` (new): `newSection` (the record every door builds), `addSection`, `dropSection`, `listSections`, `printOrder`, `introductionSection` and `sectionFromFile`. `book-edits.ts`: `withEdit` keeps an amended section where it stands.
- `scripts/lib/section-options.mjs` (new): every form of the `section` verb reads its arguments here.
- `scripts/drive.mjs`: `section add`, `section drop`, the listing, and `section <id> --from` reading its file the same way.
- `scripts/book-files.mjs`: finds the introduction through core.
- `src/app/App.tsx`, `BookEditor.tsx`, `ProofSheet.tsx`: build a new section with `newSection` (the same edit as before).
- Tests: `test/sections.test.ts`, `test/section-list.test.ts`, `test/section-print.test.ts`, `test/section-options.test.ts`, `test/section-add-wired.test.ts`, `test/book-files-introduction.test.ts`.
- Docs: `docs/reference/commands.md`, `docs/process/writing.md` (step 13), `docs/process/glossary.md`.

## Rules/decisions that apply

- Root CLAUDE.md: published books must not change; no book text in this repository (every test book is made up).
- `scripts/CLAUDE.md`: a script never reimplements core; anything a session needs from the browser is a driver verb.
- `src/core/CLAUDE.md`: sections print in the order their edits stand, so a new one is built only by `newSection` and placed by `addSection`, at every door.
- No new package.

## Out of scope

- Moving a section that is already there to another place (drop it and add it again).
- Writing the shelf's `introduction.md` or other readable files: `book-files.mjs` does that after `save`, as before.
- The blurb, which lives in the cover files, not in the book.
