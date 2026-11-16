// The auto-dock state machine (Q302). Pure: no engine, no DOM; the game (src/main.ts) feeds it once per sim tick and applies the pose it returns.
//   idle -> prompt (a dock is offered) -> holding (Interact held, 2 s) -> docking (cinematic, autopilot) -> docked (the village menu) -> undocking (cinematic) -> idle.
// Releasing Interact while holding goes back to the prompt; the offer going away (too fast, out of range, the dock taken) cancels the hold. Skip jumps to the end of a
// cinematic (a declared relocation). A scene change, Reset everything or a teleport calls `abortDock` (idle at once, the pose untouched). From docking start until the
// undocking ends the ship is kinematic: the game does not run the ship physics, it writes the pose this returns.
import { newRun, planEnd, stepRun, type DockFrame, type DockOfferState, type DockOffer, type DockPlan, type PathRun, type PlanFail } from './autodock.ts'
import { TUNING } from './tuning.ts'
import { firstEnabled, moveSel, type VillageRow } from './villageMenu.ts'

export type DockPhase = 'idle' | 'prompt' | 'holding' | 'docking' | 'docked' | 'undocking'
export interface DockState {
  phase: DockPhase
  /** The offered / chosen dock (valid from 'prompt' on; -1 in idle). */
  vi: number
  slot: number
  /** Seconds Interact has been held (holding). */
  hold: number
  /** A failed start needs the button released before another try (and so does the first moment after an undock). */
  latch: boolean
  frame?: DockFrame
  plan?: DockPlan
  run?: PathRun
  /** The letterbox, 0..1 (eased toward 1 while a cinematic plays; the drawing applies smoothstep). */
  bars: number
  menu: { sel: number }
}
export const newDock = (): DockState => ({ phase: 'idle', vi: -1, slot: -1, hold: 0, latch: false, bars: 0, menu: { sel: 0 } })

export interface DockInput {
  offer: DockOffer | undefined
  /** Interact held (pad Cross, E / Enter, the touch DOCK button), play mode only. */
  holdDown: boolean
  /** A boarding or landing walk is in progress: no new hold. */
  busy: boolean
  skip: boolean
  menu: { move: -1 | 0 | 1; select: boolean; back: boolean; pick?: number }
  rows: readonly VillageRow[]
  plan: () => DockPlan | PlanFail
  unplan: () => DockPlan
  /** Undocking only: is the ship's hull clear of other ships at this pose? A skip or a yield timeout moves the ship to the end pose at once, so it waits while a ship lies there (omitted: always clear). */
  endClear?: (pose: { x: number; z: number; heading: number }) => boolean
  blocked: boolean
  ship: { x: number; z: number; heading: number; speed: number }
  dt: number
}
export type DockEvent =
  | { type: 'holdStart' } | { type: 'holdCancel' } | { type: 'planFail'; why: PlanFail }
  | { type: 'dockStart'; vi: number; slot: number } | { type: 'docked'; vi: number; slot: number }
  | { type: 'row'; row: VillageRow['id'] } | { type: 'refused'; row: VillageRow['id'] } | { type: 'undockStart' } | { type: 'undocked'; vx: number; vz: number }
  | { type: 'skipped' } | { type: 'yieldTimeout' }
export interface DockPose { x: number; z: number; heading: number; vx: number; vz: number }

export const kinematic = (s: DockState): boolean => s.phase === 'docking' || s.phase === 'docked' || s.phase === 'undocking'
export const cinematic = (s: DockState): boolean => s.phase === 'docking' || s.phase === 'undocking'

/** Any phase -> idle at once: bars 0, plan and run cleared, the ship stays where it is. */
export function abortDock(s: DockState): void {
  s.phase = 'idle'; s.vi = s.slot = -1; s.hold = 0; s.latch = false; s.frame = undefined; s.plan = undefined; s.run = undefined; s.bars = 0; s.menu.sel = 0
}

/** The pose to save: docking / docked = the moor, undocking = the lead-out point (both still); otherwise the sim pose (the caller then saves the real velocity). */
export function savePose(s: DockState, sim: { x: number; z: number; heading: number }): { x: number; z: number; heading: number; still: boolean } {
  if ((s.phase === 'docking' || s.phase === 'docked') && s.frame) return { ...s.frame.moor, still: true }
  if (s.phase === 'undocking' && s.plan) { const e = planEnd(s.plan); return { x: e.x, z: e.z, heading: e.heading, still: true } }
  return { x: sim.x, z: sim.z, heading: sim.heading, still: false }
}

/** Starts the undocking (the menu's Undock row): the cinematic run out along the lane. */
export function startUndock(s: DockState, plan: DockPlan): DockEvent {
  s.phase = 'undocking'; s.plan = plan; s.run = newRun(plan, 0); s.frame = plan.frame; s.menu.sel = 0
  return { type: 'undockStart' }
}

/** Starts the docking at once (the hold is skipped): the plan runs from the ship's speed. Used by the state machine when the hold is done, and by the test / screenshot hooks. */
export function startDocking(s: DockState, vi: number, slot: number, plan: DockPlan, speed: number): DockEvent {
  s.vi = vi; s.slot = slot; s.hold = 0; s.phase = 'docking'; s.plan = plan; s.frame = plan.frame
  s.run = newRun(plan, Math.max(0, Math.min(TUNING.dock.cruise, speed)))
  return { type: 'dockStart', vi, slot }
}

/** Puts the ship straight into the docked state at `frame` (a scene that starts at the dock menu, the screenshot hook). */
export function dockAt(s: DockState, frame: DockFrame, rows: readonly VillageRow[]): void {
  s.vi = frame.vi; s.slot = frame.slot; s.hold = 0; s.phase = 'docked'; s.frame = frame; s.plan = undefined; s.run = undefined; s.bars = 0; s.menu.sel = firstEnabled(rows)
}

const undockRow = (rows: readonly VillageRow[]): number => Math.max(0, rows.findIndex((r) => r.id === 'undock'))

export function stepDock(s: DockState, i: DockInput): { pose?: DockPose; events: DockEvent[] } {
  const D = TUNING.dock, ev: DockEvent[] = []
  let pose: DockPose | undefined
  const moorPose = (): DockPose => ({ ...s.frame!.moor, vx: 0, vz: 0 })
  const endDocking = (): void => { s.phase = 'docked'; s.plan = undefined; s.run = undefined; s.menu.sel = firstEnabled(i.rows); ev.push({ type: 'docked', vi: s.vi, slot: s.slot }) }
  if (!i.holdDown) s.latch = false
  switch (s.phase) {
    case 'idle': case 'prompt': {
      if (!i.offer) { s.phase = 'idle'; s.vi = s.slot = -1; s.hold = 0; break }
      s.phase = 'prompt'; s.vi = i.offer.vi; s.slot = i.offer.slot
      if (i.holdDown && i.offer.state === 'ok' && !i.busy && !s.latch) {
        const p = i.plan()
        if (typeof p === 'string') { ev.push({ type: 'planFail', why: p }); s.latch = true }
        else { s.phase = 'holding'; s.hold = 0; ev.push({ type: 'holdStart' }) }
      }
      break
    }
    case 'holding': {
      const o = i.offer
      if (!o || o.vi !== s.vi || o.slot !== s.slot || o.state !== 'ok' || !i.holdDown) {
        ev.push({ type: 'holdCancel' }); s.hold = 0
        if (o) { s.phase = 'prompt'; s.vi = o.vi; s.slot = o.slot } else { s.phase = 'idle'; s.vi = s.slot = -1 }
        break
      }
      s.hold += i.dt
      if (s.hold >= D.holdSeconds) {
        const p = i.plan() // fresh pose
        s.hold = 0
        if (typeof p === 'string') { ev.push({ type: 'planFail', why: p }); s.latch = true; s.phase = 'prompt' }
        else ev.push(startDocking(s, s.vi, s.slot, p, i.ship.speed))
      }
      break
    }
    case 'docking': {
      const plan = s.plan!, run = s.run!
      if (i.skip) { const e = planEnd(plan); pose = { ...e, vx: 0, vz: 0 }; ev.push({ type: 'skipped' }); endDocking(); break }
      const r = stepRun(plan, run, i.dt, i.blocked)
      pose = { ...r.pose, vx: r.vx, vz: r.vz }
      if (i.blocked && run.blockedT >= D.yieldTimeout) { const e = planEnd(plan); pose = { ...e, vx: 0, vz: 0 }; ev.push({ type: 'yieldTimeout' }); endDocking() }
      else if (r.done) { pose = moorPose(); endDocking() }
      break
    }
    case 'docked': {
      pose = moorPose()
      const m = i.menu
      if (m.move !== 0) s.menu.sel = moveSel(i.rows, s.menu.sel, m.move)
      if (m.back) s.menu.sel = undockRow(i.rows)
      if (m.select || m.pick !== undefined) {
        const k = m.pick !== undefined ? m.pick : s.menu.sel, row = i.rows[k]
        if (m.pick !== undefined && row) s.menu.sel = k
        if (row?.enabled) ev.push({ type: 'row', row: row.id })
        else if (row) ev.push({ type: 'refused', row: row.id }) // a disabled row was chosen: the speaker shakes her head (Q327)
      }
      break
    }
    case 'undocking': {
      const plan = s.plan!, run = s.run!, last = plan.legs[plan.legs.length - 1]
      const [hx, hz] = plan.frame.out, sp = last?.endSpeed ?? 0
      const finish = (e: { x: number; z: number; heading: number }): void => { pose = { ...e, vx: hx * sp, vz: hz * sp }; ev.push({ type: 'undocked', vx: hx * sp, vz: hz * sp }); s.phase = 'idle'; s.plan = undefined; s.run = undefined; s.latch = true; s.hold = 0; s.vi = s.slot = -1 }
      const endFree = (): boolean => !i.endClear || i.endClear(planEnd(plan)) // (never teleport into a ship's hull: the skip is ignored and the timeout starts again)
      if (i.skip && endFree()) { ev.push({ type: 'skipped' }); finish(planEnd(plan)); break }
      const r = stepRun(plan, run, i.dt, i.blocked)
      pose = { ...r.pose, vx: r.vx, vz: r.vz }
      if (i.blocked && run.blockedT >= D.yieldTimeout) { if (endFree()) { ev.push({ type: 'yieldTimeout' }); finish(planEnd(plan)) } else run.blockedT = 0 }
      else if (r.done) finish(r.pose)
      break
    }
  }
  const target = cinematic(s) ? 1 : 0
  s.bars += Math.max(-i.dt / D.barSeconds, Math.min(i.dt / D.barSeconds, target - s.bars))
  return pose ? { pose, events: ev } : { events: ev }
}

export type InteractOffer = { kind: 'board' | 'dock' | 'land'; state: DockOfferState; count?: number } | undefined
/** What the one Interact button means right now: a stranded traveller in reach beats a dock offer beats bringing a traveller home (each with its 'tooFast' variant). A dock that is only 'taken' (every dock in use) gives way to bringing a traveller home, which is what that tap is for. */
export function interactOffer(board: 'ok' | 'tooFast' | undefined, dock: { state: DockOfferState } | undefined, land: { state: 'ok' | 'tooFast'; count: number } | undefined): InteractOffer {
  if (board) return { kind: 'board', state: board }
  if (dock && !(dock.state === 'taken' && land)) return { kind: 'dock', state: dock.state }
  if (land) return { kind: 'land', state: land.state, count: land.count }
  return undefined
}
