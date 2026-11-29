// The controls panel, the footers' hints and the touch help: every word of src/input/bindings.ts that the player reads (Q779).
// THE WORDS ARE IN src/content/text/en/controls.yaml (Q776); this file fills the placeholders and hands out typed tables. src/input/bindings.ts keeps the structure
// (which slot, which glyphs, which screen owns which button) and reads every label from here.
//
// A label that names something with its own words elsewhere is BUILT from that area (the YAML's {placeholders}), so Pavel's rewrite of "Back to the helm" or of a tab's
// name reaches the controls panel too. The words used only in local runs (the debug mode's panel, the report and send-a-picture keys, 'F8: report to Claude', the
// debug tail of two lines) are NOT here: they stay in src/input/bindings.ts, because Pavel does not rewrite them and a player never sees them.
import EN from './text/en.gen.ts'
import { BOOK_TAB_NAMES } from './book.ts'
import { PHOTO_TEXT } from './photos.ts'
import { TALK_TEXT } from './talk.ts'
import { TRAIN_TEXT } from './trains.ts'
import { VILLAGE_TEXT } from './village.ts'
import type { PadSlot } from '../sim/inlineGlyphs.ts'

export type PadFamilyName = 'playstation' | 'xbox' | 'nintendo'

/** What each {placeholder} of the YAML stands for (see the YAML's header). */
const CTX: Record<string, string> = {
  lcQuests: BOOK_TAB_NAMES.quests.toLowerCase(), lcAlmanac: BOOK_TAB_NAMES.almanac.toLowerCase(), lcInventory: BOOK_TAB_NAMES.inventory.toLowerCase(), lcCrew: BOOK_TAB_NAMES.personnel.toLowerCase(), lcPurse: BOOK_TAB_NAMES.purse.toLowerCase(),
  keepNew: PHOTO_TEXT.keepNew, keepOld: PHOTO_TEXT.keepOld,
  mayor: VILLAGE_TEXT.mayor, undock: TRAIN_TEXT.rowUndock, catchUp: TRAIN_TEXT.catchWord,
}
/** The same shape with every string's known {placeholders} filled (an unknown one, such as {label}, stays for the caller). */
function fill<T>(v: T): T {
  if (typeof v === 'string') return v.replace(/\{(\w+)\}/g, (m, k: string) => CTX[k] ?? m) as T
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, c]) => [k, fill(c)])) as T
  return v
}
const C = fill(EN.controls)

/** A footer entry's key names and, when it has its own, its words (the shared ones: `words`, village.yaml's footers, talk.yaml's). */
export interface KeyWords { keys: string; label?: string }
type Entries<K extends string> = Record<K, KeyWords>

export const CONTROLS_TEXT = {
  /** The panel's line for each pad button, by screen (sailing, look-around, the spyglass). */
  pad: { play: C.pad.play as Partial<Record<PadSlot, string>>, look: C.pad.look as Partial<Record<PadSlot, string>>, glass: C.pad.glass as Partial<Record<PadSlot, string>>, glassCamera: C.pad.glassCamera },
  padNames: C.padNames as Record<PadFamilyName, Record<PadSlot, string>>,
  stickClick: C.stickClick as Record<PadFamilyName, string>,
  /** The footers' small words, shared by the pad and the keyboard hints. */
  words: C.words as Record<'tab' | 'select' | 'change' | 'selectChange' | 'choose' | 'activate' | 'resume' | 'cancel' | 'back' | 'close' | 'pause' | 'click' | 'soon', string>,
  keyFooter: C.keyFooter as {
    glass: Entries<'aim' | 'zoom' | 'photo' | 'close' | 'pause'>; battle: Entries<'target' | 'action' | 'choice' | 'doIt' | 'mouse' | 'pause'>; battleList: Entries<'choose' | 'doIt' | 'mouse' | 'pause'>
    title: Entries<'select' | 'change' | 'choose' | 'cancel'>; talk: Entries<'next' | 'showAll' | 'click' | 'pause'>; cinematic: Entries<'skip' | 'pause'>; dock: Entries<'select' | 'choose' | 'goUndock' | 'click' | 'pause'>
    list: Entries<'select' | 'change' | 'chooseHold' | 'choosePress' | 'back' | 'holdRow' | 'click' | 'pause'>; quests: Entries<'select' | 'arrows' | 'tab' | 'tabOnly' | 'choose' | 'waypoint' | 'closeBack'>
    menu: Entries<'tab' | 'select' | 'change' | 'activate' | 'click' | 'resume'>; retake: Entries<'select' | 'choose' | 'back'>
  },
  questsHold: C.questsHold,
  padFooter: C.padFooter as Record<'target' | 'skip' | 'holdDo' | 'camera' | 'actionChoice', string>,
  map: C.map as { pad: Record<'close' | 'cursor' | 'pan' | 'zoom' | 'waypoint' | 'clear' | 'legend', Required<KeyWords>>; keys: Record<'close' | 'cursor' | 'pan' | 'zoom' | 'waypoint' | 'clear' | 'legend', Required<KeyWords>>; touch: Record<'line1' | 'line2', string>; legendNext: string; legendButton: string; legendKey: string },
  keyboard: C.keyboard as Record<'steer' | 'speedUp' | 'brake' | 'zoom' | 'drag' | 'cameraBack' | 'list' | 'pause' | 'map' | 'music' | 'speaker' | 'minimapNorth' | 'lanterns' | 'minimapRange' | 'logbook' | 'interact' | 'trainLook' | 'aim' | 'spyglass', string>,
  spyglassCamera: C.spyglassCamera,
  /** The touch help's short callouts, by action (only the actions that have one) and by gesture area. */
  touch: C.touch as Record<string, string>,
  gestures: C.gestures as Record<'steer' | 'look' | 'pinch', string>,
  touchButtons: C.touchButtons as Record<'map' | 'legend' | 'book' | 'waypoint' | 'aim' | 'skip' | 'go' | 'brake' | 'tilt' | 'aboard', string>,
  buttons: C.buttons as Record<'logbookTouch' | 'logbookKey' | 'spyglassKey', string>,
}

/** The words after a pad button's picture in a footer that is not made from a table: the shared small words and the few of the fight panel, the spyglass and the dock. */
export const FOOTER_WORDS = { ...CONTROLS_TEXT.words, ...CONTROLS_TEXT.padFooter, goUndock: CONTROLS_TEXT.keyFooter.dock.goUndock.label! }
/** talk.yaml's and village.yaml's footer words, for the keyboard footers of the conversation and of a village list. */
export const TALK_FOOTER_WORDS = { next: TALK_TEXT.next, showAll: TALK_TEXT.showAll, pause: TALK_TEXT.pause }
