/**
 * Made-up pieces for `scripts/writing/prose_lint.py`, the project's copy of
 * the owner's writing skill's script, and the way its tests run it, for
 * `test/prose-lint.test.ts` and `test/prose-lint-files.test.ts`. It needs
 * `python3`, which CI has for `harness/check.py`.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, expect } from 'vitest'

const REPO = fileURLToPath(new URL('../..', import.meta.url))
export const SCRIPT = join(REPO, 'scripts', 'writing', 'prose_lint.py')

/**
 * A temporary folder for one test file, removed after it: `put` writes a
 * made-up file there and gives its path, `lint` runs the script from there.
 */
export function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'prose-lint-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  const put = (name: string, text: string): string => {
    const path = join(dir, name)
    mkdirSync(join(path, '..'), { recursive: true })
    writeFileSync(path, text)
    return path
  }
  const lint = (args: string[]) => {
    const r = spawnSync('python3', ['-I', SCRIPT, ...args], { cwd: dir, encoding: 'utf8' })
    expect(r.error, 'python3 must be on the path').toBeUndefined()
    return { status: r.status, out: r.stdout, err: r.stderr }
  }
  return { dir, put, lint }
}

/** The lines of the ledger of openings that name a piece. */
export function ledger(out: string, name: string): string[] {
  const head = out.split('\n\n').slice(1, 2).join('')
  return head.split('\n').filter((line) => line.slice(2).startsWith(name))
}

// A piece that breaks no rule: varied sentences, a named case, no tidy closer.
export const CLEAN = [
  'Brother Anselm kept his bees in seven straw hives against the south wall of the infirmary garden.',
  'Each spring he counted the queens.',
  'In the wet year of the great flood, when the river rose to the second step of the chapel and',
  'stayed there for nine days, he carried every hive up the ladder into the loft above the bakehouse',
  'and slept beside them on a sack of flour.',
  'The bees lived.',
  'His notes give the weight of honey taken from each hive for twenty years, in a hand that grows',
  'smaller as the columns fill.',
  'Anyone who has kept a hive will know why he wrote the flood year in red ink.'
].join(' ')

// The skill's own example of an opening that restates what was read.
export const RESTATING =
  'The chapter you have just read gives each hour of the day and the night to a planet. ' +
  'It does not say how long one of those hours lasts, and that is what this page supplies.'

export const LANTERN = CLEAN.replace(
  'Each spring he counted the queens.',
  'Each spring he counted the queens by lantern, with a second lantern on the wall and a third lantern in the hive.'
)

export const COUNTED = {
  about: 'Made up for the test.',
  counted: [{ name: 'made-up habit: the lantern', pattern: '\\blanterns?\\b', allowance: 1 }]
}
