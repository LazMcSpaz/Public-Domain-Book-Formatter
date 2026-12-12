/**
 * The letters of the house font, part 2 (docs/specs/house-font.md).
 *
 * The house look sets running heads and chapter titles in the house small
 * capitals, so a letter with no small capital prints there as a small letter
 * among capitals, or as a box if the font lacks it. These tests list every
 * letter Libre Caslon Text draws, the Sanskrit letters it lacks and the
 * Russian alphabet, and fail on any without its small capital, unless it is
 * on the list of exclusions below with its reason.
 *
 * Read off disk with fontkit, as the app reads the font. Made-up text only.
 */
import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import fontkit from '@pdf-lib/fontkit'

const HOUSE = fontkit.create(
  readFileSync('public/fonts/libri-vetus-house/LibriVetusHouse-Regular.ttf')
)
const CASLON = fontkit.create(
  readFileSync(
    'node_modules/@expo-google-fonts/libre-caslon-text/400Regular/LibreCaslonText_400Regular.ttf'
  )
)

const hex = (n: number): string => `U+${n.toString(16).toUpperCase().padStart(4, '0')}`
const cp = (ch: string): number => ch.codePointAt(0)!

/**
 * Letters Caslon draws that take no small capital, each with its reason. A
 * letter leaves this list only by getting one.
 */
const NO_SMALL_CAP: Record<number, string> = {
  0x00aa: 'ordinal indicator: a raised letter, and raised letters take no small capital',
  0x00ba: 'ordinal indicator: a raised letter, and raised letters take no small capital',
  0x00b5: 'the micro sign: a unit, not a letter of a word',
  0x0192: 'the florin sign: a currency, and Caslon has no capital to make it from',
  0x02bc: 'a modifier letter (apostrophe): it has no case',
  0x02c6: 'a modifier letter (circumflex): it has no case',
  0x02c7: 'a modifier letter (caron): it has no case',
  0x03bc: 'Greek mu: Greek is set in Cardo, and the house font does not carry it'
}

/** The Sanskrit letters Caslon does not draw, which the house font adds. */
const SANSKRIT = 'ṇṃḷṝḹṁṆṂḶṜḸṀ'

/** The Russian alphabet, 33 capitals and 33 small letters. */
const RUSSIAN_CAPITALS = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ'
const RUSSIAN_SMALL = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя'

/** The glyph a letter turns into under a feature, or null if it stays itself. */
function smallCap(ch: string, feature: 'smcp' | 'c2sc'): string | null {
  const run = HOUSE.layout(ch, [feature])
  if (run.glyphs.length !== 1) return null
  const g = run.glyphs[0]!
  return g.id === HOUSE.glyphForCodePoint(cp(ch)).id ? null : (g.name ?? String(g.id))
}

/** Which features must give a letter a small capital, by its case. */
function wanted(ch: string): ('smcp' | 'c2sc')[] {
  if (/\p{Lu}/u.test(ch)) return ['c2sc']
  if (/\p{Lt}/u.test(ch)) return ['smcp', 'c2sc']
  return ['smcp']
}

function missingSmallCaps(letters: number[]): string[] {
  const missing: string[] = []
  for (const code of letters) {
    const ch = String.fromCodePoint(code)
    if (!HOUSE.hasGlyphForCodePoint(code)) {
      missing.push(`${ch} ${hex(code)}: not in the house font`)
      continue
    }
    for (const feature of wanted(ch)) {
      if (!smallCap(ch, feature)) missing.push(`${ch} ${hex(code)}: none under ${feature}`)
    }
  }
  return missing
}

const caslonLetters = CASLON.characterSet.filter((code) =>
  /\p{L}/u.test(String.fromCodePoint(code))
)

describe('small capitals for every letter Libre Caslon Text draws', () => {
  it('lists the letters it draws', () => {
    // The Sanskrit letters with dots are among them: a heading may carry any.
    for (const ch of 'ḍḥṅṛṣṭāīūśñḌḤṄṚṢṬĀĪŪŚÑ') expect(caslonLetters, ch).toContain(cp(ch))
  })

  it('has a small capital for each, or a reason it has none', () => {
    const letters = caslonLetters.filter((code) => !(code in NO_SMALL_CAP))
    expect(missingSmallCaps(letters)).toEqual([])
  })

  it('keeps no exclusion for a letter Caslon does not draw', () => {
    const stale = Object.keys(NO_SMALL_CAP)
      .map(Number)
      .filter((code) => !caslonLetters.includes(code))
    expect(stale.map(hex)).toEqual([])
  })

  it('sets a heading in Sanskrit as small capitals, letter for letter', () => {
    const word = 'Prāṇāyāma Ṛṣi Śiva'
    const plain = HOUSE.layout(word).glyphs
    const caps = HOUSE.layout(word, ['smcp']).glyphs
    expect(caps.length).toBe(plain.length)
    expect(caps.filter((g) => !g.name?.endsWith('.sc')).map((g) => g.name)).toEqual([
      'P',
      'space',
      'uni1E5A', // Ṛ: a capital, which smcp leaves as it is
      'space',
      'Sacute'
    ])
  })

  it('makes each small capital from the capital, as tall as the others', () => {
    // A small capital made from the small letter stands short of the rest:
    // kra's did, in part 1. Every one is at least as tall as x's.
    const least = HOUSE.layout('x', ['smcp']).glyphs[0]!.bbox.maxY
    const short: string[] = []
    for (const code of HOUSE.characterSet) {
      const ch = String.fromCodePoint(code)
      if (!/\p{L}/u.test(ch)) continue
      for (const feature of ['smcp', 'c2sc'] as const) {
        const run = HOUSE.layout(ch, [feature])
        const g = run.glyphs[0]!
        if (run.glyphs.length !== 1 || !g.name?.endsWith('.sc')) continue
        if (g.bbox.maxY < least - 2) short.push(`${ch} (${g.name}): ${g.bbox.maxY}`)
      }
    }
    expect(short).toEqual([])
  })
})

describe('the Sanskrit letters Caslon lacks', () => {
  it('are drawn, with their small capitals', () => {
    for (const ch of SANSKRIT) expect(CASLON.hasGlyphForCodePoint(cp(ch)), ch).toBe(false)
    expect(missingSmallCaps([...SANSKRIT].map(cp))).toEqual([])
  })

  it('carry their dot below the line and their bar above the letter', () => {
    for (const ch of 'ṇṃḷṝḹṆṂḶṜḸ') {
      const base = HOUSE.glyphForCodePoint(cp(ch.normalize('NFD')[0]!))
      expect(HOUSE.glyphForCodePoint(cp(ch)).bbox.minY, ch).toBeLessThan(base.bbox.minY - 100)
    }
    for (const ch of 'ṝḹṜḸṁṀ') {
      const base = HOUSE.glyphForCodePoint(cp(ch.normalize('NFD')[0]!))
      expect(HOUSE.glyphForCodePoint(cp(ch)).bbox.maxY, ch).toBeGreaterThan(base.bbox.maxY + 50)
    }
  })
})

describe('the Russian alphabet', () => {
  it('has 33 capitals and 33 small letters, each drawn', () => {
    expect([...RUSSIAN_CAPITALS].length).toBe(33)
    expect([...RUSSIAN_SMALL].length).toBe(33)
    const missing = [...RUSSIAN_CAPITALS, ...RUSSIAN_SMALL].filter(
      (ch) =>
        !HOUSE.hasGlyphForCodePoint(cp(ch)) ||
        HOUSE.glyphForCodePoint(cp(ch)).path.toSVG().length === 0
    )
    expect(missing).toEqual([])
  })

  it('gives each letter one small capital, under smcp from the small letter and c2sc from the capital', () => {
    const wrong: string[] = []
    ;[...RUSSIAN_SMALL].forEach((ch, i) => {
      const capital = [...RUSSIAN_CAPITALS][i]!
      const a = smallCap(ch, 'smcp')
      const b = smallCap(capital, 'c2sc')
      if (!a || a !== b) wrong.push(`${ch} ${capital}: ${a} and ${b}`)
    })
    expect(wrong).toEqual([])
  })

  it('sets its small letters at the x-height and its capitals at cap height', () => {
    const xHeight = HOUSE.xHeight
    const capHeight = HOUSE.capHeight
    const off: string[] = []
    for (const ch of RUSSIAN_CAPITALS) {
      const top = HOUSE.glyphForCodePoint(cp(ch)).bbox.maxY
      if (ch !== 'Ё' && ch !== 'Й' && Math.abs(top - capHeight) > 25) off.push(`${ch} ${top}`)
    }
    // б and ф rise above the x-height, as they should; ё and й carry marks.
    for (const ch of RUSSIAN_SMALL) {
      if ('бфёй'.includes(ch)) continue
      const top = HOUSE.glyphForCodePoint(cp(ch)).bbox.maxY
      if (Math.abs(top - xHeight) > 25) off.push(`${ch} ${top}`)
    }
    expect(off).toEqual([])
  })

  it('keeps the seven letters of part 1 exactly as they were', () => {
    // _The People of the Blue Mountains_ prints them; a change of width would
    // move its lines. Each glyph's advance and a fingerprint of its outline.
    const pinned: Record<string, [number, string]> = {
      Т: [754, '95ce4fd54163458d'],
      е: [560, '94ef5523ccaeff93'],
      и: [727, '06794ee12298c4a3'],
      р: [615, '0271f422112cfdfa'],
      ф: [694, '1107bc51153e7a31'],
      н: [727, 'a7a022f65ddcdd30'],
      ы: [864, '22590a5c828947c7']
    }
    for (const [ch, [advance, print]] of Object.entries(pinned)) {
      const g = HOUSE.glyphForCodePoint(cp(ch))
      const got = createHash('sha256').update(g.path.toSVG()).digest('hex').slice(0, 16)
      expect([g.advanceWidth, got], ch).toEqual([advance, print])
    }
  })
})
