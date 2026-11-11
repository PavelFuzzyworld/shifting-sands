// What the controls mean right now (Pavel, 2026-11-10: "the controls on the map screen and outside of it should be entirely different";
// L1 held = debug mode). Pure: the game turns the physical pad and keys into the logical controls below, `decide` says what they do.
//
//   play  : L stick steer, R2 throttle, L2 brake, R stick camera, D-pad up / down zoom, R1 reset camera, Circle rumble off / on,
//           Triangle (or R3) show / hide the controls panel, touchpad map, Options pause. Cross and Square: planned, no function.
//   debug : L1 (or the ` key) held. Cross = afterburner, Triangle = ludicrous speed, D-pad left / right = previous / next scene,
//           Square / Circle = time of day back / forward, Share = debug info. Nothing in this list works without L1.
//   map   : its own set: Circle (or Backspace, M, touchpad) closes it. Nothing from play or debug works there (Options pauses / resumes).

export type Ctl =
  | 'debug'        // held: L1, `
  | 'boost1' | 'boost2' // held: Cross / B, Triangle / L (debug only)
  | 'scrubBack' | 'scrubFwd' // held: Square / `,`, Circle / `.` (debug only)
  | 'sceneBack' | 'sceneFwd' // pressed: D-pad left / right, `[` `]` (debug only)
  | 'info'         // pressed: Share, I (debug only)
  | 'map'          // pressed: touchpad, M (opens the map; closes it again)
  | 'mapClose'     // pressed: Circle, Backspace (closes the map; only means something there)
  | 'pause'        // pressed: Options, P
  | 'controls'     // pressed: R3, C (show / hide the controls panel)
  | 'triangle'     // pressed: Triangle (the controls panel in play mode)
  | 'circle'       // pressed: Circle (rumble off / on in play mode)
  | 'rumble'       // pressed: X (rumble off / on, any mode)
  | 'resetCamera'  // pressed: R1, R

export interface Frame {
  mapOpen: boolean
  /** The game is paused (Options / P) and the map is closed: Circle resumes instead of toggling rumble (X still toggles it). Optional, default false. */
  paused?: boolean
  held: ReadonlySet<Ctl>
  pressed: ReadonlySet<Ctl>
  /** Analog 0..1: R2 / Up arrow / W, and L2 / Down arrow / S / Space. */
  throttle: number
  brake: number
}

export interface Actions {
  mode: 'play' | 'debug' | 'map'
  toggleRumble: boolean
  openMap: boolean
  closeMap: boolean
  togglePause: boolean
  toggleControls: boolean
  resetCamera: boolean
  toggleInfo: boolean
  /** -1 previous scene, +1 next scene, 0 none. */
  stepScene: -1 | 0 | 1
  /** -1 time back, +1 forward, 0 none (both held = 0). */
  scrub: -1 | 0 | 1
  /** 0 none, 1 afterburner, 2 ludicrous speed. */
  boost: 0 | 1 | 2
  throttle: number
  brake: number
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
    boost1: { pad: 'cross', keys: ['KeyB'] },
    boost2: { pad: 'triangle', keys: ['KeyL'] },
    scrubBack: { pad: 'square', keys: ['Comma'] },
    scrubFwd: { pad: 'circle', keys: ['Period'] },
  },
  pressed: {
    sceneBack: { pad: 'dpadLeft', keys: ['BracketLeft'] },
    sceneFwd: { pad: 'dpadRight', keys: ['BracketRight'] },
    info: { pad: 'share', keys: ['KeyI'] },
    map: { pad: 'touchpad', keys: ['KeyM'] },
    mapClose: { pad: 'circle', keys: ['Backspace'] }, // Esc belongs to the LittleJS debug overlay in dev builds
    pause: { pad: 'options', keys: ['KeyP'] },
    controls: { pad: 'r3', keys: ['KeyC'] },
    triangle: { pad: 'triangle', keys: [] },
    circle: { pad: 'circle', keys: [] },
    rumble: { keys: ['KeyX'] },
    resetCamera: { pad: 'r1', keys: ['KeyR'] },
  },
}

export function decide(f: Frame): Actions {
  const off: Actions = { mode: 'play', toggleRumble: false, openMap: false, closeMap: false, togglePause: f.pressed.has('pause'), toggleControls: false, resetCamera: false, toggleInfo: false, stepScene: 0, scrub: 0, boost: 0, throttle: 0, brake: 0 }
  if (f.mapOpen) return { ...off, mode: 'map', closeMap: f.pressed.has('mapClose') || f.pressed.has('map') } // the map's own controls: nothing else
  const debug = f.held.has('debug')
  if (f.paused && !debug) return { ...off, mode: 'play', toggleRumble: f.pressed.has('rumble'), togglePause: f.pressed.has('pause') || f.pressed.has('circle'), toggleControls: false } // the pause screen (the controls panel is always shown while paused): Circle cancels out of it
  const h = (c: Ctl): boolean => f.held.has(c), p = (c: Ctl): boolean => f.pressed.has(c)
  return {
    mode: debug ? 'debug' : 'play',
    toggleRumble: p('rumble') || (!debug && p('circle')),
    openMap: p('map'),
    closeMap: false,
    togglePause: p('pause'),
    toggleControls: p('controls') || (!debug && p('triangle')),
    resetCamera: !debug && p('resetCamera'),
    toggleInfo: debug && p('info'),
    stepScene: debug ? ((p('sceneFwd') ? 1 : 0) - (p('sceneBack') ? 1 : 0)) as -1 | 0 | 1 : 0,
    scrub: debug ? ((h('scrubFwd') ? 1 : 0) - (h('scrubBack') ? 1 : 0)) as -1 | 0 | 1 : 0,
    boost: debug ? (h('boost2') ? 2 : h('boost1') ? 1 : 0) : 0,
    throttle: clamp01(f.throttle),
    brake: clamp01(f.brake),
  }
}
