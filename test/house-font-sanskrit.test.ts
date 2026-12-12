/**
 * The Sanskrit letters and the house font (docs/specs/house-font.md, part 2
 * follow-up): the owner's ruling of 12 December 2026, "Switch the Sanskrit
 * letters to the house font." Measured against the made-up faces in
 * `fixtures/made-up-faces.ts`, so the order of the faces is arithmetic.
 */
import { describe, it, expect } from 'vitest'
import {
  faceRuns,
  HOUSE_FONT_FAMILY,
  HOUSE_SANSKRIT,
  houseStretches,
  isSanskritLetter,
  lineFaceRuns,
  type FontRef
} from '@core/layout'
import { BOOK, CARDO, cp, cut, glyphs, has, HOUSE, ITALIC } from './fixtures/made-up-faces'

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

describe('what the e-book sets in the house font', () => {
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
})
