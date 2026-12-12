/**
 * Crop sheets cut from boxes, for the places a witness and our reading differ.
 *
 * `drive.mjs sheet` finds a word by its spelling. `drive.mjs boxsheets` takes
 * the box itself, because the places worth looking at are often the ones OCR
 * spelt as nonsense or did not read at all. Each crop is the box widened to
 * show its neighbours, with the box ringed in red and the entry's label above
 * it: the shape a `sheet-reader` agent reads. The label is a hint and the ring
 * is the question; the print decides.
 *
 * This is the arithmetic of it: which entries are sound, which go on which
 * sheet, where each crop and its ring sit, and the order leaves are rendered
 * and let go in (`cutLeafByLeaf`). The drawing is the driver's, in the
 * browser.
 *
 * Pure: numbers in, numbers out; the rendering is handed in.
 */

/** A rectangle on a leaf, in recon pixels (300 DPI), as OCR word boxes are. */
export interface LeafBox {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** One place to look at: a box on a leaf, and the hint printed above it. */
export interface BoxSheetEntry {
  pageIndex: number
  bbox: LeafBox
  label: string
}

/** The measures of a sheet, in pixels. */
export const BOX_SHEET = {
  /** The widest a crop is drawn; a wider one is scaled down to it. */
  cropWidth: 1500,
  /** Paper at the left of every crop, and at the right of the widest. */
  margin: 10,
  /** Paper above the first label. */
  top: 6,
  /** Paper under the last crop, beyond the gap every crop has. */
  bottom: 10,
  /** The band above each crop that holds its label. */
  labelHeight: 30,
  /** Paper under each crop. */
  gap: 16,
  /** Leaf pixels kept either side of the box: a word shown alone is read as a shape. */
  contextX: 260,
  /** And above and below: a little of the lines round it. */
  contextY: 28,
  /** How far the red ring stands off the box, in leaf pixels. */
  ringPad: 3,
  /** Crops on a sheet when the call does not say. */
  perSheet: 12
} as const

/** Where one crop comes from on its leaf, and where its ring is drawn. */
export interface BoxCrop {
  /** The rectangle cut from the leaf, in leaf pixels. */
  x0: number
  y0: number
  width: number
  height: number
  /** Drawn at this scale: 1, or less for a crop wider than `cropWidth`. */
  scale: number
  /** The ring, in sheet pixels from the crop's own top left corner as drawn. */
  ring: { x: number; y: number; width: number; height: number }
}

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0
const isPixel = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * The list a session hands `boxsheets`, read strictly.
 *
 * Every entry must be sound, or the whole list is refused with each fault
 * named by its place in the list: a sheet cut from half a list looks like a
 * finished one. An empty list is refused too, since a call that cuts nothing
 * must not look like one that found nothing to look at.
 */
export function readBoxList(raw: unknown): { entries: BoxSheetEntry[]; problems: string[] } {
  if (!Array.isArray(raw)) {
    return { entries: [], problems: ['the list is not an array of { pageIndex, bbox, label }'] }
  }
  if (raw.length === 0) return { entries: [], problems: ['the list is empty: nothing to cut'] }
  const entries: BoxSheetEntry[] = []
  const problems: string[] = []
  raw.forEach((item, i) => {
    const at = `entry ${i + 1}`
    if (!isRecord(item)) {
      problems.push(`${at} is not an object`)
      return
    }
    const { pageIndex, bbox, label } = item
    const faults: string[] = []
    if (!isCount(pageIndex)) faults.push('`pageIndex` is not a leaf number (0 or more)')
    if (typeof label !== 'string') faults.push('`label` is not text')
    const box = isRecord(bbox) ? bbox : null
    if (!box || ![box['x0'], box['y0'], box['x1'], box['y1']].every(isPixel)) {
      faults.push('`bbox` is not { x0, y0, x1, y1 } in pixels')
    } else if ((box['x1'] as number) <= (box['x0'] as number)) {
      faults.push('its box has no width (x1 is not past x0)')
    } else if ((box['y1'] as number) <= (box['y0'] as number)) {
      faults.push('its box has no height (y1 is not below y0)')
    }
    if (faults.length > 0) {
      problems.push(`${at}: ${faults.join('; ')}`)
      return
    }
    const b = box as Record<string, number>
    entries.push({
      pageIndex: pageIndex as number,
      bbox: { x0: b['x0']!, y0: b['y0']!, x1: b['x1']!, y1: b['y1']! },
      label: label as string
    })
  })
  return problems.length > 0 ? { entries: [], problems } : { entries, problems }
}

/** How many crops go on a sheet, from what the call said. */
export function perSheet(asked: unknown): number {
  const n = Math.floor(Number(asked))
  return Number.isFinite(n) && n >= 1 ? n : BOX_SHEET.perSheet
}

/** The entries split into sheets, in list order, each with its file name. */
export function boxSheets<T>(entries: readonly T[], per: number): { file: string; entries: T[] }[] {
  const size = Math.max(1, Math.floor(per))
  const sheets: { file: string; entries: T[] }[] = []
  for (let at = 0; at < entries.length; at += size) {
    const number = String(sheets.length + 1).padStart(3, '0')
    sheets.push({ file: `sheet-${number}.png`, entries: entries.slice(at, at + size) })
  }
  return sheets
}

/**
 * The crop for one box on a leaf of the given size, or null when the box does
 * not touch the leaf at all (a box from another rendering, or another book).
 */
export function boxCrop(bbox: LeafBox, leaf: { width: number; height: number }): BoxCrop | null {
  const s = BOX_SHEET
  const x0 = Math.max(0, bbox.x0 - s.contextX)
  const x1 = Math.min(leaf.width, bbox.x1 + s.contextX)
  const y0 = Math.max(0, bbox.y0 - s.contextY)
  const y1 = Math.min(leaf.height, bbox.y1 + s.contextY)
  if (bbox.x0 >= leaf.width || bbox.y0 >= leaf.height || x1 <= x0 || y1 <= y0) return null
  const width = x1 - x0
  const height = y1 - y0
  const scale = Math.min(1, s.cropWidth / width)
  return {
    x0,
    y0,
    width,
    height,
    scale,
    ring: {
      x: (bbox.x0 - x0 - s.ringPad) * scale,
      y: (bbox.y0 - y0 - s.ringPad) * scale,
      width: (bbox.x1 - bbox.x0 + 2 * s.ringPad) * scale,
      height: (bbox.y1 - bbox.y0 + 2 * s.ringPad) * scale
    }
  }
}

/** The size of a sheet holding these crops, one under another, each under its label. */
export function sheetSize(crops: readonly BoxCrop[]): { width: number; height: number } {
  const s = BOX_SHEET
  const drawn = crops.reduce((sum, c) => sum + s.labelHeight + c.height * c.scale + s.gap, 0)
  return { width: s.cropWidth + 2 * s.margin, height: Math.ceil(s.top + drawn) + s.bottom }
}

/** An entry with its place in the list, by which every fault names it. */
export interface NumberedBoxEntry {
  at: number
  entry: BoxSheetEntry
}

/** What the caller does with a leaf: render it, cut a crop from it, let it go. */
export interface LeafCutter<Leaf, Piece> {
  render: (pageIndex: number) => Promise<Leaf>
  /** The piece for one entry, or null when its box is not on the leaf. */
  cut: (leaf: Leaf, item: NumberedBoxEntry) => Piece | null
  release: (leaf: Leaf) => void
}

/**
 * Each leaf the entries name, rendered once, its crops cut, and let go before
 * the next is rendered, even when a cut fails: a 300-DPI leaf is about 19 MB,
 * and a sheet of twelve crops from twelve leaves held at once is the kind of
 * load that ends a browser tab. Leaves come in the order the entries first
 * name them.
 *
 * An entry on a leaf the book does not have, or whose box is not on its leaf,
 * is named in `off` and cut from nothing; the caller refuses the sheet.
 */
export async function cutLeafByLeaf<Leaf, Piece>(
  items: readonly NumberedBoxEntry[],
  leafCount: number,
  cutter: LeafCutter<Leaf, Piece>
): Promise<{ pieces: Map<number, Piece>; off: string[] }> {
  const pieces = new Map<number, Piece>()
  const off: string[] = []
  for (const pageIndex of [...new Set(items.map((i) => i.entry.pageIndex))]) {
    const here = items.filter((i) => i.entry.pageIndex === pageIndex)
    if (pageIndex >= leafCount) {
      for (const i of here)
        off.push(`entry ${i.at}: the book has no leaf ${pageIndex} (${leafCount})`)
      continue
    }
    const leaf = await cutter.render(pageIndex)
    try {
      for (const i of here) {
        const piece = cutter.cut(leaf, i)
        if (piece === null) off.push(`entry ${i.at}: its box is not on leaf ${pageIndex}`)
        else pieces.set(i.at, piece)
      }
    } finally {
      cutter.release(leaf)
    }
  }
  return { pieces, off }
}
