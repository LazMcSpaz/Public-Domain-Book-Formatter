import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { assembleBook } from '@core/assemble'
import {
  addSection,
  applyEdits,
  dropSection,
  introductionSection,
  listSections,
  newSection,
  printOrder,
  sectionFromFile,
  withEdit,
  type BookEdit,
  type SectionEdit
} from '@core/edits'
import { migrateSavedRun } from '@core/project'
import { INTRO, added, furnished, leaves, section } from './fixtures/sections'

/**
 * A whole section added from a file (`drive.mjs section add`), and the record
 * the galley makes, built by one function. Every book here is made up; how a
 * section prints is `test/section-print.test.ts`.
 */

const refusal = (edits: readonly BookEdit[], request: Parameters<typeof addSection>[1]) => {
  const result = addSection(edits, request)
  if (result.ok) throw new Error('it was added')
  return result
}

describe('newSection: the record the galley makes', () => {
  it('names a fresh division for where it stands and leaves it empty', () => {
    const front = newSection('front')
    expect(front).toMatchObject({
      kind: 'section',
      placement: 'front',
      title: 'Introduction',
      text: ''
    })
    expect(front.sectionId).toMatch(/^sec[0-9a-z]+$/u)
    expect(newSection('back')).toMatchObject({ placement: 'back', title: 'Afterword' })
  })

  it('lists its fields in the order the book file is read back in', () => {
    // So a section saved, read back from the shelf and saved again is the
    // same bytes, and adding one is a diff of that section alone.
    const made = newSection('front', { sectionId: 'intro', text: 'Words.' })
    const read = migrateSavedRun({
      schemaVersion: 23,
      key: 'made-up',
      pageCount: 1,
      transcriptions: leaves(),
      edits: [made]
    })
    expect(JSON.stringify(read.edits)).toBe(JSON.stringify([made]))
  })

  it('takes what the caller already has', () => {
    expect(newSection('front', { sectionId: 'intro', title: 'Preface', text: 'Words.' })).toEqual({
      kind: 'section',
      sectionId: 'intro',
      placement: 'front',
      title: 'Preface',
      text: 'Words.'
    })
  })
})

describe('addSection: a whole section from a file', () => {
  it('writes exactly the edit the galley ends with', () => {
    // The galley: a fresh division, typed into, then renamed, each by `withEdit`.
    const fresh = newSection('front')
    let galley: BookEdit[] = [{ kind: 'text', blockId: 'p0b1', text: 'A correction.' }, fresh]
    const typed = { ...fresh, text: INTRO }
    galley = withEdit(galley, typed)
    galley = withEdit(galley, { ...typed, title: 'Introduction to a Treatise' })

    const driver = added([{ kind: 'text', blockId: 'p0b1', text: 'A correction.' }], {
      title: 'Introduction to a Treatise',
      text: INTRO,
      place: { kind: 'front' },
      sectionId: fresh.sectionId
    })
    // Key order too: the shelf's file is written from this list.
    expect(JSON.stringify(driver.edits)).toBe(JSON.stringify(galley))
  })

  it('keeps the text exactly as given, and the book prints it a paragraph per blank line', () => {
    const result = added([], { title: 'Introduction', text: INTRO, place: { kind: 'front' } })
    expect(result.section.text).toBe(INTRO)
    const doc = applyEdits(assembleBook(leaves()), result.edits)
    expect(doc.sections).toHaveLength(1)
    const printed = doc.sections[0]!
    expect(printed).toMatchObject({ id: result.section.sectionId, placement: 'front' })
    expect(printed.blocks.map((b) => b.text)).toEqual([
      'The first paragraph of a made-up introduction, over two lines.',
      'The second one.'
    ])
    expect(printed.blocks[1]!.emphasis).toEqual([1])
  })

  it('trims the title it is given, and only that', () => {
    expect(
      added([], { title: '  Introduction ', text: INTRO, place: { kind: 'front' } }).section.title
    ).toBe('Introduction')
  })

  it('leaves the list it was given alone', () => {
    const edits = furnished()
    const before = JSON.stringify(edits)
    added(edits, {
      title: 'Foreword',
      text: 'Words.',
      place: { kind: 'before', sectionId: 'intro' }
    })
    expect(JSON.stringify(edits)).toBe(before)
  })

  it('puts --front and --back last in that matter', () => {
    const front = added(furnished(), {
      title: 'Afterthought',
      text: 'W.',
      place: { kind: 'front' }
    })
    expect(front.order).toEqual(['Before You Begin', 'A Note on This Edition', 'Afterthought'])
    const back = added(furnished(), { title: 'Afterword', text: 'W.', place: { kind: 'back' } })
    expect(back.section.placement).toBe('back')
    expect(printOrder(back.edits, 'back')).toEqual(['Glossary', 'Afterword'])
  })

  it('puts --before and --after beside the section named, in its matter', () => {
    const doc = (edits: BookEdit[]) => applyEdits(assembleBook(leaves()), edits)
    const before = added(furnished(), {
      title: 'Foreword',
      text: 'W.',
      place: { kind: 'before', sectionId: 'intro' }
    })
    expect(doc(before.edits).sections.map((s) => s.title)).toEqual([
      'Foreword',
      'Before You Begin',
      'A Note on This Edition',
      'Glossary'
    ])
    const after = added(furnished(), {
      title: 'A Second Word',
      text: 'W.',
      place: { kind: 'after', sectionId: 'intro' }
    })
    expect(after.order).toEqual(['Before You Begin', 'A Second Word', 'A Note on This Edition'])
    expect(
      doc(after.edits)
        .sections.map((s) => s.title)
        .slice(0, 3)
    ).toEqual(after.order)
    const back = added(furnished(), {
      title: 'Sources',
      text: 'W.',
      place: { kind: 'after', sectionId: 'glossary' }
    })
    expect(back.section.placement).toBe('back')
  })

  it('refuses a title or a text with no words', () => {
    expect(refusal([], { title: '  ', text: INTRO, place: { kind: 'front' } }).why).toMatch(
      /needs a title/u
    )
    expect(
      refusal([], { title: 'Introduction', text: ' \n\n ', place: { kind: 'front' } }).why
    ).toMatch(/empty/u)
  })

  it('refuses a place naming no section, and names the ones there are', () => {
    const why = refusal(furnished(), {
      title: 'Foreword',
      text: 'W.',
      place: { kind: 'before', sectionId: 'preface' }
    }).why
    expect(why).toMatch(/No section `preface` to go before/u)
    expect(why).toMatch(/`intro`, `edition`, `glossary`/u)
  })

  it('refuses an id that is taken, naming the section to replace instead', () => {
    const result = refusal(furnished(), {
      title: 'Introduction',
      text: 'W.',
      place: { kind: 'front' },
      sectionId: 'intro'
    })
    expect(result.existing).toBe('intro')
  })

  it('refuses an id that is not one', () => {
    for (const sectionId of ['my intro', '1st', 'intro/b0', '']) {
      expect(
        refusal([], { title: 'Introduction', text: 'W.', place: { kind: 'front' }, sectionId }).why
      ).toMatch(/cannot name a section/u)
    }
  })

  it('refuses every id the e-book gives a file of its own', () => {
    // Read off the script, so a file the e-book gains is refused too.
    const script = readFileSync(join(process.cwd(), 'scripts', 'epub-of.ts'), 'utf8')
    const font = readFileSync(join(process.cwd(), 'scripts', 'lib', 'epub-house-font.ts'), 'utf8')
    const ids = [...`${script}\n${font}`.matchAll(/<item id="([^"$]+)(\$\{i\})?"/gu)].map((m) =>
      m[2] ? `${m[1]}7` : m[1]!
    )
    expect(ids).toEqual(expect.arrayContaining(['nav', 'title', 'c7', 'img7', 'font-house']))
    for (const sectionId of ids) {
      expect(
        refusal([], { title: 'Introduction', text: 'W.', place: { kind: 'front' }, sectionId }).why,
        sectionId
      ).toMatch(/e-book names a file of its own/u)
    }
    expect(
      added([], { title: 'Introduction', text: 'W.', place: { kind: 'front' }, sectionId: 'intro' })
    ).toBeTruthy()
  })

  it('run twice with the same title and place, makes one section', () => {
    const once = added([], { title: 'Introduction', text: INTRO, place: { kind: 'front' } })
    const twice = refusal(once.edits, {
      title: 'Introduction',
      text: INTRO,
      place: { kind: 'front' }
    })
    expect(twice.existing).toBe(once.section.sectionId)
    // Case and spacing aside, it is the same title.
    expect(
      refusal(once.edits, { title: ' introduction ', text: 'W.', place: { kind: 'front' } })
        .existing
    ).toBe(once.section.sectionId)
    // A galley division left untitled prints as "Introduction" too.
    expect(
      refusal([section({ sectionId: 'blank', title: '' })], {
        title: 'Introduction',
        text: 'W.',
        place: { kind: 'front' }
      }).existing
    ).toBe('blank')
  })

  it('lets the other matter have a section of the same title', () => {
    const front = added([], { title: 'Notes', text: 'W.', place: { kind: 'front' } })
    expect(
      added(front.edits, { title: 'Notes', text: 'W.', place: { kind: 'back' } }).order
    ).toEqual(['Notes'])
  })
})

describe('sectionFromFile: a file as a section holds it', () => {
  const text = (file: string, lines = false): string => {
    const read = sectionFromFile(file, { lines })
    if (!read.ok) throw new Error(read.why)
    return read.text
  }

  it('takes off only the line endings after the last word', () => {
    expect(text('  One,\ntwo.\n\nThree.\r\n\n')).toBe('  One,\ntwo.\n\nThree.')
    expect(text('One.')).toBe('One.')
    expect(text('One.\r\n\r\nTwo.\r\n')).toBe('One.\r\n\r\nTwo.')
  })

  it('refuses several lines with no blank line between them, which would print as one', () => {
    const read = sectionFromFile('The first paragraph.\nThe second.\nThe third.\n')
    expect(read.ok).toBe(false)
    expect(!read.ok && read.why).toMatch(/3 lines and no blank line.*`--lines`/su)
  })

  it('says that one paragraph broken over lines should be joined onto one line', () => {
    const read = sectionFromFile('One made-up paragraph,\nbroken where the editor\nwrapped it.\n')
    expect(read.ok).toBe(false)
    expect(!read.ok && read.why).toMatch(/If it is one paragraph, join its lines onto one line\./u)
  })

  it('with `lines`, makes each line a paragraph, a blank line between them', () => {
    const file = 'The first paragraph, with <i>italic</i>.\r\nThe second.\n\nThe third.\n'
    const stored = text(file, true)
    expect(stored).toBe('The first paragraph, with <i>italic</i>.\n\nThe second.\n\nThe third.')
    const result = added([], { title: 'Introduction', text: stored, place: { kind: 'front' } })
    const doc = applyEdits(assembleBook(leaves()), result.edits)
    expect(doc.sections[0]!.blocks.map((b) => b.text)).toEqual([
      'The first paragraph, with italic.',
      'The second.',
      'The third.'
    ])
  })

  it('refuses a file with no words, either way', () => {
    expect(sectionFromFile(' \n\n').ok).toBe(false)
    expect(sectionFromFile(' \n\n', { lines: true }).ok).toBe(false)
  })
})

describe('withEdit keeps a section where it stands', () => {
  it('amending the introduction leaves it before the edition note', () => {
    const edits = withEdit(furnished(), {
      ...(furnished()[0] as SectionEdit),
      text: 'An amended opening.'
    })
    expect(edits).toHaveLength(furnished().length)
    const doc = applyEdits(assembleBook(leaves()), edits)
    expect(doc.sections.map((s) => s.id)).toEqual(['intro', 'edition', 'glossary'])
    expect(doc.sections[0]!.blocks[0]!.text).toBe('An amended opening.')
  })

  it('still adds a section it has not seen at the end', () => {
    const fresh = section({ sectionId: 'new', text: 'W.' })
    expect(withEdit(furnished(), fresh).at(-1)).toBe(fresh)
  })
})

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
