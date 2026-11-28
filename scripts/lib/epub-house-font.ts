/**
 * The Libri Vetus House font in an e-book (docs/specs/house-font.md).
 *
 * A reader's device sets the body in a face of the reader's choosing, and few
 * of those draw the signs these books print, so they would show as boxes. The
 * e-book therefore carries the house font, and applies it to those characters
 * alone: each run of them goes in a `<span class="lvh">`, and the style sheet
 * names the font for that class only. A book that uses none of them gets no
 * font, no rule and no span, and comes out exactly as before.
 *
 * Which characters is core's `houseStretches`, one rule for every caller.
 * Run by vite-node from `scripts/epub-of.ts`.
 */
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { houseStretches } from '@core/layout/house-font'

/** The font file, beside the tools as the app serves it. */
export const HOUSE_FONT_FILE = fileURLToPath(
  new URL('../../public/fonts/libri-vetus-house/LibriVetusHouse-Regular.ttf', import.meta.url)
)

/** Where the font goes inside the e-book, from the package file. */
export const HOUSE_FONT_HREF = 'fonts/LibriVetusHouse-Regular.ttf'

/**
 * XHTML with every run of house-font characters in its text put in a span.
 * Only text between tags is touched: a sign inside an attribute (a picture's
 * `alt`) is left as it is, since a span cannot go there.
 */
export function markHouseSigns(xhtml: string): { xhtml: string; used: boolean } {
  let used = false
  const out = xhtml
    .split(/(<[^>]*>)/u)
    .map((piece) => {
      if (piece.startsWith('<') || piece === '') return piece
      return houseStretches(piece)
        .map((s) => {
          if (!s.house) return s.text
          used = true
          return `<span class="lvh">${s.text}</span>`
        })
        .join('')
    })
    .join('')
  return { xhtml: out, used }
}

/** The style rules that load the font and apply it to the spans. */
export const HOUSE_FONT_CSS = `@font-face { font-family: "Libri Vetus House"; src: url(${HOUSE_FONT_HREF}); font-style: normal; font-weight: normal; }
span.lvh { font-family: "Libri Vetus House"; font-style: normal; font-weight: normal; }
`

/** The package file's line for the font. */
export const HOUSE_FONT_ITEM = `<item id="font-house" href="${HOUSE_FONT_HREF}" media-type="font/ttf"/>`

/** Copy the font into an unpacked e-book's `OEBPS` folder. */
export function copyHouseFont(oebps: string): void {
  mkdirSync(join(oebps, 'fonts'), { recursive: true })
  copyFileSync(HOUSE_FONT_FILE, join(oebps, HOUSE_FONT_HREF))
}
