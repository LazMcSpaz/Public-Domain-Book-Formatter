# scripts/house-font/

Builds the Libri Vetus House font (decision 0053; spec `docs/specs/house-font.md`):
`python3 scripts/house-font/build.py` writes
`public/fonts/libri-vetus-house/LibriVetusHouse-Regular.ttf`. The other code only loads it.

## Install

Python 3 with `pip install fonttools skia-pathops opencv-python numpy Pillow potracer`. The build
needs only `fonttools` and `skia-pathops`; the others are for tracing a crop (`trace_sign.py`) and
the specimen sheet (`specimen.py`). These libraries are approved for this folder only.

## May use

- Libre Caslon Text Regular from `node_modules/@expo-google-fonts/libre-caslon-text`
  (Open Font License), our own drawings, and tracings of public-domain pages.

## Must not

- Take outlines from any font under another licence.
- Keep a scan crop, a specimen sheet or any book text here. Crops and the
  comparison sheet go on the shelf (`imprint/house-font/`). Outlines are fine.
- Edit the built font by hand: change an outline or a rule and build again.
- Let the build depend on time or order: the head timestamps are fixed and
  every list is sorted, so two builds give the same bytes.

## Key files

- `build.py`: the list of signs, the glyph set, names, metrics, the build.
- `geom.py`: shapes as skia-pathops paths; overlaps removed, contours turned
  the TrueType way.
- `caslon.py`: letters copied from Libre Caslon Text; small capitals and
  raised letters (scaled, then strokes thickened back); barred letters.
- From Caslon's letters and parts: `cyrillic.py` (part 1's seven Russian letters,
  kept exactly as they were), `russian.py` (the rest of the alphabet), `sanskrit.py`
  (the Sanskrit letters it lacks) and `marks.py` (a letter and the dot or bar typed
  after it, made one glyph by `ccmp`).
- `signs.py`: the signs drawn by rule, and the reader for traced outlines.
- `features.py`: `smcp`, `c2sc`, `ccmp` and `mark`, as feature-file text.
  Each mark has a lookup of its own: fontkit fails inside `layout()` on an
  empty anchor, where HarfBuzz skips it (`test/house-font-coverage.test.ts`).
- `outlines/*.json`: traced signs, in TrueType points (on and off curve).
- `trace_sign.py`: a crop turned into an outline file. `specimen.py`: the sheet.

## Folder-specific rules and lessons

- Libre Caslon Text Regular and Bold are not point-compatible (15 capitals
  differ), so small capitals are thickened, not interpolated towards Bold.
- Every glyph goes through `geom.tt_glyph`, which removes overlaps; a glyph
  drawn as overlapping parts and not cleaned prints with holes.
- Look at a render of every glyph you change, in a line of Libre Caslon text.
- Never change a glyph a book prints, or its number, without saying so: compare the new build
  with the last glyph by glyph (outline, advance, number) and name every change. Pages name
  glyphs by number, so new glyphs go after the rest (`build.py`, `later`).
- Measure a sign on its page before drawing it, and write the measurement in its
  rule's docstring: the bar put to the owner as "about 60%" measured 82% to 108%.
- `test/house-font-winding.test.ts` rasterises every glyph and pins each
  sign's holes from its page: a new sign needs its line in `SIGN_HOLES`.
- pdf-lib ignores mark positioning: a letter and a combining mark print right
  only when `ccmp` makes them one glyph (`test/house-font-coverage.test.ts`).
