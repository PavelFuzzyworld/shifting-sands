// The DOM side of the touch controls (Q251): pointer events -> src/input/touch.ts, in canvas pixels. LittleJS's own touch-to-mouse input is switched off
// (setTouchInputEnable(false) in gameInit); here touchstart / touchmove are cancelled so the browser never scrolls, zooms or pulls to refresh.
// `forced` (?touch): the mouse acts as one finger, for a desktop preview; the dev server also takes ?insets=t,r,b,l for the notch. No game logic here.
import { mainCanvas, mainCanvasSize } from 'littlejsengine'
import { pointerCancel, pointerDown, pointerMove, pointerUp, releaseAll, touchLayout, type Insets, type TouchLayout, type TouchState } from './touch.ts'

export interface TouchDom {
  /** The layout for the current canvas size and safe-area insets. */
  layout: () => TouchLayout
}

export interface TouchDomOptions {
  state: TouchState
  forced: boolean
  /** Called on a pointerdown before it is used: false = swallow it (the widgets were hidden, this tap only brings them back). */
  onTouch: () => boolean
  /** Called inside the pointerup of a touch (canvas px): the one place a browser still counts as a user gesture (iOS asks for the motion permission here). */
  onGesture?: (x: number, y: number) => void
  /** Called when the page loses focus or hides (rumble and so on follow in main). */
  onLost: () => void
}

export function installTouchDom(o: TouchDomOptions): TouchDom {
  // Safe-area insets (notch, rounded corners): read from a hidden probe whose padding is env(safe-area-inset-*).
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'
  document.body.appendChild(probe)
  let insetsCss: Insets = { top: 0, right: 0, bottom: 0, left: 0 }
  // Cached: the layout is recomputed only when the canvas size, its CSS box or the insets change (resize / rotation), never per frame or per event.
  let cached: TouchLayout | undefined, cachedW = 0, cachedH = 0
  let left = 0, top = 0, k = 1 // canvas box: LittleJS canvas units (CSS px, like its mouse code) per client px
  const refresh = (): void => {
    const cs = getComputedStyle(probe)
    insetsCss = { top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0, bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0 }
    if (import.meta.env.DEV) { const q = new URLSearchParams(location.search).get('insets')?.split(',').map(Number); if (q?.length === 4 && q.every(Number.isFinite)) insetsCss = { top: q[0]!, right: q[1]!, bottom: q[2]!, left: q[3]! } } // dev only (Q328): ?insets=top,right,bottom,left in CSS px stands in for a phone's notch, so headless Chrome can show it
    const r = mainCanvas.getBoundingClientRect()
    left = r.left; top = r.top; k = r.width > 0 ? mainCanvasSize.x / r.width : 1
    cached = undefined
  }
  refresh()
  window.addEventListener('resize', refresh)
  window.visualViewport?.addEventListener('resize', refresh)
  window.addEventListener('orientationchange', () => setTimeout(refresh, 200))

  const layout = (): TouchLayout => {
    if (!cached || cachedW !== mainCanvasSize.x || cachedH !== mainCanvasSize.y) {
      if (cachedW !== mainCanvasSize.x || cachedH !== mainCanvasSize.y) refresh()
      cachedW = mainCanvasSize.x; cachedH = mainCanvasSize.y
      cached = touchLayout(cachedW, cachedH, { top: insetsCss.top * k, right: insetsCss.right * k, bottom: insetsCss.bottom * k, left: insetsCss.left * k }, k)
    }
    return cached
  }
  const toCanvas = (e: PointerEvent): [number, number] => [(e.clientX - left) * k, (e.clientY - top) * k]
  const mine = (e: PointerEvent): boolean => e.pointerType === 'touch' || (o.forced && e.pointerType === 'mouse')

  window.addEventListener('pointerdown', (e) => {
    if (!mine(e) || (e.pointerType === 'mouse' && e.button !== 0)) return
    if (!o.onTouch()) return
    const [x, y] = toCanvas(e)
    pointerDown(o.state, e.pointerId, x, y, layout())
  })
  window.addEventListener('pointermove', (e) => {
    if (!mine(e)) return
    const [x, y] = toCanvas(e)
    pointerMove(o.state, e.pointerId, x, y, layout())
  })
  window.addEventListener('pointerup', (e) => {
    if (!mine(e)) return
    const [x, y] = toCanvas(e)
    pointerUp(o.state, e.pointerId, x, y, layout())
    o.onGesture?.(x, y)
  })
  window.addEventListener('pointercancel', (e) => { if (mine(e)) pointerCancel(o.state, e.pointerId) })
  const lost = (): void => { releaseAll(o.state); o.onLost() }
  window.addEventListener('blur', lost)
  document.addEventListener('visibilitychange', () => { if (document.hidden) lost() })
  // No scrolling, pinch-zooming or context menu while playing (CSS touch-action: none does most; these catch the rest, incl. Firefox's long-press menu).
  const stop = (e: Event): void => { if (e.cancelable) e.preventDefault() }
  document.addEventListener('touchstart', stop, { passive: false })
  document.addEventListener('touchmove', stop, { passive: false })
  document.addEventListener('gesturestart', stop)
  window.addEventListener('contextmenu', stop)
  return { layout }
}
