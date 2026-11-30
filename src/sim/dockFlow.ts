// The auto-dock state machine (Q302). Pure: no engine, no DOM; the game (src/main.ts) feeds it once per sim tick and applies the pose it returns.
//   idle -> prompt (a dock is offered) -> holding (Interact held, 2 s) -> docking (cinematic, autopilot) -> docked (the village menu) -> undocking (cinematic) -> idle.
//   Q365: a dock in use ('taken') can be held too: holding -> waiting (in line: a letterboxed time-lapse, the game runs the world faster) -> docking once the dock is free.
// Releasing Interact while holding goes back to the prompt; the offer going away (too fast, out of range) cancels the hold (a dock that is taken meanwhile turns the hold into getting in line, Q365). Skip jumps to the end of a
// cinematic (a declared relocation). A scene change, New game or a teleport calls `abortDock` (idle at once, the pose untouched). From docking start until the
// undocking ends the ship is kinematic: the game does not run the ship physics, it writes the pose this returns.
import { newRun, planEnd, stepRun, type DockFrame, type DockOfferState, type DockOffer, type DockPlan, type PathRun, type PlanFail, type Pose } from './autodock.ts'
import { TUNING } from './tuning.ts'
import type { RepairState } from './lighthouseRepair.ts'
import type { MenuRow } from './uiKit.ts'
import type { TrainOfferState } from './trainDock.ts'
import { moveSel, type VillageRow } from './villageMenu.ts'

export type DockPhase = 'idle' | 'prompt' | 'holding' | 'waiting' | 'docking' | 'docked' | 'undocking'
export interface DockState {
  phase: DockPhase
  /** The offered / chosen dock (valid from 'prompt' on; -1 in idle). */
  vi: number
  slot: number
  /** Seconds Interact has been held (holding). */
  hold: number
  /** Q365: world seconds spent in line (waiting). */
  wait: number
  /** Real seconds the current cinematic (waiting, docking, undocking) has run: at TUNING.cine.max it is forced on. */
  sceneT: number
  /** A failed start needs the button released before another try (and so does the first moment after an undock). */
  latch: boolean
  frame?: DockFrame
  plan?: DockPlan
  run?: PathRun
  /** The letterbox, 0..1 (eased toward 1 while a cinematic plays; the drawing applies smoothstep). */
  bars: number
  /** Q443, waiting only: the boat is moving aside for a ship that cannot leave past it (plan / run are the way), and has moved aside (no second plan). */
  makingWay: boolean
  aside: boolean
}
export const newDock = (): DockState => ({ phase: 'idle', vi: -1, slot: -1, hold: 0, wait: 0, sceneT: 0, latch: false, bars: 0, makingWay: false, aside: false })

export interface DockInput {
  offer: DockOffer | undefined
  /** Interact held (pad Cross, E / Enter, the touch DOCK button), play mode only. */
  holdDown: boolean
  /** A boarding or landing walk is in progress: no new hold. */
  busy: boolean
  skip: boolean
  plan: () => DockPlan | PlanFail
  unplan: () => DockPlan
  /** Undocking only: is the ship's hull clear of other ships at this pose? A skip or a yield timeout moves the ship to the end pose at once, so it waits while a ship lies there (omitted: always clear). */
  endClear?: (pose: { x: number; z: number; heading: number }) => boolean
  blocked: boolean
  ship: { x: number; z: number; heading: number; speed: number }
  dt: number
  /** Q365, waiting only: is the chosen dock free now (no trader berthed in its blocking berths, leaving them or coming in; the ones holding for it give way)? Omitted: no. */
  free?: boolean
  /** Q365, waiting only: the dock's frame, for a line that runs past TUNING.cine.max while the dock is free but no way in can be planned: the ship is put at the moor (a declared relocation, 'timeUp'). Omitted: it waits on. */
  moorFrame?: () => DockFrame | undefined
  /** Q365, waiting only: the world seconds that passed this tick (the time-lapse runs the world faster than `dt`). Omitted: `dt`. */
  worldDt?: number
  /** Q443, waiting only: a ship leaving the dock has been held up by this boat for its whole patience. Only then, and only while in line, is the boat moved (a sailing or parked player never is). */
  inTheWay?: boolean
  /** Q443: the way aside for the boat (autodock.ts `planMakeWay`), or undefined when there is none. */
  makeWay?: () => DockPlan | undefined
}
/** What the player did on a hub menu this tick: moved the selection, chose (select), went back (= to the Undock row), or tapped / clicked row `pick`. */
export interface MenuInput { move: -1 | 0 | 1; select: boolean; back: boolean; pick?: number }

/** One tick of a hub menu's selection (the village menu and the train menu share it): the new selection, and the row that was chosen (`choose`, an index) or refused (`refused`, a disabled row was chosen). `back` goes to the row with id `undockId`. */
export function menuStep(sel: number, rows: readonly MenuRow[], m: MenuInput, undockId = 'undock'): { sel: number; choose?: number; refused?: number } {
  if (m.move !== 0) sel = moveSel(rows, sel, m.move)
  if (m.back) sel = Math.max(0, rows.findIndex((r) => r.id === undockId))
  if (m.select || m.pick !== undefined) {
    const k = m.pick !== undefined ? m.pick : sel, row = rows[k]
    if (m.pick !== undefined && row) sel = k
    if (row?.enabled) return { sel, choose: k }
    if (row) return { sel, refused: k }
  }
  return { sel }
}

/** The letterbox's next value: eased toward 1 while `on` (a cinematic plays), toward 0 otherwise, `barSeconds` for the whole slide. */
export function stepBars(bars: number, on: boolean, dt: number): number {
  return bars + Math.max(-dt / TUNING.dock.barSeconds, Math.min(dt / TUNING.dock.barSeconds, (on ? 1 : 0) - bars))
}

export type DockEvent =
  | { type: 'holdStart' } | { type: 'holdCancel' } | { type: 'planFail'; why: PlanFail }
  | { type: 'dockStart'; vi: number; slot: number; jumped?: Pose } | { type: 'docked'; vi: number; slot: number }
  | { type: 'row'; row: VillageRow['id'] } | { type: 'refused'; row: VillageRow['id'] } | { type: 'undockStart'; jumped?: Pose } | { type: 'undocked'; vx: number; vz: number }
  | { type: 'skipped' } | { type: 'yieldTimeout' }
  | { type: 'makeWay' } | { type: 'madeWay' }
  | { type: 'queueStart'; vi: number; slot: number } | { type: 'queueGiveUp' } | { type: 'queueForce' } | { type: 'timeUp' }
export interface DockPose { x: number; z: number; heading: number; vx: number; vz: number }

export const kinematic = (s: DockState): boolean => s.phase === 'docking' || s.phase === 'docked' || s.phase === 'undocking'
export const cinematic = (s: DockState): boolean => s.phase === 'docking' || s.phase === 'undocking' || s.phase === 'waiting' // (Q365: waiting in line is a letterboxed time-lapse; the ship is NOT kinematic then, it brakes to a stop)

/** Any phase -> idle at once: bars 0, plan and run cleared, the ship stays where it is. */
export function abortDock(s: DockState): void {
  s.phase = 'idle'; s.vi = s.slot = -1; s.hold = 0; s.wait = 0; s.sceneT = 0; s.latch = false; s.frame = undefined; s.plan = undefined; s.run = undefined; s.bars = 0; s.makingWay = s.aside = false
}

/** The pose to save: docking / docked = the moor, undocking = the lead-out point (both still); otherwise the sim pose (the caller then saves the real velocity). */
export function savePose(s: DockState, sim: { x: number; z: number; heading: number }): { x: number; z: number; heading: number; still: boolean } {
  if ((s.phase === 'docking' || s.phase === 'docked') && s.frame) return { ...s.frame.moor, still: true }
  if (s.phase === 'undocking' && s.plan) { const e = planEnd(s.plan); return { x: e.x, z: e.z, heading: e.heading, still: true } }
  return { x: sim.x, z: sim.z, heading: sim.heading, still: false }
}

/** Starts the undocking (the menu's Undock row): the cinematic run out along the lane, only its last TUNING.cine.last seconds (the ship jumps there unless `clear` says a ship lies at that pose: then it plays from the moor). */
export function startUndock(s: DockState, plan: DockPlan, clear: (p: Pose) => boolean = () => true): DockEvent {
  s.phase = 'undocking'; s.plan = plan; s.run = newRun(plan, 0); s.frame = plan.frame; s.sceneT = 0
  const probe = { ...s.run }, jumped = skipToLast(plan, probe, TUNING.cine.last)
  if (jumped && clear(jumped)) { s.run = probe; return { type: 'undockStart', jumped } }
  return { type: 'undockStart' }
}

/** Starts the docking at once (the hold is skipped): the plan runs from the ship's speed. Used by the state machine when the hold is done, and by the test / screenshot hooks. */
export function startDocking(s: DockState, vi: number, slot: number, plan: DockPlan, speed: number): DockEvent {
  s.vi = vi; s.slot = slot; s.hold = 0; s.sceneT = 0; s.makingWay = s.aside = false; s.phase = 'docking'; s.plan = plan; s.frame = plan.frame
  s.run = newRun(plan, Math.max(0, Math.min(TUNING.dock.cruise, speed)))
  const jumped = skipToLast(plan, s.run, TUNING.cine.last) // (Pavel, 2026-11-16: "shorten the docking sequence to 4.5 seconds by only showing the last 4.5 seconds")
  return jumped ? { type: 'dockStart', vi, slot, jumped } : { type: 'dockStart', vi, slot }
}

/** Advances `run` (in place) so that at most `keep` seconds of the manoeuvre are left (the run is timed on a copy first, 1/60 s steps, nothing blocked). Returns the pose the ship jumps to, or undefined when the whole run is already that short. */
export function skipToLast(plan: DockPlan, run: PathRun, keep: number): Pose | undefined {
  const dt = 1 / 60, probe = { ...run }
  let total = 0
  for (let i = 0; i < 60 * 600 && !stepRun(plan, probe, dt, false).done; i++) total += dt
  if (total <= keep + dt) return undefined
  let pose: Pose | undefined
  for (let t = 0; t < total - keep; t += dt) pose = stepRun(plan, run, dt, false).pose
  return pose
}

/** Puts the ship straight into the docked state at `frame` (a scene that starts at the dock menu, the screenshot hook). */
export function dockAt(s: DockState, frame: DockFrame): void {
  s.vi = frame.vi; s.slot = frame.slot; s.hold = 0; s.makingWay = s.aside = false; s.phase = 'docked'; s.frame = frame; s.plan = undefined; s.run = undefined; s.bars = 0
}

export function stepDock(s: DockState, i: DockInput): { pose?: DockPose; events: DockEvent[] } {
  const D = TUNING.dock, ev: DockEvent[] = []
  let pose: DockPose | undefined
  const moorPose = (): DockPose => ({ ...s.frame!.moor, vx: 0, vz: 0 })
  const endDocking = (): void => { s.phase = 'docked'; s.plan = undefined; s.run = undefined; ev.push({ type: 'docked', vi: s.vi, slot: s.slot }) }
  if (!i.holdDown) s.latch = false
  switch (s.phase) {
    case 'idle': case 'prompt': {
      if (!i.offer) { s.phase = 'idle'; s.vi = s.slot = -1; s.hold = 0; break }
      s.phase = 'prompt'; s.vi = i.offer.vi; s.slot = i.offer.slot
      if (i.holdDown && i.offer.state === 'ok' && !i.busy && !s.latch) {
        const p = i.plan()
        if (typeof p === 'string') { ev.push({ type: 'planFail', why: p }); s.latch = true }
        else { s.phase = 'holding'; s.hold = 0; ev.push({ type: 'holdStart' }) }
      } else if (i.holdDown && canQueue(i.offer, i.ship.speed) && !i.busy && !s.latch) { s.phase = 'holding'; s.hold = 0; ev.push({ type: 'holdStart' }) } // Q365: hold to get in line (no plan yet: the way in is planned when the dock is free)
      break
    }
    case 'holding': {
      const o = i.offer
      if (!o || o.vi !== s.vi || o.slot !== s.slot || !(o.state === 'ok' || (canQueue(o, i.ship.speed) && !i.busy)) || !i.holdDown) {
        ev.push({ type: 'holdCancel' }); s.hold = 0
        if (o) { s.phase = 'prompt'; s.vi = o.vi; s.slot = o.slot } else { s.phase = 'idle'; s.vi = s.slot = -1 }
        break
      }
      s.hold += i.dt
      if (s.hold >= D.holdSeconds && o.state === 'taken') { s.hold = 0; s.wait = 0; s.sceneT = 0; s.makingWay = s.aside = false; s.plan = undefined; s.run = undefined; s.phase = 'waiting'; ev.push({ type: 'queueStart', vi: s.vi, slot: s.slot }); break } // Q365: in line
      if (s.hold >= D.holdSeconds) {
        const p = i.plan() // fresh pose
        s.hold = 0
        if (typeof p === 'string') { ev.push({ type: 'planFail', why: p }); s.latch = true; s.phase = 'prompt' }
        else ev.push(startDocking(s, s.vi, s.slot, p, i.ship.speed))
      }
      break
    }
    case 'waiting': { // Q365: in line until the dock is free, then the normal docking (its plan made from where the ship stopped); a plan that fails waits on (a ship may lie in the way), and after queueMax world seconds the player gets the ship back
      s.wait += i.worldDt ?? i.dt
      s.hold = Math.max(0, s.hold - i.dt) // (the hold timer is reused: the next plan try after a failed one, a full plan is costly)
      const before = s.sceneT
      s.sceneT += i.dt
      if (s.makingWay && s.plan && s.run) { // Q443: the boat moves aside for the ship it blocks, at world speed (the line is a time-lapse)
        let r = stepRun(s.plan, s.run, 1 / 60, false)
        for (let k = 1, n = Math.round((i.worldDt ?? i.dt) * 60); k < n && !r.done; k++) r = stepRun(s.plan, s.run, 1 / 60, false)
        pose = { ...r.pose, vx: r.vx, vz: r.vz }
        if (r.done || s.run.blockedT >= D.yieldTimeout) { s.makingWay = false; s.aside = true; s.plan = undefined; s.run = undefined; pose = { ...r.pose, vx: 0, vz: 0 }; ev.push({ type: 'madeWay' }) }
        break
      }
      if (i.inTheWay && !s.aside) {
        const p = i.makeWay?.()
        if (p) { s.plan = p; s.run = newRun(p, 0); s.makingWay = true; ev.push({ type: 'makeWay' }); break }
        s.aside = true // (no way aside: the line goes on as before, the dock's own timeouts clear it)
      }
      if (!i.free && s.sceneT >= TUNING.cine.max && Math.floor(s.sceneT) !== Math.floor(before)) ev.push({ type: 'queueForce' }) // (Pavel, 2026-11-17: taking too long: the game clears the dock, once a second until it is free)
      if (i.free && s.hold <= 0) {
        const p = i.plan()
        if (typeof p !== 'string') { ev.push(startDocking(s, s.vi, s.slot, p, i.ship.speed)); break }
        s.hold = 0.5
        const f = s.sceneT >= TUNING.cine.max ? i.moorFrame?.() : undefined
        if (f) { const bars = s.bars; dockAt(s, f); s.bars = bars; pose = moorPose(); ev.push({ type: 'timeUp' }, { type: 'docked', vi: s.vi, slot: s.slot }); break } // (free but no way in, past the cap: forced to the moor like a skipped docking)
      }
      if (s.wait >= D.queueMax) { s.phase = 'prompt'; s.wait = 0; s.latch = true; s.makingWay = s.aside = false; s.plan = undefined; s.run = undefined; ev.push({ type: 'queueGiveUp' }) }
      break
    }
    case 'docking': {
      const plan = s.plan!, run = s.run!
      if (i.skip) { const e = planEnd(plan); pose = { ...e, vx: 0, vz: 0 }; ev.push({ type: 'skipped' }); endDocking(); break }
      const r = stepRun(plan, run, i.dt, i.blocked)
      pose = { ...r.pose, vx: r.vx, vz: r.vz }
      s.sceneT += i.dt
      if (s.sceneT >= TUNING.cine.max && !r.done) { const e = planEnd(plan); pose = { ...e, vx: 0, vz: 0 }; ev.push({ type: 'timeUp' }); endDocking() } // (TUNING.cine.max: forced to its end like Skip)
      else if (i.blocked && run.blockedT >= D.yieldTimeout) { const e = planEnd(plan); pose = { ...e, vx: 0, vz: 0 }; ev.push({ type: 'yieldTimeout' }); endDocking() }
      else if (r.done) { pose = moorPose(); endDocking() }
      break
    }
    case 'docked': // (the village list is run by the game, src/main.ts runMenu: Q591 slice 3 removed the last press menu here, the sail logo list)
      pose = moorPose()
      break
    case 'undocking': {
      const plan = s.plan!, run = s.run!, last = plan.legs[plan.legs.length - 1]
      const [hx, hz] = plan.frame.out, sp = last?.endSpeed ?? 0
      const finish = (e: { x: number; z: number; heading: number }): void => { pose = { ...e, vx: hx * sp, vz: hz * sp }; ev.push({ type: 'undocked', vx: hx * sp, vz: hz * sp }); s.phase = 'idle'; s.plan = undefined; s.run = undefined; s.latch = true; s.hold = 0; s.vi = s.slot = -1 }
      const endFree = (): boolean => !i.endClear || i.endClear(planEnd(plan)) // (never teleport into a ship's hull: the skip is ignored and the timeout starts again)
      if (i.skip && endFree()) { ev.push({ type: 'skipped' }); finish(planEnd(plan)); break }
      const r = stepRun(plan, run, i.dt, i.blocked)
      pose = { ...r.pose, vx: r.vx, vz: r.vz }
      s.sceneT += i.dt
      if (s.sceneT >= TUNING.cine.max && !r.done && endFree()) { ev.push({ type: 'timeUp' }); finish(planEnd(plan)); break } // (TUNING.cine.max; never into a ship's hull: then it waits on)
      if (i.blocked && run.blockedT >= D.yieldTimeout) { if (endFree()) { ev.push({ type: 'yieldTimeout' }); finish(planEnd(plan)) } else run.blockedT = 0 }
      else if (r.done) finish(r.pose)
      break
    }
  }
  s.bars = stepBars(s.bars, cinematic(s), i.dt)
  return pose ? { pose, events: ev } : { events: ev }
}

/** Q365: can the player get in line for this offer? A dock in use ('taken') while the ship is slow enough to dock. */
export const canQueue = (o: { state: DockOfferState } | undefined, speed: number): boolean => o?.state === 'taken' && speed <= TUNING.dock.offerSpeed

export type InteractOffer = { kind: 'board' | 'dock' | 'land'; state: DockOfferState; count?: number } | { kind: 'train'; state: TrainOfferState } | { kind: 'shout'; state: 'ok' | 'tooFast' } | { kind: 'wreck'; state: 'ok' } | { kind: 'repair'; state: RepairState } | { kind: 'dig' | 'search'; state: 'ok' | 'tooFast' } | { kind: 'quitRace'; state: 'ok' } | undefined
/** What the one Interact button means right now: a stranded traveller in reach beats a dock offer beats a train alongside beats bringing a traveller home (each with its reasons: 'tooFast', 'match', ...). A dock that is only 'taken' (every dock in use) gives way to bringing a traveller home, which is what that tap is for; a dock that cannot be used now gives way to a train that CAN (and a train that cannot gives way to bringing a traveller home) (the ship matching a train's speed is far too fast for the dock anyway). */
export function interactOffer(board: 'ok' | 'tooFast' | undefined, dock: { state: DockOfferState } | undefined, land: { state: 'ok' | 'tooFast'; count: number } | undefined, train?: { state: TrainOfferState }, shout?: { state: 'ok' | 'tooFast' }, pirate?: { wreck?: boolean }, find?: { kind: 'dig' | 'search'; state: 'ok' | 'tooFast' }, repair?: { state: RepairState }): InteractOffer {
  if (board) return { kind: 'board', state: board }
  if (dock && dock.state === 'ok') return { kind: 'dock', state: dock.state }
  if (pirate?.wreck) return { kind: 'wreck', state: 'ok' }
  if (find?.state === 'ok') return { kind: find.kind, state: 'ok' } // (Q440: a half-buried find in reach; after everything else that is offered)
  if (train && (train.state === 'ok' || (!dock && !land))) return { kind: 'train', state: train.state }
  if (dock && !(dock.state === 'taken' && land)) return { kind: 'dock', state: dock.state }
  if (land) return { kind: 'land', state: land.state, count: land.count }
  if (shout) return { kind: 'shout', state: shout.state } // (Q343: a village with no dock; it has no dock offer, so it never competes with one)
  if (repair) return { kind: 'repair', state: repair.state } // (Q769: beside the fallen lighthouse's pieces, far from every village; after the shout)
  if (find) return { kind: find.kind, state: find.state }
  return undefined
}

/** Q624 (Pavel 2026-11-22: "whenever we are dealing with a 'slow down to dock'/'match speed' type of events, mark in blue the speed range on the speedometer that will satisfy the challenge"): the speeds (m/s, lo..hi) at which the offered Interact action's SPEED condition holds, or undefined when the offer has none (a wreck, a busy train (catching up needs no speed), a dock in use by a walk or with no way in).
 *  Take aboard / bring home: up to `stranded.pickupSpeed`; a dock (and getting in line, Q365), a village shout, the fallen lighthouse's unload / rebuild (Q769): up to `dock.offerSpeed`; a find: up to `finds.offerSpeed`; a train: its speed now (`trainSpeed`; cruise unless it slowed for the player, Q650) +- `trainDock.matchSpeed` (its heading must match too: not a speed, not shown). */
export function speedWindow(o: InteractOffer, trainSpeed = TUNING.trains.cruise): { lo: number; hi: number } | undefined {
  if (!o) return undefined
  switch (o.kind) {
    case 'board': case 'land': return o.state === 'ok' || o.state === 'tooFast' ? { lo: 0, hi: TUNING.stranded.pickupSpeed } : undefined
    case 'dock': return o.state === 'ok' || o.state === 'tooFast' || o.state === 'taken' ? { lo: 0, hi: TUNING.dock.offerSpeed } : undefined
    case 'shout': return { lo: 0, hi: TUNING.dock.offerSpeed }
    case 'repair': return o.state === 'unload' || o.state === 'rebuild' || o.state === 'light' || o.state === 'tooFast' ? { lo: 0, hi: TUNING.dock.offerSpeed } : undefined // (no band while lumber or the builder is missing, nor while the keeper must wait for night: no speed would do)
    case 'dig': case 'search': return { lo: 0, hi: TUNING.finds.offerSpeed }
    case 'train': return o.state === 'busy' ? undefined : { lo: Math.max(0, trainSpeed - TUNING.trainDock.matchSpeed), hi: trainSpeed + TUNING.trainDock.matchSpeed } // (Q650: `trainSpeed` = the train's speed now: one that slowed for a T4 is matched at its slower speed)
    default: return undefined
  }
}

/** Pavel, 2026-11-18 ("once the player undocks from a village, they need to leave its bounds and then come back, before they can interact with the village"); toned down 2026-11-23 (Pavel: "can you please remove or tone down the 'must get X meters away from village in order to dock again'? I have to drive quite a ways off right now"):
 *  is the ship still near enough to the village it just left that the village could OFFER something? A village with built docks: within `dockRange` m (the dock offer's range + TUNING.dock.rearmMargin) of any of them; a village with none: within `siteRange` m (the shout range + the margin) of any dock site. While it is, that village offers no dock, shout or bring-home; once it is out, the lock is dropped, and no offer of that village can show at once. (Before: more than 90 m from EVERY dock AND dock site.) */
export function nearVillage(v: { docks: readonly { x: number; z: number }[]; sites: readonly { quay: { x: number; z: number } }[] }, x: number, z: number, dockRange: number, siteRange: number): boolean {
  return v.docks.length ? v.docks.some((d) => Math.hypot(x - d.x, z - d.z) <= dockRange) : v.sites.some((st) => Math.hypot(x - st.quay.x, z - st.quay.z) <= siteRange)
}
