/**
 * The contract for one page of the vision pass.
 *
 * The model is shown the page image *and* the OCR text, and returns this shape.
 * Structured output (schema-enforced) rather than prose, so there is no parsing
 * guesswork and a malformed reply is a validation error rather than a silent
 * corruption of the book.
 *
 * Pure: types, the JSON schema, and a strict parser. No I/O, no client.
 */
import { ALL_PAGE_ROLES, type PageRole } from '@core/pages'
import {
  parseInlineMarkup,
  readParts,
  settleParts,
  type InlineMarkup,
  type InlinePart
} from './markup'

/** Structural role of a run of text within the page. */
export type BlockKind =
  | 'paragraph'
  | 'heading'
  | 'blockquote'
  /**
   * Commentary set in reduced type under the passage it comments on, in the
   * body rather than at the foot: Giles's notes under each numbered paragraph
   * of Sun Tzŭ. Not a `footnote`, which hangs from a mark and goes to the foot,
   * and not a `blockquote`, which is somebody else's words.
   *
   * Never called `note`: in a book file a `note` is the editor's own footnote,
   * an edit (`BookEdit`), and one word must not mean two things in one file.
   * See `withCurrentKind` for the blocks first stored under that name.
   */
  | 'commentary'
  | 'verse'
  | 'epigraph'
  | 'caption'
  | 'footnote'
  | 'list-item'
  | 'table'

export interface TranscribedBlock {
  kind: BlockKind
  /**
   * The block as running text.
   *
   * For a `table` this is the flattened view — rows on their own lines, cells
   * separated by ` | ` — and it is *derived from* `cells`, never the other way
   * about. Everything that treats a page as prose reads this: the word-count
   * cross-check against OCR, the seam checks, the proof editor. Keeping one
   * canonical structure and one derived view is what stops the two disagreeing
   * about what the page says.
   */
  text: string
  /**
   * The rows of a `table`, each an array of cells. Never set on anything else.
   *
   * Present on every table after parsing: a reply that names a table without
   * giving its cells has them recovered from the text, because a table whose
   * columns were lost still has its lines, and printing those beats printing
   * the numbers run together into a paragraph.
   */
  cells?: string[][]
  /**
   * True when the table's first row is its column heads rather than data.
   *
   * A heads row is set apart — italic, with a rule under it — which is the
   * whole visual difference between a table and a grid of numbers. The model
   * can see the printed rule, so this is read off the page rather than guessed
   * from the first row's contents.
   */
  headerRow?: boolean
  /**
   * Indices of whitespace-separated words to set in italic.
   *
   * Recovered from the inline markup the model emits — see `markup.ts`. Absent
   * on a block with no emphasis, which is nearly all of them.
   */
  emphasis?: number[]
  /**
   * Indices of whitespace-separated words to set strong.
   *
   * Same convention as `emphasis` and recovered the same way, from `<b>` in the
   * inline markup. What "strong" prints as is the layout engine's decision: a
   * real bold where the book's face has one, italic where it has none, and
   * never a bold smeared out of the regular outlines.
   */
  strong?: number[]
  /**
   * Indices of whitespace-separated words to set in small capitals, from
   * `<sc>` in the inline markup. Same convention as `emphasis`.
   */
  smallCaps?: number[]
  /**
   * Styles covering part of a word rather than the whole of it —
   * `<i>un</i>spiritual`, the prefix and nothing else. See `InlinePart` and
   * the module note in `markup.ts` for exactly when one is made. Absent on
   * nearly every block. Never set on a table, whose cells are set word by
   * word (see `normalizeTable`).
   */
  parts?: InlinePart[]
  /** Heading level 1–6, only meaningful when `kind` is 'heading'. */
  level?: number
  /**
   * For `footnote` blocks: the marker tying this note to its in-text reference
   * (e.g. "1", "*", "†"), so the note can be re-linked at typeset time.
   */
  marker?: string
  /**
   * True when this block continues a paragraph begun on the previous page.
   * Drives seam repair — books don't respect page boundaries.
   */
  continuesPrevious?: boolean
  /** True when the paragraph runs on past the end of this page. */
  continuesNext?: boolean
}

/**
 * A span the model could not read confidently. Surfacing an honest "I couldn't
 * read this, here are the candidates" is far more useful than a confident wrong
 * word, because it lands in review with the pixels beside it instead of
 * silently corrupting the text.
 */
export interface UncertainSpan {
  /** The text as transcribed (best guess). */
  text: string
  /** Other plausible readings, best first. */
  alternatives: string[]
  /** Why it was uncertain, in plain language. */
  reason: string
}

/**
 * A decision that belongs to the editor, raised rather than taken.
 *
 * Not the same thing as an `UncertainSpan`, and the difference is the whole
 * point: uncertainty means *nobody could read it*, while a query means **it was
 * read perfectly well and what it says needs a person to rule on**.
 *
 * The case this exists for: a 1916 leaf prints `belleves`. Not OCR noise — at
 * 600 DPI both strokes are ascender height, against the x-height dotless `i` of
 * `skeptical` in the same line. The compositor set it wrong. Whether a reprint
 * keeps a compositor's error, silently fixes it, or notes it is the editor's
 * call and nobody else's, so the transcription carries the page as printed and
 * the query carries the question.
 *
 * **There is deliberately no field for a proposed fix.** A reader who has been
 * allowed to suggest one has been allowed to decide, because a suggestion sat
 * beside a question is an answer in all but name. `quote` is what the paper
 * says and `why` is why it is worth a ruling; the ruling is not this reader's
 * to make.
 */
export interface EditorialQuery {
  /**
   * The words as printed, exactly as they appear in the transcription.
   *
   * A quotation and not an offset, for the reason the notes pass quotes too: an
   * offset is a number nobody can check and one that goes stale the moment a
   * correction changes the text by a letter.
   */
  quote: string
  /** Why this needs a person. The argument, never the answer. */
  why: string
  kind: EditorialQueryKind
}

/**
 * What kind of decision is being asked for.
 *
 * A closed list, and short. Each is a case where "faithful to the original" and
 * "correct" genuinely disagree — which is the only reason to interrupt an
 * editor at all.
 */
export type EditorialQueryKind =
  /** The compositor set it wrong, and the page is unambiguous about it. */
  | 'printers-error'
  /** The book contradicts itself, and both readings are clear. */
  | 'inconsistent'
  /** Legible, but what it means for the edition is not obvious. */
  | 'unclear'

export const EDITORIAL_QUERY_KINDS: readonly EditorialQueryKind[] = [
  'printers-error',
  'inconsistent',
  'unclear'
]

/** Text that is page furniture, not content — stripped from the body flow. */
export interface PageFurniture {
  runningHead?: string
  folio?: string
  /**
   * Lines the *scanner* put on the leaf, not the printer — a library's footer,
   * a rights notice, a handle URL. Isis Unveiled carries
   * `Digitized by … CORNELL UNIVERSITY` on all 693 leaves.
   *
   * Kept rather than dropped for the same reason the running head is kept: OCR
   * read these words off the leaf, so a transcription that does not account for
   * them anywhere reads to `checkableText` as a leaf with words missing, and
   * every leaf of the book is flagged. They are recorded here, counted as
   * accounted-for, and never printed.
   */
  stamp?: string[]
  /**
   * The printer's signature mark for the gathering this leaf opens.
   *
   * A lone figure at the foot of every sixteenth leaf, put there so a binder
   * could put the folded sheets in order. It is the printer's and not the
   * book's, no reprint carries one, and it is recorded here for the same reason
   * the scanner's stamp is: OCR read it off the leaf, so a transcription that
   * accounted for it nowhere would read as a leaf with a word missing.
   */
  signature?: string
}

/** Bibliographic fields read off front matter (title page, imprint). */
export interface ExtractedMetadata {
  title?: string
  subtitle?: string
  author?: string
  originalYear?: string
  originalPublisher?: string
  originalPlace?: string
  contributors?: string[]
}

/** The model's full reply for one page. */
export interface PageTranscription {
  pageIndex: number
  role: PageRole
  blocks: TranscribedBlock[]
  uncertain: UncertainSpan[]
  furniture: PageFurniture
  /**
   * Decisions raised for the editor, never taken. Absent on nearly every leaf.
   */
  queries?: EditorialQuery[]
  /** Present only for front-matter pages. */
  metadata?: ExtractedMetadata
}

/**
 * The roles a reading may name: the one list `@core/pages` keeps, never a
 * copy of it. A copy kept here drifted twice — `digitization-notice` and then
 * `advertisement` were roles the type had and this list refused, and a batch
 * naming either failed whole.
 */
const PAGE_ROLES: readonly PageRole[] = ALL_PAGE_ROLES

/**
 * Every block kind, as data.
 *
 * Exported because the JSON schema is no longer the only thing that has to
 * know: a correction read back from storage names a kind, and validating it
 * against a second hand-written list is how the two drift apart.
 */
export const BLOCK_KINDS: readonly BlockKind[] = [
  'paragraph',
  'heading',
  'blockquote',
  'commentary',
  'verse',
  'epigraph',
  'caption',
  'footnote',
  'list-item',
  'table'
]

/**
 * A stored block under the kind it is read as today.
 *
 * `commentary` was first added under the name `note`, on the tools branch the
 * reading of _Sun Tzŭ on the Art of War_ was made with, and that book's file
 * carries hundreds of blocks of kind `note`. The kind was renamed before it
 * reached `main`, because a `note` in a book file is already the editor's own
 * footnote (an edit, `BookEdit`). No other block can have been a `note`: the
 * parser has always refused a kind it does not know. So a *block* of that kind
 * is commentary, wherever a stored reading is read: in `migrateSavedRun`, so
 * the next save writes the new name, and in `assembleBook`, for the scripts
 * that read a book file's leaves without it. A batch is not a stored reading:
 * `parsePageTranscription` refuses `note` and names the kind to use.
 *
 * The edits that name a block kind (`retype`, `insert`) are read through the
 * same rename, by `currentKindName`.
 */
export function withCurrentKind<T extends { kind: string }>(block: T): T {
  const kind = currentKindName(block.kind)
  return kind === block.kind ? block : ({ ...block, kind } as T)
}

/**
 * A block kind as a stored edit names it (`retype`'s and `insert`'s
 * `blockKind`), under the name it is read by today: `note` is `commentary`,
 * for the reason `withCurrentKind` gives, and anything else is as it was.
 *
 * Only ever a block kind. The editor's own footnote is an edit whose *own*
 * kind is `note` (`{ kind: 'note', noteId, … }`); it names no block kind and
 * never comes here.
 */
export function currentKindName<T>(name: T): T | 'commentary' {
  return name === 'note' ? 'commentary' : name
}

/** Said when a batch names a block `note`, a kind that never was one. */
const NOT_A_NOTE =
  "commentary set in small type under its passage is `commentary`; an editor's note is not " +
  'a block (`drive.mjs annotate`)'

/**
 * The separator between cells in a table's flattened text.
 *
 * A pipe rather than a tab because the flattened text is what the proof step
 * puts in a textarea for the user to correct, and a tab there moves focus
 * instead of typing. A pipe is visible, typeable, and already what anyone who
 * has written a table in plain text reaches for.
 */
export const CELL_SEPARATOR = ' | '

/** A table's rows as running text: rows on lines, cells separated by a pipe. */
export function tableToText(cells: readonly (readonly string[])[]): string {
  return cells.map((row) => row.join(CELL_SEPARATOR)).join('\n')
}

/**
 * A table's per-cell word indices, addressed into the flattened view.
 *
 * `TranscribedBlock.emphasis` indexes the whitespace-separated words of `text`,
 * and for a table `text` is the flattened view. So the ` | ` between two cells
 * is itself a word in that tokenisation, and a cell's own word 0 sits at a
 * running offset that counts one extra per separator crossed. The arithmetic
 * lives here, beside `tableToText`, for the reason `tableToText` lives here: a
 * table's structure and its view must not come to disagree about where a word
 * is, and two copies of this sum is how they would.
 *
 * `cells` is taken row by row and `perCell` in the same order — row-major,
 * which is the order the flattened view sets them in.
 */
export function flattenCellEmphasis(
  cells: readonly (readonly string[])[],
  perCell: readonly (readonly number[])[]
): number[] {
  const out: number[] = []
  let at = 0
  let cell = 0
  for (const row of cells) {
    row.forEach((text, c) => {
      if (c > 0) at++ // the ` | ` between this cell and the last
      for (const i of perCell[cell] ?? []) out.push(at + i)
      at += wordsOf(text).length
      cell++
    })
  }
  return out.sort((a, b) => a - b)
}

/**
 * The inverse: a table's flattened emphasis, split back onto its cells.
 *
 * What the engine needs, because it sets a table a **cell** at a time — each
 * broken to its own column and the columns zipped back together on the
 * baseline grid — so a word index into the whole flattened string means
 * nothing to it. Indices landing on a separator, or past the end, belong to no
 * cell and are dropped: they cannot be drawn and there is nothing to be drawn
 * on.
 */
export function cellEmphasis(
  cells: readonly (readonly string[])[],
  emphasis: readonly number[] | undefined
): number[][] {
  const out: number[][] = []
  if (!emphasis || emphasis.length === 0) {
    for (const row of cells) for (const _cell of row) out.push([])
    return out
  }
  const marked = new Set(emphasis)
  let at = 0
  for (const row of cells) {
    row.forEach((text, c) => {
      if (c > 0) at++
      const n = wordsOf(text).length
      const mine: number[] = []
      for (let i = 0; i < n; i++) if (marked.has(at + i)) mine.push(i)
      out.push(mine)
      at += n
    })
  }
  return out
}

/** Whitespace-separated words, the one tokenisation an index here means. */
function wordsOf(text: string): string[] {
  return text.split(/\s+/u).filter((w) => w.length > 0)
}

/**
 * Recover a table's rows from its flattened text.
 *
 * The inverse of `tableToText`, and the reason a table can be corrected in the
 * proof step with an ordinary textarea: the user edits the text, and the
 * columns come back. A row with no pipe in it is a single wide cell, which is
 * what a caption or a spanning heading inside a table actually is.
 */
export function parseTableText(text: string): string[][] {
  return text
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => line.split('|').map((cell) => cell.trim()))
}

/**
 * Strip any inline markup from a block, keeping what it meant.
 *
 * The same conversion `parsePageTranscription` does, applied to a block that
 * arrived some other way — a transcription restored from storage that was
 * saved before this existed, or a correction typed with a tag in it. Idempotent:
 * text with no tags comes back untouched and keeps whatever emphasis it had.
 */
export function normalizeMarkup<T extends TranscribedBlock>(block: T): T {
  if (!block.text.includes('<')) return block
  const markup = parseInlineMarkup(block.text)
  if (markup.text === block.text) return block
  return {
    ...block,
    text: markup.text,
    ...(markup.emphasis.length > 0 ? { emphasis: markup.emphasis } : {}),
    ...(markup.strong.length > 0 ? { strong: markup.strong } : {}),
    ...(markup.smallCaps.length > 0 ? { smallCaps: markup.smallCaps } : {}),
    ...(markup.parts?.length ? { parts: markup.parts } : {})
  }
}

/**
 * A block's stored parts made sound against its text: malformed ones dropped,
 * offsets clamped, a part on a word that is not there dropped, one covering a
 * whole word promoted to it — `settleParts`, for a block read back from
 * anywhere that did not make it. A block with no `parts` field comes back
 * untouched, which is every block stored before parts existed.
 */
export function settleBlockParts<T extends TranscribedBlock>(block: T): T {
  if (block.parts === undefined) return block
  const { parts, ...rest } = block
  const settled = settleParts(block.text, { ...block, parts: readParts(parts) })
  return {
    ...rest,
    ...(settled.emphasis.length > 0 ? { emphasis: settled.emphasis } : {}),
    ...(settled.strong.length > 0 ? { strong: settled.strong } : {}),
    ...(settled.smallCaps.length > 0 ? { smallCaps: settled.smallCaps } : {}),
    ...(settled.parts.length > 0 ? { parts: settled.parts } : {})
  } as T
}

/**
 * The words a list of parts touches in one style — what a part becomes where
 * only whole words can be set.
 */
function partWords(parts: readonly InlinePart[] | undefined, style: InlinePart['style']): number[] {
  return (parts ?? []).filter((p) => p.style === style).map((p) => p.word)
}

/**
 * A table's parts folded into the whole words they sit on.
 *
 * **A table keeps word granularity.** The engine sets a table a cell at a
 * time, splitting the flattened view's indices back onto the cells with
 * `cellEmphasis`, and honours italic there and nothing else; carrying a part
 * through that arithmetic would mean a second copy of it for the one kind of
 * block that has no case for one. So a tag that falls inside a word in a cell
 * marks the word, exactly as every tag did before parts existed.
 */
function foldParts<T extends TranscribedBlock>(block: T): T {
  if (!block.parts) return block
  const { parts, ...rest } = block
  const union = (own: readonly number[] | undefined, found: number[]): number[] =>
    [...new Set([...(own ?? []), ...found])].sort((a, b) => a - b)
  const emphasis = union(block.emphasis, partWords(parts, 'italic'))
  const strong = union(block.strong, partWords(parts, 'strong'))
  const smallCaps = union(block.smallCaps, partWords(parts, 'smallCaps'))
  return {
    ...rest,
    ...(emphasis.length > 0 ? { emphasis } : {}),
    ...(strong.length > 0 ? { strong } : {}),
    ...(smallCaps.length > 0 ? { smallCaps } : {})
  } as T
}

/**
 * Put a block's table structure and its text beyond disagreement.
 *
 * Called on every block that claims to be a table, wherever one can enter the
 * book — the model's reply, and a correction typed at the proof step. `cells`
 * wins where it exists and the text is regenerated from it; where it does not,
 * the text is parsed for it. Either way both come out of here consistent, so
 * nothing downstream has to decide which to believe.
 */
export function normalizeTable<T extends TranscribedBlock>(block: T): T {
  if (block.kind !== 'table') {
    // A block retyped away from a table keeps no rows behind it.
    if (block.cells === undefined && block.headerRow === undefined) return block
    const { cells: _cells, headerRow: _headerRow, ...rest } = block
    // Removing two optional properties leaves the same block; the cast says so,
    // because `Omit` cannot express that to a generic parameter.
    return rest as T
  }
  const rows = (block.cells ?? parseTableText(block.text))
    .map((row) => row.map((cell) => cell.trim()))
    .filter((row) => row.some((cell) => cell.length > 0))
  if (!rows.some((row) => row.some((cell) => cell.includes('<')))) {
    return { ...foldParts(block), cells: rows, text: tableToText(rows) }
  }
  // A tag inside a cell is read the way a tag inside a paragraph is, and for
  // the same reason: a reader setting a transcript's analysis column writes
  // `presupposition: <i>this time</i>` because the page prints those words in
  // italic and a cell has no other way to say so. Left in the cells, the tag
  // reaches the page twice over. `parsePageTranscription` reads the markup off
  // the *flattened* text and records it as word indices — correctly — and then
  // this function regenerated that text from the cells, tags and all, so the
  // engine drew `<i>watch</i>` in italic: the word set as the indices asked and
  // the angle brackets around it as the cell still said. A hundred and ten
  // leaves of *Patterns* Vol. II printed that way, with the export report
  // showing nothing but overfull lines. The cells are the structure the engine
  // sets, so the cells are where the tags come out, and the indices they
  // carried are folded into the block's own through the one flattening rule.
  const parsed = rows.map((row) => row.map((cell) => parseInlineMarkup(cell)))
  const cells = parsed.map((row) => row.map((markup) => markup.text.trim()))
  // A part in a cell marks the word, as `foldParts` says and for its reason.
  const perCell = (pick: (markup: InlineMarkup) => number[]): number[][] =>
    parsed.flatMap((row) => row.map(pick))
  const union = (own: readonly number[] | undefined, found: number[]): number[] =>
    [...new Set([...(own ?? []), ...found])].sort((a, b) => a - b)
  const folded = foldParts(block)
  const emphasis = union(
    folded.emphasis,
    flattenCellEmphasis(
      cells,
      perCell((m) => [...m.emphasis, ...partWords(m.parts, 'italic')])
    )
  )
  const strong = union(
    folded.strong,
    flattenCellEmphasis(
      cells,
      perCell((m) => [...m.strong, ...partWords(m.parts, 'strong')])
    )
  )
  const smallCaps = union(
    folded.smallCaps,
    flattenCellEmphasis(
      cells,
      perCell((m) => [...m.smallCaps, ...partWords(m.parts, 'smallCaps')])
    )
  )
  const { emphasis: _emphasis, strong: _strong, smallCaps: _smallCaps, ...rest } = folded
  return {
    ...rest,
    cells,
    text: tableToText(cells),
    ...(emphasis.length > 0 ? { emphasis } : {}),
    ...(strong.length > 0 ? { strong } : {}),
    ...(smallCaps.length > 0 ? { smallCaps } : {})
  } as T
}

/**
 * JSON Schema handed to the API so replies are shape-guaranteed.
 * `additionalProperties: false` everywhere — a field we didn't ask for is a
 * signal the prompt and schema have drifted apart.
 */
export const PAGE_SCHEMA = {
  type: 'object',
  properties: {
    role: { type: 'string', enum: [...PAGE_ROLES] },
    blocks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: [...BLOCK_KINDS] },
          text: { type: 'string' },
          cells: {
            type: 'array',
            items: { type: 'array', items: { type: 'string' } }
          },
          headerRow: { type: 'boolean' },
          level: { type: 'integer' },
          marker: { type: 'string' },
          continuesPrevious: { type: 'boolean' },
          continuesNext: { type: 'boolean' }
        },
        required: ['kind', 'text'],
        additionalProperties: false
      }
    },
    uncertain: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          alternatives: { type: 'array', items: { type: 'string' } },
          reason: { type: 'string' }
        },
        required: ['text', 'alternatives', 'reason'],
        additionalProperties: false
      }
    },
    furniture: {
      type: 'object',
      properties: {
        runningHead: { type: 'string' },
        folio: { type: 'string' },
        stamp: { type: 'array', items: { type: 'string' } },
        signature: { type: 'string' }
      },
      required: [],
      additionalProperties: false
    },
    metadata: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        subtitle: { type: 'string' },
        author: { type: 'string' },
        originalYear: { type: 'string' },
        originalPublisher: { type: 'string' },
        originalPlace: { type: 'string' },
        contributors: { type: 'array', items: { type: 'string' } }
      },
      required: [],
      additionalProperties: false
    }
  },
  required: ['role', 'blocks', 'uncertain', 'furniture'],
  additionalProperties: false
} as const

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/**
 * Validate and normalize a raw reply. Throws on anything structurally wrong —
 * a bad page should fail loudly and be retried, never be quietly half-imported.
 */
/**
 * Fields a page may carry. Anything else is refused.
 *
 * The parser used to build a fresh object from the fields it knew and drop the
 * rest without a word, which made silence the failure mode for exactly the
 * thing that must never be silent: an editorial query attached to a leaf was
 * discarded, and the report came back green. A reader doing the right thing got
 * no record and no error.
 *
 * `words` and `structural` are on the list because `draft` writes them — see
 * `carriesDraftNotes`, which is how a batch that was never corrected is
 * noticed rather than refused.
 */
export const PAGE_FIELDS = new Set([
  'pageIndex',
  'role',
  'blocks',
  'uncertain',
  'furniture',
  'queries',
  'metadata',
  'words',
  'structural'
])

export const BLOCK_FIELDS = new Set([
  'kind',
  'text',
  'cells',
  'headerRow',
  'emphasis',
  'strong',
  'smallCaps',
  'parts',
  'level',
  'marker',
  'continuesPrevious',
  'continuesNext'
])

function refuseUnknown(raw: Record<string, unknown>, allowed: ReadonlySet<string>, where: string) {
  const unknown = Object.keys(raw).filter((k) => !allowed.has(k))
  if (unknown.length > 0) {
    throw new Error(
      `${where}: ${unknown.map((k) => `"${k}"`).join(', ')} ` +
        `${unknown.length === 1 ? 'is not a field' : 'are not fields'} this schema has. ` +
        'Refused rather than dropped, because a field silently discarded is how ' +
        'an editorial query disappears with a green report beside it.'
    )
  }
}

/**
 * Whether a page still carries the annotations `draft` put on it.
 *
 * A draft is the left-hand column of a transcription, not a transcription, and
 * `structural` is the list of everything it guessed. A batch arriving with that
 * list still attached has very likely not been checked against the render —
 * which is not refusable, because a reader may have checked it and left the
 * list alone, but is worth saying out loud.
 */
export function carriesDraftNotes(raw: unknown): boolean {
  return isRecord(raw) && (Array.isArray(raw['structural']) || typeof raw['words'] === 'number')
}

export function parsePageTranscription(raw: unknown, pageIndex: number): PageTranscription {
  if (!isRecord(raw)) throw new Error(`Page ${pageIndex + 1}: reply was not an object`)
  refuseUnknown(raw, PAGE_FIELDS, `Page ${pageIndex + 1}`)

  const role = raw['role']
  if (typeof role !== 'string' || !PAGE_ROLES.includes(role as PageRole)) {
    throw new Error(`Page ${pageIndex + 1}: unknown page role ${JSON.stringify(role)}`)
  }

  const rawBlocks = raw['blocks']
  if (!Array.isArray(rawBlocks)) throw new Error(`Page ${pageIndex + 1}: blocks missing`)

  const blocks: TranscribedBlock[] = rawBlocks.map((b, i) => {
    if (!isRecord(b)) throw new Error(`Page ${pageIndex + 1}: block ${i} is not an object`)
    refuseUnknown(b, BLOCK_FIELDS, `Page ${pageIndex + 1}, block ${i}`)
    const kind = b['kind']
    const text = b['text']
    if (typeof kind !== 'string' || !BLOCK_KINDS.includes(kind as BlockKind)) {
      throw new Error(
        `Page ${pageIndex + 1}: block ${i} has unknown kind ${JSON.stringify(kind)}` +
          (kind === 'note' ? `: ${NOT_A_NOTE}` : '')
      )
    }
    if (typeof text !== 'string') {
      throw new Error(`Page ${pageIndex + 1}: block ${i} has no text`)
    }
    // The model emits `<em>`, `<i>` and `<sup>` although nothing asked it to,
    // because the original prints those words in italic and the schema gave it
    // no field to say so. Read the tags, keep what they meant, remove them —
    // left in, they are drawn verbatim and the book prints angle brackets.
    const markup = parseInlineMarkup(text)
    const block: TranscribedBlock = { kind: kind as BlockKind, text: markup.text }
    // The notation *and* the field, because `emphasis` and `strong` have
    // always been on `BLOCK_FIELDS` and were read from the tags alone — so a
    // batch that named them outright was accepted and then silently stripped,
    // which is the exact failure `refuseUnknown` exists to prevent, on the
    // fields it is standing guard over.
    //
    // It cost a whole volume. `Patterns of the Hypnotic Techniques` Vol. I
    // marks the interspersed hypnotic suggestion by setting it in italic and
    // nothing else — leaf 20 says so — and the deterministic pass that lifts
    // those runs off the file's own faces writes them as indices, not as tags.
    // 4,900 words of emphasis landed through here and not one reached the
    // book: the batch reported `landed: 8`, the cross-check against OCR
    // passed, the export raised no warning, and the pages printed in roman.
    const words = markup.text.split(/\s+/u).filter((w) => w.length > 0).length
    const given = (value: unknown): number[] =>
      Array.isArray(value)
        ? [
            ...new Set(
              value.filter(
                (n): n is number =>
                  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < words
              )
            )
          ].sort((a, b) => a - b)
        : []
    const emphasis = [...new Set([...markup.emphasis, ...given(b['emphasis'])])].sort(
      (x, y) => x - y
    )
    const strong = [...new Set([...markup.strong, ...given(b['strong'])])].sort((x, y) => x - y)
    if (emphasis.length > 0) block.emphasis = emphasis
    if (strong.length > 0) block.strong = strong
    const smallCaps = [...new Set([...markup.smallCaps, ...given(b['smallCaps'])])].sort(
      (x, y) => x - y
    )
    if (smallCaps.length > 0) block.smallCaps = smallCaps
    // Parts, from mid-word tags or named outright, and made sound against the
    // text the way every part is — a part on a word the block does not have is
    // dropped, and one covering a whole word becomes it. Only where there are
    // any, so a block with none is built exactly as before.
    const named = readParts(b['parts'])
    if ((markup.parts?.length ?? 0) > 0 || named.length > 0) {
      const settled = settleParts(markup.text, {
        emphasis,
        strong,
        smallCaps,
        parts: [...(markup.parts ?? []), ...named]
      })
      if (settled.emphasis.length > 0) block.emphasis = settled.emphasis
      if (settled.strong.length > 0) block.strong = settled.strong
      if (settled.smallCaps.length > 0) block.smallCaps = settled.smallCaps
      if (settled.parts.length > 0) block.parts = settled.parts
    }
    const level = b['level']
    if (typeof level === 'number' && Number.isFinite(level)) {
      block.level = Math.min(6, Math.max(1, Math.round(level)))
    }
    if (typeof b['marker'] === 'string') block.marker = b['marker']
    if (b['continuesPrevious'] === true) block.continuesPrevious = true
    if (b['continuesNext'] === true) block.continuesNext = true
    const rawCells = b['cells']
    if (Array.isArray(rawCells)) {
      block.cells = rawCells
        .filter((row): row is unknown[] => Array.isArray(row))
        .map((row) => row.map((cell) => (typeof cell === 'string' ? cell : '')))
    }
    if (b['headerRow'] === true) block.headerRow = true
    return normalizeTable(block)
  })

  const rawUncertain = Array.isArray(raw['uncertain']) ? raw['uncertain'] : []
  const uncertain: UncertainSpan[] = rawUncertain.filter(isRecord).map((u) => ({
    text: typeof u['text'] === 'string' ? u['text'] : '',
    alternatives: Array.isArray(u['alternatives'])
      ? u['alternatives'].filter((a): a is string => typeof a === 'string')
      : [],
    reason: typeof u['reason'] === 'string' ? u['reason'] : 'unspecified'
  }))

  // Strict, and throwing rather than dropping. A query exists to interrupt a
  // person; one that is half-understood is worse than none, because it will be
  // read as the whole of what was noticed.
  const rawQueries = Array.isArray(raw['queries']) ? raw['queries'] : []
  const queries: EditorialQuery[] = rawQueries.map((q, i) => {
    const where = `Page ${pageIndex + 1}, query ${i + 1}`
    if (!isRecord(q)) throw new Error(`${where}: not an object`)
    refuseUnknown(q, new Set(['quote', 'why', 'kind']), where)
    const quote = typeof q['quote'] === 'string' ? q['quote'].trim() : ''
    if (!quote) throw new Error(`${where}: no quote — a query must say which words`)
    const why = typeof q['why'] === 'string' ? q['why'].trim() : ''
    if (!why) throw new Error(`${where}: no reason given`)
    const kind = q['kind'] as EditorialQueryKind
    if (!EDITORIAL_QUERY_KINDS.includes(kind)) {
      throw new Error(
        `${where}: "${String(q['kind'] ?? '')}" is not a kind of query. ` +
          `One of ${EDITORIAL_QUERY_KINDS.join(', ')}.`
      )
    }
    return { quote, why, kind }
  })

  const rawFurniture = isRecord(raw['furniture']) ? raw['furniture'] : {}
  const furniture: PageFurniture = {}
  if (typeof rawFurniture['runningHead'] === 'string') {
    furniture.runningHead = rawFurniture['runningHead']
  }
  if (typeof rawFurniture['folio'] === 'string') furniture.folio = rawFurniture['folio']
  if (typeof rawFurniture['signature'] === 'string' && rawFurniture['signature'].trim() !== '') {
    furniture.signature = rawFurniture['signature']
  }
  if (Array.isArray(rawFurniture['stamp'])) {
    const stamp = rawFurniture['stamp'].filter((t): t is string => typeof t === 'string')
    if (stamp.length > 0) furniture.stamp = stamp
  }

  const result: PageTranscription = {
    pageIndex,
    role: role as PageRole,
    blocks,
    uncertain,
    furniture,
    ...(queries.length > 0 ? { queries } : {})
  }

  const rawMeta = raw['metadata']
  if (isRecord(rawMeta)) {
    const metadata: ExtractedMetadata = {}
    for (const key of [
      'title',
      'subtitle',
      'author',
      'originalYear',
      'originalPublisher',
      'originalPlace'
    ] as const) {
      const v = rawMeta[key]
      if (typeof v === 'string' && v.trim()) metadata[key] = v.trim()
    }
    if (Array.isArray(rawMeta['contributors'])) {
      metadata.contributors = rawMeta['contributors'].filter(
        (c): c is string => typeof c === 'string'
      )
    }
    if (Object.keys(metadata).length > 0) result.metadata = metadata
  }

  return result
}

/** Plain text of a page's body blocks, for word-count and anchor checks. */
export function transcriptionText(page: PageTranscription): string {
  return page.blocks.map((b) => b.text).join('\n\n')
}

/**
 * Everything the page *has*, including its furniture — what the cross-checks
 * compare OCR against.
 *
 * Not the same as `transcriptionText`, and the difference is the whole point.
 * The body text is what the reader gets and what the seam checks and the proof
 * sheet work on, so the running head and folio are rightly absent from it: the
 * layout engine sets those itself, and a head spliced into the body would print
 * twice.
 *
 * But OCR read them off the paper, so a check that compares OCR against the
 * body alone concludes that every running head and every folio in the book has
 * been dropped. On a book with heads on every leaf that is one false finding
 * per page, and — worse — it offers to put the head *back into the body*, which
 * is the one edit that would actually damage the page.
 *
 * So the checks get this, and only the checks.
 */
export function checkableText(page: PageTranscription): string {
  const furniture = [
    page.furniture?.runningHead,
    page.furniture?.folio,
    page.furniture?.signature,
    ...(page.furniture?.stamp ?? [])
  ]
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .join(' ')
  const body = transcriptionText(page)
  return furniture ? `${furniture}\n\n${body}` : body
}
