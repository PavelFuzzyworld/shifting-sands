// Q790 (Pavel 2026-11-29): the debug attack toggle's wiring in src/main.ts: devNow, the toggle, every fight step and every storm / rift hull loss.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const src = readFileSync('src/main.ts', 'utf8')
describe('Q790: debug attack wiring', () => {
  it('devNow gives attack only in a local run (DEBUG_OK) with the toggle on', () => {
    expect(src).toMatch(/const devNow = \(\): DevOverrides => DEBUG_OK && debugAttack \? \{ \.\.\.NO_DEV, attack: true \} : NO_DEV/)
    expect(src).toMatch(/let debugAttack = \(\(\): boolean => \{ try \{ return import\.meta\.env\.DEV && localStorage/)
  })
  it('the toggle flips it, persists it and says on / off', () => {
    expect(src).toMatch(/act\.toggleAttack\) \{ debugAttack = !debugAttack;/)
    expect(src).toMatch(/Attack mode on[^']*'\s*:\s*'Attack mode off/)
  })
  it('every fight step and action passes the dev frame', () => {
    expect(src).toMatch(/stepFight\(f, wdt, poses, \{ dust: localDust\(\), dev: devNow\(\) \}\)/)
    expect(src).toMatch(/stepFight\(F\.f, 1 \/ 60, fightPoses\(F\), \{ dust: localDust\(\), dev: devNow\(\) \}\)/)
    expect(src).toMatch(/doFightAction\(F\.f, action, fightPoses\(F\), \{ dev \}\)/)
    expect(src).toMatch(/landNow\(F\.f, 'you:0', \{ dev \}\)/)
    expect(src.match(/stepFight\(/g)!.length).toBe(2)
  })
  it('lightning, the Fury lift and the rift swallow leave the hull alone with it on', () => {
    expect(src).toMatch(/!devNow\(\)\.attack\) playerHull = stormHull\(playerHull, TUNING\.fury\.strikeHit\)/)
    expect(src).toMatch(/!devNow\(\)\.attack\) playerHull = stormHull\(playerHull, TUNING\.fury\.hullHit\)/)
    expect(src).toMatch(/swallowHull\(playerHull, hasHull\(playerVessel\) && !devNow\(\)\.attack\)/)
    expect(src.match(/playerHull = stormHull\(/g)!.length).toBe(2)
  })
  it('the aim labels and descriptions read the dev frame (they say 100 % with attack on), and both debug panels list the toggle', () => {
    const aim = readFileSync('src/ui/aim.ts', 'utf8'), desc = readFileSync('src/sim/aimDescribe.ts', 'utf8'), b = readFileSync('src/input/bindings.ts', 'utf8')
    expect(aim).toContain('aimChance(f, ui.actor, s.ship, s.part, ui.ammo, ctx.poses, { dev: ctx.dev })')
    expect(desc.match(/aimChance\([^\n]*?ctx\.poses, \{ dev: ctx\.dev \}\)/g)!.length).toBe(3)
    expect(desc).not.toMatch(/ctx\.poses\)/)
    expect(b).toContain("{ slot: 'l2', label: 'Attack mode on / off")
    expect(b).toContain("label: 'K: attack mode on / off")
  })
})
