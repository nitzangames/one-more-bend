// The sky: gradient, sun glow, two cloud layers and the haze along the horizon. The same function
// paints the background and the environment map that lights the world.
import { COMMON, fragment } from './common.js';

export const SKY = `
uniform sampler2D uNoise2D;

float cloudField(vec2 p) {
  vec2 warp = texture(uNoise2D, p * 0.05).rg - 0.5;
  float a = texture(uNoise2D, p * 0.085 + warp * 0.08).r;
  float b = texture(uNoise2D, p * 0.29 + warp * 0.15).g;
  float w = texture(uNoise2D, p * 0.19 + warp * 0.2).b;
  return a * 0.68 + b * 0.22 + (0.5 - w) * 0.09 + 0.055;
}

vec3 skyColor(vec3 d, float disc) {
  float y = max(d.y, 0.0);
  float mu = dot(d, uSunDir.xyz);
  vec3 col = mix(uSkyHorizon.rgb, uSkyZenith.rgb, pow(sat(y * 1.9), 0.6));
  vec3 glow = uSkyGlow.rgb * (0.34 * hg(mu, 0.8) + 0.45 * hg(mu, 0.55));
  // the low sky on the sun's side of the world is paler and warmer than the side away from it
  float side = sat(dot(d.xz, uSunDir.xz) / max(length(d.xz) * length(uSunDir.xz), 1e-4) * 0.5 + 0.5);
  glow += uSkyGlow.rgb * (0.16 * side * side * side * side * exp(-y * 3.5));
  col += glow * (1.0 - 0.45 * sat(y * 2.0));
  // a veiled sun is a soft wide glow with no edge
  col += uSkyGlow.rgb * ((1.0 - uSkyFx.y) * 0.035 * hg(mu, 0.93));

  float fade = smoothstep(0.0, 0.07, d.y);
  vec2 wind = vec2(0.9, 0.4) * uDrift.x;
  vec2 p = d.xz / (y + 0.16) * uCloud.z;
  // heavy skies smear into long bands
  p.y *= 1.0 + uCloud.y * 0.7;
  p += wind;
  float th = mix(0.8, 0.22, uCloud.x);
  float f = cloudField(p);
  float dens = smoothstep(th, th + 0.17, f);
  // cheap self shadow: how much cloud stands between this bit and the sun
  float toward = smoothstep(th - 0.02, th + 0.25, cloudField(p + uSunDir.xz * 0.2));
  float lit = exp(-1.9 * toward);
  float billow = smoothstep(th, th + 0.34, f);
  vec3 cloud = uCloudColor.rgb * mix(0.62, 1.28, lit);
  cloud *= 1.0 - uCloud.y * (0.55 * billow - 0.2);
  cloud += glow * (0.55 * lit + (1.0 - dens) * 1.3);
  float alpha = dens * mix(0.72, 1.0, uCloud.x) * fade;
  col = mix(col, cloud, alpha);

  // thin high veil, streaked across the wind
  vec2 q = vec2(dot(d.xz, vec2(0.8, 0.6)), dot(d.xz, vec2(-0.6, 0.8)) * 3.2) / (y + 0.3) + wind * 0.2;
  float v = texture(uNoise2D, q * 0.17).r * 0.72 + texture(uNoise2D, q * 0.57).g * 0.28;
  float veil = smoothstep(0.47, 0.82, v) * fade * uSkyFx.x;
  col = mix(col, uCloudColor.rgb * 1.18 + glow * 0.8, veil * (0.1 + 0.36 * uCloud.x));

  // ragged scud under a rain sky: darker torn masses with paler breaks between them
  if (uSkyBand.w > 0.0) {
    vec2 sp = vec2(d.x, d.z * 1.3) / (y + 0.22) + wind * 2.0;
    sp.y *= 1.5;
    vec2 torn = texture(uNoise2D, sp * 0.06).rg - 0.5;
    float a = texture(uNoise2D, sp * 0.062 + torn * 0.2).r * 0.76 + texture(uNoise2D, sp * 0.2 + torn * 0.3).g * 0.24;
    col *= 1.0 + (smoothstep(0.34, 0.66, a) - 0.55) * uSkyBand.w * smoothstep(0.01, 0.16, d.y);
  }

  // lightning lights the cloud round it, and the rain hanging beside it shows as a pale column
  if (uFlashDir.w > 0.0) {
    float m = max(dot(d, uFlashDir.xyz), 0.0);
    col += vec3(0.5, 0.6, 0.95) * uFlashDir.w * (0.14 * pow(m, 90.0) + 0.05 * pow(m, 9.0)) * (0.4 + 1.2 * f);
    float a = atan(d.x, -d.z) - atan(uFlashDir.x, -uFlashDir.z) + 0.11;
    a = mod(a + PI, TAU) - PI;
    float streaks = 0.6 + 0.8 * texture(uNoise2D, vec2(d.x * 11.0, d.y * 0.9)).g;
    col += vec3(0.55, 0.64, 0.9) * uFlashDir.w * 0.09 * exp(-a * a / 0.0022) * (1.0 - smoothstep(0.15, 0.7, d.y)) * streaks;
  }

  float sunCover = 1.0 - sat(alpha + veil * 0.5);
  col += disc * uSkyFx.y * uSunColor.rgb * (uSunDir.w * 0.7) * smoothstep(0.99978, 0.99999, mu) * sunCover;

  // a storm sky is a little lighter and warmer in a ragged band low down
  float low = (d.y - 0.09 - (f - 0.5) * 0.08) / 0.07;
  col = mix(col, uSkyBand.rgb, uSkyFx.w * exp(-low * low));

  // the horizon dissolves into the same haze the hills do
  col = mix(hazeColor(d), col, smoothstep(-0.015, uSkyFx.z, d.y));
  float s = shaftAt(d);
  col += (uSunColor.rgb * 0.22 + uSkyHorizon.rgb * 0.5) * s * (0.91 + 0.18 * texture(uNoise2D, vec2(d.x * 7.0, d.y * 2.6)).g);
  return col;
}
`;

// equirect environment: sky above, sunlit ground bounce below
export const SKY_ENV_FS = fragment(SKY + `
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 d = equirectDir(vUv);
  vec3 col = skyColor(vec3(d.x, max(d.y, 0.0), d.z), 0.0);
  if (d.y < 0.0) {
    float sunUp = max(uSunDir.y, 0.08) * (1.0 - 0.65 * uSunColor.w);
    vec3 ground = vec3(0.085, 0.085, 0.045) * (uSunColor.rgb * (uSunDir.w * sunUp * 0.45) + uSkyHorizon.rgb * 1.1);
    col = mix(col, ground, smoothstep(0.0, 0.16, -d.y));
  }
  outColor = vec4(col, 1.0);
}
`);

export const SKY_FS = fragment(SKY + `
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 n = vUv * 2.0 - 1.0;
  vec3 d = normalize(uCamFwd.xyz + uCamRight.xyz * (n.x * uCamRight.w) + uCamUp.xyz * (n.y * uCamUp.w));
  outColor = vec4(skyColor(d, 1.0), 1.0);
}
`);
