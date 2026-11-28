// Which TUNING values appear in the live tuning panel, and their slider ranges. Pure (no engine, no DOM) so a test can
// check that every entry points at a real number inside its own range. Array fields (per-gear values) get one entry
// per element, written `ship.gearPower[2]`.
import { TUNING } from '../sim/tuning.ts'

export interface TuneSpec {
  group: string
  /** `group.field` or `group.field[i]`, resolved against TUNING. */
  key: string
  min?: number
  max?: number
  step?: number
}

const one = (group: string, field: string, min: number, max: number, step?: number): TuneSpec => ({ group, key: `${group}.${field}`, min, max, step })
const perKind = (group: string, field: string, max: number): TuneSpec[] =>
  [0, 1, 2, 3, 4, 5].map((i) => ({ group, key: `${group}.${field}[${i}]`, min: 0, max }))
const perGear = (group: string, field: string, min: number, max: number, from = 0): TuneSpec[] =>
  [0, 1, 2, 3, 4].filter((i) => i >= from).map((i) => ({ group, key: `${group}.${field}[${i}]`, min, max }))

/**
 * Only values with a visible effect on the feel are listed (checked 2026-11-09 by varying each by +-30% in the sim; `accel` and `maxDecel` were added back when gear shifts were made slow and heavy):
 * left out on purpose because they changed nothing visible: per-gear `vMax` (the sail never reaches it), `drag`, `runningEfficiency`, `turnAtRest`,
 * `turnFullSpeed`, `tiltSmoothing`, `latGrip` of gears 0-2, and camera values nobody tunes (zoom limits, dead zone).
 * They stay in TUNING; add them back here if a change makes them matter.
 */
export const TUNE_SPECS: readonly TuneSpec[] = [
  one('ship', 'shiftTime', 0.2, 6), one('ship', 'shiftDip', 0, 1),
  ...perGear('ship', 'accel', 0.2, 6, 1),
  one('ship', 'maxDecel', 0.2, 8),
  one('ship', 'boostDecel', 1, 30),
  { group: 'ship', key: 'ship.throttleAccel', min: 0.5, max: 10 }, { group: 'ship', key: 'ship.throttleCoastDecel', min: 0.2, max: 10 },
  ...perGear('ship', 'motorSpeed', 0, 32, 1),
  ...perGear('ship', 'gearPower', 0, 2.5, 1),
  ...perGear('ship', 'latGrip', 0.2, 10, 3),
  one('ship', 'turnRate', 0.3, 3), one('ship', 'turnGearPenalty', 0, 0.6),
  one('ship', 'brakeDrag', 0, 4), one('ship', 'slopeK', 0, 1.5),
  one('ship', 'sink', 0, 2), one('ship', 'tiltScale', 0, 1),
  one('ship', 'irons', 0.2, 1.2), one('ship', 'peak', 1.2, 2.6),
  one('terrain', 'duneWavelength', 20, 160), one('terrain', 'duneHeight', 1, 10), one('terrain', 'windwardShare', 0.3, 0.8),
  one('terrain', 'duneSharpness', 0.6, 2), one('terrain', 'undulationHeight', 0, 5), one('terrain', 'undulationScale', 30, 200),
  one('biome', 'blur', 20, 200), one('biome', 'flatsBase', 0, 4), one('biome', 'flatsRelief', 0, 5), one('biome', 'mesaStep', 1, 5),
  one('biome', 'riserShare', 0.2, 1), one('biome', 'hillHeight', 1, 14),
  one('props', 'loadRange', 150, 550), one('props', 'releaseRange', 200, 700), one('props', 'tilesPerFrame', 1, 8, 1),
  ...perKind('props', 'densityDunes', 20), ...perKind('props', 'densityFlats', 20), ...perKind('props', 'densityBadlands', 120), ...perKind('props', 'densityGreen', 250),
  one('world', 'rimHeight', 5, 24), one('world', 'rimPushZone', 20, 100), one('world', 'rimPush', 5, 80), one('world', 'rimDrag', 0, 5),
  one('world', 'discoverRadius', 30, 200),
  one('map', 'revealRadius', 30, 300), one('map', 'zoomOpen', 1, 6), one('map', 'zoomSpeed', 0.5, 4), one('map', 'panSpeed', 100, 1200), one('map', 'iconSize', 6, 24),
  one('touch', 'look', 0.002, 0.02), one('touch', 'tiltDead', 0, 15), one('touch', 'tiltMax', 8, 60), one('touch', 'tiltSign', -1, 1, 2), one('touch', 'tiltMinPlane', 0.1, 0.8),
  one('day', 'startTime', 0, 480), one('day', 'scrubSpeed', 5, 300),
  one('daylight', 'minLightHeight', 0.05, 0.5),
  one('daylight', 'stars', 0, 400, 1), one('daylight', 'starSize', 0.2, 3), one('daylight', 'sunSize', 4, 40), one('daylight', 'moonSize', 3, 30),
  one('lantern', 'lightRadius', 10, 160), one('lantern', 'lightIntensity', 0, 6), one('lantern', 'glowSize', 2, 20), one('lantern', 'litAt', 0, 0.8),
  one('torch', 'max', 0, 60, 1), one('torch', 'range', 20, 200), one('torch', 'scale', 0.1, 2), one('torch', 'rate', 5, 120),
  one('gust', 'strength', 0, 12), one('gust', 'spacing', 100, 600), one('gust', 'speed', 2, 30), one('gust', 'width', 50, 400),
  one('traffic', 'laneHalf', 0, 30), one('traffic', 'viewRange', 100, 1500), // (the lane needs a world rebuild)
  one('village', 'baseHeight', 0, 10), one('village', 'padRadius', 20, 60), one('village', 'padBlend', 5, 60),
  one('villagers', 'perHouse', 0, 4, 1), one('villagers', 'extra', 0, 6, 1), one('villagers', 'walkSpeed', 0.5, 3), one('villagers', 'clearance', 0, 1), one('villagers', 'cell', 0.25, 1), // (the village needs a rebuild for these)
  one('collision', 'speedLossOnHit', 0, 1), one('collision', 'bounce', 0, 1), one('collision', 'fullImpact', 2, 20), one('collision', 'rumbleMin', 0.1, 4),
  one('collision', 'slideBelow', 0.5, 6), one('collision', 'molassesRange', 0, 20), one('collision', 'molassesNormal', 0, 20), one('collision', 'molassesTangent', 0, 3),
  one('render', 'shadowBias', 0, 0.004, 0.00002), one('render', 'shadowBiasLowSun', 0, 10, 0.1), one('render', 'shadowSoftness', 0, 6, 0.1), one('render', 'shadowRange', 100, 500, 10), one('render', 'aoStrength', 0, 1, 0.05), one('render', 'aoReach', 0.2, 6, 0.1), one('render', 'aoFar', 100, 800, 25), one('render', 'aoRange', 0.1, 1.5, 0.05),
  { group: 'fx', key: 'fx.enabled' },
  one('fx', 'dustRate', 0, 600, 5), one('fx', 'dustMin', 0, 10), one('fx', 'dustFull', 5, 60), one('fx', 'dustLife', 0.2, 3, 0.05), one('fx', 'dustSize', 0.1, 2, 0.05), one('fx', 'dustSizeEnd', 0.5, 6, 0.1), one('fx', 'dustLift', 0, 6, 0.1), one('fx', 'dustSide', 0, 6, 0.1), one('fx', 'dustCarry', 0, 1, 0.02), one('fx', 'dustWind', 0, 2, 0.05), one('fx', 'dustAlpha', 0, 1, 0.05),
  one('fx', 'debrisRate', 0, 60, 1), one('fx', 'debrisMin', 0, 20), one('fx', 'debrisLife', 0.3, 4, 0.1), one('fx', 'debrisSize', 0.04, 0.6, 0.01), one('fx', 'debrisKick', 0, 12, 0.2),
  one('fx', 'wakeWidth', 0.2, 4, 0.1), one('fx', 'wakeLife', 0.3, 6, 0.1), one('fx', 'wakeAlpha', 0, 1, 0.02), one('fx', 'wakeMin', 0, 10), one('fx', 'wakeFull', 5, 40), one('fx', 'wakeSpread', 0, 3, 0.1), one('fx', 'wakeBack', 0, 5, 0.1),
  { group: 'fx', key: 'fx.trailEnabled' }, one('fx', 'shipTrailLife', 30, 3000, 10), one('fx', 'trailErosionDust', 0, 10, 0.25), one('fx', 'trailErosionStorm', 0, 30, 0.5), one('fx', 'animalTrailWidth', 0.1, 1.5, 0.05), one('fx', 'animalTrailStrength', 0, 1, 0.02), one('fx', 'animalTrailRange', 20, 600, 10), one('fx', 'trailDark', 0, 0.6, 0.01),
  one('trees', 'breakSpeed', 0, 15), one('trees', 'slowdown', 0, 0.6), one('trees', 'slowdownTime', 0.05, 1.5), one('trees', 'regrowTime', 10, 1200), one('trees', 'regrowDistance', 10, 150),
  one('haptics', 'master', 0, 1), one('haptics', 'sand', 0, 1), one('haptics', 'slide', 0, 1), one('haptics', 'brake', 0, 1), one('haptics', 'boost', 0, 1), one('haptics', 'slideStart', 0.2, 6),
  one('audio', 'master', 0, 1, 0.05), one('audio', 'wind', 0, 1, 0.02), one('audio', 'windDust', 0, 1, 0.02), one('audio', 'hiss', 0, 1, 0.02), one('audio', 'scrape', 0, 1, 0.02), one('audio', 'thump', 0, 1, 0.02), one('audio', 'crunch', 0, 1, 0.02), one('audio', 'engine', 0, 1, 0.02),
  one('dust', 'start', 0, 1, 0.05), one('dust', 'ease', 0.001, 0.1, 0.001), one('dust', 'thickStartPad', 0, 100), one('dust', 'thickEndPad', 60, 400, 5), one('dust', 'tintMix', 0, 1, 0.05), one('dust', 'motes', 0, 400, 5), one('dust', 'moteLifeMin', 0.5, 10, 0.5), one('dust', 'moteLifeMax', 1, 15, 0.5), one('dust', 'moteSizeMin', 0.01, 0.5, 0.01), one('dust', 'moteSizeMax', 0.02, 1, 0.01), one('dust', 'moteAlpha', 0, 1, 0.02), one('dust', 'moteNear', 0, 10, 0.5),
  one('animals', 'maxAlive', 0, 40), one('animals', 'range', 40, 300, 5), one('animals', 'farRange', 100, 600, 10), one('animals', 'eatRate', 0, 0.005, 0.0001), one('animals', 'regrow', 0, 0.01, 0.0002), one('animals', 'hungerTime', 60, 3000, 10), one('animals', 'fightCool', 0, 600, 10), one('animals', 'shipAlert', 5, 80), one('animals', 'fishSpeed', 1, 20, 0.5),
  one('trains', 'cruise', 4, 30), one('trains', 'turnRate', 0.05, 1, 0.01), one('trains', 'lookAhead', 40, 300, 5), one('trains', 'horizonHours', 0.5, 12, 0.5), one('trains', 'runnerSpeed', 8, 40), one('trains', 'transferTime', 2, 20), one('trains', 'dockMin', 2, 120), one('trains', 'dockMax', 2, 180), one('trains', 'lampRange', 100, 1500, 50),
  { group: 'storms', key: 'storms.enabled' },
  one('storms', 'perDay', 0, 6, 0.25), one('storms', 'gapSpread', 0, 0.9, 0.05), one('storms', 'firstDelay', 0, 1200, 10), one('storms', 'warnHours', 0.25, 6, 0.25), one('storms', 'speedMin', 1, 30, 0.5), one('storms', 'speedMax', 1, 40, 0.5), one('storms', 'radiusMin', 30, 600, 10), one('storms', 'radiusMax', 30, 800, 10), one('storms', 'core', 0, 300, 5), one('storms', 'elong', 1, 3, 0.05), one('storms', 'edgeNoise', 0, 0.4, 0.01),
  one('storms', 'lifeMin', 30, 1200, 10), one('storms', 'lifeMax', 30, 1800, 10), one('storms', 'grow', 0.01, 0.5, 0.01), one('storms', 'die', 0.01, 0.5, 0.01), one('storms', 'turn', 0, 0.05, 0.001), one('storms', 'spawnClear', 0, 2000, 10), one('storms', 'leadMin', 0, 300, 5), one('storms', 'leadMax', 0, 600, 5), one('storms', 'aim', 0, 4, 0.1), one('storms', 'farKill', 500, 8000, 100),
  one('storms', 'sight', 50, 2000, 10), one('storms', 'sightDust', 0, 1, 0.05), one('storms', 'outline', 8, 64, 1), one('storms', 'debugHold', 0.2, 3, 0.1), one('storms', 'debugLead', 0, 120, 1), one('storms', 'wallPuffs', 0, 160, 1), one('storms', 'wallRows', 1, 10, 1), one('storms', 'wallSize', 10, 300, 5), one('storms', 'wallAlpha', 0, 1, 0.05), one('storms', 'wallRange', 100, 4000, 50), one('storms', 'moteWind', 0, 6, 0.1), one('stormLook', 'fogStartPad', 0, 60, 1), one('stormLook', 'fogEndPad', 20, 200, 2), one('stormLook', 'lightDim', 0, 1, 0.05), one('stormLook', 'ambientDim', 0, 1, 0.05), one('stormLook', 'shell', 300, 950, 10), one('stormLook', 'roll', 0, 0.3, 0.01), one('stormLook', 'rollRate', 0, 1, 0.01), one('stormLook', 'sheets', 0, 160, 1), one('stormLook', 'sheetAlpha', 0, 1, 0.02), one('stormLook', 'sheetSpeed', 2, 60, 1), one('stormLook', 'roar', 0, 1, 0.05),
  { group: 'finds', key: 'finds.enabled' },
  one('finds', 'count', 0, 80, 1), one('finds', 'chestShare', 0, 1, 0.05), one('finds', 'crateShare', 0, 1, 0.05), one('finds', 'spacing', 20, 600, 10), one('finds', 'villageClear', 0, 600, 10), one('finds', 'homeClear', 0, 800, 10), one('finds', 'laneClear', 0, 200, 5), one('finds', 'flatRadius', 1, 20, 0.5), one('finds', 'flatSpread', 0.1, 6, 0.1), one('finds', 'tries', 100, 20000, 100),
  one('finds', 'reach', 4, 60, 1), one('finds', 'wreckReach', 4, 80, 1), one('finds', 'offerSpeed', 0.5, 10, 0.5), one('finds', 'chestCoinsMin', 0, 200, 1), one('finds', 'chestCoinsMax', 0, 300, 1), one('finds', 'crateCoinsMin', 0, 100, 1), one('finds', 'crateCoinsMax', 0, 200, 1), one('finds', 'crateTimber', 0, 5, 1), one('finds', 'wreckCoinsMin', 0, 200, 1), one('finds', 'wreckCoinsMax', 0, 300, 1), one('finds', 'wreckTimber', 0, 5, 1),
  one('finds', 'chestScale', 0.1, 3, 0.05), one('finds', 'crateScale', 0.1, 3, 0.05), one('finds', 'wreckScale', 0.2, 3, 0.05), one('finds', 'chestSink', 0, 1, 0.05), one('finds', 'wreckSink', 0, 10, 0.25), one('finds', 'wreckRoll', 0, 1, 0.05), one('finds', 'viewRange', 50, 1000, 10), one('finds', 'sight', 10, 600, 5), one('finds', 'sightDust', 0, 1, 0.05), one('finds', 'perStorm', 0, 10, 1), one('finds', 'stormMax', 0, 200, 1), one('finds', 'digLength', 2, 8, 0.25), one('finds', 'searchLength', 2, 8, 0.25),
  one('perf', 'burnMs', 0, 40, 1), // Q294: busy-wait this many ms a frame to force slow frames (0 = off)
  { group: 'camera', key: 'camera.invertY' },
  one('camera', 'stickSpeed', 0.5, 6), one('camera', 'mouseLook', 0.001, 0.015), one('camera', 'zoomSpeed', 0.2, 4),
  one('camera', 'groundClearance', 0.5, 5), one('camera', 'pitchMin', 0, 0.6), one('camera', 'pitchMax', 0.8, 1.55),
  one('camera', 'swingDelay', 0, 6), one('camera', 'swingSmoothing', 0.1, 3),
  one('camera', 'fovMin', 40, 90), one('camera', 'fovMax', 40, 110), one('camera', 'fovBoost', 60, 130), one('camera', 'liftRelease', 0.05, 2),
]

/** The field name the panel's Copy line uses for a key: `ship.gearPower[1]` -> `ship_gearPower_1` (Copy writes `name: value,`). */
export const facadeName = (key: string): string => key.replace(/\[(\d+)\]/, '_$1').replace('.', '_')

/** Read and write the TUNING value a key points at. */
export function accessor(key: string, tuning: Record<string, unknown> = TUNING as unknown as Record<string, unknown>): { get: () => unknown; set: (v: unknown) => void } {
  const m = /^(\w+)\.(\w+)(?:\[(\d+)\])?$/.exec(key)
  if (!m) throw new Error(`bad tuning key ${key}`)
  const group = tuning[m[1]!] as Record<string, unknown> | undefined
  if (!group || !(m[2]! in group)) throw new Error(`no tuning value ${key}`)
  const field = m[2]!
  if (m[3] === undefined) return { get: () => group[field], set: (v) => { group[field] = v } }
  const i = Number(m[3])
  // The per-gear arrays are `readonly` in type only; they are plain arrays, so tuning one element is fine.
  const arr = (): number[] => group[field] as number[]
  return { get: () => arr()[i], set: (v) => { arr()[i] = v as number } }
}
