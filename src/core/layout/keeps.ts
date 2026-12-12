/**
 * Two rules for where a page ends, each behind a setting that is off unless a
 * book's design turns it on (docs/specs/glossary-layout.md). Both move pages,
 * and a book already printed must not reflow when it is exported again.
 *
 * - **Pictures float** (`floatPictures`). A picture set in the run of the
 *   text that will not fit in what is left of a page used to end the page
 *   there, leaving its foot empty: half a page of white before the plate on
 *   two pages of _The Theosophical Glossary_. With the setting, the picture
 *   waits, the text after it fills the page, and the picture opens the next
 *   page, as LaTeX floats a figure to the top of the next page. It moves one
 *   page at most and never into the next chapter. A picture on a leaf of its
 *   own already waited so (`floating` in `layout`).
 * - **A paragraph's first line never stands alone** (`keepFirstLines`). The
 *   engine keeps a paragraph's first line off the foot of a page and its last
 *   line off the head of the next, but a paragraph of three lines with two
 *   free cannot have both: the widow rule took one line back and left the
 *   first alone. In a glossary that line holds the headword, so the headword
 *   was stranded with its entry overleaf. With the setting, the whole
 *   paragraph goes to the next page instead, and the page ends short.
 *
 * Pure: counts in, counts out. `layout` does the placing.
 */
import type { StyleProfile } from '@core/model'

/** Whether a picture that will not fit waits for the next page. */
export function picturesFloat(profile: StyleProfile): boolean {
  return profile.floatPictures === true
}

/** Whether a paragraph's first line is never left alone at a page's foot. */
export function keepsFirstLines(profile: StyleProfile): boolean {
  return profile.keepFirstLines === true
}

/**
 * The lines a paragraph under orphan control may set at the foot of a page
 * that already holds something: `take`, unless that is its first line alone,
 * when it is none. On an empty page a lone first line stands, since there is
 * nowhere better for it.
 */
export function withoutLoneFirstLine(take: number, placed: number, remaining: number): number {
  return placed === 0 && take === 1 && remaining >= 2 ? 0 : take
}

/**
 * The fewest lines a paragraph under orphan control opens a page's last
 * stretch with, when its first line may never stand alone: two, except a
 * paragraph of three, which cannot leave two at the foot without leaving its
 * last line alone overleaf, and so goes whole.
 */
export function openingLinesOf(lines: number): number {
  if (lines < 2) return 1
  return lines === 3 ? 3 : 2
}

/**
 * Whether an item fits in what is left of the page: `slot` is the next free
 * slot, `spacedAfter` the space the item above left, `bodySlots` the slots
 * the page's text may take once its notes have theirs. Space before an item
 * collapses against the space above it and at the head of a page, as
 * `layout` places it.
 */
export function fitsInRest(
  item: { lines: readonly unknown[]; spaceBefore: number },
  slot: number,
  spacedAfter: number,
  bodySlots: number
): boolean {
  const gap = slot > 0 ? Math.max(0, item.spaceBefore - spacedAfter) : 0
  return slot + gap + item.lines.length <= bodySlots
}
