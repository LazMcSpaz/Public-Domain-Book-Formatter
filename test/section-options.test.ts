import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error: a plain Node module with no types, shared with drive.mjs.
import * as options from '../scripts/lib/section-options.mjs'

const { readSectionFile, sectionAddOptions, sectionAmendOptions, sectionDropOptions } = options

/** What `drive.mjs section` reads off its arguments, and the file it lands. */

describe('section add: the arguments', () => {
  it('reads a title, a place, a file and an id', () => {
    expect(
      sectionAddOptions([
        '--title',
        'Introduction',
        '--front',
        '--from',
        'intro.txt',
        '--id',
        'intro'
      ])
    ).toEqual({
      title: 'Introduction',
      place: { kind: 'front' },
      from: 'intro.txt',
      sectionId: 'intro',
      lines: false
    })
    expect(sectionAddOptions(['--back', '--from', 'a.txt', '--title', 'Afterword'])).toEqual({
      title: 'Afterword',
      place: { kind: 'back' },
      from: 'a.txt',
      sectionId: null,
      lines: false
    })
    expect(
      sectionAddOptions(['--title', 'Foreword', '--before', 'intro', '--from', 'f.txt']).place
    ).toEqual({ kind: 'before', sectionId: 'intro' })
    expect(
      sectionAddOptions(['--title', 'A Word', '--after', 'intro', '--from', 'f.txt']).place
    ).toEqual({ kind: 'after', sectionId: 'intro' })
  })

  it('reads `--lines`, which is not a place', () => {
    const asked = sectionAddOptions(['--title', 'A', '--lines', '--front', '--from', 'i.txt'])
    expect(asked.lines).toBe(true)
    expect(asked.place).toEqual({ kind: 'front' })
    expect(() => sectionAddOptions(['--title', 'A', '--lines', '--from', 'i.txt'])).toThrow(
      /Say where the section goes/u
    )
  })

  it('wants one place, exactly', () => {
    expect(() => sectionAddOptions(['--title', 'Introduction', '--from', 'i.txt'])).toThrow(
      /Say where the section goes/u
    )
    expect(() =>
      sectionAddOptions(['--title', 'Introduction', '--front', '--back', '--from', 'i.txt'])
    ).toThrow(/Say where the section goes/u)
    expect(() =>
      sectionAddOptions(['--title', 'Introduction', '--front', '--after', 'x', '--from', 'i.txt'])
    ).toThrow(/Say where the section goes/u)
  })

  it('wants a title and a file', () => {
    expect(() => sectionAddOptions(['--front', '--from', 'i.txt'])).toThrow(/title/u)
    expect(() => sectionAddOptions(['--title', '  ', '--front', '--from', 'i.txt'])).toThrow(
      /title/u
    )
    expect(() => sectionAddOptions(['--title', 'Introduction', '--front'])).toThrow(/--from/u)
  })

  it('refuses a flag with no value, given twice, or unknown, and a stray word', () => {
    expect(() => sectionAddOptions(['--title', '--front', '--from', 'i.txt'])).toThrow(
      /`--title` needs a value/u
    )
    expect(() => sectionAddOptions(['--title', 'Introduction', '--front', '--from'])).toThrow(
      /`--from` needs a value/u
    )
    expect(() =>
      sectionAddOptions(['--title', 'A', '--title', 'B', '--front', '--from', 'i.txt'])
    ).toThrow(/given twice/u)
    expect(() =>
      sectionAddOptions(['--title', 'A', '--start', '--front', '--from', 'i.txt'])
    ).toThrow(/`--start` is not a flag/u)
    expect(() => sectionAddOptions(['--title', 'A', 'Word', '--front', '--from', 'i.txt'])).toThrow(
      /`Word` belongs to no flag/u
    )
  })

  it('refuses the ids `add` and `drop`, which would read as the verb', () => {
    expect(() =>
      sectionAddOptions(['--title', 'A', '--front', '--from', 'i.txt', '--id', 'add'])
    ).toThrow(/`add` cannot name a section/u)
    expect(() =>
      sectionAddOptions(['--title', 'A', '--front', '--from', 'i.txt', '--id', 'drop'])
    ).toThrow(/`drop` cannot name a section/u)
  })

  it('refuses an empty `--id`, never taking it for no id', () => {
    for (const empty of ['', '  ']) {
      expect(() =>
        sectionAddOptions(['--title', 'A', '--front', '--from', 'i.txt', '--id', empty])
      ).toThrow(/`--id` is empty/u)
    }
    expect(() => sectionAddOptions(['--title', 'A', '--before', '', '--from', 'i.txt'])).toThrow(
      /`--before` is empty/u
    )
  })
})

describe('section <id>: the arguments', () => {
  it('lists the sections when given nothing', () => {
    expect(sectionAmendOptions([])).toEqual({
      sectionId: null,
      from: null,
      was: null,
      now: null,
      lines: false
    })
  })

  it('reads a file, and `--lines` with it', () => {
    expect(sectionAmendOptions(['intro', '--from', 'i.txt'])).toEqual({
      sectionId: 'intro',
      from: 'i.txt',
      was: null,
      now: null,
      lines: false
    })
    expect(sectionAmendOptions(['intro', '--from', 'i.txt', '--lines']).lines).toBe(true)
    expect(sectionAmendOptions(['--lines', '--from', 'i.txt', 'intro'])).toEqual({
      sectionId: 'intro',
      from: 'i.txt',
      was: null,
      now: null,
      lines: true
    })
  })

  it('reads a phrase and what replaces it, which may be nothing', () => {
    expect(sectionAmendOptions(['intro', '--was', 'Eighty', '--now', 'Eighty-one'])).toEqual({
      sectionId: 'intro',
      from: null,
      was: 'Eighty',
      now: 'Eighty-one',
      lines: false
    })
    expect(sectionAmendOptions(['intro', '--was', 'very ', '--now', '']).now).toBe('')
  })

  it('wants a file or a phrase, not both and not neither', () => {
    expect(() => sectionAmendOptions(['intro'])).toThrow(/Give `--from <file>` or `--was/u)
    expect(() =>
      sectionAmendOptions(['intro', '--from', 'i.txt', '--was', 'A', '--now', 'B'])
    ).toThrow(/not both/u)
    expect(() => sectionAmendOptions(['intro', '--was', 'A'])).toThrow(/`--was` needs `--now`/u)
    expect(() => sectionAmendOptions(['intro', '--now', 'B'])).toThrow(/`--now` needs `--was`/u)
    expect(() => sectionAmendOptions(['intro', '--was', '', '--now', 'B'])).toThrow(
      /`--was` is empty/u
    )
    expect(() => sectionAmendOptions(['intro', '--from', ''])).toThrow(/`--from` is empty/u)
  })

  it('takes `--lines` only with a file', () => {
    expect(() => sectionAmendOptions(['intro', '--was', 'A', '--now', 'B', '--lines'])).toThrow(
      /`--lines` is how to read a file/u
    )
    expect(() => sectionAmendOptions(['--lines'])).toThrow(/Name the section first/u)
  })

  it('refuses a misspelt, repeated or valueless flag, and a second word', () => {
    expect(() => sectionAmendOptions(['intro', '--from', 'i.txt', '--line'])).toThrow(
      /`--line` is not a flag of `section`/u
    )
    expect(() => sectionAmendOptions(['intro', '--from', 'a.txt', '--from', 'b.txt'])).toThrow(
      /given twice/u
    )
    expect(() => sectionAmendOptions(['intro', '--from'])).toThrow(/`--from` needs a value/u)
    expect(() => sectionAmendOptions(['intro', 'edition', '--from', 'i.txt'])).toThrow(
      /`edition` belongs to no flag/u
    )
    expect(() => sectionAmendOptions(['--from', 'i.txt'])).toThrow(/Name the section first/u)
  })
})

describe('section drop: the arguments', () => {
  it('takes one section, and nothing else', () => {
    expect(sectionDropOptions(['edition'])).toEqual({ sectionId: 'edition' })
    expect(() => sectionDropOptions([])).toThrow(/Name the one section/u)
    expect(() => sectionDropOptions(['edition', 'intro'])).toThrow(/Name the one section/u)
    expect(() => sectionDropOptions(['edition', '--lines'])).toThrow(
      /`--lines` is not a flag of `section drop`/u
    )
  })
})

describe('section add: the file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'section-file-'))
  const file = (name: string, text: string): string => {
    const path = join(dir, name)
    writeFileSync(path, text)
    return path
  }

  it('gives the text as written, without a byte-order mark', async () => {
    const text = 'A made-up opening.\n\nA second paragraph.\n'
    expect(await readSectionFile(file('plain.txt', text))).toBe(text)
    expect(await readSectionFile(file('marked.txt', `\uFEFF${text}`))).toBe(text)
  })

  it('refuses a file that is not there, a folder, and an empty file', async () => {
    await expect(readSectionFile(join(dir, 'missing.txt'), 'missing.txt')).rejects.toThrow(
      /No file at missing\.txt/u
    )
    await expect(readSectionFile(dir, 'here')).rejects.toThrow(/folder/u)
    await expect(readSectionFile(file('empty.txt', ''), 'empty.txt')).rejects.toThrow(
      /empty\.txt is empty/u
    )
    await expect(readSectionFile(file('blank.txt', ' \n\n\t\n'), 'blank.txt')).rejects.toThrow(
      /is empty/u
    )
    await expect(readSectionFile(file('bom.txt', '\uFEFF\n'), 'bom.txt')).rejects.toThrow(
      /is empty/u
    )
  })
})
