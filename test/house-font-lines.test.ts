import { describe, it, expect } from 'vitest'
import {
  fitRunningHead,
  fixedWidthMeasurer,
  GLYPH_FALLBACK_FAMILY,
  HOUSE_FIRST_SIGNS,
  HOUSE_FONT_FAMILY,
  layout,
  type FontRef,
  type LaidOutPage,
  type RuleShape,
  type TextMeasurer,
  type TextRun
} from '@core/layout'
import { assembleBook } from '@core/assemble'
import { defaultStyleProfile } from '@core/style'

/**
 * Lines set outside the text (a running head, the rule under a title, the
 * contents heading) go through the glyph fallback as the text does
 * (docs/specs/house-font.md, part 2), so each is measured in the face it is
 * drawn in. Three made-up faces stand in, as in house-font-fallback.test.ts:
 *
 * - the book face draws Latin letters and pointing (below U+0300);
 * - "Cardo" draws all that, Greek and the seven signs it drew before the
 *   house font did;
 * - the house font draws the signs, the seven too.
 *
 * The house font is narrower than the rest, so a sign measured in the wrong
 * face moves what is set round it. Made-up text.
 */
const BOOK: FontRef = { family: 'Book', style: 'regular' }
const HOUSE: FontRef = { family: HOUSE_FONT_FAMILY, style: 'regular' }
const has = (font: FontRef, codePoint: number): boolean => {
  if (font.family === GLYPH_FALLBACK_FAMILY) {
    return codePoint < 0x0400 || HOUSE_FIRST_SIGNS.includes(codePoint)
  }
  if (font.family === HOUSE_FONT_FAMILY) {
    return codePoint === 0x25b3 || HOUSE_FIRST_SIGNS.includes(codePoint) || codePoint < 0x80
  }
  return codePoint < 0x0300
}

describe('a line set outside the text, measured in the face it is drawn in', () => {
  const narrowHouse: TextMeasurer = {
    ...fixedWidthMeasurer(0.5),
    widthOf: (text, font, sizePt) =>
      [...text].length * sizePt * (font.family === HOUSE_FONT_FAMILY ? 0.3 : 0.5),
    hasGlyph: has
  }
  const drawnEnd = (run: TextRun): number =>
    run.xPt + narrowHouse.widthOf(run.text, run.font, run.sizePt)
  const runsOf = (page: LaidOutPage): TextRun[] =>
    page.items.flatMap((i) => (i.kind === 'line' ? i.runs : []))
  const chapter = (title: string, paragraphs: number) =>
    assembleBook([
      {
        pageIndex: 0,
        role: 'body' as const,
        uncertain: [],
        furniture: {},
        blocks: [
          { kind: 'heading' as const, text: title, level: 1 },
          ...Array.from({ length: paragraphs }, () => ({
            kind: 'paragraph' as const,
            text: 'Made-up words enough to fill a page and run on to the next. '.repeat(6)
          }))
        ]
      }
    ])

  it('fits a running head by its width as drawn, the sign in the house font', () => {
    // Drawn, "The" and its space in the book face and ten signs in the
    // narrower house font come to 50pt; measured all in the book face, 70pt.
    const head = `The ${'△'.repeat(10)}`
    expect(fitRunningHead(head, narrowHouse, BOOK, 10, 60)).toBe(head)
    expect(fitRunningHead(head, narrowHouse, BOOK, 10, 49)).not.toBe(head)
  })

  it('centres a running head with a sign on its drawn width', () => {
    const laid = layout(chapter('The Sign △', 40), defaultStyleProfile(), narrowHouse, {
      edition: { title: 'T', author: 'A' }
    })
    const heads = laid.pages.flatMap((page) =>
      page.items.flatMap((item) =>
        item.kind === 'line' && item.runs.some((r) => r.text === '△') && page.kind === 'body'
          ? [{ page, runs: item.runs }]
          : []
      )
    )
    expect(heads.length).toBeGreaterThan(0)
    for (const { page, runs } of heads) {
      expect(runs.find((r) => r.text === '△')!.font).toEqual(HOUSE)
      const from = runs[0]!.xPt
      const to = drawnEnd(runs[runs.length - 1]!)
      expect((from + to) / 2).toBeCloseTo(page.frame.xPt + page.frame.widthPt / 2, 2)
    }
  })

  it('hangs the rule under a title as wide as the title is drawn', () => {
    const profile = defaultStyleProfile()
    const laid = layout(
      chapter('One', 1),
      {
        ...profile,
        frontMatter: { ...profile.frontMatter, titleBorder: true }
      },
      narrowHouse,
      { edition: { title: 'The Cross ⊕', author: 'A' } }
    )
    const title = laid.pages.find((p) => p.kind === 'title')!
    const runs = runsOf(title)
    const sign = runs.find((r) => r.text === '⊕')!
    expect(sign.font).toEqual(HOUSE)
    const line = runs.filter((r) => r.sizePt === sign.sizePt)
    const drawn = drawnEnd(line[line.length - 1]!) - line[0]!.xPt
    // The heavier of the two rules is the title's; the border's are other weights.
    const rule = title.items.find((i): i is RuleShape => i.kind === 'rule' && i.thicknessPt === 1.4)
    expect(rule).toBeDefined()
    expect(rule!.widthPt).toBeCloseTo(drawn, 6)
  })

  it('draws the contents heading in the faces it was measured in', () => {
    // A titling face with capitals only, as some display faces are: the
    // small letters of "Contents" come from the fallback.
    const titling = (font: FontRef, cp: number): boolean =>
      font.family === 'Titling'
        ? cp < 0x0300 && !/[a-z]/u.test(String.fromCodePoint(cp))
        : has(font, cp)
    const profile = defaultStyleProfile()
    const laid = layout(
      chapter('One', 1),
      {
        ...profile,
        headingFont: 'Titling',
        headingStyle: { ...profile.headingStyle, smallCaps: false }
      },
      { ...narrowHouse, hasGlyph: titling },
      {
        edition: { title: 'T', author: 'A' },
        toc: [{ id: 'one', title: 'One', level: 1, folio: '1' }]
      }
    )
    const contents = laid.pages.find((p) => p.kind === 'contents')!
    const heading = runsOf(contents).filter((r) => /^(C|ontents)$/u.test(r.text))
    expect(heading.map((r) => [r.text, r.font.family])).toEqual([
      ['C', 'Titling'],
      ['ontents', GLYPH_FALLBACK_FAMILY]
    ])
  })
})
