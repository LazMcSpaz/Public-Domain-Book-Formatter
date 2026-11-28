/**
 * The layout engine: a book document plus a style, laid out onto real pages.
 *
 * One pass owns the finished page, and both the preview and the exported PDF
 * are rendered from its output — so what the design gate shows and what the
 * reader gets cannot drift apart.
 */
export * from './types'
export * from './measure'
export * from './frames'
export * from './furniture'
export * from './break-lines'
export * from './house-font'
export * from './runts'
export * from './topic-heads'
export * from './head-tidy'
export * from './optical'
export * from './paginate'
export * from './footnotes'
export * from './illustrations'
export * from './toc'
export { typographicQuotes, withTypographicQuotes } from './quotes'
export { contentsPages, pageOfWord, synopsisWithPages, type ContentsPages } from './contents-pages'
export * from './contents-split'
