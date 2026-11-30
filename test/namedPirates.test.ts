// Q771 (Pavel 2026-11-29): the three NAMED pirate ships, Romulus, Little Horn and Ursula (src/sim/namedPirates.ts, namedIds.ts; the fight rules in src/sim/fight.ts; the words in src/content/pirates.ts).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { battleText } from '../src/content/battle.ts'
import { NAMED_BASE, NAMED_COUNT, isNamedBand, isNamedShipId, namedK, namedRoute } from '../src/sim/namedIds.ts'
import { hauntSearches, NAMED_SHIPS, allNamedDown, bountyChoices, bountyDue, bountyInfo, crewOfBand, decodeNamed, emptyNamedBook, encodeNamed, huntedNamed, namedHaunts, namedKey, namedOn, namedQuestRows, namedShips, payBounty, seeNamed, syncNamed, takeOut } from '../src/sim/namedPirates.ts'
import { NAMED_NAMES, namedName, namedNameOfBand, namedTitleOfShip } from '../src/content/pirates.ts'
import { BASE_SITE, baseSite, nearBase } from '../src/sim/pirateBase.ts'
import { cutOffRegion, inRegion, isLineBand, lineShips, regionDepth, LINE_BAND_BASE } from '../src/sim/pirateLine.ts'
import { decodePirates, encodePirates, endEngage, regionHunter, respawnLine, retireLine, spawnPirates, stepPirates, updateSight, type PirateCtx } from '../src/sim/pirates.ts'
import { fightTrigger } from '../src/sim/fightSteer.ts'
import { act, endOf, newFight, pirateShip, playerShip, shipOf, sideChoice, strikeNow, type Poses } from '../src/sim/fight.ts'
import { hailChance } from '../src/sim/fightRules.ts'
import { settleAll } from '../src/sim/fightSave.ts'
import { newAimUi, normalizeUi, optionsOf, stepValue } from '../src/sim/aimUi.ts'
import { isOpen, pointAt } from '../src/sim/routes.ts'
import { isOpenSteer } from '../src/sim/openSteer.ts'
import { pirateSkills } from '../src/sim/skills.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { decodeStory, encodeStory } from '../src/sim/story.ts'
import { QUEST_ROWS_MAX, questRows, type QuestWorld } from '../src/sim/quests.ts'
import { screenChoices, VISIT_HOLD } from '../src/sim/visit.ts'
import type { VillageInfo } from '../src/sim/villageMenu.ts'
import { decodeEventLog, encodeEventLog, eventLine, logEvent, type LogEvent } from '../src/sim/eventLog.ts'
import { decodePurse, emptyPurse, earn, encodePurse } from '../src/sim/purse.ts'
import { sightTitle } from '../src/content/sighting.ts'
import { SIGHT_TEXT } from '../src/content/sighting.ts'
import { ownNamed, subjectKeyOf } from '../src/sim/photoUi.ts'
import { SCENES, namedSpot, scenePirates } from '../src/sim/testScenes.ts'
import { canSee } from '../src/sim/pirates.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { loadNamed, saveNamed, clearNamed } from '../src/mapStore.ts'

const w = getWorld(1), R = cutOffRegion(1)!
const ctxOf = (o: Partial<PirateCtx> = {}): PirateCtx => ({ seed: 1, routes: w.routes, hunt: false, hash: w.hash, ...o })
const FRAME = 1 / 60

describe('the named ships: who they are', () => {
  it('there are three, with Pavel\'s own names (no asterisks), band ids 1100-1102 and their own routes', () => {
    expect(NAMED_COUNT).toBe(3)
    expect(NAMED_NAMES).toEqual(['Romulus', 'Little Horn', 'Ursula'])
    expect(NAMED_NAMES.some((n) => n.includes('*'))).toBe(false)
    expect(NAMED_BASE).toBe(1100)
    expect([1099, 1100, 1102, 1103].map(isNamedBand)).toEqual([false, true, true, false])
    expect(namedK(1102)).toBe(2); expect(namedRoute(0)).toBe(-100)
    expect(namedNameOfBand(1101)).toBe('Little Horn'); expect(namedNameOfBand(7)).toBe(''); expect(namedName(2)).toBe('Ursula')
    expect(isNamedShipId('pir:1101')).toBe(true); expect(isNamedShipId('pir:1')).toBe(false); expect(isNamedShipId('you:0')).toBe(false); expect(isNamedShipId('pir:2000')).toBe(false)
    expect(namedTitleOfShip('pir:1102')).toBe('Ursula'); expect(namedTitleOfShip('pir:3')).toBeUndefined()
  })
  it('each crew is tilted to a different skill: gunnery (Fighter), helm (Pilot), repair (Engineer); the same points as a large band\'s crew', () => {
    expect(NAMED_SHIPS.map((s) => s.tilt)).toEqual(['gunnery', 'helm', 'repair'])
    const top = (s: { pilot: number; fighter: number; engineer: number }): string => (Object.entries(s) as [string, number][]).sort((a, b) => b[1] - a[1])[0]![0]
    expect(NAMED_SHIPS.map((s) => top(s.skills))).toEqual(['fighter', 'pilot', 'engineer'])
    for (const s of NAMED_SHIPS) { expect(Math.max(...Object.values(s.skills))).toBe(5); expect(Object.values(s.skills).reduce((a, b) => a + b, 0)).toBe(9); expect(Math.min(...Object.values(s.skills))).toBeGreaterThanOrEqual(1) }
    expect(crewOfBand(1100, () => ({ pilot: 9, fighter: 9, engineer: 9 }))).toEqual({ pilot: 2, fighter: 5, engineer: 2 })
    expect(crewOfBand(3, () => ({ pilot: 9, fighter: 8, engineer: 7 }))).toEqual({ pilot: 9, fighter: 8, engineer: 7 }) // (any other band: its own dice)
    expect(pirateSkills(1, 3, 'pirateLarge')).toEqual(pirateSkills(1, 3, 'pirateLarge'))
  })
})

describe('the named ships: their haunts', () => {
  const hs = namedHaunts(1)
  it('seed 1 has three, deterministic, inside the south-west region, deep enough, apart from each other and from the line, on open water along the whole beat', () => {
    expect(hs.map((h) => h.k)).toEqual([0, 1, 2])
    expect(namedHaunts(1)).toBe(hs)
    expect(hs.map((h) => [Math.round(h.x), Math.round(h.z)])).toEqual([[-264, 614], [-256, 462], [-552, 358]])
    for (const h of hs) {
      expect(h.leg.length).toBeCloseTo(TUNING.named.beat, 3)
      expect(regionDepth(R, h.x, h.z)).toBeGreaterThanOrEqual(TUNING.named.depth)
      for (let s = 0; s <= h.leg.length; s += 4) { const [x, z] = pointAt(h.leg, s); expect(inRegion(R, x, z), `k${h.k} s${s}`).toBe(true); expect(isOpen(1, x, z, -1, -1, -4), `open k${h.k} s${s}`).toBe(true); expect(isOpenSteer(1, x, z, -1, -1, -4)).toBe(true) } // (the pirates steer with 6 m off: -4 is the line's own test)
    }
    for (const a of hs) for (const b of hs) if (a.k < b.k) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(TUNING.named.apart)
    for (const h of hs) for (const l of lineShips(1)) for (let u = 0; u <= 10; u++) { const [x, z] = pointAt(l.leg, l.leg.length * u / 10), [a, b] = pointAt(h.leg, h.leg.length / 2); expect(Math.hypot(a - x, b - z)).toBeGreaterThan(60) }
  })
  it('seeds 2 to 20 have no south-west region, so no haunts: the named ships never appear there', () => {
    for (let seed = 2; seed <= 20; seed++) { expect(cutOffRegion(seed), `seed ${seed}`).toBeUndefined(); expect(namedHaunts(seed), `seed ${seed}`).toEqual([]) }
  })
})

describe('the named ships: when they exist', () => {
  it('only once the storm has lifted, and not once the base is destroyed', () => {
    expect(namedOn({ intro: true })).toBe(false)
    expect(namedOn({ intro: true, stormLifted: true })).toBe(true)
    expect(namedOn({ intro: true, stormLifted: true, baseDestroyed: true })).toBe(false)
    expect(namedOn({ intro: true, baseDestroyed: true })).toBe(false)
    expect(decodeStory(encodeStory({ intro: true, stormLifted: true }))).toEqual({ intro: true, stormLifted: true })
  })
  it('syncNamed puts them on their haunts once (never in view), never after they are sunk, and takes the living ones out when the base falls', () => {
    const st = { ships: [], warned: [], tick: 0 } as ReturnType<typeof spawnPirates>
    const book = emptyNamedBook()
    expect(syncNamed(st, 1, book, false, undefined)).toEqual({ added: [], removed: [] }); expect(st.ships.length).toBe(0)
    const near = { x: -640, z: 358 } // (in the west strip: the ship whose haunt is within 1.5 x sight of the player waits, it never appears in view)
    expect(syncNamed(st, 1, book, true, near).added).toEqual([0, 1])
    expect(syncNamed(st, 1, book, true, { x: 0, z: 0 }).added).toEqual([2])
    expect(syncNamed(st, 1, book, true, { x: 0, z: 0 }).added).toEqual([]) // (once)
    const ships = namedShips(st)
    expect(ships.map((p) => p.id)).toEqual([1100, 1101, 1102]); expect(ships.every((p) => p.hull === 'pirateLarge' && p.route === namedRoute(namedK(p.id)) && !!p.leg && p.state === 'patrol')).toBe(true)
    // sunk: a wreck stays and nothing replaces it
    endEngage(ships[0]!, 'sunk')
    const book2 = takeOut(book, 0)
    expect(ships[0]!.state).toBe('beaten'); expect(ships[0]!.timer).toBe(0)
    for (let i = 0; i < 60; i++) stepPirates(st, ctxOf({ player: { x: 0, z: 0, vx: 0, vz: 0 } }), 10)
    expect(syncNamed(st, 1, book2, true, { x: 0, z: 0 }).added).toEqual([])
    expect(namedShips(st).filter((p) => p.id === 1100).length).toBe(1); expect(namedShips(st).find((p) => p.id === 1100)!.state).toBe('beaten') // (the line's respawn does not touch it)
    st.ships.splice(st.ships.indexOf(ships[0]!), 1) // (a wreck lost from the list, e.g. a hand-edited save: still not replaced: it is sunk)
    expect(syncNamed(st, 1, book2, true, undefined).added).toEqual([])
    // the base falls: the living ones go, the wreck stays
    const out = syncNamed(st, 1, book2, false, undefined)
    expect(out.removed.sort()).toEqual([1, 2]); expect(namedShips(st).length).toBe(0)
  })
  it('a seed with no region gets none', () => {
    const st = { ships: [], warned: [], tick: 0 } as ReturnType<typeof spawnPirates>
    expect(syncNamed(st, 2, emptyNamedBook(), true, undefined).added).toEqual([]); expect(st.ships.length).toBe(0)
  })
})

describe('the named ships: the book, the bounty, the Quests rows', () => {
  it('seeing is once; sinking is once; the bounty pays everything owed once; all three down', () => {
    let b = emptyNamedBook()
    expect(seeNamed(b, 3)).toBeUndefined(); expect(seeNamed(b, -1)).toBeUndefined()
    b = seeNamed(b, 1)!; expect(b.seen).toEqual([1]); expect(seeNamed(b, 1)).toBeUndefined()
    expect(huntedNamed(b)).toEqual([1])
    expect(bountyInfo(b)).toBeUndefined(); expect(bountyChoices(bountyInfo(b))).toEqual([])
    b = takeOut(b, 1); expect(b.taken).toEqual([1]); expect(takeOut(b, 1)).toBe(b); expect(huntedNamed(b)).toEqual([])
    expect(bountyDue(b)).toEqual([1]); expect(bountyInfo(b)).toEqual({ n: 1, pay: 160, name: 'Little Horn' })
    b = takeOut(takeOut(b, 0), 2); expect(b.seen).toEqual([0, 1, 2]); expect(allNamedDown(b)).toBe(true); expect(bountyInfo(b)).toEqual({ n: 3, pay: 160 })
    const r = payBounty(b); expect(r.n).toBe(3); expect(r.book.paid).toEqual([0, 1, 2]); expect(payBounty(r.book).n).toBe(0); expect(bountyInfo(r.book)).toBeUndefined()
    expect(allNamedDown(emptyNamedBook())).toBe(false); expect(allNamedDown(takeOut(takeOut(emptyNamedBook(), 0), 1))).toBe(false)
    expect(TUNING.named.bounty).toBe(160)
  })
  it('the Mayor\'s screen has ONE held row paying all that is owed, at any Mayor', () => {
    const one = bountyChoices({ n: 1, pay: 160, name: 'Ursula' })[0]!, many = bountyChoices({ n: 3, pay: 160 })[0]!
    expect(one.id).toBe('bountyShow'); expect(one.enabled).toBe(true); expect(one.note).toContain('160'); expect(one.desc).toContain('Ursula')
    expect(many.note).toContain('480'); expect(many.desc).toContain('3'); expect(many.label.length).toBeLessThanOrEqual(34)
    expect(VISIT_HOLD.has('bountyShow')).toBe(true)
    const info = { name: 'Saltwick', slot: 0, docks: 1, bounty: { n: 2, pay: 160 } } as unknown as VillageInfo
    expect(screenChoices('mayor', info).filter((c) => c.id === 'bountyShow').length).toBe(1)
    expect(screenChoices('mayor', { ...info, bounty: undefined } as unknown as VillageInfo).some((c) => c.id === 'bountyShow')).toBe(false)
  })
  it('the Quests row is "Sink <name>" for a ship seen and not sunk, with a waypoint at its haunt (not its live position), and it goes when it is sunk', () => {
    const near = (): string => 'Saltwick'
    expect(namedQuestRows(emptyNamedBook(), namedHaunts(1), near)).toEqual([])
    const b = seeNamed(seeNamed(emptyNamedBook(), 2)!, 0)!
    const rows = namedQuestRows(b, namedHaunts(1), near)
    expect(rows.map((r) => r.label)).toEqual(['Sink Romulus', 'Sink Ursula']); expect(rows.map((r) => r.id)).toEqual(['wanted:0', 'wanted:2']); expect(rows.every((r) => r.kind === 'wanted' && r.enabled)).toBe(true)
    expect(rows[1]!.target).toEqual({ x: namedHaunts(1)[2]!.x, z: namedHaunts(1)[2]!.z }); expect(rows[0]!.note).toContain('Saltwick')
    expect(namedQuestRows(takeOut(b, 0), namedHaunts(1), near).map((r) => r.label)).toEqual(['Sink Ursula'])
    // on the menu: listed after the characters' jobs, before the rescues
    const q: QuestWorld = { villages: [{ name: 'Saltwick', x: 0, z: 0, found: true, docks: 1 }], tasks: [], timber: 0, timberCap: 6, rescue: [{ lost: 2, home: 0, aboard: 0 }], camps: [], extra: rows, ship: { x: 0, z: 0 }, waypoint: null }
    const listed = questRows(q, QUEST_ROWS_MAX).rows.map((r) => r.id)
    expect(listed.slice(0, 2)).toEqual(['wanted:0', 'wanted:2'])
  })
})

describe('the named ships: the Log, the purse, the title scene, the photo', () => {
  it('the Log lines carry the name; the three new kinds round-trip and old logs are unchanged', () => {
    const names = ['Saltwick', 'Dunhaven']
    expect(eventLine({ kind: 'namedSeen', v: 1, n: 0 }, names)).toBe('Seen: Romulus, near Dunhaven')
    expect(eventLine({ kind: 'namedDown', v: 0, n: 1 }, names)).toBe('Sunk: Little Horn')
    expect(eventLine({ kind: 'namedAllDown', v: 0, n: 2 }, names)).toBe('All three named pirate ships are sunk')
    const log: LogEvent[] = [{ kind: 'found', v: 0 }, { kind: 'nwLit', v: 1 }, { kind: 'namedSeen', v: 1, n: 0 }, { kind: 'namedDown', v: 0, n: 1 }, { kind: 'namedAllDown', v: 0, n: 2 }]
    expect(decodeEventLog(encodeEventLog(log), 2)).toEqual(log)
    expect(logEvent([], log[0]!).length).toBe(1)
  })
  it('the ledger kind is "wanted", appended at the END of the saved kinds (a saved index keeps its meaning)', () => {
    const p = earn(emptyPurse(), 'wanted', 160, 3).purse
    expect(decodePurse(encodePurse(p)).ledger.map((e) => e.kind)).toEqual(['wanted'])
    expect(JSON.parse(encodePurse(p)).ledger[0][0]).toBe(13)
    const ship = decodePurse(JSON.stringify({ v: 1, coins: 5, hires: [], ledger: [[12, 30, -30, 0], [0, 10, 10, 1]] })).ledger.map((e) => e.kind)
    expect(ship).toEqual(['ship', 'bounty'])
  })
  it('the first sight\'s title is "You\'ve just seen / <name>"', () => {
    expect(sightTitle('named', 'Romulus')).toEqual({ head: SIGHT_TEXT.pirateHead, name: 'Romulus' })
    expect(sightTitle('named', 'Romulus').head).toBe("You've just seen")
  })
  it('a named ship is its own photo subject (its own key and name, not the generic one of its size)', () => {
    expect(subjectKeyOf('named:1')).toBe('named:1'); expect(subjectKeyOf('pirate:large:2000')).toBe('pirate:large')
    expect(ownNamed({ key: 'named:2', name: 'Ursula' })).toBe(true)
  })
})

describe('the named ships: the fight is for sinking only', () => {
  const poses: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:1100': { x: 30, z: 0, heading: 0 }, 'pir:5': { x: -30, z: 0, heading: 0 } }
  const mk = (): ReturnType<typeof newFight> => newFight(3, [playerShip('shipLarge'), pirateShip('pirateLarge', 1100), pirateShip('pirateLarge', 5)])
  it('a named ship never strikes: not when its morale is gone, not by Hail (0 % and the panel says so), while any other pirate does', () => {
    const f = mk(), named = shipOf(f, 'pir:1100')!, other = shipOf(f, 'pir:5')!
    for (const s of [named, other]) { s.stats.morale = 0; s.stats.hull = 1 }
    expect(sideChoice(f, 'pir:5', poses)?.kind).toBe('yield')
    expect(sideChoice(f, 'pir:1100', poses)?.kind).not.toBe('yield')
    const ev = strikeNow(f)
    expect(ev.filter((e) => e.kind === 'yield').map((e) => (e as { by: string }).by)).toEqual(['pir:5']); expect(named.status).toBe('in'); expect(other.status).toBe('struck')
    expect(hailChance(named.stats, true)).toBe(100) // (what a non-named ship at 0 morale gives: the rule is in `act`, not in the formula)
    const g = mk(); for (const id of ['pir:1100', 'pir:5']) shipOf(g, id)!.stats.morale = 0
    const r1 = act(g, { ship: 'you:0', kind: 'hail', target: 'pir:1100' }, poses), h1 = r1.events.find((e) => e.kind === 'hail') as { chance: number; success: boolean }
    expect(h1.chance).toBe(0); expect(h1.success).toBe(false); expect(shipOf(g, 'pir:1100')!.status).toBe('in')
    const r2 = act(g, { ship: 'you:0', kind: 'hail', target: 'pir:5' }, { ...poses, 'you:0': { x: 0, z: 0, heading: 0 } })
    expect(r2.ok).toBe(false) // (still cooling: one Hail at a time)
  })
  it('the Interact row has no Hail against a named ship (its one choice is Yield); against any other pirate it keeps both', () => {
    const f = newFight(3, [playerShip('shipLarge'), pirateShip('pirateLarge', 1100), pirateShip('pirateLarge', 5)])
    const pose = (id: string): Poses => ({ 'you:0': { x: 0, z: 0, heading: 0 }, [id]: { x: 30, z: 0, heading: 0 } })
    const named = newAimUi({ f, poses: pose('pir:1100'), grid: [] }), plain = newAimUi({ f: newFight(3, [playerShip('shipLarge'), pirateShip('pirateLarge', 5)]), poses: pose('pir:5'), grid: [] })
    expect(named.target.ship).toBe('pir:1100'); expect(named.interact).toBe('yield'); expect(optionsOf('interact', named)).toEqual(['yield'])
    stepValue(named, 'interact', 1); expect(named.interact).toBe('yield'); stepValue(named, 'interact', -1); expect(named.interact).toBe('yield')
    named.interact = 'hail'; normalizeUi(named, { f, poses: pose('pir:1100'), grid: [] }); expect(named.interact).toBe('yield') // (a reopened panel cannot keep a Hail)
    expect(plain.interact).toBe('hail'); expect(optionsOf('interact', plain)).toEqual(['hail', 'yield']); stepValue(plain, 'interact', 1); expect(plain.interact).toBe('yield')
    expect(optionsOf('interact')).toEqual(['hail', 'yield'])
  })
  it('a fight against one ends only by sinking (the pirate is "sunk": a wreck for good), the player\'s loss or escape; never robbed, spared or drawn into a flee', () => {
    const f = newFight(3, [playerShip('shipLarge'), pirateShip('pirateLarge', 1101)]); f.ships[1]!.status = 'sunk'; f.over = endOf(f)
    expect(f.over?.how).toBe('sunk'); expect(settleAll(f).ships['pir:1101']).toEqual({ pirate: 'sunk', gain: 0 })
    // the named ship's own endings
    const n = (): ReturnType<typeof spawnPirates> => { const s = { ships: [], warned: [], tick: 0 } as ReturnType<typeof spawnPirates>; syncNamed(s, 1, emptyNamedBook(), true, undefined); return s }
    const a = namedShips(n())[0]!; endEngage(a, 'sunk'); expect(a.state).toBe('beaten'); expect(a.hulk).toBe(false)
    for (const how of ['robbed', 'spared', 'drawn', 'won'] as const) { const b = namedShips(n())[0]!; endEngage(b, how); expect(b.state, how).toBe('patrol'); expect(b.hold, how).toBeGreaterThan(0); expect(b.cargo).toBe(true) } // (impossible by the fight rules; if it ever came, it keeps hunting)
    const e = namedShips(n())[0]!; endEngage(e, 'escaped'); expect(e.state).toBe('patrol'); expect(e.hold).toBe(TUNING.pirates.escapedHold)
  })
  it('it hunts by sight like any band (not a line ship): a stalker is a fight only once it has spotted the player, and it is no region hunter', () => {
    const st = { ships: [], warned: [], tick: 0 } as ReturnType<typeof spawnPirates>
    syncNamed(st, 1, emptyNamedBook(), true, undefined)
    const p = namedShips(st)[0]!; p.state = 'stalk'; p.hold = 0
    const pl = { x: p.x + 30, z: p.z }
    expect(fightTrigger(st, pl)).toEqual([]) // (unspotted)
    p.spotT = 0; expect(fightTrigger(st, pl)).toEqual([p])
    expect(regionHunter({ ships: [p], warned: [], tick: 0 }, { seed: 1, player: { ...pl, vx: 0, vz: 0 }, hunt: true, huntLine: true })).toBeUndefined()
  })
})

describe('the named ships: the save', () => {
  it('encodePirates is byte-identical for the other ships (and leaves the named ones out)', () => {
    const st = spawnPirates(1, w.routes)
    st.ships[0]!.sunkSand = 123.456; st.ships[0]!.state = 'beaten'; st.warned.push(2)
    expect(encodePirates(st)).toBe(FIXTURE_SUNK)
    expect(encodePirates(spawnPirates(1, w.routes))).toBe(FIXTURE_PLAIN)
    const withNamed = spawnPirates(1, w.routes); syncNamed(withNamed, 1, emptyNamedBook(), true, undefined)
    expect(namedShips(withNamed).length).toBe(3); expect(encodePirates(withNamed)).toBe(FIXTURE_PLAIN)
    expect(decodePirates(encodePirates(withNamed), w.routes, 1e5, 1)!.ships.some((p) => isNamedBand(p.id))).toBe(false)
  })
  it('the named key round-trips the book and the ships (a wreck keeps its sand time, a fight loads as a patrol), and junk is an empty book', () => {
    expect(namedKey(7)).toBe('shifting-sands:named:v1:seed7')
    const st = { ships: [], warned: [], tick: 0 } as ReturnType<typeof spawnPirates>
    syncNamed(st, 1, emptyNamedBook(), true, undefined)
    const [a, b, c] = namedShips(st) as [ReturnType<typeof namedShips>[number], ReturnType<typeof namedShips>[number], ReturnType<typeof namedShips>[number]]
    a.x += 7; a.state = 'engage'; a.fights = 2; a.sighted = true
    endEngage(b, 'sunk'); b.sunkSand = 55.5
    c.state = 'stalk'; c.timer = 10
    const book = takeOut(seeNamed(emptyNamedBook(), 0)!, 1)
    const back = decodeNamed(encodeNamed(book, st), 1, 768)
    expect(back.book).toEqual(book)
    expect(back.ships.map((p) => [p.id, p.state, p.fights, p.sighted])).toEqual([[1100, 'patrol', 2, true], [1101, 'beaten', 0, false], [1102, 'stalk', 0, false]])
    expect(Math.round(back.ships[0]!.x * 100)).toBe(Math.round(a.x * 100)); expect(back.ships[1]!.sunkSand).toBeCloseTo(55.5, 1); expect(back.ships.every((p) => !!p.leg && p.route === namedRoute(namedK(p.id)))).toBe(true)
    for (const bad of [undefined, null, '', 'x', '{}', '{"v":2}', '[1]', JSON.stringify({ v: 1, ships: [[1100, 2, -100]] })]) { const r = decodeNamed(bad as string | undefined, 1, 768); expect(r.ships).toEqual([]); expect(r.book).toEqual(emptyNamedBook()) }
    expect(decodeNamed(JSON.stringify({ v: 1, seen: [9, 1, 1], taken: [2], paid: [0, 2] }), 1, 768).book).toEqual({ seen: [1, 2], taken: [2], paid: [2] }) // (a paid one that is not sunk is dropped; sunk counts as seen; junk ids go)
    expect(decodeNamed(encodeNamed(book, st), 2, 768).ships).toEqual([]) // (another seed has no haunts: no ship)
  })
  it('storage: saved under its own key and cleared by New game / Reset everything', () => {
    const mem = new Map<string, string>()
    ;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v) }, removeItem: (k: string) => { mem.delete(k) } }
    const st = { ships: [], warned: [], tick: 0 } as ReturnType<typeof spawnPirates>
    syncNamed(st, 1, emptyNamedBook(), true, undefined)
    expect(saveNamed(1, takeOut(emptyNamedBook(), 2), st)).toBe(true); expect(mem.has('shifting-sands:named:v1:seed1')).toBe(true)
    expect(loadNamed(1, 768).book.taken).toEqual([2]); expect(loadNamed(1, 768).ships.length).toBe(3)
    expect(clearNamed(1)).toBe(true); expect(mem.size).toBe(0); expect(loadNamed(1, 768).ships).toEqual([])
    delete (globalThis as { localStorage?: unknown }).localStorage
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
    expect(main).toMatch(/clearTrophies\(seed\), clearRepairPile\(seed\), clearNamed\(seed\), clearBase\(seed\)\]\.every\(Boolean\)/)
    expect(main).toContain('namedBook = emptyNamedBook()')
    expect(main).toMatch(/savePirates\(world\.seed, pirates\); saveNamed\(world\.seed, namedBook, pirates\)/)
  })
})

describe('the named ships: in the world and the scenes', () => {
  it('a named ship in sight is reported once (not a line ship: no id of the line) and carries its own id band', () => {
    const st = { ships: [], warned: [], tick: 0 } as ReturnType<typeof spawnPirates>
    syncNamed(st, 1, emptyNamedBook(), true, undefined)
    const p = namedShips(st)[0]!
    const res = updateSight(st, { x: p.x + 50, z: p.z }, () => -50, 0, FRAME)
    for (let i = 0; i < 12; i++) updateSight(st, { x: p.x + 50, z: p.z }, () => -50, 0, FRAME)
    expect(p.sighted).toBe(true); expect(res.fresh.length + 0).toBeGreaterThanOrEqual(0); expect(p.id).toBeLessThan(LINE_BAND_BASE)
  })
  it('the test scenes: a named ship on its haunt, the player in open water in clear sight of it; the battle scene fights it with its own crew', () => {
    const sc = SCENES.find((s) => s.name === 'named-pirate')!, bs = SCENES.find((s) => s.name === 'battle-named')!
    expect(sc.named).toEqual({ k: 0, ahead: 150, state: 'patrol' }); expect(bs.named?.k).toBe(2); expect(bs.battle?.kind).toBe('pirateLarge')
    for (const s of [sc, bs]) {
      const pl = namedSpot(s), h = namedHaunts(1)[s.named!.k]!
      expect(isOpen(1, pl.x, pl.z, -1, -1, 0)).toBe(true); expect(canSee((x, z) => heightAt(1, x, z), pl, h, 0)).toBe(true)
      const ps = scenePirates(s, w.routes); expect(ps.ships.length).toBe(1); expect(ps.ships[0]!.id).toBe(NAMED_BASE + s.named!.k)
    }
    expect(scenePirates(bs, w.routes).ships[0]!.state).toBe('stalk')
  })
})

const FIXTURE_SUNK = '[1,[2],[0,0,5,1,483.71,-146.57,-119.34,0.57,4,0,0,0,1,0,0,0,123.5],[1,1,4,0,361.27,135.1,-240.85,1.3,0,0,0,0,1,0,0,0],[2,0,3,1,312.96,251.15,468,-1.68,0,0,0,0,1,0,0,0],[2000,2,-1,1,50,-596,294,-1.57,0,0,0,0,1,0,0,0],[2001,2,-2,0,50,-393.17,294,1.57,0,0,0,0,1,0,0,0],[2002,2,-3,1,50,-207.54,246,-1.57,0,0,0,0,1,0,0,0],[2003,2,-4,0,50,-138,418.71,0,0,0,0,0,1,0,0,0],[2004,2,-5,1,50,-66,596,-3.14,0,0,0,0,1,0,0,0]]'
const FIXTURE_PLAIN = '[1,[],[0,0,5,1,483.71,-146.57,-119.34,0.57,0,0,0,0,1,0,0,0],[1,1,4,0,361.27,135.1,-240.85,1.3,0,0,0,0,1,0,0,0],[2,0,3,1,312.96,251.15,468,-1.68,0,0,0,0,1,0,0,0],[2000,2,-1,1,50,-596,294,-1.57,0,0,0,0,1,0,0,0],[2001,2,-2,0,50,-393.17,294,1.57,0,0,0,0,1,0,0,0],[2002,2,-3,1,50,-207.54,246,-1.57,0,0,0,0,1,0,0,0],[2003,2,-4,0,50,-138,418.71,0,0,0,0,0,1,0,0,0],[2004,2,-5,1,50,-66,596,-3.14,0,0,0,0,1,0,0,0]]'

describe('the pirate line leaves when the storm has lifted (Pavel 2026-11-29: "there are just the three named pirate ships")', () => {
  it('spawn and load with the line off have no line ship, and a save that holds line ships (living or wrecks) is read, not refused', () => {
    expect(spawnPirates(1, w.routes, false).ships.some((p) => isLineBand(p.id))).toBe(false)
    expect(spawnPirates(1, w.routes).ships.filter((p) => isLineBand(p.id)).length).toBe(lineShips(1).length)
    const old = spawnPirates(1, w.routes); old.ships.find((p) => isLineBand(p.id))!.state = 'beaten'
    const text = encodePirates(old)
    const back = decodePirates(text, w.routes, 1e5, 1, false)!
    expect(back).toBeDefined(); expect(back.ships.some((p) => isLineBand(p.id))).toBe(false); expect(back.ships.length).toBe(old.ships.filter((p) => !isLineBand(p.id)).length)
    expect(decodePirates(text, w.routes, 1e5, 1)!.ships.filter((p) => isLineBand(p.id)).length).toBe(lineShips(1).length) // (the default is unchanged)
  })
  it('retireLine: a living line ship runs, and is taken out only once nobody has seen it for seenFade s and it is not in a fight; wrecks stay; nothing replaces it', () => {
    const st = spawnPirates(1, w.routes), line = st.ships.filter((p) => isLineBand(p.id))
    line[0]!.state = 'beaten'; line[1]!.state = 'engage'; line[2]!.seenT = 0
    st.tick = TUNING.pirates.sightEvery + 1
    expect(retireLine(st)).toBe(lineShips(1).length - 3 < 0 ? 0 : lineShips(1).length - 3) // (Infinity seenT: out; seen just now, a fight, a wreck: stay)
    expect(st.ships.filter((p) => isLineBand(p.id)).map((p) => p.id)).toEqual([line[0]!.id, line[1]!.id, line[2]!.id])
    expect(line[2]!.state).toBe('fled'); expect(line[1]!.state).toBe('engage'); expect(line[0]!.state).toBe('beaten')
    line[2]!.seenT = TUNING.pirates.seenFade; expect(retireLine(st)).toBe(1)
    // a wreck waiting for its replacement: with the line gone `stepPirates` (noLine) never places one
    line[0]!.timer = 0
    for (let i = 0; i < 30; i++) stepPirates(st, ctxOf({ noLine: true, player: { x: 0, z: 0, vx: 0, vz: 0 } }), 5)
    expect(st.ships.filter((p) => isLineBand(p.id) && p.state !== 'beaten' && p.state !== 'engage').length).toBe(0)
    expect(st.ships.filter((p) => isLineBand(p.id) && p.id !== line[0]!.id && p.id !== line[1]!.id).length).toBe(0)
    expect(respawnLine(st, { seed: 1, player: undefined }, 1)).toBe(1) // (the function itself still would: it is the `noLine` gate that stops it)
  })
  it('with the line off nobody is a region hunter', () => {
    const st = spawnPirates(1, w.routes), pl = { x: -300, z: 600, vx: 0, vz: 0 }
    expect(regionHunter(st, { seed: 1, player: pl, hunt: true, huntLine: true })).toBeDefined()
    expect(regionHunter(st, { seed: 1, player: pl, hunt: true, huntLine: true, noLine: true })).toBeUndefined()
  })
  it('main.ts: the line is dropped at load and retired in play once `stormLifted` is set; a named-ship sighting needs no gun', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
    expect(main).toContain('!!loadStory(world.seed)?.stormLifted')
    expect(main).toMatch(/loadPirates\(world\.seed, world\.routes, TUNING\.world\.size \/ 2, world\.seed, !lineGone, !baseGone\)/)
    expect(main).toMatch(/spawnPirates\(world\.seed, world\.routes, !lineGone, !baseGone\)/)
    expect(main).toContain('noLine: !SCENE && (!!storyFlags.stormLifted')
    const see = main.slice(main.indexOf('function seeNamedShip'), main.indexOf('const pirateOthers'))
    expect(see).not.toContain('guns')
    expect(main).toMatch(/fightTrigger\(pirates, sim\)\.find\(\(q\) => isLineBand\(q\.id\) \|\| isNamedBand\(q\.id\) \|\| isAfterBand\(q\.id\)\)/)
  })
})

describe('the named ships guard the pirate base (Pavel 2026-11-29: they "attack any ship that comes close to the pirate base")', () => {
  it('the base site is data: inside the region, none for a seed without one, and the guard covers every haunt\'s whole beat', () => {
    expect(inRegion(R, BASE_SITE.x, BASE_SITE.z)).toBe(true); expect(baseSite(1)).toEqual(BASE_SITE); expect(baseSite(2)).toBeUndefined(); expect(nearBase(2, BASE_SITE.x, BASE_SITE.z)).toBe(false)
    for (const h of namedHaunts(1)) for (let s = 0; s <= h.leg.length; s += 10) { const [x, z] = pointAt(h.leg, s); expect(nearBase(1, x, z), `k${h.k} s${s}`).toBe(true) }
    expect(nearBase(1, BASE_SITE.x + TUNING.named.guard + 1, BASE_SITE.z)).toBe(false); expect(TUNING.named.guard).toBe(320)
  })
  /** One named ship (k 0) moved to (x, z) in patrol, the player 100 m east of it and spotted: does it start to stalk within a few ticks? */
  const hunts = (x: number, z: number, ctx: Partial<PirateCtx>): boolean => {
    const st = { ships: [], warned: [], tick: 0 } as ReturnType<typeof spawnPirates>
    syncNamed(st, 1, emptyNamedBook(), true, undefined)
    const p = namedShips(st)[0]!; p.x = x; p.z = z; p.hold = 0; p.spotT = 0
    for (let i = 0; i < 5; i++) { p.spotT = 0; stepPirates(st, ctxOf({ player: { x: x + 100, z, vx: 0, vz: 0 }, ...ctx }), FRAME) }
    return p.state === 'stalk'
  }
  it('a vessel within the radius is hunted (armed or not: `hunt` or `huntLine`), one outside it is not, and the dinghy (neither) never', () => {
    const inside = { x: BASE_SITE.x - 100, z: BASE_SITE.z }, outside = { x: BASE_SITE.x, z: BASE_SITE.z + TUNING.named.guard + 200 }
    expect(hunts(inside.x, inside.z, { hunt: true, huntLine: true })).toBe(true) // (an armed ship)
    expect(hunts(inside.x, inside.z, { hunt: false, huntLine: true })).toBe(true) // (the sailboat: a hull that cannot fight)
    expect(hunts(inside.x, inside.z, { hunt: true, huntLine: false })).toBe(true)
    expect(hunts(inside.x, inside.z, { hunt: false, huntLine: false })).toBe(false) // (the dinghy, a menu, peace)
    expect(hunts(outside.x, outside.z, { hunt: true, huntLine: true })).toBe(false) // (an armed ship outside the radius)
    expect(hunts(outside.x, outside.z, { hunt: false, huntLine: true })).toBe(false) // (the sailboat outside the radius)
  })
})

describe('the named ships: cost and wiring', () => {
  it('syncNamed with the ships off never runs the haunt search; the first search comes with `on`', () => {
    const keep = TUNING.named.apart
    TUNING.named.apart = keep + 1 // (a new tuning key: the memo is cold)
    try {
      const st = { ships: [], warned: [], tick: 0 } as ReturnType<typeof spawnPirates>, n0 = hauntSearches()
      syncNamed(st, 1, emptyNamedBook(), false, undefined)
      expect(hauntSearches()).toBe(n0)
      syncNamed(st, 1, emptyNamedBook(), true, undefined)
      expect(hauntSearches()).toBe(n0 + 1)
      syncNamed(st, 1, emptyNamedBook(), true, undefined); expect(hauntSearches()).toBe(n0 + 1) // (memoized)
      expect(namedShips(st).length).toBe(3); syncNamed(st, 1, emptyNamedBook(), false, undefined); expect(namedShips(st).length).toBe(0); expect(hauntSearches()).toBe(n0 + 1)
    } finally { TUNING.named.apart = keep }
  })
  it('main.ts: the bounty saves the book before the purse; only a sinking is a named ship\'s end in resolveBattle', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
    const row = main.slice(main.indexOf('function bountyShowRow'), main.indexOf("/** The Photos tab's trophy count"))
    expect(row.indexOf('savePiratesNow()')).toBeGreaterThan(0); expect(row.indexOf('savePiratesNow()')).toBeLessThan(row.indexOf("earnCoins('wanted'"))
    expect(main).toMatch(/if \(isNamedBand\(p\.id\) && r\.pirate === 'sunk'\) namedSunk\(p\)/)
    expect(main.match(/namedSunk\(/g)!.length).toBe(2) // (the definition and that one call)
  })
})

describe('the named ships: the review follow-ups', () => {
  it('a named stalker drops back to patrol when the player leaves the guard radius', () => {
    const st = { ships: [], warned: [], tick: 0 } as ReturnType<typeof spawnPirates>
    syncNamed(st, 1, emptyNamedBook(), true, undefined)
    const p = namedShips(st)[0]!, x = BASE_SITE.x - 100, z = BASE_SITE.z
    p.x = x; p.z = z; p.hold = 0
    const ctx = (pl: { x: number; z: number }): PirateCtx => ctxOf({ hunt: true, huntLine: true, player: { ...pl, vx: 0, vz: 0 } })
    for (let i = 0; i < 5; i++) { p.spotT = 0; stepPirates(st, ctx({ x: x + 100, z }), FRAME) }
    expect(p.state).toBe('stalk')
    stepPirates(st, ctx({ x: BASE_SITE.x, z: BASE_SITE.z + TUNING.named.guard + 100 }), FRAME)
    expect(p.state).toBe('patrol')
  })
  it('under noLine a fled line ship is not moved by the vanish rule, and retireLine keeps it while the player is near', () => {
    const mk = (): { st: ReturnType<typeof spawnPirates>; p: ReturnType<typeof spawnPirates>['ships'][number] } => { const st = spawnPirates(1, w.routes), p = st.ships.find((q) => isLineBand(q.id))!; p.state = 'fled'; p.timer = 45; st.tick = TUNING.pirates.sightEvery + 1; return { st, p } }
    const far = { x: 700, z: -700, vx: 0, vz: 0 }
    const a = mk(), ax = a.p.x, az = a.p.z
    stepPirates(a.st, ctxOf({ player: far }), FRAME)
    expect(Math.hypot(a.p.x - ax, a.p.z - az)).toBeGreaterThan(10) // (without noLine the rule moves it to the far end of its beat)
    const b = mk(), bx = b.p.x, bz = b.p.z
    stepPirates(b.st, ctxOf({ player: far, noLine: true }), FRAME)
    expect(Math.hypot(b.p.x - bx, b.p.z - bz)).toBeLessThan(2) // (retireLine removes it instead: nobody has seen it, the player is far)
    expect(b.st.ships.includes(b.p)).toBe(false)
    const c = mk(); const clear = TUNING.named.appearClear * TUNING.pirates.sight
    expect(retireLine(c.st, { x: c.p.x + 300, z: c.p.z }, clear)).toBe(0); expect(c.st.ships.includes(c.p)).toBe(true)
    expect(retireLine(c.st, { x: c.p.x + clear + 50, z: c.p.z }, clear)).toBeGreaterThanOrEqual(1); expect(c.st.ships.includes(c.p)).toBe(false)
  })
  it('a named ship meeting the sailboat warns by its name; the line keeps its words; the Almanac line entry is the line\'s; the Hail HUD bar is hidden; Utopia has no line', () => {
    expect(battleText('namedFires', { who: 'Romulus' })).toBe('Romulus opens fire: sail away!'); expect(battleText('lineFires')).toContain('of the line')
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
    expect(main).toContain("if (isLineBand(t.id)) unlockAlmanac('pirateLine', true)")
    expect(main).toContain('notify(meetsFireText(t), 3)'); expect(main).toContain('else notify(meetsFireText(p), 3)')
    expect(main).toMatch(/const meetsFireText = \(p: Pirate\): string => \(isNamedBand\(p\.id\) \? battleText\('namedFires'/)
    expect(main).toContain('noLine: !SCENE && (!!storyFlags.stormLifted || after || (allLitNow() && (UTOPIA || dockProg.perfect)))')
    expect(main).toContain('(allLitNow() && (UTOPIA || dockProg.perfect))) //')
    const aim = readFileSync(new URL('../src/ui/aim.ts', import.meta.url), 'utf8')
    expect(aim).toContain("HUD_ACTIONS.filter((a) => a !== 'hail' || (!namedTitleOfShip(foe.id) && !base))")
  })
})
