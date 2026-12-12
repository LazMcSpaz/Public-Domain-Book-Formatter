import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { defaultVoice } from '@core/annotate/voice'
import { createSavedRun, serializeBookFile } from '@core/project'
import { cardText, catalogueCard, type ShelfAbout } from '@core/sync'

/**
 * `scripts/shelf-card.ts` writes a book's catalogue card and nothing else,
 * with no browser. `drive.mjs card` writes the card too (and the sheets), and
 * so does the app on every save: one card, laid out one way, whichever door it
 * went up through, or a card rewritten by another door comes back as a
 * whole-file diff. This runs the script itself, as a session does, on a
 * made-up book.
 */
const REPO = fileURLToPath(new URL('..', import.meta.url))
const dir = mkdtempSync(join(tmpdir(), 'shelf-card-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const KEY = 'made-up.pdf\u000012345\u00001700000000000'
const SCAN = 'scans/0000000000000000000000000000000000000000000000000000000000000000.pdf'

function bookJson(): string {
  const run = createSavedRun({
    key: KEY,
    fileName: 'made-up.pdf',
    pageCount: 3,
    leafCount: 3,
    transcriptions: [
      {
        pageIndex: 0,
        role: 'body',
        blocks: [
          { kind: 'paragraph', text: 'A made-up sentence on the first leaf.' },
          { kind: 'paragraph', text: 'A secnod made-up sentence after it.' }
        ],
        queries: [
          { quote: 'secnod', why: 'A made-up question for the editor.', kind: 'printers-error' }
        ],
        uncertain: [],
        furniture: {}
      } as never
    ],
    failures: [],
    usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 },
    modelId: '',
    identityAnswers: {},
    // Every count on the card different from every other, so a card that
    // reads one count into another field cannot pass: one note, three edits
    // that correct the book (the note and two of text), and two marks.
    edits: [
      { kind: 'note', noteId: 'ed1', blockId: 'p0b0', at: 6, text: 'A made-up note.' },
      { kind: 'text', blockId: 'p0b0', text: 'A made-up sentence on the first page.' },
      { kind: 'text', blockId: 'p0b1', text: 'A second made-up sentence after it.' },
      ...[0, 1].map((i) => ({
        kind: 'highlight' as const,
        highlightId: `hl${i}`,
        blockId: 'p0b0',
        quote: 'made-up',
        from: 2,
        to: 9,
        tag: 'glossary' as const,
        madeAt: '2026-01-01T00:00:00.000Z'
      }))
    ],
    complete: false
  })
  return serializeBookFile({
    run,
    answers: {},
    voice: defaultVoice(),
    scan: { path: SCAN, fileName: 'made-up.pdf', bytes: 12345, key: KEY }
  })
}

function shelfCard(bookDir: string) {
  return spawnSync(
    process.execPath,
    [
      join(REPO, 'node_modules', 'vite-node', 'vite-node.mjs'),
      '--config',
      'vitest.config.ts',
      'scripts/shelf-card.ts',
      bookDir
    ],
    { cwd: REPO, encoding: 'utf8' }
  )
}

describe('shelf-card.ts', () => {
  it('writes the card drive.mjs card and the app write, byte for byte, and no sheet', () => {
    const book = join(dir, 'shelf', 'books', 'Made-Up-Book-abc123')
    mkdirSync(book, { recursive: true })
    const json = bookJson()
    // With a byte-order mark, as Windows PowerShell writes it.
    writeFileSync(join(book, 'book.json'), `\uFEFF${json}`)
    const sheets = { 'rulings.md': '# Written by hand\n', 'queries.md': '# Also by hand\n' }
    for (const [name, text] of Object.entries(sheets)) writeFileSync(join(book, name), text)

    const run = shelfCard(book)
    expect(run.status, run.stderr).toBe(0)
    const written = readFileSync(join(book, 'about.json'), 'utf8')
    const card = JSON.parse(written) as ShelfAbout
    // The same builder and layout, at the moment it was written.
    expect(written).toBe(cardText(catalogueCard(KEY, json, SCAN, new Date(card.savedAt))))
    // Every field but the time, pinned: what the shelf's list shows for this
    // book. A card that called a third-read book complete, or counted its
    // notes as its corrections, would list it wrong whatever the layout.
    const { savedAt, ...rest } = card
    expect(Number.isNaN(Date.parse(savedAt))).toBe(false)
    expect(rest).toEqual({
      key: KEY,
      fileName: 'made-up.pdf',
      pageCount: 3,
      notes: 1,
      corrections: 3,
      marked: 2,
      facts: 0,
      complete: false,
      read: 1,
      queries: { raised: 1, waiting: 1, held: 0 },
      scanPath: SCAN
    })
    // Two spaces and no final newline: the layout every card on the shelf has.
    expect(written).toBe(JSON.stringify(card, null, 2))
    // The sheets are left as they were.
    for (const [name, text] of Object.entries(sheets)) {
      expect(readFileSync(join(book, name), 'utf8')).toBe(text)
    }
    expect(existsSync(join(book, 'proposals.md'))).toBe(false)
  }, 60_000)

  it('refuses a book folder inside a copy of the tools, and writes nothing', () => {
    // A stand-in for a copy of the tools: a folder whose package.json is theirs.
    const tools = join(dir, 'tools-copy')
    const book = join(tools, 'books', 'Made-Up-Book-abc123')
    mkdirSync(book, { recursive: true })
    writeFileSync(join(tools, 'package.json'), readFileSync(join(REPO, 'package.json')))
    writeFileSync(join(book, 'book.json'), bookJson())

    const run = shelfCard(book)
    expect(run.status).not.toBe(0)
    expect(run.stderr).toMatch(/inside the tools repository/u)
    expect(existsSync(join(book, 'about.json'))).toBe(false)
  }, 60_000)
})
