import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * `book-files.mjs` writes `introduction.md` from the book's introduction, which
 * is the section named `intro` (core's `introductionSection`, tested in
 * `test/section-list.test.ts`). A foreword added `--before intro` stands first in
 * the front matter and must not be taken for it. The book is made up and its
 * folder is a temporary one, so nothing is written into the repository.
 */

const SCRIPT = fileURLToPath(new URL('../scripts/book-files.mjs', import.meta.url))

function written(sections: object[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'book-files-intro-'))
  writeFileSync(join(dir, 'book.json'), JSON.stringify({ run: { edits: sections } }))
  const ran = spawnSync(process.execPath, [SCRIPT, dir], { encoding: 'utf8' })
  expect(ran.status, ran.stderr).toBe(0)
  return readFileSync(join(dir, 'introduction.md'), 'utf8')
}

const front = (sectionId: string, title: string, text: string) => ({
  kind: 'section',
  sectionId,
  placement: 'front',
  title,
  text
})

describe('book-files.mjs: which section is the introduction', () => {
  it('writes the section named intro, not a foreword placed before it', () => {
    const md = written([
      front('foreword', 'Foreword', 'A made-up foreword.'),
      front('intro', 'Introduction', 'The first made-up paragraph.\n\nThe second.')
    ])
    expect(md).toBe('# Introduction\n\n---\n\nThe first made-up paragraph.\n\nThe second.\n')
  })

  it('writes the first front section when none is named intro', () => {
    const md = written([
      { ...front('glossary', 'Glossary', 'Words.'), placement: 'back' },
      front('introduction', 'Before You Begin', 'A made-up opening.'),
      front('edition', 'A Note', 'A made-up note.')
    ])
    expect(md).toBe('# Before You Begin\n\n---\n\nA made-up opening.\n')
  })
})
