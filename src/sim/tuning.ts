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
  terrain: {
    /** Distance between dune crests (m). Smaller = narrower, more frequent waves. */
    duneWavelength: 56,
    /** Crest height above the trough (m). With the undulation this must stay within MAX_HEIGHT (12). */
    duneHeight: 7.5,
    /** Share of a wavelength that is the gentle windward side (the rest is the steeper lee side). */
    windwardShare: 0.6,
    /** Sharpness of the profile: > 1 gives broader troughs and sharper crests. */
    duneSharpness: 1.0,
    /** Slow rolling swell under the dunes: height (m) and size (m). */
    undulationHeight: 3,
    undulationScale: 70,
  },
  village: {
    /** Height (m) of the flat pad a village stands on, how far the pad reaches (m) and how far beyond that it blends into the dunes (m). */
    baseHeight: 4,
    padRadius: 36,
    padBlend: 30,
  },
  collision: {
    /** Share of the ship's speed lost on a full-strength hit (impact speed >= fullImpact); weaker hits lose proportionally less. */
    speedLossOnHit: 0.5,
    /** How much of the speed into an obstacle comes back as a bounce (0 dead stop .. 1 perfect bounce). */
    bounce: 0.25,
    /** Impact speed (m/s) that counts as a full-strength hit. */
    fullImpact: 8,
    /** The hull is three circles along the ship: this radius, and the spacing from the middle to the bow and stern circles (m). Ship-medium is 4.8 m wide and 10.6 m long. */
    hullRadius: 2.2,
    hullSpacing: 3,
    /** Impacts slower than this (m/s) are scrapes: no rumble. */
    rumbleMin: 0.8,
  },
  haptics: {
    /** Master rumble strength 0..1 (0 = off; later a menu setting). */
    master: 1,
    /** Sand hiss strength (the level at 16 m/s is 0.6 x this on flat ground, 1.2 x on a steep face), sliding rumble strength, brake scrape strength. */
    sand: 0.35,
    slide: 0.8,
    brake: 0.6,
    /** Sideways speed (m/s) above which the slide rumble starts. */
    slideStart: 1.5,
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
  render: {
    /** Sun shadows cover a square of this many metres around the camera (Pavel, 2026-11-10: shadows popped in and out at 70 m; fog is fully opaque at 420 m). */
    shadowRange: 240,
    /** Shadow map size in pixels; raised with the range so shadow edges stay about as sharp (240 / 4096 = 5.9 cm per pixel vs 70 / 2048 = 3.4 cm). */
    shadowMapSize: 4096,
  },
  ship: {
    /** Wind drives the ship (sail polar). OFF for now (Pavel, 2026-11-10): the ship is a powered boat and the gear sets its speed. Wind code and tests stay for later. */
    windEnabled: false,
    /** Powered mode: target speed (m/s) per gear 0..4 (gear 0 = engine idle: the ship slows to a stop at maxDecel). Kept just under vMax. */
    motorSpeed: [0, 8.5, 14, 20, 28] as readonly number[],
    /** Seconds a gear change takes, one at a time (further requests are ignored until it is done). */
    shiftTime: 2,
    /** How much drive the sails lose in the middle of a shift (0 none .. 1 all). */
    shiftDip: 0.6,
    /** Speed at gear 0..4 per m/s of wind (see PLAN 5.4). */
    gearPower: [0, 0.45, 0.75, 1.0, 1.35] as readonly number[],
    /** Angle off the bow (rad) within which the wind gives no thrust ("in irons"), and where thrust peaks (a broad reach). */
    irons: 0.61,
    peak: 1.9,
    /** Sail efficiency when running dead downwind. */
    runningEfficiency: 0.7,
    /** Acceleration toward the target speed per gear (m/s^2); low gears push harder. */
    accel: [1.5, 1.5, 1.3, 1.1, 0.9] as readonly number[],
    /** Braking deceleration cap when the target is below the speed (m/s^2). */
    maxDecel: 1.2,
    /** Top speed per gear (m/s). */
    vMax: [4, 9, 15, 21, 30] as readonly number[],
    /** Share of gravity along the slope that accelerates the ship (arcade). */
    slopeK: 0.25,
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
