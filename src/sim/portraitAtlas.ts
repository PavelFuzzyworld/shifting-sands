// The speaker portraits' atlas layout (Q327): every town character model has ONE atlas image public/assets/portraits/<model>.png holding short frame sequences baked from
// the Kenney models' own clips (tools/bake-portraits.mjs renders them; tools/portrait-studio.ts is the render page). The frames are laid out row by row, `cols` per row:
// idle (a seamless loop), then yes (the nod, `emote-yes`) and no (the head shake, `emote-no`), each played once. Pure: no engine, no DOM; the baker reads this table too.
export type PortraitClip = 'idle' | 'yes' | 'no'
export interface ClipSpec {
  /** The Kenney clip it is baked from. */
  source: string
  /** First frame (index in the atlas, row by row), number of frames, playback speed (frames per second: count / the clip's length, so the sampled clip plays at its own speed). */
  start: number
  count: number
  fps: number
  loop: boolean
}
export const PORTRAIT = {
  /** One frame in the atlas, in image pixels (the draw scales it to the window). */
  frameW: 160,
  frameH: 200,
  cols: 7,
  /** idle: 1.33 s, 12 frames; emote-yes and emote-no: 0.67 s, 8 frames. */
  clips: {
    idle: { source: 'idle', start: 0, count: 12, fps: 9, loop: true },
    yes: { source: 'emote-yes', start: 12, count: 8, fps: 12, loop: false },
    no: { source: 'emote-no', start: 20, count: 8, fps: 12, loop: false },
  } satisfies Record<PortraitClip, ClipSpec>,
} as const
export const PORTRAIT_FRAMES = PORTRAIT.clips.no.start + PORTRAIT.clips.no.count
export const PORTRAIT_ROWS = Math.ceil(PORTRAIT_FRAMES / PORTRAIT.cols)
export const PORTRAIT_W = PORTRAIT.cols * PORTRAIT.frameW
export const PORTRAIT_H = PORTRAIT_ROWS * PORTRAIT.frameH

/** The frame's source rectangle in the atlas image. */
export function frameRect(index: number): { x: number; y: number; w: number; h: number } {
  const i = Math.max(0, Math.min(PORTRAIT_FRAMES - 1, Math.floor(index)))
  return { x: (i % PORTRAIT.cols) * PORTRAIT.frameW, y: Math.floor(i / PORTRAIT.cols) * PORTRAIT.frameH, w: PORTRAIT.frameW, h: PORTRAIT.frameH }
}
/** Seconds a one-shot clip lasts. */
export const clipSeconds = (c: PortraitClip): number => PORTRAIT.clips[c].count / PORTRAIT.clips[c].fps
