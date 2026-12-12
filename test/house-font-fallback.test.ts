import { describe, it, expect } from 'vitest'
import {
  faceRuns,
  fitRunningHead,
  fixedWidthMeasurer,
  GLYPH_FALLBACK_FAMILY,
  HOUSE_FIRST_SIGNS,
  HOUSE_FONT_FAMILY,
  houseStretches,
  isBarredCluster,
  layout,
  lineFaceRuns,
  type FontRef,
  type LaidOutPage,
  type RuleShape,
  type TextMeasurer,
  type TextRun
} from '@core/layout'
import { assembleBook } from '@core/assemble'
import { defaultStyleProfile } from '@core/style'

/**
 * The house font is the third face a character is tried in: the book's face,
 * then Cardo, then the house font (docs/specs/house-font.md). These tests
 * stand three made-up faces in for them, so the order is arithmetic:
 *
 * - the book face draws Latin letters and pointing (below U+0300);
 * - "Cardo" draws all that, Greek and the combining marks, and the seven
 *   signs the real Cardo drew before the house font did (⊕ ⊗ ∴ ∞ Ⅎ ′ →);
 * - the house font draws the signs, those seven too, Latin capitals and
 *   figures, the bar, and (like the real one, which carries the Latin
 *   letters) a Greek alpha.
 *
 * The alpha is the point of the last test: a character both later faces can
 * draw shows which was tried first.
 */
const BOOK: FontRef = { family: 'Book', style: 'regular' }
const ITALIC: FontRef = { family: 'Book', style: 'italic' }
const CARDO = (style: FontRef['style'] = 'regular'): FontRef => ({
  family: GLYPH_FALLBACK_FAMILY,
  style
})
const HOUSE: FontRef = { family: HOUSE_FONT_FAMILY, style: 'regular' }
const NOBODY = '☃'

function glyphs(withHouse: boolean) {
  return (font: FontRef, codePoint: number): boolean => {
    const ch = String.fromCodePoint(codePoint)
    if (ch === NOBODY) return false
    if (font.family === GLYPH_FALLBACK_FAMILY) {
      return codePoint < 0x0400 || HOUSE_FIRST_SIGNS.includes(codePoint)
    }
    if (font.family === HOUSE_FONT_FAMILY) {
      return (
        withHouse &&
        (codePoint === 0x0304 ||
          /[A-Z0-9α△☥\u{1308B}ʳˢᵗ]/u.test(ch) ||
          HOUSE_FIRST_SIGNS.includes(codePoint) ||
          codePoint < 0x80)
      )
    }
    return codePoint < 0x0300
  }
}
const has = glyphs(true)
const cut = (word: string, runs: ReturnType<typeof faceRuns>) =>
  runs?.map((r) => [word.slice(r.from, r.to), r.font.family, r.font.style])

describe('the fallback order: book face, then Cardo, then the house font', () => {
  it('sets a sign neither the book face nor Cardo has in the house font', () => {
    const word = '(△)'
    expect(cut(word, faceRuns(word, 0, undefined, BOOK, has))).toEqual([
      ['(', 'Book', 'regular'],
      ['△', HOUSE_FONT_FAMILY, 'regular'],
      [')', 'Book', 'regular']
    ])
  })

  it('tries Cardo before the house font, so what Cardo printed stays in Cardo', () => {
    // The house font can draw α too; Cardo is asked first and keeps it.
    expect(faceRuns('α', 0, undefined, BOOK, has)?.map((r) => r.font)).toEqual([CARDO()])
    expect(faceRuns('(α)', 0, undefined, BOOK, has)?.map((r) => r.font)).toEqual([
      BOOK,
      CARDO(),
      BOOK
    ])
  })

  it('reaches the house font beyond the Basic Multilingual Plane', () => {
    const word = '\u{1308B}'
    expect(faceRuns(word, 0, undefined, BOOK, has)).toEqual([
      { from: 0, to: 2, font: HOUSE, scale: 1 }
    ])
  })

  it('draws a sign upright from the one style, whatever the text around it', () => {
    const runs = faceRuns('☥', 0, [{ words: new Set([0]), font: ITALIC }], BOOK, has)
    expect(runs?.map((r) => r.font)).toEqual([HOUSE])
  })

  it('leaves a character no face draws where it was, for the writer to report', () => {
    expect(faceRuns(NOBODY, 0, undefined, BOOK, has)).toEqual([
      { from: 0, to: 1, font: BOOK, scale: 1 }
    ])
  })

  it('without the house font, a sign stays in the book face as before', () => {
    expect(faceRuns('△', 0, undefined, BOOK, glyphs(false))).toEqual([
      { from: 0, to: 1, font: BOOK, scale: 1 }
    ])
  })
})

describe('a capital or figure with a bar over it', () => {
  it('goes to the house font whole, the letter and its bar together', () => {
    const word = '(F̄)'
    expect(cut(word, faceRuns(word, 0, undefined, BOOK, has))).toEqual([
      ['(', 'Book', 'regular'],
      ['F̄', HOUSE_FONT_FAMILY, 'regular'],
      [')', 'Book', 'regular']
    ])
    const number = '9̄0̄0̄'
    expect(cut(number, faceRuns(number, 0, undefined, BOOK, has))).toEqual([
      ['9̄0̄0̄', HOUSE_FONT_FAMILY, 'regular']
    ])
  })

  it('goes there ahead of Cardo, which could draw the pair', () => {
    // The made-up Cardo draws F and the bar both, as the real one does.
    expect(has(CARDO(), 0x46) && has(CARDO(), 0x0304)).toBe(true)
    expect(faceRuns('F̄', 0, undefined, BOOK, has)?.map((r) => r.font)).toEqual([HOUSE])
  })

  it('goes there even when the book face has a bar of its own', () => {
    const bookHasBar = (font: FontRef, cp: number): boolean =>
      font.family === 'Book' ? cp < 0x0300 || cp === 0x0304 : has(font, cp)
    expect(faceRuns('F̄', 0, undefined, BOOK, bookHasBar)?.map((r) => r.font)).toEqual([HOUSE])
  })

  it('keeps the old path when the house font cannot draw it', () => {
    expect(faceRuns('F̄', 0, undefined, BOOK, glyphs(false))?.map((r) => r.font)).toEqual([CARDO()])
    // And changes nothing at all when the measurer cannot say.
    expect(faceRuns('F̄', 0, undefined, BOOK)).toBeNull()
  })

  it('is a capital A to Z or a figure, and nothing else', () => {
    for (const c of ['F̄', 'Z̄', '0̄', '9̄']) expect(isBarredCluster(c), c).toBe(true)
    for (const c of ['ā', 'F', 'F̄̄', 'Ȫ', 'f̄']) expect(isBarredCluster(c), c).toBe(false)
  })
})

describe('a raised small letter', () => {
  /** A book face without the raised letters, as Libre Caslon Text is. */
  const noRaised = (font: FontRef, cp: number): boolean =>
    font.family === 'Book' ? cp < 0x02b0 : has(font, cp)

  it('stays in the book face when that face has it', () => {
    // The made-up book face draws everything below U+0300, ʳ and ˢ included,
    // as EB Garamond draws every raised letter.
    expect(faceRuns('Dʳ', 0, undefined, BOOK, has)).toBeNull()
    expect(faceRuns('Mˢ', 0, undefined, BOOK, has)).toBeNull()
  })

  it('goes to the house font, not Cardo, when the book face lacks it', () => {
    // The made-up Cardo draws ˢ, as the real one does; the house font wins.
    expect(has(CARDO(), 0x02e2)).toBe(true)
    const word = 'Mᵗˢ'
    expect(cut(word, faceRuns(word, 0, undefined, BOOK, noRaised))).toEqual([
      ['M', 'Book', 'regular'],
      ['ᵗˢ', HOUSE_FONT_FAMILY, 'regular']
    ])
    expect(cut('Dʳ', faceRuns('Dʳ', 0, undefined, BOOK, noRaised))).toEqual([
      ['D', 'Book', 'regular'],
      ['ʳ', HOUSE_FONT_FAMILY, 'regular']
    ])
  })

  it('takes the old path when the house font is not there', () => {
    const without = glyphs(false)
    const noBook = (font: FontRef, cp: number): boolean =>
      font.family === 'Book' ? cp < 0x02b0 : without(font, cp)
    expect(faceRuns('ˢ', 0, undefined, BOOK, noBook)?.map((r) => r.font)).toEqual([CARDO()])
    expect(faceRuns('ᵗ', 0, undefined, BOOK, without)).toEqual([
      { from: 0, to: 1, font: BOOK, scale: 1 }
    ])
  })
})

describe('the signs that printed in Cardo (⊕ ⊗ ∴ ∞ Ⅎ ′ →)', () => {
  it('go to the house font ahead of Cardo, which can draw them too, when the book face lacks them', () => {
    for (const code of HOUSE_FIRST_SIGNS) {
      expect(has(CARDO(), code)).toBe(true)
      const sign = String.fromCodePoint(code)
      const word = `(${sign})`
      expect(cut(word, faceRuns(word, 0, undefined, BOOK, has)), sign).toEqual([
        ['(', 'Book', 'regular'],
        [sign, HOUSE_FONT_FAMILY, 'regular'],
        [')', 'Book', 'regular']
      ])
    }
  })

  it('stay in a book face that has them, as a book set in Cardo has', () => {
    const bookHasThem = (font: FontRef, cp: number): boolean =>
      font.family === 'Book' ? cp < 0x0300 || HOUSE_FIRST_SIGNS.includes(cp) : has(font, cp)
    expect(faceRuns('7° 7′', 0, undefined, BOOK, bookHasThem)).toBeNull()
    expect(faceRuns('⊕', 0, undefined, BOOK, bookHasThem)).toBeNull()
  })

  it('stay in Cardo when the house font is not there', () => {
    expect(faceRuns('⊕', 0, undefined, BOOK, glyphs(false))?.map((r) => r.font)).toEqual([CARDO()])
  })

  it('leave Greek in Cardo', () => {
    expect(faceRuns('λόγος', 0, undefined, BOOK, has)?.map((r) => r.font)).toEqual([CARDO()])
  })
})

describe('a line set whole, as a running head is', () => {
  it('is left alone when its own face sets all of it', () => {
    expect(lineFaceRuns('The Hidden Lodge', BOOK, has)).toBeNull()
    // And when the measurer cannot say, as before.
    expect(lineFaceRuns('The Sign △', BOOK)).toBeNull()
  })

  it('sets a sign its face lacks through the fallback, the spaces in its own face', () => {
    expect(lineFaceRuns('Of the Sign △ and α', BOOK, has)).toEqual([
      { text: 'Of the Sign ', font: BOOK },
      { text: '△', font: HOUSE },
      { text: ' and ', font: BOOK },
      { text: 'α', font: CARDO() }
    ])
  })

  it('keeps small capitals on the stretches its own face sets', () => {
    const caps: FontRef = { family: 'Book', style: 'regular', smallCaps: true }
    expect(lineFaceRuns('The Cross ⊕', caps, has)).toEqual([
      { text: 'The Cross ', font: caps },
      { text: '⊕', font: HOUSE }
    ])
  })
})

describe('what the e-book sets in the house font', () => {
  it('the signs that printed in Cardo too', () => {
    expect(houseStretches('a made-up angle of 7° 7′ and a sign ⊕')).toEqual([
      { text: 'a made-up angle of 7° 7', house: false },
      { text: '′', house: true },
      { text: ' and a sign ', house: false },
      { text: '⊕', house: true }
    ])
  })

  it('the signs, raised letters and barred capitals, and nothing around them', () => {
    expect(houseStretches('a △ b F̄ Mʳ 𓂋 Тени ā')).toEqual([
      { text: 'a ', house: false },
      { text: '△', house: true },
      { text: ' b ', house: false },
      { text: 'F̄', house: true },
      { text: ' M', house: false },
      { text: 'ʳ', house: true },
      { text: ' ', house: false },
      { text: '𓂋', house: true },
      { text: ' Тени ā', house: false }
    ])
  })

  it('leaves text with none of them as one stretch', () => {
    expect(houseStretches('Kosmos and μάντεις')).toEqual([
      { text: 'Kosmos and μάντεις', house: false }
    ])
  })
})

describe('a book with none of these characters', () => {
  /**
   * Laid out with the house font and without it, the pages must be the same,
   * line for line. The Greek is the trap: the made-up house font can draw α,
   * so if it were ever tried before Cardo the Greek would change face and the
   * two layouts would part.
   */
  const measurer = (withHouse: boolean): TextMeasurer => ({
    ...fixedWidthMeasurer(0.5),
    // The house face is narrower, so a change of face moves the breaks too.
    widthOf: (text, font, sizePt) =>
      [...text].length * sizePt * (font.family === HOUSE_FONT_FAMILY ? 0.3 : 0.5),
    hasGlyph: glyphs(withHouse)
  })
  // A lone α, as a variable is printed: no other Greek letter in its word
  // pulls it into Cardo, so only the order of the faces decides it.
  const words = 'The sages said τὸ ἀρχαῖον and α of the Kosmos, and wrote it down at length. '
  const doc = assembleBook(
    Array.from({ length: 4 }, (_, i) => ({
      pageIndex: i,
      role: 'body' as const,
      uncertain: [],
      furniture: {},
      blocks: [
        ...(i === 0 ? [{ kind: 'heading' as const, text: 'One', level: 1 }] : []),
        ...Array.from({ length: 6 }, () => ({ kind: 'paragraph' as const, text: words.repeat(4) }))
      ]
    }))
  )
  const profile = defaultStyleProfile()
  const pagesOf = (withHouse: boolean) =>
    JSON.stringify(
      layout(doc, profile, measurer(withHouse), { edition: { title: 'T', author: 'A' } }).pages
    )

  it('lays out identically whether or not the house font is there', () => {
    const without = pagesOf(false)
    expect(without).toContain(GLYPH_FALLBACK_FAMILY)
    expect(pagesOf(true)).toBe(without)
    expect(pagesOf(true)).not.toContain(HOUSE_FONT_FAMILY)
  })
})

describe('a line set outside the text, measured in the face it is drawn in', () => {
  /**
   * The made-up faces at two widths: the house font narrower than the rest,
   * so a sign measured in the wrong face moves what is set round it.
   */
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
