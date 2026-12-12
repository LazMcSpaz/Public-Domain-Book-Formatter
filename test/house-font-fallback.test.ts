import { describe, it, expect } from 'vitest'
import {
  faceRuns,
  fixedWidthMeasurer,
  GLYPH_FALLBACK_FAMILY,
  HOUSE_FIRST_SIGNS,
  HOUSE_FONT_FAMILY,
  HOUSE_SANSKRIT,
  houseStretches,
  isBarredCluster,
  isSanskritLetter,
  layout,
  lineFaceRuns,
  type FontRef,
  type TextMeasurer
} from '@core/layout'
import { assembleBook } from '@core/assemble'
import { defaultStyleProfile } from '@core/style'

/**
 * The house font is the third face a character is tried in: the book's face,
 * then Cardo, then the house font (docs/specs/house-font.md). These tests
 * stand three made-up faces in for them, so the order is arithmetic:
 *
 * - the book face draws Latin letters and pointing (below U+0300), so ā ī ū
 *   ñ ś but none of the Sanskrit letters with a dot;
 * - "Cardo" draws all that, Greek and the combining marks, Hebrew, the seven
 *   signs the real Cardo drew before the house font did (⊕ ⊗ ∴ ∞ Ⅎ ′ →), and
 *   every Sanskrit letter, as the real one does;
 * - the house font draws the signs, those seven too, Latin capitals and
 *   figures, the bar and the two dots, the Sanskrit letters, and (like the
 *   real one, which carries the Latin letters) a Greek alpha and, as a trap,
 *   a Hebrew shin.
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
      return (
        codePoint < 0x0400 ||
        (codePoint >= 0x0590 && codePoint <= 0x05ff) ||
        HOUSE_FIRST_SIGNS.includes(codePoint) ||
        HOUSE_SANSKRIT.includes(codePoint)
      )
    }
    if (font.family === HOUSE_FONT_FAMILY) {
      return (
        withHouse &&
        (codePoint === 0x0304 ||
          codePoint === 0x0307 ||
          codePoint === 0x0323 ||
          /[A-Z0-9α△☥\u{1308B}ʳˢᵗש]/u.test(ch) ||
          HOUSE_FIRST_SIGNS.includes(codePoint) ||
          HOUSE_SANSKRIT.includes(codePoint) ||
          codePoint < 0x80)
      )
    }
    return codePoint < 0x0300
  }
}
const has = glyphs(true)
const cut = (word: string, runs: ReturnType<typeof faceRuns>) =>
  runs?.map((r) => [word.slice(r.from, r.to), r.font.family, r.font.style])
const cp = (ch: string): number => ch.codePointAt(0)!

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

describe("the Sanskrit letters (the owner's ruling, 12 December 2026)", () => {
  /** The letters the made-up book face lacks: every one with a dot, and ṝ ḹ. */
  const lacked = HOUSE_SANSKRIT.filter((code) => !has(BOOK, code))

  it('are the IAST letters, small and capital, with ṁ beside ṃ', () => {
    expect(String.fromCodePoint(...HOUSE_SANSKRIT)).toBe('āĀīĪūŪṛṚṝṜḷḶḹḸṃṂṁṀḥḤṅṄñÑṭṬḍḌṇṆśŚṣṢ')
    expect(lacked.length).toBe(24)
  })

  it('go to the house font ahead of Cardo, which can draw them too, when the book face lacks them', () => {
    for (const code of lacked) {
      expect(has(CARDO(), code)).toBe(true)
      const letter = String.fromCodePoint(code)
      const word = `Nirva${letter}a`
      expect(cut(word, faceRuns(word, 0, undefined, BOOK, has)), letter).toEqual([
        ['Nirva', 'Book', 'regular'],
        [letter, HOUSE_FONT_FAMILY, 'regular'],
        ['a', 'Book', 'regular']
      ])
    }
  })

  it('stay in a book face that has them', () => {
    // ā ī ū ñ ś are below U+0300, so the made-up book face draws them.
    expect(faceRuns('Āśrama Sūtra Saññā', 0, undefined, BOOK, has)).toBeNull()
    const bookHasThem = (font: FontRef, cp: number): boolean =>
      font.family === 'Book' ? cp < 0x0300 || HOUSE_SANSKRIT.includes(cp) : has(font, cp)
    expect(faceRuns('Chandramaṇam', 0, undefined, BOOK, bookHasThem)).toBeNull()
    expect(faceRuns('Ṛṣi', 0, undefined, BOOK, bookHasThem)).toBeNull()
  })

  it('stay in Cardo when the house font is not there', () => {
    expect(faceRuns('ṇ', 0, undefined, BOOK, glyphs(false))?.map((r) => r.font)).toEqual([CARDO()])
  })

  it('draw a letter typed with its mark after it whole, from the house font', () => {
    const word = 'Chandraman\u0323am'
    expect(cut(word, faceRuns(word, 0, undefined, BOOK, has))).toEqual([
      ['Chandrama', 'Book', 'regular'],
      ['n\u0323', HOUSE_FONT_FAMILY, 'regular'],
      ['am', 'Book', 'regular']
    ])
    // Every Latin letter with each mark, and ṝ ḹ typed with two.
    const typed = [
      ...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'].flatMap((c) =>
        ['\u0304', '\u0307', '\u0323'].map((m) => c + m)
      ),
      'r\u0323\u0304',
      'L\u0323\u0304',
      'ṛ\u0304',
      'Ḷ\u0304'
    ]
    for (const cluster of typed) {
      expect(isSanskritLetter(cluster), cluster).toBe(true)
      const runs = faceRuns(`(${cluster})`, 0, undefined, BOOK, has)
      expect(cut(`(${cluster})`, runs), cluster).toEqual([
        ['(', 'Book', 'regular'],
        [cluster, HOUSE_FONT_FAMILY, 'regular'],
        [')', 'Book', 'regular']
      ])
    }
  })

  it('never split a letter from its mark, whatever face sets it', () => {
    const word = 'Ra\u0304man\u0323am\u0307r\u0323\u0304'
    const faces: [string, (font: FontRef, cp: number) => boolean][] = [
      ['with the house font', has],
      ['without it', glyphs(false)],
      ['in a face with the marks', (f, cp) => (f.family === 'Book' ? cp < 0x0400 : has(f, cp))]
    ]
    for (const [what, hasGlyph] of faces) {
      for (const font of [BOOK, ITALIC]) {
        const runs = faceRuns(word, 0, undefined, font, hasGlyph) ?? [
          { from: 0, to: word.length, font, scale: 1 }
        ]
        for (const run of runs) {
          expect(/^\p{M}/u.test(word.slice(run.from)), `${what}, ${font.style}`).toBe(false)
        }
      }
    }
  })

  it('draw a letter upright from the one style, in italic and bold text too', () => {
    const BOLD: FontRef = { family: 'Book', style: 'bold' }
    for (const face of [ITALIC, BOLD]) {
      const runs = faceRuns('Nirvaṇa', 0, [{ words: new Set([0]), font: face }], BOOK, has)
      expect(cut('Nirvaṇa', runs)).toEqual([
        ['Nirva', 'Book', face.style],
        ['ṇ', HOUSE_FONT_FAMILY, 'regular'],
        ['a', 'Book', face.style]
      ])
    }
  })

  it('leave Greek and Hebrew in Cardo, though the house font could draw a letter of each', () => {
    expect(has(HOUSE, cp('α')) && has(HOUSE, cp('ש')) && has(HOUSE, 0x0304)).toBe(true)
    expect(faceRuns('α\u0304', 0, undefined, BOOK, has)?.map((r) => r.font)).toEqual([CARDO()])
    expect(faceRuns('שלום', 0, undefined, BOOK, has)?.map((r) => r.font)).toEqual([CARDO()])
    expect(faceRuns('ש', 0, undefined, BOOK, has)?.map((r) => r.font)).toEqual([CARDO()])
    for (const c of ['α\u0304', 'ש', 'λ', 'ā\u0301', 'Ѓ', 'n\u0331', 'n\u0323\u0323']) {
      expect(isSanskritLetter(c), c).toBe(false)
    }
  })

  it('go through a running head the same way', () => {
    expect(lineFaceRuns('The Path of Nirvāṇa', BOOK, has)).toEqual([
      { text: 'The Path of Nirvā', font: BOOK },
      { text: 'ṇ', font: HOUSE },
      { text: 'a', font: BOOK }
    ])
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

  it("the Sanskrit letters a reader's face may lack, and a letter typed with its mark, whole", () => {
    expect(houseStretches('Nirvāṇa and Chandraman\u0323am, Ṛṣi, señor')).toEqual([
      { text: 'Nirvā', house: false },
      { text: 'ṇ', house: true },
      { text: 'a and Chandrama', house: false },
      { text: 'n\u0323', house: true },
      { text: 'am, ', house: false },
      { text: 'Ṛṣ', house: true },
      { text: 'i, señor', house: false }
    ])
  })

  it("leaves ā ī ū ñ ś to the reader's face, which has them", () => {
    expect(houseStretches('Āśrama, Sūtra, Īśvara, Saññā')).toEqual([
      { text: 'Āśrama, Sūtra, Īśvara, Saññā', house: false }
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
