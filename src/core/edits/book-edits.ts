/**
 * Corrections to a book that has already been read.
 *
 * Two things go wrong that no amount of care upstream will prevent. The vision
 * pass misreads a word, and there is no gate at which that can be caught by
 * cross-checking — OCR disagreeing is a *hint*, not a verdict, and a page that
 * both witnesses read the same wrong way looks clean. And structure is a
 * judgment: a line the pass called a paragraph really was a heading, or a
 * caption, and only a person looking at the page can say so.
 *
 * Before this module the app had no answer to either. The term grid at Gate 1
 * feeds vocabulary into the *prompt*; it edits nothing. Gate 2 offers to re-read
 * a page, which costs money and may return the same reading. So a book could be
 * exported with a wrong word in it and the user had no way to fix that word.
 *
 * ## Why an edit *list* and not edited text
 *
 * The same reasoning as the image op stack, for the same reason. The
 * transcription is the one artifact the user paid for, so it stays pristine and
 * corrections are re-applied over it every time:
 *
 *   - a correction can be undone, and shown as a correction rather than
 *     silently becoming the text;
 *   - re-assembly is free, so removing a page or accepting a different picture
 *     re-derives the book with the edits still on it;
 *   - what has to be persisted is a handful of small records rather than a
 *     second copy of the book that could drift from the first.
 *
 * Pure: array and string work. No DOM, no I/O.
 */
import type { ImageEditOp } from '@core/model'
import { sizeAfterOps } from '@core/image'
import {
  currentKindName,
  moveParts,
  normalizeMarkup,
  normalizeTable,
  settleParts,
  type BlockKind,
  type InlinePart,
  type TranscribedBlock
} from '@core/transcribe'
import {
  continueFootnote,
  deriveChapters,
  footnoteMarkerPattern,
  isFootnoteRunover,
  seamsAfterMerge,
  seamsAfterRetyping,
  seamsAfterSplit,
  startFootnote,
  type Footnote
} from '@core/assemble'
import { withSynopsisTexts } from './synopsis-text'
import { printedSectionTitle } from './sections'
import type {
  BareMark,
  BookBlock,
  BookDocument,
  Illustration,
  IllustrationPlacement
} from '@core/assemble'

/**
 * One correction, naming the block it applies to.
 *
 * Deliberately small and closed. Every member is a statement about *content* —
 * what the page says, or what kind of thing it is. None of them is a statement
 * about presentation: there is no "indent this paragraph" or "break the line
 * here", because in a book that reflows to whatever measure the design gate
 * settles on, those are not corrections. They are damage that survives until
 * someone notices the page looks hand-typed. Presentation belongs to the style
 * profile, which applies it to every block of a kind at once.
 */
/**
 * What a highlight is for.
 *
 * Three, closed, and refused by the parser if unknown. Each names a pass that
 * already exists and will be briefed from the harvest: the footnotes, the
 * introduction, the glossary. A fourth value for "the assistant should look at
 * this" was drafted and dropped — that is an ask awaiting a resolution, which
 * is a `memo`, and a second inbox to sweep is how an apparatus gets done for
 * one book and skipped for the next.
 */
export const HIGHLIGHT_TAGS = ['note', 'intro', 'glossary'] as const
export type HighlightTag = (typeof HIGHLIGHT_TAGS)[number]

/** Whether a value is one of the three. The parser's guard, and the driver's. */
export function isHighlightTag(value: unknown): value is HighlightTag {
  return typeof value === 'string' && (HIGHLIGHT_TAGS as readonly string[]).includes(value)
}

export type BookEdit =
  /** The pass misread it. `text` replaces the block's text entirely. */
  | { kind: 'text'; blockId: string; text: string }
  /** It is not the kind of thing the pass took it for. */
  | { kind: 'retype'; blockId: string; blockKind: BlockKind; level?: number }
  /** It is not part of the book — a stray running head, a shelf mark. */
  | { kind: 'drop'; blockId: string }
  /**
   * A block the editor wrote, standing in the body rather than before or after
   * it — a part divider between two works bound together, a note on a gap in
   * the copy-text, an editorial interpolation.
   *
   * `section` covers the same need at the front and the back and could not
   * reach the middle, so binding two books into one volume had nowhere to put
   * "Book Two" except into a transcription, where it would have been a claim
   * about what the paper says. This is the channel that keeps the editor's
   * words and the compositor's apart when they land on the same page.
   *
   * `afterBlockId` is the block it follows, or null for the very front of the
   * body. `sourcePages` comes out empty, as a written section's blocks do:
   * there is no leaf behind it to point at.
   */
  | {
      kind: 'insert'
      insertId: string
      afterBlockId: string | null
      blockKind: BlockKind
      text: string
      level?: number
      /**
       * A number line set small above a heading: "BOOK ONE" over "THE HUMAN
       * AURA". Said rather than inferred — see `BookBlock.label`, which
       * explains why a divider the editor wrote cannot use the run rule the
       * book's own openings use.
       */
      label?: string
      /**
       * For a table: its first row is column heads. A table's `text` is the
       * flattened view, rows on lines and cells divided by `|`, the shape
       * `tableToText` writes and `parseTableText` reads.
       */
      headerRow?: boolean
    }
  /**
   * Two paragraphs were run together. Splits at `at`, a character offset into
   * the block's *current* text — after any `text` edit already applied to it.
   */
  | { kind: 'split'; blockId: string; at: number }
  /** One paragraph was broken in two. Joins this block with the one after it. */
  | { kind: 'merge'; blockId: string }
  /**
   * The picture belongs somewhere else. `afterBlockId` is the block it should
   * follow, or null to put it at the very front of the body.
   */
  | { kind: 'anchor'; illustrationId: string; afterBlockId: string | null }
  /**
   * A note the *editor* wrote, attached to a point in a block.
   *
   * The one addition here that is not a correction. It is also the reason this
   * module can offer one at all: a reprint of a public-domain work has to carry
   * something of its editor's to be worth publishing, and an annotation is the
   * cheapest honest way to add it — the footnote machinery already places,
   * renumbers and collects notes, and does not care who wrote them.
   *
   * `at` is a character offset into the block's *current* text, as `split`'s is.
   */
  | { kind: 'note'; noteId: string; blockId: string; at: number; text: string }
  /**
   * A picture the *editor* supplied — a portrait, a map, a photograph of the
   * binding — placed after a block of the editor's choosing.
   *
   * It carries the pixel dimensions rather than the pixels, for the same reason
   * `ImageItem` does: the bytes travel beside the document, keyed by id. Unlike
   * a picture cut out of the scan this one has no source leaf, so `afterBlockId`
   * is the only thing that says where it goes.
   */
  | {
      kind: 'image'
      imageId: string
      afterBlockId: string | null
      sourceWidth: number
      sourceHeight: number
      caption?: string
      /**
       * What the picture shows, for a reader who cannot see it: the EPUB's
       * `alt` text. Never printed. Absent, the EPUB falls back to the caption,
       * and a picture with neither is reported, because "Figure" read aloud
       * tells nobody anything. A caption printed as a block of its own under
       * the picture (the Mahatma Letters' facsimiles) is not this picture's
       * caption, so such a picture needs one written here.
       */
      alt?: string
      /**
       * Where it sits and how large — see `IllustrationPlacement`. Absent,
       * the engine sets it to the measure after `afterBlockId`. For `within`
       * and `beside`, `afterBlockId` is the paragraph that hosts it.
       */
      placement?: IllustrationPlacement
    }
  /**
   * A division the editor wrote — an introduction, an afterword, an appendix.
   *
   * The whole section travels in one record rather than as a block each. That
   * matches how one is written (as a piece, not as a list of paragraphs) and it
   * means removing it is removing one thing. `text` is split into paragraphs on
   * blank lines, which is the convention prose already uses and so is not a
   * markup language anyone has to learn.
   */
  | {
      kind: 'section'
      sectionId: string
      placement: 'front' | 'back'
      title: string
      /**
       * A number line set small over the title, as a chapter's is: "BOOK ONE"
       * over "THE HUMAN AURA". Optional, because most divisions the editor
       * writes — an introduction, an afterword — are named and not numbered.
       */
      label?: string
      text: string
    }
  /**
   * The book's own footnote, corrected.
   *
   * Footnotes leave the block flow at assembly — that is how the engine sets
   * them at the foot of their page — which left them the one kind of text in
   * the book no edit could reach: not a block, so `text` cannot name them,
   * and not the editor's own writing, so `note` cannot either. `noteId` is
   * the assembled note's id (`fn1`, `fn2`, …), positional over the
   * transcription the same way a block id is, and stable for the same
   * reason: the transcription is frozen once read.
   *
   * `<i>`/`<b>` are read by the same convention as everywhere else. An empty
   * text removes the note — the rule blocks already follow: clearing it
   * means "this is not part of the book", and it is undoable like any edit.
   */
  | { kind: 'note-text'; noteId: string; text: string }
  /**
   * A synopsis from the original contents, corrected — see `./synopsis-text`.
   * `synopsisId` is the contents block the entry opened with (`p22b0`); the
   * text is the whole synopsis as it should print, page references as the
   * original gives them. An empty text removes the synopsis.
   */
  | { kind: 'synopsis-text'; synopsisId: string; text: string }
  /**
   * A note the editor leaves *for the assistant* — "this page breaks badly",
   * "check this word against the scan" — anchored the way an authored note is,
   * and never printed.
   *
   * The editorial query is a decision flowing to the person because the
   * judgment is theirs; this is the same channel pointed the other way,
   * because the work is mechanical. It lives in the edit list so it travels
   * in the saved run and the book file and survives reflow like any note, and
   * `applyEdits` skips it entirely: there is no path from a memo to the
   * layout engine, so it cannot reach a printed page even by a bug in a
   * filter — a note to the assistant in a book for sale is the one failure
   * this channel must make impossible, and it is impossible by construction.
   *
   * `resolved` is what was done about it, written by the assistant and read
   * by the editor. A memo is cleared by the editor, never silently by the
   * work being done: a note that vanishes reports nothing, where a note that
   * says "fixed by tightening the epigraph spacing, re-exported" can be
   * checked in ten seconds.
   */
  | {
      kind: 'memo'
      memoId: string
      blockId: string
      at: number
      text: string
      resolved?: string
      /**
       * The words it is about, when it was left on a selection rather than at
       * a caret. Optional, because a memo left in the galley is a point and
       * every memo already on a shelf is one.
       *
       * When present it is the *durable* anchor and `at`/`to` are hints — see
       * `highlight`, which explains why, and `findQuote`, which is the one
       * implementation both use.
       */
      quote?: string
      /** The far end of that selection, in the same coordinates as `at`. */
      to?: number
    }
  /**
   * A passage the editor marked while *reading* the book, before annotating it.
   *
   * The reading pass is where the footnotes are chosen and where the
   * introduction gets its material, and until this record existed it happened
   * in another application whose highlights could not come back — so the book
   * was read twice and built from the second, remembered reading. What that
   * cost is measurable: of the 23 footnotes in the first book published here,
   * 22 hang on a proper name, because a reader scanning for annotation
   * opportunities finds the entities it already knows and not the places a
   * person actually stopped.
   *
   * Like a memo it can never print — `applyEdits` skips the kind entirely, so
   * there is no path from one to the layout engine — but it is not a memo, and
   * the difference is who is waiting. A memo is an ask, open until somebody
   * answers it, and its resolution is a ledger. A highlight asks nothing and
   * waits on nobody; its value is that there will be two hundred of them in
   * document order when the notes pass starts, so they are *harvested* rather
   * than resolved one at a time.
   *
   * It is not a note either, and it must not become one automatically. A
   * highlight is a place needing more attention, not a verdict: the marked
   * passage is not the note's prose, and the checks that make an annotation
   * trustworthy here — the voice card, `checkProposals`, `auditProse` — all sit
   * in the annotation pass that a promoted highlight would walk straight past.
   * The harvest briefs that pass. It does not seed it.
   */
  | {
      kind: 'highlight'
      highlightId: string
      blockId: string
      /**
       * The marked words, as *plain* text — the notation stripped.
       *
       * This is the durable anchor. An offset alone rots: every `text`, `split`
       * or `merge` edit made after a reading session shifts the characters in
       * the block, so a highlight recorded at 721 silently comes to name
       * whatever now sits at 721, and nothing warns. The words survive that.
       *
       * Plain rather than notation because `findQuote` searches the plain text,
       * and a stored `<i>` would make the search fail on exactly the passages
       * worth marking — an italicised book title is what a glossary highlight
       * most often is.
       */
      quote: string
      /**
       * Where the words were when they were marked, in the block's plain text.
       *
       * A hint, and only a hint. It disambiguates which occurrence was meant
       * when the quote appears more than once in one paragraph; where the two
       * disagree the quote wins, and the harvest reports the disagreement
       * rather than resolving it in silence.
       */
      from: number
      to: number
      /** What the highlight is for. Closed: the parser refuses anything else. */
      tag: HighlightTag
      /** The editor's words about it. Optional — a bare highlight is a mark. */
      text?: string
      /** ISO 8601, so an evening's reading can be read back as a session. */
      madeAt: string
    }
  /**
   * Retouching for one picture — crop, straighten, levels, and the rest.
   *
   * The ops are held here rather than applied, so the original pixels are never
   * written over: SPEC §6's rule, and the same one this whole module follows.
   * The stack is re-applied over the original every time, so any of it can be
   * undone and the order can be changed.
   *
   * Only the *size* is resolved in the core, by `sizeAfterOps` — because the
   * effective-DPI check divides source pixels by printed inches, and a crop
   * that halves a picture halves its resolution. The pixels themselves are the
   * platform's business.
   */
  | { kind: 'retouch'; illustrationId: string; ops: ImageEditOp[] }
  /**
   * Where a picture cut from the scan sits, and how large.
   *
   * The engine's own rule — after the last text that shared the leaf, set to
   * the measure — is the most the scan can say. A person who has looked at the
   * leaf can say where the figure actually stood: mid-paragraph with the text
   * run round it, or between two lines at the size the original printed it.
   * `null` returns the picture to the engine's rule, and is kept distinct from
   * the edit being absent so that undoing a placement is itself a decision.
   */
  | { kind: 'place'; illustrationId: string; placement: IllustrationPlacement | null }
  /**
   * A reference mark that prints and claims no note — see `BareMark`.
   *
   * The one decision the engine's positional pairing could not express, and it
   * is the editor's every time: only somebody looking at the leaf can tell a
   * mark the compositor set in error from a note the reading failed to find.
   * `bare: false` is how one is taken back, kept distinct from the edit being
   * absent for the reason a `place` of `null` is — undoing a decision is
   * itself a decision, and the record of it is worth keeping.
   */
  | { kind: 'bare-mark'; blockId: string; marker: string; nth: number; bare: boolean }

/** A list as a block stores it: absent rather than empty. */
function orNothing<T>(list: T[]): T[] | undefined {
  return list.length > 0 ? list : undefined
}

/** How a split block's halves are named, so the ids stay deterministic. */
const splitId = (id: string, half: number): string => `${id}/${half}`

/**
 * Apply corrections to an assembled book.
 *
 * Order matters and is the caller's: edits are applied in the order given, so a
 * `text` edit followed by a `split` splits the corrected text, which is what
 * someone fixing a run-together paragraph means. An edit naming a block that no
 * longer exists — because an earlier edit dropped or merged it — is skipped
 * rather than throwing. That is not laxness: the list outlives any one session,
 * and a book re-assembled without a page the user later removed genuinely has
 * fewer blocks in it. Refusing to lay the book out at all would be a worse
 * answer than dropping a correction that has nothing left to correct.
 *
 * Pure: returns a new document and never touches the one it was given.
 */
export function applyEdits(doc: BookDocument, edits: readonly BookEdit[]): BookDocument {
  if (edits.length === 0) return doc

  let blocks: BookBlock[] = doc.blocks.map((b) => ({ ...b, sourcePages: [...b.sourcePages] }))
  // Notes the editor wrote, keyed so a later edit to the same one replaces it
  // rather than adding a second note at the same spot.
  const authored = new Map<string, BookEdit & { kind: 'note' }>()
  /** Corrections to the book's own footnotes, keyed so re-editing replaces. */
  const noteTexts = new Map<string, string>()
  /** Corrections to the original contents' synopses, the same way. */
  const synopsisTexts = new Map<string, string>()
  /** Pictures the editor added, keyed so re-captioning one replaces it. */
  const supplied = new Map<string, BookEdit & { kind: 'image' }>()
  /** Divisions the editor wrote, keyed so editing one replaces it. */
  const sections = new Map<string, BookEdit & { kind: 'section' }>()
  /**
   * Blocks the editor wrote into the body, keyed so re-wording one replaces it.
   *
   * Folded in after the per-block edits rather than during them, for the same
   * reason the illustration anchors are: `afterBlockId` has to be resolved
   * against the blocks as they finally stand, or an insert placed after a block
   * that a later `merge` absorbs would land in the wrong place.
   */
  const inserted = new Map<string, BookEdit & { kind: 'insert' }>()
  /** Retouching per picture, keyed so adjusting a slider replaces the stack. */
  const retouched = new Map<string, ImageEditOp[]>()
  /** Where each scanned picture was put by a person, keyed so a later say wins. */
  const placements = new Map<string, IllustrationPlacement | null>()
  /**
   * Marks declared bare, keyed by block, marker and occurrence.
   *
   * Held as a map rather than appended, so saying it twice is saying it once
   * and `bare: false` genuinely undoes rather than adding a contradiction the
   * engine would have to arbitrate.
   */
  const bared = new Map<string, BareMark & { bare: boolean }>()
  // Illustration anchors are held as an override map and folded in at the end,
  // so a picture re-anchored to a block that a later edit drops falls back to
  // where the engine would have put it rather than vanishing.
  const anchors = new Map<string, string | null>()

  /**
   * Follow an anchor when the block it names stops existing under that name.
   *
   * A split renames a block and a merge removes one, and in both cases "after
   * that block" is still a meaningful place — just a differently-named one.
   * Without this, ordinary editing would silently unpin pictures.
   */
  /**
   * Where each block a `merge` absorbed went, and how far along: an authored
   * note on the absorbed block is placed on the block that took it, its
   * offset moved past everything that now stands before it. Followed when
   * the notes are placed rather than at the merge, because a note can come
   * before or after the merge in the list. Without it a page-turn join
   * silently dropped the editor's note on the second half (Thought
   * Vibration's Marconi note, leaf 42).
   */
  const mergedInto = new Map<string, { into: string; by: number }>()
  const rename = (from: string, to: string): void => {
    for (const [id, after] of anchors) if (after === from) anchors.set(id, to)
    for (const [id, image] of supplied) {
      if (image.afterBlockId === from) supplied.set(id, { ...image, afterBlockId: to })
    }
  }

  for (const edit of edits) {
    // A memo is a message, not a correction: it changes nothing about the
    // book and must not be able to. A highlight is the editor's reading,
    // which is the same. Skipped here rather than filtered by any caller, so
    // there is no way to assemble a document with either in it — the one
    // failure both channels must make impossible is appearing in a book for
    // sale, and "we filter it at export" is not impossible.
    if (!correctsTheBook(edit)) continue

    if (edit.kind === 'anchor') {
      anchors.set(edit.illustrationId, edit.afterBlockId)
      continue
    }

    if (edit.kind === 'note') {
      authored.set(edit.noteId, edit)
      continue
    }

    if (edit.kind === 'note-text') {
      noteTexts.set(edit.noteId, edit.text)
      continue
    }

    if (edit.kind === 'synopsis-text') {
      synopsisTexts.set(edit.synopsisId, edit.text)
      continue
    }

    if (edit.kind === 'image') {
      supplied.set(edit.imageId, edit)
      continue
    }

    if (edit.kind === 'section') {
      sections.set(edit.sectionId, edit)
      continue
    }

    if (edit.kind === 'retouch') {
      retouched.set(edit.illustrationId, edit.ops)
      continue
    }

    if (edit.kind === 'place') {
      placements.set(edit.illustrationId, edit.placement)
      continue
    }

    if (edit.kind === 'bare-mark') {
      // Not routed through the per-block switch below, because a bare mark
      // survives its block being renamed by a split in a way a text edit does
      // not: it is a statement about the paper, and the paper has not changed.
      // What it cannot survive is the block ceasing to exist, which
      // `prepareFootnotes` reports rather than swallowing.
      bared.set(`${edit.blockId}\u0000${edit.marker}\u0000${edit.nth}`, {
        blockId: edit.blockId,
        marker: edit.marker,
        nth: edit.nth,
        bare: edit.bare
      })
      continue
    }

    if (edit.kind === 'insert') {
      inserted.set(edit.insertId, edit)
      continue
    }

    const index = blocks.findIndex((b) => b.id === edit.blockId)
    if (index < 0) continue
    const block = blocks[index]!

    switch (edit.kind) {
      case 'text':
        // Through `normalizeTable` because the text of a table *is* its rows:
        // correcting a cell in the flattened view has to come back as columns,
        // or the table would print what it was read as rather than what the
        // user just typed.
        // And through `normalizeMarkup` because retyped text invalidates the
        // emphasis, which is word indices into the *old* wording — keeping it
        // would italicise whichever words now sit at those positions. It also
        // means `<i>foo</i>` typed by hand in the editor does what it looks
        // like it does.
        blocks[index] = normalizeMarkup(
          normalizeTable({
            ...block,
            text: edit.text,
            ...(block.cells ? { cells: undefined } : {}),
            ...(block.emphasis ? { emphasis: undefined } : {}),
            ...(block.strong ? { strong: undefined } : {}),
            ...(block.smallCaps ? { smallCaps: undefined } : {}),
            ...(block.parts ? { parts: undefined } : {})
          })
        )
        // Where each later leaf begins, moved with the words (`@core/assemble`).
        if (block.seams) {
          const { seams: _old, ...retyped } = blocks[index]!
          const seams = seamsAfterRetyping(block.seams, block.text, retyped.text)
          blocks[index] = seams ? { ...retyped, seams } : retyped
        }
        break

      case 'retype': {
        const { level, ...rest } = block
        blocks[index] = normalizeTable({
          ...rest,
          // Under today's name: a script that reads a book file raw has not
          // been through `parseEdits` (`currentKindName`).
          kind: currentKindName(edit.blockKind),
          // A level only means anything on a heading, and carrying a stale one
          // onto a paragraph would put it in the contents.
          ...(edit.blockKind === 'heading' ? { level: edit.level ?? level ?? 1 } : {})
        })
        break
      }

      case 'drop':
        blocks.splice(index, 1)
        break

      case 'split': {
        const at = Math.max(0, Math.min(block.text.length, edit.at))
        const first = block.text.slice(0, at).trim()
        const second = block.text.slice(at).trim()
        // A split with nothing on one side of it is not a split. Silently
        // keeping the block whole beats leaving an empty paragraph in the book.
        if (first.length === 0 || second.length === 0) break
        // `emphasis` and `strong` are word indices into this block's own text,
        // so they have to be *partitioned* rather than carried. `...block`
        // copies the whole array into both halves, which leaves the second
        // half's italics on whatever words now sit at those indices — the
        // silent emphasis damage this file's own history is full of, and
        // reported by nothing, because a block with the wrong words marked
        // looks exactly like a block with the right ones marked.
        const wordsInFirst = first.split(/\s+/u).filter(Boolean).length
        // A split inside a word leaves its two ends on either side, so the
        // second half's word 0 is the *same* word as the first half's last.
        // Counting the second half from `wordsInFirst` regardless put every run
        // after a mid-word split one word early; a run on the word itself goes
        // to both ends of it, as its letters do.
        const midWord =
          at > 0 && /\S/u.test(block.text[at - 1] ?? '') && /\S/u.test(block.text[at] ?? '')
        const secondFrom = midWord ? wordsInFirst - 1 : wordsInFirst
        const runsFor = (runs: readonly number[] | undefined, half: 1 | 2) => {
          if (!runs || runs.length === 0) return undefined
          const kept =
            half === 1
              ? runs.filter((w) => w < wordsInFirst)
              : runs.filter((w) => w >= secondFrom).map((w) => w - secondFrom)
          return kept.length > 0 ? kept : undefined
        }
        // Parts keep to their characters, cut with the text: a part on the
        // word the split runs through is shared between its two ends, and an
        // end it now covers entirely becomes that word, whole.
        const before = block.text.slice(0, at)
        const after = block.text.slice(at)
        const partsFor = (half: 1 | 2, text: string): InlinePart[] =>
          half === 1
            ? moveParts(
                block.text,
                block.parts,
                text,
                (o) => o - (before.length - before.trimStart().length)
              )
            : moveParts(
                block.text,
                block.parts,
                text,
                (o) => o - at - (after.length - after.trimStart().length)
              )
        const halfOf = (half: 1 | 2, text: string) => {
          const emphasis = runsFor(block.emphasis, half)
          const strong = runsFor(block.strong, half)
          const smallCaps = runsFor(block.smallCaps, half)
          if (!block.parts?.length) {
            return {
              ...block,
              text,
              emphasis,
              strong,
              smallCaps,
              ...(block.cells ? { cells: undefined } : {})
            }
          }
          const settled = settleParts(text, {
            ...(emphasis ? { emphasis } : {}),
            ...(strong ? { strong } : {}),
            ...(smallCaps ? { smallCaps } : {}),
            parts: partsFor(half, text)
          })
          return {
            ...block,
            text,
            emphasis: orNothing(settled.emphasis),
            strong: orNothing(settled.strong),
            smallCaps: orNothing(settled.smallCaps),
            parts: orNothing(settled.parts),
            ...(block.cells ? { cells: undefined } : {})
          }
        }
        // Each half covers the leaves its own words came from, and carries the
        // seams that fall in it — where the block was joined across leaves.
        const leaves = seamsAfterSplit(block, wordsInFirst, secondFrom)
        const cut = (half: 1 | 2, made: BookBlock): BookBlock => {
          if (!leaves) return made
          const { seams: _seams, ...rest } = made
          return { ...rest, ...leaves[half - 1] }
        }
        blocks.splice(index, 1, {
          ...cut(1, normalizeTable(halfOf(1, first))),
          id: splitId(block.id, 1),
          // The first half no longer runs on: the second half is what follows
          // it, and it is right here.
          continuesNext: false
        })
        blocks.splice(index + 1, 0, {
          ...cut(2, normalizeTable(halfOf(2, second))),
          id: splitId(block.id, 2),
          continuesPrevious: false
        })
        // Anything pinned *after* this block belongs after the whole of it,
        // which is now its second half. Without this, splitting a paragraph
        // would quietly unpin every picture that followed it.
        rename(block.id, splitId(block.id, 2))
        break
      }

      case 'merge': {
        const next = blocks[index + 1]
        if (!next) break
        // A table's rows are separated by newlines, so two tables run together
        // join row-wise; prose joins with a space, as prose does.
        const joiner = block.kind === 'table' || next.kind === 'table' ? '\n' : ' '
        // The second block's runs are word indices into *its* text; joined
        // on, they sit after every word of the first. Dropping them — which
        // `...block` does on its own — is the split fault run backwards, and
        // just as silent.
        const shift = block.text.trim().split(/\s+/u).filter(Boolean).length
        const joined = (a: readonly number[] | undefined, b: readonly number[] | undefined) => {
          const out = [...(a ?? []), ...(b ?? []).map((w) => w + shift)]
          return out.length > 0 ? out : undefined
        }
        const head = `${block.text.trim()}${joiner}`
        const whole = `${head}${next.text.trim()}`
        const text = whole.trim()
        // Parts keep to their characters: the first block's move back by any
        // space it opened with, the second's along by everything before it.
        const merged =
          block.parts?.length || next.parts?.length
            ? settleParts(text, {
                emphasis: joined(block.emphasis, next.emphasis) ?? [],
                strong: joined(block.strong, next.strong) ?? [],
                smallCaps: joined(block.smallCaps, next.smallCaps) ?? [],
                parts: [
                  ...moveParts(
                    block.text,
                    block.parts,
                    text,
                    (o) => o - (block.text.length - block.text.trimStart().length)
                  ),
                  ...moveParts(
                    next.text,
                    next.parts,
                    text,
                    (o) =>
                      o -
                      (next.text.length - next.text.trimStart().length) +
                      head.length -
                      (whole.length - whole.trimStart().length)
                  )
                ]
              })
            : null
        const seams = seamsAfterMerge(block, next, shift)
        blocks.splice(index, 2, {
          ...normalizeTable({
            ...block,
            text,
            ...(merged
              ? {
                  emphasis: orNothing(merged.emphasis),
                  strong: orNothing(merged.strong),
                  smallCaps: orNothing(merged.smallCaps),
                  parts: orNothing(merged.parts)
                }
              : {
                  emphasis: joined(block.emphasis, next.emphasis),
                  strong: joined(block.strong, next.strong),
                  smallCaps: joined(block.smallCaps, next.smallCaps)
                }),
            ...(block.cells ? { cells: undefined } : {})
          }),
          sourcePages: [...new Set([...block.sourcePages, ...next.sourcePages])].sort(
            (a, b) => a - b
          ),
          // The second block's leaves begin where it now stands in the first.
          ...(seams ? { seams } : {}),
          ...(next.continuesNext === undefined ? {} : { continuesNext: next.continuesNext })
        })
        // The block that was absorbed no longer exists, but "after it" is still
        // a place — it is after the block that absorbed it.
        rename(next.id, block.id)
        mergedInto.set(next.id, {
          into: block.id,
          by: head.length - (next.text.length - next.text.trimStart().length)
        })
        break
      }
    }
  }

  // Blocks left empty by a correction are dropped: someone clearing the text of
  // a stray running head means "this is not part of the book", and an empty
  // paragraph still takes a line and an indent on the page.
  blocks = blocks.filter((b) => b.text.trim().length > 0)

  // The editor's own blocks go in after that filter, not before it: they are
  // written rather than corrected, so an empty one is a mistake to keep visible
  // rather than a deletion to honour. An insert whose anchor is gone is left
  // out, the way an authored note on a vanished block is — the editor still has
  // the words and can re-place them, which is not true of anything read off a
  // leaf.
  for (const edit of inserted.values()) {
    if (edit.text.trim().length === 0) continue
    // A table keeps its line breaks: they are its rows. Anything else is
    // prose, where a line break typed into the editor's words means nothing.
    const isTable = edit.blockKind === 'table'
    const block = normalizeMarkup(
      normalizeTable({
        id: `ins/${edit.insertId}`,
        kind: currentKindName(edit.blockKind),
        text: isTable ? edit.text.trim() : edit.text.replace(/\s+/gu, ' ').trim(),
        // Written, not read: there is no leaf behind it to point at.
        sourcePages: [],
        ...(edit.blockKind === 'heading' ? { level: edit.level ?? 1 } : {}),
        ...(edit.blockKind === 'heading' && edit.label?.trim() ? { label: edit.label.trim() } : {}),
        ...(isTable && edit.headerRow ? { headerRow: true } : {})
      })
    )
    if (edit.afterBlockId === null) {
      blocks.unshift(block)
      continue
    }
    const at = blocks.findIndex((b) => b.id === edit.afterBlockId)
    if (at < 0) continue
    blocks.splice(at + 1, 0, block)
  }

  const byId = new Set(blocks.map((b) => b.id))

  // Authored notes join the book's own. A note whose block is gone — dropped,
  // or merged away, or on a page the user later removed — is left out rather
  // than kept as an orphan: unlike a scanned note, nothing was lost by dropping
  // it, because the editor still has what they wrote and can put it back.
  const blockById = new Map(blocks.map((b) => [b.id, b]))
  // The book's own notes, with any corrections in. Through `normalizeMarkup`
  // for the same reason a block's text edit is: the tags typed are the
  // emphasis meant, and retyping invalidates the word indices of the old
  // wording. A note emptied is removed — the rule blocks already follow.
  const footnotes = doc.footnotes
    .map((note) => {
      const corrected = noteTexts.get(note.id)
      if (corrected === undefined) return note
      const marked = normalizeMarkup<TranscribedBlock>({
        kind: 'paragraph',
        text: corrected.replace(/\s+/gu, ' ').trim()
      })
      const {
        emphasis: _emphasis,
        strong: _strong,
        smallCaps: _smallCaps,
        parts: _parts,
        ...rest
      } = note
      return {
        ...rest,
        text: marked.text,
        ...(marked.emphasis?.length ? { emphasis: marked.emphasis } : {}),
        ...(marked.strong?.length ? { strong: marked.strong } : {}),
        ...(marked.smallCaps?.length ? { smallCaps: marked.smallCaps } : {}),
        ...(marked.parts?.length ? { parts: marked.parts } : {})
      }
    })
    .filter((note) => note.text.trim().length > 0)
  for (const written of authored.values()) {
    let note = written
    for (let hop = mergedInto.get(note.blockId); hop && !blockById.has(note.blockId);) {
      note = { ...note, blockId: hop.into, at: note.at + hop.by }
      hop = mergedInto.get(note.blockId)
    }
    const block = blockById.get(note.blockId)
    if (!block || note.text.trim().length === 0) continue
    // `<i>` read the same way it is read in a correction and in a written
    // section, so a note can italicise the book it names.
    const marked = normalizeMarkup<TranscribedBlock>({
      kind: 'paragraph',
      text: note.text.trim()
    })
    footnotes.push({
      id: note.noteId,
      // No printed marker: this note was never on the page. `anchor` is what
      // locates it, and an empty marker is what keeps the regex search off it.
      originalMarker: '',
      text: marked.text,
      ...(marked.emphasis?.length ? { emphasis: marked.emphasis } : {}),
      ...(marked.strong?.length ? { strong: marked.strong } : {}),
      ...(marked.smallCaps?.length ? { smallCaps: marked.smallCaps } : {}),
      ...(marked.parts?.length ? { parts: marked.parts } : {}),
      pageIndex: block.sourcePages[0] ?? 0,
      orphaned: false,
      anchor: { blockId: note.blockId, at: note.at }
    })
  }
  // Built before the supplied pictures are filtered, because a picture may be
  // pinned to a paragraph of a written section — an introduction that discusses
  // a cover and then shows it — and those blocks exist nowhere else.
  const builtSections = [...sections.values()]
    // A section with no prose is not a section. Its title alone would print as
    // a division of the book with nothing in it.
    .map((section) => ({
      id: section.sectionId,
      placement: section.placement,
      title: printedSectionTitle(section.title),
      ...(section.label?.trim() ? { label: section.label.trim() } : {}),
      blocks: paragraphsOf(section.text, section.sectionId)
    }))
    .filter((section) => section.blocks.length > 0)
  const sectionBlockIds = new Set(builtSections.flatMap((s) => s.blocks.map((b) => b.id)))

  const suppliedIllustrations = [...supplied.values()]
    .filter(
      (image) =>
        image.afterBlockId === null ||
        byId.has(image.afterBlockId) ||
        sectionBlockIds.has(image.afterBlockId)
    )
    .map((image) => ({
      id: image.imageId,
      // A supplied picture has no source leaf. The field is kept at -1 rather
      // than made nullable so nothing downstream has to special-case it; the
      // `origin` below is what actually says not to trust it.
      pageIndex: -1,
      sourceWidth: image.sourceWidth,
      sourceHeight: image.sourceHeight,
      caption: image.caption?.trim() ? image.caption.trim() : null,
      ...(image.alt?.trim() ? { alt: image.alt.trim() } : {}),
      anchorAfterBlockId: image.afterBlockId,
      origin: 'supplied' as const,
      ...(image.placement ? { placement: image.placement } : {})
    }))
    .map((illustration) => withRetouching(illustration, retouched.get(illustration.id)))

  const illustrations = doc.illustrations
    .map((illustration) => {
      if (!anchors.has(illustration.id)) return illustration
      const after = anchors.get(illustration.id) ?? null
      // An anchor pointing at a block that is gone is dropped rather than
      // honoured, which returns the picture to the engine's own placement.
      if (after !== null && !byId.has(after)) return illustration
      return { ...illustration, anchorAfterBlockId: after }
    })
    .map((illustration) => withRetouching(illustration, retouched.get(illustration.id)))
    .map((illustration) => withPlacement(illustration, placements))

  // **A note read as a paragraph goes back under the page.** A reading that
  // set a footnote in the body leaves its mark claiming whatever note comes
  // next — on The Key to Theosophy the two notes on page 2 were read that way,
  // and every note after them printed one reference early. Assembly has
  // already pulled the book's notes out of the flow, so a block retyped to
  // `footnote` is lifted out here, by the same two rules assembly applies: a
  // block that prints its own mark starts a note, one that does not continues
  // the note above it. It is filed in reading order, after the notes of its
  // own page and every page before, and named after its block rather than
  // numbered, so every `fnN` a `note-text` edit is keyed to keeps its note.
  // A block the editor inserted has no leaf of its own; it is on the page of
  // the block it was put after, which is where its note was printed.
  const notes: Footnote[] = [...footnotes]
  let lastPage = 0
  const pageOf = new Map<string, number>()
  for (const block of blocks) {
    lastPage = block.sourcePages[0] ?? lastPage
    pageOf.set(block.id, lastPage)
  }
  for (const block of blocks.filter((b) => b.kind === 'footnote')) {
    const page = pageOf.get(block.id) ?? 0
    let at = notes.length
    while (at > 0 && notes[at - 1]!.pageIndex > page) at--
    const above = notes[at - 1]
    if (above && isFootnoteRunover(block)) {
      // A copy: the note above may be the assembled document's own object.
      const joined: Footnote = { ...above }
      continueFootnote(joined, block)
      notes[at - 1] = joined
      continue
    }
    notes.splice(at, 0, startFootnote(block, `fn-${block.id}`, page))
  }
  const body = blocks.filter((b) => b.kind !== 'footnote')

  const stillBare: BareMark[] = [...bared.values()]
    .filter((m) => m.bare)
    .map(({ bare: _bare, ...m }) => m)

  const contents = withSynopsisTexts(
    chaptersOf(body, doc.chapters),
    doc.synopsesUnmatched,
    synopsisTexts,
    doc.skipped
  )

  return {
    ...doc,
    blocks: body,
    sections: builtSections,
    footnotes: notes,
    illustrations: [...illustrations, ...suppliedIllustrations],
    // Chapters are derived from the blocks, so retyping a paragraph into a
    // heading has to be able to add one — and dropping a heading has to be able
    // to remove one. Recomputed rather than patched, for the same reason the
    // engine re-runs instead of mutating. The contents' synopses ride on them,
    // with any correction to one applied (`./synopsis-text`).
    chapters: contents.chapters,
    synopsesUnmatched: contents.unmatched,
    // Only the marks still declared bare. A `bare: false` is the editor taking
    // the declaration back, and what it has to produce is a document with no
    // trace of it — not one carrying a flag the engine has to remember to read
    // the right way round.
    //
    // Absent rather than empty when there are none, so that a book with no
    // bare marks is the *same document* whether or not it went through here.
    // An empty array would make `applyEdits(doc, [aMemo])` differ from
    // `applyEdits(doc, [])`, which is the property the memo tests assert and
    // the one that says a message about a book changes nothing about it.
    ...(stillBare.length > 0 ? { bareMarks: stillBare } : {})
  }
}

/**
 * A picture with its op stack, and with the size that stack leaves it at.
 *
 * The size is the point. Everything else about retouching happens to pixels the
 * core never sees, but a crop changes how many pixels are spread over the same
 * printed inches — and that is the number the KDP check reports.
 */
/**
 * A scanned picture placed by a person, or left to the engine's rule.
 *
 * A `place` edit naming `null` takes any placement *off* — a picture cut from
 * the scan has none to begin with, so that case only matters once one has been
 * given and then withdrawn, which is exactly the case that has to work.
 */
function withPlacement(
  illustration: Illustration,
  placements: ReadonlyMap<string, IllustrationPlacement | null>
): Illustration {
  if (!placements.has(illustration.id)) return illustration
  const placement = placements.get(illustration.id) ?? null
  if (placement === null) {
    const { placement: _dropped, ...rest } = illustration
    return rest
  }
  return { ...illustration, placement }
}

function withRetouching(illustration: Illustration, ops: ImageEditOp[] | undefined): Illustration {
  if (!ops || ops.length === 0) return illustration
  const size = sizeAfterOps(illustration.sourceWidth, illustration.sourceHeight, ops)
  // An op stack that leaves nothing is not applied: a crop dragged to zero
  // would otherwise remove the picture without saying so.
  if (size.width <= 0 || size.height <= 0) return illustration
  return { ...illustration, edits: ops, sourceWidth: size.width, sourceHeight: size.height }
}

/**
 * Prose split into paragraphs on blank lines.
 *
 * The convention prose already uses, so nobody has to learn a markup language
 * to write an introduction — and a single run of text with no paragraph breaks
 * is a wall, which is what a plain textarea would otherwise produce.
 *
 * `<i>` is read the same way it is read in a correction, so the editor's own
 * prose can italicise a word. It could not before: an introduction naming three
 * books and a glossary naming forty had no way to set a single title, and a tag
 * typed in hope printed as the tag. The notation is already the one the proof
 * step edits emphasis in, so this is the same convention reaching the one kind
 * of block that had been left out of it.
 */
function paragraphsOf(text: string, sectionId: string): BookBlock[] {
  return text
    .split(/\n\s*\n/u)
    .map((part) => part.replace(/\s+/gu, ' ').trim())
    .filter((part) => part.length > 0)
    .map((part, i) =>
      normalizeMarkup({
        id: `${sectionId}/b${i}`,
        kind: 'paragraph' as const,
        text: part,
        // Written, not read: there is no leaf behind it to point at.
        sourcePages: []
      })
    )
}

/**
 * Chapter entries, derived from whatever the blocks now are.
 *
 * The rule itself lives in `@core/assemble`, because it is the same rule the
 * scan is assembled with and a second copy of it had already drifted from the
 * first. What is added here is the part that only makes sense after an edit:
 * carrying the recovered synopses across. Those come off the original contents
 * page, are matched to the body once, and are not re-derivable from a corrected
 * block — so re-deriving the list without them threw away the whole point of
 * reading that page, silently, on every correction.
 */
function chaptersOf(
  blocks: readonly BookBlock[],
  before: BookDocument['chapters']
): BookDocument['chapters'] {
  // The name a contents page gave a chapter the body only numbers comes from
  // the same page and is carried the same way.
  const recovered = new Map(
    before
      .filter((c) => c.synopsis !== undefined || c.contentsTitle !== undefined)
      .map((c) => [c.id, c])
  )
  return deriveChapters(blocks).map((chapter) => {
    const from = recovered.get(chapter.id)
    if (!from) return chapter
    return {
      ...chapter,
      ...(from.synopsis !== undefined ? { synopsis: from.synopsis } : {}),
      ...(from.synopsisSource !== undefined ? { synopsisSource: from.synopsisSource } : {}),
      ...(from.contentsTitle !== undefined ? { contentsTitle: from.contentsTitle } : {})
    }
  })
}

/**
 * The block an edit is attached to, or null when it is attached to none.
 *
 * Exists so callers do not each grow their own `kind === 'a' || kind === 'b'`
 * disjunction — which is how adding a kind silently breaks a filter somewhere
 * else that was written before it existed.
 */
export function blockOf(edit: BookEdit): string | null {
  if (
    edit.kind === 'anchor' ||
    edit.kind === 'image' ||
    edit.kind === 'section' ||
    edit.kind === 'insert' ||
    edit.kind === 'note-text' ||
    edit.kind === 'synopsis-text' ||
    edit.kind === 'retouch' ||
    edit.kind === 'place'
  ) {
    return null
  }
  return edit.blockId
}

/**
 * Whether an edit changes the book, as against being a *message about* it.
 *
 * Two kinds are messages: a `memo`, addressed to the assistant, and a
 * `highlight`, the editor's own reading. Neither prints, neither corrects
 * anything, and every place that asks "has this block been edited?" or "revert
 * this block" has to exclude both — `applyEdits`, `countEdited`, the proof
 * sheet's Undo, and its edited badge.
 *
 * Named once rather than written out at each of them, because the version
 * where it was written out at each of them had already gone wrong twice by the
 * time this was extracted: the proof sheet's Undo filtered on `blockOf`, so
 * reverting a corrected paragraph deleted every highlight in it without saying
 * so, and its badge reported a merely-highlighted block as edited. A rule kept
 * in four places is a rule that is applied in three, which is the shape of
 * every apparatus fault recorded in CLAUDE.md.
 */
export function correctsTheBook(edit: BookEdit): boolean {
  return edit.kind !== 'memo' && edit.kind !== 'highlight'
}

/** How many blocks an edit list actually changes, for telling the user. */
export function countEdited(edits: readonly BookEdit[]): number {
  const touched = new Set<string>()
  for (const edit of edits) {
    // A message about the book is not a change to it: counting one would
    // report a book as corrected that has only been commented on, and an
    // evening of reading would report three hundred blocks as edited.
    if (!correctsTheBook(edit)) continue
    if (edit.kind === 'anchor') touched.add(edit.illustrationId)
    else if (edit.kind === 'note-text') touched.add(edit.noteId)
    else if (edit.kind === 'synopsis-text') touched.add(edit.synopsisId)
    else if (edit.kind === 'note') touched.add(edit.noteId)
    else if (edit.kind === 'image') touched.add(edit.imageId)
    else if (edit.kind === 'section') touched.add(edit.sectionId)
    else if (edit.kind === 'insert') touched.add(edit.insertId)
    else if (edit.kind === 'retouch') touched.add(edit.illustrationId)
    else if (edit.kind === 'place') touched.add(edit.illustrationId)
    else touched.add(edit.blockId)
  }
  return touched.size
}

/**
 * Fold corrections typed at the uncertainty gate into an edit list.
 *
 * The gate hands back `blockId → corrected text` for whatever the user retyped.
 * They become ordinary `text` edits, because a correction is a correction
 * wherever it was made — saved with the run, undoable at the proof step, and
 * indistinguishable from one typed there.
 *
 * `pristine` is what each block said before, and a "correction" equal to it is
 * dropped rather than recorded: passing through the gate twice, or clicking into
 * a box and out again, must not litter the list with edits that change nothing
 * and inflate the count of corrected blocks the user is shown.
 */
export function withCorrections(
  edits: readonly BookEdit[],
  corrections: Readonly<Record<string, string>>,
  pristine: ReadonlyMap<string, string>
): BookEdit[] {
  let out = [...edits]
  for (const [blockId, text] of Object.entries(corrections)) {
    if (typeof text !== 'string') continue
    if (text === pristine.get(blockId)) continue
    out = withEdit(out, { kind: 'text', blockId, text })
  }
  return out
}

/**
 * Replace any edit that names the same target and does the same job.
 *
 * Typing in a box produces an edit per keystroke; keeping all of them would
 * grow the saved list without bound and make "how many blocks did I change?"
 * meaningless. Splits and merges are *not* collapsed — two splits of one
 * paragraph are two different corrections.
 */
/**
 * Whether two edits are about the same thing — the pair `withEdit` collapses on.
 *
 * Kind *and* target, because a `text` and a `split` on one block are both about
 * that block and are not the same change. Named here so the outbox asks the
 * same question when it merges a queued edit against a shelf that has moved
 * under it; a second copy of this rule is how two devices would come to
 * disagree about whether they had made the same edit.
 */
export function sameTarget(a: BookEdit, b: BookEdit): boolean {
  return a.kind === b.kind && editTarget(a) === editTarget(b)
}

export function withEdit(edits: readonly BookEdit[], edit: BookEdit): BookEdit[] {
  const collapsible =
    edit.kind === 'text' ||
    edit.kind === 'retype' ||
    edit.kind === 'anchor' ||
    edit.kind === 'note' ||
    edit.kind === 'image' ||
    edit.kind === 'section' ||
    edit.kind === 'insert' ||
    edit.kind === 'memo' ||
    edit.kind === 'highlight' ||
    edit.kind === 'note-text' ||
    edit.kind === 'synopsis-text' ||
    edit.kind === 'retouch' ||
    edit.kind === 'place' ||
    edit.kind === 'bare-mark'
  if (!collapsible) return [...edits, edit]

  // A division the editor wrote keeps its place. The sections print in the
  // order their edits stand in this list, so moving an amended one to the end
  // put an introduction after the edition note that had followed it.
  if (edit.kind === 'section') {
    const at = edits.findIndex((e) => sameTarget(e, edit))
    if (at !== -1) {
      return edits.flatMap((e, i) => (i === at ? [edit] : sameTarget(e, edit) ? [] : [e]))
    }
  }

  const target = editTarget(edit)
  const kept = edits.filter((e) => e.kind !== edit.kind || editTarget(e) !== target)
  return [...kept, edit]
}

/**
 * What an edit is *about* — the thing two edits must share to collapse.
 *
 * A note is keyed by the note, not by the block it hangs off: two annotations
 * on one paragraph are two annotations, and keying them by the block would make
 * writing the second one erase the first.
 */
export function editTarget(edit: BookEdit): string {
  if (edit.kind === 'anchor') return edit.illustrationId
  if (edit.kind === 'note') return edit.noteId
  if (edit.kind === 'note-text') return edit.noteId
  if (edit.kind === 'synopsis-text') return edit.synopsisId
  if (edit.kind === 'image') return edit.imageId
  if (edit.kind === 'section') return edit.sectionId
  if (edit.kind === 'insert') return edit.insertId
  if (edit.kind === 'memo') return edit.memoId
  // By the highlight, never by the block: an evening's reading puts a dozen in
  // one paragraph, and keying them by the block would make each one erase the
  // last. The same reason a note is keyed by the note.
  if (edit.kind === 'highlight') return edit.highlightId
  if (edit.kind === 'retouch') return edit.illustrationId
  if (edit.kind === 'place') return edit.illustrationId
  // By block *and* mark: a leaf can print two surplus marks, and keying on
  // the block alone would make declaring the second undo the first.
  if (edit.kind === 'bare-mark') return `${edit.blockId}\u0000${edit.marker}\u0000${edit.nth}`
  return edit.blockId
}

/** Characters a reference mark is made of, run together into one mark. */
const MARK_RUN = /[*†‡§‖¶⁂]+/gu

/** How many times `marker` is printed in `text`, counted as the claiming walk counts. */
function markCount(text: string, marker: string): number {
  if (/^[*†‡§‖¶⁂]+$/u.test(marker)) {
    // A run is one mark: `**` is not two `*`, and must not count as them.
    return [...text.matchAll(MARK_RUN)].filter((m) => m[0] === marker).length
  }
  const pattern = footnoteMarkerPattern(marker)
  return pattern ? [...text.matchAll(new RegExp(pattern.source, 'gu'))].length : 0
}

/**
 * The markers of a block's bare-mark declarations whose count a change would
 * move.
 *
 * A declaration names a mark by occurrence ("the second `*` in this block"),
 * so a correction that adds or removes one of that marker moves the
 * declaration onto another. Taking OCR junk asterisks out of _The Secret
 * Doctrine_ did exactly that, leaving notes unclaimed and one under the wrong
 * reference, with `orphaned` at 0 because something claimed each of them.
 * `drive.mjs correct` refuses such a change until the declarations have been
 * looked at again.
 */
export function bareMarksMoved(
  edits: readonly BookEdit[],
  blockId: string,
  before: string,
  after: string
): string[] {
  const markers = new Set(
    edits.flatMap((e) => (e.kind === 'bare-mark' && e.blockId === blockId ? [e.marker] : []))
  )
  return [...markers].filter((m) => markCount(before, m) !== markCount(after, m))
}
