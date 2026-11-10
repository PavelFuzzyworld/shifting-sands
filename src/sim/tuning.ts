// Every gameplay constant, in one object. Units: metres, seconds, radians.
// Later: registered with LittleJS tweak() (src/dev/tweakables.ts, planned) so they can be tuned live.

export const TUNING = {
  day: {
    /** Real seconds per in-game day. */
    length: 360,
    /** Dawn ends at this second of the day. */
    dawnEnd: 40,
    duskStart: 230,
    nightStart: 280,
    /** The run ends when this many days have passed. */
    maxDays: 6,
  },
  world: {
    /** Square world side in metres. */
    size: 1536,
    /** Heightfield sample spacing in metres. */
    sample: 2,
  },
  camera: {
    /** Right stick up tilts the camera pole up (pitch increases): inverted vertical look. Pavel's preference (2026-11-09). */
    invertY: true,
    /** Radians per second at full stick. */
    stickSpeed: 3,
    /** Pole length in metres: start, and the zoom limits. */
    distance: 40,
    distanceMin: 10,
    distanceMax: 140,
    /** Zoom while a key/button is held: the distance is multiplied by e^(zoomSpeed per second) (a share of the current distance, not fixed metres). */
    zoomSpeed: 1.2,
    /** Log-distance change per mouse-wheel notch (one notch = +-1). */
    wheelZoom: 0.12,
  },
  ship: {
    /** Speed at gear 0..4 per m/s of wind (see PLAN 5.4). */
    gearPower: [0, 0.45, 0.75, 1.0, 1.35] as readonly number[],
  },
}
