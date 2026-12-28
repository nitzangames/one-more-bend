// Shared surface lighting. Any scene program includes LIGHTING and ends with
//   vec3 shadeSurface(albedo, N, rough, metal, ao, translucency, worldPos)
// plus CLOUD_SHADOW alone for programs that only need the dappled sun (fog).

export const CLOUD_SHADOW = `
uniform sampler2D uNoise2D;
uniform sampler2DArrayShadow uShadowMap;
uniform sampler2D uPaintMap;

// What the recipes painted on the land at xz (logic/paint.js), with ragged edges: x = a pool of sun,
// y = a hollow in shadow, z = bare earth, w = fresh green growth.
vec4 paintAt(vec2 xz) {
  vec4 m = textureLod(uPaintMap, (xz - uPaintWin.xy) * uPaintWin.z, 0.0);
  if (max(max(m.r, m.g), max(m.b, m.a)) < 0.004) return vec4(0.0);
  vec2 n = textureLod(uNoise2D, xz / 96.0 + 0.7, 0.0).rg + 0.6 * textureLod(uNoise2D, xz.yx / 27.0, 0.0).gb - 0.8;
  return smoothstep(vec4(0.1), vec4(0.8), m + n.xyxy * vec4(0.9, 0.9, 1.3, 1.1)) * smoothstep(vec4(0.0), vec4(0.12), m);
}

// Slow dapples of sun through the cloud layer, projected along the sun onto the ground.
// how much of the painted sun a surface takes: trees set it low, or a pool of light turns them white
float paintLit = 1.0;

float cloudLit(vec3 p) {
  float cover = uSunColor.w;
  if (cover <= 0.0) return 1.0;
  vec2 q = p.xz - uSunDir.xz / max(uSunDir.y, 0.2) * p.y;
  q += uDrift2.y * vec2(9.0, 4.0);
  float n = textureLod(uNoise2D, q / 1536.0, 0.0).r * 0.62 + textureLod(uNoise2D, q.yx / 768.0 + 0.37, 0.0).g * 0.38;
  float th = 0.5 + (cover - 0.5) * 0.36;
  float lit = smoothstep(th - 0.045, th + 0.075, n);
  if (uSunPatch.w > 0.0) {
    float d = length(p.xz - uSunPatch.xy) + (n - 0.5) * uSunPatch.z * 1.4;
    lit = max(lit, uSunPatch.w * (1.0 - smoothstep(uSunPatch.z * 0.45, uSunPatch.z, d)));
  }
  return lit;
}

float cloudShadow(vec3 p) {
  if (uSunColor.w <= 0.0) return 1.0;
  float lit = cloudLit(p);
  vec4 paint = paintAt(p.xz);
  lit = mix(lit, 1.0, paint.x * paintLit) * (1.0 - paint.y);
  return mix(0.12, 1.0, lit);
}

int cascadeAt(float z) {
  return z < uShadowSplits.x ? 0 : z < uShadowSplits.y ? 1 : z < uShadowSplits.z ? 2 : 3;
}
`;

export const LIGHTING = CLOUD_SHADOW + `
uniform sampler2D uSkyEnv;

const vec2 POISSON[5] = vec2[5](vec2(0.0), vec2(0.94, 0.31), vec2(-0.55, 0.78), vec2(-0.82, -0.52), vec2(0.35, -0.9));

float shadowFactor(vec3 p, vec3 N) {
  float z = dot(p - uCamPos.xyz, uCamFwd.xyz);
  int c = cascadeAt(z);
  if (c == 3) return 1.0;
  float texel = uShadowTexel[c];
  vec3 q = p + N * (texel * 1.6 + 0.01) + uSunDir.xyz * texel;
  vec4 s = uShadowMat[c] * vec4(q, 1.0);
#ifdef VERTEX_STAGE
  float a = 0.0;
#else
  float a = ignFrame(gl_FragCoord.xy) * TAU;
#endif
  mat2 rot = mat2(cos(a), sin(a), -sin(a), cos(a));
  float ref = min(s.z, 0.9999), r = 2.2 * uShadowSplits.w, sum = 0.0;
  for (int i = 0; i < 5; i++) sum += texture(uShadowMap, vec4(s.xy + rot * POISSON[i] * r, float(c), ref));
  sum *= 0.2;
  return c == 2 ? mix(sum, 1.0, smoothstep(uShadowSplits.z * 0.8, uShadowSplits.z, z)) : sum;
}

// radiance of the sky around n, from a high mip of the environment
vec3 skyAmbient(vec3 n) {
  vec3 up = textureLod(uSkyEnv, equirectUV(normalize(n * 0.75 + vec3(0.0, 0.6, 0.001))), 6.0).rgb;
  vec3 down = textureLod(uSkyEnv, vec2(0.5, 0.2), 7.0).rgb;
  return mix(down, up, sat(n.y * 0.5 + 0.62)) * uShaft.w;
}

// Contact shade under the car: how much of the sky the ground at p still sees. The car itself does
// not use it (gIsCar); gCarAO keeps the last value for surfaces that add reflections of their own.
bool gIsCar = false;
float gCarAO = 1.0;
float carAO(vec3 p) {
  vec3 d = p - uCarPos.xyz;
  if (abs(d.y) > 1.0 || dot(d.xz, d.xz) > 16.0) return 1.0;
  vec2 f = uCarFwd.xz / max(length(uCarFwd.xz), 1e-3);
  vec2 q = abs(vec2(dot(d.xz, vec2(-f.y, f.x)), dot(d.xz, f))) - vec2(0.66, 1.72);
  float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  // a tight dark core inside a broad soft fall-off
  return mix(0.16, 1.0, smoothstep(-0.42, 0.30, sd)) * mix(0.72, 1.0, smoothstep(0.0, 1.15, sd));
}

vec3 fresnel(vec3 f0, float c) { return f0 + (1.0 - f0) * pow(1.0 - c, 5.0); }

vec3 ggx(vec3 N, vec3 V, vec3 L, float rough, vec3 f0) {
  vec3 H = normalize(V + L);
  float a = max(rough * rough, 0.03), a2 = a * a;
  float nh = sat(dot(N, H)), nv = max(dot(N, V), 0.02), nl = sat(dot(N, L));
  float k = nh * nh * (a2 - 1.0) + 1.0;
  float d = a2 / (PI * k * k);
  float vis = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2) + 1e-4);
  return min(d * vis, 5.0) * fresnel(f0, sat(dot(V, H)));
}

vec3 headLamp(vec4 lamp, vec3 P, vec3 N, vec3 V, vec3 diffuse, float rough, vec3 f0) {
  vec3 to = P - lamp.xyz;
  float d2 = dot(to, to);
  if (d2 > 3600.0) return vec3(0.0);
  vec3 dir = to * inversesqrt(d2);
  float spot = smoothstep(0.84, 0.985, dot(dir, normalize(uCarFwd.xyz + vec3(0.0, -0.1, 0.0))));
  if (spot <= 0.0) return vec3(0.0);
  // the video's pool is bright just ahead of the car and gone within about twenty metres
  float reach = 1.0 - 0.85 * smoothstep(40.0, 420.0, d2);
  // what stands above the lamps gets only their spill: a wall is lit at its foot, not to its top
  float foot = 1.0 - 0.82 * smoothstep(-0.6, 0.3, to.y);
  vec3 rad = vec3(1.0, 0.86, 0.62) * (lamp.w * 2700.0 * reach * foot * spot / (d2 + 25.0));
  // grazing light on a rough road still scatters back: never let it fall to nothing. A face that
  // looks straight back at the lamps is held down to not much more than the road gets
  float nl = clamp(dot(N, -dir), 0.22, 0.32);
  return (diffuse + ggx(N, V, -dir, rough, f0) * 0.4) * rad * nl;
}

vec3 tailLamp(vec4 lamp, vec3 P, vec3 N, vec3 V, vec3 diffuse, float rough, vec3 f0) {
  vec3 to = lamp.xyz - P;
  float d2 = dot(to, to);
  if (d2 > 400.0) return vec3(0.0);
  vec3 L = to * inversesqrt(d2);
  // lamps face backwards: nothing ahead of the glass, the car included, is lit by them
  float behind = smoothstep(0.15, -0.15, dot(-to, uCarFwd.xyz));
  // a soft pool that dies within about a car length, broken up by whatever it falls on
  float reach = 1.0 - smoothstep(2.0, 18.0, d2);
  vec3 rad = vec3(1.0, 0.035, 0.02) * (lamp.w * 1.7 * behind * reach / (d2 + 0.8));
  return (diffuse + ggx(N, V, L, max(rough, 0.32), f0) * 0.4) * rad * max(dot(N, L), 0.08);
}

// a surface may break up the lamps that rake it: gravel catching the headlights, wet ruts the tail lamps
float gHeadK = 1.0, gTailK = 1.0;

vec3 shadeSurface(vec3 albedo, vec3 N, float rough, float metal, float ao, float translucency, vec3 P) {
  vec3 V = normalize(uCamPos.xyz - P);
  vec3 L = uSunDir.xyz;
  float nl = sat(dot(N, L)), nv = max(dot(N, V), 0.02);
  vec3 f0 = mix(vec3(0.04), albedo, metal);
  vec3 diffuse = albedo * (1.0 - metal) / PI;

  float shadow = nl > 0.0 || translucency > 0.0 ? shadowFactor(P, N) : 0.0;
  vec3 sun = uSunColor.rgb * (uSunDir.w * shadow * cloudShadow(P));
  // rough ground (turf, gravel) has no coherent sheen; only smooth surfaces mirror the sun
  vec3 col = (diffuse + ggx(N, V, L, rough, f0) * sat(1.2 - rough * 1.15)) * sun * nl;

  if (translucency > 0.0) {
    float back = pow(sat(dot(-L, V)), 4.0);
    float wrap = sat((dot(N, L) + 0.6) / 1.6);
    // light coming through a blade is yellower than light bouncing off it
    col += translucency * diffuse * vec3(1.4, 1.12, 0.62) * sun * (back * 2.0 + wrap * 0.45);
  }

  gCarAO = gIsCar ? 1.0 : carAO(P);
  ao *= gCarAO;
  col *= mix(1.0, gCarAO, 0.55);
  col += albedo * (1.0 - metal) * skyAmbient(N) * ao;

  vec3 R = reflect(-V, N);
  vec3 fr = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
  float horizon = sat(1.0 + 1.6 * R.y);
  col += textureLod(uSkyEnv, equirectUV(R), rough * 8.0).rgb * fr * horizon * ao * (1.0 - rough * 0.65);

  if (uHeadL.w > 0.0) col += (headLamp(uHeadL, P, N, V, diffuse, rough, f0) + headLamp(uHeadR, P, N, V, diffuse, rough, f0)) * gHeadK;
  if (uTailL.w > 0.0) col += (tailLamp(uTailL, P, N, V, diffuse, rough, f0) + tailLamp(uTailR, P, N, V, diffuse, rough, f0)) * gTailK;
  if (uFlame.w > 0.0) {
    // the exhaust flame lights the road and the tail of the car
    vec3 to = uFlame.xyz - P;
    float d2 = dot(to, to);
    // on the car itself it is only a warm touch round the pipe, not a lamp
    if (d2 < 40.0) col += diffuse * vec3(1.0, 0.42, 0.1) * (uFlame.w * (gIsCar ? 2.2 : 7.0) / (d2 + 0.5)) * max(dot(N, to * inversesqrt(d2)), 0.12);
  }

  if (uWeather.w > 0.0) {
    float k = max(dot(N, vec3(0.3, 0.75, -0.59)), 0.0);
    col += uWeather.w * albedo * ao * (vec3(0.45, 0.55, 0.85) * (0.5 + 0.5 * N.y) + vec3(0.6, 0.68, 0.9) * k);
  }
  return col;
}
`;
