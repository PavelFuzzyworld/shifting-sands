// The conversation engine (Q469 / Q470, Pavel 2026-11-19): a person on the left, their lines typing out, then the player's reply. PURE: no engine, no DOM, no text (src/content/talk.ts
// has the words, src/sim/talks.ts builds the Talks); src/ui/conversation.ts draws a TalkState and src/main.ts feeds it the controls.
//
// A Talk is a graph of nodes. A node = who speaks (a role of the village's people), their lines (each a string, typed out one after another) and up to FOUR player choices. A choice either goes
// to another node (`to`) or ends the talk, optionally with an `act`: a word the game turns into something that happens (a coin reward, a quest step, a village menu category). Later phases
// reuse exactly this: several nodes, 2..4 choices, `act` results.
// Q591 slice 8: ONE reply is a press (Cross picks it); 2..4 replies are a LIST in the panel (`replySpec`: the shared menu core, src/sim/menuList.ts, run by src/main.ts: the D-pad steps, Cross chooses, a greyed
// reply is refused), which answers with `pick`. Q679 (Pavel 2026-11-24): a reply is a single press; only one marked `hold` (a commitment) is held 0.6 s.
//
// Controls: `confirm` (Cross / Enter / click / tap) finishes the line being typed, else goes to the next line, after the last line to the reply; with ONE choice it picks it.
// `skip` (Circle / Backspace / the SKIP button) shows the rest of this talk's text at once: lines then appear whole, but never go by on their own and never answer for the player.
// `pick` (an index) chooses one of 2..4 choices (the reply hold list); a disabled choice is refused, not picked.
import type { MenuSpec } from './menuList.ts'
import type { SpeakerRole } from './speakers.ts'
import { TUNING } from './tuning.ts'

export const MAX_CHOICES = 4

export interface TalkChoice {
  id: string
  label: string
  /** The node to go on to; without it (and with or without an `act`) the talk ends with this choice. */
  to?: string
  /** What the game does when the talk ends with this choice (an id the game knows). */
  act?: string
  /** Default true; false = shown greyed, cannot be picked. */
  enabled?: boolean
  /** The small note beside a greyed choice. */
  note?: string
  /** Q679: a reply that COMMITS to something (accepts a quest, spends coins) is HELD in a 2..4 reply list; every other reply is a press. */
  hold?: boolean
}
export interface TalkNode {
  id: string
  /** Who speaks: a role of the village `vi`'s people (src/sim/speakers.ts). `title` overrides the plate's title (a traveller, a stranger). */
  speaker: { role: SpeakerRole; vi: number; title?: string }
  lines: readonly string[]
  choices: readonly TalkChoice[]
  /** Q549: a plain MESSAGE (no speaker window: the panel alone, centred); `speaker` still names the village it belongs to. */
  message?: boolean
}
export interface Talk { start: string; nodes: Readonly<Record<string, TalkNode>> }

export type TalkPhase = 'typing' | 'read' | 'choose'
export interface TalkState {
  talk: Talk
  node: string
  line: number
  /** Characters of the current line shown so far (fractional: the typing clock). */
  shown: number
  /** Circle was pressed: the rest of this talk's text appears at once (still one press per line). */
  fast: boolean
  phase: TalkPhase
}
export interface TalkInput { confirm: boolean; skip: boolean; pick?: number }
export interface TalkResult {
  /** The talk ended: the choice that ended it (undefined: the last node had no choices) and its act. */
  done?: { choice?: TalkChoice; act?: string }
  /** How many characters appeared this step (for the typing blips). */
  typed: number
  /** A disabled choice was picked (a refusal sound). */
  refused?: boolean
}

export const nodeOf = (s: TalkState): TalkNode => s.talk.nodes[s.node]!
/** The line being shown (empty when the node has none). */
export const lineOf = (s: TalkState): string => nodeOf(s).lines[s.line] ?? ''
/** The part of the current line shown now. */
export const shownText = (s: TalkState): string => lineOf(s).slice(0, Math.floor(s.shown))

/** Q591 slice 8: the reply HOLD LIST of the node at its reply, when it has 2..4 choices (one reply stays a press: Cross picks it, no menu); undefined otherwise. Row ids = choice ids, in order (the row picked = `pick`). Circle does nothing (it is show all). */
export function replySpec(s: TalkState): MenuSpec | undefined {
  const n = nodeOf(s)
  if (s.phase !== 'choose' || n.choices.length < 2) return undefined
  return { id: `talk:${n.id}`, rows: n.choices.map((c) => ({ id: c.id, label: c.label, enabled: c.enabled !== false, ...(c.note !== undefined ? { note: c.note } : {}), choose: c.hold ? ('hold' as const) : ('press' as const) })), choose: 'press', circle: 'none', limit: MAX_CHOICES }
}

export function newTalk(talk: Talk): TalkState {
  const s: TalkState = { talk, node: talk.start, line: 0, shown: 0, fast: false, phase: 'typing' }
  enter(s, talk.start)
  return s
}
/** Validates a Talk: its start and every `to` exist, at most four choices a node, ids unique. Returns the problems (empty = fine); the tests run it over every Talk the game builds. */
export function talkProblems(t: Talk): string[] {
  const out: string[] = []
  if (!t.nodes[t.start]) out.push(`start ${t.start} missing`)
  for (const [id, n] of Object.entries(t.nodes)) {
    if (n.id !== id) out.push(`node ${id} has id ${n.id}`)
    if (n.choices.length > MAX_CHOICES) out.push(`node ${id} has ${n.choices.length} choices`)
    if (new Set(n.choices.map((c) => c.id)).size !== n.choices.length) out.push(`node ${id} repeats a choice id`)
    for (const c of n.choices) if (c.to !== undefined && !t.nodes[c.to]) out.push(`choice ${id}/${c.id} goes to missing ${c.to}`)
  }
  return out
}

function enter(s: TalkState, node: string): void {
  s.node = node; s.line = 0; s.shown = 0; s.phase = 'typing'
  settle(s)
}
/** A line that has nothing to type (empty, or fast mode) is shown whole at once; a node without lines goes straight to the reply. */
function settle(s: TalkState): void {
  const n = nodeOf(s)
  if (n.lines.length === 0) { s.phase = 'choose'; return }
  if (s.phase === 'typing' && (s.fast || lineOf(s).length === 0)) { s.shown = lineOf(s).length; s.phase = 'read' }
}

/** Is `skip` (show all) offered now? Only while a line is still typing and the talk is not in fast mode yet (Q488, Pavel 2026-11-20: "keep, hide when useless"). The footers show it only then, and stepTalk IGNORES a skip at any other time, so what is shown and what it does always agree (before, a skip on a line already shown whole silently switched the later lines to fast mode). */
export const canShowAll = (s: TalkState): boolean => s.phase === 'typing' && !s.fast

/** One step of dt seconds. */
export function stepTalk(s: TalkState, inp: TalkInput, dt: number): TalkResult {
  const res: TalkResult = { typed: 0 }
  if (inp.skip && canShowAll(s)) { s.fast = true; settle(s); return res } // (the step that shows the rest of the text does nothing else: a Cross in the same step must not also skip the line)
  const n = nodeOf(s)
  if (s.phase === 'typing') {
    const len = lineOf(s).length, before = Math.floor(s.shown)
    if (inp.confirm) s.shown = len
    else s.shown = Math.min(len, s.shown + TUNING.talk.cps * dt)
    res.typed = Math.floor(s.shown) - before
    if (s.shown >= len) s.phase = 'read'
    return res
  }
  if (s.phase === 'read') {
    if (inp.confirm) {
      if (s.line + 1 < n.lines.length) { s.line++; s.shown = 0; s.phase = 'typing'; settle(s) }
      else s.phase = 'choose'
    }
    return res
  }
  // choose
  if (n.choices.length === 0) { if (inp.confirm) res.done = {}; return res }
  const k = inp.pick !== undefined ? inp.pick : n.choices.length === 1 && inp.confirm ? 0 : -1
  const c = n.choices[k]
  if (!c) return res
  if (c.enabled === false) { res.refused = true; return res }
  if (c.to !== undefined) { enter(s, c.to); return res }
  res.done = { choice: c, ...(c.act !== undefined ? { act: c.act } : {}) }
  return res
}
