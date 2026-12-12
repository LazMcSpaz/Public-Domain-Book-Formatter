/**
 * The Libri Vetus House font (docs/specs/house-font.md, part 1).
 *
 * The font is built by `scripts/house-font/build.py` and committed. This
 * test reads the built file the way the app does, through fontkit, and
 * fails if a sign, letter or feature the spec promises is missing: a
 * missing code point is a box on a printed page.
 *
 * Read off disk, so it runs in plain Node. Made-up text only.
 */
import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import fontkit from '@pdf-lib/fontkit'
import { HOUSE_SANSKRIT } from '@core/layout'

const DIR = 'public/fonts/libri-vetus-house'
const FILE = `${DIR}/LibriVetusHouse-Regular.ttf`
const CASLON =
  'node_modules/@expo-google-fonts/libre-caslon-text/400Regular/LibreCaslonText_400Regular.ttf'

/** The signs that print as boxes today (the brief's Part 1 table). */
const SIGNS = [
  0x25b3, 0x26e4, 0x2721, 0x5350, 0x534d, 0x2625, 0x2299, 0x29b6, 0x2715, 0x271a, 0x2720, 0x2ce8,
  0x2228, 0x1308b, 0x0950, 0x27b0, 0x2b2d, 0x20de
]
/** The raised small letters a to z, at their modifier-letter code points. */
const RAISED = [
  0x1d43, 0x1d47, 0x1d9c, 0x1d48, 0x1d49, 0x1da0, 0x1d4d, 0x02b0, 0x2071, 0x02b2, 0x1d4f, 0x02e1,
  0x1d50, 0x207f, 0x1d52, 0x1d56, 0x107a5, 0x02b3, 0x02e2, 0x1d57, 0x1d58, 0x1d5b, 0x02b7, 0x02e3,
  0x02b8, 0x1dbb
]
/** Т е и н р ф ы */
const CYRILLIC = [0x0422, 0x0435, 0x0438, 0x043d, 0x0440, 0x0444, 0x044b]
/** Part 2: the signs that printed in Cardo, ⊕ ⊗ ∴ ∞ Ⅎ ′ →. */
const CARDO_SIGNS = [0x2295, 0x2297, 0x2234, 0x221e, 0x2132, 0x2032, 0x2192]
/** Part 2: the Russian alphabet, А to я and Ё ё. */
const RUSSIAN = [...Array.from({ length: 64 }, (_, i) => 0x0410 + i), 0x0401, 0x0451]
/** Part 2: the Sanskrit letters Libre Caslon Text lacks. */
const SANSKRIT = [...'ṇṃḷṝḹṁṆṂḶṜḸṀ'].map((c) => c.codePointAt(0)!)
const range = (a: string, b: string): number[] =>
  Array.from({ length: b.charCodeAt(0) - a.charCodeAt(0) + 1 }, (_, i) => a.charCodeAt(0) + i)
const LATIN = [...range('A', 'Z'), ...range('a', 'z'), ...range('0', '9')]
const PUNCTUATION = [...' .,;:!?\'"()-&’‘“”–—'].map((c) => c.codePointAt(0)!)
/** The letters and figures the Glossary sets with a bar over them. */
const BARRED = [...'FKMPTVXZ90']

const font = existsSync(FILE) ? fontkit.create(readFileSync(FILE)) : null
const caslon = fontkit.create(readFileSync(CASLON))

const names = (text: string, features?: Record<string, boolean> | string[]) =>
  font!.layout(text, features).glyphs.map((g) => g.name)

describe('the house font file', () => {
  it('is where the app looks for it, with its licence and README', () => {
    expect(existsSync(FILE), FILE).toBe(true)
    expect(existsSync(`${DIR}/OFL.txt`)).toBe(true)
    expect(existsSync(`${DIR}/README.md`)).toBe(true)
  })

  it('is called Libri Vetus House, Regular, with TrueType outlines', () => {
    expect(font!.familyName).toBe('Libri Vetus House')
    expect(font!.subfamilyName).toBe('Regular')
    expect(font!.postscriptName).toBe('LibriVetusHouse-Regular')
    expect(font!.glyphForCodePoint(0x25b3).path.toSVG().length).toBeGreaterThan(0)
  })

  it('has the vertical metrics of Libre Caslon Text, so a fallback never moves a line', () => {
    for (const k of [
      'unitsPerEm',
      'ascent',
      'descent',
      'lineGap',
      'capHeight',
      'xHeight'
    ] as const) {
      expect(font![k], k).toBe(caslon[k])
    }
  })
})

describe('the code points of parts 1 and 2', () => {
  const groups: [string, number[]][] = [
    ['signs', SIGNS],
    ['signs that printed in Cardo', CARDO_SIGNS],
    ['raised letters', RAISED],
    ['Russian letters', CYRILLIC],
    ['letters of the Russian alphabet', RUSSIAN],
    ['Sanskrit letters Caslon lacks', SANSKRIT],
    ['Sanskrit letters the engine sends it (core HOUSE_SANSKRIT)', [...HOUSE_SANSKRIT]],
    ['letters and figures', LATIN],
    ['punctuation', PUNCTUATION],
    ['the combining bar', [0x0304]],
    ['combining dots, below and above', [0x0323, 0x0307]]
  ]
  for (const [what, cps] of groups) {
    it(`draws every one of the ${what}`, () => {
      const missing = cps.filter((cp) => {
        if (!font!.hasGlyphForCodePoint(cp)) return true
        // Space and the combining bar carry no ink of their own in a line.
        if (cp === 0x20) return false
        return font!.glyphForCodePoint(cp).path.toSVG().length === 0
      })
      expect(missing.map((cp) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`)).toEqual([])
    })
  }

  it('reaches the hieroglyph outside the first plane (cmap format 12)', () => {
    expect(font!.glyphForCodePoint(0x1308b).name).toBe('u1308B')
  })

  it('gives the combining bar and dots no advance', () => {
    for (const mark of [0x0304, 0x0323, 0x0307]) {
      expect(font!.glyphForCodePoint(mark).advanceWidth).toBe(0)
    }
  })

  it('maps the lower case to ordinary letters, not to small capitals', () => {
    expect(names('abc')).toEqual(['a', 'b', 'c'])
  })
})

describe('small capitals', () => {
  it('offers smcp and c2sc', () => {
    expect(font!.availableFeatures).toEqual(expect.arrayContaining(['smcp', 'c2sc']))
  })

  it('turns every lower-case letter into its own small capital under smcp', () => {
    const got = names('abcdefghijklmnopqrstuvwxyzæœ&', ['smcp'])
    expect(got).toEqual(
      [...'abcdefghijklmnopqrstuvwxyz', 'ae', 'oe', 'ampersand'].map((n) => `${n}.sc`)
    )
  })

  it('turns capitals into the same small capitals under c2sc', () => {
    expect(names('ÆŒÉÀ', ['c2sc'])).toEqual(['ae.sc', 'oe.sc', 'eacute.sc', 'agrave.sc'])
    expect(names('Made Up', ['c2sc', 'smcp'])).toEqual(
      [...'made', 'space', ...'up'].map((n) => (n === 'space' ? n : `${n}.sc`))
    )
  })

  it('makes small capitals shorter than capitals and taller than the lower case', () => {
    const height = (name: string) => font!.getGlyph(font!.layout(name).glyphs[0].id).bbox.maxY
    const sc = font!.layout('x', ['smcp']).glyphs[0].bbox.maxY
    expect(sc).toBeGreaterThan(height('x'))
    expect(sc).toBeLessThan(height('X'))
  })
})

describe('letters and figures with a bar over them', () => {
  it('sets every capital and figure with U+0304 as its own barred glyph, <letter>.bar', () => {
    // The glyph part 1 drew, the bar centred over the capital: never the
    // font's precomposed letter (Ā) or one put together from a letter and
    // its mark, which the rules for a small letter and its mark make.
    const FIGURES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
    const wrong: string[] = []
    for (const ch of [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789']) {
      const want = /\d/u.test(ch) ? `${FIGURES[Number(ch)]}.bar` : `${ch}.bar`
      const names = font!
        .layout(`${ch}\u0304`, { dlig: false, hlig: false })
        .glyphs.map((g) => g.name)
      if (names.join(' ') !== want) wrong.push(`${ch}: ${names.join(' ')}, not ${want}`)
    }
    expect(wrong).toEqual([])
  })

  for (const ch of BARRED) {
    it(`sets ${ch} with U+0304 as one glyph that copies out as the letter then the mark`, () => {
      const run = font!.layout(`${ch}̄`)
      expect(run.glyphs.length).toBe(1)
      expect(run.glyphs[0].codePoints).toEqual([ch.codePointAt(0), 0x0304])
      const bar = run.glyphs[0].bbox
      const plain = font!.glyphForCodePoint(ch.codePointAt(0)!).bbox
      expect(bar.maxY).toBeGreaterThan(plain.maxY) // the bar stands above the letter
      expect(run.positions[0].xAdvance).toBe(
        font!.glyphForCodePoint(ch.codePointAt(0)!).advanceWidth
      )
    })

    it(`centres the bar over ${ch} by mark positioning when ccmp is off`, () => {
      const run = font!.layout(`${ch}̄`, { ccmp: false })
      expect(run.glyphs.map((g) => g.codePoints[0])).toEqual([ch.codePointAt(0), 0x0304])
      const base = font!.glyphForCodePoint(ch.codePointAt(0)!)
      const mid = (base.bbox.minX + base.bbox.maxX) / 2
      // The bar's own centre sits at x = 0; the mark lands at the base's
      // advance plus its offset, which must bring it over the middle.
      const landed = run.positions[0].xAdvance + run.positions[1].xOffset
      expect(Math.abs(landed - mid)).toBeLessThan(2)
    })
  }
})

describe('a letter typed with its dot or bar after it', () => {
  /**
   * The Sanskrit letters (the owner's ruling, 12 December 2026). The engine
   * sends a Latin letter followed by U+0304, U+0323 or U+0307 to the house
   * font whole (core's isMarkedLetter), and pdf-lib draws the glyphs a layout
   * gives it, ignoring where mark positioning would move a mark: so each pair
   * must come out of the layout as one glyph.
   */
  const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz']
  const PAIRS = LETTERS.flatMap((c) => ['\u0304', '\u0307', '\u0323'].map((m) => c + m))
  const FEATURES = { dlig: false, hlig: false } // as the app lays out text

  it('sets every one as one glyph that copies out as the letter then the mark', () => {
    const wrong: string[] = []
    for (const pair of PAIRS) {
      const run = font!.layout(pair, FEATURES)
      const g = run.glyphs[0]!
      // fontkit keeps the code points of the first call that made a glyph
      // (ṇ itself, or n and its dot), so they are compared as text is.
      const copied = String.fromCodePoint(...g.codePoints).normalize('NFC')
      if (run.glyphs.length !== 1 || g.id === 0 || copied !== pair.normalize('NFC')) {
        wrong.push(`${pair}: ${run.glyphs.map((x) => x.name).join(' ')}`)
      }
    }
    expect(wrong).toEqual([])
  })

  it('makes it the letter the font has where it has one, as wide as the letter', () => {
    const wrong: string[] = []
    for (const pair of PAIRS) {
      if (/^[A-Z0-9]\u0304$/u.test(pair)) continue // a barred capital: its own glyph
      const one = pair.normalize('NFC')
      const g = font!.layout(pair, FEATURES).glyphs[0]!
      const base = font!.glyphForCodePoint(pair.codePointAt(0)!)
      if (one.length === 1 && font!.hasGlyphForCodePoint(one.codePointAt(0)!)) {
        if (g.id !== font!.glyphForCodePoint(one.codePointAt(0)!).id) wrong.push(pair)
      } else if (g.advanceWidth !== base.advanceWidth) {
        wrong.push(`${pair}: ${g.advanceWidth}, not ${base.advanceWidth}`)
      }
    }
    expect(wrong).toEqual([])
  })

  it('puts the dot or bar under or over the letter, not beside it', () => {
    const wrong: string[] = []
    for (const pair of PAIRS) {
      if (/^[A-Z]\u0304$/u.test(pair)) continue // a barred capital: wider than I
      const g = font!.layout(pair, FEATURES).glyphs[0]!
      const below = pair.endsWith('\u0323')
      // A mark over i or j goes on its dotless form, as Caslon's ī does.
      const dotless = below ? undefined : { i: 0x0131, j: 0x0237 }[pair[0]!]
      const base = font!.glyphForCodePoint(dotless ?? pair.codePointAt(0)!).bbox
      const box = g.bbox
      // Taller or deeper than the letter, and centred on it (a bar may be
      // wider than a narrow letter, as Caslon's own over ī).
      if (below ? box.minY >= base.minY : box.maxY <= base.maxY) wrong.push(`${pair}: no mark`)
      const off = (box.minX + box.maxX) / 2 - (base.minX + base.maxX) / 2
      if (Math.abs(off) > 40) wrong.push(`${pair}: beside, by ${off}`)
    }
    expect(wrong).toEqual([])
  })

  it('sets ṝ and ḹ typed with two marks, or with the bar after ṛ and ḷ, as the letter', () => {
    for (const [typed, letter] of [
      ['r\u0323\u0304', 'ṝ'],
      ['ṛ\u0304', 'ṝ'],
      ['R\u0323\u0304', 'Ṝ'],
      ['l\u0323\u0304', 'ḹ'],
      ['ḷ\u0304', 'ḹ'],
      ['L\u0323\u0304', 'Ḹ']
    ] as const) {
      const run = font!.layout(typed, FEATURES)
      expect(
        run.glyphs.map((g) => g.name),
        typed
      ).toEqual([font!.glyphForCodePoint(letter.codePointAt(0)!).name])
    }
  })

  it('numbers its glyphs after every glyph part 2 had, so none a book prints is renumbered', () => {
    // A book embeds the font whole and its pages name glyphs by number. Read
    // from a copy of its own: fontkit keeps every glyph it is asked for, with
    // the code points of that first call, and the other tests read those.
    const own = fontkit.create(readFileSync(FILE))
    const added = /^(?:[A-Za-z]_uni03(?:04|07|23)|uni0307|uni0323)$/u
    let lastOld = 0
    let firstAdded = Infinity
    for (let id = 0; id < own.numGlyphs; id++) {
      if (added.test(own.getGlyph(id).name ?? '')) firstAdded = Math.min(firstAdded, id)
      else lastOld = id
    }
    expect(firstAdded).toBe(lastOld + 1)
  })

  it('turns a typed Sanskrit letter into its small capital under smcp and c2sc', () => {
    for (const [typed, letter, feature] of [
      ['n\u0323', 'ṇ', 'smcp'],
      ['a\u0304', 'ā', 'smcp'],
      ['m\u0307', 'ṁ', 'smcp'],
      ['r\u0323\u0304', 'ṝ', 'smcp'],
      ['N\u0323', 'Ṇ', 'c2sc'],
      ['S\u0323', 'Ṣ', 'c2sc']
    ] as const) {
      const want = names(letter, [feature])
      expect(want[0], letter).toMatch(/\.sc$/u)
      expect(names(typed, [feature]), typed).toEqual(want)
    }
  })
})

describe('the triangle in a square', () => {
  it('sets a triangle followed by U+20DE as one boxed glyph that copies out as both', () => {
    const run = font!.layout('△⃞')
    expect(run.glyphs.length).toBe(1)
    expect(run.glyphs[0].codePoints).toEqual([0x25b3, 0x20de])
  })

  it('gives U+20DE alone no advance, so it closes round the sign before it', () => {
    expect(font!.glyphForCodePoint(0x20de).advanceWidth).toBe(0)
  })
})

describe('a mark after any character', () => {
  /**
   * fontkit, which measures and writes every line, fails inside `layout()`
   * on a base whose mark anchor is missing, where HarfBuzz skips it. With the
   * bar and the box in one lookup, a capital followed by the box (A⃞) or the
   * triangle followed by the bar (△̄) stopped the whole book.
   */
  const FEATURES: Record<string, boolean>[] = [
    { dlig: false, hlig: false }, // as the app lays out text
    { dlig: false, hlig: false, smcp: true }, // and small capitals
    { c2sc: true },
    { ccmp: false } // marks placed by anchors alone
  ]

  it('lays out the bar, the box and the two dots after every character the font draws', () => {
    const failed: string[] = []
    for (const cp of font!.characterSet) {
      for (const mark of [0x0304, 0x20de, 0x0323, 0x0307]) {
        const text = String.fromCodePoint(cp, mark)
        for (const features of FEATURES) {
          try {
            font!.layout(text, features)
          } catch {
            failed.push(`U+${cp.toString(16).toUpperCase()} U+${mark.toString(16).toUpperCase()}`)
          }
        }
      }
    }
    expect([...new Set(failed)]).toEqual([])
  })

  it('leaves a box after a capital, and a bar after the triangle, where they fall', () => {
    // No anchor pairs them, so the mark keeps its own place: no offset.
    for (const text of ['A⃞', '9⃞', '△̄']) {
      const run = font!.layout(text, { ccmp: false })
      expect(run.glyphs.length, text).toBe(2)
      expect(run.positions[1], text).toMatchObject({ xOffset: 0, yOffset: 0 })
    }
  })
})
