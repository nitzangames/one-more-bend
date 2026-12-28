// Road ribbon: one instance per 2 m track segment, positions splined in the vertex shader from a
// data texture of samples. Tarmac, mud, ruts, puddles and paint are all worked out per pixel.
import { fragment, vertex } from './common.js';
import { LIGHTING } from './lighting.js';

export const ROAD_VS = vertex(`
uniform sampler2D uTex0;
uniform ivec3 uRange; // first segment id, tail, head
uniform float uCrown;
layout(location = 0) in vec2 aGrid; // along 0..1, across -1..1
out vec3 vWorld;
out vec3 vN;
out vec3 vT;
out vec2 vRoad; // metres right of the centreline, metres along (mod 12288)
out vec4 vSurf;
out vec2 vInfo; // half width, bridge
vec4 data(int id, int k) {
  int m = id & 8191;
  return texelFetch(uTex0, ivec2((m & 1023) * 3 + k, m >> 10), 0);
}
void main() {
  int id = uRange.x + gl_InstanceID;
  vec4 a = data(max(id - 1, uRange.y), 0), b = data(id, 0), c = data(id + 1, 0), d = data(min(id + 2, uRange.z - 1), 0);
  float t = aGrid.x, t2 = t * t;
  vec3 k1 = c.xyz - a.xyz, k2 = 2.0 * a.xyz - 5.0 * b.xyz + 4.0 * c.xyz - d.xyz, k3 = -a.xyz + 3.0 * b.xyz - 3.0 * c.xyz + d.xyz;
  vec3 p = 0.5 * (2.0 * b.xyz + k1 * t + k2 * t2 + k3 * t2 * t);
  vec3 T = normalize(k1 + 2.0 * k2 * t + 3.0 * k3 * t2);
  vec3 right = normalize(vec3(-T.z, 0.0, T.x));
  float halfW = mix(b.w, c.w, t);
  float lat = aGrid.y * (halfW + 0.9);
  p += right * lat;
  float across = min(abs(lat) / halfW, 1.0);
  p.y += uCrown * (1.0 - across * across) - max(abs(lat) - halfW, 0.0) * 0.14;
  // far away the terrain mesh is coarse: ride a little higher
  float dist = distance(p, uCamPos.xyz);
  p.y += 0.008 + smoothstep(60.0, 450.0, dist) * 0.45 + max(dist - 450.0, 0.0) * 0.0025;
  vec4 s = data(id, 1);
  vWorld = p;
  vT = T;
  vN = normalize(cross(right, T));
  vRoad = vec2(lat, s.x + t * 2.0);
  vSurf = mix(data(id, 2), data(id + 1, 2), t);
  vInfo = vec2(halfW, s.y);
  gl_Position = uPassViewProj * vec4(p, 1.0);
}
`);

export const ROAD_FS = fragment(LIGHTING + `
uniform sampler2DArray uMatAlbedo;
uniform sampler2DArray uMatNormal;
in vec3 vWorld;
in vec3 vN;
in vec3 vT;
in vec2 vRoad;
in vec4 vSurf;
in vec2 vInfo;
out vec4 outColor;

// expanding rings where raindrops land
vec2 ripples(vec2 p, float t) {
  vec2 cell = floor(p), sum = vec2(0.0);
  for (int y = -1; y <= 0; y++) for (int x = -1; x <= 0; x++) {
    vec2 c = cell + vec2(x, y) + 1.0;
    vec2 o = vec2(hash12(mod(c, 512.0)), hash12(mod(c, 512.0) + 7.7));
    float phase = fract(t * (1.1 + 0.5 * o.x) + o.y);
    vec2 d = p - (c - 0.5 + o * 0.8 - 0.4 + 0.5) + 0.5;
    float r = length(d);
    float ring = r - phase * 0.9;
    float w = sin(ring * 34.0) * exp(-ring * ring * 90.0) * (1.0 - phase);
    sum += d / max(r, 1e-3) * w;
  }
  return sum;
}

// The column a lamp stands as in wet road: how nearly the mirrored view ray passes through it, held
// loosely up and down (the water's ripples draw it out) and tightly across.
float lampColumn(vec3 lamp, vec3 P, vec3 R) {
  vec3 t = lamp - P;
  vec2 rh = R.xz / max(length(R.xz), 1e-4);
  float along = dot(t.xz, rh);
  if (along <= 0.3) return 0.0;
  float across = t.x * rh.y - t.z * rh.x;
  float rise = t.y / along - R.y / max(length(R.xz), 1e-4);
  return exp(-across * across / 0.012 - rise * rise / 0.009);
}

// The car standing in the wet road: the mirrored view ray against the body's box, drawn out up and
// down as rippled water does. rgb is what it sees there, a how much of it.
vec4 carMirror(vec3 P, vec3 R, float brk) {
  vec2 f = uCarFwd.xz / max(length(uCarFwd.xz), 1e-3);
  vec3 o = P - uCarPos.xyz;
  // car axes: right, up, back
  vec3 ro = vec3(dot(o.xz, vec2(-f.y, f.x)), o.y, -dot(o.xz, f));
  vec3 rd = vec3(dot(R.xz, vec2(-f.y, f.x)), R.y, -dot(R.xz, f));
  if (ro.z < 0.5 || rd.z > -0.1) return vec4(0.0); // only behind the car, looking forward into it
  float t = (1.92 - ro.z) / rd.z;
  if (t < 0.0) t = 0.0;
  vec3 h = ro + rd * t;
  float side = 1.0 - smoothstep(0.66, 0.9, abs(h.x + brk * 0.12));
  // the smear runs a long way below the car and thins out
  float high = 1.0 - smoothstep(1.3, 3.2, h.y + brk * 0.4);
  float lamp = exp(-pow((abs(h.x) - 0.66) / 0.12, 2.0)) * exp(-pow((h.y - 0.85 - brk * 0.3) / 0.45, 2.0));
  vec3 seen = vec3(0.004, 0.0035, 0.0035) + vec3(0.014, 0.0008, 0.0008) * min(uTailL.w, 1.2) + vec3(0.026, 0.0009, 0.0008) * lamp * min(uTailL.w, 1.2);
  return vec4(seen, side * high * smoothstep(0.5, 1.4, ro.z) * (1.0 - smoothstep(9.0, 15.0, ro.z)));
}

void main() {
  float lat = vRoad.x, s = vRoad.y, al = abs(lat);
  vec3 P = vWorld;
  vec2 rd = vec2(lat, s);
  vec4 n1 = texture(uNoise2D, rd / 6.0);
  vec4 n2 = texture(uNoise2D, rd / 24.0 + 0.37);
  vec4 n3 = texture(uNoise2D, rd / 96.0 + 0.71);
  float halfW = vInfo.x, bridge = vInfo.y;
  float edge = halfW - 0.05 + (n1.r - 0.5) * 0.8 + (n2.g - 0.5) * 0.6;
  edge = mix(edge, halfW + 0.3, bridge);
  if (al - edge - 0.22 + (n1.a - 0.5) * 0.9 > 0.0) discard;
  vec2 far = abs(P.xz - uCarPos.xz);
  if (max(far.x, far.y) > 1380.0) discard;
  float wet = sat((vSurf.x + uWeather.y) * 0.55 + uWeather.x * 0.25);

  vec4 tar = texture(uMatAlbedo, vec3(P.xz / 2.0, 3.0));
  vec4 soil = texture(uMatAlbedo, vec3(P.xz / 3.0, 2.0));
  vec3 grav = texture(uMatAlbedo, vec3(P.xz / 2.0 + 0.5, 4.0)).rgb;
  float dirt = mix(vSurf.z, max(vSurf.z, 0.9), uGround.y) * (1.0 - bridge * 0.7);

  float verge = smoothstep(edge - 0.5, edge + 0.05, al);
  float centre = exp(-lat * lat / 0.1);
  float mud = smoothstep(edge - 1.25, edge - 0.25, al + (n1.g - 0.5) * 1.3) * (0.25 + dirt)
    + centre * dirt * 1.1 * smoothstep(0.38, 0.62, n2.r)
    + smoothstep(0.6, 0.72, n2.r * 0.6 + n3.g * 0.4 + (dirt - 0.5) * 0.36) * dirt * 1.4;
  mud = sat(mud);
  vec3 alb = mix(tar.rgb * 1.45, soil.rgb * 0.9, mud);
  alb = mix(alb, grav * 0.7, verge * 0.75);
  // an unsealed stretch is mud and clay, drawn out along the travel: broad irregular smears with finer
  // ridges in them, nothing that repeats as stones would
  float loose = smoothstep(0.6, 0.82, dirt) * (1.0 - bridge);
  vec2 md = vec2(lat + (n2.g - 0.5) * 0.7 + (n1.r - 0.5) * 0.25, s);
  float smear = texture(uNoise2D, vec2(md.x / 2.6, md.y / 17.0)).r;
  float ridge = texture(uNoise2D, vec2(md.x / 0.9 + 0.37, md.y / 5.0)).g;
  if (loose > 0.0) {
    vec3 clay = mix(vec3(0.04, 0.031, 0.023), vec3(0.14, 0.105, 0.07), uGround.y * 0.75 + sat((smear - 0.55) * 2.0) * 0.2);
    clay *= 0.45 + 0.7 * ridge + 0.4 * smear;
    alb = mix(alb, clay + grav * 0.12 * uGround.y, loose * 0.85 * (1.0 - verge * 0.6));
  }
  // long streaks in the direction of travel
  float streak = texture(uNoise2D, vec2(lat / 2.2, s / 96.0)).g;
  float fine = texture(uNoise2D, vec2(lat / 0.9, s / 48.0)).r;
  alb *= 0.55 + 0.6 * streak + 0.3 * fine;
  float wander = (n3.r - 0.5) * 0.35;
  float rx = (al - 0.82 - wander) / 0.2;
  float rut = exp(-rx * rx) * (0.45 + 0.75 * smoothstep(0.3, 0.7, texture(uNoise2D, vec2(lat / 5.0 + 0.63, s / 24.0)).r));
  float groove = exp(-pow((lat - 0.72 - wander) / 0.055, 2.0));
  // narrower tracks of other passes, weaving either side of the main pair
  float w2 = (texture(uNoise2D, vec2(0.31, s / 30.0)).r - 0.5) * 0.7;
  float tracks = exp(-pow((al - 0.52 - w2) / 0.05, 2.0)) + exp(-pow((al - 1.2 + w2 * 0.6) / 0.07, 2.0));
  alb *= 1.0 - rut * 0.55 - groove * dirt * 0.4 - min(tracks, 1.0) * sat(dirt * 1.6) * 0.3 * (1.0 - verge);
  // loose stones thrown to the crown and the edges
  float stone = (1.0 - smoothstep(0.1, 0.22, texture(uNoise2D, rd / 1.15).b))
    * step(0.57, texture(uNoise2D, rd / 3.7 + 0.19).g) * sat(verge + centre * 0.8 + mud * 0.8) * (1.0 - bridge) * (1.0 - loose * 0.6);
  alb = mix(alb, vec3(0.2, 0.18, 0.15), stone * 0.65);
  // the loose crown between the wheels is paler than the polished tracks
  alb *= 1.0 + exp(-lat * lat / 0.18) * 0.22 * (1.0 - mud);
  // long wandering cracks, mostly along the road, and a few across it
  float cr = texture(uNoise2D, vec2(lat / 7.0 + (n2.g - 0.5) * 0.25, s / 48.0)).g;
  float cr2 = texture(uNoise2D, vec2(lat / 40.0 + 0.3, s / 9.0 + (n1.r - 0.5) * 0.08)).r;
  float crack = max(1.0 - smoothstep(0.004, 0.014, abs(cr - 0.5)), (1.0 - smoothstep(0.003, 0.009, abs(cr2 - 0.56))) * step(0.55, n3.g));
  crack *= 1.0 - mud * 0.7;
  alb *= 1.0 - crack * 0.6;
  float patched = smoothstep(0.66, 0.675, n3.r) * (1.0 - mud);
  alb *= 1.0 - patched * 0.3;

  vec4 h12 = texture(uNoise2D, rd / 12.0);
  float hole = (1.0 - smoothstep(0.14, 0.32, h12.b + (n1.g - 0.5) * 0.3)) * smoothstep(0.5, 0.66, h12.r) * sat(dirt * 0.6 + vSurf.y);
  alb *= 1.0 - hole * 0.45;

  // water collects in the low noise, the wheel tracks and the holes
  float low = texture(uNoise2D, vec2(lat / 9.0, s / 32.0)).r;
  // the ragged outline of standing water, drawn out along the travel
  float torn = texture(uNoise2D, vec2(lat / 2.6 + 0.19, s / 17.0), 1.6).g - 0.5;
  float level = low + rut * 0.17 + hole * 0.2 + crack * 0.06 + torn * 0.16 - verge * 0.15;
  // long pools that lie along the ruts
  level += rut * (texture(uNoise2D, vec2(lat / 3.0, s / 18.0)).g - 0.45) * 0.4 - stone * 0.1;
  float thr = 0.94 - vSurf.y * wet * 0.34;
  float puddle = smoothstep(thr, thr + 0.02, level) * (1.0 - smoothstep(edge - 0.3, edge, al));
  // the tracks stay dark and glossy long after the rest has drained
  float damp = max(smoothstep(thr - 0.17, thr, level), sat(rut * 1.3) * smoothstep(0.3, 0.62, n2.r + (n1.g - 0.5) * 0.3));

  // water lies in broken patches, not in one smooth sheet: the highlights come out ragged
  float gloss = smoothstep(0.42, 0.6, texture(uNoise2D, vec2(lat / 1.1, s / 11.0), 1.6).r + torn * 0.45);
  damp *= mix(0.3, 1.0, gloss);
  // thin broken lines of water lie in the bottoms of the ruts and catch the sky
  float gx = (al - 0.82 - wander + (n1.g - 0.5) * 0.16) / 0.085;
  float storm = sat((uWeather.x - 0.6) * 4.0); // heavy rain fills the ruts from end to end
  float glint = exp(-gx * gx * (1.0 - 0.6 * storm)) * smoothstep(0.46 - 0.2 * storm, 0.6, texture(uNoise2D, vec2(lat / 3.0 + 0.7, s / 11.0)).r + (n1.r - 0.5) * 0.3)
    * smoothstep(0.35, 0.7, wet) * sat((dirt - 0.12) * 2.5) * (1.0 - bridge);

  float rough = mix(0.82, 0.5, wet) + (1.0 - gloss) * wet * 0.18 - rut * wet * 0.24 - patched * 0.05 + mud * 0.05 + (tar.a - 0.5) * 0.25;
  // far off the patches merge into an even sheen: under a low sun they would read as cobbles
  float away = smoothstep(9.0, 35.0, distance(P, uCamPos.xyz));
  rough = mix(rough, 0.27, mix(damp, 0.4, away) * wet);
  // wet smears and stones each catch their own point of light
  rough -= wet * (mud * 0.05 * smoothstep(0.52, 0.68, ridge) + loose * 0.05 * smoothstep(0.55, 0.75, smear) + stone * 0.14);
  // churned mud scatters: no hard sheen off the low sun except where water lies in it
  rough = max(rough, loose * 0.72 * (1.0 - damp));
  alb *= mix(1.0, 0.5, wet * (1.0 - verge * 0.5));
  alb *= mix(1.0, 0.55, damp * wet);
  // under a downpour the road loses its warmth: wet grey stone and black water
  alb = mix(alb, vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))) * 0.75, storm * 0.6);

  float dist = distance(P, uCamPos.xyz);
  float aa = max(fwidth(lat), 0.004);
  float line = 1.0 - smoothstep(0.065 - aa, 0.065 + aa, al);
  float dash = line * step(mod(s, 6.0), 2.0) * step(0.5, vSurf.w);
  float worn = smoothstep(0.34, 0.6, n1.g + (tar.a - 0.5) * 0.7);
  alb = mix(alb, vec3(0.5, 0.47, 0.38) * mix(1.0, 0.7, wet), dash * worn * (1.0 - mud * 0.5) * (1.0 - puddle));
  // expansion joints on the bridge deck
  alb *= 1.0 - bridge * step(mod(s, 8.0), 0.14) * 0.6;

  vec4 nt = texture(uMatNormal, vec3(P.xz / 2.0, 3.0));
  vec4 ns = texture(uMatNormal, vec3(P.xz / 3.0, 2.0));
  vec2 tn = mix(nt.rg * 2.0 - 1.0, (ns.rg * 2.0 - 1.0) * 1.3, mud);
  vec3 up = normalize(vN);
  vec3 right = normalize(cross(vT, up));
  float rutSlope = rut * rx * 0.13 * sign(lat) * (0.4 + dirt);
  vec3 N = up + vec3(tn.x, 0.0, tn.y) * 0.8 + right * rutSlope;
  N += right * ((n1.r - 0.5) * 0.14 * dirt + crack * (cr - 0.5) * 6.0);
  if (loose > 0.0) {
    float slope = texture(uNoise2D, vec2((md.x + 0.06) / 0.9 + 0.37, md.y / 5.0)).g - ridge;
    N += right * (slope * -1.1 * loose * (1.0 - smoothstep(14.0, 45.0, dist)));
  }
  if (puddle > 0.0) {
    vec3 flatN = up;
    if (uWeather.x > 0.01 && dist < 60.0) {
      vec2 r = ripples(P.xz * 5.0, uCamPos.w * 1.6) + ripples(P.zx * 3.3 + 17.0, uCamPos.w * 1.3);
      flatN = normalize(up + vec3(r.x, 0.0, r.y) * 0.22 * uWeather.x);
    }
    N = mix(N, flatN, puddle);
    rough = mix(rough, 0.035, puddle);
    alb *= 1.0 - puddle * 0.6;
  }
  N = mix(N, up, glint);
  rough = mix(rough, 0.09, glint);
  alb *= 1.0 - glint * 0.45;
  N = normalize(N);
  // seen from far off, dust and the pale crown swallow the dark detail: the road reads as a light ribbon
  float pale = smoothstep(70.0, 260.0, dist) * (1.0 - bridge * 0.5) * (1.0 - wet * 0.75);
  alb = mix(alb, vec3(0.23, 0.2, 0.155) * mix(1.0, 0.8, wet), pale * 0.8);
  rough = mix(rough, 0.85, pale);
  float ao = mix(nt.a, ns.a, mud) * (1.0 - hole * 0.3);
  // the lamps rake the road: gravel stands out bright in the beam, and the red behind the car lies in
  // broken patches on the wet
  float grit = texture(uNoise2D, rd / 2.6).g * 0.6 + texture(uNoise2D, vec2(lat / 1.3, s / 9.0)).r * 0.4;
  gHeadK = mix(1.0, sat((grit - 0.5) * 1.8 + 0.5) * 0.9 + stone * 0.8 + 0.55, 1.0 - puddle) * (1.0 - rut * 0.35);
  // the film's gravel climb throws the beam back more than tarmac does, stone by stone: lit tops and
  // dark gaps, never a flat wash
  float pebble = texture(uNoise2D, rd / 0.83 + 0.31).r * 0.65 + texture(uNoise2D, rd / 0.29).g * 0.35;
  gHeadK *= mix(1.0, 0.3 + 1.65 * smoothstep(0.36, 0.68, pebble), uGround.y);
  gTailK = 0.25 + 1.1 * smoothstep(0.38, 0.72, grit + (n1.r - 0.5) * 0.6) * (1.0 - puddle * 0.5);
  vec3 col = shadeSurface(alb, N, clamp(rough, 0.035, 1.0), 0.0, mix(ao, 1.0, puddle), 0.0, P);
  // the film of water mirrors the sky more than plain fresnel would: it is what reads as wet
  float film = max(max(damp * wet * 0.06, puddle * 0.12) * (1.0 - mud * 0.6 * (1.0 - puddle)), glint * (0.16 + 0.12 * storm)) * (1.0 - pale * 0.6);
  if (film > 0.0) {
    vec3 R = reflect(-normalize(uCamPos.xyz - P), N);
    R.y = max(R.y, 0.02);
    col += textureLod(uSkyEnv, equirectUV(normalize(R)), rough * 7.0).rgb * film * gCarAO;
  }
  // drops bursting on the road
  if (uDrift2.z > 0.02 && dist < 40.0) {
    vec2 c = P.xz * 6.0, id = mod(floor(c), 512.0);
    float tick = mod(floor(uCamPos.w * 14.0), 64.0);
    if (hash12(id + tick * 13.1) > 1.0 - 0.045 * uDrift2.z) {
      vec2 o = vec2(hash12(id + 3.1 + tick), hash12(id + 9.4 + tick)) * 0.6 + 0.2;
      float speck = smoothstep(0.22, 0.02, length(fract(c) - o)) * (1.0 - smoothstep(18.0, 40.0, dist));
      col += (skyAmbient(up) * 0.45 + vec3(0.5, 0.6, 0.85) * uWeather.w * 0.5) * speck;
    }
  }
  // how much of a mirror the water here is: the composite traces what stands in it (alpha 1: none)
  vec3 V = normalize(uCamPos.xyz - P);
  if (storm > 0.0 && dot(uCarPos.xyz - P, uCarPos.xyz - P) < 260.0) {
    // in the downpour the car's dark shape and its red lamps stand in the road behind it
    float brk = texture(uNoise2D, vec2(lat / 0.7, s / 1.4)).g + texture(uNoise2D, rd / 0.8).r - 1.0;
    vec4 m = carMirror(P, reflect(-V, normalize(up + vec3(brk, 0.0, -brk) * 0.04)), brk);
    col = mix(col, m.rgb, m.a * storm * wet * 0.85);
  }
  float fres = 0.04 + 0.96 * pow(1.0 - sat(dot(N, V)), 5.0);
  float water = max(max(puddle, glint * 0.8), wet * (damp * 0.45 + gloss * 0.2 + 0.08) * (1.0 - verge));
  float mirror = water * (fres + 0.1 + puddle * 0.15) * (1.0 - mud * 0.5 * (1.0 - puddle)) * (1.0 - pale);
  if (uTailL.w > 0.0 && wet > 0.35 && dot(uTailL.xyz - P, uTailL.xyz - P) < 120.0) {
    // two broken red columns under the tail lamps
    float brk = texture(uNoise2D, vec2(lat / 0.6, s / 1.1)).g + texture(uNoise2D, rd / 0.7).r - 1.0;
    vec3 R = reflect(-V, normalize(up + vec3(brk, 0.0, -brk) * 0.05));
    float k = lampColumn(uTailL.xyz, P, R) + lampColumn(uTailR.xyz, P, R);
    col += vec3(1.0, 0.025, 0.012) * (k * min(uTailL.w, 1.2) * smoothstep(0.35, 0.8, wet) * (0.3 + 0.7 * max(water, gloss * 0.6))
      * sat(0.55 + brk * 2.2) * (1.0 - mud * 0.6) * mix(0.08, 0.55, sat(uWeather.x * 2.0)) * (1.0 - 0.8 * storm));
  }
  outColor = vec4(col, 1.0 - 0.5 * clamp(mirror, 0.0, 0.9));
}
`);
