// The car's materials: clear-coated livery with grime and rain beads, glass with a ray-cast cabin
// behind it (roll cage, seats, crew), lamps, rubber, rims. Alpha 0 marks the car.
import { PASS_REFLECT } from '../../enums.js';
import { MAT } from '../carShape.js';
import { fragment, vertex } from './common.js';
import { LIGHTING } from './lighting.js';

const DEFINES = Object.entries(MAT).map(([name, id]) => `#define M_${name} ${id}`).join('\n') + `\n#define PASS_REFLECT ${PASS_REFLECT}\n`;

export const CAR_VS = vertex(`
uniform mat4 uModel;   // car -> world
uniform mat4 uPart;    // part -> car
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in float aMat;
layout(location = 4) in float aAo;
out vec3 vWorld;
out vec3 vN;
out vec3 vLocal;
out vec3 vLocalN;
out vec2 vUv;
out float vAo;
flat out int vMat;
void main() {
  vec4 local = uPart * vec4(aPos, 1.0);
  vec4 p = uModel * local;
  vLocal = local.xyz;
  vLocalN = mat3(uPart) * aNormal;
  vWorld = p.xyz;
  vN = mat3(uModel) * vLocalN;
  vUv = aUv;
  vAo = aAo;
  vMat = int(aMat + 0.5);
  gl_Position = uPassViewProj * p;
}
`);

export const CAR_FS = fragment(DEFINES + LIGHTING + `
uniform sampler2D uLivery;
uniform highp sampler3D uNoise3D;
uniform mat4 uModel;
uniform vec4 uLamp;    // tail lamps, brake, headlamps, flame
uniform vec2 uCar;     // wheel blur, dirt
uniform vec3 uPaint;   // how much of the drawn paint colour is albedo, per mood
uniform vec3 uCamLocal;
in vec3 vWorld;
in vec3 vN;
in vec3 vLocal;
in vec3 vLocalN;
in vec2 vUv;
in float vAo;
flat in int vMat;
out vec4 outColor;

const vec3 MUD = vec3(0.072, 0.056, 0.040);

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

// what a mirror-like surface sees: sky above the horizon, dim road and verge below it
vec3 envColour(vec3 R, float mip) {
  vec3 sky = textureLod(uSkyEnv, equirectUV(R), mip).rgb;
  vec3 ground = skyAmbient(vec3(0.0, 1.0, 0.0)) * 0.16;
  return mix(ground, sky, smoothstep(-0.16, 0.2, R.y));
}

float fres(float f0, float nv) { return f0 + (1.0 - f0) * pow(1.0 - nv, 5.0); }

// Road spray: a film rising from the sills and tail and behind the wheels, plus flicked spots.
float grime(vec3 p, vec3 n) {
  float z = -p.z;
  float low = smoothstep(0.92, 0.26, p.y);
  float rear = sat(n.z) * smoothstep(1.10, 0.25, p.y);
  float wake = (exp(-pow((z + 1.66) / 0.24, 2.0)) + exp(-pow((z - 0.74) / 0.2, 2.0))) * smoothstep(1.0, 0.35, p.y);
  // a paler road film up the flanks
  float flank = sat(abs(n.x)) * smoothstep(1.02, 0.45, p.y) * 0.16;
  // the tail collects far more as the stage goes on
  float amount = sat((low * 0.56 + rear * (0.20 + 1.2 * max(uCar.y - 1.1, 0.0)) + wake * 0.36 + flank + 0.06) * uCar.y);
  float a = textureLod(uNoise3D, p * 0.62, 0.0).r, b = texture(uNoise3D, p * 2.7).g;
  float film = smoothstep(0.30, 1.05, amount + (a - 0.5) * 0.8 + (b - 0.5) * 0.45);
  float spot = 0.0;
  vec3 q = p * 38.0, c = floor(q), h = hash33(c);
  if (h.x < amount * 0.17) spot = 1.0 - smoothstep(0.12, 0.20 + 0.2 * h.y, length(fract(q) - 0.3 - 0.4 * h));
  return max(film * 0.82, spot * 0.85);
}

// water beads: the tilt of the drop under this point, zero where there is none
vec3 bead(vec3 p, vec3 n, float cells, float keep) {
  vec3 q = p * cells, c = floor(q), h = hash33(c + 19.7);
  if (h.z > keep) return vec3(0.0);
  vec3 d = fract(q) - 0.3 - 0.4 * h;
  d -= n * dot(d, n);
  float r = 0.18 + 0.2 * h.y, l = length(d);
  return l < r ? d / r : vec3(0.0);
}

// ---- the cabin, seen through the glass
float rayRod(vec3 ro, vec3 rd, vec3 a, vec3 b, float r) {
  vec3 u = b - a, w = ro - a;
  float bb = dot(rd, u), uu = dot(u, u), d = dot(rd, w), e = dot(u, w);
  float s = clamp((e - bb * d) / max(uu - bb * bb, 1e-5), 0.0, 1.0);
  float t = s * bb - d;
  vec3 gap = w + rd * t - u * s;
  return t > 0.0 && dot(gap, gap) < r * r ? t : 1e5;
}
float rayEgg(vec3 ro, vec3 rd, vec3 c, vec3 r) {
  vec3 o = (ro - c) / r, d = rd / r;
  float a = dot(d, d), b = dot(o, d), k = b * b - a * (dot(o, o) - 1.0);
  if (k < 0.0) return 1e5;
  float t = (-b - sqrt(k)) / a;
  return t > 0.0 ? t : 1e5;
}
void nearer(inout float best, inout vec3 col, float t, vec3 c) {
  if (t < best) { best = t; col = c; }
}
// Albedo seen along the ray, and in w how much of the far side of the car shows through instead.
vec4 cabin(vec3 ro, vec3 rd) {
  float best = 1e5;
  vec3 col = vec3(0.0);
  const vec3 STEEL = vec3(0.105, 0.09, 0.068), SEAT = vec3(0.026, 0.009, 0.008), SUIT = vec3(0.016, 0.016, 0.019);
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? -1.0 : 1.0;
    // roll cage (z is positive towards the tail here)
    nearer(best, col, rayRod(ro, rd, vec3(0.57 * s, 0.55, 0.45), vec3(0.50 * s, 1.26, 0.45), 0.014), STEEL);
    nearer(best, col, rayRod(ro, rd, vec3(0.50 * s, 1.26, 0.45), vec3(0.50 * s, 1.26, -0.20), 0.013), STEEL);
    nearer(best, col, rayRod(ro, rd, vec3(0.50 * s, 1.26, -0.20), vec3(0.66 * s, 0.98, -0.72), 0.013), STEEL);
    nearer(best, col, rayRod(ro, rd, vec3(0.50 * s, 1.25, 0.48), vec3(0.55 * s, 0.80, 1.62), 0.013), STEEL);
    nearer(best, col, rayEgg(ro, rd, vec3(0.34 * s, 1.02, 0.20), vec3(0.085, 0.16, 0.06)), SEAT);
    nearer(best, col, rayEgg(ro, rd, vec3(0.34 * s, 0.86, 0.12), vec3(0.20, 0.34, 0.13)), SEAT);
    nearer(best, col, rayEgg(ro, rd, vec3(0.34 * s, 1.14, -0.02), vec3(0.13, 0.135, 0.14)), s < 0.0 ? vec3(0.085, 0.085, 0.08) : vec3(0.09, 0.015, 0.010));
    nearer(best, col, rayEgg(ro, rd, vec3(0.34 * s, 0.90, -0.04), vec3(0.23, 0.24, 0.15)), SUIT);
  }
  nearer(best, col, rayRod(ro, rd, vec3(-0.50, 1.26, 0.45), vec3(0.50, 1.26, 0.45), 0.014), STEEL);
  nearer(best, col, rayRod(ro, rd, vec3(-0.53, 0.62, 0.45), vec3(0.50, 1.23, 0.45), 0.013), STEEL);
  nearer(best, col, rayRod(ro, rd, vec3(0.47, 1.23, 0.52), vec3(-0.48, 0.90, 1.45), 0.011), STEEL);
  nearer(best, col, rayRod(ro, rd, vec3(-0.50, 1.26, -0.20), vec3(0.50, 1.26, -0.20), 0.012), STEEL);
  if (best < 1e4) return vec4(col, 0.0);
  // nothing in the way: the trim, or daylight through a window on the other side
  vec3 far = mix(vec3(-0.72, 0.66, -0.72), vec3(0.72, 1.34, 1.80), step(vec3(0.0), rd));
  vec3 t3 = (far - ro) / (rd + vec3(1e-5));
  float t = max(min(t3.x, min(t3.y, t3.z)), 0.0);
  vec3 e = ro + rd * t;
  float window = smoothstep(1.02, 1.08, e.y) * (1.0 - smoothstep(1.24, 1.30, e.y)) * step(-0.68, e.z) * step(e.z, 1.45);
  // pillars break the daylight up
  window *= step(0.07, abs(e.z - 0.45)) * step(0.06, abs(e.z + 0.1));
  return vec4(vec3(0.014, 0.012, 0.012), window);
}

vec3 sunGlint(vec3 N, vec3 V, float rough, vec3 P) {
  float nl = sat(dot(N, uSunDir.xyz));
  if (nl <= 0.0) return vec3(0.0);
  return ggx(N, V, uSunDir.xyz, rough, vec3(0.04)) * uSunColor.rgb * (uSunDir.w * nl * shadowFactor(P, N) * cloudShadow(P));
}

void main() {
  vec3 P = vWorld;
  if (int(uPassInfo.x) == PASS_REFLECT && P.y < uPassInfo.z) discard;
  int m = vMat;
  vec3 N = normalize(vN), V = normalize(uCamPos.xyz - P);
  vec3 ln = normalize(vLocalN);
  float nv = max(dot(N, V), 0.02), dist = distance(P, uCamPos.xyz);
  // upright and downward faces see the dark road for half of what is around them
  float ao = vAo * mix(0.62 - 0.16 * smoothstep(0.6, 0.85, uWeather.x), 1.0, sat(N.y * 1.2 + 0.06));
  gIsCar = true;
  vec3 col;

  if (m == M_SPOKE && ignFrame(gl_FragCoord.xy) < uCar.x * 0.4) discard;

  float wetNear = sat(uWeather.x * 3.0) * (1.0 - smoothstep(14.0, 30.0, dist));
  vec3 drop = vec3(0.0);
  if (wetNear > 0.0 && (m == M_PAINT || m == M_GLASS)) {
    drop = bead(vLocal, ln, 41.0, 0.13) + bead(vLocal, ln, 90.0, 0.18) * 0.7;
    drop *= wetNear;
  }
  vec3 Nw = normalize(N + mat3(uModel) * drop * 0.75);

  if (m == M_PAINT || m == M_DECAL) {
    vec3 alb = texture(uLivery, vUv, -0.4).rgb * uPaint;
    float dirt = grime(vLocal, ln);
    float gloss = m == M_PAINT ? 1.0 - dirt * 0.9 : 0.25;
    alb = mix(alb, MUD, dirt * (m == M_PAINT ? 1.0 : 0.6));
    // in heavy rain the tail is soaked and back-lit: dark under the glass, nearly black at the bumper,
    // and a silhouette against a lightning flash
    float soak = sat((uWeather.x - 0.6) * 4.0) * smoothstep(0.35, 0.8, ln.z);
    alb *= 1.0 - soak * (0.22 * smoothstep(1.02, 0.94, vLocal.y) + 0.20 * smoothstep(0.66, 0.6, vLocal.y) + 0.4 * sat(uWeather.w * 1.3));
    // the video never lets a panel that squares up to the low sun run away to white
    alb *= 1.0 - 0.3 * smoothstep(0.3, 0.85, dot(N, uSunDir.xyz));
    // wet paint is a little darker and much smoother
    float rough = mix(mix(0.46, 0.86, dirt), 0.3, sat(uWeather.x) * 0.5 * (1.0 - dirt));
    col = shadeSurface(alb, Nw, rough, 0.0, ao, 0.0, P);
    vec3 R = reflect(-V, Nw);
    // upward panels carry a little extra of the sky, as the video's roof and bonnet do
    float F = (fres(0.035, max(dot(Nw, V), 0.02)) + 0.11 * sat(Nw.y)) * gloss;
    col = col * (1.0 - F) + envColour(R, 1.4) * F * ao + sunGlint(Nw, V, 0.14, P) * gloss * 0.6;
    col += dot(drop, drop) * envColour(reflect(-V, Nw), 3.0) * 0.045;
    // drops bursting on the roof and the bonnet: a new scatter of bright points fourteen times a second
    if (uDrift2.z > 0.02 && wetNear > 0.0 && N.y > 0.75) {
      vec2 c = vLocal.xz * 22.0, id = mod(floor(c), 512.0);
      float tick = mod(floor(uCamPos.w * 14.0), 64.0);
      if (hash12(id + tick * 17.3) > 1.0 - 0.05 * uDrift2.z) {
        vec2 o = vec2(hash12(id + 5.7 + tick), hash12(id + 1.9 + tick)) * 0.6 + 0.2;
        col += (skyAmbient(N) * 0.8 + vec3(0.5, 0.6, 0.85) * uWeather.w * 0.6) * smoothstep(0.24, 0.04, length(fract(c) - o)) * wetNear;
      }
    }
  } else if (m == M_GLASS) {
    vec3 rd = normalize(vLocal - uCamLocal);
    vec4 inside = cabin(vLocal, rd);
    vec3 R = reflect(-V, Nw);
    float F = min(fres(0.038, max(dot(Nw, V), 0.02)), 0.85);
    vec3 light = skyAmbient(vec3(0.0, 1.0, 0.0));
    // warm light bouncing round the cabin picks out the cage and the seats
    // in the rain the glass is streaked and dim: little of the cabin shows
    vec3 cabinLight = (light * 0.75 + uSunColor.rgb * uSunDir.w * 0.006) * (1.0 - 0.75 * sat(uWeather.x * 2.0 - 0.7));
    vec3 through = envColour(normalize(mat3(uModel) * rd), 3.0) * 0.13;
    col = mix(inside.rgb * cabinLight, through, inside.w) * (1.0 - F) + envColour(R, 0.6) * F * 0.8 + sunGlint(Nw, V, 0.06, P);
    // beads catch the sky as bright specks
    col += dot(drop, drop) * light * 0.24;
    col += uWeather.w * vec3(0.5, 0.6, 0.9) * F;
  } else if (m == M_LAMP) {
    float v = clamp(vUv.y, 0.0, 1.0);
    bool amber = v > 0.39 && v < 0.62;
    vec3 lens = amber ? mix(vec3(0.22, 0.048, 0.004), vec3(0.045, 0.006, 0.002), uLamp.x) : vec3(mix(0.25, 0.14, uLamp.x), 0.003, 0.002);
    float rib = 0.86 + 0.28 * smoothstep(0.3, 0.7, abs(fract(v * 17.0) - 0.5) * 2.0);
    float seam = smoothstep(0.012, 0.028, min(abs(v - 0.39), abs(v - 0.62)));
    col = shadeSurface(lens * rib * seam, N, 0.14, 0.0, ao, 0.0, P);
    col += envColour(reflect(-V, N), 1.0) * fres(0.04, nv) * 0.35;
    float tail = uLamp.x, brake = uLamp.y;
    // the red is held under the tonemapper's shoulder, where brighter would only turn it pink
    vec3 glow = amber ? vec3(0.03, 0.0, 0.0) * tail + vec3(0.30, 0.034, 0.0) * brake * (1.0 - 0.6 * tail)
       : vec3(1.0, 0.0, 0.0) * min(v < 0.5 ? brake * 0.62 + tail * 0.46 : tail * 0.52 + brake * (0.04 + 0.26 * min(tail, 1.0)), 0.64);
    // a hotter middle to each band
    float hot = 1.0 - 0.35 * abs(vUv.x - 0.5) * 2.0;
    col += glow * rib * seam * hot;
  } else if (m == M_HEADLAMP) {
    // a reflector behind glass: pale in the middle even when off
    col = shadeSurface(vec3(0.52, 0.55, 0.57) * (1.0 - 0.55 * vUv.x), N, 0.08, 0.3, ao, 0.0, P) + envColour(reflect(-V, N), 0.5) * fres(0.12, nv);
    col += vec3(1.0, 0.86, 0.62) * uLamp.z * 5.0 * (1.0 - 0.7 * vUv.x * vUv.x);
  } else if (m == M_METAL) {
    col = shadeSurface(vec3(0.28, 0.27, 0.26), N, 0.32, 1.0, ao, 0.0, P);
  } else if (m == M_TRIM) {
    col = shadeSurface(vec3(0.010, 0.010, 0.011), N, 0.6, 0.0, ao, 0.0, P);
  } else if (m == M_TYRE) {
    float n = textureLod(uNoise3D, vLocal * 3.0, 0.0).r;
    vec3 alb = mix(vec3(0.011), MUD * 0.6, smoothstep(0.42, 0.75, n) * 0.6);
    col = shadeSurface(alb, N, 0.82, 0.0, ao, 0.0, P);
  } else if (m == M_RIM || m == M_SPOKE) {
    float n = textureLod(uNoise3D, vLocal * 2.2, 0.0).g;
    vec3 alb = mix(vec3(0.22, 0.215, 0.195), MUD * 1.4, smoothstep(0.35, 0.8, n) * 0.7);
    col = shadeSurface(alb, N, 0.38, 0.0, ao, 0.0, P);
  } else if (m == M_DISC) {
    float r = vUv.x;
    vec3 alb = r < 0.36 ? vec3(0.05) : r < 0.80 ? vec3(0.028, 0.025, 0.023) : vec3(0.006);
    // turning fast the spokes smear into a pale ring
    alb = mix(alb, vec3(0.20, 0.20, 0.19), uCar.x * 0.55 * smoothstep(0.22, 0.34, r) * (1.0 - smoothstep(0.94, 1.0, r)));
    col = shadeSurface(alb, N, 0.5, 0.2, 0.6, 0.0, P);
  } else if (m == M_DARK) {
    col = shadeSurface(vec3(0.007, 0.0065, 0.006), N, 0.92, 0.0, ao, 0.0, P);
  } else { // M_FLAME
    // white-hot where the ball faces us, orange and ragged towards its rim
    float n = textureLod(uNoise3D, vLocal * 5.0 + vec3(0.0, 0.0, -uCamPos.w * 9.0), 0.0).r;
    float back = sat((vLocal.z - 2.03) / 0.18);
    float facing = sat(abs(dot(N, V)));
    float body = facing * facing * (1.0 - back * 0.6) * (0.55 + 0.9 * n) * (0.45 + 0.55 * uLamp.w);
    if (body < 0.03 + ignFrame(gl_FragCoord.xy) * 0.34) discard;
    col = mix(vec3(0.85, 0.20, 0.015), vec3(3.4, 1.9, 0.65), smoothstep(0.3, 0.95, body));
  }
  // the low mist of the village morning lifts the car's blacks before it takes the road round it
  col = mix(col, uAirColor.rgb * 0.55, sat(uGroundFog.x * 8.0) * smoothstep(5.0, 16.0, dist));
  outColor = vec4(col, 0.0);
}
`);
