/**
 * Two settings for where a page ends (docs/specs/glossary-layout.md), each off
 * unless a book's design turns it on, because each moves pages:
 *
 * - `floatPictures`: a picture that will not fit at the foot of a page waits,
 *   the text after it fills the page, and the picture opens the next page;
 * - `keepFirstLines`: a paragraph's first line never stands alone at the foot
 *   of a page, even when its last line must not stand alone overleaf either.
 *
 * Made-up books, measured with the fixed-width measurer, so every break is
 * arithmetic. Each fixture walks its paragraph down the page a line at a time,
 * so the case the fault needs is met wherever the page happens to end.
 */
import { describe, expect, it } from 'vitest'
import {
  fixedWidthMeasurer,
  layout,
  leadingFor,
  type ImageItem,
  type LaidOutBook,
  type LaidOutPage,
  type PositionedLine
} from '@core/layout'
import { assembleBook, type BookDocument, type Illustration } from '@core/assemble'
import { DEFAULT_STYLE_PROFILES, defaultStyleProfile, parseHouseLook } from '@core/style'
import { appliedLook, initialState } from '@core/wizard'
import type { StyleProfile } from '@core/model'
import type { TranscribedBlock } from '@core/transcribe'

const measurer = fixedWidthMeasurer(0.5)
const BASE = defaultStyleProfile()
const LEADING = leadingFor(BASE.bodyFontSize)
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
/** How much of the text block a page leaves empty at its foot, in lines. */
const whiteAtFoot = (p: LaidOutPage): number => {
  const last = bodyLines(p).at(-1)
  const lowest = Math.max(
    last?.baselinePt ?? p.frame.yPt,
    ...images(p).map((i) => i.yPt + i.heightPt)
  )
  return (p.frame.yPt + p.frame.heightPt - lowest) / LEADING
}

const register = (n: number, from = 0): TranscribedBlock[] =>
  Array.from({ length: n }, (_, k) => ({
    kind: 'paragraph' as const,
    text: `Entry ${from + k} of the register.`
  }))

describe('the two settings are off unless a book asks for them', () => {
  it('in the default and in every shipped look', () => {
    for (const profile of [BASE, ...DEFAULT_STYLE_PROFILES]) {
      expect(profile.floatPictures, profile.id).toBe(false)
      expect(profile.keepFirstLines, profile.id).toBe(false)
    }
  })
})

describe('a book turns them on through its design answers', () => {
  /** A made-up design, as a book file keeps it under `answers.design`. */
  const DESIGN = { font: 'libre-caslon', trimSize: '7x10', bodyFontSize: '10' }
  const styleOf = (design: Record<string, string | boolean>): StyleProfile =>
    appliedLook({ ...initialState(), styleProfiles: [] }, design).style

  it('as `proof` and the design gate read them', () => {
    const on = styleOf({ ...DESIGN, floatPictures: true, keepFirstLines: true })
    expect([on.floatPictures, on.keepFirstLines]).toEqual([true, true])
    const off = styleOf(DESIGN)
    expect([off.floatPictures, off.keepFirstLines]).toEqual([false, false])
  })

  it('and a house look may name them, as it names any setting a question has', () => {
    const text = JSON.stringify({
      version: 1,
      name: 'A made-up look',
      design: { ...DESIGN, floatPictures: true, keepFirstLines: true }
    })
    expect('look' in parseHouseLook(text)).toBe(true)
  })
})

describe('floatPictures: the text runs on past a picture that will not fit', () => {
  /** Not a plate: two inches high, under the height that makes one. */
  const picture = (anchor: string): Illustration => ({
    id: 'pic',
    pageIndex: -1,
    sourceWidth: 600,
    sourceHeight: 400,
    caption: 'An invented figure, drawn for this test.',
    anchorAfterBlockId: anchor,
    origin: 'supplied',
    placement: { kind: 'inline', widthIn: 3 }
  })

  /** A chapter: `n` one-line entries, the picture after the last, then prose. */
  const walked = (n: number, after: TranscribedBlock[]): BookDocument => {
    const doc = assembleBook([
      {
        pageIndex: 0,
        role: 'body',
        uncertain: [],
        furniture: {},
        blocks: [{ kind: 'heading', text: 'Of Entries', level: 1 }, ...register(n), ...after]
      }
    ])
    return { ...doc, illustrations: [picture(`p0b${n}`)] }
  }
  const anchorPage = (b: LaidOutBook, n: number): number =>
    b.pages.findIndex((p) => textOf(p).includes(`Entry ${n - 1} of`))
  const picturePage = (b: LaidOutBook): number => b.pages.findIndex((p) => images(p).length > 0)
  const LONG = [{ kind: 'paragraph' as const, text: PROSE.repeat(10) }]

  it('without it, a picture that will not fit ends the page short (the fault)', () => {
    const short = [] as number[]
    for (let n = 1; n <= 40; n++) {
      const laid = run(walked(n, LONG))
      const at = anchorPage(laid, n)
      if (picturePage(laid) === at + 1) short.push(whiteAtFoot(laid.pages[at]!))
    }
    expect(Math.max(...short)).toBeGreaterThan(5)
  })

  it('with it, the page fills with the text after, and the picture opens the next', () => {
    let floated = 0
    for (let n = 1; n <= 40; n++) {
      const off = run(walked(n, LONG))
      const laid = run(walked(n, LONG), { floatPictures: true })
      const at = anchorPage(laid, n)
      const pic = picturePage(laid)
      // No word lost or moved: only the picture moved.
      expect(words(laid)).toEqual(words(off))
      if (pic === at) continue // it fitted where it was reached
      floated++
      expect(pic, `n=${n}`).toBe(at + 1)
      // The page it would not fit on is full, bar what the widow and orphan
      // rules keep back; where it had room, that is text from after the
      // picture's anchor.
      expect(whiteAtFoot(laid.pages[at]!), `n=${n}`).toBeLessThan(2)
      if (whiteAtFoot(off.pages[at]!) >= 2) {
        expect(textOf(laid.pages[at]!), `n=${n}`).toContain('keeper of the invented archive')
      }
      // The picture heads the next page, above the text that runs on there.
      const next = laid.pages[pic]!
      const image = images(next)[0]!
      expect(image.yPt, `n=${n}`).toBeLessThan(bodyLines(next)[0]!.baselinePt)
      expect(image.yPt - next.frame.yPt).toBeLessThan(LEADING)
    }
    expect(floated).toBeGreaterThan(5)
  })

  it('never carries a picture into the next chapter', () => {
    // A chapter that ends a few lines after the picture's anchor.
    for (let n = 20; n <= 40; n++) {
      const doc = assembleBook([
        {
          pageIndex: 0,
          role: 'body',
          uncertain: [],
          furniture: {},
          blocks: [
            { kind: 'heading', text: 'Of Entries', level: 1 },
            ...register(n),
            { kind: 'paragraph', text: PROSE }
          ]
        },
        {
          pageIndex: 1,
          role: 'body',
          uncertain: [],
          furniture: {},
          blocks: [
            { kind: 'heading', text: 'Of Other Entries', level: 1 },
            { kind: 'paragraph', text: PROSE.repeat(3) }
          ]
        }
      ])
      const laid = run({ ...doc, illustrations: [picture(`p0b${n}`)] }, { floatPictures: true })
      const opens = laid.pages.findIndex((p) => /other entries/iu.test(textOf(p)))
      const pic = picturePage(laid)
      expect(pic, `n=${n}`).toBeGreaterThanOrEqual(anchorPage(laid, n))
      expect(pic, `n=${n}`).toBeLessThan(opens)
    }
  })

  it('keeps a waiting picture and a plate reached after it in the order of the text', () => {
    let both = 0
    for (let n = 10; n <= 40; n++) {
      const doc = assembleBook([
        {
          pageIndex: 0,
          role: 'body',
          uncertain: [],
          furniture: {},
          blocks: [
            { kind: 'heading', text: 'Of Entries', level: 1 },
            ...register(n),
            ...register(3, n),
            ...LONG
          ]
        }
      ])
      const plate: Illustration = {
        ...picture(`p0b${n + 3}`),
        id: 'plate',
        placement: { kind: 'plate', widthIn: 3 }
      }
      const laid = run(
        { ...doc, illustrations: [picture(`p0b${n}`), plate] },
        { floatPictures: true }
      )
      const at = (id: string): number =>
        laid.pages.findIndex((p) => images(p).some((i) => i.id === id))
      if (at('pic') > anchorPage(laid, n)) both++
      expect(at('pic'), `n=${n}`).toBeLessThan(at('plate'))
    }
    expect(both).toBeGreaterThan(3)
  })

  it('leaves a picture on a leaf of its own to wait as it always did', () => {
    const plate: Illustration = { ...picture('p0b10'), placement: { kind: 'plate', widthIn: 3 } }
    const doc = { ...walked(10, LONG), illustrations: [plate] }
    const off = run(doc)
    const on = run(doc, { floatPictures: true })
    expect(on.pages.map(textOf)).toEqual(off.pages.map(textOf))
  })
})

describe('floatPictures: pictures and plates reached close together', () => {
  type Kind = 'picture' | 'plate'
  /**
   * A chapter of `n` one-line entries, then each of `kinds` in turn, anchored
   * after an entry with `gap` more entries after it; then long prose, or a
   * short paragraph and the next chapter. A picture is `height` pixels high
   * in a source 600 wide, set three inches wide: 800 is over half the page,
   * so two cannot share one; 300 is a quarter.
   */
  const series = (
    n: number,
    kinds: readonly Kind[],
    gap: number,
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
        sourceHeight: heights[j % heights.length]!,
        caption: 'An invented figure, drawn for this test.',
        anchorAfterBlockId: `p0b${blocks.length - 1}`,
        origin: 'supplied',
        placement: { kind: kind === 'plate' ? 'plate' : 'inline', widthIn: 3 }
      })
      blocks.push(...register(gap, n + j * gap))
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
  const moves = (laid: LaidOutBook, n: number, gap: number, ids: readonly string[]): number[] =>
    ids.map((id, j) => pageOfPicture(laid, id) - pageOfEntry(laid, n - 1 + j * gap))

  /** What the setting must keep, case by case: returns whether it moved anything. */
  function walk(kinds: readonly Kind[], gap: number, heights: readonly number[]): number {
    let floated = 0
    for (const tail of ['prose', 'chapter'] as const) {
      for (let n = 1; n <= 40; n++) {
        const doc = series(n, kinds, gap, heights, tail)
        const ids = doc.illustrations.map((i) => i.id)
        const off = run(doc)
        const on = run(doc, { floatPictures: true })
        const label = `${kinds.join(',')} gap=${gap} heights=${heights.join(',')} ${tail} n=${n}`

        // Every picture drawn, once; no word lost.
        expect(on.imagesDropped, label).toEqual([])
        const drawn = on.pages.flatMap((p) =>
          [...images(p)].sort((a, b) => a.yPt - b.yPt).map((i) => i.id)
        )
        expect([...drawn].sort(), label).toEqual([...ids].sort())
        expect(words(on), label).toEqual(words(off))
        const was = moves(off, n, gap, ids)
        const now = moves(on, n, gap, ids)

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

        // One page from its place in the text at most, or as far as the
        // setting off sends it when a plate takes a leaf first.
        now.forEach((m, j) =>
          expect(m, `${label} ${ids[j]}`).toBeLessThanOrEqual(Math.max(1, was[j]!))
        )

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

  it('two pictures in a row: inside the text block, under no text, one page from their entries', () => {
    let floated = 0
    for (const gap of [1, 2, 15]) {
      for (const heights of [
        [800, 800],
        [300, 300],
        [800, 300]
      ]) {
        floated += walk(['picture', 'picture'], gap, heights)
      }
    }
    expect(floated).toBeGreaterThan(20)
  })

  it('the second goes under the first when it fits, the page ending where it was reached', () => {
    // Two entries apart, the second a quarter of a page: the first waits, the
    // text runs on to the second, the page ends there, and both head the next.
    let shared = 0
    for (let n = 1; n <= 40; n++) {
      const laid = run(series(n, ['picture', 'picture'], 2, [800, 300], 'prose'), {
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
        floated += walk(['plate', 'picture', 'plate', 'picture'], gap, heights)
      }
    }
    expect(floated).toBeGreaterThan(5)
  })

  it('a picture with a plate a few lines after it: the same', () => {
    // The plate would come up on the page the picture would wait on, and
    // take the page after the one the picture heads: the picture does not wait.
    let floated = 0
    for (const gap of [1, 2, 5, 25]) floated += walk(['picture', 'plate'], gap, [400, 400])
    expect(floated).toBeGreaterThan(5)
  })
})

describe('keepFirstLines: a paragraph never leaves its first line alone at the foot', () => {
  /** A made-up glossary entry of three lines, its headword first. */
  const ENTRY =
    'Zandorel (Inv.). A made-up term for the hour when the archive closes, given here only so that the entry runs to three lines of type.'

  const walked = (n: number, headed = false): BookDocument =>
    assembleBook([
      {
        pageIndex: 0,
        role: 'body',
        uncertain: [],
        furniture: {},
        blocks: [
          { kind: 'heading', text: 'Of Entries', level: 1 },
          ...register(n),
          ...(headed ? [{ kind: 'heading' as const, text: 'Of the Hour', level: 2 }] : []),
          { kind: 'paragraph', text: ENTRY },
          ...register(30, n)
        ]
      }
    ])

  /** Where the entry's first line fell: the last line of its page, or not. */
  const stranded = (laid: LaidOutBook): boolean => {
    const at = laid.pages.findIndex((p) => textOf(p).includes('Zandorel'))
    const body = bodyLines(laid.pages[at]!)
    return textOfLine(body.at(-1)!).includes('Zandorel')
  }
  /** Whether the entry's last line opens a page alone. */
  const widowed = (laid: LaidOutBook): boolean =>
    laid.pages.some((p) => {
      const body = bodyLines(p)
      return body.length > 1 && textOfLine(body[0]!).endsWith('of type.')
    })
  const headingLast = (laid: LaidOutBook): boolean =>
    laid.pages.some((p) => {
      const last = bodyLines(p).at(-1)
      return last !== undefined && /of the hour/iu.test(textOfLine(last))
    })

  it('is a paragraph of three lines', () => {
    const laid = run(walked(0))
    const page = laid.pages.find((p) => textOf(p).includes('Zandorel'))!
    const at = bodyLines(page).findIndex((l) => textOfLine(l).includes('Zandorel'))
    expect(textOfLine(bodyLines(page)[at + 2]!)).toMatch(/of type\.$/u)
    expect(textOfLine(bodyLines(page)[at + 3]!)).toMatch(/^Entry/u)
  })

  it('without it, the widow rule leaves the first line alone (the fault)', () => {
    const cases = Array.from({ length: 45 }, (_, n) => stranded(run(walked(n))))
    expect(cases.some(Boolean)).toBe(true)
  })

  it('with it, the first line always has company, and no last line stands alone', () => {
    for (let n = 0; n < 45; n++) {
      const laid = run(walked(n), { keepFirstLines: true })
      expect(stranded(laid), `n=${n}`).toBe(false)
      expect(widowed(laid), `n=${n}`).toBe(false)
      expect(words(laid)).toEqual(words(run(walked(n))))
    }
  })

  it('with it, a first line is not left alone by the room kept for a footnote either', () => {
    // The mark in the entry's second line brings a note of three lines with
    // it: three lines free were enough for the entry until the note took its
    // room, which leaves one, the headword's.
    const MARKED = ENTRY.replace('closes,', 'closes,*')
    const NOTE =
      'A made-up note on the closing hour, long enough to run to three lines at the foot of the page, as an invented gloss on an invented word would, given the room.'
    const noted = (n: number): BookDocument =>
      assembleBook([
        {
          pageIndex: 0,
          role: 'body',
          uncertain: [],
          furniture: {},
          blocks: [
            { kind: 'heading', text: 'Of Entries', level: 1 },
            ...register(n),
            { kind: 'paragraph', text: MARKED },
            ...register(40, n),
            { kind: 'footnote', text: NOTE, marker: '*' }
          ]
        }
      ])
    /** The text block's lines, the notes under their rule left out. */
    const above = (p: LaidOutPage): PositionedLine[] => {
      const rule = p.items.find((i) => i.kind === 'rule')
      return bodyLines(p).filter((l) => rule === undefined || l.baselinePt < rule.yPt)
    }
    const alone = (laid: LaidOutBook): boolean =>
      laid.pages.some((p) => {
        const last = above(p).at(-1)
        return last !== undefined && textOfLine(last).startsWith('Zandorel')
      })
    /** The text's words, in order, the notes left out. */
    const textWords = (laid: LaidOutBook): string[] =>
      laid.pages.flatMap((p) => above(p)).flatMap((l) => l.runs.map((r) => r.text))
    /** Whether the note is set under a rule, on the page its mark landed on. */
    const noteSet = (laid: LaidOutBook): boolean =>
      laid.pages.some(
        (p) =>
          p.items.some((i) => i.kind === 'rule') &&
          textOf(p).includes('made-up note') &&
          above(p).some((l) => textOfLine(l).includes('closes,'))
      )

    const off = Array.from({ length: 45 }, (_, n) => alone(run(noted(n))))
    expect(off.some(Boolean)).toBe(true) // the fault, which the note's room makes
    for (let n = 0; n < 45; n++) {
      const laid = run(noted(n), { keepFirstLines: true })
      expect(noteSet(laid), `n=${n}`).toBe(true)
      expect(alone(laid), `n=${n}`).toBe(false)
      expect(textWords(laid), `n=${n}`).toEqual(textWords(run(noted(n))))
    }
  })

  it('with it, a heading over such a paragraph is never left at the foot', () => {
    for (let n = 0; n < 45; n++) {
      const laid = run(walked(n, true), { keepFirstLines: true })
      expect(headingLast(laid), `n=${n}`).toBe(false)
      expect(stranded(laid), `n=${n}`).toBe(false)
    }
  })
})
