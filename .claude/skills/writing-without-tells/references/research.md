# Stopping the repeated tells in our passages: research and method

Researched 2026-12-07 from public web pages. Each claim is marked by how I know it:

- **[read]** I fetched the page and the claim is on it.
- **[snippet]** I saw it only in a search-result summary, not on the page itself.
- **[inference]** My own conclusion; no source says it in these words.

Sources are numbered and listed at the end.

## The short answer

The habit the owner named has a name in the catalogues: **preamble, or announce-then-answer**, joined to **restating context the reader already has**. It is a recognised structural tell, not a quirk of our voice card. The sources agree on three things that bear on why the voice card has not cured it:

1. Stylistic habits of instruction-tuned models survive prompting. Reinhart et al. gave models a 500-word human sample and asked for more in the same style; the output still diverged measurably [2, read].
2. Lists of banned patterns are weak and sometimes harmful: the model swaps in a neighbouring tell or drops content [6, 8, 9, read].
3. What does work is done outside the single writing prompt: a plan that gives each piece a different way in, real exemplars, a separate checking pass, and a script that rejects known shapes [3, 5, 7, 12, read].

So the cure is a pipeline change with a smaller prompt change, not a longer voice card.

## 1. Catalogue of structural and rhetorical tells

Vocabulary tells (delve, tapestry, pivotal) are left out except where noted; our problem is shape.

### Openings

| Tell | Definition | Example | Source |
|---|---|---|---|
| Preamble / announce-then-answer | Previews what is coming instead of giving it | "Two constraints shape the design." Ours: "Both need a word before you begin." | 4 |
| Wrong reader / restated premise | Re-explains what the reader already has in front of them | Ours: "The chapter you have just read gives each hour..." | 5 (category F) |
| Text about the document, not the subject | The passage describes itself | "...those two things are what this page supplies." | 5 (category E) |
| Reasoning leak | Narrates the writer's own moves | "what it changes is worth being precise about" | 4 |
| Compulsive counting | Announces the number of items before giving them | "Five things we wish to discuss"; ours: "those two things" | 4 |
| Hollow opener | Stock run-up before the first fact | "In today's fast-paced world" | 6, 7 |
| Staged run-up | Builds to a claim that needed no build | "Here's the thing about..." | 4, 5 |
| Navigational transition | Marks the join between sections | "Now that we've covered X" | 7 |
| Buried lead | The load-bearing claim arrives late | Key claim in paragraph three | 6 |

### Sentence shapes

| Tell | Definition | Example | Source |
|---|---|---|---|
| Negative parallelism | "Not X but Y", "not just X but also Y", "Y rather than X" | "It's not bold. It's backwards." | 1, 4 |
| Corrective framing | Newer cousin: "does not establish", "should not be confused with" | Wikipedia dates this from mid-2026 | 1 |
| Rule of three | Triads used to seem complete | "fast, flexible, and easy to use" | 1, 4, 7 |
| "Not X. Not Y. Just Z." | Tripled negation before a reveal | "Not a bug. Not a feature. A fundamental design flaw." | 4 |
| Question then answer | Rhetorical question answered at once | "The result? Devastating." | 4 |
| Trailing -ing clause | Tacks vague significance onto a fact | "...reflecting its continued relevance" | 1, 4 |
| Present participial clauses generally | 2 to 5 times the human rate in instruction-tuned models | "Brian, leaning on his agility, dances..." | 2 |
| Nominalisations | 1.5 to 2 times the human rate; dense, noun-heavy style | "the establishment of" for "set up" | 2 |
| Avoiding "is" | "serves as", "stands as", "boasts" | "serves as a reminder" | 1, 4 |
| Anaphora | Several sentences begin with the same words | "They assume... They assume..." | 4 |
| Elegant variation | A new name for the same thing each time | "the dashboard... the interface... the portal" | 1, 4 |
| Hedging filler | Softeners that say nothing | "It's worth noting that" | 4, 7 |
| Em dash habit | Dashes as the default joint | Wikipedia now calls this historical: newer models were tuned off it | 1 |
| Mannered prose | Metaphor and flourish where a literal phrase exists | "a dial worth turning" for "a parameter worth varying" | 11 |

### Paragraph and whole-piece shapes

| Tell | Definition | Example | Source |
|---|---|---|---|
| Tidy closer | Last line restates the point as a maxim | One-line closers, "quotable one-liners" | 4, 5 |
| Signposted or summarising conclusion | "In summary", "Overall" | Wikipedia: fading in newer models but not gone | 1 |
| Tie-back | Loops the end back to the question | "So, to answer your question..." | 4 |
| Fractal summaries | Summary at every level | "In this section we'll..." then "as we've seen" | 4 |
| Short punchy fragments | One-line paragraphs for false weight | "He published this. Openly. In a book." | 4 |
| One-point dilution | One point restated many ways | | 4 |
| Uniform paragraph length and rhythm | Every paragraph the same size and cadence | | 5, 8 |
| "Despite these challenges" | Problem raised only to be waved away | | 1, 4 |
| Same skeleton across pieces | Each piece looks fresh; the batch converges | LLM stories reuse plot elements across runs far more than human ones | 13 |

Two cautions from the sources. Wikipedia says its list is descriptive: the signs are symptoms, and fixing only the surface "could just make detection harder" [1, read]. And it lists what is *not* a sign: clean grammar, transition words alone, plain or fancy style alone.

## 2. What works and what does not

### Banned-pattern lists: weak, and they displace

- Anthropic's guidance for Claude is to say what to do instead of what not to do, and to give the reason for a rule so the model can generalise from it. Its example: "NEVER use ellipses" is less effective than explaining the text will be read aloud [10, read].
- A practitioner test on Gemini: banning "not X but Y" made the answer drop the very ideas that need contrast. One informal comparison, so a hypothesis only. His advice: never ban logical connectors; fix style by editing afterward [9, read].
- The avoid-ai-writing skill has a standing rule, "Don't swap one tell for another", and the Humanizer skill names the tells that most often survive a rewrite: contrasts, one-line closers, triads, dashes, bold labels [5, 8, read]. Both treat substitution as the normal failure.
- The style-tells catalogue says the same from the editing side: restructure the sentence, do not substitute a word [6, read].
- Research on negation: models handle negated prompts worse, and a 2026 preprint on one open model found the model attending to the forbidden word in most failures [snippet, 16]. Not read in full; treat as supporting colour.
- Word lists go stale as models change; Wikipedia's own em dash entry is now filed under "historical" [1, read].

**[inference]** Our voice card very likely names the patterns it forbids. Each named pattern is also a reminder of it, and a model told not to restate the chapter will find the nearest allowed way to orient the reader, which is the same move in other words.

### One exception: defining the anti-pattern with its reason

Anthropic's own fix for "mannered prose" is a short paragraph that defines the fault, shows two before-and-after pairs, and says why it irritates the reader [11, read]. That is a negative instruction that works because it is a definition with a reason and a replacement, not a list. It is the model for how to write our one rule about openings.

### Real exemplars

- Anthropic: examples are among the most reliable ways to steer tone and structure; use 3 to 5; make them relevant and **diverse** so the model does not copy an unintended pattern; wrap them in tags [10, read].
- Anthropic: match the style of the prompt to the output wanted [10, read]. **[inference]** A voice card written as bullets and bans pulls toward list-shaped, rule-conscious prose. The card should itself be written in the register we want.
- Limits: exemplars alone do not close the gap [2, read]. The TICL paper found few-shot examples insufficient for an author's style; what helped was generating, comparing with the real text, and feeding back an *explanation* of the difference. Removing the explanations cost the most [12, read].
- **[inference]** For us: 4 or 5 short passages of real plain instructional prose (an old almanac's explanation of the hours, a craft manual, a field guide), each opening a different way, none opening by referring to another text. Rotate them between pieces so no one exemplar's skeleton is copied.

### Separate jobs

- Anthropic names the chain: draft, review against criteria, refine, each a separate call so it can be inspected [10, read]. Self-Refine reported about 20 points average gain from feedback-then-refine over one-shot generation [snippet, 15].
- The editing skills all run as audit, rewrite, then a re-check of the survivors, with scripted detectors alongside, and insist the edit lose no fact [5, 8, read].
- Decoding-level bans (Antislop) work by backtracking and resampling when a pattern appears, and hold up at thousands of patterns where token bans fail [3, read]. We cannot reach the sampler through the API. **[inference]** Reject-and-regenerate by script is the same idea done from outside: the pattern is refused after the fact instead of argued with beforehand.

### Openings

- Style-tells catalogue: delete the opener and begin with the first specific sentence [6, read]. Dynatrace: start with the claim; cut navigational transitions and fix the order so none is needed [7, read].
- Zinsser, by summary: the lead is "a hook, not an introduction"; there is no formula; leads come from a striking fact, a plain story, a detail found by over-researching [14, read]. Google's technical writing course: the opening sentence carries the paragraph's point [17, read].
- Pinker, by summary only: signposting belongs to speech, where listeners need reminding; on the page it is mostly redundant. One critic replies that some advance notice does help [snippet, 18].
- **[inference]** In a printed book the heading does the orienting. "On the length of the hours", set after the chapter on hours, says everything our first sentence says. Once the heading carries the link, the first sentence is free to be a fact.

### Variety across many pieces

- Batches converge even when single outputs look fresh; judge the set, not the piece [13, read; and snippet].
- Asking the model for several candidates at once widened creative range 1.6 to 2.1 times over asking for one [19, read].
- Generating in sequence with earlier outputs shown and a different one asked for is a tested mitigation; so is assigning a different perspective to each piece [snippet, 13].
- **[inference]** Hence a ledger: every finished piece records its opening sentence and the kind of opening, and the next piece is assigned a kind not recently used.

### What makes explanatory prose interesting

From the editors and guides read: take a position you would defend; back each claim with a number or a named thing; if a paragraph could appear unchanged in any other book, it is too general [7]. Add the specific known detail where the text is generic, keep opinions and asides, vary sentence length [5]. Endings should not summarise; stop when the piece has landed [14]. Provost's line that several sentences of one length together are monotonous [snippet, 14]. Removing tells is not enough: Humanizer says the result must still sound like a person, and both skills forbid inventing a detail to get there [5, 8].

## 3. Recommended method for our passages

In order of expected effect.

### A. Take the orienting job away from the prose (do first)

1. Give every passage a plain heading that names its subject. The heading is the link to the chapter.
2. Change the writer's brief. At present the task is, in effect, "the chapter leaves these things out; supply them", and the writer narrates its brief. Brief it with the facts and the reader, not the gap: "The reader has just finished the chapter and remembers it. Here are the facts to convey."
3. One rule about openings, written as a definition with its reason, after Anthropic's mannered-prose model: "The reader has the chapter fresh in mind and the heading tells them the subject. A first sentence that tells them what they read, or what this page is about to do, spends their attention on nothing. The first sentence states a fact the reader does not yet have." Give two before-and-after pairs from our own drafts.

### B. Plan before writing

4. A planning step returns, per passage: the single most interesting true particular in the research notes; the assigned opening kind; what each paragraph must do; where it stops.
5. Opening kinds to rotate: a number or measure ("An hour of this kind is seldom sixty minutes"); a worked case on a named date and place; an object or instrument; a difficulty the practitioner meets; a short history; a plain instruction. The ledger forbids the same kind twice running and shows the writer the last several first sentences.
6. Ask for three candidate openings of different kinds, then choose, instead of asking for one.

### C. Rewrite the voice card

7. Cut the ban list. Keep positive description, the reader, and reasons. Write the card in the target register, as prose.
8. Add 4 or 5 real exemplars in tags, varied in opening, rotated between runs.

### D. Check, then script, then regenerate

9. Checker agent (separate call, does not see the voice card's rules as a list of sins; sees the passage, the heading and the facts). Questions:
   - Delete the first sentence. Is anything lost that the heading and chapter do not already give? If not, it fails.
   - Does any sentence describe the passage itself or what it will do?
   - Does the last sentence add a fact, or restate?
   - Are all facts from the notes still present and unchanged?
   - Read with the last three passages: same skeleton?
   On failure it returns an explanation of the difference from the exemplars, which goes back to the writer (the TICL finding).
10. Script: run the checks below on every draft. A hit in the first two sentences rejects the draft outright and regenerates with the next opening kind. Hits elsewhere are counted against a small allowance, since contrast and triads are sometimes right.
11. After any fix, re-check for the survivors and for the neighbour: a banned restatement replaced by "As we saw", "Agrippa's chapter gives...", or a question.

### Scriptable checks

Apply to our own passages only, never to the old texts. "Opening" means the first two sentences.

Restating what was read (opening):
- "you have just read / seen / finished", "as you have seen", "as we saw"
- first sentence's subject is the chapter, section, table, text, book or its author followed by gives, lists, calls, names, tells, describes, assigns, sets out
- "the preceding / foregoing / previous / last chapter", "the chapter above", "the table above"

Announcing (anywhere, fatal in the opening):
- "this page / note / passage / section" followed by supplies, explains, gives, sets out, shows, covers, will
- "what follows", "in what follows", "here follows", "below is / are", "here is how"
- "needs a word", "a word on / about", "before you begin", "before going further", "first, a note"
- "we will / shall", "let us", "it is worth / useful / necessary to", "it remains to"
- "what this page supplies", "is what ... supplies / explains"

Naming the gap (opening):
- "it / the chapter / the text / the author does not say / tell / explain / give / mention / state"
- "is left unsaid / unexplained", "is silent on", "leaves out", "takes for granted", "assumes you know"

Counting ahead (opening):
- "two / three / several / a few / both" followed by things, points, matters, questions, or by need / needs

Draft expressions:

```
\byou have just (read|seen|finished)\b
\bas (you|we) (have )?(just )?(seen|read|saw)\b
^(The|This|That|Agrippa'?s?) (chapter|section|table|text|passage|book)\b[^.]{0,80}\b(gives|lists|calls|names|tells|describes|assigns|sets out)\b
\b(preceding|foregoing|previous|last) (chapter|section|pages?)\b
\b(this|these) (page|note|passage|section)s? (supplies|supply|explains?|gives?|sets? out|shows?|covers?|will)\b
\b(in )?what follows\b|\bhere follows\b|\bbelow (is|are)\b
\bneeds? a word\b|\ba word (on|about)\b|\bbefore (you begin|going further)\b
\b(we|I) (will|shall)\b|\blet us\b|\bit (is|will be) (worth|useful|necessary|helpful) to\b
\b(it|the (chapter|text|author|book)) does not (say|tell|explain|give|mention|state)\b
\b(two|three|several|a few|both)( of them)? (things|points|matters|questions|needs?)\b
```

Other shapes (count per passage, allow few):
- "not only / just / merely ... but"; "is not X, it is Y"; "rather than"
- three items joined "A, B, and C": more than one per passage
- sentence ending in a comma and an -ing clause
- "serves as", "stands as"
- last sentence: under eight words, or begins "So", "Thus", "In short", "That is why", "With that"
- question mark followed by a sentence of under six words
- em dashes: count

Measures across the set (the ledger):
- first three words of each passage: no repeats within the last ten
- grammatical subject of the first sentence: flag if "the chapter" or "you" more than rarely
- sentence lengths: flag a passage whose lengths barely vary, or with no sentence under eight words and none over twenty-five
- paragraph count and sentences per paragraph: flag if identical to the previous two passages
- first word of consecutive sentences repeated three times

## Sources

1. https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing — Wikipedia's editor-maintained field guide to signs of AI text; read in three parts. One section ("false ranges") did not come through in my reading.
2. https://arxiv.org/html/2410.16107v2 — Reinhart et al., "Do LLMs write like humans?" (PNAS 2025); full text read.
3. https://arxiv.org/abs/2510.15061 — Paech et al., "Antislop" (ICLR 2026); abstract read.
4. https://tropes.fyi/directory — community directory of 49 AI writing tropes with examples; read.
5. https://raw.githubusercontent.com/blader/humanizer/a32f24407364c74c812b43c15926d638bee1e072/SKILL.md — "Humanizer" editing skill: pattern categories and a four-step rewrite process; read.
6. https://product-on-purpose.github.io/writing-style-catalog/design-standards/style-tells/ — a documentation project's list of style tells and fixes; read.
7. https://styleguide.dynatrace.com/docs/best-practices/remove-ai-writing-patterns-from-content — a corporate style guide's page on removing AI patterns; read.
8. https://cdn.jsdelivr.net/gh/conorbronsdon/avoid-ai-writing@main/SKILL.md — "avoid-ai-writing" audit skill: tiers, passes, scripted checks; read (its pattern reference file was not included).
9. https://habr.com/en/articles/1032620/ — practitioner essay with one informal experiment on banning "not X but Y"; read.
10. https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices — Anthropic's prompting best practices; relevant sections read.
11. https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-1 — Anthropic's model guide; "Writing density" section read.
12. https://arxiv.org/html/2502.08972v3 — "Tuning-Free Personalized Alignment via Trial-Error-Explain" (TICL); read except the last tenth.
13. https://arxiv.org/html/2501.00273v2 — "Echoes in AI": repeated plot elements across LLM outputs; read. Related batch-diversity papers seen in search results only.
14. https://litcharts.com/lit/on-writing-well/chapter-9-the-lead-and-the-ending — study-guide summary of Zinsser on leads and endings; read. Provost's sentence-length passage seen in search results only.
15. https://arxiv.org/abs/2303.17651 — Madaan et al., "Self-Refine"; search summary only.
16. https://arxiv.org/html/2601.08070v1 and https://arxiv.org/abs/2209.12711 — preprints on negative instructions and negated prompts; search summary only.
17. https://developers.google.com/tech-writing/one/paragraphs — Google's technical writing course on paragraphs; read.
18. https://archive.blogs.harvard.edu/pamphlet/2014/09/29/inaccessible-writing-in-both-senses-of-the-term/ — a response to Pinker on signposting; search summary only. Pinker's book itself was not read.
19. https://arxiv.org/abs/2510.01171 — "Verbalized Sampling" (ICML 2026); abstract read.
20. https://developers.openai.com/cookbook/examples/gpt-5/gpt-5_prompting_guide — OpenAI's GPT-5 prompting guide; read. Relevant points: contradictory or over-emphatic instructions hurt; a private rubric before answering helps.
21. https://arxiv.org/abs/2406.07016 — Kobak et al. on excess vocabulary (Science Advances 2025); search summary only. Vocabulary-level, so little used here.

Not reached or not attempted: the Science Advances and PNAS journal pages (arXiv versions used); Pinker's and Zinsser's books themselves; the tropes.fyi mirror gists. No site showed a CAPTCHA or login wall.
