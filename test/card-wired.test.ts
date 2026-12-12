import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * A catalogue card goes up through five doors: the app's save (`pushBook`), a
 * flush of its outbox (`writeCard`), `drive.mjs card`, `scripts/shelf-card.ts`
 * and `scripts/shelf-new-book.ts`. `test/shelf-card.test.ts` and
 * `test/shelf-new-book.test.ts` run the two scripts; the other three run in a
 * browser, so this pins the wiring of all five: each builds the card with
 * core's `catalogueCard` and writes it with core's `cardText`, and none lays
 * one out by hand. Take any link out and this fails, so two doors cannot drift
 * into two layouts and turn every card the other rewrites into a whole diff.
 */
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const DOORS = {
  'scripts/drive.mjs': read('scripts/drive.mjs'),
  'scripts/shelf-card.ts': read('scripts/shelf-card.ts'),
  'scripts/shelf-new-book.ts': read('scripts/shelf-new-book.ts'),
  'src/platform/browser/shelf.ts': read('src/platform/browser/shelf.ts'),
  'src/platform/browser/shelf-outbox.ts': read('src/platform/browser/shelf-outbox.ts'),
  'src/platform/browser/shelf-save.ts': read('src/platform/browser/shelf-save.ts')
}

function cardVerb(): string {
  const driver = DOORS['scripts/drive.mjs']
  const start = driver.indexOf('\n    card: async (')
  expect(start, 'card is a verb in scripts/drive.mjs').toBeGreaterThan(-1)
  return driver.slice(start, driver.indexOf('\n    },\n', start))
}

describe('every door builds and writes the card the same way', () => {
  it('drive.mjs card builds with core and writes core’s text', () => {
    const verb = cardVerb()
    expect(verb).toMatch(/sync\.catalogueCard\(key, json, /)
    expect(verb).toMatch(/cardText: sync\.cardText\(card\)/)
    expect(verb).toMatch(/writeFile\(resolve\(where, 'about\.json'\), built\.cardText\)/)
  })

  it('shelf-card.ts builds with core and writes core’s text', () => {
    const script = DOORS['scripts/shelf-card.ts']
    expect(script).toMatch(/import \{ cardText, catalogueCard \} from '@core\/sync'/)
    expect(script).toMatch(/writeFileSync\(target, cardText\(card\)\)/)
  })

  it('shelf-new-book.ts builds with core and writes core’s text', () => {
    const script = DOORS['scripts/shelf-new-book.ts']
    expect(script).toMatch(/import \{ cardText, catalogueCard \} from '@core\/sync'/)
    expect(script).toMatch(/const card = catalogueCard\(key, json, scan\)/)
    expect(script).toMatch(/writeFileSync\(resolve\(dir, 'about\.json'\), cardText\(card\)\)/)
  })

  it('the app’s save and its outbox write core’s text', () => {
    expect(DOORS['src/platform/browser/shelf.ts']).toMatch(/encode\(cardText\(about\)\)/)
    expect(DOORS['src/platform/browser/shelf-outbox.ts']).toMatch(/encode\(cardText\(card\)\)/)
  })

  it('no door builds a card of its own or lays one out by hand', () => {
    for (const [path, text] of Object.entries(DOORS)) {
      expect(text, path).not.toMatch(/function catalogueCard/)
      expect(text, path).not.toMatch(/JSON\.stringify\((card|about|built\.card)\b/)
    }
  })
})
