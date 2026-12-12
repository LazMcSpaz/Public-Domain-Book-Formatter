/**
 * Commentary: the book's own comment, set in smaller type under the passage it
 * comments on, in the body (a translator's notes under each numbered paragraph
 * of his text). Neither a footnote (no mark, not at the foot) nor a quotation.
 *
 * And the name. In a book file `"kind": "note"` is the editor's own footnote,
 * an edit; the block kind is `commentary`, so one word never means two things
 * in one file. The blocks the first reading to use it stored as `note` are read
 * as commentary, and nothing else changes meaning.
 *
 * Every text here is made up.
 */
import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  englishHyphenator,
  fixedWidthMeasurer,
  layout,
  type LaidOutBook,
  type PositionedLine
} from '@core/layout'
import { defaultStyleProfile } from '@core/style'
import { assembleBook, type BookBlock, type BookDocument } from '@core/assemble'
import { applyEdits, type BookEdit } from '@core/edits'
import { checkPageTurns } from '@core/coherence'
import { readChapter } from '@core/speech'
import { migrateSavedRun } from '@core/project'
import { BLOCK_KINDS, parsePageTranscription, type PageTranscription } from '@core/transcribe'

const measurer = fixedWidthMeasurer(0.5)
const hyphenate = englishHyphenator()

const PASSAGE =
  'When the river is high the general waits on the near bank and lets the enemy tire himself in the crossing.'
const COMMENT =
  'The commentators agree that the waiting is the whole of the lesson, and that a general who cannot bear to be thought idle will always be beaten by one who can, whatever the strength of the two armies.'

function doc(blocks: BookBlock[]): BookDocument {
  return {
    blocks,
    footnotes: [],
    chapters: [],
    asides: [],
    illustrations: [],
    sections: [],
    skipped: [],
    synopsesUnmatched: []
  }
}

const block = (id: string, kind: BookBlock['kind'], text: string, pages = [0]): BookBlock => ({
  id,
  kind,
  text,
  sourcePages: pages
})

/** The text block's lines, as the engine placed them. */
function bodyLines(book: LaidOutBook): { line: PositionedLine; frameX: number }[] {
  return book.pages
    .filter((p) => p.section === 'body')
    .flatMap((p) =>
      p.items
        .filter(
          (i): i is PositionedLine =>
            i.kind === 'line' &&
            i.runs.length > 0 &&
            i.baselinePt > p.frame.yPt &&
            i.baselinePt < p.frame.yPt + p.frame.heightPt
        )
        .map((line) => ({ line, frameX: p.frame.xPt }))
    )
}

const textOf = (line: PositionedLine): string => line.runs.map((r) => r.text).join(' ')

function laidOut(kind: BookBlock['kind'], withHyphens = true): LaidOutBook {
  return layout(
    doc([block('p0b0', 'paragraph', PASSAGE), block('p0b1', kind, COMMENT)]),
    // A measure (found by trying) at which the breaker takes a hyphen in the
    // comment when it is offered one.
    {
      ...defaultStyleProfile(),
      paragraphIndentEms: 1.5,
      margins: { top: 0.75, bottom: 0.75, inner: 0.75, outer: 2 }
    },
    measurer,
    {
      edition: { title: 'T', author: 'A', editionDate: '2026' },
      ...(withHyphens ? { hyphenate } : {})
    }
  )
}

describe('commentary on the page', () => {
  it('is set at 0.85 of the body size, flush on the full measure, with no indent', () => {
    const lines = bodyLines(laidOut('commentary'))
    const body = defaultStyleProfile().bodyFontSize
    const passage = lines.filter((l) => l.line.runs[0]!.sizePt === body)
    const comment = lines.filter((l) => l.line.runs[0]!.sizePt === body * 0.85)
    expect(passage.length).toBeGreaterThan(0)
    expect(comment.length).toBeGreaterThan(1)
    expect(comment.map((l) => textOf(l.line)).join(' ')).toContain('the whole of the lesson')
    // Every line of it starts at the frame's edge: no indent, no inset.
    for (const { line, frameX } of comment) expect(line.runs[0]!.xPt).toBeCloseTo(frameX, 6)
    // As a paragraph in its place would not: its first line is indented.
    const asParagraph = bodyLines(laidOut('paragraph'))
    const second = asParagraph.find((l) => textOf(l.line).startsWith('The commentators'))!
    expect(second.line.runs[0]!.xPt).toBeGreaterThan(second.frameX)
  })

  it('is hyphenated like the prose it sits under', () => {
    // A block left out of the prose rules is never offered a hyphen.
    const comment = (book: LaidOutBook) =>
      bodyLines(book)
        .filter((l) => l.line.runs[0]!.sizePt < defaultStyleProfile().bodyFontSize)
        .map((l) => textOf(l.line))
    expect(comment(laidOut('commentary'))).toContain(
      'whole of the lesson, and that a general who can-'
    )
    expect(comment(laidOut('commentary', false)).some((t) => t.endsWith('-'))).toBe(false)
  })
})

describe('commentary across a page turn', () => {
  const leaf = (pageIndex: number, blocks: PageTranscription['blocks']): PageTranscription =>
    ({ pageIndex, role: 'body', blocks, uncertain: [], furniture: {} }) as PageTranscription

  it('is joined into one block when it runs on to the next leaf', () => {
    const book = assembleBook([
      leaf(0, [
        { kind: 'paragraph', text: PASSAGE },
        { kind: 'commentary', text: 'The waiting is the whole of the', continuesNext: true }
      ]),
      leaf(1, [{ kind: 'commentary', text: 'lesson, they say.', continuesPrevious: true }])
    ])
    const comments = book.blocks.filter((b) => b.kind === 'commentary')
    expect(comments.map((b) => b.text)).toEqual([
      'The waiting is the whole of the lesson, they say.'
    ])
    expect(comments[0]!.sourcePages).toEqual([0, 1])
  })

  it('is checked at a page turn the way a paragraph is', () => {
    const findings = checkPageTurns([
      block('p3b0', 'commentary', 'The waiting is the whole of the', [3]),
      block('p4b0', 'commentary', 'lesson, they say.', [4])
    ])
    expect(findings.map((f) => f.signals)).toEqual([['no-stop', 'lower-start']])
  })
})

describe('commentary read aloud', () => {
  it('is read, not reported unread', () => {
    const script = readChapter(
      {
        ...doc([
          block('p0b0', 'heading', 'ON WAITING'),
          block('p0b1', 'paragraph', PASSAGE),
          block('p0b2', 'commentary', COMMENT)
        ]),
        chapters: [{ id: 'p0b0', title: 'ON WAITING', level: 1 }] as BookDocument['chapters']
      },
      0
    )
    expect(script.unread).toEqual([])
    expect(script.pieces.map((p) => p.text ?? '').join(' ')).toContain('the whole of the lesson')
  })
})

describe('commentary in the e-book', () => {
  const REPO = process.cwd()

  function epubFiles(blocks: { kind: string; text: string }[]): Map<string, string> {
    const dir = mkdtempSync(join(tmpdir(), 'epub-commentary-'))
    const bookDir = join(dir, 'book')
    mkdirSync(bookDir)
    writeFileSync(
      join(bookDir, 'book.json'),
      JSON.stringify({
        run: {
          key: 'made-up',
          transcriptions: [
            {
              pageIndex: 0,
              role: 'body',
              uncertain: [],
              furniture: {},
              blocks: [{ kind: 'heading', text: 'One', level: 1 }, ...blocks]
            }
          ],
          edits: []
        },
        answers: { export: { title: 'A Made-up Book', author: 'Nobody' } }
      })
    )
    const out = join(dir, 'out')
    const run = spawnSync(
      process.execPath,
      [
        join(REPO, 'node_modules', 'vite-node', 'vite-node.mjs'),
        '--config',
        'vitest.config.ts',
        'scripts/epub-of.ts',
        bookDir,
        out
      ],
      { cwd: REPO, encoding: 'utf8' }
    )
    if (run.status !== 0) throw new Error(run.stderr || run.stdout)
    const files = new Map<string, string>()
    for (const name of readdirSync(join(out, 'OEBPS'))) {
      if (/\.(x?html|css)$/u.test(name)) {
        files.set(name, readFileSync(join(out, 'OEBPS', name), 'utf8'))
      }
    }
    return files
  }

  it('sets it in a style of its own, which only a book with commentary carries', () => {
    const withIt = epubFiles([
      { kind: 'paragraph', text: PASSAGE },
      { kind: 'commentary', text: COMMENT }
    ])
    const chapters = [...withIt.entries()].filter(([name]) => name !== 'style.css')
    expect(chapters.some(([, text]) => text.includes('<p class="commentary"'))).toBe(true)
    expect(withIt.get('style.css')).toContain('p.commentary {')

    const without = epubFiles([{ kind: 'paragraph', text: PASSAGE }])
    expect(without.get('style.css')).not.toContain('commentary')
    // And never the footnotes' class, which is `note`.
    expect(withIt.get('style.css')).not.toContain('p.note')
  }, 60_000)
})

describe('commentary in the app', () => {
  // The editor and the reading view class a block `galley-<kind>`; a kind with
  // no rule of its own is shown at full size, unlike the page it will print on.
  const css = readFileSync(join(process.cwd(), 'src', 'app', 'styles.css'), 'utf8')

  it('is shown in the reduced size the page sets it in', () => {
    const rule = /^\.galley-commentary \{([^}]*)\}/mu.exec(css)
    expect(rule, 'a .galley-commentary rule in styles.css').not.toBeNull()
    const size = /font-size:\s*([\d.]+)em/u.exec(rule![1]!)
    const lines = bodyLines(laidOut('commentary'))
    const body = defaultStyleProfile().bodyFontSize
    const comment = lines.find((l) => l.line.runs[0]!.sizePt < body)!
    expect(Number(size?.[1])).toBeCloseTo(comment.line.runs[0]!.sizePt / body, 6)
  })
})

describe('the name: `note` keeps the one meaning it has on the shelf', () => {
  const run = (blocks: unknown[], edits: unknown[] = []) => ({
    schemaVersion: 23,
    key: 'made-up',
    pageCount: 1,
    transcriptions: [{ pageIndex: 0, role: 'body', blocks, uncertain: [], furniture: {} }],
    edits
  })

  it('is not a block kind; commentary is', () => {
    expect(BLOCK_KINDS).toContain('commentary')
    expect(BLOCK_KINDS).not.toContain('note')
  })

  it('reads a block first stored as `note` as commentary, and saves it so', () => {
    const read = migrateSavedRun(
      run([
        { kind: 'paragraph', text: PASSAGE },
        { kind: 'note', text: COMMENT }
      ])
    )
    expect(read.transcriptions[0]!.blocks.map((b) => b.kind)).toEqual(['paragraph', 'commentary'])
  })

  it('reads one as commentary in assembly too, for a script reading the leaves raw', () => {
    const raw = run([{ kind: 'note', text: COMMENT }]).transcriptions as PageTranscription[]
    expect(assembleBook(raw).blocks.map((b) => b.kind)).toEqual(['commentary'])
  })

  it('leaves an editor’s note an editor’s note: a footnote, never a block', () => {
    const edits: BookEdit[] = [
      { kind: 'note', noteId: 'ed1', blockId: 'p0b0', at: 10, text: 'A made-up gloss.' }
    ]
    const read = migrateSavedRun(run([{ kind: 'paragraph', text: PASSAGE }], edits))
    expect(read.edits).toEqual(edits)
    const applied = applyEdits(assembleBook(read.transcriptions), read.edits)
    expect(applied.blocks.map((b) => b.kind)).toEqual(['paragraph'])
    expect(applied.footnotes.map((n) => n.text)).toEqual(['A made-up gloss.'])
  })

  it('keeps a retype or an insert to `note`, made before the rename, as commentary', () => {
    // Made on the branch the kind was first named on: a passage retyped as
    // commentary, and a comment the editor wrote in. Dropping them would set
    // the passage as body text and lose the comment, with nothing said. The
    // editor's own note beside them keeps its kind and its every field.
    const footnote = {
      kind: 'note',
      noteId: 'ed1',
      blockId: 'p0b0',
      at: 10,
      text: 'A made-up gloss.'
    }
    const read = migrateSavedRun(
      run(
        [
          { kind: 'paragraph', text: PASSAGE },
          { kind: 'paragraph', text: COMMENT }
        ],
        [
          { kind: 'retype', blockId: 'p0b1', blockKind: 'note' },
          {
            kind: 'insert',
            insertId: 'i1',
            afterBlockId: 'p0b1',
            blockKind: 'note',
            text: 'A made-up word from the editor.'
          },
          footnote
        ]
      )
    )
    expect(read.edits).toEqual([
      { kind: 'retype', blockId: 'p0b1', blockKind: 'commentary' },
      {
        kind: 'insert',
        insertId: 'i1',
        afterBlockId: 'p0b1',
        blockKind: 'commentary',
        text: 'A made-up word from the editor.'
      },
      footnote
    ])
    const applied = applyEdits(assembleBook(read.transcriptions), read.edits)
    expect(applied.blocks.map((b) => b.kind)).toEqual(['paragraph', 'commentary', 'commentary'])
    expect(applied.footnotes.map((n) => n.text)).toEqual(['A made-up gloss.'])
  })

  it('applies a raw retype or insert to `note` as commentary, for a script reading raw', () => {
    const raw = run([{ kind: 'paragraph', text: PASSAGE }]).transcriptions as PageTranscription[]
    const edits = [
      { kind: 'retype', blockId: 'p0b0', blockKind: 'note' },
      {
        kind: 'insert',
        insertId: 'i1',
        afterBlockId: 'p0b0',
        blockKind: 'note',
        text: 'A made-up word from the editor.'
      }
    ] as unknown as BookEdit[]
    expect(applyEdits(assembleBook(raw), edits).blocks.map((b) => b.kind)).toEqual([
      'commentary',
      'commentary'
    ])
  })

  it('refuses a batch naming a block `note`, and says what to use', () => {
    expect(() =>
      parsePageTranscription({ role: 'body', blocks: [{ kind: 'note', text: COMMENT }] }, 4)
    ).toThrow(/unknown kind "note".*`commentary`/u)
    expect(
      parsePageTranscription({ role: 'body', blocks: [{ kind: 'commentary', text: COMMENT }] }, 4)
        .blocks[0]!.kind
    ).toBe('commentary')
  })
})
