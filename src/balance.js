// Static configuration. Never mutated after load.
import { recipes, detourDress } from './recipes.js';
import { footprintDist } from './logic/footprint.js';
import { moods, filmMoods } from './moods.js';
import { film } from './film.js';
import {
  MOOD_COUNT, MIX_COUNT, TREE_COUNT, TREES_PER_BLOCK, WALL_STYLE_COUNT, PROP_COUNT, RC_COUNT, RC_LINK,
  RC_A_DAWN, RC_B_LAKE_BRIDGE, RC_D_RIDGE, RC_E_VILLAGE, MAX_KEYS, PK_COUNT, QUALITY_AUTO, TIER_LOW, TIER_PHONE,
} from './enums.js';
import { forTier } from './logic/device.js';

export const balance = {
  version: '1.0.3', // the same as package.json; a new one forgets this device's failed starts
  defaultSeed: 1,
  terrainSeed: 7, // fixed, so the authored scenes look the same whatever the world seed
  startS: 45,     // car start: at the first scene's bend over the lake, where the film opens

  road: {
    step: 2,            // sample spacing, m of arc
    cap: 8192,          // sample ring
    nodeCap: 2048,
    instCap: 16,
    // limit on node headings; the spline overshoots a degree or so, keeping the road within 72
    maxHeadingDeg: 70,
    minRadius: 18,
    yMin: 1.5, yMax: 75,
    yMinAuthored: 1.25, // the measured descent to the bridge dips below what generated road may
    maxGrade: 0.22,     // steepest authored road segment (the mockup's hills reach 19%)
    copyGrade: 0.19,    // procedural copies are stretched until no segment is steeper than this
    copyRadius: 34,     // and turn-scaled so that no bend is tighter than about this, m
    linkGrade: 0.06,    // planned grade of link roads; the spline peaks about 1.33x higher
    linkRadius: 90,
    linkMin: 60,
    crown: 0.05,
    ahead: 2600,        // axis distance of finished road ahead of the car
    behind: 1800,       // samples further behind than this are retired
    surfBlend: 40,
  },

  // generated link roads: S bends and crests on top of the turn and climb they were made for
  link: {
    step: 20,                  // m between nodes
    bendWave: 170,             // m of road per S bend pair
    swingMin: 22, swingMax: 36, // deg either side of the course
    bendRadius: 48,            // m, the sharpest a wave may get
    crestWave: 150,            // m of road per crest and dip
    crestGrade: 0.075,         // steepest planned grade of crests plus climb
    widthSwing: 0.3,           // m of half width
  },

  terrain: {
    texel: 1.5, nearSize: 2048, blockTexels: 64,
    farTexel: 48, farSize: 512, farBlockTexels: 32,
    rebaseDist: 12288,
    conformReach: 115,
    cutSlope: 0.6,         // steepest side of the valley a road makes through a ridge line
    cutReach: 260,         // m from the road beyond which ridge lines stand untouched
  },

  // [prologue order, desired world heading at each anchor in degrees]
  prologue: [RC_A_DAWN, RC_B_LAKE_BRIDGE, RC_D_RIDGE, RC_E_VILLAGE],
  prologueHeadingDeg: [45, 40, 0, 20],
  prologueExit: { headingDeg: -45, climb: 30, length: 600 }, // the road out of the last scene
  // minimum link length before each entry; B is pushed past the far ridge of scene A
  prologueLinkMin: [0, 900, 600, 900],
  // The link before entry `entry` goes round scene A's far ruin and turbines, which the plain link ran
  // between: south past them on headings[0], back on headings[1] (world degrees), through bends of
  // `radius` m, with S bends of `out` and `swing` degrees on the two legs and `tail` m straight into the
  // scene. The middle rides `lift` m high (`liftSkew` above 1 moves the top towards the far end), so the
  // drive looks over the land instead of up a cutting.
  detourDress,
  prologueDetour: { entry: 1, headings: [-62, 40], radius: 150, tail: 46.56, out: -8, outWaves: 2, swing: -24, waves: 3, lift: 28, liftSkew: 1.3 },
  // procedural pick weights, indexed by recipe id
  weights: [0.8, 0.8, 1, 0.6, 0.6, 1.2, 1.2, 0.8, 1.2, 1.2, 1.2],
  variation: {
    turnScaleMin: 0.9, turnScaleMax: 1.3,
    lenScaleMin: 0.85, lenScaleMax: 1.15,
    yJitter: 8,
    headingPullDeg: 45, headingPullX: 400,
    comfortX: 450, lookAhead: 400, // recipes are chosen to stay within comfortX of the axis
    propJitter: 0.6,
  },

  // [oak, birch, spruce, juniper, gorse, hawthorn]
  treeMixes: [
    [0.45, 0.2, 0, 0, 0, 0.35],
    [0, 0, 1, 0, 0, 0],
    [0, 0, 0, 0.5, 0.5, 0],
    [0, 0.8, 0, 0, 0, 0.2],
    [0.9, 0, 0, 0, 0, 0.1],
    [0.3, 0.2, 0.3, 0, 0, 0.2],
  ],
  trees: {
    perBlock: TREES_PER_BLOCK,
    woodThreshold: 0.115, // fbm level above which hills are wooded (about 38% cover)
    farDist: 90,         // blocks further from the road use fewer, larger trees; below conformReach
    cells: 8, farCells: 6, // woodland grid per block side: cells squared fits perBlock, so woods are not cut off
    blobSpacing: 9.5,    // m between trees of a recipe patch of density 1
    denseMin: 0.74,      // share of it a denser patch may close up to
    farSpread: 1.45, farScale: 1.4, // patch spacing and tree size in far blocks
    // metres at scale 1, [oak, birch, spruce, juniper, gorse, hawthorn]
    height: [9, 10, 14, 2.6, 1.6, 5],
    radius: [4.2, 2.6, 2.6, 1, 1.2, 2.6],
    trunkClear: 5, bushClear: 2.6,
  },

  walls: {
    chunkLen: 16, chunks: 128, chunksBehind: 24,
    maxStones: 1536,
    offset: 1.9, parapetOffset: 0.35,
    // indexed by wall style; 0 = none
    height: [0, 1.05, 1.35, 0.8, 1.05, 1.0],
    // slightly coarser than 0.17 / 0.22-0.42 so a wall stays near 25 stones per metre
    course: 0.18, stoneMin: 0.24, stoneMax: 0.56, thick: 0.45,
    // leaning cope stones, set close so that the top line is continuous but notched like a saw
    copeLen: 0.22, copeHeight: 0.36, copeSpacing: 0.27,
    // the bridge parapet: squared masonry under a row of upright blocks
    parapetCourse: 0.17, parapetStone: 0.4,
    merlonHeight: 0.42, merlonSpacing: 0.34, merlonLen: 0.23,
    lineSlots: 64, // 16 m pieces of field wall
    limitMargin: 0.95, openLimit: 9,
    // m the drivable width may close or open per m of road, so that a wall's start guides a car on the grass in
    limitSlope: 0.4,
  },

  fence: { offset: 2.6, spacing: 2.6 },

  props: {
    cap: 1024, pendingCap: 4096, wireCap: 512, padCap: 256,
    ahead: 1600, behind: 600,
    padBlend: 6,
    // flat pad radius per prop type, 0 = none
    padMin: 1.2, // smaller pads (a prop shrunk to stand far off) are not worth flattening ground for
    padRadius: [0, 0, 0, 0, 0, 7, 3, 6, 7, 0, 0, 0, 0, 1.5, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0],
    // pad cut under a prop sunk to its measured height, so that it shows at full size (gate, verge rock)
    sunkRadius: [0, 0, 0, 0, 2.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2.4, 0, 0, 0, 0, 0, 0, 0, 0],
    // bounding boxes of each prop type at scale 1: [x right, y up, z forward, size x, y, z, colour]
    // colours: 0 stone, 1 wood, 2 white, 3 slate, 4 red, 5 dark
    // Far landmarks reach well below their origin (mast, footing): a later road may cut the hill under them.
    parts: [
      [[0, 0.65, 0, 0.09, 1.3, 0.09, 5], [0, 1.7, 0, 0.9, 0.8, 0.05, 2]],
      [[0, 0.65, 0, 0.09, 1.3, 0.09, 5], [0, 1.7, 0, 0.9, 0.8, 0.05, 2]],
      [[0, 0.65, 0, 0.09, 1.3, 0.09, 5], [0, 1.7, 0, 0.9, 0.8, 0.05, 2]],
      [[0, 0.55, 0, 0.12, 1.1, 0.12, 2]],
      [[-1.6, 0.65, 0, 0.18, 1.3, 0.18, 5], [1.6, 0.65, 0, 0.18, 1.3, 0.18, 5], [0, 0.45, 0, 3.2, 0.07, 0.06, 5],
        [0, 0.8, 0, 3.2, 0.07, 0.06, 5], [0, 1.15, 0, 3.2, 0.07, 0.06, 5]],
      [[0, 4.5, 0, 9, 9, 7, 0], [-3.5, 8.5, -2.4, 1.7, 17, 1.7, 0], [0, -20, 0, 9, 40, 7, 0]],
      [[0, -12, 0, 2.2, 144, 2.2, 2], [0, 60, 1.2, 46, 1.3, 0.4, 2], [0, 70, 1.2, 1.3, 22, 0.4, 2]],
      [[0, 2.4, 0, 8.6, 4.8, 7.6, 0], [0, 5.4, 0, 9, 1.2, 4.6, 3], [-3.7, 6.4, 0, 0.8, 2.2, 1, 0], [3.7, 6.4, 0, 0.8, 2.2, 1, 0]],
      [[0, 3, 0, 9.4, 6, 7, 0], [0, 6.8, 0, 9.8, 1.6, 4.4, 3], [-3.2, 8.2, 0, 0.9, 2.4, 1.1, 0], [3.2, 8.2, 0, 0.9, 2.4, 1.1, 0],
        [1.8, 1.5, -5, 6, 3, 3, 3]],
      [[0, 4.5, 0, 0.26, 9, 0.26, 1], [0, 8.6, 0, 1.7, 0.12, 0.12, 1]],
      [[0, 4.5, 0, 0.26, 9, 0.26, 1], [0, 8.6, 0, 1.7, 0.12, 0.12, 1], [0.9, 7.6, 0, 1.8, 0.1, 0.1, 5], [1.85, 7.55, 0, 0.5, 0.16, 0.26, 5]],
      [[0, 0.75, 0, 0.45, 1.5, 0.45, 4]],
      [[-0.9, 0.55, 0, 0.08, 1.1, 0.08, 5], [0.9, 0.55, 0, 0.08, 1.1, 0.08, 5], [0, 1.2, 0, 2.2, 0.6, 0.08, 2]],
      [[0, 0.65, 0, 1.4, 1.3, 1.4, 2]],
      [[0, 0.55, 0, 0.1, 1.1, 0.1, 1]],
      [[0, 0.3, 0, 1, 0.6, 0.8, 0]],
      [[0, 0.7, 0, 0.7, 1.4, 0.7, 0], [0, 1.47, 0, 0.9, 0.14, 0.9, 0]],
      [[0, -14, 0, 0.6, 40, 0.6, 5], [0, 8, 0, 6, 5, 1, 2]],
      [[0, 0.38, 0, 1.3, 0.76, 0.7, 2]],                                   // churns
      [[0, 1.1, 0, 3.4, 2.2, 3.0, 0], [0, 2.35, 0, 3.7, 0.3, 3.3, 3]],      // shed
      [[0, -1.35, 0, 0.3, 4.24, 0.3, 1], [2.4, -0.1, 0, 5, 0.2, 2.4, 1]],   // jetty: end post down to the lake bed, then the deck
      [[0, 0.62, 0, 4.2, 0.85, 0.12, 4]],                                   // advertising boards
      [[0, 0.3, 0, 0.1, 0.6, 0.1, 5], [0, 0.86, 0, 0.5, 0.56, 0.08, 5]],    // plate marker post
      [[-1.35, 2.6, 0, 0.3, 5.2, 0.2, 1]],                                  // pole stay
    ],
    // Recipe props may carry a height factor: what stands below this height (at scale 1) is stretched by
    // it and what is above moves down whole, so a sign plate or a pillar cap keeps its size.
    stretch: [1.3, 1.3, 1.3, 1.1, 1.3, 100, 100, 100, 100, 8.4, 7.4, 100, 0.9, 100, 100, 100, 1.4, 100, 100, 100, 100, 100, 0.6, 100],
    poleHeight: 9, wireHeight: 8.6, wireSpread: 0.65, eaveHeight: 4.4, wireMaxSpan: 90,
    // A prop whose footprint (parts starting below `headroom` m) comes within halfW + roadClear[type] of a
    // centreline is in the way: validate refuses it, and a varied copy drops it. The landmarks (ruin,
    // turbine, houses, lamp pole) stand where the video has them, so they are allowed closer.
    roadClear: [0.6, 0.6, 0.6, 0.6, 0.6, 0.3, 0.3, 0.3, 0.3, 0.6, 0.3, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.3, 0.6, 0.6, 0.6, 0.6], headroom: 4,
    // A shrunk prop stands for something far off (scene A's ruin and turbines): a copy drops it where a
    // road comes nearer than this to its origin, per prop type.
    backdropClear: [0, 0, 0, 0, 0, 60, 150, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },

  features: {
    cap: 1024, vegCap: 2048, moodCap: 256,
    // recipe `paint` ellipses and the map they are drawn into round the car: texels, metres per
    // texel, and the grid its centre snaps to
    paintCap: 256, paintSize: 256, paintTexel: 8, paintSnap: 192,
  },

  // a Group-A style 4WD hatchback; accelerations are mass-normalised (m/s2)
  car: {
    wheels: 4,
    substep: 1 / 120,
    cgFront: 1.2, cgRear: 1.28,   // centre of gravity to each axle, m
    halfTrack: 0.75, wheelRadius: 0.3,
    inertia: 1.45,                // yaw radius of gyration squared, m2
    enginePeak: 6.2, enginePower: 125, // accel = min(peak, power / speed): 0-100 km/h in about 6 s
    drag: 0.00139, rolling: 0.15, // drag * u^2 + rolling: top speed about 44 m/s
    engineBrake: 1.2, brake: 11, handbrakeDecel: 4,
    reverseAccel: 4, reverseMax: 8,
    // the two open ends of the road: the car is braked (m/s2) to a stop this far (m) inside them
    endMargin: 8, endBrake: 7,
    grip: 9.5, wetGrip: 0.78, grassGrip: 0.6, dirtLoss: 0.06,
    peakSlip: 0.12,               // rad of slip angle at full grip
    frontBias: 0.96, rearBias: 1.05, // grip multipliers: rear slightly stronger, so it understeers at the limit
    handbrakeGrip: 0.33,          // rear lateral grip left with the handbrake on
    powerSlideRear: 0.9, powerSlideFront: 0.35, // how much drive force eats lateral grip
    frontDrive: 0.45,
    steerMax: 32, steerSpeed: 21, // max angle = steerMax / (1 + (u / steerSpeed)^2) deg
    steerIn: 6, steerBack: 10,    // smoothing rates, 1/s
    counterSteer: 1, frontReach: 1, yawHeadroom: 1.1, yawPower: 1.5, yawHold: 12, slipDead: 0.06, slipLimit: 0.6,
    handAssist: 0.2,              // share of the counter-steer assist left on the handbrake
    handSpin: 0.7,                // share of the big-slip yaw damping the handbrake switches off
    // slide catch: slip angle (rad) left alone with the wheel let go and with it held, how fast the
    // rest goes (1/s), how fast the spin dies with it, the speed it fades in from (m/s) and the
    // steering that counts as held
    slipFree: 0.07, slipHold: 0.19, catchRate: 4.5, catchYaw: 5, catchFrom: 3, catchSteer: 0.5,
    gearTop: [12, 18, 24, 30, 37, 47], // m/s at redline in each gear
    idleRpm: 900, redRpm: 7500, upRpm: 7000, downRpm: 3400, shiftTime: 0.18, shiftCut: 0.2,
    halfWidth: 0.85,
    offroadDrag: 0.8,
    // walls: an approach faster than softHit (m/s) is a hit, which rubs off speed and swings the
    // nose round over hitTime at hitAlign (1/s); anything slower leans, turned along at wallAlign
    scrapeBounce: 0.2, bounceMax: 2.5, scrapeFriction: 0.45, scrapeDrag: 2,
    softHit: 1.5, hitTime: 0.25, hitAlign: 14, wallAlign: 12, wallSnap: 0.06, contactSkin: 0.08,
    spring: 128, damper: 13.6,    // body heave / pitch / roll springs
    dive: 0.007, lean: 0.011,     // rad per m/s2
    maxDive: 0.065, maxLean: 0.095, // rad, where the springs stop
    roughness: 0.7, roughDirt: 1.8, roughOff: 5, // random heave, m/s2
    wheelTravel: 0.12,
  },

  autopilot: {
    lookTime: 0.55, lookBase: 5,
    latAccel: 4.6, brakeAccel: 3, horizon: 96, probe: 6,
    cruise: [12.9, 12.4, 22, 17.5, 11.9], // m/s per mood, the mockup's car speeds
    lane: -0.25, wander: 0.3, wanderLength: 140, // lateral position on the road, m
    stuckTime: 3,
  },

  camera: {
    frameTrack: 0.7,          // share of road heading in the camera frame, the rest is car heading
    frameRate: 2.6,           // critically damped spring, rad/s
    keyRate: 2.2,
    slopeRate: 2,
    fovWiden: 4, widenFrom: 18, widenTo: 40,
    shake: 0.0022, shakePos: 0.018, // rad and m at full speed
    clearance: 0.8, wallClear: 0.6,
    lookAhead: 24,            // the road this far ahead stays in sight
    plainRate: 0.9, slowSpeed: 2.5,
    // [behind, up, lateral, yawDeg, pitchDeg, vfovDeg]
    plain: [8.5, 2.7, 0, 0, -8, 52],
    chase: [6.8, 2.3, 0, 0, -7, 58],
    hood: { forward: 0.95, up: 1.32, fov: 64 },
    keyCap: 256,
  },

  particles: 2600,
  // per kind (PK_*): gravity, drag towards the wind, growth m/s, life min, life max, size m
  particleKinds: [
    [2.2, 2.2, 0.66, 0.45, 1.45, 0.13],
    [0.15, 1.5, 1.1, 0.8, 1.9, 0.22],
    [9.8, 0.5, 0, 0.35, 0.8, 0.045],
    [-0.5, 2, 0.6, 0.45, 0.9, 0.09],
    [9.8, 0.3, 0, 0.15, 0.35, 0.02],
    [0, 0, 0.3, 0.03, 0.06, 0.055],
    [9.8, 0.6, 0, 0.22, 0.6, 0.01],
    [9.8, 1.4, 0.45, 0.3, 0.75, 0.07],
  ],
  emit: {
    sprayRear: 260, sprayFront: 90, // particles per second per wheel at 20 m/s on a wet road
    dust: 90, grass: 70, smoke: 7, spark: 260, mud: 45, splash: 260,
    dropRear: 240, dropFront: 80, churn: 70,
    roadWater: 0.6, roadLift: 0.6,  // endless drive: water the wet road itself gives a wheel, and how low it flies
    roadSpray: 2,                   // and how much thicker than the film's, seen from the closer chase camera
    windSpeed: 7,                   // m/s at mood wind 1
  },

  birds: 32,
  flock: { count: 13, period: 48, stay: 34, chance: 0.6, ahead: 58, side: -16, height: 15, radius: 14, turn: 0.22, spacing: 1.7, flap: 19, maxDist: 260 },
  boltPoints: 128,
  lightning: {
    slot: 0.5, cloud: 420, near: 500, far: 1400, cone: 0.7, // cone: share of the view's half angle
    mainSegments: 28, branchSegments: 6, jitter: 0.035, duration: 0.45,
  },

  // pop and flame on the overrun (logic/exhaust.js): a lift or an upshift at high revs under load
  exhaust: { popRpm: 4200, loadHigh: 0.6, loadLow: 0.2, popTime: 0.16, gap: 1.2, splashDepth: 0.7, splashSpeed: 8 },

  // what only the sound needs (audio/params.js)
  sound: {
    filmGear: [5, 3, 4, 6, 4],          // the gear each film shot is heard in, from the car's speed
    filmThunder: [0, 0, 1.2, 0.6, 0],   // s from a film bolt to its thunder, inside the shot that shows it
    filmRain: [0, 0, 1, 0.1, 0],        // how heavy the rain sounds in each shot
    filmEngine: [1, 1, 1, 0.7, 0.85],   // how far forward the engine and the weather wind are in each shot,
    filmWind: [1, 1, 1, 0.65, 1],       // as the video's own sound has them
    driveWind: 0.4,                     // level of all wind in the free drive; the film keeps its own
    bridgeReach: 70,                    // m from a bridge within which the stream is heard
  },

  ui: { stuckSeconds: 2.5, volumeStep: 0.1, maxSeed: 999999 },

  // render scale of the internal picture (logic/quality.js)
  quality: {
    preset: [0.6, 0.8, 1],                        // low, medium, high
    steps: [0.5, 0.6, 0.7, 0.8, 0.9, 1],          // what auto moves through
    window: 0.75,                                 // s of frames averaged before a decision
    downAbove: 1 / 57, upBelow: 1 / 59,           // average frame time, s
    upAfter: 4,                                   // s of good frames before trying a step up
    holdMin: 6, holdMax: 120,                     // s an up step is barred after a step down; doubles
    settle: 2.5,                                  // s ignored after a start or a resume
    maxFrame: 0.25,                               // a longer gap is a stall, not a slow frame
  },

  // key: the first working title, a new one would lose saved drives. maxS: the furthest saved position
  // taken up again, m: the road is rebuilt from the start of the world, so it cannot be unbounded
  save: { key: 'glina', every: 5, maxS: 1e6 },

  film,
  filmMode: {
    bakePerTick: 48,   // blocks baked per tick while a cut is being prepared
    preroll: 2,        // s of particles simulated before a seek
    step: 1 / 60,
    timeBase: 20,      // gd.time at film frame 1
    wetSpray: 0.6,     // film wheels are not on our road yet: how much water they pick up
    // the live film's cache (logic/filmCache.js): the most it may take; the side, in blocks, of the square
    // a shot's blocks are picked from; how near a block counts as seen from every side (m: shadows fall in
    // from there); and the screen shapes covered. A desktop window: every shape from square to coverWide.
    // A phone (coverSlack > 0): its own shape and that much either side, as its address bar comes and goes;
    // turned over, the film is prepared again.
    cacheMB: 40, cacheSide: 48, seeNear: 400, coverWide: 2.2, coverSlack: 0,
    // and, apart, the blocks of the drive the film was started from, so that the way back is short (0: none,
    // the drive is built again)
    driveMB: 16, prepPerTick: 192,
  },

  recipes,

  moods,                 // indexed by MOOD_*, each a Float32Array indexed by MP_*
  filmMoods,             // the same, as the film's shots see them
  moodBlend: 160,        // m of road over which one mood hands over to the next

  // Plants drawn round the camera (board/grass.js). Tile sizes must divide the 12288 m rebase.
  meadow: {
    // individual blades: tuftSide^2 tufts of perTuft blades on each tile; all of them out to fullDist,
    // thinned to `thin` by thinDist and gone by end. bands: blade shares a tile can be drawn with
    // wide: how much broader than life a blade is drawn (more where there are fewer of them)
    // seed heads and tall stems catch the eye, so they are not thinned: they are the first `tall` share
    // of a tile's blades, and the first `tallFar` of them show as far as tallEnd, where they are tiny
    blades: {
      tile: 4, tuftSide: 21, perTuft: 18, wide: 1, fullDist: 10, thinDist: 26, thin: 0.3, end: 32,
      tall: 0.36, tallFar: 0.18, tallEnd: 55, bands: [1, 0.62, 0.36, 0.18],
    },
    // clump cards: side^2 per tile, `width` m each; range [in from, in to, out from, out to]
    mid: { tile: 8, side: 21, width: 0.6, range: [15, 27, 78, 100] },
    far: { tile: 32, side: 28, width: 1.8, range: [72, 96, 210, 260] },
    // flowers catch the eye, so they come in where they are only a few pixels tall
    flowers: { tile: 16, side: 26, width: 0, range: [0, 0.5, 95, 165] },
    ferns: { tile: 8, side: 8, range: 68 },
  },

  // Render-only smaller crowns round trees that stand in a group, so woods close up into one canopy
  // while the authored trees keep their places and the skyline its shape (board/understorey.js).
  understorey: { count: 4, roadGap: 12, neighbourReach: 16, neighbours: 2, birchNeighbours: 4, spread: [2.6, 8.5], size: [0.6, 0.95], roadClear: 2.5 },

  // Tree drawing distances in metres (board/trees.js). Each level cross-fades into the next over
  // +-fade; bushes use them times bushReach.
  treeLod: {
    near: 76, nearFade: 8, mid: 215, midFade: 20, far: 1900, farFade: 200, bushReach: 0.55,
    shadowNear: 22, shadowMid: 110, shadowFar: 340,   // which level casts into which cascade
  },

  render: {
    near: 0.25, far: 14000,
    shadowSize: 2048, shadowSplits: [16, 70, 320],
    clipLevels: 8, clipCells: 128, clipCell: 1,
    nearFadeStart: 1100, nearFadeEnd: 1400, // where the near height window hands over to the far one
    fogSteps: 28, fogReach: 1400,
    looseWhip: [0, 0, 0, 1, 0], // film shots where the car trails a bent whip by its wing; never in the drive
    playHaze: 0.67,      // haze and mist in the endless drive, as a share of the film's
    shutter: 0.015,      // s of motion smeared per frame, the mockup's 24 fps at about 190 deg
    maxBlur: 0.04,       // of screen width
    taaBlend: 0.08, taaGamma: 1.15,
    warpDistance: 5,     // camera jump that resets the history
    blocksPerFrame: 6, farBlocksPerFrame: 4,
    // falling rain (board/fx.js): drops in a box of `rainBox` metres that travels with the camera,
    // drawn as streaks as long as the shutter is open. rainWind is the sideways drift in m/s
    rainDrops: 9000, rainBox: [32, 18, 32], rainFall: 7.5, rainWind: 10, rainShutter: 0.021,
    reflectReach: 1800,  // m, water further off than this is not mirrored (board/water.js)
    reflect: true, ssao: true, motionBlur: true,
    maxDpr: 2,           // canvas pixels per CSS pixel at most (only the last pass is drawn at them)
    portraitFov: 92,     // deg, the widest the view gets along the long side of an upright screen
    portraitKeep: 0.45,  // of half that screen's width: how far off centre the film lets the car go
  },

  // sizes of what is drawn once at load: material layers, the foliage atlas (square), one impostor
  // view, the car's paint (a share of its full size) and the map of where plants may not stand
  textures: { material: 1024, foliage: 2048, impostor: 256, livery: 1, vegMap: 1024 },

  // What weaker devices get instead (logic/device.js chooses): what is named here replaces the value
  // above. TIER_PHONE keeps GPU memory near 170 MB; TIER_LOW is for a device that has already failed.
  tiers: {
    [TIER_PHONE]: {
      filmMode: { cacheMB: 26, seeNear: 350, coverSlack: 1.12, driveMB: 0, prepPerTick: 48 },
      textures: { material: 512, foliage: 1024, impostor: 128, livery: 0.5, vegMap: 512 },
      render: {
        shadowSize: 1024, fogSteps: 14, rainDrops: 2500, reflect: false, motionBlur: false,
        maxDpr: 1.5, blocksPerFrame: 3, farBlocksPerFrame: 2,
      },
      meadow: {
        blades: { tuftSide: 14, perTuft: 10, wide: 1.7, fullDist: 8, thinDist: 20, thin: 0.35, end: 24, tall: 0.4, tallFar: 0.2, tallEnd: 40, bands: [1, 0.4, 0.2] },
        mid: { side: 14, width: 0.9, range: [11, 20, 55, 75] },
        far: { side: 18, width: 2.7, range: [52, 72, 150, 190] },
        flowers: { side: 16, range: [0, 0.5, 65, 110] },
        ferns: { side: 5, range: 45 },
      },
      understorey: { count: 2 },
      treeLod: { near: 40, nearFade: 6, mid: 110, midFade: 12, far: 1500, shadowNear: 16, shadowMid: 60, shadowFar: 220 },
      particles: 1200,
      quality: { preset: [0.4, 0.6, 0.8], steps: [0.4, 0.5, 0.6, 0.7, 0.8] },
    },
    [TIER_LOW]: {
      filmMode: { cacheMB: 26, seeNear: 350, coverSlack: 1.12, driveMB: 0, prepPerTick: 48 },
      textures: { material: 512, foliage: 1024, impostor: 128, livery: 0.5, vegMap: 512 },
      render: {
        shadowSize: 512, fogSteps: 10, rainDrops: 1200, reflect: false, motionBlur: false, ssao: false,
        maxDpr: 1, blocksPerFrame: 2, farBlocksPerFrame: 1,
      },
      meadow: {
        blades: { tuftSide: 11, perTuft: 7, wide: 2.3, fullDist: 6, thinDist: 14, thin: 0.35, end: 18, tall: 0.4, tallFar: 0.2, tallEnd: 28, bands: [1, 0.4, 0.2] },
        mid: { side: 11, width: 1.1, range: [8, 15, 40, 55] },
        far: { side: 14, width: 3.2, range: [38, 54, 110, 140] },
        flowers: { side: 12, range: [0, 0.5, 42, 70] },
        ferns: { side: 4, range: 30 },
      },
      understorey: { count: 1 },
      treeLod: { near: 26, nearFade: 4, mid: 70, midFade: 8, far: 1100, shadowNear: 12, shadowMid: 40, shadowFar: 140 },
      particles: 800,
      quality: { preset: [0.4, 0.4, 0.4], steps: [0.4] },
    },
  },
};

function isPow2(n) {
  return n > 0 && (n & (n - 1)) === 0;
}

// The parts of a recipe the first link's dressing has too.
function validateScenery(r, bad) {
  for (const w of r.walls) {
    // [side, s0, s1, style] or [side, s0, s1, style, offset0, offset1, height], offsets from the road edge
    const free = w.length === 7 && w[4] >= 0.2 && w[5] >= 0.2 && w[6] >= 0.2 && w[6] <= 3;
    if (Math.abs(w[0]) !== 1 || !(w[1] < w[2]) || !(w[3] > 0 && w[3] < WALL_STYLE_COUNT) || !(w.length === 4 || free)) bad(`wall ${w}`);
  }
  for (const f of r.fences) {
    if (Math.abs(f[0]) !== 1 || !(f[1] < f[2]) || !(f.length === 3 || (f.length === 4 && f[3] > 0.5))) bad(`fence ${f}`);
  }
  for (const p of r.props) if (!(p.length >= 6 && p.length <= 8) || !(p[0] >= 0 && p[0] < PROP_COUNT) || (p[1] !== 0 && p[1] !== 1) || (p.length === 8 && !(p[7] > 0.2 && p[7] <= 2))) bad(`prop ${p}`);
  for (const v of r.blobs) if (!(v[2] > 0 && v[3] > 0 && v[4] >= 0 && v[4] < MIX_COUNT)) bad(`blob ${v}`);
  for (const t of [...r.trees, ...(r.copyTrees || [])]) if (!(t[2] >= 0 && t[2] < TREE_COUNT && t[3] > 0)) bad(`tree ${t}`);
}

function checkRecipe(b, r, i, errs) {
  const bad = (msg) => errs.push(`recipe ${i} ${r.name}: ${msg}`);
  if (i !== RC_LINK) {
    const road = r.road;
    if (road.length < 4) { bad('needs at least 4 road points'); return; }
    let head0 = 0, prev = 0, lo = 0, hi = 0, hasAnchor = false;
    for (let k = 0; k < road.length; k++) {
      const p = road[k];
      if (p.length !== 6 || !p.every(Number.isFinite)) { bad(`point ${k} malformed`); return; }
      if (Math.hypot(p[0], p[1]) < 2.5) hasAnchor = true; // the car drives beside the centreline
      if (p[2] < b.road.yMinAuthored || p[2] > b.road.yMax) bad(`point ${k} height ${p[2]} outside limits`);
      if (p[3] < 1.5 || p[3] > 6) bad(`point ${k} half width ${p[3]}`);
      if (Math.abs(p[4]) > 0.8 || Math.abs(p[5]) > 0.8) bad(`point ${k} bank too steep`);
      if (k === 0) continue;
      const q = road[k - 1];
      const len = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (len < 4 || len > 32) bad(`segment ${k} length ${len.toFixed(1)} outside 4..32`);
      if (Math.abs(p[2] - q[2]) / len > b.road.maxGrade) bad(`segment ${k} grade above the limit`);
      const h = Math.atan2(p[0] - q[0], p[1] - q[1]) * 180 / Math.PI;
      if (k === 1) head0 = h;
      let turn = h - head0 - prev;
      turn -= 360 * Math.round(turn / 360);
      if (Math.abs(turn) > 35) bad(`segment ${k} turns ${turn.toFixed(0)} deg at once`);
      prev += turn;
      lo = Math.min(lo, prev);
      hi = Math.max(hi, prev);
    }
    if (hi - lo > 2 * b.road.maxHeadingDeg - 4) bad('heading range does not fit the heading limit');
    if (!hasAnchor) bad('no road point at the anchor');
  }
  if (!r.keys.length || r.keys.length > MAX_KEYS) bad(`needs 1..${MAX_KEYS} keys`);
  const clear = r.waterClear;
  if (clear && !(clear.length === 2 && clear[0] > 0 && clear[0] < clear[1])) bad('waterClear');
  for (let k = 0; k < r.keys.length; k++) {
    const key = r.keys[k];
    if (key.length !== 8) bad(`key ${k} needs 8 values`);
    if (!(key[1] >= 0 && key[1] < MOOD_COUNT)) bad(`key ${k} mood`);
    if (k > 0 && key[0] <= r.keys[k - 1][0]) bad('keys not sorted by s');
  }
  validateScenery(r, bad);
  // [x0, z0, height0, x1, z1, height1, width] and [x, z, radiusX, radiusZ, rotDeg, level, strength]
  for (const g of [...r.ridges, ...(r.copyRidges || [])]) if (!(g.length === 7 && g.every(Number.isFinite) && g[6] > 0)) bad(`ridge ${g}`);
  for (const g of r.basins) if (!(g.length === 7 && g.every(Number.isFinite) && g[2] > 0 && g[3] > 0 && g[6] > 0 && g[6] <= 1)) bad(`basin ${g}`);
  // [x0, z0, x1, z1, height, style]
  for (const l of r.lines || []) if (!(l.length === 6 && l.every(Number.isFinite) && l[4] > 0.2 && l[4] <= 3 && l[5] > 0 && l[5] < WALL_STYLE_COUNT)) bad(`wall line ${l}`);
  for (const h of r.hills) if (!(h[3] > 0 && h[4] > 0)) bad(`hill ${h}`);
  for (const l of r.lakes) if (!(l[2] > 0 && l[3] > 0)) bad(`lake ${l}`);
  for (const [mood, weight] of r.procMoods) if (!(mood >= 0 && mood < MOOD_COUNT && weight > 0)) bad('procMoods');
  if (i !== RC_LINK && !r.procMoods.length) bad('needs procMoods');
  if (!r.cam || !r.cam.length) bad('needs camera keys');
  for (let k = 0; k < (r.cam ? r.cam.length : 0); k++) {
    const c = r.cam[k];
    if (c.length !== 7 || !c.every(Number.isFinite)) { bad(`camera key ${k} needs 7 numbers`); break; }
    if (!(c[1] > 2 && c[2] >= 0.8 && c[6] > 20 && c[6] < 90)) bad(`camera key ${k} out of range`);
    if (k > 0 && c[0] <= r.cam[k - 1][0]) bad('camera keys not sorted by s');
  }
}

// Prologue recipes are placed by their exact anchor transform, while the road clamps its heading: if
// the clamp ever bit, scenery would land away from the road.
function checkPrologueHeadings(b, errs) {
  for (let i = 0; i < b.prologue.length; i++) {
    const r = b.recipes[b.prologue[i]], road = r.road;
    for (let k = 1; k < road.length; k++) {
      const chord = Math.atan2(road[k][0] - road[k - 1][0], road[k][1] - road[k - 1][1]) * 180 / Math.PI;
      let h = b.prologueHeadingDeg[i] + chord;
      h -= 360 * Math.round(h / 360);
      if (!(Math.abs(h) <= b.road.maxHeadingDeg)) {
        errs.push(`prologue ${i} ${r.name}: segment ${k} heads ${h.toFixed(0)} deg, beyond the heading limit`);
        return;
      }
    }
  }
}

// No authored prop may stand on the carriageway, neither on the recipe's own road nor on the road's
// straight continuation past either end (the link that follows heads roughly that way).
function checkPropsOffRoad(b, r, i, errs) {
  const p = b.props, road = r.road, last = road.length - 1, beyond = 80;
  const along = [0];
  let anchorS = 0, nearest = Infinity;
  for (let k = 1; k <= last; k++) {
    along.push(along[k - 1] + Math.hypot(road[k][0] - road[k - 1][0], road[k][1] - road[k - 1][1]));
  }
  for (let k = 0; k <= last; k++) {
    const d = Math.hypot(road[k][0], road[k][1]);
    if (d < nearest) { nearest = d; anchorS = along[k]; }
  }
  for (const prop of r.props) {
    const [type, frame, a, c, yawDeg, scale] = prop;
    const parts = p.parts[type], cos = Math.cos(yawDeg * Math.PI / 180), sin = Math.sin(yawDeg * Math.PI / 180);
    let clear = Infinity;
    for (let k = 1; k <= last; k++) {
      const q0 = road[k - 1], q1 = road[k], len = along[k] - along[k - 1];
      const from = k === 1 ? -beyond : 0, to = k === last ? len + beyond : len;
      for (let t = from; t <= to; t += 0.5) {
        const u = t / len, halfW = q0[3] + (q1[3] - q0[3]) * Math.min(1, Math.max(0, u));
        let dx, dz; // from the prop to this centreline point, x right and z forward
        if (frame === 0) { // road frame: this stretch is taken as straight round the prop
          if (Math.abs(along[k - 1] + t - anchorS - a) > 0.5) continue;
          dx = -c;
          dz = 0;
        } else {
          dx = q0[0] + (q1[0] - q0[0]) * u - a;
          dz = q0[1] + (q1[1] - q0[1]) * u - c;
        }
        clear = Math.min(clear, footprintDist(parts, scale, dx * cos - dz * sin, dx * sin + dz * cos, p.headroom) - halfW);
      }
    }
    if (clear < p.roadClear[type]) errs.push(`recipe ${i} ${r.name}: prop ${prop} stands ${clear.toFixed(2)} m from the carriageway edge`);
  }
}

// Author-time check; runtime logic then trusts balance completely. Throws with every problem found.
export function validate(b) {
  const errs = [];
  const t = b.terrain;
  for (const [name, n] of [['road.cap', b.road.cap], ['road.nodeCap', b.road.nodeCap], ['road.instCap', b.road.instCap],
    ['walls.chunks', b.walls.chunks], ['props.cap', b.props.cap], ['props.pendingCap', b.props.pendingCap],
    ['props.wireCap', b.props.wireCap], ['props.padCap', b.props.padCap], ['features.cap', b.features.cap],
    ['features.vegCap', b.features.vegCap], ['features.moodCap', b.features.moodCap], ['features.paintCap', b.features.paintCap], ['camera.keyCap', b.camera.keyCap],
    ['terrain.nearSize', t.nearSize], ['terrain.farSize', t.farSize]]) {
    if (!isPow2(n)) errs.push(`${name} must be a power of two`);
  }
  if (t.blockTexels * 32 !== t.nearSize) errs.push('near window must be 32 blocks wide');
  if (t.farBlockTexels * 16 !== t.farSize) errs.push('far window must be 16 blocks wide');
  if (t.rebaseDist % (t.nearSize * t.texel) !== 0) errs.push('rebaseDist must be a multiple of the near window');
  if (t.rebaseDist * 2 !== t.farSize * t.farTexel) errs.push('rebaseDist must be half the far window');
  if (b.road.step !== 2) errs.push('road.step must be 2');
  if (b.road.ahead < 1900) errs.push('road.ahead must be at least 1900');
  if (b.road.cap * b.road.step < b.road.ahead + b.road.behind + 4000) errs.push('road ring too small');
  if (b.trees.perBlock !== TREES_PER_BLOCK) errs.push('trees.perBlock must match TREES_PER_BLOCK');
  // road distances are only known up to conformReach
  if (!(b.trees.farDist < t.conformReach)) errs.push('trees.farDist must be below terrain.conformReach');
  if (b.trees.cells ** 2 > b.trees.perBlock || !(b.trees.farCells > 0 && b.trees.farCells <= b.trees.cells)) errs.push('trees grid does not fit a block');
  if (b.walls.height.length !== WALL_STYLE_COUNT) errs.push('walls.height needs one entry per style');
  if (!(b.walls.limitSlope > 0 && b.walls.limitSlope <= 0.5)) errs.push('walls.limitSlope must be a gentle slope');
  if (b.walls.maxStones < 1280) errs.push('walls.maxStones too small for two tall walls');
  if (b.props.padRadius.length !== PROP_COUNT) errs.push('props.padRadius needs one entry per prop type');
  if (['sunkRadius', 'backdropClear', 'roadClear'].some((k) => b.props[k].length !== PROP_COUNT)) errs.push('props.sunkRadius, backdropClear and roadClear need one entry per prop type');
  if (b.treeMixes.length !== MIX_COUNT || b.treeMixes.some((m) => m.length !== TREE_COUNT)) errs.push('treeMixes shape');
  if (b.recipes.length !== RC_COUNT) errs.push('recipes must match the RC_ ids');
  if (b.weights.length !== b.recipes.length || b.weights.some((w) => !(w >= 0))) errs.push('weights');
  if (b.weights.filter((w) => w > 0).length < 2) errs.push('need two weighted recipes to avoid repeats');
  if (!b.prologue.length || b.prologue.some((r) => !(r >= 0 && r < b.recipes.length && r !== RC_LINK))) errs.push('prologue');
  if (b.prologueHeadingDeg.length !== b.prologue.length) errs.push('prologueHeadingDeg length');
  if (b.prologueLinkMin.length !== b.prologue.length) errs.push('prologueLinkMin length');
  const way = b.prologueDetour;
  if (!(way.entry > 0 && way.entry < b.prologue.length && b.prologueLinkMin[way.entry] > 0 && way.radius >= b.road.minRadius
    && Math.abs(way.headings[0]) + Math.abs(way.out) <= b.road.maxHeadingDeg
    && Math.abs(way.headings[1]) + Math.abs(way.swing) <= b.road.maxHeadingDeg
    && way.tail >= 0 && way.lift >= 0 && way.liftSkew > 0)) errs.push('prologueDetour');
  validateScenery(b.detourDress, (msg) => errs.push(`detourDress: ${msg}`));
  for (const table of [b.moods, b.filmMoods]) {
    if (table.length !== MOOD_COUNT || table.some((m) => !m.every(Number.isFinite))) errs.push('moods need one finite row each');
  }
  if (b.autopilot.cruise.length !== MOOD_COUNT) errs.push('autopilot.cruise needs one speed per mood');
  if (b.particleKinds.length !== PK_COUNT || b.particleKinds.some((k) => k.length !== 6)) errs.push('particleKinds shape');
  if (b.flock.count > b.birds) errs.push('flock larger than the bird arrays');
  if (b.render.rainBox.length !== 3 || !(b.render.rainDrops >= 0 && b.render.rainShutter > 0)) errs.push('rain settings');
  // every class of device is held to the rules of the full one
  for (const tier of [0, TIER_PHONE, TIER_LOW]) {
    const d = forTier(b, tier), q = d.quality, x = d.textures;
    if (q.preset.length !== QUALITY_AUTO || !q.steps.length || q.steps.some((v, i) => !(v > 0 && v <= 1) || (i && v <= q.steps[i - 1]))) errs.push(`quality scales, tier ${tier}`);
    if (![x.material, x.foliage, x.impostor, x.vegMap, d.render.shadowSize].every((n) => isPow2(n) && n <= 4096)) errs.push(`texture sizes, tier ${tier}`);
    if (!(d.understorey.count >= 0 && d.understorey.count <= 4)) errs.push(`understorey.count, tier ${tier}`);
  }
  const q = b.quality;
  if (!(q.downAbove > q.upBelow && q.window > 0 && q.holdMax >= q.holdMin)) errs.push('quality thresholds');
  for (const table of [b.sound.filmGear, b.sound.filmThunder, b.sound.filmRain, b.sound.filmEngine, b.sound.filmWind]) {
    if (table.length !== b.film.shots.length || table.some((v) => !(v >= 0))) errs.push('sound film tables');
  }
  if (b.sound.filmGear.some((g) => !(g >= 1 && g <= b.car.gearTop.length))) errs.push('sound film gears');
  if (b.render.looseWhip.length !== b.film.shots.length) errs.push('looseWhip needs one entry per film shot');
  const g = b.meadow.blades;
  if (!(g.bands.includes(g.tall) && g.bands.at(-1) === g.tallFar && g.tallFar < g.tall && g.tallEnd > g.end)) errs.push('meadow tall blades');
  const bolt = b.lightning;
  if ((bolt.mainSegments + 5 * bolt.branchSegments) * 2 > b.boltPoints) errs.push('boltPoints too small');
  for (let i = 0; i < b.film.shots.length; i++) {
    const s = b.film.shots[i];
    if (s.keys.length !== (s.frames - s.duplicates.length) * 13 || s.motion.length * 13 !== s.keys.length * 3 || s.lean.length * 13 !== s.keys.length * 2) errs.push(`film shot ${i}: keys do not match the frame count`);
    if (s.events.length % 5 !== 0 || (s.birds && s.birds.n > b.birds) || s.bolt.length > b.boltPoints * 1.5) errs.push(`film shot ${i}: data shape`);
  }
  for (let i = 0; i < b.recipes.length; i++) checkRecipe(b, b.recipes[i], i, errs);
  if (!errs.length) for (let i = 0; i < b.recipes.length; i++) if (i !== RC_LINK) checkPropsOffRoad(b, b.recipes[i], i, errs);
  if (!errs.length) checkPrologueHeadings(b, errs);
  if (errs.length) throw new Error('balance invalid:\n' + errs.join('\n'));
}
