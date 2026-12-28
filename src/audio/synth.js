// The whole soundscape as arithmetic: a turbo four, tyres, wind, rain, thunder, birds and a stream,
// written into sample blocks from one vector of parameters. No Web Audio and no allocation while
// rendering, so it runs in an AudioWorklet, in an offline render and under node.

// Indices of the parameter vector (audio/params.js fills it).
export const S_RPM = 0;
export const S_LOAD = 1;     // throttle, 0..1
export const S_SPEED = 2;    // m/s
export const S_SHIFT = 3;    // 1 while the gearbox cuts the drive
export const S_ENGINE = 4;   // 0..1 engine heard at all
export const S_WET = 5;      // road wetness
export const S_GRAVEL = 6;   // unsealed road or verge under the wheels
export const S_SLIP = 7;     // tyres sliding
export const S_SCRAPE = 8;   // body against a wall
export const S_SPRAY = 9;    // water thrown by the wheels
export const S_RAIN = 10;
export const S_WIND = 11;    // weather wind
export const S_DIST = 12;    // camera to car, m
export const S_PAN = 13;     // car left (-1) or right (1) of the view
export const S_CALM = 14;    // birdsong weather
export const S_STREAM = 15;  // running water nearby
export const S_RUSH = 16;    // how loud the air rushing past the car is
export const S_STRIKES = 17; // count of lightning strikes
export const S_DELAY = 18;   // s from the latest strike to its thunder
export const S_POPS = 19;    // count of exhaust pop bursts
export const S_SPLASHES = 20; // count of puddle hits
export const S_COUNT = 21;

// Mix levels, tuned against the mockup's soundtrack shot by shot (not copied from it: nothing of that
// file is in the game).
export const MIX = {
  engine: 0.17, intake: 0.075, whistle: 0.008, blowOff: 0.1, pops: 0.42,
  roar: 0.12, tread: 0.038, hiss: 0.022, gravel: 0.2, squeal: 0.04, scrub: 0.07, scrape: 0.2, spray: 0.012, splash: 0.14,
  wind: 0.36, windSpeed: 1.9,
  rain: 0.113, drops: 0.08, patter: 0.034,
  crack: 0.19, rumble: 0.05, thunderSend: 0.6,
  birds: 0.019, stream: 0.075,
};

const TAU = Math.PI * 2;
const SMOOTHED = S_STRIKES; // the counters and the delay are taken as they are
// seconds for a parameter to move most of the way to a new value
const TAU_S = [0.04, 0.05, 0.1, 0.015, 0.2, 0.3, 0.15, 0.08, 0.03, 0.15, 0.25, 0.3, 0.05, 0.1, 1.5, 0.8, 0.3];
const CYL = [1, 0.86, 0.95, 0.9]; // unequal cylinders give the half-order burble

// biquad slots
const ENG_LP = 0, ENG_R1 = 1, ENG_R2 = 2, ENG_R3 = 3, INTAKE = 4, AIR_L = 5, AIR_R = 6, ROAR = 7, HISS_HP = 8,
  HISS_LP = 9, GRAVEL = 10, SQUEAL = 11, SCRAPE = 12, SPRAY = 13, SPLASH = 14, WIND_L = 15, WIND_R = 16,
  RAIN_HP_L = 17, RAIN_HP_R = 18, RAIN_LP_L = 19, RAIN_LP_R = 20, DROP = 21, PATTER = 22, POP = 23, BOV = 24,
  CRACK = 25, RUMBLE = 26, RUMBLE2 = 27, STREAM = 28, BUBBLE1 = 29, BUBBLE2 = 30, ENG_HP = 31, TREAD = 32, WIND_L2 = 33, WIND_R2 = 34, CRACK_LP = 35, FILTERS = 36;

export function createSynth(sampleRate, seed = 1) {
  return {
    sr: sampleRate,
    rng: (seed * 2654435761) >>> 0 || 1,
    v: new Float64Array(S_COUNT),      // smoothed parameters
    started: 0,
    c: new Float64Array(FILTERS * 5),  // b0 b1 b2 a1 a2
    z: new Float64Array(FILTERS * 2),  // transposed direct form II state
    phase: 0, cyl: 0, amp: 1, rough: 0, // engine
    pink: new Float64Array(3),
    boost: 0, lastLoad: 0, bov: 0, bovPhase: 0, whistle: 0,
    pops: 0, popsSeen: 0, popLeft: 0, popWait: 0, popEnv: 0, popThump: 0,
    splashSeen: 0, splashEnv: 0, splashTime: 1,
    strikeSeen: 0, thunderWait: -1, thunderTime: -1, thunderAmp: 1, thunderFar: 0, brown: 0, swell: 0, swellTo: 1,
    gust: 0.5, gustTo: 0.5, gustLeft: 0,
    dropEnv: 0,
    gravelEnv: 0,
    birdWait: 1.2, notes: 0, noteTime: 0, noteLen: 0.1, noteFrom: 3000, noteTo: 3000, notePhase: 0,
    notePan: 0, noteBase: 3400,
    bubbleLeft: 0,
    block: 0,
  };
}

function random(s) {
  let x = s.rng;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rng = x >>> 0;
  return s.rng / 4294967296;
}

// RBJ cookbook filters: 0 low pass, 1 high pass, 2 band pass (unity peak)
function filter(s, slot, type, freq, q) {
  const w = TAU * Math.min(freq, s.sr * 0.45) / s.sr, cos = Math.cos(w), alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha, at = slot * 5, c = s.c;
  if (type === 0) {
    c[at] = (1 - cos) / 2 / a0; c[at + 1] = (1 - cos) / a0; c[at + 2] = c[at];
  } else if (type === 1) {
    c[at] = (1 + cos) / 2 / a0; c[at + 1] = -(1 + cos) / a0; c[at + 2] = c[at];
  } else {
    c[at] = alpha / a0; c[at + 1] = 0; c[at + 2] = -alpha / a0;
  }
  c[at + 3] = (-2 * cos) / a0;
  c[at + 4] = (1 - alpha) / a0;
}

function run(s, slot, x) {
  const at = slot * 5, st = slot * 2, c = s.c, z = s.z;
  const y = c[at] * x + z[st];
  z[st] = c[at + 1] * x - c[at + 3] * y + z[st + 1] + 1e-20;
  z[st + 1] = c[at + 2] * x - c[at + 4] * y;
  return y;
}

// Once per block: smoothing, events and filter settings.
function control(s, p, n) {
  const v = s.v, dt = n / s.sr;
  if (!s.started) {
    for (let i = 0; i < S_COUNT; i++) v[i] = p[i];
    s.popsSeen = p[S_POPS];
    s.splashSeen = p[S_SPLASHES];
    s.strikeSeen = p[S_STRIKES];
    s.lastLoad = p[S_LOAD];
    s.started = 1;
  }
  for (let i = 0; i < SMOOTHED; i++) v[i] += (p[i] - v[i]) * (1 - Math.exp(-dt / TAU_S[i]));

  if (p[S_POPS] !== s.popsSeen) {
    s.popsSeen = p[S_POPS];
    s.popLeft = 2 + Math.floor(random(s) * 4);
    s.popWait = 0;
  }
  if (p[S_SPLASHES] !== s.splashSeen) {
    s.splashSeen = p[S_SPLASHES];
    s.splashTime = 0;
    s.splashEnv = 1;
  }
  if (p[S_STRIKES] !== s.strikeSeen) {
    s.strikeSeen = p[S_STRIKES];
    s.thunderWait = p[S_DELAY];
    // the further off, the softer
    s.thunderAmp = 1 / (1 + p[S_DELAY] * 0.22);
    s.thunderFar = p[S_DELAY];
  }
  if (s.thunderWait >= 0) {
    s.thunderWait -= dt;
    if (s.thunderWait < 0) s.thunderTime = 0;
  }

  // turbo: spools up under load with revs, dumps through the valve on a lift
  const load = p[S_LOAD], rpm = v[S_RPM];
  const revs = Math.max(0, Math.min(1, (rpm - 2400) / 2600));
  const want = v[S_LOAD] * revs;
  s.boost += (want - s.boost) * (1 - Math.exp(-dt / (want > s.boost ? 0.55 : 0.18)));
  if (s.lastLoad > 0.55 && load < 0.25 && s.boost > 0.3) s.bov = Math.min(1, s.boost * 1.4);
  s.lastLoad = load;
  s.bov *= Math.exp(-dt / 0.22);

  // gusts wander
  if ((s.gustLeft -= dt) <= 0) {
    s.gustTo = random(s);
    s.gustLeft = 0.4 + random(s) * 1.4;
  }
  s.gust += (s.gustTo - s.gust) * (1 - Math.exp(-dt / 0.5));

  if ((s.block & 3) === 0) {
    const speed = v[S_SPEED], load1 = v[S_LOAD];
    filter(s, ENG_LP, 0, 420 + 1900 * load1 + rpm * 0.16, 0.8);
    filter(s, ENG_HP, 1, 48, 0.8);
    filter(s, ENG_R1, 2, 105, 2.2);
    filter(s, ENG_R2, 2, 235, 3);
    filter(s, ENG_R3, 2, 640 + rpm * 0.04, 2.5);
    filter(s, INTAKE, 2, 420 + rpm * 0.22, 1.1);
    const air = 15000 / (1 + Math.max(0, v[S_DIST] - 5) / 9);
    filter(s, AIR_L, 0, air, 0.7);
    filter(s, AIR_R, 0, air, 0.7);
    filter(s, ROAR, 0, 180 + speed * 16, 0.8);
    filter(s, TREAD, 2, 820 + speed * 14, 0.45);
    filter(s, HISS_HP, 1, 1500, 0.7);
    filter(s, HISS_LP, 0, 3200 + speed * 90, 0.7);
    filter(s, GRAVEL, 2, 1500 + speed * 20, 0.7);
    filter(s, SQUEAL, 2, 900 + speed * 8, 7);
    filter(s, SCRAPE, 2, 2400, 1.6);
    filter(s, SPRAY, 2, 3200, 0.6);
    filter(s, SPLASH, 0, 900 + 6000 * Math.exp(-s.splashTime / 0.18), 0.8);
    const wind = 420 + speed * 28 + 500 * v[S_WIND] * s.gust;
    filter(s, WIND_L, 0, wind, 0.9);
    filter(s, WIND_R, 0, wind * 1.13, 0.9);
    filter(s, WIND_L2, 0, wind * 2.2, 0.6);
    filter(s, WIND_R2, 0, wind * 2.4, 0.6);
    filter(s, RAIN_HP_L, 1, 900, 0.6);
    filter(s, RAIN_HP_R, 1, 900, 0.6);
    // a downpour is bright, a drizzle dull
    const top = 2600 + 15000 * Math.min(1, v[S_RAIN]) * Math.min(1, v[S_RAIN]);
    filter(s, RAIN_LP_L, 0, top, 0.6);
    filter(s, RAIN_LP_R, 0, top, 0.6);
    filter(s, PATTER, 2, 420, 0.8);
    filter(s, POP, 2, 520, 1.4);
    filter(s, BOV, 2, 1900, 1.3);
    filter(s, CRACK, 1, 500, 0.6);
    // air swallows the highs of a distant clap
    filter(s, CRACK_LP, 0, 5200 / (1 + s.thunderFar), 0.7);
    filter(s, RUMBLE, 0, 150, 0.8);
    filter(s, RUMBLE2, 0, 95, 0.9);
    filter(s, STREAM, 2, 850, 0.7);
  }
  if ((s.bubbleLeft -= dt) <= 0) {
    s.bubbleLeft = 0.025 + random(s) * 0.05;
    filter(s, BUBBLE1, 2, 380 + random(s) * 700, 9);
    filter(s, BUBBLE2, 2, 900 + random(s) * 1400, 11);
  }
  if (s.thunderTime >= 0 && (s.block & 15) === 0) s.swellTo = 0.35 + random(s) * 0.95;
  s.block++;
}

// Writes n samples: left and right dry, send the thunder for the reverb. p: the parameter vector.
export function renderSynth(s, p, left, right, send, n) {
  control(s, p, n);
  const v = s.v, sr = s.sr, inv = 1 / sr;
  const rpm = Math.max(600, v[S_RPM]), load = v[S_LOAD], speed = v[S_SPEED], on = v[S_ENGINE];
  const fire = rpm / 30; // four cylinders, four strokes: two firings a revolution
  const revs = rpm / 7500;
  const engine = MIX.engine * on * (0.42 + 0.58 * load) * (0.62 + 0.75 * revs) * (1 - 0.65 * v[S_SHIFT]);
  const drive = 1.3 + 1.8 * load;
  const intake = MIX.intake * on * load * Math.sqrt(load) * (0.3 + revs);
  const whistle = MIX.whistle * on * s.boost * s.boost, whistleStep = TAU * (1900 + 4600 * s.boost) * inv;
  const near = 1 / (1 + Math.max(0, v[S_DIST] - 8) * 0.075);
  const pan = Math.max(-1, Math.min(1, v[S_PAN])) * 0.35;
  const panL = 1 - pan, panR = 1 + pan;

  const fast = Math.min(1.6, speed / 25);
  const roar = MIX.roar * fast * Math.sqrt(fast);
  const tread = MIX.tread * fast * (1 + 0.4 * v[S_WET]);
  const hiss = MIX.hiss * fast * v[S_WET];
  const gravelAmp = MIX.gravel * v[S_GRAVEL] * Math.min(1, speed / 12);
  const gravelRate = v[S_GRAVEL] * speed * 55 * inv;
  const gravelDecay = Math.exp(-inv / 0.004);
  const slip = v[S_SLIP] * Math.min(1, speed / 8);
  const squeal = MIX.squeal * slip * (1 - v[S_GRAVEL]) * (1 - 0.6 * v[S_WET]);
  const scrub = MIX.scrub * slip * (0.3 + v[S_GRAVEL]);
  const scrape = MIX.scrape * v[S_SCRAPE];
  const spray = MIX.spray * v[S_SPRAY] * Math.min(1.3, speed / 20);
  const splashDecay = Math.exp(-inv / 0.22), splashOn = s.splashEnv > 1e-4;

  const wind = MIX.wind * v[S_WIND] * (0.45 + 1.1 * s.gust) + MIX.windSpeed * v[S_RUSH] * Math.min(1.5, (speed / 40) * (speed / 40));
  const rain = Math.min(1.2, v[S_RAIN]);
  const rainAmp = MIX.rain * rain * Math.sqrt(rain);
  const dropRate = 240 * rain * inv, dropDecay = Math.exp(-inv / 0.0035);
  const dropAmp = MIX.drops * rain / (1 + v[S_DIST] / 12);
  const calm = v[S_CALM] * (1 - Math.min(1, rain * 5));
  const stream = MIX.stream * v[S_STREAM];
  const popDecay = Math.exp(-inv / 0.016), thumpDecay = Math.exp(-inv / 0.05);
  const bovAmp = MIX.blowOff * s.bov * on;
  const pink = s.pink;

  for (let i = 0; i < n; i++) {
    const white = random(s) * 2 - 1;
    // Paul Kellet's three-pole pink noise
    pink[0] = 0.99765 * pink[0] + white * 0.099046;
    pink[1] = 0.963 * pink[1] + white * 0.2965164;
    pink[2] = 0.57 * pink[2] + white * 1.0526913;
    const soft = (pink[0] + pink[1] + pink[2] + white * 0.1848) * 0.22;

    // ---- engine: a pressure pulse per firing into the exhaust's resonances
    s.phase += fire * inv;
    if (s.phase >= 1) {
      s.phase -= 1;
      s.cyl = (s.cyl + 1) & 3;
      s.amp = CYL[s.cyl] * (0.9 + 0.2 * random(s));
    }
    const ph = s.phase;
    const pulse = ph < 0.3 ? s.amp * Math.sin(Math.PI * ph / 0.3) : 0;
    const exc = pulse - s.amp * 0.191 + pulse * white * (0.12 + 0.3 * load);
    let eng = run(s, ENG_LP, exc) + 1.5 * run(s, ENG_R1, exc) + 1.2 * run(s, ENG_R2, exc) + 2.4 * run(s, ENG_R3, exc);
    eng = run(s, ENG_HP, eng);
    eng = Math.tanh(eng * drive) / drive * 1.6 * engine;
    eng += run(s, INTAKE, white * (0.35 + pulse)) * intake;
    if (whistle > 1e-6) {
      s.whistle += whistleStep;
      if (s.whistle > TAU) s.whistle -= TAU;
      eng += Math.sin(s.whistle) * whistle;
    }
    let bov = 0;
    if (bovAmp > 1e-4) {
      s.bovPhase += 26 * inv;
      if (s.bovPhase >= 1) s.bovPhase -= 1;
      bov = run(s, BOV, white) * bovAmp * (s.bovPhase < 0.55 ? 1 : 0.15);
    }
    if (s.popLeft > 0 && (s.popWait -= inv) <= 0) {
      s.popLeft--;
      s.popWait = 0.03 + random(s) * 0.09;
      s.popEnv = 0.45 + random(s) * 0.55;
      s.popThump = s.popEnv;
    }
    let pop = 0;
    if (s.popEnv > 1e-4 || s.popThump > 1e-4) {
      pop = (run(s, POP, white * s.popEnv * 2.4) + white * s.popEnv * 0.25 + Math.sin(TAU * 4 * s.popThump) * s.popThump * 0.4) * MIX.pops;
      s.popEnv *= popDecay;
      s.popThump *= thumpDecay;
    }

    // ---- tyres, road and water
    let road = run(s, ROAR, soft) * roar * 2.4 + run(s, TREAD, soft) * tread;
    road += run(s, HISS_LP, run(s, HISS_HP, white)) * hiss;
    if (gravelAmp > 1e-4) {
      if (random(s) < gravelRate) s.gravelEnv = 0.4 + random(s) * 1.1;
      road += run(s, GRAVEL, white * s.gravelEnv + soft * 0.25) * gravelAmp;
      s.gravelEnv *= gravelDecay;
    }
    if (squeal > 1e-4) road += run(s, SQUEAL, white) * squeal * (4 + 2 * pulse);
    if (scrub > 1e-4) road += run(s, GRAVEL, white) * scrub;
    if (scrape > 1e-4) road += run(s, SCRAPE, white * (0.5 + random(s))) * scrape;
    if (spray > 1e-4) road += run(s, SPRAY, white) * spray;
    if (splashOn) {
      road += run(s, SPLASH, white) * s.splashEnv * MIX.splash * Math.min(1, s.splashTime / 0.012);
      s.splashEnv *= splashDecay;
      s.splashTime += inv;
    }

    // the car's own sounds, dulled and softened by the distance to the camera
    const car = (eng + bov + pop + road) * near;
    let l = run(s, AIR_L, car * panL), r = run(s, AIR_R, car * panR);

    // ---- wind
    const wl = random(s) * 2 - 1, wr = random(s) * 2 - 1;
    l += run(s, WIND_L2, run(s, WIND_L, wl)) * wind;
    r += run(s, WIND_R2, run(s, WIND_R, wr)) * wind;

    // ---- rain: the hiss on the ground, drops on the car, a low patter
    if (rain > 0.005) {
      l += run(s, RAIN_LP_L, run(s, RAIN_HP_L, wl)) * rainAmp;
      r += run(s, RAIN_LP_R, run(s, RAIN_HP_R, wr)) * rainAmp;
      if (random(s) < dropRate) {
        s.dropEnv = 0.3 + random(s) * random(s) * 1.6;
        filter(s, DROP, 2, 1400 + random(s) * 3800, 9);
      }
      const drop = run(s, DROP, white * s.dropEnv) * dropAmp * 5;
      s.dropEnv *= dropDecay;
      const patter = run(s, PATTER, soft) * MIX.patter * rain;
      l += drop + patter;
      r += drop * 0.7 + patter;
    }

    // ---- thunder: a crack with two echoes of itself, then a long uneven roll
    let thunder = 0;
    const tt = s.thunderTime;
    if (tt >= 0) {
      let crack = 0;
      if (tt < 0.9) {
        crack = Math.exp(-tt / 0.07) + (tt > 0.09 ? 0.7 * Math.exp(-(tt - 0.09) / 0.1) : 0) + (tt > 0.23 ? 0.45 * Math.exp(-(tt - 0.23) / 0.2) : 0);
        crack *= Math.min(1, tt / 0.003) * s.thunderAmp * s.thunderAmp;
      }
      s.brown = s.brown * 0.996 + white * 0.09;
      s.swell += (s.swellTo - s.swell) * 0.0006;
      const roll = (1 - Math.exp(-tt / 0.12)) * Math.exp(-tt / 1.5) * s.swell * s.thunderAmp;
      thunder = run(s, CRACK_LP, run(s, CRACK, white)) * crack * MIX.crack + (run(s, RUMBLE, s.brown) + run(s, RUMBLE2, s.brown)) * roll * MIX.rumble;
      s.thunderTime = tt > 6 ? -1 : tt + inv;
    }

    // ---- birds: short phrases of swept notes
    let bird = 0;
    if (s.notes > 0) {
      const u = s.noteTime / s.noteLen;
      if (u >= 1) {
        s.notes--;
        s.noteTime = -0.02 - random(s) * 0.05;
        s.noteLen = 0.04 + random(s) * 0.1;
        s.noteFrom = s.noteBase * (0.8 + random(s) * 0.5);
        s.noteTo = s.noteBase * (0.8 + random(s) * 0.5);
      } else {
        if (u > 0) {
          const env = Math.sin(Math.PI * u);
          s.notePhase += TAU * (s.noteFrom + (s.noteTo - s.noteFrom) * u) * inv;
          if (s.notePhase > TAU) s.notePhase -= TAU;
          bird = Math.sin(s.notePhase) * env * env * MIX.birds * calm;
        }
        s.noteTime += inv;
      }
    } else if (calm > 0.25 && (s.birdWait -= inv) <= 0) {
      s.birdWait = 0.7 + random(s) * 2.6;
      s.notes = 2 + Math.floor(random(s) * 4);
      s.noteBase = 2600 + random(s) * 2200;
      s.notePan = random(s) * 1.6 - 0.8;
      s.noteTime = 0;
      s.noteFrom = s.noteBase;
      s.noteTo = s.noteBase * 1.2;
    }
    l += bird * (1 - s.notePan);
    r += bird * (1 + s.notePan);

    // ---- running water
    if (stream > 1e-4) {
      const water = (run(s, STREAM, white) * 0.6 + run(s, BUBBLE1, wl) + run(s, BUBBLE2, wr) * 0.7) * stream;
      l += water;
      r += water * 0.85;
    }

    l += thunder;
    r += thunder;
    // a gentle ceiling, so a thunderclap over a full-throttle engine does not clip
    left[i] = l / Math.sqrt(1 + l * l);
    right[i] = r / Math.sqrt(1 + r * r);
    send[i] = thunder * MIX.thunderSend;
  }
}
