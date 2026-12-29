// The Frame uniform block: its layout (JS offsets and GLSL text come from the one list below), the
// camera matrices, the sun and the mood values. Written once per frame from preallocated arrays.
import { turnToKeep, viewFov } from '../logic/camera.js';
import * as E from '../enums.js';
import { basis, invert, mat4, model, multiply, perspective, view } from './mat.js';

const DEG = Math.PI / 180;

// name, type, array length
const FIELDS = [
  ['uViewProj', 'mat4'],       // jittered
  ['uViewProjNJ', 'mat4'],
  ['uPrevViewProj', 'mat4'],   // previous frame, unjittered
  ['uInvViewProj', 'mat4'],    // of the jittered one
  ['uView', 'mat4'],
  ['uShadowMat', 'mat4', 3],   // world -> shadow uv and depth
  ['uCarDelta', 'mat4'],       // previous car matrix * inverse(current)
  ['uShadowSplits', 'vec4'],   // view distances, w = shadow map texel
  ['uShadowTexel', 'vec4'],    // world size of a texel per cascade
  ['uCamPos', 'vec4'],         // w = time
  ['uCamFwd', 'vec4'],
  ['uCamRight', 'vec4'],       // w = tan(half horizontal fov)
  ['uCamUp', 'vec4'],          // w = tan(half vertical fov)
  ['uScreen', 'vec4'],         // w, h, 1/w, 1/h of the internal target
  ['uSunDir', 'vec4'],         // towards the sun, w = intensity
  ['uSunColor', 'vec4'],       // w = cloud shadow coverage
  ['uSkyZenith', 'vec4'],
  ['uSkyHorizon', 'vec4'],
  ['uSkyGlow', 'vec4'],
  ['uCloud', 'vec4'],          // cover, darkness, scale, speed
  ['uCloudColor', 'vec4'],
  ['uFog', 'vec4'],            // density, height falloff, base y, anisotropy g
  ['uFogColor', 'vec4'],       // w = sun in-scatter
  ['uMist', 'vec4'],           // density, top y, noise scale, noise speed
  ['uWeather', 'vec4'],        // rain, wetness, wind, lightning flash
  ['uGrade', 'vec4'],          // exposure, contrast, saturation, warmth
  ['uGrade2', 'vec4'],         // lift, vignette, grain, bloom
  ['uShaft', 'vec4'],          // azimuth, width, strength, ambient scale
  ['uSunPatch', 'vec4'],       // x, z, radius, strength
  ['uPaintWin', 'vec4'],       // the painted map: corner x, z, 1 / side in metres
  ['uGround', 'vec4'],         // dryness bias, unsealed road 0..1
  ['uCarPos', 'vec4'],         // w = speed
  ['uCarFwd', 'vec4'],         // w = brake
  ['uHeadL', 'vec4'],          // w = intensity
  ['uHeadR', 'vec4'],
  ['uTailL', 'vec4'],
  ['uTailR', 'vec4'],
  ['uFrameInfo', 'vec4'],      // frame index, jitter x, jitter y (pixels), quality
  ['uDepth', 'vec4'],          // ndc z = depth * x + y; near, far
  ['uVeg', 'vec4'],            // grass height, gold shift, seed-head share, red share
  ['uFlowers', 'vec4'],        // white, yellow, pink, lushness of green growth
  ['uLeaf', 'vec4'],           // tree crowns: brightness, saturation, turn to blue-green; w = lake sheen
  ['uStone', 'vec4'],          // masonry tint, w = moss
  ['uAir', 'vec4'],            // aerial haze: density, start distance, height falloff, sun in-scatter
  ['uAirColor', 'vec4'],       // colour; w: extra haze per metre on the far ranges
  ['uSheets', 'vec4'],         // mist sheets: half thickness, spacing, undulation, start distance
  ['uGroundFog', 'vec4'],      // density, e-folding height above the ground, start distance
  ['uSkyFx', 'vec4'],          // high veil, sun disc, horizon haze height, low band strength
  ['uSkyBand', 'vec4'],        // colour of the light band low in the sky
  ['uDrift', 'vec4'],          // carried by the wind: clouds, mist, gusts (m); plant sway phase
  ['uDrift2', 'vec4'],         // leaf flutter phase, wind distance for cloud shadows, falling rain 0..1, its weight
  ['uRainVel', 'vec4'],        // velocity of the raindrops, w = shutter time of their streaks
  ['uCamVel', 'vec4'],         // velocity of the car, and so of the camera that follows it
  ['uFlashDir', 'vec4'],       // towards the lightning, w = how much it lights the cloud round it
  ['uFlame', 'vec4'],          // the exhaust flame: where, w = strength
];

export const F = {};
let size = 0;
const decl = [];
for (const [name, type, n = 1] of FIELDS) {
  F[name] = size;
  size += (type === 'mat4' ? 16 : 4) * n;
  decl.push(`  ${type} ${name}${n > 1 ? `[${n}]` : ''};`);
}
export const FRAME_GLSL = `layout(std140) uniform Frame {\n${decl.join('\n')}\n};\n`;
// Every geometry pass transforms with uPassViewProj, whatever it renders into.
export const PASS_GLSL = `layout(std140) uniform Pass {
  mat4 uPassViewProj;
  vec4 uPassInfo;   // pass id, shadow cascade, clip plane y, unused
};
`;

// Halton(2,3) jitter, in pixels around the centre
const JITTER = new Float32Array(16);
const ROLL_HEIGHT = 0.45; // m above the road, the axis the body leans about
for (let i = 0; i < 8; i++) {
  for (let axis = 0; axis < 2; axis++) {
    const base = axis ? 3 : 2;
    let f = 1, r = 0, n = i + 1;
    while (n > 0) { f /= base; r += f * (n % base); n = Math.floor(n / base); }
    JITTER[i * 2 + axis] = r - 0.5;
  }
}

export function createFrame(gl) {
  const data = new Float32Array(size);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.UNIFORM_BUFFER, buf);
  gl.bufferData(gl.UNIFORM_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, buf);
  const passData = new Float32Array(20);
  const passBuf = gl.createBuffer();
  gl.bindBuffer(gl.UNIFORM_BUFFER, passBuf);
  gl.bufferData(gl.UNIFORM_BUFFER, passData.byteLength, gl.DYNAMIC_DRAW);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, passBuf);
  return {
    data, buf, passData, passBuf,
    camBasis: new Float64Array(9), carBasis: new Float64Array(9), wheelBasis: new Float64Array(9),
    view: mat4(), proj: mat4(), viewProjNJ: mat4(), viewProj: mat4(), invViewProj: mat4(),
    prevViewProj: mat4(), car: mat4(), carWheels: mat4(), prevCar: mat4(), invCar: mat4(), carDelta: mat4(), shift: mat4(), tmp: mat4(),
    index: 0, reset: true, cut: -1, camX: 0, camY: 0, camZ: 0, rebase: 0, originZ: 0,
  };
}

export function uploadPass(gl, fr, viewProj, pass, cascade) {
  fr.passData.set(viewProj, 0);
  fr.passData[16] = pass;
  fr.passData[17] = cascade;
  gl.bindBuffer(gl.UNIFORM_BUFFER, fr.passBuf);
  gl.bufferSubData(gl.UNIFORM_BUFFER, 0, fr.passData);
}

export function uploadFrame(gl, fr) {
  gl.bindBuffer(gl.UNIFORM_BUFFER, fr.buf);
  gl.bufferSubData(gl.UNIFORM_BUFFER, 0, fr.data);
}

function vec4(d, at, x, y, z, w) {
  d[at] = x; d[at + 1] = y; d[at + 2] = z; d[at + 3] = w;
}

function env3(d, at, env, i, w) {
  vec4(d, at, env[i], env[i + 1], env[i + 2], w);
}

// A point in car space (x right, y up, z backwards) into world space.
function carPoint(d, at, m, x, y, z, w) {
  vec4(d, at, m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14], w);
}

// Weather that moves: drift, rain, the lightning's place in the sky and the exhaust flame.
function writeWeather(d, fr, gd, balance) {
  const r = balance.render;
  vec4(d, F.uDrift, gd.driftCloud, gd.driftMist, gd.driftGust, gd.phaseSway);
  // in play the rain has to read from a camera that never stops for it: a touch heavier than the film's
  vec4(d, F.uDrift2, gd.phaseLeaf, gd.driftWind, gd.rainFall, gd.filmActive ? Math.max(1, gd.rainFall) : 1.5);
  // the film's wind stands square to its shot, from the right as the video has it
  const h = gd.filmActive ? gd.filmAnchorH : Math.PI / 4;
  vec4(d, F.uRainVel, -Math.cos(h) * r.rainWind, -r.rainFall, -Math.sin(h) * r.rainWind, r.rainShutter);
  const sh = Math.sin(gd.carHeading), ch = Math.cos(gd.carHeading);
  vec4(d, F.uCamVel, sh * gd.carSpeed + ch * gd.carLatV, 0, -ch * gd.carSpeed + sh * gd.carLatV, 0);
  if (gd.boltCount > 0 && gd.boltAlpha > 0) {
    // between the cloud end of the trunk and its middle
    const b = gd.boltPts, mid = Math.min(gd.boltCount - 1, balance.lightning.mainSegments) * 3;
    const x = (b[0] + b[mid]) / 2 - gd.camX, y = (b[1] + b[mid + 1]) / 2 - gd.camY, z = (b[2] + b[mid + 2]) / 2 - gd.camZ;
    const len = Math.sqrt(x * x + y * y + z * z) || 1;
    vec4(d, F.uFlashDir, x / len, y / len, z / len, Math.max(gd.flash, gd.boltAlpha * 0.45));
  } else {
    // sheet lightning inside the cloud, up and to the left
    const yaw = gd.camYaw - 0.33;
    vec4(d, F.uFlashDir, Math.sin(yaw) * 0.95, 0.31, -Math.cos(yaw) * 0.95, gd.flash);
  }
  carPoint(d, F.uFlame, fr.car, -0.545, 0.3, 2.3, gd.flame);
}

// Camera, sun, mood and car into the block. Shadow matrices are filled by shadows.js afterwards.
export function writeFrame(fr, gd, balance, width, height, zeroToOne) {
  const d = fr.data, env = gd.env, r = balance.render;

  // a rebase moved the world: move what we remember with it, so nothing seems to have jumped
  if (fr.rebase !== gd.rebaseCount) {
    const shift = fr.originZ - gd.originZ;
    fr.shift[14] = -shift;
    multiply(fr.tmp, fr.prevViewProj, fr.shift);
    fr.prevViewProj.set(fr.tmp);
    fr.prevCar[14] += shift;
    fr.camZ += shift;
    fr.rebase = gd.rebaseCount;
  }
  fr.originZ = gd.originZ;
  // a cut in the film, a reset car or a new camera: nothing to reproject
  if (fr.cut !== gd.cutCount) { fr.cut = gd.cutCount; fr.reset = true; }
  const jx = gd.camX - fr.camX, jy = gd.camY - fr.camY, jz = gd.camZ - fr.camZ;
  if (jx * jx + jy * jy + jz * jz > r.warpDistance * r.warpDistance) fr.reset = true;
  fr.camX = gd.camX; fr.camY = gd.camY; fr.camZ = gd.camZ;

  const aspect = width / height, fov = viewFov(gd.camFov, aspect, r.portraitFov);
  const yaw = gd.filmActive && aspect < 1
    ? turnToKeep(gd.camYaw, gd.carX - gd.camX, gd.carZ - gd.camZ, Math.atan(Math.tan(fov / 2) * aspect * r.portraitKeep))
    : gd.camYaw;
  const b = basis(fr.camBasis, yaw, gd.camPitch, gd.camRoll);
  view(fr.view, b, gd.camX, gd.camY, gd.camZ);
  perspective(fr.proj, fov, aspect, r.near, r.far, zeroToOne);
  multiply(fr.viewProjNJ, fr.proj, fr.view);
  const j = (fr.index & 7) * 2;
  const px = JITTER[j], py = JITTER[j + 1];
  const nx = (2 * px) / width, ny = (2 * py) / height;
  fr.viewProj.set(fr.viewProjNJ);
  for (let c = 0; c < 4; c++) {
    fr.viewProj[c * 4] += nx * fr.viewProj[c * 4 + 3];
    fr.viewProj[c * 4 + 1] += ny * fr.viewProj[c * 4 + 3];
  }
  invert(fr.invViewProj, fr.viewProj);

  // the wheels stand on the ground's plane; the body leans and dives over them on its springs,
  // about an axis ROLL_HEIGHT above the road
  const wb = basis(fr.wheelBasis, gd.carHeading, gd.carPitch - gd.susPitch, gd.carRoll - gd.susRoll);
  model(fr.carWheels, wb, gd.carX, gd.carY, gd.carZ);
  const cb = basis(fr.carBasis, gd.carHeading, gd.carPitch, gd.carRoll);
  model(fr.car, cb, gd.carX + (wb[3] - cb[3]) * ROLL_HEIGHT, gd.carY + (wb[4] - cb[4]) * ROLL_HEIGHT, gd.carZ + (wb[5] - cb[5]) * ROLL_HEIGHT);
  if (fr.reset) {
    fr.prevViewProj.set(fr.viewProjNJ);
    fr.prevCar.set(fr.car);
  }
  invert(fr.invCar, fr.car);
  multiply(fr.carDelta, fr.prevCar, fr.invCar);

  d.set(fr.viewProj, F.uViewProj);
  d.set(fr.viewProjNJ, F.uViewProjNJ);
  d.set(fr.prevViewProj, F.uPrevViewProj);
  d.set(fr.invViewProj, F.uInvViewProj);
  d.set(fr.view, F.uView);
  d.set(fr.carDelta, F.uCarDelta);
  fr.prevViewProj.set(fr.viewProjNJ);
  fr.prevCar.set(fr.car);

  const ty = Math.tan(fov / 2), tx = ty * aspect;
  vec4(d, F.uCamPos, gd.camX, gd.camY, gd.camZ, gd.time);
  vec4(d, F.uCamFwd, b[6], b[7], b[8], 0);
  vec4(d, F.uCamRight, b[0], b[1], b[2], tx);
  vec4(d, F.uCamUp, b[3], b[4], b[5], ty);
  vec4(d, F.uScreen, width, height, 1 / width, 1 / height);

  const el = env[E.MP_SUN_EL] * DEG, az = gd.sunAz;
  vec4(d, F.uSunDir, Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el), env[E.MP_SUN_INT] * gd.sunDim);
  env3(d, F.uSunColor, env, E.MP_SUN_R, env[E.MP_CLOUD_SHADOW]);
  env3(d, F.uSkyZenith, env, E.MP_ZEN_R, 0);
  env3(d, F.uSkyHorizon, env, E.MP_HOR_R, 0);
  env3(d, F.uSkyGlow, env, E.MP_GLOW_R, 0);
  vec4(d, F.uCloud, env[E.MP_CLOUD_COVER], env[E.MP_CLOUD_DARK], env[E.MP_CLOUD_SCALE], env[E.MP_CLOUD_SPEED]);
  env3(d, F.uCloudColor, env, E.MP_CLOUD_R, 0);
  vec4(d, F.uFog, env[E.MP_FOG_DENSITY], env[E.MP_FOG_FALLOFF], env[E.MP_FOG_BASE], env[E.MP_FOG_G]);
  env3(d, F.uFogColor, env, E.MP_FOG_R, env[E.MP_FOG_SUN]);
  vec4(d, F.uMist, env[E.MP_MIST_DENSITY] * (gd.filmActive ? 1 : balance.render.playHaze), env[E.MP_MIST_TOP], env[E.MP_MIST_SCALE], env[E.MP_MIST_SPEED]);
  vec4(d, F.uWeather, env[E.MP_RAIN], env[E.MP_WET], env[E.MP_WIND], gd.flash);
  vec4(d, F.uGrade, env[E.MP_EXPOSURE], env[E.MP_CONTRAST], env[E.MP_SATURATION], env[E.MP_WARMTH]);
  vec4(d, F.uGrade2, env[E.MP_LIFT], env[E.MP_VIGNETTE], env[E.MP_GRAIN], env[E.MP_BLOOM]);
  vec4(d, F.uShaft, az + env[E.MP_SHAFT_AZ] * DEG, env[E.MP_SHAFT_WIDTH], env[E.MP_SHAFT_STRENGTH], env[E.MP_AMBIENT]);
  vec4(d, F.uSunPatch, gd.sunPatchX, gd.sunPatchZ, gd.sunPatchR, gd.sunPatchK);
  const side = balance.features.paintSize * balance.features.paintTexel;
  vec4(d, F.uPaintWin, gd.paintMapX - side / 2, gd.paintMapZ - side / 2, 1 / side, 0);
  vec4(d, F.uGround, env[E.MP_DRY], gd.filmActive ? gd.filmCh[E.FEV_GRAVEL] : 0, 0, 0);

  vec4(d, F.uCarPos, gd.carX, gd.carY, gd.carZ, gd.carSpeed);
  vec4(d, F.uCarFwd, cb[6], cb[7], cb[8], gd.carBrake);
  const head = env[E.MP_HEADLIGHTS], tail = env[E.MP_TAILLIGHTS] * 0.35 + gd.carBrake;
  carPoint(d, F.uHeadL, fr.car, -0.6, 0.62, -2.05, head);
  carPoint(d, F.uHeadR, fr.car, 0.6, 0.62, -2.05, head);
  carPoint(d, F.uTailL, fr.car, -0.7, 0.8, 2.15, tail);
  carPoint(d, F.uTailR, fr.car, 0.7, 0.8, 2.15, tail);

  vec4(d, F.uFrameInfo, fr.index, px, py, 1);
  vec4(d, F.uVeg, env[E.MP_VEG_HEIGHT], env[E.MP_VEG_GOLD], env[E.MP_VEG_SEED], env[E.MP_VEG_RED]);
  env3(d, F.uFlowers, env, E.MP_FLOWER_W, env[E.MP_VEG_LUSH]);
  vec4(d, F.uLeaf, env[E.MP_LEAF_GAIN], env[E.MP_LEAF_SAT], env[E.MP_LEAF_COOL], env[E.MP_LAKE_SHEEN]);
  env3(d, F.uStone, env, E.MP_STONE_R, env[E.MP_MOSS]);
  // the endless drive sees a little further than the film, so the road ahead stays readable
  const thick = gd.filmActive ? 1 : balance.render.playHaze;
  vec4(d, F.uAir, env[E.MP_AIR_DENSITY] * thick, env[E.MP_AIR_START], env[E.MP_AIR_FALLOFF], env[E.MP_AIR_SUN]);
  env3(d, F.uAirColor, env, E.MP_AIR_R, env[E.MP_AIR_FAR] * thick);
  vec4(d, F.uSheets, env[E.MP_MIST_THICK], env[E.MP_MIST_GAP], env[E.MP_MIST_ROUGH], env[E.MP_MIST_START]);
  vec4(d, F.uGroundFog, env[E.MP_GFOG_DENSITY] * thick, env[E.MP_GFOG_HEIGHT], env[E.MP_GFOG_START], 0);
  vec4(d, F.uSkyFx, env[E.MP_SKY_VEIL], env[E.MP_SKY_DISC], env[E.MP_SKY_HAZE], env[E.MP_SKY_BAND]);
  env3(d, F.uSkyBand, env, E.MP_BAND_R, env[E.MP_SKY_SCUD]);
  writeWeather(d, fr, gd, balance);
  if (zeroToOne) vec4(d, F.uDepth, 1, 0, r.near, r.far);
  else vec4(d, F.uDepth, 2, -1, r.near, r.far);
}
