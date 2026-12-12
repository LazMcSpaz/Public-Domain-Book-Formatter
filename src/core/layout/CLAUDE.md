# src/core/layout/

The layout engine: a book document plus a style, laid out onto real pages (frames, Knuth-Plass line breaking, pagination, footnotes, pictures, contents). The preview and the exported PDF are both drawn from its output.

Heading: `paginate.ts` (about 4,800 lines) is to be split along clear responsibilities, one task at a time.

## May use

- `@core/model`, `@core/assemble`, `@core/transcribe`, `@core/pages`, `@core/ornament`, `@core/image`; `hyphenation.en-us`, `tex-linebreak`.

## Must not

- Measure text any way but through the `TextMeasurer` it is handed, or load a font itself.
- Grow a second renderer or an approximate layout elsewhere: `layout()` is the one pass that owns the page.

## Key files

- `paginate.ts`: `layout()`, flowing a book onto pages; `spansFor`, `balancedLines`, `folioLabel`.
- `break-lines.ts`: `breakParagraph`, Knuth-Plass line breaking with hyphenation.
- `footnotes.ts`: `prepareFootnotes`, finding reference marks and pairing them with notes.
- `measure.ts`: `TextMeasurer`, `cachedMeasurer`, and `fixedWidthMeasurer` for tests; the glyph fallbacks `GLYPH_FALLBACK_FAMILY` (Cardo) and `HOUSE_FONT_FAMILY`, tried in that order by `faceRuns`.
- `house-font.ts`: what the house font is for: a barred capital or figure (`isBarredCluster`, sent to it ahead of any face), a raised letter, one of the signs Cardo used to draw, a letter typed with its dot or bar (`isMarkedLetter`) or, in regular text only, a Sanskrit letter (`HOUSE_SANSKRIT`) that the book face lacks (`isHouseFirst`, sent to it ahead of Cardo), and the characters the EPUB sets in it (`houseStretches`, which reads the same style).
- `break-lines.ts` `lineFaceRuns`: a line set whole (a running head) cut into the faces the fallback finds; null when its own face sets all of it.
- `frames.ts`: `frameFor`, page geometry and the running head's rise (`runningHeadRise`, standard `RUNNING_HEAD_RISE`).
- `furniture.ts`: the running head's face and the page number's place (`folioFromFootPt` sets it from the foot; `folioMirrorsHead` mirrors the head's cap height).
- `runts.ts`: no scrap at the end of a paragraph (`avoidShortLastLines`).
- `keeps.ts`: where a page ends, two settings off by default: a picture that will not fit waits for the next page (`floatPictures`), one at a time and only where nothing else needs that page (`mayWait`), and a paragraph's first line never stands alone at the foot (`keepFirstLines`).
- `topic-heads.ts`: the `topic` running head (the first topic starting on the page, else the one in force, else the chapter title) and the report of heads shortened to fit (`headsShortened`, never a warning: nothing can clear it, and readiness R2 puts it to a person).
- `head-tidy.ts`: tidy heads (`runningHeadTidy`): a final full stop dropped, and a topic's part label.
- `toc.ts`, `contents-pages.ts`, `contents-split.ts`: the contents, laid out twice so its numbers are measured.
- `types.ts`: what a laid-out page is made of (points, origin top left).

## Folder-specific rules and lessons

- No bold italic: `spansFor` puts strong before italic and first match wins (no synthesised weights: test/layout-polish.test.ts).
- Measure a space reserved for a thing on that thing as drawn (as `folioLabel` is), never on a stand-in string.
- A `TextMeasurer` wrapper must pass on every optional method (`hasGlyph`, `smallCapScale`); a dropped one makes every face seem complete.
- A positioned run's `xPt` is already absolute on the leaf: never add the frame origin to it.
- Slots are one body leading: type set larger takes several slots, so sizes just above body size silently double their spacing.
- Hang a rule from the baseline of a title's last line, at a fraction of the type size; never hang it on the slot grid.
- Measure from the frame or the trim, never both: folios centre on the frame; the title-page border and the type inside it use the trim.
- `balancedLines` breaks narrower than the measure, so re-centre every laid line on the measure explicitly.
- In any two-pass layout, pass one must reserve every line pass two emits, or the guard falls back (test/layout-footnotes.test.ts).
- Every guard fallback must add a warning to the laid-out book; a fallback beside "warnings: 0" is the failure mode.
- Figure width is inches (`widthIn`) at its cut DPI, never a share of the measure; an unhonoured placement falls back and is reported.
- Every consumer of note pairing (galley, `pairs`, EPUB, checks) reads `prepareFootnotes`' output; never write a second pairing rule.
- Keep right-to-left text in reading order: the PDF writer (pdf-lib through fontkit) draws a Hebrew run right to left itself, and test direction on the PDF's glyph order, never the engine's strings (`test/hebrew-direction-pdf.test.ts`).
- A line built from `breakParagraph`'s words draws each word in `PlacedWord.font` when it is set (`wordRuns`), and anything sized from that line (centring, the rule under a title) measures it the same way (`drawnSpan`): the breaker measured it in that face, and a title page drawn in the entry's face printed a fallback sign as a box.
