/**
 * Write a book's catalogue card (`about.json`) from the book file beside it,
 * and nothing else.
 *
 *   npx vite-node --config vitest.config.ts scripts/shelf-card.ts <book-dir>
 *
 * `drive.mjs card` writes the same card, built by the same function and laid
 * out the same way (core's `catalogueCard` and `cardText`), and rewrites
 * `queries.md`, `rulings.md` and `proposals.md` with it, through the driver's
 * browser. This is the card alone, with no browser: for a book whose
 * `book.json` reached the shelf another way (`drive.mjs save`), and for one
 * whose sheets are written by hand and must not be rewritten. Never inside the
 * tools repository.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { stripBom } from './lib/json-file.mjs'
import { toolsRefusal } from './lib/tools-guard.mjs'
import { parseBookFile } from '@core/project'
import { cardText, catalogueCard } from '@core/sync'

const args = process.argv.slice(2).filter((a) => !a.endsWith('shelf-card.ts'))
const [dir] = args
if (!dir || args.length !== 1) throw new Error('shelf-card.ts <book-dir>')
const target = resolve(dir, 'about.json')
const refused = toolsRefusal(target, 'a catalogue card')
if (refused) throw new Error(refused)
const json = stripBom(readFileSync(resolve(dir, 'book.json'), 'utf8'))
const book = parseBookFile(json)
const card = catalogueCard(book.run.key, json, book.scan?.path ?? null)
writeFileSync(target, cardText(card))
console.log(`${dir}: ${card.read} of ${card.pageCount} read, scan ${card.scanPath ?? 'none'}`)
