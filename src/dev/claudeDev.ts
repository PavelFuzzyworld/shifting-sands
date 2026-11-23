// Q609 (Pavel 2026-11-22): "send to Claude", the browser side. LOCAL RUNS ONLY: src/main.ts calls this only behind DEBUG_OK (import.meta.env.DEV), so a build drops it.
// One press (F8, or a pad: L1 held + Share; Q614) asks for a picture; the engine plugin below takes it at the end of that frame's drawing (the WebGL picture
// is only there until the frame is shown, so it must be copied inside the frame: glFlush + combineCanvases, as the engine's own debug screenshot does, then a copy at
// CSS size; the PNG is encoded afterwards with toBlob, off the frame), together with the game state at that moment. Only the game's CANVASES are in the picture (not
// HTML overlays: the update banner, touch buttons). From the keyboard a one-line note box opens (Enter sends, Esc or clicking elsewhere sends without
// a note); from a pad it is sent at once. The dev server writes screenshots/inbox/<stem>.png + .json (tools/claudeInbox.ts). The pure part is src/dev/claudeShot.ts.
import { combineCanvases, engineAddPlugin, glFlush, mainCanvas, mainCanvasSize } from 'littlejsengine'
import { savesOf, shotState, withoutRestore, type ShotGame } from './claudeShot.ts'

export interface ClaudeShotDeps {
  /** The game's state now (called when the picture is taken). */
  game(): ShotGame
  /** Show a short message (the game's toast). */
  say(text: string): void
}

let deps: ClaudeShotDeps | undefined
let want: 'note' | 'now' | undefined
let extra: { perfReport?: string } = {}
/** Q631: told whether the send worked (the pause menu's report row comes back after a failure). */
let onDone: ((ok: boolean) => void) | undefined
let box: HTMLInputElement | undefined

/** Installs the end-of-frame plugin (once, in gameInit). */
export function installClaudeShot(d: ClaudeShotDeps): void {
  deps = d
  engineAddPlugin(undefined, takeIfWanted) // (made last, so its render runs after the HUD and the other plugins)
}

/** Q614: a picture is asked for and not taken yet: this frame's drawing leaves out the L1 debug view (collision circles, frame-time graph, debug panel), so it is not in the picture. */
export const claudeShotWanted = (): boolean => want !== undefined

/** Asks for a picture at the end of this frame; `note`: then open the note box (keyboard). Ignored while a note is being written or a picture is already asked for: returns whether it was taken on. `done` (Q631) hears whether the send worked. */
export function requestClaudeShot(note: boolean, more: { perfReport?: string } = {}, done?: (ok: boolean) => void): boolean {
  if (!deps || box || want) return false
  want = note ? 'note' : 'now'
  extra = more // (Q615: the pause menu's Send performance report row adds the report text)
  onDone = done
  return true
}

function takeIfWanted(): void {
  if (!want || !deps) return
  const mode = want
  want = undefined
  glFlush()
  combineCanvases() // the WebGL picture + the 2D canvas, onto the 2D canvas (backing-store pixels)
  // a copy at CSS pixels (a Retina backing store is 2x: four times the file for no use); drawing it is quick, the PNG encoding below is not, so it waits
  const w = Math.round(mainCanvasSize.x), h = Math.round(mainCanvasSize.y)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d')!.drawImage(mainCanvas, 0, 0, w, h)
  let saves: Record<string, string> = {}
  try { saves = savesOf(localStorage) } catch { /* blocked storage: none */ }
  const base = { taken: new Date(), href: withoutRestore(location.href), version: __VERSION__, build: __BUILD__, game: deps.game(), saves, ...extra }
  extra = {}
  const png = pngOf(c), done = onDone
  onDone = undefined
  if (mode === 'now') { void png.then((p) => send(p, shotState(base), done)); return }
  openNote((note) => void png.then((p) => send(p, shotState({ ...base, note }), done)))
}

/** The canvas as a PNG data URL, encoded off the frame (toBlob, then a FileReader). */
function pngOf(c: HTMLCanvasElement): Promise<string> {
  return new Promise((ok, fail) => c.toBlob((b) => {
    if (!b) { fail(new Error('no picture')); return }
    const r = new FileReader()
    r.onload = () => ok(String(r.result))
    r.onerror = () => fail(r.error ?? new Error('read failed'))
    r.readAsDataURL(b)
  }, 'image/png'))
}

function openNote(done: (note: string) => void): void {
  const el = document.createElement('input')
  el.type = 'text'
  el.placeholder = 'Note for Claude (Enter: send, Esc: send without a note)'
  el.style.cssText = 'position:fixed;left:50%;top:18px;transform:translateX(-50%);width:min(640px,90vw);z-index:1000;font:16px system-ui,sans-serif;padding:8px 10px;border-radius:6px;border:2px solid #c9a35b;background:#fffaf0;color:#222'
  let closed = false
  const close = (note: string): void => { if (closed) return; closed = true; box = undefined; el.remove(); done(note) }
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); close(el.value) }
    else if (e.key === 'Escape') { e.preventDefault(); close('') }
  })
  el.addEventListener('blur', () => close('')) // (a click on the game: send without a note, so the box never stays behind and blocks the next F8)
  document.body.appendChild(el)
  box = el
  el.focus()
}

async function send(png: string, state: unknown, done?: (ok: boolean) => void): Promise<void> {
  try {
    const r = await fetch('/__claude/shot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ png, state }) })
    if (!r.ok) throw new Error(await r.text())
    const { stem } = (await r.json()) as { stem: string }
    deps?.say(`Sent to Claude: ${stem}`)
    done?.(true)
  } catch (e) {
    deps?.say(`Send to Claude failed: ${(e as Error).message}`)
    done?.(false)
  }
}
