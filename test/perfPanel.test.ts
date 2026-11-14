// The report panel's event guard (Q294): touch events must not reach the document listeners of src/input/touchDom.ts (they preventDefault touchstart / touchmove, which would
// stop a button's click and the report text's scrolling on a phone). The test env has no DOM, so the guard is a tiny helper that works on any addEventListener host.
import { describe, expect, it } from 'vitest'
import { PANEL_STOP_EVENTS, stopPanelEvents } from '../src/ui/perfPanel.ts'

describe('perf panel event guard', () => {
  it('stops pointer and touch events at the panel root, by stopPropagation only (never preventDefault, so native scrolling and clicks work)', () => {
    const listeners = new Map<string, (e: { stopPropagation(): void; preventDefault?(): void }) => void>()
    stopPanelEvents({ addEventListener: (t, fn) => { listeners.set(t, fn) } })
    for (const ev of ['touchstart', 'touchmove', 'touchend', 'touchcancel', 'pointerdown', 'pointerup', 'pointermove', 'pointercancel']) expect(PANEL_STOP_EVENTS, ev).toContain(ev)
    for (const ev of PANEL_STOP_EVENTS) {
      let stopped = 0, prevented = 0
      listeners.get(ev)!({ stopPropagation: () => { stopped++ }, preventDefault: () => { prevented++ } })
      expect(stopped, ev).toBe(1)
      expect(prevented, ev).toBe(0)
    }
  })
  it('a touchstart on a panel button never reaches a document listener (bubbling simulated: root guard first)', () => {
    // minimal bubbling: button -> panel root -> document; a stopPropagation at the root ends the walk
    let docSaw = 0
    const chain: ((e: { stopPropagation(): void }) => void)[] = []
    const root = { addEventListener: (t: string, fn: (e: { stopPropagation(): void }) => void) => { if (t === 'touchstart') chain.push(fn) } }
    stopPanelEvents(root)
    chain.push(() => { docSaw++ }) // touchDom.ts's document listener
    let stopped = false
    for (const fn of chain) { if (stopped) break; fn({ stopPropagation: () => { stopped = true } }) }
    expect(docSaw).toBe(0)
  })
})
