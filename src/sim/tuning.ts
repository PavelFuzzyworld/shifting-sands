// Every gameplay constant, in one object. Units: metres, seconds, radians.
// Later: registered with LittleJS tweak() (src/dev/tweakables.ts, planned) so they can be tuned live.

import type { MusicArea } from './musicArea.ts' // (type only: musicArea.ts imports this file)

export const TUNING = {
  map: {
    /** The world map (M2 slice 4): fog-of-war cell size (m; the world is size/cell cells square) and how far round the ship cells are revealed (m). */
    cellSize: 24,
    revealRadius: 100,
    /** Zoom is a multiple of "whole world fits the screen": limits, and the zoom the map opens at. */
    zoomMin: 1,
    zoomMax: 6,
    zoomOpen: 1.8,
    /** Zoom speed (e-folds per second, D-pad up/down or -/=) and pan speed (screen pixels per second at full stick, right stick or arrows). */
    zoomSpeed: 1.5,
    panSpeed: 520,
    /** Village icon size (px) and the seconds between saves of a changed map (it is also saved when the map opens and when the tab is hidden). */
    iconSize: 11,
    saveInterval: 5,
  },
  day: {
    /** Real seconds per in-game day (Pavel's brief for slice 5: about 8 real minutes). */
    length: 480,
    /** Seconds into the day (the day starts at the first light of dawn) where dawn ends, dusk starts and night starts. Sunrise is the middle of the dawn (dawnEnd / 2), sunset the middle of the dusk, noon halfway between them (src/sim/daylight.ts). Scaled from the old 360 s day (40 / 230 / 280). */
    dawnEnd: 53,
    duskStart: 307,
    nightStart: 373,
    /** The run ends when this many days have passed. */
    maxDays: 6,
    /** Free sailing starts this many seconds into the day (80 = a bright morning). Test scenes start at their own time (default noon) and keep it. */
    startTime: 80,
    /** Dev time scrub (debug mode only: L1 + Square / Circle, or ` + `,` / `.`): in-game seconds per real second (60 = a whole day in 8 s). */
    scrubSpeed: 60,
  },
  daylight: {
    /** Sun height at noon (degrees above the horizon) and the compass direction of the sun at noon as the angle of its (x, z) pull: atan2(0.3, -0.4) = 143 degrees reproduces the fixed sun the game had before slice 5 (-0.4, 0.8, 0.3). The sun's compass angle turns once round per day (the width of its arc by day depends on the date, see sunPath). */
    sunNoonAltitude: 58,
    /** The sun's path changes every day (Q264, Pavel 2026-11-13): day 1 is Feb 12 (day of the year 43) and each next day is this many days later in the year (106: day 2 = May 29), so the sun's noon height and the width of its arc differ from day to day (src/sim/daylight.ts `sunPath`). The observer's latitude (degrees north; 32 gives the old noon height of 58 at an equinox) and the tilt of the axis. The old fixed noon height (sunNoonAltitude) is no longer read: the noon height comes from the date. */
    firstDayOfYear: 43,
    daysPerGameDay: 106,
    latitude: 32,
    axisTilt: 23.44,
    sunNoonAzimuth: 143,
    /** The light never comes in lower than this share of its length straight up (0.15 = about 9 degrees), so shadows at sunrise and sunset stay a sane length. */
    minLightHeight: 0.15,
    /** Stars: how many, how big (m, drawn on a sphere of skyRadius metres round the camera) and the greatest brightness (alpha). They fade in as the sun sinks below the horizon. */
    stars: 260,
    starSize: 1.1,
    starAlpha: 0.9,
    /** Sun and moon discs (m across, on the sky sphere), and the sphere's radius: it must stay inside the fog start, or the fog would wash the sun and stars out. */
    sunSize: 13,
    moonSize: 9,
    skyRadius: 120,
    /** Fog distances (m) start and end by day, and at night (a little thinner at night so lanterns carry; the night start stays outside skyRadius). */
    fogStartDay: 150,
    fogEndDay: 420,
    fogStartNight: 130,
    fogEndNight: 380,
  },
  lantern: {
    /** Village lanterns: each village has one real Light3D over its centre (the engine's cap is 8 in all, LIGHT_SLOTS_VILLAGE = 2 are used by villages; the sun and moon are not Light3D): its radius (m), brightness, and the size (m) of every lantern's glow billboard. */
    lightRadius: 80,
    lightIntensity: 2.2,
    glowSize: 7,
    /** A village's real light is full while the ship is within lightFull metres of the village centre and fades smoothly to nothing at lightFar (two neighbouring villages cross-fade: 2 Light3D). */
    lightFull: 60,
    lightFar: 200,
    /** A lantern is lit when the night factor (0 day .. 1 night, daylight.ts) is above this, and fully lit at lit + 0.2. */
    litAt: 0.15,
  },
  /** Q497, the ship tiers (src/sim/vessel.ts SHIP_TIERS; docs/gameplay.md "Ship tiers"): ONE row per vessel the player can sail, T1 the sailboat .. T4 the large ship ('ship' is T3: the id stays so saves decode). `tier` 1..4; `model` the model it is drawn from; `speed` the top speed (m/s) at full throttle (the sailboat's equals TUNING.sailboat.speed); `hull` hull points (Q750: T1 5, T2-T4 as listed; the sailboat cannot fire back, only the pirate line's ships attack it, and storms damage and docks repair its hull; 0 = no hull, the dinghy has no row); `gunsPerSide` cannons on each side (0 = unarmed: only the pirate line attacks it); `work` working spots (the captain's and the ones people aboard may be assigned to; Q608: only the captain's is taken until assignment exists, and a fight counts the empty ones as missing crew); `seats` places for people (everyone aboard but the captain); `hold` cargo units (src/sim/hold.ts: a lumber load 2, a lost traveller past the seats 1); `reload` seconds the cannons (ONE action, one cooldown, either side) take to reload; `coolRate` a multiplier on the DURATION of every equipment cooldown (Brace / Patch / Hail and later equipment; 0.5 = they recover twice as fast). Pavel 2026-11-20: reload and cooldown are twice as fast on the T4 as on the T3 (4 s and 0.5 against 8 s and 1: it fires twice as often); the T2's 10 s and 1.25 are Claude's proposal, kept by Pavel 2026-11-20: the small ship is slower than the medium. The real-time fight reads both (src/sim/fight.ts). Guns: every model has ONE gun spot per side (a notch in the waist), so `gunsPerSide` is 1 for T2-T4. Pirates: `fight` and `speed` in src/sim/hulls.ts. Invariants (test/tiers.test.ts): T2 and T3 outrun every pirate; T4 is slower than every whole pirate but faster than any pirate that has lost a sail. */
  tiers: {
    sailboat: { tier: 1, model: 'water/boat-sail-a', speed: 15, hull: 5, gunsPerSide: 0, work: 2, seats: 4, hold: 8, reload: 0, coolRate: 1 },
    shipSmall: { tier: 2, model: 'ship-small', speed: 17, hull: 9, gunsPerSide: 1, work: 2, seats: 4, hold: 10, reload: 10, coolRate: 1.25 },
    ship: { tier: 3, model: 'ship-medium', speed: 15, hull: 12, gunsPerSide: 1, work: 3, seats: 8, hold: 12, reload: 8, coolRate: 1 },
    shipLarge: { tier: 4, model: 'ship-large', speed: 10, hull: 18, gunsPerSide: 1, work: 4, seats: 10, hold: 16, reload: 4, coolRate: 0.5 },
  },
  shipLantern: {
    /** The ship's three lanterns (src/sim/shipLanterns.ts), all on the centre line, each a real Light3D (LIGHT_SLOTS_SHIP = 3 slots) with this radius (m) and brightness, and a glow billboard of glowSize m. `mounts`: bow = metres ahead of the model origin (negative = aft), deck = the height (m above the keel) of the deck the post stands on; from the ship-medium model: the bowsprit deck at z 4.4 is 3.0 m up, the main deck 2.1-2.3 m (z -1.6 is clear of both masts at z -4.0 and 0.67), the stern castle floor 3.5 m at z -5.0 (the hull runs z -5.3 .. 5.3). The flame is `post` m above the deck. fadeTime (s) is how long a switch or dusk takes to fade. */
    lightRadius: 32,
    lightIntensity: 1.2,
    glowSize: 2.6,
    mounts: [{ bow: 4.4, deck: 3.0 }, { bow: -1.6, deck: 2.3 }, { bow: -5.0, deck: 3.5 }],
    post: 1.1,
    fadeTime: 0.5,
  },
  torch: {
    /** Real flames on lanterns (Q230, src/render/torches.ts): LittleJS's built-in 'torch' particle effect on the nearest `max` lit lanterns within `range` m of the camera (fading over the last 30 %); `scale` sizes the flame (1 = a one metre emitter, a lantern flame is about 0.5), `rate` is the particles per second at full light (the cost knob; the built-in torch uses 60). */
    max: 24,
    range: 70,
    scale: 0.5,
    rate: 40,
  },
  gust: {
    /** Gusts (src/sim/wind.ts, no visual since 2026-11-10): fronts of stronger wind that sweep across the world. The extra speed (m/s) at the heart of a gust, the distance between fronts (m) along the wind, how fast they travel (m/s) and how wide a front is across the wind (m). windAt's own 6-14 m/s is the base. */
    strength: 6,
    spacing: 260,
    speed: 14,
    width: 150,
  },
  world: {
    /** Square world side in metres, centred on the origin: x and z run from -size/2 to size/2. Bounded: a rim ends it (decisions.md, M2 slice 2). */
    size: 1536,
    /** Heightfield sample spacing in metres. */
    sample: 2,
    /** The rim ramp starts this many metres inside the edge and rises rimHeight metres by the edge (it stays that high beyond). */
    rimWidth: 90,
    rimHeight: 22,
    /** The rim push starts this many metres inside the edge and grows to rimPush (m/s^2, inward) at the edge; outward speed there also decays at rimDrag (1/s) times the push share. */
    rimPushZone: 50,
    rimPush: 35,
    rimDrag: 1.5,
    /** The ship's centre never gets closer to the edge than this (m): the hard stop behind the soft push. */
    rimClearance: 8,
    /** The home village (x, z): free sailing starts at its dock. */
    homeX: 0,
    homeZ: 300,
    /** Villages: spacing between any two (m), keep-out from the edge (m), and how many there are (home included). */
    villageSpacing: 350,
    villageMargin: 150,
    villageCountMin: 5,
    villageCountMax: 6,
    /** How far a village's harbor may turn off "facing the world centre" (Q300): +-harborSpread / 2 rad (the old fixed 1 = +-29 degrees; 2 = +-57). */
    harborSpread: 2,
    /** A village's models are built when the ship is within loadRange metres and released again beyond releaseRange (m). */
    loadRange: 600,
    releaseRange: 700,
    /** The ship is at a village (arrival toast, discovered on the map) within this many metres of its centre. */
    discoverRadius: 90,
  },
  biome: {
    /** Half-width (m) of the fade from one biome into the next (two box blurs on a 192 x 192 grid; the whole fade is about twice this wide). */
    blur: 72,
    /** Flats: base height (m) and the size of the gentle undulation (m). */
    flatsBase: 1.2,
    flatsRelief: 2.4,
    /** Badlands: height of one terrace (m); there are mesaCount terraces and risers take riserShare of each step. */
    mesaStep: 4,
    mesaCount: 4,
    riserShare: 0.75,
    /** Green: height of the rolling hills (m). */
    hillHeight: 8,
  },
  props: {
    /** Props (M2 slice 3) are laid out per square tile of this many metres, built when the ship is within loadRange of a tile and released beyond releaseRange (m). tilesPerFrame caps how many tiles are built per update (the first update after a scene change builds all). */
    tile: 192,
    loadRange: 400,
    releaseRange: 500,
    tilesPerFrame: 2,
    /** Scattered rocks are only ever LARGE (Pavel 2026-11-11: small rocks look odd; the rock models are mountains): each is scaled by a random factor in this range, so they are sparse landmarks (see the densities below). */
    rockScaleMin: 4,
    rockScaleMax: 10,
    /** Rock mounds (Q228, src/sim/mounds.ts): every big rock stands on 1..moundMaxLayers sand patches (one more layer per moundScalePerLayer of rock scale above rockScaleMin). The bottom patch's farthest outline point is moundBase x the rock's spacing radius from its middle; each layer above is moundTaper smaller and offset by up to moundOffset of the base radius; the bottom one is buried moundBury of its height in the lowest ground of its footprint; the rock's collider hugs the mound's outline (8 circles). */
    moundMaxLayers: 4,
    moundScalePerLayer: 2.5,
    moundBase: 1.4,
    moundTaper: 0.12,
    moundOffset: 0.06,
    moundBury: 0.25,
    /** Q265 (Pavel 2026-11-14: circles 15-30 m out in open sand): a scattered rock's collider follows its rock and only the part of the mound that stands at least this many metres above the ground (a mound sunk in a dune is invisible and must not stop the ship). Island walls keep the whole mound. */
    moundVisible: 0.8,
    /** How far (m) a scattered rock's circles may stick out of its outline (tight fit: the circles are added until the outline is covered; the grid's half cell comes on top). Smaller = more circles. */
    moundOver: 0.2,
    /** The tight fit's grid cell (m): the circles are as exact as this (the grid is at most 96 x 96, so a very big mound gets coarser cells). Finer = slower tile builds. */
    moundCell: 0.8,
    /** Half the width (m) of the thinnest ledge of sand a scattered rock's collider still follows: a strip of visible mound narrower than twice this is left out (a ring of dozens of tiny circles for a step nobody sees). 0 = keep every strip. */
    moundLedge: 1.5,
    /** Cells of a scattered rock's outline deeper than this (m) inside it need no circle (the ring of circles round them walls them in; the ship is 4.4 m wide, a trade ship up to 7.6 m). */
    moundCore: 4,
    /** How many of each kind there are per tile (192 x 192 m) where the biome is fully that one (they fade with the biome weights). Order of kinds: rocksSand, rocks, palm, grass, patchSand, patchGrass (see PROP_KINDS in src/sim/props.ts). Where the space runs out (props never overlap) there are fewer. */
    densityDunes: [0.8, 0, 0.6, 0, 0, 0] as readonly number[],
    densityFlats: [0.5, 0, 0, 0, 10, 0] as readonly number[],
    densityBadlands: [0, 5, 0, 0, 0, 0] as readonly number[],
    densityGreen: [0, 0, 10, 110, 0, 12] as readonly number[],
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
    /** Q681 (Pavel 2026-11-25, jagged lines along the drifting dunes' seams): how much the crest and trough corners are rounded (the fillet's width in the sawtooth's units, 0 = sharp corners; 0.25 = about
     *  7 m across each corner, the crest about 0.9 m lower, no face steeper). The 2 m terrain grid draws a sharp corner across it as a staircase. */
    duneRound: 0.25,
    /** Slow rolling swell under the dunes: height (m) and size (m). */
    undulationHeight: 3,
    undulationScale: 70,
  },
  /** Q681, the shifting dunes (src/sim/terrain.ts): the dunes' sawtooth drifts downwind (+v along the dune axis) with the sand time, a world clock of its own (from slice 4: saved with the run, paused with the world; until then it stays 0 in the game). Not in the tuning panel. */
  sand: {
    /** How far (m) the crests move per in-game day (Pavel 2026-11-25: 28 m, half a wavelength; 5.8 cm per real second at a 480 s day). */
    driftPerDay: 28,
    /** Past a still zone's edge (village pad + blend, island, outcrop, rift lip, stranded camp) the drift eases back in over this many metres. At most 48 (the rifts' bin reach, src/sim/rifts.ts REACH). */
    stillRamp: 40,
    /** A stranded camp's still radius (m) round its site. */
    campStill: 25,
    /** A buried chest or wreck (find or pirate wreck) is EXPOSED (dug, searched, salvaged, seen, on the maps) while less than this many metres of sand lie over its resting ground (src/sim/finds.ts heavyLie). */
    exposeCover: 0.3,
    /** Slice 4, the re-mesh (main.ts remeshDunes): a drifting chunk is rebuilt once the dunes have moved `remeshStep` m since its mesh (sand times are snapped to the step, so the drawn ground is within half a step of the true one, ahead or behind: at most about half that times the
     *  lee slope, a few cm), `remeshPerFrame` chunks a frame (`remeshPerFrameScrub` while the debug scrub runs), every one at once after a jump of `remeshJump` steps or more (a sleep, a catch-up, a load).
     *  The light props (palms, grass, patches), logs and scattered people follow the live sand on the same step. */
    remeshStep: 0.2,
    remeshPerFrame: 1,
    remeshPerFrameScrub: 4,
    remeshJump: 4,
  },
  /** Q715 Edith, Harold's statue (src/sim/edith.ts; not in the T panel: her place is cached per seed). She is `height` m tall (the Kenney mini-arena statue, 1.336 m, scaled), her head `under` m below the ground's floor at her centre.
   *  A slow sand swell `depth` m deep (full within `inner` m, easing out by `reach` m) lows every `every` dune passes, on a trough: then up to (depth - under) / height of her shows; at the troughs between, a peek.
   *  Placed on a `grid` m lattice `minDist`..`maxDist` m from Harold's village, `findClear` m from the scatter finds, the prop layout skips any prop where the swell takes more than `propSwell` m from under it, gainMove >= `fullDrift` over the whole disc, and
   *  `villageClear[k]` m from every village / `laneClear[k]` m off the lanes for the first rung k that has a place (seed 1's open dunes all carry lanes). Solid (a rock circle `collider` m, as high as her head) while she shows; drawn within `viewRange` m. Her head counts as SEEN for Harold's quest at `peekShow` of her out of the sand (within the finds' sight, a clear line);
   *  she can be photographed (a subject) while `photoShow` of her or more shows. */
  edith: { height: 5, under: 0.5, depth: 4.5, inner: 10, reach: 45, every: 3, minDist: 400, maxDist: 1000, villageClear: [250, 200, 180, 150] as readonly number[], laneClear: [120, 80, 60, 45] as readonly number[], findClear: 100, propSwell: 0.1, fullDrift: 0.95, grid: 20, collider: 1.6, viewRange: 400, peekShow: 0.05, photoShow: 0.5 },
  village: {
    /** Height (m) of the flat pad a village stands on, how far the pad reaches (m) and how far beyond that it blends into the dunes (m). */
    baseHeight: 4,
    padRadius: 36,
    padBlend: 30,
    /** Colour multiplier (r, g, b) on the village floor's path_wood tiles, so their top reads as wood like the dock's planks instead of a clipped pale pink. */
    floorTint: [0.7, 0.52, 0.44] as readonly [number, number, number],
    /** A dock site never built is a broken dock (src/sim/village.ts SITE_SUNK, 2026-11-20): its planks are tinted this grey, sun-bleached wood, and the loose ones lie this much (m) lower than the standing ones (the standing deck is already at sand level, 2026-11-20: more than about 0.05 buries them). */
    brokenDockTint: [0.68, 0.64, 0.58] as readonly [number, number, number],
    brokenDockSink: 0.04,
    /** Floor variants (Q266), multipliers on floorTint: the walkway (gate to tower and houses) is clean and light, the rest weathered, the corners and wall edges dusty sand. floorDustWall / floorDustCorner: how far (m) the dust reaches in from a wall / corner; floorPatch: chance of a short-plank patch on a weathered tile. */
    floorPathTint: [1.4, 1.55, 1.6] as readonly [number, number, number],
    floorWeatherTint: [0.8, 0.76, 0.78] as readonly [number, number, number],
    floorDustTint: [1.2, 1.5, 1.75] as readonly [number, number, number],
    floorDustWall: 2.5,
    floorDustCorner: 7,
    floorPatch: 0.12,
    /** Q290: planks are paths only (walkways between the villagers' spots; buildings stand on platforms). The chance a walkway plank is weathered instead of clean. */
    floorWeathered: 0.3,
  },
  /** Villagers (Q274, src/sim/villagers.ts): people per house and extra people (a village has houses * perHouse + extra), walking speed (m/s), the clearance (m) a path keeps from colliders, and the path-finding grid cell (m). */
  villagers: { perHouse: 2, extra: 2, walkSpeed: 1.4, clearance: 0.35, cell: 0.5 },
  /** The simulated agents (Q293, src/sim/agents.ts; not in the tuning panel): villages within `simRange` m of the ship, or of the far view anchor a scene or the zoomed glass shows (Q818 S4; at most `viewFocus.wakesPerFrame` newly woken a frame), are stepped, in fixed ticks of `tick` s; a gap of more than `catchUpMax` s (an absence, a time scrub forward) settles the village afresh instead of stepping through it. Needs (0..1): tiredness rises `awakeRate` per second awake (x (1 + `nightBoost` x night) in the dark) and falls `sleepRate` per second asleep; a person goes to bed when tired > `sleepAt` and the night level > `nightSleep` (or when exhausted: 1), and wakes when tired < `wakeAt` and the night level < `nightWake`. */
  agents: { simRange: 400, tick: 0.25, catchUpMax: 480, awakeRate: 0.002, nightBoost: 1, sleepRate: 0.006, sleepAt: 0.7, wakeAt: 0.15, nightSleep: 0.5, nightWake: 0.3 },
  /** Beds (Q291, src/sim/agents.ts `agentPose`): a sleeper walks from the door into the house over `enterSeconds` and lies on the bed with the `die` clip held on its last frame; the body's resting place is moved by (`lieDx`, `lieDy`) m (across and along the bed, in the bed's frame) and turned by `lieRot` rad from the bed's long axis (measured from the clip's last frame, tools/screenshots.mjs `beds`). */
  beds: { enterSeconds: 2.5, lieDx: 0, lieDy: 0, lieRot: 0 },
  /** Gardens (Q292, src/sim/gardens.ts; not in the tuning panel): a crop grows one stage (of four, ripe at the fourth) per `stageSeconds` of sunlit time at the base rate (0.5 + how well it is tended, 0..1: so tended it grows up to three times as fast as untended); tending wears off over `tendedDecay` s; a person tending a cell fills it in `tendSeconds` s; picking takes `harvestSeconds`; a delivery at the cargo spot takes `dropSeconds`; the cargo spot holds `goodsMax` crops (goods + those on their way): with it full nobody picks more until a ship takes some away. */
  gardens: { stageSeconds: 300, tendedDecay: 480, tendSeconds: 20, harvestSeconds: 4, dropSeconds: 2, goodsMax: 12 },
  /** The inhabitants of the rock villages (Q286 slice C, src/sim/inhabitants.ts; not in the tuning panel: the roster is cached per outcrop): how many people live on each outcrop (min / max; the first is the knight on guard). They are stepped like the villagers (TUNING.agents tick, catchUpMax, simRange) and walk at TUNING.villagers.walkSpeed. */
  inhabitants: { countMin: 4, countMax: 6 },
  traffic: {
    /** Traffic (Q213 stage 1, src/sim/routes.ts / traffic.ts; what each vessel is lives in the hull table, src/sim/hulls.ts): how far from the player it is drawn (m; beyond that it is skipped). */
    viewRange: 700,
    /** Seconds a ship waits at a berth: a random value in [waitMin, waitMax] per route end, fixed by the seed. */
    waitMin: 20,
    waitMax: 40,
    /** Route planning (needs a world rebuild): grid cell (m), the clear water kept from islands, the rim and other villages (m), and the half-width of the lane (m) in which rocks and palms are not scattered (plus the prop's own radius). */
    cell: 24,
    islandMargin: 12,
    laneHalf: 12,
    /** A ship's hull circles (src/sim/hulls.ts: speed, ease, turn rate and circles are per hull) are in the collision hash only while the ship is within collideRange m of the player. */
    collideRange: 40,
    /** Steering (Q259, src/sim/traffic.ts). Ships per route (they sit at different points of the route at the start). */
    shipsPerRoute: 2,
    /** Q793 (Pavel 2026-11-29: "traders 2 per route, 3 per route after the base"): traders per trade route once the pirate base has fallen (the world is safe: src/sim/worldLife.ts). */
    shipsPerRouteSafe: 3,
    /** Pure pursuit: the guide point is lookBase + lookSpeed x speed metres ahead on the route; the turn rate is capped at the hull's maxYawRate (rad/s, reached at 2 m/s or more) and changes by at most yawAccel (rad/s^2). */
    lookBase: 6,
    lookSpeed: 1.5,
    yawAccel: 1,
    /** Speed: braking (m/s^2) when something is ahead, backing-up speed (m/s) while recovering, and how far out (m) from a taken berth an arriving ship holds. */
    brake: 3,
    reverseSpeed: 2,
    holdRange: 80,
    /** A berthed ship leaves after at most this many seconds while another ship is holding for its berth. */
    queueLeave: 6,
    /** Avoidance looks 4 s ahead on 9 headings 16 degrees apart (up to 64 degrees off the guide point) and decides every decideTicks ticks; clearance (m) is kept round rocks and props away from the berths. */
    decideTicks: 6,
    clearance: 1.2,
    /** Q332: the trade ships and the skiffs keep this many extra metres from a train car (it never gives way and passes at 14 m/s), and look for cars as far out as a car travels in the 4 s look-ahead. */
    trainClearance: 3,
    /** Q368: a ship with less than a metre of its leg left that has not got within 2.5 m of its stop after arriveGrace seconds berths where it stands when that is within arriveSlack m of the stop. */
    arriveGrace: 6,
    arriveSlack: 8,
    /** Q368: that timeout berths it only when its heading is within this many rad of the berth's heading (till then it keeps turning at a crawl). */
    arriveTurn: 0.6,
    /** Stuck: less than stuckGain metres of progress in stuckTime seconds starts a recovery (reversing for recoverTime s); after recoverTries failures a ship farther than viewRange from the player jumps teleport m along its leg. */
    stuckGain: 3,
    stuckTime: 10,
    recoverTime: 4,
    recoverTries: 3,
    teleport: 60,
    /** Q443, patience: a ship that is jammed (blocked within the first look-ahead sample, crawling below patienceSpeed m/s, not recovering) for patienceDelay s starts to give the others less room, over the next patienceRamp s, until it has patienceShipMin m to other ships, patiencePlayerMin m to the player's real hull (only for a ship leaving its berth, along < 60 m: an arriving ship never squeezes past the player) and patienceStaticMin m to rocks and quay (negative: the quay's scallops are 0.20-0.26 m deep; -0.1 froze the quay test). The room is restored once the ship is patienceClear m from where the jam began. */
    patienceDelay: 2,
    patienceRamp: 6,
    patienceShipMin: 0,
    patiencePlayerMin: 0.5,
    patienceStaticMin: -0.3,
    patienceSpeed: 0.05,
    patienceClear: 12,
    /** Q443: a ship jammed for sitOutAfter s by another ship that is itself nearly stopped may sit out sitOut s (it stands still, 'holding', so the other can go past; the arriving one yields to the leaving one, else the higher id yields). Pavel chose 5 s = 15 game minutes (TUNING.day.length is 480 s a day: a game hour is 20 s). */
    sitOutAfter: 4,
    sitOut: 5,
    /** Q443: sit-outs per jam before the yielding ship reverses instead (seed 1, player parked 12 m ahead of Saltwick's gate stop on x86: an arriving ship sat out for ever beside a leaving ship it boxed in; 1 slowed the yield test from 26 s to 58 s). */
    sitOutTries: 3,
    /** Q455: seconds the player's parked boat has held a ship leaving its berth (counted once its patience is spent) before the ship hails the player ONCE per hold ('The ship leaving X asks you to make way'). Never while the player is in line to dock. While held, arriving ships treat the held ship's slot as taken. */
    hailAfter: 10,
    /** Q558 S2 (Pavel 2026-11-27, src/sim/stormShelter.ts): a ship looks for a storm every second, up to `stormHorizon` s ahead. It carries on when it reaches its destination (x `stormMargin` for the ease and the turns) before the storm does, or when the destination is within `stormPort` m; else it turns back when it reaches the village it left that way; else it hunkers (stands still) until the storm has passed. A berthed ship waits while it could not sail its whole leg in time. */
    stormHorizon: 60,
    stormMargin: 1.3,
    stormPort: 100,
    /** Ships beyond fullRange (m; a little more than viewRange, so every drawn ship moves smoothly) step once every coarseTicks ticks with the route only (no props, no avoidance, just room behind the ship ahead). */
    fullRange: 750,
    coarseTicks: 30,
  },
  /** Skiffs (Q214, src/sim/skiffs.ts): they live in a bubble round the player (count within `bubble` m, despawn beyond `despawn`, spawn only `spawnMin`+ m away), speed (m/s), seconds alongside a big ship [min, max], seconds moored at a pier [min, max]. */
  skiffs: { count: 8, /** Q793 (Pavel 2026-11-29: "skiffs 3 -> 8 as docks are built, 12 after the base"; src/sim/worldLife.ts `skiffCount`): the fewest skiffs in the bubble with next to no dock built, and the most once the pirate base has fallen (the full count, `count`, is reached with every dock built). */ countMin: 3, countSafe: 12, bubble: 450, despawn: 650, spawnMin: 200, speed: 7, alongside: [10, 20] as readonly [number, number], pierWait: [6, 14] as readonly [number, number],
    /** Q238 slice 4, errands to the houseboat villages (src/sim/skiffs.ts): each time a skiff plans its next trip it rolls its OWN random stream once against `marinaChance` (the old weighted choice follows unchanged when no errand is taken: the soak's baselines stay), then goes to a village 40-500 m off with a clear line (a few visits per half hour at the busiest houseboat villages, none at many, measured with the player parked beside it); seconds it lies at the end of the quay [min, max]; where it lies (local metres from the quay's middle: `marinaTipV` out along the quay's line, past its end at 6.25 m and clear of the mooring lane the player's ship uses; `marinaTipU` toward the walkway); only an errand from `marinaMinSide` m or more to a side of the quay's middle is taken (never straight at the player's berth); a skiff within `marinaClaimRange` m of an end holds that village (one skiff at a time); the quay-side approach it may use (u <= `marinaZoneU`, within `marinaZoneMargin` m of the footprint: the marina is otherwise solid to the NPC boats); after `marinaGiveUp` failed tries to sail on from the end (one every 4 s) a skiff motors out along the quay's lane to its entry / exit point and plans again from there. */
    marinaChance: 0.01, marinaWait: [20, 45] as readonly [number, number], marinaTipU: 1, marinaTipV: 10, marinaMinSide: 9, marinaClaimRange: 8, marinaZoneU: 2, marinaZoneMargin: 14, marinaGiveUp: 10,
    /** Q799 (Pavel 2026-11-29: "have skiffs arrive there from his village once in a while ... wouldn't want them to starve"), supply skiffs to a lighthouse whose keeper stays (Otto, Walter; src/sim/skiffs.ts `SkiffCtx.keepers`): a skiff moored at a pier of the keeper's village rolls its OWN stream (`skiff-keeper:<id>:<n>`, before the marina roll and the old weighted choice, so nothing changes when there are no keepers) against `keeperChance` each time it plans (a skiff at a pier plans about once a minute: with a village in range that is a visit every few minutes at most); `keeperArrive` = the chance per second (its own stream `skiff-keeper-arrive:<tower>:<s>`) that a skiff turns up on the line from the keeper's village, 200+ m from the player, while the player is within `bubble` m of the tower (the villages' piers can be 200-850 m off, beyond where skiffs live: 1 / 200 = one every 3-4 minutes on average at a tower nobody is visiting); `keeperTrip` = the longest trip (m) it will sail; seconds it lies moored by the tower [min, max]; the mooring lies `keeperSide` m beside the ship's work spot (never on it: the player's ship parks there, and never within 16 m of the player), a skiff within `keeperClaimRange` m of it holds the tower (one at a time); the zone (`keeperZone` m round the work spot) is open water to a skiff on the errand, with the island's margin relaxed by `keeperRelax` m (the work spot lies on the sand at the tower's foot, up to 96 m inside the grid's island circle: measured, seeds 1-12); when the straight line from the village is blocked (the village is on the far side of the island: 8 of 23 towers on seeds 1-12 have a blocked line from their village's pier) it goes by a waypoint `keeperVia` m from the work spot, on the open side (within 90 degrees of straight out from the tower). */
    keeperChance: 0.12, keeperArrive: 1 / 200, keeperTrip: 1100, keeperWait: [20, 40] as readonly [number, number], keeperSide: 18, keeperClaimRange: 25, keeperZone: 200, keeperRelax: 110, keeperVia: 150 },
  /** Mini characters on the vessels (Q274, src/sim/crew.ts, src/render/characters.ts): at most `maxAlive` skinned characters are drawn at once (each is its own animated object, not instanced), only those within `range` m of the camera, nearest first. `scale` multiplies the 0.67 m model (the hulls are scaled 1.5-2 too). `blend` = seconds of cross-fade between animations. (Q608: the sword-bearer's swing and its `attackImpact` / `attackCooldown` went with the fixed crew.) */
  characters: { maxAlive: 24, range: 160, scale: 2, blend: 0.15 },
  /** The ghost ship (Q267, src/sim/ghost.ts): drift speed (m/s), the night level (daylight.night) from which it shows, the distance (m) inside which it is gone and beyond which it is fully visible, its top alpha and the clearance (m) from villages at its start; fadeIn/fadeOut (s): the time fade at a haunt's start/end (no pop); spawnClear (m): a haunt whose first spawnClear m of path pass this close to the player begins banished. */
  ghost: { /** Q342: the ghost ship is a photo subject once its alpha is above `photoAlpha` (a clear shape: about 112 m from the player at deep night, the photo range is 150 m). */ photoAlpha: 0.15, hauntSeconds: 45, speed: 3, nightMin: 0.6, vanishNear: 90, fadeFar: 170, alpha: 0.6, villageClear: 250, fadeIn: 8, fadeOut: 8, spawnClear: 400 },
  /** Vessel lights at night (Q237 follow-up, src/sim/vesselLights.ts, render/vesselLights.ts): glow billboard size (m), the one real light's radius (m) and intensity, and the distances (m) at which a vessel's lamps are fully lit / fade out. */
  vesselLights: { glowSize: 5, lightRadius: 18, lightIntensity: 1, lightFull: 40, lightFar: 140, lightHeight: 14, lightMaxRadius: 70 },
  /** Stranded travellers (Q274 slice 3, src/sim/stranded.ts; not in the tuning panel): up to `count` small camps in the open desert (not within villageClear m of a village or homeClear m of the home dock, spacing m apart, laneClear m outside the trade lanes); `clearing` m round a camp has no scattered rock or palm; the ship takes a traveller aboard when its centre is within pickupRange m of them at no more than pickupSpeed m/s (boardSeconds: the walk to the hull); a ship within greetRange m gets waved at; a rescued traveller's camp props (fire, pennant, boat) are removed `campFade` s after the pickup, once the ship is more than `campFadeRange` m away. */
  stranded: { count: 8, lineClear: 100, villageClear: 220, homeClear: 300, spacing: 180, laneClear: 25, clearing: 8, pickupRange: 12, pickupSpeed: 3, greetRange: 70, boardSeconds: 1.2, campFade: 90, campFadeRange: 60 },
  /** Homecoming (Q280, src/sim/stranded.ts; not in the tuning panel): a traveller is put ashore at their village's dock when the ship is within deliverRange m of it (at no more than the stranded pickupSpeed); the walk from the deck to the pier takes landSeconds; matsReserve floor mats are laid in every village for the people who come home (src/sim/village.ts). */
  /** Q821: `homeLost` = how many of the stranded camps hold villagers of the HOME village (the nearest ones outside the pirates' south-west region; Pavel 2026-11-30). */
  rescue: { deliverRange: 25, landSeconds: 1.5, matsReserve: 2, homeLost: 2 },
  /** Auto-dock (Q302, forward-only since Q338; src/sim/autodock.ts, src/sim/dockFlow.ts; not in the tuning panel): a dock is offered within offerRange m of its moor point at no more than offerSpeed m/s; holding Interact for holdSeconds starts the docking. actionHold (Pavel 2026-11-18): the other out-sailing Interact actions that used to take a tap (take aboard, bring home, salvage a wreck, dig / search a find) need Interact HELD this long (s); fights are not affected. The autopilot sails a Dubins curve (turn radii turnRadii m, tried in order) to a lead-in pose turnOut m BEFORE the moor on the dock's lane (either end: the shorter clear one), facing along it, and drives straight on to the moor at inSpeed (accel inAccel); curves cruise at `cruise` m/s with accel / decel m/s^2. Undocking drives straight on along the lane leadOut m (shortened to the clear part, at least leadOutMin) and hands control back at outSpeed m/s. Where no curve fits, the back-off fallback first drives backOffs m straight along the ship's own heading (either way, at backSpeed / backAccel), pauses turnPause s, then docks. A path is at most maxPath m, every hull circle keeps `clearance` m from every static collider (sampled every `sample` m); a ship in the way makes the autopilot stop (it looks yieldAhead m ahead) and after yieldTimeout s of it the scene is skipped to its end. A ship already within instantDist m / instantAngle rad of the moor pose docks at once; one on the lane before the moor (within laneTol m across, laneAngle rad of facing along it, at most the last turnOut m) drives straight on without a curve. bars = the letterbox height (share of the screen height), barSeconds = its slide time, camBlend = the cinematic camera's smoothing time constant (s). */
  /** Every cinematic's length (Pavel, 2026-11-16/17: "shorten the docking sequence to 4.5 seconds by only showing the last 4.5 seconds"; "a maximum cinematic time that forces the game forward and shows just the 'last X seconds' of the action"). A manoeuvre (docking, undocking, coming alongside a train) shows only its last `last` seconds: it starts with the ship jumped there under a camera cut (a declared relocation). No cinematic runs longer than `max` seconds: then it is forced to its end like Skip (a docking blocked by a ship, a homecoming of several people, a long dock build; waiting in line: the dock is cleared and the ship docks). Q436: a manoeuvre opens with a shot of `cut` seconds and then CUTS (no glide) to its closing shot (src/sim/dockCamera.ts dockShot); a scene cut short (Skip, `max`, a blocked ship) cuts too. */
  cine: { last: 5, max: 8, cut: 2 }, // (last: 5 s since 2026-11-17, Pavel: "5 is good"; was 4.5)
  /** Q469 (conversations, src/sim/conversation.ts): `cps` characters typed per second, `blipEvery` one typing blip sound per this many characters. */
  talk: { cps: 45, blipEvery: 3 },
  /** The hold list (src/sim/holdList.ts; Q471 + Q583: shared by the village list and the battle strip's FIRE / DO): a row is chosen by HOLDING Cross (Enter / Space, a press on a row of the mouse or a finger) for `hold` seconds while a ring on it fills; letting go early cancels. (Not `hold`: that is the cargo hold.) */
  holdList: { hold: 0.6 },
  /** Q627 (Pavel 2026-11-23: "holding D-pad / arrow keys up / down REPEATS the step in EVERY menu: after 0.35 s, every 0.07 s"; src/input/controlMode.ts `menuRepeat`). */
  menuRepeat: { delay: 0.35, every: 0.07 },
  /** Q375 / Q536 / Q620: the introduction scenes (src/sim/arrivalTour.ts `ShowOff`): the first-arrival tour of a village and the first sighting of a pirate ship / a train. The time is frozen and the
   *  bars come in (dock.barSeconds), the camera flies to the thing in `flyIn` s, circles it (`villageSeconds` / `sightSeconds`, `villageTurn` / `sightTurn` turns: 1 = a full circle), flies back in
   *  `flyOut` s; the whole is capped by cine.max (the circling is shortened). `tour` off = no tours or sighting scenes (the old 'Arrived at' toast). */
  arrival: { tour: true, flyIn: 1.3, flyOut: 1.3, /** the flights rise in an arc: this x the ground covered at the middle */ flyArc: 0.12, villageSeconds: 4.8, villageTurn: 0.6, sightSeconds: 3.8, sightTurn: 0.5 },
  dock: {
    offerRange: 50, offerSpeed: 4, holdSeconds: 2, actionHold: 1,
    /** (Only with `undockLock` on, below: OFF since Q687.) Pavel, 2026-11-18: after undocking (or 'Sail on' after a shout) the village offers nothing (dock, shout, bring home) until the ship is out of reach of every offer of that village: more than offerRange + rearmMargin m from each of its built docks (a village with none: more than the 60 m shout range + rearmMargin from each dock site), then comes back (2026-11-23, toned down from 90 m from EVERY dock and dock site). */
    rearmMargin: 5,
    /** Q687 (Pavel 2026-11-24: "i still have to get pretty far away from a village in order to dock again. can you please lower the limit value again? or disable it?"): OFF: the village offers again at once (after Undock the 'Hold to dock' hint can show for the first 10-30 m of sailing out, after 'Sail on' 'Hold to shout' shows at once; nothing starts by itself: dock.latch ignores a Cross still held). true = the old lock above (rearmMargin, nearVillage). */
    undockLock: false as boolean,
    /** Q365, getting in line at a dock in use: the world runs queueSpeed x as fast while the ship waits (but the extra ticks stop after queueBudgetMs of an update, a slow phone runs slower; no Skip in line since Q737; queueSkipMs is the rush budget of the Q639 train catch-up). After TUNING.cine.max real seconds in line the dock is cleared (the ships there moved off, src/sim/traffic.ts clearBerths) and the ship docks; queueMax world seconds is only the last guard (the player gets the ship back). */
    queueSpeed: 8, queueBudgetMs: 8, queueSkipMs: 12, queueMax: 240,
    turnRadii: [10, 13, 16] as number[], turnOut: [26, 32, 38] as number[],
    cruise: 5, accel: 1.5, decel: 1.2,
    inSpeed: 2.5, inAccel: 0.8, backSpeed: 3.5, backAccel: 1.2, turnPause: 0.8,
    leadOut: 40, leadOutMin: 20, outSpeed: 4,
    backOffs: [3, 6, 9, 12, 16, 20, 26] as number[],
    /** Q443: making way for a ship that cannot leave past the waiting player: the sideways offsets (m) from the lane's centreline tried for the player's boat (planMakeWay). */
    makeWayOff: [8, 12, 16] as number[], maxPath: 170, clearance: 0.6, sample: 0.5,
    yieldAhead: 8, yieldTimeout: 4,
    instantDist: 2, instantAngle: 0.17, laneTol: 2, laneAngle: 0.35,
    bars: 0.11, barSeconds: 0.6, camBlend: 1.2,
  },
  /** Ocean liners (Q240): the anchorage lies anchorOut m further out than the berth; a liner waits waitMin..waitMax s there. */
  liners: { anchorOut: 70, waitMin: 60, waitMax: 120 },
  collision: {
    /** A rock is buried (not solid, no molasses) where the ground under a hull circle is higher than the rock's top by this many metres (a dune covers it). */
    buriedMargin: 0.2,
    /** Share of the ship's speed lost on a full-strength hit (impact speed >= fullImpact); weaker hits lose proportionally less. */
    speedLossOnHit: 0.5,
    /** How much of the speed into an obstacle comes back as a bounce (0 dead stop .. 1 perfect bounce). */
    bounce: 0.25,
    /** Impact speed (m/s) that counts as a full-strength hit. */
    fullImpact: 8,
    /** Impact speed (m/s) under which a contact is a pure slide: no bounce, no speed lost along the obstacle (Q229). */
    slideBelow: 2,
    /** Molasses (Q243, Pavel 2026-11-12: "more like molasses than a wall"): within this many metres of a rock's edge (hull edge to rock circle) the speed INTO the rock is eaten progressively, `molassesNormal` per second at the edge of contact (1/s, rising with the square of the depth into the zone), and the speed along it by `molassesTangent`, so the ship eases up to a rock instead of meeting it at full speed. Rocks only (kind rock), 0 range = off. */
    molassesRange: 7,
    molassesNormal: 7,
    molassesTangent: 0,
    /** The hull is three circles along the ship: this radius, and the spacing from the middle to the bow and stern circles (m). Ship-medium is 4.8 m wide and 10.6 m long. */
    hullRadius: 2.2,
    hullSpacing: 3,
    /** A hit by a trade ship counts once per contact: it counts again only after the ship has been clear of the hull for this many seconds (stops constant rumble while pinned). */
    shipHitGap: 0.4,
    /** Impacts slower than this (m/s) are scrapes: no rumble. */
    rumbleMin: 0.8,
  },
  trees: {
    /** Palms (Q222) are torn down (debris, no fall animation), not bounced off, by a ship going at least this fast (m/s; Pavel confirmed 3); slower, they block like rocks. Rocks always block. */
    breakSpeed: 3,
    /** Q272: the stump a felled tree leaves (Nature Kit stump_round, 0.32 m wide at scale 1): its scale on a pirate-kit palm, and its multiple of a kit tree's own scale. */
    stumpScalePalm: 2.2,
    stumpScale: 1.2,
    /** The stump's colour multiplier (r, g, b): the kit's pale wood clips to near white in the noon sun, so it is drawn browner and darker. */
    stumpTint: [0.7, 0.55, 0.42] as readonly [number, number, number],
    /** Share of the speed lost felling one palm (0..1). */
    slowdown: 0.12,
    /** The loss is spread over this many seconds (an exponential decay), not taken in one tick: an instant drop jerked the camera. */
    slowdownTime: 0.3,
    /** The value a felled tree is noted with in the felled map (any number above 0 = waiting). Since Q784 (Pavel 2026-11-28: "trees that regenerate every night") nothing counts it down: nightfall (trees.ts `nightfall`) sets every waiting tree to 0, and it grows back once the ship is farther than regrowDistance from its spot. (Before Q784: sim seconds until it grew back, 480 = one in-game day.) */
    regrowTime: 480,
    /** The ship must be farther than this (m) from a palm's spot for it to grow back. */
    regrowDistance: 40,
    /** Q473: loads of timber one felled tree gives (the hold must have room; else a lumber log drops, src/sim/logs.ts). */
    timber: 1,
  },
  /** Q473: lumber logs lying where a tree fell with no room for its timber (src/sim/logs.ts): a safety cap only (Pavel 2026-11-19: logs stay until picked up; 500 guards against a runaway save; the oldest is forgotten past it), the metres from the ship's middle at which one is picked up, and its drawn scale (Nature Kit log, 0.71 m long at 1). */
  logs: { max: 500, reach: 4, scale: 6 },
  /** Q474 / Q608 (src/sim/hold.ts): the hold, for CARGO: how many units each vessel holds (`cap.dinghy`: none; the ships' are `hold` in `tiers`) and what a load of timber / a lost traveller past the seats takes (`size`). People sit in the seats (`tiers.seats`) and take no hold space; coins and finds take no room. */
  hold: { cap: { dinghy: 0 }, size: { traveller: 1, timber: 2, goods: 1 } },
  /** Q662 (Pavel 2026-11-23/24: "buy goods at village A, sell at most any other village for more; a good trading mate raises the rate"; src/sim/goods.ts): ferrying Supplies between villages that trade. A unit costs `price` coins (flat) and takes `hold.size.goods` hold units; sold at ANOTHER village it returns the price plus a profit of `rate` x what was paid: `rate` runs from `rateNear` (villages `near` m apart or closer, straight line between the village centres) to `rateFar` (`far` m or more), plus `perTrader` for every Trader level above 1 (the crew's best Trader, percentage points: Trader 5 adds 0.20). Selling back where it was bought returns the price, no profit. The crew's cuts take only from the profit; the capital comes back whole. The NUMBERS are Claude's placeholders (Pavel has not chosen them). */
  trade: { price: 10, near: 400, far: 1200, rateNear: 0.1, rateFar: 0.2, perTrader: 0.05 },
  islands: {
    /** Islands in the desert (Q215): fixed by the seed, always there. How many (inclusive range), plateau radius (m) and height (m). Not in the T panel (placement is deterministic from the seed). */
    countMin: 8,
    countMax: 12,
    radiusMin: 18,
    radiusMax: 40,
    /** A rock island is bigger: plateau radius range (m). Its centrepiece is a GIANT rock (the rock models are really mountains: Pavel 2026-11-11), scaled giantScaleMin..giantScaleMax times (less if it would not fit: its footprint stays within giantRingShare of the wall's radius), surrounded by the wall. */
    rockRadiusMin: 96,
    rockRadiusMax: 108,
    giantScaleMin: 10,
    giantScaleMax: 14,
    giantRingShare: 0.55,
    /** The solid circle of a giant rock is this share of its mean footprint side x scale (small rocks use 0.36). */
    giantSolid: 0.4,
    /** A band (m) of the plateau between the giants' colliders and the wall's is kept for sand patches: a giant that would leave less is scaled down (only on the smaller plateaus). */
    patchBand: 6,
    /** The wall of a rock island (replaces the ring of small rocks, Pavel 2026-11-11): big rocks scaled wallScaleMin..wallScaleMax, side by side with their colliders overlapping (wallOverlap = centre distance as a share of the two rocks' circle extents along the wall), the radius jittered by +-wallJitter of the wall's radius. */
    wallScaleMin: 5,
    wallScaleMax: 10,
    wallOverlap: 0.85,
    wallJitter: 0.04,
    /** Nature Kit vegetation on the green islands (Q241 stage 1). The kit's models are about 1.2 m tall at their own size: they are drawn kitScale (+- kitScaleJitter) times bigger (trees 4-11 m (footprint 1.1-1.9 x scale 4-6), the pirate palm is 4 m). Not in the T panel (the layout is cached per seed). */
    kitScale: 5,
    kitScaleJitter: 0.2,
    /** Share of a green island's trees that are the pirate kit's palms; the rest are kit round trees, pines and kit palms. A green island gets about radius / treeSpacing trees. */
    pirateShare: 0.4,
    treeSpacing: 3.5,
    /** Every kit model has a 0.05 m base plate below y = 0: it is buried by this x the model's scale. */
    kitBury: 0.05,
    /** A kit tree's solid trunk: this x its scale is the collider's radius (m); it breaks like a palm (trees.breakSpeed) and regrows. */
    kitTreeSolid: 0.12,
    /** Bushes / flowers / grass tufts per green island: about radius x this (no collider). */
    kitDecorDensity: 0.5,
    /** Kit boulders (rock_large / rock_tall, orange) on a green island: count range, scale range, and the solid circle's radius as a share of the mean footprint side x scale. Bare on the plateau: no mound. */
    boulderMin: 3,
    boulderMax: 5,
    boulderScaleMin: 4,
    boulderScaleMax: 6,
    kitRockSolid: 0.4,
    /** Stage 2 (Q241): the kinds of the islands after the first two (green and rock stay islands 0 and 1). Green-sized islands (radius 18-40 m) are green, WOODED or (small) SPIRES, rock-sized ones (96-108 m) rock, SPIRES or MESA (stage 3), in the ratio of the weights (rock-sized islands are rare after the second); the kind never changes an island's place, but a mesa promoted from a green-sized island (when no rock-sized one exists) gets a plateau of 40-70 m instead of 18-40. */
    weights: { green: 3, rock: 1, wooded: 2, spires: 1, mesa: 1 },
    /** WOODED island: tree attempts per metre of plateau radius (dense: many overlap and are dropped), share of them pines, the tree-free clearing round the camp (m), bare boulders (count range), bushes / mushrooms / grass per metre of radius. */
    woodedTreeDensity: 2.4,
    woodedPineShare: 0.6,
    campClear: 11.5,
    woodedBoulderMin: 1,
    woodedBoulderMax: 2,
    woodedDecorDensity: 1.2,
    /** The solid circle of the camp's tent and log stack: this x the mean footprint side x scale (a circle cannot cover a tent's box; breakable trees use kitTreeSolid). */
    kitCampSolid: 0.5,
    /** SPIRES island: clusters (count range) of spireMembersMin..Max rocks within spireClusterRadius (m) of the main one, scales spireScaleMin..Max (the main one the tallest), at least hull (4.4 m) + spireClearance m of free water between any two circles, bushes / grass and cacti per metre of radius at the edges. */
    spireClustersMin: 4,
    spireClustersMax: 6,
    spireMembersMin: 3,
    spireMembersMax: 5,
    spireClusterRadius: 26,
    spireScaleMin: 8,
    spireScaleMax: 16,
    spireClearance: 4,
    spireDecorDensity: 0.1,
    spireCactusDensity: 0.05,
    /** Stage 3 (Q241): the MESA island (scenery only: the ship cannot drive onto the terraces). A rock-sized island drawn as a mesa (weights) is shrunk to a plateau of mesaRadiusMin..Max m; every seed gets one: when none was drawn, the first rock-sized island after the first two is made one, or (rock-sized islands are rare) the island that can take a plateau of 55-70 m, or down to mesaRadiusFloor m, under the placement rules (rim, villages, other islands, sand). Nothing moves. The top is FLAT (the ground's relief is damped by 1, so it is exactly the island's height). */
    mesaRadiusMin: 55,
    mesaRadiusMax: 70,
    /** Kit cliff cubes are drawn cliffScale x their own size (one cube = 6 m = one tier). The bottom tier is mesaWidths cells wide (one is picked) and mesaDepthMin..Max deep; each tier above is one cell smaller on both sides and at the back and flush at the front (where the waterfall is), mesaTierMin..Max tiers. */
    cliffScale: 6,
    /** A cell face of the mesa wall is this many x this many flush pieces (the top row is the grass-lipped cap): 3 = 2 m pieces. */
    mesaWallSplit: 3,
    mesaWidths: [7, 9],
    /** A mesa on a tight spot (promoted from a smaller island, plateau down to mesaRadiusFloor m) takes these widths when none of the above fits. */
    mesaSmallWidths: [5, 7],
    mesaRadiusFloor: 40,
    mesaDepthMin: 4,
    mesaDepthMax: 5,
    mesaTierMin: 2, // (the tiers are at most (width - 1) / 2: each one is two cells narrower)
    mesaTierMax: 3,
    /** Every wall piece's flat back is buried this x the cube size inside the core's face (no gap at the seams). */
    mesaPanelOffset: 0.02,
    /** Colour multiplier (r, g, b) on the mesa's cube cores (the whole model, but only their grass tops show) whose tops are the plateau: the kit's grass clipped to near white-cyan (122, 255, 255) in the noon sun; this brings it to about (99, 230, 212), the colour of the grass lips (Q257, Pavel 2026-11-13). */
    mesaGrassTint: [0.8, 0.85, 0.8] as readonly [number, number, number],
    /** The solid circles along the bottom tier's outer faces: radius half a cube, one every half a cube, the centre this x the cube size inside the face (so a circle sticks out 0.067 cube at most and two neighbours leave no hole). */
    mesaCircleInset: 0.433,
    /** River tiles from the foot of the waterfall to the pool (count range, the last one is the pool); the obelisk's scale; round trees on the base plateau per metre of radius; how far (m) trees keep from the cliff foot. */
    mesaRiverMin: 4,
    mesaRiverMax: 5,
    mesaStatueScale: 7,
    /** Corn plants on tier 1's left terrace (3 x 3 a cell). */
    mesaCropScale: 3,
    mesaTreeDensity: 0.12,
    /** Boulders (kit rock and grey stones, no colliders): count ranges of those sticking out of the walls and of those standing in the ground at the cliff's foot. */
    mesaWallRocksMin: 12,
    mesaWallRocksMax: 18,
    mesaFootRocksMin: 10,
    mesaFootRocksMax: 14,
    mesaFootClear: 7,
    heightMin: 3,
    heightMax: 6,
    /** The edge blend is blendBase + blendPerMetre x height wide (m): its steepest slope stays near 0.2-0.3. */
    blendBase: 30,
    blendPerMetre: 6,
    /** The ground's own relief is damped by this share on the plateau (1 = flat), so dunes do not bury the island. */
    damp: 0.75,
    /** Centres are at least this far from any village (m, plus the village pad and the island's reach), and from each other (or the two reaches, if larger). */
    villageClear: 150,
    spacing: 200,
    /** A rock island's wall has 1-2 gaps, each this wide (m, min / max; the opening between the wall's colliders): the hull is 4.4 m across (three circles of 2.2 m). */
    gapMin: 10,
    gapMax: 14,
  },
  rifts: {
    /** Rifts (Q258): dark canyons in the badlands and flats, fixed by the seed. A slow ship (and every NPC ship) slides along the lip and bounces like off a rock; the PLAYER's ship that goes into the lip fast is swallowed (Q758, below). How many; length (m) and HALF-width (m) of a rift (the ends pinch over `taper` m); depth of the floor below the ground (m); the flat floor's share of the half-width; the wall's curve (1 = straight, higher = steeper at the lip); the lip's width (share of the half-width) and its raised height (m). Not in the T panel (the layout is cached per seed). */
    count: 2,
    lenMin: 260,
    lenMax: 460,
    widthMin: 22,
    widthMax: 36,
    depth: 14,
    floorShare: 0.45,
    wallPower: 3,
    lipShare: 0.2,
    lipHeight: 0.6,
    taper: 60,
    /** The white fog that fills a rift (Q563, src/sim/riftFog.ts, src/render/riftFog.ts): `fogLayers` stacked translucent ribbons, the top `fogTop` m below the lip and `fogStep` m apart down toward the floor, each as wide as the wall at its height; `fogAlpha` = a layer's opacity (the deeper, the denser: the bottom layer is `fogDeep` x the top one's); `fogEdge` = the share of it kept at a ribbon's rim (soft edges); `fogColor` white before the scene's light; `fogTile` m of ground per texture tile of the soft cloud texture, `fogDrift` m/s it slides along the canyon; `fogRange` m from the camera beyond which it is not drawn. */
    fogLayers: 5,
    fogTop: 1.6,
    fogStep: 2.4,
    fogAlpha: 0.6,
    fogDeep: 1.5,
    fogEdge: 0.25,
    fogColor: [0.97, 0.98, 1] as readonly number[],
    fogTile: 45,
    fogDrift: 0.7,
    /** Q758 (Pavel 2026-11-28: the rifts swallow a boat that falls into them, 1 hull damage, you wake at the nearest village): the player's ship is swallowed when it touches the lip at `swallowSpeed` m/s or more AND moves into it faster than `swallowMin` m/s (slower touches bounce as before); `swallowHit` hull points are lost (never below 1). The fall: `fallTime` s (= the black's fade-in), the ship slides `fallIn` m into the rift, drops `fallDepth` m, noses down `fallPitch` rad and rolls `fallRoll` rad. */
    swallowSpeed: 5,
    swallowMin: 0.3,
    swallowHit: 1,
    fallTime: 1.2,
    fallIn: 8,
    fallDepth: 12,
    fallPitch: 0.7,
    fallRoll: 0.15,
    fogRange: 1400,
    /** Only in these biomes (the mean weight along the path must reach biomeShare). */
    biomes: ['badlands', 'flats'] as readonly string[],
    biomeShare: 0.6,
    /** Keep-outs (m) from a village pad (beyond pad + blend), the home dock, an island (beyond its keep-out) and another rift. */
    villageClear: 120,
    homeClear: 250,
    islandClear: 40,
    spacing: 150,
  },
  outcrops: {
    /** Rock villages (Q286, src/sim/outcrops.ts): terraced outcrops of Kenney Mini Arena blocks and stairs, fixed by the seed. How many; the grid (cells along each side, min / max) of `cell`-metre cells (the blocks are drawn at scale `cell`: a block is `cell` m wide and `rise` m tall); how many tiers (min / max; each tier is one cell inset from the one below, so the grid can cap it); the flat apron beyond the footprint and the blend (m) down to the natural ground; the biomes it may stand in (the mean weight over the footprint must reach biomeShare) and the most the ground may differ (m) under the footprint. Not in the T panel (the layout is cached per seed). */
    count: 3,
    cell: 4,
    rise: 2,
    gridMin: 5,
    gridMax: 8,
    tiersMin: 2,
    tiersMax: 4,
    apron: 3,
    blend: 12,
    biomes: ['flats', 'badlands', 'dunes'] as readonly string[],
    biomeShare: 0.5,
    maxRelief: 5,
    /** Keep-outs (m) from a village pad (beyond pad + blend), the home dock, an island (beyond its keep-out; 280 so no outcrop shares a 192 m props tile with an island's props: the mesa tile budget test pins its models), a rift's edge, a trade lane's edge and another outcrop (centres), each measured beyond the outcrop's own reach. */
    villageClear: 100,
    homeClear: 200,
    islandClear: 280,
    riftClear: 40,
    laneClear: 40,
    spacing: 150,
  },
  marinas: {
    /** Houseboat villages (Q238, src/sim/marinas.ts; internal id "marina"): moored houseboats on a plank walkway, standing on level ground (dune weight 0: the ground never drifts under them; `relax` below loosens that for a world with no such place), fixed by the seed. `count` of them, the first BIG (`bigMin`..`bigMax` houseboats), the next SMALL (`smallMin`..`smallMax`); the houseboats are drawn at `scale` (the express's cars are the same models at 2). `tries` throws of a random place and turn per marina. */
    count: 2,
    bigMin: 6,
    bigMax: 10,
    smallMin: 2,
    smallMax: 5,
    scale: 2,
    tries: 4000,
    /** The ground under the walkway and the houseboats: the heaviest dune weight allowed (the dunes' gain is exactly 0 below 0.001, so nothing drifts), the least flats weight (0: any ground; the level rule below decides) and the most the ground at rest may rise and fall over it (m). The approach lane before the quay may lie on any ground. */
    duneMax: 0.001,
    flatsMin: 0,
    relief: 0.6,
    /** Keep-outs (m), measured from the footprint's rectangle (the quay's approach lane, the walkway, the houseboats and their buoys; rifts, rock villages, forests and the trade lanes from its bounding circle): a village pad (beyond pad + blend), the home dock, an island (beyond its keep-out), a rift's edge, a rock village / forest, a trade lane's edge, a stranded camp, a find, Edith (centre) and the rim (the footprint's corners inside it); `spacing` between two marinas' centres. Measured on seeds 1-20 (docs/world.md, decisions.md): wider values left most seeds with none (dune-free level ground is scarce). A marina also keeps its own props tiles (no island, rock village, forest or lighthouse props) and 20 m beyond each pasture's radius. */
    villageClear: 60,
    homeClear: 200,
    islandClear: 30,
    riftClear: 60,
    packClear: 80,
    laneClear: 60,
    campClear: 60,
    findClear: 40,
    edithClear: 120,
    rimClear: 50,
    spacing: 250,
    /** The mooring lane lies this far (m) out from the quay's middle (the villages' DOCK_LANE 22 less QUAY_W 17), the lane's entry and exit points `lead` m along it each way, and it must be open water for `laneCheck` m each way. */
    laneOff: 5,
    lead: 50,
    laneCheck: 60,
    /** The pasture keep-out beyond each pasture's radius (m). */
    pastureClear: 20,
    /** Q727: every world has both. A marina the strict pass above did not find is looked for again with these passes, one after the other, each laying its values over the ones above. */
    relax: [
      // 1: ground that drifts only a little (dune weight 0.02 = at most 0.15 m of drift) and a little less level
      { duneMax: 0.02, relief: 0.9 },
      // 2: and nearer the camps, finds, Edith, pastures, rifts, rock villages / forests and the home dock
      { duneMax: 0.02, relief: 0.9, homeClear: 100, campClear: 40, findClear: 25, edithClear: 60, pastureClear: 8, riftClear: 30, packClear: 40 },
      // 3: and nearer the villages, islands and trade lanes, with more throws
      { duneMax: 0.02, relief: 0.9, homeClear: 60, campClear: 30, findClear: 20, edithClear: 60, pastureClear: 0, riftClear: 20, packClear: 30, villageClear: 30, islandClear: 12, laneClear: 30, tries: 20000 },
      // 4: the last resort: ground that drifts 0.3 m, relief 1.2 m, the keep-outs near their safe minimum, 40000 throws (Edith stays 60 in every pass: her swell reaches 45 m, TUNING.edith.reach)
      { duneMax: 0.04, relief: 1.2, homeClear: 40, campClear: 20, findClear: 15, edithClear: 60, pastureClear: 0, riftClear: 10, packClear: 20, villageClear: 15, islandClear: 6, laneClear: 20, spacing: 150, tries: 40000 },
    ] as Partial<Record<'duneMax' | 'relief' | 'homeClear' | 'riftClear' | 'packClear' | 'laneClear' | 'campClear' | 'findClear' | 'edithClear' | 'pastureClear' | 'villageClear' | 'islandClear' | 'spacing' | 'tries', number>>[],
  },
  races: {
    /** Q239, the race courses (src/sim/raceCourses.ts, race.ts, raceRule.ts; Pavel 2026-11-26): a fixed course of gates and flag buoys beside each village, standing in the world for good. `rule` = which rule in raceRule.ts RULES decides the medals ('par'). A course is a path through the open water: a start gate `startDist` (min, max) m from the village's centre (a relaxed pass may reach `startMax`), `marks` marks (min, max) and a finish gate, its sailed length (start gate to finish gate, m) aimed at a throw within `length` and kept within `lengthMin`..`lengthMax` (about a minute in the sailboat, a minute and a half in the large ship). The world's open water is mostly narrow channels between islands, rifts and badlands, so the path is WALKED: each leg is the aimed length per leg x `legSpread` (min, max) m and at least `legMin`, the turn at each mark is `turnMin`..`turnMax` rad either way (drawn as turnMin + (turnMax - turnMin) x u^`turnSkew`: skewed to the gentle turns, which are what narrow channels allow), tried `stepTries` times per step, and a leg may not come within `selfClear` m of a mark that is not at its own end (so no mark's line crosses another leg). `corridor` = the half width kept clear of scattered rocks and palms (props.ts); `clear` = the slack (m) the placement keeps beyond what ships steer through (`isOpenBoatSteer`: an island's, rift's, village's... margin is already 12 m) and beyond a trade lane's edge's `laneClear`, camps, finds, pastures, Edith, houseboat villages and other courses further by their own keep-outs. */
    rule: 'par' as 'par',
    marks: [4, 6] as readonly [number, number],
    length: [760, 940] as readonly [number, number],
    lengthMin: 700,
    lengthMax: 1000,
    startDist: [110, 320] as readonly [number, number],
    legSpread: [0.75, 1.25] as readonly [number, number],
    legMin: 70,
    stepTries: 14,
    selfClear: 80,
    turnMax: 1.9,
    turnMin: 0.1,
    turnSkew: 1.6,
    corridor: 14,
    clear: 8,
    /** What a mark is: its half opening (m: `markHalf` for a mark, `gateHalf` for the start and finish; the LOGICAL line race.ts crosses, nothing is solid), and `nearPad` (m) the scatter's grass and patches keep from a mark's spot. */
    markHalf: 10,
    gateHalf: 9,
    nearPad: 9,
    /** The gates (Pavel 2026-11-26: "let's not use the buoys anymore ... only add the starting gate to the world"; "let's not add the start gate to the world by default. player has to first talk to the mayor and ask to race"; then "the gates aren't complete circles. let's not have them spin or float or resize. just add an arrow pointing at the starting gate from the direction it should be approached"): static Kenney gates (6.2 m wide at 1) standing upright on the live sand, `sink` m into it, facing the way a ship passes; the standing arrow (`arrowScale`) stands `arrowBefore` m before the START gate on its centre line, pointing at it. They exist ONLY for the race in progress (armed: the start gate and arrow; running: the next gate) and nothing is solid. */
    gate: { scale: 4, sink: 0.3, arrowScale: 3, arrowBefore: 25 },
    /** The course fly-over (Q239, src/sim/courseTour.ts): the first time a course's race is armed, the camera glides along it from `lead` m before the start gate to `lead` m past the finish, looking at the sand `up` m above it from `distance` m behind at `pitch` rad, its heading taken over `window` m of the path either side (smooth at the marks). The whole scene fits cine.max. `on` false = no fly-over. */
    tour: { on: true, lead: 25, up: 4, distance: 130, pitch: 0.72, window: 70 },
    /** A mark is MISSED (the race is lost at once) when the ship crosses its line, extended `wing` m outside the opening each side, outside the opening, heading the right way, or crosses the opening of a later mark or the finish; more than `leaveDist` m from the course is lost too. Holding Cross for `quitHold` s quits. `requestPay`: the coins the Mayor's Bronze, Silver and Gold requests pay (phase B). */
    wing: 60,
    leaveDist: 300,
    /** An ARMED race (start gate not yet crossed) ends without a word once the ship is this far (m) from the course: the start gate is at most ~600 m from its village. */
    armedLeave: 900,
    quitHold: 1.2,
    requestPay: [10, 20, 35] as readonly number[],
    /** The medals (rule 'par'): a medal's time = the course's ideal time for the BASE vessel at Pilot 1 (sailed length / its top speed + the corners' total turn x its `turnSec`, s per rad: calibrated by test/racePar.test.ts, which sails real stepShip with a bot at full throttle that steers at the next mark: it lands at 0.90-0.98 of Gold on every vessel. The ships barely slow in a turn (the throttle keeps the speed) and the bot's line cuts the corners, so the turn costs are small) times `medalK` (Bronze, Silver, Gold). Re-fitted 2026-11-27 (Q729: the soak's seeds 2 and 5, village 4, eight-mark twisty courses, had the sailboat, small ship and ship at 0.98-0.997): sailboat 0.15 -> 0.275, small ship 0.2 -> 0.325, ship 0.1 -> 0.205, each the value with the widest margin inside 0.90-0.98 over seeds 1-10. */
    medalK: [1.55, 1.3, 1.1] as readonly [number, number, number],
    turnSec: { dinghy: 0.05, sailboat: 0.275, shipSmall: 0.325, ship: 0.205, shipLarge: 0.05 } as Record<'dinghy' | 'sailboat' | 'shipSmall' | 'ship' | 'shipLarge', number>,
    /** Throws of a course per village (the strict pass) and the relaxed passes after it, each laying its values over the ones above (the keep-outs are in metres). The camps, finds, pastures and Edith keep-outs are measured from the course's corridor edge. */
    tries: 600,
    laneClear: 4,
    /** Every gate and mark keeps its posts and buoys out of the trade lanes: its centre is more than laneHalf + `lanePost` m from a lane's middle in every pass (the posts stand 12.8 m out, the buoys 11.4 m). */
    lanePost: 14,
    campClear: 0,
    findClear: 20,
    pastureClear: 20,
    edithClear: 120,
    courseClear: 60,
    relax: [
      { tries: 1500, clear: 6, laneClear: 2, findClear: 10, pastureClear: 5 },
      { tries: 3000, badlands: 1, clear: 4, laneClear: 0, legMin: 60, turnMax: 2.1, startMax: 500, findClear: 5, pastureClear: 0, edithClear: 80, courseClear: 40 },
      // 3: the last resort: the legs may cross a trade lane (laneClear < 0; the gates and marks stay out of the lanes), more throws and tries
      { tries: 6000, badlands: 1, clear: 3, laneClear: -1, legMin: 60, turnMax: 2.1, startMax: 600, stepTries: 24, findClear: 5, pastureClear: 0, edithClear: 80, courseClear: 40 },
    ] as Partial<Record<'tries' | 'badlands' | 'stepTries' | 'clear' | 'laneClear' | 'findClear' | 'pastureClear' | 'campClear' | 'legMin' | 'turnMax' | 'startMax' | 'edithClear' | 'courseClear', number>>[],
  },
  lighthouses: {
    /** Lighthouses (Q268, src/sim/lighthouses.ts, src/render/lighthouses.ts): a pirate-kit tower on the broad flat top of a big rock: the top tier of a mesa island or an outcrop's plateau (a spire's top only as a last resort). How many in the world; the least distance between two (m); the beam's turns a second (it turns with the day clock, a machine: Q268); beam length and width (m); the ONE real light's distance along the beam (m) and radius (m); night factor above which the lamp is lit; the far beacon's glow size (m at the sky radius, scaled by how squarely the beam points at the camera); the far beacon's range (Pavel 2026-11-15: not visible across the whole world or through rock): full out to fadeStart m, fading to nothing at visibleRange m (both shortened in dust by the dust factor 1 - dust.beaconDim x dust, which also dims it), its size shrinking to farScale of the near size at visibleRange; whether it is hidden is a line of sight from the camera to the lamp (ground, mesa bodies mesaBulk m high, loaded rock colliders), marched every losStep m and redone every losEvery s, the visibility easing over `fade` s (no popping); the tower's piece scale and how deep (fraction of the tower's height) it sinks into a spire top; the real light's height above the (averaged) ground under it (m) and the time constant (s) it eases to a new height with (so it does not bob as the beam sweeps over dunes); the gap (m) between a mesa top's river and the tower, the margin (m) from the tower's footprint to the rim (a mesa top must give half-width + margin of room). A spire carries a tower only if its top radius reaches the tower's half width plus rimMargin. Not in the T panel (the placement is cached per seed). */
    count: 2,
    minApart: 500,
    /** Q785: how far past the rock's foot (m) the broken tower's fallen pieces lie. */
    fallGap: 6,
    /** Q769: the loads of lumber the builder needs piled at the fallen lighthouse (slice 2: the quest rows and the talk name it; slice 3: the pile and the repair). */
    repairLumber: 6,
    /** Q769 slice 3: how close (m) the ship must be to the fallen pieces' work spot (`repairSpot`) for the unload / rebuild offer. */
    repairRange: 40,
    revPerSec: 0.15,
    beamLen: 260,
    beamWidth: 22,
    poolDist: 45,
    poolRadius: 30,
    nightOn: 0.35,
    farGlow: 2.4,
    visibleRange: 1200,
    fadeStart: 300,
    farScale: 0.35,
    fade: 0.5,
    // (losEvery and fade also drive the waypoint's far beacon, src/render/highlights.ts: Pavel 2026-11-25)
    losEvery: 0.2,
    losStep: 8,
    mesaBulk: 12,
    scale: 2,
    sink: 0.15,
    riverGap: 1.5,
    rimMargin: 2,
    /** The beam stops where the world blocks it (Q763, Pavel 2026-11-28: "right now the lighthouse beacon goes right through terrain, like a large rock outcropping. can/should this be changed?"): cut at the first ground, mesa body or big collider along it (src/sim/lighthouses.ts beamCut); the cut is refined cutRefine times by halving; the last cutFade m of a cut beam fade out; the drawn length grows back at cutEase m/s (and shortens 3 times as fast); the cut is re-measured only every cutEvery s (the length keeps easing every frame). */
    cutRefine: 4,
    cutFade: 14,
    cutEase: 500,
    cutEvery: 0.05,
    /** The beam's look (Q764, Pavel 2026-11-28: "it has a number of different colors in there, and doesn't look too realistic"): soft ribbons with a smooth falloff across their width (a generated gradient texture, no hard edges; a wide glow plus a narrow core of the same profile) instead of stacked flat bands; its width at the lamp and at beamLen (m: beamWidth), its brightness at the lamp (0..1 per sheet; the two crossed sheets add) and the exponent of the fade along its length (1 = linear, higher = shorter bright part). */
    beamStart: 3,
    beamAlpha: 0.4,
    beamFalloff: 1.1,
  },
  forests: {
    /** Forest regions (Q289, src/sim/forests.ts): irregular wooded patches of Kenney Mini Forest trees, boulders and undergrowth, fixed by the seed. How many; the mean radius range (m; the outline is that times 1 +- up to 33 %); the biomes it may stand in (the mean weight over the footprint must reach biomeShare: first the `green` ones, a second pass fills any missing forests from `biomesFallback`) and the most the ground may differ (m) under the footprint. Not in the T panel (the layout is cached per seed). */
    count: 3,
    radiusMin: 50,
    radiusMax: 95,
    biomes: ['green'] as readonly string[],
    biomesFallback: ['green', 'flats'] as readonly string[],
    biomeShare: 0.45,
    maxRelief: 25,
    /** Keep-outs (m) from a village pad (beyond pad + blend), the home dock, an island (beyond its keep-out), a rift's edge, a trade lane's edge, a rock village (beyond its reach) and another forest (beyond both outlines), each measured beyond the forest's own widest reach. */
    villageClear: 60,
    homeClear: 200,
    islandClear: 60,
    riftClear: 40,
    laneClear: 40,
    outcropClear: 60,
    spacing: 80,
    /** The edge: a tree every `edgeStep` m along the outline (2 m inside it), each with a solid circle at its trunk (`trunkR`, below; Q473: the ring's circles reach 0.5 m beyond the outline and a slow ship slides along them, a fast one fells them); `canopy` is the edge circles' height (m: the camera is pulled in below it, not above). */
    edgeStep: 4,
    /** Q473: every tree that can be felled (the edge ring and the interior; not the posts' trees) carries one solid circle of this radius (m) at its trunk, torn down by a fast ship like any palm; `stumpScale` scales the stump it leaves (Nature Kit stump, by the tree's own scale). */
    trunkR: 2.5,
    stumpScale: 0.9,
    canopy: 9,
    /** The inside: a tree about every `treeSpacing` m (a jittered grid), none within `edgeBand` m of the edge ring nor `clearing` m of a post. `interiorKeep` THINS the interior trees (keeps every k-th; 1 = all): the hook for the quality ladder (Q294), see `setForestInteriorKeep`. Boulders: this share of the edge slots has one beside it, this share of the interior cells is a boulder instead of a tree; `undergrowth` is the share of cells with a plant or grass patch. */
    treeSpacing: 8,
    edgeBand: 6,
    clearing: 8,
    interiorKeep: 1,
    /** Q784 (Pavel 2026-11-28: "the rocks in the forest appear to be floating. let's just stick to trees"): no boulders in a forest (were 0.2 of the edge slots and 0.03 of the interior cells); the ledge post (a stack of rocks) is gone too (forests.ts POST_ORDER). */
    edgeBoulders: 0,
    interiorBoulders: 0,
    undergrowth: 0.12,
    /** The posts (lookout, treehouse; one person each; Q784: no ledge): how many per forest (min / max) and how far in from the edge (m, min / max) they stand. */
    postsMin: 2,
    postsMax: 4,
    postDepthMin: 8,
    postDepthMax: 20,
    /** The people on the posts (src/sim/forestFolk.ts): they turn to face a ship within `watchRange` m (reactive, not clock-driven). */
    watchRange: 60,
  },
  /** Performance monitor (Q294, src/sim/perf.ts): frame-time budgets (ms; 33.3 = 30 fps on touch, 16.7 on desktop). Auto quality steps DOWN when the p95 frame time of the last downSeconds exceeds downRatio x budget (never sooner than `cooldown` s after the last change) and tries a step UP as a trial once the CPU p95 has stayed under upRatio x budget for upSeconds; a trial that goes slow again within trialSeconds is reverted and that level is barred for backoffBase s (doubling to backoffMax). warmup s are not measured after a load / scene change. burnMs busy-waits that many ms a frame (a test hook to force slow frames, T panel / ?burn=). */
  perf: { budgetDesktop: 16.7, budgetTouch: 33.3, downRatio: 1.4, downSeconds: 3, upRatio: 0.7, upSeconds: 30, cooldown: 4, trialSeconds: 10, backoffBase: 120, backoffMax: 1800, warmup: 2, burnMs: 0 },
  /** Q818 (Pavel 2026-11-30: "rendering isn't tied to the player vessel, but rather to the camera", src/sim/viewFocus.ts): the world streams in round the ship AND round a far view anchor (where a scene's camera looks, when that is far). `minGap` = the far anchor is used only farther than this (m) from the ship; `regrab` = it moves only when the wanted point is farther than this (m) from where it is; `linger` = real seconds it stays after nothing wants it (sights freeze the world's time). `wakesPerFrame` (S4) = how many places only the far anchor covers newly wake (their people caught up) per frame, nearest first. `glassZoom` / `glassReach` (S3, Pavel 2026-11-30: spyglass zoomed on a far place loads it, up to 900 m) = the glass's ground point counts as the far place at this zoom and above, found along its view up to this far (m). Budgets per frame for what ONLY the far anchor wants: `chunksPerFrame` terrain chunks, `tilesPerFrame` prop tiles (x the normal tile budget), `villagesPerFrame` villages; `releaseTiles` / `releaseChunks` = how many are let go per frame. */
  viewFocus: { minGap: 150, regrab: 120, linger: 2, glassZoom: 2, glassReach: 900, wakesPerFrame: 1, chunksPerFrame: 2, tilesPerFrame: 3, villagesPerFrame: 1, releaseTiles: 6, releaseChunks: 8 },
  /** Jump watch (src/sim/jumpWatch.ts): a mover whose displacement in one observation exceeds max(vmax x dt x `k`, `slack` m) is a JUMP; one with an end within `viewRange` m of the player is `inView` (the harmful kind). `keep` = jumps remembered, `warnGap` = min seconds between console warnings. */
  jumpWatch: { k: 2.5, slack: 3, viewRange: 300, keep: 30, warnGap: 2 },
  /** Dust (Q235, src/sim/dust.ts, src/render/dustMotes.ts): the weather is one slow variable 0 (clear, the old look) .. 1 (thick haze). `start` = a new world's dust; it holds a target `holdMin`..`holdMax` s of play time, then draws a new one from `kinds` ([from, to, weight]: thick, medium, clear) and eases toward it at `ease` per second. Thick fog starts `thickStartPad` m and ends `thickEndPad` m past the camera pole (the ship never fogs), at least `minBand` m apart. `tint` = the haze colour (RGB), mixed in by `tintMix` x dust at the fog's own brightness. skyTop = how much of the dust the dome top takes (the horizon takes all of it); sunDim / starsDim / discDim / beaconDim = how much the light, stars, sun and moon discs and lighthouse beacons are dimmed at dust 1. motes = glow billboards of drifting dust round the camera at dust 1 (x the quality ladder's particle scale), in a moteBox m cube; Q437: each lives moteLifeMin..moteLifeMax s (fading in and out), is moteSizeMin..moteSizeMax m across, drawn at moteAlpha x the dust (at least 0.4 of it) x daylight, and never nearer than moteNear m to the camera. */
  dust: { start: 0.8, ease: 1 / 120, holdMin: 180, holdMax: 600, kinds: [[0.75, 1, 0.6], [0.45, 0.7, 0.3], [0, 0.2, 0.1]] as readonly (readonly [number, number, number])[], thickStartPad: 20, thickEndPad: 170, minBand: 40, tint: [0.8, 0.66, 0.48] as readonly [number, number, number], tintMix: 0.7, skyTop: 0.6, sunDim: 0.3, starsDim: 0.85, discDim: 0.5, beaconDim: 0.3, motes: 220, moteBox: 50, moteLifeMin: 3, moteLifeMax: 6, moteSizeMin: 0.05, moteSizeMax: 0.15, moteAlpha: 0.8, moteNear: 3 },
  /** Audio v1 (Q195, src/audio/mix.ts): voice gains 0..1 (the master scales them all), speeds in m/s, frequencies in Hz. wind = the always-present bed (grows with gusts and dust, windDust x the dust 0..1), hiss = sand under the hull (full at hissFull m/s), scrape = sliding along a rock or wall (full at scrapeFull m/s along it), thump = a hit (nothing under thumpMin m/s into the obstacle, full at thumpFull, at least thumpGap s apart), crunch = a felled palm. engine and train are hooks at gain 0 (no hum yet). smoothing = time constant (s) the gains and filters follow the mix. musicHold (Pavel 2026-11-18): holding D-pad right this long (s) turns the music off; a shorter press is the next piece (or music on again). */
  audio: { master: 1, wind: 0.22, windDust: 0.3, windFreqLow: 280, windFreqHigh: 900, hiss: 0.45, hissFull: 28, hissFreqLow: 1800, hissFreqHigh: 6000, scrape: 0.55, scrapeFull: 10, scrapeFreq: 1600, thump: 0.9, thumpMin: 0.8, thumpFull: 8, thumpGap: 0.12, crunch: 0.5, engine: 0, train: 0, smoothing: 0.06, music: 1, musicHold: 0.8, frozenFade: 0.8 }, // (frozenFade: s for the ship's hiss / scrape / engine and its continuous rumble to fade out while the world is frozen, e.g. the targeting panel; and back in)
  /** Regional music (Q350, src/sim/musicArea.ts, src/audio/engine.ts; Pavel, 2026-11-27): the same piece keeps playing and the AREA changes its instrument. `areaHold` = seconds a new area must hold under the ship before the instrument changes (no flicker along a blended border, a quick dip into a forest or a headland is not heard); `areaFade` = seconds the crossfade between the two instruments lasts (the same spot of the same piece on both). Q774: `fightFade` = seconds the playlist fades out for the fight's Scherzo (and the Scherzo fades out for the playlist after it): each way, so a change takes twice this in all. */
  music: { areaHold: 6, areaFade: 4, fightFade: 1.5, gain: {
    piano: 1, harp: 0.87, choir: 0.85, flute: 0.85, oboe: 0.79,
    // (Q778: the 19 more instruments, measured the same way but over 60 s of 3 pieces (Pathetique Adagio, Dying Swan, Solace), each piece on the instrument against the piano, the mean difference in LUFS turned into a gain: strings -0.4 dB, violin +0.9, cello -0.1, pizzicato -1.1,
    //  guitar -0.8, sitar -3.1, pan flute +1.6, ocarina +3.2, kalimba -9.8 (its loudness gain would be 3.1, but its peaks are high: at gain 2 a true peak was up to 2.5 dB above the piano's on the same piece, so it is held at 1.65, at most 0.9 dB above; a peak check of all 19 at their gains found no other above the piano's by more than 0.4 dB), accordion -1.2, clarinet +4.2, bassoon +1.8, horn +1.8, recorder +2.6, celesta -2.2, music box -2.4, vibraphone -5.0, marimba -2.6, harpsichord -1.3. The same measurement
    //  of the first four gave harp 1.29, choir 1.03, flute 0.79, oboe 0.75: not the same as the Q350 numbers above, which are kept so the game does not change)
    strings: 1.05, violin: 0.9, cello: 1.01, pizzicato: 1.14, guitar: 1.1, sitar: 1.43, panflute: 0.83, ocarina: 0.69, kalimba: 1.65, accordion: 1.15, clarinet: 0.62, bassoon: 0.81, horn: 0.82, recorder: 0.74, celesta: 1.29, musicbox: 1.32, vibraphone: 1.79, marimba: 1.35, harpsichord: 1.16,
  } as Readonly<Record<MusicArea, number>> }, // (gain: the LIVE synth's level per instrument so a crossfade does not jump; measured offline with spessasynth_core on 3 pieces, integrated loudness (EBU R128) of each instrument against the piano: harp -1.2, choir -1.4, flute -1.4, oboe -2.0 dB; the RECORDED versions are matched in the files themselves, tools/music/render-area.sh)
  /** Animals (Q261, src/sim/animals.ts, src/sim/pastures.ts, src/sim/sandfish.ts, src/render/animals.ts). GROUPS: `cows`, `deer` herds (Q801: `moreCows`, `moreDeer` more of them, doubling the herds, made after the cats so nothing placed before moves), `lions` prides, `tigers` groups per world (own seeded streams; the homes are chosen so lion / tiger / herd ranges overlap), `pastures` grazing patches on green or flat ground of radius `pastureR` [min, max] m, at least `pastureGap` m apart; a herd or pride has 1..`herdMax` members. Sim: fixed ticks of `tick` s for groups within `simRange` m of the ship, the others step once every `farEvery` ticks (graze / move only; no hunts); `scale` = the model scale per species (cube pets are 1.4-1.9 m at 1); `walk`, `run` (m/s) per species. Herds: `eatRate` = grass (0..1) eaten per member per second, `regrow` grass per second, move on below `leave`, to a pasture richer than `want`; `alert` = a chasing cat this close (m) or `shipAlert` m from a ship faster than `shipSpeed` m/s sends a herd running for `fleeTime` s, then `regroupTime` s; `birth` s between births while below `herdMax`; `homeRange` m is the herd's grazing range. Cats: hunger rises 1/`hungerTime` s per s, hunt above `hungry` the nearest herd within `huntRange`: stalk (`stalkSpeed`) to `chaseFrom` m, then chase at `run` for at most `chaseMax` s; a kill = within `killRange` m of the herd centre; `eatTime` s eating; `fightRange` m between a lion and a tiger group starts a fight of `fightTime` [min, max] s, the loser (drawn by strength: member count x species weight) flees `loserFlee` s, both rest `fightCool` s; cats also flee a ship within `catShip` m. DRAWING: the nearest `maxAlive` animals within `range` m are animated objects (cube pets are node-animated, not skinned), everything within `farRange` m is an instanced static model; pasture grass tufts within `tuftRange` m. SAND FISH: a school of `fishMin`..`fishMax` appears when the ship sails faster than `fishSpeed` m/s for `fishAfter` s over dunes or flats, `fishVillage` m clear of villages; leaps every [min, max] s, `leapH` [min, max] m high over `leapT` [min, max] s; it leaves when the ship is slower than `fishSlow` m/s for `fishLeave` s. SCHOOL BOIDS (2026-11-15, each fish its own mind): personality drawn per fish from `fishSize` (x model scale), `fishCruise` (x the ship's speed it is happy with), `fishDelay` (s, reaction time), `fishTurn` (rad/s) and `fishAccel` (m/s^2) ranges; it perceives the ship `delay` + distance / `fishSpread` (m/s, how fast news travels) seconds late, and neighbours `delay` late; neighbours = the nearest `fishNeighbours` within `fishSense` m and a `fishFov` degree field of view; weights `fishSep` (separation), `fishAlign` (alignment), `fishCohere` (cohesion). */
  animals: {
    cows: 3, deer: 2, moreCows: 3, moreDeer: 2, lions: 2, tigers: 2, pastures: 24, pastureR: [6, 10] as readonly [number, number], pastureGap: 70, herdMax: 10,
    tick: 0.5, simRange: 600, farEvery: 10,
    scale: { cow: 0.7, deer: 0.7, lion: 0.75, tiger: 0.75, fish: 0.5 },
    walk: { cow: 1.2, deer: 1.6, lion: 1.5, tiger: 1.5 }, run: { cow: 5, deer: 7, lion: 10, tiger: 10 },
    eatRate: 0.0006, regrow: 1 / 600, leave: 0.25, want: 0.6, alert: 30, shipAlert: 25, shipSpeed: 3, fleeTime: 8, regroupTime: 5, birth: 300, homeRange: 300,
    hungerTime: 600, hungry: 0.6, huntRange: 250, stalkSpeed: 3, chaseFrom: 60, chaseMax: 14, killRange: 4, eatTime: 30, fightRange: 30, fightTime: [6, 10] as readonly [number, number], loserFlee: 15, fightCool: 120, catShip: 20,
    maxAlive: 16, range: 140, farRange: 400, tuftRange: 300,
    fishMin: 6, fishMax: 10, fishSpeed: 5, fishAfter: 3, fishVillage: 150, fishSlow: 2, fishLeave: 25, leapH: [2, 4] as readonly [number, number], leapT: [0.9, 1.4] as readonly [number, number], leapEvery: [2, 5] as readonly [number, number],
    fishSize: [0.8, 1.25] as readonly [number, number], fishCruise: [0.8, 1.2] as readonly [number, number], fishDelay: [0.2, 1.5] as readonly [number, number], fishTurn: [1.2, 3.2] as readonly [number, number], fishAccel: [4, 9] as readonly [number, number],
    fishSpread: 30, fishNeighbours: 6, fishSense: 22, fishFov: 270, fishSep: 5, fishAlign: 0.6, fishCohere: 0.25,
  },
  /** Trains (Q260, "the Ridge Line": src/sim/trains.ts, src/sim/trainWorld.ts, src/render/trains.ts; Pavel's final design): there is NO fixed route. An express and a freight are free-steering simulated agents that wander the map on a whim (a seeded, saved choice of destination: a village, a landmark or a random open spot), at `cruise` m/s, never stopping or reversing (Q650, Pavel 2026-11-23: "dropping train speed to 10 ms when player's t4 is round": a train whose body comes within `slowNear` m of the player eases (at `slowAccel` m/s^2) to the player's top speed when that is below `cruise` (a T4: 10 m/s; src/sim/trainWorld.ts TrainCtx.slowFor), and back to `cruise` once the player is more than `slowFar` m away; the schedule is made again at each change), steering round every solid thing with a look-ahead (the world's and the props' colliders, islands, outcrops, forests, rifts, villages, steep ground); they BROADCAST a schedule `horizonHours` game hours ahead (a day is TUNING.day.length s) so that a RUNNER (a small ship per village) can sail out and meet one. STEERING: `turnRate` rad/s the head may turn at most, `lookAhead` m of path checked (an arc clear for all of it is always preferred, so heads curve away from forests and walls early; a clear run under 50 m starts the 3 x turn escalation), `sampleStep` m between checked points, `clearance` m kept beyond the body's half width, `slopeMax` the steepest ground (rise per run) a train steers onto, `decide` ticks between steering decisions, `whimMin` / `whimMax` m the distance a random spot lies at, `whimTime` s after which a whim is changed anyway, `arrive` m at which a destination counts as reached, `stuckTime` s of being blocked before the train is re-spawned at a clear spot. TRAINS: the cars are watercraft-pack boats at their own drawn scales (src/sim/trains.ts CONSISTS: 8-14 m long, no wider than 2.75 m half width; the express is 91.2 m with its two deck ferries, the freight 79.8 m), `cruise` m/s, `carGap` m between cars, `trailStep` m between the points of the trail the cars follow. SCHEDULE: `horizonHours`, `planStep` s between the broadcast waypoints, `planEvery` s between plans (a plan is also made again at once when the whim changes), `planSlice` decisions simulated per tick while a plan is being made, `planSeesOther` s of the plan during which the forward simulation sees the other train as it was when the plan began, `showPlan` draws the broadcast schedule of explored trains on the maps. RUNNERS: `runnerSpeed` m/s (faster than the trains), `runnerTurn` rad/s, `runnerAccel` m/s^2, `dockMin` / `dockMax` s a runner waits at its pier before looking at the schedules, `planRange` m (only trains this near its village count), `runnerReach` m the farthest meeting place it will sail to, `side` = how far (m) to the side of the train's door car it runs (Q335: beside the door car, the car nearest the middle, so a hop stays 7 m), `catchRange` = within this many metres of its place alongside it locks on (m), `transferTime` s alongside, `hopTime` s a person takes to hop between runner and train, `giveUp` s of chasing after which it turns back. `riderGiveUp` s (5 game days; the longest normal ride measured, to seed 1's far XS outpost, is about 1300 s) a person rides a train whose stop never comes (its own village's runner never meets that train) before it gets off with ANY runner that meets the train (and, Q621, keeps the village it wants and sets off again: nobody settles); runners near such a train go out to meet it even with nobody of their own waiting (Q331). RUNNER STEERING (Q316, src/sim/vesselSteer.ts): a runner leaves its pier by REVERSING `runnerBack` m out along the harbour axis at `runnerBackSpeed` m/s, then sails to the lane entry `runnerLane` m out from the pier and from there round every village (the keep-out disc of its colliders + `runnerKeepOut` m) to its goal; every tick it picks the arc (at 7 turn rates up to `runnerTurn`) that is clear of every solid (+ `runnerMargin` m) at the times `runnerLook` (s), and slows down when the clear run is short; within the village's keep-out + 20 m it never exceeds `runnerHarbourSpeed`; a runner that has been heading home for `runnerHomeTimeout` s with BOTH itself and its pier out of view is put at its pier (declared to the jump watch); in view it never teleports: past the timeout it drives on without arcs and the push-out slides it round what it touches. PEOPLE: `passengers` in the pool. SEEN: `viewRange` m from the player inside which a train never pops or jumps (a blocked head escalates while still MOVING: up to six times the turn rate, a shorter look-ahead, a smaller margin, the other train's discs ignored; it never stops or sinks in view (2026-11-15): a wedged head keeps driving at cruise along the longest-clear arc with the thinnest margin, a counted last resort (`lastResorts`); OUT of view a blocked head is re-spawned at a clear spot after `stuckTime`; a re-spawn never happens in view and never lands in view; `fade` s is the sink / rise time of the sink state, kept as a backstop that the last resort should make unreachable). SOLID: `collideRange` m from the player within which the cars' circles are in the collision hash (the trains never yield; the ship is pushed). VIEW: `lampRange` m for the night lights, `headlight` = glow size (m), `fxRange` = trains and runners within this many m of the player kick up sand spray and leave a furrow. */
  trains: {
    cruise: 14, slowNear: 150, slowFar: 250, slowAccel: 1.5, carGap: 2.4, trailStep: 2,
    turnRate: 0.28, lookAhead: 160, sampleStep: 5, clearance: 0.7, slopeMax: 0.55, decide: 10, whimMin: 150, whimMax: 900, whimTime: 240, demandWeight: 0.5, arrive: 40, stuckTime: 6,
    horizonHours: 6, planSeesOther: 8, planStep: 1, planEvery: 15, planSlice: 4, showPlan: false,
    runnerSpeed: 24, runnerTurn: 1.6, runnerAccel: 6, dockMin: 12, dockMax: 30, planRange: 700, runnerReach: 500, side: 9.5, catchRange: 3, transferTime: 7, hopTime: 1.6, giveUp: 45, riderGiveUp: 2400,
    runnerBack: 18, runnerBackSpeed: 4.5, runnerLane: 30, runnerKeepOut: 4, runnerHarbourSpeed: 8, runnerLook: [0.4, 0.8, 1.2, 1.6, 2.0] as readonly number[], runnerMargin: 0.5, runnerHomeTimeout: 90,
    passengers: 6, collideRange: 60, viewRange: 450, fade: 1.5,
    lampRange: 600, headlight: 10, fxRange: 250, poolAhead: 18, poolUp: 5, poolRadius: 28, poolIntensity: 1.6, poolFade: 0.6, // (Q641: the ridden train's headlamp pool: one real light poolAhead m ahead of its lamp, poolUp m over the ground there, poolRadius m, poolIntensity x the night level, eased in / out over poolFade s)
  },
  /** Locking onto a train (Q312, src/sim/trainDock.ts, trainMenu.ts; not in the tuning panel): the lock-on is OFFERED within `offerRange` m of a car's middle, and used (Interact held `TUNING.dock.holdSeconds`) only when the ship MATCHES the train: its speed within `matchSpeed` m/s of the train's, its heading within `matchAngle` rad of the car's, `minSide`..`offerRange` m to the side of the car's line, at most `aheadAllow` m ahead of the car's middle and `behindAllow` m behind it. 'busy': a runner is booked on that train and side, or the other train is within `otherTrainRange` m of the car. APPROACH: the ship is carried along in the car's frame on an eased cubic path to `max(sideGap, widest hull of the car and its neighbours + sideClear)` m from the car's line (the ship's half width 2.4 + 1.5 m clear of the widest hull), at `approachRate` m/s but `approachMin`..`approachMax` s; the path is checked every `sample` s ahead against the world's static solids and the other ships. While LOCKED the world is frozen (the train menu is up). UNDOCK: `undockSeconds` s along the car's frame out to `releaseGap` m (`releaseGapTurning` when the train will curve toward the ship in the next seconds) with `releaseOut` m/s outward and `releaseYaw` rad of bow turned away, then handed back at the train's speed. ABORTS (the train pulled away): the car's middle jumps more than `jumpAbort` m, the train sinks, the hull would touch something, or the other train comes within `otherTrainHit` m; then a `cooldown` s pause before the next offer. CATCH UP (Q639, Pavel 2026-11-23: a BUSY train is caught up with, the busy time skipped): a hold beside a busy train (a runner out to it or the other train near, not the debug freeze) shows a chase of `catchShow` s at normal speed (the ship carried in the car's frame to `catchOut`..`catchOutMax` m beyond the side gap, at least `catchBack` m behind the car's middle and at most `catchFarBack`), then the world is really RUN (the lapse, hidden under a fade of `catchFade` s) until the train is free, at most `catchMax` world s, then a CUT to the approach's last `catchIn` s. At the cap (`cine.max` s of the scene) the runner still on its way out turns home; a runner booked on the train and side sails in its lane `trains.side` m out, so the chase then ends outside it (lane + 2 hull radii + `catchLaneClear` m); the cut waits (the world still running) while any runner is within `catchRunnerClear` m of the lock place, at most until `cine.max` + 4 s; the world s given up on (`catchMax`) end the scene with 'still busy'. */
  /** Q597, riding a train: seconds for the gap behind a car to open / close (S2 inserts), the coupling's speed along the train's side from beside the last car (m/s relative to it) and its last leg, in line (s). */
  trainRide: { open: 2.5, coupleRate: 8, inSeconds: 1.8 },
  trainDock: {
    offerRange: 25, minSide: 5, aheadAllow: 20, behindAllow: 10, matchSpeed: 4, matchAngle: 0.6, otherTrainRange: 60, otherTrainHit: 3,
    sideGap: 5.4, sideClear: 3.9, approachRate: 2.5, approachMin: 3, approachMax: 8, undockSeconds: 2.5, releaseGap: 13, releaseGapTurning: 19, releaseOut: 1.5, releaseYaw: 0.12,
    jumpAbort: 12, sample: 0.25, cooldown: 3,
    leaveSteer: 0.4, leaveCurve: 0.15, // (Q644: leaving the ride at the end: the stick past leaveSteer picks the side; else the side away from a coming turn of more than leaveCurve rad over the uncoupling + 3 s)
    catchShow: 2, catchIn: 2.5, catchOut: 2, catchOutMax: 8, catchBack: 6, catchFarBack: 20, catchMax: 60, catchFade: 0.4, catchLaneClear: 1.5, catchRunnerClear: 30,
  },
  haptics: {
    /** Master rumble strength 0..1 (0 = off; later a menu setting). */
    master: 1,
    /** Sand hiss strength (the level at 16 m/s; speed only, the slope no longer adds to it: Q188, 2026-11-30, was 0.35 x 0.6..1.2 = 0.21..0.42), sliding rumble strength, brake scrape strength. */
    sand: 0.18,
    slide: 0.8,
    brake: 0.6,
    /** Sideways speed (m/s) above which the slide rumble starts. */
    slideStart: 1.5,
    /** Engine roar while a boost is held (debug mode: L1 + Triangle, or ` + L): strength (ludicrous 1 x), ramping up with speed. */
    boost: 0.9,
  },
  /** The minimap (Q212): a round disc with the player's ship at its centre. Ranges (m from the centre to the rim) for the near / mid / far settings, snapshot redraws per second at most, backdrop and ground opacity. */
  minimap: {
    ranges: { near: 150, mid: 300, far: 600 },
    refreshHz: 8,
    opacity: 0.85,
  },
  /** The compass strip (Q717, Pavel 2026-11-27): a strip along the top of the screen that follows the CAMERA (its middle = the middle of the screen). `halfSpan` rad each side of the middle (90 deg: the strip shows the half circle in front); the letters and marks fade over the outer `edgeFade` share of it; a tick every `minorStep` rad. `ranges` = how far (m) each kind of mark shows (it fades over the last `fade` share of its range and shrinks to `farScale` at the range's end; a kind with no range shows at any distance: what is "in sight" is decided by its source); `pinnedAlpha` = the waypoint's and the next race gate's alpha when they are outside the span and sit at the strip's edge; `minDist` = marks closer than this (m) are not drawn (they are under the ship). */
  compass: {
    halfSpan: Math.PI / 2, edgeFade: 0.15, minorStep: Math.PI / 12, fade: 0.4, farScale: 0.7, pinnedAlpha: 0.6, minDist: 15,
    ranges: { village: 900, marina: 500, outcrop: 500, lighthouse: 500, forestPost: 500, train: 600, trader: 400, stranded: 400, statue: 500, find: 250 } as Record<string, number>,
  },
  /** Touch controls (Q251). */
  touch: {
    /** Camera turn per CSS pixel of finger drag (rad). */
    look: 0.006,
    /** Tilt steering: the phone's wheel angle (deg) from its neutral pose that is ignored, and that gives full steer. */
    tiltDead: 3,
    tiltMax: 22,
    /** +1 or -1: flips the direction if tilting right steers left on your phone. */
    tiltSign: 1,
    /** Below this share of gravity lying in the screen plane (phone nearly flat) the tilt angle is meaningless and ignored. */
    tiltMinPlane: 0.3,
  },
  camera: {
    /** Right stick up tilts the camera pole up (pitch increases): inverted vertical look. Pavel's preference (2026-11-09). */
    invertY: true,
    /** Radians per second at full stick. */
    stickSpeed: 3,
    /** Mouse drag (left button, desktop): camera turn per screen pixel dragged (rad). */
    mouseLook: 0.004,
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
    /** Field of view (deg) at the ludicrous-speed top speed; widens from fovMax as the speed rises above gear 4's top speed (ludicrous speed). */
    fovBoost: 105,
    /** Time constant (s) of the low-pass on the speed-derived field of view, so a sudden speed change (a felled palm, a hit) never jerks it. */
    fovSmoothing: 0.3,
    /** Seconds the camera takes to settle back down after the ground has pushed it up (crossing dune crests): longer = smoother, but the camera hangs high for longer. */
    liftRelease: 0.6,
    /** Log-distance change per mouse-wheel notch (one notch = +-1). */
    wheelZoom: 0.12,
    /** Lowest and highest camera pitch above level (rad): never below the ship's height. */
    pitchMin: 0.1,
    pitchMax: 1.3,
    /** The camera stays at least this many metres above the ground under it (a dune between it and the ship cannot bury it). */
    groundClearance: 1.5,
    /** Camera occlusion (Q215): solid colliders of at least this radius (m: the big rocks, scattered ones included; not village walls, towers or palms) between the ship and the camera pull the camera in to just before them (occlusionMargin m clear), never closer than occlusionMinDistance m, unless the pole passes above the rock's top; the pull eases in over occlusionPull s and releases over occlusionRelease s (also the guard against pumping). Colliders flagged `occludes` (the mesa's 3 m face circles) count whatever their radius; tents, log stacks, the obelisk and small boulders never pull the camera in. */
    occlusionMinRadius: 5,
    occlusionMargin: 2,
    occlusionMinDistance: 24,
    occlusionPull: 0.05,
    occlusionRelease: 1,
    /** While pulled in by a rock the camera is at least this many metres above the ship's pivot (fading in with the pull; never applied to the normal camera), and while pulled in by a rock it keeps up to this much height (Q228: it used to dive level with the hull when pulled in to 8 m at the lowest pitch). */
    occlusionMinHeight: 6,
    minHeightAboveShip: 3,
  },
  /** Q630 (Pavel 2026-11-22: "hold Circle for a short time to enable cinematic mode, where train cameras allow us to take in the views from a first person POV"; src/sim/lookAround.ts, docs/look-around-plan.md): look around while riding a train. `hold` = seconds Circle / Backspace is held to go in / back; `bars` = the letterbox's share of the height (the scenes' is dock.bars); `nameSeconds` = how long the view's name stays up after a cut. `fov` = vertical field of view (deg) per view, `turn` = rad/s at full stick, `eyeSmooth` = time constant (s) of the low-pass on the BOAT view's eye height (the ground under a car bumps; the tug's eye is rigid with its hull, 2026-11-23), `yawMax` = how far the view turns each way (the BOAT view turns all the way round and wraps), `yawStart` = the view's first yaw offset from the eye's heading (Pavel: the boat view opens looking BACKWARDS), `pitchMin` / `pitchMax` = how far down / up (rad), `relax` = s (a view with a fixed aim springs back when the stick is idle: trackside, slice 2). `eye` = the BOAT view's eye per vessel: `bow` m ahead of the boat's middle along its heading (negative = aft: the view opens looking BACK, so the eye stands at the stern, clear of the cabin / aft castle; tuned by screenshot, screenshots/*train-look-*-boat.png), `up` m above the boat's pivot (about a metre above the stern deck since 2026-11-25, turned with the boat's pitch); `tugEye` = the TUG view's eye: `u` = share of the tug's length ahead of its middle, `up` m above its pivot along the tug's tilted up direction (the offset turns with its pitch, Pavel 2026-11-23) (on the foredeck, in front of the wheelhouse). */
  lookAround: {
    hold: 0.5,
    bars: 0.06,
    nameSeconds: 2.5,
    fov: { boat: 65, tug: 65, trackside: 50 }, // (trackside 42 -> 50, 2026-11-23: the slow pan lags the train, a wider shot keeps it in frame)
    turn: 1.8,
    eyeSmooth: 0.2,
    yawMax: { boat: Math.PI, tug: 2.0, trackside: 0.8 },
    yawStart: { boat: Math.PI, tug: 0, trackside: 0 },
    pitchMin: -0.5,
    pitchMax: 0.6,
    relax: 1.0,
    eye: { // (each 1 m higher, Pavel 2026-11-25: "the boat rises up and blocks half the screen at times": a car tilting on a dune lifted the stern and sail past the old eye)
      dinghy: { bow: -1.0, up: 2.6 },
      sailboat: { bow: -3.55, up: 3.0 },
      shipSmall: { bow: -5.0, up: 5.0 },
      ship: { bow: -6.0, up: 5.2 },
      shipLarge: { bow: -8.0, up: 6.0 },
    },
    tugEye: { u: 0.3, up: 3.8 },
    eyeFloor: 1.5, // (Q642: the boat view's eye is never less than this over the ground under itself: the ground under the boat's middle is not the ground under a stern eye on a dune)
    /** Q630 slice 2, the TRACKSIDE shots (a fixed camera beside the track ahead that pans to follow the train, then a cut to the next one): the shot's foot is `shotLead` m ahead of the head along the broadcast path; the camera stands `shotSide` m to one side (the first that is clear; the SAME side as the last shot, so the train keeps moving the same way across the picture) and `shotJitter` m along the track from the foot, `shotUp` m above the ground (and at least 1.5 m above the ground at the foot). A shot is over when the boat has passed the foot by `shotPast` m, after `shotMax` s, when the head has passed the foot and no part of the train is within `shotMiss` m of the camera, or when the line of sight has been blocked for 0.5 s. `aimSmooth` = time constant (s) of the pan; `losStep` = m between the line-of-sight's ground samples. With no clear spot yet a new try is made every 8 ticks, the lead 10 m farther each try, wrapping back to `shotLead` at (shotMax - 2) x the train's speed - tail - shotPast (a farther shot could not end 'past' in time) and at most `shotLeadMax` m (Q642: a farther foot is predicted too far ahead to trust); `shotCalm` s (Q642): a shot is cut only once the plan has not been stale for this long (a fresh plan can be off within seconds of a turn); `planJump` m (Q642): a plan step longer than this is a simulated respawn, the plan ends there; `planStale` m (Q642): the broadcast plan is dropped for the head's own arc while the train's middle is farther than this from where the plan put it now (and the aerial camera is shown meanwhile, Q652). */
    shotLead: 55, shotLeadMax: 100, shotCalm: 3, planStale: 10, planJump: 60, shotSide: [16, 24, 34] as number[], shotJitter: [0, 15, -15] as number[], shotUp: 2.2, shotPast: 15, shotMax: 20, shotMiss: 60, aimSmooth: 0.9, aimRate: 0.45, losStep: 3, // (aimSmooth s / aimRate rad/s: the trackside pan, steady and slow, Pavel 2026-11-23)
    /** Q652: the AERIAL camera, shown while trackside has no ground shot (at once on entering, and between shots; aerialEye in lookAround.ts): `airUp` m above the ground under the train's middle, `airOut` m to the side, `airBack` m back along the train, low-passed over `airSmooth` s, never less than `airFloor` m above the ground under itself; when a prop or the ground hides the train's middle, or a solid stands where the eye would be, it climbs to the first `airRaise` m extra that is clear. */
    airUp: 35, airOut: 30, airBack: 15, airSmooth: 1.2, airFloor: 8, airRaise: [0, 15, 30, 50] as number[],
  },
  render: {
    /** Sun shadows cover a square of this many metres around the camera (Pavel, 2026-11-10: shadows popped in and out at 70 m; fog is fully opaque at 420 m). */
    shadowRange: 300, // 400 m cured the pop-in at ~240 m but made the bias trade-off worse (detached shadows / dawn stripes); 300 is the compromise Pavel judged much improved (2026-11-12)
    /** Shadow map size in pixels; raised with the range so shadow edges stay about as sharp (300 / 4096 = 7.3 cm per pixel since the Q244 follow-up; 400 m gave 9.8 cm, 240 m was 5.9 cm, 70 / 2048 was 3.4 cm). */
    shadowMapSize: 4096,
    /** The engine's shadowBias: a share of the shadow map's depth (2 x shadowRange = 600 m now; a live change of shadowRange changes what a given bias means in metres), so the engine default .003 held every shadow 1.4 m back from its caster along the light (palm shadows detached from their trunks: Pavel 2026-11-11). .00036 = 21.6 cm of 600 m (raise it if stripes show, lower it if shadows detach). Raise it if the ground speckles (shadow acne). T panel. */
    shadowBias: 0.00036,
    /** Extra bias with the light near the horizon (dawn, dusk, moonrise): the bias is x (1 + this) at the lowest light and x1 at noon (`shadowBiasFor` in daylight.ts). */
    shadowBiasLowSun: 3,
    /** The engine's shadowSoftness (how much the shadow edges are blurred; engine default 1). Pavel saw edges flip between two positions as the sun moved (one shadow texel, 7.3 cm at 300 m): more softness hides the flip (Q247). T panel. */
    shadowSoftness: 2,
    /** Q363 (saw-teeth along the dune ridges at night): the sun's / moon's shadow fades out where a face turns away from the light, over N.L 0..this (vite.config.ts terminatorFade patches the engine shader; read once when the shader is built, so a change needs a reload; ?terminator=<k> overrides it, 0 = the engine's own look). */
    terminatorFade: 0.25,
    /** Ambient occlusion (Q232, src/render/postFx.ts): how dark creases get (0..1), how far from a crease the dark spreads (m; the engine example uses .35 for 1 m boxes, our ship is 10 m long and a cliff cube 6 m), and the distance (m) it fades out by. */
    aoStrength: 0.8,
    aoReach: 1.5,
    aoFar: 400,
    /** AO range check (Pavel 2026-11-13: a dark halo round the ship and the trees): a depth sample counts only while it is less than aoRange x (aoReach / .35) metres nearer than the pixel (fading from 30 % of that). 1 = the original (4.3 m at reach 1.5: the ground behind a tree or the ship got a dark ring); 0.45 = about 1.9 m. T panel. */
    aoRange: 0.45,
  },
  /** Ship effects (Q231 dust and debris, Q233 wake, src/render/shipFx.ts): all scale with the ship's speed and stop when it stops. Particle counts are capped (a few hundred at most). */
  fx: {
    /** Master switch (also the panel's way to compare with and without). */
    enabled: true,
    /** Dust kicked up where the hull meets the sand: spawned along the hull's contact line at up to `dustRate` particles/s (reached at `dustFull` m/s, none under `dustMin`), living `dustLife` s, growing from `dustSize` to `dustSizeEnd` m; `dustLift` m/s upward kick, `dustSide` m/s outward, `dustCarry` the share of the ship's own velocity they keep (0 = left standing in the air, 1 = flying along), `dustWind` the share of the wind they drift with, `dustAlpha` opacity at the start, `dustMax` the live cap. */
    dustRate: 300,
    dustMin: 1.5,
    dustFull: 26,
    dustLife: 1.3,
    dustSize: 1.0,
    dustSizeEnd: 3.4,
    dustLift: 2.2,
    dustSide: 1.8,
    dustCarry: 0.12,
    dustWind: 0.5,
    dustAlpha: 0.55,
    dustMax: 300,
    /** Debris (pebbles and clods) flung up now and then: up to `debrisRate` per second at `dustFull` m/s (none under `debrisMin`), living `debrisLife` s, `debrisSize` m, thrown up at `debrisKick` m/s, with `debrisMax` alive at most. */
    debrisRate: 16,
    debrisMin: 5,
    debrisLife: 1.6,
    debrisSize: 0.16,
    debrisKick: 5,
    debrisMax: 60,
    /** The wake (one Trail3D ribbon laid on the sand from the stern's centre): `wakeWidth` m, `wakeLife` s to fade out, `wakeAlpha` opacity at full speed (fading in between `wakeMin` and `wakeFull` m/s, none when slower), `wakeSpread` m from the centreline, `wakeBack` m behind the middle of the hull. */
    wakeWidth: 2.8,
    wakeLife: 2.4,
    wakeAlpha: 0.3,
    wakeMin: 2,
    wakeFull: 16,
    wakeSpread: 1.7,
    wakeBack: 3.6,
    /** Long-lasting sand trails (Q285): moving vessels press a furrow into the sand (`trailEnabled`), `trailWidth` the share of the hull's half width it covers, `trailDark` how much darker the sand gets at full strength (0..1), `shipTrailLife` play seconds a full-speed ship furrow takes to fade in calm, clear air (240 = half a game day since Q438, 2026-11-18; was 900, and 1440 until 2026-11-15; a slow one is shallower and goes sooner); Q438 weather wear: furrows fade (1 + `trailErosionDust` x dust + `trailErosionStorm` x storm strength) times as fast (src/sim/sandTrails.ts trailErosion). ANIMALS leave furrows too (sand fish, herds, cats): `animalTrailWidth` m across (about one pixel each side at least), `animalTrailStrength` the share of a ship's strength they are stamped at (0.3: with the same linear fade a furrow lasts 0.3 x the ship life), `animalTrailRange` m from the player inside which animals paint, `trailChunks` the most 96 m terrain chunks holding furrows (the oldest are forgotten), `trailRefresh` seconds between re-uploads of a fading chunk. */
    trailEnabled: true,
    shipTrailLife: 240,
    trailErosionDust: 2,
    trailErosionStorm: 8,
    animalTrailWidth: 0.45,
    animalTrailStrength: 0.3,
    animalTrailRange: 250,
    trailDark: 0.22,
    trailWidth: 1.2,
    trailChunks: 64,
    trailRefresh: 8,
    /** Play seconds between saves of the sand trails while a furrow is new (leaving a world and hiding the page save at once). */
    trailSaveInterval: 30,
  },
  battle: {
    /** Q376 / Q497, the fight (src/sim/fightRules.ts; placeholder numbers): the player's morale; the rest of the player's ship (hull, guns per side, crew, sails from its model, reload, cooldown rate) is its tier's row in `tiers` above. The pirates' own numbers are `fight` in src/sim/hulls.ts. */
    playerMorale: 10,
    /** Q497, lost sails slow a ship: its top speed is x (1 - `sailSlow` x sails lost / sails), for pirates and the player alike (src/sim/battle.ts speedMul). */
    sailSlow: 0.4,
    /** Base chance (%) to hit each part; the hull's damage (a crit does `critDamage`; `critChance` is the share of hull hits that crit), a sail's hit points and what one hit takes off it, a lost sail's added chance (% each) to be hit, Brace's cut (%), the clamp. */
    hit: { hull: 80, sails: 65, gun: 45, crew: 50 },
    hullDamage: 3, critDamage: 5, critChance: 0.15,
    sailHp: 2, sailDamage: 1, sailsLostHit: 10, braceCut: 15, hitMin: 5, hitMax: 95,
    patchHull: 2,
    /** Morale: each crew lost takes `crewLostMorale`, each hull hit `hullHitMorale`. */
    crewLostMorale: 2, hullHitMorale: 1,
    /** Hail: the surrender chance (%) = `hailMorale` x the share of morale lost + `hailHull` x the share of hull lost + `hailCrew` x the share of crew lost (clamped to `hitMin`..`hitMax`), 100 when the ship would yield on its own turn (Q397). */
    hailMorale: 60, hailHull: 40, /** Q397: + this x the share of crew lost; and a ship that would yield on its own turn (src/sim/battle.ts wouldYield) yields to any Hail. */ hailCrew: 30,
    /** The pirates' plan: they yield at morale <= `yieldMorale`, or at hull <= `yieldHull` of full and morale <= half, or with no crew left (Q397); they brace when hull <= `braceHull` of full; they aim by the cycle in src/sim/battle.ts enemyPlan. */
    yieldMorale: 2, yieldHull: 0.25, braceHull: 0.5,
    /** The targeting panel's camera (src/main.ts updateAimCamera): turned `yawOff` rad from straight across toward the player's bow (so it looks over the player's stern quarter), pitch, pole length (m) for ships 28 m apart (it pulls back with the gap), the height (m) of the point it looks at, and the field of view (deg: narrower than the sailing camera's, so the pirate fills more of the picture). */
    /** `orbitPitch` = the [lowest, highest] pitch (rad) the right stick may turn the panel's camera to (Pavel 2026-11-20: the right stick moves the camera round in the panel). */
    cam: { yawOff: 0.7, pitch: 0.42, distance: 44, height: 2, fov: 44, orbitPitch: [0.12, 1.2] as [number, number] },
    /** Q585 / Q586 (Pavel 2026-11-21 / 22; PLACEHOLDER numbers): an action is SHOWN before the panel comes back (src/sim/fightShow.ts), with the WORLD FROZEN the whole time (Q586). `pre` = the still pause (s) before the action; the cannons' act plays our volley in SLOW MOTION on the show's own clock at `slow` fight-seconds per real second (faster when the flight would take more than `actMax` real s), then stays `tail` s on the impact; `act` = seconds the shot of Brace / Patch / Hail / Yield plays; `result` = seconds the result text stays (the second pause: it ends by itself; a press continues it after `debounce` s, so the hold that started the action cannot skip it; a press after `debounce` in the pause or the act skips to the result, Q586). `rate` = how fast the view's own effects (smoke, sparks, flames, the pirate's sails breathing) age in each phase (0 = a still frame). The cannons' camera (Q598: it must never look ALONG both ships when they sail side by side): it starts `yawOff` rad off straight across (on the side kept from the panel), then turns (staying at least `lineMin` rad off the line between the ships) until it looks at least `keel` rad off both ships' keels; the point it looks at moves from `track[0]` to `track[1]` of the way across the gap with the ball; the pole (`dist` = [min, max] m; max = TUNING.camera.distanceMax) is long enough that both ships (`margin` m round each) stay inside the picture: half width per metre of depth = tan(battle.cam.fov / 2) x the canvas aspect x `frame` (a safety share); when even `dist[1]` is not enough the track is narrowed toward the middle of the gap (src/sim/fightShow.ts cannonFrame); `pitch`. Q598: `rate.act` 1 = Brace / Patch / Hail / Yield's effects play at normal speed (the cannons' act uses the volley's slow motion); the other actions' shot of our own ship: `ownDist` / `ownPitch` / `ownYaw` and a slow `drift` of the yaw (rad over the shot). */
    show: { pre: 0.6, slow: 0.35, actMax: 4.5, tail: 0.5, act: 1.6, result: 2.2, debounce: 0.3, yawOff: 0.35, keel: 0.7, lineMin: 0.6, track: [0.3, 0.7] as [number, number], frame: 0.9, margin: 7, pitch: 0.3, dist: [20, 140] as [number, number], ownDist: 22, ownPitch: 0.32, ownYaw: 0.5, drift: 0.15, rate: { pre: 0, act: 1, result: 0.35 } },
    /** Q586 (PLACEHOLDER numbers): the damage LOOK (src/sim/damageLook.ts): up to `scorchMax` scorch marks per side as the hull empties, `burnt` big extra ones per side on a burning / wrecked hull, up to `rips` rips in a torn sail, a lost sail lowered to `furl` of its height, down onto its foot (toward the deck); the marks' sizes (m) [min, max]. */
    look: { scorchMax: 6, burnt: 3, rips: 3, furl: 0.18, scorchSize: [0.9, 1.5] as [number, number], ripSize: [0.5, 0.9] as [number, number] },
    /** Q497, the real-time fight (src/sim/fight.ts; placeholder numbers). The cannons are ONE action with one cooldown, fired from either side (Pavel 2026-11-20: no sides; the guns on the models are ornaments). Where they CAN fire is ONE zone (src/sim/fightGeometry.ts cannonZone): `max` = the range limit (m; farther: refused "Too far"), `offBow` / `offStern` = the least angle (rad, 0.52 = 30 deg) the target must lie off the shooter's bow and off its stern (closer to dead ahead or astern: refused "Too far ahead / astern to aim"). Inside the zone the chance falls with range (full up to `near`, x `farMul` at `max`) and with the angle (`endOn` below). `min`, `reload` = default seconds (a ship's own is its tier's / hull's `reload`), `speed` = ball speed (m/s), `arcH` = flight arc height (m), `stagger` = seconds between the guns of one volley. */
    cannon: { min: 0, near: 25, max: 90, farMul: 0.35, reload: 8, speed: 60, arcH: 6, stagger: 0.15, offBow: 0.52, offStern: 0.52 },
    /** The end-on penalty inside the zone: every hit chance is x (1 - `endOn` x (1 - |sin of the target's bearing from the shooter's bow|)): best broadside, worst at the zone's limits (at 30 deg off the bow or stern |sin| is 0.5, so 0.7 of the chance with 0.6). */
    endOn: 0.6,
    /** Chain shot (Q497, Pavel: infinite ammo, the same battery and timer as round shot): its chance added to each part's base (%), the damage it does to the hull and a sail (a whole sail = `sailHp`), and the reload multiplier. */
    chain: { chance: { hull: -30, sails: 20, gun: -10, crew: -10 }, hullDamage: 1, sailDamage: 2, reloadMul: 1.1 },
    /** Position (Q497): the chance added to each part's base (%) by the target's ASPECT to the shooter: 'stern' (a rake from astern), 'bow', 'beam' (a broadside); `rake` = half-width (rad) of the stern and bow zones about dead astern / dead ahead. */
    aspect: { rake: 0.61, stern: { hull: 10, sails: 0, gun: -15, crew: 25 }, bow: { hull: 0, sails: 15, gun: -15, crew: 10 }, beam: { hull: 5, sails: 0, gun: 10, crew: 0 } },
    /** Equipment cooldowns (s, before the tier's `coolRate` and the Engineer skill): Brace, Patch, Hail; `braceFor` = how long a Brace lasts (s); `crewReload` = the reload is x (1 + crewReload x crew lost share). */
    cool: { brace: 20, patch: 25, hail: 15 }, braceFor: 6, crewReload: 1,
    /** Square works within `aimRange` m of a pirate in sight; a fight is escaped past `escape` m from every foe; the fight is saved every `saveEvery` s. */
    aimRange: 120, escape: 160, saveEvery: 2,
    /** The pirates' fight steering (src/sim/fightSteer.ts): the range (m) it tries to hold, closer than `near` it backs away, farther than `far` it closes in. */
    ai: { range: 30, near: 15, far: 48 },
    /** A ship whose hull reaches 0 catches FIRE and is lost `burn` s later unless Patch puts it out (the countdown only runs in live time: the aiming pause freezes it). */
    burn: 15,
    /** Dust (Q497, Pavel: in stage 1): at full dust every hit chance is x (1 - `dustAim`). */
    dustAim: 0.5,
    /** Q558 S2 (Pavel 2026-11-27: pirates are used to storms): a pirate's shots feel the dust x pirateDust (the player's shots feel it in full). */
    pirateDust: 0.5,
    /** Skills (Q406 hooks; all 1 until then): a point above 1 adds `pilot` to the top speed, takes `fighter` off the reload, takes `engineer` off every cooldown (x (1 -/+ rate x (skill - 1)), never under `floor`). */
    skill: { pilot: 0.08, fighter: 0.08, engineer: 0.08, floor: 0.25 },
    /** The odds simulation (src/sim/fightOdds.ts): seconds per step and the cap (s) after which a run counts as a draw. */
    odds: { step: 0.25, cap: 600 },
  },
  /** Q439 moving dust storms (src/sim/storms.ts; simulated agents, saved per seed). Births: one every TUNING.day.length / perDay s x (1 +- gapSpread), never two at once, the first after firstDelay s; warned warnHours game hours (warnHours x day.length / 24 s) before one reaches you. A storm moves at speedMin..speedMax m/s, is radiusMin..radiusMax m (x elong along its heading, edge wobble edgeNoise), with a full-strength core of `core` m; it lives lifeMin..lifeMax s, growing over the first `grow` share of its life and dying over the last `die`; its heading eases toward the wind at `turn` rad/s. Born upwind with its edge at least spawnClear m away and leadMin..leadMax s more than the warning time, offset sideways up to aim x radius (under 1 x radius hits a still player); removed past farKill m. In sight (on the maps) while its edge is within sight x (1 - sightDust x global dust) m; outline = points of the map outline. Debug (L1 + D-pad down / ` + G): a hold of debugHold s = one on top of you, a press = one arriving debugLead s after the warning. The wall seen from outside: at most wallPuffs puffs per wall (whole columns of wallRows; fewer than one column = no wall), each two crossed upright quads of wallSize m fixed in the world (Q736), at wallAlpha, drawn within wallRange m. moteWind: the motes blow (1 + moteWind x strength) times as fast inside. Q558 S1: a storm is born max(spawnClear, speed x (warning + lead)) + radius x elong from you, so at the slower 5-9 m/s the 500 m spawnClear usually dominates (56-100 s to its edge, longer than the lead alone); the warning is worked out from its path and still comes warnHours (40 s) before it reaches you. speedMin..speedMax is 5-9 m/s and the life 300-480 s (slower and longer: a still ship is inside within 1-2 minutes of the warning's lead and stays in it); wallRows = rows of puffs (wallPuffs per storm, wallSize m at wallAlpha). Q760 (Pavel, 2026-11-28: "some details like trees are showing up through the storm. can we just not render those objects that are inside the storm?"; src/sim/storms.ts StormHide): while the wall is seen from outside, what lies INSIDE a moving storm is not drawn (props, villages, crops): hidden from `hideMargin` m inside its edge (so nothing pops at the edge), only once the storm has grown to `hideAt` (growth x tier peak; 0.08 = a wall of alpha about 0.07, barely there: Pavel said always hide, a visible wall must not hide nothing) and neither the camera nor the ship is inside it; the Q518 region storm hides what lies deeper than the wall (wallSize / 3 + hideMargin m past the line) while camera and ship are outside it. At any distance. The masks are refreshed every `hideEvery` frames (at once when the set of storms hiding changes). */
  /** Q558 S4 (untuned defaults, Pavel to try): villagers shelter (src/sim/agents.ts goal 'shelter') when a moving storm is at their village or reaches it within `shelterHorizon` s, and come out `shelterStay` + 0..`shelterStaySpread` s after it has passed (the perpetual region storm never sends anybody in). The GALE on the player's ship (src/sim/shipPhysics.ts, x the strength 0..1): a drift `galeDrift` m/s downwind (the storms' travel direction) that does not depend on the engine, held back by up to `galeBrake` (share) at full brake; the top speed cut by `galeTopLoss` (share), the turn rate by `galeTurnLoss`; a gentle yaw wobble of `galeWobble` rad/s at `galeWobbleRate` rad/s of storm time. Upwind headway of the slowest sand ship (T4, 10 m/s x 0.65 = 6.5) beats the drift (4): a storm never traps the ship. */
  storms: { enabled: true, regionLight: 0.15, perDay: 1, gapSpread: 0.4, firstDelay: 240, warnHours: 2, speedMin: 5, speedMax: 9, radiusMin: 150, radiusMax: 300, core: 60, elong: 1.3, edgeNoise: 0.12, lifeMin: 300, lifeMax: 480, grow: 0.15, die: 0.25, turn: 0.003, spawnClear: 500, leadMin: 10, leadMax: 60, aim: 1.6, farKill: 3000, sight: 600, sightDust: 0.5, outline: 24, debugHold: 1, debugLead: 15, wallPuffs: 96, wallRows: 6, wallSize: 130, wallAlpha: 0.85, wallRange: 500, hideMargin: 10, hideAt: 0.08, hideEvery: 6, moteWind: 1.5, shelterHorizon: 40, shelterStay: 2, shelterStaySpread: 6, galeDrift: 4, galeTopLoss: 0.35, galeBrake: 0.7, galeTurnLoss: 0.3, galeWobble: 0.15, galeWobbleRate: 1.7,
    /** Q558 S5 / Q452 (Pavel, 2026-11-27: four tiers, "Squall 45 %, Dust storm 35 %, Haboob 15 %, Fury 5 %"; the other numbers are Claude's untuned defaults; the S1 storm is the Dust storm, every multiplier 1): `share` = the chance a born storm is this tier (percent); radius / speed / life = multipliers on the radiusMin..Max, speedMin..Max and lifeMin..Max ranges; `peak` = the strength at its full growth (0..1: the fog, light, roar, gale and shelter all read strength, so a Squall at 0.6 is a milder storm); `core` = multiplier on `core` (the full-strength middle); `lightning` = the tier throws lightning (src/sim/lightning.ts). A Fury is never among the first `furyAfter` storms born in a world and at most one in `furyGapDays` game days; when one is not allowed its share goes to the other tiers. */
    tiers: {
      squall: { share: 45, radius: 0.6, speed: 1.25, life: 0.6, peak: 0.6, core: 0.7, lightning: false },
      dust: { share: 35, radius: 1, speed: 1, life: 1, peak: 1, core: 1, lightning: false },
      haboob: { share: 15, radius: 1.5, speed: 0.9, life: 1.4, peak: 1, core: 1.5, lightning: false },
      fury: { share: 5, radius: 2, speed: 0.85, life: 1.7, peak: 1, core: 2.5, lightning: true },
    } as Record<'squall' | 'dust' | 'haboob' | 'fury', { share: number; radius: number; speed: number; life: number; peak: number; core: number; lightning: boolean }>,
    furyAfter: 3, furyGapDays: 3 },
  /** Q558 S5 / Q452 the FURY (Pavel, 2026-11-27; numbers are Claude's untuned defaults; src/sim/furyCarry.ts, src/sim/lightning.ts). Core = strength at or over `core` (a Fury grown to full). PICK-UP: a ship in a Fury's core is, at most once per Fury, lifted with a chance of `pickRate` a second (so most crossings lift it), carried `carryMin`..`carryMax` m downwind (the storm's heading) over `carryTime` s up to `liftMax` m in the air, with a visual wobble (`yaw`, `tilt` rad), and dropped on open sand: a spot with `dropClear` m clear of rocks, palms, villages, rifts and the world's rim, found along the path and, when that is blocked, round it (`dropFan` rad each way). The hull loses `hullHit` points but never goes below 1; cargo, coins, travellers and crew are untouched. LIGHTNING (Fury only): a strike every `gapMin`..`gapMax` s at a random spot in the core, never aimed at the player; a glowing ring of `ringRadius` m shows `ringTime` s before the bolt; a ship within `ringRadius` m of the bolt loses `strikeHit` hull (never below 1); the flash lasts `flash` s; strikes within `heard` m are heard (thunder follows the crackle), those within `seen` m are drawn. NPC ships never take damage (traffic only gets `npcRoll` rad of extra roll in a Fury). */
  fury: { core: 0.9, pickRate: 0.12, carryMin: 150, carryMax: 300, carryTime: 6, liftMax: 22, yaw: 0.8, tilt: 0.3, dropClear: 16, dropFan: 1.57, hullHit: 2, gapMin: 4, gapMax: 8, ringRadius: 14, ringTime: 2, strikeHit: 1, flash: 0.35, heard: 900, seen: 1200, npcRoll: 0.12 },
  /** Q558 S1 (Pavel, 2026-11-27: "VERY strong inside: at the core you see about 40-60 m, the sun is gone, the light is brown and about half as bright, blowing sand streaks, a roaring wind"; src/sim/stormLook.ts, src/render/stormWall.ts; the blowing sand streaks were removed 2026-11-27, Pavel: "not working"). The storm's own layer on top of the weather's dust (the everyday dust is not thinned): at strength 1 the fog starts fogStartPad and ends fogEndPad m past the camera pole (so about 50 m from the ship), the fog is `fog` (a dark ochre, at the day's brightness), the light is cut by `lightDim` and browned by `lightTint`, the ambient light cut by `ambientDim`, the sun, moon and stars are gone by strength 1 / sunGone. The wall seen from outside: shell = the radius (m) of the sphere round the camera that puffs farther away are put on, with their angular size kept (inside the camera's 1000 m far plane; the wall is drawn with no fog, depth tested since Q734); wallDark / wallLight = the base and the top of the wall (RGB at full daylight); roll = the puffs' slow rolling (rad of edge angle) and rollRate its speed (rad/s of storm age). Roar (src/audio/mix.ts): roar x strength, its low-pass from roarFreqLow to roarFreqHigh Hz with strength. Storm MUSIC (Q558 S3, src/audio/stormMusic.ts, on the music bus: Music off = silent): bowl = the struck singing bowl's peak gain at full strength, a strike every bowlGapMax (strength 0) .. bowlGapMin (strength 1) s on average, at most bowlMax ringing at once, each rings bowlLife s (-60 dB at its end; it counts toward bowlMax until -40 dB); drone = the low drone's gain at droneFreq Hz; duck = what the normal music (playlist + live synth) drops to at strength 1 (1 at 0, linear); musicFade = the drone's fade (s) in and out (and the drums' easing). Drums (Q589, src/audio/stormDrums.ts, music bus): they come in drumLead s before a moving storm reaches the ship, louder (peak drum), busier and faster (drumBpm far .. near) as it nears, and hand over to the bowls as the storm's strength at the ship rises to drumHandover. Lanterns (Q558 S4): the village, ship and fleet lanterns light by the strength at the ship, from lanternAt (nothing) to lanternFull (fully lit), whichever is more of that and the night's. */
  stormLook: { fogStartPad: 8, fogEndPad: 60, minBand: 25, fog: [0.5, 0.34, 0.19] as readonly [number, number, number], lightDim: 0.5, lightTint: [1, 0.78, 0.55] as readonly [number, number, number], ambientDim: 0.4, sunGone: 0.7, shell: 700, wallDark: [0.36, 0.24, 0.14] as readonly [number, number, number], wallLight: [0.74, 0.55, 0.34] as readonly [number, number, number], roll: 0.05, rollRate: 0.12, roar: 0.55, roarFreqLow: 350, roarFreqHigh: 1400, bowl: 0.22, bowlGapMin: 3, bowlGapMax: 9, bowlMax: 3, bowlLife: 16, drone: 0.1, droneFreq: 55, drum: 0.3, drumBpm: [66, 84] as readonly [number, number], drumLead: 60, drumHandover: 0.4, duck: 0.25, musicFade: 1.5, lanternAt: 0.2, lanternFull: 0.6 },
  /** Q440 finds (src/sim/finds.ts): `count` half-buried things scattered per seed on open, flat sand (chestShare chests, crateShare crates, the rest ship wrecks), spacing m apart, villageClear m from villages (homeClear from home), laneClear m off the trade lanes, on ground flat within flatSpread m over flatRadius m (tries attempts). Offered within reach m (a wreck wreckReach) at offerSpeed m/s or less; rewards in coins / timber; model scales, how deep they sink (chestSink share of the chest's height, wreckSink m) and the wreck's roll; drawn within viewRange m; SEEN (then on the maps until taken) within sight m x (1 - sightDust x dust) with a clear line over the ground. A storm uncovers perStorm finds along its path when it dies, at most stormMax waiting at once (a cap, never an expiry). The dig / search scenes last digLength / searchLength s. */
  finds: { enabled: true, count: 18, chestShare: 0.45, crateShare: 0.35, spacing: 150, villageClear: 160, homeClear: 200, laneClear: 40, flatRadius: 6, flatSpread: 1.5, tries: 4000, reach: 20, wreckReach: 26, offerSpeed: 2.5, chestCoinsMin: 20, chestCoinsMax: 45, crateCoinsMin: 5, crateCoinsMax: 12, crateTimber: 1, wreckCoinsMin: 10, wreckCoinsMax: 25, wreckTimber: 2, chestScale: 1.2, crateScale: 1.2, wreckScale: 1, chestSink: 0.55, wreckSink: 3, wreckRoll: 0.35, viewRange: 350, sight: 120, sightDust: 0.5, perStorm: 2, stormMax: 30, digLength: 7.5, searchLength: 7.5 },
  /** Q544 / Q547 the Almanac (src/sim/almanac.ts, words in src/content/almanac.ts): an entry for a kind of ship or animal unlocks when one is in sight within `sightRange` m with a clear line; checked every `pollTicks` ticks. Not in the T panel. */
  almanac: { sightRange: 220, pollTicks: 15 },
  /** Q441 away from the keyboard (src/sim/afk.ts): in free sailing, after `pirateIdle` s without any input pirates stop hunting the player; after `pauseAfter` s the game pauses itself (an automatic pause, like a hidden tab). Both only while the ship is slower than `stillSpeed` m/s (a touch player cruising on the sticky lever is not away). */
  /** L1 (`): released within l1Tap s with no other button pressed = a TAP (toggles the controller overlay); held = debug mode in local runs (Pavel, 2026-11-18). */
  input: { l1Tap: 0.35 },
  afk: { pirateIdle: 30, pauseAfter: 180, stillSpeed: 1.5 },
  /** Q400, sleeping at a dock (src/sim/sleep.ts): the time of day (s into the day; sunrise is about 26) the player wakes at. Offered from TUNING.day.duskStart until then. The fade is TUNING.pirates.fade's. The night is lived
   *  through under the black (src/main.ts sleepNow): world ticks of `step` s (coarser than a frame: a night is up to ~233 s), for up to `budgetMs` of each frame. */
  sleep: { wakeAt: 60, step: 1 / 15, budgetMs: 40 },
  pirates: {
    /** Q376 slice 2, the pirates (src/sim/pirates.ts; placeholder numbers): how many bands (one pirate ship each) a world has (at most one per trade route), how far (m) from a leg's ends they keep (the harbours), the pursuit guide distance (m). */
    bands: 3,
    /** Q518: seconds of live time after a line ship is beaten (sunk or struck) before a fresh one takes its beat (never in view). Claude's placeholder, not Pavel's number (he only said the line is meant to stay unpassable). */
    lineRespawn: 120,
    /** Q525 (Pavel 2026-11-20: "if the player's ship is damaged, there needs to be a way to heal from the conquered pirate"; "stripped hulk sounds good"; the numbers are Claude's placeholders): taking a surrendered pirate's cargo also takes its stores, patching the player's hull by `stripRepair` points (never above full), and leaves it a stripped hulk; a fresh ship of that band returns after `hulkRespawn` s of live time, only out of the player's view (src/sim/pirates.ts respawnHulk). Salvaging a wreck patches `salvageRepair` points. */
    stripRepair: 4, salvageRepair: 2, hulkRespawn: 900,
    /** Q497: a patrolling pirate's pace (m/s), kept at the old 3.5-4 (it was 0.7 x the 5 / 5.5 m/s hull speed; the hulls' speeds are now 11-13 for the chase, so the patrol no longer follows them). */
    patrolSpeed: 3.7,
    endMargin: 170,
    /** Pirates farther than this from the player step along their leg only (no props near them to steer round: the collision hash only holds what is near the player). */
    full: 600,
    look: 30,
    /** Hunted by SIGHT, not radar (Pavel 2026-11-17): a pirate shows on the maps and notices the player only inside `sight` m, which dust cuts by `sightDust` (share at full dust), with a clear line over the ground (eye = about where the third-person camera sits above the ship, so what the player can see in the picture the minimap shows too; mast = a ship's top; both heights above the ground, m). A seen pirate's mark fades over `seenFade` s after it is lost; the check runs every `sightEvery` ticks. */
    sight: 260, sightDust: 0.55, eye: 8, mast: 7, seenFade: 8, sightEvery: 10,
    /** A pirate that sees the ship inside `detect` m stalks it; it gives up beyond `lose` m or after `stalkMax` s; a stalker within `fightTrigger` m (below) starts a fight. */
    detect: 190, lose: 300, stalkMax: 110,
    /** Q497: a stalker in sight within `fightTrigger` m starts a real-time fight (src/sim/fightSteer.ts); an escaped pirate does not hunt again for `escapedHold` s. */
    fightTrigger: 70, escapedHold: 60,
    /** After a Standoff the band just fought does not start another for `holdOff` s; a band that fled runs until it vanishes (Q398, `vanish` below; `fled` is only its timer's start, kept in the save). */
    fled: 45, holdOff: 25,
    /** Q398: a band that fled (robbed, let go, a draw) can never be engaged while fleeing; once nobody has seen it for `vanish` s and the player is over `vanishDist` m away it is moved to the far end of its leg, and it does not hunt for `regroup` s. */
    vanish: 3, vanishDist: 120, regroup: 300,
    /** Movement: acceleration and braking (m/s^2), the arc look times (s) and the margin kept round solids (m). */
    accel: 1.2, brake: 2.5, looks: [1, 2, 3.2, 4.5] as readonly number[], margin: 1.2,
    /** The wreck of a sunk pirate: how much timber salvaging it gives, and the cargo a surrendered pirate hands over. */
    salvage: 1, cargo: 1,
    /** The fade to black when the player loses and wakes in a village, in seconds (out, hold, in). */
    fade: { out: 1.2, hold: 0.8, in: 1.4 },
    /** Q395, the people on the ship when it is lost (src/sim/scatter.ts): each of them (every traveller aboard; Q608: no fixed crew any more) is, on their own dice, `pickedUp` likely to have been picked up and to be waiting at a village (a traveller then `homeShare` of the time at their own village, so they count as home; else at a found village with a dock); everyone else is stranded on open ground `minDist`..`maxDist` m from where the fight was (`tries` tries each, `spacing` m from each other, `villageClear` m from any village). */
    scatter: { pickedUp: 0.35, homeShare: 0.4, minDist: 120, maxDist: 500, tries: 80, spacing: 20, villageClear: 70 },
    /** Q395, the outcome scene (src/sim/outcomeScene.ts): seconds each line stays up (a win or draw: `win` s on the world; a loss: each line `beat` s over the black, then the wake lines `wake` s each), and the seconds a line takes to fade in and out, and `debounce`: skips in the first seconds of a scene are ignored (the press that closed the outcome screen is still down). */
    scene: { win: 3.6, beat: 2.6, wake: 3.4, fadeText: 0.45, debounce: 0.35 },
  },
  /** Q771 (Pavel 2026-11-29: three named pirate ships, Romulus, Little Horn and Ursula, all large, with haunts inside the south-west storm region; they exist only once the storm has lifted; sinking only; any Mayor pays a bounty). `beat` = the length (m) of each ship's patrol (a straight beat through its haunt; a line ship's is 100); `guard` = how far (m) round the pirate base's site (src/sim/pirateBase.ts) the named ships hunt any vessel (Pavel 2026-11-29: they "attack any ship that comes close to the pirate base"; covers all three haunts); `bounty` = the coins a Mayor pays for each one sunk (Claude's placeholder: large, Pavel to set); haunts (src/sim/namedPirates.ts namedHaunts): each lies at least `depth` m inside the region's line, with the open-water test passed at `openSlack` m (-4 = the margins 4 m smaller, as the pirate line's own beats are checked; the pirates steer with 6 m off) along the whole beat (checked every `step` m, also the candidate grid), `apart` m from the other haunts' centres, a ship is put on its haunt only while the player is farther than `appearClear` x sight from it (never in view). */
  named: { beat: 100, bounty: 160, guard: 320, depth: 60, openSlack: -4, step: 8, apart: 150, appearClear: 1.5 },
  /** Q772 S1 (the pirate base, Pavel 2026-11-29/30: a base with cannons that fires until the three named ships are sunk; destroyed = the storm dies): where it stands and how it looks. `hull` / `gunsPerSide`: its health and guns (the save's start; the fight's `baseShip`, src/sim/fight.ts: walls and guns, 2 guns a side, all-round, no sails, no crew, no morale to break); `reload` = the seconds between its volleys (Q772 S2: slower than a tier's, a fixed fort), `trigger` = how close (m) a vessel must come before it opens fire and `hold` = the seconds it holds its fire after a fight ends (S3b wires them). `apothem` = the wall octagon's apothem (m), `wallScale` / `towerScale` / `keepScale` the pieces' size (the pirate kit's models are 2 m wide), `footprint` = the radius (m) the standing pieces reach (the ruins' pieces lie within it).
   *  The place search (`baseSpot`, src/sim/baseSpot.ts): the flattest disc within `searchRadius` m of the guard centre (BASE_SITE) on a `searchStep` m grid, its footprint at least `riftClear` m from every rift, with at least `standMin` open-water stand points 60..80 m out; `maxSpread` = the most the ground may rise and fall under the base (m). `sightRange` = how far away the player first sees it (m: the keep stands 27 m tall). */
  base: { hull: 24, gunsPerSide: 2, reload: 16, trigger: 95, hold: 60, dinghyHit: 0.3, dinghyDelay: 2.5, apothem: 14, wallScale: 2.7, towerScale: 2.5, keepScale: 3, footprint: 22, searchRadius: 70, searchStep: 4, maxSpread: 5, riftClear: 10, standMin: 3, sightRange: 260 },
  /** Q772 S5 (the ending after the pirate base falls, Pavel 2026-11-30): the phases' lengths in seconds (src/sim/baseEnding.ts): `fall` the base collapses (every piece falls, the starts spread over `fallSpread` s, at most `fallMax` in the air at once, `explosions` big blasts on the keep and the gun towers), `calm` the south-west storm dies (it fades over `calmStorm` s, the rest holds its words),
   *  `tour` the camera flies round the world past every village and both lighthouses while the white credits roll (one phase; the music keeps playing on the piano), `home` the camera flies back to the player's ship (the end card), then free play. Skip (Circle / Backspace / the SKIP button) goes to the next phase, but not in the first `skipGuard` s (a press left over from the fight). These are LONGER than TUNING.cine.max on purpose (Pavel's request: the flight and the credits are one scene).
   *  `orbit` = how the camera circles the base through fall and calm (metres above the ground it looks at, the pitch, the distance at the start and the end as a multiple of TUNING.base.footprint, how far round it goes in turns); `flyIn` = seconds the camera takes from the player's view to the orbit. The tour's glide: `tourUp` m over the ground, the pole's `tourPitch` and `tourDistance` (m), `tourLook` seconds of travel each side the heading is looked ahead over, `tourEase` the share of the tour the speed eases in and out (constant in between), and the first `tourBlend` share of the tour eases from the orbit to the path.
   *  Pavel 2026-11-30: "slow down the final fly-through, maybe like 20% of what it is now" (`tour` went 50 s -> 250 s over the same path); "don't do the gray backgrounds, just do the floating white text" (no band or box behind the credits: white glyphs with a thin dark outline only); "slow down the text and have it only take up one side of the screen, the right".
   *  The credits (src/ui/credits.ts): one column on the RIGHT of the screen, wrapped to `creditsWidth` of its width with a `creditsRight` share of the width as the right margin (the left stays clear so the world shows); Pavel 2026-11-30: "let's have those messages show up and disappear before we start the credits rolling": the flight opens with its captions one after the other (each fades in over `captionIn` s, holds `captionHold`, fades out over `captionOut`), then `captionGap` s of flight with nothing, and only then do the credits start; no caption shows while they roll. They roll over the first `creditsRollEnd` share of the REST of the tour and the last line (*Thanks for playing*) then rests in the middle of the screen to its end; their text `creditsSize` (desktop) or `creditsSizeTouch` (touch) of the screen's height. */
  ending: { fall: 7, fallSpread: 4.6, fallMax: 18, explosions: 6, calm: 5, calmStorm: 4, tour: 250, captionIn: 1, captionHold: 4, captionOut: 1, captionGap: 2, home: 8, skipGuard: 1, orbit: { up: 10, pitch: 0.4, dist0: 3.6, dist1: 2.9, turn: 0.35 }, flyIn: 1.8, tourUp: 25, tourPitch: 0.5, tourDistance: 110, tourLook: 10, tourEase: 0.06, tourBlend: 0.08, creditsWidth: 0.4, creditsRight: 0.06, creditsRollEnd: 0.9, creditsSize: 0.042, creditsSizeTouch: 0.05 },
  /** Q773 (the opening of a new game, Pavel 2026-11-30: "the opening scene will be the home village, it's whole and there are skiffs and trade ships, we show that with a few establishing shots. then the storms come in and trash things. then the mayor asks the player to go out there and investigate."; src/sim/opening.ts): the phases' lengths in seconds.
   *  `shots` establishing shots of the WHOLE home village (the Utopia world) of `shotLength` s each, the first fading in from black over `fadeIn` s; `storm` the Fury rolls in from the pirate base's direction (its near edge `edge` m from the village at the start, its middle on the village at the end; the dust cover rises over the last `coverFrom` share of the phase...)
   *  `trash` the world is switched behind the dust (at least `trashMin` s, then until it is ready); `after` the dust clears (`coverFall` per s) on the battered village (the first shot's framing again); then the Mayor. The dust cover (colour `dustR` / `dustG` / `dustB`) rises at `coverRise` per s. Skip goes to the next phase, not in the first `skipGuard` s.
   *  Camera numbers (m / rad): the first shot's distance and pitch are multiples of the village's radius; `storm` camera = `stormDist` x the radius behind the village looking toward the storm, pitch `stormPitch`; `followDist` / `followPitch` = the camera on a trade ship; `traderReach` = how far from the village a ship may be and still be followed. */
  /** Q826 (Pavel 2026-11-30, watching the opening: "the edge should stay in front of the camera and be brown, until the lights turn on"; "keep it brown for a bit longer"; "add vibration for the entire time that the storm approaches the village and through the brown out"): `trashMin` 1.2 -> 3.6 (the full brown-out holds 2.4 s longer); `edgeMargin` = the wall's near edge halts this far (m) in front of the camera (src/sim/opening.ts stormEnd); `darkFrom` / `darkPeak` = the scripted storm strength that darkens and browns the scene and lights the lanterns (rising from that share of the storm phase, to that strength); `rumbleFrom` / `rumblePeak` / `rumbleWeak` = the pad's rumble (strong motor 0..1, building with the approach and held through the brown-out; the weak motor is that share of it). */
  opening: { shots: 4, shotLength: 5.5, fadeIn: 0.9, storm: 12, coverFrom: 0.86, coverRise: 0.7, coverFall: 0.4, trashMin: 3.6, after: 4.5, skipGuard: 1, edge: 330, stormDist: 2.1, stormPitch: 0.17, stormPush: 0.12, followDist: 46, followPitch: 0.16, traderReach: 320, dustR: 0.34, dustG: 0.26, dustB: 0.17, edgeMargin: 45, darkFrom: 0.2, darkPeak: 0.66, rumbleFrom: 0.12, rumblePeak: 0.7, rumbleWeak: 0.6 },
  dinghy: {
    /** Q374 piece 1, the dinghy (src/sim/vessel.ts; the Kenney Watercraft row boat, hull `row` in src/sim/hulls.ts, one rower): the row boat kept for tests, scenes and `?vessel=dinghy` (Q475: no game starts in it). Top speed (m/s, about a third of the sand ship's 28), acceleration (m/s^2), the share of the ship's turn rate, and the radius (m) of its one collision circle. */
    speed: 9,
    accel: 1.6,
    turn: 1.2,
    radius: 1.7,
    /** The camera pole (m) the dinghy starts with (the ship's is TUNING.camera.distance). */
    cameraDistance: 20,
    /** The one small lantern: how far ahead of the model origin (m), the height of its post's foot (m), and its brightness / reach / glow as a share of the ship's lanterns. */
    lantern: { bow: 1, deck: 0.45, light: 0.55, glow: 0.6 },
  },
  /** Q405, money (src/sim/purse.ts): coins (Pavel 2026-11-17); the only thing to spend them on so far is the hull repair (`repairPoint`). What a job pays: the bounty a village pays for each of its people brought home (`bounty`), what a village pays for the timber load it builds a dock with (`timberPrice`; Q410: the only timber sale, a village buys timber only to build a dock right away), the coins in a surrendered pirate's strongbox taken as loot (`loot`) and in a wreck salvaged (`salvage`); the share of the coins a robbery (the pirates' hail, Q404) takes with all the timber (`yieldShare`, rounded down); and the lines the purse's ledger keeps (`ledger`). A hired hand takes a cut of every income (src/sim/purse.ts splitIncome). `repairPoint` (Pavel 2026-11-20: "repairing the hull at a village should cost money"; the NUMBER is Claude's placeholder, Pavel has not chosen it): the coins one mended hull point costs at a dock (the Harbour master's and the train menu's Repair rows); a loss destroys the ship: you wake in a sailboat at the first village (no permadeath, coins kept). */
  money: { bounty: 40, timberPrice: 15, loot: 30, salvage: 20, yieldShare: 0.5, /** Q718: the Purse's ledger lines kept (a scrolled list, like the Log's 300). */ ledger: 300, /** Q783 (Pavel 2026-11-29: "ships cost money"; the NUMBERS are Claude's placeholders): what buying each tier costs at the Harbor master (src/sim/shipSwitch.ts). A ship bought stays yours (switching back to it is free); a loss destroys the one sailed. 0 = always yours (the sailboat). */ shipPrice: { sailboat: 0, shipSmall: 150, ship: 400, shipLarge: 900 }, repairPoint: 5, /** Q692 (Pavel 2026-11-24): one repair mends a PACK of this many points (capped at the vessel's max) for `repairPack` x `repairPoint` coins: never part of a pack. */ repairPack: 3 },
  /** Q657 / Q406 (Pavel 2026-11-23; src/sim/skills.ts): the four skills (Pilot, Fighter, Trader, Engineer) run `min`..`max`; every one starts at `min` and the player has `playerPoints` points to spend (the point-buy, no respec). `cutBase` / `cutPerPoint` / `haggle` / `cutFloor`: a hired hand's cut of income (percent) from the points they carry, and how a Trader on your crew talks it down (used from S3). `person`: the extra points a villager carries beyond all 1s (0..`maxExtra`) and the chance each goes to their favourite skill. `traits`: a skill at `high` or more earns its good trait, a skill at `min` while another is at `lowNeedsHigh` or more earns its bad trait, every skill at `allRound` or more is an all-rounder. `effect`: the numbers of the effects (S2, not yet used): fighter hit / hail bonus per point, the share of sailboat hand-over loss saved per point, the trader's income share per point, the engineer's extra cargo and repair discount. A pilot's speed, a fighter's reload and an engineer's cooldown stay in TUNING.battle.skill. */
  skills: { min: 1, max: 5, playerPoints: 6, hireShown: 3, cutBase: 5, cutPerPoint: 1, haggle: 0.5, cutFloor: 5, person: { maxExtra: 7, favourite: 0.5 }, /** Q664 (Pavel 2026-11-24: cast the hireable villagers): the people every world offers at the Inns (src/sim/cast.ts): a specialist has `specialist` in its skill and 1..`otherMax` in the others; the All-rounder `allRounder` in every skill and `allRounderExtra` points more in one random skill. */ cast: { specialist: 5, otherMax: 2, allRounder: 3, allRounderExtra: 1 }, traits: { high: 4, lowNeedsHigh: 4, allRound: 3 }, effect: { fighterHit: 4, fighterHail: 5, handOver: 0.1, trader: 0.05, engineerCargoAt: 4, engineerCargo: 1, engineerRepair: 0.1 }, /** Q657 S4 (Pavel Q497 answers 2026-11-20: pirates have skilled crews too): a pirate band's crew draws `extra[size]` + 0..`spread` points over all-ones into Pilot / Fighter / Engineer (a pirate has no Trader), by hull size: a bigger ship has the better crew. */ pirate: { extra: { small: 1, medium: 3, large: 5 }, spread: 2 } },
  /** Q660 (Pavel 2026-11-24; src/sim/characters.ts): the character ROLES (not the render pool `characters` above). Harold (S2): `pay` = the coins he pays when the player shows him the photo of Chubs (Claude's default, Pavel may retune). */
  characterRoles: { harold: { pay: 25, edithPay: 60 } }, // (Q715: Edith's photo pays 60)
  /** Q660 S2 (Pavel 2026-11-24; src/sim/pets.ts): the HOUSE CATS (Cube Pets 'cat'): one group of `homeGroup` members (min, max; Chubs is member 0) round Harold's village and up to `others` groups of `otherGroup` members at other villages; `scale` = the model's size (the pets are small), Chubs is `chubsMul` times that; they walk `walk` m/s, run `run` m/s from a ship faster than `shipSpeed` within `alert` m (`fleeTime` s), rest `rest` s and roam within `roam` m of home; fixed `tick` s ticks, groups farther than `simRange` m from the ship step once every `farEvery` ticks; `spacing` = the members' spread (m); drawn within `range` m. */
  pets: { homeGroup: [5, 7] as readonly [number, number], others: 2, otherGroup: [3, 5] as readonly [number, number], scale: 0.2, chubsMul: 3, walk: 0.9, run: 3.4, shipSpeed: 3, alert: 22, fleeTime: 6, rest: [8, 25] as readonly [number, number], roam: 60, tick: 0.5, simRange: 500, farEvery: 10, spacing: 0.9, range: 220, maxAlive: 24 },
  /** Q660 / Q556 (Pavel 2026-11-24): photography (slice S1b): how far (m) a subject can be and still be photographed (S2: no range perk any more). */
  /** Q677 THE SPYGLASS (Pavel 2026-11-24; src/sim/spyglass.ts; the defaults are Claude's, Pavel may retune): a first person view from the masthead (Q678) with the world standing still. `fovBase` = the field of view at zoom 1 (deg), `zooms` = the steps (D-pad / - =), `zoomStart` = where it opens, `zoomSmooth` = the low-pass on the field of view (s), `turn` = rad/s of the stick at zoom 1 (it slows with the zoom), `pitchMin` / `pitchMax` = how far down / up it looks (rad), `wheel` = the mouse wheel's zoom per notch (log), `range` = how far (m) a thing in the middle is named, `reticle` = the picking circle's radius as a share of the glass's radius, `radius` = a thing's size (m) by its subject key's prefix (a big thing counts as centred when its edge is), `eye` = the eye per vessel (`bow` m FORWARD of the model's origin, `up` m over the keel). Q678 (Pavel 2026-11-24): at the TOP OF THE MAST (a crow's nest) of every vessel with a mast, measured from the models (src/sim/modelFootprints.ts: the main mast's z is its sail / flag node's, less the footprint's centre; the mast stands 9.96 m over the keel on the three sand ships and 9.48 m on the sailboat, boat-sail-a at scale 2); the dinghy has no mast: a standing eye. The player's own boat is hidden while the glass is open. */
  spyglass: { /** Pavel 2026-11-25: the camera flies up to the masthead when the glass opens (`flyIn` s) and back down when it closes (`flyOut` s); the boat hides once the flight in is `flyHide` of the way up and shows once the flight out is that far from the top (0.6: hidden over the 40 % nearest the masthead, where the mast and sail would fill the view) (src/sim/glassFly.ts). */ flyIn: 0.8, flyOut: 0.6, flyHide: 0.6, fovBase: 60, zooms: [2, 3, 4, 6, 8] as number[], zoomStart: 3, zoomSmooth: 0.12, turn: 1.8, pitchMin: -0.35, pitchMax: 0.5, wheel: 0.25, range: 400, reticle: 0.12, /** Q814 / Q815 (Pavel 2026-11-30, src/sim/glassFx.ts; Claude's defaults): the hand-held sway (`amp` = the biggest drift as a part of the screen, at the opening zoom; slow `rateX` / `rateY` Hz; `still` = the share left while the view is not turned; `settle` s) and the depth of field (focus clamped to near..far m, eased with `focusSmooth` s; the sharp band is at least `rangeMin` m or `rangeShare` of the focus; the blur is blurBase + blurZoom x zoom px at 720 px high, at most blurMax). */ fx: { fadeIn: 0.5, fadeOut: 0.15, sway: { amp: 0.004, rateX: 0.27, rateY: 0.21, still: 0.45, settle: 0.4 }, dof: { near: 12, far: 900, focusSmooth: 0.25, rangeMin: 8, rangeShare: 0.3, blurBase: 3, blurZoom: 1.2, blurMax: 12 } },
    radius: { v: 25, lh: 6, train: 10, ship: 6, pirate: 6, herd: 8, pet: 4, chubs: 1.5, edith: 2.5, ghost: 6, bigcat: 3, sandfish: 4, marina: 25, rock: 25, treehouse: 8, trophy: 1.8, named: 6 } as Record<string, number>,
    eye: { dinghy: { bow: 0.8, up: 1.7 }, sailboat: { bow: 0.95, up: 9.3 }, shipSmall: { bow: -0.83, up: 9.7 }, ship: { bow: 0.67, up: 9.7 }, shipLarge: { bow: -0.36, up: 9.7 } } },
  photo: { range: 150, /** Q660 S1c (Pavel 2026-11-24: real images): the kept picture is a JPEG of `width` x `height` (a centre crop to 16:9) at `quality`, one per subject per world, at most `max` (a safety net: subjects are a finite set; the oldest subject photo is dropped past that, never a free one). Q676 (Pavel 2026-11-25, "Roll full = stop"): the FREE photos (the roll, keys `roll:<n>`) have their own cap `rollMax`: a full roll REFUSES the shutter (no photo, no flash) until one is deleted in the Logbook. */ width: 480, height: 270, quality: 0.8, max: 60, rollMax: 30 },
  /** Q342 (Pavel 2026-11-27: the Mayors ask for photographs; Claude's defaults, Pavel may retune): each Mayor's ladder has `rungs` photo requests (Q801: and, appended after them, up to `newRungs` of the houseboat / rock village / treehouse kinds) (a different kind of subject each, cheapest first), paid ONCE each by the kind (coins; races pay 10 / 20 / 35, Harold 25 / 60); ONE rung of a ladder is a NIGHT shot (a night-capable kind: lighthouse, ship, train, pirate) paying `nightBonus` more; a shot counts as a night shot when the night factor of the day clock is at least `nightMin` (the ghost's own 0.6: src/sim/ghost.ts). */
  photoRequests: { rungs: 4, newRungs: 2, nightMin: 0.6, nightBonus: 10, pay: { lh: 8, pet: 8, herd: 10, ship: 10, marina: 10, rock: 12, treehouse: 12, train: 14, bigcat: 16, sandfish: 18, pirate: 22, ghost: 30 } as Record<string, number> },
  /** Q802 (Pavel 2026-11-29: "put trophies ... in random spots around the world ... any mayor will reward you for finding each one, there will be 10 in all"; found by photographing them): `count` Kenney Mini Arena trophies, fixed by the seed (src/sim/trophies.ts); ANY Mayor pays `pay` coins once for each trophy that has been photographed (Claude's default: harder to come by than the Mayors' own requests, which pay 8-30 and are asked for by kind; Harold pays 25 / 60). `scale`: a trophy is drawn that many times the model's own size (the model is 0.48 m tall at 1: a cup about 1.3 m tall, small but easy to see against sand), `spin`: rad/s of its slow turn, `viewRange`: m from the camera inside which it is drawn, `glassRange`: m from the ship inside which the spyglass lists it (the glass's own range, `spyglass.range` 400, is what counts). `own`: the cup's own radius (m) for the line of sight: only the last `own` m before it are never what hides it (a lamp's is 15 m), so a wall or a tree beside it hides it; `lift`: the cup floats this far above its spot. `postOwn`: m round a cup on a forest post whose own trees and platform are not counted as hiding it. `canopyExtra`: m a tree's canopy reaches beyond its trunk's circle for the placement's line of sight (a tree hides a cup behind its leaves, not only behind its trunk). `outcropClear`: m a trophy on a rock village's top terrace keeps from every prop (its plateau is small and dressed). `liner`: where it rides on each liner hull (bow m ahead of the model origin, side m to starboard, up m above the keel: the aft deck of both, in the open at the rail). */
  trophies: { count: 10, pay: 25, outcropClear: 1.0, own: 1.5, lift: 0.15, canopyExtra: 1.0, postOwn: 4.5, scale: 2.8, spin: 0.9, viewRange: 700, glassRange: 400, liner: { liner: { bow: -11, side: -0.9, up: 6.2 }, linerSmall: { bow: -8.5, side: -0.7, up: 6.2 } } as Record<'liner' | 'linerSmall', { bow: number; side: number; up: number }> },
  sailboat: {
    /** Q403, the sailboat (src/sim/vessel.ts; the Kenney Watercraft `boat-sail-a` at scale 2, hull `sailboat` in src/sim/hulls.ts): the vessel the player takes at the home village. Top speed (m/s), acceleration (m/s^2) and turn rate (rad/s at full stick) of the throttle's drive; the sink of the keel (m); the camera pole (m). */
    speed: 15,
    accel: 2.2,
    turn: 1.35,
    sink: 0.5,
    cameraDistance: 26,
    /** The two solid circles along the boat (bow +): `off` metres along the heading, one radius `radius` (m) for both. */
    circles: [2.0, -1.4] as readonly number[],
    radius: 1.8,
    /** The lantern (Q485, Pavel 2026-11-20: "to the top of the sailboat, at the very tip of the sail"): at the masthead, no post (`post` 0: the mast is its holder). The mast's tip is measured from the model (boat-sail-a, scale 2): the mast stands at z 0.475 (src/render/sailRig.ts SKIFF_MAST_Z: the catalog centres the model on its footprint, z-centre 0.1, so the sail node's 0.575 becomes 0.475) x 2 = 0.95 m ahead of the model origin, 4.739 x 2 = 9.48 m up; the flame stands there. `bow`: how far ahead of the model origin (m, negative = aft), `deck`: the flame's height (m), and its brightness / reach / glow as a share of the ship's lanterns. */
    lantern: { bow: 0.95, deck: 9.45, post: 0, light: 0.75, glow: 0.8 },
  },
  ship: {
    /** How far the keel sits below the ground surface (m): the hull is partly buried in the sand (Pavel, 2026-11-10). */
    sink: 0.8,
    /** Wind drives the ship (sail polar). OFF for now (Pavel, 2026-11-10): the ship is a powered boat and the gear sets its speed. Wind code and tests stay for later. */
    windEnabled: false,
    /** Powered mode, GEAR input only (the scenes' scripts and the older tests; the throttle's top speed is the vessel's tier speed, `tiers` below, Q497): target speed (m/s) per gear 0..4 (gear 0 = engine idle: the ship slows to a stop at maxDecel). Kept just under vMax; `gearForSpeed` also uses it to turn a speed into handling. */
    motorSpeed: [0, 8.5, 14, 20, 28] as readonly number[],
    /** Hold-to-boost (Pavel, 2026-11-10): Triangle / L = ludicrous speed (the Cross / B afterburner was replaced by the time freeze, 2026-11-13), only while debug mode is held (L1 or `; rebound in the controls rework). Each overrides the gear's target speed, top speed and acceleration while held (any gear; the brake still cuts the engine). `boostDecel`: how fast the ship sheds speed above the normal top speed (vMax gear 4) after letting go. */
    ludicrous: { speed: 90, accel: 14 },
    boostDecel: 10,
    /** Throttle (R2 / Up arrow; the gears are removed for now, 2026-11-10): the engine's acceleration toward the throttle's speed (m/s^2), and how fast the ship slows when the throttle is eased off (m/s^2, on top of the rolling drag; the brake, L2, is much stronger: `brakeDrag`). The throttle's top speed is the vessel's tier speed (`tiers`, Q497: 17 / 15 / 10 m/s; it was the gear 4 motor speed, 28 m/s). */
    throttleAccel: 3,
    throttleCoastDecel: 2.5,
    /** Seconds a gear change takes, one at a time (further requests are ignored until it is done). */
    shiftTime: 2,
    /** How much drive the sails lose in the middle of a shift (0 none .. 1 all). */
    shiftDip: 0.05,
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
    /** Q681 slice 4: the parking hold: a ship whose drive is not pushing (no throttle, no boost) and that moves slower than this (m/s) is not pulled by the slope, so the drifting dunes ride it up and
     *  down where it stands instead of rolling it along with each passing trough (Pavel 2026-11-25: vessels ride the sand, no horizontal carry). 0 = off (a stopped ship rolls down a steep face). */
    parkHold: 0.3,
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
    /** Q278 (Pavel: a ship tilted that much on a dune looks wrong): the share of the ground's pitch and roll the player's ship follows (1 = fully, 0 = stays level). Trade ships and skiffs use their hull's own `tilt` (hulls.ts). */
    tiltScale: 0.5,
  },
}
