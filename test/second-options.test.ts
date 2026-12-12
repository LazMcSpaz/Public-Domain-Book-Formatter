import { describe, expect, it } from 'vitest'
// @ts-expect-error: a plain Node module with no types, shared with drive.mjs.
import { secondOptions } from '../scripts/lib/second-options.mjs'

/**
 * `drive.mjs second` reads leaves with the second reader; `--boxes` keeps each
 * line's box too, for crops of the places two readings disagree. The verb
 * runs in a browser; what it was asked for is read here.
 */
describe('what `second` was asked for', () => {
  it('takes leaves, and no flag’s value as a leaf', () => {
    expect(secondOptions(['3', '7', '--out', '12', '--tier', 'small'])).toEqual({
      leaves: [3, 7],
      out: '12',
      tier: 'small',
      layer: false,
      boxes: null,
      rereadCached: false
    })
  })

  it('keeps the boxes when asked, and reads cached leaves again for them', () => {
    const asked = secondOptions(['40', '--boxes', '41', '42'])
    expect(asked).toMatchObject({ leaves: [40, 42], boxes: '41', rereadCached: true })
    expect(secondOptions(['40']).rereadCached).toBe(false)
  })

  it('refuses boxes from the text layer, which gives none', () => {
    expect(() => secondOptions(['--layer', '--boxes', 'boxes.json'])).toThrow(/one or the other/u)
  })

  it('refuses a flag that wants a value and has none', () => {
    expect(() => secondOptions(['4', '--boxes'])).toThrow(/`--boxes` needs a value/u)
    expect(() => secondOptions(['--out', '--layer'])).toThrow(/`--out` needs a value/u)
  })

  it('reads the tiny tier when none is named', () => {
    expect(secondOptions([]).tier).toBe('tiny')
  })
})
