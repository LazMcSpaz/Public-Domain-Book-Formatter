import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * `second --boxes` and `boxsheets` run in the driver's browser, so their
 * rules are tested where they live (`second-options.test.ts`,
 * `box-sheets.test.ts`) and this pins the wiring: the verbs ask those rules,
 * a leaf whose boxes are wanted is read again rather than served from the
 * text cache, and what they write (the lines' text, crops of the print) goes
 * where `workTarget` says, never into this repository. And a scan is named by
 * its own file name on every system: `split('/')` left a Windows path whole,
 * so a reading taken there was filed under a name no other computer gives the
 * same scan.
 */
const driver = readFileSync(new URL('../scripts/drive.mjs', import.meta.url), 'utf8')

function verb(name: string): string {
  const start = driver.indexOf(`\n    ${name}: async (`)
  expect(start, `${name} is a verb in scripts/drive.mjs`).toBeGreaterThan(-1)
  return driver.slice(start, driver.indexOf('\n    },\n', start))
}

describe('second --boxes', () => {
  const second = verb('second')

  it('reads its arguments through lib/second-options.mjs', () => {
    expect(driver).toMatch(/^import \{ secondOptions \} from '\.\/lib\/second-options\.mjs'$/m)
    expect(second).toMatch(/const asked = secondOptions\(args\)/)
  })

  it('reads a cached leaf again when its boxes are wanted', () => {
    expect(second).toMatch(/\[REPO, leaves, tier, layer, boxesOut !== null, rereadCached\]/)
    expect(second).toMatch(/if \(typeof texts\[n\] === 'string' && !rereadCached\)/)
    expect(second).toMatch(/if \(withBoxes\) boxes\[n\] = read\.lines/)
  })

  it('writes the boxes where workTarget says', () => {
    expect(second).toMatch(/await workTarget\('boxes\.json', boxes\)/)
    expect(second).toMatch(/writeFile\(boxesOut, JSON\.stringify\(built\.boxes\)\)/)
  })
})

describe('boxsheets', () => {
  const boxsheets = verb('boxsheets')

  it('asks core for the list, the sheets and every crop', () => {
    expect(boxsheets).toMatch(/witness\.readBoxList\(raw\)/)
    expect(boxsheets).toMatch(/witness\.boxSheets\(numbered, witness\.perSheet\(perArg\)\)/)
    expect(boxsheets).toMatch(/witness\.boxCrop\(i\.entry\.bbox, src\)/)
    expect(boxsheets).toMatch(/witness\.sheetSize\(/)
  })

  it('refuses an unsound list before anything is written', () => {
    const refusal = boxsheets.indexOf('if (plan.problems.length > 0)')
    expect(refusal).toBeGreaterThan(-1)
    expect(refusal).toBeLessThan(boxsheets.indexOf("await workTarget('boxsheets', outDir)"))
  })

  it('writes its sheets where workTarget says, and only there', () => {
    expect(boxsheets).toMatch(/const dir = await workTarget\('boxsheets', outDir\)/)
    expect(boxsheets).toMatch(/writeFile\(file, /)
    expect(boxsheets).toMatch(/const file = resolve\(dir, sheet\.file\)/)
    expect(boxsheets).not.toMatch(/resolve\(REPO, outDir/)
  })

  it('makes its folder only when the first sheet is cut', () => {
    // A call that stops on its first sheet (a box off its leaf, a leaf the
    // book does not have) must leave no empty folder behind.
    const made = boxsheets.indexOf('if (written.length === 0) await mk(dir, { recursive: true })')
    expect(made).toBeGreaterThan(boxsheets.indexOf('dataUrl = await page.evaluate('))
    expect(made).toBeLessThan(boxsheets.indexOf('await writeFile(file, '))
    expect(boxsheets.match(/await mk\(/gu)).toHaveLength(1)
  })

  it('lets go of each leaf before the next is rendered, through core', () => {
    // The order (render, cut, let go, even when a cut fails) is core's
    // `cutLeafByLeaf`, tested in `box-sheets.test.ts`; this pins that the verb
    // hands it the leaves and lets a leaf go by emptying its canvas.
    expect(boxsheets).toMatch(/witness\.cutLeafByLeaf\(items, doc\.numPages, \{/)
    expect(boxsheets).toMatch(/release: \(src\) => \{\s+src\.width = 0\s+src\.height = 0/)
    expect(boxsheets).not.toMatch(/for \(const leaf of /)
  })
})

describe('a scan’s name', () => {
  it('is its own file name, whichever way the path is written', () => {
    expect(driver).not.toMatch(/\.split\('\/'\)\.pop\(\)/)
    expect(driver).toMatch(
      /^import \{ basename, dirname, isAbsolute, resolve \} from 'node:path'$/m
    )
  })
})
