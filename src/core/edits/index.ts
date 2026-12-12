/**
 * Corrections to an assembled book, held as a list and applied over it.
 *
 * The transcription is what the user paid for, so it is never rewritten: edits
 * are re-applied every time the book is assembled, the same way the image op
 * stack is re-applied over the original pixels.
 */
export {
  applyEdits,
  bareMarksMoved,
  blockOf,
  countEdited,
  correctsTheBook,
  editTarget,
  sameTarget,
  withEdit,
  withCorrections,
  HIGHLIGHT_TAGS,
  isHighlightTag,
  type BookEdit,
  type HighlightTag
} from './book-edits'
export {
  clearHighlight,
  highlightCounts,
  highlightSheet,
  highlightsOf,
  readingMarkdown,
  type AnchorState,
  type HighlightContext,
  type HighlightEdit
} from './highlights'
export {
  clearMemo,
  memoSheet,
  memosOf,
  openMemos,
  resolveMemo,
  type MemoContext,
  type MemoEdit
} from './memos'
export {
  htmlOfMarkup,
  htmlWithSpans,
  markupOfNodes,
  type RichNode,
  type TextSpan
} from './rich-text'
export { findMatches, sweepText, type SweepMatch } from './sweep'
export {
  addSection,
  dropSection,
  introductionSection,
  listSections,
  mintEditId,
  newSection,
  printOrder,
  printedSectionTitle,
  sectionFromFile,
  sectionsOf,
  type SectionAdded,
  type SectionDropped,
  type SectionEdit,
  type SectionPlace,
  type SectionPlacement,
  type SectionRequest
} from './sections'
export { synopsesOf, withSynopsisTexts, type CarriedSynopsis } from './synopsis-text'
export {
  claimedCounts,
  correctionRows,
  correctionsHeader,
  cutShortBlocks,
  correctionsMarkdown,
  isMarkRestoration,
  wordHunks,
  withCounts,
  CONTEXT_WORDS,
  type CorrectionRow,
  type CorrectionRows,
  type CutShort,
  type SheetBlock
} from './corrections-sheet'
export {
  proofSheet,
  nextFlaggedPage,
  type ProofBlock,
  type ProofPage,
  type ProofSheetInput,
  type Attention
} from './proof-sheet'
export {
  gatheredNotesToFootnotes,
  type GatheredNotesOptions,
  type GatheredNotesResult
} from './gathered-notes'
