// The one table of controls, for the on-screen overlay (and later the pause menu and tutorial).
// Face buttons are named by position (south = Cross / A / B, east = Circle / B / A, west = Square / X / Y, north = Triangle / Y / X),
// so the same table serves every pad family. Pure data: no engine, no DOM. `works: false` means planned (shown dimmed, "soon"). Three sets: play (the default), debug (L1 held: what the buttons do then) and the map screen. The logic that decides which applies is src/input/controlMode.ts.
// THE WORDS ARE IN src/content/text/en/controls.yaml (Q779; src/content/controls.ts fills them in): this file keeps the structure (the slots, the glyphs, `works`, which screen owns which
// button, which footer entry is hidden when). The words used only in local runs (the debug mode's panel and the report keys, the debug tail of two lines) stay HERE in code:
// Pavel does not rewrite them and a player never sees them. Filters never compare words, only ids and flags, so a rewrite cannot break them.

import type { Actions } from './controlMode.ts'
import { TRAVEL_TEXT } from '../content/menu.ts'
import { CONTROLS_TEXT as T, TALK_FOOTER_WORDS, type KeyWords, type PadFamilyName } from '../content/controls.ts'
import { villageText } from '../content/village.ts'

import type { PadSlot } from '../sim/inlineGlyphs.ts'
export type { PadSlot }

/** The footers' small words ('select', 'choose', 'tab'...), for the pad footers drawn in src/ui and src/main.ts: a picture of the button, then one of these. */
export { FOOTER_WORDS } from '../content/controls.ts'

/** The name printed on a button of each pad family (Pavel, 2026-11-16: "the lines aren't enough to communicate which key does what": the controls panel names the button in front of each label). */
/** The name of the right stick's click (R3) on each pad family (the spyglass's button). */
export const padStickClickName = (family: PadFamilyName): string => T.stickClick[family]
export const padButtonName = (slot: PadSlot, family: PadFamilyName): string => T.padNames[family][slot]

export interface PadControl {
  slot: PadSlot
  label: string
  works: boolean
}

export interface KeyControl {
  /** Glyph ids (see src/ui/glyphs.ts) drawn left to right before the label. */
  glyphs: string[]
  label: string
  works: boolean
}

/** A screen's own lines as controls (only the slots it owns). */
const rows = (labels: Partial<Record<PadSlot, string>>): Partial<Record<PadSlot, PadControl>> =>
  Object.fromEntries(Object.entries(labels).map(([slot, label]) => [slot, { slot: slot as PadSlot, label, works: true }]))

/** Play mode: every slot once. */
/** Debug mode (L1 / ` held) exists only in local runs (the dev server; vitest counts as one): the published game's panel does not offer it (Pavel, 2026-11-18, 0.2.1). */
const DEBUG_LOCAL = !!import.meta.env?.DEV
const PLAY_SLOTS: readonly PadSlot[] = ['l2', 'l1', 'share', 'dpad', 'lstick', 'r2', 'r1', 'options', 'north', 'east', 'west', 'south', 'rstick']
/** (The two debug tails are dev-only words: they stay in code.) */
const PLAY_TAIL: Partial<Record<PadSlot, string>> = DEBUG_LOCAL ? { l1: '; hold: debug mode', share: '; with L1: send a picture to Claude' } : {} // (Q609 / Q614: the send is local runs only, on every screen)
/** A button with no line in pad.play (it does nothing while sailing, e.g. Circle) gets no label, like look-around and the spyglass (Pavel 2026-11-29: no 'not used' lines). */
export const PAD_CONTROLS: readonly PadControl[] = PLAY_SLOTS.flatMap((slot) => (T.pad.play[slot] ? [{ slot, label: T.pad.play[slot] + (PLAY_TAIL[slot] ?? ''), works: true }] : []))

/** Q630: looking around while the boat rides a train (src/sim/lookAround.ts): the views, the turn and the way back; the menus still open and look-around resumes in the same view when they close; Cross does nothing (go back first to leave the train). */
/** A screen that owns some buttons, for look-around and the spyglass: only the buttons with a line there; a button that does nothing on that screen gets no label (Pavel 2026-11-29: no 'not used' lines). In PAD_CONTROLS order. */
const ownOnly = (own: Partial<Record<PadSlot, PadControl>>): readonly PadControl[] => PLAY_SLOTS.flatMap((slot) => (own[slot] ? [own[slot]!] : []))
export const PAD_LOOK_CONTROLS: readonly PadControl[] = ownOnly(rows(T.pad.look))
/** Q677: the spyglass (src/sim/spyglass.ts): it owns the right stick, the D-pad and Circle; the world stands still. */
const GLASS_ROWS = rows(T.pad.glass)
/** The spyglass's pad rows (Q678): Square takes a photo ONLY with a camera (Harold's gift, Q660 S2); without one Square has no line, like every button that does nothing in the spyglass. */
export const padGlassControls = (camera: boolean): readonly PadControl[] => ownOnly(camera ? { ...GLASS_ROWS, west: { slot: 'west', label: T.pad.glassCamera, works: true } } : GLASS_ROWS)
export const PAD_GLASS_CONTROLS: readonly PadControl[] = padGlassControls(false)
/** The pad glyph footer of the spyglass: the photo button only with a camera. */
export const glassFooterItems = (camera: boolean): [PadSlot, string][] => [['rstick', T.keyFooter.glass.aim.label!], ['dpad', T.keyFooter.glass.zoom.label!], ...(camera ? [['west', T.keyFooter.glass.photo.label!] as [PadSlot, string]] : []), ['east', T.words.close]]
/** The keyboard control list; with a camera the spyglass row names the photo key (Q678). */
export const keyControls = (camera: boolean): readonly KeyControl[] => (camera ? KEY_CONTROLS.map((k) => (k.glyphs.includes('key_y') ? { ...k, label: T.spyglassCamera.replaceAll('{label}', k.label) } : k)) : KEY_CONTROLS)

/** A footer entry: its key names and its words (its own, else the shared word given). `id` lets a filter pick an entry without comparing words. */
export interface MapControl { keys: string; label: string; id?: string }
const entry = (id: string, e: KeyWords, word?: string): MapControl => ({ id, keys: e.keys, label: e.label ?? word ?? '' })
/** A footer line: "keys: label" for each entry, three spaces apart. */
const footerOf = (l: readonly MapControl[]): string => l.map((c) => `${c.keys}: ${c.label}`).join('   ')
const W = T.words

/** The spyglass's hint line on the keyboard (a pad shows glyphs, touch has its Back button and drags). */
export const KEY_GLASS_CONTROLS: readonly (MapControl & { camera?: boolean })[] = [
  entry('aim', T.keyFooter.glass.aim),
  entry('zoom', T.keyFooter.glass.zoom),
  { ...entry('photo', T.keyFooter.glass.photo), camera: true },
  entry('close', T.keyFooter.glass.close, W.close),
  entry('pause', T.keyFooter.glass.pause, W.pause),
]
/** The spyglass's key footer; the photo hint only with a camera (Q678: no Square or Photo anything without one). */
export const glassFooter = (camera = false): string => footerOf(KEY_GLASS_CONTROLS.filter((c) => camera || !c.camera))
/** The targeting panel's hint line on the keyboard (touch: tap a label or an entry, press and hold a row to do it). */
export const KEY_BATTLE_CONTROLS: readonly MapControl[] = [
  entry('target', T.keyFooter.battle.target), entry('action', T.keyFooter.battle.action), entry('choice', T.keyFooter.battle.choice), entry('doIt', T.keyFooter.battle.doIt), entry('mouse', T.keyFooter.battle.mouse), entry('pause', T.keyFooter.battle.pause, W.pause),
]
export const battleFooter = (): string => footerOf(KEY_BATTLE_CONTROLS)
/** The footer of the Give up question and the outcome panel (Q585): hold rows, no labels to aim at. */
export const KEY_BATTLE_LIST_CONTROLS: readonly MapControl[] = [
  entry('choose', T.keyFooter.battleList.choose), entry('doIt', T.keyFooter.battleList.doIt), entry('mouse', T.keyFooter.battleList.mouse), entry('pause', T.keyFooter.battleList.pause, W.pause),
]
export const battleListFooter = (): string => footerOf(KEY_BATTLE_LIST_CONTROLS)

/** The main menu's footer on the keyboard (Q373); the pad's glyph footer is in src/ui/title.ts. */
export const KEY_TITLE_CONTROLS: readonly MapControl[] = [
  entry('select', T.keyFooter.title.select, W.select),
  entry('change', T.keyFooter.title.change, W.change), // (Q640 the train to ride, Q651 the place to resume from)
  entry('choose', T.keyFooter.title.choose, W.choose),
  entry('cancel', T.keyFooter.title.cancel, W.cancel),
]
export const titleFooter = (change = true): string => footerOf(KEY_TITLE_CONTROLS.filter((c) => change || c.id !== 'change'))

/** The conversation's hint line on the keyboard (a pad shows glyphs, touch taps and has its SKIP button): the words are talk.yaml's footer labels. */
export const KEY_TALK_CONTROLS: readonly MapControl[] = [
  entry('next', T.keyFooter.talk.next, TALK_FOOTER_WORDS.next),
  entry('showAll', T.keyFooter.talk.showAll, TALK_FOOTER_WORDS.showAll),
  entry('click', T.keyFooter.talk.click, W.click),
  entry('pause', T.keyFooter.talk.pause, TALK_FOOTER_WORDS.pause),
]
/** The keyboard footer of a conversation; `showAll` false leaves out the Backspace: show all hint (Q488: only shown while it would change something). */
export const talkFooter = (showAll = true): string => footerOf(KEY_TALK_CONTROLS.filter((c) => showAll || c.id !== 'showAll'))

/** The docking scene's and the village menu's hint lines on the keyboard (a pad shows the lists above; touch has its SKIP button and taps). */
export const KEY_CINEMATIC_CONTROLS: readonly MapControl[] = [
  entry('skip', T.keyFooter.cinematic.skip),
  entry('pause', T.keyFooter.cinematic.pause, W.pause),
]
export const KEY_DOCK_CONTROLS: readonly MapControl[] = [
  entry('select', T.keyFooter.dock.select, villageText('footSelect')),
  entry('choose', T.keyFooter.dock.choose, villageText('footChoose')),
  entry('goUndock', T.keyFooter.dock.goUndock), // (the default press-list footer of a hub menu; since Q591 no village or train screen uses it: they use listKeyFooter / menuFooter)
  entry('click', T.keyFooter.dock.click, W.click),
  entry('pause', T.keyFooter.dock.pause, villageText('footPause')),
]
/** Q591: a menu's hint line on the keyboard, made from how it chooses (src/sim/menuList.ts MenuSpec): Up / Down select, (hold) Enter / Space to choose, Backspace / Esc back only in a menu where Circle goes back
 *  (no in-game menu since Pavel 2026-11-22: their held Back row goes back), the mouse, P pause. Was the village list's KEY_VISIT_CONTROLS (Q583). The words of select, choose, back and pause are village.yaml's footer labels. */
export const KEY_LIST_CONTROLS = (m: { choose: 'hold' | 'press'; circle: 'back' | 'none'; values?: boolean }): readonly MapControl[] => [
  entry('select', T.keyFooter.list.select, villageText('footSelect')),
  ...(m.values ? [entry('change', T.keyFooter.list.change, W.change)] : []),
  entry('choose', m.choose === 'hold' ? T.keyFooter.list.chooseHold : T.keyFooter.list.choosePress, villageText('footChoose')),
  ...(m.circle === 'back' ? [entry('back', T.keyFooter.list.back, villageText('footBack'))] : []),
  m.choose === 'hold' ? entry('mouse', T.keyFooter.list.holdRow) : entry('mouse', T.keyFooter.list.click, W.click),
  entry('pause', T.keyFooter.list.pause, villageText('footPause')),
]
export const listKeyFooter = (m: { choose: 'hold' | 'press'; circle: 'back' | 'none'; values?: boolean }): string => footerOf(KEY_LIST_CONTROLS(m))
/** The Quests menu's footer on the keyboard (Q346). */
export const KEY_QUESTS_CONTROLS: readonly MapControl[] = [
  entry('select', T.keyFooter.quests.select, W.select),
  entry('tab', T.keyFooter.quests.tab, W.tab),
  entry('choose', T.keyFooter.quests.choose, W.choose), // (Q694, 2026-11-24: the long list of held rows ran the desktop footer to three lines, over the panel's border; the held rows say 'hold to ...' in their notes, and on a held lumber / supplies / Add a point / respec / Let them go / Villages row the footer names the hold itself)
  entry('closeBack', T.keyFooter.quests.closeBack),
]
/** The ship's book's key footer (Q384: it also names the tab keys). */
/** (Q655: on the Villages tab Enter is a hold to travel. Q657 / Q747: on a skill page's Add a point (the Crew tab, Skills, press a skill) it is a hold to add a point; Q657 S3: on 'Let them go' it is a hold to send a hired hand home. `hold` = the label of that hold.) */
/** `sideBySide` (Pavel 2026-11-25): an opened photo or Almanac entry with two buttons side by side: the arrows all select there, only Tab switches tabs. */
export const questsFooter = (villages = false, hold?: string, sideBySide = false): string => footerOf(KEY_QUESTS_CONTROLS.flatMap((c) => {
  const keys = sideBySide && c.id === 'select' ? T.keyFooter.quests.arrows.keys : sideBySide && c.id === 'tab' ? T.keyFooter.quests.tabOnly.keys : c.keys
  const label = villages && c.id === 'choose' ? TRAVEL_TEXT.hold : hold && c.id === 'choose' ? T.questsHold.replaceAll('{hold}', hold) : c.label
  return [{ keys, label }, ...(villages && c.id === 'choose' ? [{ keys: T.keyFooter.quests.waypoint.keys, label: TRAVEL_TEXT.mark }] : [])] // (Q716: the Villages tab's X / Delete = waypoint, after Enter)
}))
/** Q674: the keyboard footer of the spyglass's retake panel (`back` = the word for Esc / Backspace). */
export const retakeFooter = (back: string): string => footerOf([entry('select', T.keyFooter.retake.select, W.select), entry('choose', T.keyFooter.retake.choose, W.choose), entry('back', T.keyFooter.retake.back, back)])
export const cinematicFooter = (): string => footerOf(KEY_CINEMATIC_CONTROLS)
export const dockFooter = (): string => footerOf(KEY_DOCK_CONTROLS)

/** Debug mode (L1 held): only the slots that mean something then; none of these work without L1. (Dev-only words: they stay in code.) */
export const PAD_DEBUG_CONTROLS: readonly PadControl[] = [
  { slot: 'l1', label: 'Debug mode (held): this panel, collision circles; + touchpad: maps fully revealed / as discovered (also on the map)', works: true }, // (Q565)
  { slot: 'south', label: 'Freeze / unfreeze time (press)', works: true },
  { slot: 'north', label: 'Ludicrous speed (hold)', works: true },
  { slot: 'west', label: 'Time of day back (hold)', works: true },
  { slot: 'east', label: 'Time of day forward (hold; drifts the dunes too)', works: true },
  { slot: 'dpad', label: 'Scene (left / right); storm tier (up); storm (down: press = coming, hold 1 s = on top)', works: true }, // (Pavel 2026-11-28: the storm keys moved here from L2 / L3)
  { slot: 'share', label: 'Send a picture to Claude', works: true }, // (Q614: was the debug info text)
  { slot: 'options', label: 'Pirates leave you alone on / off', works: true },
  { slot: 'l2', label: 'Attack mode on / off (press; L2 also brakes)', works: true }, // (Q790, Pavel 2026-11-29: invincible, every shot hits; 2026-11-30: one hit wipes the part)
  { slot: 'r2', label: 'Next vessel: dinghy, sailboat, small / medium / large ship (press; R2 also throttles)', works: true }, // (Pavel 2026-11-30: "Can you add a debug key to change the current vessel? Just cycle through all the valid ones.")
  { slot: 'r1', label: 'Pirate base destroyed on / off (press)', works: true }, // (Q794 groundwork)
  { slot: 'rstick', label: 'Base ready: click the right stick (R3): the ship 120 m from the pirate base, walls breakable', works: true }, // (Q772 S3b)
  { slot: 'lstick', label: 'Play the pirate base ending now: click the left stick (L3)', works: true }, // (Q772 S5)
]

/** The pause menu's footer on the keyboard (a pad shows glyphs instead, src/ui/pauseMenu.ts). */
export const KEY_MENU_CONTROLS: readonly MapControl[] = [
  entry('tab', T.keyFooter.menu.tab, W.tab),
  entry('select', T.keyFooter.menu.select, W.select),
  entry('change', T.keyFooter.menu.change, W.change),
  entry('activate', T.keyFooter.menu.activate, W.activate),
  entry('click', T.keyFooter.menu.click, W.click),
  entry('resume', T.keyFooter.menu.resume),
]
export const menuFooter = (): string => footerOf(KEY_MENU_CONTROLS)

/** The map screen, as footer hints: `keys` then `label` (generic names, the same for every pad family). `glyphs` = the pictures the map's footer shows before the label (Q447, like the ship's book): pad slots (`dpad_up` / `dpad_down` = the d-pad with that arm lit) or keyboard glyph ids (src/ui/glyphs.ts). */
export interface MapGlyphControl extends MapControl { glyphs: readonly string[] }
const MAP_IDS = ['close', 'cursor', 'pan', 'zoom', 'waypoint', 'clear', 'legend'] as const
const PAD_MAP_GLYPHS: Record<(typeof MAP_IDS)[number], readonly string[]> = { close: ['east', 'share'], cursor: ['lstick'], pan: ['rstick'], zoom: ['dpad_up', 'dpad_down'], waypoint: ['south'], clear: ['west'], legend: ['north'] }
const KEY_MAP_GLYPHS: Record<(typeof MAP_IDS)[number], readonly string[]> = { close: ['key_m', 'key_esc', 'key_backspace'], cursor: ['key_w', 'key_a', 'key_s', 'key_d'], pan: ['key_arrows'], zoom: ['key_minus', 'key_equals'], waypoint: ['key_enter', 'key_space'], clear: ['key_delete', 'key_x'], legend: ['key_l'] }
export const PAD_MAP_CONTROLS: readonly MapGlyphControl[] = MAP_IDS.map((id) => ({ ...entry(id, T.map.pad[id]), glyphs: PAD_MAP_GLYPHS[id] }))
export const KEY_MAP_CONTROLS: readonly MapGlyphControl[] = MAP_IDS.map((id) => ({ ...entry(id, T.map.keys[id]), glyphs: KEY_MAP_GLYPHS[id] }))
/** The map screen's footer in touch mode (no key or pad names). */
export const TOUCH_MAP_FOOTER = `${T.map.touch.line1}\n${T.map.touch.line2}`
/** The footer of the map screen (lines joined by a newline: the hints are many, so they are split over two lines). */
export const mapFooter = (pad: boolean): string => {
  const parts = (pad ? PAD_MAP_CONTROLS : KEY_MAP_CONTROLS).map((c) => `${c.keys}: ${c.label}`), half = Math.ceil(parts.length / 2)
  return `${parts.slice(0, half).join('   ')}\n${parts.slice(half).join('   ')}`
}
/** The legend's last line when it needs several parts (src/ui/map.ts): the button that steps it: the Legend button on touch, the pad's north button (Triangle / Y / X) on a pad, L on the keyboard. */
export const legendNextHint = (touch: boolean, pad: PadFamilyName | boolean): string => T.map.legendNext.replaceAll('{button}', touch ? T.map.legendButton : pad ? T.padNames[typeof pad === 'string' ? pad : 'playstation'].north : T.map.legendKey) // (a pad of a known family: ITS name for the north button; a pad of no known family: the PlayStation's)

const keyLine = (glyphs: string[], label: string): KeyControl => ({ glyphs, label, works: true })
export const KEY_CONTROLS: readonly KeyControl[] = [ // Q743 (Pavel 2026-11-28: "the desktop controls panel is very crowded and has references to queue work items"): short player words, one line each; the details live in docs/controls.md and the on-screen prompts
  keyLine(['key_arrows_horizontal'], T.keyboard.steer),
  keyLine(['key_arrow_up'], T.keyboard.speedUp),
  keyLine(['key_arrow_down', 'key_space'], T.keyboard.brake),
  keyLine(['key_minus', 'key_equals', 'mouse_scroll'], T.keyboard.zoom),
  keyLine(['mouse_drag'], T.keyboard.drag),
  keyLine(['key_r'], T.keyboard.cameraBack),
  keyLine(['key_tilde'], DEBUG_LOCAL ? 'Show / hide list; hold: debug mode' : T.keyboard.list), // (the local-run wording is dev-only: it stays in code)
  keyLine(['key_p'], T.keyboard.pause),
  keyLine(['key_m'], T.keyboard.map),
  keyLine(['key_c'], T.keyboard.music),
  keyLine(['mouse_click'], T.keyboard.speaker),
  keyLine(['key_z'], T.keyboard.minimapNorth),
  keyLine(['key_n'], T.keyboard.lanterns),
  keyLine(['key_v'], T.keyboard.minimapRange),
  keyLine(['key_q'], T.keyboard.logbook),
  keyLine(['key_e'], T.keyboard.interact),
  keyLine(['key_backspace'], T.keyboard.trainLook),
  keyLine(['key_f'], T.keyboard.aim),
  keyLine(['key_y'], T.keyboard.spyglass), // (keyControls adds the photo key with a camera)
  ...(DEBUG_LOCAL ? [keyLine([], 'F8: report to Claude (local runs)')] : []), // (Q609; dev-only: it stays in code)
]

/** Debug mode (the ` key held): none of these work without it. (Dev-only words: they stay in code.) */
export const KEY_DEBUG_CONTROLS: readonly KeyControl[] = [
  { glyphs: ['key_b'], label: 'Freeze / unfreeze time (press)', works: true },
  { glyphs: ['key_l'], label: 'Ludicrous speed (hold)', works: true },
  { glyphs: ['key_bracket_open', 'key_bracket_close'], label: 'Previous / next test scene', works: true },
  { glyphs: ['key_comma', 'key_period'], label: 'Time of day back / forward (hold; forward drifts the dunes too)', works: true },
  { glyphs: [], label: 'O: pirates leave you alone on / off', works: true },
  { glyphs: [], label: 'G: storm (press: coming; hold 1 s: on top of you)', works: true },
  { glyphs: [], label: 'I: storm tier for G: Squall / Dust storm / Haboob / Fury (cycles)', works: true }, // (Q558 S5)
  { glyphs: [], label: 'M: maps fully revealed / as discovered (also on the map)', works: true }, // Q565
  { glyphs: [], label: 'K: attack mode on / off (invincible, one-shot hits)', works: true }, // Q790
  { glyphs: [], label: 'V: next vessel (dinghy, sailboat, small / medium / large ship)', works: true }, // (Pavel 2026-11-30: "Can you add a debug key to change the current vessel? Just cycle through all the valid ones.")
  { glyphs: [], label: 'J: pirate base destroyed on / off', works: true }, // Q794 groundwork
  { glyphs: [], label: 'H: base ready (the ship 120 m from the pirate base, walls breakable)', works: true }, // Q772 S3b
  { glyphs: [], label: 'U: play the pirate base ending now (the base collapses, the flight and the credits)', works: true }, // Q772 S5
]

/** Where a touch callout points (src/input/touchCallouts.ts places it next to that widget). */
export type TouchTarget = 'steer' | 'look' | 'pinch' | 'lever' | 'pause' | 'map' | 'quests' | 'help' | 'minimap' | 'interact' | 'aim' | 'view' | 'glass'
/** The callout text of a touch action (its words are controls.yaml's `touch`; '' = no callout). */
const ts = (action: string): string => T.touch[action] ?? ''
/** The touch route of every game action (Q251; every `Actions` field has a row, a test pins that) plus the touch-only settings (tilt, fullscreen). `short` = the callout text (the player's words); `label` and `gesture` describe the route for the docs and the tests and are never shown on screen, so they stay here. */
export interface TouchControl { action: keyof Actions | 'tilt' | 'fullscreen'; gesture: string; label: string; short: string; target?: TouchTarget; works: boolean }
export const TOUCH_CONTROLS: readonly TouchControl[] = [
  { action: 'mode', gesture: 'automatic', label: 'Play, debug, map and pause screens follow what is open (debug mode: planned, stage 3)', short: ts('mode'), works: true },
  { action: 'throttle', gesture: 'lever, right edge, above the notch', label: 'Throttle: slide the lever up; it STAYS where you leave it (slide down to the notch for 0)', short: ts('throttle'), target: 'lever', works: true },
  { action: 'brake', gesture: 'lever, below the notch', label: 'Brake: slide the lever below the notch; it springs back to 0 when you let go', short: ts('brake'), target: 'lever', works: true },
  { action: 'togglePause', gesture: 'Pause button, top left', label: 'Pause menu: sound, rumble (Rumble row: tap its left arrow down to Off) and settings in five tabs (Game, Sound, Controls, Display, About; the controller picture is the Controls tab on a desktop, touch has the ? callouts instead: tap a tab on the strip at the top; then tap a row; the left / right arrow of a value row changes it; the dimmed area above or below the rows resumes; Game tab, once a village with a dock is found: Travel to < village >, the arrows pick the village, a tap anywhere else on the row travels there)', short: ts('togglePause'), target: 'pause', works: true },
  { action: 'openMap', gesture: 'Map button, top right', label: 'World map (one finger pans, two fingers zoom, a tap moves the cursor; the WP button sets a waypoint there)', short: ts('openMap'), target: 'map', works: true },
  { action: 'openQuests', gesture: 'Logbook button, top right row', label: 'Logbook: quests (lumber jobs, lost travelers), log, almanac (what you have come across), inventory, crew (tap the Captain for your skills, a hired hand to let them go: hold), purse, ship, villages (hold a village to travel there, tap one for the waypoint); the world stands still while it is open', short: ts('openQuests'), target: 'quests', works: true },
  { action: 'quests', gesture: 'tap a tab or a row of the Logbook (the lumber row, a supplies row: hold)', label: 'Logbook: tap a tab to open it; on Quests tap a quest = waypoint there (again: remove it); on a long Log or Almanac tap the up / down arrows at the right of the rows to scroll a page; on the Almanac tap an entry to read it (More turns its pages, Back returns); on Inventory hold a finger on the lumber row to toss one load, or on a supplies row to toss the whole lot (its ring fills); on Crew tap the Captain for your skills, tap a skill for its page and hold a finger on Add a point (its ring fills), tap Back to return; on Villages hold a finger on a village to travel there, a short tap puts the waypoint on it (again: removes it); the LOGBOOK button closes it (no row does)', short: ts('quests'), works: true },
  { action: 'title', gesture: 'touch a row of the main menu (shown when the game starts)', label: 'Main menu: touch a row = select + choose (New game for a returning player: touch it twice; another row cancels; Ride a train, once a train has been seen: touch the left / right arrow to pick the train, anywhere else on the row to ride it)', short: ts('title'), works: true },
  { action: 'battle', gesture: 'tap a part\'s label or a row of the strip, press and HOLD a row (the actions, Back to the helm, the Give up question, the outcome); after your action a tap skips the slow-motion shot / continues past the result; after a fight: tap = the next line, SKIP = skip the scene', label: 'Targeting: tap a label to aim at that part, tap a row (Cannons, Defense, Interact, Back to the helm) to choose it, tap an arrow on a row to switch its choice (Cannons: round shot / chain shot; Defense: Brace / Patch; Interact: Hail / Give up; round and round), and press and HOLD a row until its ring is full to do it (Interact with Give up chosen asks first, in two rows: Give up / Fight on; the rows of the outcome panel are held too); Back to the helm, the last row, is the only way out of the panel and the world resumes (buttons at least 44 px); after your action a frozen slow-motion shot shows it and a tap skips it / continues past the result; after a fight (the outcome scene) a tap is the next line and SKIP ends the scene', short: ts('battle'), works: true },
  { action: 'openAim', gesture: 'AIM button left of the Interact button (only while a pirate is in reach)', label: 'Aim at a pirate: the world freezes; pick a weapon and a part on the parchment. (Photos are taken in the spyglass.)', short: ts('openAim'), target: 'aim', works: true },
  { action: 'openGlass', gesture: 'GLASS button left of the AIM button (play mode); riding a train, looking from the boat or the tug: GLASS at the bottom right (Q703)', label: 'Spyglass: the world stands still; it shows the name of what is in the middle, and a pirate ship\'s crew', short: ts('openGlass'), target: 'glass', works: true },
  { action: 'glass', gesture: 'drag to aim, two fingers pinch to zoom, the PHOTO button (only with a camera) takes a photo (a retake: tap a row to choose), the Back button closes it', label: 'Spyglass: drag to turn it, pinch to zoom in and out, Photo (once Harold has given you a camera) photographs what is centered (a second photo of the same subject shows the old and the new side by side: tap Keep the new one or Keep the old one; Back keeps the old one), Back closes it', short: ts('glass'), works: true },
  { action: 'closeMap', gesture: 'X button, top right (on the map)', label: 'Close the map', short: ts('closeMap'), works: true },
  { action: 'resetCamera', gesture: 'no button on touch (key R; the pad has none since Q677)', label: 'Reset camera behind the ship (no touch button: it did nothing a drag does not)', short: ts('resetCamera'), works: true },
  { action: 'cycleLanterns', gesture: 'Pause menu, Display tab, Ship lanterns row', label: 'Ship lanterns auto / on / off (the pause menu\'s Display tab; there is no button on the play screen)', short: ts('cycleLanterns'), works: true },
  { action: 'cycleMinimap', gesture: 'tap the minimap, top left', label: 'Minimap range near / mid / far (the pause menu rows Minimap and Minimap north up switch it off and turn it)', short: ts('cycleMinimap'), target: 'minimap', works: true },
  { action: 'interact', gesture: 'Aboard / Home / Salvage button above the lever (only while someone or something is in reach)', label: 'Take a stranded traveler aboard (Aboard), bring one home at their village pier where no dock is free (Home; stop close first), or salvage a sunk pirate ship\'s wreck for lumber (Salvage); in a race the button reads QUIT: hold it to quit the race', short: ts('interact'), target: 'interact', works: true },
  { action: 'dockHold', gesture: 'Hold the Dock / Line / Train / Catch / Shout button above the lever (Dock: only near a free dock of a found village, slow; Shout: near a village with no dock, slow; Line: the dock is in use, hold to get in line; Train: only beside a car of a train, matching its speed and heading; Catch: shown instead of Train when the train is busy, hold to catch up with it)', label: 'Docking, shouting or coming alongside: hold the button about 2 s, the ring fills, then the ship docks (heaves to and shouts, or comes alongside the train) itself', short: ts('dockHold'), target: 'interact', works: true },
  { action: 'look', gesture: 'VIEW button above the lever while riding a train; then < > step the views, a drag turns, VIEW again goes back', label: 'Look around while riding a train: tap VIEW (above the lever, left of LEAVE), then the < and > buttons step the views (from your boat, from the tug, trackside), drag to turn the view, VIEW again goes back (the pause menu, the map and the Logbook keep your place)', short: ts('look'), target: 'view', works: true },
  { action: 'skipCinematic', gesture: 'Skip button, top right, while docking or leaving or in the opening', label: 'Skip the docking / coming alongside / catching up with a train / leaving scene, or the next part of the opening scene of a new game (the village, the storms, the battered village)', short: ts('skipCinematic'), target: 'map', works: true },
  { action: 'talk', gesture: 'tap the conversation (next line, then your reply); the SKIP button shows all the text at once', label: 'Conversation: a tap finishes the line being typed, then goes to the next line, then picks your reply; Skip shows the rest of the text at once (it never skips your reply)', short: ts('talk'), works: true },
  { action: 'dockMenu', gesture: 'press and HOLD a row of the village list until its ring fills (let go early to cancel)', label: 'Village list and train menu: press and HOLD a row until its ring fills (let go early to cancel; on the Inn Hire crew screen a row hires that villager, on the Store screen it buys or sells); sail logo screen: tap an arrow of Emblem / Color to step it that way, the rest of the row steps it forward, press and hold Back to return; Store screen: tap an arrow of Buy supplies to change how many, press and hold the rest of the row to buy; a long list shows up / down arrows at its right: tap one to scroll a page; the village list has no Back button (press and hold its Back row to go up a level, Set sail to leave)', short: ts('dockMenu'), works: true },
  { action: 'toggleNorthUp', gesture: 'pause menu row Minimap north up', label: 'Minimap north up / heading up (key Z; the pad uses this pause-menu row)', short: ts('toggleNorthUp'), works: true },
  { action: 'placeWaypoint', gesture: 'WP button on the map (below the X), or tap the cursor again', label: 'Map: set a waypoint at the cursor (a tap moves the cursor); on the waypoint it removes it. HOLD the WP button (cursor on a village with a dock), or a finger on such a village: fast travel there', short: ts('placeWaypoint'), works: true },
  { action: 'cycleLegend', gesture: 'Legend button on the map (left of WP)', label: 'Map legend: show / hide (a phone that cannot hold it all steps through its parts first)', short: ts('cycleLegend'), works: true },
  { action: 'clearWaypoint', gesture: 'WP button while the cursor is on the waypoint', label: 'Map: clear the waypoint', short: ts('clearWaypoint'), works: true },
  { action: 'musicHeld', gesture: 'pad: hold D-pad right (a tap = the next piece)', label: 'Music off / on (hold D-pad right; the pause menu\'s Music row also sets it)', short: ts('musicHeld'), works: true },
  { action: 'nextMusic', gesture: 'no button yet (planned: stage 3; the pad has D-pad right, the keyboard C)', label: 'The next piece of music (the playlist moves on by itself at the end of each piece)', short: ts('nextMusic'), works: false },
  { action: 'toggleControls', gesture: '"?" button, top right row', label: 'Show / hide this help', short: ts('toggleControls'), target: 'help', works: true },
  { action: 'stepScene', gesture: 'debug toggle (planned: stage 3; the pause menu Scene row works now)', label: 'Previous / next test scene', short: ts('stepScene'), works: false },
  { action: 'scrub', gesture: 'debug toggle (planned: stage 3)', label: 'Time of day back / forward', short: ts('scrub'), works: false },
  { action: 'toggleFreeze', gesture: 'debug toggle (planned: stage 3)', label: 'Freeze / unfreeze time', short: ts('toggleFreeze'), works: false },
  { action: 'boost', gesture: 'debug toggle (planned: stage 3)', label: 'Ludicrous speed', short: ts('boost'), works: false },
  { action: 'toggleMapReveal', gesture: 'debug toggle (planned: stage 3)', label: 'Maps fully revealed / as discovered (dev)', short: ts('toggleMapReveal'), works: false },
  { action: 'debugStorm', gesture: 'debug toggle (planned: stage 3)', label: 'Storm: coming / on top of you (dev)', short: ts('debugStorm'), works: false },
  { action: 'cycleStormTier', gesture: 'debug toggle (planned: stage 3)', label: 'Storm tier for the storm key: Squall / Dust storm / Haboob / Fury (dev)', short: ts('cycleStormTier'), works: false },
  { action: 'togglePirates', gesture: 'debug toggle (planned: stage 3)', label: 'Pirates leave you alone on / off (dev)', short: ts('togglePirates'), works: false },
  { action: 'toggleBase', gesture: 'debug toggle (planned: stage 3)', label: 'Pirate base destroyed on / off (dev)', short: ts('toggleBase'), works: false },
  { action: 'baseReady', gesture: 'debug toggle (planned: stage 3)', label: 'Base ready: the ship 120 m from the pirate base, its walls breakable (dev)', short: ts('baseReady'), works: false },
  { action: 'playEnding', gesture: 'debug toggle (planned: stage 3)', label: 'Play the pirate base ending now (dev)', short: ts('playEnding'), works: false },
  { action: 'cycleVessel', gesture: 'debug toggle (planned: stage 3)', label: 'Next vessel: dinghy, sailboat, small / medium / large ship (dev)', short: ts('cycleVessel'), works: false },
  { action: 'toggleAttack', gesture: 'debug toggle (planned: stage 3)', label: 'Attack mode on / off: your ship cannot be hurt, one hit wipes a part (dev)', short: ts('toggleAttack'), works: false },
  { action: 'menu', gesture: 'tap', label: 'Pause menu: tap a tab = open it; tap a row = select + activate', short: ts('menu'), works: true },
  { action: 'tilt', gesture: 'pause menu row Tilt steering (off by default)', label: 'Steer by tilting the phone like a wheel; the neutral pose is where you hold it when you switch it on and each time you resume', short: ts('tilt'), works: true },
  { action: 'fullscreen', gesture: 'pause menu row Fullscreen (the first tap also asks for it)', label: 'Fullscreen, landscape', short: ts('fullscreen'), works: true },
]
/** Touch gestures that are not game actions (camera and steering are read directly, like the pad's sticks). */
export const TOUCH_GESTURES: readonly { gesture: string; label: string; short: string; target: TouchTarget }[] = [
  { gesture: 'left 40 % of the screen: drag', label: 'Steer (a floating stick appears where your finger lands; left / right; held to a side while LEAVE fills, the boat leaves a train you ride to that side)', short: T.gestures.steer, target: 'steer' },
  { gesture: 'free area: drag', label: 'Turn the camera', short: T.gestures.look, target: 'look' },
  { gesture: 'two fingers on free areas: pinch', label: 'Zoom the camera', short: T.gestures.pinch, target: 'pinch' },
]
