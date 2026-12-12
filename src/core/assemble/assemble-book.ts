/**
 * Assemble per-page transcriptions into a single book document.
 *
 * The vision pass sees one page at a time, but a book does not respect page
 * boundaries: paragraphs run across the edge, words break with a hyphen at a
 * line end that happens to be a page end, and footnotes sit at the bottom of
 * the page whose text refers to them. This pass repairs those seams, which is
 * mostly deterministic work that needs no model.
 *
 * It also enforces the front-matter decision: the original title/copyright
 * pages are a *source of metadata* for a new edition, and the scanned TOC and
 * index are discarded because their page numbers refer to the original
 * pagination and would be wrong in ours.
 *
 * Pure: no I/O, no model calls.
 */
import type { ImageEditOp } from '@core/model'
import {
  dispositionFor,
  isNumberLine,
  readSynopsis,
  synopsisKey,
  synopsisLooksSound,
  type PageRole,
  type SynopsisEntry,
  type SynopsisSource
} from '@core/pages'
import { folioRuns, type FolioRun } from './folios'
import type { Seam } from './seams'
import {
  joinStyling,
  moveParts,
  normalizeTable,
  partsAfterDeleting,
  settleParts,
  shiftEmphasis,
  withCurrentKind,
  wordCount,
  type BlockKind,
  type InlinePart,
  type PageTranscription,
  type SettledStyling,
  type TranscribedBlock
} from '@core/transcribe'

/** A block in the assembled book, with provenance back to its source page. */
export interface BookBlock extends TranscribedBlock {
  /**
   * Stable identity, so a correction can name what it corrects.
   *
   * Derived from the *transcribed* block that started this one —
   * `p{pageIndex}b{blockIndex}` — rather than from its position in the output.
   * That distinction is the whole point: the output is re-derived whenever the
   * user removes a page or accepts a different set of illustrations, and an id
   * counted off the output would slide out from under every edit already made.
   * The input never moves; it is the thing that was paid for.
   *
   * A block joined across a page seam keeps the id of its first half, because
   * that is where it begins to be this paragraph.
   */
  id: string
  /** Pages this block's text came from (more than one when a seam was joined). */
  sourcePages: number[]
  /**
   * Where each later page's text begins, for a block joined across a seam —
   * see `./seams`. Absent on a block read from one leaf.
   */
  seams?: Seam[]
  /**
   * A number line set small above this heading: "BOOK ONE" over "THE HUMAN
   * AURA".
   *
   * The book's own openings get this from a *run* of headings — "LESSON I."
   * followed by "THE ASTRAL SENSES." is two lines on the leaf and one opening
   * in the book — and `headingRunEnd` decides which is which by reading the
   * first line. That inference is the only thing available when the words came
   * off paper, and it cannot serve a heading the editor wrote: "BOOK TWO"
   * standing alone before a chapter must *separate* the two books, while "BOOK
   * TWO" over "THE ASTRAL WORLD" is one opening, and no rule can tell those
   * apart from the text. So the editor says which, and this is where it is
   * said.
   */
  label?: string
}

export interface Footnote {
  /** Sequential id used for the reference mark in the body. */
  id: string
  /**
   * The marker as printed in the original (e.g. "1", "*", "†").
   *
   * Empty for a note nobody printed — one the *editor* wrote. Such a note is
   * found by its `anchor` instead, which is why an empty marker is a legitimate
   * value here rather than a missing one.
   */
  originalMarker: string
  text: string
  /**
   * Word indices the note sets in italic, the same convention a block uses.
   *
   * A note names books more often than the text around it does — this edition's
   * own notes name a dozen — and until this existed it was the only kind of
   * block in the book that could not italicise one. A tag typed in hope printed
   * as the tag.
   */
  emphasis?: number[]
  /** Word indices the note sets bold. See `TranscribedBlock.strong`. */
  strong?: number[]
  /** Word indices the note sets in small capitals. See `TranscribedBlock.smallCaps`. */
  smallCaps?: number[]
  /** Styles over part of a word. See `TranscribedBlock.parts`. */
  parts?: InlinePart[]
  /** Page the note was printed on. */
  pageIndex: number
  /** True when no body text referenced this marker. */
  orphaned: boolean
  /**
   * Where the editor put this note, for one they wrote themselves.
   *
   * A scanned note is located by finding its printed marker in the text. A new
   * one has no printed marker to find, so it carries its position directly:
   * `at` is a character offset into the block's text, and the note attaches to
   * the word before it, exactly as a printed marker would.
   *
   * Deliberately *not* done by inserting a marker character into the text. That
   * would work — the note would then be indistinguishable from a scanned one —
   * but the marker would show up in the proof sheet's edit box, where it reads
   * as a typo and one backspace would silently orphan the note.
   */
  anchor?: { blockId: string; at: number }
}

export interface ChapterEntry {
  /**
   * The id of the block this heading is, so the contents can match on it.
   *
   * For a chapter opened by more than one heading (see {@link label}) this is
   * the *first* of them, because that is the block the opening starts at.
   */
  id: string
  title: string
  /**
   * The line printed over the title, where the book prints one.
   *
   * A great many books open a chapter with two headings — a number and a name,
   * "LESSON I." over "THE ASTRAL SENSES." — and the reading brings them back as
   * two heading blocks, because on the page that is what they are. Treating
   * them as two chapters is the wrong answer three times over: the contents
   * lists every chapter twice, the running head says "LESSON I." for a page or
   * two before changing its mind, and with chapters opening recto each lesson
   * costs two extra leaves, one carrying a number and nothing else. This book
   * lost forty pages that way.
   *
   * So a run of consecutive headings is one chapter: the last is what the
   * chapter is *called*, and everything before it is the label over it. The
   * title is the last rather than the whole run joined because the title is
   * what the running head shows and what a recovered synopsis is matched on.
   */
  label?: string
  level: number
  /**
   * What the original contents page said this chapter contains.
   *
   * Recovered from the scanned contents, which is otherwise discarded — and
   * discarded for one reason only, that its page numbers describe a pagination
   * this edition does not have. The prose beside those numbers is editorial
   * work that belongs to the book, and in an analytical contents of this kind
   * it is the whole point of the page. Absent when the book had no such
   * contents, or when the parse was not sound enough to trust.
   */
  synopsis?: string
  /**
   * Where `synopsis` was read from and the page references in it, for a
   * synopsis read off contents leaves that said which they were.
   */
  synopsisSource?: SynopsisSource
  /**
   * The chapter's name as the original contents gives it, where the body
   * prints only a number.
   *
   * *Isis Unveiled* opens every chapter with "CHAPTER I." and nothing more;
   * the name, "THE CHURCH: WHERE IS IT?", is printed only on the contents
   * page. So the contents this edition sets can name the chapter only if the
   * name is carried from that page. Absent whenever the body names the
   * chapter itself, which is the ordinary case.
   */
  contentsTitle?: string
  /** Index into `blocks` where the chapter starts. */
  blockIndex: number
  sourcePage: number
}

/**
 * A region of a source page that the user confirmed is an illustration.
 *
 * This is what the *platform* hands in: it has already cropped the pixels, so
 * the size here is the size of the crop that will be embedded, not of the
 * region on the scan. That distinction is the whole point — the DPI check
 * divides these pixels by the printed inches, and dividing by anything else
 * would report a resolution the book does not have.
 */
export interface IllustrationSource {
  id: string
  /** Source page the pixels were cropped from. */
  pageIndex: number
  sourceWidth: number
  sourceHeight: number
}

/**
 * Where a picture came from.
 *
 * `scan` was cut out of the book being reprinted, and knows which leaf it was
 * printed on — which is what lets the engine place it without being told.
 * `supplied` is the editor's own, has no leaf, and so must be told.
 */
export type IllustrationOrigin = 'scan' | 'supplied'

/**
 * How a picture sits against the text — where the original set it, and at
 * what size.
 *
 * The engine's own rule, absent any of these, is honest and coarse: a picture
 * goes after the last text that shared its page and is set to the full
 * measure. That is the most the *scan* can say about a plate. A person looking
 * at the leaf can say a great deal more, and a reprint that means to reproduce
 * the original's figures has to be able to carry it: an engraving of an amulet
 * set into the middle of a paragraph with eleven lines run down a narrow column
 * beside it is not "a picture after this paragraph, as wide as the page".
 *
 * `widthIn` is the width the original printed the figure at, in inches, taken
 * off the leaf. Inches rather than a fraction of the measure, because the cut
 * was made at that size and reads at that size; a reprint on a wider measure
 * gains white beside it rather than a larger engraving, and the resolution the
 * KDP check reports stays the resolution the crop actually has.
 *
 * `at` is a character offset into the host block's text, the same convention a
 * note's anchor and a `split` use. For `within` it is where the text stops for
 * the picture and resumes below it, on a fresh line with no indent — the shape
 * of a symbol drawn mid-sentence. For `beside` it names the word the run-around
 * begins beside: the figure stands from the line that carries that word, and
 * the lines are set to the narrower measure until it is past.
 */
export type IllustrationPlacement =
  /** Between blocks, centred, at the width the original printed it. */
  | { kind: 'inline'; widthIn: number }
  /** Inside the paragraph it follows, interrupting it at `at`. */
  | { kind: 'within'; widthIn: number; at: number }
  /** Beside the paragraph's text, which runs down the other side of it. */
  | { kind: 'beside'; widthIn: number; at: number; side: 'left' | 'right' }
  /**
   * A leaf of its own after the block it follows, as a plate is.
   *
   * The engine already gives a picture its own page when it is tall enough
   * that the text round it would be a stub — but that is decided against the
   * page the design settles on, so a plate the original printed on a leaf of
   * its own could come back inline on a larger trim. This says it is a plate
   * whatever the page: *The Lost Keys of Masonry* (1924) faces six of its
   * pages with Knapp's plates, each a leaf to itself.
   */
  | { kind: 'plate'; widthIn: number }
  /**
   * Facing the title page, on the verso before it, as a frontispiece is.
   *
   * Not in the body at all: the edition's own front matter is generated, and
   * the half-title's blank verso is the leaf a frontispiece stands on. The
   * block it was anchored to does not matter and is not read. One per book;
   * a second is set as a plate where it was anchored, and the layout says so.
   */
  | { kind: 'frontispiece'; widthIn: number }

/**
 * A reference mark the page prints that refers to no note.
 *
 * The engine pairs positionally and book-wide — the k-th occurrence of a
 * marker takes the k-th waiting note of it — which is what keeps a paragraph
 * carrying two `*` across a page seam from giving both of them to one note.
 * The cost of that rule is that a *surplus* mark cannot simply stand there. It
 * takes the next note of its marker anywhere in the book, the note that one
 * belonged to takes the one after, and every note of that marker to the end of
 * the volume is set one reference early.
 *
 * Old books have surplus marks. On leaf 106 of *Isis Unveiled* Vol. I the 1877
 * compositor set `‡` twice with one `‡` note under it, and the mark against
 * "Presbytere de Cideville" refers to nothing at all. Transcribed as printed —
 * which is the rule — it silently displaced every `‡` note from there on.
 *
 * So a mark can be declared bare: it prints, and it claims nothing. That is an
 * editorial statement about the paper, not a correction of it, which is why it
 * is recorded here rather than by deleting the character. Deleting it would
 * make the book say something the leaf does not, and would leave no trace of a
 * decision somebody made by looking at the pixels.
 *
 * Anchored by **occurrence, not by character offset**. Every later correction
 * shifts the characters in a block, and an offset recorded at 118 would come to
 * name whatever now sits there — the reason a highlight is anchored by its
 * words. "The second `‡` in this block" survives rewording of everything around
 * it, and it is the same coordinate the claiming walk itself counts in.
 */
export interface BareMark {
  blockId: string
  /** The marker as printed: `*`, `†`, `‡`, `**`. */
  marker: string
  /** Which occurrence of that marker within the block, 1-based. */
  nth: number
}

/** An illustration in the assembled book, with the caption it was printed under. */
export interface Illustration extends IllustrationSource {
  /**
   * The caption as the original printed it, or null. Taken out of the body
   * flow: a caption typeset as an ordinary paragraph, several pages from the
   * picture it describes, is worse than no caption at all.
   */
  caption: string | null
  /**
   * What the picture shows, for a reader who cannot see it (an EPUB's `alt`).
   * Never printed; absent, the caption stands in. See the `image` edit.
   */
  alt?: string
  /**
   * The block this picture should follow, when the user has said where it goes.
   *
   * Absent means "wherever the engine decides", which is after the last text
   * that shared the picture's page — the most the scan itself can tell us. A
   * null value means the very front of the body, which is a real answer and so
   * has to be distinguishable from not having answered.
   */
  anchorAfterBlockId?: string | null
  /** Defaults to `scan`. A supplied picture has no source leaf to fall back on. */
  origin?: IllustrationOrigin
  /**
   * Where and how large, when a person has said. Absent, the engine sets it to
   * the measure after `anchorAfterBlockId` (or after the last text that shared
   * its leaf). For `within` and `beside`, `anchorAfterBlockId` names the host
   * paragraph.
   */
  placement?: IllustrationPlacement
  /**
   * Retouching to apply over the original pixels before embedding — crop,
   * straighten, levels and the rest of SPEC §6.
   *
   * Never applied to the stored pixels, only carried beside them, so the
   * original survives every edit and any of them can be undone. `sourceWidth`
   * and `sourceHeight` already account for the ops that change the size,
   * because the DPI check divides by them.
   */
  edits?: ImageEditOp[]
}

/**
 * Something the *editor* wrote that is a division of the book, not a paragraph
 * of it — an introduction, a translator's note, an afterword, an appendix.
 *
 * A section is not a block and cannot be modelled as one. It flows over as many
 * pages as it needs, it carries its own title in the contents, and where it sits
 * decides how it is numbered: front matter is roman and comes before the body,
 * back matter is arabic and continues after it.
 *
 * This is the third thing the app can *add* to a book rather than recover from
 * one, and the only one long enough to be the differentiating content a
 * public-domain reprint needs.
 */
export interface BookSection {
  id: string
  placement: 'front' | 'back'
  title: string
  /**
   * A number line set small over the title, as a chapter's is.
   *
   * "BOOK ONE" over "THE HUMAN AURA", not "BOOK ONE — THE HUMAN AURA" run
   * together on one line and left to wrap wherever the measure happens to
   * fall. The book's own chapters already open this way — "LESSON I." over
   * "THE ASTRAL SENSES." — so a division that names itself the same way is set
   * the same way, by the same code, rather than by a second convention.
   */
  label?: string
  blocks: BookBlock[]
}

export interface BookDocument {
  /** Body blocks in reading order, seams repaired. */
  blocks: BookBlock[]
  /** Notes pulled out of the page flow, in order of first reference. */
  footnotes: Footnote[]
  /** Chapters, for the regenerated table of contents. */
  chapters: ChapterEntry[]
  /** Content set apart from the main flow (dedication, epigraph, colophon). */
  asides: BookBlock[]
  /** Confirmed illustrations, in source-page order, with their captions. */
  illustrations: Illustration[]
  /** Divisions the editor wrote: an introduction, an afterword, an appendix. */
  sections: BookSection[]
  /**
   * Marks the editor has said print bare — see `BareMark`.
   *
   * Absent on a freshly assembled book: nothing but a person who has looked at
   * the leaf can know that a mark refers to nothing, so this only ever arrives
   * through `applyEdits`.
   */
  bareMarks?: BareMark[]
  /** Pages deliberately not transcribed, and why. */
  skipped: { pageIndex: number; role: PageRole; reason: string }[]
  /**
   * Descriptions read off the original contents that no chapter claimed.
   *
   * The footnote rule applied to the other restoration that can fail. An
   * analytical contents is editorial work — a paragraph per chapter, written by
   * whoever made the book — and matching it to the body is where it can go
   * wrong: the contents of *The Human Aura* calls chapter V "The Aura
   * Kaleidoscope" while the chapter itself is headed "THE AURIC KALEIDOSCOPE",
   * and three descriptions fell on the floor for differences of that kind.
   *
   * Silence there is the worst outcome available: the contents still prints,
   * only plainer, so nothing looks broken and the prose was read and thrown
   * away. Reported, never dropped.
   */
  synopsesUnmatched: {
    title: string
    label: string
    synopsis: string
    source?: SynopsisSource
  }[]
  /**
   * Which leaf carries which page of the original, read off the folios the
   * leaves print — see `./folios`. What a page reference in the original's
   * contents is resolved through. Absent on a document nobody assembled.
   */
  folios?: FolioRun[]
}

/** A hyphen at the end of a block that continues — a word split by the page break. */
const TRAILING_HYPHEN = /(\p{L})[-\u00AD]\s*$/u

/**
 * Soft hyphens (U+00AD) are invisible line-break hints. OCR and scans emit them
 * inside words, where they survive into the output invisibly, break text search,
 * and can produce odd breaks at typeset time. Strip any that aren't doing the
 * page-seam job handled by `joinText`.
 */
export function stripSoftHyphens(text: string): string {
  return text.replace(/\u00AD/gu, '')
}

/** One soft hyphen, as `partsAfterDeleting` asks for the characters it deletes. */
const SOFT_HYPHEN = /\u00AD/u

/** The styling a block or note stores. */
interface Styled {
  text: string
  emphasis?: number[]
  strong?: number[]
  smallCaps?: number[]
  parts?: InlinePart[]
}

/** A settled styling as the fields a block stores: each only where it has something. */
function stylingOf(settled: SettledStyling): Omit<Styled, 'text'> {
  return {
    ...(settled.emphasis.length > 0 ? { emphasis: settled.emphasis } : {}),
    ...(settled.strong.length > 0 ? { strong: settled.strong } : {}),
    ...(settled.smallCaps.length > 0 ? { smallCaps: settled.smallCaps } : {}),
    ...(settled.parts.length > 0 ? { parts: settled.parts } : {})
  }
}

/**
 * Carry `next`'s styling onto `into` for a join whose text is `joined`, before
 * `into.text` is replaced with it.
 *
 * The whole-word indices move along by the words `into` contributes, measured
 * on the joined text so a healed hyphen is counted once — the rule both joins
 * in this file have always followed, unchanged where neither side has a part.
 * Where either has one, `joinStyling` does the same for the indices and keeps
 * each part on its own characters, the healed word included.
 */
function carryStyling(into: Styled, next: TranscribedBlock, joined: string): void {
  if (!into.parts?.length && !next.parts?.length) {
    const shift = wordCount(joined) - wordCount(next.text)
    if (next.emphasis?.length) {
      into.emphasis = [...(into.emphasis ?? []), ...shiftEmphasis(next.emphasis, shift)]
    }
    if (next.strong?.length) {
      into.strong = [...(into.strong ?? []), ...shiftEmphasis(next.strong, shift)]
    }
    if (next.smallCaps?.length) {
      into.smallCaps = [...(into.smallCaps ?? []), ...shiftEmphasis(next.smallCaps, shift)]
    }
    return
  }
  const settled = joinStyling(
    into.text,
    into,
    stripSoftHyphens(next.text),
    { ...next, parts: partsAfterDeleting(next.text, next.parts, SOFT_HYPHEN) },
    joined
  )
  const fields = stylingOf(settled)
  delete into.emphasis
  delete into.strong
  delete into.smallCaps
  delete into.parts
  Object.assign(into, fields)
}

/**
 * A block with the scan's artefacts off it, structure included.
 *
 * A table's cells carry the same soft hyphens its text does, and cleaning only
 * the text would leave the two describing different tables \u2014 which is precisely
 * the drift `normalizeTable` exists to prevent, so the cells are cleaned and
 * the text re-derived from them rather than the other way round.
 */
function cleaned(block: BookBlock): BookBlock {
  if (block.kind !== 'table' || !block.cells) return block
  const cells = block.cells.map((row) => row.map(stripSoftHyphens))
  // Through `normalizeTable` rather than `tableToText` alone, so a table whose
  // cells still carry inline markup — every transcript leaf stored before
  // `normalizeTable` read the cells' own tags — is set from clean cells here,
  // at the one door every stored reading comes through.
  return normalizeTable({ ...block, cells })
}

/** Blocks whose second half can arrive under another name. See `shouldJoin`. */
const RUNS_ON: readonly BlockKind[] = [
  'paragraph',
  'verse',
  'list-item',
  'blockquote',
  'commentary'
]

/**
 * True when two blocks should be joined into one. The model's own
 * continues* hints are trusted first; failing that, punctuation is a reliable
 * fallback (a paragraph that ends without terminal punctuation and is followed
 * by lowercase text is almost always one sentence split by the page edge).
 *
 * ## Why a page break relaxes the rules
 *
 * The pass reads one leaf at a time, which is what makes it affordable and is
 * also why the *second half* of something is so often misfiled. A list item
 * broken by the page edge continues on the next leaf with no number in front
 * of it; a quotation continues with no opening quotation mark. Read on its own,
 * that leaf begins with an ordinary paragraph, and the pass is right to say so
 * — it is looking at a paragraph.
 *
 * Requiring the two kinds to match therefore left a sentence in two pieces
 * every time a list or a quotation crossed a leaf, which in one real book was
 * eight broken sentences the reader would meet in print. Across a seam the
 * kinds may differ and the first block's kind wins: a list item that runs on is
 * still a list item.
 *
 * Within a single leaf nothing is relaxed. There a change of kind is a real
 * change — two consecutive list items are two items, and merging them because
 * one happened to end without a full stop would be inventing a paragraph.
 */
export function shouldJoin(
  previous: TranscribedBlock,
  next: TranscribedBlock,
  acrossSeam = false
): boolean {
  const kindsDiffer = previous.kind !== next.kind
  if (acrossSeam) {
    if (!RUNS_ON.includes(previous.kind)) return false
    // The continuation is a paragraph, or the same kind read correctly.
    if (next.kind !== 'paragraph' && next.kind !== previous.kind) return false
    // A block that *opens* a quotation is starting something, not continuing a
    // sentence. This is the one signal that separates the two cases, and
    // without it the relaxation above merges the paragraphs of a long
    // quotation: printing convention opens every one of them with a quotation
    // mark and closes only the last, so the pass marks the whole run as
    // continuing — which is true of the quotation and false of the sentence.
    if (kindsDiffer && /^\s*["“]/.test(next.text)) return false
  } else {
    if (kindsDiffer) return false
    if (previous.kind !== 'paragraph' && previous.kind !== 'verse') return false
  }
  if (previous.continuesNext || next.continuesPrevious) return true

  const prevText = previous.text.trimEnd()
  const nextText = next.text.trimStart()
  if (!prevText || !nextText) return false

  const endsOpen = !/[.!?:;"')\]]\s*$/.test(prevText) || TRAILING_HYPHEN.test(prevText)
  // A lower-case word is what says "this continues a sentence" — and it may
  // open a bracket first. Leaf 170 of the combined Panchadasi volume ends
  // "…is but a reflection" and leaf 171 opens "(practically perfect,
  // however) of the original records": one sentence, printed as two
  // paragraphs because the first character of the second was `(` rather than
  // a letter. The bracket is not itself a licence — the lower-case word has
  // to be inside it — and a quotation mark is deliberately not on the list,
  // since a paragraph of a long quotation opens with one and is starting
  // something, which is the case the seam rule above already turns away.
  const startsLower = /^[([]?[\p{Ll}]/u.test(nextText)
  return endsOpen && startsLower
}

/** Join two block texts, healing a hyphen split across the page break. */
export function joinText(previous: string, next: string): string {
  const left = previous.trimEnd()
  const right = next.trimStart()
  if (TRAILING_HYPHEN.test(left)) {
    // "chirur-" + "geon" → "chirurgeon". The hyphen was line-wrap, not spelling.
    return left.replace(/[-­]\s*$/, '') + right
  }
  return `${left} ${right}`
}

interface AssembleOptions {
  /** Drop pages whose role says they are regenerated or empty. Default true. */
  applyDispositions?: boolean
  /**
   * Pages the *user* chose to leave out at the review gate. Recorded in
   * `skipped` rather than silently dropped, so the export screen can still
   * account for every page of the scan.
   */
  excludePages?: readonly number[]
  /**
   * Illustrations the user confirmed at the structure gate, already cropped.
   *
   * They arrive here rather than being discovered here because finding them is
   * pixel work: `detectRegions` reads the OCR word boxes, which is deliberately
   * a *different* witness from the model that read the text.
   */
  illustrations?: readonly IllustrationSource[]
}

export function assembleBook(
  transcriptions: readonly PageTranscription[],
  options: AssembleOptions = {}
): BookDocument {
  const applyDispositions = options.applyDispositions ?? true

  const blocks: BookBlock[] = []
  const asides: BookBlock[] = []
  const footnotes: Footnote[] = []
  const skipped: BookDocument['skipped'] = []

  const ordered = [...transcriptions].sort((a, b) => a.pageIndex - b.pageIndex)

  const excluded = new Set(options.excludePages ?? [])

  // Illustrations grouped by the page they were cropped from, so a caption can
  // be matched to a picture while that page is being walked.
  const byPage = new Map<number, IllustrationSource[]>()
  for (const source of options.illustrations ?? []) {
    const list = byPage.get(source.pageIndex) ?? []
    list.push(source)
    byPage.set(source.pageIndex, list)
  }
  const illustrations: Illustration[] = []
  // Set when real text has been dropped between two pages, so the first block
  // of the next page is not stitched onto the last block of the previous one.
  let seamBroken = false

  for (const page of ordered) {
    if (excluded.has(page.pageIndex)) {
      skipped.push({
        pageIndex: page.pageIndex,
        role: page.role,
        reason: 'you chose to leave this page out'
      })
      // Real text is being dropped here, so joining the pages either side of
      // the gap would splice together two halves of a sentence that never met —
      // a fabrication, and an invisible one. Clearing the flags is not enough:
      // `shouldJoin` fires on *either* side's continuation flag, and the next
      // page still carries `continuesPrevious`.
      //
      // This is deliberately not done for a page dropped by its disposition: a
      // plate or a blank carries no body text, so the paragraph genuinely does
      // run across it.
      const last = blocks[blocks.length - 1]
      if (last) last.continuesNext = false
      seamBroken = true
      continue
    }

    const disposition = applyDispositions ? dispositionFor(page.role) : 'transcribe'

    if (disposition === 'discard' || disposition === 'extract-metadata') {
      skipped.push({
        pageIndex: page.pageIndex,
        role: page.role,
        reason:
          disposition === 'extract-metadata'
            ? 'Used for book details; replaced by your own front matter.'
            : 'Regenerated for this edition, or blank.'
      })
      continue
    }

    const target = disposition === 'transcribe-aside' ? asides : blocks

    // Captions are consumed by the pictures on this page, in the order both
    // appear. A page with more captions than pictures leaves the extras in the
    // flow, where they read as short paragraphs — wrong, but visible, which
    // beats deleting a line of the book on a guess.
    const pictures = byPage.get(page.pageIndex) ?? []
    let nextPicture = 0

    for (const [blockIndex, stored] of page.blocks.entries()) {
      // A script reading a book file's leaves raw has not been through
      // `migrateSavedRun`; a block stored as `note` is commentary all the same.
      const block = withCurrentKind(stored)
      if (block.kind === 'caption' && nextPicture < pictures.length) {
        const picture = pictures[nextPicture++]!
        illustrations.push({ ...picture, caption: stripSoftHyphens(block.text.trim()) })
        continue
      }

      // Footnotes leave the body flow entirely and are re-attached at typeset time.
      if (block.kind === 'footnote') {
        // **A note paragraph with no mark on it continues the note above.** The
        // page prints the marker once, at the head of the note, and every
        // further paragraph of that note — whether it falls lower on the same
        // leaf or at the top of the next one — is set with a first-line indent
        // and nothing else. Filed as a note of its own it becomes a second note
        // with the `*` fallback, so the reader gets the note in pieces and the
        // orphan halves print as collected endnotes at the back of the book,
        // out of order and meaning nothing.
        //
        // This started narrower — only the *first* note on a leaf could be a
        // runover — on the reasoning that a markerless note with a note above
        // it on the same leaf was some other thing, and leaf 216 of this volume
        // was cited as the case nobody had looked at. Leaf 287 forced the look,
        // and both leaves turn out to be the same shape: 287 sets one `*` note
        // in five paragraphs, with the mark on the first and the body carrying
        // exactly one reference; 216 sets a third paragraph under its `†`. The
        // narrow rule was caution, not a finding, and the two pages it was
        // cautious about both say the same thing.
        //
        // It still errs toward reporting: `verifyPage` flags a note with no
        // mark anywhere whether or not assembly joins it, so a reader who drops
        // a marker by mistake is caught by the check rather than by the silence
        // this rule would otherwise create.
        const previousNote = footnotes[footnotes.length - 1]
        if (previousNote !== undefined && isFootnoteRunover(block)) {
          continueFootnote(previousNote, block)
          continue
        }
        footnotes.push(startFootnote(block, `fn${footnotes.length + 1}`, page.pageIndex))
        continue
      }

      const previous = target[target.length - 1]
      const joinable = previous !== undefined && !seamBroken
      seamBroken = false
      // Whether the page edge sits between these two, which is the only place
      // the kind rules relax.
      const acrossSeam = previous !== undefined && !previous.sourcePages.includes(page.pageIndex)
      if (joinable && shouldJoin(previous, block, acrossSeam)) {
        // Emphasis is carried as word indices, so the second half's italics have
        // to move along by however many words come before it in the joined
        // paragraph — or they land on the wrong words once the two are one.
        //
        // Measured on the *joined* text, as the footnote join above already
        // was: `joinText` heals a hyphen across the seam, which makes two
        // words one, so the first half's own word count is one too many.
        // Shifting by it put every italic and bold after a healed seam one
        // word late — the Glossary's `<i>mâyâvic</i> principle` printed
        // "mâyâvic <i>principle</i>".
        const joined = stripSoftHyphens(joinText(previous.text, block.text))
        carryStyling(previous, block, joined)
        previous.text = joined
        if (!previous.sourcePages.includes(page.pageIndex)) {
          previous.sourcePages.push(page.pageIndex)
          // Where this leaf's text begins in the joined block, counted on the
          // joined text so a healed hyphen is the word it makes (`./seams`).
          const word = wordCount(joined) - wordCount(block.text)
          previous.seams = [...(previous.seams ?? []), { page: page.pageIndex, word }]
        }
        previous.continuesNext = block.continuesNext
        continue
      }

      target.push(
        cleaned({
          ...block,
          id: `p${page.pageIndex}b${blockIndex}`,
          text: stripSoftHyphens(block.text),
          // Taking a soft hyphen out of a word moves the letters after it, and
          // a part is measured in letters.
          ...(block.parts?.length
            ? { parts: partsAfterDeleting(block.text, block.parts, SOFT_HYPHEN) }
            : {}),
          sourcePages: [page.pageIndex]
        })
      )
    }

    // Pictures this page never printed a caption for. Uncaptioned is normal in
    // old books — plates often carry nothing but the plate.
    for (let n = nextPicture; n < pictures.length; n++) {
      illustrations.push({ ...pictures[n]!, caption: null })
    }
  }

  markOrphanFootnotes(blocks, footnotes)

  const chapters = deriveChapters(blocks)

  // The original contents, read for its prose and matched to the chapters the
  // body actually has. Matched on letters and digits alone, because a contents
  // page and a chapter opening are typeset differently — "MIND-READING, AND
  // BEYOND" against "MIND READING, AND BEYOND." is a difference in hyphenation
  // and a full stop, not in what the chapter is called.
  //
  // Only attached when the parse comes back sound. A ragged one means the page
  // was not laid out the way the reader assumes, and printing a mangled
  // contents under the author's name is worse than printing a plain one.
  //
  // Read a *run* of contents leaves at a time rather than all of them at once.
  // A volume that binds two works has two contents pages, and their folios
  // ascend twice: *The Human Aura* runs 5 to 79 and *The Astral World* starts
  // again at 5. Handed to `synopsisLooksSound` as one sequence that is not
  // ascending, so the whole parse was refused and both books lost the
  // analytical contents that is the one thing worth reading off such a page.
  //
  // Grouping by consecutive leaf keeps each work's contents a single work's
  // contents, so the ascending rule stays exactly as strict as it was. It is
  // the leaves that say where one ends: they are not adjacent.
  const contentsRuns: PageTranscription[][] = []
  for (const page of ordered) {
    if (page.role !== 'table-of-contents') continue
    const run = contentsRuns[contentsRuns.length - 1]
    const last = run?.[run.length - 1]
    if (run && last && page.pageIndex === last.pageIndex + 1) run.push(page)
    else contentsRuns.push([page])
  }
  const synopses = contentsRuns.flatMap((run) => {
    const parsed = readSynopsis(
      run.flatMap((page) =>
        page.blocks.map((b, i) => ({
          kind: b.kind,
          text: b.text,
          id: `p${page.pageIndex}b${i}`,
          page: page.pageIndex
        }))
      )
    )
    return synopsisLooksSound(parsed) ? parsed : []
  })
  // Where each synopsis came from, so a correction can name it and the
  // contents can set the page references in it (`SynopsisSource`).
  const sourceOf = (e: SynopsisEntry): SynopsisSource | undefined =>
    e.id !== undefined
      ? { id: e.id, pages: e.pages ?? [], ...(e.references ? { references: e.references } : {}) }
      : undefined
  const synopsesUnmatched: BookDocument['synopsesUnmatched'] = []
  if (synopses.length > 0) {
    const described = synopses.filter((e) => e.synopsis.length > 0)
    // An entry with no title — a letter the contents names by its number
    // alone — is found by its label below, never by an empty title.
    const byTitle = new Map(
      described.filter((e) => synopsisKey(e.title)).map((e) => [synopsisKey(e.title), e])
    )
    // The chapter *number*, as a second way in. A book can call a chapter two
    // things — *The Human Aura* lists "The Aura Kaleidoscope" in its contents
    // and heads the chapter "THE AURIC KALEIDOSCOPE" — and three of its ten
    // descriptions fell on the floor for differences of that kind. The number
    // is the one name both pages agree on, and matching on it is exact rather
    // than fuzzy: `Chapter V.` and `CHAPTER V.` key the same, and `Chapter IV`
    // does not key to `Chapter V`.
    //
    // Titles first, because a book that repeats a number — a second series
    // starting again at I — would have two entries under it, and a title that
    // matches is unambiguous where a number might not be.
    //
    // Every entry under a label, not one: a volume that binds two works has two
    // Chapter Vs, and a map keyed by label kept only the second. That silently
    // dropped three of *The Human Aura*'s descriptions — the three whose
    // contents wording differs from the chapter's own heading, which are
    // exactly the ones that have no title match to fall back on. Both lists are
    // in document order, so taking the first unclaimed entry gives Book One's
    // Chapter V to Book One.
    const byLabel = new Map<string, SynopsisEntry[]>()
    for (const entry of described) {
      if (!entry.label) continue
      const key = synopsisKey(entry.label)
      byLabel.set(key, [...(byLabel.get(key) ?? []), entry])
    }
    const claimed = new Set<SynopsisEntry>()
    for (const chapter of chapters) {
      // A chapter the body heads with its number alone ("CHAPTER I.") has no
      // label, the number being all there is: the number is then its title,
      // and the only name the two pages share.
      const numberOnly = !chapter.label && isNumberLine(chapter.title)
      // And a heading that is its own number in a form `isNumberLine` does not
      // know — `LETTER No. XVI`, the whole of each letter's heading in *The
      // Mahatma Letters* — is matched to the contents entry that names the
      // letter by that label (`Letter No. XVI,—The Devachan Letter…`).
      const number = chapter.label ?? chapter.title
      const labelled = number ? (byLabel.get(synopsisKey(number)) ?? []) : []
      const found = byTitle.get(synopsisKey(chapter.title)) ?? labelled.find((e) => !claimed.has(e))
      if (!found || claimed.has(found)) continue
      chapter.synopsis = found.synopsis
      const source = sourceOf(found)
      if (source) chapter.synopsisSource = source
      if (numberOnly && found.title) chapter.contentsTitle = found.title
      claimed.add(found)
    }
    // A letter the contents describes once and the body prints in parts:
    // `Letter No. III.` in the contents over `LETTER No. IIIa.`, `IIIb.` and
    // `IIIc.` in the body. The description is of the whole letter and goes
    // under its first part. Exact rather than fuzzy — the label and an `a`,
    // which no roman numeral contains — and only for an entry nothing claimed.
    for (const entry of described) {
      if (claimed.has(entry) || !entry.label) continue
      const first = chapters.find(
        (c) =>
          c.synopsis === undefined &&
          !c.label &&
          synopsisKey(c.title) === `${synopsisKey(entry.label)}a`
      )
      if (!first) continue
      first.synopsis = entry.synopsis
      const source = sourceOf(entry)
      if (source) first.synopsisSource = source
      claimed.add(entry)
    }
    for (const entry of described) {
      if (claimed.has(entry)) continue
      const source = sourceOf(entry)
      synopsesUnmatched.push({
        title: entry.title,
        label: entry.label,
        synopsis: entry.synopsis,
        ...(source ? { source } : {})
      })
    }
  }

  // A picture on a page that was dropped goes with it: its pixels came from a
  // leaf the user removed, and embedding them would put back the one thing they
  // asked to take out.
  illustrations.sort((a, b) => a.pageIndex - b.pageIndex || a.id.localeCompare(b.id))

  // Nothing the scan contains is a section: they are written, never read.
  return {
    blocks,
    footnotes,
    chapters,
    asides,
    illustrations,
    sections: [],
    skipped,
    synopsesUnmatched,
    folios: folioRuns(ordered)
  }
}

/**
 * The chapter list, from whatever the blocks now are.
 *
 * Exported and shared because it is derived *twice*: once when the scan is
 * assembled, and again by `applyEdits` after a correction, since retyping a
 * heading changes what the contents says. Two copies of this rule had already
 * drifted — the second dropped every recovered synopsis on the floor, so an
 * analytical contents was read off the original, matched to the body, and then
 * silently discarded on its way to the page.
 *
 * A run of consecutive headings is one chapter. See {@link ChapterEntry.label}.
 */
/**
 * The last block of the heading run that starts at `from`.
 *
 * One implementation, because there were two and they drifted. The assembler
 * used it to decide what a chapter is; the layout engine had its own copy to
 * decide which headings are set small above a title, and only the first learned
 * that a number line is what holds a run together. The result was a book whose
 * contents listed a division and whose pages set that division as a
 * superscription over the chapter beneath it, silently losing the chapter.
 *
 * A number line (`CHAPTER XI.`, `LESSON III.`) is incomplete on its own and
 * absorbs the heading after it. A complete heading absorbs nothing.
 */
/**
 * A heading whose last character promises more: "Introduction:" is not a
 * title, it is the first line of one, and the heading under it completes it.
 * A number line is the same shape and was already joined; this is the other
 * way a title comes back from a reading as two blocks.
 */
function endsOpen(text: string): boolean {
  return /[:\u2014\u2013-]\s*$/u.test(text.trim())
}

export function headingRunEnd(
  blocks: readonly { kind: string; text: string }[],
  from: number
): number {
  let end = from
  while (
    end + 1 < blocks.length &&
    blocks[end + 1]!.kind === 'heading' &&
    (isNumberLine(blocks[end]!.text) || endsOpen(blocks[end]!.text))
  )
    end++
  return end
}

export function deriveChapters(blocks: readonly BookBlock[]): ChapterEntry[] {
  const chapters: ChapterEntry[] = []
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i]!.kind !== 'heading') continue
    const end = headingRunEnd(blocks, i)
    const first = blocks[i]!
    const last = blocks[end]!
    const label =
      last.label?.trim() ||
      blocks
        .slice(i, end)
        .map((b) => b.text.trim())
        .filter((t) => t.length > 0)
        .join(' ')
    chapters.push({
      id: first.id,
      title: last.text.trim(),
      ...(label ? { label } : {}),
      // The shallowest level in the run: a number tagged level 2 over a title
      // tagged level 3 is still the opening of a chapter, and the pass tags
      // these inconsistently or not at all.
      level: Math.min(...blocks.slice(i, end + 1).map((b) => b.level ?? 1)),
      blockIndex: i,
      sourcePage: first.sourcePages[0] ?? 0
    })
    i = end
  }
  return chapters
}

/**
 * A note whose marker never appears in the body can't be re-linked. Flagged
 * rather than dropped — losing a footnote silently is worse than showing one
 * that needs a human to place it.
 */
function markOrphanFootnotes(blocks: readonly BookBlock[], footnotes: Footnote[]): void {
  const bodyText = blocks.map((b) => b.text).join(' ')
  for (const note of footnotes) {
    const pattern = footnoteMarkerPattern(note.originalMarker)
    note.orphaned = pattern === null || !pattern.test(bodyText)
  }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Drop a note's own marker from the front of its text.
 *
 * The printed page repeats the marker at the head of the note ("1. See Croll,
 * lib. ii.") — and the model transcribes what it sees, inconsistently. LaTeX's
 * `\footnote` prints its own marker, so leaving it in yields a doubled "¹1.".
 * Fixing this deterministically is right: it is a transcription that is
 * *accurate*, just not what the new edition needs.
 *
 * The marker must be followed by punctuation or whitespace, so "1662 was the
 * year" is never mistaken for a marker plus text.
 */
/**
 * A note paragraph with no mark of its own: the runover of the note above it.
 * One rule for assembly and for a block an edit has refiled as a note, so the
 * two cannot disagree about what continues what.
 */
export function isFootnoteRunover(block: TranscribedBlock): boolean {
  return !block.marker && printedMarker(block.text) === null
}

/** Join a runover paragraph onto the note it continues, styling and all. */
export function continueFootnote(previousNote: Footnote, block: TranscribedBlock): void {
  const joined = stripSoftHyphens(joinText(previousNote.text, block.text))
  // Word indices again, and the same trap the marker strip has: the
  // continuation's emphasis is counted from its own first word, so it
  // has to be shifted past everything already in the note.
  //
  // Measured against the *joined* text rather than the note's old word
  // count, because `joinText` heals a hyphen across the seam — which
  // merges two words into one and moves every index after it by one.
  carryStyling(previousNote, block, joined)
  previousNote.text = joined
}

/**
 * A note from a block that prints its own mark: the mark taken off the text
 * and the word indices shifted to match. `id` is the caller's — assembly
 * numbers notes in reading order, and an edit that refiles a body block as a
 * note names it after that block, so every number already in use stays put.
 */
export function startFootnote(block: TranscribedBlock, id: string, pageIndex: number): Footnote {
  // The declared marker, or the one the note's own text opens with, or
  // `*` — in that order. The bare `*` fallback used to come second and
  // mislabelled every note whose transcriber left the mark in the text
  // and omitted the field: the page's `†` stayed in the text, the note
  // was filed as `*`, and `markOrphanFootnotes` then looked for a mark
  // the body does not carry. Where the field disagrees with the text,
  // the field still wins here and `verifyPage` reports the disagreement
  // — assembly must stay total, and a contradiction inside one leaf is
  // something for a person rather than something to resolve silently.
  const marker = block.marker ?? printedMarker(block.text) ?? '*'
  const raw = stripSoftHyphens(block.text.trim())
  const text = stripLeadingMarker(raw, marker)
  // Emphasis is word indices, and stripping the marker removes leading
  // words — so the indices shift back by however many were removed, or
  // the italics the reading recovered land on the wrong words. They
  // used to be dropped here entirely, which printed every footnote's
  // book titles in roman and said nothing.
  const shift = wordCount(raw) - wordCount(text)
  const emphasis = block.emphasis?.map((i) => i - shift).filter((i) => i >= 0)
  const strong = block.strong?.map((i) => i - shift).filter((i) => i >= 0)
  const smallCaps = block.smallCaps?.map((i) => i - shift).filter((i) => i >= 0)
  // A part keeps to its characters rather than to a word count: the mark
  // may have been printed hard against the note's first word, and taking
  // it off then moves that word's letters rather than the word.
  const settled = block.parts?.length
    ? settleParts(text, {
        ...(emphasis ? { emphasis } : {}),
        ...(strong ? { strong } : {}),
        ...(smallCaps ? { smallCaps } : {}),
        parts: moveParts(
          raw,
          partsAfterDeleting(block.text.trim(), block.parts, SOFT_HYPHEN),
          text,
          (offset) =>
            offset - (raw.length - raw.trimStart().length) - (raw.trim().length - text.length)
        )
      })
    : null
  return {
    id,
    originalMarker: marker,
    text,
    ...(settled
      ? stylingOf(settled)
      : {
          ...(emphasis?.length ? { emphasis } : {}),
          ...(strong?.length ? { strong } : {}),
          ...(smallCaps?.length ? { smallCaps } : {})
        }),
    pageIndex,
    orphaned: false
  }
}

/**
 * The reference mark a note's own text opens with, or null.
 *
 * The printed page repeats the marker at the head of the note, so a note whose
 * text begins `† See Gibbon` is telling you what its marker is. That matters
 * because a reader transcribing a leaf can put the mark in the text and forget
 * the field, and the fallback for a missing field used to be `*` — so on six
 * notes in one chapter of *Isis Unveiled* the `†` stayed in the text and the
 * note was filed under a mark the page never printed. Reading it off the text
 * is not a guess; it is the same act as reading it off the page.
 *
 * A bare digit is only a marker when **punctuation** follows it. Whitespace is
 * not enough, and that was measured the hard way: leaf 275 of *Isis Unveiled*
 * carries the note `1 Kings, i. 1-4, 15.` under a printed `*`, and a rule that
 * took "digit, then a space" read its marker as `1` — so `verifyPage` reported
 * a contradiction that was not there, and a note with no declared field would
 * have been filed under a mark the page never printed. `1 Kings`,
 * `2 Corinthians` and `1 vol.` are all commoner at the head of a citation than
 * a note numbered `1 ` with no point after it.
 *
 * What that costs is a note that really does print `1 See Croll` with no
 * punctuation, which falls back to the `*` default — the behaviour before any
 * of this existed. Worth it: this book prints no numbered notes at all (`*`,
 * `†`, `‡`, `§`, `‖`, `¶` and their doubles, across 273 of them), so the rule
 * only ever fires here on something that is not a marker.
 *
 * Symbols need no such guard: no note begins with a dagger by accident.
 *
 * **A doubled mark is one marker, not the first of two.** When a leaf runs past
 * the six symbols the printer starts again with `**`, `††`, `‡‡`; leaf 358 of
 * this volume carries nine notes and uses all three. Matching a single symbol
 * read `** With the Gnostics` as the marker `*` — which on that leaf is already
 * taken, so the note would have been filed under a mark another note owns, the
 * body's `**` reference would have reached nothing, and `stripLeadingMarker`
 * would have left the second asterisk sitting in the text. Only a repeat of the
 * *same* symbol counts (`*†` is two marks that have run together, not one), and
 * only two of them: this tradition doubles and does not treble, and inventing a
 * third tier on no evidence is the kind of guess the rest of this file exists
 * to avoid.
 */
export function printedMarker(text: string): string | null {
  const trimmed = text.trim()
  const symbol = /^([*\u2020\u2021\u00a7\u00b6\u2016])\1?/u.exec(trimmed)
  if (symbol) return symbol[0]!
  const superscript = new RegExp(`^(${SUPERSCRIPT_CLASS}{1,3})`, 'u').exec(trimmed)
  if (superscript) {
    return [...superscript[1]!].map((d) => String(SUPERSCRIPT_DIGITS.indexOf(d))).join('')
  }
  const digits = /^(\d{1,3})[.)\]:]/u.exec(trimmed)
  return digits ? digits[1]! : null
}

/**
 * A marker in the form {@link printedMarker} reports — superscript digits read
 * back to plain ones, everything else as it stands.
 *
 * The two have to be comparable. `printedMarker` normalises "¹" to "1", so a
 * note *declared* `¹` — which is what a book whose notes are gathered at the
 * back needs, a bare `1` being found against standalone digits the length of
 * the volume — could never agree with its own printed head, whatever that head
 * said. `verifyPage` reported every one of them as a contradiction inside the
 * leaf, which is a flag nobody can act on and the kind that teaches a reader to
 * stop looking.
 */
export function plainMarker(marker: string): string {
  const trimmed = marker.trim()
  return new RegExp(`^${SUPERSCRIPT_CLASS}+$`, 'u').test(trimmed)
    ? fromSuperscript(trimmed)
    : trimmed
}

export function stripLeadingMarker(text: string, marker: string): string {
  const trimmed = text.trim()
  const m = marker.trim()
  if (!m) return trimmed

  // Both ways round. A marker reported as a plain digit is usually *printed*
  // superscript, and a marker recorded as the superscript itself — which is
  // what a book whose notes are gathered at the back needs, since a bare `1`
  // matches standalone digits the length of the volume — still opens its note
  // with the plain "1." the compositor set there. Leaving that unstripped
  // prints a note as "¹1. Syntactic Structures".
  const forms = /^\d+$/.test(m)
    ? [m, toSuperscript(m)]
    : new RegExp(`^${SUPERSCRIPT_CLASS}+$`, 'u').test(m)
      ? [m, fromSuperscript(m)]
      : [m]
  for (const form of forms) {
    const rest = trimmed.replace(new RegExp(`^${escapeRegExp(form)}(?:[.)\\]:]\\s*|\\s+)`), '')
    // Never strip the note down to nothing — a note that is only its marker is
    // already broken, and emptying it would hide that.
    if (rest !== trimmed && rest.length > 0) return rest
  }
  return trimmed
}

/**
 * Superscript forms of 0-9. Note ¹²³ come from Latin-1 and the rest from the
 * U+2070 block, so this cannot be written as a range.
 */
const SUPERSCRIPT_DIGITS = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹']
const SUPERSCRIPT_CLASS = `[${SUPERSCRIPT_DIGITS.join('')}]`

function toSuperscript(digits: string): string {
  return [...digits].map((d) => SUPERSCRIPT_DIGITS[Number(d)]!).join('')
}

function fromSuperscript(digits: string): string {
  return [...digits].map((d) => String(SUPERSCRIPT_DIGITS.indexOf(d))).join('')
}

/**
 * Where a footnote's printed marker appears in body text — the single source of
 * truth for both orphan detection and footnote attachment, which have to agree
 * or a note gets flagged as unplaceable and then silently placed anyway.
 *
 * Two things make this less trivial than an indexOf:
 *
 * 1. A bare digit marker must not match inside a numeral — "1" is not the
 *    reference mark in "printed in 1662".
 * 2. The reference mark in the text is usually *superscript* ("grosse.¹") while
 *    the marker is reported as a plain digit. Matching only the plain form
 *    orphans essentially every numbered footnote in a real book.
 * 3. A marker *written* in superscript digits is a run, exactly as `**` is.
 *    Escaped literally, `¹` is found inside every `¹⁰`…`¹⁹` in the book — so on
 *    a book numbered past nine, note 1 claims the reference belonging to note
 *    10 and every `¹` note after it is set one early. The same lookarounds the
 *    plain-digit form uses hold it to the whole run. This is not the `*`/`**`
 *    guard in `occurrences`: that one asks whether a *marker character* sits
 *    either side, and a superscript digit is not one of those — nor should it
 *    be, since the guard must not start refusing `†` beside a mark.
 *
 * Returns null for an empty marker, which can never be located.
 */
export function footnoteMarkerPattern(marker: string): RegExp | null {
  const trimmed = marker.trim()
  if (!trimmed) return null
  if (new RegExp(`^${SUPERSCRIPT_CLASS}+$`, 'u').test(trimmed)) {
    return new RegExp(
      `(?<!${SUPERSCRIPT_CLASS})${escapeRegExp(trimmed)}(?!${SUPERSCRIPT_CLASS})`,
      'u'
    )
  }
  if (!/^\d+$/.test(trimmed)) return new RegExp(escapeRegExp(trimmed))

  const superscript = toSuperscript(trimmed)
  return new RegExp(
    `(?<!\\d)${trimmed}(?!\\d)` + `|(?<!${SUPERSCRIPT_CLASS})${superscript}(?!${SUPERSCRIPT_CLASS})`
  )
}

/** Word count of the assembled body — a sanity figure for the review gate. */
export function bookWordCount(doc: BookDocument): number {
  return doc.blocks.reduce((n, b) => n + b.text.split(/\s+/).filter((w) => w.length > 0).length, 0)
}

/** How many seams were healed — reported so the join logic isn't invisible. */
export function seamCount(doc: BookDocument): number {
  return doc.blocks.filter((b) => b.sourcePages.length > 1).length
}
