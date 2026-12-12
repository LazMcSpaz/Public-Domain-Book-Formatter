# Spec: the owner's writing skill, writing-without-tells, in the writing work

The owner asked for the integration on 12 December 2026, when he gave the team the skill. The plain-English summary below was given to him in chat the same day, with the choices made in review, and he confirmed it that day: "Agreed with the skill changes".

## What it does (plain English, for the owner)

You gave the team a writing method, the skill "writing-without-tells". It is now part of how every introduction, blurb, note and glossary entry is written:

- **Your own reactions come first.** Every time you react to a piece of writing, for or against, the managing editor writes your words down exactly, with the passage and the date, in one file on the shelf, `voice/judgments.md`. Before Etsu plans an introduction or a blurb, the managing editor hands it the ones that bear on that piece, six at most, so that nobody reads the whole file every time.
- **Nothing is drafted until there is something worth saying.** Before any prose, Etsu lists what it found that a reader would repeat to a friend (a fact nobody would guess, a named person and what happened to them, a thing you can see or hold, a place where the sources disagree, a sentence strong enough to quote). If it found none, it goes back to research instead of writing.
- **The narrator has a stake.** Etsu decides what Etsu T. Dhent thinks people get wrong here, what he would insist on, and what he likes or distrusts, and lets at least one of those drive a paragraph.
- **Three openings, then one.** For an introduction or a blurb, Etsu writes three different openings, by three different ways in, and picks one. Neighbouring books do not open the same way.
- **A script checks the set.** Etsu's editor runs the skill's checking script on each new piece together with every approved introduction on the shelf, so that books in the series do not open alike or lean on the same phrases. It runs beside the existing audit, not instead of it. Your counted house phrases are in the shelf's `voice/counted.json`, so they stay private.
- **Your voice card is not changed.** The skill itself says to leave an approved card alone and put the method beside it: the shelf's `voice/writing-method.md` gives the reader, the voice in your own words, the rule about first sentences with two before-and-after pairs from real round drafts, the ways in, and model passages from real public-domain books.

## Done when (how we'll know it works; how the owner can try it)

- The skill is installed unchanged at `.claude/skills/writing-without-tells/`, so any session in the tools and the two Etsu roles can use it, and the owner can replace the folder when he updates the skill.
- `etsu` and `etsu-editor` preload it with the documented `skills:` field.
- `scripts/writing/prose_lint.py` is the skill's script with these additions, its own patterns kept word for word:
  - `--counted <file.json>`: extra counted habits read at run time, each with an allowance per piece and, if wanted, across the set; and extra openings that fail a piece as the skill's own do;
  - the skill's own counted habits counted across the set as well as per piece, as its "habits to watch, across a set of pieces" ask; a new piece named across the set is not counted clean;
  - `--against <file or pattern>`: approved pieces read for the set rules (same three opening words, a counted habit across the set) and listed among the openings, without their own findings printed or failing the run;
  - it reads the shelf's own files as prose: an introduction sheet is one piece, its subheadings, rule line, italic note and signature left out; our tags are taken out; a glossary draft gives one piece per entry and a notes list one piece per note; an initial inside a name or a title ("Herbert A. Smith", "Mme.") does not end a sentence;
  - its output is UTF-8 whatever the console, and it exits 1 only when a new piece fails, 2 when it cannot judge.
- The three introductions the owner approved under the current method (_The People of the Blue Mountains_ round 5, _A Modern Panarion_ round 4, _Thought Vibration_) pass the project's copy with the shelf's `counted.json`.
- `writing.md`, `glossary.md`, `sessions.md`, `etsu.md` (its process parts only) and `etsu-editor.md` say who does each step of the method and when. The skill's step 9 questions are Etsu's editor's, for an introduction or a blurb, with a check of Etsu's plan.
- On the shelf, in `voice/` only: `judgments.md`, `writing-method.md` and `counted.json`.
- `test/prose-lint.test.ts` and `test/prose-lint-files.test.ts` run the project's copy on made-up pieces and fail if any addition stops working; `test/writing-skill.test.ts` holds the skill's patterns word for word and its preloading.
- The owner can try it: ask for any new introduction, and Etsu's report names the material it found and the three openings it chose between; the round notes show the script's ledger of openings beside the audit's line.

## Modules touched

- `.claude/skills/writing-without-tells/` (new; the owner's files, unchanged), and `.prettierignore` so the format check leaves them alone.
- `scripts/writing/prose_lint.py` (new): the project's copy.
- `.claude/agents/etsu.md` ("The job" only) and `.claude/agents/etsu-editor.md`.
- `docs/process/writing.md`, `glossary.md`, `sessions.md`; `docs/reference/commands.md`; `scripts/CLAUDE.md`; the root `CLAUDE.md`'s working files.
- `test/prose-lint.test.ts`, `test/prose-lint-files.test.ts`, their made-up pieces in `test/fixtures/prose-lint.ts`, and `test/writing-skill.test.ts` (new).

## Rules/decisions that apply

- The skill, "When a project has a voice card or style prompt": leave the card as approved; put the method beside it; add the project's own habits to a copy of the script kept with the project.
- `docs/process/writing.md`, "Keep the voice card the source": the card and `etsu.md`'s voice sections are not touched.
- This repository is public: no book text, none of the owner's words and no drafts here; they are on the shelf in `voice/`.
- No new package: the script uses Python's standard library, which CI already runs for `harness/check.py`.

## Out of scope

- Changing the voice card or Etsu's voice sections.
- Replacing `voice.mjs audit`, the cold read or the fact-check. The script runs beside the audit; the cold read stays, beside Etsu's editor's step 9 questions; the fact-check is the skill's step 10 already.
- A check that the skill folder matches the owner's last copy: it is his to replace.
