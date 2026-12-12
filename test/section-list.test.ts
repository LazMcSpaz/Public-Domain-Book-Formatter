import { describe, expect, it } from 'vitest'
import { assembleBook } from '@core/assemble'
import {
  applyEdits,
  dropSection,
  introductionSection,
  listSections,
  printOrder,
  type BookEdit
} from '@core/edits'
import { added, furnished, leaves, section } from './fixtures/sections'

/**
 * The sections a book has, read as it prints them (`drive.mjs section`), the
 * one `book-files.mjs` writes to `introduction.md`, and one taken back out
 * (`drive.mjs section drop`). Every book here is made up; making and placing a
 * section is `test/sections.test.ts`.
 */

describe('listSections: the sections in the order the book reads them', () => {
  it('gives the front matter first, then the back, each as it prints', () => {
    // The edit list mixes them: a glossary before the edition note.
    const edits: BookEdit[] = [
      section({ sectionId: 'intro', title: 'Introduction', text: 'An opening.' }),
      section({ sectionId: 'glossary', placement: 'back', title: 'Glossary', text: 'Words.' }),
      section({ sectionId: 'edition', title: 'A Note on This Edition', text: 'A note.' }),
      section({ sectionId: 'after', placement: 'back', title: 'Afterword', text: 'Last.' })
    ]
    const listed = listSections(edits).map((s) => s.sectionId)
    expect(listed).toEqual(['intro', 'edition', 'glossary', 'after'])
    const doc = applyEdits(assembleBook(leaves()), edits)
    const front = doc.sections.filter((s) => s.placement === 'front').map((s) => s.id)
    const back = doc.sections.filter((s) => s.placement === 'back').map((s) => s.id)
    expect(listed).toEqual([...front, ...back])
  })

  it('reads a section where it is first met, saying what its last edit says', () => {
    const edits: BookEdit[] = [
      section({ sectionId: 'intro', title: 'Introduction', text: 'An opening.' }),
      section({ sectionId: 'edition', title: 'A Note', text: 'A note.' }),
      section({ sectionId: 'intro', title: 'Introduction', text: 'A later opening.' })
    ]
    expect(listSections(edits).map((s) => [s.sectionId, s.text])).toEqual([
      ['intro', 'A later opening.'],
      ['edition', 'A note.']
    ])
  })

  it('lists a section with no words too, though it does not print', () => {
    const edits: BookEdit[] = [...furnished(), section({ sectionId: 'empty', text: '' })]
    expect(listSections(edits).map((s) => s.sectionId)).toContain('empty')
    expect(printOrder(edits, 'front')).not.toContain('Introduction')
  })
})

describe('introductionSection: what introduction.md is written from', () => {
  it('takes the section named intro, even with a foreword before it', () => {
    const foreword = added(furnished(), {
      title: 'Foreword',
      text: 'A made-up foreword.',
      place: { kind: 'before', sectionId: 'intro' },
      sectionId: 'foreword'
    })
    expect(listSections(foreword.edits)[0]!.sectionId).toBe('foreword')
    expect(introductionSection(foreword.edits)?.sectionId).toBe('intro')
  })

  it('falls back to the first front section only when none is named intro', () => {
    const edits: BookEdit[] = [
      section({ sectionId: 'glossary', placement: 'back', title: 'Glossary', text: 'Words.' }),
      section({ sectionId: 'introduction', title: 'Introduction', text: 'An opening.' }),
      section({ sectionId: 'edition', title: 'A Note', text: 'A note.' })
    ]
    expect(introductionSection(edits)?.sectionId).toBe('introduction')
    expect(introductionSection([edits[0]!])).toBeNull()
    expect(introductionSection([])).toBeNull()
  })
})

describe('dropSection: a section taken back', () => {
  it('takes out every edit of the section, and nothing else', () => {
    const edits: BookEdit[] = [
      ...furnished(),
      section({ sectionId: 'edition', title: 'A Note on This Edition', text: 'A later note.' })
    ]
    const dropped = dropSection(edits, 'edition')
    if (!dropped.ok) throw new Error(dropped.why)
    expect(dropped.edits).toEqual(
      edits.filter((e) => !(e.kind === 'section' && e.sectionId === 'edition'))
    )
    expect(dropped.section.text).toBe('A later note.')
    expect(dropped.order).toEqual(['Before You Begin'])
    const doc = applyEdits(assembleBook(leaves()), dropped.edits)
    expect(doc.sections.map((s) => s.id)).toEqual(['intro', 'glossary'])
  })

  it('undoes section add', () => {
    const before = furnished()
    const result = added(before, {
      title: 'Foreword',
      text: 'A made-up foreword.',
      place: { kind: 'before', sectionId: 'edition' },
      sectionId: 'foreword'
    })
    const dropped = dropSection(result.edits, 'foreword')
    expect(dropped.ok && dropped.edits).toEqual(before)
  })

  it('refuses an id the book has no section of, naming the ones it has', () => {
    const dropped = dropSection(furnished(), 'foreword')
    expect(dropped.ok).toBe(false)
    expect(!dropped.ok && dropped.why).toBe(
      'No section `foreword`. The sections are: `intro`, `edition`, `glossary`.'
    )
    expect(dropSection([], 'intro')).toEqual({
      ok: false,
      why: 'No section `intro`. The sections are: none.'
    })
  })

  it('refuses a section another edit points into', () => {
    const noted: BookEdit[] = [
      ...furnished(),
      { kind: 'note', noteId: 'n1', blockId: 'edition/b0', at: 2, text: 'A made-up note.' }
    ]
    const dropped = dropSection(noted, 'edition')
    expect(dropped.ok).toBe(false)
    expect(!dropped.ok && dropped.why).toMatch(/1 other edit \(note\) points into `edition`/u)
    // A block of another section, or one whose id only starts the same, is not it.
    const elsewhere: BookEdit[] = [
      ...furnished(),
      { kind: 'note', noteId: 'n1', blockId: 'intro/b0', at: 2, text: 'A made-up note.' },
      section({ sectionId: 'editions', title: 'Editions', text: 'Two.' }),
      { kind: 'note', noteId: 'n2', blockId: 'editions/b0', at: 1, text: 'Another.' }
    ]
    expect(dropSection(elsewhere, 'edition').ok).toBe(true)
  })
})
