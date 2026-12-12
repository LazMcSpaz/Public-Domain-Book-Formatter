import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { assembleBook } from '@core/assemble'
import { applyEdits, newSection, type BookEdit } from '@core/edits'
import {
  fixedWidthMeasurer,
  layoutWithToc,
  type LaidOutBook,
  type LaidOutPage,
  type PositionedLine
} from '@core/layout'
import { defaultStyleProfile } from '@core/style'
import { added, leaves, words } from './fixtures/sections'

/**
 * A section added from a file (`drive.mjs section add`) prints where a galley
 * one does: in the front matter, in the contents and in the e-book. Every
 * book here is made up; making and placing one is `test/sections.test.ts`.
 */

describe('a section added from a file prints as a galley one does', () => {
  const measurer = fixedWidthMeasurer(0.5)
  const lines = (page: LaidOutPage): PositionedLine[] =>
    page.items.filter((i): i is PositionedLine => i.kind === 'line')
  const textOf = (page: LaidOutPage): string =>
    lines(page)
      .flatMap((l) => l.runs.map((r) => r.text))
      .join(' ')
  const laidOut = (edits: BookEdit[]): LaidOutBook =>
    layoutWithToc(applyEdits(assembleBook(leaves()), edits), defaultStyleProfile(), measurer, {
      edition: { title: 'A Made-up Treatise', author: 'Nobody' }
    })

  const result = added([], {
    title: 'Introduction',
    text: `${words('intro', 120)}\n\n${words('more', 120)}`,
    place: { kind: 'front' },
    sectionId: 'intro'
  })
  const book = laidOut(result.edits)

  it('opens in the front matter, numbered in roman, before the body', () => {
    const opener = book.chapterPages.find((c) => c.id === 'intro-title')
    expect(opener, 'the section is listed among the openings').toBeDefined()
    const page = book.pages[opener!.pageIndex]!
    expect(page.section).toBe('front')
    const firstBody = book.pages.find((pg) => pg.section === 'body')!
    expect(opener!.pageIndex).toBeLessThan(firstBody.index)
    const numbered = book.pages.find(
      (pg) => pg.section === 'front' && textOf(pg).includes('intro0')
    )!
    if (numbered.folio !== null) expect(numbered.folio).toMatch(/^[ivxlcdm]+$/u)
  })

  it('is in the contents, ahead of the chapters, with its page', () => {
    const contents = book.pages
      .filter((pg) => pg.kind === 'contents')
      .map(textOf)
      .join(' ')
    expect(contents).toMatch(/Introduction/u)
    expect(contents.indexOf('Introduction')).toBeLessThan(contents.search(/Of the Air/iu))
  })

  it('lays out exactly as the galley’s record of the same section', () => {
    const galley = [newSection('front', { sectionId: 'intro' })].map((s) => ({
      ...s,
      text: result.section.text
    }))
    expect(JSON.stringify(laidOut(galley))).toBe(JSON.stringify(book))
  })

  it('is a file of its own in the e-book, listed and read before the body', () => {
    const dir = mkdtempSync(join(tmpdir(), 'section-add-epub-'))
    const bookDir = join(dir, 'book')
    mkdirSync(bookDir)
    writeFileSync(
      join(bookDir, 'book.json'),
      JSON.stringify({
        run: { key: 'made-up', transcriptions: leaves(), edits: result.edits },
        answers: { export: { title: 'A Made-up Treatise', author: 'Nobody' } }
      })
    )
    const out = join(dir, 'out')
    const ran = spawnSync(
      process.execPath,
      [
        join(process.cwd(), 'node_modules', 'vite-node', 'vite-node.mjs'),
        '--config',
        'vitest.config.ts',
        'scripts/epub-of.ts',
        bookDir,
        out
      ],
      { cwd: process.cwd(), encoding: 'utf8' }
    )
    if (ran.status !== 0) throw new Error(ran.stderr || ran.stdout)
    const oebps = join(out, 'OEBPS')
    const nav = readFileSync(join(oebps, 'nav.xhtml'), 'utf8')
    const opf = readFileSync(join(oebps, 'content.opf'), 'utf8')
    const own = readdirSync(oebps).find(
      (name) =>
        /^s\d+\.xhtml$/u.test(name) && readFileSync(join(oebps, name), 'utf8').includes('intro0')
    )
    expect(own, 'the section has a file of its own').toBeDefined()
    expect(readFileSync(join(oebps, own!), 'utf8')).toContain('<h2>Introduction</h2>')
    expect(nav.indexOf(`href="${own}"`)).toBeGreaterThan(-1)
    expect(nav.indexOf(`href="${own}"`)).toBeLessThan(nav.search(/Of the Air/iu))
    expect(opf.indexOf('<itemref idref="intro"/>')).toBeGreaterThan(-1)
    expect(opf.indexOf('<itemref idref="intro"/>')).toBeLessThan(opf.indexOf('idref="c0"'))
  }, 60_000)
})
