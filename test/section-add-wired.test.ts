import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * A section is made at three doors in the app (the galley, the proof sheet,
 * the notes gate's introduction) and one in the driver (`section add`). The
 * driver's runs in a browser, so this pins the wiring: every door builds the
 * record with core's `newSection` (the driver through `addSection`), and none
 * lays one out by hand, so the app and the driver cannot come to write two
 * different edits. Every form of the verb reads its arguments through
 * `scripts/lib/section-options.mjs`, and `section drop` and the listing go
 * through core too, as does `book-files.mjs` finding the introduction.
 * `test/sections.test.ts` and `test/section-list.test.ts` hold what the functions do;
 * `test/section-options.test.ts` the driver's arguments and file.
 */
const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

function sectionVerb(): string {
  const driver = read('scripts/drive.mjs')
  const start = driver.indexOf('\n    section: async (argv) => {')
  expect(start, 'section is a verb in scripts/drive.mjs').toBeGreaterThan(-1)
  return driver.slice(start, driver.indexOf('\n    },\n', start))
}

describe('every door makes a section the same way', () => {
  it('section add reads its arguments and file through the shared helper', () => {
    const verb = sectionVerb()
    expect(verb).toMatch(/if \(argv\[0\] === 'add'\) \{/u)
    expect(verb).toMatch(/const asked = sectionAddOptions\(argv\.slice\(1\)\)/u)
    expect(verb).toMatch(/await readSectionFile\(resolve\(REPO, asked\.from\), asked\.from\)/u)
  })

  it('section add places the section with core and saves what core returned', () => {
    const verb = sectionVerb()
    expect(verb).toMatch(/editsMod\.addSection\(run\.edits \?\? \[\], \{/u)
    expect(verb).toMatch(/editsMod\.sectionFromFile\(raw, \{ lines: asked\.lines \}\)/u)
    expect(verb).toMatch(/text: read\.text,/u)
    expect(verb).toMatch(/edits: added\.edits\n/u)
  })

  it('section <id> reads its arguments through the shared helper, and no flag by hand', () => {
    const verb = sectionVerb()
    expect(verb).toMatch(/const asked = sectionAmendOptions\(argv\)/u)
    expect(verb).not.toMatch(/argv\.indexOf\(/u)
    expect(verb).not.toMatch(/argv\.includes\(/u)
  })

  it('section <id> --from reads and sets its file as section add does, --lines and all', () => {
    const verb = sectionVerb()
    expect(verb).toMatch(
      /asked\.from !== null \? await readSectionFile\(resolve\(REPO, asked\.from\), asked\.from\) : null/u
    )
    expect(verb).toMatch(/editsMod\.sectionFromFile\(replacement, \{ lines: asked\.lines \}\)/u)
    expect(verb).toMatch(/\[REPO, asked, replacement\]/u)
    expect(verb).not.toMatch(/replace\(\/\\n\+\$\/u, ''\)/u)
  })

  it('section add hands core the id it was given, an empty one included', () => {
    expect(sectionVerb()).toMatch(
      /\.\.\.\(asked\.sectionId !== null \? \{ sectionId: asked\.sectionId \} : \{\}\)/u
    )
  })

  it('section alone lists what core lists, in the order the book reads them', () => {
    expect(sectionVerb()).toMatch(
      /sections: editsMod\.listSections\(run\.edits \?\? \[\]\)\.map\(/u
    )
  })

  it('section drop takes the section out with core and saves what core returned', () => {
    const verb = sectionVerb()
    expect(verb).toMatch(/if \(argv\[0\] === 'drop'\) \{/u)
    expect(verb).toMatch(/const \{ sectionId \} = sectionDropOptions\(argv\.slice\(1\)\)/u)
    expect(verb).toMatch(
      /const dropped = editsMod\.dropSection\(run\.edits \?\? \[\], sectionId\)/u
    )
    expect(verb).toMatch(/if \(!dropped\.ok\) throw new Error/u)
    expect(verb).toMatch(/edits: dropped\.edits\n/u)
  })

  it('book-files.mjs finds the introduction with core', () => {
    const script = read('scripts/book-files.mjs')
    expect(script).toMatch(/const intro = introductionSection\(edits\)/u)
    expect(script).not.toMatch(/sectionId === 'intro'/u)
  })

  it('the app builds every new section with core', () => {
    expect(read('src/app/BookEditor.tsx')).toMatch(
      /onChange\(\[\.\.\.edits, newSection\(placement\)\]\)/u
    )
    expect(read('src/app/ProofSheet.tsx')).toMatch(/newSection\('front'\)/u)
    expect(read('src/app/ProofSheet.tsx')).toMatch(/newSection\('back'\)/u)
    expect(read('src/app/App.tsx')).toMatch(/next\.push\(\s*newSection\('front', \{/u)
  })

  it('no door lays a section out by hand', () => {
    // DevPreview's division is a dev-only sample the galley preview opens with.
    for (const path of [
      'scripts/drive.mjs',
      'src/app/App.tsx',
      'src/app/BookEditor.tsx',
      'src/app/ProofSheet.tsx'
    ]) {
      expect(read(path), path).not.toMatch(/kind: 'section',/u)
      expect(read(path), path).not.toMatch(/function newSection/u)
    }
  })
})
