/**
 * What `drive.mjs section` was asked for, read off its arguments, and the file
 * whose text it lands.
 *
 *   section                                        list the sections
 *   section <id> --from <file> [--lines]           replace a section's text
 *   section <id> --was "<words>" --now "<words>"   change one phrase in it
 *   section add --title "<title>" (--front | --back | --before <id> | --after <id>)
 *               --from <file> [--id <id>] [--lines]
 *   section drop <id>                              take a section out
 *
 * `section add` wants exactly one place: last in the front matter, last in the
 * back matter, or just before or after a section the book has. `--id` names
 * the section so a later `section <id> --from` can replace its text; without
 * it one is minted as the galley mints one. `--lines` reads each line of the
 * file as a paragraph (Etsu's drafts), where a blank line is the usual mark of
 * one.
 *
 * Every form refuses, never guesses: a flag that takes a value and has none
 * (or only spaces), a flag given twice, one the form does not know, and a word
 * that belongs to no flag. The ids `add` and `drop` are refused as names: a
 * section so named would read as the verb. `--now ""` is the one empty value
 * taken: it removes the phrase.
 *
 * Plain Node, so the driver and the tests read the same rule. Whether the
 * title, place and id fit the book is core's (`addSection`, `dropSection`), in
 * the page.
 */
import { stat } from 'node:fs/promises'
import { readText } from './json-file.mjs'

export const SECTION_ADD_USAGE =
  'section add --title "<title>" (--front | --back | --before <id> | --after <id>) ' +
  '--from <file> [--id <id>] [--lines]'

export const SECTION_USAGE =
  'section | section <id> --from <file> [--lines] | section <id> --was "…" --now "…" | ' +
  `${SECTION_ADD_USAGE} | section drop <id>`

/** Words the verb takes as its own first word, so never a section's name. */
const VERBS = ['add', 'drop']

/**
 * The flags and the words of one form, every refusal above made here.
 *
 * @param {readonly string[]} args
 * @param {{ valued: readonly string[], bare: readonly string[], form: string,
 *   usage: string, emptyAllowed?: readonly string[] }} rule
 * @returns {{ value: (flag: string) => string | null, has: (flag: string) => boolean,
 *   words: string[] }}
 */
function readFlags(args, { valued, bare, form, usage, emptyAllowed = [] }) {
  const valueAt = new Set()
  for (const [i, arg] of args.entries()) {
    if (valueAt.has(i) || !arg.startsWith('--')) continue
    if (!valued.includes(arg) && !bare.includes(arg)) {
      throw new Error(`\`${arg}\` is not a flag of \`${form}\`. ${usage}`)
    }
    if (args.indexOf(arg, i + 1) !== -1) throw new Error(`\`${arg}\` is given twice.`)
    if (valued.includes(arg)) {
      const given = args[i + 1]
      if (given === undefined || given.startsWith('--')) {
        throw new Error(`\`${arg}\` needs a value. ${usage}`)
      }
      if (!given.trim() && !emptyAllowed.includes(arg)) {
        throw new Error(
          arg === '--id'
            ? '`--id` is empty. Name the section with letters, figures and hyphens, ' +
                'or leave `--id` out and a name is made up.'
            : `\`${arg}\` is empty. ${usage}`
        )
      }
      valueAt.add(i + 1)
    }
  }
  return {
    value: (flag) => {
      const at = args.indexOf(flag)
      return at === -1 ? null : args[at + 1]
    },
    has: (flag) => args.includes(flag),
    words: args.filter((a, i) => !a.startsWith('--') && !valueAt.has(i))
  }
}

/** Refuses a name the verb would read as one of its own words. */
function refuseVerbName(sectionId) {
  if (VERBS.includes(sectionId)) {
    throw new Error(
      `\`${sectionId}\` cannot name a section: \`section ${sectionId}\` would read as that verb.`
    )
  }
}

/**
 * @param {readonly string[]} args the arguments after `add`
 * @returns {{ title: string, place: { kind: 'front' | 'back' } | { kind: 'before' | 'after',
 *   sectionId: string }, from: string, sectionId: string | null, lines: boolean }}
 */
export function sectionAddOptions(args) {
  const read = readFlags(args, {
    valued: ['--title', '--before', '--after', '--from', '--id'],
    bare: ['--front', '--back', '--lines'],
    form: 'section add',
    usage: SECTION_ADD_USAGE
  })
  if (read.words.length > 0) {
    throw new Error(`\`${read.words[0]}\` belongs to no flag. ${SECTION_ADD_USAGE}`)
  }

  const places = [
    ...['--front', '--back'].filter((f) => read.has(f)).map((f) => ({ kind: f.slice(2) })),
    ...['--before', '--after']
      .filter((f) => read.has(f))
      .map((f) => ({ kind: f.slice(2), sectionId: read.value(f) }))
  ]
  if (places.length !== 1) {
    throw new Error(
      'Say where the section goes, once: `--front` or `--back` (last in that matter), ' +
        'or `--before <id>` or `--after <id>` (beside a section the book has).'
    )
  }

  const title = (read.value('--title') ?? '').trim()
  if (!title) throw new Error(`Give the section a title. ${SECTION_ADD_USAGE}`)
  const from = read.value('--from')
  if (!from) throw new Error(`Give the file the text is in with \`--from\`. ${SECTION_ADD_USAGE}`)
  const sectionId = read.value('--id')
  if (sectionId !== null) refuseVerbName(sectionId)
  return { title, place: places[0], from, sectionId, lines: read.has('--lines') }
}

/**
 * `section drop <id>`: the one section to take out, and nothing else.
 *
 * @param {readonly string[]} args the arguments after `drop`
 * @returns {{ sectionId: string }}
 */
export function sectionDropOptions(args) {
  const read = readFlags(args, {
    valued: [],
    bare: [],
    form: 'section drop',
    usage: 'section drop <id>'
  })
  if (read.words.length !== 1) {
    throw new Error('Name the one section to take out: `section drop <id>`.')
  }
  return { sectionId: read.words[0] }
}

/**
 * `section` alone (list them), or `section <id>` with what to change: a whole
 * file (`--from`, `--lines` to take each line as a paragraph) or one phrase
 * (`--was` and `--now`), never both. A section id of null is the listing, and
 * it takes no flags.
 *
 * @param {readonly string[]} args every argument after `section`
 * @returns {{ sectionId: string | null, from: string | null, was: string | null,
 *   now: string | null, lines: boolean }}
 */
export function sectionAmendOptions(args) {
  const read = readFlags(args, {
    valued: ['--from', '--was', '--now'],
    bare: ['--lines'],
    form: 'section',
    usage: SECTION_USAGE,
    emptyAllowed: ['--now']
  })
  if (read.words.length > 1) {
    throw new Error(`\`${read.words[1]}\` belongs to no flag. ${SECTION_USAGE}`)
  }
  const sectionId = read.words[0] ?? null
  const from = read.value('--from')
  const was = read.value('--was')
  const now = read.value('--now')
  const lines = read.has('--lines')
  if (sectionId === null) {
    if (args.length > 0) throw new Error(`Name the section first. ${SECTION_USAGE}`)
    return { sectionId, from, was, now, lines }
  }
  refuseVerbName(sectionId)
  if (from !== null && was !== null) {
    throw new Error('Give `--from <file>` or `--was … --now …`, not both.')
  }
  if (now !== null && was === null) throw new Error('`--now` needs `--was`: the words it replaces.')
  if (from === null && was === null) {
    throw new Error('Give `--from <file>` or `--was … --now …`.')
  }
  if (was !== null && now === null) {
    throw new Error('`--was` needs `--now`: the words to put in its place (`--now ""` removes it).')
  }
  if (lines && from === null)
    throw new Error('`--lines` is how to read a file: give it with `--from`.')
  return { sectionId, from, was, now, lines }
}

/**
 * The text of the file a section is landed from, as written, without a
 * byte-order mark. Refuses a file that is not there, a folder, and a file with
 * no words in it: a section with no words does not print.
 *
 * @param {string} path where the file is
 * @param {string} [shown] the name to give it in a refusal
 * @returns {Promise<string>}
 */
export async function readSectionFile(path, shown = path) {
  const found = await stat(path).catch(() => null)
  if (!found) throw new Error(`No file at ${shown}.`)
  if (!found.isFile()) throw new Error(`${shown} is a folder, not a file.`)
  const text = await readText(path)
  if (!text.trim()) throw new Error(`${shown} is empty: a section with no words does not print.`)
  return text
}
