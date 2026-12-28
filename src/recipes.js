// Authored road recipes. Data only; task 4 replaces A-E with measured layouts.
//
// Anchor frame: origin = a point on the road, x right, z forward, y absolute metres.
//   road     [x, z, y, halfW, bankL, bankR]  points 15-30 m apart, in driving order; one at (0,0).
//            bank = verge slope (rise/run), positive climbs away from the road.
//   keys     [s, mood, sunAzDeg, wet, puddle, dirt, laneDash, dry]  from anchor-relative s onwards.
//            sunAz is relative to the anchor heading. dry = golden grass bias.
//   grass    [longLeft, longRight]  -1 short .. 1 long
//   hills    [x, z, height, sigmaX, sigmaZ, rotDeg]
//   ridges   [x0, z0, height0, x1, z1, height1, width]   a crest line: the ground rises to these absolute
//            heights along it and falls away over `width` metres to either side (never lowers)
//   copyRidges, copyTrees  optional: ridges procedural copies use instead, and trees only copies get
//   basins   [x, z, radiusX, radiusZ, rotDeg, level, strength]   flattens the natural landform towards level
//   lakes    [x, z, radiusX, radiusZ, rotDeg]
//   streams  [x0, z0, x1, z1]   source to mouth
//   bridges  [s0, s1]  anchor-relative s; the road is a deck there and does not shape the ground
//   clears   [x, z, r, patches?] no woodland; a 4th value 1 keeps authored blob patches
//   blobs    [x, z, r, density, mix, treeScale?]
//   trees    [x, z, type, scale]
//   walls    [side, s0, s1, style]   side -1 left, 1 right; optionally followed by
//            offset0, offset1, height: metres beyond the road edge at s0 and s1
//   fences   [side, s0, s1, offset?]
//   props    [type, frame, a, b, yawDeg, scale, dy?, height?]   frame 0: (s, lateral), 1: (x, z); dy lifts it,
//            height is a factor on what stands below balance.props.stretch (a lower post or pillar)
//   lines    [x0, z0, x1, z1, height, style]   optional: field walls away from the road
//   paint    [x, z, rx, rz, rotDeg, kind, strength]   optional: ellipses painted on the land, rz along
//            the heading rotDeg and rx across it: pools of sun, dark hollows, bare earth (PAINT_*)
//            A negative dy brings the top down to the measured height: under a building or the gate the
//            ground is cut instead (balance.props.sunkRadius), other props sink (copies by 0.1 m at most).
//   procMoods [mood, weight]    choices for procedural copies
//   cam      [s, behind, up, lateral, yawDeg, pitchDeg, vfovDeg]  the cinematic camera from anchor-relative
//            s onwards, relative to the car in a road-aligned frame. up and pitch are for a level road:
//            the camera adds the slope. Lateral and yaw are right positive (mirrored with the recipe).
//            A to E come from the camera solve of the mockup shots.
//   waterClear [min, max]       optional: height of the lowest road point above water in procedural copies

import {
  MOOD_DAWN as DAWN, MOOD_GREY as GREY, MOOD_STORM as STORM, MOOD_RAIN as RAIN, MOOD_SUNRISE as SUNRISE,
  TREE_OAK as OAK, TREE_BIRCH as BIRCH, TREE_SPRUCE as SPRUCE, TREE_JUNIPER as JUNIPER, TREE_GORSE as GORSE, TREE_HAWTHORN as HAWTHORN,
  MIX_BROADLEAF, MIX_CONIFER, MIX_SCRUB, MIX_BIRCH, MIX_OAK, MIX_MIXED,
  WALL_RUBBLE, WALL_RUBBLE_TALL, WALL_RUBBLE_LOW, WALL_RUBBLE_DARK, WALL_PARAPET,
  PROP_SIGN_BUMP, PROP_SIGN_BEND, PROP_SIGN_CHIPPINGS, PROP_MARKER_POST, PROP_GATE, PROP_RUIN, PROP_TURBINE,
  PROP_HOUSE_A, PROP_HOUSE_B, PROP_POLE, PROP_POLE_LAMP, PROP_POSTBOX, PROP_VILLAGE_SIGN, PROP_BALE, PROP_ROCK, PROP_PILLAR, PROP_DISH,
  PROP_CHURNS, PROP_SHED, PROP_JETTY, PROP_BOARDS, PROP_PLATE_POST, PROP_STAY,
  FRAME_ROAD as R, FRAME_ANCHOR as AF,
  PAINT_SUN as SUN, PAINT_SHADE as SHADE, PAINT_EARTH as EARTH, PAINT_LUSH as LUSH,
} from './enums.js';

const L = -1, RT = 1;

export const recipes = [
  { // 0: scene A, dawn bend above a lake (shot 1)
    name: 'A_DAWN',
    road: [
      [1.1, -24.1, 53.6, 2.34, 0.2, -0.3], [0.1, -12, 51.9, 2.33, 0.2, -0.3], [0, 0.2, 50, 2.33, 0.2, -0.3],
      [-0.4, 12.5, 48.3, 2.33, 0.2, -0.3], [-3.7, 24.3, 47.2, 2.43, 0.2, -0.3],
      [-8.6, 33.6, 46.2, 2.11, 0.2, -0.3], [-18.3, 42.4, 45.6, 2.36, 0.2, -0.3],
      [-29, 48.5, 45.5, 2.4, 0.2, -0.3], [-40.2, 52.1, 45.4, 2.41, 0.2, -0.3],
      [-51.5, 53.5, 44.8, 2.41, 0.2, -0.3], [-62.4, 53.8, 43.8, 2.4, 0.2, -0.3],
      [-73, 54.5, 42.2, 2.4, 0.2, -0.3], [-83.6, 54.6, 40.5, 2.4, 0.2, -0.3],
    ],
    keys: [[-200, DAWN, 60, 0.9, 0.7, 0.2, 0, 0.75]],
    grass: [0.3, 0.8],
    hills: [],
    ridges: [
      [-561.5, -199.4, 68.1, -588.5, -98.4, 68.1, 260], [-588.5, -98.4, 68.1, -597.5, 5.6, 59.8, 260],
      [-597.5, 5.6, 59.8, -588.5, 109.6, 52.7, 260], [-588.5, 109.6, 52.7, -561.5, 210.6, 80.3, 260],
      [-561.5, 210.6, 80.3, -517, 305.6, 74.3, 260], [-517, 305.6, 74.3, -457, 391.1, 82.5, 260],
      [-457, 391.1, 82.5, -383, 465.1, 92, 260], [-383, 465.1, 92, -297.5, 525.1, 100, 220],
      // from here the dark middle ridge comes down to the lake, the far hills showing over it
      [-297.5, 525.1, 100, -202.5, 569.6, 100, 190], [-202.5, 569.6, 100, -101.5, 596.6, 80, 170],
      [-101.5, 596.6, 80, -5, 590, 52, 150], [-5, 590, 52, 100, 560, 24, 120],
      // low distant land beyond the lake on the right
      [120, 760, 30, 330, 720, 48, 220], [330, 720, 48, 540, 560, 46, 220],
      // a wooded rise on the near shore, dark against the pale water
      [150, 140, 26, 100, 172, 19, 34], [100, 172, 19, 68, 196, 3, 22],
      [-14, -40, 53, -13, -8, 51.4, 26],
      [-13, -8, 51.4, -17, 16, 50.6, 26], [-17, 16, 50.6, -34, 36, 48, 26], [-34, 36, 48, -70, 32, 46.4, 26],
      [-70, 32, 46.4, -130, 30, 44, 26],
      // the shoulder the turbines and the far ruin stand on (the link road goes round it)
      [-450, 105, 61.1, -446.8, 122.8, 61.6, 34], [-446.8, 122.8, 61.6, -441.6, 146, 62.3, 34], [-441.6, 146, 62.3, -411.6, 164, 60.2, 34],
      // two wooded spurs across the valley: their crests stand out of the mist, below the far skyline
      [-330, 390, 78, -190, 430, 62, 120], [-190, 430, 62, -60, 436, 50, 110], [-60, 436, 50, 40, 455, 34, 100],
      [40, 455, 34, 130, 490, 12, 90],
      [-260, 170, 34, -150, 232, 31, 75], [-150, 232, 31, -60, 262, 24, 65], [-60, 262, 24, 0, 300, 9, 55],
    ],
    // the higher land the scene had before it was fitted under the film camera: the drive's copies keep it
    copyRidges: [
      [-561.5, -199.4, 68.1, -588.5, -98.4, 68.1, 260], [-588.5, -98.4, 68.1, -597.5, 5.6, 59.8, 260],
      [-597.5, 5.6, 59.8, -588.5, 109.6, 52.7, 260], [-588.5, 109.6, 52.7, -561.5, 210.6, 80.3, 260],
      [-561.5, 210.6, 80.3, -517, 305.6, 74.3, 260], [-517, 305.6, 74.3, -457, 391.1, 82.5, 260],
      [-457, 391.1, 82.5, -383, 465.1, 100.1, 260], [-383, 465.1, 100.1, -297.5, 525.1, 110.3, 260],
      [-297.5, 525.1, 110.3, -202.5, 569.6, 129.9, 260], [-202.5, 569.6, 129.9, -101.5, 596.6, 124.6, 260],
      [-101.5, 596.6, 124.6, 2.5, 605.6, 116, 260], [2.5, 605.6, 116, 106.5, 596.6, 115.8, 260],
      [106.5, 596.6, 115.8, 207.5, 569.6, 105.8, 260], [207.5, 569.6, 105.8, 302.5, 525.1, 86.9, 260],
      [302.5, 525.1, 86.9, 388, 465.1, 84.5, 260], [-14, -40, 55, -13, -8, 54, 26],
      [-13, -8, 54, -17, 16, 53.6, 26], [-17, 16, 53.6, -34, 36, 49.4, 26], [-34, 36, 49.4, -70, 32, 47, 26],
      [-70, 32, 47, -130, 30, 44, 26],
      // the shoulder the turbines and the far ruin stand on (the link road goes round it)
      [-450, 105, 61.1, -446.8, 122.8, 61.6, 34], [-446.8, 122.8, 61.6, -441.6, 146, 62.3, 34], [-441.6, 146, 62.3, -411.6, 164, 60.2, 34],
      // two wooded spurs across the valley: their crests stand out of the mist, below the far skyline
      [-330, 390, 78, -190, 430, 62, 120], [-190, 430, 62, -60, 436, 50, 110], [-60, 436, 50, 40, 455, 34, 100],
      [40, 455, 34, 130, 490, 12, 90],
      [-260, 170, 34, -150, 232, 31, 75], [-150, 232, 31, -60, 262, 24, 65], [-60, 262, 24, 0, 300, 9, 55],
    ],
    basins: [
      [120, 330, 420, 330, 0, 1.6, 0.93], [-80, 620, 620, 380, 0, 8, 0.85], [-520, 180, 420, 420, 0, 18, 0.8],
    ],
    lakes: [[119.5, 333.9, 147.3, 68.6, -39.6]],
    streams: [],
    bridges: [],
    clears: [[-60, 150, 500, 1], [60, 90, 45], [-409, 146, 18], [-445, 107, 30]],
    blobs: [
      [-20, 33, 8, 0.9, MIX_SCRUB, 0.42], [-70, 45, 26, 0.5, MIX_SCRUB, 0.42],
      [190, 250, 45, 0.9, MIX_BROADLEAF], [240, 320, 60, 0.9, MIX_BROADLEAF],
      // small crowns on the spurs: a ragged wooded edge at this distance, not a row of spikes
      [-330, 420, 90, 0.8, MIX_BROADLEAF, 0.55], [-150, 800, 120, 0.7, MIX_MIXED],
      [-190, 430, 55, 0.9, MIX_BROADLEAF, 0.6], [-90, 440, 45, 0.9, MIX_MIXED, 0.5], [0, 450, 45, 0.85, MIX_BROADLEAF, 0.6],
      [90, 480, 40, 0.8, MIX_BROADLEAF, 0.6], [-150, 232, 36, 0.85, MIX_MIXED, 0.8], [-70, 262, 30, 0.8, MIX_BROADLEAF, 0.7],
      [-20, 33, 5, 0.85, MIX_SCRUB, 0.42], [-21, 34, 5, 0.85, MIX_SCRUB, 0.42],
      [-22, 35, 5, 0.85, MIX_SCRUB, 0.42],
      // the dark wooded ridge: its ragged crown edge is the middle layer of the view
      [-500, 322, 46, 1, MIX_BROADLEAF, 0.55], [-462, 384, 50, 1, MIX_MIXED, 0.6], [-424, 424, 50, 1, MIX_BROADLEAF, 0.55],
      [-384, 462, 52, 1, MIX_MIXED, 0.6], [-342, 493, 50, 1, MIX_BROADLEAF, 0.55], [-297, 522, 46, 1, MIX_MIXED, 0.55],
      [-250, 546, 42, 1, MIX_BROADLEAF, 0.5], [-520, 270, 50, 1, MIX_BROADLEAF, 0.55],
      // the wooded rise in front of the lake
      [134, 150, 24, 1, MIX_BROADLEAF, 0.75], [105, 168, 18, 1, MIX_BROADLEAF, 0.7], [85, 184, 13, 1, MIX_BROADLEAF, 0.55],
      // woods on the far shore for the lake to mirror
      [-30, 350, 20, 0.95, MIX_CONIFER, 0.8], [10, 426, 22, 0.95, MIX_CONIFER, 0.85],
    ],
    trees: [
      [-242.1, 554.9, SPRUCE, 0.52], [-230.2, 556.5, SPRUCE, 0.52], [-223.8, 556, SPRUCE, 0.51],
      [-221.4, 565.5, SPRUCE, 0.42], [-208.7, 564.6, SPRUCE, 0.41], [-204.2, 569, SPRUCE, 0.44],
      [-200.4, 575.5, SPRUCE, 0.5], [-193.8, 573.9, SPRUCE, 0.55], [-175.6, 573.8, SPRUCE, 0.43],
      [-171.3, 579.6, SPRUCE, 0.51], [-166.3, 582.8, SPRUCE, 0.43], [-132, 588, SPRUCE, 0.52],
      [-126.9, 591.6, SPRUCE, 0.51], [-121.5, 594.1, SPRUCE, 0.49], [-114.8, 589.9, SPRUCE, 0.44],
      [-110, 595.1, SPRUCE, 0.52], [-104, 594.7, SPRUCE, 0.45], [-466.8, 372.3, SPRUCE, 0.4],
      [-458.1, 397.6, SPRUCE, 0.45], [-449.8, 401.5, SPRUCE, 0.46], [86.5, 603.5, SPRUCE, 0.47],
      [94.7, 594.8, SPRUCE, 0.51], [105.4, 601.3, SPRUCE, 0.53], [122.5, 590.4, SPRUCE, 0.53],
      [142.4, 593, SPRUCE, 0.46], [-575.1, 184.4, SPRUCE, 0.46], [-564.8, 198.8, SPRUCE, 0.43],
      // the solid wooded mass of the near spur
      // taller scrub on the bank top: the skyline left of the road as the car turns under it
      [-36, 29, HAWTHORN, 0.55], [-41, 31.5, JUNIPER, 1.0], [-46, 29.5, HAWTHORN, 0.7],
      [-49, 34.5, HAWTHORN, 0.85], [-53, 31, HAWTHORN, 0.85], [-58, 29.5, JUNIPER, 1.2], [-64, 32, HAWTHORN, 0.8],
      [146.8, 133.7, HAWTHORN, 1.74], [139.8, 142.3, OAK, 1.01], [137.0, 143.4, OAK, 0.85], [141.2, 137.1, HAWTHORN, 1.29],
      [138.5, 152.3, OAK, 0.86], [132.4, 150.4, OAK, 1.20], [136.2, 147.8, HAWTHORN, 1.78], [124.2, 157.8, OAK, 0.89],
      [123.4, 146.0, OAK, 0.88], [133.0, 148.8, HAWTHORN, 1.45], [127.2, 153.9, OAK, 0.94], [114.4, 149.9, OAK, 0.79],
      [122.9, 158.1, HAWTHORN, 1.22], [118.7, 160.2, OAK, 0.79], [119.9, 166.2, OAK, 0.76], [113.5, 164.7, HAWTHORN, 1.45],
      [113.7, 162.0, OAK, 0.98], [100.2, 166.0, OAK, 0.89], [98.3, 168.9, HAWTHORN, 0.94], [105.0, 175.5, OAK, 0.79],
      [106.3, 169.0, OAK, 0.81], [99.2, 175.3, HAWTHORN, 1.07], [101.5, 183.5, OAK, 0.70], [96.2, 169.2, OAK, 0.75],
      [93.7, 187.6, HAWTHORN, 1.15], [85.1, 178.2, OAK, 0.71], [78.3, 181.2, OAK, 0.55], [77.8, 175.5, HAWTHORN, 1.05],
      [75.9, 180.5, OAK, 0.58], [87.2, 179.1, OAK, 0.58], [79.3, 195.1, HAWTHORN, 0.98], [82.8, 185.8, OAK, 0.54],
      [71.6, 198.3, OAK, 0.64], [65.7, 187.2, HAWTHORN, 0.70],
      // the cypress clump on the far summit and the lone round trees beside the knoll (film's far hill)
      [-500, 1402, SPRUCE, 1.1], [-486, 1408, SPRUCE, 1.5], [-474, 1411, SPRUCE, 1.7], [-462, 1414, SPRUCE, 1.6],
      [-450, 1416, SPRUCE, 1.2], [-434, 1420, SPRUCE, 0.9], [300, 1457, OAK, 1.4], [352, 1448, OAK, 1.3],
      // the ragged two-leader bush that stands against the valley, and the dark round one before it
      [-12.35, 20.9, JUNIPER, 1.37], [-11.9, 22.3, JUNIPER, 1.0], [-12.6, 20.4, HAWTHORN, 0.4],
      [-11.1, 12.2, HAWTHORN, 0.36], [-11.8, 13.1, JUNIPER, 0.62], [-10.6, 11.2, GORSE, 0.8],
      // the belt of small ragged shrubs along the top of the bank
      [-14.3, 23.2, JUNIPER, 0.38], [-15.4, 24.4, HAWTHORN, 0.31], [-16.2, 26.3, JUNIPER, 0.55],
      [-17, 28, HAWTHORN, 0.31], [-17.6, 29.8, JUNIPER, 0.4], [-18.7, 31.3, GORSE, 0.5],
      [-24, 39, HAWTHORN, 0.34], [-19.4, 33, JUNIPER, 0.68], [-20.2, 33.7, GORSE, 0.81],
      [-22.1, 34.5, HAWTHORN, 0.34], [-23.6, 37.2, JUNIPER, 1.08],
      [-25.5, 38.7, JUNIPER, 0.78], [-28.3, 41.1, HAWTHORN, 0.34], [-21.3, 31.8, JUNIPER, 0.5],
      [-15.5, 21.8, GORSE, 0.56], [-19.8, 28.4, HAWTHORN, 0.31], [-26.8, 36.2, JUNIPER, 0.53],
      [-22.9, 35.6, HAWTHORN, 0.31], [-26.4, 39.9, JUNIPER, 0.62],
    ],
    walls: [
      [RT, -24, 4, WALL_RUBBLE_TALL, 1.3, 1.9, 1.35], [RT, 4, 20, WALL_RUBBLE_TALL, 1.9, 1.9, 1.35],
      [RT, 20, 40, WALL_RUBBLE_TALL, 1.9, 1.7, 1.35], [RT, 40, 75, WALL_RUBBLE_TALL, 1.7, 1.2, 1.35],
      [RT, 75, 112, WALL_RUBBLE_TALL, 1.2, 1.2, 1.35],
    ],
    fences: [],
    props: [
      [PROP_RUIN, AF, -411.6, 164, 20, 0.5, 5.3], [PROP_TURBINE, AF, -449.5, 107.6, 70, 0.3, -0.1],
      [PROP_TURBINE, AF, -446.8, 122.8, 70, 0.3, -0.1], [PROP_TURBINE, AF, -441.6, 146, 70, 0.3, -0.1],
      [PROP_ROCK, AF, -6.4, 18.9, 20, 1.2], [PROP_ROCK, AF, -10.4, 29.4, 70, 0.8],
    ],
    // the low sun rakes the meadow beyond the wall and the middle ridge stands in its own shade
    paint: [
      [9, 14, 6, 12, -15, SUN, 0.8], [30, 62, 14, 22, -40, SUN, 0.7], [15, -4, 6, 10, 0, SUN, 0.6],
      // fresh growth below the wall, bright where the sun comes through it
      [3, 36, 5, 10, -38, LUSH, 1], [8, 27, 4, 8, -30, LUSH, 0.85],
      [-330, 500, 170, 80, 35, SHADE, 0.75], [-120, 570, 170, 60, 0, SHADE, 0.7], [30, 560, 90, 45, -20, SHADE, 0.6],
      [150, 160, 110, 50, -30, SHADE, 0.6],
    ],
    cam: [
      [-190, 10, 3.6, 3, -5, -6, 50], [-90, 11.5, 4, 4, -5, -7, 49], [0, 13.5, 4.2, 4.9, -6.6, -6.1, 47.9],
      [8, 13.2, 3.9, 5.1, -9.6, -4.9, 47.9], [17.6, 12.7, 3.6, 4.3, -8.6, -5.4, 47.9],
      [25.4, 10.7, 3.1, 4.6, -14, -4, 47.9], [33.6, 9.2, 2.5, 4.5, -16.8, -2.9, 47.9],
      [43.6, 8.3, 2.3, 4, -16.9, -2.8, 47.9], [110, 9, 2.6, 1.5, -6, -4, 50],
    ],
    procMoods: [[DAWN, 3], [GREY, 1], [SUNRISE, 1]],
  },
  { // 1: scenes B and C (shots 2 and 3): lakeside descent, bridge, climb past a domed hill to the ruin
    name: 'B_LAKE_BRIDGE',
    waterClear: [2.5, 5.9], // copies: the deck, its lowest point, stays this far above the water
    road: [
      // z 16..181 is fitted to the matched edges and the film car's wheels: points every 6 m or so from z 87
      [9, -30.1, 32.9, 3.12, -0.1, -0.1], [5.7, -17.9, 30.4, 3.21, -0.1, -0.1],
      [2, -5.8, 27.9, 3.63, -0.1, -0.3], [0.4, 0, 26.8, 3.75, -0.12, -0.4],
      [-2.3, 7.4, 25.3, 3.9, -0.12, -0.42], [-9.87, 16, 23.32, 2.78, -0.12, -0.42],
      [-16.74, 24.3, 21.26, 2.49, 0.45, -0.4], [-25.99, 34.6, 19.04, 2.53, 0.45, -0.4],
      [-34.31, 44.6, 16.68, 2.57, 0.45, -0.4], [-42.33, 54.7, 14.26, 2.59, 0.45, -0.4],
      [-51, 64.4, 11.81, 2.59, 0.45, -0.4], [-57.47, 75.3, 9.55, 2.52, 0.45, -0.4],
      [-57.76, 87.7, 8.06, 2.44, -0.1, -0.1], [-58.02, 99.7, 7.47, 2.4, -0.1, -0.1],
      [-57.72, 106.7, 6.42, 2.6, -0.1, -0.1], [-57.61, 113.2, 5.37, 2.8, -0.1, -0.1],
      [-58.44, 118.6, 4.6, 2.87, -0.05, -0.05], [-59.02, 125.2, 3.88, 2.95, 0, 0],
      [-59.47, 132.6, 3.55, 3.03, 0, 0], [-59.06, 137.6, 3.57, 3.02, 0, 0],
      [-59.94, 144.5, 3.1, 2.69, 0.05, 0.04], [-60.64, 149.3, 2.54, 2.43, 0.1, 0.08],
      [-61.76, 156.4, 1.84, 2.7, 0.1, 0.08], [-62.92, 161.2, 1.43, 3.12, 0.1, 0.08],
      [-66.25, 167.3, 1.68, 3.2, 0.1, 0.08], [-69.97, 172.2, 2.52, 3.01, 0.1, 0.08],
      [-80.33, 177.8, 5.09, 2.69, 0.1, 0.08], [-93.73, 181.4, 7.96, 2.6, 0.1, 0.08],
      [-106.4, 185.6, 10.4, 2.57, 0.1, 0.08], [-116.2, 192.4, 12.4, 2.58, 0.1, 0.08],
      [-125.1, 201.1, 14.1, 2.58, 0.1, 0.08], [-134.4, 209.4, 15.5, 2.59, 0.1, 0.08],
      [-144, 217.4, 16.9, 2.59, 0.1, 0.08], [-151.1, 227.6, 18.4, 2.6, 0.1, 0.08],
      [-154, 239.3, 19.9, 2.6, -0.15, 0.3], [-154.2, 251.7, 21.6, 2.6, -0.15, 0.3],
      [-155.4, 264.2, 23.4, 2.6, -0.15, 0.3], [-157, 276.6, 25.3, 2.6, -0.15, 0.3],
      [-159.2, 288.7, 27.4, 2.6, -0.15, 0.3], [-162.7, 300.8, 29.7, 2.6, -0.15, 0.3],
      [-166.2, 312.8, 32.1, 2.6, -0.15, 0.3], [-170.1, 324.7, 34.6, 2.6, -0.15, 0.3],
      [-176.7, 335.3, 37, 2.6, -0.15, 0.3], [-183.7, 345.6, 39.5, 2.6, -0.15, 0.3],
      [-190.6, 356, 41.9, 2.6, -0.15, 0.3], [-197.7, 366.3, 44.1, 2.6, -0.15, 0.3],
      [-206.8, 374.6, 46.2, 2.6, -0.15, 0.3], [-217, 381.8, 48.1, 2.6, -0.15, 0.3],
      [-225.8, 387.7, 49.8, 2.6, -0.15, 0.3], [-233.4, 393, 51.4, 2.6, -0.15, 0.3],
    ],
    keys: [[-80, GREY, 125, 0.05, 0, 0.5, 0, 0.18], [113, STORM, 110, 0.85, 0.35, 0.2, 0, 0.55],
      // past the bridge the climb is a broken gravel track
      [156, STORM, 110, 0.55, 0.15, 0.65, 0, 0.55]],
    grass: [-0.1, -0.1],
    hills: [[-134, 468, -4, 20, 13, 0]], // the crest dips so the engine house stands clear of it
    ridges: [
      [-699.9, 59.7, 62, -678.4, 179.7, 62, 325], [-678.4, 179.7, 62, -636.9, 294.7, 62.4, 325],
      [-636.9, 294.7, 62.4, -575.9, 400.2, 27.1, 325], [-575.9, 400.2, 27.1, -497.4, 493.7, 50, 325],
      [-497.4, 493.7, 50, -403.9, 572.2, 62, 325], [-403.9, 572.2, 62, -298.4, 633.2, 80, 325],
      [-330, 430, 52, -250, 465, 100, 140], [-250, 465, 100, -175, 478, 93.9, 160],
      [-175, 478, 93.9, -122, 485, 83.4, 170], [-122, 485, 83.4, -60, 480, 77.5, 170],
      [-60, 480, 77.5, 0, 470, 83.3, 170], [0, 470, 83.3, 35, 452, 92.4, 170],
      [35, 452, 76.9, 75, 420, 78, 120], [75, 420, 78, 130, 380, 80.6, 120],
      [130, 380, 80.6, 190, 330, 95.6, 120], [190, 330, 95.6, 240, 270, 77.5, 120],
      [240, 270, 77.5, 265, 200, 77.5, 120], [-150, 235, 16.5, -120, 245, 24.7, 60],
      [-120, 245, 24.7, -90, 252, 29.7, 60], [-90, 252, 29.7, -60, 258, 31.6, 60],
      [-60, 258, 31.6, -30, 256, 26.7, 60], [-30, 256, 26.7, 0, 248, 27.7, 60],
      [0, 248, 27.7, 30, 236, 27.7, 60], [-27, -45, 41, -32, -8, 36, 32], [-32, -8, 36, -48, 30, 27.3, 32],
      [-48, 30, 27.3, -66, 60, 21, 32], [-66, 60, 21, -88, 88, 17, 32], [-88, 88, 17, -118, 112, 18, 32],
      [-118, 112, 18, -160, 135, 23, 32], [-160, 135, 23, -240, 200, 29, 45],
    ],
    basins: [
      [60, 140, 190, 150, 0, 2.5, 0.92], [-160, 170, 130, 130, 0, 2, 0.93], [-90, 330, 150, 110, 0, 18, 0.6],
      [230, 250, 140, 140, 0, 8, 0.7], [-330, 330, 130, 120, 0, 18, 0.85],
      [64, 20, 42, 52, 0, 1, 0.92],
    ],
    lakes: [[190.4, 42.9, 201.2, 58.6, 27.3], [-2.9, 152.6, 46.2, 17.8, -29.5]],
    streams: [[-190, 118, -30, 138]],
    bridges: [[140, 162]],
    clears: [[-60, 220, 700, 1], [-45, 255, 45], [-30, 40, 30], [-130, 476, 30], [-30, 462, 45], [20, 90, 40]],
    blobs: [
      [-72, 70, 15, 0.8, MIX_BROADLEAF, 0.8], [-125, 160, 30, 0.9, MIX_OAK, 0.42],
      [-118, 260, 26, 0.8, MIX_MIXED, 0.42], [-190, 300, 55, 0.9, MIX_MIXED, 0.42],
      [75, 250, 45, 0.9, MIX_MIXED], [150, 290, 70, 0.9, MIX_CONIFER, 0.54],
      [260, 130, 40, 0.8, MIX_BROADLEAF], [-260, 500, 65, 0.9, MIX_MIXED, 0.42], [4, 206, 13, 0.85, MIX_MIXED],
      [19, 208, 14, 0.85, MIX_MIXED], [30, 199, 12, 0.85, MIX_CONIFER], [9, 183, 12, 0.85, MIX_BROADLEAF],
      [-3, 180, 7, 0.85, MIX_BROADLEAF], [23, 185, 10, 0.85, MIX_OAK], [38, 224, 12, 0.85, MIX_CONIFER],
      [-173, 276, 10, 0.85, MIX_MIXED], [-160, 290, 12, 0.85, MIX_OAK], [-128, 270, 13, 0.85, MIX_MIXED, 0.78],
      [-120, 304, 12, 0.85, MIX_CONIFER], [-72, 92, 6, 0.85, MIX_BROADLEAF], [-86, 146, 11, 0.85, MIX_OAK],
      [-78, 154, 5, 0.85, MIX_MIXED, 0.7], [-76, 85, 5, 0.85, MIX_MIXED], [-74, 72, 5, 0.85, MIX_CONIFER],
      [-157, 140, 8, 0.85, MIX_CONIFER], [-162, 187, 7, 0.85, MIX_CONIFER], [31, 196, 19, 0.85, MIX_CONIFER],
      [64, 228, 22, 0.85, MIX_MIXED], [80, 204, 17, 0.85, MIX_MIXED], [10, 183, 12, 0.85, MIX_OAK],
      [-2, 184, 9, 0.85, MIX_BROADLEAF], [-151, 143, 11, 0.85, MIX_CONIFER], [-164, 135, 9, 0.85, MIX_CONIFER],
      [-70, 77, 5, 0.85, MIX_MIXED], [-90, 146, 10, 0.85, MIX_BROADLEAF],
      // the dense dark woods of the video: below the far road, up the hill, round the head of the lake
      [-116, 142, 28, 1.8, MIX_OAK, 0.95], [-158, 148, 34, 1.6, MIX_BROADLEAF, 0.95], [-138, 116, 22, 1.4, MIX_BROADLEAF, 0.9],
      [-228, 290, 42, 1.4, MIX_BROADLEAF, 0.9], [-285, 288, 46, 1.2, MIX_BROADLEAF, 0.8],
      [-201, 308, 14, 1.8, MIX_BROADLEAF, 0.8], [-183, 317, 15, 1.8, MIX_OAK, 0.8], [-167, 334, 14, 1.8, MIX_BROADLEAF, 0.8],
      [-148, 337, 13, 1.8, MIX_OAK, 0.7],
      [24, 207, 30, 1.8, MIX_BROADLEAF, 0.95], [4, 196, 18, 1.6, MIX_BROADLEAF, 0.8], [52, 213, 26, 1.6, MIX_OAK, 1],
      [66, 298, 30, 1.6, MIX_CONIFER, 0.8], [14, 372, 22, 1.8, MIX_CONIFER, 0.45], [40, 360, 28, 1.8, MIX_CONIFER, 0.45],
      [70, 340, 28, 1.8, MIX_CONIFER, 0.55], [96, 322, 30, 1.6, MIX_CONIFER, 1],
      // the spruce block on the skyline behind the near hill
      [-36, 403, 18, 1.6, MIX_CONIFER, 0.4], [-11, 402, 18, 1.6, MIX_CONIFER, 0.4],
    ],
    trees: [
      [-92.9, 137.7, OAK, 1.93], [-90.4, 145.2, BIRCH, 1.48], [-86.1, 152.9, OAK, 1.64],
      [-82.8, 159.5, OAK, 1.15], [-82.5, 147.1, OAK, 1.45], [-80.6, 142.2, BIRCH, 1.16],
      [-81.9, 151.2, OAK, 1.54], [-82.2, 155.7, OAK, 1.04], [-87, 194.9, BIRCH, 0.68],
      [-80.9, 158.1, OAK, 1.11], [-82.3, 161, OAK, 0.75], [-84.9, 161.2, SPRUCE, 0.76],
      [-93.1, 165.5, OAK, 0.79], [-102.4, 169.5, SPRUCE, 0.59], [-115.7, 177.4, SPRUCE, 0.63],
      [-22.7, 228.5, BIRCH, 1.17], [-26.9, 230.3, OAK, 1.26], [-18.9, 226.7, OAK, 1.06],
      [-66.9, 40.7, SPRUCE, 0.44], [-61.3, 40.6, OAK, 0.59], [-68.3, 48.2, BIRCH, 0.6],
      // the poplar on the lake shore by the approach, and bushes along the water
      // the near hill, a smooth grass dome: a dark bush at its crest and a clump in the hollow
      [-77, 234, JUNIPER, 0.9], [-67, 202, GORSE, 1.4], [-68, 195, GORSE, 1.5],
      [-18, 92, HAWTHORN, 0.55], [-21, 84, GORSE, 0.9], [-30, 100, HAWTHORN, 0.7],
      [-74.8, 56.4, OAK, 0.69], [-10, 85, BIRCH, 1.56], [-10.3, 85.4, BIRCH, 1.25], [-9.8, 84.8, BIRCH, 1.05], [-10, 85.1, JUNIPER, 4.2], [-246, 362, OAK, 0.9], [-241, 361, OAK, 0.75], [-29, 232, OAK, 1.2], [-7, 226, HAWTHORN, 1.1],
      [-77.2, 163.4, HAWTHORN, 0.72], [-80, 164.4, HAWTHORN, 0.6], [-83, 165, HAWTHORN, 0.5],
      [89.9, 408.2, SPRUCE, 0.69], [96.5, 400, SPRUCE, 0.61], [101.8, 394.7, SPRUCE, 0.57],
      [130.2, 382.3, SPRUCE, 0.46], [134.4, 384.2, SPRUCE, 0.52], [150.5, 364.8, SPRUCE, 0.42],
      [169.7, 353.7, SPRUCE, 1.06], [167.4, 352.9, SPRUCE, 0.57], [172.7, 339.3, SPRUCE, 1.09],
      [190.1, 336.5, SPRUCE, 1.25], [194, 329.1, SPRUCE, 1.18], [186.6, 322.2, SPRUCE, 1.12],
      [203.1, 300.2, SPRUCE, 1.25], [216.4, 303.5, SPRUCE, 0.98], [219.9, 286, SPRUCE, 0.96],
      [229.4, 282.6, SPRUCE, 1.11], [243.5, 278, SPRUCE, 0.92], [243.1, 269.7, SPRUCE, 0.91],
      [245.2, 247.9, SPRUCE, 1.08], [253.3, 243.7, SPRUCE, 1.06], [253.5, 225.3, SPRUCE, 1.22],
      [259.9, 205, SPRUCE, 1.12], [266.4, 208.3, SPRUCE, 1.08], [-25.4, 219.7, OAK, 1.53],
      [-35.1, 223.8, BIRCH, 0.69], [-151.4, 141.5, SPRUCE, 1.01], [-153.4, 138.6, SPRUCE, 0.94],
      [-35, 29.5, HAWTHORN, 0.4], [-36.5, 33, HAWTHORN, 0.4], [-36.3, 34.9, GORSE, 0.81],
      [-44.1, 46.3, GORSE, 1.19], [-24.1, 22.7, GORSE, 0.83],
      // the young pines along the top of the bank
      [-30, 20.5, JUNIPER, 0.8], [-33, 23.5, HAWTHORN, 0.4], [-36, 26.5, JUNIPER, 0.9], [-39, 29, SPRUCE, 0.13],
      [-43.5, 33, HAWTHORN, 0.46], [-45, 36, JUNIPER, 1.2], [-42, 38.5, JUNIPER, 0.9], [-38, 41, SPRUCE, 0.14],
      [-32, 36, JUNIPER, 0.9], [-29, 43, GORSE, 1.1],
    ],
    walls: [
      [RT, -31, 0, WALL_RUBBLE, 1.3, 1.2, 1.15], [RT, 0, 25, WALL_RUBBLE, 1.2, 1.35, 1.15],
      [RT, 25, 50, WALL_RUBBLE, 1.35, 0.8, 1.15], [RT, 50, 80, WALL_RUBBLE, 0.8, 0.8, 1.15],
      [RT, 80, 104, WALL_RUBBLE, 0.8, 1, 1.15], [RT, 104, 138, WALL_RUBBLE, 1, 0.6, 1.15],
      [L, -22, 0, WALL_RUBBLE_LOW, 1.3, 1.2, 0.6], [L, 0, 15, WALL_RUBBLE_LOW, 1.2, 1.8, 0.6],
      [L, 92, 105, WALL_RUBBLE, 2.4, 3.3, 1.15], [L, 105, 116, WALL_RUBBLE, 3.3, 4.9, 1.15],
      [L, 116, 122, WALL_RUBBLE, 4.9, 4.3, 0.99], [L, 122, 128, WALL_RUBBLE, 4.3, 3.2, 1.07],
      [L, 128, 134, WALL_RUBBLE, 3.2, 2.8, 1.22], [L, 134, 139, WALL_RUBBLE, 2.8, 2.2, 1.15],
      [L, 139, 150, WALL_PARAPET, 2.2, 0.5, 1.0], [L, 150, 163, WALL_PARAPET, 0.5, 0.2, 0.97],
      [RT, 139, 163, WALL_PARAPET, 0.35, 0.35, 1.05], [L, 163, 185, WALL_RUBBLE, 0.2, 0.2, 1.15],
      [L, 185, 200, WALL_RUBBLE, 0.2, 1, 1.15], [L, 200, 230, WALL_RUBBLE, 1, 1.2, 1.15],
      [L, 230, 300, WALL_RUBBLE, 1.2, 1.2, 1.15], [RT, 163, 170, WALL_RUBBLE, 0.8, 0.7, 0.99],
      // on up the far hill, where the video shows the road picked out by its walls
      [L, 300, 470, WALL_RUBBLE, 1.2, 1.2, 1.15], [RT, 260, 470, WALL_RUBBLE, 1, 1, 1.15],
      [RT, 170, 200, WALL_RUBBLE, 0.7, 0.8, 1.4], [RT, 200, 260, WALL_RUBBLE, 0.8, 1, 1.1],
    ],
    lines: [
      // the collapsing wall up the bank by the first bend, and field walls on the far hill
      [-34.6, 24.8, -32.2, 29, 0.85, WALL_RUBBLE],
      [-89.4, 225.3, -83, 250, 1.2, WALL_RUBBLE], [-83, 250, -97.8, 340.9, 1.2, WALL_RUBBLE],
      [-120, 213.9, -104.7, 213, 1.1, WALL_RUBBLE], [-22.8, 202.2, -8.9, 198.8, 1.1, WALL_RUBBLE],
      [-94.6, 217.6, -91.4, 224.7, 1.2, WALL_RUBBLE], [-91.4, 224.7, -87.2, 239.8, 1.2, WALL_RUBBLE],
      // the broken lower wall of the meadow, along the lake
      [12, 66, 22, 58, 0.8, WALL_RUBBLE_LOW], [23, 57, 34, 49, 0.7, WALL_RUBBLE_LOW],
      [37, 46, 47, 36, 0.8, WALL_RUBBLE_LOW], [48, 33, 55, 20, 0.6, WALL_RUBBLE_LOW], [57, 14, 61, 1, 0.8, WALL_RUBBLE_LOW],
    ],
    paint: [
      // the start of the descent: sun on the road, the meadow below the wall and patches of the bank
      [-3, 6, 9, 24, -22, SUN, 1], [-12, 24, 8, 16, -38, SUN, 0.4], [16, 32, 13, 34, -24, SUN, 0.85],
      [28, 62, 14, 22, -45, SUN, 0.7], [-23, 23, 6, 8, -30, SHADE, 0.45], [-25, 36, 6, 12, -30, SUN, 0.45],
      // bare soil and rock slabs in the bank above the ditch
      [-29, 19, 3, 8, -41, EARTH, 0.55], [-35, 27, 4, 9, -30, EARTH, 0.5], [-38, 37, 3, 10, -48, EARTH, 0.5],
      // the lit turf at the foot of the bank as the descent begins
      [-19, 8, 7, 9, -30, SUN, 0.5],
      // and light along the face beyond them
      [-33, 31, 6, 18, -41, SUN, 0.75],
      // sun through the cloud on the far hill, seen from the descent: broad pools, dark gullies between
      [-74, 387, 44, 28, -10, SUN, 1], [0, 331, 26, 16, 1, SUN, 0.9], [-41, 224, 30, 15, -9, SUN, 1],
      [-85, 201, 13, 15, -21, SUN, 1], [-136, 166, 12, 18, -39, SUN, 0.8], [-52, 171, 15, 21, -15, SUN, 0.55],
      [-19, 381, 33, 16, -2, SUN, 0.7], [-112, 355, 24, 19, -17, SUN, 0.8], [-17, 233, 11, 45, -2, SUN, 0.8],
      [-109, 201, 11, 11, -27, SUN, 0.7], [-44, 89, 28, 30, -23, SUN, 0.6],
      [-57, 201, 5, 21, 14, SHADE, 0.9], [-180, 322, 45, 57, -29, SHADE, 0.6], [-69, 238, 3, 39, 128, SHADE, 0.7],
      [-1, 225, 9, 41, 2, SHADE, 0.7], [-174, 261, 23, 44, -33, SHADE, 0.7], [-102, 412, 29, 14, -13, SHADE, 0.55],
      [-36, 341, 3, 69, 161, SHADE, 0.6],
      // the climb in the storm: a golden backlit crest on the near hill, a dark gully down it, hollows
      // and a shaded foot; sun along the left wall of the descent, the right verge in shadow
      [-82, 231, 12, 16, -8, SUN, 1], [-65, 238, 15, 14, 0, SUN, 1], [-46, 236, 15, 14, 8, SUN, 1],
      [-77, 211, 10, 9, -8, SUN, 0.75], [-32, 221, 11, 10, 14, SUN, 0.9], [-42, 226, 8, 10, 9, SUN, 0.8],
      [-91, 206, 7, 13, -10, SHADE, 0.6],
      // the hollow under the bushes, two grey outcrops, the lit upper face
      [-69, 195, 7, 15, -4, SHADE, 0.85], [-70, 176, 10, 19, -6, SHADE, 0.75], [-72, 182, 3, 6, 30, EARTH, 0.6], [-85, 172, 4, 5, 0, EARTH, 0.55],
      [-139, 504, 14, 14, 0, SUN, 1], // the engine house catches the sun
      [-56, 197, 9, 15, -32, SHADE, 0.6], // and its foot in shadow
      // dark streaks running down the face
      [-92, 201, 10, 15, 20, SHADE, 0.55],
      [-84, 210, 5, 14, 49, SHADE, 0.65], [-62, 205, 5, 11, 40, SHADE, 0.55],
      [-68, 229, 10, 11, 0, SUN, 0.9], [-62, 212, 8, 13, 0, SUN, 0.9], [-77, 193, 9, 13, -10, SHADE, 0.55],
      [-55, 209, 5, 22, 4, SHADE, 0.95], [-74, 222, 7, 8, -7, SHADE, 0.55], [-66, 187, 18, 14, -4, SHADE, 0.85],
      [-82, 196, 8, 13, -12, SHADE, 0.7], [-39, 196, 11, 13, 13, SHADE, 0.6],
      [-64, 119, 6, 24, -2, SUN, 1], [-62, 108, 3, 20, -2, SHADE, 0.3], [-64, 104, 5, 18, -2, EARTH, 0.55],
      // the far ground under the ruin, lit on into the near crest
      [-125, 428, 38, 26, 0, SUN, 0.9], [-70, 425, 34, 22, 0, SUN, 0.8],
    ],
    fences: [],
    props: [
      [PROP_RUIN, AF, -139, 504, -18, 1.3, -3.5], [PROP_PILLAR, AF, -9.4, 7, 30, 1, 0.16, 0.5],
      [PROP_ROCK, AF, -14.8, 6.5, 40, 1.3, -1.25], [PROP_ROCK, AF, -27, 16, 110, 1.6, -0.9],
      [PROP_ROCK, AF, -34, 24, 15, 1.2, -0.6], [PROP_ROCK, AF, -36, 33, 70, 1.4, -0.8], [PROP_SIGN_CHIPPINGS, AF, -64, 125.3, 0, 1.07, 0.29, 1.1],
      [PROP_MARKER_POST, AF, -31.7, 47.7, -37, 1], [PROP_MARKER_POST, AF, -72.1, 181.4, -40, 1, -0.1, 0.545],
      [PROP_POLE, AF, -100, 468, 0, 1], [PROP_POLE, AF, -66, 470, 0, 1], [PROP_POLE, AF, -32, 462, 0, 1],
      [PROP_JETTY, AF, 38.3, 68.9, 180, 1.5, 4.8],
    ],
    cam: [
      [-80, 10, 5, -4, 6, -10, 50], [0, 6.1, 10.3, -11.5, 23.9, -18.6, 50],
      [5, 8.8, 8.4, -9.5, 20.5, -14.2, 50], [11.2, 10.2, 6.5, -8.8, 26.1, -10.4, 50],
      [17.7, 13.4, 4.3, -6.7, 20.4, -5.6, 50], [26.9, 15.4, 2.8, -5.6, 15, -1.8, 50],
      [34.9, 14.2, 3.1, -6.3, 17.5, -3.2, 50], [121.7, 9.4, 2, -1.8, 2.7, 2.1, 51.4],
      [141.8, 10.2, 1.6, -2.4, 6.5, 6.6, 51.4], [158.6, 8.8, 0.8, -1.7, 0, 5.3, 51.4],
      [173.8, 8.1, 1.5, -1.6, -6.1, 7.7, 51.4], [189.4, 7.2, 2.6, -1, -4.9, 1.6, 51.4],
      [330, 9, 3, -4, 10, -3, 50],
    ],
    procMoods: [[GREY, 3], [STORM, 2], [RAIN, 1]],
  },
  { // 2: scene D (shot 4): narrow rain ridge, hillside rising right, valley falling away left
    name: 'D_RIDGE',
    road: [
      [1.4, -21.9, 50.2, 1.82, -0.3, 0.35], [-0.1, -9.4, 49.1, 1.8, -0.3, 0.35],
      [-0.6, -0.2, 48, 1.68, -0.45, 0.45], [-2.4, 14, 46.5, 1.69, -0.45, 0.45],
      [-3.5, 25.4, 45, 1.68, -0.45, 0.45], [-5.4, 37.6, 43, 1.69, -0.45, 0.45],
      [-7.5, 50.2, 41.1, 1.75, -0.45, 0.45], [-10.3, 62, 39.2, 1.79, -0.45, 0.45],
      [-10.2, 72.6, 37.2, 1.83, -0.45, 0.45], [-9.4, 84.1, 35.3, 1.85, -0.45, 0.45],
      [-8.5, 96.3, 33.5, 1.87, -0.45, 0.45], [-7.5, 108.9, 31.8, 1.87, -0.45, 0.45],
    ],
    // pale wet mud at the crest, dark cracked tarmac beyond it
    keys: [[-100, RAIN, 25, 0.9, 0.2, 0.72, 0, 0.67], [-8, RAIN, 25, 0.8, 0.22, 0.2, 0, 0.67]],
    grass: [0.75, 0.9],
    hills: [],
    ridges: [
      [-694.9, 128.1, 75.7, -663.4, 247, 75.7, 263.2], [-663.4, 247, 75.7, -611.2, 358.4, 75.7, 263.2],
      [-611.2, 358.4, 75.7, -540.7, 459, 78.6, 263.2], [-540.7, 459, 78.6, -453.8, 545.9, 71.5, 263.2],
      [-453.8, 545.9, 71.5, -353.2, 616.4, 76.6, 263.2], [-353.2, 616.4, 76.6, -241.8, 668.6, 69.9, 263.2],
      [-241.8, 668.6, 69.9, -122.9, 700.1, 61.5, 263.2], [-122.9, 700.1, 61.5, -0.7, 710.9, 57.6, 263.2],
      [-0.7, 710.9, 57.6, 121.5, 700.1, 107.8, 263.2], [121.5, 700.1, 107.8, 240.4, 668.6, 141.8, 263.2],
      [240.4, 668.6, 141.8, 351.8, 616.4, 96.2, 263.2], [351.8, 616.4, 96.2, 452.4, 545.9, 86.5, 263.2],
      [30, -20, 50.3, 32, 20, 50.1, 42], [32, 20, 50.1, 36, 50, 50.2, 42], [36, 50, 50.2, 42, 85, 50.3, 42],
      [42, 85, 50.3, 52, 130, 47.8, 42], [52, 130, 47.8, 66, 190, 45.5, 42],
    ],
    basins: [
      [-230, 180, 260, 420, 0, 10, 0.92], [-120, 650, 520, 420, 0, 20, 0.85], [150, 450, 200, 300, 0, 35, 0.6],
    ],
    lakes: [],
    streams: [],
    bridges: [],
    clears: [[0, 90, 230, 1], [-35, 30, 24], [25, 20, 18]],
    blobs: [
      [-150, 150, 60, 0.8, MIX_MIXED], [-110, 320, 60, 0.7, MIX_BROADLEAF],
      [75, 200, 30, 0.8, MIX_CONIFER],
    ],
    trees: [
      [33.1, 66.5, SPRUCE, 0.68], [37.4, 81, BIRCH, 0.76], [20.3, 98.5, SPRUCE, 0.76], [23, 76.8, BIRCH, 0.59],
      [22, 55.4, BIRCH, 0.42], [16.5, 97.2, SPRUCE, 0.59], [15.6, 87, BIRCH, 0.89], [15.7, 74.1, SPRUCE, 0.45],
      // two light groups of birches over the wall, the misty valley showing round them
      [-27.6, 52, BIRCH, 1.24], [-27.4, 55.5, BIRCH, 0.98],
      [-24.8, 63.5, BIRCH, 1.2], [-23.6, 66, BIRCH, 0.96],
    ],
    walls: [
      [L, -22, 10, WALL_RUBBLE_DARK, 1.2, 2.3, 0.9], [L, 10, 35, WALL_RUBBLE_DARK, 2.3, 3, 0.9],
      [L, 35, 65, WALL_RUBBLE_DARK, 3, 2.4, 0.9], [L, 65, 105, WALL_RUBBLE_DARK, 2.4, 2.4, 0.9],
      [RT, 36, 55, WALL_RUBBLE_DARK, 6.2, 5.8, 0.8], [RT, 55, 75, WALL_RUBBLE_DARK, 5.8, 5.2, 0.8],
    ],
    fences: [[RT, -10, 34, 2.8], [RT, 42, 110, 3]],
    props: [
      [PROP_SIGN_BEND, AF, -6.4, 9.9, 0, 1], [PROP_SIGN_BUMP, AF, -12.9, 55.5, 0, 1, 0, 0.385],
      [PROP_GATE, AF, 5.7, 23.8, 90, 1, -0.8],
    ],
    cam: [
      [-100, 8.5, 2.2, -0.5, -3, -1, 49], [0, 7.8, 1.4, -0.5, -3.5, 1.8, 49.2],
      [12.6, 7.2, 2.2, -0.1, -0.4, -2, 49.2], [23.3, 6.7, 2.3, 0.6, -2.9, -1.8, 49.2],
      [39, 7.3, 2.8, 0.9, -2.6, -3.3, 49.2], [105, 9.5, 3.4, -1.2, 3, -5, 50],
    ],
    procMoods: [[RAIN, 3], [GREY, 1], [STORM, 1]],
  },
  { // 3: scene E (shot 5): village at sunrise
    name: 'E_VILLAGE',
    houseWires: true,
    wireFan: [[-15.7, -2.0, -13.8], [-14.6, 4.0, -6.7], [-10.8, -0.6, -19.4]],
    road: [
      [-1.9, -17.6, 39.4, 2.16, 0, 0.05], [-0.8, -4.4, 39.8, 2.1, 0, 0.05], [-0.4, 0.1, 39.9, 2.42, 0, 0.05],
      [0.2, 8.2, 40.2, 2.99, 0, 0.05], [0.2, 20.1, 40.2, 3.79, 0, 0.05], [0.1, 31.3, 40.1, 3.43, 0, 0.05],
      [-5.3, 41.1, 39.9, 2.76, 0, 0.05], [-13.1, 49.8, 39.4, 2.66, 0, 0.05],
      [-21.5, 57.8, 38.8, 2.61, 0, 0.05], [-30.1, 65.5, 38.2, 2.59, 0, 0.05],
      [-38.9, 73.2, 37.6, 2.59, 0, 0.05],
    ],
    keys: [[-100, SUNRISE, 0.5, 0.35, 0.3, 0.92, 1, 0.4]],
    grass: [-0.3, -0.2],
    hills: [],
    ridges: [
      // the slope left of the sun is low, so that the valley shows over it
      [-277, 160, 42.8, -245, 206, 50, 150], [-245, 206, 50, -206, 245, 52, 150],
      [-206, 245, 52, -160, 277, 57, 150], [-160, 277, 57, -109, 301, 65, 150],
      [-109, 301, 65, -56, 315, 71, 150],
      [-56, 315, 71, 0, 320, 70, 150],
      [0, 320, 70, 56, 315, 88, 150], [56, 315, 88, 109, 301, 77, 150],
      [109, 301, 77, 160, 277, 70, 150], [160, 277, 70, 206, 245, 90, 150],
      [206, 245, 92, 245, 206, 92, 150], [245, 206, 96.9, 277, 160, 88.1, 150],
      [-456.8, 203.4, 60, -428.6, 257.5, 62, 170], [-428.6, 257.5, 62, -394, 307.8, 66, 170],
      [-394, 307.8, 66, -365.7, 341, 72, 170], [-365.7, 341, 72, -334.6, 371.6, 80, 170],
      [-334.6, 371.6, 80, -293.9, 404.5, 84, 170], [-293.9, 404.5, 84, -257.5, 428.6, 86, 170],
    ],
    // the higher land the scene had before it was fitted under the film camera: the drive's copies keep it
    // and the spruces that stood on it
    copyTrees: [
      [-173.3, 266.9, SPRUCE, 0.93], [-166.4, 275.9, SPRUCE, 0.99], [-158.2, 283, SPRUCE, 0.93],
      [-144.7, 280.3, SPRUCE, 0.96], [-138.2, 291, SPRUCE, 1.05], [-127.5, 293.3, SPRUCE, 0.99],
      [-115.9, 292.8, SPRUCE, 0.91], [-107.6, 300.5, SPRUCE, 0.81], [-100, 311.4, SPRUCE, 0.68],
      [-90.3, 317, SPRUCE, 0.58],
    ],
    copyRidges: [
      [-277, 160, 42.8, -245, 206, 52.3, 150], [-245, 206, 52.3, -206, 245, 61.6, 150],
      [-206, 245, 61.6, -160, 277, 100.9, 150], [-160, 277, 100.9, -109, 301, 112.7, 150],
      [-109, 301, 112.7, -56, 315, 80, 150],
      [-56, 315, 80, 0, 320, 70, 150],
      [0, 320, 70, 56, 315, 88, 150], [56, 315, 88, 109, 301, 77, 150],
      [109, 301, 77, 160, 277, 70, 150], [160, 277, 70, 206, 245, 90, 150],
      [206, 245, 92, 245, 206, 92, 150], [245, 206, 96.9, 277, 160, 88.1, 150],
      [-456.8, 203.4, 62, -428.6, 257.5, 66, 170], [-428.6, 257.5, 66, -394, 307.8, 73.6, 170],
      [-394, 307.8, 73.6, -365.7, 341, 92.3, 170], [-365.7, 341, 92.3, -334.6, 371.6, 105.5, 170],
      [-334.6, 371.6, 105.5, -293.9, 404.5, 119.8, 170], [-293.9, 404.5, 119.8, -257.5, 428.6, 120.3, 170],
    ],
    basins: [
      [0, 40, 110, 110, 0, 39.4, 0.95], [-110, 110, 120, 140, 0, 30, 0.85], [90, 80, 90, 110, 0, 42, 0.7],
    ],
    lakes: [],
    streams: [],
    bridges: [],
    clears: [[-20, 90, 230, 1], [-10, 40, 60], [-70, 100, 45], [25, 90, 35], [-199, 257, 25]],
    blobs: [
      [-150, 60, 35, 0.6, MIX_BROADLEAF], [150, 250, 60, 0.9, MIX_BROADLEAF, 0.42],
      [210, 210, 50, 0.9, MIX_MIXED, 0.42], [30, 320, 45, 0.9, MIX_CONIFER, 0.9], [110, 290, 40, 0.9, MIX_MIXED, 0.8],
      [-28, 14, 6, 0.8, MIX_SCRUB, 0.54],
    ],
    trees: [
      [-9, 0.6, HAWTHORN, 0.62], // the bush before the near house
      // the ragged wall of spruce along the crest right of the sun, fitted to the film skyline
      [-65.0, 284.3, SPRUCE, 1.20], [-40.3, 271.8, SPRUCE, 1.20], [-35.5, 293.0, SPRUCE, 1.20],
      [-24.9, 326.0, SPRUCE, 1.40], [-29.6, 276.3, SPRUCE, 1.20], [2.1, 312.7, SPRUCE, 1.20],
      [10.9, 293.9, SPRUCE, 1.60], [17.0, 308.6, SPRUCE, 1.40], [24.0, 312.9, SPRUCE, 1.40],
      [27.8, 307.5, SPRUCE, 1.60], [47.1, 294.2, SPRUCE, 1.60], [52.1, 285.3, SPRUCE, 1.85],
      [65.2, 314.8, SPRUCE, 1.85], [72.6, 277.6, SPRUCE, 1.85], [87.7, 273.5, SPRUCE, 1.85],
      [99.0, 287.4, SPRUCE, 1.85], [109.4, 267.9, SPRUCE, 1.40], [109.9, 287.9, SPRUCE, 1.40],
      [120.6, 280.5, SPRUCE, 1.40], [118.4, 263.6, SPRUCE, 1.20], [146.0, 277.0, SPRUCE, 1.20],
      [158.5, 282.4, SPRUCE, 1.40], [149.8, 254.4, SPRUCE, 1.20], [155.1, 257.0, SPRUCE, 1.20],
      [178.7, 255.5, SPRUCE, 1.40], [154.3, 239.0, SPRUCE, 1.60],
      [-184.7, 236.4, OAK, 1.3],
    ],
    walls: [
      // the garden wall from the gate post on, which the camera looks along as it enters
      [L, 3, 6, WALL_RUBBLE_LOW, 3, 2.6, 0.75], [L, 6, 10, WALL_RUBBLE_LOW, 2.6, 2.2, 0.75],
      [L, 10, 16, WALL_RUBBLE_LOW, 2.2, 1.2, 0.75], [L, 16, 23, WALL_RUBBLE_LOW, 1.2, 0.7, 0.75],
      [RT, 62, 95, WALL_RUBBLE_LOW, 2.2, 2.2, 0.8],
    ],
    fences: [],
    props: [
      [PROP_HOUSE_A, AF, -15, 10.9, 1.5, 0.85, -1.4], [PROP_HOUSE_A, AF, -22.4, 45, -41, 0.9, -2.1],
      [PROP_HOUSE_B, AF, 3.7, 51.3, -40, 1, -0.2], [PROP_POLE, AF, 3, -64.06, 0, 1.158], [PROP_POLE_LAMP, AF, -4, 17.7, 0, 1, -0.2],
      [PROP_POLE, AF, -8.9, 39.4, -30, 1, -0.1, 0.944], [PROP_STAY, AF, -8.9, 39.4, -30, 1, -0.1],
      [PROP_POLE, AF, -33.5, 74.2, -50, 0.904],
      [PROP_POLE, AF, -47.5, 75.75, -50, 1.05],
      [PROP_PILLAR, AF, -5.2, 4.8, 0, 1, 0, 0.57], [PROP_POSTBOX, AF, -5, 7, 0, 0.8],
      [PROP_VILLAGE_SIGN, AF, -7, 50.5, -30, 1, 0, 0.667], [PROP_PLATE_POST, AF, 5.3, 16.7, 0, 1],
      [PROP_PLATE_POST, AF, 5.4, 22.7, 0, 1], [PROP_PLATE_POST, AF, 5.5, 30.9, 0, 1],
      [PROP_BALE, AF, 19.9, 49.8, 20, 1], [PROP_BALE, AF, 21.4, 50.8, -10, 1], [PROP_BALE, AF, 23, 52, 5, 1],
      [PROP_BALE, AF, -33.9, 31, 40, 1], [PROP_DISH, AF, -199, 257, 120, 1, -20],
      // the shed the camera passes, the near house's annex and churns, hoardings at the far bend
      [PROP_SHED, AF, -8.3, -9.4, -90, 0.76, 0, 0.98], [PROP_SHED, AF, -11.6, 15.4, -10, 0.66, 0, 0.95],
      [PROP_CHURNS, AF, -10.75, 10.9, 90, 0.95], [PROP_BOARDS, AF, 0.5, 41.8, 15, 1], [PROP_BALE, AF, -21.5, 21.5, 30, 1],
    ],
    // wet ground that the low sun has not reached yet lies dark and calm between the houses
    paint: [[-10, 22, 30, 46, 0, SHADE, 0.36], [22, 34, 16, 50, 0, SHADE, 0.3], [-30, 70, 40, 30, -40, SHADE, 0.2]],
    cam: [
      [-100, 10, 2.6, -3, 5, 0, 51], [0, 13.9, 2.4, -3.5, 4, 0.3, 51.5], [8.9, 14.1, 3, -4, 3.1, -0.5, 51.5],
      [19.2, 17.4, 4.7, -4.9, -4.4, -2.7, 51.5], [28.9, 20.8, 6.6, -6.9, -6.9, -5.1, 51.5],
      [90, 11, 3, -1, 2, -3, 50],
    ],
    procMoods: [[SUNRISE, 3], [DAWN, 1], [GREY, 1]],
  },
  { // 4: moor link, generated on the fly to join heights and headings; only look and surface are authored
    name: 'LINK',
    road: [],
    halfW: 3, bankL: -0.05, bankR: 0.08,
    keys: [[0, GREY, -40, 0.3, 0.15, 0.3, 0, 0.55]],
    grass: [0.2, 0.2],
    hills: [], lakes: [], streams: [], bridges: [], clears: [], blobs: [], trees: [], walls: [], fences: [], props: [],
    ridges: [], basins: [],
    cam: [
      [0, 9.5, 3.2, 1, -2, -6, 50],
    ],
    procMoods: [],
  },
  { // 5: a lane winding through woods
    name: 'FOREST',
    road: [
      [0, 0, 30, 3.19, 0.13, 0.13], [0, 22, 30.4, 3.16, 0.18, 0.08], [1.2, 34.1, 30.2, 3.08, 0.2, 0.06],
      [4.9, 45.8, 30, 2.96, 0.22, 0.04], [10.9, 56.4, 29.8, 2.82, 0.24, 0.02], [17.7, 66.2, 29.5, 2.68, 0.25, 0.01],
      [24.2, 78.5, 28.8, 2.56, 0.25, 0.01], [27.4, 92, 28, 2.5, 0.24, 0.02], [27.1, 105.9, 27.3, 2.52, 0.23, 0.03],
      [23.3, 119.3, 27.1, 2.6, 0.21, 0.05], [16.7, 134.9, 27.9, 2.77, 0.17, 0.09], [10, 150.6, 29.3, 2.96, 0.13, 0.13],
      [5.3, 165.5, 30.3, 3.11, 0.1, 0.16], [3.7, 181.1, 30.6, 3.19, 0.06, 0.2], [5.1, 196.8, 30.3, 3.18, 0.04, 0.22],
      [9.5, 211.8, 29.8, 3.09, 0.02, 0.24], [14.7, 224.8, 29.3, 2.95, 0.01, 0.25], [20.9, 235.9, 28.9, 2.8, 0.01, 0.25],
      [29.5, 245.1, 28.4, 2.66, 0.02, 0.24], [44.8, 258, 27.5, 2.52, 0.05, 0.21], [60.2, 270.9, 27.3, 2.52, 0.08, 0.18],
      [70.1, 282, 28, 2.61, 0.12, 0.14], [76.5, 295.5, 29.2, 2.76, 0.15, 0.11], [78.7, 310.2, 30.4, 2.93, 0.19, 0.07],
      [76.7, 325, 30.9, 3.08, 0.21, 0.05], [74.1, 341.9, 30.5, 3.19, 0.24, 0.02], [75.5, 358.9, 29.6, 3.19, 0.25, 0.01],
      [81.1, 375, 28.8, 3.08, 0.25, 0.01], [86.8, 386.7, 28.4, 2.95, 0.24, 0.02], [92.5, 398.4, 28.1, 2.8, 0.22, 0.04],
      [97.9, 412.4, 27.7, 2.64, 0.2, 0.06], [101, 427.2, 27.5, 2.53, 0.16, 0.1], [101.5, 442.2, 27.8, 2.5, 0.13, 0.13],
      [99.5, 457.2, 28.8, 2.55, 0.09, 0.17], [95.1, 471.5, 30, 2.68, 0.06, 0.2], [88.3, 488.2, 30.9, 2.88, 0.03, 0.23],
      [84.7, 501.3, 30.8, 3.03, 0.02, 0.24], [84.1, 514.9, 30.1, 3.14, 0.01, 0.25], [85.1, 529.9, 29.1, 3.2, 0.01, 0.25],
      [86.2, 544.8, 28.4, 3.17, 0.02, 0.24],
    ],
    keys: [[0, GREY, -50, 0.4, 0.2, 0.35, 0, 0.3]],
    grass: [0, 0],
    hills: [],
    ridges: [], basins: [],
    lakes: [],
    streams: [],
    bridges: [], clears: [],
    blobs: [
      [-27.5, 66.2, 34, 1, MIX_CONIFER], [44.4, 34.6, 34, 1, MIX_MIXED], [-15.2, 117.8, 32, 1, MIX_MIXED],
      [50.9, 156.7, 36, 1, MIX_CONIFER], [-20.4, 244.2, 40, 1, MIX_CONIFER], [51.7, 213.6, 34, 1, MIX_CONIFER],
      [42.5, 308.2, 34, 1, MIX_OAK], [120.7, 314.4, 38, 1, MIX_MIXED], [58.3, 415, 36, 1, MIX_CONIFER],
      [132.3, 395.2, 34, 1, MIX_MIXED], [51.5, 484.9, 34, 1, MIX_BROADLEAF], [124.3, 507.1, 34, 1, MIX_CONIFER],
    ],
    trees: [],
    walls: [
      [L, 210, 330, WALL_RUBBLE_LOW], [RT, 420, 500, WALL_RUBBLE_DARK],
    ],
    fences: [],
    props: [
      [PROP_SIGN_BEND, R, 47, -4.6, 0, 1], [PROP_SIGN_BEND, R, 213, -4.6, 0, 1],
      [PROP_SIGN_BEND, R, 279, -4.6, 0, 1],
    ],
    cam: [
      [0, 9, 3, -2.2, 4, -5, 50], [180, 12.5, 5.6, 2.6, -7, -11, 50], [400, 8, 2.2, -1, 3, -2, 50],
    ],
    procMoods: [[GREY, 2], [RAIN, 2], [DAWN, 1], [SUNRISE, 1]],
  },
  { // 6: open moor, long sweepers over crests
    name: 'MOOR',
    road: [
      [0, 0, 36, 3.43, -0.02, 0.08], [0, 20, 37.3, 3.44, 0.02, 0.04], [0, 40, 37.6, 3.32, 0.06, 0],
      [-1.4, 56.5, 37.4, 3.16, 0.09, -0.03], [-5.7, 72.5, 36.7, 2.97, 0.11, -0.05], [-12.7, 87.5, 35.8, 2.78, 0.12, -0.06],
      [-22.2, 101.1, 34.6, 2.64, 0.12, -0.06], [-28.7, 108.7, 33.9, 2.58, 0.12, -0.06], [-37.3, 121.4, 33.1, 2.55, 0.11, -0.05],
      [-43.5, 135.4, 32.8, 2.59, 0.09, -0.03], [-46.8, 150.4, 33.2, 2.7, 0.06, 0], [-47.2, 165.7, 34.2, 2.85, 0.04, 0.02],
      [-44.6, 180.9, 35.5, 3.03, 0, 0.06], [-39.3, 195.2, 36.6, 3.21, -0.03, 0.09], [-32.6, 209, 37.3, 3.35, -0.06, 0.12],
      [-25.8, 222.8, 37.6, 3.43, -0.09, 0.15], [-19.1, 236.6, 37.4, 3.45, -0.12, 0.18], [-13.6, 252.7, 36.9, 3.38, -0.14, 0.2],
      [-12.1, 269.7, 35.9, 3.24, -0.16, 0.22], [-14.7, 286.5, 34.6, 3.05, -0.16, 0.22], [-21.4, 302.2, 33.4, 2.85, -0.16, 0.22],
      [-26.5, 313.7, 32.8, 2.72, -0.15, 0.21], [-29.1, 326, 32.8, 2.62, -0.13, 0.19], [-29.1, 338.5, 33.2, 2.56, -0.11, 0.17],
      [-27.3, 355.8, 34.4, 2.56, -0.08, 0.14], [-25.5, 373, 35.7, 2.64, -0.05, 0.11], [-23.7, 390.2, 36.7, 2.8, -0.01, 0.07],
      [-21.1, 405.1, 37.3, 2.97, 0.02, 0.04], [-16.7, 419.4, 37.6, 3.14, 0.05, 0.01], [-10.4, 433.1, 37.5, 3.3, 0.08, -0.02],
      [-2.3, 445.8, 37, 3.4, 0.1, -0.04], [5.9, 457.1, 36.1, 3.45, 0.11, -0.05], [13.4, 470.8, 34.8, 3.43, 0.12, -0.06],
      [17.5, 485.8, 33.6, 3.34, 0.12, -0.06], [17.8, 501.4, 32.9, 3.19, 0.11, -0.05], [14.2, 516.6, 32.9, 3.01, 0.1, -0.04],
      [7.2, 530.5, 33.6, 2.83, 0.07, -0.01], [-5.1, 548.8, 35, 2.63, 0.03, 0.03], [-12.8, 562.5, 36, 2.56, 0, 0.06],
      [-18.1, 577.3, 36.9, 2.56, -0.03, 0.09], [-20.9, 592.8, 37.5, 2.64, -0.07, 0.13], [-21.1, 608.5, 37.7, 2.77, -0.1, 0.16],
      [-20.1, 623.5, 37.4, 2.94, -0.12, 0.18], [-19.1, 638.5, 36.5, 3.11, -0.14, 0.2],
    ],
    keys: [[0, GREY, -70, 0.25, 0.1, 0.4, 0, 0.65]],
    grass: [0.4, 0.4],
    hills: [
      [-305.9, 282.7, 30, 90, 140, -15], [263.1, 348.5, 24, 110, 100, 0],
    ],
    ridges: [], basins: [],
    lakes: [],
    streams: [],
    bridges: [], clears: [],
    blobs: [
      [-106.7, 173.8, 20, 0.4, MIX_SCRUB], [47.1, 389.5, 28, 0.5, MIX_SCRUB], [-37.9, 498.8, 18, 0.45, MIX_BIRCH],
    ],
    trees: [
      [-44.4, 101.3, HAWTHORN, 1.2], [-4.3, 317.2, HAWTHORN, 1], [-5.8, 476.6, HAWTHORN, 0.9],
    ],
    walls: [],
    fences: [
      [RT, 0, 680], [L, 240, 420],
    ],
    props: [
      [PROP_SIGN_BEND, R, 299, -4.6, 0, 1], [PROP_ROCK, R, 50, -11, 10, 1.4], [PROP_ROCK, R, 130, -19, 80, 2],
      [PROP_ROCK, R, 135, -23, 200, 1], [PROP_ROCK, R, 210, 12, 140, 1.1], [PROP_ROCK, R, 300, -9, 0, 0.8],
      [PROP_ROCK, R, 450, 16, 60, 1.7], [PROP_GATE, R, 170, 5.6, 90, 1], [PROP_SIGN_BUMP, R, 90, -4.4, 0, 1],
    ],
    cam: [
      [0, 10.5, 3.6, 3, -7, -6, 50], [200, 14, 6.6, -6, 13, -13, 50], [420, 9, 2.4, -1.5, 4, -3, 50],
    ],
    procMoods: [[GREY, 2], [STORM, 2], [DAWN, 2], [SUNRISE, 1], [RAIN, 1]],
  },
  { // 7: descending S bends
    name: 'HAIRPINS',
    road: [
      [0, 0, 44, 3.19, 0.1, -0.05], [0, 15, 43.6, 3.18, 0.2, -0.15], [0, 30, 42.9, 3.08, 0.29, -0.24],
      [1.9, 43.8, 42.1, 2.93, 0.35, -0.3], [7.6, 56.5, 41, 2.77, 0.39, -0.34], [16.5, 67.2, 39.9, 2.65, 0.4, -0.35],
      [25.8, 78.5, 38.7, 2.6, 0.37, -0.32], [31.2, 92.2, 37.8, 2.65, 0.32, -0.27], [32.3, 106.8, 37.2, 2.78, 0.23, -0.18],
      [28.8, 121.1, 36.8, 2.95, 0.14, -0.09], [21.2, 133.7, 36.4, 3.1, 0.03, 0.02], [7.1, 150.5, 35.4, 3.2, -0.1, 0.15],
      [0, 162, 34.4, 3.15, -0.16, 0.21], [-3.4, 175, 33.3, 3.04, -0.19, 0.24], [-3, 188.4, 32.2, 2.89, -0.2, 0.25],
      [1.4, 201.1, 31.2, 2.74, -0.18, 0.23], [9.2, 212.1, 30.5, 2.63, -0.13, 0.18], [18.9, 222.1, 30, 2.6, -0.05, 0.1],
      [26.8, 232.9, 29.6, 2.65, 0.03, 0.02], [31.3, 245.5, 29.2, 2.77, 0.13, -0.08], [32.3, 258.8, 28.7, 2.93, 0.22, -0.17],
      [29.5, 271.9, 27.9, 3.07, 0.3, -0.25], [23.2, 283.7, 26.9, 3.17, 0.36, -0.31], [16.1, 297.3, 25.6, 3.2, 0.39, -0.34],
      [13.3, 312.4, 24.4, 3.11, 0.4, -0.35], [15.1, 327.7, 23.5, 2.95, 0.36, -0.31], [21.2, 341.8, 22.9, 2.78, 0.29, -0.24],
      [32.3, 359.6, 22.3, 2.62, 0.16, -0.11], [43.5, 377.4, 21.5, 2.64, 0.02, 0.03], [48.9, 388.4, 20.8, 2.73, -0.06, 0.11],
      [52.1, 400.2, 19.9, 2.87, -0.12, 0.17], [52.8, 412.4, 18.8, 3.01, -0.17, 0.22], [52.3, 427.4, 17.6, 3.15, -0.2, 0.25],
      [51.8, 442.4, 16.6, 3.2, -0.19, 0.24],
    ],
    keys: [[0, GREY, 60, 0.35, 0.2, 0.3, 0, 0.5]],
    grass: [0.3, 0.3],
    hills: [],
    ridges: [], basins: [],
    lakes: [],
    streams: [],
    bridges: [], clears: [],
    blobs: [
      [75.8, 185.3, 40, 0.7, MIX_MIXED], [-57.9, 267, 48, 0.8, MIX_CONIFER], [112.3, 428, 34, 0.5, MIX_BIRCH],
    ],
    trees: [],
    walls: [
      [RT, 60, 200, WALL_RUBBLE], [L, 210, 320, WALL_RUBBLE], [RT, 350, 460, WALL_RUBBLE],
    ],
    fences: [],
    props: [
      [PROP_SIGN_BEND, R, 48, -4.6, 0, 1], [PROP_MARKER_POST, R, 90, 4.4, 0, 1],
      [PROP_MARKER_POST, R, 127, 4.4, 0, 1], [PROP_SIGN_BEND, R, 144, -4.6, 0, 1],
      [PROP_MARKER_POST, R, 184, -4.4, 0, 1], [PROP_MARKER_POST, R, 218, -4.4, 0, 1],
      [PROP_SIGN_BEND, R, 225, -4.6, 0, 1], [PROP_MARKER_POST, R, 266, 4.4, 0, 1],
      [PROP_MARKER_POST, R, 299, 4.4, 0, 1], [PROP_MARKER_POST, R, 331, -4.4, 0, 1],
      [PROP_MARKER_POST, R, 362, -4.4, 0, 1],
    ],
    cam: [
      [0, 11, 5.6, -2.5, 6, -14, 50], [200, 10, 4.8, 2.5, -8, -12, 50], [400, 12, 6.4, -3, 8, -14, 50],
    ],
    procMoods: [[GREY, 2], [RAIN, 1], [DAWN, 2], [STORM, 1]],
  },
  { // 8: along a lake shore
    name: 'LAKESIDE',
    waterClear: [4, 9],
    road: [
      [0, 0, 10, 3.29, 0.3, -0.12], [0, 20, 10.6, 3.28, 0.31, -0.13], [-1.1, 32.2, 10.4, 3.22, 0.32, -0.14],
      [-4.2, 43.9, 10.1, 3.12, 0.32, -0.14], [-9.4, 55, 9.8, 3, 0.33, -0.15], [-15.7, 70.1, 9.2, 2.83, 0.33, -0.15],
      [-18.1, 86.4, 8.3, 2.69, 0.33, -0.15], [-16.3, 102.7, 7.6, 2.61, 0.33, -0.15], [-10.5, 118, 7.7, 2.61, 0.33, -0.15],
      [-1.1, 135.7, 9.2, 2.72, 0.32, -0.14], [5.4, 152.4, 10.6, 2.89, 0.31, -0.13], [7.7, 170.2, 10.8, 3.07, 0.3, -0.12],
      [5.7, 188.1, 10.1, 3.22, 0.29, -0.11], [-0.5, 204.9, 9.3, 3.3, 0.28, -0.1], [-6.8, 217.4, 8.8, 3.29, 0.28, -0.1],
      [-11.8, 231.2, 8.2, 3.21, 0.27, -0.09], [-13.4, 245.7, 7.8, 3.09, 0.27, -0.09], [-11.3, 260.2, 7.8, 2.94, 0.27, -0.09],
      [-7.5, 274.7, 8.6, 2.79, 0.27, -0.09], [-3.6, 289.2, 9.8, 2.67, 0.28, -0.1], [-1.1, 303, 10.8, 2.61, 0.28, -0.1],
      [-0.9, 317.1, 11, 2.61, 0.29, -0.11], [-3, 331, 10.3, 2.66, 0.29, -0.11], [-7.4, 344.4, 9.4, 2.77, 0.3, -0.12],
      [-11.3, 357.7, 8.7, 2.91, 0.31, -0.13], [-12.1, 371.6, 8.3, 3.05, 0.31, -0.13], [-9.6, 385.4, 8.1, 3.18, 0.32, -0.14],
      [-6.1, 396.8, 8, 3.26, 0.32, -0.14], [-2.6, 408.3, 8.1, 3.3, 0.33, -0.15], [0.4, 423.7, 8.7, 3.28, 0.33, -0.15],
      [0.2, 439.4, 9.9, 3.19, 0.33, -0.15], [-3.4, 454.7, 10.9, 3.05, 0.33, -0.15], [-6.6, 464.1, 11.1, 2.95, 0.32, -0.14],
      [-10.8, 481, 10.3, 2.77, 0.32, -0.14], [-12.1, 498.4, 8.9, 2.65, 0.31, -0.13], [-11.8, 513.4, 8.2, 2.6, 0.3, -0.12],
      [-11.5, 528.4, 8, 2.62, 0.29, -0.11],
    ],
    keys: [[0, GREY, 80, 0.3, 0.15, 0.35, 0, 0.4]],
    grass: [0.6, -0.1],
    hills: [],
    ridges: [], basins: [],
    lakes: [
      [190, 290, 130, 270, 0],
    ],
    streams: [],
    bridges: [], clears: [],
    blobs: [
      [-72.8, 145.4, 34, 0.8, MIX_BROADLEAF], [-73.3, 382.5, 38, 0.8, MIX_MIXED], [14.3, 113.4, 9, 0.7, MIX_BIRCH],
    ],
    trees: [
      [19, 280.6, OAK, 1.3],
    ],
    walls: [
      [RT, 0, 546, WALL_RUBBLE],
    ],
    fences: [],
    props: [
      [PROP_SIGN_BEND, R, 204, -4.6, 0, 1], [PROP_SIGN_BEND, R, 335, -4.6, 0, 1],
      [PROP_SIGN_BUMP, R, 60, -4.4, 0, 1], [PROP_MARKER_POST, R, 250, -4.3, 0, 1],
    ],
    cam: [
      [0, 10, 3, -4.2, 10, -5, 50], [250, 13, 5.8, -4.5, 13, -11, 50], [470, 9, 2.6, -2, 6, -4, 50],
    ],
    procMoods: [[GREY, 2], [DAWN, 2], [SUNRISE, 1], [STORM, 1]],
  },
  { // 9: climbing out of a valley in linked bends
    name: 'VALLEY_CLIMB',
    road: [
      [0, 0, 24, 2.99, 0.28, -0.22], [0, 12.5, 25.1, 2.99, 0.31, -0.25], [0, 25, 26, 2.94, 0.33, -0.27],
      [-1.4, 39.2, 26.8, 2.81, 0.36, -0.3], [-5.7, 52.7, 27.2, 2.66, 0.37, -0.31], [-12.7, 65.2, 27.5, 2.52, 0.38, -0.32],
      [-20.2, 80.6, 27.7, 2.41, 0.38, -0.32], [-22.6, 97.7, 28.3, 2.42, 0.36, -0.3], [-19.6, 114.6, 29.3, 2.54, 0.33, -0.27],
      [-11.5, 129.8, 30.7, 2.72, 0.3, -0.24], [-3.8, 143.4, 32.1, 2.88, 0.26, -0.2], [0.1, 158.6, 33.2, 2.98, 0.23, -0.17],
      [0, 174.3, 34, 2.99, 0.2, -0.14], [-4.2, 189.4, 34.4, 2.9, 0.19, -0.13], [-12.8, 209.6, 34.7, 2.68, 0.18, -0.12],
      [-17.6, 224.9, 35.1, 2.52, 0.19, -0.13], [-19.2, 240.9, 35.9, 2.41, 0.21, -0.15], [-17.6, 256.8, 37.1, 2.41, 0.24, -0.18],
      [-12.8, 272.1, 38.5, 2.51, 0.27, -0.21], [-9.7, 279.5, 39.2, 2.58, 0.29, -0.23], [-5.7, 295.9, 40.4, 2.77, 0.33, -0.27],
      [-7.2, 312.7, 41.1, 2.93, 0.35, -0.29], [-13.9, 328.1, 41.4, 3, 0.37, -0.31], [-25.4, 345.7, 41.7, 2.93, 0.38, -0.32],
      [-36.8, 363.3, 42.5, 2.73, 0.37, -0.31], [-44.3, 379.5, 43.7, 2.54, 0.34, -0.28], [-47.1, 397.1, 45.2, 2.42, 0.3, -0.24],
      [-45, 414.8, 46.7, 2.41, 0.27, -0.21], [-38, 431.2, 47.8, 2.53, 0.23, -0.17], [-30.9, 445.8, 48.3, 2.7, 0.2, -0.14],
      [-26.6, 461.4, 48.5, 2.87, 0.19, -0.13], [-25.1, 477.5, 48.8, 2.98, 0.18, -0.12], [-25.1, 492.5, 49.3, 3, 0.19, -0.13],
      [-25.1, 507.5, 50.1, 2.92, 0.2, -0.14],
    ],
    keys: [[0, GREY, -30, 0.3, 0.15, 0.4, 0, 0.6]],
    grass: [0.5, 0.2],
    hills: [
      [-313.7, 176.5, 40, 110, 160, 20], [271.3, 205.9, 30, 100, 130, -10],
    ],
    ridges: [], basins: [],
    lakes: [],
    streams: [],
    bridges: [], clears: [],
    blobs: [
      [39.6, 85.1, 30, 0.8, MIX_BIRCH], [-48.5, 170.9, 26, 0.6, MIX_SCRUB], [51.5, 333, 36, 0.9, MIX_MIXED],
      [-85.7, 464.9, 34, 0.9, MIX_OAK],
    ],
    trees: [
      [-35.7, 107.6, OAK, 1.1], [-4, 245.8, BIRCH, 1], [-33.9, 403.4, HAWTHORN, 1.1],
    ],
    walls: [
      [L, 0, 190, WALL_RUBBLE], [RT, 170, 380, WALL_RUBBLE_LOW], [L, 390, 536, WALL_RUBBLE_DARK],
    ],
    fences: [],
    props: [
      [PROP_SIGN_BEND, R, 44, -4.6, 0, 1], [PROP_MARKER_POST, R, 85, -4.4, 0, 1],
      [PROP_MARKER_POST, R, 120, -4.4, 0, 1], [PROP_MARKER_POST, R, 153, 4.4, 0, 1],
      [PROP_MARKER_POST, R, 184, 4.4, 0, 1], [PROP_SIGN_BEND, R, 270, -4.6, 0, 1],
      [PROP_MARKER_POST, R, 307, 4.4, 0, 1], [PROP_MARKER_POST, R, 332, 4.4, 0, 1],
      [PROP_MARKER_POST, R, 405, -4.4, 0, 1], [PROP_MARKER_POST, R, 440, -4.4, 0, 1],
    ],
    cam: [
      [0, 9.5, 3, -2.4, 6, -4, 50], [220, 12, 5.8, 3, -9, -11, 50], [430, 8.5, 2.4, -1.6, 4, -2, 50],
    ],
    procMoods: [[GREY, 2], [SUNRISE, 2], [DAWN, 1], [STORM, 1]],
  },
  { // 10: twisting along a beck
    name: 'RIVERSIDE',
    waterClear: [3.5, 8],
    road: [
      [0, 0, 6, 3.09, 0.1, 0.12], [0, 18, 6.2, 3.08, 0.16, 0.06], [1.5, 30.7, 6.1, 2.99, 0.19, 0.03],
      [5.9, 42.7, 5.9, 2.86, 0.22, 0], [12.9, 53.4, 5.6, 2.71, 0.25, -0.03], [21.2, 66.4, 4.7, 2.53, 0.26, -0.04],
      [25.9, 81.1, 3.8, 2.42, 0.26, -0.04], [26.7, 96.5, 3.6, 2.41, 0.24, -0.02], [23.6, 111.7, 4.5, 2.49, 0.2, 0.02],
      [16.6, 125.5, 5.8, 2.64, 0.16, 0.06], [10.8, 137.2, 6.4, 2.8, 0.12, 0.1], [8.2, 149.9, 6.4, 2.95, 0.08, 0.14],
      [9, 163, 6, 3.06, 0.04, 0.18], [13.2, 175.4, 5.6, 3.1, 0, 0.22], [21.1, 191.5, 5.1, 3.04, -0.04, 0.26],
      [28.9, 207.7, 4.3, 2.88, -0.06, 0.28], [34.8, 223.5, 3.7, 2.67, -0.06, 0.28], [37.6, 240.1, 4.1, 2.5, -0.04, 0.26],
      [37.2, 257, 5.5, 2.4, 0, 0.22], [33.5, 273.5, 6.6, 2.43, 0.05, 0.17], [30.7, 287.1, 6.6, 2.53, 0.09, 0.13],
      [30.9, 301.1, 6, 2.69, 0.14, 0.08], [34.1, 314.6, 5.3, 2.86, 0.18, 0.04], [40.1, 327.2, 4.8, 3, 0.22, 0],
      [44.4, 334, 4.6, 3.06, 0.23, -0.01], [50.6, 347.9, 4.2, 3.1, 0.25, -0.03], [52.7, 363.1, 4, 3.04, 0.26, -0.04],
      [50.6, 378.3, 4.3, 2.9, 0.25, -0.03], [44.4, 392.2, 5.4, 2.72, 0.23, -0.01], [32.7, 410.9, 6.8, 2.49, 0.17, 0.05],
      [26.3, 424.1, 6.6, 2.41, 0.12, 0.1], [22.8, 438.3, 5.6, 2.42, 0.08, 0.14], [22.2, 452.9, 4.7, 2.51, 0.03, 0.19],
      [23.3, 467.8, 4.3, 2.67, -0.01, 0.23], [24.3, 482.8, 4.2, 2.85, -0.04, 0.26],
    ],
    keys: [[0, GREY, -60, 0.45, 0.3, 0.3, 0, 0.35]],
    grass: [0.7, 0.5],
    hills: [],
    ridges: [], basins: [],
    lakes: [],
    streams: [
      [-78, 640, -78, -60],
    ],
    bridges: [], clears: [],
    blobs: [
      [-14, 85.9, 22, 0.8, MIX_BROADLEAF], [60.1, 153.6, 34, 0.8, MIX_MIXED], [-1.1, 256.2, 20, 0.7, MIX_BIRCH],
      [104.4, 393.7, 36, 0.9, MIX_OAK], [-16.3, 474.5, 22, 0.8, MIX_BROADLEAF],
    ],
    trees: [
      [1.9, 124.9, OAK, 1.2], [43, 301.4, BIRCH, 1.1], [15.8, 417.9, HAWTHORN, 1],
    ],
    walls: [
      [RT, 40, 220, WALL_RUBBLE_LOW], [L, 250, 430, WALL_RUBBLE],
    ],
    fences: [
      [RT, 260, 511],
    ],
    props: [
      [PROP_SIGN_BEND, R, 110, -4.6, 0, 1], [PROP_SIGN_BEND, R, 330, -4.6, 0, 1],
    ],
    cam: [
      [0, 9, 2.8, -2, 5, -4, 50], [200, 12, 5.2, 3, -9, -10, 50], [420, 8, 2.2, -1.2, 3, -2, 50],
    ],
    procMoods: [[GREY, 2], [RAIN, 2], [DAWN, 1], [SUNRISE, 1]],
  },
];

// What lines the first link road (balance.prologueDetour), a scene's worth of things in road terms:
// s is metres from the link's start, lateral is metres right of the centreline.
//   walls, fences and props as above (props in frame R)   blobs [s, lateral, r, density, mix, treeScale]
//   trees [s, lateral, type, scale]   paint [s, lateral, rx, rz, rotDeg from the road, kind, strength]
export const detourDress = {
  walls: [
    [1, 56, 214, WALL_RUBBLE_LOW], [-1, 334, 432, WALL_RUBBLE], [1, 508, 566, WALL_RUBBLE_LOW],
    [1, 716, 842, WALL_RUBBLE], [-1, 868, 930, WALL_RUBBLE_LOW], [1, 1004, 1096, WALL_RUBBLE],
  ],
  fences: [
    [-1, 70, 206, 2.6], [1, 252, 330, 2.6], [-1, 470, 556, 2.4], [1, 604, 704, 2.6],
    [-1, 724, 806, 2.6], [-1, 966, 1064, 2.4],
  ],
  props: [
    [PROP_SIGN_BEND, R, 118, -4.4, 0, 1], [PROP_GATE, R, 221, -6, 90, 1], [PROP_BALE, R, 190, -21, 30, 1],
    [PROP_BALE, R, 194, -23, -15, 1], [PROP_BALE, R, 205, -19, 60, 1],
    [PROP_HOUSE_B, R, 272, -23, 68, 1], [PROP_SHED, R, 297, -19, -12, 1], [PROP_POSTBOX, R, 252, -5.2, 90, 1],
    [PROP_ROCK, R, 148, 9, 40, 1.4], [PROP_ROCK, R, 363, 8, 100, 1.9], [PROP_ROCK, R, 371, 11.5, 20, 1.1],
    [PROP_RUIN, R, 452, -42, 25, 1], [PROP_SIGN_CHIPPINGS, R, 488, -4.4, 0, 1],
    [PROP_SIGN_BEND, R, 690, -4.4, 0, 1], [PROP_ROCK, R, 660, -7, 70, 1.6], [PROP_GATE, R, 852, 6, 90, 1],
    [PROP_HOUSE_A, R, 905, -27, 80, 0.9], [PROP_BALE, R, 938, -16, 10, 1], [PROP_BALE, R, 945, -19, 75, 1],
    [PROP_ROCK, R, 985, 8.5, 15, 1.5], [PROP_SIGN_BEND, R, 1040, -4.4, 0, 1],
  ],
  blobs: [
    [96, 17, 7, 0.5, MIX_SCRUB, 0.9], [160, -22, 10, 0.55, MIX_BIRCH, 0.9], [262, -38, 16, 0.7, MIX_OAK, 1],
    [318, 15, 9, 0.5, MIX_SCRUB, 0.9], [392, -19, 11, 0.6, MIX_MIXED, 0.9], [438, 22, 13, 0.55, MIX_BIRCH, 0.85],
    [586, -18, 12, 0.55, MIX_MIXED, 0.8], [640, 24, 14, 0.6, MIX_CONIFER, 0.8],
    [742, 34, 13, 0.4, MIX_OAK, 0.8], [800, 58, 18, 0.45, MIX_MIXED, 0.8], [852, 30, 10, 0.5, MIX_SCRUB, 0.9],
    [884, -30, 13, 0.6, MIX_OAK, 0.9], [972, 20, 10, 0.55, MIX_BIRCH, 0.9], [1076, -22, 14, 0.6, MIX_MIXED, 0.9],
    // copses along the tops of the banks
    [690, 40, 9, 0.6, MIX_BIRCH, 0.85], [768, 46, 8, 0.7, MIX_CONIFER, 0.75], [826, 38, 10, 0.6, MIX_OAK, 0.8],
    [900, 44, 9, 0.6, MIX_CONIFER, 0.75], [950, 52, 11, 0.5, MIX_MIXED, 0.8],
  ],
  trees: [
    [62, 9, HAWTHORN, 0.9], [105, -8.5, HAWTHORN, 0.8], [134, 8, GORSE, 0.9], [138, 10.5, GORSE, 0.7],
    [232, 8.5, OAK, 0.8], [246, -16, OAK, 0.75], [300, 9, HAWTHORN, 0.9], [346, 8.5, GORSE, 0.9],
    [414, -9, OAK, 0.85], [476, 9, HAWTHORN, 0.85], [530, -9, BIRCH, 0.8], [536, -12, BIRCH, 0.65],
    [578, 9, OAK, 0.8], [676, 9.5, HAWTHORN, 0.9], [760, -9, HAWTHORN, 0.85], [826, -10, OAK, 0.9],
    [958, 9, GORSE, 0.9], [1018, -9, BIRCH, 0.85], [1110, 9, OAK, 0.8],
  ],
  paint: [
    [120, 26, 20, 46, 8, SUN, 0.45], [210, -30, 24, 40, -10, SUN, 0.5], [350, 24, 22, 44, 0, LUSH, 0.6],
    [520, 30, 26, 52, 12, SUN, 0.5], [690, -26, 20, 40, 0, LUSH, 0.55],
    [790, 46, 34, 70, -6, SUN, 0.75], [760, 18, 12, 44, 0, LUSH, 0.9], [870, 20, 14, 50, -5, LUSH, 0.9], [930, 34, 26, 50, 0, SUN, 0.6], [1050, -30, 24, 46, 14, LUSH, 0.6],
  ],
};
