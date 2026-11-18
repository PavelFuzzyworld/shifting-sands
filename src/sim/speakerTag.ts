// Q377 (Pavel, 2026-11-17: "when characters are speaking, bold and highlight their name in their unique color. maybe include their village
// flag/logo, then a color corresponding to their job within the village. let's have mayor, mechanic, merchant, etc. be different colors"):
// a speaker's label inside a caption carries its job and village, so the caption can draw the village's logo, then the name in bold in the
// job's colour. Pure. The label is wrapped in control characters (never typed by anyone): \u0001<job>:<village>\u0002<label>\u0003.

/** Every job that can speak. Append-only. */
export type Job = 'mayor' | 'merchant' | 'mechanic' | 'conductor' | 'traveller'

/** Each job's colour (r, g, b 0..1): bright enough on the black letterbox and the brown menu plate, and apart from each other. */
export const JOB_COLOR: Record<Job, readonly [number, number, number]> = {
  mayor: [1, 0.82, 0.25], //       gold
  merchant: [0.42, 0.9, 0.45], //  green
  mechanic: [1, 0.55, 0.2], //     orange
  conductor: [0.4, 0.78, 1], //    sky blue
  traveller: [0.8, 0.65, 1], //    lavender
}

const OPEN = '\u0001', MID = '\u0002', CLOSE = '\u0003'

/** The label tagged with its job and village (`vi` -1: none, no logo). */
export const tagSpeaker = (label: string, job: Job, vi = -1): string => (label ? `${OPEN}${job}:${vi}${MID}${label}${CLOSE}` : label)

export interface CaptionPart { text: string; speaker?: { job: Job; vi: number } }

/** The caption split into plain parts and speaker parts, in order (empty parts dropped). A broken tag is shown as plain text. */
export function parseCaption(text: string): CaptionPart[] {
  const out: CaptionPart[] = []
  let i = 0
  while (i < text.length) {
    const a = text.indexOf(OPEN, i)
    if (a < 0) { out.push({ text: text.slice(i) }); break }
    const m = text.indexOf(MID, a), c = text.indexOf(CLOSE, a)
    if (m < 0 || c < 0 || c < m) { out.push({ text: text.slice(i).replace(/[\u0001-\u0003]/g, '') }); break }
    if (a > i) out.push({ text: text.slice(i, a) })
    const [job, vi] = text.slice(a + 1, m).split(':')
    const label = text.slice(m + 1, c)
    out.push(job && job in JOB_COLOR ? { text: label, speaker: { job: job as Job, vi: Number(vi) || (vi === '0' ? 0 : -1) } } : { text: label })
    i = c + 1
  }
  return out.filter((p) => p.text.length > 0)
}

/** The caption as plain words (tags removed): for logs, tests and anything that is not drawn by drawCaption. */
export const plainCaption = (text: string): string => parseCaption(text).map((p) => p.text).join('')
