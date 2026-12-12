---
name: writing-without-tells
description: Write or revise prose so it does not carry the repeated habits of machine writing (openings that restate and announce, every piece built on one skeleton, tidy closers, unnamed crowds) and is worth reading. Use when the user asks for prose a person will read for its own sake (a book passage, an introduction, an essay, a product page, a newsletter), when they say writing is repetitive, boring, generic or "sounds like AI", or when several pieces are written for one project. Not for code comments, commit messages or chat replies.
---

# Writing without tells

A longer list of forbidden phrases does not cure repeated habits: the writer swaps one habit for its neighbour, or drops the content the forbidden shape was carrying. What works is done in steps around the writing. This skill is those steps, a script that refuses known shapes, and the research behind them (`references/research.md`, with sources).

Removing habits makes prose inoffensive, not enjoyable. Three steps here are for enjoyment: the owner's own judgments are kept and shown to the writer (step 0), nothing is drafted until there is something worth saying (step 3), and the narrator is given a stake in the piece (step 4).

Use the whole method when several pieces are being written, or when the user has complained about the writing. For one short piece, steps 1, 3, 4, 5 and 8 are enough.

## The steps

**0. Keep the owner's judgments, and read them first.** The person the writing is for is the standard, and their reactions teach more than any rule. Each project keeps one file of them (copy `references/judgments-template.md`; name it `JUDGMENTS.md` beside the project's writing unless the project has a place for such things). Before any planning, read it. If it does not exist, make it from whatever the owner has already said in the conversation.

- Record a judgment whenever the owner reacts to a piece or a sentence, for or against: the passage quoted exactly, what they said in their own words, the date. Do not tidy their words into a rule, and do not record your own taste as theirs. Your reading of what they meant goes on a separate line marked as yours.
- A bare "better" or "I like this one" is still worth recording against the piece it was said about. Ask once what made it work, and carry on if they do not say.
- Show the writer the judgments as pairs where there are pairs (the version disliked, the version liked, the owner's reason), most recent first, and at most six or so that bear on the piece in hand. Pairs with reasons steer better than rules or models alone.
- After the reader in step 9 reports, compare the draft with the liked passages and tell the writer how it differs, in sentences.
- When a new judgment contradicts an old one, the new one stands and the old is marked superseded, not deleted.

**1. Say who is reading and what they already have.** One or two sentences: who they are, what they have just read or already know, what they want from this piece. Anything the reader already has (the heading, the previous section, the question they asked) is not to be said again in the prose.

**2. Gather models.** Three to five short passages of real writing by people, in the register wanted, each beginning a different way. Prefer writers who did the thing and had opinions about it. Fetch them from a real source and quote them exactly; never write a "model" from memory or invent one. Show them to the writer in a different order each time and say in a few words what each one does. For plain instructional prose, Nicholas Culpeper's *Complete Herbal* and William Cobbett's *Cottage Economy* (both on Project Gutenberg) serve well.

**3. Find the material before any prose is written.** Most dull pieces are dull because the writer had nothing to say that the reader could not have guessed, and no style repairs that. Go through the notes and research and list, each with where it comes from:

- a fact or number the reader would not have guessed;
- a named or placed person and what happened to them;
- a thing that can be seen, held, smelled or heard;
- a place where the usual advice is wrong, or where two sources disagree;
- a sentence from a source strong enough to quote.

The test for each is whether a reader might repeat it to a friend. A piece needs at least one that passes, and a long piece one for every few paragraphs. **If the notes hold none, do not draft.** Say so, and go back to research with that as the question (what did people who did this report, what went wrong, what is strange about it), or tell the owner the piece has nothing in it yet and ask what they know. Never invent a particular to pass the test, and never dress an ordinary fact in strong words to make it seem one.

**4. Give the narrator a stake.** Enjoyable instruction has a person in it who cares how the thing turns out. Before writing, answer in a line each, from the project's voice and the material found in step 3:

- What does this narrator think most people get wrong here?
- What would they insist on, even against the usual advice, and why?
- What do they like about this, or find tiresome, or distrust?
- Where have they something of their own to tell: a thing done, seen or tried? Only where the project's facts supply it. A narrator's opinion may be written freely; a narrator's experience is a factual claim and is never made up.

One of these answers drives at least one paragraph of the piece, said outright as the narrator's view and with its reason. It is not spread thin as adjectives. A piece in which the narrator would defend nothing is not ready. Where the project's voice rules limit this (no first person, no humour in a kind of piece), the stake shows in what is chosen, what is stressed, and what is plainly called a mistake.

**5. Plan the piece.** Decide:
- which particular from step 3 gets the most room;
- which stake from step 4 drives which paragraph;
- the way in (see below), chosen so that neighbouring pieces differ;
- what each paragraph does;
- where it stops.

Brief the writer with the facts and the reader. Do not brief with the gap ("the chapter leaves this out, supply it"), because the writer will narrate its brief back as an opening.

**6. Ask for three openings, by three different ways in, and choose.** Asking for several at once gives a wider range than asking for one.

**7. Write the whole piece** from the chosen opening and the facts only. When a sub-agent writes, give it the project's voice description, the owner's judgments from step 0, the models, the material and the stake, the plan, and the rule about first sentences below with its reason. State what to do and why; keep "never" lists short.

**8. Run the script.** `python scripts/prose_lint.py piece1.md piece2.md ...` on every piece of the project together. A failed opening is sent back with the reason and the next way in. It also prints every first sentence in one list: read that list as a set.

**9. Give it to a reader who did not write it** (a separate agent that sees the heading, the piece and the three pieces before it, and not the rules). Ask:
- Strike the first sentence. Is anything lost?
- Does any sentence talk about the piece itself or say what it is about to do?
- Does the last sentence add anything?
- Has it the same skeleton as its neighbours?
- Which sentence would you remember tomorrow? If none, say so.
- What does the narrator care about in this piece? If you cannot tell, say so.

Send the answers back to the writer as explanations of what is wrong and why. Then check that the fix did not bring in the neighbouring habit.

**10. Check the facts separately.** A rewrite for style must lose no fact and invent none. Colour that is not in the notes does not go in. Anything the narrator is said to have done or seen is checked like any other fact.

**11. Show the owner and record what they say** in the judgments file, in their words.

## The first sentence

The reader already knows what they just read and what this piece is about, because the heading or their own question told them. A first sentence that tells them either one spends their attention on nothing, and when every piece does it the whole work sounds like a lecturer clearing his throat. The first sentence states something the reader does not yet have.

Before: "The chapter you have just read gives each hour of the day and the night to a planet. It does not say how long one of those hours lasts, or when the first of them begins, and those two things are what this page supplies."
After: "An hour in these books is seldom sixty minutes long."

Before: "The chapter you have just read calls its stars by their old names and gives each a place in the zodiac. Both need a word before you begin."
After: "Regulus, which Agrippa puts in the twenty-first degree of Leo, stands tonight in Virgo."

The same reasoning runs through the piece. A sentence about the document (what a table gives, what the next section explains) is written only where the reader would otherwise be lost, and then once. A last sentence adds something, or the piece stops a sentence earlier.

## Ways in

Assign one to each piece before writing; neighbours do not share one.

1. A measure or number that surprises.
2. A worked case: one named instance carried through, the rule drawn from it.
3. A thing held in the hand.
4. A difficulty the reader will meet, said plainly.
5. A piece of the past: who did this, and what happened.
6. The first thing to do, as an instruction.
7. A quotation strong or strange enough to stand first, followed at once by what it means in practice.

## What makes a piece worth reading

- One particular a reader will remember. If a paragraph could stand unchanged in any other work on the subject, it is too general.
- An opinion the writer would defend.
- The specific case before the rule.
- Sentences of unequal length.
- People named or at least placed, where the notes name or place them. "Those who do this", "many people", "experts" at most twice in a piece.
- Trust in the reader: say a thing once.

## The habits to watch, across a set of pieces

These are the ones that survive a rewrite most often. The script counts several of them; the reader in step 9 catches the rest. The full catalogue is in `references/research.md`.

- The opening that restates, announces, names a gap or counts ahead ("two things need a word").
- Every piece on one skeleton: same way in, same paragraph count, same kind of ending.
- The tidy closer: a short maxim or a short command as the last line of every piece.
- "Not X but Y", lists of three, and "which is to say" used as default joints.
- Unnamed crowds carrying every claim.
- The habits that replace the ones above once they are refused. In the first project this skill was used on, sixteen rewritten pieces passed the script singly and an outside reader of the set then found "a man who kept a journal" in nine of them, "I would ..." fifteen times, and one story told in two pieces. So: when pieces are written in parallel, a reader must go over the whole set afterwards and count what repeats; each new habit found is added to `COUNTED`; each fact or story is told in one place; and the narrator's "I would" is kept for where he parts from common practice.
- Directions about the document in place of content.

## When a project has a voice card or style prompt

Leave the card as its owner approved it unless they ask for it to change. Put this method beside it in a short project file, next to the judgments file (the reader, the voice in the owner's own words, the first-sentence rule with two before-and-after pairs taken from the project's own drafts, the ways in, the models) and point the writer at both. Add the project's own repeated habits to `COUNTED` in a copy of the script kept with the project.
