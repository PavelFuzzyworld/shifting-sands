// What the controls mean right now (Pavel, 2026-11-10: "the controls on the map screen and outside of it should be entirely different";
// L1 held = debug mode). Pure: the game turns the physical pad and keys into the logical controls below, `decide` says what they do.
//
//   play  : L stick steer, R2 throttle, L2 brake, R stick camera, D-pad up / down zoom, D-pad left (N) ship lanterns auto / on / off, D-pad right (V) minimap near / mid / far / off, R1 reset camera, Circle rumble off / on,
//           Triangle (or R3) show / hide the controls panel, touchpad map, Options pause, Cross (E / Enter) interact (take a stranded traveller aboard). Square: planned, no function.
//   debug : L1 (or the ` key) held. Cross = freeze / unfreeze time (a press toggle), Triangle = ludicrous speed, D-pad left / right = previous / next scene,
//           Square / Circle = time of day back / forward, D-pad up (U) = cycle the performance test burn 0 / 8 / 16 / 32 ms a frame (Q294), Share = debug info. The debug buttons have no function without L1 (the pause menu's Scene row is the one other way to step scenes).
//   menu  : the pause menu (Options / P, no L1, map closed): D-pad up / down (Up / Down, W / S) select a row, D-pad left / right (Left / Right, A / D) change its value,
//           Cross (Enter, Space) activates, Circle or Options (P) resumes (Circle first cancels a pending Reset everything confirm; Options / P always resume). X (key) still toggles rumble; L1 held = debug chords as in play.
//   report: the performance report panel (opened from the pause menu's Send performance report row; src/ui/perfPanel.ts): Cross = Email report (clicks the link; the browser may refuse a pad press, the panel then says to tap or click it), Square = Copy report,
//           Circle = Close. Keyboard (handled by the panel itself, a key press is a real user gesture): Enter = email, C = copy, Backspace / Escape = close. Nothing else works while it is open; nothing is ever sent without the player's own action.
//   map   : its own set: Circle (or Backspace, M, touchpad) closes it. Nothing from play or debug works there (Options pauses / resumes).

export type Ctl =
  | 'debug'        // held: L1, `
  | 'boost2'        // held: Triangle / L, ludicrous speed (debug only)
  | 'freeze'        // pressed: Cross / B, toggles the time freeze (debug only)
  | 'scrubBack' | 'scrubFwd' // held: Square / `,`, Circle / `.` (debug only)
  | 'sceneBack' | 'sceneFwd' // pressed: D-pad left / right, `[` `]` (debug only)
  | 'info'         // pressed: Share, I (debug only)
  | 'burn'         // pressed: D-pad up, U (debug only): cycles the performance test burn 0 / 8 / 16 / 32 ms a frame
  | 'map'          // pressed: touchpad, M (opens the map; closes it again)
  | 'mapClose'     // pressed: Circle, Backspace (closes the map; only means something there)
  | 'pause'        // pressed: Options, P
  | 'controls'     // pressed: R3, C (show / hide the controls panel)
  | 'triangle'     // pressed: Triangle (the controls panel in play mode)
  | 'circle'       // pressed: Circle (rumble off / on in play mode)
  | 'rumble'       // pressed: X (rumble off / on, any mode)
  | 'lanterns'     // pressed: D-pad left, N (the ship's lanterns auto -> on -> off; play mode only: with L1 held D-pad left steps the scene)
  | 'minimap'      // pressed: D-pad right, V (the minimap's range near -> mid -> far -> off; play mode only: with L1 held D-pad right steps the scene)
  | 'resetCamera'  // pressed: R1, R
  | 'menuUp' | 'menuDown' | 'menuLeft' | 'menuRight' // pressed: D-pad, Up / W, Down / S, Left / A, Right / D (the pause menu only)
  | 'menuSelect'   // pressed: Cross, Enter, Space (the pause menu only)
  | 'reportEmail' | 'reportCopy' | 'reportClose' // pressed: Cross, Square, Circle (the performance report panel only; its keys are read by the panel's own keydown handler)
  | 'interact'     // pressed: Cross, E, Enter, the touch ABOARD button (play mode only; in debug Cross freezes time)

export interface Frame {
  mapOpen: boolean
  /** The performance report panel is open: it owns the controls (mode 'report'). Optional, default false. */
  report?: boolean
  /** The game is paused (Options / P) and the map is closed: Circle resumes instead of toggling rumble (X still toggles it). Optional, default false. */
  paused?: boolean
  held: ReadonlySet<Ctl>
  pressed: ReadonlySet<Ctl>
  /** Analog 0..1: R2 / Up arrow / W, and L2 / Down arrow / S / Space. */
  throttle: number
  brake: number
}

export interface Actions {
  mode: 'play' | 'debug' | 'map' | 'menu' | 'report'
  toggleRumble: boolean
  /** Cycle the ship's lanterns auto -> on -> off (D-pad left / N; play mode only). */
  cycleLanterns: boolean
  /** Cycle the minimap near -> mid -> far -> off (D-pad right / V; play mode only; the touch tap on the minimap steps near -> mid -> far). */
  cycleMinimap: boolean
  openMap: boolean
  closeMap: boolean
  togglePause: boolean
  toggleControls: boolean
  resetCamera: boolean
  /** Take a stranded traveller aboard (Cross / E / Enter / the touch ABOARD button; play mode only; the game decides whether anyone is in reach). */
  interact: boolean
  toggleInfo: boolean
  /** Cycle the performance test burn 0 / 8 / 16 / 32 ms a frame (D-pad up / U, debug mode only; Q294). */
  cycleBurn: boolean
  /** -1 previous scene, +1 next scene, 0 none. */
  stepScene: -1 | 0 | 1
  /** -1 time back, +1 forward, 0 none (both held = 0). */
  scrub: -1 | 0 | 1
  /** Toggle the debug time freeze (Cross / B, debug mode only). */
  toggleFreeze: boolean
  /** 0 none, 2 ludicrous speed (1, the old afterburner, is gone). */
  boost: 0 | 2
  throttle: number
  brake: number
  /** The pause menu's input (only filled in 'menu' mode). `back` = Circle / Options / P; `circle` = Circle alone. */
  menu: { move: -1 | 0 | 1; adjust: -1 | 0 | 1; select: boolean; back: boolean; circle: boolean }
  /** The report panel's input (only filled in 'report' mode): Cross email, Square copy, Circle close. */
  report: { email: boolean; copy: boolean; close: boolean }
}

/** 0..1; NaN (a pad that reports nothing) counts as 0. */
export const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0)

/** An analog trigger value with a dead zone: below `dz` it is 0 (a resting trigger can report 0.03), above it rescaled so full pull is still 1. */
export function triggerValue(v: number, dz = 0.05): number {
  const x = clamp01(v)
  return x <= dz ? 0 : (x - dz) / (1 - dz)
}

/** The physical Standard Gamepad buttons (the one place the indices live; pinned by a test). */
export const PAD_BUTTON = { cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, l2: 6, r2: 7, share: 8, options: 9, l3: 10, r3: 11, dpadUp: 12, dpadDown: 13, dpadLeft: 14, dpadRight: 15, touchpad: 17 } as const

/** Which physical controls make which logical control (src/main.ts reads the pad and keys with this). `pad` = Standard Gamepad button names, `keys` = KeyboardEvent.code. */
export const PHYSICAL: { held: Partial<Record<Ctl, { pad?: keyof typeof PAD_BUTTON; keys: string[] }>>; pressed: Partial<Record<Ctl, { pad?: keyof typeof PAD_BUTTON; keys: string[] }>> } = {
  held: {
    debug: { pad: 'l1', keys: ['Backquote'] },
    boost2: { pad: 'triangle', keys: ['KeyL'] },
    scrubBack: { pad: 'square', keys: ['Comma'] },
    scrubFwd: { pad: 'circle', keys: ['Period'] },
  },
  pressed: {
    sceneBack: { pad: 'dpadLeft', keys: ['BracketLeft'] },
    sceneFwd: { pad: 'dpadRight', keys: ['BracketRight'] },
    freeze: { pad: 'cross', keys: ['KeyB'] },
    info: { pad: 'share', keys: ['KeyI'] },
    burn: { pad: 'dpadUp', keys: ['KeyU'] },
    map: { pad: 'touchpad', keys: ['KeyM'] },
    mapClose: { pad: 'circle', keys: ['Backspace'] }, // Esc belongs to the LittleJS debug overlay in dev builds
    pause: { pad: 'options', keys: ['KeyP'] },
    controls: { pad: 'r3', keys: ['KeyC'] },
    triangle: { pad: 'triangle', keys: [] },
    circle: { pad: 'circle', keys: [] },
    rumble: { keys: ['KeyX'] },
    lanterns: { pad: 'dpadLeft', keys: ['KeyN'] },
    minimap: { pad: 'dpadRight', keys: ['KeyV'] },
    resetCamera: { pad: 'r1', keys: ['KeyR'] },
    interact: { pad: 'cross', keys: ['KeyE', 'Enter'] },
    menuUp: { pad: 'dpadUp', keys: ['ArrowUp', 'KeyW'] },
    menuDown: { pad: 'dpadDown', keys: ['ArrowDown', 'KeyS'] },
    menuLeft: { pad: 'dpadLeft', keys: ['ArrowLeft', 'KeyA'] },
    menuRight: { pad: 'dpadRight', keys: ['ArrowRight', 'KeyD'] },
    menuSelect: { pad: 'cross', keys: ['Enter', 'Space'] },
    reportEmail: { pad: 'cross', keys: [] }, // the keyboard's Enter / C / Backspace are read by the panel itself (a real user gesture)
    reportCopy: { pad: 'square', keys: [] },
    reportClose: { pad: 'circle', keys: [] },
  },
}

export function decide(f: Frame): Actions {
  const off: Actions = { mode: 'play', toggleRumble: false, cycleLanterns: false, cycleMinimap: false, openMap: false, closeMap: false, togglePause: f.pressed.has('pause'), toggleControls: false, resetCamera: false, interact: false, toggleInfo: false, cycleBurn: false, toggleFreeze: false, stepScene: 0, scrub: 0, boost: 0, throttle: 0, brake: 0, menu: { move: 0, adjust: 0, select: false, back: false, circle: false }, report: { email: false, copy: false, close: false } }
  if (f.report) return { ...off, mode: 'report', togglePause: false, report: { email: f.pressed.has('reportEmail'), copy: f.pressed.has('reportCopy'), close: f.pressed.has('reportClose') } } // the panel owns everything (the pause menu and the map are not reachable behind it)
  if (f.mapOpen) return { ...off, mode: 'map', closeMap: f.pressed.has('mapClose') || f.pressed.has('map') } // the map's own controls: nothing else
  const debug = f.held.has('debug')
  if (f.paused && !debug) { // the pause menu: Circle cancels out of it
    const p = (c: Ctl): number => (f.pressed.has(c) ? 1 : 0)
    const back = f.pressed.has('pause') || f.pressed.has('circle')
    return { ...off, mode: 'menu', toggleRumble: f.pressed.has('rumble'), togglePause: back, toggleControls: false, menu: { move: (p('menuDown') - p('menuUp')) as -1 | 0 | 1, adjust: (p('menuRight') - p('menuLeft')) as -1 | 0 | 1, select: f.pressed.has('menuSelect'), back, circle: f.pressed.has('circle') } }
  }
  const h = (c: Ctl): boolean => f.held.has(c), p = (c: Ctl): boolean => f.pressed.has(c)
  return {
    mode: debug ? 'debug' : 'play',
    toggleRumble: p('rumble') || (!debug && p('circle')),
    cycleLanterns: !debug && p('lanterns'),
    cycleMinimap: !debug && p('minimap'),
    openMap: p('map'),
    closeMap: false,
    togglePause: p('pause'),
    toggleControls: p('controls') || (!debug && p('triangle')),
    resetCamera: !debug && p('resetCamera'),
    interact: !debug && p('interact'),
    toggleInfo: debug && p('info'),
    cycleBurn: debug && p('burn'),
    toggleFreeze: debug && p('freeze'),
    stepScene: debug ? ((p('sceneFwd') ? 1 : 0) - (p('sceneBack') ? 1 : 0)) as -1 | 0 | 1 : 0,
    scrub: debug ? ((h('scrubFwd') ? 1 : 0) - (h('scrubBack') ? 1 : 0)) as -1 | 0 | 1 : 0,
    boost: debug && h('boost2') ? 2 : 0,
    throttle: clamp01(f.throttle),
    brake: clamp01(f.brake),
    menu: off.menu,
    report: off.report,
  }
}
