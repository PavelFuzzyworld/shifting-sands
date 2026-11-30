// The village screen shown while the ship lies at a dock (Q302, reworked Q471 / Q472): what a village is, as plain data, and the panel's layout. Pure: no engine, no DOM.
// Since Q583 (Pavel 2026-11-21) the village menu is a HOLD LIST like the battle strip's: up to three rows (Q591 slice 4: up to six, `visitPlaces`; Q720: four choices and Set sail on a real dock's top screen; Q723: desktop panels have five places; Q746: touch too) (name, note) and a description box for the focused one, each chosen by HOLDING Cross while a ring fills
// (src/sim/visit.ts builds the rows, src/sim/holdList.ts runs the hold, src/ui/holdList.ts draws it); since Q591 slice 3 the sail logo screen is a screen of that list too (`'logo'` under the Harbour master: Emblem and Colour are VALUE rows, instant, Left / Right or Cross step them; Back is held); the Ships screen is a hold-list screen since Q584 (src/sim/visit.ts `shipChoices`). The words are in src/content/village.ts.
import { logoText } from '../content/logo.ts'
import { shoutText } from '../content/shout.ts'
import { villageText } from '../content/village.ts'
import { TIER_NAMES, vesselText } from '../content/vessel.ts'
import { TIER_ORDER, type ShipOffer } from './shipSwitch.ts'
import type { SkillId, SkillSet } from './skills.ts'
import type { HaroldStage } from './characters.ts'
import { skillsText, type SkillSay } from '../content/skills.ts'
import type { TierVessel } from './vessel.ts'
import { MENU_ROWS_MAX } from './menuList.ts'
import { ringOf } from './holdList.ts'
import { tradeText } from '../content/trade.ts'
import { moneyText } from '../content/money.ts'
import { TUNING } from './tuning.ts'
import type { BuyQuote } from './goods.ts'
import { marinaStatusLines, type MarinaInfo } from './marinaVisit.ts'
import type { RaceInfo } from './raceRequests.ts'
import type { PhotoReqInfo } from './photoRequests.ts'

/** What a village list row does (the game's `onDockEvent` 'row' event carries it). */
export type VillageRowId = 'mayor' | 'harbour' | 'inn' | 'back' | 'undock' | 'task' | 'handOver' | 'news' | 'logo' | 'logoIcon' | 'logoColour' | 'pickUp' | 'repair' | 'sleep' | 'ships' | 'hireCrew' | 'store' | 'buyGoods' | 'sellGoods' | 'sellBack' | 'haroldAsk' | 'haroldShow' | 'haroldEdith' | 'haroldShowEdith' | 'race' | 'raceAsk' | 'raceReport' | 'photoAsk' | 'photoShow' | 'trophyShow' | 'bountyShow' | 'builderAsk' | 'operatorAsk' | 'operatorBoard' | 'builderBoard' | HireRowId | ShipRowId
/** Q657 S3: the Inn's hire screen's candidate rows (`hire:0` .. in the order shown). */
export type HireRowId = `hire:${number}`
export const hireRowIndex = (id: string): number => { const m = /^hire:(\d+)$/.exec(id); return m ? Number(m[1]) : -1 }
/** Q505: the Ships screen's tier rows (T1..T4, in TIER_ORDER). */
export type ShipRowId = 'shipT1' | 'shipT2' | 'shipT3' | 'shipT4'
export const shipRowId = (v: TierVessel): ShipRowId => `shipT${TIER_ORDER.indexOf(v) + 1}` as ShipRowId
export const tierOfRow = (id: string): TierVessel | undefined => { const m = /^shipT([1-4])$/.exec(id); return m ? TIER_ORDER[Number(m[1]) - 1] : undefined }
export type VillageRow = MenuRow<VillageRowId>
export interface VillageInfo {
  name: string
  /** Q239: the race course of this village (a real dock's Mayor screen only: never the shout form or a houseboat village): its name, the medal targets for the ship sailed now, your medal and best time, and the Mayor's open request rung. Absent: this village has no course. */
  race?: RaceInfo
  /** Q342: the Mayor's open photo request (src/sim/photoRequests.ts; same gates as `race`, and only once the player has Harold's camera). Absent: none (no camera, a houseboat village, every rung paid). */
  photo?: PhotoReqInfo
  /** Q802: trophies photographed and not shown yet (`n`), and the coins each pays (src/sim/trophies.ts; every Mayor). Absent: none waiting. */
  trophy?: { n: number; pay: number }
  /** Q771: named pirate ships sunk and not paid for yet (`n`), the coins each pays (`pay`) and, for one, its `name` (src/sim/namedPirates.ts; every Mayor). Absent: none owed. */
  bounty?: { n: number; pay: number; name?: string }
  /** Q769: the BUILDER's offer on the Mayor's screen of his village (a real dock only; src/sim/lighthouseRepair.ts `repairJobOpen`, a fallen lighthouse exists): his `name`, his `stage` (0 not asked: 'Ask <name> about the lighthouse'; 1 at home again after a lost fight: 'Take <name> aboard'; he is not offered aboard or after the repair) and whether a seat is free (`seat`: false greys the row with 'No free seat'). Absent: no offer here. */
  builder?: { name: string; stage: 0 | 1; seat: boolean }
  /** Q770: the retired lighthouse KEEPER's offer on the Mayor's screen of his village (same gates as `builder`; the Night Watch, the whole lighthouse, is still dark): his `name`, `stage` (0 not asked: 'Ask <name> about the Night Watch'; 1 at home again after a lost fight: 'Take <name> aboard') and whether a `seat` is free. Held rows. */
  operator?: { name: string; stage: 0 | 1; seat: boolean }
  /** Q238 slice 2: this is a HOUSEBOAT VILLAGE's menu (src/sim/marinaVisit.ts): its one flat screen and status lines; `supplies` = the units aboard. The village fields are unused then. */
  marina?: MarinaInfo & { supplies: number }
  /** The dock (0-based) and how many docks the village has built. */
  slot: number
  slots: number
  people: number
  /** How many of this village's people were lost, and how many are home again. */
  lost: number
  home: number
  trading: boolean
  /** The goods in the village's store and the ones shipped (Q292); undefined when the village has no garden. */
  goods?: number
  shipped?: number
  /** How many travellers of this village are aboard the player's ship now (they are brought home automatically when the visit starts). */
  aboardHere: number
  /** Q403: travellers waiting at this village (stepped off here) and the room left in the cargo: the Harbour master's pick-up choice shows while any wait. */
  pickUp?: { n: number; room: number }
  /** Q343: the timber job. `aboard` is the timber on the ship, `asked` this village waits for timber (Q473: timber is cut from trees, not loaded at a village). */
  timber?: { aboard: number; asked: boolean }
  /** Docked at a village that has unbuilt dock sites (fewer docks than its size allows, Q338): the Mayor can be asked for timber for the next one. */
  moreDocks?: boolean
  /** Q343: the menu is the SHOUT form (no dock: the ship lies off the village, slot -1). */
  shout?: boolean
  /** Q366: the player's sail logo (icon and colour ids, src/sim/logos.ts); `editing` = the village list shows the logo screen (Emblem, Colour, Back; Q591: the screen 'logo'). */
  logo?: { icon: string; colour: string; editing: boolean }
  /** Q374: the player sails the dinghy (no timber, no sail logo; only scenes and `?vessel=dinghy`). */
  dinghy?: true
  /** Q376 slice 2: the sand ship's hull points now and when whole; the Harbour master's repair choice shows while it is damaged and costs coins (`coins` = what the purse holds, src/sim/encounter.ts `repairOffer`). */
  hull?: { now: number; max: number; coins: number; /** Q782: the starting village (0) repairs for nothing. */ free?: boolean; /** Q657 S2: the price of a point with the crew's Engineer (default TUNING.money.repairPoint). */ per?: number; /** Q747 slice 4: the crew's Engineer and who gives it. */ say?: SkillSay }
  /** Q400: sleep until morning; `ok` = sleeping is allowed (Q540: always, at any hour; it was dusk or night only, Q400; the greyed branch in src/sim/visit.ts stays for a later rule). Undefined: no choice. */
  sleep?: { ok: boolean }
  /** Q505: the Harbour master's Ships screen (every tier free at every dock): the ship sailed now, the tiers offered (greyed with the reason when what is aboard does not fit), what is aboard; `editing` = the village list shows the Ships screen (Q584: its title and status lines). */
  ships?: { current: TierVessel | 'dinghy'; offers: readonly ShipOffer[]; /** Q795 (Pavel 2026-11-29: "while the prices are shown, the current coin count isn't shown"): the purse, shown first, as the Store does. */ coins?: number; travellers: number; used: number; cap: number; editing: boolean }
  /** Q657 S3 (Q406): the Inn's hire crew screen: the villagers who can be hired now (at most TUNING.skills.hireShown: name, trait names, skills, the cut they ask in %), the Mate spots still free (0 = every row greyed: nobody is pushed out), `missing` = this village's lost people not home yet (Pavel 2026-11-24: "hiring only unlocks once the lost are back home": > 0 greys every row), `editing` = the village list shows that screen. */
  hire?: { offers: readonly { name: string; /** Q660: a character's title and what they give (src/sim/characters.ts). */ title?: string; perk?: string; traits: readonly string[]; skills: SkillSet; cut: number; /** Q747 slice 2: the cut they first ask (before your best Trader haggled it), and the skills they would raise in your crew (shown even with no free spot). */ raw?: number; raise?: readonly { skill: SkillId; from: number; to: number }[] }[]; free: number; missing?: number; editing: boolean }
  /** Q662: the Store (Q720: its own row on the village list's top, beside the Inn) (a real dock only: never the shout form or the dinghy). `open` = this village trades (all its lost home and a built dock: src/sim/goods.ts canTradeAt), `missing` = its lost not home yet; `buy` = what the purse and the free hold pay for, `sale` = what selling here brings (supplies bought ELSEWHERE: the gross = capital + profit before the crew's cut, `pct` = the profit as a percentage of the capital), `back` = the supplies bought HERE, sold back at cost; `aboard` supplies, the hold `used` of `cap`; `editing` = the village list shows the Store screen. */
  /** Q660 S2: this village is Harold's (the Store's face): his stage, 0 not asked ... 7 Edith paid (src/sim/characters.ts); the Store screen offers his favour (0), 'Show Harold' (2), Edith's story (3: main.ts reports 7 instead on a world with no Edith) and 'Show Harold' (6). */
  harold?: { stage: HaroldStage }
  trade?: { open: boolean; missing: number; buy: BuyQuote; /** Q669: the most that can be bought (the quantity row's top; the arrows show above 1). */ buyMax?: number; /** Q686: the purse, shown first on the Store's status lines. */ coins?: number; sale: { n: number; gross: number; profit: number; pct: number; /** Q747 slice 4: the crew's Trader and who gives it. */ say?: SkillSay }; back: { n: number; capital: number }; aboard: number; used: number; cap: number; editing: boolean }
}

export function statusLines(i: VillageInfo): string[] {
  if (i.marina) return marinaStatusLines(i.marina, i.marina.supplies)
  if (i.ships?.editing && !i.shout) { const c = i.ships.current; return [...(i.ships.coins !== undefined ? [moneyText('purseStatus', { n: i.ships.coins })] : []), vesselText('shipsDeal'), vesselText('shipsYours', { name: c === 'dinghy' ? 'Dinghy' : TIER_NAMES[c] }), vesselText('shipsAboard', { n: i.ships.travellers, used: i.ships.used, cap: i.ships.cap }), vesselText('shipsRule')] }
  if (i.trade?.editing && !i.shout) { const t = i.trade; return [...(t.coins !== undefined ? [moneyText('purseStatus', { n: t.coins })] : []), ...(t.open ? [] : [tradeText('statusClosed', { n: t.missing })]), tradeText('statusAboard', { n: t.aboard, used: t.used, cap: t.cap }), tradeText('statusPrice', { price: TUNING.trade.price }), tradeText('statusRule')] }
  if (i.hire?.editing && !i.shout) return [skillsText('hireStatus', { village: i.name }), skillsText('hireStatusSpots', { n: i.hire.free }), skillsText('hireStatusRule')]
  if (i.logo?.editing && !i.shout) return [logoText('status'), logoText('statusIcon', i.logo), logoText('statusColour', i.logo), logoText('statusRule')]
  if (i.shout) return [shoutText('status'), villageText('statusPeople', { n: i.people }), ...(i.timber?.asked ? [shoutText('timberAboard', { n: i.timber.aboard })] : [])] // (Q538: lumber only where this village asked for it)
  const out = [villageText('statusPeople', { n: i.people }), i.lost === 0 ? villageText('statusNoLost') : villageText('statusHome', { n: i.home, lost: i.lost }), i.trading ? villageText('statusTrading') : villageText('statusNoTrade')]
  if (i.goods !== undefined) out.push(villageText('statusGoods', { n: i.goods, shipped: i.shipped ?? 0 }))
  if (i.timber?.asked && i.timber.aboard > 0) out.push(shoutText('timberAboard', { n: i.timber.aboard })) // (Q538, Pavel 2026-11-21: 'Lumber aboard' at a village that never asked for lumber read like a task; the ship's book Inventory tab always shows it)
  return out
}

/** The first enabled row (the one selected when a list menu opens). */
export const firstEnabled = (rows: readonly VillageRow[]): number => Math.max(0, rows.findIndex((r) => r.enabled))
import type { MenuRow, Rect } from './uiKit.ts'
export { moveSel } from './uiKit.ts'

/** The speaker's window beside the panel (Q327): the frame, the picture's box (the 4:5 portrait fits inside it, centred) and the name plate under it. */
export interface PortraitLayout { win: Rect; image: Rect; plate: Rect }
export interface MenuLayout {
  /** The speaker's window, when the menu has a speaker and the screen has room for it (the panel then sits beside it). */
  portrait?: PortraitLayout
  x: number; y: number; w: number; h: number; rowH: number; top: number; header: number
  /** Columns of rows (Q329): 1, or 2 on touch when the rows would be shorter than 44 CSS px in one column (the train menu's six rows on 800x330; Q725: 40 px for the compact village top screen). Rows fill the first column top to bottom, then the second. */
  cols: number
  /** Content padding inside the panel border, the title's centre y and size, and the status block (desktop: the inset's rectangle; touch: the one line's box). */
  pad: number; titleY: number; titleSize: number; status: Rect
  /** Q384: the tab strip's rectangle (the ship's book, `tabs` = true; it takes the title's place; desktop: room at both ends for the L1 / R1 glyphs, `tabGlyph` = their size and centre y). */
  tabs?: Rect
  tabGlyph?: { size: number; cy: number }
  /** Q704 (desktop Logbook only): the close button's square, straddling the panel's top right corner (clear of the R1 glyph and the strip); a click closes the book. */
  close?: Rect
  /** Desktop only (Q579): the factor 0.6..1 the whole panel (sizes, text) was shrunk by so it fits a short screen; 1 (or absent) = full size. The drawing multiplies its scale by it. */
  fit?: number
}
/** The smallest factor a desktop panel is shrunk by on a short screen (Q579); below it the Logbook's lists page instead (src/sim/quests.ts questCap). The menus that cannot page (the village list with its Ships screen, the train menu) may shrink further, to DESKTOP_FIT_HARD. */
export const DESKTOP_FIT_MIN = 0.75
export const DESKTOP_FIT_HARD = 0.6
const DESKTOP_TOP = 14, DESKTOP_BOTTOM = 8
/** Q579: the factor (`min`..1) a desktop panel of `rows` rows is shrunk by to fit a screen `h` high. Its full-size height is top margin 14, header 196, `rows` rows of 48, footer 44 (x `scale`), with 8 kept free under it. 1 where it fits at full size (1280x720 with up to 9 rows), less on a short screen, down to `min`. */
export const desktopFit = (h: number, rows: number, scale = 1, min = DESKTOP_FIT_MIN): number => Math.max(min, Math.min(1, (h - DESKTOP_TOP - DESKTOP_BOTTOM) / ((196 + 44 + 48 * rows) * scale)))
/** Status lines the desktop inset has room for. */
export const STATUS_LINES_DESKTOP = 5
/** The top band touch play keeps free for the Pause / Map / Help row (CSS px: margin 12 + button 56 + 8). */
export const TOUCH_TOP_BAND = 76
/** The narrowest desktop screen (CSS px) that shows the speaker's window beside the panel. */
export const PORTRAIT_MIN_W = 792
/**
 * The village menu panel (Q296 reskin of Q302). Desktop: 520 px wide at the top (the controls panel takes the bottom): border padding, the village name,
 * an inset with up to five status lines, `rows` rows of 48 px, a footer. Touch: 70 % of the width, centred in the space BELOW the top button row
 * (Pause, Map and '?' keep their places), the name and one status line, rows of 44..56 CSS px as the height allows. `top` is the y of the first row;
 * the rows are contiguous (a tap anywhere in a slot picks it). `scale` = canvas pixels per CSS pixel. Q579: a desktop panel too tall for a short screen is shrunk as a whole (`fit`, see `desktopFit`); touch is not.
 */
/** With `safe` (touch only, CSS px scaled to canvas px like everything: the touch layout's safe-area rectangle) the panel, the window and the top band sit inside it. With `speaker` (Q327) the speaker's window sits beside the panel and `portrait` is set; Desktop: the window is 232 wide and the panel 520, 12 apart, centred as a group, and the window is left out below `PORTRAIT_MIN_W` (792) wide. Touch: the window is a left column under the top band, clamp(24 % of the width, 150..210 CSS px) wide, as tall as the panel, with the panel to its right. */
export function villageMenuLayout(w: number, h: number, rows: number, touch: boolean, scale = 1, speaker = false, safe?: Rect, tabs = false, compact = false): MenuLayout {
  const fit = touch ? 1 : desktopFit(h, rows, scale, tabs ? DESKTOP_FIT_MIN : DESKTOP_FIT_HARD), s = scale * fit // (desktop, Q579: a short screen shrinks the whole panel, down to DESKTOP_FIT_MIN for the tabbed Logbook and DESKTOP_FIT_HARD for the other menus)
  const gap = (touch ? 8 : 12) * s
  const sx = touch && safe ? safe.x : 0, sw = touch && safe ? safe.w : w, sy = touch && safe ? safe.y : 0, sb = touch && safe ? safe.y + safe.h : h // (touch: everything sits inside the safe area, the notch's and the rounded corners' insets)
  let pw = touch ? 0.7 * sw : tabs ? Math.max(520, Math.min(720, sw - 24)) : 520, x = sx + (sw - pw) / 2, ww = 0 // (desktop Logbook: up to 720 px wide (Pavel, 2026-11-21: with seven tabs the names were ~10 px at 520; they can be quite a bit larger), never wider than the screen less 12 px a side, never narrower than the other menus)
  if (speaker) {
    if (touch) { ww = Math.max(150 * s, Math.min(210 * s, 0.24 * w)); pw = Math.min(pw, sw - 2 * 12 * s - ww - gap) }
    else if (w >= PORTRAIT_MIN_W * scale) ww = 232 * s
    if (ww > 0) x = sx + (sw - (ww + gap + pw)) / 2 + ww + gap
  }
  const place = (base: MenuLayout): MenuLayout => {
    if (!touch) base.fit = fit
    if (ww <= 0) return base
    const wx = x - gap - ww, pad = (touch ? 6 : 14) * s, plateH = (touch ? 34 : 44) * s, ph = touch ? base.h : 330 * s
    const win = { x: wx, y: base.y, w: ww, h: ph }, box = { x: wx + pad, y: base.y + pad, w: ww - 2 * pad, h: ph - 2 * pad - plateH - 4 * s }
    const iw = Math.min(box.w, box.h * 0.8), ih = iw / 0.8
    return { ...base, portrait: { win, image: { x: box.x + (box.w - iw) / 2, y: box.y + (box.h - ih) / 2, w: iw, h: ih }, plate: { x: wx + pad, y: win.y + ph - pad - plateH, w: ww - 2 * pad, h: plateH } } }
  }
  if (touch) {
    const pad = 10 * s, header = pad + (tabs ? 38 : 26) * s + (compact ? 2 * s : 18 * s + 6 * s), foot = (compact ? 8 : 10) * s, band = sy + TOUCH_TOP_BAND * s, avail = sb - band - 8 * s, minH = compact ? COMPACT_ROW_H : 44 // (Q725 `compact`: no status line, a tighter header and foot, rows down to 40 px: five fit where four did at 800x330)
    const cols = rows > 1 && (avail - header - foot) / rows < (minH - 1) * s ? 2 : 1, per = Math.ceil(Math.max(1, rows) / cols) // (1 px of slack: the compact village screens' five rows sit right at 40 px on 800x330 (Q725 / Q746), and a fractional canvas scale must not flip it to two columns)
    if (cols === 2 && ww <= 0) { pw = Math.min(0.9 * sw, 1.25 * pw); x = sx + (sw - pw) / 2 } // (two columns: a wider panel, still inside the safe area)
    const rowH = Math.max(minH * s, Math.min(56 * s, (avail - header - foot) / per)), ph = header + per * rowH + foot
    const y = band + (tabs ? 0 : Math.max(0, (avail - ph) / 2)) // (the book's tab strip stays put from tab to tab: the panel hangs from the top band)
    return place({ x, y, w: pw, h: ph, rowH, cols, top: y + header, header, pad, titleY: y + pad + 13 * s, titleSize: 24 * s, status: { x: x + 20 * s, y: y + pad + (tabs ? 38 : 26) * s, w: pw - 40 * s, h: compact ? 0 : 18 * s }, ...(tabs ? { tabs: { x: x + pad, y: y + pad - 2 * s, w: pw - 2 * pad, h: 36 * s } } : {}) })
  }
  const pad = 22 * s, rowH = 48 * s, y = DESKTOP_TOP, header = 196 * s, foot = 44 * s, ph = header + rows * rowH + foot
  const gw = 34 * s // (the book's strip leaves this much at each end for the previous / next tab glyphs)
  return place({ x, y, w: pw, h: ph, rowH, cols: 1, top: y + header, header, pad, titleY: y + 40 * s, titleSize: 30 * s, status: { x: x + pad, y: y + 66 * s, w: pw - 2 * pad, h: STATUS_LINES_DESKTOP * 22 * s + 16 * s }, ...(tabs ? { tabs: { x: x + pad + gw, y: y + 16 * s, w: pw - 2 * pad - 2 * gw, h: 40 * s }, tabGlyph: { size: 28 * s, cy: y + 36 * s }, close: { x: x + pw - 22 * s, y: y - 8 * s, w: 30 * s, h: 30 * s } } : {}) })
}

/** The rows' slots (Q329): `cols` columns inside the panel's padding, column by column; a slot is the full row height (a tap anywhere in it picks it). Q627: `right` px of the inner width are left free at the right (the scroll markers' column). */
export function menuRowRects(lay: MenuLayout, rows: number, right = 0): Rect[] {
  const per = Math.ceil(Math.max(1, rows) / lay.cols), gap = lay.cols > 1 ? 0.8 * lay.pad : 0, inner = lay.w - 2 * lay.pad - right, cw = (inner - (lay.cols - 1) * gap) / lay.cols
  return Array.from({ length: rows }, (_, i) => ({ x: lay.x + lay.pad + Math.floor(i / per) * (cw + gap), y: lay.top + (i % per) * lay.rowH, w: cw, h: lay.rowH }))
}

/** Q627 (Pavel 2026-11-23: small wooden square buttons with an up / down arrow in a narrow column right of the rows, only while the list scrolls): the width the rows give up for that column (`scale` = the UI scale before the panel's `fit`). */
export const scrollGutterW = (lay: MenuLayout, touch: boolean, scale = 1): number => (touch ? 48 : 30) * scale * (lay.fit ?? 1)
/** Q627: the two marker cells in that column, inside the panel's padding at the right: up on the first line, down on the last scrolling line (the line above the pinned Back / Close in one column; with two columns the pinned row is the second column's last, so the column's last line is free). Touch cells are at least 44 CSS px wide and the row's height (>= 44). Undefined when the list has no second line for the down marker. */
export function scrollMarkRects(lay: MenuLayout, slots: number, touch: boolean, scale = 1, pinned = false): { up: Rect; down: Rect } | undefined {
  const k = scale * (lay.fit ?? 1), cw = (touch ? 44 : 26) * k, x = lay.x + lay.w - lay.pad - cw, per = Math.ceil(Math.max(1, slots) / lay.cols), downLine = per - 1 - (pinned && lay.cols === 1 ? 1 : 0)
  if (downLine < 1) return undefined
  return { up: { x, y: lay.top, w: cw, h: lay.rowH }, down: { x, y: lay.top + downLine * lay.rowH, w: cw, h: lay.rowH } }
}

/** Q669: a HELD value row (Buy supplies: Left / Right change the quantity, holding Cross buys) keeps its hold ring at the right end: its arrows sit this far (the ring's real width and padding, from `ringOf`; `k` = the UI scale) to the left of where an instant value row's are. */
export function heldValueInset(slot: Rect, k = 1, touch = false, grow = touch ? 0.6 : 0.25): number {
  const gap = (touch ? 1 : 2) * k, ring = ringOf({ x: slot.x, y: slot.y + gap, w: slot.w, h: slot.h - 2 * gap }, k, touch), a = slot.h * 0.5
  return slot.x + slot.w - ring.x + 2 * k + Math.max(0, grow * a - 0.4 * a) // (the ring's real width and its right padding, a small gap, and the right arrow's hit area growing past its edge)
}
/** Q380: a value row's two arrows (squares at the row's right end, left then right), from the row's slot rect. */
export function adjustArrows(slot: Rect, inset = 0): { l: Rect; r: Rect } {
  const a = slot.h * 0.5, y = slot.y + (slot.h - a) / 2, rx = slot.x + slot.w - a * 1.4 - inset
  return { l: { x: rx - a * 2.2, y, w: a, h: a }, r: { x: rx, y, w: a, h: a } }
}
/** Q380: which arrow of a value row the point x (on that row) is on: -1 left, 1 right, 0 neither. Each arrow's hit area grows by `grow` x its size (a finger is wider than the arrow). */
export function adjustAt(slot: Rect, x: number, grow = 0.6, inset = 0): -1 | 0 | 1 {
  const { l, r } = adjustArrows(slot, inset), g = l.w * grow
  if (x >= l.x - g && x <= l.x + l.w + g) return -1
  if (x >= r.x - g && x <= r.x + r.w + g) return 1
  return 0
}

/** The row at (x, y), or -1. */
export function villageMenuPick(lay: MenuLayout, x: number, y: number, rows: number): number {
  const per = Math.ceil(Math.max(1, rows) / lay.cols)
  if (x < lay.x || x > lay.x + lay.w || y < lay.top || y >= lay.top + per * lay.rowH) return -1
  const col = lay.cols === 1 ? 0 : Math.min(lay.cols - 1, Math.floor((x - lay.x) / (lay.w / lay.cols))), i = col * per + Math.floor((y - lay.top) / lay.rowH)
  return i < rows ? i : -1
}

/** Mouse hover on the village menu (Pavel, 2026-11-15): the selection a MOVING pointer at row `hovered` (villageMenuPick, -1 = none) gives: that row when it exists and is enabled, else the selection unchanged. */
export function villageHover(rows: readonly { enabled: boolean }[], sel: number, hovered: number): number {
  return hovered >= 0 && hovered < rows.length && rows[hovered]!.enabled ? hovered : sel
}

/** Q331: the widest free stretch of the touch top band, between x0 and x1, not under any of `rects` that reach into the band (top < `bottom`): where a toast goes while a menu fills the rest of the screen. */
export function bandGap(rects: readonly Rect[], x0: number, x1: number, bottom: number): { x0: number; x1: number } {
  const cuts = rects.filter((r) => r.y < bottom && r.x + r.w > x0 && r.x < x1).map((r) => [Math.max(x0, r.x), Math.min(x1, r.x + r.w)] as const).sort((a, b) => a[0] - b[0])
  let best = { x0, x1: x0 }, at = x0
  for (const [a, b] of [...cuts, [x1, x1] as const]) { if (a - at > best.x1 - best.x0) best = { x0: at, x1: a }; at = Math.max(at, b) }
  return best
}

/** Q583 / Q591 slice 4: the village hold list (src/ui/villageMenu.ts): a description box for the focused row and the rows, laid out for the same number of row places on every ordinary screen, so the panel keeps
 *  its size from screen to screen. Q723 (Pavel 2026-11-26): desktop VISIT_ROWS_DESKTOP = 5 places (the top screen at a real dock has five rows since Q720: Mayor / Harbour master / Inn / Store and Set sail; the
 *  others three choices and Back); touch VISIT_ROWS_TOUCH = 5 too since Q746 (the compact layout, `visitCompact`, keeps five in one column at 800x330, test/villageMenu.test.ts). A screen with more
 *  rows gets more places, up to MENU_ROWS_MAX = 6 (Pavel's answer 1, src/sim/menuList.ts; touch: two columns), and past six the list scrolls
 *  (`visitPlaces`). Desktop: the rows and, under them, the box (VISIT_SLOTS slots). Touch: only the rows are in the panel (VISIT_SLOTS_TOUCH); the description is a card in the top band, between the buttons. */
export const VISIT_ROWS_DESKTOP = 5
export const VISIT_ROWS_TOUCH = 5
/** The row places of an ordinary village screen: 5 on desktop and, since Q746 (Pavel 2026-11-28: "make it 5 everywhere"), 5 on touch too (Q723 had 4 there). */
export const visitBase = (touch: boolean): number => (touch ? VISIT_ROWS_TOUCH : VISIT_ROWS_DESKTOP)
/** Q591 slice 4: the row places the village panel is laid out for, for a screen of `n` shown rows: at least `visitBase`, at most MENU_ROWS_MAX (more rows scroll). */
export const visitPlaces = (n: number, touch: boolean): number => Math.min(MENU_ROWS_MAX, Math.max(visitBase(touch), n))
export const VISIT_SLOTS = VISIT_ROWS_DESKTOP + 1
export const VISIT_SLOTS_TOUCH = VISIT_ROWS_TOUCH
/** Q725 (Pavel 2026-11-26) / Q746 (Pavel 2026-11-28): a touch village screen laid out for five row places stays in ONE column: the header is tight (the one status line, if any, shares the
 *  title's line: `drawHubMenu`) and its rows may be COMPACT_ROW_H = 40 px instead of 44, so at 800x330 five rows fit exactly where four did. Q725 started it on the top screen at a real dock (which shows no
 *  status line: the Mayor's screen has the same news); Q746 makes every touch village screen five places, so every one of them is compact. Six places (more rows) still go to two columns. */
export const COMPACT_ROW_H = 40
export const visitCompact = (touch: boolean, places: number): boolean => touch && places === VISIT_ROWS_TOUCH
/** Q725: the top screen at a real dock shows no status line on touch (only the shout form, the dinghy and a houseboat village keep theirs there). */
export const dockTopNoStatus = (touch: boolean, screen: string, i: { shout?: boolean; dinghy?: true; marina?: unknown }): boolean => touch && screen === 'top' && !i.shout && !i.dinghy && !i.marina
/** The panel's row slots for a hold list of `n` row places (Q584: the train menu's list has six): desktop the rows and the description box, touch the rows only (the description is a card in the top band; more than five rows go to two columns; five are compact, Q725 / Q746). */
export const listSlots = (n: number, touch: boolean): number => (touch ? n : n + 1)
/** Where the village list's rows and its description box are, for the drawing, the mouse and the touch hit tests: the same layout for all (`speaker` = the portrait window is beside the panel; `avoid` = the touch buttons in the top band, the card goes in the widest free stretch left between them). Rows in the order given. */
export function villageListRects(w: number, h: number, touch: boolean, scale = 1, speaker = false, safe?: Rect, avoid: readonly Rect[] = [], n = visitBase(touch), scroll?: { pinned: boolean }, compact = false): { rows: Rect[]; desc: Rect; marks?: { up: Rect; down: Rect }; fit?: number } {
  const ns = listSlots(n, touch), lay = villageMenuLayout(w, h, ns, touch, scale, speaker, safe, false, compact), slots = menuRowRects(lay, ns, scroll ? scrollGutterW(lay, touch, scale) : 0), rows = slots.slice(0, n) // (Q627: a scrolling list gives the rows' right end to the marker column; the desktop description box stays full width)
  const marks = scroll ? scrollMarkRects(lay, n, touch, scale, scroll.pinned) : undefined, m = marks ? { marks } : {}
  if (!touch) return { rows, desc: menuRowRects(lay, ns)[n]!, ...m, ...(lay.fit !== undefined ? { fit: lay.fit } : {}) } // (Q670: the desktop shrink, so a hit test scales its insets as the drawing does)
  const sx = safe?.x ?? 0, sw = safe?.w ?? w, sy = safe?.y ?? 0, band = TOUCH_TOP_BAND * scale, g = bandGap(avoid, sx + 8 * scale, sx + sw - 8 * scale, sy + band)
  return { rows, desc: { x: g.x0, y: sy + 8 * scale, w: Math.max(0, g.x1 - g.x0 - 8 * scale), h: band - 16 * scale }, ...m }
}
/** The row (0..n-1) of the first `n` list rows that contains (x, y), or -1. */
export function villageListAt(r: { rows: readonly Rect[] }, n: number, x: number, y: number): number {
  for (let i = 0; i < Math.min(n, r.rows.length); i++) { const q = r.rows[i]!; if (x >= q.x && x <= q.x + q.w && y >= q.y && y < q.y + q.h) return i }
  return -1
}
