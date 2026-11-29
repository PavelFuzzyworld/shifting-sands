// The Quests menu (Q346): which quests are listed, where each one's waypoint goes, the cap, the Close row and the touch QUEST button.
import { describe, expect, it } from 'vitest'
import { questText } from '../src/content/quests.ts'
import { QUEST_ROWS_MAX, allQuests, questCap, questKey, questNextStep, questStepOpen, firstQuest, questRows, questStatus, removedQuestKey, type QuestWorld } from '../src/sim/quests.ts'
import { TOUCH_TOP_BAND, bandGap, villageMenuLayout, villageMenuPick } from '../src/sim/villageMenu.ts'
import { consumeTouch, menuSafe, newTouch, pointerDown, pointerUp, setTouchMode, touchLayout, TOP_ROW, type Rect, menuButtons } from '../src/input/touch.ts'
import { PAD_CONTROLS, PAD_QUESTS_CONTROLS } from '../src/input/bindings.ts'
import { decide } from '../src/input/controlMode.ts'
import { decodeWaypoint, encodeWaypoint } from '../src/sim/waypoint.ts'

/** Three found villages on a line (A has a dock, B and C none), one unfound (D). */
const base = (o: Partial<QuestWorld> = {}): QuestWorld => ({
  villages: [
    { name: 'A', x: 0, z: 0, found: true, docks: 1 },
    { name: 'B', x: 1000, z: 0, found: true, docks: 0 },
    { name: 'C', x: 2000, z: 0, found: true, docks: 0 },
    { name: 'D', x: 3000, z: 0, found: false, docks: 1 },
  ],
  tasks: [], timber: 0, timberCap: 2, rescue: [], camps: [], ship: { x: 900, z: 0 }, waypoint: null,
  ...o,
})

describe('quest rows (Q346)', () => {
  it('nothing to do: one disabled row that says how to get a quest (no Close row, Q696)', () => {
    const { rows, more } = questRows(base())
    expect(rows.map((r) => r.kind)).toEqual(['none'])
    expect(rows[0]!.enabled).toBe(false)
    expect(more).toBe(0)
    expect(firstQuest(rows)).toBe(0) // (nothing to choose: row 0)
  })
  it('Q473 timber without timber aboard: cut it, the waypoint at the NEAREST forest edge or dropped log; with timber aboard: bring it to the village', () => {
    const spots = [{ x: 5000, z: 0 }, { x: 700, z: 40 }, { x: -2000, z: 0 }]
    const cut = questRows(base({ tasks: [1], timberSpots: spots })).rows[0]!
    expect(cut).toMatchObject({ kind: 'timberCut', enabled: true, target: { x: 700, z: 40 }, village: 'B' })
    expect(cut.label).toMatch(/B/)
    expect(questRows(base({ tasks: [1], timber: 1, timberSpots: spots })).rows[0]).toMatchObject({ kind: 'timberBring', enabled: true, target: { x: 1000, z: 0 }, village: 'B' })
  })
  it('timber with no forest or log known: the row is disabled with a note', () => {
    expect(questRows(base({ tasks: [1] })).rows[0]).toMatchObject({ kind: 'timberCut', enabled: false })
    expect(questRows(base({ tasks: [1], timberSpots: [] })).rows[0]).toMatchObject({ kind: 'timberCut', enabled: false })
  })
  it('rescue: only found villages with people still lost; aboard = bring home (village), else find them (nearest seen camp) or disabled when none is seen', () => {
    const rescue = [{ lost: 2, home: 2, aboard: 0 }, { lost: 3, home: 1, aboard: 1 }, { lost: 2, home: 0, aboard: 0 }, { lost: 4, home: 0, aboard: 0 }]
    const all = allQuests(base({ rescue }))
    expect(all.map((r) => r.id)).toEqual(['rescue:1', 'rescue:2']) // A is whole again, D is not found
    expect(all[0]).toMatchObject({ kind: 'rescueBring', target: { x: 1000, z: 0 } })
    expect(all[0]!.note).toBe(questText('rescueNoDock')) // B has no dock yet
    expect(all[1]).toMatchObject({ kind: 'rescueFind', enabled: false })
    const seen = allQuests(base({ rescue, camps: [{ x: 5000, z: 0, home: 2 }, { x: 2500, z: 0, home: 2 }, { x: 900, z: 10, home: 1 }] }))
    expect(seen[1]).toMatchObject({ kind: 'rescueFind', enabled: true, target: { x: 2500, z: 0 } }) // the nearer of C's two camps
  })
  it('order: timber first, then bring-home, then find (nearest first); at most QUEST_ROWS_MAX quests, the rest counted in the status', () => {
    const villages = Array.from({ length: 12 }, (_, i) => ({ name: `V${i}`, x: i * 100, z: 0, found: true, docks: i === 0 ? 1 : 0 }))
    const rescue = villages.map((_, i) => (i > 0 ? { lost: 1, home: 0, aboard: i === 11 ? 1 : 0 } : undefined))
    const camps = villages.map((v, i) => ({ x: v.x, z: 50, home: i }))
    const { rows, more } = questRows(base({ villages, rescue, camps, tasks: [5], ship: { x: 1000, z: 0 } }))
    expect(rows.length).toBe(QUEST_ROWS_MAX)
    expect(rows.map((r) => r.id).slice(0, 4)).toEqual(['timber:5', 'rescue:11', 'rescue:10', 'rescue:9'])
    expect(rows.some((r) => (r.kind as string) === 'close')).toBe(false)
    expect(more).toBe(1 + 11 - QUEST_ROWS_MAX)
    expect(questStatus(base({ villages, rescue, camps, tasks: [5] }), more).join(' ')).toMatch(new RegExp(`${more} more`))
  })
  it('the row the waypoint points at says so (choosing it again removes the waypoint: setWaypoint within WAYPOINT_REMOVE_R)', () => {
    const rows = questRows(base({ tasks: [1], timber: 1, waypoint: { x: 1005, z: 0 } })).rows
    expect(rows[0]!.note).toMatch(/waypoint/)
    const load = questRows(base({ tasks: [1], timberSpots: [{ x: 0, z: 0 }], waypoint: { x: 0, z: 0 } })).rows[0]!
    expect(load.note).toMatch(/trees.*waypoint/) // the row's own note stays
  })
  it('status: timber aboard and travellers aboard are counted', () => {
    const t = questStatus(base({ tasks: [1], timber: 1, rescue: [undefined, { lost: 3, home: 0, aboard: 2 }] }), 0).join(' | ')
    expect(t).toContain(questText('statusTimber', { n: 1 })) // (Q494: no 'n of cap')
    expect(questStatus(base({ tasks: [1], timber: 2 }), 0).join(' | ')).toContain(questText('statusTimberFull', { n: 2 }))
    expect(t).toContain(questText('statusAboard', { n: 2 }))
  })
  it('a tap on a row of the menu picks it (the same layout the drawing uses)', () => {
    const rows = questRows(base({ tasks: [1] })).rows, lay = villageMenuLayout(1280, 720, rows.length, false)
    expect(villageMenuPick(lay, lay.x + lay.w / 2, lay.top + lay.rowH * 0.5, rows.length)).toBe(0)
  })
})

describe('touch QUEST button (Q346)', () => {
  it('sits in the top-right row and sends Ctl quests in play, in the village menu and in the Quests menu (where it closes it)', () => {
    expect(TOP_ROW).toContain('quests')
    for (const [w, h] of [[800, 330], [844, 390], [1280, 720]] as const) {
      const l = touchLayout(w, h, { top: 0, right: 0, bottom: 0, left: 0 })
      const b = l.buttons.quests
      expect(b.x).toBeGreaterThanOrEqual(0)
      expect(b.x + b.w).toBeLessThanOrEqual(w)
      for (const mode of ['play', 'dock', 'quests'] as const) {
        const s = newTouch(); setTouchMode(s, mode)
        pointerDown(s, 1, b.x + b.w / 2, b.y + b.h / 2, l); pointerUp(s, 1, b.x + b.w / 2, b.y + b.h / 2, l)
        expect(consumeTouch(s).pressed, `${w}x${h} ${mode}`).toContain('quests')
      }
    }
  })
  it('in the Quests menu any other finger is a row tap', () => {
    const l = touchLayout(800, 330, { top: 0, right: 0, bottom: 0, left: 0 }), s = newTouch()
    setTouchMode(s, 'quests')
    pointerDown(s, 1, 400, 200, l); pointerUp(s, 1, 400, 200, l)
    expect(consumeTouch(s).menuTap).toEqual({ x: 400, y: 200 })
  })
})

describe('Quests menu fits (Q346)', () => {
  const hit = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  it('menuSafe = the safe area while the top-right buttons fit one row; below them when they wrap', () => {
    const one = touchLayout(844, 390, { top: 0, right: 47, bottom: 21, left: 47 })
    expect(one.rows).toBe(1)
    expect(menuSafe(one)).toEqual(one.safe)
    const two = touchLayout(380, 375, { top: 0, right: 47, bottom: 21, left: 47 }) // (Q328: 667x375 with the notch fits one row now that the clock left the middle: a narrower screen wraps; Q626: 420 fits one row since the row has four buttons, not five)
    expect(two.rows).toBeGreaterThan(1)
    expect(menuSafe(two).y).toBeGreaterThan(two.safe.y)
  })
  it('the menu (questCap quests + Close) sits inside the screen, clear of every top-right button, rows at least 43 px; the cap is 6 where it fits', () => {
    for (const [w, h, ins] of [[800, 330, 0], [844, 390, 47], [667, 375, 47], [932, 430, 47]] as const) {
      const t = touchLayout(w, h, { top: 0, right: ins, bottom: ins ? 21 : 0, left: ins }), cap = questCap(w, h, true, 1, menuSafe(t)), lay = villageMenuLayout(w, h, cap + 1, true, 1, false, menuSafe(t), true)
      if (w !== 667) expect(cap, `${w}x${h}`).toBeGreaterThanOrEqual(QUEST_ROWS_MAX - 1) // (Q384: the tab strip takes 12 px of the header: 5 quests on 800x330)
      expect(cap).toBeGreaterThanOrEqual(3)
      const panel = { x: lay.x, y: lay.y, w: lay.w, h: lay.h }
      expect(panel.y + panel.h, `${w}x${h}`).toBeLessThanOrEqual(menuSafe(t).y + menuSafe(t).h + 0.5)
      expect(lay.rowH).toBeGreaterThanOrEqual(43)
      for (const b of menuButtons(t)) expect(hit(panel, b), `${w}x${h}`).toBe(false)
      for (const extra of [3]) { // Q354: + Older / Newer / Close (the News tab)
        const c = questCap(w, h, true, 1, menuSafe(t), extra), l2 = villageMenuLayout(w, h, c + extra, true, 1, false, menuSafe(t), true)
        expect(c, `${w}x${h} +${extra}`).toBeGreaterThanOrEqual(2)
        expect(l2.y + l2.h, `${w}x${h} +${extra}`).toBeLessThanOrEqual(menuSafe(t).y + menuSafe(t).h + 0.5)
        expect(l2.rowH).toBeGreaterThanOrEqual(43)
        for (const b of menuButtons(t)) expect(hit({ x: l2.x, y: l2.y, w: l2.w, h: l2.h }, b), `${w}x${h} +${extra}`).toBe(false)
      }
    }
  })
  it('Q331: bandGap finds the widest free stretch of the top band between the buttons (where a toast goes over a touch menu)', () => {
    expect(bandGap([{ x: 10, y: 5, w: 50, h: 50 }, { x: 400, y: 5, w: 50, h: 50 }, { x: 700, y: 5, w: 90, h: 50 }], 0, 800, 76)).toEqual({ x0: 60, x1: 400 })
    expect(bandGap([{ x: 10, y: 100, w: 50, h: 50 }], 0, 800, 76)).toEqual({ x0: 0, x1: 800 }) // (below the band: ignored)
    for (const [w, h, ins] of [[800, 330, 0], [844, 390, 47], [667, 375, 47]] as const) {
      const t = touchLayout(w, h, { top: 0, right: ins, bottom: ins ? 21 : 0, left: ins }), g = bandGap(menuButtons(t), t.safe.x, t.safe.x + t.safe.w, TOUCH_TOP_BAND * t.scale)
      expect(g.x1 - g.x0, `${w}x${h}`).toBeGreaterThan(150)
      for (const b of menuButtons(t)) if (b.y < TOUCH_TOP_BAND * t.scale) expect(b.x + b.w <= g.x0 || b.x >= g.x1, `${w}x${h}`).toBe(true)
    }
  })
  it('Q384: the Event log row is gone (the News tab replaced it): there is no Close row (Q696)', () => {
    const rows = questRows(base()).rows
    expect(rows.some((r) => (r.kind as string) === 'log')).toBe(false)
    expect(rows.some((r) => (r.kind as string) === 'close')).toBe(false)
  })
  it('the controls panel rows while it is open: the face buttons and R1 say what they do, nothing else claims to work', () => {
    const row = (slot: string) => PAD_QUESTS_CONTROLS.find((c) => c.slot === slot)!
    expect(PAD_QUESTS_CONTROLS.length).toBe(PAD_CONTROLS.length)
    expect(row('r1').label).toMatch(/next tab/i) // (Q384: R1 switches tabs, it no longer closes)
    expect(row('l1').label).toMatch(/previous tab/i)
    expect(row('east').label).toMatch(/close/i)
    expect(row('south').label).toMatch(/choose/i)
    expect(row('west').label).toMatch(/waypoint/i) // (Q716: Square on the Villages tab)
    for (const sl of ['north', 'r2', 'l2', 'rstick', 'share', 'lstick']) expect(row(sl).label, sl).toMatch(/Logbook open/)
  })
  it('L1 + R1 in the village menu does not open it', () => {
    const f = { dock: 'menu' as const, mapOpen: false, paused: false, held: new Set(['debug' as const]), pressed: new Set(['quests' as const]), throttle: 0, brake: 0 }
    expect(decide(f).openQuests).toBe(false)
  })
})

describe('quest waypoints clear themselves (Q353)', () => {
  it('a step is open while some quest has its key; landing the last one aboard (bring -> find) or finishing the quest closes it', () => {
    const aboard = base({ rescue: [undefined, { lost: 2, home: 0, aboard: 1 }] })
    const row = questRows(aboard).rows[0]!
    const key = questKey(row)
    expect(key).toBe('rescue:1|rescueBring')
    expect(questStepOpen(aboard, key)).toBe(true)
    expect(questStepOpen(base({ rescue: [undefined, { lost: 2, home: 1, aboard: 0 }] }), key)).toBe(false) // landed: now a find step
    expect(questStepOpen(base({ rescue: [undefined, { lost: 2, home: 2, aboard: 0 }] }), key)).toBe(false) // everyone home
    const load = questKey(questRows(base({ tasks: [1], timberSpots: [{ x: 1, z: 1 }] })).rows[0]!)
    expect(questStepOpen(base({ tasks: [1], ship: { x: 5000, z: 0 } }), load)).toBe(true) // the same step wherever the ship is
    expect(questStepOpen(base({ tasks: [1], timber: 1 }), load)).toBe(false) // timber loaded: the next step
  })
  it('the waypoint-set note follows the step key: two quests at one village, only the one that set it says so', () => {
    const w = base({ tasks: [1], timber: 1, rescue: [undefined, { lost: 2, home: 0, aboard: 1 }] })
    const rows = questRows({ ...w, waypoint: { x: 1000, z: 0, quest: 'rescue:1|rescueBring' } }).rows
    expect(rows.find((r) => r.id === 'rescue:1')!.note).toMatch(/waypoint/)
    expect(rows.find((r) => r.id === 'timber:1')!.note ?? '').not.toMatch(/waypoint/)
    expect(questRows({ ...w, waypoint: { x: 1000, z: 0 } }).rows.filter((r) => /waypoint/.test(r.note ?? '')).length).toBe(2) // a map waypoint there: both by distance
  })
  it('Cut timber done -> the waypoint moves on to the village that asked (Bring timber); other done steps move nowhere', () => {
    const load = questKey(questRows(base({ tasks: [1], timberSpots: [{ x: 1, z: 1 }] })).rows[0]!)
    const next = questNextStep(base({ tasks: [1], timber: 1 }), load)!
    expect(next).toMatchObject({ kind: 'timberBring', target: { x: 1000, z: 0 }, village: 'B' })
    expect(questNextStep(base({ tasks: [], timber: 1 }), load)).toBeUndefined() // the job is gone
    expect(questNextStep(base({ tasks: [1, 2], timber: 1 }), 'timber:2|timberCut')).toMatchObject({ village: 'C', target: { x: 2000, z: 0 } }) // two villages wait: its own one
    expect(questNextStep(base({ rescue: [undefined, { lost: 2, home: 1, aboard: 0 }] }), 'rescue:1|rescueBring')).toBeUndefined()
  })
  it('the waypoint save keeps its quest step; old saves (no step) still load', () => {
    expect(decodeWaypoint(encodeWaypoint({ x: 10, z: -20, quest: 'timber:2|timberCut' }))).toEqual({ x: 10, z: -20, quest: 'timber:2|timberCut' })
    expect(decodeWaypoint(encodeWaypoint({ x: 10, z: -20 }))).toEqual({ x: 10, z: -20 })
    expect(decodeWaypoint('[1,10,-20]')).toEqual({ x: 10, z: -20 })
  })
})

describe('the scattered travellers (Q395; Q608: no fixed crew to find any more)', () => {
  const sc = (o: Partial<NonNullable<QuestWorld['scattered']>> = {}): QuestWorld['scattered'] => ({ waiting: [], ...o })
  it('someone waiting at a village: "Pick up <name> at <village>" targets the village; none waiting: no such rows', () => {
    const r = allQuests(base({ scattered: sc({ waiting: [{ key: 't1', name: 'Mara Lee', vi: 2 }, { key: 't4', name: 'Ada Moss', vi: 1 }] }) })).filter((q) => q.kind === 'crewPick')
    expect(r.map((q) => q.label)).toEqual([questText('crewPick', { name: 'Mara Lee', village: 'C' }), questText('crewPick', { name: 'Ada Moss', village: 'B' })])
    expect(r[0]!.target).toEqual({ x: 2000, z: 0 })
    expect(allQuests(base({ scattered: sc() })).some((q) => q.kind === 'crewPick')).toBe(false)
  })
  it('a saved waypoint of a removed crew quest is recognised (dropped silently on load); a traveller\'s pick-up is not', () => {
    expect([removedQuestKey('crew:find|crewFind'), removedQuestKey('crew:pick:c1|crewPick'), removedQuestKey('crew:pick:t4|crewPick'), removedQuestKey(undefined), removedQuestKey('rescue:2|rescueFind')]).toEqual([true, true, false, false, false])
  })
  it('they are listed after the timber jobs and before the rescues', () => {
    const q = base({ tasks: [1], scattered: sc({ waiting: [{ key: 't3', name: 'Ada Moss', vi: 1 }] }), rescue: [undefined, { lost: 2, home: 0, aboard: 1 }], timber: 1 })
    expect(questRows(q).rows.map((r) => r.kind)).toEqual(['timberBring', 'crewPick', 'rescueBring'])
  })
})

describe('a character\'s quest rows (Q660 S2: Harold)', () => {
  const photoRow = (key: string) => ({ id: `harold:${key}`, kind: 'harold' as const, label: 'Photograph Chubs for Harold', enabled: true, target: { x: 50, z: 60 } })
  it('Harold\'s quest is listed after the pick-ups and before the rescues, with its own key and the waypoint at the subject', () => {
    const q = base({ extra: [photoRow('chubs')], tasks: [1], timber: 1, rescue: [undefined, { lost: 2, home: 0, aboard: 1 }], scattered: { waiting: [{ key: 't1', name: 'Ada', vi: 0 }] } })
    expect(questRows(q).rows.map((r) => r.kind)).toEqual(['timberBring', 'crewPick', 'harold', 'rescueBring'])
    const row = allQuests(q).find((r) => r.kind === 'harold')!
    expect(questKey(row)).toBe('harold:chubs|harold'); expect(row.target).toEqual({ x: 50, z: 60 })
  })
  it('a waypoint set from it is marked, and clears itself once that step is done (the next step is another key)', () => {
    const q = base({ extra: [photoRow('chubs')] }), key = questKey(photoRow('chubs'))
    expect(questStepOpen(q, key)).toBe(true)
    expect(questRows({ ...q, waypoint: { x: 50, z: 60, quest: key } }).rows.find((r) => r.kind === 'harold')!.note).toBe(questText('waypointOn'))
    expect(questStepOpen(base({ extra: [photoRow('show')] }), key)).toBe(false); expect(questStepOpen(base(), key)).toBe(false)
  })
  it('the cap counts it among the quests left out', () => {
    const q = base({ extra: [photoRow('chubs')], tasks: [1, 2], timber: 1 })
    const r = questRows(q, 2); expect(r.rows.map((x) => x.kind)).toEqual(['timberBring', 'timberBring']); expect(r.more).toBe(1)
  })
})

describe('Harold\'s waypoint chain and the removed Photographer\'s (Q660 S2)', () => {
  const row = (id: string) => ({ id, kind: 'harold' as const, label: id, enabled: true, target: { x: 7, z: 8 }, village: 'Saltwick' })
  it('the done photo step moves its waypoint on to Show Harold (his village), the last step clears', () => {
    const q = base({ extra: [row('harold:show')] })
    expect(questNextStep(q, 'harold:chubs|harold')).toMatchObject({ id: 'harold:show', target: { x: 7, z: 8 }, village: 'Saltwick' })
    expect(questNextStep(base({ extra: [row('harold:chubs')] }), 'harold:chubs|harold')).toBeUndefined() // (not done yet: no show row)
    expect(questNextStep(q, 'harold:show|harold')).toBeUndefined()
    expect(questStepOpen(q, 'harold:chubs|harold')).toBe(false); expect(questStepOpen(q, 'harold:show|harold')).toBe(true)
  })
  it('Q715: the done Edith photo step moves its waypoint on to Show Harold the photo of Edith (his village); the peek keeps the same step (same id: the waypoint stays on her)', () => {
    const q = base({ extra: [row('harold:showEdith')] })
    expect(questNextStep(q, 'harold:edith|harold')).toMatchObject({ id: 'harold:showEdith', target: { x: 7, z: 8 } })
    expect(questNextStep(base({ extra: [row('harold:edith')] }), 'harold:edith|harold')).toBeUndefined()
    expect(questNextStep(q, 'harold:showEdith|harold')).toBeUndefined()
  })
  it('a saved waypoint of the removed Photographer\'s jobs is dropped silently, like the removed crew\'s', () => {
    for (const k of ['photo:photographer:lh:2|photo', 'photo:photographer:v:1|photo']) expect(removedQuestKey(k)).toBe(true)
    for (const k of ['harold:chubs|harold', 'timber:1|timberCut', undefined]) expect(removedQuestKey(k)).toBe(false)
  })
})
