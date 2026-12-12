import { describe, expect, it } from 'vitest'
import {
  BOX_SHEET,
  boxCrop,
  boxSheets,
  cutLeafByLeaf,
  perSheet,
  readBoxList,
  sheetSize,
  type BoxCrop
} from '@core/witness'

/**
 * `drive.mjs boxsheets` cuts crop sheets from boxes, for the places a witness
 * and our reading differ. The drawing is the browser's; the arithmetic is
 * here: which entries are sound, which sheet each goes on, and where each crop
 * and its red ring sit. Leaves are 2,550 by 3,300 pixels, a page at 300 DPI.
 */
const LEAF = { width: 2550, height: 3300 }
const entry = (
  pageIndex: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  label = 'a|b'
) => ({
  pageIndex,
  bbox: { x0, y0, x1, y1 },
  label
})

describe('the list', () => {
  it('reads a sound list as it is', () => {
    const list = [entry(12, 400, 900, 520, 940), entry(13, 0, 0, 10, 10, '')]
    expect(readBoxList(list)).toEqual({ entries: list, problems: [] })
  })

  it('refuses an empty list or something that is not one', () => {
    expect(readBoxList([]).problems).toEqual(['the list is empty: nothing to cut'])
    expect(readBoxList({ pageIndex: 1 }).problems[0]).toMatch(/not an array/u)
  })

  it('refuses the whole list for one unsound entry, naming each fault by its place', () => {
    const read = readBoxList([
      entry(12, 400, 900, 520, 940),
      { pageIndex: -1, bbox: { x0: 1, y0: 1, x1: 2, y1: 2 }, label: 'x' },
      entry(3, 500, 900, 500, 940),
      entry(3, 500, 900, 520, 880),
      { pageIndex: 2, bbox: [1, 2, 3, 4], label: 7 },
      'leaf 4'
    ])
    expect(read.entries).toEqual([])
    expect(read.problems).toEqual([
      'entry 2: `pageIndex` is not a leaf number (0 or more)',
      'entry 3: its box has no width (x1 is not past x0)',
      'entry 4: its box has no height (y1 is not below y0)',
      'entry 5: `label` is not text; `bbox` is not { x0, y0, x1, y1 } in pixels',
      'entry 6 is not an object'
    ])
  })
})

describe('the sheets', () => {
  it('puts twelve crops on a sheet unless asked otherwise, in list order', () => {
    expect(perSheet(undefined)).toBe(BOX_SHEET.perSheet)
    expect(perSheet('nonsense')).toBe(12)
    expect(perSheet('0')).toBe(12)
    expect(perSheet('5')).toBe(5)
    const sheets = boxSheets(
      Array.from({ length: 13 }, (_, i) => i),
      12
    )
    expect(sheets.map((s) => s.file)).toEqual(['sheet-001.png', 'sheet-002.png'])
    expect(sheets.map((s) => s.entries)).toEqual([[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [12]])
  })
})

describe('a crop', () => {
  it('is the box with its neighbours either side and a little above and below, ringed', () => {
    expect(boxCrop({ x0: 1000, y0: 1500, x1: 1120, y1: 1540 }, LEAF)).toEqual({
      x0: 740,
      y0: 1472,
      width: 640,
      height: 96,
      scale: 1,
      ring: { x: 257, y: 25, width: 126, height: 46 }
    })
  })

  it('stops at the edges of the leaf, and the ring stays on the box', () => {
    const crop = boxCrop({ x0: 100, y0: 10, x1: 300, y1: 50 }, LEAF)!
    expect([crop.x0, crop.y0, crop.width, crop.height]).toEqual([0, 0, 560, 78])
    expect(crop.ring).toEqual({ x: 97, y: 7, width: 206, height: 46 })
    const right = boxCrop({ x0: 2400, y0: 3250, x1: 2550, y1: 3300 }, LEAF)!
    expect([right.x0 + right.width, right.y0 + right.height]).toEqual([2550, 3300])
  })

  it('is drawn smaller when it is wider than a sheet, the ring with it', () => {
    // A whole line: 2,000 pixels of box, cut at the leaf's left edge, so
    // 2,460 with its neighbours.
    const crop = boxCrop({ x0: 200, y0: 1000, x1: 2200, y1: 1040 }, LEAF)!
    expect(crop.width).toBe(2460)
    expect(crop.scale).toBeCloseTo(1500 / 2460, 12)
    expect(crop.ring.width).toBeCloseTo(2006 * (1500 / 2460), 9)
    expect(crop.width * crop.scale).toBeCloseTo(BOX_SHEET.cropWidth, 9)
  })

  it('is refused for a box that is not on the leaf at all', () => {
    expect(boxCrop({ x0: 2600, y0: 100, x1: 2700, y1: 140 }, LEAF)).toBeNull()
    expect(boxCrop({ x0: 100, y0: 3400, x1: 200, y1: 3440 }, LEAF)).toBeNull()
  })

  it('makes a sheet as tall as its labels, crops and gaps', () => {
    const crops = [
      boxCrop({ x0: 1000, y0: 1500, x1: 1120, y1: 1540 }, LEAF),
      boxCrop({ x0: 200, y0: 1000, x1: 2200, y1: 1040 }, LEAF)
    ] as BoxCrop[]
    // 6 above; 30 + 96 + 16; 30 + 96 × 1500/2460 + 16; 10 below.
    expect(sheetSize(crops)).toEqual({
      width: 1520,
      height: Math.ceil(6 + 142 + 46 + 96 * (1500 / 2460)) + 10
    })
  })
})

/**
 * The order leaves are rendered and let go in. A 300-DPI leaf is about 19 MB;
 * a sheet that held every leaf it touches at once could end the browser tab.
 * A stand-in renderer here logs what is held, so the test sees what the
 * browser would hold.
 */
describe('leaf by leaf', () => {
  function stand(failOn: number | null = null) {
    const log: string[] = []
    const held = new Set<number>()
    let most = 0
    const cutter = {
      render: async (leaf: number) => {
        held.add(leaf)
        most = Math.max(most, held.size)
        log.push(`render ${leaf}`)
        return { leaf, ...LEAF }
      },
      cut: (rendered: { leaf: number; width: number; height: number }, i: { at: number }) => {
        if (i.at === failOn) throw new Error(`made-up failure on entry ${i.at}`)
        log.push(`cut ${i.at}`)
        return boxCrop(listed[i.at - 1]!.bbox, rendered)
      },
      release: (rendered: { leaf: number }) => {
        held.delete(rendered.leaf)
        log.push(`release ${rendered.leaf}`)
      }
    }
    return { log, cutter, held: () => held.size, most: () => most }
  }
  const listed = [
    entry(7, 400, 900, 520, 940),
    entry(3, 100, 100, 200, 140),
    entry(7, 600, 1200, 700, 1240),
    entry(3, 2600, 100, 2700, 140)
  ]
  const items = listed.map((e, i) => ({ at: i + 1, entry: e }))

  it('renders each leaf once and lets it go before the next', async () => {
    const s = stand()
    const { pieces, off } = await cutLeafByLeaf(items, 10, s.cutter)
    expect(s.log).toEqual([
      'render 7',
      'cut 1',
      'cut 3',
      'release 7',
      'render 3',
      'cut 2',
      'cut 4',
      'release 3'
    ])
    expect(s.most()).toBe(1)
    expect(s.held()).toBe(0)
    expect([...pieces.keys()].sort()).toEqual([1, 2, 3])
    expect(off).toEqual(['entry 4: its box is not on leaf 3'])
  })

  it('lets the leaf go when a cut fails', async () => {
    const s = stand(3)
    await expect(cutLeafByLeaf(items, 10, s.cutter)).rejects.toThrow(/entry 3/u)
    expect(s.log).toEqual(['render 7', 'cut 1', 'release 7'])
    expect(s.held()).toBe(0)
  })

  it('renders no leaf the book does not have, and names its entries', async () => {
    const s = stand()
    const { off } = await cutLeafByLeaf(items, 5, s.cutter)
    expect(s.log.filter((l) => l.startsWith('render'))).toEqual(['render 3'])
    expect(off).toEqual([
      'entry 1: the book has no leaf 7 (5)',
      'entry 3: the book has no leaf 7 (5)',
      'entry 4: its box is not on leaf 3'
    ])
  })
})
