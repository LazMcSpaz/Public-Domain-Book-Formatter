/**
 * `floatPictures` with pictures and plates reached close together
 * (docs/specs/glossary-layout.md). A picture waits for the next page only
 * where nothing else needs that page first: it heads that page, and all that
 * comes up on the page it waited on lands there at the latest. In these books
 * each picture lands within one page of where it lands with the setting off,
 * and every picture stays inside the text block, under no text, in the order
 * of the text.
 *
 * Made-up books, measured with the fixed-width measurer, each walked down the
 * page an entry at a time so every case is met wherever the page ends. The
 * one picture case is `layout-keeps.test.ts`.
 */
import { describe, expect, it } from 'vitest'
import {
  fixedWidthMeasurer,
  layout,
  type ImageItem,
  type LaidOutBook,
  type LaidOutPage,
  type PositionedLine
} from '@core/layout'
import { assembleBook, type BookDocument, type Illustration } from '@core/assemble'
import { defaultStyleProfile } from '@core/style'
import type { StyleProfile } from '@core/model'
import type { TranscribedBlock } from '@core/transcribe'

const measurer = fixedWidthMeasurer(0.5)
const BASE = defaultStyleProfile()
const PROSE =
  'The keeper of the invented archive wrote out every made-up entry by hand and filed it under its letter before the evening bell. '

function run(doc: BookDocument, over: Partial<StyleProfile> = {}): LaidOutBook {
  return layout(doc, { ...BASE, ...over }, measurer, {
    edition: { title: 'An Invented Lexicon', author: 'A Made-up Compiler' }
  })
}

const lines = (p: LaidOutPage): PositionedLine[] =>
  p.items.filter((i): i is PositionedLine => i.kind === 'line' && i.runs.length > 0)
const images = (p: LaidOutPage): ImageItem[] =>
  p.items.filter((i): i is ImageItem => i.kind === 'image')
const textOfLine = (l: PositionedLine): string => l.runs.map((r) => r.text).join(' ')
const textOf = (p: LaidOutPage): string => lines(p).map(textOfLine).join(' · ')
/** The lines of a page's text block, the running head and folio left out. */
const bodyLines = (p: LaidOutPage): PositionedLine[] =>
  lines(p).filter(
    (l) =>
      l.baselinePt >= p.frame.yPt - 0.01 &&
      l.baselinePt <= p.frame.yPt + p.frame.heightPt + 0.01 &&
      !/^\d+$/u.test(textOfLine(l).trim())
  )
/** Every word the body's text prints, in order: captions, heads and folios aside. */
const words = (b: LaidOutBook): string[] =>
  b.pages
    .filter((p) => p.section === 'body')
    .flatMap((p) => bodyLines(p).filter((l) => !textOfLine(l).includes('invented figure')))
    .flatMap((l) => l.runs.map((r) => r.text))

const register = (n: number, from = 0): TranscribedBlock[] =>
  Array.from({ length: n }, (_, k) => ({
    kind: 'paragraph' as const,
    text: `Entry ${from + k} of the register.`
  }))

describe('floatPictures: pictures and plates reached close together', () => {
  type Kind = 'picture' | 'plate'
  /** The `j`th of a list read round, so one number serves every place. */
  const nth = <T>(list: readonly T[], j: number): T => list[j % list.length]!
  /** The entry the `j`th picture is anchored after. */
  const entryOf = (n: number, gaps: readonly number[], j: number): number =>
    n - 1 + Array.from({ length: j }, (_, k) => nth(gaps, k)).reduce((a, b) => a + b, 0)

  /**
   * A chapter of `n` one-line entries, then each of `kinds` in turn, anchored
   * after an entry with `gaps[j]` more entries after it (0: the next shares
   * its place); then long prose, or a short paragraph and the next chapter. A
   * picture is `height` pixels high in a source 600 wide, set three inches
   * wide: 800 is over half the page, so two cannot share one; 300 is a quarter.
   */
  const series = (
    n: number,
    kinds: readonly Kind[],
    gaps: readonly number[],
    heights: readonly number[],
    tail: 'prose' | 'chapter'
  ): BookDocument => {
    const blocks: TranscribedBlock[] = [{ kind: 'heading', text: 'Of Entries', level: 1 }]
    blocks.push(...register(n))
    const illustrations: Illustration[] = []
    kinds.forEach((kind, j) => {
      illustrations.push({
        id: `${kind}-${j}`,
        pageIndex: -1,
        sourceWidth: 600,
        sourceHeight: nth(heights, j),
        caption: 'An invented figure, drawn for this test.',
        anchorAfterBlockId: `p0b${blocks.length - 1}`,
        origin: 'supplied',
        placement: { kind: kind === 'plate' ? 'plate' : 'inline', widthIn: 3 }
      })
      blocks.push(...register(nth(gaps, j), entryOf(n, gaps, j) + 1))
    })
    const pages = [{ pageIndex: 0, role: 'body' as const, uncertain: [], furniture: {}, blocks }]
    if (tail === 'prose') blocks.push({ kind: 'paragraph', text: PROSE.repeat(12) })
    else {
      blocks.push({ kind: 'paragraph', text: PROSE })
      pages.push({
        pageIndex: 1,
        role: 'body',
        uncertain: [],
        furniture: {},
        blocks: [
          { kind: 'heading', text: 'Of Other Entries', level: 1 },
          { kind: 'paragraph', text: PROSE.repeat(6) }
        ]
      })
    }
    return { ...assembleBook(pages), illustrations }
  }

  /** The page each picture is drawn on, by its id. */
  const pageOfPicture = (laid: LaidOutBook, id: string): number =>
    laid.pages.findIndex((p) => images(p).some((i) => i.id === id))
  /** The page the entry a picture is anchored after ends on: its place in the text. */
  const pageOfEntry = (laid: LaidOutBook, k: number): number =>
    laid.pages.findIndex((p) =>
      bodyLines(p).some((l) => textOfLine(l) === `Entry ${k} of the register.`)
    )
  /** How many pages after its place in the text each picture is drawn. */
  const moves = (laid: LaidOutBook, n: number, gaps: readonly number[], ids: readonly string[]) =>
    ids.map((id, j) => pageOfPicture(laid, id) - pageOfEntry(laid, entryOf(n, gaps, j)))

  /** What the setting must keep, case by case: returns whether it moved anything. */
  function walk(kinds: readonly Kind[], gaps: readonly number[], heights: readonly number[]) {
    let floated = 0
    for (const tail of ['prose', 'chapter'] as const) {
      for (let n = 1; n <= 40; n++) {
        const doc = series(n, kinds, gaps, heights, tail)
        const ids = doc.illustrations.map((i) => i.id)
        const off = run(doc)
        const on = run(doc, { floatPictures: true })
        const label = `${kinds.join(',')} gaps=${gaps.join(',')} heights=${heights.join(',')} ${tail} n=${n}`

        // Every picture drawn, once; no word lost.
        expect(on.imagesDropped, label).toEqual([])
        const drawn = on.pages.flatMap((p) =>
          [...images(p)].sort((a, b) => a.yPt - b.yPt).map((i) => i.id)
        )
        expect([...drawn].sort(), label).toEqual([...ids].sort())
        expect(words(on), label).toEqual(words(off))
        const now = moves(on, n, gaps, ids)

        // In the order of the text, but for a picture that fits where it is
        // reached, which goes before a plate still waiting for its leaf, as
        // it does with the setting off.
        ids.forEach((id, j) => {
          for (const earlier of ids.slice(0, j)) {
            if (drawn.indexOf(id) > drawn.indexOf(earlier)) continue
            expect(
              earlier.startsWith('plate') && now[j] === 0,
              `${label}: ${id} before ${earlier}`
            ).toBe(true)
          }
        })

        for (const p of on.pages) {
          for (const image of images(p)) {
            // Inside the text block, never past its foot.
            expect(image.yPt, label).toBeGreaterThanOrEqual(p.frame.yPt - 0.01)
            expect(image.yPt + image.heightPt, label).toBeLessThanOrEqual(
              p.frame.yPt + p.frame.heightPt + 0.01
            )
            // No line of text drawn over it: no baseline inside it, and none
            // just below it whose letters reach up into it.
            for (const line of bodyLines(p)) {
              const top = line.baselinePt - BASE.bodyFontSize * 0.7
              const over =
                line.baselinePt > image.yPt + 0.01 && top < image.yPt + image.heightPt - 0.01
              expect(over, `${label}: "${textOfLine(line)}" over ${image.id}`).toBe(false)
            }
          }
        }

        // A picture the text runs past waited on the page that text is on: it
        // heads the next, and every picture or plate whose entry is on the
        // page it waited on lands on that next page at the latest.
        ids.forEach((id, j) => {
          const waitedOn = pageOfEntry(on, entryOf(n, gaps, j) + 1)
          if (id.startsWith('plate') || waitedOn < 0 || waitedOn >= pageOfPicture(on, id)) return
          expect(pageOfPicture(on, id), `${label} ${id} waited`).toBe(waitedOn + 1)
          ids.forEach((other, k) => {
            if (pageOfEntry(on, entryOf(n, gaps, k)) !== waitedOn) return
            expect(pageOfPicture(on, other), `${label} ${other} with ${id}`).toBeLessThanOrEqual(
              waitedOn + 1
            )
          })
        })
        // In these books, where one or two groups come close together, each
        // picture also lands within one page of where it lands with the
        // setting off. Not always one page from its entry: a wait pulls the
        // text after it forward, so a later picture or plate can fall at the
        // foot of a page, or a plate behind a blank to face a chapter.
        for (const id of ids) {
          const shift = pageOfPicture(on, id) - pageOfPicture(off, id)
          expect(Math.abs(shift), `${label} ${id}`).toBeLessThanOrEqual(1)
        }

        // Never into the next chapter.
        if (tail === 'chapter') {
          const opens = on.pages.findIndex((p) => /other entries/iu.test(textOf(p)))
          for (const id of ids) expect(pageOfPicture(on, id), label).toBeLessThan(opens)
        }
        if (on.pages.map(textOf).join() !== off.pages.map(textOf).join()) floated++
      }
    }
    return floated
  }

  it('two pictures in a row: inside the text block, under no text, in order', () => {
    let floated = 0
    // [0, 2]: the two share a place, with two entries after them.
    for (const gaps of [[0, 2], [1], [2], [15]]) {
      for (const heights of [
        [800, 800],
        [300, 300],
        [800, 300]
      ]) {
        floated += walk(['picture', 'picture'], gaps, heights)
      }
    }
    expect(floated).toBeGreaterThan(20)
  })

  it('the second goes under the first when it fits, the page ending where it was reached', () => {
    // Two entries apart, the second a quarter of a page: the first waits, the
    // text runs on to the second, the page ends there, and both head the next.
    let shared = 0
    for (let n = 1; n <= 40; n++) {
      const laid = run(series(n, ['picture', 'picture'], [2], [800, 300], 'prose'), {
        floatPictures: true
      })
      const first = pageOfPicture(laid, 'picture-0')
      if (first === pageOfPicture(laid, 'picture-1') && first === pageOfEntry(laid, n + 1) + 1) {
        shared++
        expect(textOf(laid.pages[first - 1]!), `n=${n}`).toContain(`Entry ${n + 1} of`)
      }
    }
    expect(shared).toBeGreaterThan(3)
  })

  it('plate, picture, plate, picture: inside the text block, under no text, in order', () => {
    let floated = 0
    for (const gap of [2, 25]) {
      for (const heights of [
        [400, 400],
        [800, 800]
      ]) {
        floated += walk(['plate', 'picture', 'plate', 'picture'], [gap], heights)
      }
    }
    expect(floated).toBeGreaterThan(5)
  })

  it('a picture with a plate a few lines after it: the same', () => {
    // The plate would come up on the page the picture would wait on, and
    // take the page after the one the picture heads: the picture does not wait.
    let floated = 0
    for (const gap of [1, 2, 5, 25]) floated += walk(['picture', 'plate'], [gap], [400, 400])
    expect(floated).toBeGreaterThan(5)
  })

  it('a picture waits only if all that shares the place of the one under it fits there too', () => {
    // The first waits for the second to go under it. A third anchored with
    // the second, too tall to go under both, would take the page after them,
    // two pages from its entry; a plate there would take that leaf.
    let floated = 0
    for (const gap of [1, 2, 3]) {
      for (const heights of [
        [445, 249, 635],
        [600, 200, 700]
      ]) {
        floated += walk(['picture', 'picture', 'picture'], [gap, 0, 6], heights)
      }
      floated += walk(['picture', 'picture', 'plate'], [gap, 0, 6], [445, 249, 800])
    }
    expect(floated).toBeGreaterThan(5)
  })
})
