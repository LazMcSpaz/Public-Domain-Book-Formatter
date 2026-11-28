"""Turn a crop of a printed sign into an outline file for the house font.

    python3 scripts/house-font/trace_sign.py <crop.png> <name> --baseline <px> --unit <px per 1000 units>
        [--box x0,y0,x1,y1] [--threshold 128] [--smooth 1.0] [--blur px] [--advance-pad 60] [--keep N]

The crop is any picture of the sign (a render of the page, white paper and
dark ink). --baseline is the row of the line's baseline in the crop, and
--unit how many pixels make one em (1000 font units): measure both off the
letters beside the sign. --box limits the trace to the sign. --keep N keeps
only the N largest shapes, dropping specks.

--height and --bottom scale a sign the page prints too large for a line
of the house face, and set where it stands.

Writes outlines/<name>.json, which build.py reads. The crop itself stays out
of this repository (it goes on the shelf, imprint/house-font/).
"""

import argparse
import json
from pathlib import Path

import numpy as np
from fontTools.cu2qu import curve_to_quadratic
from PIL import Image, ImageFilter

import potrace  # from the potracer package

HERE = Path(__file__).resolve().parent


def trace_bitmap(ink, smooth):
    # potracer fills the False pixels, so hand it the paper as True.
    bm = potrace.Bitmap(~ink)
    return bm.trace(turdsize=8, turnpolicy=potrace.POTRACE_TURNPOLICY_MINORITY, alphamax=smooth, opticurve=True, opttolerance=0.2)


def _area(points):
    return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(points, points[1:] + points[:1])) / 2


def to_contours(plist, to_font):
    """potrace curves (cubic) as TrueType contours of [x, y, on] points."""
    contours = []
    for curve in plist:
        pts = []
        start = to_font(curve.start_point)
        pts.append([*start, 1])
        cur = start
        for seg in curve.segments:
            if seg.is_corner:
                c, end = to_font(seg.c), to_font(seg.end_point)
                pts.append([*c, 1])
                pts.append([*end, 1])
            else:
                c1, c2, end = to_font(seg.c1), to_font(seg.c2), to_font(seg.end_point)
                quad = curve_to_quadratic([cur, c1, c2, end], 1.0)
                for q in quad[1:-1]:
                    pts.append([*q, 0])
                pts.append([*end, 1])
            cur = to_font(seg.end_point)
        if pts[-1][:2] == pts[0][:2]:
            pts.pop()
        contours.append([[round(x), round(y), on] for x, y, on in pts])
    return contours


def outline_json(advance, contours):
    """The outline file, laid out the way the repository's formatter (prettier) lays out JSON."""
    lines = ["{", f'  "advance": {advance},', '  "contours": [']
    for i, c in enumerate(contours):
        lines.append("    [")
        lines += [f"      [{x}, {y}, {on}]" + ("," if j < len(c) - 1 else "") for j, (x, y, on) in enumerate(c)]
        lines.append("    ]" + ("," if i < len(contours) - 1 else ""))
    lines += ["  ]", "}"]
    return "\n".join(lines) + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("crop")
    ap.add_argument("name")
    ap.add_argument("--baseline", type=float, required=True)
    ap.add_argument("--unit", type=float, required=True, help="pixels per em")
    ap.add_argument("--box", default=None)
    ap.add_argument("--threshold", type=int, default=128)
    ap.add_argument("--smooth", type=float, default=1.0)
    ap.add_argument("--advance-pad", type=int, default=60)
    ap.add_argument("--keep", type=int, default=0)
    ap.add_argument("--blur", type=float, default=0, help="soften scan noise first (pixels)")
    ap.add_argument("--height", type=float, default=0, help="scale the sign to this height in units")
    ap.add_argument("--bottom", type=float, default=None, help="then set its lowest point here")
    args = ap.parse_args()

    pic = Image.open(args.crop).convert("L")
    if args.blur:
        pic = pic.filter(ImageFilter.GaussianBlur(args.blur))
    img = np.array(pic)
    ink = img < args.threshold
    if args.box:
        x0, y0, x1, y1 = (int(v) for v in args.box.split(","))
        mask = np.zeros_like(ink)
        mask[y0:y1, x0:x1] = True
        ink &= mask
    k = 1000 / args.unit

    def to_font(p):
        return (p.x * k, (args.baseline - p.y) * k)

    plist = trace_bitmap(ink, args.smooth)
    contours = to_contours(plist, to_font)
    if args.keep:
        outer = sorted(contours, key=lambda c: -abs(_area([(x, y) for x, y, _ in c])))
        keep = {id(c) for c in outer[: args.keep * 3]}  # outer shapes and their holes
        contours = [c for c in contours if id(c) in keep]
    if args.height:
        ys = [y for c in contours for _, y, _ in c]
        f = args.height / (max(ys) - min(ys))
        low = min(ys) * f if args.bottom is None else args.bottom
        contours = [[[x * f, (y - min(ys)) * f + low, on] for x, y, on in c] for c in contours]
    contours = [[[round(x), round(y), on] for x, y, on in c] for c in contours]
    xs = [x for c in contours for x, _, _ in c]
    shift = args.advance_pad - min(xs)
    contours = [[[x + shift, y, on] for x, y, on in c] for c in contours]
    advance = round(max(xs) - min(xs) + 2 * args.advance_pad)
    out = HERE / "outlines" / f"{args.name}.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(outline_json(advance, contours))
    print(f"wrote {out}: {len(contours)} contours, advance {advance}")


if __name__ == "__main__":
    main()
