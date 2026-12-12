/**
 * What the Libri Vetus House font is for, as the engine and the e-book need
 * to know it (docs/specs/house-font.md).
 *
 * The font is the third face a character is tried in: the book's own face,
 * then Cardo (`GLYPH_FALLBACK_FAMILY`), then this one (`HOUSE_FONT_FAMILY`).
 * That order is decided in `faceRuns`; this file holds the exceptions to it
 * (a barred letter, and the characters drawn ahead of Cardo: raised letters,
 * seven signs and, in regular text, the Sanskrit letters) and the list the
 * e-book wraps.
 *
 * Pure: strings and code points.
 */
import type { FontStyle } from './types'

/**
 * A capital or a figure with a bar over it: the letter, then U+0304.
 *
 * _The Theosophical Glossary_ prints its Roman numeral letters this way (F̄,
 * 9̄0̄0̄). No other face here can set one: Libre Caslon Text has no bar at all,
 * and Cardo's is drawn to sit over a lower-case letter, so over a capital it
 * lands inside the letter's top, and its own width opens a gap after it. The
 * house font turns the pair into one glyph with the bar centred above
 * (its `ccmp` feature, which fontkit applies and pdf-lib draws), and it does
 * so for A to Z and 0 to 9, which is what this matches.
 */
const BARRED = /^[A-Z0-9]̄$/u

/** Whether a cluster is a capital or figure with a bar over it. */
export function isBarredCluster(cluster: string): boolean {
  return BARRED.test(cluster)
}

/**
 * Whether a cluster is one raised small letter (`HOUSE_RAISED`).
 *
 * The rule, settled on 28 and 29 November 2026: a raised letter is drawn by
 * the book's own face when that face has it (EB Garamond and Junicode carry
 * all 26); when it does not, the house font is tried ahead of Cardo, so a
 * raised "ts" (_The Mahatma Letters_) never comes from two faces.
 */
export function isRaisedLetter(cluster: string): boolean {
  const cp = cluster.codePointAt(0)!
  return String.fromCodePoint(cp) === cluster && RAISED.has(cp)
}

/**
 * The signs no face but the house font draws (the brief's Part 1 table),
 * U+1308B included, which lies outside the Basic Multilingual Plane.
 */
export const HOUSE_SIGNS: readonly number[] = [
  0x25b3, 0x26e4, 0x2721, 0x5350, 0x534d, 0x2625, 0x2299, 0x29b6, 0x2715, 0x271a, 0x2720, 0x2ce8,
  0x2228, 0x1308b, 0x0950, 0x27b0, 0x2b2d, 0x20de
]

/**
 * The signs that printed in Cardo in the middle of Caslon text, until the
 * house font drew them from the pages that print them (part 2 of the spec):
 * ⊕ ⊗ ∴ ∞ Ⅎ ′ →. A book face that has one keeps it (a book set in Cardo,
 * EB Garamond's ∞ ′ →); one that lacks it gets the house font's ahead of
 * Cardo's (`isHouseFirst`).
 */
export const HOUSE_FIRST_SIGNS: readonly number[] = [
  0x2295, 0x2297, 0x2234, 0x221e, 0x2132, 0x2032, 0x2192
]

/** The raised small letters a to z, at their modifier-letter code points. */
export const HOUSE_RAISED: readonly number[] = [
  0x1d43, 0x1d47, 0x1d9c, 0x1d48, 0x1d49, 0x1da0, 0x1d4d, 0x02b0, 0x2071, 0x02b2, 0x1d4f, 0x02e1,
  0x1d50, 0x207f, 0x1d52, 0x1d56, 0x107a5, 0x02b3, 0x02e2, 0x1d57, 0x1d58, 0x1d5b, 0x02b7, 0x02e3,
  0x02b8, 0x1dbb
]

/**
 * The Sanskrit letters of the transliteration these books print (IAST, with
 * ṁ beside ṃ), small letters and capitals: ā ī ū ṛ ṝ ḷ ḹ ṃ ṁ ḥ ṅ ñ ṭ ḍ ṇ ś ṣ.
 *
 * The owner's ruling of 12 December 2026: "Switch the Sanskrit letters to
 * the house font." A book face that lacks one used to hand it to Cardo, a
 * second typeface in the middle of a word (the Glossary's ṇ); the house font
 * builds each from the house face's own letter and mark, so it matches the
 * text. A face that has the letter keeps it (`isHouseFirst`).
 *
 * In regular text only: his second ruling, the same day, keeps Cardo for one
 * in a bold or italic word. The house font has one style, upright and
 * regular, and in the Glossary's bold headword its ṇ stood lighter than the
 * letters round it; Cardo has a bold and an italic.
 */
export const HOUSE_SANSKRIT: readonly number[] = [...'āĀīĪūŪṛṚṝṜḷḶḹḸṃṂṁṀḥḤṅṄñÑṭṬḍḌṇṆśŚṣṢ'].map(
  (ch) => ch.codePointAt(0)!
)
const SANSKRIT = new Set<number>(HOUSE_SANSKRIT)

/**
 * A Latin letter followed by a bar (U+0304), a dot below (U+0323) or a dot
 * above (U+0307), as a transliteration typed with combining marks has it;
 * and ṝ and ḹ typed as r or l with both marks, or as ṛ or ḷ with the bar.
 * The house font turns each into one letter (its `ccmp` feature), so the
 * letter and its mark are drawn together, in one face, never split.
 */
const MARKED = /^(?:[A-Za-z][\u0304\u0307\u0323]|[RLrl]\u0323\u0304|[ṚḶṛḷ]\u0304)$/u

/** Whether a cluster is a letter and a mark the house font sets as one (`MARKED`). */
export function isMarkedLetter(cluster: string): boolean {
  return MARKED.test(cluster)
}

/**
 * Whether a cluster is a Sanskrit letter: one of `HOUSE_SANSKRIT`, or a
 * letter with its mark typed after it (`isMarkedLetter`).
 */
export function isSanskritLetter(cluster: string): boolean {
  if (isMarkedLetter(cluster)) return true
  const cp = cluster.codePointAt(0)!
  return String.fromCodePoint(cp) === cluster && SANSKRIT.has(cp)
}

const RAISED = new Set<number>(HOUSE_RAISED)
const FIRST = new Set<number>([...HOUSE_RAISED, ...HOUSE_FIRST_SIGNS])
const FOR_EBOOK = new Set<number>([...HOUSE_SIGNS, ...HOUSE_RAISED, ...HOUSE_FIRST_SIGNS])
/**
 * The Sanskrit letters the e-book sets in the house font: those beyond
 * Latin-1 and Latin Extended-A (U+0000 to U+017F), the letters with a dot and
 * ṝ ḹ, which a reader's own face may lack. ā ī ū ñ ś are left to the reader's
 * face, which has them all, rather than set in a second face in the middle of
 * a word.
 */
const SANSKRIT_FOR_EBOOK = new Set<number>(HOUSE_SANSKRIT.filter((cp) => cp > 0x017f))

/**
 * Whether a cluster is one the house font draws ahead of Cardo when the
 * word's own face, in `style`, lacks it: a raised small letter
 * (`isRaisedLetter`), one of `HOUSE_FIRST_SIGNS`, a letter typed with its
 * mark (`isMarkedLetter`), and, in regular text only, one of
 * `HOUSE_SANSKRIT`.
 *
 * The owner's ruling of 12 December 2026: in a bold or italic word a
 * Sanskrit letter the face lacks goes to Cardo, which has that weight or
 * slant, as it did before the house font drew these letters. A letter typed
 * with its mark goes to the house font in any style all the same: Cardo
 * would draw the letter and its separate mark as two glyphs, and the PDF
 * writer (pdf-lib) cannot put the mark over the letter, so only the house
 * font, which makes the pair one glyph, prints it right.
 */
export function isHouseFirst(cluster: string, style: FontStyle): boolean {
  const cp = cluster.codePointAt(0)!
  const single = String.fromCodePoint(cp) === cluster
  if (single && FIRST.has(cp)) return true
  if (isMarkedLetter(cluster)) return true
  return style === 'regular' && single && SANSKRIT.has(cp)
}

/** A stretch of text, and whether the e-book sets it in the house font. */
export interface HouseStretch {
  text: string
  house: boolean
}

/**
 * Text cut into the stretches an e-book sets in the house font and the rest.
 *
 * On a reader's device the body is set in whatever face the reader chose, and
 * few of those carry these signs, so the e-book carries the house font and
 * applies it to these characters only: the signs, the raised letters, a
 * capital or figure with its bar, the Sanskrit letters with a dot and ṝ ḹ
 * (`SANSKRIT_FOR_EBOOK`), and a letter with its mark typed after it, drawn
 * whole. Russian letters are left to the device, which has Cyrillic, and so
 * are ā ī ū ñ ś, rather than setting a word partly in one face and partly in
 * another.
 *
 * `style` is how the device sets the text: the Sanskrit letters go to the
 * house font in regular text only, as on the page (`isHouseFirst`), and in
 * a bold or italic run are left to the reader's face, which may have the
 * weight or slant; a letter typed with its mark still goes, since few faces
 * put a separate mark well.
 */
export function houseStretches(text: string, style: FontStyle = 'regular'): HouseStretch[] {
  const out: HouseStretch[] = []
  for (const cluster of text.match(/\P{M}\p{M}*|\p{M}+/gu) ?? []) {
    const cp = cluster.codePointAt(0)!
    const house =
      isBarredCluster(cluster) ||
      isMarkedLetter(cluster) ||
      (cluster.length <= 2 && FOR_EBOOK.has(cp)) ||
      (style === 'regular' && String.fromCodePoint(cp) === cluster && SANSKRIT_FOR_EBOOK.has(cp))
    const last = out[out.length - 1]
    if (last && last.house === house) last.text += cluster
    else out.push({ text: cluster, house })
  }
  return out
}
