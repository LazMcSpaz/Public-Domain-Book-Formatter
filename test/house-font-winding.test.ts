/**
 * A sign or letter of the house font drawn filled in where its page has an
 * open space inside it (docs/specs/house-font.md, part 2).
 *
 * Part 1 had such a fault: its shapes were combined without fixing which way
 * their outlines turned, so the counters of the outline signs printed solid,
 * and every test passed, because each only asked whether a glyph was there.
 * This one rasterises every glyph and looks at the holes in it:
 *
 * - every glyph fills the same under the non-zero rule (the one PDF readers
 *   and printers use for TrueType) and the even-odd rule, so no inner outline
 *   runs the same way as the outline round it, which fills its hole;
 * - every glyph has the holes its page has: a letter copied or made from
 *   Libre Caslon Text has its Caslon letter's, a small capital its capital's,
 *   and a sign or a Russian letter Caslon does not have the number written
 *   below, read off the page or the alphabet.
 *
 * Read off disk with fontkit, as the app reads the font. Made-up text only.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import fontkit from '@pdf-lib/fontkit'
import type { Font, Glyph } from '@pdf-lib/fontkit'
import { HOUSE_RAISED } from '@core/layout'

const HOUSE = fontkit.create(
  readFileSync('public/fonts/libri-vetus-house/LibriVetusHouse-Regular.ttf')
)
const CASLON = fontkit.create(
  readFileSync(
    'node_modules/@expo-google-fonts/libre-caslon-text/400Regular/LibreCaslonText_400Regular.ttf'
  )
)

/** Pixels per font unit: 4 units to a pixel, so the finest hairline (30 units) is 7 pixels. */
const SCALE = 0.25

type Rule = 'nonzero' | 'evenodd'
interface Bitmap {
  w: number
  h: number
  ink: Uint8Array
}
type Edge = [number, number, number, number]
/** fontkit's path, whose drawing commands its types leave out. */
interface Drawn {
  commands: { command: string; args: number[] }[]
}

/** A glyph's outline as straight edges, its curves cut into eight. */
function edgesOf(glyph: Glyph): Edge[] {
  const edges: Edge[] = []
  let x = 0
  let y = 0
  let sx = 0
  let sy = 0
  for (const { command, args } of (glyph.path as unknown as Drawn).commands) {
    if (command === 'moveTo') {
      ;[x, y] = args as [number, number]
      ;[sx, sy] = [x, y]
    } else if (command === 'lineTo') {
      const [nx, ny] = args as [number, number]
      edges.push([x, y, nx, ny])
      ;[x, y] = [nx, ny]
    } else if (command === 'quadraticCurveTo') {
      const [cx, cy, nx, ny] = args as number[]
      let [px, py] = [x, y]
      for (let i = 1; i <= 8; i++) {
        const t = i / 8
        const qx = (1 - t) * (1 - t) * x + 2 * (1 - t) * t * cx! + t * t * nx!
        const qy = (1 - t) * (1 - t) * y + 2 * (1 - t) * t * cy! + t * t * ny!
        edges.push([px, py, qx, qy])
        ;[px, py] = [qx, qy]
      }
      ;[x, y] = [nx!, ny!]
    } else if (command === 'bezierCurveTo') {
      const [c1x, c1y, c2x, c2y, nx, ny] = args as number[]
      let [px, py] = [x, y]
      for (let i = 1; i <= 8; i++) {
        const t = i / 8
        const u = 1 - t
        const qx = u * u * u * x + 3 * u * u * t * c1x! + 3 * u * t * t * c2x! + t * t * t * nx!
        const qy = u * u * u * y + 3 * u * u * t * c1y! + 3 * u * t * t * c2y! + t * t * t * ny!
        edges.push([px, py, qx, qy])
        ;[px, py] = [qx, qy]
      }
      ;[x, y] = [nx!, ny!]
    } else if (command === 'closePath') {
      if (x !== sx || y !== sy) edges.push([x, y, sx, sy])
      ;[x, y] = [sx, sy]
    }
  }
  return edges
}

/** The glyph filled under a rule, sampled at pixel centres, with a clear border. */
function raster(glyph: Glyph, rule: Rule): Bitmap | null {
  const edges = edgesOf(glyph)
  if (edges.length === 0) return null
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const [ax, ay, bx, by] of edges) {
    x0 = Math.min(x0, ax, bx)
    x1 = Math.max(x1, ax, bx)
    y0 = Math.min(y0, ay, by)
    y1 = Math.max(y1, ay, by)
  }
  const pad = 3 / SCALE
  x0 -= pad
  y0 -= pad
  const w = Math.ceil((x1 + pad - x0) * SCALE)
  const h = Math.ceil((y1 + pad - y0) * SCALE)
  const ink = new Uint8Array(w * h)
  for (let r = 0; r < h; r++) {
    const y = y0 + (r + 0.5) / SCALE
    const hits: [number, number][] = []
    for (const [ax, ay, bx, by] of edges) {
      if (ay === by || y < Math.min(ay, by) || y >= Math.max(ay, by)) continue
      hits.push([ax + ((y - ay) / (by - ay)) * (bx - ax), by > ay ? 1 : -1])
    }
    hits.sort((a, b) => a[0] - b[0])
    let winding = 0
    for (let i = 0; i < hits.length - 1; i++) {
      winding += rule === 'nonzero' ? hits[i]![1] : 1
      const filled = rule === 'nonzero' ? winding !== 0 : winding % 2 === 1
      if (!filled) continue
      const from = Math.ceil((hits[i]![0] - x0) * SCALE - 0.5)
      const to = Math.floor((hits[i + 1]![0] - x0) * SCALE - 0.5)
      for (let c = Math.max(0, from); c <= Math.min(w - 1, to); c++) ink[r * w + c] = 1
    }
  }
  return { w, h, ink }
}

/** The enclosed spaces: paper (four-connected) that cannot reach the border. */
function holes(map: Bitmap | null): number {
  if (!map) return 0
  const { w, h, ink } = map
  const seen = new Uint8Array(w * h)
  const fill = (start: number): number => {
    const stack = [start]
    seen[start] = 1
    let size = 0
    let open = false
    while (stack.length > 0) {
      const at = stack.pop()!
      size++
      const r = Math.floor(at / w)
      const c = at % w
      if (r === 0 || c === 0 || r === h - 1 || c === w - 1) open = true
      for (const next of [at - 1, at + 1, at - w, at + w]) {
        if (next < 0 || next >= w * h) continue
        if (Math.abs((next % w) - c) > 1) continue
        if (seen[next] || ink[next]) continue
        seen[next] = 1
        stack.push(next)
      }
    }
    return open ? -1 : size
  }
  let count = 0
  for (let i = 0; i < w * h; i++) {
    if (ink[i] || seen[i]) continue
    // A speck of a pixel or two where two strokes nearly meet is not a counter.
    if (fill(i) > 2) count++
  }
  return count
}

const memo = new Map<string, number>()
function holesOf(font: Font, glyph: Glyph): number {
  const key = `${font === HOUSE ? 'h' : 'c'}${glyph.id}`
  let n = memo.get(key)
  if (n === undefined) {
    n = holes(raster(glyph, 'nonzero'))
    memo.set(key, n)
  }
  return n
}
const cp = (ch: string): number => ch.codePointAt(0)!
const hex = (n: number): string => `U+${n.toString(16).toUpperCase().padStart(4, '0')}`

/**
 * The holes of each sign, as its page prints it (the leaves are in the shelf's
 * `imprint/house-font/sources.json`), or as the sign is when no page prints it.
 */
const SIGN_HOLES: Record<string, [number, string]> = {
  '△': [1, 'an outline triangle'],
  '⛤': [6, 'five strokes: the pentagon in the middle and the five points'],
  '✡': [7, 'two outline triangles: the six points and the middle round its point'],
  卐: [0, 'heavy strokes, the quarters open'],
  卍: [0, 'the same, with a point standing free in each quarter'],
  '☥': [1, 'the loop'],
  '⊙': [1, 'the circle, round its point'],
  '⦶': [2, 'the circle, halved by its bar'],
  '✕': [0, 'two strokes crossing'],
  '✚': [6, 'six outline squares, the cube unfolded'],
  '✠': [0, 'four solid arms'],
  '⳨': [1, 'the loop of the rho'],
  '∨': [0, 'a wedge'],
  '\u{1308B}': [0, 'the mouth, solid'],
  ॐ: [0, 'the syllable, every stroke open'],
  '➰': [1, 'the loop'],
  '⬭': [1, 'the lens'],
  '⃞': [1, 'the square'],
  '⊕': [4, 'the circle, quartered by its cross'],
  '⊗': [4, 'the circle, quartered by its saltire'],
  '∴': [0, 'three points'],
  '∞': [2, 'two loops'],
  Ⅎ: [0, 'a turned F'],
  '′': [0, 'a wedge'],
  '→': [0, 'a shaft and a solid head']
}

/** The holes of each Russian letter Caslon has no letter for, as the alphabet has them. */
const RUSSIAN_HOLES: Record<string, number> = {
  Б: 1,
  Г: 0,
  Д: 1,
  Ж: 0,
  З: 0,
  И: 0,
  Й: 0,
  Л: 0,
  П: 0,
  У: 0,
  Ф: 2,
  Ц: 0,
  Ч: 0,
  Ш: 0,
  Щ: 0,
  Ъ: 1,
  Ы: 1,
  Ь: 1,
  Э: 0,
  Ю: 1,
  Я: 1,
  б: 1,
  в: 2,
  г: 0,
  д: 1,
  ж: 0,
  з: 0,
  и: 0,
  й: 0,
  к: 0,
  л: 0,
  м: 0,
  н: 0,
  п: 0,
  т: 0,
  ф: 2,
  ц: 0,
  ч: 0,
  ш: 0,
  щ: 0,
  ъ: 1,
  ы: 1,
  ь: 1,
  э: 0,
  ю: 1,
  я: 1
}

/** Russian letters that are Caslon's Latin ones, with the letter each is. */
const LATIN_TWINS: Record<string, string> = {
  А: 'A',
  В: 'B',
  Е: 'E',
  Ё: 'Ë',
  К: 'K',
  М: 'M',
  Н: 'H',
  О: 'O',
  Р: 'P',
  С: 'C',
  Т: 'T',
  Х: 'X',
  а: 'a',
  е: 'e',
  ё: 'ë',
  о: 'o',
  р: 'p',
  с: 'c',
  у: 'y',
  х: 'x'
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'

/** What each character the house font draws should have, and why; null if nothing says. */
function expected(code: number): [number, string] | null {
  const ch = String.fromCodePoint(code)
  if (SIGN_HOLES[ch]) return SIGN_HOLES[ch]!
  if (RUSSIAN_HOLES[ch] !== undefined) return [RUSSIAN_HOLES[ch]!, 'as the alphabet has it']
  const twin = LATIN_TWINS[ch]
  if (twin) return [holesOf(CASLON, CASLON.glyphForCodePoint(cp(twin))), `Caslon's ${twin}`]
  if (code === 0x0304) return [0, 'a bar']
  if (code === 0x0307 || code === 0x0323) return [0, 'a dot']
  if (CASLON.hasGlyphForCodePoint(code)) {
    return [holesOf(CASLON, CASLON.glyphForCodePoint(code)), `Caslon's ${ch}`]
  }
  const raised = HOUSE_RAISED.indexOf(code)
  if (raised >= 0) {
    const letter = CASLON.glyphForCodePoint(cp(LETTERS[raised]!))
    return [holesOf(CASLON, letter), `Caslon's ${LETTERS[raised]}`]
  }
  // A letter put together from Caslon's letter and its own dot or bar (ṇ).
  const base = ch.normalize('NFD')[0]!
  if (base !== ch && CASLON.hasGlyphForCodePoint(cp(base))) {
    return [holesOf(CASLON, CASLON.glyphForCodePoint(cp(base))), `Caslon's ${base}`]
  }
  return null
}

const drawn = HOUSE.characterSet.filter((code) => code > 0x20)

describe('the house font has no sign or letter filled in', () => {
  it('fills every glyph the same under the non-zero and the even-odd rule', () => {
    const differ: string[] = []
    for (let id = 0; id < HOUSE.numGlyphs; id++) {
      const glyph = HOUSE.getGlyph(id)
      const a = raster(glyph, 'nonzero')
      const b = raster(glyph, 'evenodd')
      if (!a || !b) continue
      let diff = 0
      for (let i = 0; i < a.ink.length; i++) if (a.ink[i] !== b.ink[i]) diff++
      // Rounding where two outlines touch can flip a pixel; a hole is hundreds.
      if (diff > 4) differ.push(`${glyph.name} (${diff} pixels)`)
    }
    expect(differ).toEqual([])
  })

  it('knows what every character it draws should have', () => {
    const unknown = drawn.filter((code) => expected(code) === null).map(hex)
    expect(unknown).toEqual([])
  })

  it('gives every character the holes of its page, its Caslon letter or its alphabet', () => {
    const wrong: string[] = []
    for (const code of drawn) {
      const want = expected(code)
      if (!want) continue
      const got = holesOf(HOUSE, HOUSE.glyphForCodePoint(code))
      if (got !== want[0]) {
        wrong.push(
          `${String.fromCodePoint(code)} ${hex(code)}: ${got}, not ${want[0]} (${want[1]})`
        )
      }
    }
    expect(wrong).toEqual([])
  })

  it('gives every small capital the holes of its capital', () => {
    const wrong: string[] = []
    for (const code of drawn) {
      const ch = String.fromCodePoint(code)
      for (const feature of ['smcp', 'c2sc']) {
        const run = HOUSE.layout(ch, [feature])
        const sc = run.glyphs[0]!
        if (run.glyphs.length !== 1 || sc.id === HOUSE.glyphForCodePoint(code).id) continue
        // The capitals it stands for: ß is SS, ﬁ is FI, a capital is itself.
        const caps = feature === 'c2sc' ? ch : ch.toUpperCase()
        if ([...caps].some((c) => !HOUSE.hasGlyphForCodePoint(cp(c)))) continue
        const want = [...caps].reduce(
          (n, c) => n + holesOf(HOUSE, HOUSE.glyphForCodePoint(cp(c))),
          0
        )
        const got = holesOf(HOUSE, sc)
        if (got !== want) wrong.push(`${ch} under ${feature} (${sc.name}): ${got}, not ${want}`)
      }
    }
    expect(wrong).toEqual([])
  })

  it('keeps the holes of a letter when a bar is set over it', () => {
    const wrong: string[] = []
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') {
      const barred = HOUSE.layout(`${ch}̄`).glyphs
      const want = holesOf(HOUSE, HOUSE.glyphForCodePoint(cp(ch)))
      const got = holesOf(HOUSE, barred[0]!)
      if (barred.length !== 1 || got !== want) wrong.push(`${ch}: ${got}, not ${want}`)
    }
    expect(wrong).toEqual([])
  })

  it('keeps the holes of a letter when a dot or a bar is typed after it', () => {
    // Each letter and mark the font sets as one (core's isMarkedLetter): the
    // dot or bar must stand clear of the letter, not close a space or open one.
    const wrong: string[] = []
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz') {
      for (const mark of ['\u0323', '\u0307', ...(ch === ch.toLowerCase() ? ['\u0304'] : [])]) {
        const run = HOUSE.layout(`${ch}${mark}`).glyphs
        const want = holesOf(HOUSE, HOUSE.glyphForCodePoint(cp(ch)))
        const got = run.length === 1 ? holesOf(HOUSE, run[0]!) : -1
        if (got !== want) wrong.push(`${ch} ${hex(cp(mark))}: ${got}, not ${want}`)
      }
    }
    expect(wrong).toEqual([])
  })

  it('sets the triangle in its square with both its spaces', () => {
    const boxed = HOUSE.layout('△⃞').glyphs
    expect(boxed.length).toBe(1)
    expect(holesOf(HOUSE, boxed[0]!)).toBe(2)
  })
})
