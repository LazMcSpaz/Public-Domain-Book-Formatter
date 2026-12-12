# Writing: the introduction, the notes, the editor's prose

## Purpose

Write what this edition adds to the book in the editor's voice, Etsu T.
Dhent: the introduction, the footnotes, any afterword or preamble. The prose
introduces the author and the book truthfully and warmly, and every draft is
checked by an agent other than the writer before the owner sees it. (The
glossary has its own method: [glossary.md](./glossary.md).)

## Who runs it

- **Etsu**, researcher and writer: the `etsu` agent
  ([.claude/agents/etsu.md](../../.claude/agents/etsu.md)). Builds the
  research brief, the only source of facts; writes every draft; answers
  Etsu's editor's notes.
- **Etsu's editor**: the `etsu-editor` agent
  ([.claude/agents/etsu-editor.md](../../.claude/agents/etsu-editor.md)).
  Runs every checking pass on each draft (the notes check, the fact-check,
  the bias audit, the tells across the set, the voice card and the "Never"
  lists, flatness, plain language and, for an introduction or a blurb, the
  plan and the skill's step 9 questions) and writes round notes. It never
  edits a draft.
- **The owner** approves the prose and decides every fact-check flag.
- The **typesetter** re-exports the book once the prose is landed
  ([.claude/agents/typesetter.md](../../.claude/agents/typesetter.md)).
- The **managing editor** launches each run with only its files, carries
  drafts and flags to the owner, writes the ledger, and records every
  reaction the owner gives to a piece in `voice/judgments.md` on the shelf.
  For a piece written by the full method it chooses from that file the
  judgments that bear on the piece, six at most, and hands the same ones to
  Etsu and to Etsu's editor. It keeps the table of ways in
  (`voice/writing-method.md`) and `voice/counted.json` up to date
  ([sessions.md](./sessions.md#running-the-team-the-managing-editor)).

In this document "the editor" is the owner, whose pen name is Etsu T. Dhent.
The agent that checks the drafts is always called Etsu's editor.

## The editorial stance

The shelf is occult and esoteric books and will stay so. A writer on this
material brings a lean whether asked or not: "astral body" gets a warier
register than "endocrine gland", and a reader absorbs which is which without
an argument being made. The standing rule: **it is nobody's place to assert
the absolute truth of these things, and equally nobody's place to quietly deny
it.** Hand the reader what they need to find out for themselves. Four habits,
each checkable:

- **State the established teaching plainly.** The editor holds the tradition's
  teaching to be true and writes it so, while respecting the scientific method
  as how anyone gets to the bottom of anything. He is not an arbitrator
  between two parties, so do not hedge both sides equally. "Supposed",
  "so-called" and "said to be" belong on contested claims and single-witness
  stories, never on doctrine.
- **Never push.** No arguing a reader round, no scolding a doubter, no triumph
  when the evidence goes the tradition's way. Set it out and stop.
- **Ancestry is not an argument.** That a term was borrowed, or a doctrine took
  its shape in the 1880s, is history worth giving and settles nothing about
  whether the thing is real.
- **Warmth is not imprecision.** These books invite the reader to try
  something. An entry so flat that nobody would want to try anything has
  failed, and is not more truthful for being duller.

**Editor and reader are both inside the tradition** (editor's ruling, 20
October 2026). The prose introduces the author and the book; it does not
defend, justify or prove the subject.

Four more rules that are easy to break by accident:

- **Never tell the reader what to read next.** Naming the book a quotation
  comes from identifies it; "the best place to go from here" directs, and that
  choice is the reader's.
- **Do not state the method in the reader's prose.** How the edition was made
  is between the editor and whoever makes it. A glossary that announces it
  will not tell you what to read raises a doubt nothing had raised.
- **No long dashes** (em or en) doing the work of a comma. Hyphens in
  compounds are fine.
- **The introduction speaks in the first person singular.** One man is
  speaking; the audit checks the front section for it.

## Sources for anything historical

Editor's ruling, 22 October 2026. A fact about a real person or event rests on
more than one source. Wikipedia is a place to find leads, never the only
support: the editor finds its bias real and not always visible. The
Theosophical sources are always consulted beside the others: theosophy.wiki,
blavatskyarchives.com, theosophical.org, ts-adyar.org,
theosociety.org/pasadena, the ULT sites and theosophy.world. Where their
account differs from another, the brief gives both, graded Contested, each
with its best source. This applies to research briefs, glossary evidence and
every fact-check.

## The writing method

The owner gave the team his writing skill on 12 December 2026:
[writing-without-tells](../../.claude/skills/writing-without-tells/SKILL.md),
installed unchanged so he can replace it, and preloaded by Etsu and Etsu's
editor ([the spec](../specs/writing-without-tells.md)). Removing the habits
of machine writing makes prose inoffensive; the steps that make it worth
reading are his judgments read first, nothing drafted until there is
something worth saying, and a narrator with a stake.

The voice card stays as the owner approved it, as the skill itself says. The
method sits beside it on the shelf, in `voice/`:

- `voice/judgments.md`: what the owner has said about the writing, in his
  own words, newest first, as pairs (the version he disliked, the one that
  replaced it, what he said) where there are pairs. Everything above its
  "Kept for the record" section is kept to about 3,000 words; past that,
  the oldest judgments move whole down into that section. Nobody reads it
  whole to plan a piece: the managing
  editor chooses the judgments that bear on the piece, six at most, as the
  skill says, and hands them over.
- `voice/writing-method.md`: the reader, the voice in his own words, the rule
  about first sentences with two pairs from the shelf's own drafts, the ways
  in, the ways in the approved introductions already use, and the models.
- `voice/counted.json`: the press's counted habits, and openings that fail a
  piece, read by the script (step 5).

**The full method** is for an introduction and a blurb; **the short form**,
the skill's steps 1, 3, 4, 5 and 8, for a note, a glossary entry and other
short prose. The short form reads neither `voice/judgments.md` nor
`voice/writing-method.md`: the skill leaves its step 0 out of the short
form, and the glossary's briefs already carry the owner's words on
glossaries. Where each of the skill's steps is done:

| The skill's step                                    | Here                              | Who                                                                           |
| --------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------- |
| 0. The owner's judgments, read first                | Before you start                  | the managing editor chooses them, Etsu reads them (full method)               |
| 1. Who reads it, and what they already have         | step 2, the plan                  | Etsu                                                                          |
| 2. Models, from real books                          | `voice/writing-method.md`         | Etsu (full method)                                                            |
| 3. The material, found before any prose             | step 2, the plan                  | Etsu                                                                          |
| 4. The narrator's stake                             | step 2, the plan                  | Etsu                                                                          |
| 5. A plan                                           | step 2, the plan                  | Etsu                                                                          |
| 6. Three openings, by three ways in, and one chosen | step 2, the plan                  | Etsu (full method)                                                            |
| 7. The whole piece                                  | step 2                            | Etsu                                                                          |
| 8. The script, over the piece and its set           | step 5                            | Etsu's editor                                                                 |
| 9. A reader who did not write it                    | step 8, the skill's six questions | Etsu's editor (full method); an introduction is also read cold first (step 2) |
| 10. The facts checked separately                    | step 4                            | Etsu's editor                                                                 |
| 11. The owner's words recorded                      | step 12                           | the managing editor                                                           |

## Before you start

- The book is read, and preferably checked ([checking.md](./checking.md)).
- **Read the voice card**:
  `node scripts/voice.mjs card --name "Etsu T. Dhent" --shelf ~/Public-Domain-Books-Storage`.
  Without `--name` it refuses (the shelf holds two card files). Without
  `--shelf`, run from the formatter, it silently prints an empty default card.
- **The owner's judgments, then the method** (the full method only). The
  managing editor reads `voice/judgments.md` and hands Etsu the judgments
  that bear on this piece, six at most, pairs first, quoted as they stand
  there with their headings; it hands Etsu's editor the same ones. Etsu
  reads them, then `voice/writing-method.md`, before planning, and neither
  again in later rounds: the plan carries what it took from them. The short
  form reads neither file.
- **The `etsu` and `etsu-editor` agents load only at the start of a
  session.** If one was added or changed mid-session, start a new session,
  or point a general-purpose agent at its file and tell it to adopt it; that
  fallback drops the definition's limits
  ([README.md](./README.md#what-a-definition-locks-and-what-it-does-not)).
- **Gather what the editor marked while reading**:
  `node scripts/drive.mjs reading --tag intro --json` (and `--tag note`,
  `--tag glossary`). These are the passages he actually stopped at, and they
  are the brief, not evenly spaced extracts.

## Steps

Drafts and notes live in the book's `drafts/` folder on the shelf, one set
per piece (`introduction`, `notes`, `edition-note` and the like):

- `drafts/<piece>-plan.md`: Etsu's plan, written before round 1 (step 2).
- `drafts/<piece>-round-<n>.txt`: Etsu's draft for round n, in the notation
  of `etsu.md`. Notes are `drafts/notes-round-<n>.json`, the list
  `voice.mjs check` reads (`{ "blockId", "anchorText", "text" }` each).
- `drafts/<piece>-round-<n>-notes.md`: Etsu's editor's notes on it, ending in
  a verdict.
- `drafts/<piece>-round-<n>-answers.md`: Etsu's answer to each of those
  notes, written with the next round's draft.

1. **Research brief** (Etsu). Write `research-brief.md` in the book's
   folder on the shelf: every fact about the author, the book and the people
   and events it names, each graded (Firm, Likely, Uncertain, Contested) with
   its sources, under the sources rule above. A fact not in the brief does not
   go in the prose.
2. **Plan, then draft** (Etsu). The managing editor hands Etsu the brief,
   the reading marks and, for the full method, the judgments that bear on
   the piece (Before you start), nothing more, and briefs it with the facts
   and the reader, never with the gap ("the chapter leaves this out, supply
   it"): a writer narrates its brief back as an opening. For the full method
   Etsu reads `voice/writing-method.md` itself. For an introduction, the card's
   angle and structure come first, as the card says. Then, before any prose,
   Etsu writes `drafts/<piece>-plan.md`:
   - **the reader**, in a sentence or two: who they are, what they already
     have (the heading, the back cover, what they have just read) and what
     they want from this piece. Nothing they already have is said again;
   - **the material**: each particular a reader might repeat to a friend (a
     fact or number nobody would guess; a named person and what happened to
     them; a thing that can be seen, held or heard; a place where the usual
     account is wrong or two sources disagree; a sentence strong enough to
     quote), each with where it stands in the research brief. A piece needs
     one, and a long piece one for every few paragraphs. **With none, Etsu
     does not draft**: it researches with that as the question, and if the
     brief still holds none, says so under `QUERIES:` for the owner. A
     particular is never invented, and an ordinary fact is never dressed up
     as one;
   - **the stake**: a line each on what Etsu T. Dhent thinks most people get
     wrong here, what he would insist on and why, what he likes or distrusts,
     and where he has something of his own to tell. His opinions are written
     freely; his experience is a fact, and only the owner's own account
     supplies it. One answer drives at least one paragraph, said outright
     with its reason;
   - **the plan**: which particular gets the most room, which stake drives
     which paragraph, the way in (from `voice/writing-method.md`, not one
     the neighbouring books used), what each paragraph does, and where it
     stops;
   - for an introduction or a blurb, **three openings by three different
     ways in**, each the opening the card's structure calls for, and which
     one was chosen and why.

   For notes, the short form: the reader once, then each note's particular
   and where it stands in the brief, a line each, and the stake for the set.
   (A glossary has its own short form: [glossary.md](./glossary.md), G3.)
   Etsu then writes the whole piece from the chosen opening and the material
   only. It writes in the voice rather than being argued into it afterwards,
   and writes round 1. Notes are sparing, for what a reader of
   the period knew and a reader now does not; a note is not a definition
   (definitions are the glossary's). Judge the notes by what they hang on:
   when nine in ten hang on proper names, the reader's own stopping places
   were not used. Etsu may run steps 3 and 5 on its own draft before handing
   it in, to save a round; only Etsu's editor's run counts.
   **An introduction is read cold before it goes on, every round.** The
   managing editor gives the draft, and nothing else, to a reader with the
   brief [docs/briefs/cold-read.md](../briefs/cold-read.md), and keeps what
   it reports as `drafts/<piece>-round-<n>-cold-read.md`, headed with the
   commit of the draft that was read. Etsu mends what the reading found and
   says what it did about each point in `drafts/<piece>-round-<n>-answers.md`
   (the same file later takes its answers to the editor's notes on that
   round); then the draft goes
   to Etsu's editor. The cold reader knows nothing of the book; Etsu's editor
   knows the brief, so it cannot do this job. A reader that has seen one
   round is no longer cold: each round gets a new one.

3. **Check the notes mechanically** (Etsu's editor). Make the body with
   `node scripts/drive.mjs body` (its result names the `body.json` it wrote),
   or with no driver
   `npx vite-node --config vitest.config.ts scripts/body-of.ts <book.json> <body.json>`,
   then `node scripts/voice.mjs check <notes.json> <body.json>`. Any
   `ANCHOR NOT FOUND` is a note pointing at nothing; every `check:` item is a
   date, figure or name the book itself never states, and must be in the brief.
4. **Fact-check** (Etsu's editor). List every sentence that reads as a
   literal claim about a real person, date, event or publication, and check
   each against the research brief and the sources it names (the shelf's
   `reference/` texts, or the named page, read with WebFetch). Look for no
   new sources: research is Etsu's. Flag what cannot be confirmed: the
   sentence, what could not be confirmed, and the choices (cut, soften, or
   keep as a joke), for the owner to decide. Figures of speech are left alone
   and not listed. It removes nothing itself.
   Where the draft tells something the book itself says (an incident, a
   reason, a quotation), read the book's own passage as well as the brief
   (make the body as in step 3). A brief can be wrong, and a draft can give
   the author a motive the book does not.
5. **Bias audit, and the tells across the set** (Etsu's editor). The audit:
   `node scripts/voice.mjs audit <book.json> --name "Etsu T. Dhent" --shelf ~/Public-Domain-Books-Storage`
   (or any prose file in place of the book; for notes, put their texts in a
   `.txt` in the scratch folder first, since the audit does not read a list
   of notes). It reports every hedge on a
   sentence about the tradition, the hedge ratio overall and over definitions
   only, dismissals, banned phrasing, reading directions, long dashes and a
   reading grade. A non-zero exit means every flagged passage is read. Each
   hedge is decided: kept on a contested claim or a single-witness story,
   taken off doctrine. Etsu fixes the draft in the next round and the audit is
   run again; never loosen the audit to make a draft pass.
   **The tells across the set**, beside the audit, never in its place: the
   skill's step 8, with the project's copy of its script. An introduction
   is run with the approved introductions:

   ```bash
   python3 scripts/writing/prose_lint.py <book-dir>/drafts/<piece>-round-<n>.txt \
     --counted <shelf>/voice/counted.json \
     --against '<shelf>/books/*/introduction.md'
   ```

   A blurb is run the same way with the approved blurbs,
   `--against '<shelf>/books/*/covers/blurb.txt'`. Quote the pattern, so the
   script and not the shell expands it, and add one `--against` for each
   approved piece of the kind not yet landed (the managing editor names
   them). **`--against` is for an introduction or a blurb only.** Notes are
   given as the notes' JSON with no `--against`: the notes of one book are
   the set, each note a piece. A glossary is the same, each entry a piece
   ([glossary.md](./glossary.md), G5).

   What the script does, exactly:
   - **It fails** a new piece whose first two sentences restate what was
     read, say what a text does, announce what the piece will do, name a
     gap or count ahead (the skill's patterns), or match an opening listed
     in `counted.json`; and a new piece that opens with the same three words
     as any piece before it in the run, approved ones included.
   - **It counts in each piece** the skill's habits (unnamed crowds, "not X
     but Y" and "rather than", "which is to say", "serves", directions about
     the book, "serves as", an unnamed witness, "I would", long dashes) and
     the shelf's from `counted.json`, each against its allowance for one
     piece, and the shape: sentences all of a length, no short or no long
     one, a last sentence that sums up, three sentences running on one first
     word.
   - **It counts across the set**, under ACROSS THE SET, each of the skill's
     habits used by three or more pieces of the run that are also at least
     a quarter of all the pieces read, approved ones included; and each of
     the shelf's habits that has a `pieces` number, once more pieces than
     that use it. A habit is shown there only when a new piece uses it, with
     every piece that does.
   - **It lists** every first sentence, the ledger of openings, with the new
     pieces marked `>` when approved ones are read with them.

   Approved pieces count only for the set: their own findings are neither
   printed nor failed. The last line counts the new pieces, those clean
   (nothing failed, nothing over its allowance, no shape line, not named
   across the set) and those with a failed opening. Exit 1 means a new piece failed, and nothing else;
   exit 2 means the script could not judge (a file it could not read, a
   `counted.json` it could not trust, an error), and it is run again once
   that is mended.

   Each FAIL in the new piece is a note, sent back with its reason and the
   next way in. Its other lines (over allowance, shape, across the set) are
   notes where reading bears them out, since a contrast or a list of three
   is sometimes right. Read the ledger of openings as a set: neighbours that
   open the same way are a note even when nothing fails. A habit found
   repeating that `counted.json` lacks is named in the round notes for the
   managing editor, who adds it to the file as a counted habit. An opening
   that should fail a piece is the owner's to decide: the managing editor
   proposes it to him and adds it to the openings only on his word
   ([sessions.md](./sessions.md#running-the-team-the-managing-editor)).
   Never loosen the script or `counted.json` to make a draft pass.

6. **The voice card and the "Never" lists** (Etsu's editor). The draft
   against the voice card (`voice.mjs card`, as in "Before you start"), the
   "Never" list of [product.md](../product.md) and the one at the end of this
   document.
7. **Read for flatness** (Etsu's editor). The audit cannot see it. Read the
   doctrinal passages end to end and ask whether they sound written by someone
   who finds the material alive. Any that do not are noted for Etsu to
   rewrite.
8. **Plain-language pass** (Etsu's editor), with the brief
   `docs/briefs/glossary-oblique.md`, which works on an introduction or notes
   as well as a glossary: every line that hints, riddles or points back past
   another name is noted, for Etsu to rewrite so it says the point, keeping
   the life in it.
   For an introduction, also go through the cold reading
   (`drafts/<piece>-round-<n>-cold-read.md`) one item at a time, against
   the draft as it now stands and Etsu's answers, and say of each: mended,
   cut, or still there. Check the telling against the voice card's "How an
   introduction is told". Its points are aims, not counts: note where a
   first-time reader would be lost, not where a number is exceeded.
   For an introduction or a blurb (the full method), Etsu's editor is also
   the reader of the skill's step 9, one who did not write the piece:
   - **The plan first.** `drafts/<piece>-plan.md`, handed over with the
     draft, exists and was written before round 1; one answer of its stake
     drives a paragraph of the draft, said outright with its reason; and the
     particular it chose for the most room has it. Each one missing is a
     note, with step 2 as its rule.
   - **Then the skill's six questions**, each answered in a sentence in the
     round notes. Strike the first sentence: is anything lost? Does any
     sentence talk about the piece itself or say what it is about to do?
     Does the last sentence add anything? Has it the same skeleton as its
     neighbours (the same way in, the same paragraph count, the same kind
     of ending)? Which sentence would you remember tomorrow? If none, say
     so. What does the narrator care about in this piece? If you cannot
     tell, say so. The neighbours are three approved pieces of its kind,
     which the managing editor names (for an introduction, the first three
     rows of `voice/writing-method.md`'s table of ways in, which is kept
     newest first: each approved introduction goes in at the top). They
     are read in round 1, and their skeletons written in that round's
     notes; later rounds compare with those notes and do not read them
     again.
   - **Then the owner's judgments** it was handed (Before you start): say in
     sentences how the draft differs from the passages he liked, naming the
     judgment as the rule.

   An answer that finds a fault is a note, explaining what is wrong and
   why, with this step as its rule. The cold read (step 2) does not stand in for these questions: it
   sees one piece, not its neighbours, and asks whether a first-time reader
   follows.

9. **Round notes and verdict** (Etsu's editor), in
   `drafts/<piece>-round-<n>-notes.md`, the only file Etsu's editor writes.
   - Each note quotes the sentence exactly, says the problem, and names the
     rule it breaks and where that rule is written (the voice card's
     section, the audit's line, product.md's "Never", a step of this
     document). No note without a rule. A note may say what the fix must
     achieve, never the replacement prose: Etsu writes that.
   - From round 2, Etsu's answers to the last round are read first. A note
     answered well is dropped; one that was not is raised again, saying why.
     A fix that brought in the neighbouring habit is a note too: a refused
     opening replaced by "as we saw", a question, or another way of telling
     the reader what they already have.
   - The fact-check flags stand in a section of their own, for the owner.
     They never hold up the verdict: they travel with the draft.
   - The checks run are listed with what each said: the audit's summary
     line; the script's ledger of openings as it printed it, its lines on
     the new piece, any ACROSS THE SET lines and its last line (for notes or
     a glossary, which can run to a hundred pieces, the ledger's lines for
     the pieces it named, not the whole ledger); the notes check's result.
     For an introduction or a blurb, the plan check and the six answers of
     step 8 stand in a section of their own.
   - The notes end in one of three verdicts: **passes** (no note is left for
     Etsu); **goes round again** (rounds 1 and 2 only); **does not pass after
     three rounds** (round 3 only: the draft goes to the owner with every
     round's notes and answers).
10. **Revise** (Etsu). Answer every note in `drafts/<piece>-round-<n>-answers.md`
    (what changed, or why the sentence was kept) and write round n+1. Back
    to step 3; an introduction is read cold again first, as in step 2.
11. **At most three rounds.** A draft that passes goes to the owner through
    the managing editor. One whose round 3 verdict is "does not pass after
    three rounds" goes to him too, with every round's notes and answers,
    rather than going round again.
    The fact-check flags always go to him, whatever the verdict.
    A round the owner asks for himself starts a new count: his words are
    kept beside the draft as `drafts/<piece>-round-<n>-brief.md`, and that
    round is written to them.
12. **The owner approves**, and decides each flag. The draft reaches him as
    a file he can open where he is reading: the text first, then what is
    uncertain in plain words, then the ruling asked of him. A memo asking for
    prose is answered with a proposal in its resolution, never a landed edit.
    Whatever he says about the piece, for or against, the managing editor
    records in `voice/judgments.md` the same day, in his words
    ([sessions.md](./sessions.md#running-the-team-the-managing-editor)).
13. **Land the prose** (Etsu, once approved). A note:
    `node scripts/drive.mjs annotate <blockId> --after "<phrase>" note.txt --id <id>`
    (the phrase must occur once in the block; the same `--id` replaces it;
    `annotate drop <id>` removes it). An introduction, from the round the
    owner approved:
    `node scripts/drive.mjs section add --title "<its title>" --front --from <book-dir>/drafts/introduction-round-<n>.txt --lines --id intro`.
    `--lines` is there because Etsu's drafts put each paragraph on one line;
    a file with a blank line between paragraphs needs no `--lines`. The
    introduction opens after the contents and before the body, as the house
    look sets front matter, and is listed in the contents and the e-book.
    Read the reply: `paragraphs` should be the number the draft has, and
    `order` the front sections in the order they print. An edition note goes
    after it: `section add --title "A Note on This Edition" --after intro --from <file> --lines --id edition`.
    An afterword is `--back`. Running it again is refused, and so is a title the
    book already has there; a later change to the text is
    `section intro --from <file> --lines`, and one phrase is
    `section intro --was "…" --now "…"` (`section` alone lists the sections,
    the front matter first, then the back, in the order they print). A section
    added by mistake, or in the wrong place, is taken back with
    `section drop <id>` (for example `section drop edition`), then added again;
    if it was already saved, `save` again.
    A blurb is not in `book.json`: write the approved text to the book's
    `covers/blurb.txt`, with a blank line between paragraphs and `<i>` kept,
    and the same text as `content.blurb` in `covers/softcover.json` and
    `covers/hardcover.json`, the specs the cover composer reads (it starts a
    paragraph at each blank line).
14. **Keep the voice card the source** (the managing editor, on the owner's
    word). A note the editor accepted can teach the voice:
    `node scripts/voice.mjs learn --passage "…" --note "…" --name "Etsu T. Dhent" --shelf <shelf>`.
    A change to the voice goes into the card first (`voice.mjs set`,
    `voice.mjs avoid`), then `.claude/agents/etsu.md` is changed to say the
    same; never change only one.
15. **Finish as any change to a book**: save
    (`node scripts/drive.mjs save <book-dir>/book.json`), regenerate the
    readable files (`node scripts/book-files.mjs <book-dir>` rewrites
    `introduction.md` and `notes.md`, and writes `introduction.md` for an
    introduction just added), and make one commit of `book.json` and the
    readable files. `node scripts/drive.mjs proof` gives the page each section
    opens on (`chapters`), which is how to see where a new introduction landed.
    Etsu saves and regenerates. The re-export is the typesetter's and is never
    committed ([export.md](./export.md), step 8).
    A blurb is one commit of `covers/blurb.txt` and the two specs, by Etsu.
    The covers are then redrawn and flattened by the typesetter from those
    specs ([upload.md](./upload.md), step 4 and "Covers today"); the cover
    files go to storage, never into a commit.

## Checks that must pass

- `node scripts/voice.mjs audit …` exits 0, or every flagged passage was read
  and the editor signed off, recorded in the ledger (C10 in
  [checking.md](./checking.md)).
- `node scripts/voice.mjs check <notes.json> body.json`: no `ANCHOR NOT FOUND`,
  every `check:` item found in the research brief.
- `python3 scripts/writing/prose_lint.py …` (step 5): no failed opening in
  the new piece, or each one noted, answered and put to the owner.
- A plan (`drafts/<piece>-plan.md`) written before round 1, with at least
  one particular from the research brief.
- For an introduction or a blurb: the plan checked, and the six questions
  of step 8 answered, in the round notes that passed.
- Etsu's editor's last round notes say the draft passes, or it went to the
  owner after round 3 with every round's notes.
- Etsu's editor's fact-check flags each decided by the owner.
- For an introduction: a cold reading of the round that passed, with each
  thing it found mended, cut, or put to the owner.
- No working note left in the prose (C11 in [checking.md](./checking.md)).
- `node scripts/book-files.mjs <book-dir> --check` exits 0.

## What it produces and where it goes

`research-brief.md` beside the book, and the plan, drafts, round notes and
answers in its `drafts/` folder, on the shelf; the owner's words on each
piece in `voice/judgments.md`;
the introduction as a `section` edit and the notes as note edits in
`book.json`; `introduction.md` and `notes.md` regenerated from it; a blurb
in `covers/blurb.txt` and both cover specs; a ledger
entry, written by the managing editor, naming who wrote, who checked, how
many rounds it took and what the audit said.

## Never

- Never assert or quietly deny the truth of the tradition; never hedge a
  doctrine.
- Never let a writer judge its own even-handedness; the audit and Etsu's
  editor do.
- Never use a fact that is not in the research brief, or rest one on
  Wikipedia alone.
- Never draft a piece whose plan holds nothing a reader would repeat, and
  never invent a particular, or a stake from the editor's own life, to
  supply one.
- Never let Etsu's editor edit a draft or delete; it notes and flags, and
  Etsu rewrites.
- Never go round a fourth time; after round 3 the draft goes to the owner.
- Never tell the reader what to read next, and never describe the edition's
  method in its prose.
- Never put a working note such as "(delete)" in a block's or a section's
  text; a message for a later step is a memo.
- Never land prose the editor asked for in a memo; propose it.
