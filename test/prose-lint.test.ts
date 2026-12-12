/**
 * `scripts/writing/prose_lint.py`, the project's copy of the owner's writing
 * skill's script (`docs/specs/writing-without-tells.md`), run as Etsu's
 * editor runs it, on made-up pieces in a temporary folder. It needs
 * `python3`, which CI has for `harness/check.py`.
 *
 * Each addition the project made is held here: the extra counted habits and
 * openings read from a file, the skill's own habits counted across the set,
 * approved pieces read for the set rules only, the shelf's own files
 * (introduction sheets, glossary drafts, notes) read as prose, initials kept
 * inside their sentence, UTF-8 output and exit 2 on any error. That the
 * skill's own patterns stay word for word, and that the skill is installed and
 * preloaded, is `writing-skill.test.ts`.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const REPO = fileURLToPath(new URL('..', import.meta.url))
const SCRIPT = join(REPO, 'scripts', 'writing', 'prose_lint.py')
const dir = mkdtempSync(join(tmpdir(), 'prose-lint-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

/** Writes a made-up file in the temporary folder and gives its path. */
function put(name: string, text: string): string {
  const path = join(dir, name)
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text)
  return path
}

function lint(args: string[]) {
  const r = spawnSync('python3', ['-I', SCRIPT, ...args], { cwd: dir, encoding: 'utf8' })
  expect(r.error, 'python3 must be on the path').toBeUndefined()
  return { status: r.status, out: r.stdout, err: r.stderr }
}

/** The lines of the ledger of openings that name a piece. */
function ledger(out: string, name: string): string[] {
  const head = out.split('\n\n').slice(1, 2).join('')
  return head.split('\n').filter((line) => line.slice(2).startsWith(name))
}

// A piece that breaks no rule: varied sentences, a named case, no tidy closer.
const CLEAN = [
  'Brother Anselm kept his bees in seven straw hives against the south wall of the infirmary garden.',
  'Each spring he counted the queens.',
  'In the wet year of the great flood, when the river rose to the second step of the chapel and',
  'stayed there for nine days, he carried every hive up the ladder into the loft above the bakehouse',
  'and slept beside them on a sack of flour.',
  'The bees lived.',
  'His notes give the weight of honey taken from each hive for twenty years, in a hand that grows',
  'smaller as the columns fill.',
  'Anyone who has kept a hive will know why he wrote the flood year in red ink.'
].join(' ')

// The skill's own example of an opening that restates what was read.
const RESTATING =
  'The chapter you have just read gives each hour of the day and the night to a planet. ' +
  'It does not say how long one of those hours lasts, and that is what this page supplies.'

const LANTERN = CLEAN.replace(
  'Each spring he counted the queens.',
  'Each spring he counted the queens by lantern, with a second lantern on the wall and a third lantern in the hive.'
)

const COUNTED = {
  about: 'Made up for the test.',
  counted: [{ name: 'made-up habit: the lantern', pattern: '\\blanterns?\\b', allowance: 1 }]
}

describe('the project copy of prose_lint.py', () => {
  it('fails an opening that restates what was read', () => {
    const r = lint([put('restating.txt', `${RESTATING}\n${CLEAN}\n`)])
    expect(r.status).toBe(1)
    expect(r.out).toMatch(/^FAIL {2}restating\.txt/mu)
    expect(r.out).toContain('opening: looks back at what was read')
    // Only the second sentence names the gap and says what the page supplies.
    expect(r.out).toContain('opening: names the gap')
    expect(r.out).toContain('opening: announces what the piece will do')
    expect(r.out).toContain('1 pieces, 0 clean, 1 with a failed opening.')
  })

  it('passes a clean piece', () => {
    const r = lint([put('clean.txt', `${CLEAN}\n`)])
    expect(r.err).toBe('')
    expect(r.out).not.toMatch(/^(FAIL|note) /mu)
    expect(r.out).toContain('1 pieces, 1 clean, 0 with a failed opening.')
    expect(r.status).toBe(0)
  })

  it('counts an extra habit read from a file, and only with the file', () => {
    const piece = put('lantern.txt', `${LANTERN}\n`)
    const habits = put('counted.json', JSON.stringify(COUNTED))
    const withFile = lint(['--counted', habits, piece])
    expect(withFile.out).toContain('over allowance: made-up habit: the lantern: 3 (allowance 1)')
    expect(withFile.status).toBe(0)
    expect(lint([piece]).out).not.toContain('made-up habit')
  })

  it('counts a habit across the set when the file gives it "pieces"', () => {
    const habits = put(
      'counted-set.json',
      JSON.stringify({ counted: [{ ...COUNTED.counted[0], pieces: 1 }] })
    )
    const old = put('set/approved.txt', `${LANTERN.replace('Brother Anselm', 'Sister Agnes')}\n`)
    const piece = put('set/new.txt', `${LANTERN}\n`)
    const r = lint(['--counted', habits, '--against', old, piece])
    expect(r.out).toContain(
      'ACROSS THE SET\n  note  made-up habit: the lantern: in 2 of 2 pieces (allowance 1): approved.txt, new.txt'
    )
    expect(r.status).toBe(0)
    // Used by approved pieces alone, it is their history, not the new piece's.
    const plain = put('set/plain.txt', `${CLEAN.replace('Brother Anselm', 'Old Tobit')}\n`)
    const other = put('set/other.txt', `${LANTERN.replace('Brother Anselm', 'Father Ivo')}\n`)
    expect(
      lint(['--counted', habits, '--against', old, '--against', other, plain]).out
    ).not.toContain('ACROSS THE SET')
  })

  it('does not count a new piece clean when it is named across the set', () => {
    const habits = put(
      'counted-clean.json',
      JSON.stringify({ counted: [{ ...COUNTED.counted[0], allowance: 2, pieces: 1 }] })
    )
    const once = CLEAN.replace(
      'Each spring he counted the queens.',
      'Each spring he lit a lantern.'
    )
    const old = put('clean-set/old.txt', `${once.replace('Brother Anselm', 'Sister Agnes')}\n`)
    const piece = put('clean-set/new.txt', `${once}\n`)
    const r = lint(['--counted', habits, '--against', old, piece])
    expect(r.out).not.toMatch(/^(FAIL|note) /mu)
    expect(r.out).toContain('made-up habit: the lantern: in 2 of 2 pieces (allowance 1)')
    expect(r.out).toContain('1 pieces, 0 clean, 0 with a failed opening, 1 named across the set.')
    expect(r.status).toBe(0)
  })

  it("counts the skill's own habits across the set, though each piece keeps its allowance", () => {
    // The skill's warning: "a man who kept a journal" and "I would" in every
    // piece, each within its allowance for one piece.
    const names = ['Brother Anselm', 'Sister Agnes', 'Old Tobit', 'Father Ivo', 'Mother Ruth']
    const notes = put(
      'witness-notes.json',
      JSON.stringify(
        names.map((name, i) => ({
          blockId: `p1b${i}`,
          anchorText: 'the hives',
          noteId: `made${i}`,
          text: `${name} moved the hives in the flood year. A man who kept a journal saw it done. I would have watched from the loft.`
        }))
      )
    )
    const r = lint([notes])
    expect(r.out).not.toContain('over allowance')
    expect(r.out).toContain(
      'ACROSS THE SET\n  note  an unnamed witness brought in (a man who kept a journal, one maker, a teacher of ...): in 5 of 5 pieces (allowance 2): made0, made1, made2, made3, made4\n  note  I would ...: in 5 of 5 pieces (allowance 2)'
    )
    expect(r.out).toContain('5 pieces, 0 clean, 0 with a failed opening, 5 named across the set.')
    expect(r.status).toBe(0)
    // Two pieces of five are under the line: three pieces, and a quarter of the run.
    const two = put(
      'witness-two.json',
      JSON.stringify(
        names.map((name, i) => ({
          blockId: `p2b${i}`,
          anchorText: 'the hives',
          noteId: `two${i}`,
          text:
            i < 2
              ? `${name} moved the hives in the flood year. A man who kept a journal saw it done.`
              : `${name} moved the hives in the flood year, and the bees lived.`
        }))
      )
    )
    expect(lint([two]).out).not.toContain('ACROSS THE SET')
  })

  it('shows a habit of the skill across the set only once a quarter of a long run uses it', () => {
    // Sixteen notes: a quarter of the run is four, more than the three-piece
    // minimum, so the quarter decides.
    const keepers = [...'ABCDEFGHIJKLMNOP'].map((letter) => `Keeper ${letter}`)
    const run = (users: number) =>
      lint([
        put(
          `quarter-${users}.json`,
          JSON.stringify(
            keepers.map((name, i) => ({
              blockId: `q${users}b${i}`,
              anchorText: 'the hives',
              noteId: `q${users}n${i}`,
              text:
                i < users
                  ? `${name} moved the hives in the flood year. A man who kept a journal saw it done.`
                  : `${name} moved the hives in the flood year, and the bees lived.`
            }))
          )
        )
      ])
    const three = run(3)
    expect(three.out).toContain('16 pieces, 16 clean')
    expect(three.out).not.toContain('ACROSS THE SET')
    const four = run(4)
    expect(four.out).toContain(
      'ACROSS THE SET\n  note  an unnamed witness brought in (a man who kept a journal, one maker, a teacher of ...): in 4 of 16 pieces (allowance 3): q4n0, q4n1, q4n2, q4n3\n'
    )
    expect(four.out).toContain(
      '16 pieces, 12 clean, 0 with a failed opening, 4 named across the set.'
    )
  })

  it('fails an opening pattern read from the counted file, and only with the file', () => {
    const habits = put(
      'counted-opening.json',
      JSON.stringify({
        opening: [
          { name: 'made-up opening: the bee-book', pattern: '\\bthe bee-book (?:will|tells)\\b' }
        ]
      })
    )
    const piece = put('opening.txt', `The bee-book will tell you of a flood. ${CLEAN}\n`)
    const r = lint(['--counted', habits, piece])
    expect(r.out).toMatch(/^FAIL {2}opening\.txt/mu)
    expect(r.out).toContain('opening: made-up opening: the bee-book')
    expect(r.status).toBe(1)
    expect(lint([piece]).status).toBe(0)
    // Past the first two sentences, it is not an opening.
    const later = put('later.txt', `${CLEAN} The bee-book tells the rest.\n`)
    expect(lint(['--counted', habits, later]).status).toBe(0)
  })

  it('lists a new piece once when an --against pattern matches it too', () => {
    put('both/old.txt', `${CLEAN.replace('Brother Anselm', 'Sister Agnes')}\n`)
    put('both/new.txt', `${CLEAN}\n`)
    // The new piece by its full path, the approved ones by a pattern that matches it as well.
    const r = lint(['--against', 'both/*.txt', join(dir, 'both', 'new.txt')])
    expect(ledger(r.out, 'old.txt')).toHaveLength(1)
    const mine = ledger(r.out, 'new.txt')
    expect(mine).toHaveLength(1)
    expect(mine[0]).toMatch(/^> new\.txt +Brother Anselm kept his bees/u)
    expect(r.out).not.toContain('same three words')
    expect(r.out).toContain('1 pieces, 1 clean, 0 with a failed opening. 1 approved pieces read')
    expect(r.status).toBe(0)
  })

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

  it('writes UTF-8 whatever the console takes, and exits 2, never 1, when it stops on an error', () => {
    // A Windows console's code page cannot print "ā"; PYTHONIOENCODING stands
    // in for it here, so this run is not isolated (-I would ignore it).
    const piece = put('macron.txt', `${CLEAN.replace('Brother Anselm', 'Brother Ānanda')}\n`)
    const narrow = spawnSync('python3', ['-s', SCRIPT, piece], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, PYTHONIOENCODING: 'cp1252' }
    })
    expect(narrow.stderr).toBe('')
    expect(narrow.stdout).toMatch(/^ {2}macron\.txt +Brother Ānanda kept his bees/mu)
    expect(narrow.status).toBe(0)
    // A file that is not UTF-8 text stops the script: exit 2, naming the file.
    const garbled = join(dir, 'garbled.txt')
    writeFileSync(garbled, Buffer.from([0x42, 0x65, 0xff, 0xfe, 0x0a]))
    const r = lint([garbled])
    expect(r.err).toContain(`prose_lint.py stopped while reading ${garbled}: UnicodeDecodeError`)
    expect(r.status).toBe(2)
  })

  it('reads approved pieces for the set rules only', () => {
    const old = put(
      'approved/old.txt',
      `${RESTATING}\n${CLEAN.replace('Brother Anselm', 'Old Tobit')}\n`
    )
    const fresh = put('approved/fresh.txt', `${CLEAN}\n`)
    const r = lint(['--against', old, fresh])
    expect(r.out).not.toContain('FAIL')
    expect(r.out).toMatch(/^ {2}old\.txt +The chapter you have just read/mu)
    expect(r.out).toMatch(/^> fresh\.txt +Brother Anselm kept his bees/mu)
    expect(r.out).toContain('1 pieces, 1 clean, 0 with a failed opening. 1 approved pieces read')
    expect(r.status).toBe(0)
    // A new piece that opens as an approved one did fails.
    const twin = put('approved/twin.txt', `${CLEAN.replace('his bees', 'his goats')}\n`)
    const again = lint(['--against', fresh, twin])
    expect(again.out).toContain("opening: opens with the same three words as 'fresh.txt'")
    expect(again.status).toBe(1)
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

  it('refuses a counted file it cannot trust, before reading any piece', () => {
    const piece = put('refused.txt', `${CLEAN}\n`)
    const habit = COUNTED.counted[0]
    const bad = (name: string, entry: object) =>
      lint(['--counted', put(name, JSON.stringify({ counted: [entry] })), piece])
    const typo = bad('typo.json', { name: habit.name, pattern: habit.pattern, alowance: 1 })
    expect(typo.status).toBe(2)
    expect(typo.err).toContain('unknown field: alowance')
    expect(bad('regex.json', { ...habit, pattern: '(' }).err).toContain('not a regular expression')
    expect(bad('empty.json', { ...habit, pattern: 'x*' }).err).toContain('matches nothing at all')
    expect(bad('count.json', { ...habit, allowance: -1 }).err).toContain('not a whole number')
    expect(bad('twice.json', { ...habit, name: 'I would ...' }).err).toContain('used twice')
    expect(lint(['--counted', put('none.json', '{"about": "no list"}'), piece]).err).toContain(
      'no "counted" or "opening" list'
    )
    const opening = (name: string, entry: object) =>
      lint(['--counted', put(name, JSON.stringify({ opening: [entry] })), piece])
    const counted = opening('opening-count.json', { ...habit })
    expect(counted.status).toBe(2)
    expect(counted.err).toContain('opening 1 has an unknown field: allowance')
    expect(opening('opening-twice.json', { name: 'names the gap', pattern: 'x' }).err).toContain(
      'used twice'
    )
  })
})
