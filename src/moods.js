// The five looks, as measured from the mockup (docs/analysis). Colours are linear radiance as they
// reach the tonemapper, so a sky hex read off a frame converts straight back with lin().
import * as E from './enums.js';

// sRGB hex to linear RGB, optionally scaled.
function lin(hex, k = 1) {
  const out = [];
  for (let i = 0; i < 3; i++) {
    const c = ((hex >> (16 - i * 8)) & 255) / 255;
    out.push(k * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  }
  return out;
}

function row(m) {
  const r = new Float32Array(E.MP_COUNT);
  const set3 = (i, v) => { r[i] = v[0]; r[i + 1] = v[1]; r[i + 2] = v[2]; };
  r[E.MP_SUN_EL] = m.sunEl;
  set3(E.MP_SUN_R, m.sun);
  r[E.MP_SUN_INT] = m.sunInt;
  set3(E.MP_ZEN_R, m.zenith);
  set3(E.MP_HOR_R, m.horizon);
  set3(E.MP_GLOW_R, m.glow);
  r[E.MP_CLOUD_COVER] = m.cloud[0];
  r[E.MP_CLOUD_DARK] = m.cloud[1];
  r[E.MP_CLOUD_SCALE] = m.cloud[2];
  r[E.MP_CLOUD_SPEED] = m.cloud[3];
  set3(E.MP_CLOUD_R, m.cloudColor);
  r[E.MP_CLOUD_SHADOW] = m.cloudShadow;
  r[E.MP_FOG_DENSITY] = m.fog[0];
  r[E.MP_FOG_FALLOFF] = m.fog[1];
  r[E.MP_FOG_BASE] = m.fog[2];
  r[E.MP_FOG_G] = m.fog[3];
  set3(E.MP_FOG_R, m.fogColor);
  r[E.MP_FOG_SUN] = m.fogSun;
  r[E.MP_MIST_DENSITY] = m.mist[0];
  r[E.MP_MIST_TOP] = m.mist[1];
  r[E.MP_MIST_SCALE] = m.mist[2];
  r[E.MP_MIST_SPEED] = m.mist[3];
  r[E.MP_RAIN] = m.rain;
  r[E.MP_WET] = m.wet;
  r[E.MP_WIND] = m.wind;
  r[E.MP_LIGHTNING] = m.lightning;
  r[E.MP_EXPOSURE] = m.grade[0];
  r[E.MP_CONTRAST] = m.grade[1];
  r[E.MP_SATURATION] = m.grade[2];
  r[E.MP_WARMTH] = m.grade[3];
  r[E.MP_LIFT] = m.grade[4];
  r[E.MP_VIGNETTE] = m.grade[5];
  r[E.MP_GRAIN] = m.grade[6];
  r[E.MP_BLOOM] = m.grade[7];
  r[E.MP_SHAFT_AZ] = m.shaft[0];
  r[E.MP_SHAFT_WIDTH] = m.shaft[1];
  r[E.MP_SHAFT_STRENGTH] = m.shaft[2];
  r[E.MP_HEADLIGHTS] = m.headlights;
  r[E.MP_TAILLIGHTS] = m.tail;
  r[E.MP_AMBIENT] = m.ambient;
  r[E.MP_DRY] = m.dry;
  set3(E.MP_PAINT_R, m.paint);
  r[E.MP_VEG_HEIGHT] = m.veg[0];
  r[E.MP_VEG_GOLD] = m.veg[1];
  r[E.MP_VEG_SEED] = m.veg[2];
  r[E.MP_VEG_RED] = m.veg[3];
  set3(E.MP_FLOWER_W, m.flowers);
  r[E.MP_VEG_LUSH] = m.lush;
  r[E.MP_LEAF_GAIN] = m.leaf[0];
  r[E.MP_LEAF_SAT] = m.leaf[1];
  set3(E.MP_STONE_R, m.stone);
  r[E.MP_MOSS] = m.stone[3];
  return r;
}

const moods = [];
moods[E.MOOD_DAWN] = row({
  sunEl: 12, sun: [1.0, 0.85, 0.62], sunInt: 5.2,
  zenith: lin(0x4a70a0), horizon: lin(0x84a0b4), glow: [4.6, 3.6, 1.8],
  cloud: [0.3, 0.15, 1.0, 0.004], cloudColor: lin(0xb6bab6), cloudShadow: 0.25,
  fog: [0.0033, 0.024, -36, 0.7], fogColor: lin(0x536a7a), fogSun: 0.62,
  mist: [0.012, -10, 96, 1.2], rain: 0, wet: 0.75, wind: 0.35, lightning: 0,
  grade: [1.0, 1.04, 0.84, 0.0, 0.014, 0.16, 0.014, 0.07], shaft: [0, 0.2, 0], headlights: 0, tail: 0, ambient: 1.0, dry: -0.22,
  paint: [0.68, 0.70, 0.72],
  veg: [1.05, -0.06, 0.9, 0.0], flowers: [0.25, 0.1, 0], lush: 1.0, leaf: [0.95, 0.82], stone: [0.55, 0.55, 0.52, 0.3],
});
moods[E.MOOD_GREY] = row({
  sunEl: 19, sun: [1.0, 0.86, 0.64], sunInt: 9.5,
  zenith: lin(0x5f6c7b), horizon: lin(0x808d9b), glow: [0.1, 0.11, 0.12],
  cloud: [0.86, 0.35, 1.0, 0.006], cloudColor: lin(0x86929f), cloudShadow: 0.56,
  fog: [0.0009, 0.016, -30, 0.6], fogColor: lin(0x6c7a85), fogSun: 0.05,
  mist: [0.0022, -12, 96, 1.5], rain: 0, wet: 0.2, wind: 0.4, lightning: 0,
  grade: [1.08, 1.04, 0.78, 0.0, 0.012, 0.18, 0.014, 0.05], shaft: [0, 0.2, 0], headlights: 0, tail: 0, ambient: 1.0, dry: -0.04,
  paint: [0.82, 0.87, 0.94],
  veg: [1.0, -0.06, 0.4, 0.0], flowers: [0.9, 0.3, 0], lush: 1.05, leaf: [0.95, 0.85], stone: [0.8, 0.78, 0.68, 0.25],
});
moods[E.MOOD_STORM] = row({
  sunEl: 28, sun: [1.0, 0.8, 0.5], sunInt: 13,
  zenith: lin(0x525d68), horizon: lin(0x666f7a), glow: [0.05, 0.05, 0.05],
  cloud: [1.0, 0.85, 1.0, 0.012], cloudColor: lin(0x5c6876), cloudShadow: 0.82,
  fog: [0.0011, 0.014, -30, 0.7], fogColor: lin(0x515a62), fogSun: 0.1,
  mist: [0.002, -6, 96, 2.0], rain: 0.55, wet: 0.8, wind: 0.8, lightning: 0.12,
  grade: [1.0, 1.05, 1.0, 0.02, 0.006, 0.22, 0.016, 0.06], shaft: [0, 0.2, 0], headlights: 1, tail: 1, ambient: 1.0, dry: 0.08,
  paint: [1.18, 1.32, 1.55],
  veg: [1.0, 0.14, 0.6, 0.35], flowers: [0.35, 0.9, 0.7], lush: 0.76, leaf: [1.45, 0.68], stone: [1.12, 1.07, 0.82, 0.12],
});
moods[E.MOOD_RAIN] = row({
  sunEl: 20, sun: [1.0, 0.8, 0.56], sunInt: 8,
  zenith: lin(0x545b65), horizon: lin(0x737880), glow: [0.22, 0.2, 0.16],
  cloud: [1.0, 0.5, 1.3, 0.01], cloudColor: lin(0x696e76), cloudShadow: 0.64,
  fog: [0.0024, 0.018, -40, 0.66], fogColor: lin(0x6e7478), fogSun: 0.25,
  mist: [0.004, -10, 96, 2.0], rain: 0.85, wet: 0.9, wind: 0.7, lightning: 0.05,
  grade: [1.0, 1.02, 0.85, 0.01, 0.008, 0.24, 0.018, 0.08], shaft: [-27, 0.21, 0.85], headlights: 0, tail: 1, ambient: 1.75, dry: 0.02,
  paint: [0.65, 0.66, 0.68],
  veg: [1.05, -0.12, 0.9, 0.12], flowers: [0.65, 0.1, 0], lush: 0.95, leaf: [0.74, 0.72], stone: [0.78, 0.76, 0.66, 0.55],
});
moods[E.MOOD_SUNRISE] = row({
  sunEl: 10.8, sun: [1.0, 0.8, 0.52], sunInt: 4.2,
  zenith: lin(0x657d9e), horizon: lin(0x93a3ae), glow: [0.75, 0.66, 0.42],
  cloud: [0.52, 0.2, 1.1, 0.003], cloudColor: lin(0xaaa99a), cloudShadow: 0.2,
  fog: [0.0022, 0.035, -8, 0.72], fogColor: lin(0x7a7e6c), fogSun: 0.06,
  mist: [0.009, 0, 48, 0.6], rain: 0, wet: 0.3, wind: 0.15, lightning: 0,
  grade: [1.0, 0.98, 0.82, 0.0, 0.016, 0.1, 0.014, 0.08], shaft: [0, 0.2, 0], headlights: 0, tail: 0, ambient: 1.0, dry: -0.08,
  paint: [0.76, 0.76, 0.77],
  veg: [0.75, -0.14, 0.5, 0.0], flowers: [0.2, 0.5, 0], lush: 0.9, leaf: [1.0, 0.82], stone: [0.55, 0.55, 0.48, 0.35],
});

export { moods };
