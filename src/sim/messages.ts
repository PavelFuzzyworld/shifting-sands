// The message log (Q413 / Q414, Pavel 2026-11-17): short messages ("+15 coins", "Pirate sighted near Saltwick") no longer replace each other. Every message gets its
// own line: the newest at the bottom of a short stack, older ones pushed up as newer ones arrive, dimmer and smaller as they age, each kept on screen long enough
// to be READ (`readTime`: from its length, never under a floor). Pure: no engine, no DOM; the drawing (where the stack stands, the font) is src/main.ts.
export interface Message {
  /** Counts up from 1 for every message pushed (stable through the stack's slide). */
  id: number
  text: string
  /** What kind of message it is, for code that drops one kind (the arrival toast under a menu), never by its words. */
  tag?: string
  /** Seconds since it was pushed (real time: menus and pauses do not hold a message back from being read). */
  age: number
  /** How long it stays in full before it fades (s): readTime(text) unless the caller asked for longer. */
  hold: number
  /** Seconds since it was pushed out of the stack (past MESSAGES.max); undefined = still in it. */
  out?: number
}
export interface MessageLog { list: Message[]; next: number }

export const MESSAGES = {
  /** Most lines on screen at once: a newer one pushes the oldest out (it fades quickly). */
  max: 4,
  /** Reading speed (characters a second) and the shortest and longest hold (s). */
  charsPerSecond: 14,
  minHold: 3.5,
  maxHold: 9,
  /** The fade at the end of a message's life, and the quick fade of one pushed out of the stack (s). */
  fade: 0.6,
  pushedFade: 0.35,
  /** The slide of the stack when a new line arrives (s). */
  slide: 0.25,
}

export const newMessageLog = (): MessageLog => ({ list: [], next: 1 })

/** How long a message must stay to be read (Q413): 1.5 s to notice it plus its characters at reading speed, between minHold and maxHold. */
export const readTime = (text: string): number => Math.min(MESSAGES.maxHold, Math.max(MESSAGES.minHold, 1.5 + text.length / MESSAGES.charsPerSecond))

/** Adds a message. The same text as one still on screen is not shown twice: the newest line said again stays longer; an older line said again moves down to the newest place. `hold` = at least this long (s). */
export function pushMessage(log: MessageLog, text: string, hold = 0, tag?: string): MessageLog {
  const t = text.trim()
  if (!t) return log
  const h = Math.max(readTime(t), hold), same = log.list.find((m) => m.text === t), last = log.list[log.list.length - 1]
  if (same && same === last) return { ...log, list: [...log.list.slice(0, -1), { ...same, hold: Math.max(same.hold, same.age + h) }] } // (said again while it shows: it stays longer, no flicker)
  const rest = log.list.filter((m) => m !== same)
  return { list: [...rest, { id: same?.id ?? log.next, text: t, ...(tag ? { tag } : {}), age: 0, hold: h }], next: same ? log.next : log.next + 1 }
}
/** Replaces the newest line's text when it is still young (for a line that grows a tail, e.g. a quest step joined to the toast that caused it); else pushes it. */
export function extendNewest(log: MessageLog, text: string, within = 0.5): MessageLog {
  const last = log.list[log.list.length - 1]
  if (!last || last.age > within) return pushMessage(log, text)
  return { ...log, list: [...log.list.slice(0, -1), { ...last, text, hold: Math.max(last.hold, readTime(text)) }] }
}

/** Ages the messages by `dt` real seconds. Lines leave from the TOP (oldest first): a newer line whose time is up waits until the older ones above it have gone, so the
 *  stack never drops under a line still being read. A line pushed out of the stack (past `max`) fades out over `pushedFade` on its own clock (`out`). */
export function stepMessages(log: MessageLog, dt: number): MessageLog {
  if (!log.list.length) return log
  const n = log.list.length
  let list = log.list.map((m, i) => ({ ...m, age: m.age + dt, ...(n - 1 - i >= MESSAGES.max ? { out: (m.out ?? 0) + dt } : {}) }))
  list = list.filter((m) => (m.out ?? 0) < MESSAGES.pushedFade)
  while (list.length && list[0]!.age >= list[0]!.hold + MESSAGES.fade) list = list.slice(1)
  return { ...log, list }
}

/** One line as drawn: `slot` 0 = the newest (bottom of the stack), 1 above it, ...; `pos` the same but sliding smoothly when a new line arrives (slot 0 stays at 0); `alpha` and `scale` fall with the slot and fade at the end of life. */
export interface MessageLine { id: number; text: string; slot: number; pos: number; alpha: number; scale: number }
const SLOT_ALPHA = [1, 0.75, 0.55, 0.4], SLOT_SCALE = [1, 0.86, 0.78, 0.72]
const ease = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

/** The lines to draw, newest first. Only the OLDEST line fades at the end of its life (lines leave from the top); a line pushed past `max` fades out above the stack. */
export function messageLines(log: MessageLog): MessageLine[] {
  const n = log.list.length, newest = log.list[n - 1]
  const slide = newest ? ease(newest.age / MESSAGES.slide) : 1 // (every line moves up one slot as the newest arrives)
  const out: MessageLine[] = []
  for (let i = n - 1; i >= 0; i--) {
    const m = log.list[i]!, slot = n - 1 - i
    const end = i === 0 ? Math.max(0, Math.min(1, (m.hold + MESSAGES.fade - m.age) / MESSAGES.fade)) : 1
    const pushed = m.out === undefined ? 1 : Math.max(0, 1 - m.out / MESSAGES.pushedFade)
    if (pushed <= 0 || end <= 0) continue
    const k = Math.min(slot, SLOT_ALPHA.length - 1)
    out.push({ id: m.id, text: m.text, slot, pos: slot === 0 ? 0 : slot - 1 + slide, alpha: SLOT_ALPHA[k]! * end * pushed * (slot === 0 ? ease(m.age / MESSAGES.slide) : 1), scale: SLOT_SCALE[k]! })
  }
  return out
}
/** Kept for the callers: stepMessages already drops what has left. */
export const trimMessages = (log: MessageLog): MessageLog => log

/** Q547: is message `id` still showing in full or fading (in the list, not pushed out, not yet gone)? The Almanac notice opens its entry only while it shows. */
export const noticeShowing = (log: MessageLog, id: number): boolean => log.list.some((m) => m.id === id && m.out === undefined && m.age < m.hold + MESSAGES.fade)

// Q824 (Pavel 2026-11-30: "all notices should wait until a cinematic is over"): while a cinematic runs, a new message does not go to the log: it waits in this hold
// queue (in order, the same text once) and is shown after, ONE at a time, so a long queue (the ending's) never floods the stack. Its display clock starts when it is shown.
export interface HeldNotice { text: string; seconds: number; tag?: string; /** Seconds it has waited (ageNotices). */ age?: number }
export interface NoticeHold { list: HeldNotice[]; /** How many were dropped for the cap (the oldest go first: the newest news is the one worth reading). */ dropped: number }
/** Most notices the hold keeps; past it the OLDEST is dropped (a cinematic never runs for 8 distinct notices in normal play: a flood is a loop, and the oldest is the stalest). */
export const NOTICE_HOLD_MAX = 8
/** The shortest gap (s) between two released notices, so they read as a sequence. */
export const NOTICE_GAP = 0.6
export const newNoticeHold = (): NoticeHold => ({ list: [], dropped: 0 })
/** Queues a notice. The same text already waiting is not queued twice (it keeps the longer `seconds`, its first place and tag). Blank text is nothing. */
export function holdNotice(h: NoticeHold, text: string, seconds = 0, tag?: string): NoticeHold {
  const t = text.trim()
  if (!t) return h
  const i = h.list.findIndex((n) => n.text === t)
  if (i >= 0) return { ...h, list: h.list.map((n, j) => (j === i ? { ...n, seconds: Math.max(n.seconds, seconds) } : n)) }
  let list = [...h.list, { text: t, seconds, ...(tag ? { tag } : {}) }], dropped = h.dropped
  while (list.length > NOTICE_HOLD_MAX) { list = list.slice(1); dropped++ }
  return { list, dropped }
}
/** Notices with this tag are forecasts (a storm warning): they go stale, so one that waited longer than NOTICE_STALE s is dropped instead of shown. */
export const NOTICE_STALE_TAG = 'storm'
export const NOTICE_STALE = 6
/** Ages the held notices by `dt` and drops the stale forecasts (a storm warning held through a long ending would be about a storm that has passed). */
export function ageNotices(h: NoticeHold, dt: number): NoticeHold {
  if (!h.list.length) return h
  return { ...h, list: h.list.map((n) => ({ ...n, age: (n.age ?? 0) + dt })).filter((n) => !(n.tag === NOTICE_STALE_TAG && (n.age ?? 0) > NOTICE_STALE)) }
}
/** Adds `tail` to the newest held notice (a quest step's line joins the event line it belongs to); false-y (unchanged) when none waits. */
export function extendHeld(h: NoticeHold, tail: string): NoticeHold {
  if (!h.list.length) return h
  return { ...h, list: h.list.map((n, i) => (i === h.list.length - 1 ? { ...n, text: n.text + tail } : n)) }
}
/** The next notice to show, if the cinematic is over (`held` false) and the log has room: fewer than MESSAGES.max lines and the newest has been up NOTICE_GAP s. Returns the log with it pushed (its clock starts now). */
export function releaseNotice(h: NoticeHold, log: MessageLog, held: boolean): { hold: NoticeHold; log: MessageLog } {
  if (held || !h.list.length) return { hold: h, log }
  const live = log.list.filter((m) => m.out === undefined), newest = log.list[log.list.length - 1]
  if (live.length >= MESSAGES.max || (newest && newest.age < NOTICE_GAP)) return { hold: h, log }
  const n = h.list[0]!
  return { hold: { ...h, list: h.list.slice(1) }, log: pushMessage(log, n.text, n.seconds, n.tag) }
}
