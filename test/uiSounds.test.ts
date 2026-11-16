import { describe, expect, it } from 'vitest'
import { UI_ANY_GAP, UI_CLIP, UI_GAP, UI_SOUNDS, menuSound, newUiSoundState, uiGain, uiSoundFor } from '../src/audio/uiSounds.ts'
import { DEFAULT_SETTINGS } from '../src/settings.ts'
import { menuItems, newMenu, stepMenu, type MenuInput } from '../src/sim/pauseMenu.ts'
import { existsSync } from 'node:fs'

const none: MenuInput = { move: 0, adjust: 0, select: false, back: false }
/** One menu frame and the sound it makes. */
function frame(i: Partial<MenuInput>, sel = 0, confirming = false, s = DEFAULT_SETTINGS): ReturnType<typeof menuSound> {
  const items = menuItems(false), m = newMenu(), inp = { ...none, ...i }
  m.sel = sel; m.confirming = confirming
  const before = { sel: m.sel, confirming: m.confirming }, r = stepMenu(m, inp, s, items)
  return menuSound(before, m, s, r, inp)
}

describe('menu sounds (Q296 phase 6)', () => {
  it('every sound has a shipped clip file', () => {
    for (const k of UI_SOUNDS) expect(existsSync(`public/assets/sounds/${UI_CLIP[k]}`), k).toBe(true)
  })
  it('event -> sound', () => {
    const items = menuItems(false)
    expect(frame({ move: 1 })).toBe('move')
    expect(frame({ adjust: -1 }, items.indexOf('strength'))).toBe('move') // a value tick (Rumble starts at 100)
    expect(frame({ select: true }, items.indexOf('invert'))).toBe('toggle')
    expect(frame({ adjust: 1 }, items.indexOf('quality'))).toBe('move')
    expect(frame({ select: true }, 0)).toBe('select') // Resume
    expect(frame({ back: true })).toBe('back')
    expect(frame({ select: true }, items.indexOf('reset'))).toBe('select') // arms the confirm
    expect(frame({ back: true, circle: true }, items.indexOf('reset'), true)).toBe('back')
    expect(frame({ pick: -1 })).toBe('back')
    expect(frame({ pick: items.indexOf('invert') })).toBe('toggle')
    expect(frame({})).toBeNull()
    expect(frame({ adjust: 1 }, items.indexOf('strength'))).toBeNull() // already at 100: nothing changed
  })
  it('holding a direction is throttled, different sounds are not blocked by long gaps', () => {
    const st = newUiSoundState()
    let played = 0
    for (let t = 0; t < 1; t += 1 / 60) if (uiSoundFor('move', t, st)) played++
    expect(played).toBeLessThanOrEqual(Math.ceil(1 / UI_GAP.move))
    expect(played).toBeGreaterThan(5)
    const s2 = newUiSoundState()
    expect(uiSoundFor('move', 10, s2)).toBe(UI_CLIP.move)
    expect(uiSoundFor('move', 10 + UI_GAP.move / 2, s2)).toBeNull()
    expect(uiSoundFor('select', 10 + UI_ANY_GAP / 2, s2)).toBeNull() // two clips never stack inside the any-gap
    expect(uiSoundFor('select', 10 + UI_ANY_GAP + 0.01, s2)).toBe(UI_CLIP.select)
  })
  it('the gain follows the Sound setting: Off, 0 % and a hidden tab are silent; it does not depend on pause', () => {
    expect(uiGain({ soundOn: false, soundVolume: 70 }, false)).toBe(0)
    expect(uiGain({ soundOn: true, soundVolume: 0 }, false)).toBe(0)
    expect(uiGain({ soundOn: true, soundVolume: 70 }, true)).toBe(0)
    expect(uiGain({ soundOn: true, soundVolume: 100 }, false)).toBeGreaterThan(uiGain({ soundOn: true, soundVolume: 50 }, false))
    expect(uiGain({ soundOn: true, soundVolume: 100 }, false)).toBeLessThanOrEqual(1)
  })
  it('the toggle click is played at the loudness of the Sound setting AFTER the frame: turning Sound on is heard, turning it off is silent (main.ts sets the ui gain from r.settings before it plays)', () => {
    const on = { ...DEFAULT_SETTINGS, soundOn: true }, off = { ...DEFAULT_SETTINGS, soundOn: false }
    const items = menuItems(false), toggleRow = items.indexOf('sound')
    for (const [from, to, heard] of [[off, on, true], [on, off, false]] as const) {
      const m = newMenu(); m.sel = Math.max(0, toggleRow)
      const before = { sel: m.sel, confirming: m.confirming }, r = stepMenu(m, { ...none, select: true }, from, items)
      const kind = menuSound(before, m, from, r, { ...none, select: true })
      expect(r.settings.soundOn, 'the frame flips Sound').toBe(to.soundOn)
      if (toggleRow < 0) continue
      expect(kind).toBe('toggle')
      expect(uiGain(r.settings, false) > 0, `gain after: ${heard ? 'audible' : 'silent'}`).toBe(heard)
    }
  })
})
