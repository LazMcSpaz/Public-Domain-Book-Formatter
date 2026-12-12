/**
 * The catalogue card (`about.json`): the few hundred bytes the shelf's list
 * reads instead of the whole book.
 *
 * Built from the book file rather than from a run, and parsed back out of the
 * serialized JSON on the way, so a card can never describe a book file that
 * would not load. One builder and one layout, because a card goes up through
 * five doors: the app's save, a flush of its outbox, `drive.mjs card`,
 * `scripts/shelf-card.ts` and `scripts/shelf-new-book.ts`. A shelf whose cards
 * were written two ways would list the same book differently depending on
 * which door it went up through, and a card rewritten by another door would
 * come back as a whole-file diff.
 *
 * Pure: a book file's text in, a card and its text out.
 */
import { parseBookFile, summarizeBookFile } from '@core/project'
import type { ShelfAbout } from './shelf'

/** The card for a book file, filed under `key`, its scan at `scanPath`. */
export function catalogueCard(
  key: string,
  json: string,
  scanPath: string | null,
  now: Date = new Date()
): ShelfAbout {
  const summary = summarizeBookFile(parseBookFile(json))
  return {
    key,
    fileName: summary.fileName,
    savedAt: now.toISOString(),
    pageCount: summary.pageCount,
    notes: summary.notes,
    corrections: summary.corrections,
    marked: summary.marked,
    facts: summary.facts,
    complete: summary.complete,
    read: summary.read,
    queries: summary.queries,
    scanPath
  }
}

/** A card as every door writes it: two-space JSON, no final newline. */
export function cardText(card: ShelfAbout): string {
  return JSON.stringify(card, null, 2)
}
