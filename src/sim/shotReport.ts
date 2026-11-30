// What a cannon ball did, in numbers (Pavel 2026-11-20: "did I hit them? how hard? how many points did they lose?"). PURE: no engine, no DOM.
// A landed shot (src/sim/fight.ts `landed` event: the part's points before and after) becomes a ShotReport; balls of one volley (same shooter, target and part, landing within `VOLLEY_WINDOW` s) merge into ONE report so a volley is
// one toast and one log entry; the report's words are `shotText`, and it packs into the event log's two numbers (`packReport` / `unpackReport`, src/sim/eventLog.ts: the single 'fight' group, whose `d` holds the packed lines).
import type { Part } from './battle.ts'
import { shotWords } from '../content/battle.ts'
import type { Shot } from './fightRules.ts'

/** Balls that land within this many seconds of the volley's first are one volley (the cannons' stagger is 0.15 s, the flight times differ by a little more). */
export const VOLLEY_WINDOW = 0.8
export const PART_ORDER: readonly Part[] = ['hull', 'sails', 'gun', 'crew']
/** The effects as bits of `ShotReport.effects`. */
export const EFFECT_BITS = { sailTorn: 1, sailLost: 2, gunSilenced: 4, crewOverboard: 8, fire: 16 } as const

export interface ShotReport {
  /** Who fired: 'you' (the player's side) or 'them'. */
  by: 'you' | 'them'
  part: Part
  /** Balls of the volley, and how many hit / hit hard. */
  balls: number; hits: number; crits: number
  /** The part's points before the first and after the last ball (sails: all sails' points together; guns: guns standing). */
  before: number; after: number
  /** `EFFECT_BITS` of every ball. */
  effects: number
  /** Morale the target lost. */
  moraleLost: number
  /** Q772 S3b: the target is the pirate base: its hull is its Walls (the words say 'walls'). Only present when true. */
  walls?: boolean
}

/** The report of one landed ball. `by`: whose ball it was. */
export function reportOfShot(shot: Shot, by: 'you' | 'them', before: number, after: number, moraleLost: number, walls = false): ShotReport {
  return { by, part: shot.part, balls: 1, hits: shot.hit ? 1 : 0, crits: shot.hit && shot.crit ? 1 : 0, before, after, effects: shot.effect ? EFFECT_BITS[shot.effect] : 0, moraleLost, ...(walls ? { walls: true } : {}) }
}
/** Two reports of the same volley as one (`b` landed after `a`). */
export const mergeReports = (a: ShotReport, b: ShotReport): ShotReport =>
  ({ ...a, balls: a.balls + b.balls, hits: a.hits + b.hits, crits: a.crits + b.crits, after: b.after, effects: a.effects | b.effects, moraleLost: a.moraleLost + b.moraleLost })

/** The volleys landing now: balls are added as they land and a volley is handed out once its window has passed (or at `force`: the fight is over). */
export interface VolleyBuffer { open: { key: string; at: number; report: ShotReport }[] }
export const newVolleys = (): VolleyBuffer => ({ open: [] })
export function addLanded(buf: VolleyBuffer, key: string, report: ShotReport, t: number): void {
  const v = buf.open.find((o) => o.key === key && t - o.at <= VOLLEY_WINDOW)
  if (v) v.report = mergeReports(v.report, report)
  else buf.open.push({ key, at: t, report })
}
/** The volleys whose window is over at time `t` (all of them with `force`), oldest first; they leave the buffer. */
export function takeVolleys(buf: VolleyBuffer, t: number, force = false): ShotReport[] {
  const done = buf.open.filter((o) => force || t - o.at > VOLLEY_WINDOW)
  buf.open = buf.open.filter((o) => !done.includes(o))
  return done.map((o) => o.report)
}

const PART_WORD = { hull: 'partHull', sails: 'partSails', gun: 'partGun', crew: 'partCrew' } as const
/** The words of a report: "Hit! Their hull -3 (10 → 7)", "Heavy hit 2 of 3! Their hull -5 (7 → 2) Fire!", "They missed your sails". */
export function shotText(r: ShotReport): string {
  const you = r.by === 'you', many = r.balls > 1, part = shotWords(r.walls && r.part === 'hull' ? 'partWalls' : PART_WORD[r.part]), d = Math.max(0, r.before - r.after)
  const v = { part, n: r.balls, h: r.hits, d, a: r.before, b: r.after, m: r.moraleLost }
  if (r.hits === 0) return shotWords(`${you ? 'you' : 'them'}Miss${many ? 'Many' : ''}` as 'youMiss', v)
  if (!you && r.part === 'crew' && d === 0 && !r.effects && r.moraleLost > 0) return shotWords('themCaptain', v) // (Q608: the captain stays aboard: the crew hit cost morale instead)
  if (d === 0 && !r.effects) return shotWords(you ? 'youNoEffect' : 'themNoEffect', v)
  const lead = shotWords(you ? (r.crits ? 'leadYouCrit' : 'leadYou') : (r.crits ? 'leadThemCrit' : 'leadThem'))
  let s = shotWords(`${you ? 'you' : 'them'}Hit${many ? 'Many' : ''}` as 'youHit', { ...v, lead, hard: !you && r.crits ? shotWords('hardTail') : '' })
  if (r.effects & EFFECT_BITS.sailLost) s += shotWords('sailGone')
  if (r.part === 'crew' && r.moraleLost > 0) s += shotWords('moraleLost', v)
  if (r.effects & EFFECT_BITS.fire) s += shotWords('fire')
  return s
}

// ---------- the log's numbers ----------
// n = part (2 bits) | hits << 2 | balls << 6 (4 bits each) | crit << 10 | effects << 11 (5 bits) | morale << 16 (6 bits); of = before * 1000 + after (each capped 0..999).
const c = (x: number, hi: number): number => Math.max(0, Math.min(hi, Math.round(x)))
export function packReport(r: ShotReport): { n: number; of: number } {
  return { n: PART_ORDER.indexOf(r.part) | c(r.hits, 15) << 2 | c(r.balls, 15) << 6 | (r.crits > 0 ? 1 : 0) << 10 | r.effects << 11 | c(r.moraleLost, 63) << 16 | (r.walls ? 1 : 0) << 22, of: c(r.before, 999) * 1000 + c(r.after, 999) }
}
export function unpackReport(by: 'you' | 'them', n: number, of: number): ShotReport {
  const hits = n >> 2 & 15
  return { by, part: PART_ORDER[n & 3]!, hits, balls: Math.max(1, n >> 6 & 15), crits: n >> 10 & 1, before: Math.floor(of / 1000), after: of % 1000, effects: n >> 11 & 31, moraleLost: n >> 16 & 63, ...(n >> 22 & 1 ? { walls: true } : {}) }
}

// ---------- the other actions (Brace, Patch, Hail) ----------
/** What an act line of the 'fight' group says (its `d`): */
export const ACTS = ['braceYou', 'braceThem', 'patchYou', 'patchThem', 'hailRefused', 'hailWon', 'strip'] as const
export type ActId = typeof ACTS[number]
/** `a` / `b`: hull before / after a Patch; `pct`: the hail's chance. */
export function actText(id: ActId, v: { a?: number; b?: number; pct?: number } = {}): string {
  const d = (v.b ?? 0) - (v.a ?? 0)
  return shotWords(id === 'braceYou' ? 'youBrace' : id === 'braceThem' ? 'themBrace' : id === 'patchYou' ? 'youPatch' : id === 'patchThem' ? 'themPatch' : id === 'hailRefused' ? 'hailRefused' : id === 'strip' ? 'youStrip' : 'hailWon', { a: v.a, b: v.b, d, pct: Math.round(v.pct ?? 0) })
}

// ---------- a fight as ONE log entry (a battle group; Pavel 2026-11-20: "group fights under a single battle group, so we don't have to see individual hits in the history") ----------
/** Most single volleys / actions kept inside one group (the oldest are dropped; the totals still count them all): a save stays small (3 numbers each). */
export const GROUP_ITEMS_MAX = 40
/** The group's outcome while the fight goes on; the finished ones are the indices of `OUTCOME_IDS` (src/sim/eventLog.ts). */
export const OUTCOME_ONGOING = 6
export interface GroupItem { /** 0 = a volley of yours, 1 = a pirate's volley, 2 = an action (Brace, Patch, Hail). */ t: 0 | 1 | 2; n: number; of: number }
export interface FightGroup {
  outcome: number
  /** Cannon balls fired / that hit, by you and by them (every ball, also past the kept items). */
  youBalls: number; youHits: number; themBalls: number; themHits: number
  /** The pirate's and your hull points when the fight began and now. */
  theirHull0: number; theirHull: number; yourHull0: number; yourHull: number
  /** Q772 S3b: the foe is the pirate base: its hull is its Walls (the summary line says so). Packed as +1000 on the two foe numbers. */
  walls?: boolean
  items: GroupItem[]
}
export const newGroup = (theirHull: number, yourHull: number, walls = false): FightGroup => ({ outcome: OUTCOME_ONGOING, youBalls: 0, youHits: 0, themBalls: 0, themHits: 0, theirHull0: theirHull, theirHull, yourHull0: yourHull, yourHull, ...(walls ? { walls: true } : {}), items: [] })
const keep = (g: FightGroup, it: GroupItem): void => { g.items.push(it); if (g.items.length > GROUP_ITEMS_MAX) g.items.splice(0, g.items.length - GROUP_ITEMS_MAX) }
export function groupAddShot(g: FightGroup, r: ShotReport): void {
  if (r.by === 'you') { g.youBalls += r.balls; g.youHits += r.hits } else { g.themBalls += r.balls; g.themHits += r.hits }
  const p = packReport(r); keep(g, { t: r.by === 'you' ? 0 : 1, n: p.n, of: p.of })
}
export function groupAddAct(g: FightGroup, id: ActId, of: number): void { keep(g, { t: 2, n: ACTS.indexOf(id), of }) }
/** The flat numbers saved in the log entry's `d`: the header (nine) then three per item. */
export const packGroup = (g: FightGroup): number[] => [g.outcome, g.youBalls, g.youHits, g.themBalls, g.themHits, g.theirHull0 + (g.walls ? 1000 : 0), g.theirHull + (g.walls ? 1000 : 0), g.yourHull0, g.yourHull, ...g.items.flatMap((i) => [i.t, i.n, i.of])]
/** Undoes `packGroup`; undefined for numbers that are not a group's. */
export function unpackGroup(d: readonly number[] | undefined): FightGroup | undefined {
  if (!d || d.length < 9 || (d.length - 9) % 3 !== 0 || d.some((x) => !Number.isInteger(x) || x < 0)) return undefined
  const items: GroupItem[] = []
  for (let i = 9; i < d.length; i += 3) { if (d[i]! > 2) return undefined; items.push({ t: d[i] as 0 | 1 | 2, n: d[i + 1]!, of: d[i + 2]! }) }
  const walls = d[5]! >= 1000 // (Q772 S3b: the base's walls: +1000 on both foe numbers)
  return { outcome: d[0]!, youBalls: d[1]!, youHits: d[2]!, themBalls: d[3]!, themHits: d[4]!, theirHull0: d[5]! % 1000, theirHull: d[6]! % 1000, yourHull0: d[7]!, yourHull: d[8]!, ...(walls ? { walls: true } : {}), items }
}
/** One kept item's line ("Hit! Their hull -3 (10 → 7)"). */
export function groupItemLine(i: GroupItem): string {
  if (i.t === 2) { const id = ACTS[i.n] ?? 'braceYou'; return actText(id, id.startsWith('patch') || id === 'strip' ? { a: Math.floor(i.of / 1000), b: i.of % 1000 } : { pct: i.of }) }
  return shotText(unpackReport(i.t === 0 ? 'you' : 'them', i.n, i.of))
}
/** The two summary lines shown when a group is opened: the balls, and the hulls. */
export const groupSummaryLines = (g: FightGroup): string[] => [
  shotWords('groupBalls', { yh: g.youHits, yn: g.youBalls, th: g.themHits, tn: g.themBalls }),
  shotWords(g.walls ? 'groupWalls' : 'groupHulls', { ta: g.theirHull0, tb: g.theirHull, ya: g.yourHull0, yb: g.yourHull }),
]
