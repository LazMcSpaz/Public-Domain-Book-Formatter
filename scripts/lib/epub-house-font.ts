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
 * The elements a reader's device sets bold (`<b>`, `<strong>`, the headings,
 * a table's head cells, all bold by default) or italic (`<i>`, `<em>`), by
 * the tag that opens or closes one.
 */
const BOLD = /^<(\/?)(?:b|strong|h[1-6]|th)(?:\s[^>]*)?>$/iu
const ITALIC = /^<(\/?)(?:i|em)(?:\s[^>]*)?>$/iu

/**
 * XHTML with every run of house-font characters in its text put in a span.
 * Only text between tags is touched: a sign inside an attribute (a picture's
 * `alt`) is left as it is, since a span cannot go there.
 *
 * Each stretch of text is read in the style the device sets it, from the
 * bold and italic elements open round it, so a Sanskrit letter in a bold or
 * italic run is left to the reader's face (`houseStretches`): the house font
 * has one style, and the span sets it upright and regular.
 */
export function markHouseSigns(xhtml: string): { xhtml: string; used: boolean } {
  let used = false
  let bold = 0
  let italic = 0
  const out = xhtml
    .split(/(<[^>]*>)/u)
    .map((piece) => {
      if (piece.startsWith('<')) {
        if (!piece.endsWith('/>')) {
          const b = BOLD.exec(piece)
          if (b) bold = Math.max(0, bold + (b[1] ? -1 : 1))
          const i = ITALIC.exec(piece)
          if (i) italic = Math.max(0, italic + (i[1] ? -1 : 1))
        }
        return piece
      }
      if (piece === '') return piece
      const style = bold > 0 ? 'bold' : italic > 0 ? 'italic' : 'regular'
      return houseStretches(piece, style)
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
