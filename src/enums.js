// Integer enums shared by logic and board. Values index arrays, so keep them dense.

// Moods. gd.mood[MOOD_x] is the blend weight of that preset (values come from the renderer task).
export const MOOD_DAWN = 0;
export const MOOD_GREY = 1;
export const MOOD_STORM = 2;
export const MOOD_RAIN = 3;
export const MOOD_SUNRISE = 4;
export const MOOD_COUNT = 5;

export const TREE_OAK = 0;
export const TREE_BIRCH = 1;
export const TREE_SPRUCE = 2;
export const TREE_JUNIPER = 3;
export const TREE_GORSE = 4;
export const TREE_HAWTHORN = 5;
export const TREE_COUNT = 6;
export const TREES_PER_BLOCK = 64;

// Tree species mixes used by recipe blobs (weights in balance.treeMixes).
export const MIX_BROADLEAF = 0;
export const MIX_CONIFER = 1;
export const MIX_SCRUB = 2;
export const MIX_BIRCH = 3;
export const MIX_OAK = 4;
export const MIX_MIXED = 5;
export const MIX_COUNT = 6;

export const WALL_NONE = 0;
export const WALL_RUBBLE = 1;
export const WALL_RUBBLE_TALL = 2;
export const WALL_RUBBLE_LOW = 3;
export const WALL_RUBBLE_DARK = 4;
export const WALL_PARAPET = 5;
export const WALL_STYLE_COUNT = 6;

export const PROP_SIGN_BUMP = 0;
export const PROP_SIGN_BEND = 1;
export const PROP_SIGN_CHIPPINGS = 2;
export const PROP_MARKER_POST = 3;
export const PROP_GATE = 4;
export const PROP_RUIN = 5;
export const PROP_TURBINE = 6;
export const PROP_HOUSE_A = 7;
export const PROP_HOUSE_B = 8;
export const PROP_POLE = 9;
export const PROP_POLE_LAMP = 10;
export const PROP_POSTBOX = 11;
export const PROP_VILLAGE_SIGN = 12;
export const PROP_BALE = 13;
export const PROP_FENCE_POST = 14;
export const PROP_ROCK = 15;
export const PROP_PILLAR = 16; // stone pillar ending a wall
export const PROP_DISH = 17;   // radio dish on a far hill
export const PROP_CHURNS = 18;
export const PROP_SHED = 19;      // the stone outbuilding in the near corner of the village
export const PROP_JETTY = 20;
export const PROP_BOARDS = 21;    // advertising boards on a roadside fence
export const PROP_PLATE_POST = 22;
export const PROP_STAY = 23;      // strut leaning against a pole
export const PROP_COUNT = 24;

// Frame of a recipe prop entry: [type, frame, a, b, yawDeg, scale].
export const FRAME_ROAD = 0;   // a = s relative to the anchor, b = lateral (right positive)
export const FRAME_ANCHOR = 1; // a = x, b = z in the anchor frame

export const FEAT_HILL = 0;
export const FEAT_LAKE = 1;
export const FEAT_STREAM = 2;
export const FEAT_RIDGE = 3; // a crest line with absolute heights: raises the ground up to it
export const FEAT_BASIN = 4; // an ellipse that flattens the natural landform towards a level

// painted light on the land (recipe `paint`, logic/paint.js): the channel it goes to
export const PAINT_SUN = 0;   // a pool of sun through the clouds
export const PAINT_SHADE = 1; // a hollow or cloud shadow, darker growth
export const PAINT_EARTH = 2; // bare soil, worn tracks, rock showing through
export const PAINT_LUSH = 3;  // fresh green growth that the low sun shines through

export const VEG_BLOB = 0;
export const VEG_TREE = 1;
export const VEG_CLEAR = 2;

export const TRACK_BRIDGE = 1; // bit in trackFlags

export const MAX_KEYS = 64; // surface/mood keys per recipe

export const SURF_WET = 0;
export const SURF_PUDDLE = 1;
export const SURF_DIRT = 2;
export const SURF_DASH = 3;
export const SURF_STRIDE = 4;

// Recipe ids = index into balance.recipes.
export const RC_A_DAWN = 0;
export const RC_B_LAKE_BRIDGE = 1;
export const RC_D_RIDGE = 2;
export const RC_E_VILLAGE = 3;
export const RC_LINK = 4;
export const RC_FOREST = 5;
export const RC_MOOR = 6;
export const RC_HAIRPINS = 7;
export const RC_LAKESIDE = 8;
export const RC_VALLEY_CLIMB = 9;
export const RC_RIVERSIDE = 10;
export const RC_COUNT = 11;

// Render passes a scene module is asked to draw into.
export const PASS_MAIN = 0;
export const PASS_SHADOW = 1;
export const PASS_REFLECT = 2;

// Layers of the matAlbedo / matNormal texture arrays.
export const MAT_GRASS = 0;
export const MAT_DRYGRASS = 1;
export const MAT_SOIL = 2;
export const MAT_TARMAC = 3;
export const MAT_GRAVEL = 4;
export const MAT_ROCK = 5;
export const MAT_STONE = 6;
export const MAT_PLASTER = 7;
export const MAT_SLATE = 8;
export const MAT_BARK = 9;
export const MAT_WOOD = 10;
export const MAT_FORESTFLOOR = 11;
export const MAT_COUNT = 12;

// Indices into gd.env, the blended mood parameters (colours are linear, distances metres).
export const MP_SUN_EL = 0;        // degrees
export const MP_SUN_R = 1;         // 1..3
export const MP_SUN_INT = 4;
export const MP_ZEN_R = 5;         // 5..7
export const MP_HOR_R = 8;         // 8..10
export const MP_GLOW_R = 11;       // 11..13
export const MP_CLOUD_COVER = 14;
export const MP_CLOUD_DARK = 15;
export const MP_CLOUD_SCALE = 16;
export const MP_CLOUD_SPEED = 17;
export const MP_CLOUD_R = 18;      // 18..20
export const MP_CLOUD_SHADOW = 21;
export const MP_FOG_DENSITY = 22;
export const MP_FOG_FALLOFF = 23;
export const MP_FOG_BASE = 24;     // relative to the road height
export const MP_FOG_G = 25;
export const MP_FOG_R = 26;        // 26..28
export const MP_FOG_SUN = 29;
export const MP_MIST_DENSITY = 30;
export const MP_MIST_TOP = 31;     // relative to the road height
export const MP_MIST_SCALE = 32;
export const MP_MIST_SPEED = 33;
export const MP_RAIN = 34;
export const MP_WET = 35;
export const MP_WIND = 36;
export const MP_LIGHTNING = 37;    // strikes per second
export const MP_EXPOSURE = 38;
export const MP_CONTRAST = 39;
export const MP_SATURATION = 40;
export const MP_WARMTH = 41;
export const MP_LIFT = 42;
export const MP_VIGNETTE = 43;
export const MP_GRAIN = 44;
export const MP_BLOOM = 45;
export const MP_SHAFT_AZ = 46;     // degrees, relative to the sun azimuth
export const MP_SHAFT_WIDTH = 47;  // radians
export const MP_SHAFT_STRENGTH = 48;
export const MP_HEADLIGHTS = 49;
export const MP_TAILLIGHTS = 50;
export const MP_AMBIENT = 51;
export const MP_DRY = 52; // shifts the turf towards straw
export const MP_PAINT_R = 53;    // 53..55: how the car's paint is exposed in this mood
export const MP_VEG_HEIGHT = 56; // grass height multiplier
export const MP_VEG_GOLD = 57;   // shifts meadow grass from green (-) towards golden straw (+)
export const MP_VEG_SEED = 58;   // share of blades carrying a seed head
export const MP_VEG_RED = 59;    // share of the gold that turns reddish
export const MP_FLOWER_W = 60;   // cow parsley and daisies, 0..1
export const MP_FLOWER_Y = 61;   // buttercups and hawkbit
export const MP_FLOWER_P = 62;   // willowherb
export const MP_VEG_LUSH = 63;   // brightness of the green leaf tips
export const MP_LEAF_GAIN = 64;  // brightness of tree crowns
export const MP_LEAF_SAT = 65;   // and how much colour they keep
export const MP_STONE_R = 66;   // tint of walls and masonry
export const MP_STONE_G = 67;
export const MP_STONE_B = 68;
export const MP_MOSS = 69;      // share of stone tops grown over
// aerial perspective: the haze that grows with distance, apart from the fog lying in the valleys
export const MP_AIR_DENSITY = 70;  // 1/m
export const MP_AIR_START = 71;    // m of clear air in front of the camera
export const MP_AIR_FALLOFF = 72;  // 1/m of height above the camera
export const MP_AIR_SUN = 73;      // warm in-scatter on the sun's side
export const MP_AIR_R = 74;        // 74..76
// mist: MP_MIST_TOP is the highest of four level sheets, MP_MIST_DENSITY their peak density
export const MP_MIST_THICK = 77;   // m, half thickness of a sheet
export const MP_MIST_GAP = 78;     // m from one sheet down to the next
export const MP_MIST_ROUGH = 79;   // m by which a sheet rises and falls
export const MP_MIST_START = 80;   // m from the camera before mist begins
// ground fog follows the terrain
export const MP_GFOG_DENSITY = 81;
export const MP_GFOG_HEIGHT = 82;  // m, e-folding height above the ground
export const MP_GFOG_START = 83;   // m
export const MP_SKY_VEIL = 84;     // thin streaked high cloud, 0..1
export const MP_SKY_DISC = 85;     // how clearly the sun's disc shows, 0..1
export const MP_SKY_HAZE = 86;     // height of the haze along the horizon (sine of the elevation)
export const MP_SKY_BAND = 87;     // strength of a lighter band low in the sky
export const MP_BAND_R = 88;       // 88..90
export const MP_AIR_FAR = 91;    // 1/m of extra haze beyond balance distance, so far ranges go blue
export const MP_SKY_SCUD = 92;   // contrast of the ragged cloud hanging under a rain sky
export const MP_LEAF_COOL = 93; // how far crowns turn to blue-green
export const MP_LAKE_SHEEN = 94; // how much pale sky a rippled lake shows in place of its far bank
export const MP_COUNT = 95;

// Game camera modes (C cycles).
export const CAM_CINEMATIC = 0;
export const CAM_CHASE = 1;
export const CAM_HOOD = 2;
export const CAM_COUNT = 3;

// Particle kinds (gd.partKind).
export const PK_SPRAY = 0;  // white mist off wet road
export const PK_DUST = 1;   // warm grey, dry dirt
export const PK_GRASS = 2;  // clumps and mud flecks
export const PK_SMOKE = 3;  // exhaust puff
export const PK_SPARK = 4;  // scrape against stone
export const PK_FLAME = 5;  // exhaust flame, lives a few frames
export const PK_DROP = 6;   // water droplets flung off a wet wheel
export const PK_SPLASH = 7; // the crown of white water out of a puddle
export const PK_COUNT = 8;

// gd.filmState
export const FILM_OFF = 0;
export const FILM_BAKING = 1; // the world of the next shot is being baked; do not draw
export const FILM_PLAY = 2;

// Film timeline events [type, firstFrame, lastFrame, valueAtFirst, valueAtLast]; index of gd.filmCh.
export const FEV_BRAKE = 0;
export const FEV_FLASH = 1; // lightning light level
export const FEV_BOLT = 2;  // opacity of the shot's bolt
export const FEV_HEAD = 3;  // headlights
export const FEV_FLAME = 4; // exhaust flame
export const FEV_SPLASH = 5; // puddle hit
export const FEV_DUST = 6;
export const FEV_MUD = 7;   // flecks thrown by the rear wheels
export const FEV_SPRAY = 8; // scale of the wheel spray
export const FEV_RAIN = 9;  // how thick the falling rain shows
export const FEV_GRAVEL = 10; // 0..1: the road is unsealed here (the look only)
export const FEV_COUNT = 11;

// Picture quality (gd.quality): three fixed render scales, or adaptive.
export const QUALITY_LOW = 0;
export const QUALITY_MEDIUM = 1;
export const QUALITY_HIGH = 2;
export const QUALITY_AUTO = 3;
export const QUALITY_COUNT = 4;

// Rows of the pause menu, top to bottom (logic/menu.js, board/ui.js).
export const MI_RESUME = 0;
export const MI_CAMERA = 1;
export const MI_AUTOPILOT = 2;
export const MI_QUALITY = 3;
export const MI_VOLUME = 4;
export const MI_SOUND = 5;
export const MI_HUD = 6;
export const MI_FPS = 7;
export const MI_FULLSCREEN = 8;
export const MI_SEED = 9;
export const MI_NEW_WORLD = 10;
export const MI_FILM = 11;
export const MI_RECORD = 12;
export const MI_RESET = 13;
export const MI_COUNT = 14;

// Short messages on screen (gd.note; gd.noteSeq moves when a new one is posted).
export const NOTE_NONE = 0;
export const NOTE_SOUND_ON = 1;
export const NOTE_SOUND_OFF = 2;
export const NOTE_CAMERA = 3;
export const NOTE_AUTOPILOT_ON = 4;
export const NOTE_AUTOPILOT_OFF = 5;
export const NOTE_STUCK = 6;
export const NOTE_HOW_TO_DRIVE = 7;
export const NOTE_RECORD_FAILED = 8;
export const NOTE_ROAD_START = 9;
export const NOTE_ROAD_END = 10;
export const NOTE_COUNT = 11;

// classes of device (logic/device.js picks one, balance.tiers holds what it draws)
export const TIER_FULL = 0;
export const TIER_PHONE = 1;
export const TIER_LOW = 2;
