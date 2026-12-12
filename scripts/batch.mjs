/**
 * Split a drafted chapter into the batches a reading session hands to subagents.
 *
 * The reading is done by subagents (PROCESS-reading.md, Stage 5) and preparing
 * one used to be a page of throwaway shell in every session — which is how the
 * two things that actually decide the bill got forgotten. Both are measured:
 *
 * **Tell the reader to open its renders three at a time.** Over one chapter of
 * *Isis Unveiled*, the same six leaves cost 29,216 tokens a leaf read one at a
 * time and 22,519 read all at once, and the expensive one found nothing the
 * cheap one missed — every turn re-sends the accumulated context, so cost per
 * leaf tracks *tool calls per leaf*. That measurement is why the brief once
 * said "open them all in one block", and it was the wrong conclusion from a
 * right number, because it left out what a failure costs.
 *
 * **The render-loading turn times out, and it is not a size threshold.** Six
 * batches of this volume died at exactly that line — three opening fourteen
 * images, three opening *seven* — while batches of six, seven, ten, twelve,
 * thirteen and fourteen came through. Size raises the risk and does not decide
 * it. What settles the question is that the timeout is unrecoverable: it ends
 * the reader where it stands and the batch is lost whole, so the old fallback
 * ("if that times out, open two smaller groups") was advice nobody could take.
 * Three at a time is four or five turns on a fourteen-leaf batch rather than
 * one — not the fourteen that full leaf-by-leaf interleaving costs, which is
 * what the 30% figure was measured against — and a batch that has to be read
 * again from nothing costs all of it.
 *
 * What that means in practice: **keep the batch at the cheap size and expect to
 * relaunch one now and then.** Nothing is lost when it happens — the agent dies
 * before writing anything, so the output path does not exist and every other
 * batch is untouched. Splitting the load into two smaller blocks is worth
 * telling a reader to try on a retry; it is not worth paying for up front.
 *
 * **Give the reader a lean draft.** `structural` and the settled `hyphens` are
 * the parent's record, not the reader's material: the hyphens have already been
 * applied to the text, the unsettled ones belong in the brief by name, and two
 * `structural` lines repeat verbatim on every leaf. Taking both out puts the
 * draft at 80% of its size, and it is in context for every turn. Chapter III of
 * Isis read at **12,983 tokens a leaf** against Chapter I's ~26,000.
 *
 * What goes in a brief beyond that is what the deterministic rules **could not**
 * settle — the hyphens the volume attests both ways or neither, and the folios
 * its own numbering disputes — because those are the only places a reader with
 * the render is worth more than a lookup.
 *
 * ## Usage
 *
 *   node scripts/drive.mjs draft ch4.json 157 158 ... 182
 *   for n in $(seq 157 182); do node scripts/drive.mjs leaf $n ch4-$n 150; done
 *   node scripts/batch.mjs ch4.json out/ch4 --per 13 --renders out/ch4/leaves \
 *     --prefix ch4 --seam out/ch3-tail.txt
 *
 * Then give each `<letter>-brief.md` to one subagent, and check what comes back
 * before landing it:
 *
 *   node scripts/batch.mjs --check out/ch4/A-done.json out/ch4/A-draft.json
 *   node scripts/drive.mjs transcribe <scan.pdf> out/ch4/A-done.json
 *
 * `--check` is the half `transcribe` cannot do. `parsePageTranscription`
 * refuses a field it does not know and `verifyPage` compares the leaf against
 * OCR, but by then the notation has been parsed into word indices — so an
 * unclosed `<i>`, which `parseInlineMarkup` reads as "italic to the end of the
 * block" and reports nowhere, is invisible from that side. This runs over the
 * raw JSON, where the tags still exist.
 */
import { readJsonSync } from './lib/json-file.mjs'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { driftVerdict, emptyByRole } from './lib/drift.mjs'
import { PAGE_FIELDS, BLOCK_FIELDS, BLOCK_KINDS } from './lib/batch-fields.mjs'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const argv = process.argv.slice(2)
const flag = (name, fallback = null) => {
  const i = argv.indexOf(`--${name}`)
  return i === -1 ? fallback : argv[i + 1]
}

/**
 * What came back from a reader, checked against what it was given.
 *
 * Deterministic and cheap, and it runs before anything is stored. Four things:
 *
 * - **Every leaf came back.** A batch quietly short of a leaf lands without
 *   complaint and the book has a hole in it.
 * - **Balanced inline markup.** `parseInlineMarkup` treats an unclosed `<i>` as
 *   marking the rest of the block — the least surprising reading of a typo, and
 *   silent. Here the tags still exist as text, so it can be counted.
 * - **Word drift against the draft.** The reader is correcting, not
 *   transcribing, so a leaf that moved more than a few per cent either dropped
 *   something or wrote something. `verifyPage` measures against OCR, which is a
 *   different and rougher comparison.
 * - **A footnote filed under one mark and opening with another.** The same rule
 *   `verifyPage` applies, asked early enough to stop the batch.
 */
function checkBatch(donePath, draftPath) {
  const done = readJsonSync(resolve(REPO, donePath))
  const draft = draftPath
    ? new Map(readJsonSync(resolve(REPO, draftPath)).map((p) => [p.pageIndex, p]))
    : null

  // The schema's own lists, not a shorter one written from memory. See
  // `lib/batch-fields.mjs` for why they are written twice and what keeps them
  // level.
  const PAGE = new Set(PAGE_FIELDS)
  const BLOCK = new Set(BLOCK_FIELDS)
  const KINDS = new Set(BLOCK_KINDS)
  const problems = []
  const notes = []

  if (draft) {
    const back = new Set(done.map((p) => p.pageIndex))
    const absent = [...draft.keys()].filter((n) => !back.has(n))
    if (absent.length > 0) problems.push(`leaves missing from the reply: ${absent.join(', ')}`)
  }

  // Tokens carrying a letter or a digit, not every run of ink. The analysis
  // columns of *Patterns* Vol. II quote each phrase between spaced dots, and
  // OCR reads `. . .` as three tokens where the reader writes one: leaf 118
  // went from 196 tokens to 163 on that alone, a -17% that read as a fifth of
  // the page lost, while its lexical words went 125 to 125. A dropped or
  // invented passage is made of words, and this counts those.
  const words = (t) => t.split(/\s+/u).filter((w) => /[\p{L}\p{N}]/u.test(w)).length
  for (const page of done) {
    const n = page.pageIndex
    for (const key of Object.keys(page)) {
      if (!PAGE.has(key)) problems.push(`leaf ${n}: unknown field \`${key}\``)
    }
    for (const [i, block] of page.blocks.entries()) {
      for (const key of Object.keys(block)) {
        if (!BLOCK.has(key)) problems.push(`leaf ${n} block ${i}: unknown field \`${key}\``)
      }
      if (!KINDS.has(block.kind)) {
        // `note` never was a block: the editor's notes are edits. The small
        // type under a passage that it is usually meant for is `commentary`.
        const hint = block.kind === 'note' ? ' (small type under a passage is `commentary`)' : ''
        problems.push(`leaf ${n} block ${i}: kind \`${block.kind}\`${hint}`)
      }
      for (const tag of ['i', 'b']) {
        const open = (block.text.match(new RegExp(`<${tag}>`, 'gu')) ?? []).length
        const close = (block.text.match(new RegExp(`</${tag}>`, 'gu')) ?? []).length
        if (open !== close) {
          problems.push(
            `leaf ${n} block ${i}: ${open} <${tag}> against ${close} </${tag}> — an unclosed ` +
              'tag marks the rest of the block and nothing downstream reports it'
          )
        }
      }
      if (/&(lt|gt|amp);/u.test(block.text)) {
        problems.push(`leaf ${n} block ${i}: HTML-escaped markup in the text`)
      }
      if (block.kind === 'footnote') {
        // Symbols only, never a digit. A note that opens `1 Kings, i. 1-4`
        // is citing a book of the Bible, not carrying the marker `1` — see
        // `printedMarker`, which learned the same lesson from leaf 275.
        //
        // A **doubled** mark is one marker: past six notes a leaf starts again
        // with `**`, `††`, `‡‡`, and leaf 358 of *Isis Unveiled* Vol. I uses all
        // three. Matching a single symbol read `** With the Gnostics` as `*` and
        // refused a sound batch three times over. Only a repeat of the same
        // symbol counts, and only two — `printedMarker` says why, and this
        // pattern is a copy of it because that module is TypeScript and this is
        // a Node script. Change one and change the other.
        const printed = /^\s*([*\u2020\u2021\u00a7\u00b6\u2016])\1?/u.exec(block.text)
        if (block.marker && printed && printed[0].trim() !== block.marker.trim()) {
          problems.push(
            `leaf ${n} block ${i}: filed under "${block.marker}" but opens "${printed[0].trim()}"`
          )
        } else if (!block.marker) {
          // Not a problem, and it was one for an afternoon. **A note continued
          // from the leaf before prints no marker**, because the page does not
          // repeat it — so a markerless note at the head of a leaf's foot is
          // ordinary and blocking the batch on it is wrong. `verifyPage`
          // reports it low, which is the right weight; this only says it out
          // loud so the one case that *is* a mistake — a reader who left the
          // mark in the text and forgot the field — is visible.
          notes.push(
            `leaf ${n} block ${i}: footnote with no marker (a note continued from the leaf ` +
              `before prints none): ${JSON.stringify(block.text.slice(0, 50))}`
          )
        }
      }
    }
    if (draft?.has(n)) {
      const was = words(
        draft
          .get(n)
          .blocks.map((b) => b.text)
          .join(' ')
      )
      const now = words(page.blocks.map((b) => b.text).join(' '))
      // Two thresholds, not one: the proportion decides what is reported and
      // the word count decides what blocks. `scripts/lib/drift.mjs` says why,
      // and it is a separate module so the rule can be tested without running
      // the CLI.
      const { drift, moved, reported, expected, blocking } = driftVerdict(was, now, {
        expectedEmpty: emptyByRole(page)
      })
      const pct = `${(drift * 100).toFixed(1)}%`
      console.log(
        `  leaf ${n}: ${was}w -> ${now}w (${pct}) ` +
          `blocks ${draft.get(n).blocks.length}->${page.blocks.length} ` +
          `notes ${page.blocks.filter((b) => b.kind === 'footnote').length} ` +
          `q ${(page.queries ?? []).length}${reported ? '   <<< drift' : ''}`
      )
      // In words as well as per cent, because the two say different things and
      // only one of them is actionable. The percentage is what catches a
      // dropped paragraph; the count is what tells you in one glance that this
      // is not one.
      const line =
        `leaf ${n}: ${pct} word drift against the draft ` + `(${moved} words, ${was} to ${now})`
      if (expected) {
        // A plate or a blank read as no blocks is the leaf read right: the
        // draft's words were OCR picking at a picture or at show-through.
        notes.push(
          `${line} — a ${page.role} leaf with no blocks, as expected; ` +
            'check the draft held no real text.'
        )
      } else if (blocking) {
        problems.push(
          `${line} — a reader correcting a page does not usually move it that far. ` +
            'Look before landing it.'
        )
      } else if (reported) {
        // Reported and not blocking. A short leaf scores a large percentage on
        // a handful of words — lifting a running head into `furniture` moves
        // four — and refusing a batch for that trains everyone to pass the
        // flag. Silence would be worse than either, so it goes in the list a
        // person reads before landing.
        notes.push(`${line} — too few words to be a dropped passage, on a short leaf.`)
      }
    }
  }

  if (notes.length > 0) {
    console.log(`\n${notes.length} thing(s) worth an eye, none of them blocking:`)
    for (const note of notes) console.log(`  ${note}`)
  }
  if (problems.length === 0) {
    console.log(`\n${done.length} leaf/leaves, nothing to stop it. Land it.`)
    return 0
  }
  console.log(`\n${problems.length} problem(s):`)
  for (const p of problems) console.log(`  ${p}`)
  console.log('\nNothing was landed.')
  return 1
}

if (argv[0] === '--check') {
  const [donePath, draftPath] = argv.slice(1).filter((a) => !a.startsWith('--'))
  if (!donePath) {
    console.error('batch --check <done.json> [draft.json]')
    process.exit(2)
  }
  process.exit(checkBatch(donePath, draftPath ?? null))
}

const positional = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'))
const [draftPath, outDir] = positional
if (!draftPath || !outDir) {
  console.error(
    'batch <draft.json> <out-dir> [--per 13] [--renders <dir>] [--prefix ch4] [--seam <file>]'
  )
  process.exit(2)
}

const per = Number(flag('per', '13'))
const rendersDir = flag('renders', join(outDir, 'leaves'))
const prefix = flag('prefix', 'leaf')
const seamPath = flag('seam')

const draft = readJsonSync(resolve(REPO, draftPath))
if (!Array.isArray(draft) || draft.length === 0) {
  console.error(`${draftPath} is not a drafted chapter.`)
  process.exit(2)
}

/**
 * The two `structural` lines that say the same thing on every leaf.
 *
 * Both are in `BRIEF-reading.md` instead, said once. A line that appears on
 * every leaf of a batch is a line nobody reads, and it is in context for every
 * turn the reader takes.
 */
const BOILERPLATE = ['The role, and every block kind', 'line-break hyphen']

/** A reader handed a missing render will read the draft alone and invent. */
const missing = draft
  .map((leaf) => join(resolve(REPO, rendersDir), `${prefix}-${leaf.pageIndex}.png`))
  .filter((p) => !existsSync(p))
if (missing.length > 0) {
  console.error(
    `${missing.length} render(s) are not there, starting with ${missing[0]}.\n` +
      'Nothing was written: a reader handed a missing render reads the draft alone, ' +
      'which is the one thing this whole process exists to prevent.'
  )
  process.exit(1)
}

mkdirSync(resolve(REPO, outDir), { recursive: true })

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const batches = []
for (let i = 0; i < draft.length; i += per) batches.push(draft.slice(i, i + per))

const textOf = (leaf) => leaf.blocks.map((b) => b.text).join(' ')
const seamFromFile = seamPath ? readFileSync(resolve(REPO, seamPath), 'utf8').trim() : null

batches.forEach((leaves, n) => {
  const letter = LETTERS[n] ?? `B${n}`
  const first = leaves[0].pageIndex
  const last = leaves[leaves.length - 1].pageIndex

  const unsettled = leaves.flatMap((leaf) =>
    (leaf.hyphens ?? [])
      .filter((h) => h.decision === 'unsettled')
      .map((h) => `- leaf ${leaf.pageIndex}: \`${h.as}\``)
  )
  const folios = leaves.flatMap((leaf) =>
    (leaf.structural ?? [])
      .filter((s) => s.includes("volume's numbering predicts"))
      .map((s) => `- leaf ${leaf.pageIndex}: ${s}`)
  )

  // The lean copy. The full draft stays on disk as the parent's record.
  const lean = leaves.map((leaf) => {
    const rest = { ...leaf }
    delete rest.hyphens
    rest.structural = (leaf.structural ?? []).filter((s) => !BOILERPLATE.some((b) => s.includes(b)))
    return rest
  })
  writeFileSync(resolve(REPO, outDir, `${letter}-draft.json`), `${JSON.stringify(lean, null, 1)}\n`)

  // The seam: the previous batch's last leaf, or whatever was handed in for the
  // first. The *draft* of it, and the brief says so — a batch running in
  // parallel has not been checked yet, and a reader told otherwise would trust
  // a reading nobody has looked at.
  const previous = n === 0 ? null : batches[n - 1][batches[n - 1].length - 1]
  const seam = previous ? textOf(previous).slice(-450) : (seamFromFile ?? '').slice(-450)
  const seamSource = previous
    ? `the *draft* of leaf ${previous.pageIndex}, which another reader is checking in parallel`
    : 'the corrected text of the leaf before this batch'

  writeFileSync(
    resolve(REPO, outDir, `${letter}-brief.md`),
    `# Batch ${letter}: leaves ${first}–${last}

Read \`${resolve(REPO, 'docs/BRIEF-reading.md')}\` first. It is the whole method
and it is short.

## Your leaves

${leaves.map((l) => l.pageIndex).join(', ')} — ${leaves.length} of them.

- **The draft**: \`${resolve(REPO, outDir, `${letter}-draft.json`)}\`
- **The renders**: \`${resolve(REPO, rendersDir)}/${prefix}-<leaf>.png\`, one per leaf, 150 DPI
- **Write your result to**: \`${resolve(REPO, outDir, `${letter}-done.json`)}\`

## How to work

**Open your renders three at a time, never more.** Open a group of three, read
those leaves against their drafts, write down what you found, and only then open
the next group. Write the whole batch in one file write at the end.

This used to read "open them all in one block, and if that times out open two
smaller groups", and the second half of that sentence was advice nobody could
take: the timeout does not come back as an error to recover from, it ends the
reader where it stands and the batch is lost whole. Six batches of this volume
died at exactly that turn — three opening fourteen images, three opening seven —
against successes at every size from six to fourteen, so it is not a size
threshold but a risk that rises with the pixels in one request.

The cost of the safer order is real and smaller than it looks: reading in groups
of three is four or five turns for a fourteen-leaf batch rather than one, not
the fourteen that full leaf-by-leaf interleaving costs, and it is that
interleaving the 30% figure was measured against. A batch that has to be read
again from nothing costs all of it.

## The seam
${
  seam
    ? `
Your first leaf continues from this, which is ${seamSource}. Do not
re-transcribe it; use it only to judge whether your first block continues a
paragraph or opens one.

> …${seam}
`
    : `
Nothing was handed in for the seam, so judge your first block on its own: a
paragraph that opens mid-sentence is continuing one, and the leaf before it is
somebody else's.
`
}
## Folios the volume disputes
${
  folios.length > 0
    ? `
On these the folio the draft read disagrees with the volume's own numbering, and
it was **reported rather than changed** — a misread number and a book that
misnumbers its own leaf look the same from inside a draft, and a reprint does
not renumber its original. Read the number off the render and put the right one
in \`furniture.folio\`.

${folios.join('\n')}
`
    : `
None on your leaves: every folio agrees with the volume's own numbering.
`
}
## Hyphens the book could not settle
${
  unsettled.length > 0
    ? `
Still written \`foo- bar\` because neither the joined form nor the hyphenated one
appears anywhere else in the volume. Look at each on the render; several will be
OCR damage rather than a real word.

${unsettled.join('\n')}
`
    : `
None on your leaves: the volume settled every one of them.
`
}`
  )

  console.log(
    `${letter}: leaves ${first}–${last} (${leaves.length}), ` +
      `${unsettled.length} unsettled hyphen(s), ${folios.length} disputed folio(s)`
  )
})

console.log(
  `\n${batches.length} batch(es) in ${outDir}. Give each brief to one subagent; ` +
    'land each result with `drive.mjs transcribe`.'
)
