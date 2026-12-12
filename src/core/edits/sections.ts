/**
 * The divisions the editor writes: an introduction, an edition note, an
 * afterword, a glossary.
 *
 * Each is one `section` edit (see `BookEdit` in `./book-edits`). Two doors
 * make one: the app's galley ("Edit the book"), which adds a fresh, empty
 * division for the editor to type into, and the driver's `section add`, which
 * lands a whole approved piece from a file. Both build the record here, with
 * `newSection`, so the two cannot come to write different edits.
 *
 * **The order of the sections in the edit list is the order they print in**,
 * front matter and back matter each (`applyEdits` keeps them in the order it
 * first meets them). So a section is placed by where its edit stands in the
 * list, and `withEdit` keeps a section where it stands when its text or title
 * changes.
 */
import type { BookEdit } from './book-edits'

export type SectionEdit = BookEdit & { kind: 'section' }
export type SectionPlacement = SectionEdit['placement']

/** What a fresh division is called in the galley until the editor names it. */
const FRESH_TITLE: Record<SectionPlacement, string> = {
  front: 'Introduction',
  back: 'Afterword'
}

/**
 * A new id for an edit the editor makes: the prefix, then the clock, then a
 * little chance. Minted from the clock so an id is never reused after one is
 * removed.
 */
export function mintEditId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`
}

/**
 * A division as the galley makes it: named for where it stands, empty, with an
 * id of its own. `given` fills in what the caller already has.
 */
export function newSection(
  placement: SectionPlacement,
  given: { sectionId?: string; title?: string; text?: string } = {}
): SectionEdit {
  return {
    kind: 'section',
    sectionId: given.sectionId ?? mintEditId('sec'),
    placement,
    title: given.title ?? FRESH_TITLE[placement],
    text: given.text ?? ''
  }
}

/** The title a section prints under: an untitled one is an introduction. */
export function printedSectionTitle(title: string): string {
  return title.trim() || 'Introduction'
}

/**
 * A file's text as a section holds it, for `section add` and `section <id>
 * --from` alike.
 *
 * As written, paragraphs at its blank lines (`applyEdits` splits them there),
 * with only the line endings after the last word taken off: an editor ends
 * every file with one. With `lines`, each line is a paragraph instead, the
 * notation Etsu's drafts are written in, and the paragraphs are stored with a
 * blank line between them as every section on the shelf is.
 *
 * Refuses a file with no words, and one of several lines with no blank line
 * between any of them: read the usual way that is one paragraph, which is
 * never what a draft of several paragraphs meant, and it would print as one
 * block with nothing said. A single paragraph broken over lines is refused
 * too, since nothing tells it from that; the refusal says to join it.
 */
export function sectionFromFile(
  fileText: string,
  options: { lines?: boolean } = {}
): { ok: true; text: string } | { ok: false; why: string } {
  if (!fileText.trim()) {
    return { ok: false, why: 'The file is empty. A section with no words does not print.' }
  }
  const lines = fileText.split(/\r?\n/u)
  if (options.lines) {
    return {
      ok: true,
      text: lines.filter((line) => line.trim().length > 0).join('\n\n')
    }
  }
  const text = fileText.replace(/[\r\n]+$/u, '')
  const written = lines.filter((line) => line.trim().length > 0).length
  if (written > 1 && !/\n[^\S\n]*\r?\n/u.test(text)) {
    return {
      ok: false,
      why:
        `The file has ${written} lines and no blank line between them, so it would print ` +
        'as one paragraph. Put a blank line between paragraphs, or give `--lines` if each ' +
        'line is a paragraph (as Etsu’s drafts are written). If it is one paragraph, join ' +
        'its lines onto one line.'
    }
  }
  return { ok: true, text }
}

/** Every section edit, in the order they stand in the list. */
export function sectionsOf(edits: readonly BookEdit[]): SectionEdit[] {
  return edits.filter((e): e is SectionEdit => e.kind === 'section')
}

/**
 * Where a new section goes: last in the front matter or the back matter, or
 * just before or after a section already there (taking its placement).
 */
export type SectionPlace =
  | { kind: 'front' }
  | { kind: 'back' }
  | { kind: 'before'; sectionId: string }
  | { kind: 'after'; sectionId: string }

export interface SectionRequest {
  title: string
  text: string
  place: SectionPlace
  /** Named by the caller, so it can be amended by name; minted when absent. */
  sectionId?: string
}

export type SectionAdded =
  | {
      ok: true
      edits: BookEdit[]
      section: SectionEdit
      /** The titles of the sections in its placement, in the order they print. */
      order: string[]
    }
  | {
      ok: false
      why: string
      /** The section already there that this one would have repeated. */
      existing?: string
    }

/**
 * Letters, figures and hyphens, starting with a letter. An id is part of every
 * block id the section makes (`intro/b0`), and the e-book names the section's
 * file with it, where it must be an XML name.
 */
const SECTION_ID = /^[A-Za-z][A-Za-z0-9-]*$/u

/**
 * The ids the e-book already gives its own files (`scripts/epub-of.ts`'s
 * manifest): a section named one of them would make two files of one name,
 * and an e-book the store refuses. `test/sections.test.ts` reads them off the
 * script.
 */
const EBOOK_IDS = /^(?:nav|css|cover|cover-image|title|copyright|contents|font-house|c\d+|img\d+)$/u

/** Titles compared as a reader sees them: case and spacing aside. */
const sameTitle = (a: string, b: string): boolean =>
  printedSectionTitle(a).replace(/\s+/gu, ' ').toLowerCase() ===
  printedSectionTitle(b).replace(/\s+/gu, ' ').toLowerCase()

/**
 * A whole section added to the edit list, in its place.
 *
 * Refuses, saying why, a title or text with no words, an id that is not one or
 * is taken, a place naming a section the book does not have, and a section
 * that repeats one already there (the same title in the same matter): run
 * twice, it must not make two.
 */
export function addSection(edits: readonly BookEdit[], request: SectionRequest): SectionAdded {
  const title = request.title.trim()
  if (!title) return { ok: false, why: 'A section needs a title.' }
  if (!request.text.trim()) {
    return { ok: false, why: 'The text is empty. A section with no words does not print.' }
  }

  const sections = sectionsOf(edits)
  const list = (): string => sections.map((s) => `\`${s.sectionId}\``).join(', ') || 'none'

  if (request.sectionId !== undefined) {
    if (!SECTION_ID.test(request.sectionId)) {
      return {
        ok: false,
        why: `\`${request.sectionId}\` cannot name a section: use letters, figures and hyphens, starting with a letter.`
      }
    }
    if (EBOOK_IDS.test(request.sectionId)) {
      return {
        ok: false,
        why: `\`${request.sectionId}\` cannot name a section: the e-book names a file of its own with it.`
      }
    }
    const taken = sections.find((s) => s.sectionId === request.sectionId)
    if (taken) {
      return {
        ok: false,
        why: `There is already a section \`${taken.sectionId}\`, "${printedSectionTitle(taken.title)}".`,
        existing: taken.sectionId
      }
    }
  }

  let placement: SectionPlacement
  let at: number
  if (request.place.kind === 'front' || request.place.kind === 'back') {
    placement = request.place.kind
    at = edits.length
  } else {
    const anchorId = request.place.sectionId
    const anchor = edits.findIndex((e) => e.kind === 'section' && e.sectionId === anchorId)
    if (anchor === -1) {
      return {
        ok: false,
        why: `No section \`${anchorId}\` to go ${request.place.kind}. The sections are: ${list()}.`
      }
    }
    placement = (edits[anchor] as SectionEdit).placement
    at = request.place.kind === 'before' ? anchor : anchor + 1
  }

  const twin = sections.find((s) => s.placement === placement && sameTitle(s.title, title))
  if (twin) {
    return {
      ok: false,
      why:
        `There is already a ${placement} section "${printedSectionTitle(twin.title)}" ` +
        `(\`${twin.sectionId}\`).`,
      existing: twin.sectionId
    }
  }

  const section = newSection(placement, {
    ...(request.sectionId !== undefined ? { sectionId: request.sectionId } : {}),
    title,
    text: request.text
  })
  const next = [...edits.slice(0, at), section, ...edits.slice(at)]
  return {
    ok: true,
    edits: next,
    section,
    order: printOrder(next, placement)
  }
}

/**
 * The sections as the book reads them: the front matter first, then the back,
 * each in the order it prints. As `applyEdits` reads the list, a section
 * stands where its id is first met and says what its last edit says. One with
 * no words is listed too, though it does not print.
 */
export function listSections(edits: readonly BookEdit[]): SectionEdit[] {
  const byId = new Map<string, SectionEdit>()
  for (const section of sectionsOf(edits)) byId.set(section.sectionId, section)
  const all = [...byId.values()]
  return [
    ...all.filter((s) => s.placement === 'front'),
    ...all.filter((s) => s.placement === 'back')
  ]
}

/**
 * The titles of the sections one matter prints, in order, leaving out one with
 * no words.
 */
export function printOrder(edits: readonly BookEdit[], placement: SectionPlacement): string[] {
  return listSections(edits)
    .filter((s) => s.placement === placement && s.text.trim().length > 0)
    .map((s) => printedSectionTitle(s.title))
}

/**
 * The book's introduction, which `book-files.mjs` writes to `introduction.md`:
 * the section named `intro`, the name `section add --id intro` gives it, and
 * only when there is none the first section of the front matter. Taking the
 * first front section first would take a foreword added before the
 * introduction.
 */
export function introductionSection(edits: readonly BookEdit[]): SectionEdit | null {
  const sections = listSections(edits)
  return (
    sections.find((s) => s.sectionId === 'intro') ??
    sections.find((s) => s.placement === 'front') ??
    null
  )
}

export type SectionDropped =
  | {
      ok: true
      edits: BookEdit[]
      /** The section as it stood, last edit and all, before it was taken out. */
      section: SectionEdit
      /** The titles of the sections left in its placement, in the order they print. */
      order: string[]
    }
  | { ok: false; why: string }

/** Whether any string in a record names one of the section's paragraphs (`intro/b0`). */
function pointsInto(value: unknown, sectionId: string): boolean {
  if (typeof value === 'string') {
    return value.startsWith(`${sectionId}/b`) && /^\d+$/u.test(value.slice(sectionId.length + 2))
  }
  if (Array.isArray(value)) return value.some((v) => pointsInto(v, sectionId))
  if (value !== null && typeof value === 'object') {
    return Object.values(value).some((v) => pointsInto(v, sectionId))
  }
  return false
}

/**
 * A section taken out of the edit list: every edit of it, so nothing of it is
 * left to print. For a section added by mistake (`drive.mjs section drop`).
 *
 * Refuses an id the book has no section of, naming the ones it has, and a
 * section another edit points into (a note, a highlight or a picture on one of
 * its paragraphs), which would be left pointing at nothing.
 */
export function dropSection(edits: readonly BookEdit[], sectionId: string): SectionDropped {
  const section = listSections(edits).find((s) => s.sectionId === sectionId)
  if (!section) {
    const there = listSections(edits)
      .map((s) => `\`${s.sectionId}\``)
      .join(', ')
    return { ok: false, why: `No section \`${sectionId}\`. The sections are: ${there || 'none'}.` }
  }
  const ours = (e: BookEdit): boolean => e.kind === 'section' && e.sectionId === sectionId
  const pointing = edits.filter((e) => !ours(e) && pointsInto(e, sectionId))
  if (pointing.length > 0) {
    const kinds = [...new Set(pointing.map((e) => e.kind))].join(', ')
    return {
      ok: false,
      why:
        `${pointing.length} other edit${pointing.length === 1 ? '' : 's'} (${kinds}) ` +
        `point${pointing.length === 1 ? 's' : ''} into \`${sectionId}\`'s paragraphs. ` +
        'Take those out first.'
    }
  }
  const next = edits.filter((e) => !ours(e))
  return { ok: true, edits: next, section, order: printOrder(next, section.placement) }
}
