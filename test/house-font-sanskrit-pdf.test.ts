/**
 * The Sanskrit letters through the real faces and the real PDF writer
 * (docs/specs/house-font.md, part 2 follow-up): the owner's ruling of 12
 * December 2026, "Switch the Sanskrit letters to the house font." Made-up text.
 */
import { describe, expect, it } from 'vitest'
import { HOUSE_FONT_FAMILY, type FontRef } from '@core/layout'
import { renderPdf } from '@platform/browser/pdf-out'
import { book, caslon, runsOf, set, stubFontFetch, table, textOf } from './fixtures/house-font-pdf'

stubFontFetch()

describe("the Sanskrit letters (the owner's ruling, 12 December 2026)", () => {
  /** The six Libre Caslon Text lacks, and their capitals; Cardo has them all. */
  const LACKED = 'ṇ ṃ ḷ ṝ ḹ ṁ Ṇ Ṃ Ḷ Ṝ Ḹ Ṁ'
  /** Those it draws itself. */
  const OWN = 'ā ī ū ṛ ṭ ḍ ṣ ś ḥ ṅ ñ Ā Ṛ Ṣ Ś'
  const HOUSE: FontRef = { family: HOUSE_FONT_FAMILY, style: 'regular' }
  const words = (letters: string) =>
    letters
      .split(' ')
      .map((l) => `ka${l}ra`)
      .join(' ')

  it('are drawn from the house font in a Caslon book where Caslon lacks them, ahead of Cardo', async () => {
    const fonts = await table(['Libre Caslon Text'])
    for (const l of LACKED.split(' ')) {
      const cp = l.codePointAt(0)!
      expect(fonts.hasGlyph!({ family: 'Libre Caslon Text', style: 'regular' }, cp), l).toBe(false)
      expect(fonts.hasGlyph!({ family: 'Cardo', style: 'regular' }, cp), l).toBe(true)
    }
    const laid = set(book([`Made-up words: ${words(LACKED)}.`]), caslon(), fonts)
    for (const l of LACKED.split(' ')) {
      expect(runsOf(laid).find((r) => r.text === l)?.font, l).toEqual(HOUSE)
    }
    expect(runsOf(laid).some((r) => r.font.family === 'Cardo')).toBe(false)
    const pdf = await renderPdf(laid, fonts)
    expect(pdf.unprintable).toEqual([])
    expect(pdf.embeddedFamilies).not.toContain('Cardo')
    const out = (await textOf(pdf.bytes)).normalize('NFC')
    for (const w of words(LACKED).split(' ')) expect(out, w).toContain(w)
  })

  it('stay in Caslon where Caslon has them, and in a book set in Cardo, in Cardo', async () => {
    const caslonFonts = await table(['Libre Caslon Text'])
    const inCaslon = set(book([`Made-up words: ${words(OWN)}.`]), caslon(), caslonFonts)
    expect(runsOf(inCaslon).some((r) => r.font.family === HOUSE_FONT_FAMILY)).toBe(false)
    const cardo = await table(['Cardo'])
    const all = `${words(LACKED)} ${words(OWN)}`
    const inCardo = set(book([`Made-up words: ${all}.`]), caslon({ bodyFont: 'Cardo' }), cardo)
    expect(runsOf(inCardo).some((r) => r.font.family === HOUSE_FONT_FAMILY)).toBe(false)
  })

  it('set a letter typed with its dot after it as one glyph, whole, and copy it out', async () => {
    const fonts = await table(['Libre Caslon Text'])
    const typed = 'Chandraman\u0323am and Nirva\u0304n\u0323a'
    const laid = set(book([`A made-up line: ${typed}.`]), caslon(), fonts)
    const runs = runsOf(laid)
    // No run starts with a mark: a letter and its mark are never parted.
    for (const r of runs) expect(/^\p{M}/u.test(r.text), r.text).toBe(false)
    expect(runs.find((r) => r.text === 'n\u0323')?.font).toEqual(HOUSE)
    // Caslon has ā, but not a bar typed after a letter, so that pair goes to
    // the house font too, which makes it ā; the letters round it stay.
    expect(runs.find((r) => r.text === 'a\u0304n\u0323')?.font).toEqual(HOUSE)
    expect(runs.find((r) => r.text.includes('Nirv'))?.font.family).toBe('Libre Caslon Text')
    // One glyph, as wide as ṇ.
    expect(fonts.widthOf('n\u0323', HOUSE, 10)).toBeCloseTo(fonts.widthOf('ṇ', HOUSE, 10), 6)
    const pdf = await renderPdf(laid, fonts)
    expect(pdf.unprintable).toEqual([])
    // pdf.js reads a glyph that copies out with a mark as having no width
    // and puts a space after it (it does so after a barred F̄ too); the page
    // itself is drawn without one.
    const out = (await textOf(pdf.bytes)).normalize('NFC').replace(/ /gu, '')
    expect(out).toContain('Chandramaṇam')
    expect(out).toContain('Nirvāṇa')
  })

  it("come from Cardo's bold or italic in a bold, italic or bold italic word; a typed pair does not", async () => {
    // The owner's second ruling of 12 December 2026: the house font is
    // upright and regular only, and in the Glossary's bold headword its ṇ
    // stood lighter than the letters round it.
    const fonts = await table(['Libre Caslon Text'])
    // Cardo's italic lacks ṝ and ḹ: there the house font is tried after it,
    // as it was before the house font drew these letters.
    const ITALIC_LACKS = 'ṝ Ṝ ḹ Ḹ'.split(' ')
    for (const style of ['bold', 'italic'] as const) {
      for (const l of LACKED.split(' ')) {
        const cp = l.codePointAt(0)!
        const cardo = !(style === 'italic' && ITALIC_LACKS.includes(l))
        expect(fonts.hasGlyph!({ family: 'Libre Caslon Text', style }, cp), l).toBe(false)
        expect(fonts.hasGlyph!({ family: 'Cardo', style }, cp), `${l} ${style}`).toBe(cardo)
      }
    }
    // Words 1 to 5: bold, italic, both, a pair typed in bold, and an italic
    // letter Cardo's italic lacks; word 6 plain.
    const text = 'Made-up kaṇra kaḷra kaṃra kan\u0323ra kaḹra kaṇra.'
    const laid = set(book([{ text, strong: [1, 3, 4], emphasis: [2, 3, 5] }]), caslon(), fonts)
    const runs = runsOf(laid)
    const at = (letter: string) => runs.filter((r) => r.text === letter).map((r) => r.font)
    expect(at('ṇ')).toEqual([{ family: 'Cardo', style: 'bold' }, HOUSE])
    expect(at('ḷ')).toEqual([{ family: 'Cardo', style: 'italic' }])
    // Bold italic is set in bold: the engine has no bold italic.
    expect(at('ṃ')).toEqual([{ family: 'Cardo', style: 'bold' }])
    expect(at('n\u0323')).toEqual([HOUSE])
    expect(at('ḹ')).toEqual([HOUSE])
    // The letters round them keep the word's own face and style.
    expect(runs.find((r) => r.text.startsWith('ra') && r.font.style === 'italic')?.font).toEqual({
      family: 'Libre Caslon Text',
      style: 'italic'
    })
    const pdf = await renderPdf(laid, fonts)
    expect(pdf.unprintable).toEqual([])
    expect(pdf.embeddedFamilies).toContain('Cardo')
    const out = (await textOf(pdf.bytes)).normalize('NFC').replace(/ /gu, '')
    expect(out).toContain('Made-upkaṇrakaḷrakaṃrakaṇrakaḹrakaṇra.')
  })

  it('leave Greek and Hebrew in Cardo beside them', async () => {
    const fonts = await table(['Libre Caslon Text'])
    const laid = set(book(['Made-up words: kaṇra λόγος ᾱ שלום.']), caslon(), fonts)
    for (const w of ['λόγος', 'ᾱ', 'שלום']) {
      const run = runsOf(laid).find((r) => r.text.normalize('NFC').includes(w[0]!))
      expect(run?.font.family, w).toBe('Cardo')
    }
    expect(runsOf(laid).find((r) => r.text === 'ṇ')?.font).toEqual(HOUSE)
  })

  it('leave a Caslon book that uses only the letters Caslon has exactly as it was', async () => {
    const text = [`Made-up words with ${words(OWN)} in them, at length. `.repeat(40)]
    const withHouse = await table(['Libre Caslon Text'])
    const without = await table(['Libre Caslon Text'], false)
    const a = set(book(text), caslon({ smallCapsFont: 'EB Garamond' }), withHouse)
    const b = set(book(text), caslon({ smallCapsFont: 'EB Garamond' }), without)
    expect(JSON.stringify(a.pages)).toBe(JSON.stringify(b.pages))
  })
})
