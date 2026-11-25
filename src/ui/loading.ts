// Q372: the loading screen. Drawn by the engine each frame while startup runs (setLoadingScreen), from the step tracker in
// src/sim/loadProgress.ts (not the engine's load count). Dunes drift and a small pennant (a Kenney icon) crosses the bar, so it moves even inside a long step.
import { fontDefault, mainCanvasSize, mainContext } from 'littlejsengine'
import { LOADING_TEXT } from '../content/menu.ts'
import { drawIcon, preloadIcons } from './icons.ts'
import { loadFonts, titleFont } from './fonts.ts'
import { LOAD_STEPS, enterStep, loadFraction, newLoadState, shownFraction, stepId, stepPart } from '../sim/loadProgress.ts'

loadFonts(import.meta.env.BASE_URL) // (Q682: Fraunces for the body, Special Elite for the titles; also makes Fraunces the engine's default font: started here so they are in before the first menu)
preloadIcons(import.meta.env.BASE_URL) // the UI icons (Q433): the loading screen's pennant is the first one drawn
const state = newLoadState()
let shown = 0, last = performance.now(), stepAt = performance.now(), started = performance.now()
const marks: { id: string; ms: number }[] = []

/** Startup reached step `id` (src/sim/loadProgress.ts LOAD_STEPS). Also a performance mark `load:<id>` for the timing check. */
export function loadingStep(id: string): void {
  const before = state.step
  enterStep(state, id)
  if (state.step !== before || (id === LOAD_STEPS[0]!.id && !marks.length)) { stepAt = performance.now(); marks.push({ id, ms: Math.round(performance.now() - started) }); try { performance.mark(`load:${id}`) } catch { /* old browsers */ } }
}

/** A timing mark only (no step change), e.g. 'ready' when gameInit ends. */
export function loadingMark(id: string): void { marks.push({ id, ms: Math.round(performance.now() - started) }) }

/** Part of the current step done, 0..1 (e.g. models loaded / models wanted). */
export const loadingPart = (part: number): void => stepPart(state, part)

/** For the timing check: when each step started (ms after the page script ran). */
export const loadingMarks = (): readonly { id: string; ms: number }[] => marks

/** Lets the browser paint one loading frame between long pieces of synchronous work (the engine draws the screen on a 16 ms timer, which
 *  cannot run while a step holds the thread). A hidden tab has no animation frames: the timeout goes on anyway. */
export function loadingYield(): Promise<void> {
  return new Promise((resolve) => {
    let done = false
    const go = (): void => { if (!done) { done = true; setTimeout(resolve, 0) } }
    requestAnimationFrame(go)
    setTimeout(go, 40)
  })
}

/** The engine's loading screen callback: its own progress argument (the load count) is ignored. */
export function drawLoading(): void {
  const now = performance.now(), dt = Math.min(0.25, (now - last) / 1000), t = (now - started) / 1000
  last = now
  shown = Math.min(1, shownFraction(shown, state, dt, (now - stepAt) / 1000))
  const x = mainContext, w = mainCanvasSize.x, h = mainCanvasSize.y
  x.save()
  const sky = x.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#2a1d0e'); sky.addColorStop(1, '#1b1308')
  x.fillStyle = sky
  x.fillRect(0, 0, w, h)
  // Three rows of dunes drifting at different speeds (far rows slower and paler).
  const rows: [number, number, number, string][] = [[0.72, 9, 0.35, '#3a2813'], [0.8, 14, 0.6, '#4a3317'], [0.9, 20, 1, '#5c3f1c']]
  for (const [base, amp, speed, col] of rows) {
    x.fillStyle = col
    x.beginPath()
    x.moveTo(0, h)
    for (let px = 0; px <= w + 8; px += 8) {
      const u = px / w * 6 + t * speed * 0.35
      x.lineTo(px, h * base - amp * (Math.sin(u) * 0.6 + Math.sin(u * 2.3 + 1.7) * 0.4) - amp)
    }
    x.lineTo(w, h)
    x.closePath()
    x.fill()
  }
  const fs = Math.max(26, Math.min(64, w / 14))
  x.textAlign = 'center'
  x.textBaseline = 'bottom'
  x.fillStyle = '#f3e2c0'
  x.font = `${fs}px ${titleFont()}` // (Q682: the game's name in Special Elite; one weight, so not bold)
  const barW = Math.min(w * 0.6, 460), barH = Math.max(8, Math.min(14, h / 40)), left = (w - barW) / 2, top = h * 0.48
  x.fillText(LOADING_TEXT.title, w / 2, top - fs * 0.9)
  // The bar: a dark track, the fill, a light band sweeping along the fill (always moving), and a small sail riding the fill's end.
  x.fillStyle = 'rgba(0,0,0,0.45)'
  x.fillRect(left, top, barW, barH)
  const fw = barW * shown
  x.fillStyle = '#e0b56a'
  x.fillRect(left, top, fw, barH)
  if (fw > 4) {
    const band = (t * 0.8 % 1.4 - 0.2) * barW
    const g = x.createLinearGradient(left + band - 40, 0, left + band + 40, 0)
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,248,225,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)')
    x.save(); x.beginPath(); x.rect(left, top, fw, barH); x.clip(); x.fillStyle = g; x.fillRect(left, top, fw, barH); x.restore()
  }
  x.strokeStyle = '#f3e2c0'
  x.lineWidth = 2
  x.strokeRect(left, top, barW, barH)
  const sx = left + fw, sy = top - 3 + Math.sin(t * 3) * 1.5, s = barH * 1.6 // a pennant riding the fill's end, bobbing (Q433: the Kenney icon)
  drawIcon('pennant', sx + s * 0.3, sy - s * 0.75, s * 1.6, '#f3e2c0', { ctx: x })
  const ls = Math.max(14, Math.min(22, w / 40))
  x.font = `${ls}px ${fontDefault}`
  x.textBaseline = 'top'
  x.fillStyle = 'rgba(243,226,192,0.9)'
  const dots = '.'.repeat(1 + Math.floor(t * 2) % 3)
  x.fillText(`${(LOADING_TEXT.steps as Record<string, string>)[stepId(state)] ?? ''}${dots}`, w / 2, top + barH + ls * 0.8)
  x.fillStyle = 'rgba(243,226,192,0.55)'
  x.fillText(`${Math.round(shown * 100)} %`, w / 2, top + barH + ls * 2.1)
  x.restore()
}

/** For tests and checks: the real fraction done now. */
export const loadingFraction = (): number => loadFraction(state)
