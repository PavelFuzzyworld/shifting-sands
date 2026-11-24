// Q490 / Q495 (dev server only): the pause menu's Reload page row appears only once the code changed, and says how recently it changed and how long ago the page loaded.
import { describe, expect, it } from 'vitest'
import { loadedAgo, updateReady, updateSummary } from '../src/dev/updateNotice.ts'
import { menuItems } from '../src/sim/pauseMenu.ts'

describe('dev reload row (Q490, Q495)', () => {
  it('the Game tab has the Reload row only while there are new changes (and keeps the list identity)', () => {
    expect(menuItems(false, false, 0, false, true, true)).toContain('reload')
    const off = menuItems(false, false, 0, false, true, false)
    expect(off).not.toContain('reload'); expect(off).toContain('channel')
    expect(menuItems(false, false, 0, false, true, false)).toBe(off) // (the same list object every frame)
    expect(menuItems(false, true, undefined, false, true, false)).not.toContain('reload')
    expect(menuItems(false, false, 0, false, false, true)).not.toContain('reload') // (a published desktop build never has it)
  })
  it('the time since the page loaded, short', () => {
    expect(loadedAgo(40_000)).toBe('40 s'); expect(loadedAgo(12 * 60_000 + 5_000)).toBe('12 min'); expect(loadedAgo(125 * 60_000)).toBe('2 h 5 min')
  })
  it('nothing changed in a test run: no update; the summary never counts files (Pavel 2026-11-23: "shouldn\'t say files at all, just that there were changes")', () => {
    expect(updateReady()).toBe(false)
    expect(updateSummary(true, 90_000, undefined)).toBe('build 1 min old'); expect(updateSummary(false, 90_000, undefined)).toBe('this build is 1 min old')
    expect(updateSummary(true, 13 * 60_000, 13 * 60_000 - 40_000)).toBe('changed 40 s ago; build 13 min old') // (Q543: how recent the newest change is, and how old the running build)
    expect(updateSummary(false, 13 * 60_000, 13 * 60_000 - 40_000)).toBe('changed 40 s ago; this build is 13 min old')
  })
})
