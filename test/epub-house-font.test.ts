/**
 * The e-book carries the house font only when the book uses a character it is
 * for, and applies it to those characters alone (docs/specs/house-font.md).
 *
 * `scripts/epub-of.ts` is run on a made-up book in a temporary folder, the
 * result packed the way commands.md packs it, and the packed file opened.
 */
import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { payloadRange, readZipDirectory } from '@core/epub'

const REPO = process.cwd()

function bookJson(paragraphs: string[]): string {
  return JSON.stringify({
    run: {
      key: 'made-up',
      transcriptions: [
        {
          pageIndex: 0,
          role: 'body',
          uncertain: [],
          furniture: {},
          blocks: [
            { kind: 'heading', text: 'One', level: 1 },
            ...paragraphs.map((text) => ({ kind: 'paragraph', text }))
          ]
        }
      ],
      edits: []
    },
    answers: { export: { title: 'A Made-up Book', author: 'Nobody' } }
  })
}

/** Build and pack the e-book; the packed file's entries, as text or bytes. */
function epubOf(paragraphs: string[]): Map<string, Buffer> {
  const dir = mkdtempSync(join(tmpdir(), 'epub-house-'))
  const bookDir = join(dir, 'book')
  spawnSync('mkdir', ['-p', bookDir])
  writeFileSync(join(bookDir, 'book.json'), bookJson(paragraphs))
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
  const packed = join(dir, 'book.epub')
  spawnSync('zip', ['-X0', packed, 'mimetype'], { cwd: out })
  spawnSync('zip', ['-Xr9D', packed, 'META-INF', 'OEBPS'], { cwd: out })
  const bytes = new Uint8Array(readFileSync(packed))
  const files = new Map<string, Buffer>()
  for (const entry of readZipDirectory(bytes)) {
    const { from, to } = payloadRange(bytes, entry)
    const raw = Buffer.from(bytes.subarray(from, to))
    files.set(entry.name, entry.method === 8 ? inflateRawSync(raw) : raw)
  }
  return files
}

describe('the e-book and the house font', () => {
  it('carries the font, lists it and applies it to the signs alone', () => {
    const files = epubOf(['The sign △ and the numeral F̄, with Mʳ and 𓂋, in plain words.'])
    const font = files.get('OEBPS/fonts/LibriVetusHouse-Regular.ttf')
    expect(
      font?.equals(readFileSync('public/fonts/libri-vetus-house/LibriVetusHouse-Regular.ttf'))
    ).toBe(true)
    const opf = files.get('OEBPS/content.opf')!.toString('utf8')
    expect(opf).toContain(
      '<item id="font-house" href="fonts/LibriVetusHouse-Regular.ttf" media-type="font/ttf"/>'
    )
    const css = files.get('OEBPS/style.css')!.toString('utf8')
    expect(css).toMatch(/@font-face \{ font-family: "Libri Vetus House"; src: url\(fonts\//u)
    expect(css).toMatch(/span\.lvh \{ font-family: "Libri Vetus House"/u)
    // The rule is on the class only: nothing else is ever set in it.
    const naming = [...css.matchAll(/([^{}]+)\{([^}]*)\}/gu)]
      .filter((rule) => rule[2]!.includes('Libri Vetus House'))
      .map((rule) => rule[1]!.trim())
    expect(naming).toEqual(['@font-face', 'span.lvh'])
    const chapter = [...files.entries()].find(([n]) => /c001\.xhtml$/u.test(n))![1].toString()
    expect(chapter).toContain(
      'The sign <span class="lvh">△</span> and the numeral <span class="lvh">F̄</span>, ' +
        'with M<span class="lvh">ʳ</span> and <span class="lvh">𓂋</span>, in plain words.'
    )
  })

  it("sets a Sanskrit letter a reader's face may lack, and a letter typed with its dot, in it", () => {
    // The owner's ruling of 12 December 2026, as part 2 did for the signs.
    const files = epubOf(['A made-up Nirvāṇa and a typed Chandraman\u0323am, in plain words.'])
    expect(files.has('OEBPS/fonts/LibriVetusHouse-Regular.ttf')).toBe(true)
    const chapter = [...files.entries()].find(([n]) => /c001\.xhtml$/u.test(n))![1].toString()
    expect(chapter).toContain(
      'A made-up Nirvā<span class="lvh">ṇ</span>a and a typed ' +
        'Chandrama<span class="lvh">n\u0323</span>am, in plain words.'
    )
  })

  it('gives a book that uses none of them no font, no rule and no span', () => {
    // ā ī ū ñ ś are left to the reader's face, which has them.
    const files = epubOf(['Plain words, Greek: λόγος, and Āśrama, Sūtra, Īśvara and Saññā.'])
    expect([...files.keys()].some((n) => n.includes('fonts/'))).toBe(false)
    expect(files.get('OEBPS/content.opf')!.toString()).not.toContain('font')
    expect(files.get('OEBPS/style.css')!.toString()).not.toContain('Libri Vetus House')
    const all = [...files.values()].map((b) => b.toString('latin1')).join('')
    expect(all).not.toContain('lvh')
  })
})
