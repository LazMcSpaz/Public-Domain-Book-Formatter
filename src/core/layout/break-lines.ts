/**
 * Breaking a paragraph into lines, TeX's way.
 *
 * Knuth–Plass does not ask "does the next word fit?" — it considers the whole
 * paragraph at once and picks the set of breaks with the lowest total badness,
 * which is why TeX output looks the way it does and greedy wrapping doesn't.
 * `tex-linebreak` is a faithful implementation of it, so this module's job is
 * not the algorithm but the *model*: turning prose into the stream of boxes,
 * glue and penalties the algorithm consumes, and turning its chosen breakpoints
 * back into positioned words.
 *
 *   box     — something that occupies width and cannot be broken (a word, or a
 *             fragment of a hyphenated word)
 *   glue     — a space with a preferred width plus room to stretch and shrink
 *   penalty  — a legal break with a cost, and the width of anything that has to
 *              be drawn if the break is taken (the hyphen)
 *
 * Building it this way from the start is deliberate: retrofitting the shape
 * later means rewriting the module, and hyphenation and drop caps both fall out
 * of it almost for free (a hyphen is a flagged penalty; a drop cap is just
 * per-line widths).
 *
 * Pure: no DOM, no I/O. `tex-linebreak` and the hyphenation patterns are plain
 * computation over plain data.
 */
import {
  adjustmentRatios,
  breakLines,
  createHyphenator,
  forcedBreak,
  lineContentStart,
  MAX_COST,
  type Box,
  type Glue,
  type InputItem,
  type Penalty
} from 'tex-linebreak'
import patterns from 'hyphenation.en-us'
import { GLYPH_FALLBACK_FAMILY, HOUSE_FONT_FAMILY, type TextMeasurer } from './measure'
import { isBarredCluster, isHouseFirst } from './house-font'
import { RUNT_TOLERANCE, endsOnRunt, withoutRunts, type RuntRule } from './runts'
import type { FontRef } from './types'

/** How a paragraph's lines are set within the measure. */
export type Alignment = 'justify' | 'left' | 'center'

/** One word (or hyphen fragment) placed on a line. */
export interface PlacedWord {
  text: string
  /** Offset from the left edge of the *measure*, not of the page. */
  xPt: number
  /** Set only for an attachment: its own size, not the paragraph's. */
  sizePt?: number
  /** Set only for an attachment: baseline offset, positive = raised. */
  risePt?: number
  /**
   * Index of the source word this came from, counting whitespace-separated
   * words in the paragraph's text. Attachments carry the index of their host.
   * This is how a footnote's reference mark is traced to the line it landed
   * on — string-matching the rendered line would be guesswork, and a marker
   * that is a bare digit is exactly the case guesswork gets wrong.
   */
  sourceIndex: number
  /**
   * Set only on a stretch of a word set in more than one face — the `un` of
   * `<i>un</i>spiritual` — and then on every stretch of that word: the face
   * these characters are measured and drawn in. A word in one face leaves it
   * unset and takes its face from the spans by `sourceIndex`, as it always
   * has. Consecutive stretches with the same `sourceIndex` and a `font` abut:
   * there is no space between them, only a change of face.
   */
  font?: FontRef
  /** With `font`: the stretch's size relative to the paragraph's, where not 1. */
  scale?: number
}

/**
 * A short span glued to the end of a word and set differently from it — a
 * footnote's reference mark, and nothing else so far.
 *
 * It has to be modelled here rather than concatenated into the word, for two
 * reasons that pull in the same direction. It is drawn at its own size and
 * raised off the baseline, so it cannot share a run with its host; and it
 * occupies width, so a line breaker that did not know about it would set lines
 * fractionally too long.
 *
 * Synthesising the mark this way — rather than using the Unicode superscript
 * digits — is not fussiness. IM FELL English, the face this app recommends for
 * 17th-century books, carries ¹²³ and none of ⁰⁴⁵⁶⁷⁸⁹, so any note past the
 * third would have drawn as a missing glyph in the most likely configuration.
 */
export interface Attachment {
  /** Index of the whitespace-separated word this rides on the end of. */
  wordIndex: number
  text: string
  sizePt: number
  /** Baseline offset, positive = raised. */
  risePt: number
}

export interface BrokenLine {
  words: PlacedWord[]
  /** Zero-based index of this line within its paragraph. */
  index: number
  /** True when the breaker split a word here and drew a hyphen. */
  hyphenated: boolean
  /** The measure this line was set to — varies when `lineWidths` is an array. */
  widthPt: number
  /**
   * True when the line's content will not fit its measure even with every
   * space squeezed as far as it may go. This is TeX's "overfull hbox", and it
   * is the one line-quality complaint worth reporting: it means something —
   * usually an unbreakable word — physically sticks past the margin.
   */
  overfull: boolean
}

export interface BreakParagraphOptions {
  font: FontRef
  sizePt: number
  measurer: TextMeasurer
  /**
   * The measure, in points. An array sets per-line widths, which is how a drop
   * cap works: the first N lines are narrow, the rest full width.
   * The last entry applies to every line beyond it.
   */
  lineWidths: number | number[]
  alignment: Alignment
  /** Indent applied to the first line only, in points. */
  firstLineIndentPt?: number
  /** Splits a word into hyphenatable pieces. Omit to disable hyphenation. */
  hyphenate?: (word: string) => string[]
  /** Spans set differently from the paragraph, glued to the end of a word. */
  attachments?: readonly Attachment[]
  /**
   * Runs set in a face other than the paragraph's own, by word index.
   *
   * The breaker has to know, rather than the renderer alone: italic and bold
   * advances differ from roman, and a paragraph measured entirely in roman then
   * drawn partly in italic breaks its lines in the wrong places.
   *
   * A list rather than one pair because a book needs two of these at once — the
   * emphasis a page printed, and the strong runs the editor wrote into a
   * glossary headword. First match wins, so the order is the caller's priority.
   */
  spans?: readonly TextSpan[]
  /**
   * Keep the paragraph from ending on a scrap (`./runts`), where that can be
   * done within `RUNT_TOLERANCE`; otherwise it is set as before.
   */
  runts?: RuntRule
}

/** Word indices to set in `font` instead of the paragraph's own face. */
export interface TextSpan {
  words: ReadonlySet<number>
  font: FontRef
  /**
   * Size relative to the paragraph's, where the face set here is not the
   * paragraph's own: small capitals borrowed from another face are scaled to
   * stand as tall as the text's lower case. Absent is 1.
   */
  scale?: number
  /**
   * Stretches of words set in `font`, by word index: offset pairs within the
   * word's whitespace-separated token, half-open — `<i>un</i>spiritual` is
   * `[[0, 2]]` on that word. A word here is set a stretch at a time, each
   * stretch in the face of the first span that claims its characters, either
   * by `words` or by a stretch here.
   */
  parts?: ReadonlyMap<number, ReadonlyArray<readonly [number, number]>>
}

/** One stretch of a word set in a face of its own. */
export interface FaceRun {
  /** Offsets within the word, half-open. */
  from: number
  to: number
  font: FontRef
  /** Relative to the paragraph's size; 1 where the face is the text's own size. */
  scale: number
}

/** The script a cluster is written in, for the scripts these books quote. */
function scriptOf(cluster: string): string | null {
  if (/\p{Script=Greek}/u.test(cluster)) return 'Greek'
  if (/\p{Script=Hebrew}/u.test(cluster)) return 'Hebrew'
  if (/\p{Script=Coptic}/u.test(cluster)) return 'Coptic'
  return null
}

const RIGHT_TO_LEFT = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}]/u

/**
 * A word written right to left, put in the order its letters are drawn.
 *
 * The engine sets every word left to right, and a transcription stores Hebrew
 * as it is read, first letter first: so the Glossary's table of the Ineffable
 * Name printed `יהוה` with its yod at the far left, where the 1892 page sets it
 * at the right. A word whose letters are all of a right-to-left script is
 * drawn with its letters reversed, the pointing round it left where it stands;
 * a word mixing scripts is left alone. Words, not phrases: a Hebrew phrase of
 * several words would also want its word order turned, and none of these
 * books prints one.
 */
export function visualOrder(word: string): string {
  const parts = /^(\P{L}*)(.*?)(\P{L}*)$/su.exec(word)
  const core = parts?.[2] ?? ''
  if (!core || !RIGHT_TO_LEFT.test(core)) return word
  for (const ch of core) if (/\p{L}/u.test(ch) && !RIGHT_TO_LEFT.test(ch)) return word
  const clusters = core.match(/\P{M}\p{M}*|\p{M}+/gu) ?? []
  return `${parts![1]}${clusters.reverse().join('')}${parts![3]}`
}

/**
 * A word cut into the stretches each face sets, or null when every character
 * is set in the word's own face — every word marked whole or not at all, with
 * every letter drawable, takes the path every word took before parts existed.
 *
 * Each character goes to the first span that claims it, by `words` or by a
 * part — the same first-match-wins `fontForWord` applies to a whole word — and
 * to the paragraph's own face where none does. Adjacent characters in one face
 * are one stretch.
 *
 * A character that face cannot draw (`hasGlyph`) is set in
 * `GLYPH_FALLBACK_FAMILY`, in the same style, when that face can, and else in
 * `HOUSE_FONT_FAMILY`, upright, when that can; a letter's combining marks
 * travel with it. A character no face can draw stays where it was, and the
 * writer reports it. Two exceptions: a capital or figure with a bar over it
 * (`isBarredCluster`) goes to the house font whenever it can draw it, since
 * only there is the bar set over a capital; and a raised small letter, one
 * of the signs the house font draws from the page, or a Sanskrit letter
 * (`isHouseFirst`) that the word's face lacks goes to the house font ahead of
 * Cardo, so a raised "ts" is never set from two faces, ⊕ is drawn as the page
 * prints it, and ṇ is the house face's own n and dot. A letter typed with its
 * mark after it is one cluster, and a cluster is set whole in one face.
 */
export function faceRuns(
  word: string,
  index: number,
  spans: readonly TextSpan[] | undefined,
  fallback: FontRef,
  hasGlyph?: (font: FontRef, codePoint: number) => boolean
): FaceRun[] | null {
  const hasParts = spans?.some((span) => span.parts?.has(index)) ?? false
  const drawable = (font: FontRef, cluster: string): boolean => {
    if (!hasGlyph) return true
    for (const ch of cluster) {
      if (/\s/u.test(ch)) continue
      if (!hasGlyph(font, ch.codePointAt(0)!)) return false
    }
    return true
  }
  const HOUSE: FontRef = { family: HOUSE_FONT_FAMILY, style: 'regular' }
  // Sent to the house font ahead of Cardo: a barred capital or figure always,
  // a raised letter, a house-first sign or a Sanskrit letter only when the
  // face it would be set in lacks it.
  const barred = (cluster: string, font: FontRef): boolean =>
    hasGlyph !== undefined &&
    font.family !== HOUSE_FONT_FAMILY &&
    (isBarredCluster(cluster) || (isHouseFirst(cluster) && !drawable(font, cluster))) &&
    drawable(HOUSE, cluster)
  const clusters = word.match(/\P{M}\p{M}*|\p{M}+/gu) ?? []
  const wordFont = fontForWord(index, spans, fallback)
  if (!hasParts && drawable(wordFont, word) && !clusters.some((c) => barred(c, wordFont))) {
    return null
  }
  const claimant = (at: number): TextSpan | null => {
    for (const span of spans ?? []) {
      if (span.words.has(index)) return span
      if (span.parts?.get(index)?.some(([from, to]) => at >= from && at < to)) return span
    }
    return null
  }
  // By cluster: a letter and the combining marks after it, read by code point
  // so a stretch never ends between the halves of a surrogate pair however a
  // stored offset was written.
  const cells: { text: string; at: number; span: TextSpan | null; font: FontRef }[] = []
  const moved = new Set<string>()
  let at = 0
  for (const cluster of clusters) {
    const span = claimant(at)
    let font = span?.font ?? fallback
    if (barred(cluster, font)) {
      font = HOUSE
    } else if (!drawable(font, cluster)) {
      const instead: FontRef = { family: GLYPH_FALLBACK_FAMILY, style: font.style }
      if (drawable(instead, cluster)) {
        font = instead
        const script = scriptOf(cluster)
        if (script) moved.add(script)
      } else if (drawable(HOUSE, cluster)) {
        font = HOUSE
      }
    }
    cells.push({ text: cluster, at, span, font })
    at += cluster.length
  }
  // A letter of another script that the book's face happens to carry goes
  // with the rest of its word: Libre Caslon has a Greek mu and nothing else of
  // the alphabet, and `δαιμονια` printed one letter of six in the wrong face.
  for (const cell of cells) {
    const script = scriptOf(cell.text)
    if (!script || !moved.has(script) || cell.font.family === GLYPH_FALLBACK_FAMILY) continue
    const instead: FontRef = { family: GLYPH_FALLBACK_FAMILY, style: cell.font.style }
    if (drawable(instead, cell.text)) cell.font = instead
  }
  const runs: (FaceRun & { span: TextSpan | null })[] = []
  for (const { text, at: from, span, font } of cells) {
    const last = runs[runs.length - 1]
    if (last && last.span === span && sameFont(last.font, font)) {
      last.to = from + text.length
    } else {
      runs.push({ from, to: from + text.length, font, scale: span?.scale ?? 1, span })
    }
  }
  // One stretch is still answered as one, not as null: a part that has come
  // to cover the whole of what is left of its word — a reference mark lifted
  // off the end of `<i>Presence.</i>1` — names a face `fontForWord`, which
  // reads whole words only, would not find.
  return runs.map(({ span: _span, ...run }) => run)
}

/** A stretch of a line set in one face. */
export interface LineStretch {
  text: string
  font: FontRef
}

/**
 * A line set whole rather than broken (a running head), cut into the
 * stretches each face sets: each word through `faceRuns`, the spaces between
 * words in the line's own face. Null when the line's own face sets all of it,
 * which is every line that set nothing in another face before heads went
 * through the fallback: such a line is drawn exactly as it was.
 */
export function lineFaceRuns(
  text: string,
  font: FontRef,
  hasGlyph?: (font: FontRef, codePoint: number) => boolean
): LineStretch[] | null {
  if (!hasGlyph) return null
  const out: LineStretch[] = []
  const push = (piece: string, face: FontRef): void => {
    const last = out[out.length - 1]
    if (last && sameFont(last.font, face)) last.text += piece
    else out.push({ text: piece, font: face })
  }
  let index = 0
  for (const token of text.split(/(\s+)/u)) {
    if (token === '') continue
    if (/^\s+$/u.test(token)) {
      push(token, font)
      continue
    }
    const runs = faceRuns(token, index++, undefined, font, hasGlyph)
    if (!runs) push(token, font)
    else for (const run of runs) push(token.slice(run.from, run.to), run.font)
  }
  return out.every((stretch) => sameFont(stretch.font, font)) ? null : out
}

/** How wide a line set by `lineFaceRuns` is, each stretch in its own face. */
export function lineWidth(
  text: string,
  font: FontRef,
  sizePt: number,
  measurer: TextMeasurer
): number {
  const hasGlyph = measurer.hasGlyph
    ? (f: FontRef, cp: number) => measurer.hasGlyph!(f, cp)
    : undefined
  const stretches = lineFaceRuns(text, font, hasGlyph)
  if (!stretches) return measurer.widthOf(text, font, sizePt)
  let width = 0
  for (const stretch of stretches) width += measurer.widthOf(stretch.text, stretch.font, sizePt)
  return width
}

/** The size a word is set at: the paragraph's, scaled where a span says so. */
export function sizeForWord(
  index: number,
  spans: readonly TextSpan[] | undefined,
  sizePt: number
): number {
  if (spans) {
    for (const span of spans) if (span.words.has(index)) return sizePt * (span.scale ?? 1)
  }
  return sizePt
}

/** The face a word is set in: the first span that claims it, or the default. */
export function fontForWord(
  index: number,
  spans: readonly TextSpan[] | undefined,
  fallback: FontRef
): FontRef {
  if (spans) {
    for (const span of spans) if (span.words.has(index)) return span.font
  }
  return fallback
}

/**
 * TeX's interword glue for a justified paragraph, as fractions of a space.
 * A space may grow by half its width and shrink by a third — the elasticity
 * that lets Knuth–Plass find good breaks without visible rivers.
 */
/**
 * A piece the hyphenator ended at a mark that is already printed.
 *
 * `cross-legged` comes back as `["cross-", "legged"]` — the compound's own
 * hyphen, not a discretionary one — and the same is true of the dashes a
 * 19th-century text uses inside a word.
 */
const ENDS_HYPHENATED = /[-\u2010\u2011\u2012\u2013\u2014/.\u2026]$/u

/**
 * Where a line may end inside a token with nothing drawn: after a dash, a
 * slash, or a run of dots.
 *
 * The hyphenator only ever sees letters, so `search—L-operator`,
 * `when/where/how?...` and `know...move...,` reached the breaker as one box
 * each and set overfull wherever the measure was narrower than they were —
 * which in a three-column transcript is every column. An em dash, a slash and
 * an ellipsis are all places a line may legitimately end, and the piece before
 * them already carries the mark, so the break costs the same as a hyphenation
 * and draws nothing. Both sides have to be word-sized: `V/K` and `and/or` stay
 * whole.
 */
const BREAK_AFTER = /(?<=[\u2013\u2014/]|\.{2,}|\u2026)(?=[^\s.\u2026])/u
const SEGMENT_MIN_LETTERS = 3

function lettersIn(text: string): number {
  return (text.match(/\p{L}/gu) ?? []).length
}

/**
 * Pieces with a compound's own hyphen kept on the piece *before* it.
 *
 * The hyphenator does not always split at the far side of the mark:
 * `self-reliant,` comes back `["self", "-re", "liant,"]` and `broad-minded`
 * as `["broad", "-", "minded"]`. The piece before the break then ends in a
 * letter, so the break was given a drawn hyphen, and a line ending there set
 * "self-" over "-reliant" — the mark twice, on three of Hall's pages.
 */
function markEndsPiece(pieces: string[]): string[] {
  const out: string[] = []
  for (const piece of pieces) {
    const lead = /^[-\u2010\u2011]+/u.exec(piece)?.[0] ?? ''
    if (lead && out.length > 0) {
      out[out.length - 1] += lead
      const rest = piece.slice(lead.length)
      if (rest) out.push(rest)
    } else {
      out.push(piece)
    }
  }
  return out
}

/** A token cut at the marks a line may end on, or whole where a cut would leave a scrap. */
export function segmentsOf(word: string): string[] {
  const parts = word.split(BREAK_AFTER)
  if (parts.length <= 1) return [word]
  const out: string[] = []
  for (const part of parts) {
    const previous = out[out.length - 1]
    if (
      previous !== undefined &&
      (lettersIn(previous) < SEGMENT_MIN_LETTERS || lettersIn(part) < SEGMENT_MIN_LETTERS)
    ) {
      out[out.length - 1] = previous + part
    } else {
      out.push(part)
    }
  }
  return out
}

const GLUE_STRETCH = 0.5
const GLUE_SHRINK = 0.333

/**
 * Ragged setting keeps spaces rigid and lets the *line* end short, so the glue
 * that absorbs the slack has to sit at the end of the line rather than between
 * the words — TeX's `\rightskip`. Knuth–Plass has no per-line glue, so the
 * construction is his own from the paper: each space becomes a zero-width glue
 * carrying the stretch, a free penalty, and the space itself with the stretch
 * taken back. An unbroken space nets to nothing; a line broken at the penalty
 * keeps the first glue and its stretch, and the second is discarded at the
 * head of the next line. The same pair goes round an in-word penalty, so a
 * line ending at a hyphen or a dash has the room too.
 *
 * The first version put a large stretch on the interword glue instead, which
 * is discarded at the break — so a line holding one word had no stretch at
 * all, was infeasible at any tolerance, and the breaker fell back to setting
 * two words overfull rather than one short. Every narrow column of the
 * *Patterns* Vol. II transcripts is made of such lines: forty-three of them
 * into the gutter, after the tokens themselves had been made breakable.
 *
 * The stretch is the measure, so the emptiest line a paragraph can have
 * costs a ratio of one and no line is ever infeasible for being short.
 */

/**
 * The cost of breaking a word with a hyphen. TeX's `\hyphenpenalty` is 50 on a
 * scale where 1000 forbids the break outright; keeping the same number keeps
 * the same restraint about hyphenating at all.
 */
const HYPHEN_PENALTY = 50

/**
 * A token that opens with closing marks, and one that is nothing but opening
 * marks. Some books print their pointing spaced, as their compositors set it
 * — `“ God ”`, `Elementals ;`, `. . .` — so the mark is a word of its own and
 * the space beside it was an ordinary break: 297 lines of _The Theosophical
 * Glossary_ and 192 of _The Mahatma Letters_ began with `”`, `;` or `.`, or
 * ended on a lone `“`. The space before a closing token and after an opening
 * one binds instead. A closing token may run on into a dash and past it
 * (`”—or`, `:—sometimes`), which still binds; a dash alone does not, since a
 * line may begin with one, and an elision like `’mongst` is a word. An
 * opening mark run on after a dash (`for—“`) binds forward as a lone one does.
 */
const BINDS_PREVIOUS = /^[”’»)\]}.,;:!?…]+(?:[—–].*)?$/u
// An opening mark may also follow a dash with no space (`for—“ Sun`), which a
// lone-mark rule never saw: three lines of the Glossary ended on `—“`.
const BINDS_NEXT = /(?:^|[—–])[“‘«([{]+$/u

/** `\parfillskip`: the last line may end anywhere, so its slack is free. */
const PARAGRAPH_FILL_STRETCH = 1e6

interface TextBox extends Box {
  type: 'box'
  text: string
  /** Which whitespace-separated source word this box belongs to. -1 = none. */
  source: number
  /** Present on an attachment box, which never merges with its neighbours. */
  sizePt?: number
  risePt?: number
  /** Present on a stretch of a word set in more than one face — see `PlacedWord.font`. */
  font?: FontRef
  scale?: number
}

/** Whether two faces are the same face, as the writer would embed them. */
function sameFont(a: FontRef | undefined, b: FontRef | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  return a.family === b.family && a.style === b.style && !a.smallCaps === !b.smallCaps
}

function isTextBox(item: InputItem): item is TextBox {
  return item.type === 'box'
}

function box(text: string, width: number, source: number): TextBox {
  return { type: 'box', width, text, source }
}

function glue(width: number, stretch: number, shrink: number): Glue {
  return { type: 'glue', width, stretch, shrink }
}

function penalty(width: number, cost: number, flagged: boolean): Penalty {
  return { type: 'penalty', width, cost, flagged }
}

/**
 * Round to a thousandth of a point — a quarter of a micron on paper, and well
 * under any printer's resolution. Its real job is to keep float noise out of
 * positions so two runs of the engine over the same input compare equal.
 */
function round(n: number): number {
  return Math.round(n * 1000) / 1000
}

/** Width to use for line `i` when `lineWidths` may be a single number or a list. */
function widthForLine(lineWidths: number | number[], i: number): number {
  if (typeof lineWidths === 'number') return lineWidths
  if (lineWidths.length === 0) return 0
  return lineWidths[Math.min(i, lineWidths.length - 1)]!
}

/**
 * Pad a per-line width array so it covers every line the paragraph can produce.
 *
 * `breakLines` reads `lineLengths[i]` for each line and does not clamp: hand it
 * a three-entry array for a fifteen-line paragraph and it reads `undefined`,
 * arithmetic goes to NaN, and the paragraph comes back *silently truncated*.
 * A paragraph can never have more lines than it has items, so padding to the
 * item count is a bound that always holds — and the caller keeps the ergonomic
 * "three narrow lines, then full width" form that drop caps want.
 */
function padLineWidths(lineWidths: number | number[], itemCount: number): number | number[] {
  if (typeof lineWidths === 'number') return lineWidths
  if (lineWidths.length >= itemCount) return lineWidths
  const last = lineWidths[lineWidths.length - 1] ?? 0
  return [...lineWidths, ...Array.from({ length: itemCount - lineWidths.length }, () => last)]
}

/**
 * Turn prose into the item stream Knuth–Plass consumes.
 *
 * Exported because it is the interesting half of this module and worth testing
 * on its own: a bug here is a bug in what the algorithm is being asked, which
 * is much harder to see in the finished lines than in the items.
 */
export function itemsFromText(text: string, options: BreakParagraphOptions): InputItem[] {
  const { font, sizePt, measurer, alignment, hyphenate } = options
  /** A word's own face — italic or bold where a span claims it. */
  const fontAt = (index: number): FontRef => fontForWord(index, options.spans, font)
  const width = (s: string, index = -1): number =>
    index >= 0
      ? measurer.widthOf(s, fontAt(index), sizeForWord(index, options.spans, sizePt))
      : measurer.widthOf(s, font, sizePt)

  const spaceWidth = width(' ')
  const hyphenWidth = width('-')
  const ragged = alignment !== 'justify'
  const stretch = spaceWidth * GLUE_STRETCH
  const shrink = spaceWidth * GLUE_SHRINK
  const fill = ragged
    ? Math.max(
        spaceWidth,
        typeof options.lineWidths === 'number'
          ? options.lineWidths
          : Math.max(0, ...options.lineWidths)
      )
    : 0
  /** A break point in ragged setting, with the line's slack absorbed at its end. */
  const raggedBreak = (cost: number, widthAtBreak: number, flagged: boolean): InputItem[] => [
    glue(0, fill, 0),
    penalty(widthAtBreak, cost, flagged),
    glue(0, -fill, 0)
  ]

  const items: InputItem[] = []

  const indent = options.firstLineIndentPt ?? 0
  if (indent > 0) {
    // An indent is an empty box, exactly as TeX models `\parindent`. Making it
    // a box rather than glue matters: glue could be stretched or broken at.
    items.push(box('', indent, -1))
  }

  const words = text.split(/\s+/u).filter((w) => w.length > 0)

  // Grouped so a word carrying two marks gets both, in order.
  const attachments = new Map<number, Attachment[]>()
  for (const attachment of options.attachments ?? []) {
    const list = attachments.get(attachment.wordIndex)
    if (list) list.push(attachment)
    else attachments.set(attachment.wordIndex, [attachment])
  }

  words.forEach((read, i) => {
    // Drawn in the order its letters print: see `visualOrder`.
    const word = visualOrder(read)
    if (i > 0) {
      if (BINDS_NEXT.test(words[i - 1]!) || BINDS_PREVIOUS.test(word)) {
        // TeX's `\nobreak`: glue is a legal break only straight after a box,
        // and the penalty before it is one the breaker may never take.
        items.push(
          penalty(0, MAX_COST, false),
          glue(spaceWidth, ragged ? 0 : stretch, ragged ? 0 : shrink)
        )
      } else if (ragged) {
        items.push(glue(0, fill, 0), penalty(0, 0, false), glue(spaceWidth, -fill, 0))
      } else {
        items.push(glue(spaceWidth, stretch, shrink))
      }
    }

    const pieces = segmentsOf(word).flatMap((segment) =>
      hyphenate ? markEndsPiece(hyphenate(segment)) : [segment]
    )
    const runs = faceRuns(
      word,
      i,
      options.spans,
      font,
      measurer.hasGlyph ? (f, cp) => measurer.hasGlyph!(f, cp) : undefined
    )
    if (runs) {
      // A word set in more than one face. Each box is a stretch of one piece
      // in one face, measured in that face — a piece the face changes inside
      // is two boxes with nothing between them, so the breaker may still break
      // only where the hyphenator said, and the second stretch is placed
      // exactly where the first one ends. Pieces that do not put the word back
      // together are not trusted with its offsets: the word is then cut by
      // face alone, unbreakable, which is how it was set before it had parts.
      const whole = pieces.join('') === word ? pieces : [word]
      let at = 0
      whole.forEach((piece, p) => {
        if (p > 0) {
          const already = ENDS_HYPHENATED.test(whole[p - 1] ?? '')
          const widthAtBreak = already ? 0 : hyphenWidth
          if (ragged) items.push(...raggedBreak(HYPHEN_PENALTY, widthAtBreak, true))
          else items.push(penalty(widthAtBreak, HYPHEN_PENALTY, true))
        }
        const end = at + piece.length
        for (const run of runs) {
          const from = Math.max(at, run.from)
          const to = Math.min(end, run.to)
          if (to <= from) continue
          const text = word.slice(from, to)
          const stretch: TextBox = {
            ...box(text, measurer.widthOf(text, run.font, sizePt * run.scale), i),
            font: run.font,
            ...(run.scale !== 1 ? { scale: run.scale } : {})
          }
          items.push(stretch)
        }
        at = end
      })
    } else if (pieces.length <= 1) {
      items.push(box(word, width(word, i), i))
    } else {
      pieces.forEach((piece, p) => {
        if (p > 0) {
          // A compound's own hyphen is a break point that needs no *drawn*
          // hyphen: the hyphenator hands back `["cross-", "legged"]`, so adding
          // one here set "cross--" at the margin. A zero-width penalty is what
          // says so — `hyphenated` below is decided on the penalty's width, and
          // a break taken at a zero-width one draws nothing.
          const already = ENDS_HYPHENATED.test(pieces[p - 1] ?? '')
          const widthAtBreak = already ? 0 : hyphenWidth
          if (ragged) items.push(...raggedBreak(HYPHEN_PENALTY, widthAtBreak, true))
          else items.push(penalty(widthAtBreak, HYPHEN_PENALTY, true))
        }
        items.push(box(piece, width(piece, i), i))
      })
    }

    // Attached after the word's last piece and with no glue between, so a mark
    // can never be separated from the word it refers to.
    for (const attachment of attachments.get(i) ?? []) {
      const mark: TextBox = {
        type: 'box',
        width: measurer.widthOf(attachment.text, font, attachment.sizePt),
        text: attachment.text,
        source: i,
        sizePt: attachment.sizePt,
        risePt: attachment.risePt
      }
      items.push(mark)
    }
  })

  // The standard paragraph ending: glue that can absorb any amount of slack, so
  // the final line is not stretched, followed by a break that must be taken.
  items.push(glue(0, PARAGRAPH_FILL_STRETCH, 0))
  items.push(forcedBreak())

  return items
}

/**
 * Choose breakpoints, retrying with looser tolerance before giving up.
 *
 * `breakLines` throws when no set of breaks stays inside the adjustment ratio
 * it was given. That happens on real books — a URL, a long chemical name, a
 * one-word line in verse — and the honest response is a slightly loose line,
 * not a crash at the design gate.
 */
function chooseBreakpoints(items: InputItem[], lineWidths: number | number[]): number[] {
  try {
    return breakLines(items, lineWidths)
  } catch {
    try {
      return breakLines(items, lineWidths, { maxAdjustmentRatio: null })
    } catch {
      return [0, items.length - 1]
    }
  }
}

/**
 * The paragraph broken again without its runt (`./runts`), or null when it
 * has none, none is asked for, or none can be had within `RUNT_TOLERANCE`: a
 * short last line is better than a loose paragraph, so then it stays as it
 * was. A paragraph with no runt is never touched, so the rule moves no line it
 * does not have to.
 */
function runtFreeBreaks(
  plain: InputItem[],
  plainBreaks: number[],
  options: BreakParagraphOptions
): { items: InputItem[]; breakpoints: number[] } | null {
  if (!options.runts) return null
  const minPt = options.runts.minLastLineEms * options.sizePt
  if (!endsOnRunt(plain, plainBreaks, minPt)) return null
  const widths = options.lineWidths
  const widest = typeof widths === 'number' ? widths : Math.max(0, ...widths)
  // Both rules first; then the last line's length alone, so a scrap is still
  // mended where only a hyphen on the line before cannot be avoided.
  for (const finalHyphen of [widest, null]) {
    const items = withoutRunts(plain, minPt, finalHyphen)
    try {
      const breakpoints = breakLines(items, padLineWidths(widths, items.length), {
        maxAdjustmentRatio: RUNT_TOLERANCE
      })
      return { items, breakpoints }
    } catch {
      // Not to be had within the tolerance: try the gentler rule, then none.
    }
  }
  return null
}

/**
 * Break a paragraph into positioned lines.
 *
 * Word positions come out of the same adjustment ratios the algorithm used to
 * judge the breaks, so the spacing a renderer draws is the spacing the breaker
 * scored — there is no second opinion about it anywhere.
 */
export function breakParagraph(text: string, options: BreakParagraphOptions): BrokenLine[] {
  if (text.trim().length === 0) return []

  const plain = itemsFromText(text, options)
  const plainBreaks = chooseBreakpoints(plain, padLineWidths(options.lineWidths, plain.length))
  const ruled = runtFreeBreaks(plain, plainBreaks, options)
  const items = ruled?.items ?? plain
  const lineWidths = padLineWidths(options.lineWidths, items.length)
  const breakpoints = ruled?.breakpoints ?? plainBreaks
  const ratios = adjustmentRatios(items, lineWidths, breakpoints)

  const lines: BrokenLine[] = []

  for (let i = 0; i < breakpoints.length - 1; i++) {
    const start = lineContentStart(items, breakpoints[i]!, breakpoints[i + 1]!)
    const end = breakpoints[i + 1]!
    const measure = widthForLine(lineWidths, i)
    // Ragged lines take their words at natural spacing; only justified lines
    // spend the adjustment ratio. A NaN ratio means a degenerate line, which is
    // the fallback path above — natural spacing is the safe reading.
    const rawRatio = ratios[i]
    const ratio =
      options.alignment === 'justify' && typeof rawRatio === 'number' && Number.isFinite(rawRatio)
        ? rawRatio
        : 0

    // A ratio below -1 means the line needed more shrink than its glue had.
    // A non-finite negative one means it had no shrink at all to give — which
    // is every ragged line, so those only count when there is genuinely no
    // room. The last line is exempt: its free-stretching fill glue makes the
    // ratio meaningless there.
    const lastLine = i === breakpoints.length - 2
    const overfull =
      !lastLine && typeof rawRatio === 'number' && (rawRatio < -1 || rawRatio === -Infinity)

    const words: PlacedWord[] = []
    let x = 0
    // Hyphenation splits a word into several boxes with a penalty between them.
    // When the break isn't taken there, those boxes are one word again and must
    // be re-joined — otherwise "example" would be drawn as three abutting runs,
    // which is both wasteful and a chance for rounding to open a seam mid-word.
    // An attachment is the exception: it abuts its host but is set at another
    // size, so merging the two would draw the mark as body text.
    let mergeable = false

    for (let j = start; j < end; j++) {
      const item = items[j]!
      if (isTextBox(item)) {
        const isAttachment = item.sizePt !== undefined
        const last = words[words.length - 1]
        if (item.text.length === 0) {
          // A paragraph indent: width but nothing to draw.
        } else if (
          mergeable &&
          last &&
          !isAttachment &&
          last.sizePt === undefined &&
          // Pieces of one word are one run again only in one face: the `un`
          // and the `spiritual` of `<i>un</i>spiritual` abut and stay two.
          sameFont(last.font, item.font)
        ) {
          last.text += item.text
        } else if (isAttachment) {
          words.push({
            text: item.text,
            xPt: round(x),
            sourceIndex: item.source,
            sizePt: item.sizePt!,
            risePt: item.risePt ?? 0
          })
        } else {
          words.push({
            text: item.text,
            xPt: round(x),
            sourceIndex: item.source,
            ...(item.font ? { font: item.font } : {}),
            ...(item.scale !== undefined ? { scale: item.scale } : {})
          })
        }
        x += item.width
        mergeable = !isAttachment
      } else if (item.type === 'glue') {
        // The zero-width halves of a ragged break carry stretch and nothing
        // else: no advance, and no bearing on whether the pieces either side
        // of the penalty between them are one word.
        if (item.width === 0 && item.shrink === 0) continue
        x += item.width + (ratio >= 0 ? ratio * item.stretch : ratio * item.shrink)
        mergeable = false
      }
      // A penalty inside a line contributes nothing: its width is the hyphen,
      // which is only drawn when the break is actually taken there. It leaves
      // `mergeable` alone, because the pieces either side of it are one word.
    }

    // A break taken *at* a flagged penalty is a hyphenated word: draw the mark.
    const breakItem = items[end]
    const hyphenated =
      breakItem !== undefined &&
      breakItem.type === 'penalty' &&
      breakItem.width > 0 &&
      breakItem.cost < MAX_COST
    if (hyphenated) {
      const last = words[words.length - 1]
      if (mergeable && last && last.sizePt === undefined) last.text += '-'
      else {
        words.push({
          text: '-',
          xPt: round(x),
          sourceIndex: last?.sourceIndex ?? -1,
          // In the face of the stretch it ends, where the word is in several.
          ...(last?.font && last.sizePt === undefined ? { font: last.font } : {}),
          ...(last?.font && last.sizePt === undefined && last.scale !== undefined
            ? { scale: last.scale }
            : {})
        })
      }
      x += breakItem.width
    }

    if (words.length === 0) continue

    if (options.alignment === 'center') {
      const offset = (measure - x) / 2
      for (const w of words) w.xPt = round(w.xPt + offset)
    }

    lines.push({ words, index: lines.length, hyphenated, widthPt: measure, overfull })
  }

  return lines
}

/**
 * An en-US hyphenator, built once and shared.
 *
 * Lazy because the patterns compile into a trie of a few thousand nodes, and a
 * book with no hyphenation enabled should not pay for it. Failing softly to "no
 * hyphenation points" is right: a book set without hyphenation is worse-looking
 * but correct, whereas a throw here would take out the whole design gate.
 */
let hyphenator: ((word: string) => string[]) | null = null

export function englishHyphenator(): (word: string) => string[] {
  if (hyphenator) return hyphenator
  try {
    // The published patterns carry `id` as a string *array*; the wrapper's type
    // says string. The trie builder never reads it, so the shape is a
    // documentation mismatch rather than a real one.
    const build = createHyphenator(patterns as unknown as Parameters<typeof createHyphenator>[0])
    hyphenator = (word: string) => {
      try {
        return build(word)
      } catch {
        return [word]
      }
    }
  } catch {
    hyphenator = (word: string) => [word]
  }
  return hyphenator
}
