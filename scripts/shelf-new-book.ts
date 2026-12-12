/**
 * Put a book on the shelf that nobody has read yet: its scan under its own
 * digest, a `book.json` holding its first leaf and nothing more, and the
 * catalogue card the intake screen lists — so it shows on the shelf and opens
 * the way every other shelf book opens, by fetching the file and then the scan.
 *
 *   npx vite-node --config vitest.config.ts scripts/shelf-new-book.ts \
 *     <shelf> <scan.pdf|scan.epub> <Author-TitleCamel> <leaves> \
 *     <voice-from/book.json> <leaf0.json>
 *
 * `<leaf0.json>` is one `PageTranscription` for leaf 0, read against the
 * render. A run with no leaves is not a run: `migrateSavedRun` throws on it.
 *
 * `<leaves>` is the page count for a PDF and the spine length for an EPUB; it
 * is measured by the caller, because the engines that measure it are not core.
 * The directory is `<Author-TitleCamel>-<tag>`, the tag being the one
 * `shelfSlug` computes from the key, so a readable name still carries the
 * key's fingerprint as the renamed directories on this shelf do.
 *
 * The book file is built with the same core functions a save uses, and the
 * card by core's `catalogueCard` and `cardText`, as the app's save writes it,
 * so neither can describe a book that would not load. Refuses to overwrite a
 * directory that already holds a `book.json`: this is for a book the shelf has
 * never held.
 */
import { readJsonSync, stripBom } from './lib/json-file.mjs'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { createSavedRun, parseBookFile, serializeBookFile } from '@core/project'
import { defaultVoice } from '@core/annotate/voice'
import { cardText, catalogueCard } from '@core/sync'
import { scanPath, shelfSlug } from '@core/sync/shelf'

const args = process.argv.slice(2).filter((a) => !a.endsWith('shelf-new-book.ts'))
const [shelf, source, name, leavesArg, voiceFrom, firstLeaf] = args
const leaves = Number(leavesArg)
if (!shelf || !source || !name || !(leaves > 0)) {
  throw new Error(
    'shelf-new-book.ts <shelf> <scan> <Author-TitleCamel> <leaves> <voice-from> <leaf0.json>'
  )
}

const bytes = readFileSync(source)
const digest = createHash('sha256').update(bytes).digest('hex')
const ext = /\.epub$/i.test(source) ? 'epub' : 'pdf'
const fileName = `${digest}.${ext}`
const scan = scanPath(digest, fileName)
const key = `${fileName}\u0000${statSync(source).size}\u0000${Date.now()}`
const tag = shelfSlug(key).split('-').pop()
const dir = resolve(shelf, 'books', `${name}-${tag}`)
if (existsSync(resolve(dir, 'book.json'))) throw new Error(`${dir} already holds a book.json`)

// A sparse checkout of the shelf may hold neither folder yet; the copy below
// would fail on a missing `scans/`.
const scanOut = resolve(shelf, scan)
mkdirSync(dirname(scanOut), { recursive: true })
mkdirSync(dirname(dir), { recursive: true })
if (!existsSync(scanOut)) copyFileSync(source, scanOut)

const voice = voiceFrom
  ? parseBookFile(stripBom(readFileSync(voiceFrom, 'utf8'))).voice
  : defaultVoice()
const run = createSavedRun({
  key,
  fileName,
  pageCount: leaves,
  leafCount: leaves,
  // A saved run must hold at least one leaf (`migrateSavedRun` refuses an
  // empty one), so the book goes up with its first leaf read — looked at
  // against the render and set down as printed — and the rest left unread.
  transcriptions: firstLeaf ? [readJsonSync(firstLeaf)] : [],
  failures: [],
  usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 },
  modelId: '',
  identityAnswers: {},
  complete: false
})
const json = serializeBookFile({
  run,
  answers: {},
  voice,
  scan: { path: scan, fileName, bytes: bytes.length, key }
})
// Built and laid out by core, as every other door builds and writes a card
// (`test/card-wired.test.ts`), so a card this script writes is the one the
// app's next save would write.
const card = catalogueCard(key, json, scan)
mkdirSync(dir, { recursive: true })
writeFileSync(resolve(dir, 'book.json'), json.endsWith('\n') ? json : `${json}\n`)
writeFileSync(resolve(dir, 'about.json'), cardText(card))
console.log(`${basename(dir)}  ${leaves} leaves  ${scan}  from ${basename(source)}`)
