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
  r[E.MP_LEAF_COOL] = m.leaf[2] || 0;
  r[E.MP_LAKE_SHEEN] = m.sheen || 0;
  set3(E.MP_STONE_R, m.stone);
  r[E.MP_MOSS] = m.stone[3];
  r[E.MP_AIR_DENSITY] = m.air[0];
  r[E.MP_AIR_START] = m.air[1];
  r[E.MP_AIR_FALLOFF] = m.air[2];
  r[E.MP_AIR_SUN] = m.air[3];
  r[E.MP_AIR_FAR] = m.air[4] || 0;
  set3(E.MP_AIR_R, m.airColor);
  r[E.MP_MIST_THICK] = m.sheets[0];
  r[E.MP_MIST_GAP] = m.sheets[1];
  r[E.MP_MIST_ROUGH] = m.sheets[2];
  r[E.MP_MIST_START] = m.sheets[3];
  r[E.MP_GFOG_DENSITY] = m.ground[0];
  r[E.MP_GFOG_HEIGHT] = m.ground[1];
  r[E.MP_GFOG_START] = m.ground[2];
  r[E.MP_SKY_VEIL] = m.skyFx[0];
  r[E.MP_SKY_DISC] = m.skyFx[1];
  r[E.MP_SKY_HAZE] = m.skyFx[2];
  r[E.MP_SKY_BAND] = m.skyFx[3];
  set3(E.MP_BAND_R, m.band);
  r[E.MP_SKY_SCUD] = m.scud || 0;
  return r;
}

const moods = [];
moods[E.MOOD_DAWN] = row({
  sunEl: 12, sun: [1.0, 0.85, 0.62], sunInt: 4.247,
  zenith: lin(0x7a90a8), horizon: lin(0x8badcb), glow: [1.982, 1.614, 0.8438],
  cloud: [0.3, 0.15, 1.0, 0.004], cloudColor: lin(0xa7a7a4), cloudShadow: 0.25,
  fog: [0.0008, 0.024, -36, 0.7], fogColor: lin(0x728289), fogSun: 0.51,
  mist: [0.01094, -23, 96, 1.2], rain: 0, wet: 0.75, wind: 0.35, lightning: 0,
  grade: [1.02, 1.08, 0.85, 0.018, 0.014, 0.16, 0.014, 0.07], shaft: [0, 0.2, 0], headlights: 0, tail: 0, ambient: 0.8586, dry: -0.32,
  paint: [0.60, 0.60, 0.59],
  veg: [1.05, -0.06, 0.9, 0.0], flowers: [0.25, 0.1, 0], lush: 0.9, leaf: [0.836, 0.82], stone: [0.55, 0.55, 0.52, 0.3],
  air: [0.0018, 40, 0.004, 0.74], airColor: lin(0x7892a4), sheets: [2.5, 10, 8, 30], ground: [0, 3, 40], skyFx: [0.6, 1, 0.05, 0], band: lin(0x000000),
});
moods[E.MOOD_GREY] = row({
  sunEl: 19, sun: [1.0, 0.86, 0.64], sunInt: 5,
  zenith: lin(0x5d6166), horizon: lin(0x6a7784), glow: [0.1, 0.11, 0.12],
  cloud: [0.95, 0.12, 0.7, 0.006], cloudColor: lin(0x9eb3cb), cloudShadow: 0.26,
  fog: [0.0004, 0.016, -30, 0.6], fogColor: lin(0xaba699), fogSun: 0.05,
  mist: [0.0022, -12, 96, 1.5], rain: 0, wet: 0.2, wind: 0.4, lightning: 0,
  grade: [1, 1.19, 0.92, -0.005, 0.004, 0.28, 0.014, 0.05], shaft: [0, 0.2, 0], headlights: 0, tail: 0, ambient: 2.003, dry: 0.12,
  paint: [0.58, 0.575, 0.55],
  veg: [1.0, -0.14, 0.4, 0.0], flowers: [0.9, 0.3, 0], lush: 0.8, leaf: [1, 0.85], stone: [0.8, 0.78, 0.68, 0.25],
  air: [0.001, 140, 0.004, 0.02, 0.006], airColor: lin(0x616f8a), sheets: [2.5, 6, 5, 60], ground: [0, 3, 60], skyFx: [0, 0, 0.04, 0], band: lin(0x000000),
});
moods[E.MOOD_STORM] = row({
  sunEl: 28, sun: [1.0, 0.8, 0.5], sunInt: 15.6,
  zenith: lin(0x495059), horizon: lin(0x585f68), glow: [0.05, 0.05, 0.05],
  cloud: [1.0, 0.4, 0.8, 0.012], cloudColor: lin(0x637486), cloudShadow: 0.9,
  fog: [0.00143, 0.014, -30, 0.7], fogColor: lin(0x63696d), fogSun: 0.1,
  mist: [0.002, -6, 96, 2.0], rain: 0.55, wet: 0.8, wind: 0.8, lightning: 0.12,
  grade: [0.9476, 1, 0.904, 0.032, 0.006, 0.14, 0.016, 0.06], shaft: [0, 0.2, 0], headlights: 1, tail: 1, ambient: 1.1, dry: 0.08,
  paint: [1.18, 1.32, 1.55],
  veg: [0.85, 0.0, 0.5, 0.2], flowers: [0.25, 0.5, 0.4], lush: 0.85, leaf: [1.05, 0.68], stone: [0.82, 0.82, 0.74, 0.2],
  air: [0.001396, 50, 0.004, 0.05, 0.005], airColor: lin(0x72757c), sheets: [2.5, 6, 5, 60], ground: [0, 3, 60], skyFx: [0.2, 0, 0.03, 0.45], band: lin(0x67665f),
});
moods[E.MOOD_RAIN] = row({
  sunEl: 20, sun: [1, 0.68, 0.36], sunInt: 5.12,
  zenith: lin(0x545f6e), horizon: lin(0x676c73), glow: [0.22, 0.2, 0.16],
  cloud: [1.0, 0.5, 1.3, 0.01], cloudColor: lin(0x8f949c), cloudShadow: 0.64,
  fog: [0.00045, 0.01152, -40, 0.66], fogColor: lin(0x707a82), fogSun: 0.05,
  mist: [0.0004, 0, 96, 2.0], rain: 0.85, wet: 0.9, wind: 0.7, lightning: 0.05,
  grade: [1.02, 1.03, 1.0, 0.004, 0.009, 0.24, 0.018, 0.08], shaft: [-27, 0.3, 1.12], headlights: 0, tail: 1, ambient: 1.9, dry: -0.14,
  paint: [0.43, 0.45, 0.455],
  veg: [1.05, -0.06, 0.9, 0.02], flowers: [0.65, 0.1, 0], lush: 0.95, leaf: [0.85, 0.74], stone: [0.55, 0.56, 0.52, 0.55],
  air: [0.00075, 60, 0.006, 0.06, 0.0016], airColor: lin(0x6a737c), sheets: [4.0, 10, 8, 40], ground: [0, 3, 40], skyFx: [0.3, 0, 0.08, 0], band: lin(0x000000), scud: 0.7,
});
moods[E.MOOD_SUNRISE] = row({
  sunEl: 10.8, sun: [1.0, 0.74, 0.43], sunInt: 7.5,
  zenith: lin(0x8391a9), horizon: lin(0xb0cae2), glow: [1.0, 0.74, 0.35],
  cloud: [0.52, 0.2, 1.1, 0.003], cloudColor: lin(0xb4bbb9), cloudShadow: 0.2,
  fog: [0.0015, 0.035, -8, 0.72], fogColor: lin(0x766f5e), fogSun: 0.4,
  mist: [0.006187, 0, 48, 0.6], rain: 0, wet: 0.8, wind: 0.15, lightning: 0,
  grade: [1.05, 1.06, 1.12, 0.045, 0.01, 0.1, 0.014, 0.08], shaft: [0, 0.2, 0], headlights: 0, tail: 0, ambient: 1.35, dry: 0.18,
  paint: [0.76, 0.76, 0.77],
  veg: [0.78, -0.14, 0.45, 0.0], flowers: [0.18, 0.22, 0], lush: 0.9, leaf: [1.0, 0.92], stone: [0.55, 0.55, 0.48, 0.35],
  air: [0.0013, 30, 0.008, 0.54], airColor: lin(0x929fa0), sheets: [2, 8, 5, 30], ground: [0.0196, 3.6, 28], skyFx: [0.3, 0, 0.08, 0], band: lin(0x000000),
});

// What one camera on one piece of land wants is not what the drive wants everywhere: run over any land,
// the film's values for its cloudy shots take the colour out of the grass and the paint off the car,
// and its dawn and sunrise go murky. The film keeps its own here; rain is the same for both.
const filmMoods = moods.slice();
filmMoods[E.MOOD_GREY] = row({
  sunEl: 19, sun: [1.0, 0.86, 0.6], sunInt: 8.2,
  zenith: lin(0x565a5f), horizon: lin(0x636f7c), glow: [0.1, 0.11, 0.12],
  cloud: [0.95, 0.07, 0.6, 0.006], cloudColor: lin(0x8292a5), cloudShadow: 0.6,
  fog: [0.0004, 0.016, -30, 0.6], fogColor: lin(0xaba699), fogSun: 0.05,
  mist: [0.0022, -12, 96, 1.5], rain: 0, wet: 0.2, wind: 0.4, lightning: 0,
  grade: [1.17, 1.08, 0.92, -0.005, 0.004, 0.28, 0.014, 0.05], shaft: [0, 0.2, 0], headlights: 0, tail: 0, ambient: 2.0, dry: 0.08,
  paint: [0.48, 0.475, 0.455], sheen: 0.82,
  veg: [0.95, -0.24, 0.3, 0.0], flowers: [0.25, 0.15, 0], lush: 0.8, leaf: [0.55, 0.85, 0.6], stone: [0.56, 0.55, 0.45, 0.45],
  air: [0.0008, 140, 0.004, 0.02, 0.0016], airColor: lin(0x5f7388), sheets: [2.5, 6, 5, 60], ground: [0, 3, 60], skyFx: [0, 0, 0.04, 0], band: lin(0x000000),
});
filmMoods[E.MOOD_STORM] = row({
  sunEl: 28, sun: [1.0, 0.77, 0.43], sunInt: 16.5,
  zenith: lin(0x474e57), horizon: lin(0x5d646c), glow: [0.05, 0.05, 0.05],
  cloud: [1.0, 0.55, 0.9, 0.012], cloudColor: lin(0x68788e), cloudShadow: 0.86,
  fog: [0.0009, 0.014, -30, 0.7], fogColor: lin(0x63696d), fogSun: 0.1,
  mist: [0.002, -6, 96, 2.0], rain: 0.55, wet: 0.8, wind: 0.8, lightning: 0.12,
  grade: [1.04, 0.95, 0.904, 0.032, 0.006, 0.14, 0.016, 0.06], shaft: [0, 0.2, 0], headlights: 1, tail: 1, ambient: 1.6, dry: 0.08,
  paint: [0.46, 0.51, 0.6],
  veg: [0.85, -0.3, 0.3, 0.1], flowers: [0.25, 0.5, 0.4], lush: 0.85, leaf: [0.5, 0.95, 0.25], stone: [0.78, 0.72, 0.55, 0.2],
  air: [0.0006, 150, 0.004, 0.05, 0.0012], airColor: lin(0x72757c), sheets: [2.5, 6, 5, 60], ground: [0, 3, 60], skyFx: [0.2, 0, 0.03, 0.45], band: lin(0x67665f),
});
filmMoods[E.MOOD_DAWN] = row({
  sunEl: 12, sun: [1.0, 0.85, 0.62], sunInt: 4.247,
  zenith: lin(0x76899f), horizon: lin(0x89aacc), glow: [1.9, 1.52, 0.55],
  cloud: [0.3, 0.15, 1.0, 0.004], cloudColor: lin(0xa7a7a4), cloudShadow: 0.25,
  fog: [0.0008, 0.024, -36, 0.7], fogColor: lin(0x6c8080), fogSun: 0.56,
  mist: [0.01094, -23, 96, 1.2], rain: 0, wet: 0.75, wind: 0.35, lightning: 0,
  grade: [1.02, 1.08, 0.85, 0.018, 0.014, 0.16, 0.014, 0.07], shaft: [0, 0.2, 0], headlights: 0, tail: 0, ambient: 0.8586, dry: -0.32,
  paint: [0.60, 0.60, 0.59],
  veg: [1.05, -0.06, 0.9, 0.0], flowers: [0.25, 0.1, 0], lush: 0.9, leaf: [0.836, 0.82], stone: [0.55, 0.55, 0.52, 0.3],
  air: [0.0013, 60, 0.004, 1.1], airColor: lin(0x688aa2), sheets: [2.5, 10, 8, 30], ground: [0, 3, 40], skyFx: [0.6, 1, 0.05, 0], band: lin(0x000000),
});
filmMoods[E.MOOD_SUNRISE] = row({
  sunEl: 10.8, sun: [1.0, 0.8, 0.52], sunInt: 2.5,
  zenith: lin(0x94979c), horizon: lin(0x9fcbf6), glow: [0.68, 0.57, 0.27],
  cloud: [0.52, 0.2, 1.1, 0.003], cloudColor: lin(0xb4bbb9), cloudShadow: 0.2,
  fog: [0.002603, 0.035, -8, 0.72], fogColor: lin(0x5f6857), fogSun: 0.26,
  mist: [0.006187, 0, 48, 0.6], rain: 0, wet: 0.8, wind: 0.15, lightning: 0,
  grade: [0.85, 1.0, 1.08, 0.05, 0.02, 0.1, 0.014, 0.08], shaft: [0, 0.2, 0], headlights: 0, tail: 0, ambient: 1.17, dry: 0.12,
  paint: [0.76, 0.76, 0.77],
  veg: [0.44, -0.14, 0.06, 0.0], flowers: [0, 0, 0], lush: 0.45, leaf: [0.82, 0.82], stone: [0.55, 0.55, 0.48, 0.35],
  air: [0.0013, 30, 0.008, 0.62], airColor: lin(0x718fa4), sheets: [2, 8, 5, 30], ground: [0.0196, 3.6, 28], skyFx: [0.3, 0, 0.08, 0], band: lin(0x000000),
});

export { moods, filmMoods };
