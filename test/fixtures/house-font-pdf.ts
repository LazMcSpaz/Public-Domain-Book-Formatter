/**
 * The house font through the real font table and the real PDF writer, for
 * `test/house-font-pdf.test.ts` and `test/house-font-sanskrit-pdf.test.ts`.
 * `fonts.ts` is loaded as the app loads it, with `fetch` answered from disk:
 * the faces the bundler names by `/@fs/…` path and the house font from
 * `public/`, as a browser would fetch it. Call `stubFontFetch()` at the top
 * of the test file.
 */
import { afterAll, beforeAll, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { englishHyphenator, layout, type LaidOutBook, type LayoutEdition } from '@core/layout'
import { assembleBook, type BookDocument } from '@core/assemble'
import { defaultStyleProfile } from '@core/style'
import type { StyleProfile } from '@core/model'
import type { FontTable } from '@platform/browser/fonts'

const BASE = 'http://shelf.test/app/'
let houseMissing = false

/** Answer the font table's `fetch` from disk for the test file that calls it. */
export function stubFontFetch(): void {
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
}

/** A fresh font table: the module caches faces, so it is loaded anew each time. */
export async function table(families: string[], withHouse = true): Promise<FontTable> {
  vi.resetModules()
  houseMissing = !withHouse
  const fonts = await import('@platform/browser/fonts')
  return fonts.loadFonts(families)
}

export const EDITION: LayoutEdition = { title: 'Signs', author: 'An Invented Author' }
/** A paragraph: its text, or its text with the words set in italic and in bold. */
export type Paragraph = string | { text: string; emphasis?: number[]; strong?: number[] }
export function book(paragraphs: Paragraph[], heading = 'Of Signs'): BookDocument {
  return assembleBook([
    {
      pageIndex: 0,
      role: 'body',
      uncertain: [],
      furniture: {},
      blocks: [
        { kind: 'heading', text: heading, level: 1 },
        ...paragraphs.map((p) => ({
          kind: 'paragraph' as const,
          ...(typeof p === 'string' ? { text: p } : p)
        }))
      ]
    }
  ])
}
export function caslon(patch: Partial<StyleProfile> = {}): StyleProfile {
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
export const set = (doc: BookDocument, profile: StyleProfile, fonts: FontTable): LaidOutBook =>
  layout(doc, profile, fonts, { edition: EDITION, hyphenate: englishHyphenator() })
export const runsOf = (laid: LaidOutBook) =>
  laid.pages.flatMap((p) => p.items.flatMap((i) => (i.kind === 'line' ? i.runs : [])))

export async function textOf(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise
  let all = ''
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent()
    all += content.items.map((i) => ('str' in i ? i.str : '')).join('') + '\n'
  }
  return all
}
