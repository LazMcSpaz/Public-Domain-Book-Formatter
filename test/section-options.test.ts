import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error: a plain Node module with no types, shared with drive.mjs.
import { readSectionFile, sectionAddOptions } from '../scripts/lib/section-options.mjs'

/** What `drive.mjs section add` reads off its arguments, and the file it lands. */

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

  it('refuses the id `add`, which would read as the verb', () => {
    expect(() =>
      sectionAddOptions(['--title', 'A', '--front', '--from', 'i.txt', '--id', 'add'])
    ).toThrow(/`add` cannot name a section/u)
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
