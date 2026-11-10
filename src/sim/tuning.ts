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
    /** Seconds without right-stick input before the camera swings back behind the ship, and how long the swing takes to close most of the gap. */
    swingDelay: 2,
    swingSmoothing: 0.8,
    /** Right-stick dead zone (below it counts as no input, so the auto swing can run). */
    lookDeadzone: 0.15,
    /** Vertical field of view in degrees: at rest, and at the top speed of gear 4. */
    fovMin: 60,
    fovMax: 74,
    /** Log-distance change per mouse-wheel notch (one notch = +-1). */
    wheelZoom: 0.12,
  },
  ship: {
    /** Speed at gear 0..4 per m/s of wind (see PLAN 5.4). */
    gearPower: [0, 0.45, 0.75, 1.0, 1.35] as readonly number[],
    /** Angle off the bow (rad) within which the wind gives no thrust ("in irons"), and where thrust peaks (a broad reach). */
    irons: 0.61,
    peak: 1.9,
    /** Sail efficiency when running dead downwind. */
    runningEfficiency: 0.7,
    /** Acceleration toward the target speed per gear (m/s^2); low gears push harder. */
    accel: [3, 3.2, 2.6, 2.0, 1.5] as readonly number[],
    /** Braking deceleration cap when the target is below the speed (m/s^2). */
    maxDecel: 4,
    /** Top speed per gear (m/s). */
    vMax: [4, 9, 15, 21, 30] as readonly number[],
    /** Share of gravity along the slope that accelerates the ship (arcade). */
    slopeK: 0.5,
    /** Sideways velocity decay per second per gear: lower = slides more. */
    latGrip: [6, 5, 3.5, 2.2, 1.2] as readonly number[],
    /** Rolling drag, and extra drag at full brake (1/s). */
    drag: 0.05,
    brakeDrag: 1.2,
    /** Yaw rate at full stick (rad/s), reduced by gear, and the speed (m/s) at which it is fully available. */
    turnRate: 1.5,
    turnGearPenalty: 0.18,
    turnFullSpeed: 5,
    /** Share of the turn rate available at standstill. */
    turnAtRest: 0.3,
    /** How fast the visual pitch/roll follows the terrain (1/s). */
    tiltSmoothing: 6,
  },
}
