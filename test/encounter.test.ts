// Q376 slice 2 / Q497: the world side of a fight (src/sim/encounter.ts): the player's hull as a persistent stat (carried into a fight, kept, repaired for coins at a dock), where the player wakes after a loss, the fade, and the wiring of the fight in main.ts.
// What a finished fight does and its save are tested in test/fightSave.test.ts, the fight itself in test/fight.test.ts.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { newDuel, shipOf } from '../src/sim/fight.ts'
import { hullsAfter } from '../src/sim/fightSave.ts'
import { COIN, HULL } from '../src/content/money.ts'
import { repairText } from '../src/content/battle.ts'
import { clampHull, fadeAlpha, fadeLength, fadeSwitchAt, hullMax, needsRepair, timberAfterLoss, wakeSlot, wakeVillage, lossWakeVillage, LOSS_VESSEL, repairOffer } from '../src/sim/encounter.ts'
import { loadTimber, newDockProgress } from '../src/sim/dockProgress.ts'
import { TUNING } from '../src/sim/tuning.ts'

describe('the player\'s hull', () => {
  it('starts whole, is clamped into 1..max, and a missing or junk value is whole', () => {
    expect(hullMax()).toBe(TUNING.tiers.ship.hull)
    expect(clampHull(undefined)).toBe(hullMax()); expect(clampHull(NaN)).toBe(hullMax())
    expect(clampHull(5)).toBe(5); expect(clampHull(0)).toBe(1); expect(clampHull(-3)).toBe(1); expect(clampHull(999)).toBe(hullMax()); expect(clampHull(6.4)).toBe(6)
    expect(needsRepair(hullMax())).toBe(false); expect(needsRepair(hullMax() - 1)).toBe(true)
  })
  it('is carried into a fight: the fight starts with the hull the player has (never under 1, never over the tier\'s max)', () => {
    const hull = (h?: number) => shipOf(newDuel(1, 'pirateMedium', 'ship', h), 'you:0')!.stats
    expect(hull().hull).toBe(hullMax()); expect(hull(7).hull).toBe(7); expect(hull(7).hullMax).toBe(hullMax()); expect(hull(0).hull).toBe(1); expect(hull(99).hull).toBe(hullMax())
  })
  it('what is left after a fight is kept (patching counts, never under 1); after a loss the ship is whole again', () => {
    const f = newDuel(1, 'pirateMedium', 'ship', 8)
    expect(hullsAfter(f)).toEqual({ 'you:0': 8 })
    shipOf(f, 'you:0')!.stats.hull = 0
    expect(hullsAfter(f)).toEqual({ 'you:0': 1 }) // (an unfinished fight: never 0 outside it)
    f.over = { winner: 'enemy', how: 'sunk', fates: {} }
    expect(hullsAfter(f)).toEqual({ 'you:0': hullMax() })
  })
})

describe('the ends of a fight', () => {
  it('the timber after the ends: robbed cargo is loaded into the hold up to its cap; a loss empties it', () => {
    const p = newDockProgress()
    let n = 0
    while (n < TUNING.pirates.cargo && loadTimber(p, 2)) n++
    expect(p.timber).toBe(Math.min(n, 2))
    p.timber = timberAfterLoss()
    expect(p.timber).toBe(0)
  })
})

describe('where the player wakes', () => {
  it('the last FOUND village that has a dock, else the home village', () => {
    const docks = [1, 0, 2, 0, 1]
    expect(wakeVillage([0, 2, 4], (i) => docks[i]!)).toBe(4)
    expect(wakeVillage([0, 4, 3], (i) => docks[i]!)).toBe(4) // (3 has no dock; 4 was found before it)
    expect(wakeVillage([0, 1], (i) => docks[i]!)).toBe(0)
    expect(wakeVillage([1, 3], () => 0)).toBe(0)
    expect(wakeVillage([], () => 0)).toBe(0)
  })
})

describe('the wake dock', () => {
  it('is the first built slot no trade ship claims, else the first', () => {
    expect(wakeSlot([0, 1, 2], new Set())).toBe(0)
    expect(wakeSlot([0, 1, 2], new Set([0]))).toBe(1)
    expect(wakeSlot([0, 1], new Set([0, 1]))).toBe(0)
    expect(wakeSlot([], new Set())).toBe(0)
  })
})

describe('the fade of a loss', () => {
  it('goes to black, holds, comes back; the world changes while it is black', () => {
    const F = TUNING.pirates.fade
    expect(fadeAlpha(0)).toBe(0)
    expect(fadeAlpha(F.out)).toBe(1)
    expect(fadeAlpha(fadeSwitchAt())).toBe(1)
    expect(fadeAlpha(F.out + F.hold)).toBeCloseTo(1, 6)
    expect(fadeAlpha(fadeLength())).toBeCloseTo(0, 6)
    let prev = 0
    for (let t = 0; t <= F.out; t += 0.05) { const a = fadeAlpha(t); expect(a).toBeGreaterThanOrEqual(prev - 1e-9); prev = a }
    expect(fadeSwitchAt()).toBeGreaterThanOrEqual(F.out); expect(fadeSwitchAt()).toBeLessThanOrEqual(F.out + F.hold)
  })
})

describe('the wiring in main.ts (free sailing only: nothing is saved in Utopia or in a test scene)', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('every write of the pirates, the fight and the hull is behind `persistent`, which is false in Utopia and in scenes', () => {
    expect(src).toMatch(/persistent = !sc && world !== undefined && !UTOPIA/)
    for (const m of src.matchAll(/.*\bsavePirates\(.*/g)) if (!m[0].includes('import ')) expect(m[0]).toMatch(/persistent/)
    expect(src).toMatch(/function saveFightNow\(\): void \{\n  const F = fight\n  if \(!persistent \|\| !world/) // (saveFight( is called only there)
    expect([...src.matchAll(/\bsaveFight\(/g)].length).toBe(1) // (that one call)
    expect(src).toMatch(/pendingFight = !next && persistent && world \? loadFight/)
    expect(src).toMatch(/\(persistent \? loadPirates\(/)
    expect(src).toMatch(/saveRun\(world\.seed,[^\n]*playerHull, ride, sandTime\(\)\)/) // (Q597: then the ride; Q681: then the sand time)
  })
  it('Reset everything clears the pirates and the saved fight', () => {
    expect(src).toMatch(/clearPirates\(seed\), clearFight\(seed\), clearLossPending\(seed\), clearScatter\(seed\), clearPurse\(seed\), clearSkills\(seed\), clearStorms\(seed\), clearFinds\(seed\), clearStory\(seed\), clearAlmanac\(seed\), clearCargo\(seed\), clearCharacters\(seed\), clearRaces\(seed\), clearPhotoRequests\(seed\), clearTrophies\(seed\), clearRepairPile\(seed\), clearNamed\(seed\), clearBase\(seed\)\]\.every\(Boolean\)/) // (Q439 / Q440 storms and finds too)
  })
  it('a scene with a fight of its own keeps the Again screen (the world resolution is for free sailing only)', () => {
    expect(src).toMatch(/if \(SCENE\) \{ loadScene\(SCENE\); return \}/)
    expect(src).toMatch(/resolveBattle\(got === 'take' \? 'take' : got === 'letgo' \? 'letgo' : undefined\)/) // (Q585: the outcome's rows are held)
  })
  it('the loot and the pirates are saved together at once; a loss keeps its fight save until the wake, so a reload in the fade meets the loss again', () => {
    const resolve = src.slice(src.indexOf('function resolveBattle'), src.indexOf('function wakeUp'))
    expect(resolve).toMatch(/savePiratesNow\(\)/)
    expect(resolve.indexOf('saveDockProgressNow()')).toBeLessThan(resolve.indexOf('savePiratesNow()'))
    expect(resolve.indexOf('savePiratesNow()')).toBeLessThan(resolve.indexOf('if (st.wake)'))
    expect(resolve.indexOf('if (st.wake)')).toBeLessThan(resolve.indexOf('clearFight('))
    const wake = src.slice(src.indexOf('function wakeUp'), src.indexOf('function repairHull'))
    expect(wake.indexOf('clearFight(')).toBeGreaterThan(-1)
    expect(wake.indexOf('clearFight(')).toBeLessThan(wake.indexOf('saveRunNow()'))
    // Q518 / Q750: a line ship no longer seizes the sailboat: it opens a real fight (no seizedByLine, no new pending marker); an old save's marker is still replayed
    expect(src).not.toMatch(/seizedByLine/); expect(src).not.toMatch(/\bsaveLossPending\(/)
    expect(wake).toMatch(/clearLossPending\(/); expect(src).toMatch(/loadLossPending\(world\.seed\)[^\n]*pendingLoss = lossReplays\(/); expect(src.slice(src.indexOf('function endBattle'), src.indexOf('function canMeet'))).toMatch(/clearLossPending\(/); expect(src).toMatch(/if \(pendingLoss && .*startLoss\(\)/)
    expect(src).toMatch(/if \(r\.pirate === 'robbed'\) \{ notify\(earnCoins\('loot'/) // (Pavel 2026-11-20: the strongbox coins come aboard even with a full hold)
    expect(src).toMatch(/saveDockProgressNow\(\); savePiratesNow\(\); saveRunNow\(\); notify\(`\$\{battleText\('salvaged'/)
  })
})

describe('the wiring of the scatter and the scene in main.ts (Q395)', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('the scattered state is saved only with the rescue (behind persistent), loaded per seed and cleared by Reset everything', () => {
    expect([...src.matchAll(/\bsaveScatter\(/g)].length).toBe(1)
    expect(src).toMatch(/const saveRescueNow = \(\): void => \{ if \(persistent && world\) \{ saveRescue\([^\n]*saveScatter\(/)
    expect(src).toMatch(/scatter = persistent && world \? loadScatter\(/)
    expect(src).toMatch(/clearScatter\(seed\), clearPurse\(seed\), clearSkills\(seed\), clearStorms\(seed\), clearFinds\(seed\), clearStory\(seed\), clearAlmanac\(seed\), clearCargo\(seed\), clearCharacters\(seed\), clearRaces\(seed\), clearPhotoRequests\(seed\), clearTrophies\(seed\), clearRepairPile\(seed\), clearNamed\(seed\), clearBase\(seed\)\]\.every\(Boolean\)/) // (Q439 / Q440 storms and finds too)
  })
  it('a loss decides who is scattered when it starts and applies it at the wake (under the black); the Standoff takes the crew aboard', () => {
    const resolve = src.slice(src.indexOf('function startLoss'), src.indexOf('function applyLoss')), wake = src.slice(src.indexOf('function wakeUp'), src.indexOf('function stepOutScene'))
    expect(resolve).toMatch(/scatterPeople\(/)
    expect(wake).toMatch(/applyLoss\(sc\?\.loss/)
    expect(src).toMatch(/playerShip\(playerVessel, \{ hull: playerHull, crew: aboardCrew\(\)\.length, skills: fightSkills\(\) \}\)/)
  })
})

describe('an unarmed vessel has no cannon zone, no Aim hint and no Square (Q497, Pavel 2026-11-20: the sailboat drew gold zones)', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('the sailboat and the dinghy have no guns; the three ships do', async () => {
    const { vesselClass } = await import('../src/sim/vessel.ts')
    for (const v of ['dinghy', 'sailboat'] as const) expect(vesselClass(v).guns, v).toBe(false)
    for (const v of ['shipSmall', 'ship', 'shipLarge'] as const) expect(vesselClass(v).guns, v).toBe(true)
  })
  it('every way into the fight screens is gated by vesselCls().guns in main.ts: the aim target (canFight), the sand zones, both HUD draws, a new fight', () => {
    expect(src.slice(src.indexOf('function canFight'), src.indexOf('function canFight') + 200)).toMatch(/vesselCls\(\)\.guns/)
    expect(src.slice(src.indexOf('function drawCannonZonesNow'), src.indexOf('function drawCannonZonesNow') + 500)).toMatch(/!vesselCls\(\)\.guns/)
    expect(src).toMatch(/fightHudUp = .*fight\.on && !!vesselCls\(\)\.guns && !questsOpen/); expect(src).toMatch(/else if \(fightHudUp\) drawFightHud/); expect(src).toMatch(/\(aimNow \|\| aimBase\) && vesselCls\(\)\.guns && !touchWidgets\(\)/)
    expect(src.slice(src.indexOf('function makeFight'), src.indexOf('function makeFight') + 200)).toMatch(/!hasHull\(playerVessel\)/); expect(src.slice(src.indexOf('function openAim'), src.indexOf('function openAim') + 300)).toMatch(/if \(!vesselCls\(\)\.guns\) return/) // (Q750: the sailboat fights without a panel)
    expect(src).toMatch(/touch\.aimOn = \(!!aimNow \|\| aimBase\) && !glass\.on/) // (aimNow is only set while canFight(): no AIM button for a pirate either; Q678: photos are taken in the spyglass, the AIM button is only the pirate aim)
  })
})

describe('a lost fight acts like a restart for the player (Pavel 2026-11-20)', () => {
  it('wakes at the first village (0) when it has a dock, else the last found village with one; in a sailboat', () => {
    expect(lossWakeVillage([0, 2, 4], () => 1)).toBe(0)
    const docks = [0, 1, 1, 0, 1]
    expect(lossWakeVillage([0, 2, 4], (i) => docks[i]!)).toBe(4)
    expect(LOSS_VESSEL).toBe('sailboat')
  })
})

describe('the Repair row\'s offer (Pavel 2026-11-20: repairing costs coins)', () => {
  const per = TUNING.money.repairPoint
  const pack = TUNING.money.repairPack * per
  it('Q692: "+3 [hull] / 15 [coin]" when the purse pays the pack (the boundary: exactly enough)', () => {
    const o = repairOffer(9, 12, pack)
    expect(o.enabled).toBe(true)
    expect(o.note).toBe(`+3 ${HULL} / ${pack} ${COIN}`)
    expect(repairOffer(9, 12, pack + 99).note).toBe(o.note) // (more coins: the same price)
    expect(repairOffer(11, 12, pack).note).toBe(`+1 ${HULL} / ${pack} ${COIN}`) // (capped at the max)
  })
  it('Q692: one coin short of the pack: disabled, says the price (no part repair)', () => {
    const o = repairOffer(9, 12, pack - 1)
    expect(o.enabled).toBe(false); expect(o.note).toContain(`${pack}`)
  })
  it('Q782: free (the starting village): enabled with 0 coins, the whole gap in one go; nothing to mend = disabled', () => {
    expect(repairOffer(2, 12, 0, per, true)).toEqual({ enabled: true, note: repairText('free', { pts: 10 }) })
    expect(repairOffer(12, 12, 0, per, true).enabled).toBe(false)
  })
})

describe('the Supplies in a loss and a yield (Q662, main.ts wiring)', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('a sunk ship (wakeUp) and a yield lose the Supplies with the lumber, and it is saved at once', () => {
    const wake = src.slice(src.indexOf('function wakeUp'), src.indexOf('function stepOutScene')), yielded = src.slice(src.indexOf('if (st.yielded)'), src.indexOf('if (st.yielded)') + 700)
    expect(wake).toMatch(/dockProg\.timber = timberAfterLoss\(\)[\s\S]*cargo = emptyCargo\(\); saveCargoNow\(\)/)
    expect(yielded).toMatch(/dockProg\.timber = timberAfterLoss\(\); saveDockProgressNow\(\)\n\s*cargo = emptyCargo\(\); saveCargoNow\(\)/)
  })
  it('every hold count includes the goods: the one holdNow builder carries them, no other builds a HoldContents', () => {
    expect(src).toMatch(/const holdNow = \(\): HoldContents => \(\{ travellers: rescued\.length \+ \(builderStage\(charStates\) === 2 \? 1 : 0\) \+ \(operatorStage\(charStates\) === 2 \? 1 : 0\), timber: dockProg\.timber, goods: goodsCount\(cargo\) \}\)/)
    expect([...src.matchAll(/travellers: rescued\.length[^,]*, timber:/g)].length).toBe(1)
  })
  it('the cargo is loaded per seed (not in Utopia), saved behind persistent, and the Store rows exist only at a real dock', () => {
    expect(src).toMatch(/cargo = persistent && world && !UTOPIA \? loadCargo\(world\.seed\) : emptyCargo\(\)/)
    expect(src).toMatch(/const saveCargoNow = \(\): void => \{ if \(persistent && world && !UTOPIA\)/)
    expect(src).toMatch(/function tradeInfoNow[^\n]*\n  if \(dock\.slot < 0 \|\| sim\.dinghy\) return undefined/)
  })
  it('the quantity starts at the max at every arrival and every opening of the Store (Q669)', () => {
    expect(src).toMatch(/function openVisit[^\n]*\n  visitScreen = 'top'; pendingTalks = \[\]; resetVisitList\(\); buyQty = \{ n: 0, max: -1 \}/)
    expect(src).toMatch(/e\.row === 'store'\) \{ visitScreen = 'store'; buyQty = \{ n: 0, max: -1 \} \}/)
  })
  it('Buy saves the purse before the cargo, Sell the cargo before the purse', () => {
    const buy = src.slice(src.indexOf('function buySupplies'), src.indexOf('function sellSupplies')), sell = src.slice(src.indexOf('function sellSupplies'), src.indexOf('function hireHere'))
    expect(buy.indexOf('savePurseNow()')).toBeGreaterThan(-1); expect(buy.indexOf('savePurseNow()')).toBeLessThan(buy.indexOf('saveCargoNow()'))
    expect(sell.indexOf('saveCargoNow()')).toBeGreaterThan(-1); expect(sell.indexOf('saveCargoNow()')).toBeLessThan(sell.indexOf('savePurseNow()'))
  })
})

describe('Q750: the line ship fires on the sailboat (main.ts wiring)', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('the trigger opens a real fight for a hull with no guns; the line hunts only a vessel with a hull; the unarmed fight ends in the settlement with no panel', () => {
    expect(src).toMatch(/canMeet\(\) && !canFight\(\) && hasHull\(playerVessel\) && !piratesCalm\(\)\) \{ const t = fightTrigger\(pirates, sim\)\.find\(\(q\) => isLineBand\(q\.id\) \|\| isNamedBand\(q\.id\) \|\| isAfterBand\(q\.id\)\); if \(t\) \{[^\n]*makeFight\(t, battleSeedOf\(SEED, t\)\); beginFight\(\)/)
    expect(src).toMatch(/huntLine: otherPiratesMayHunt\(canMeet\(\) && hasHull\(playerVessel\)/)
    const over = src.slice(src.indexOf('function fightOver'), src.indexOf('function doAimAction'))
    expect(over).toMatch(/unarmed = !vesselCls\(\)\.guns/); expect(over).toMatch(/o\.how === 'escaped' && \(!SCENE \|\| unarmed\)/); expect(over).toMatch(/if \(unarmed\) \{ if \(shipOf\(F\.f, 'you:0'\)\?\.status === 'sunk' && battleView && !battleView\.sunkDone\('you:0'\)\) return; saveFightNow\(\); resolveBattle\(\); return \}/)
    expect(src.slice(src.indexOf('function resumeFight'), src.indexOf('function savePiratesNow'))).toMatch(/!hasHull\(playerVessel\)[^\n]*\n[\s\S]*meetsFireText/)
  })
  it('a loss to a ship of the line takes a full repair price: counted at the sinking, taken at the wake, never more than the purse', () => {
    expect(src).toMatch(/const lineLossCoins = \(\): number => Math\.min\(purse\.coins, fullRepairCost\(0, hullMax\(playerVessel\), repairPointNow\(\)\)\)/)
    expect(src).toMatch(/if \(st\.wake\) \{ startLoss\(isLineBand\(p\.id\) \? lineLossCoins\(\) : 0\); return \}/)
    const wake = src.slice(src.indexOf('function wakeUp'), src.indexOf('function repairHull'))
    expect(wake).toMatch(/if \(sc\?\.fine\) \{ purse = loseCoins\(purse, sc\.fine\)\.purse; savePurseNow\(\) \}/)
  })
})
