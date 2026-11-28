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

  it('names a sign in a running head, which the fallback does not reach', async () => {
    // Out of scope (spec): heads are not set through the fallback, so the
    // sign prints as a box there, and the report must say so (decision 0016).
    const doc = book(['Words enough to need a second page. '.repeat(400)], 'The Sign △')
    const headed = await renderPdf(set(doc, caslon({ runningHeadStyle: 'plain' }), fonts), fonts)
    expect(headed.unprintable).toEqual(['△ U+25B3 in LibreCaslonText-Regular'])
  })

  it('names a character no face can draw, once', async () => {
    const lost = await renderPdf(set(book(['A snowman ☃ and △.']), caslon(), fonts), fonts)
    expect(lost.unprintable).toEqual(['☃ U+2603 in LibreCaslonText-Regular'])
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
