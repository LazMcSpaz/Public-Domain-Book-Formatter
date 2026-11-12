/**
 * Write a book's catalogue card (`about.json`) from the book file beside it.
 *
 *   npx vite-node --config vitest.config.ts scripts/shelf-card.ts <book-dir>
 *
 * The card is what the intake screen lists, so it is built from the same
 * summary the app's own card uses, as `shelf-new-book.ts` builds it — for a
 * book whose `book.json` was written another way, by `drive.mjs save`.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseBookFile, summarizeBookFile } from '@core/project'

const dir = process.argv.slice(2).find((a) => !a.endsWith('shelf-card.ts'))
if (!dir) throw new Error('shelf-card.ts <book-dir>')
const book = parseBookFile(readFileSync(resolve(dir, 'book.json'), 'utf8'))
const summary = summarizeBookFile(book)
const card = {
  key: book.run.key,
  fileName: summary.fileName,
  savedAt: new Date().toISOString(),
  pageCount: summary.pageCount,
  notes: summary.notes,
  corrections: summary.corrections,
  marked: summary.marked,
  facts: summary.facts,
  complete: summary.complete,
  read: summary.read,
  queries: summary.queries,
  scanPath: book.scan?.path ?? null
}
writeFileSync(resolve(dir, 'about.json'), `${JSON.stringify(card, null, 1)}\n`)
console.log(`${dir}: ${summary.read} of ${summary.pageCount} read, scan ${card.scanPath}`)
