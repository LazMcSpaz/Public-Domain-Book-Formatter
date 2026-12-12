/**
 * What `drive.mjs second` was asked for, read off its arguments.
 *
 *   second [leaf…] [--out second.json] [--tier tiny|small] [--layer] [--boxes boxes.json]
 *
 * A flag's value is never a leaf, by its place after the flag (`--out 12`
 * names a file called `12`, not leaf 12). `--boxes` keeps each line's box as
 * well as the text, for cutting crops of the places this reading and another
 * disagree (`boxsheets`); the cache holds text alone, so with it every named
 * leaf is read again rather than served from the cache. It cannot go with
 * `--layer`: the text layer is read word by word and gives no line boxes here,
 * and a boxes file written empty would look like a reading that found no
 * lines. A flag that takes a value and has none is refused, never guessed.
 *
 * Plain Node, so the driver and the tests read the same rule.
 */

/** Flags followed by a value. */
const VALUED = ['--out', '--tier', '--boxes']

/**
 * @param {readonly string[]} args the verb's arguments
 * @returns {{ leaves: number[], out: string | null, tier: string, layer: boolean,
 *   boxes: string | null, rereadCached: boolean }}
 */
export function secondOptions(args) {
  const valueAt = new Set()
  const value = (flag) => {
    const at = args.indexOf(flag)
    if (at === -1) return null
    const given = args[at + 1]
    if (given === undefined || given.startsWith('--')) throw new Error(`\`${flag}\` needs a value.`)
    valueAt.add(at + 1)
    return given
  }
  const [out, tier, boxes] = VALUED.map(value)
  const layer = args.includes('--layer')
  if (boxes !== null && layer) {
    throw new Error(
      '`--boxes` keeps the second reader’s line boxes, and `--layer` reads the text layer, ' +
        'which gives none here. Use one or the other.'
    )
  }
  const leaves = args
    .filter((a, i) => !a.startsWith('--') && !valueAt.has(i))
    .map(Number)
    .filter(Number.isFinite)
  return { leaves, out, tier: tier ?? 'tiny', layer, boxes, rereadCached: boxes !== null }
}
