/**
 * How `scripts/writing/prose_lint.py`, the project's copy of the owner's
 * writing skill's script, reads the shelf's own files, on made-up pieces in a
 * temporary folder (`fixtures/prose-lint.ts`): introduction sheets (one piece
 * each, without their subheadings, rule, note and signature), glossary drafts
 * and notes, a sentence that holds an initial or a title, and the names the
 * ledger of openings gives pieces. Its rules are `prose-lint.test.ts`.
 */
import { describe, expect, it } from 'vitest'
import { CLEAN, ledger, scratch } from './fixtures/prose-lint'

const { put, lint } = scratch()

describe("the project copy of prose_lint.py reads the shelf's own files", () => {
  it('keeps an initial or a title inside its sentence', () => {
    const initial = put(
      'initial.txt',
      `${CLEAN.replace('Brother Anselm kept', 'In 1900 Herbert A. Smith kept')}\n`
    )
    const title = put(
      'title.txt',
      `${CLEAN.replace('Brother Anselm kept his', 'Mme. Agnes kept her')}\n`
    )
    const initials = put(
      'initials.txt',
      `${CLEAN.replace('Brother Anselm kept', 'The letters of A. P. Tobit say Brother Anselm kept')}\n`
    )
    const r = lint([initial, title, initials])
    expect(r.out).toMatch(/^ {2}initial\.txt +In 1900 Herbert A\. Smith kept his bees in seven/mu)
    expect(r.out).toMatch(/^ {2}title\.txt +Mme\. Agnes kept her bees in seven/mu)
    expect(r.out).toMatch(
      /^ {2}initials\.txt +The letters of A\. P\. Tobit say Brother Anselm kept/mu
    )
    expect(r.status).toBe(0)
  })

  it('ends a sentence at a capital that is not an initial in a name', () => {
    // Before a common first word, or after a word that is not a name, a
    // capital and a full stop end the sentence, so the opening window stays two sentences.
    const war = put(
      'war.txt',
      `Brother Anselm came home after World War I. The hives were empty. ${CLEAN}\n`
    )
    const appendix = put(
      'appendix.txt',
      `His weights are in Appendix B. Then come the swarms. ${CLEAN}\n`
    )
    const vitamin = put(
      'vitamin.txt',
      `Old Tobit fed his bees sugar and vitamin C. Agnes sold him the sugar. ${CLEAN}\n`
    )
    const r = lint([war, appendix, vitamin])
    expect(r.out).toMatch(/^ {2}war\.txt +Brother Anselm came home after World War I\.$/mu)
    expect(r.out).toMatch(/^ {2}appendix\.txt +His weights are in Appendix B\.$/mu)
    expect(r.out).toMatch(/^ {2}vitamin\.txt +Old Tobit fed his bees sugar and vitamin C\.$/mu)
  })

  it('names pieces that share a heading by as much of their path as tells them apart', () => {
    const a = put('Made-Up-BookC/covers/blurb.txt', `${CLEAN}\n`)
    const b = put(
      'Made-Up-BookD/covers/blurb.txt',
      `${CLEAN.replace('Brother Anselm', 'Old Tobit')}\n`
    )
    const r = lint(['--against', a, b])
    expect(r.out).toMatch(/^ {2}Made-Up-BookC\/covers\/blurb\.txt +Brother Anselm/mu)
    expect(r.out).toMatch(/^> Made-Up-BookD\/covers\/blurb\.txt +Old Tobit/mu)
  })

  it("reads the shelf's introduction sheets without their rule, note and signature", () => {
    const sheet = (opening: string, close: string) =>
      [
        '# Before You Begin',
        '',
        '*Editor’s introduction, set as front matter.*',
        '',
        '---',
        '',
        `${opening} ${CLEAN}`,
        '',
        close,
        '',
        'Etsu T. Dhent',
        ''
      ].join('\n')
    const a = put(
      'Made-Up-BookA/introduction.md',
      sheet('In the spring the hives woke.', 'So the bees came home.')
    )
    const b = put(
      'Made-Up-BookB/introduction.md',
      sheet('In the autumn the hives slept.', 'The ink is red.')
    )
    const r = lint([a, b])
    expect(r.out).not.toContain('same three words')
    expect(r.out).toMatch(/^ {2}Made-Up-BookA\/introduction\.md +In the spring the hives woke\./mu)
    expect(r.out).toMatch(/^ {2}Made-Up-BookB\/introduction\.md +In the autumn the hives slept\./mu)
    expect(r.out).toContain('shape: last sentence opens like a summing-up: So the bees came home.')
    expect(r.status).toBe(0)
  })

  it('reads an introduction sheet with subheadings as one piece, its subheadings left out', () => {
    const sheet = (opening: string, sections: string[]) =>
      [
        '# Before You Begin',
        '',
        '*Editor’s introduction, set as front matter.*',
        '',
        '---',
        '',
        opening,
        ...sections.flatMap((section) => ['', section]),
        '',
        'Etsu T. Dhent',
        ''
      ].join('\n')
    const one = put(
      'Made-Up-BookE/introduction.md',
      sheet(CLEAN, [
        '## What serves as a hive',
        '',
        'Two things are worth knowing before you lift a lid: the smoke and the hour.',
        'The bees are calmer in the evening, when the foragers are home and the air has cooled.'
      ])
    )
    const r = lint([one])
    // One piece: the second section's opening is not the piece's, and its
    // heading is not read as prose ("serves as" is allowed no use).
    expect(ledger(r.out, 'Before You Begin')).toHaveLength(1)
    expect(r.out).not.toContain('What serves as a hive')
    expect(r.out).toContain('1 pieces, 1 clean, 0 with a failed opening.')
    expect(r.status).toBe(0)
    // Nine subsections do not make nine more pieces, which would raise the
    // share line and hide a habit the new piece shares with two others.
    const months = [...'123456789'].map(
      (n) =>
        `## Month ${n}\n\nIn month ${n} the hives were weighed, and the figure went in the margin.`
    )
    const long = put(
      'sheet-set/introduction.md',
      sheet('In the spring the hives woke, all seven of them, one after another.', months)
    )
    const would = (from: string) =>
      CLEAN.replace('Brother Anselm', from).replace(
        'The bees lived.',
        'The bees lived. I would have done the same.'
      )
    const agnes = put('sheet-set/agnes.txt', `${would('Sister Agnes')}\n`)
    const tobit = put('sheet-set/tobit.txt', `${would('Old Tobit')}\n`)
    const fresh = put('sheet-set/new.txt', `${would('Brother Anselm')}\n`)
    const set = lint(['--against', long, '--against', agnes, '--against', tobit, fresh])
    expect(set.out).toContain('THE LEDGER OF OPENINGS (4 pieces: 1 new')
    expect(set.out).toContain(
      'I would ...: in 3 of 4 pieces (allowance 2): agnes.txt, tobit.txt, new.txt'
    )
  })

  it('shows a label in the ledger whole, however long', () => {
    const folder = 'Made-Up-Author-TheLongestTitleOnTheShelf'
    const a = put(`${folder}-aaa111/introduction.md`, `# Before You Begin\n\n${CLEAN}\n`)
    const b = put(
      `${folder}-bbb222/introduction.md`,
      `# Before You Begin\n\n${CLEAN.replace('Brother Anselm', 'Old Tobit')}\n`
    )
    const r = lint([a, b])
    expect(r.out).toMatch(
      new RegExp(`^ {2}${folder}-aaa111/introduction\\.md +Brother Anselm kept`, 'mu')
    )
    expect(r.out).toMatch(
      new RegExp(`^ {2}${folder}-bbb222/introduction\\.md +Old Tobit kept`, 'mu')
    )
  })

  it('reads a glossary draft as a piece per entry and a list of notes as a piece per note', () => {
    const glossary = put(
      'glossary-round-1.txt',
      [
        'A small circle after a word marks its entry here. There are 2 entries.',
        '',
        '<b>Heron.</b> A wading bird of the river meadows, grey and patient.',
        '',
        '<b>Hive.</b> A straw basket for bees, turned upside down on a board.',
        ''
      ].join('\n')
    )
    const notes = put(
      'notes-round-1.json',
      JSON.stringify([
        {
          blockId: 'p1b1',
          anchorText: 'the flood',
          text: 'The river rose in <i>March</i>.',
          noteId: 'made01'
        }
      ])
    )
    const r = lint([glossary, notes])
    expect(r.out).toMatch(/^ {2}Heron +A wading bird of the river meadows/mu)
    expect(r.out).toMatch(/^ {2}Hive +A straw basket for bees/mu)
    expect(r.out).toMatch(/^ {2}made01 +The river rose in March\./mu)
    expect(r.out).toContain('4 pieces, 4 clean, 0 with a failed opening.')
  })
})
