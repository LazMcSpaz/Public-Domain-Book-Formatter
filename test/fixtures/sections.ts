/**
 * A made-up book and the sections it is given, for the tests of the editor's
 * own divisions: `test/sections.test.ts` (making and placing one) and
 * `test/section-print.test.ts` (how one prints).
 */
import { addSection, newSection, type BookEdit, type SectionEdit } from '@core/edits'
import type { PageTranscription, TranscribedBlock } from '@core/transcribe'

const p = (text: string): TranscribedBlock => ({ kind: 'paragraph', text })
const h = (text: string): TranscribedBlock => ({ kind: 'heading', text, level: 1 })
export const words = (prefix: string, count: number): string =>
  Array.from({ length: count }, (_, i) => `${prefix}${i}`).join(' ')

/** Two chapters of a made-up treatise, on two leaves. */
export function leaves(): PageTranscription[] {
  return [
    {
      pageIndex: 0,
      role: 'body',
      blocks: [h('OF THE AIR'), p(words('air', 300))],
      uncertain: [],
      furniture: {}
    },
    {
      pageIndex: 1,
      role: 'body',
      blocks: [h('OF FIRE'), p(words('fire', 300))],
      uncertain: [],
      furniture: {}
    }
  ]
}

export const INTRO =
  'The first paragraph of a made-up introduction,\nover two lines.\n\nThe <i>second</i> one.'

export const section = (over: Partial<SectionEdit>): SectionEdit => ({
  ...newSection('front'),
  ...over
})

/** A book that already has an introduction, an edition note and a glossary. */
export const furnished = (): BookEdit[] => [
  section({ sectionId: 'intro', title: 'Before You Begin', text: 'An opening.' }),
  { kind: 'text', blockId: 'p0b1', text: 'A correction.' },
  section({ sectionId: 'edition', title: 'A Note on This Edition', text: 'A note.' }),
  section({ sectionId: 'glossary', placement: 'back', title: 'Glossary', text: 'Words.' })
]

export const added = (edits: readonly BookEdit[], request: Parameters<typeof addSection>[1]) => {
  const result = addSection(edits, request)
  if (!result.ok) throw new Error(result.why)
  return result
}
