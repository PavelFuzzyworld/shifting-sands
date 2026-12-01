// Q660 slice S1c: taking the picture of a photo (browser code). LittleJS draws the WORLD into the WebGL canvas (`glCanvas`) and every UI element (the panels, the labels, the HUD, the white flash) onto the 2D overlay canvas, so the 3D picture alone is exactly "the world, no UI".
// The WebGL picture is only valid until the frame is shown (no preserveDrawingBuffer), so it is copied INSIDE the frame: a plugin runs at the end of the frame's drawing (after the post pass, like src/dev/claudeDev.ts), flushes GL and draws `glCanvas` onto a small canvas
// (a centre crop to 16:9, scaled to `TUNING.photo.width` x `height`); the JPEG is encoded afterwards with toBlob, off the frame. Never throws: a failure just means no picture.
import { engineAddPlugin, glCanvas, glContext, glFlush } from 'littlejsengine'
import { holdSwayForPhoto } from './render/postFx.ts'
import { TUNING } from './sim/tuning.ts'

let want: ((blob: Blob | undefined) => void) | undefined
let installed = false
/** Installs the end-of-frame plugin (once, in gameInit, after the other plugins so it sees the finished 3D picture). */
export function installPhotoCapture(): void {
  if (installed) return
  installed = true
  engineAddPlugin(undefined, takeIfWanted)
}
/** Asks for the picture of the frame being drawn (or the next one); `done` gets the JPEG, or undefined when none could be made. A second request before the first is taken replaces its callback (the first hears undefined). */
export function requestPhotoCapture(done: (blob: Blob | undefined) => void): void {
  want?.(undefined)
  want = done
  holdSwayForPhoto(true) // (Q814: the frame the picture is copied from is not swayed)
}
/** The crop of a `w` x `h` picture to 16:9, centred: the source rectangle. Pure. */
export function cropTo169(w: number, h: number): { sx: number; sy: number; sw: number; sh: number } {
  const wide = w / h > 16 / 9, sw = wide ? Math.round(h * 16 / 9) : w, sh = wide ? h : Math.round(w * 9 / 16)
  return { sx: Math.floor((w - sw) / 2), sy: Math.floor((h - sh) / 2), sw, sh }
}
/** Test seam: whether the WebGL context is lost (a lost context draws black: no photo then, so a good one is never replaced by a black one). */
export const captureSeam = { contextLost: (): boolean => { try { return !glContext || glContext.isContextLost() } catch { return true } } }
/** Takes the picture asked for now (the plugin's body, exported for the tests). */
export function takeIfWanted(): void {
  const done = want
  if (!done) return
  want = undefined
  holdSwayForPhoto(false) // (the copy below is of the frame as drawn, held still)
  try {
    if (captureSeam.contextLost()) { done(undefined); return }
    glFlush()
    const { width: w, height: h } = glCanvas
    if (w < 2 || h < 2) { done(undefined); return }
    const c = document.createElement('canvas'), K = TUNING.photo, r = cropTo169(w, h)
    c.width = K.width; c.height = K.height
    const g = c.getContext('2d')
    if (!g) { done(undefined); return }
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height) // (a JPEG has no alpha: a see-through GL background would turn black anyway; say so)
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'
    g.drawImage(glCanvas, r.sx, r.sy, r.sw, r.sh, 0, 0, c.width, c.height)
    c.toBlob((b) => done(b ?? undefined), 'image/jpeg', K.quality)
  } catch { done(undefined) }
}
