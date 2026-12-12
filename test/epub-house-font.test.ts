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
import { markHouseSigns } from '../scripts/lib/epub-house-font'

const REPO = process.cwd()

/** A paragraph: its text, or its text with the words set in italic and in bold. */
type Paragraph = string | { text: string; emphasis?: number[]; strong?: number[] }

function bookJson(paragraphs: Paragraph[], heading = 'One'): string {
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
            { kind: 'heading', text: heading, level: 1 },
            ...paragraphs.map((p) => ({
              kind: 'paragraph',
              ...(typeof p === 'string' ? { text: p } : p)
            }))
          ]
        }
      ],
      edits: []
    },
    answers: { export: { title: 'A Made-up Book', author: 'Nobody' } }
  })
}

/** Build and pack the e-book; the packed file's entries, as text or bytes. */
function epubOf(paragraphs: Paragraph[], heading?: string): Map<string, Buffer> {
  const dir = mkdtempSync(join(tmpdir(), 'epub-house-'))
  const bookDir = join(dir, 'book')
  spawnSync('mkdir', ['-p', bookDir])
  writeFileSync(join(bookDir, 'book.json'), bookJson(paragraphs, heading))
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

  it('leaves a Sanskrit letter in a bold, italic or bold italic run, or a heading, to the reader', () => {
    // The owner's second ruling of 12 December 2026: the house font is
    // upright and regular only, so in a bold or italic run the letter is left
    // to the reader's face, which may have the weight or the slant. A letter
    // typed with its mark is still set in the house font.
    const files = epubOf(
      [{ text: 'Kaṇra kaṇra kaṇra kan\u0323ra and kaṇra.', strong: [0, 2, 3], emphasis: [1, 2] }],
      'Of Nirvāṇa'
    )
    const chapter = [...files.entries()].find(([n]) => /c001\.xhtml$/u.test(n))![1].toString()
    expect(chapter).toContain('<h2>Of Nirvāṇa</h2>')
    expect(chapter).toContain(
      '<b>Kaṇra</b> <i>kaṇra</i> <i><b>kaṇra</b></i> ' +
        '<b>ka<span class="lvh">n\u0323</span>ra</b> and ka<span class="lvh">ṇ</span>ra.'
    )
    expect(files.has('OEBPS/fonts/LibriVetusHouse-Regular.ttf')).toBe(true)
  })

  it('reads the style of each stretch from the elements open round it', () => {
    const marked = (xhtml: string) => markHouseSigns(xhtml).xhtml
    expect(marked('<p>ṇ <b>ṇ</b> ṇ <em>ṇ</em> <strong class="x">ṇ</strong> ṇ</p>')).toBe(
      '<p><span class="lvh">ṇ</span> <b>ṇ</b> <span class="lvh">ṇ</span> <em>ṇ</em> ' +
        '<strong class="x">ṇ</strong> <span class="lvh">ṇ</span></p>'
    )
    expect(marked('<h2 id="a">ṇ</h2><table><tr><th>ṇ</th><td>ṇ</td></tr></table>')).toBe(
      '<h2 id="a">ṇ</h2><table><tr><th>ṇ</th><td><span class="lvh">ṇ</span></td></tr></table>'
    )
    // Tags that only begin like one of them, and an empty one, change nothing.
    expect(marked('<body><img src="x" alt="ṇ"/><br/><hr/><i/>ṇ</body>')).toBe(
      '<body><img src="x" alt="ṇ"/><br/><hr/><i/><span class="lvh">ṇ</span></body>'
    )
    // An empty tag written with a space opens nothing either.
    expect(marked('<p><i />ṇ <b />ṇ</p>')).toBe(
      '<p><i /><span class="lvh">ṇ</span> <b /><span class="lvh">ṇ</span></p>'
    )
    // A typed pair and a sign keep the house font in a bold run.
    expect(marked('<b>n\u0323 △ ṇ</b>')).toBe(
      '<b><span class="lvh">n\u0323</span> <span class="lvh">△</span> ṇ</b>'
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
