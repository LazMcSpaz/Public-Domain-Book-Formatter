/**
 * The house font through the real font table and the real PDF writer
 * (docs/specs/house-font.md). `fonts.ts` is loaded as the app loads it, with
 * `fetch` answered from disk: the faces the bundler names by `/@fs/…` path and
 * the house font from `public/`, as a browser would fetch it. Made-up text.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  englishHyphenator,
  HOUSE_FONT_FAMILY,
  layout,
  layoutWithToc,
  type LaidOutBook,
  type LayoutEdition
} from '@core/layout'
import { assembleBook, type BookDocument } from '@core/assemble'
import { defaultStyleProfile } from '@core/style'
import type { StyleProfile } from '@core/model'
import { renderPdf } from '@platform/browser/pdf-out'
import type { FontTable } from '@platform/browser/fonts'

const BASE = 'http://shelf.test/app/'
let houseMissing = false

beforeAll(() => {
  vi.stubGlobal('document', { baseURI: BASE })
  vi.stubGlobal('fetch', async (url: string) => {
    // Vite names a bundled face `/@fs/<absolute path>` when `node_modules`
    // lies outside the project (a worktree's link) and `/node_modules/…`,
    // from the project's top, in an ordinary checkout: both are answered.
    let path: string | null = null
    if (url.startsWith('/@fs/')) path = url.slice(4)
    else if (url.startsWith('/')) path = url.slice(1)
    else if (url.startsWith(BASE)) path = `public/${url.slice(BASE.length)}`
    if (!path || (houseMissing && path.includes('libri-vetus-house'))) {
      return { ok: false, arrayBuffer: async () => new ArrayBuffer(0) }
    }
    const bytes = readFileSync(path)
    return { ok: true, arrayBuffer: async () => bytes.buffer.slice(0) }
  })
})
afterAll(() => vi.unstubAllGlobals())

/** A fresh font table: the module caches faces, so it is loaded anew each time. */
async function table(families: string[], withHouse = true): Promise<FontTable> {
  vi.resetModules()
  houseMissing = !withHouse
  const fonts = await import('@platform/browser/fonts')
  return fonts.loadFonts(families)
}

const EDITION: LayoutEdition = { title: 'Signs', author: 'An Invented Author' }
function book(paragraphs: string[], heading = 'Of Signs'): BookDocument {
  return assembleBook([
    {
      pageIndex: 0,
      role: 'body',
      uncertain: [],
      furniture: {},
      blocks: [
        { kind: 'heading', text: heading, level: 1 },
        ...paragraphs.map((text) => ({ kind: 'paragraph' as const, text }))
      ]
    }
  ])
}
function caslon(patch: Partial<StyleProfile> = {}): StyleProfile {
  const base = defaultStyleProfile()
  return {
    ...base,
    bodyFont: 'Libre Caslon Text',
    headingFont: 'Libre Caslon Text',
    runningHeadStyle: 'smallCaps',
    headingStyle: { ...base.headingStyle, smallCaps: true },
    ...patch
  }
}
const set = (doc: BookDocument, profile: StyleProfile, fonts: FontTable): LaidOutBook =>
  layout(doc, profile, fonts, { edition: EDITION, hyphenate: englishHyphenator() })
const runsOf = (laid: LaidOutBook) =>
  laid.pages.flatMap((p) => p.items.flatMap((i) => (i.kind === 'line' ? i.runs : [])))

async function textOf(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise
  let all = ''
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent()
    all += content.items.map((i) => ('str' in i ? i.str : '')).join('') + '\n'
  }
  return all
}

const SIGNS = '△ ⛤ ✡ 卐 卍 ☥ ⊙ ⦶ ✕ ✚ ✠ ⳨ ∨ 𓂋 ॐ ➰ ⬭ ⃞'

describe('the house font in the font table', () => {
  it('loads with every book, and answers for the signs', async () => {
    const fonts = await table(['Libre Caslon Text'])
    expect(fonts.hasGlyph!({ family: HOUSE_FONT_FAMILY, style: 'regular' }, 0x25b3)).toBe(true)
    // One file serves every style.
    expect(fonts.hasGlyph!({ family: HOUSE_FONT_FAMILY, style: 'italic' }, 0x1308b)).toBe(true)
    expect(fonts.hasSmallCaps(HOUSE_FONT_FAMILY)).toBe(true)
    expect(fonts.substitutions.size).toBe(0)
  })

  it('matches its small capitals to the text by the x-height they were drawn for', async () => {
    const fonts = await table(['Libre Caslon Text', HOUSE_FONT_FAMILY, 'EB Garamond'])
    // Drawn for Libre Caslon Text, so set beside it at their own size.
    expect(fonts.smallCapScale!('Libre Caslon Text', HOUSE_FONT_FAMILY)).toBe(1)
    // Borrowed from EB Garamond, they are still raised to the text's lower case.
    expect(fonts.smallCapScale!('Libre Caslon Text', 'EB Garamond')).toBeGreaterThan(1.1)
  })

  it('missing, draws nothing and stands in for nothing', async () => {
    const fonts = await table(['Libre Caslon Text'], false)
    expect(fonts.hasGlyph!({ family: HOUSE_FONT_FAMILY, style: 'regular' }, 0x25b3)).toBe(false)
    expect(fonts.hasSmallCaps(HOUSE_FONT_FAMILY)).toBe(false)
    expect(fonts.substitutions.size).toBe(0)
  })
})

describe('a page of signs, written to a PDF', () => {
  const text = [
    `The signs: ${SIGNS}.`,
    'A numeral F̄ and a figure 9̄0̄0̄ with bars, and Mʳ with ᵗ raised, and Mᵗˢ.'
  ]
  let laid: LaidOutBook
  let fonts: FontTable
  let pdf: Awaited<ReturnType<typeof renderPdf>>
  beforeAll(async () => {
    fonts = await table(['Libre Caslon Text'])
    laid = set(book(text), caslon(), fonts)
    pdf = await renderPdf(laid, fonts)
  })

  it('prints every sign: the unprintable report is empty', () => {
    expect(pdf.unprintable).toEqual([])
    expect(pdf.embeddedFamilies).toContain(HOUSE_FONT_FAMILY)
  })

  it('draws each sign from the house font, upright', () => {
    for (const sign of SIGNS.split(' ')) {
      const run = runsOf(laid).find((r) => r.text.includes(sign))
      expect(run?.font, sign).toEqual({ family: HOUSE_FONT_FAMILY, style: 'regular' })
    }
  })

  it('sets a raised "ts" from the house font alone', () => {
    const run = runsOf(laid).find((r) => r.text === 'ᵗˢ')
    expect(run?.font).toEqual({ family: HOUSE_FONT_FAMILY, style: 'regular' })
  })

  it('sets a barred letter as one glyph, at the body size, as wide as the letter', () => {
    const run = runsOf(laid).find((r) => r.text === 'F̄')!
    expect(run.font.family).toBe(HOUSE_FONT_FAMILY)
    expect(run.sizePt).toBe(caslon().bodyFontSize)
    const ref = { family: HOUSE_FONT_FAMILY, style: 'regular' as const }
    expect(fonts.widthOf('F̄', ref, 10)).toBeCloseTo(
      fonts.widthOf('F', { family: 'Libre Caslon Text', style: 'regular' }, 10),
      6
    )
  })

  it('copies out as the letters and their marks, the hieroglyph included', async () => {
    const out = (await textOf(pdf.bytes)).normalize('NFD')
    expect(out).toContain('F̄')
    expect(out).toContain('9̄0̄0̄')
    for (const sign of SIGNS.split(' ')) expect(out.normalize('NFC'), sign).toContain(sign)
  })

  it('prints a sign in a running head from the house font', async () => {
    // Part 1 left heads outside the fallback, so the sign printed as a box
    // there; part 2 sends them through it (docs/specs/house-font.md).
    const doc = book(['Words enough to need a second page. '.repeat(400)], 'The Sign △')
    const laid = set(doc, caslon({ runningHeadStyle: 'plain' }), fonts)
    const headed = await renderPdf(laid, fonts)
    expect(headed.unprintable).toEqual([])
    const sign = runsOf(laid).filter((r) => r.text === '△')
    expect(sign.length).toBeGreaterThan(1) // the heading, and the head over the page after
    for (const r of sign) expect(r.font).toEqual({ family: HOUSE_FONT_FAMILY, style: 'regular' })
  })

  it('prints a sign on the title page from the house font', async () => {
    const laid = layout(book(['Plain words.']), caslon(), fonts, {
      edition: { title: 'The Cross ⊕ and the Sign △', author: 'An Invented Author' },
      hyphenate: englishHyphenator()
    })
    const titled = await renderPdf(laid, fonts)
    expect(titled.unprintable).toEqual([])
    const title = laid.pages.find((p) => p.kind === 'title')!
    const runs = title.items.flatMap((i) => (i.kind === 'line' ? i.runs : []))
    for (const sign of ['⊕', '△']) {
      expect(runs.find((r) => r.text === sign)?.font, sign).toEqual({
        family: HOUSE_FONT_FAMILY,
        style: 'regular'
      })
    }
  })

  it('names a character no face can draw, once', async () => {
    const lost = await renderPdf(set(book(['A snowman ☃ and △.']), caslon(), fonts), fonts)
    expect(lost.unprintable).toEqual(['☃ U+2603 in LibreCaslonText-Regular'])
  })
})

describe('the contents and the copyright page, through the fallback', () => {
  const HOUSE = { family: HOUSE_FONT_FAMILY, style: 'regular' }
  /** A made-up book of two chapters, each opening its own leaf. */
  const chapters = (titles: string[]): BookDocument =>
    assembleBook(
      titles.map((title, i) => ({
        pageIndex: i,
        role: 'body' as const,
        uncertain: [],
        furniture: {},
        blocks: [
          { kind: 'heading' as const, text: title, level: 1 },
          { kind: 'paragraph' as const, text: 'Made-up words under an invented chapter.' }
        ]
      }))
    )
  const runsOn = (laid: LaidOutBook, kind: string) =>
    laid.pages
      .filter((p) => p.kind === kind)
      .flatMap((p) => p.items.flatMap((i) => (i.kind === 'line' ? i.runs : [])))
  let fonts: FontTable
  beforeAll(async () => {
    fonts = await table(['Libre Caslon Text'])
  })

  it('prints a sign in a chapter title on the contents page from the house font', async () => {
    const doc = chapters(['Of the Cross ⊕', 'Of Plain Things'])
    const laid = layoutWithToc(doc, caslon(), fonts, {
      edition: EDITION,
      hyphenate: englishHyphenator()
    })
    const contents = runsOn(laid, 'contents')
    expect(contents.some((r) => r.text.includes('Plain'))).toBe(true)
    expect(contents.find((r) => r.text.includes('⊕'))?.font).toEqual(HOUSE)
    expect((await renderPdf(laid, fonts)).unprintable).toEqual([])
  })

  it('prints a sign in a number line, a title and a description from the house font', async () => {
    // A descriptive contents sets each of the three in its own call, so each
    // carries a sign of its own.
    const laid = layout(chapters(['Of the Cross ⊕', 'Of Plain Things']), caslon(), fonts, {
      edition: EDITION,
      hyphenate: englishHyphenator(),
      toc: [
        {
          id: 'one',
          label: 'Part △',
          title: 'Of the Cross ⊕',
          level: 1,
          folio: '1',
          synopsis: 'An invented description with the point in the circle ⊙ in it.'
        },
        {
          id: 'two',
          label: 'Part Two',
          title: 'Of Plain Things',
          level: 1,
          folio: '3',
          synopsis: 'Plain made-up words.'
        }
      ]
    })
    const contents = runsOn(laid, 'contents')
    for (const sign of ['△', '⊕', '⊙']) {
      expect(contents.find((r) => r.text.includes(sign))?.font, sign).toEqual(HOUSE)
    }
    expect((await renderPdf(laid, fonts)).unprintable).toEqual([])
  })

  it('prints a sign in an imprint line on the copyright page from the house font', async () => {
    const laid = layout(book(['Plain words.']), caslon(), fonts, {
      edition: { ...EDITION, imprint: 'The Invented Press at the Sign ⊕' },
      hyphenate: englishHyphenator()
    })
    const copyright = runsOn(laid, 'copyright')
    expect(copyright.some((r) => r.text.includes('Invented'))).toBe(true)
    expect(copyright.find((r) => r.text.includes('⊕'))?.font).toEqual(HOUSE)
    expect((await renderPdf(laid, fonts)).unprintable).toEqual([])
  })
})

describe('the signs that printed in Cardo', () => {
  const SEVEN = '⊕ ⊗ ∴ ∞ Ⅎ ′ →'

  it('are drawn from the house font in a Caslon book, ahead of Cardo', async () => {
    const fonts = await table(['Libre Caslon Text'])
    const laid = set(book([`Seven signs: ${SEVEN}.`]), caslon(), fonts)
    for (const sign of SEVEN.split(' ')) {
      const run = runsOf(laid).find((r) => r.text.includes(sign))
      expect(run?.font, sign).toEqual({ family: HOUSE_FONT_FAMILY, style: 'regular' })
    }
    const pdf = await renderPdf(laid, fonts)
    expect(pdf.unprintable).toEqual([])
    const out = (await textOf(pdf.bytes)).normalize('NFC')
    for (const sign of SEVEN.split(' ')) expect(out, sign).toContain(sign)
  })

  it('stay in Cardo in a book set in Cardo, which has them', async () => {
    const fonts = await table(['Cardo'])
    const laid = set(book([`Seven signs: ${SEVEN}.`]), caslon({ bodyFont: 'Cardo' }), fonts)
    expect(runsOf(laid).some((r) => r.font.family === HOUSE_FONT_FAMILY)).toBe(false)
  })
})

describe("the Sanskrit letters (the owner's ruling, 12 December 2026)", () => {
  /** The six Libre Caslon Text lacks, and their capitals; Cardo has them all. */
  const LACKED = 'ṇ ṃ ḷ ṝ ḹ ṁ Ṇ Ṃ Ḷ Ṝ Ḹ Ṁ'
  /** Those it draws itself. */
  const OWN = 'ā ī ū ṛ ṭ ḍ ṣ ś ḥ ṅ ñ Ā Ṛ Ṣ Ś'
  const HOUSE = { family: HOUSE_FONT_FAMILY, style: 'regular' }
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

describe('a book with none of these characters', () => {
  const plain = ['Plain words, and Greek: λόγος and ψυχή, set as they always were.'.repeat(30)]

  it('lays out identically with or without the house font, and never embeds it', async () => {
    const withHouse = await table(['Libre Caslon Text'])
    const a = set(book(plain), caslon({ smallCapsFont: 'EB Garamond' }), withHouse)
    const without = await table(['Libre Caslon Text'], false)
    const b = set(book(plain), caslon({ smallCapsFont: 'EB Garamond' }), without)
    expect(JSON.stringify(a.pages)).toBe(JSON.stringify(b.pages))
    const pdf = await renderPdf(a, withHouse)
    expect(pdf.embeddedFamilies).not.toContain(HOUSE_FONT_FAMILY)
  })
})

describe('small capitals from the house font', () => {
  const doc = book(['Words enough to need a second page. '.repeat(400)], 'The Hidden Lodge')

  it('sets running heads and small-capped headings from it when the look names it', async () => {
    const fonts = await table(['Libre Caslon Text', HOUSE_FONT_FAMILY])
    const laid = set(doc, caslon({ smallCapsFont: HOUSE_FONT_FAMILY }), fonts)
    // The chapter heading: the largest type on its page.
    const big = Math.max(...runsOf(laid).map((r) => r.sizePt))
    const heading = runsOf(laid).find((r) => r.sizePt === big && /hidden/iu.test(r.text))!
    expect(heading.font).toEqual({ family: HOUSE_FONT_FAMILY, style: 'regular', smallCaps: true })
    const head = runsOf(laid).find((r) => r.text === 'An Invented Author')
    expect(head?.font).toEqual({ family: HOUSE_FONT_FAMILY, style: 'regular', smallCaps: true })
    // Capitals and small capitals from the one font, measured as drawn.
    const ref = heading.font
    const glyphs = fonts.widthOf('The Hidden Lodge', ref, 10)
    expect(glyphs).toBeLessThan(fonts.widthOf('THE HIDDEN LODGE', ref, 10))
    expect(glyphs).toBeGreaterThan(
      fonts.widthOf('The Hidden Lodge', { ...ref, smallCaps: false }, 10)
    )
    const pdf = await renderPdf(laid, fonts)
    const out = await textOf(pdf.bytes)
    expect(out).toContain('The Hidden Lodge')
    expect(out).toContain('An Invented Author')
  })

  it('leaves a look that names another face as it was', async () => {
    const fonts = await table(['Libre Caslon Text', 'EB Garamond'])
    const laid = set(doc, caslon({ smallCapsFont: 'EB Garamond' }), fonts)
    expect(runsOf(laid).some((r) => r.font.family === HOUSE_FONT_FAMILY)).toBe(false)
    const head = runsOf(laid).find((r) => /INVENTED/u.test(r.text))
    expect(head?.font).toEqual({ family: 'Libre Caslon Text', style: 'regular' })
  })
})
