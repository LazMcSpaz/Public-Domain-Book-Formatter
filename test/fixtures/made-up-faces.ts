import {
  GLYPH_FALLBACK_FAMILY,
  HOUSE_FIRST_SIGNS,
  HOUSE_FONT_FAMILY,
  HOUSE_SANSKRIT,
  type faceRuns,
  type FontRef
} from '@core/layout'

/**
 * Three made-up faces for the house font's fallback tests
 * (`test/house-font-fallback.test.ts`, `test/house-font-sanskrit.test.ts`).
 *
 * The house font is the third face a character is tried in: the book's face,
 * then Cardo, then the house font (docs/specs/house-font.md). These tests
 * stand three made-up faces in for them, so the order is arithmetic:
 *
 * - the book face draws Latin letters and pointing (below U+0300), so ā ī ū
 *   ñ ś but none of the Sanskrit letters with a dot;
 * - "Cardo" draws all that, Greek and the combining marks, Hebrew, the seven
 *   signs the real Cardo drew before the house font did (⊕ ⊗ ∴ ∞ Ⅎ ′ →), and
 *   every Sanskrit letter, as the real one does;
 * - the house font draws the signs, those seven too, Latin capitals and
 *   figures, the bar and the two dots, the Sanskrit letters, and (like the
 *   real one, which carries the Latin letters) a Greek alpha and, as a trap,
 *   a Hebrew shin.
 *
 * The alpha is the point of the last test: a character both later faces can
 * draw shows which was tried first.
 */
export const BOOK: FontRef = { family: 'Book', style: 'regular' }
export const ITALIC: FontRef = { family: 'Book', style: 'italic' }
export const CARDO = (style: FontRef['style'] = 'regular'): FontRef => ({
  family: GLYPH_FALLBACK_FAMILY,
  style
})
export const HOUSE: FontRef = { family: HOUSE_FONT_FAMILY, style: 'regular' }
export const NOBODY = '☃'

export function glyphs(withHouse: boolean) {
  return (font: FontRef, codePoint: number): boolean => {
    const ch = String.fromCodePoint(codePoint)
    if (ch === NOBODY) return false
    if (font.family === GLYPH_FALLBACK_FAMILY) {
      return (
        codePoint < 0x0400 ||
        (codePoint >= 0x0590 && codePoint <= 0x05ff) ||
        HOUSE_FIRST_SIGNS.includes(codePoint) ||
        HOUSE_SANSKRIT.includes(codePoint)
      )
    }
    if (font.family === HOUSE_FONT_FAMILY) {
      return (
        withHouse &&
        (codePoint === 0x0304 ||
          codePoint === 0x0307 ||
          codePoint === 0x0323 ||
          /[A-Z0-9α△☥\u{1308B}ʳˢᵗש]/u.test(ch) ||
          HOUSE_FIRST_SIGNS.includes(codePoint) ||
          HOUSE_SANSKRIT.includes(codePoint) ||
          codePoint < 0x80)
      )
    }
    return codePoint < 0x0300
  }
}
export const has = glyphs(true)
export const cut = (word: string, runs: ReturnType<typeof faceRuns>) =>
  runs?.map((r) => [word.slice(r.from, r.to), r.font.family, r.font.style])
export const cp = (ch: string): number => ch.codePointAt(0)!
