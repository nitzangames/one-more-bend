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
export const PROP_COUNT = 16;

// Frame of a recipe prop entry: [type, frame, a, b, yawDeg, scale].
export const FRAME_ROAD = 0;   // a = s relative to the anchor, b = lateral (right positive)
export const FRAME_ANCHOR = 1; // a = x, b = z in the anchor frame

export const FEAT_HILL = 0;
export const FEAT_LAKE = 1;
export const FEAT_STREAM = 2;

export const VEG_BLOB = 0;
export const VEG_TREE = 1;
export const VEG_CLEAR = 2;

export const TRACK_BRIDGE = 1; // bit in trackFlags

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
export const RC_COUNT = 9;
