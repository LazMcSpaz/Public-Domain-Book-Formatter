/**
 * Where each face's file is, by family and style: the bundled npm faces, the
 * hand-vendored Junicode, and the house font. `fonts.ts` loads from here; the
 * reading column registers the same files as CSS faces (`web-fonts.ts`).
 *
 * Browser-only: `document.baseURI` resolves the vendored paths.
 */
import { HOUSE_FONT_FAMILY } from '@core/layout'
import type { FontStyle } from '@core/layout'

import ebGaramondRegular from '@expo-google-fonts/eb-garamond/400Regular/EBGaramond_400Regular.ttf?url'
import ebGaramondItalic from '@expo-google-fonts/eb-garamond/400Regular_Italic/EBGaramond_400Regular_Italic.ttf?url'
import ebGaramondBold from '@expo-google-fonts/eb-garamond/700Bold/EBGaramond_700Bold.ttf?url'
import cardoRegular from '@expo-google-fonts/cardo/400Regular/Cardo_400Regular.ttf?url'
import cardoItalic from '@expo-google-fonts/cardo/400Regular_Italic/Cardo_400Regular_Italic.ttf?url'
import cardoBold from '@expo-google-fonts/cardo/700Bold/Cardo_700Bold.ttf?url'
import imFellRegular from '@expo-google-fonts/im-fell-english/400Regular/IMFellEnglish_400Regular.ttf?url'
import imFellItalic from '@expo-google-fonts/im-fell-english/400Regular_Italic/IMFellEnglish_400Regular_Italic.ttf?url'
import baskervilleRegular from '@expo-google-fonts/libre-baskerville/400Regular/LibreBaskerville_400Regular.ttf?url'
import baskervilleItalic from '@expo-google-fonts/libre-baskerville/400Regular_Italic/LibreBaskerville_400Regular_Italic.ttf?url'
import baskervilleBold from '@expo-google-fonts/libre-baskerville/700Bold/LibreBaskerville_700Bold.ttf?url'
import caslonRegular from '@expo-google-fonts/libre-caslon-text/400Regular/LibreCaslonText_400Regular.ttf?url'
import caslonItalic from '@expo-google-fonts/libre-caslon-text/400Regular_Italic/LibreCaslonText_400Regular_Italic.ttf?url'
import caslonBold from '@expo-google-fonts/libre-caslon-text/700Bold/LibreCaslonText_700Bold.ttf?url'
import crimsonRegular from '@expo-google-fonts/crimson-pro/400Regular/CrimsonPro_400Regular.ttf?url'
import crimsonItalic from '@expo-google-fonts/crimson-pro/400Regular_Italic/CrimsonPro_400Regular_Italic.ttf?url'
import crimsonBold from '@expo-google-fonts/crimson-pro/700Bold/CrimsonPro_700Bold.ttf?url'

/**
 * Where each family's faces come from. Keys match `StyleProfile.bodyFont`.
 *
 * `bold` is optional and IM FELL English has none: it is a digitisation of
 * types cut in the 17th century, and bold as a member of a family is a 19th-
 * century idea. Nothing here fakes one. A book set in a face with no bold sets
 * its strong runs in italic instead, decided in the engine off
 * `TextMeasurer.hasBold` so the measured width and the drawn glyphs agree.
 */
const FONT_URLS: Record<string, Partial<Record<FontStyle, string>>> = {
  'EB Garamond': { regular: ebGaramondRegular, italic: ebGaramondItalic, bold: ebGaramondBold },
  Cardo: { regular: cardoRegular, italic: cardoItalic, bold: cardoBold },
  'IM FELL English': { regular: imFellRegular, italic: imFellItalic },
  'Libre Baskerville': {
    regular: baskervilleRegular,
    italic: baskervilleItalic,
    bold: baskervilleBold
  },
  'Libre Caslon Text': { regular: caslonRegular, italic: caslonItalic, bold: caslonBold },
  'Crimson Pro': { regular: crimsonRegular, italic: crimsonItalic, bold: crimsonBold }
}

/**
 * Junicode is not on npm — it is not a Google font — so it is vendored by hand
 * into `public/fonts/junicode/`. Because it exists for enormous glyph coverage
 * (medieval scholarship: long-s, thorn, eth, yogh, and 5,980 glyphs in all), it
 * is far larger than the other six, and it is the only face the user is
 * unlikely to pick. So it loads on demand rather than with the rest, and its
 * absence is reported rather than hidden.
 *
 * **These are OTF/CFF, not TrueType** — the only faces here that are. That is
 * worth knowing because pdf-lib's whole-font embedder has to write a CFF
 * FontFile3 rather than a FontFile2, a path nothing else in this app exercises.
 * It works: the file embeds, pdf.js reads the text back, and `test/fonts-
 * junicode.test.ts` holds it to that. Do not swap in the variable-font build to
 * save space — one `.otf` per style is what both fontkit and pdf-lib expect,
 * and a variable font embeds as whatever single instance the reader guesses.
 */
const JUNICODE_URLS: Record<FontStyle, string> = {
  regular: 'fonts/junicode/Junicode-Regular.otf',
  italic: 'fonts/junicode/Junicode-Italic.otf',
  bold: 'fonts/junicode/Junicode-Bold.otf'
}

/**
 * The Libri Vetus House font, our own and vendored like Junicode into
 * `public/fonts/libri-vetus-house/` (decision 0053). One file, Regular only:
 * every style is served from it, so a sign in italic or bold text is drawn
 * upright. It rides with every book as the last glyph fallback, and is
 * embedded only in a PDF that draws from it (`renderPdf` embeds the faces the
 * pages used).
 */
const HOUSE_URL = 'fonts/libri-vetus-house/LibriVetusHouse-Regular.ttf'

/**
 * Where each face's file is, by family and style.
 *
 * Exported so the reading column can be set in the *same files* the PDF embeds,
 * registered as CSS faces. Two lists of font URLs — one for pdf-lib, one for
 * the browser — would be two lists to keep in step, and the day they drifted a
 * reader would be reading a book set in a face the book is not printed in.
 * Junicode is included: it is vendored rather than bundled, so its paths are
 * relative to the app's base and are resolved by the caller.
 */
export function faceUrls(family: string): Partial<Record<FontStyle, string>> {
  return family === 'Junicode' ? JUNICODE_URLS : (FONT_URLS[family] ?? {})
}

/** Every family the app can set a book in, in the order the interview offers them. */
export function availableFamilies(): string[] {
  return [...Object.keys(FONT_URLS), 'Junicode']
}

/** The URL a face is fetched from, or null where the family has no such style. */
export function urlFor(family: string, style: FontStyle): string | null {
  const entry = FONT_URLS[family]
  if (entry) return entry[style] ?? null
  if (family === HOUSE_FONT_FAMILY) {
    return style === 'regular' ? new URL(HOUSE_URL, document.baseURI).toString() : null
  }
  if (family === 'Junicode') {
    // Resolved against the app's base URL so it works under a subpath deploy,
    // the same way the vendored Tesseract assets are.
    return new URL(JUNICODE_URLS[style], document.baseURI).toString()
  }
  return null
}
