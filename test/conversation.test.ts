// Q469 / Q470: the conversation engine, the welcome talk, its layout and its controls.
import { describe, expect, it } from 'vitest'
import { decide, type Ctl } from '../src/input/controlMode.ts'
import { newTouch, pointerDown, pointerUp, consumeTouch, setTouchMode, touchLayout, menuSafe } from '../src/input/touch.ts'
import { PAD_CONTROLS, PAD_TALK_CONTROLS, TOUCH_CONTROLS, talkFooter } from '../src/input/bindings.ts'
import { decodeDockProgress, encodeDockProgress, markVisited, newDockProgress } from '../src/sim/dockProgress.ts'
import { canShowAll, lineOf, newTalk, nodeOf, replySpec, shownText, stepTalk, talkProblems, type Talk } from '../src/sim/conversation.ts'
import { menuProblems, newMenu, stepMenu } from '../src/sim/menuList.ts'
import { talkLayout, textRoom } from '../src/sim/talkLayout.ts'
import { choicesTestTalk, welcomeTalk } from '../src/sim/talks.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { TALK_TEXT } from '../src/content/talk.ts'

const no = { confirm: false, skip: false }
const speaker = { role: 'mayor' as const, vi: 1 }
const two: Talk = {
  start: 'a',
  nodes: {
    a: { id: 'a', speaker, lines: ['Hello there.', 'Second line.'], choices: [{ id: 'go', label: 'Go on', to: 'b' }] },
    b: { id: 'b', speaker, lines: ['Pick one.'], choices: [{ id: 'x', label: 'X', act: 'actX' }, { id: 'y', label: 'Y', enabled: false, note: 'no' }, { id: 'z', label: 'Z' }] },
  },
}
/** Runs the talk with confirm presses until it is at `phase` (guards against loops). */
const until = (s: ReturnType<typeof newTalk>, phase: string): void => { for (let i = 0; i < 20 && s.phase !== phase; i++) stepTalk(s, { confirm: true, skip: false }, 1 / 60) }

describe('conversation engine', () => {
  it('types TUNING.talk.cps characters a second', () => {
    const s = newTalk(two)
    expect(shownText(s)).toBe('')
    let typed = 0
    for (let i = 0; i < 12; i++) typed += stepTalk(s, no, 1 / 60).typed // 0.2 s
    expect(typed).toBe(Math.floor(TUNING.talk.cps * 0.2))
    expect(shownText(s)).toBe(lineOf(s).slice(0, typed))
    expect(s.phase).toBe('typing')
    for (let i = 0; i < 60; i++) stepTalk(s, no, 1 / 60)
    expect(shownText(s)).toBe('Hello there.')
    expect(s.phase).toBe('read') // a finished line waits for the player: it never moves on by itself
    for (let i = 0; i < 600; i++) stepTalk(s, no, 1 / 60)
    expect(s.line).toBe(0)
  })
  it('Cross finishes the line being typed, then goes to the next line, then to the reply', () => {
    const s = newTalk(two)
    stepTalk(s, no, 1 / 60)
    stepTalk(s, { confirm: true, skip: false }, 1 / 60)
    expect(s.phase).toBe('read'); expect(shownText(s)).toBe('Hello there.'); expect(s.line).toBe(0) // the press that finished the line did not also advance
    stepTalk(s, { confirm: true, skip: false }, 1 / 60)
    expect(s.line).toBe(1); expect(s.phase).toBe('typing'); expect(shownText(s)).toBe('')
    stepTalk(s, { confirm: true, skip: false }, 1 / 60)
    expect(shownText(s)).toBe('Second line.')
    stepTalk(s, { confirm: true, skip: false }, 1 / 60)
    expect(s.phase).toBe('choose')
  })
  it('Circle shows the rest of the talk\'s text at once but never skips a line or the reply', () => {
    const s = newTalk(two)
    stepTalk(s, { confirm: false, skip: true }, 1 / 60)
    expect(s.fast).toBe(true); expect(s.phase).toBe('read'); expect(shownText(s)).toBe('Hello there.'); expect(s.line).toBe(0)
    stepTalk(s, { confirm: true, skip: false }, 1 / 60)
    expect(s.line).toBe(1); expect(s.phase).toBe('read'); expect(shownText(s)).toBe('Second line.') // the next line is whole at once, and waits
    stepTalk(s, { confirm: true, skip: false }, 1 / 60)
    expect(s.phase).toBe('choose') // the reply is still the player's
    const r = stepTalk(s, no, 1)
    expect(r.done).toBeUndefined()
  })
  it('Circle and Cross in the same step: the text shows whole, the line is not skipped', () => {
    const s = newTalk(two)
    stepTalk(s, { confirm: true, skip: true }, 1 / 60)
    expect(s.fast).toBe(true); expect(s.line).toBe(0); expect(s.phase).toBe('read'); expect(shownText(s)).toBe('Hello there.')
  })
  it('one choice: Cross picks it; `to` jumps to another node; fast stays on in the next node', () => {
    const s = newTalk(two)
    s.fast = true; until(s, 'choose')
    expect(s.node).toBe('a')
    const r = stepTalk(s, { confirm: true, skip: false }, 1 / 60)
    expect(r.done).toBeUndefined(); expect(s.node).toBe('b'); expect(s.line).toBe(0); expect(s.fast).toBe(true); expect(s.phase).toBe('read')
    expect(nodeOf(s).choices).toHaveLength(3)
  })
  it('several choices: Cross picks nothing; pick picks by index; a disabled one is refused; an act ends the talk with it', () => {
    const s = newTalk(two)
    s.fast = true; s.node = 'b'; s.line = 0; s.phase = 'choose'
    expect(stepTalk(s, { confirm: true, skip: false }, 1 / 60).done).toBeUndefined()
    const refused = stepTalk(s, { confirm: false, skip: false, pick: 1 }, 1 / 60)
    expect(refused).toMatchObject({ refused: true }); expect(refused.done).toBeUndefined()
    expect(stepTalk(s, { confirm: false, skip: false, pick: 0 }, 1 / 60).done).toMatchObject({ act: 'actX', choice: { id: 'x' } })
    expect(stepTalk(s, { confirm: false, skip: false, pick: 2 }, 1 / 60).done).toEqual({ choice: { id: 'z', label: 'Z' } })
    expect(stepTalk(s, { confirm: false, skip: false, pick: 3 }, 1 / 60).done).toBeUndefined() // no such choice
  })
  it('a node without lines goes straight to its reply; a node without choices ends on Cross', () => {
    const t: Talk = { start: 'n', nodes: { n: { id: 'n', speaker, lines: [], choices: [{ id: 'k', label: 'K' }] }, m: { id: 'm', speaker, lines: ['Bye.'], choices: [] } } }
    expect(newTalk(t).phase).toBe('choose')
    const s = newTalk({ ...t, start: 'm' }); until(s, 'choose')
    expect(stepTalk(s, no, 1 / 60).done).toBeUndefined()
    expect(stepTalk(s, { confirm: true, skip: false }, 1 / 60).done).toEqual({})
  })
  it('checks a Talk: missing start / target, more than four choices, repeated ids', () => {
    expect(talkProblems(two)).toEqual([])
    expect(talkProblems({ start: 'q', nodes: {} })).toHaveLength(1)
    expect(talkProblems({ start: 'a', nodes: { a: { id: 'a', speaker, lines: [], choices: [{ id: 'x', label: '', to: 'nope' }, { id: 'x', label: '' }] } } })).toHaveLength(2)
    const five = Array.from({ length: 5 }, (_, i) => ({ id: `c${i}`, label: '' }))
    expect(talkProblems({ start: 'a', nodes: { a: { id: 'a', speaker, lines: [], choices: five } } })).toHaveLength(1)
  })
})

describe('the welcome talk (Q470)', () => {
  it('is three lines the first time (the third: what the village will offer, Q539) and one after, with one reply, mayor of that village', () => {
    const first = welcomeTalk(3, 'Saltwick', true), again = welcomeTalk(3, 'Saltwick', false)
    expect(talkProblems(first)).toEqual([]); expect(talkProblems(again)).toEqual([])
    expect(nodeOf(newTalk(first)).lines).toHaveLength(3)
    expect(nodeOf(newTalk(first)).lines[2]).toMatch(/trade here, repair your boat/)
    expect(nodeOf(newTalk(again)).lines).toHaveLength(1)
    expect(nodeOf(newTalk(first))).toMatchObject({ speaker: { role: 'mayor', vi: 3 }, choices: [{ label: TALK_TEXT.welcomeReply }] })
    expect(nodeOf(newTalk(first)).lines.join(' ')).toContain('Saltwick')
  })
  it('ends with its one reply and no act', () => {
    const s = newTalk(welcomeTalk(1, 'Saltwick', true))
    until(s, 'choose')
    expect(s.line).toBe(2)
    const r = stepTalk(s, { confirm: true, skip: false }, 1 / 60)
    expect(r.done?.choice?.id).toBe('thanks'); expect(r.done?.act).toBeUndefined()
  })
  it('the first visit is remembered per village, saved with the dock progress, and an older save has none', () => {
    const p = newDockProgress()
    expect(markVisited(p, 2)).toBe(true); expect(markVisited(p, 2)).toBe(false); expect(markVisited(p, 0)).toBe(true)
    expect(decodeDockProgress(encodeDockProgress(p)).visited).toEqual([2, 0])
    expect(decodeDockProgress(JSON.stringify({ v: 1, built: [1] })).visited).toEqual([])
    expect(decodeDockProgress(JSON.stringify({ v: 1, built: [1], visited: [2, -1, 'x', 1.5, null, 2] })).visited).toEqual([2]) // (bad entries are dropped, not turned into village 0)
  })
})

describe('the conversation screen layout', () => {
  const inside = (r: { x: number; y: number; w: number; h: number }, o: { x: number; y: number; w: number; h: number }): boolean => r.x >= o.x - 0.5 && r.y >= o.y - 0.5 && r.x + r.w <= o.x + o.w + 0.5 && r.y + r.h <= o.y + o.h + 0.5
  it('desktop: portrait and panel side by side at the bottom, text and reply inside the panel, a footer', () => {
    for (const [w, h] of [[1280, 720], [1920, 1080], [1024, 600]] as const) {
      const l = talkLayout(w, h, false), screen = { x: 0, y: 0, w, h }
      expect(inside(l.panel, screen) && inside(l.portrait.win, screen), `${w}x${h}`).toBe(true)
      expect(l.portrait.win.x + l.portrait.win.w).toBeLessThanOrEqual(l.panel.x)
      expect(inside(l.text, l.panel) && inside(l.reply, l.panel), `${w}x${h}`).toBe(true)
      expect(l.text.y + l.text.h).toBeLessThanOrEqual(l.reply.y)
      expect(l.footer).toBeDefined()
      expect(l.panel.y + l.panel.h).toBeGreaterThan(h * 0.6) // the bottom of the screen
      expect(textRoom(l).lines).toBeGreaterThanOrEqual(3)
    }
  })
  it('touch on a notched landscape phone: inside the safe area (about 47 px left / right, a bottom inset)', () => {
    const tl = touchLayout(844, 390, { top: 0, right: 47, bottom: 21, left: 47 }, 1), safe = menuSafe(tl), l = talkLayout(844, 390, true, tl.scale, safe)
    expect(inside(l.panel, safe) && inside(l.portrait.win, safe) && inside(l.reply, l.panel)).toBe(true)
    expect(l.panel.x).toBeGreaterThanOrEqual(47); expect(l.panel.x + l.panel.w).toBeLessThanOrEqual(844 - 47)
    expect(l.panel.y + l.panel.h).toBeLessThanOrEqual(390 - 21)
  })
  it('touch 800x330 (and 667x375, 844x390): inside the safe area, below the top button row, a reply at least 44 px tall, no footer', () => {
    for (const [w, h] of [[800, 330], [667, 375], [844, 390]] as const) {
      const tl = touchLayout(w, h, { top: 0, right: 0, bottom: 0, left: 0 }, 1), safe = menuSafe(tl), l = talkLayout(w, h, true, tl.scale, safe)
      expect(inside(l.panel, safe) && inside(l.portrait.win, safe), `${w}x${h}`).toBe(true)
      expect(l.panel.y, `${w}x${h}`).toBeGreaterThanOrEqual(safe.y + 76 * tl.scale - 1)
      expect(inside(l.text, l.panel) && inside(l.reply, l.panel)).toBe(true)
      expect(l.reply.h).toBeGreaterThanOrEqual(44 * tl.scale - 0.5)
      expect(l.footer).toBeUndefined()
      expect(textRoom(l).lines, `${w}x${h}`).toBeGreaterThanOrEqual(2)
      expect(l.text.y + l.text.h).toBeLessThanOrEqual(l.reply.y)
    }
  })
})

const frame = (o: { pressed?: Ctl[]; talk?: boolean; dock?: 'cinematic' | 'menu' }) => ({ dock: o.dock ?? ('menu' as const), talk: o.talk ?? true, mapOpen: false, held: new Set<Ctl>(), pressed: new Set<Ctl>(o.pressed ?? []), throttle: 0, brake: 0 })
describe('the conversation controls', () => {
  it('Cross / Enter / E = confirm, Circle / Backspace = show all; the menu and the ship stay off; pause works', () => {
    expect(decide(frame({ pressed: ['menuSelect'] }))).toMatchObject({ mode: 'talk', talk: { confirm: true, skip: false }, dockMenu: { move: 0 }, interact: false, dockHold: false })
    expect(decide(frame({ pressed: ['interact'] })).talk.confirm).toBe(true)
    for (const c of ['circle', 'mapClose', 'skip'] as const) expect(decide(frame({ pressed: [c] }))).toMatchObject({ talk: { confirm: false, skip: true } })
    expect(decide(frame({ pressed: ['menuDown', 'menuUp'] })).dockMenu.move).toBe(0)
    expect(decide(frame({ pressed: ['pause'] })).togglePause).toBe(true)
    expect(decide(frame({ pressed: ['escape'] })).togglePause).toBe(true)
    expect(decide(frame({ pressed: ['quests'] })).openQuests).toBe(true)
  })
  it('no bleed: Cross in the frame a talk is up is the talk\'s; the next frame (talk over) has no Cross press unless pressed again', () => {
    const a = decide(frame({ pressed: ['menuSelect'] })), b = decide(frame({ talk: false }))
    expect(a.talk.confirm).toBe(true); expect(a.dockMenu.hold).toBeUndefined()
    expect(b.dockMenu.hold).toBe(false); expect(b.talk.confirm).toBe(false)
  })
  it('without a conversation the village menu keeps its controls; in a cinematic the talk flag means nothing', () => {
    expect(decide(frame({ talk: false, pressed: ['menuSelect'] }))).toMatchObject({ mode: 'dock', talk: { confirm: false } })
    expect(decide(frame({ dock: 'cinematic', pressed: ['menuSelect'] })).mode).toBe('cinematic')
  })
  it('the controls panel rows keep every pad slot once and name the conversation controls; the key footer and touch route say the same', () => {
    expect(PAD_TALK_CONTROLS.map((c) => c.slot)).toEqual(PAD_CONTROLS.map((c) => c.slot))
    const row = (slot: string) => PAD_TALK_CONTROLS.find((c) => c.slot === slot)!
    expect(row('south').label).toMatch(/line.*reply/i); expect(row('east').label).toMatch(/all the text/i); expect(row('dpad').label).toMatch(/select a reply/i)
    expect(talkFooter()).toMatch(/Enter.*next/); expect(talkFooter()).toMatch(/Backspace: show all/); expect(talkFooter()).toMatch(/click/)
    expect(TOUCH_CONTROLS.find((c) => c.action === 'talk')).toMatchObject({ works: true })
  })
  it('Q488: show all is offered only while it would change something (a line still typing, not yet in fast mode)', () => {
    const st = newTalk(welcomeTalk(0, 'Saltwick', true))
    expect(canShowAll(st)).toBe(true)
    stepTalk(st, { confirm: true, skip: false }, 1 / 60) // the line is shown whole: show all would do nothing visible
    expect(canShowAll(st)).toBe(false)
    const st2 = newTalk(welcomeTalk(0, 'Saltwick', true))
    stepTalk(st2, { confirm: false, skip: true }, 1 / 60) // fast mode: every later line appears whole
    expect(canShowAll(st2)).toBe(false)
    expect(talkFooter(false)).not.toMatch(/show all/); expect(talkFooter(false)).toMatch(/Enter.*next/)
  })
  it('touch: a tap anywhere is a menu tap (confirm); Skip and Pause keep buttons', () => {
    const l = touchLayout(800, 330, { top: 0, right: 0, bottom: 0, left: 0 }, 1), s = newTouch()
    setTouchMode(s, 'talk')
    pointerDown(s, 1, 400, 250, l); pointerUp(s, 1, 400, 250, l)
    expect(consumeTouch(s).menuTap).toEqual({ x: 400, y: 250 })
    const b = l.buttons.map
    pointerDown(s, 2, b.x + 5, b.y + 5, l); pointerUp(s, 2, b.x + 5, b.y + 5, l)
    expect(consumeTouch(s).pressed).toEqual(['skip'])
    const p = l.buttons.pause
    pointerDown(s, 3, p.x + 5, p.y + 5, l); pointerUp(s, 3, p.x + 5, p.y + 5, l)
    expect(consumeTouch(s).pressed).toEqual(['pause'])
    s.skipOn = false // Q488: show all not offered: the SKIP corner is a plain tap (confirm) like anywhere else
    pointerDown(s, 4, b.x + 5, b.y + 5, l); pointerUp(s, 4, b.x + 5, b.y + 5, l)
    const out = consumeTouch(s)
    expect(out.pressed).toEqual([]); expect(out.menuTap).toEqual({ x: b.x + 5, y: b.y + 5 })
  })
  it('Q488: a skip while show all is not offered (a line already shown whole) is ignored: the later lines still type', () => {
    const st = newTalk(welcomeTalk(0, 'Saltwick', true))
    stepTalk(st, { confirm: true, skip: false }, 1 / 60) // the first line whole: phase read
    stepTalk(st, { confirm: false, skip: true }, 1 / 60)
    expect(st.fast).toBe(false)
    stepTalk(st, { confirm: true, skip: false }, 1 / 60) // the next line types again
    expect(st.phase).toBe('typing'); expect(canShowAll(st)).toBe(true)
  })
})

describe('Q591 slice 8: several replies are a hold list', () => {
  it('replySpec: only at the reply of a node with 2..4 choices; rows = the choices in order, greyed ones disabled with their note; Q679: a press, a `hold` reply held; Circle does nothing', () => {
    const s = newTalk(two)
    expect(replySpec(s)).toBeUndefined() // (typing)
    s.fast = true; until(s, 'choose'); expect(s.node).toBe('a'); expect(replySpec(s)).toBeUndefined() // (one reply: a press)
    stepTalk(s, { confirm: true, skip: false }, 1 / 60); until(s, 'choose')
    const spec = replySpec(s)!
    expect(spec).toMatchObject({ choose: 'press', circle: 'none' })
    expect(spec.rows).toEqual([{ id: 'x', label: 'X', enabled: true, choose: 'press' }, { id: 'y', label: 'Y', enabled: false, note: 'no', choose: 'press' }, { id: 'z', label: 'Z' , enabled: true, choose: 'press' }])
    expect(menuProblems(spec)).toEqual([])
  })
  it('the hold list steps and chooses; the pick it answers ends the talk (or is refused)', () => {
    const s = newTalk(two); s.fast = true; s.node = 'b'; s.line = 0; s.phase = 'choose'
    const spec = replySpec(s)!, m = newMenu(spec)
    expect(m.focus).toBe(0)
    stepMenu(m, spec, { move: 0, hold: false }, 1 / 60) // (opened latched: release first)
    expect(stepMenu(m, spec, { move: 1, hold: false }, 1 / 60).moved).toBe(true); expect(m.focus).toBe(2) // (the greyed reply is skipped)
    let r = stepMenu(m, spec, { move: 0, hold: true }, 1 / 60)
    for (let i = 0; i < 60 && r.kind === 'none'; i++) r = stepMenu(m, spec, { move: 0, hold: true }, 1 / 60)
    expect(r).toMatchObject({ kind: 'picked', row: { id: 'z' } })
    expect(stepTalk(s, { ...no, pick: spec.rows.findIndex((x) => x.id === 'z') }, 1 / 60).done).toMatchObject({ choice: { id: 'z' } })
  })
  it('Q679: a reply is chosen the tick Cross goes down; a `hold` reply (a commitment) only after the full hold', () => {
    const held: Talk = { start: 'q', nodes: { q: { id: 'q', speaker, lines: [], choices: [{ id: 'chat', label: 'Chat' }, { id: 'accept', label: 'Accept', hold: true }] } } }
    const s = newTalk(held), spec = replySpec(s)!, m = newMenu(spec)
    expect(spec.rows.map((r) => r.choose)).toEqual(['press', 'hold'])
    stepMenu(m, spec, { move: 0, hold: false }, 1 / 60)
    expect(stepMenu(m, spec, { move: 0, hold: true }, 1 / 60)).toMatchObject({ kind: 'picked', row: { id: 'chat' } }) // (one tick: a press)
    stepMenu(m, spec, { move: 1, hold: false }, 1 / 60); expect(m.focus).toBe(1)
    expect(stepMenu(m, spec, { move: 0, hold: true }, 1 / 60).kind).toBe('none') // (held: the ring starts filling)
    let r = stepMenu(m, spec, { move: 0, hold: true }, 1 / 60), n = 2
    for (; n < 120 && r.kind === 'none'; n++) r = stepMenu(m, spec, { move: 0, hold: true }, 1 / 60)
    expect(r).toMatchObject({ kind: 'picked', row: { id: 'accept' } }); expect(n / 60).toBeGreaterThanOrEqual(TUNING.holdList.hold - 0.02)
    expect(choicesTestTalk(1).nodes.ask!.choices.find((c) => c.id === 'pay')!.hold).toBe(true) // (the dev talk shows a held, greyed reply)
  })
  it('the dev test talk: valid, three replies (one greyed) then two', () => {
    const t = choicesTestTalk(1)
    expect(talkProblems(t)).toEqual([])
    expect(t.nodes.ask!.choices).toHaveLength(3); expect(t.nodes.ask!.choices.filter((c) => c.enabled === false)).toHaveLength(1)
    expect(t.nodes.more!.choices).toHaveLength(2)
  })
  it('the controls: up / down move and Cross held reach the talk', () => {
    expect(decide({ ...frame({ pressed: ['menuDown'] }) }).talk.move).toBe(1)
    expect(decide({ ...frame({ pressed: ['menuUp'] }) }).talk.move).toBe(-1)
    expect(decide({ ...frame({}), held: new Set<Ctl>(['doHold']) }).talk.hold).toBe(true)
  })
  const inside = (r: { x: number; y: number; w: number; h: number }, o: { x: number; y: number; w: number; h: number }): boolean => r.x >= o.x - 0.5 && r.y >= o.y - 0.5 && r.x + r.w <= o.x + o.w + 0.5 && r.y + r.h <= o.y + o.h + 0.5
  const apart = (rs: { x: number; y: number; w: number; h: number }[]): boolean => rs.every((a, i) => rs.every((b, j) => i >= j || a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5))
  it('layout, desktop: 2..4 replies in one column inside the panel, under the text, the text keeps 3 lines', () => {
    for (const [w, h] of [[1280, 720], [1920, 1080], [1024, 600]] as const) for (const n of [2, 3, 4]) {
      const l = talkLayout(w, h, false, 1, undefined, true, n), at = `${w}x${h} n=${n}`
      expect(l.replies, at).toHaveLength(n)
      expect(l.replies.every((r) => inside(r, l.panel)) && inside(l.panel, { x: 0, y: 0, w, h }), at).toBe(true)
      expect(apart(l.replies), at).toBe(true)
      expect(new Set(l.replies.map((r) => r.x)).size, at).toBe(1)
      expect(l.text.y + l.text.h, at).toBeLessThanOrEqual(l.replies[0]!.y)
      expect(textRoom(l).lines, at).toBeGreaterThanOrEqual(3)
    }
    expect(talkLayout(1280, 720, false).replies).toHaveLength(1) // (one reply: as before)
  })
  it('layout, touch 800x330 / 667x375 / 844x390: 2..4 replies two by two, at least 44 px tall, inside the safe area, the text keeps 2 lines', () => {
    for (const [w, h] of [[800, 330], [667, 375], [844, 390]] as const) for (const n of [2, 3, 4]) {
      const tl = touchLayout(w, h, { top: 0, right: 0, bottom: 0, left: 0 }, 1), safe = menuSafe(tl), l = talkLayout(w, h, true, tl.scale, safe, true, n), at = `${w}x${h} n=${n}`
      expect(l.replies.every((r) => inside(r, l.panel) && r.h >= 44 * tl.scale - 0.5), at).toBe(true)
      expect(inside(l.panel, safe) && apart(l.replies), at).toBe(true)
      expect(l.panel.y, at).toBeGreaterThanOrEqual(safe.y + 76 * tl.scale - 1)
      expect(l.text.y + l.text.h, at).toBeLessThanOrEqual(l.replies[0]!.y)
      expect(textRoom(l).lines, at).toBeGreaterThanOrEqual(2)
    }
  })
})
