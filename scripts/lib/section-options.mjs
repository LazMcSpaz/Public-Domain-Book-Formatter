/**
 * What `drive.mjs section add` was asked for, read off its arguments, and the
 * file whose text it lands.
 *
 *   section add --title "<title>" (--front | --back | --before <id> | --after <id>)
 *               --from <file> [--id <id>] [--lines]
 *
 * Exactly one place: last in the front matter, last in the back matter, or
 * just before or after a section the book has. `--id` names the section so a
 * later `section <id> --from` can replace its text; without it one is minted
 * as the galley mints one. `--lines` reads each line of the file as a
 * paragraph (Etsu's drafts), where a blank line is the usual mark of one.
 * A flag that takes a value and has none, a flag
 * given twice, one this verb does not know, or a word that belongs to no flag
 * is refused, never guessed. The id `add` is refused too: `section add …`
 * would read as this verb, never as that section.
 *
 * Plain Node, so the driver and the tests read the same rule. Whether the
 * title and place fit the book is core's `addSection`, in the page.
 */
import { stat } from 'node:fs/promises'
import { readText } from './json-file.mjs'

/** Flags followed by a value. */
const VALUED = ['--title', '--before', '--after', '--from', '--id']
/** Flags standing alone. */
const BARE = ['--front', '--back', '--lines']

export const SECTION_ADD_USAGE =
  'section add --title "<title>" (--front | --back | --before <id> | --after <id>) ' +
  '--from <file> [--id <id>] [--lines]'

/**
 * @param {readonly string[]} args the arguments after `add`
 * @returns {{ title: string, place: { kind: 'front' | 'back' } | { kind: 'before' | 'after',
 *   sectionId: string }, from: string, sectionId: string | null, lines: boolean }}
 */
export function sectionAddOptions(args) {
  const valueAt = new Set()
  for (const [i, arg] of args.entries()) {
    if (valueAt.has(i) || !arg.startsWith('--')) continue
    if (!VALUED.includes(arg) && !BARE.includes(arg)) {
      throw new Error(`\`${arg}\` is not a flag of \`section add\`. ${SECTION_ADD_USAGE}`)
    }
    if (args.indexOf(arg, i + 1) !== -1) throw new Error(`\`${arg}\` is given twice.`)
    if (VALUED.includes(arg)) {
      const given = args[i + 1]
      if (given === undefined || given.startsWith('--')) {
        throw new Error(`\`${arg}\` needs a value. ${SECTION_ADD_USAGE}`)
      }
      valueAt.add(i + 1)
    }
  }
  const stray = args.find((a, i) => !a.startsWith('--') && !valueAt.has(i))
  if (stray !== undefined) {
    throw new Error(`\`${stray}\` belongs to no flag. ${SECTION_ADD_USAGE}`)
  }
  const value = (flag) => {
    const at = args.indexOf(flag)
    return at === -1 ? null : args[at + 1]
  }

  const places = [
    ...['--front', '--back'].filter((f) => args.includes(f)).map((f) => ({ kind: f.slice(2) })),
    ...['--before', '--after']
      .filter((f) => args.includes(f))
      .map((f) => ({ kind: f.slice(2), sectionId: value(f) }))
  ]
  if (places.length !== 1) {
    throw new Error(
      'Say where the section goes, once: `--front` or `--back` (last in that matter), ' +
        'or `--before <id>` or `--after <id>` (beside a section the book has).'
    )
  }

  const title = (value('--title') ?? '').trim()
  if (!title) throw new Error(`Give the section a title. ${SECTION_ADD_USAGE}`)
  const from = value('--from')
  if (!from) throw new Error(`Give the file the text is in with \`--from\`. ${SECTION_ADD_USAGE}`)
  const sectionId = value('--id')
  if (sectionId === 'add') {
    throw new Error('`add` cannot name a section: `section add` would read as this verb.')
  }
  return { title, place: places[0], from, sectionId, lines: args.includes('--lines') }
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
