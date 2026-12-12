/**
 * Hebrew prints right to left on the page: its first letter at the right.
 *
 * Read off the PDF itself, through the real font table and the real writer,
 * because the fault lived between the two: the engine turned each Hebrew word
 * round, and the writer (pdf-lib, shaping through fontkit) turned it round
 * again, so the first letter printed at the left. A test on the engine's
 * strings alone passed throughout. Made-up words: the first letters of the
 * alphabet, in a made-up table and a made-up sentence.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { englishHyphenator, layout, type LaidOutBook } from '@core/layout'
import { assembleBook, type BookDocument } from '@core/assemble'
import { defaultStyleProfile } from '@core/style'
import type { StyleProfile } from '@core/model'
import { renderPdf } from '@platform/browser/pdf-out'
import type { FontTable } from '@platform/browser/fonts'

const BASE = 'http://shelf.test/app/'

beforeAll(() => {
  vi.stubGlobal('document', { baseURI: BASE })
  vi.stubGlobal('fetch', async (url: string) => {
    let path: string | null = null
    if (url.startsWith('/@fs/')) path = url.slice(4)
    else if (url.startsWith('/')) path = url.slice(1)
    else if (url.startsWith(BASE)) path = `public/${url.slice(BASE.length)}`
    if (!path) return { ok: false, arrayBuffer: async () => new ArrayBuffer(0) }
    const bytes = readFileSync(path)
    return { ok: true, arrayBuffer: async () => bytes.buffer.slice(0) }
  })
})
afterAll(() => vi.unstubAllGlobals())

const ALEPH = 'א'
const HEBREW = /\p{Script=Hebrew}/u
/** Four made-up rows, each a longer run of the alphabet's first letters. */
const WORDS = ['א', 'אב', 'אבג', 'אבגד']
/** A made-up pointed word: aleph under its qamats, then bet. */
const POINTED = 'א\u05b8ב'

function book(): BookDocument {
  const cells = WORDS.map((word, i) => ['.'.repeat(i + 1), String(i + 1), word, '=', String(i)])
  return assembleBook([
    {
      pageIndex: 0,
      role: 'body',
      uncertain: [],
      furniture: {},
      blocks: [
        { kind: 'heading', text: 'Of Letters', level: 1 },
        {
          kind: 'paragraph',
          text: `An invented line naming ${WORDS[3]} in the middle of it, and ${POINTED} pointed.`
        },
        { kind: 'table', text: cells.map((r) => r.join(' | ')).join('\n'), cells }
      ]
    }
  ])
}

function caslon(): StyleProfile {
  return {
    ...defaultStyleProfile(),
    bodyFont: 'Libre Caslon Text',
    headingFont: 'Libre Caslon Text'
  }
}

/**
 * Each stretch of Hebrew the PDF draws, as its letters stand on the page from
 * left to right: a text-showing operator lays its glyphs out in the order
 * they are written, each after the last.
 */
async function hebrewAsDrawn(bytes: Uint8Array): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise
  const found: string[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const ops = await (await doc.getPage(n)).getOperatorList()
    ops.fnArray.forEach((fn, k) => {
      if (fn !== pdfjs.OPS.showText) return
      const glyphs = ops.argsArray[k]?.[0] as ({ unicode?: string } | number)[]
      const text = glyphs.map((g) => (typeof g === 'object' ? (g.unicode ?? '') : '')).join('')
      if (HEBREW.test(text)) found.push(text)
    })
  }
  return found
}

describe('Hebrew in the printed PDF', () => {
  let fonts: FontTable
  let laid: LaidOutBook
  let drawn: string[]
  beforeAll(async () => {
    vi.resetModules()
    fonts = await (await import('@platform/browser/fonts')).loadFonts(['Libre Caslon Text'])
    laid = layout(book(), caslon(), fonts, {
      edition: { title: 'Letters', author: 'An Invented Author' },
      hyphenate: englishHyphenator()
    })
    drawn = await hebrewAsDrawn((await renderPdf(laid, fonts)).bytes)
  })

  it('sets every row of a table with its first letter at the right', () => {
    // Four rows and the sentence's two words.
    expect(drawn.length).toBe(6)
    for (const word of drawn) {
      expect(word.length, word).toBeGreaterThan(0)
      expect([...word].at(-1), `${word} as drawn, left to right`).toBe(ALEPH)
    }
    expect(drawn).toContain('א')
    expect(drawn).toContain('בא')
    expect(drawn).toContain('גבא')
    expect(drawn).toContain('דגבא')
  })

  it('sets a column of Hebrew to the right, so every row starts in one line', () => {
    // The 1892 table lines its Hebrew up on the right, where each word begins.
    const found = laid.pages
      .flatMap((p) => p.items)
      .flatMap((i) => (i.kind === 'line' ? i.runs : []))
      .filter((r) => WORDS.includes(r.text))
    // The sentence above the table names the longest word first.
    const rows = found.slice(1)
    expect(rows.map((r) => r.text)).toEqual(WORDS)
    const rights = rows.map((r) => r.xPt + fonts.widthOf(r.text, r.font, r.sizePt))
    for (const right of rights) expect(right).toBeCloseTo(rights[0]!, 3)
    expect(new Set(rows.map((r) => r.xPt.toFixed(2))).size).toBe(WORDS.length)
  })

  it('draws a point just before its letter, which is where the fallback face sets it over it', () => {
    // Cardo's points have no width and stand to the right of where they are
    // drawn, so each must come straight before its letter, left to right.
    expect(drawn).toContain('ב\u05b8א')
  })
})
