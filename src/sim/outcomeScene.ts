// Q395 (Pavel, 2026-11-17: "when the fight is over, do a cinematic that clearly states the outcome, especially if the player loses the fight and wakes up in the nearest village, without their wonderful ship,
// and all their crew have scattered to the wind"): the scene after a Standoff in the world, as a pure state machine. A scene is a list of BEATS (a big line, a smaller one under it). The first `dark`
// beats play over a black screen (a loss: the black fades in, the lines come one after another, then the world changes: `wake`), the rest over the world (the black fades out on the wake). Each beat stays up
// for its length and can be skipped one at a time ('beat': Cross / Enter / E / Space, a tap, a click) or all at once ('all': Circle / Backspace, the SKIP button). Drawn in the style of the arrival tour's
// title (src/sim/arrivalTour.ts titleAlpha: big white letters with a dark outline); src/main.ts steps and draws it. The words are in src/content/outcome.ts.
import { TUNING } from './tuning.ts'
/** How a finished fight's outcome screen closes: one button (Continue), or Take their cargo / Let them go. */
export type Ending = 'continue' | 'loot'
import { joinVillages, outcomeText } from '../content/outcome.ts'

export interface OutBeat { text: string; sub?: string }
export interface OutScene {
  beats: readonly OutBeat[]
  /** How many leading beats play over the black (a loss: the screen is black, the world changes after them). */
  dark: number
  /** The beat on and the seconds into it (negative: the black is still fading in). */
  i: number
  t: number
  /** Seconds since the scene began, and since the world changed (undefined until then). */
  clock: number
  woke: number | undefined
}

export const newOutScene = (beats: readonly OutBeat[], dark = 0): OutScene => ({ beats, dark: Math.min(dark, beats.length), i: 0, t: dark > 0 ? -TUNING.pirates.fade.out * 0.7 : 0, clock: 0, woke: dark > 0 ? undefined : 0 })

/** How long beat `i` stays up. */
export const beatLength = (s: Pick<OutScene, 'dark'>, i: number): number => (s.dark > 0 && i < s.dark ? TUNING.pirates.scene.beat : s.dark > 0 ? TUNING.pirates.scene.wake : TUNING.pirates.scene.win)

export type SceneSkip = 'beat' | 'all' | undefined

/**
 * One tick. `wake` is true on the tick the world must change (the loss's last black beat ended, or everything was skipped): the caller moves the player to the village then. `done`: the scene is over.
 * 'beat' ends the beat on (a black beat that was still fading in is shown at once); 'all' ends the scene (waking first when it had not).
 */
export function stepOutcome(s: OutScene, dt: number, skip: SceneSkip): { wake: boolean; done: boolean } {
  if (s.clock < TUNING.pirates.scene.debounce) skip = undefined // (the press that closed the outcome screen is the same press: it must not skip the first line)
  s.clock += dt
  let wake = false
  const advance = (): boolean => { // the beat on is over: true when the scene is
    s.i++
    s.t = 0
    if (s.dark > 0 && s.i === s.dark && s.woke === undefined) { s.woke = 0; wake = true }
    return s.i >= s.beats.length
  }
  if (skip === 'all') {
    if (s.woke === undefined) { s.woke = 0; wake = true }
    s.i = s.beats.length
    return { wake, done: true }
  }
  if (s.woke !== undefined) s.woke += dt
  if (skip === 'beat') {
    if (s.t < 0) s.t = 0 // (the first line comes up now)
    else if (advance()) return { wake, done: true }
    return { wake, done: false }
  }
  s.t += dt
  if (s.t >= beatLength(s, s.i) && advance()) return { wake, done: true }
  return { wake, done: false }
}

/** The text's opacity (0..1) in the beat on: fades in and out over TUNING.pirates.scene.fadeText (the last beat of a scene stays until its end, then fades). */
export function beatAlpha(s: OutScene): number {
  if (s.i >= s.beats.length || s.t < 0) return 0
  const F = TUNING.pirates.scene.fadeText, L = beatLength(s, s.i)
  return Math.max(0, Math.min(1, s.t / F, (L - s.t) / F))
}

/** The black over the screen (0..1): fades in over TUNING.pirates.fade.out at the start of a loss, stays until the world changes, then goes over `fade.in`. 0 for a scene without dark beats. */
export function sceneBlack(s: OutScene): number {
  if (s.dark <= 0) return 0
  const F = TUNING.pirates.fade, k = (u: number): number => { const c = Math.max(0, Math.min(1, u)); return c * c * (3 - 2 * c) }
  if (s.woke === undefined) return k(s.clock / F.out)
  return 1 - k(s.woke / F.in)
}

/** How the outcome of a fight reads, for the choice of beats (src/sim/fightSave.ts settleAll: the pirate's fate). */
export type SceneKind = 'sunk' | 'robbed' | 'cargoFull' | 'spared' | 'noCargo' | 'drawn' | 'yielded'

/** Which kind of win / draw scene a finished fight plays: sunk, a surrender (took the cargo - or could not: the hold was full -, let them go, or they had none), a draw. `ending` and `choice` as in encounter.ts. */
export function sceneKindOf(pirate: 'sunk' | 'robbed' | 'spared' | 'drawn' | 'won', ending: Ending, choice: 'take' | 'letgo' | undefined, took: boolean): SceneKind | undefined {
  if (pirate === 'sunk') return 'sunk'
  if (pirate === 'drawn') return 'drawn'
  if (pirate === 'robbed') return took ? 'robbed' : 'cargoFull'
  if (pirate === 'spared') return ending === 'loot' || choice === 'letgo' ? 'spared' : 'noCargo'
  return undefined
}

/** The beats of a win or draw scene (`n` = the timber taken, `mend` = the hull points the stores mended). */
export function winBeats(kind: SceneKind, n = 0, mend?: { a: number; b: number; d: number }): OutBeat[] {
  switch (kind) {
    case 'sunk': return [{ text: outcomeText('sunk'), sub: outcomeText('sunkSub') }]
    case 'robbed': return [{ text: outcomeText('surrender'), sub: mend ? outcomeText('robbedMendSub', { n, ...mend }) : outcomeText('robbedSub', { n }) }] // (Q525: `mend` = the hull the pirate's stores patched)
    case 'cargoFull': return [{ text: outcomeText('surrender'), sub: mend ? outcomeText('fullMendSub', mend) : outcomeText('fullSub') }] // (Pavel 2026-11-20: a full hold leaves their lumber on the sand by the hulk; the stores still patch the hull)
    case 'spared': return [{ text: outcomeText('surrender'), sub: outcomeText('sparedSub') }]
    case 'noCargo': return [{ text: outcomeText('surrender'), sub: outcomeText('noCargoSub') }]
    case 'drawn': return [{ text: outcomeText('drawn'), sub: outcomeText('drawnSub') }]
    case 'yielded': return [{ text: outcomeText('yielded'), sub: n > 0 ? outcomeText('yieldedSub', { n }) : outcomeText('yieldedNone') }] // (`n` = the coins taken)
  }
}

/** Q758: the beats of a ship swallowed by a rift: one over the black (the abyss swallowed you / spat you back), then the wake (in `village`, or beside the rift when it is undefined; the hull's point only when one was really lost). `dark` is 1. */
export function swallowBeats(village: string | undefined, hurt: boolean): OutBeat[] {
  return [
    { text: outcomeText('swallowed'), sub: outcomeText('swallowedSub') },
    { text: village === undefined ? outcomeText('swallowWakeRift') : outcomeText('swallowWake', { village }), ...(hurt ? { sub: outcomeText('swallowHurt') } : {}) },
  ]
}

/** What the loss's summary line says: `at` = the names of the villages people wait at (the first two are named), `pickedUp` / `lost` as in scatter.ts. */
export interface LossInfo { /** Q769 / Q770: the characters who were aboard (the lighthouse builder, the retired keeper) and go home (name and village each): one last beat each says so (the first replaces "You were alone aboard", which they would make untrue). */ home?: { name: string; village: string }[]; /** Q750: coins a ship of the pirate line took (the price of a full repair of the sunk hull; 0 or none = nothing). */ coins?: number; hadTimber: boolean; /** Q662 slice 3: supplies were aboard. */ hadGoods?: boolean; village: string; pickedUp: number; lost: number; at: readonly string[] }

/** The beats of a loss: over the black the sinking, the cargo (only with cargo or a fine) and (Q608: only with travellers aboard) the scattering, then at the village (the wake, where everyone is). The beats over the black are `dark` (`lossDarkBeats`). */
export function lossBeats(i: LossInfo): OutBeat[] {
  const villages = joinVillages(i.at)
  const home: OutBeat[] = (i.home ?? []).map((h) => ({ text: outcomeText('goneHome', h) }))
  const summary: OutBeat | undefined = alone(i)
    ? home.length ? undefined : { text: outcomeText('nobodyAboard') }
    : { text: i.pickedUp ? outcomeText('foundSome', { n: i.pickedUp, villages }) : outcomeText('foundNone'), sub: i.lost ? outcomeText('lostSome', { m: i.lost }) : outcomeText('lostNone') }
  return [
    { text: outcomeText('lostOverrun') },
    ...(cargoBeat(i) ? [{ text: outcomeText(i.hadTimber && i.hadGoods ? 'lostBoth' : i.hadGoods ? 'lostGoods' : i.hadTimber ? 'lostTimber' : 'lostNoTimber'), ...(i.coins ? { sub: outcomeText('lostCoins', { n: i.coins }) } : {}) }] : []),
    ...(alone(i) ? [] : [{ text: outcomeText('lostScattered') }]),
    { text: outcomeText('wake', { village: i.village }), sub: outcomeText('wakeSub') },
    ...(summary ? [summary] : []),
    ...home,
  ]
}
/** The most dark beats a loss has (the sinking, the cargo, the scattering). */
export const LOSS_DARK_BEATS = 3
const alone = (i: Pick<LossInfo, 'pickedUp' | 'lost'>): boolean => i.pickedUp + i.lost === 0
/** Pavel 2026-11-28 ("just that the boat sunk"): the cargo beat shows only when something went down with the ship or coins were lost; an empty hold and no fine says nothing. */
const cargoBeat = (i: Pick<LossInfo, 'hadTimber' | 'hadGoods' | 'coins'>): boolean => i.hadTimber || !!i.hadGoods || !!i.coins
/** Q608: how many beats of `lossBeats(i)` are over the black: the sinking, the cargo (only with cargo or a fine) and the scattering (only with travellers aboard): 1..3. */
export const lossDarkBeats = (i: Pick<LossInfo, 'pickedUp' | 'lost' | 'hadTimber' | 'hadGoods' | 'coins'>): number => LOSS_DARK_BEATS - (alone(i) ? 1 : 0) - (cargoBeat(i) ? 0 : 1)
