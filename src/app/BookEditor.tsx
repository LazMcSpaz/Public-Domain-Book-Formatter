/**
 * The book as a book: one scrolling column, click into a passage and type.
 *
 * The proof sheet is the right shape for checking a transcription against the
 * paper — one leaf beside its scan. This is the other job, working on the book
 * as prose: the whole volume in reading order (divisions set before the body,
 * the body, divisions after), set in a book face, with italic shown as italic.
 * It is a second door onto the same edit list, never a second document: every
 * change commits as exactly the `BookEdit` the proof sheet produces, through
 * the same `withEdit`, so the two views cannot disagree about what the book is.
 *
 * What it deliberately does not offer — the container-box disease this app
 * exists to escape: no manual line break (Enter is a *paragraph* break, the
 * `split` edit; a pasted `<br>` commits as a space), no page break, no
 * per-block font size or spacing. Presentation belongs to the block's kind and
 * the style profile, which set every block of a kind at once.
 *
 * Only the passage being edited is a `contenteditable`; everything else is
 * cheap read-only markup, which is what lets a three-hundred-page book scroll
 * as one column without putting hundreds of editors in the DOM. The editable
 * is uncontrolled while focused — React must not re-render what the caret is
 * standing in — and commits on blur, Enter, or the toolbar's Done.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { PageBrowser } from './PageBrowser'
import { caretOffset, offsetAtPoint, setCaret } from './dom-offsets'
import { outlineOf, passagesOf, sectionTitlesOf, type Passage } from './passages'
import type { BareMark, Footnote, Illustration } from '@core/assemble'
import { anchorIllustrations, prepareFootnotes, type NoteReference } from '@core/layout'
import { checkGlossaryMarks, glossaryHeadwords, isNameTerm, withGlossaryMark } from '@core/annotate'
import type { BookDocument } from '@core/assemble'
import type { BlockKind } from '@core/transcribe'
import { withMarkup, wordCount } from '@core/transcribe'
import {
  findMatches,
  htmlOfMarkup,
  markupOfNodes,
  memosOf,
  clearMemo,
  sweepText,
  synopsesOf,
  withEdit,
  type BookEdit,
  type MemoEdit
} from '@core/edits'

export interface BookEditorProps {
  /** The book as it stands — `applyEdits` output, sections and all. */
  document: BookDocument
  edits: BookEdit[]
  onChange: (edits: BookEdit[]) => void
  /**
   * The page each block opens on, measured by the layout engine — what the
   * "— p. 47 —" markers are drawn from. Null while no layout has run; the
   * markers are then simply absent, and nothing pretends.
   */
  blockPages?: { blockId: string; pageIndex: number; folio: string | null }[] | null
  /** The laid-out book itself, for the page view. `tick` changes per layout. */
  interior?: { bytes: Uint8Array; pageCount: number; tick: number } | null
  /** True while a fresh layout is being measured — the markers may be a moment behind. */
  layoutBusy?: boolean
  /**
   * Land on this block when the galley opens, the way "Edit this page" lands
   * from the page view: scrolled to and flashed, so the eye finds it.
   *
   * The reading view's way out. A reader who has just seen an errant full stop
   * should not have to find it again in three hundred pages, and the mechanism
   * is the one the galley already uses rather than a second one — an id and a
   * flash, so a landing from outside and a landing from inside look the same.
   *
   * A *changing* value, not a one-shot: asking for the same block twice in a
   * session must land twice, so the caller stamps it.
   */
  landOn?: { blockId: string; tick: number } | null
}

const KINDS: { value: BlockKind; label: string }[] = [
  { value: 'paragraph', label: 'Paragraph' },
  { value: 'heading', label: 'Heading' },
  { value: 'blockquote', label: 'Quotation' },
  { value: 'commentary', label: 'Commentary (small type)' },
  { value: 'verse', label: 'Verse' },
  { value: 'epigraph', label: 'Epigraph' },
  { value: 'caption', label: 'Caption' },
  { value: 'list-item', label: 'List item' },
  { value: 'table', label: 'Table' }
]

/** Verse and tables carry meaningful newlines, which a contenteditable would eat. */
const editsAsPlainText = (kind: BlockKind): boolean => kind === 'verse' || kind === 'table'

/** The paragraphs of a section's raw text, exactly as `paragraphsOf` derives them. */
const partsOf = (text: string): string[] =>
  text
    .split(/\n\s*\n/u)
    .map((part) => part.replace(/\s+/gu, ' ').trim())
    .filter((part) => part.length > 0)

/** The last few words before a point, so a memo chip can say where it sits. */
function snippet(text: string, at: number): string {
  const before = text.slice(0, Math.max(0, Math.min(text.length, at))).trimEnd()
  const words = before.split(/\s+/u).filter(Boolean).slice(-4).join(' ')
  return words.length > 0 ? `…${words}` : 'the start'
}

/** Where the engine will set it, in the editor's words rather than the engine's. */
function describePlacement(picture: Illustration): string {
  const p = picture.placement
  if (!p) return 'set here by the engine, to the measure'
  const size = `${p.widthIn.toFixed(2)} in wide`
  if (p.kind === 'inline') return `set after this passage, ${size}`
  if (p.kind === 'within') return `set inside this passage at character ${p.at}, ${size}`
  if (p.kind === 'plate') return `a plate on a leaf of its own after this passage, ${size}`
  if (p.kind === 'frontispiece') return `the frontispiece, facing the title page, ${size}`
  return `set ${p.side} of the text from character ${p.at}, ${size}`
}

/** A picture's place in the column — a card, never the pixels. */
function PictureCard({ picture }: { picture: Illustration }): JSX.Element {
  return (
    <div className="galley-picture">
      <span aria-hidden="true">▣</span>
      <span className="galley-picture-what">
        {picture.origin === 'supplied'
          ? 'A picture of your own'
          : `Picture cut from leaf ${picture.pageIndex + 1}`}
        {picture.caption ? <i> — {picture.caption}</i> : null}
      </span>
      <span className="galley-picture-hint">
        {describePlacement(picture)} · picture tools are in “Check against the scan”
      </span>
    </div>
  )
}

/** "the second ‡ in this passage" reads better than "‡ #2" over a paragraph. */
const ordinal = (n: number): string => {
  const names = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth']
  return names[n - 1] ?? `${n}th`
}

const mintId = (prefix: string): string =>
  `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`

/**
 * One of the book's own footnotes, editable where it is read.
 *
 * Uncontrolled, committing on blur, for the same reason the verse textarea
 * is: the text goes through `normalizeMarkup` on the way in, and a controlled
 * box that round-tripped every keystroke would close the `<i>` a hand was
 * halfway through typing. Keyed on the note's current text by the caller, so
 * an undo remounts it with the reverted words while an untouched box never
 * remounts under a caret.
 */
function NoteChip({
  note,
  label,
  onCommit,
  onRemove,
  onBare
}: {
  note: Footnote
  label: string
  onCommit: (text: string) => void
  onRemove: () => void
  /**
   * Say that the mark this note was paired to refers to nothing.
   *
   * Not the same action as removing the note, and the difference is the whole
   * point: removing it says the book has one note fewer, and this says the
   * *mark* above is the compositor's error. Because the pairing is positional
   * and runs the length of the book, a surplus mark does not stand harmlessly
   * — it takes this note off whatever it belonged to, and every note of that
   * marker after it moves by one. So the offer belongs here, beside the note
   * that looks wrong, which is where the editor notices.
   */
  onBare?: () => void
}): JSX.Element {
  const current = withMarkup(note.text, note.emphasis, note.strong, note.smallCaps, note.parts)
  return (
    <div className="proof-annotation galley-note galley-fn">
      <span className="proof-annotation-bar">
        <span className="proof-annotation-label">{label}</span>
        {onBare ? (
          <button type="button" onClick={onBare}>
            This mark has no note
          </button>
        ) : null}
        <button type="button" onClick={onRemove}>
          Remove note
        </button>
      </span>
      <textarea
        defaultValue={current}
        spellCheck
        rows={Math.max(2, Math.ceil(current.length / 70))}
        aria-label={label}
        onBlur={(e) => {
          if (e.target.value !== current) onCommit(e.target.value)
        }}
      />
    </div>
  )
}

export function BookEditor({
  document: doc,
  edits,
  onChange,
  blockPages,
  interior,
  layoutBusy,
  landOn
}: BookEditorProps): JSX.Element {
  /** The passage open for editing, and the caret to restore when it mounts. */
  const [active, setActive] = useState<{ id: string; caret: number } | null>(null)
  const editableRef = useRef<HTMLDivElement | null>(null)

  /** Find & replace: what is being looked for, and where the walk stands. */
  const [find, setFind] = useState<{
    open: boolean
    query: string
    replace: string
    matchCase: boolean
    /** Index of the match last jumped to; -1 before the first jump. */
    cursor: number
    /** How many the last Replace All landed, shown until the query changes. */
    replaced?: number
  }>({ open: false, query: '', replace: '', matchCase: false, cursor: -1 })

  /** The passage briefly highlighted after a jump, so the eye lands with it. */
  const [flashId, setFlashId] = useState<string | null>(null)
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const flash = (id: string): void => {
    if (flashTimer.current) clearTimeout(flashTimer.current)
    setFlashId(id)
    flashTimer.current = setTimeout(() => setFlashId(null), 1400)
  }

  /** The division whose title is being renamed, if any. */
  const [editingTitle, setEditingTitle] = useState<string | null>(null)

  // Landing from another view. Deferred a tick because the column has only just
  // been mounted, and a jump to an element that is not on screen yet is a no-op
  // that fails silently — which is how "Edit this passage" would have looked
  // like a button that does nothing.
  useEffect(() => {
    if (!landOn) return
    const timer = setTimeout(() => {
      jumpTo(landOn.blockId)
      flash(landOn.blockId)
    }, 60)
    return () => clearTimeout(timer)
  }, [landOn])

  const passages = useMemo(() => passagesOf(doc, edits), [doc, edits])

  const sectionTitles = useMemo(() => sectionTitlesOf(doc, edits), [doc, edits])

  /**
   * The book's own footnotes, placed under the passage their marker sits in.
   *
   * A note is read where its reference is, so that is where it is edited —
   * the Docs shape, and the first time these notes are editable at all:
   * assembly pulls them out of the block flow, so no block edit could reach
   * them. Placement comes from the engine's own pairing over the blocks as
   * they now stand, so the galley and the page cannot disagree about where a
   * note belongs; one whose marker is nowhere goes to the endnotes group at
   * the foot of the column, named rather than hidden, as the engine collects it.
   */
  const printedNotes = useMemo(() => {
    const byBlock = new Map<string, { note: Footnote; reference: NoteReference }[]>()
    const byId = new Map(doc.footnotes.map((n) => [n.id, n]))

    // Through `prepareFootnotes` — the engine's own pairing, over the document
    // as it stands, bare marks included.
    //
    // This used to find the *first* block whose text matched the note's
    // printed marker, which is not where the note goes and is not even a
    // stable answer: on a book with a hundred `‡` notes every one of them
    // hung off whichever passage happened to carry the first `‡`, so the
    // galley showed a wall of notes on one paragraph and none anywhere else.
    // Worse, it disagreed with what the book would print, and the whole point
    // of editing a note where it is read is that those are the same place.
    const prepared = prepareFootnotes(doc.blocks, doc.footnotes, doc.bareMarks)
    doc.blocks.forEach((block, i) => {
      for (const reference of prepared.blocks[i]?.references ?? []) {
        const note = byId.get(reference.noteId)
        // The editor's own notes are edits and edit as such; this is the book's.
        if (!note?.originalMarker) continue
        const list = byBlock.get(block.id) ?? []
        list.push({ note, reference })
        byBlock.set(block.id, list)
      }
    })
    const unplaced = prepared.orphans.filter((n) => n.originalMarker)
    return { byBlock, unplaced, missed: prepared.bareMarksMissed }
  }, [doc])

  /**
   * Marks the editor has said print bare, by the passage they stand in.
   *
   * Listed so a declaration can be taken back. An unclaimed marker looks
   * exactly like every other character in the text once it is made, so without
   * this the decision would be invisible and permanent.
   */
  const bareByBlock = useMemo(() => {
    const out = new Map<string, BareMark[]>()
    for (const mark of doc.bareMarks ?? []) {
      const list = out.get(mark.blockId) ?? []
      list.push(mark)
      out.set(mark.blockId, list)
    }
    return out
  }, [doc])

  const outline = useMemo(() => outlineOf(doc), [doc])

  const words = useMemo(() => passages.reduce((n, p) => n + wordCount(p.text), 0), [passages])

  /**
   * Which passages a page turn falls before, from the engine's own measure.
   *
   * A marker is drawn where a passage opens on a *different* page from the
   * one before it — the first marked passage names the page the body starts
   * on. Blocks the map does not know (a fresh placeholder, a passage edited
   * since the last layout) simply carry no marker until the next measure.
   */
  const pageMarkers = useMemo(() => {
    if (!blockPages || blockPages.length === 0)
      return new Map<string, { pageIndex: number; folio: string | null }>()
    const byBlock = new Map(blockPages.map((e) => [e.blockId, e]))
    const out = new Map<string, { pageIndex: number; folio: string | null }>()
    let lastPage: number | null = null
    for (const p of passages) {
      const entry = byBlock.get(p.id)
      if (!entry) continue
      if (entry.pageIndex !== lastPage) {
        out.set(p.id, { pageIndex: entry.pageIndex, folio: entry.folio })
        lastPage = entry.pageIndex
      }
    }
    return out
  }, [blockPages, passages])

  /** The page view: open on a page, or null while editing. */
  const [printPage, setPrintPage] = useState<number | null>(null)
  /** The page it is showing now, kept fresh by the browser's own paging. */
  const [printShown, setPrintShown] = useState(0)

  /**
   * From a page back to the words that open it — the reverse of the markers.
   * The passage is the last one whose measured opening is at or before the
   * shown page: the block whose text this page is setting.
   */
  const editShownPage = (): void => {
    let target: string | null = null
    let best = -1
    for (const entry of blockPages ?? []) {
      if (entry.pageIndex <= printShown && entry.pageIndex > best) {
        best = entry.pageIndex
        target = entry.blockId
      }
    }
    setPrintPage(null)
    if (target === null) return
    const id = target
    // After the column is back on screen; a jump to a hidden element is a no-op.
    setTimeout(() => {
      jumpTo(id)
      flash(id)
    }, 60)
  }

  /**
   * Does every glossary entry the book uses carry its mark? Checked here, in
   * the surface where it would be fixed — one volume on this shelf shipped a
   * 74-entry glossary and not one circle, with every report happy about it.
   * The mark is a character in the text, so placing one is an ordinary text
   * edit; which occurrence deserves it stays the editor's call.
   */
  const glossaryMarks = useMemo(() => {
    const sections = edits.filter(
      (e): e is BookEdit & { kind: 'section' } => e.kind === 'section' && /glossar/i.test(e.title)
    )
    if (sections.length === 0) return null
    const heads = sections.flatMap((section) => glossaryHeadwords(section.text))
    if (heads.length === 0) return null
    return {
      report: checkGlossaryMarks(heads, doc.blocks),
      sectionIds: new Set(sections.map((section) => section.sectionId))
    }
  }, [edits, doc])

  /**
   * Where each picture falls in the reading order — the engine's own
   * anchoring, so a card here and the plate on the page cannot disagree.
   * Cards, not pictures: the pixels live in the scan view with the tools that
   * act on them, and a book being edited around invisible plates was how a
   * paragraph got split through one. `-1` is "before the first block".
   */
  const picturesAfter = useMemo(() => {
    if (doc.illustrations.length === 0) {
      return { byPassage: new Map<string, Illustration[]>(), atFront: [] as Illustration[] }
    }
    const anchored = anchorIllustrations(doc.blocks, doc.illustrations)
    const byPassage = new Map<string, Illustration[]>()
    for (const [index, list] of anchored) {
      if (index < 0) continue
      const block = doc.blocks[index]
      if (block) byPassage.set(block.id, list)
    }
    return { byPassage, atFront: anchored.get(-1) ?? [] }
  }, [doc])

  /** A fresh entry at the glossary's foot, ready to be renamed and written. */
  const addGlossaryEntry = (sectionId: string): void => {
    const section = sectionEditOf(sectionId)
    if (!section) return
    push({
      ...section,
      text: `${section.text.trim()}\n\n<b>New entry.</b> Its definition.`.trim()
    })
  }

  const markEntry = (verdict: { blockId: string | null; term: string; entry: string }): void => {
    if (!verdict.blockId) return
    const passage = passages.find((x) => x.id === verdict.blockId)
    if (!passage) return
    const marked = withGlossaryMark(
      passage.text,
      verdict.term,
      isNameTerm(verdict.entry, verdict.term)
    )
    if (marked === null) return
    push({ kind: 'text', blockId: passage.id, text: marked })
    jumpTo(passage.id)
    flash(passage.id)
  }

  /** The one toolbar, so a blur into it must not close the passage it acts on. */
  const toolbarRef = useRef<HTMLDivElement | null>(null)

  const jumpTo = (id: string): void => {
    document.getElementById(`g-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  /** Every place the query occurs — passages first, then the notes. */
  const matches = useMemo(() => {
    if (!find.open || find.query.length === 0) return []
    const out: { passageId: string; context: string }[] = []
    for (const p of passages) {
      for (const m of findMatches(p.text, find.query, find.matchCase)) {
        out.push({ passageId: p.id, context: m.context })
      }
    }
    // The notes too — a footnote-editing pass is exactly when the same wrong
    // word recurs. A placed note jumps to the passage its marker sits in; an
    // unplaced one to the endnotes group.
    const anchorOf = new Map<string, string>()
    for (const [blockId, list] of printedNotes.byBlock) {
      for (const { note } of list) anchorOf.set(note.id, blockId)
    }
    for (const note of doc.footnotes) {
      const text = withMarkup(note.text, note.emphasis, note.strong, note.smallCaps, note.parts)
      for (const m of findMatches(text, find.query, find.matchCase)) {
        out.push({
          passageId:
            anchorOf.get(note.id) ?? (note.anchor ? note.anchor.blockId : 'notes-unplaced'),
          context: m.context
        })
      }
    }
    // And the original contents' descriptions, which print in the contents
    // and are corrected through their own record. One jumps to the chapter it
    // describes; one nothing claimed has nowhere in the column to go.
    for (const synopsis of synopsesOf(doc)) {
      for (const m of findMatches(synopsis.text, find.query, find.matchCase)) {
        out.push({ passageId: synopsis.chapterId ?? 'contents-unmatched', context: m.context })
      }
    }
    return out
  }, [passages, doc, printedNotes, find.open, find.query, find.matchCase])

  const goToMatch = (delta: number): void => {
    if (matches.length === 0) return
    const from = find.cursor === -1 && delta < 0 ? 0 : find.cursor
    const next = (((from + delta) % matches.length) + matches.length) % matches.length
    setFind((f) => ({ ...f, cursor: next }))
    const m = matches[next]!
    jumpTo(m.passageId)
    flash(m.passageId)
  }

  /**
   * Replace every match, as one change.
   *
   * A batch of the same records a hand edit produces — `text` edits for body
   * passages, a rewritten record for each division — handed over in a single
   * `onChange`, so the whole sweep is one undo step and one autosave.
   */
  const replaceAll = (): void => {
    if (find.query.length === 0) return
    let next = edits
    const sectionsDone = new Set<string>()
    let total = 0
    for (const p of passages) {
      if (p.origin.type === 'body') {
        const swept = sweepText(p.text, find.query, find.replace, find.matchCase)
        if (swept.count === 0) continue
        next = withEdit(next, { kind: 'text', blockId: p.id, text: swept.text })
        total += swept.count
      } else if (!sectionsDone.has(p.origin.sectionId)) {
        sectionsDone.add(p.origin.sectionId)
        const section = sectionEditOf(p.origin.sectionId)
        if (!section) continue
        // The whole record at once rather than paragraph by paragraph, so a
        // division is rewritten exactly once however many parts matched.
        const swept = sweepText(section.text, find.query, find.replace, find.matchCase)
        if (swept.count === 0) continue
        next = withEdit(next, { ...section, text: swept.text })
        total += swept.count
      }
    }
    // The book's own notes, and the editor's. Neither is a block, so each is
    // swept through its own record — a `note-text` correction for a printed
    // note, the `note` edit itself for an authored one.
    for (const note of doc.footnotes) {
      if (!note.originalMarker) continue
      const text = withMarkup(note.text, note.emphasis, note.strong, note.smallCaps, note.parts)
      const swept = sweepText(text, find.query, find.replace, find.matchCase)
      if (swept.count === 0) continue
      next = withEdit(next, { kind: 'note-text', noteId: note.id, text: swept.text })
      total += swept.count
    }
    for (const edit of edits) {
      if (edit.kind !== 'note') continue
      const swept = sweepText(edit.text, find.query, find.replace, find.matchCase)
      if (swept.count === 0) continue
      next = withEdit(next, { ...edit, text: swept.text })
      total += swept.count
    }
    // The original contents' descriptions, through the `synopsis-text` record.
    for (const synopsis of synopsesOf(doc)) {
      const swept = sweepText(synopsis.text, find.query, find.replace, find.matchCase)
      if (swept.count === 0) continue
      next = withEdit(next, { kind: 'synopsis-text', synopsisId: synopsis.id, text: swept.text })
      total += swept.count
    }
    if (next !== edits) onChange(next)
    setFind((f) => ({ ...f, cursor: -1, replaced: total }))
  }

  /** A fresh division, ready to be written into right here. */
  const addSection = (placement: 'front' | 'back'): void => {
    onChange([
      ...edits,
      {
        kind: 'section',
        sectionId: mintId('sec'),
        placement,
        title: placement === 'front' ? 'Introduction' : 'Afterword',
        text: ''
      }
    ])
  }

  const renameSection = (sectionId: string, title: string): void => {
    setEditingTitle(null)
    const section = sectionEditOf(sectionId)
    if (!section || title.trim().length === 0 || title === section.title) return
    push({ ...section, title: title.trim() })
  }

  const memosByBlock = useMemo(() => {
    const out = new Map<string, MemoEdit[]>()
    for (const memo of memosOf(edits)) {
      const list = out.get(memo.blockId) ?? []
      list.push(memo)
      out.set(memo.blockId, list)
    }
    for (const list of out.values()) list.sort((a, b) => a.at - b.at)
    return out
  }, [edits])

  const notesByBlock = useMemo(() => {
    const out = new Map<string, (BookEdit & { kind: 'note' })[]>()
    for (const edit of edits) {
      if (edit.kind !== 'note') continue
      const list = out.get(edit.blockId) ?? []
      list.push(edit)
      out.set(edit.blockId, list)
    }
    for (const list of out.values()) list.sort((a, b) => a.at - b.at)
    return out
  }, [edits])

  const openMemoCount = memosOf(edits).filter((m) => !m.resolved).length

  const push = (edit: BookEdit): void => onChange(withEdit(edits, edit))

  /** The owning `section` edit of a section passage — it holds the raw text. */
  const sectionEditOf = (sectionId: string): (BookEdit & { kind: 'section' }) | undefined =>
    edits.find(
      (e): e is BookEdit & { kind: 'section' } => e.kind === 'section' && e.sectionId === sectionId
    )

  /** Rewrite one paragraph of a division, in the blob the division travels as. */
  const rewriteSectionPart = (
    origin: { sectionId: string; index: number },
    change: (parts: string[]) => void
  ): void => {
    const section = sectionEditOf(origin.sectionId)
    if (!section) return
    const parts = partsOf(section.text)
    change(parts)
    push({ ...section, text: parts.join('\n\n') })
  }

  /** What the editable currently holds, as the notation an edit is written in. */
  const committedMarkup = (kind: BlockKind): string | null => {
    const root = editableRef.current
    if (!root) return null
    if (editsAsPlainText(kind)) {
      // Verse and tables edit in a textarea, read directly where they commit.
      return null
    }
    return markupOfNodes(root.childNodes).replace(/\s+/gu, ' ').trim()
  }

  const commitText = (passage: Passage, markup: string): void => {
    if (markup === passage.text) return
    if (passage.origin.type === 'body') {
      push({ kind: 'text', blockId: passage.id, text: markup })
      return
    }
    const { sectionId, index } = passage.origin
    rewriteSectionPart({ sectionId, index }, (parts) => {
      if (markup.trim().length === 0) parts.splice(index, 1)
      else parts[index] = markup
    })
  }

  const commitActive = (passage: Passage): void => {
    const markup = committedMarkup(passage.kind)
    if (markup !== null) commitText(passage, markup)
  }

  /** Enter: commit what is typed, then break the paragraph at the caret. */
  const splitAtCaret = (passage: Passage): void => {
    const root = editableRef.current
    if (!root) return
    const at = caretOffset(root)
    const markup = committedMarkup(passage.kind)
    if (markup === null) return
    const plainBefore = (root.textContent ?? '').slice(0, at).replace(/\s+/gu, ' ').trimStart()
    if (passage.origin.type === 'body') {
      let next = withEdit(edits, { kind: 'text', blockId: passage.id, text: markup })
      // Not collapsed by `withEdit`: two splits of one paragraph are two
      // corrections, and the offset is into the text just committed.
      next = [...next, { kind: 'split', blockId: passage.id, at: plainBefore.length }]
      onChange(next)
      setActive(null)
      return
    }
    const { sectionId, index } = passage.origin
    // In a division the paragraph break is the blob's own convention: a blank
    // line. The plain text has no tags, so the split point is found in the
    // committed markup by word count rather than by character.
    const words = markup.split(/\s+/u).filter((w) => w.length > 0)
    const wordsBefore =
      plainBefore.length === 0 ? 0 : plainBefore.split(/\s+/u).filter((w) => w.length > 0).length
    if (wordsBefore <= 0 || wordsBefore >= words.length) {
      commitText(passage, markup)
      setActive(null)
      return
    }
    rewriteSectionPart({ sectionId, index }, (parts) => {
      parts.splice(
        index,
        1,
        words.slice(0, wordsBefore).join(' '),
        words.slice(wordsBefore).join(' ')
      )
    })
    setActive(null)
  }

  /** Delete at the very end: pull the next passage up into this one. */
  const mergeWithNext = (passage: Passage): void => {
    if (passage.origin.type === 'body') {
      const index = doc.blocks.findIndex((b) => b.id === passage.id)
      if (index < 0 || index >= doc.blocks.length - 1) return
      const markup = committedMarkup(passage.kind)
      let next = edits
      if (markup !== null && markup !== passage.text) {
        next = withEdit(next, { kind: 'text', blockId: passage.id, text: markup })
      }
      // `merge` joins the named block with the one after it — exactly this.
      onChange([...next, { kind: 'merge', blockId: passage.id }])
      setActive(null)
      return
    }
    const { sectionId, index } = passage.origin
    const section = sectionEditOf(sectionId)
    if (!section || index >= partsOf(section.text).length - 1) return
    const markup = committedMarkup(passage.kind) ?? passage.text
    rewriteSectionPart({ sectionId, index }, (parts) => {
      parts.splice(index, 2, `${markup} ${parts[index + 1]}`.replace(/\s+/gu, ' ').trim())
    })
    setActive(null)
  }

  /** Backspace at the very start: join this passage onto the one before it. */
  const mergeIntoPrevious = (passage: Passage): void => {
    if (passage.origin.type === 'body') {
      const index = doc.blocks.findIndex((b) => b.id === passage.id)
      if (index <= 0) return
      const markup = committedMarkup(passage.kind)
      let next = edits
      if (markup !== null && markup !== passage.text) {
        next = withEdit(next, { kind: 'text', blockId: passage.id, text: markup })
      }
      onChange([...next, { kind: 'merge', blockId: doc.blocks[index - 1]!.id }])
      setActive(null)
      return
    }
    const { sectionId, index } = passage.origin
    if (index <= 0) return
    const markup = committedMarkup(passage.kind) ?? passage.text
    rewriteSectionPart({ sectionId, index }, (parts) => {
      parts.splice(index - 1, 2, `${parts[index - 1]} ${markup}`.replace(/\s+/gu, ' ').trim())
    })
    setActive(null)
  }

  const leaveMemo = (passage: Passage): void => {
    const root = editableRef.current
    const at = root ? caretOffset(root) : 0
    onChange([
      ...edits,
      {
        kind: 'memo',
        // Minted from the clock so an id is never reused after one is cleared.
        memoId: mintId('mm'),
        blockId: passage.id,
        at,
        text: ''
      }
    ])
  }

  const addFootnote = (passage: Passage): void => {
    const root = editableRef.current
    const at = root ? caretOffset(root) : 0
    onChange([...edits, { kind: 'note', noteId: mintId('ed'), blockId: passage.id, at, text: '' }])
  }

  // Seed the editable when a passage opens, and put the caret where the click
  // landed. The content is written once here and never re-rendered while the
  // user types — React re-painting a contenteditable resets the caret.
  const activePassage = active ? (passages.find((p) => p.id === active.id) ?? null) : null
  useEffect(() => {
    const root = editableRef.current
    if (!root || !activePassage) return
    if (!editsAsPlainText(activePassage.kind)) {
      root.innerHTML = htmlOfMarkup(activePassage.text)
    }
    root.focus()
    if (!editsAsPlainText(activePassage.kind)) setCaret(root, active?.caret ?? 0)
    // Keyed on the passage's id alone, deliberately: re-seeding on every
    // keystroke's re-render would reset the caret the user is typing at.
  }, [active?.id])

  // Ctrl+H opens find & replace, the shortcut a word-processor user reaches
  // for. Ctrl+F is left to the browser on purpose: the whole book is one
  // page, so native find genuinely works here, highlights and all.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'h') {
        e.preventDefault()
        setFind((f) => ({ ...f, open: true }))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const readonlyClass = (kind: BlockKind, level?: number): string => {
    if (kind === 'heading') return `galley-block galley-heading level-${level ?? 1}`
    return `galley-block galley-${kind}`
  }

  if (passages.length === 0) {
    return <div className="galley empty">There is no text to edit.</div>
  }

  const bodyActive = activePassage !== null && activePassage.origin.type === 'body'
  const richActive = activePassage !== null && !editsAsPlainText(activePassage.kind)

  return (
    <div className="galley">
      <div className="galley-bar">
        <span className="galley-hint">
          Click into a passage and type, as in any document. Enter starts a new paragraph and the
          whole book reflows — line and page breaks are the design&rsquo;s to decide, so italic and
          bold are yours here and size and spacing are not. Ctrl+F finds text anywhere: the whole
          book is on this one page.
        </span>
        <span className="galley-counts">
          {openMemoCount > 0 ? (
            <span className="galley-memo-count">
              {openMemoCount} comment{openMemoCount === 1 ? '' : 's'} for your assistant
            </span>
          ) : null}
          <span className="galley-words">{words.toLocaleString()} words</span>
          {layoutBusy ? <span className="galley-measuring">measuring pages…</span> : null}
        </span>
      </div>

      {/* One toolbar at the top, where a word processor keeps it, acting on
          whichever passage is open. Every button that must not steal focus
          from the editable prevents its own mousedown. */}
      <div className="galley-toolbar" ref={toolbarRef}>
        <select
          value={bodyActive ? activePassage!.kind : 'paragraph'}
          disabled={!bodyActive}
          aria-label="Paragraph style"
          title="Paragraph style — how every passage of this kind is set"
          onChange={(e) => {
            if (!activePassage) return
            // What was typed commits first, or restyling would re-seed the
            // editor over unsaved words.
            commitActive(activePassage)
            push({
              kind: 'retype',
              blockId: activePassage.id,
              blockKind: e.target.value as BlockKind,
              ...(e.target.value === 'heading' ? { level: activePassage.level ?? 1 } : {})
            })
          }}
        >
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!richActive}
          title="Italic (Ctrl+I) — as the book prints it"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => document.execCommand('italic')}
        >
          <i>I</i>
        </button>
        <button
          type="button"
          disabled={!richActive}
          title="Bold (Ctrl+B) — a glossary headword, a heading word"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => document.execCommand('bold')}
        >
          <b>B</b>
        </button>
        <button
          type="button"
          disabled={!bodyActive}
          title="A footnote of your own at the cursor — printed at the foot of its page"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => activePassage && addFootnote(activePassage)}
        >
          Footnote
        </button>
        <button
          type="button"
          disabled={activePassage === null}
          title="A comment at the cursor — it goes to your assistant and is never printed"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => activePassage && leaveMemo(activePassage)}
        >
          Comment
        </button>
        <button
          type="button"
          disabled={!bodyActive}
          title="Not part of the book"
          onClick={() => {
            if (!activePassage) return
            const dropped = activePassage
            setActive(null)
            push({ kind: 'drop', blockId: dropped.id })
          }}
        >
          Remove
        </button>
        <button
          type="button"
          title="Find & replace across the whole book (Ctrl+H)"
          onClick={() => setFind((f) => ({ ...f, open: !f.open }))}
        >
          Find &amp; replace
        </button>
        <button
          type="button"
          disabled={!interior}
          title={
            interior
              ? 'The real pages, rendered from the engine\u2019s own output'
              : 'The pages are still being measured'
          }
          onClick={() => {
            if (!interior) return
            // Open on the page of the passage being edited, or the first
            // marked page — the view answers "where am I?", not "page one".
            const at = activePassage ? pageMarkers.get(activePassage.id)?.pageIndex : undefined
            setPrintPage(at ?? [...pageMarkers.values()][0]?.pageIndex ?? 0)
          }}
        >
          See the pages
        </button>
        <button
          type="button"
          className="galley-done"
          disabled={activePassage === null}
          onClick={() => {
            if (activePassage) commitActive(activePassage)
            setActive(null)
          }}
        >
          Done
        </button>
        {activePassage === null ? (
          <span className="galley-toolbar-note">Click a passage to edit it</span>
        ) : null}
      </div>

      {find.open ? (
        <div className="galley-findbar">
          <input
            type="text"
            value={find.query}
            placeholder="Find in the book"
            aria-label="Find in the book"
            autoFocus
            onChange={(e) =>
              setFind((f) => {
                const { replaced: _replaced, ...rest } = f
                return { ...rest, query: e.target.value, cursor: -1 }
              })
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter') goToMatch(e.shiftKey ? -1 : 1)
            }}
          />
          <input
            type="text"
            value={find.replace}
            placeholder="Replace with"
            aria-label="Replace with"
            onChange={(e) => setFind((f) => ({ ...f, replace: e.target.value }))}
          />
          <label className="galley-find-case">
            <input
              type="checkbox"
              checked={find.matchCase}
              onChange={(e) => setFind((f) => ({ ...f, matchCase: e.target.checked, cursor: -1 }))}
            />
            Match case
          </label>
          <span className="galley-find-count">
            {find.replaced !== undefined
              ? `Replaced ${find.replaced}`
              : find.query.length === 0
                ? ''
                : matches.length === 0
                  ? 'No matches'
                  : `${matches.length} match${matches.length === 1 ? '' : 'es'}`}
          </span>
          <button type="button" disabled={matches.length === 0} onClick={() => goToMatch(-1)}>
            ‹
          </button>
          <button type="button" disabled={matches.length === 0} onClick={() => goToMatch(1)}>
            ›
          </button>
          <button type="button" disabled={matches.length === 0} onClick={replaceAll}>
            Replace all
          </button>
          <button
            type="button"
            title="Close"
            onClick={() => setFind((f) => ({ ...f, open: false }))}
          >
            ×
          </button>
        </div>
      ) : null}

      {printPage !== null && interior ? (
        <div className="galley-print">
          <div className="galley-print-bar">
            <span>
              The pages as the engine sets them — {interior.pageCount} in all
              {layoutBusy ? ', measuring again\u2026' : ''}
            </span>
            <button
              type="button"
              title="Jump to the passage this page is setting"
              onClick={editShownPage}
            >
              Edit this page
            </button>
            <button type="button" onClick={() => setPrintPage(null)}>
              Back to editing
            </button>
          </div>
          <PageBrowser
            key={interior.tick}
            bytes={interior.bytes}
            pageCount={interior.pageCount}
            initialPage={printPage}
            onPage={setPrintShown}
          />
        </div>
      ) : null}

      <div className="galley-body" hidden={printPage !== null && interior !== null}>
        {outline.length > 0 ? (
          <nav className="galley-outline" aria-label="Book outline">
            {outline.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`galley-outline-${entry.kind}`}
                onClick={() => jumpTo(entry.id)}
              >
                {entry.label}
              </button>
            ))}
          </nav>
        ) : null}

        <div className="galley-page">
          {picturesAfter.atFront.map((picture) => (
            <PictureCard key={picture.id} picture={picture} />
          ))}
          {passages.map((passage) => {
            const heading = sectionTitles.get(passage.id)
            const isActive = active?.id === passage.id
            const memos = memosByBlock.get(passage.id) ?? []
            const notes = notesByBlock.get(passage.id) ?? []

            const marker = pageMarkers.get(passage.id)

            // A glossary entry wears its coverage where it is edited: marked,
            // unmarked, or an entry for a word the book never uses.
            let entryStatus: { cls: string; text: string } | null = null
            if (
              passage.origin.type === 'section' &&
              glossaryMarks?.sectionIds.has(passage.origin.sectionId)
            ) {
              const head = glossaryHeadwords(passage.text)[0]
              if (head) {
                const r = glossaryMarks.report
                if (r.marked.some((v) => v.entry === head)) {
                  entryStatus = { cls: 'ok', text: '° marked in the body' }
                } else if (r.unmarked.some((v) => v.entry === head)) {
                  entryStatus = { cls: 'warn', text: 'not yet marked in the body' }
                } else if (r.absent.some((v) => v.entry === head)) {
                  entryStatus = { cls: 'mute', text: 'the book never uses this word' }
                }
              }
            }

            return (
              <div
                key={passage.id}
                id={`g-${passage.id}`}
                className={`galley-passage${flashId === passage.id ? ' flash' : ''}`}
              >
                {marker ? (
                  <div className={`galley-pagebreak${layoutBusy ? ' stale' : ''}`}>
                    <button
                      type="button"
                      title="Measured by the engine that prints the page — click to see it"
                      onClick={() => setPrintPage(marker.pageIndex)}
                    >
                      — {marker.folio ? `p. ${marker.folio}` : `leaf ${marker.pageIndex + 1}`} —
                    </button>
                  </div>
                ) : null}
                {heading ? (
                  editingTitle === heading.sectionId ? (
                    <input
                      type="text"
                      className="galley-section-title-input"
                      defaultValue={heading.title}
                      autoFocus
                      aria-label="Title of this division"
                      onBlur={(e) => renameSection(heading.sectionId, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur()
                        if (e.key === 'Escape') setEditingTitle(null)
                      }}
                    />
                  ) : (
                    <div
                      className="galley-section-title"
                      title="Click to rename this division"
                      onClick={() => setEditingTitle(heading.sectionId)}
                    >
                      {heading.title}
                    </div>
                  )
                ) : null}
                {passage.label ? <div className="galley-label">{passage.label}</div> : null}

                {heading && glossaryMarks?.sectionIds.has(heading.sectionId) ? (
                  <div className="galley-glossary-marks">
                    <span className="galley-marks-summary">
                      {glossaryMarks.report.marked.length} entr
                      {glossaryMarks.report.marked.length === 1 ? 'y' : 'ies'} marked in the body ·{' '}
                      {glossaryMarks.report.unmarked.length} unmarked ·{' '}
                      {glossaryMarks.report.absent.length} never used by the book
                    </span>
                    <button
                      type="button"
                      className="galley-marks-add"
                      title="A fresh entry at the glossary's foot — click it there to write it"
                      onClick={() => addGlossaryEntry(heading.sectionId)}
                    >
                      ＋ Add an entry
                    </button>
                    {glossaryMarks.report.unmarked.map((verdict) => (
                      <span key={verdict.entry} className="galley-marks-row">
                        <b>{verdict.entry}</b>
                        <button
                          type="button"
                          title="Scroll to where the book uses this word"
                          onClick={() => {
                            if (verdict.blockId) {
                              jumpTo(verdict.blockId)
                              flash(verdict.blockId)
                            }
                          }}
                        >
                          Show
                        </button>
                        <button
                          type="button"
                          title="Put the circle on that use — an ordinary edit, undoable"
                          onClick={() => markEntry(verdict)}
                        >
                          Mark it
                        </button>
                      </span>
                    ))}
                  </div>
                ) : null}

                {isActive ? (
                  <div className="galley-active">
                    {editsAsPlainText(passage.kind) ? (
                      <textarea
                        className={`galley-editable galley-plain galley-${passage.kind}`}
                        defaultValue={passage.text}
                        autoFocus
                        rows={Math.max(3, passage.text.split('\n').length + 1)}
                        aria-label={`Text of ${passage.id}`}
                        onKeyDown={(e) => {
                          if (
                            (e.ctrlKey || e.metaKey) &&
                            !e.altKey &&
                            e.key.toLowerCase() === 's'
                          ) {
                            commitText(passage, e.currentTarget.value.replace(/\n+$/u, ''))
                          }
                        }}
                        onBlur={(e) => commitText(passage, e.target.value.replace(/\n+$/u, ''))}
                      />
                    ) : (
                      <div
                        ref={editableRef}
                        className={`galley-editable ${readonlyClass(passage.kind, passage.level)}`}
                        contentEditable
                        suppressContentEditableWarning
                        spellCheck
                        role="textbox"
                        aria-label={`Text of ${passage.id}`}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            splitAtCaret(passage)
                            return
                          }
                          if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === 'm') {
                            // Docs' comment shortcut, honoured here.
                            e.preventDefault()
                            leaveMemo(passage)
                            return
                          }
                          if (
                            (e.ctrlKey || e.metaKey) &&
                            !e.altKey &&
                            e.key.toLowerCase() === 's'
                          ) {
                            // What is being typed commits, then the event
                            // reaches the window listener that saves — a
                            // Ctrl+S that left the open passage behind would
                            // claim saved for words that were not.
                            commitActive(passage)
                            return
                          }
                          if (
                            e.key === 'Delete' &&
                            editableRef.current &&
                            caretOffset(editableRef.current) ===
                              (editableRef.current.textContent ?? '').length &&
                            (editableRef.current.ownerDocument.defaultView?.getSelection()
                              ?.isCollapsed ??
                              true)
                          ) {
                            e.preventDefault()
                            mergeWithNext(passage)
                            return
                          }
                          if (
                            e.key === 'Backspace' &&
                            editableRef.current &&
                            caretOffset(editableRef.current) === 0 &&
                            (editableRef.current.ownerDocument.defaultView?.getSelection()
                              ?.isCollapsed ??
                              true)
                          ) {
                            e.preventDefault()
                            mergeIntoPrevious(passage)
                          }
                        }}
                        onBlur={(e) => {
                          // Leaving for the toolbar keeps the passage open — it
                          // is about to act on it; leaving for anywhere else
                          // commits it.
                          const next = e.relatedTarget as Node | null
                          if (next && (toolbarRef.current?.contains(next) ?? false)) return
                          commitActive(passage)
                          // Functional, because a mousedown on another passage
                          // has already queued that passage as active and this
                          // blur lands after it — clearing unconditionally would
                          // close the passage the user just clicked into.
                          setActive((cur) => (cur && cur.id !== passage.id ? cur : null))
                        }}
                      />
                    )}
                  </div>
                ) : passage.text.length === 0 ? (
                  // A division with nothing written yet. The placeholder is
                  // chrome, not content — it renders as an invitation and
                  // commits as nothing.
                  <div
                    className="galley-readonly galley-block galley-placeholder"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      if (activePassage) commitActive(activePassage)
                      setActive({ id: passage.id, caret: 0 })
                    }}
                  >
                    Write here — this division is still empty.
                  </div>
                ) : (
                  <div
                    className={`galley-readonly ${readonlyClass(passage.kind, passage.level)}`}
                    onMouseDown={(e) => {
                      // The default action would move focus to the body *after*
                      // the effect above focuses the freshly-mounted editable —
                      // blurring it, which commits and closes the passage the
                      // same instant it opened. Measured, not hypothetical: the
                      // event trace is mousedown → focusin → focusout.
                      e.preventDefault()
                      const at = offsetAtPoint(e.currentTarget, e.clientX, e.clientY)
                      // Commit whatever passage was open before switching.
                      if (activePassage) commitActive(activePassage)
                      setActive({ id: passage.id, caret: at })
                    }}
                    // Safe: `htmlOfMarkup` escapes everything but its own <i>/<b>.
                    dangerouslySetInnerHTML={{ __html: htmlOfMarkup(passage.text) }}
                  />
                )}

                {entryStatus ? (
                  <div className={`galley-entry-status ${entryStatus.cls}`}>{entryStatus.text}</div>
                ) : null}

                {notes.map((note) => (
                  <div key={note.noteId} className="proof-annotation galley-note">
                    <span className="proof-annotation-bar">
                      <span className="proof-annotation-label">
                        Your footnote, after “{snippet(passage.text, note.at)}”
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onChange(
                            edits.filter((e) => e.kind !== 'note' || e.noteId !== note.noteId)
                          )
                        }
                      >
                        Remove
                      </button>
                    </span>
                    <textarea
                      value={note.text}
                      spellCheck
                      rows={2}
                      placeholder="Your note — set at the foot of the page this falls on."
                      aria-label="Your footnote"
                      onChange={(e) => push({ ...note, text: e.target.value })}
                    />
                  </div>
                ))}

                {(printedNotes.byBlock.get(passage.id) ?? []).map(({ note, reference }) => (
                  <NoteChip
                    key={`${note.id}:${note.text}`}
                    note={note}
                    label={`Note ${note.originalMarker} — the book's own, printed at the foot of its page`}
                    onCommit={(text) => push({ kind: 'note-text', noteId: note.id, text })}
                    onRemove={() => push({ kind: 'note-text', noteId: note.id, text: '' })}
                    // Only a mark the original printed can be declared bare. An
                    // authored note is anchored rather than marked, so there is
                    // no character in the text to leave standing.
                    onBare={
                      reference.printed !== undefined && reference.nth !== undefined
                        ? () =>
                            push({
                              kind: 'bare-mark',
                              blockId: passage.id,
                              marker: reference.printed!,
                              nth: reference.nth!,
                              bare: true
                            })
                        : undefined
                    }
                  />
                ))}

                {(bareByBlock.get(passage.id) ?? []).map((mark) => (
                  <div key={`bare:${mark.marker}:${mark.nth}`} className="galley-bare">
                    <span className="proof-annotation-bar">
                      <span className="proof-annotation-label">
                        {`The ${ordinal(mark.nth)} “${mark.marker}” in this passage prints with no note — it refers to nothing`}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          push({
                            kind: 'bare-mark',
                            blockId: passage.id,
                            marker: mark.marker,
                            nth: mark.nth,
                            bare: false
                          })
                        }
                      >
                        It does have a note
                      </button>
                    </span>
                  </div>
                ))}

                {memos.map((memo) => (
                  <div
                    key={memo.memoId}
                    className={`galley-memo${memo.resolved ? ' resolved' : ''}`}
                  >
                    <span className="proof-annotation-bar">
                      <span className="proof-annotation-label">
                        {memo.resolved
                          ? 'Comment — answered by your assistant'
                          : `Comment for your assistant, at “${snippet(passage.text, memo.at)}” — never printed`}
                      </span>
                      <button type="button" onClick={() => onChange(clearMemo(edits, memo.memoId))}>
                        {memo.resolved ? 'Clear' : 'Withdraw'}
                      </button>
                    </span>
                    {memo.resolved ? (
                      <>
                        <p className="galley-memo-ask">“{memo.text}”</p>
                        <p className="galley-memo-outcome">{memo.resolved}</p>
                      </>
                    ) : (
                      <textarea
                        value={memo.text}
                        spellCheck
                        rows={2}
                        placeholder="What should your assistant look at here? Comments never reach the printed book."
                        aria-label="Comment for your assistant"
                        onChange={(e) => push({ ...memo, text: e.target.value })}
                      />
                    )}
                  </div>
                ))}
                {(picturesAfter.byPassage.get(passage.id) ?? []).map((picture) => (
                  <PictureCard key={picture.id} picture={picture} />
                ))}
              </div>
            )
          })}

          {printedNotes.unplaced.length > 0 ? (
            <div className="galley-endnotes" id="g-notes-unplaced">
              <div className="galley-section-title">Notes the book could not place</div>
              <p className="galley-endnotes-hint">
                Their printed markers appear nowhere in the text, so the engine collects them as
                endnotes rather than losing them. Put the marker back in the passage it belongs to,
                or edit the note here.
              </p>
              {printedNotes.unplaced.map((note) => (
                <NoteChip
                  key={`${note.id}:${note.text}`}
                  note={note}
                  label={`Note ${note.originalMarker} — from leaf ${note.pageIndex + 1}, collected as an endnote`}
                  onCommit={(text) => push({ kind: 'note-text', noteId: note.id, text })}
                  onRemove={() => push({ kind: 'note-text', noteId: note.id, text: '' })}
                />
              ))}
            </div>
          ) : null}

          {/* Where a document ends is where a Docs user looks for "add more".
              An introduction or an afterword is set as a division of the book,
              listed in the contents — the same records the sheet's buttons
              make. */}
          <div className="galley-add">
            <button type="button" onClick={() => addSection('front')}>
              ＋ Write an introduction
            </button>
            <button type="button" onClick={() => addSection('back')}>
              ＋ Write an afterword
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
