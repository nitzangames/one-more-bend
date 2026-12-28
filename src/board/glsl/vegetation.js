// What grows where. The terrain paints the ground with the same answer the grass is built from, so
// the far grass can fade into the ground without an edge. Needs uNoise2D (declared by CLOUD_SHADOW)
// and the Frame block; the caller passes the mask texel. Noise periods divide the 12288 m rebase.
export const GROWTH = `
// blades read it in the vertex shader, the ground per pixel with mips
#ifdef VERTEX_STAGE
#define GROWTH_NOISE(uv) textureLod(uNoise2D, uv, 0.0)
#else
#define GROWTH_NOISE(uv) texture(uNoise2D, uv)
#endif
struct Growth {
  float height;  // m, an ordinary blade here
  float gold;    // 0 green meadow .. 1 straw
  float turf;    // 1 on the short road verge
  float seed;    // share of blades carrying a seed head
  float wood;    // under trees
  float rough;   // 1 in a patch of bracken, rush and scrub
  vec3 base;     // albedo down in the sward
  vec3 tip;      // albedo of the green leaf tips
  vec3 straw;    // albedo of the dead ones; gold is their share
  vec3 head;     // seed heads
};

// 1 on the steep cut banks beside the road: shrubby and green there, hay stays on the gentler ground
float bankAt(float upness, float road) {
  return smoothstep(0.05, 0.2, 1.0 - upness) * (1.0 - smoothstep(9.0, 20.0, road));
}

// Painted light and bare earth (paintAt) on what grows: warmer in a pool of sun, darker in a hollow,
// short and thin over soil and rock.
void paintGrowth(inout Growth g, vec2 xz) {
  vec4 p = paintAt(xz);
  vec3 tint = mix(vec3(1.0), vec3(1.22, 1.14, 0.86), p.x) * mix(vec3(1.0), vec3(0.62, 0.72, 0.76), p.y);
  vec3 soil = vec3(0.075, 0.06, 0.042);
  g.height *= 1.0 - 0.6 * p.z;
  g.base = mix(g.base * tint, soil * 0.5, p.z * 0.6);
  g.tip = mix(g.tip * tint, soil, p.z * 0.4);
  g.straw = mix(g.straw * tint, soil * 1.4, p.z * 0.4);
  g.head *= tint;
  // fresh growth: no straw in it, and bright where the sun comes through the blades
  g.gold *= 1.0 - p.w;
  g.base = mix(g.base, vec3(0.045, 0.085, 0.012), p.w);
  g.tip = mix(g.tip, vec3(0.24, 0.36, 0.045), p.w * 0.85);
  g.straw = mix(g.straw, vec3(0.2, 0.26, 0.05), p.w);
  g.head = mix(g.head, vec3(0.2, 0.24, 0.07), p.w);
}

Growth growthAt(vec2 xz, vec4 mk, float bank) {
  vec4 a = GROWTH_NOISE(xz / 96.0);
  vec4 b = GROWTH_NOISE(xz.yx / 24.0 + 0.31);
  vec4 c = GROWTH_NOISE(xz / 8.0 + 0.62);
  float len = mk.a;
  Growth g;
  g.wood = smoothstep(0.12, 0.6, mk.b);
  g.turf = 1.0 - smoothstep(0.06, 0.44, len + (c.g - 0.5) * 0.3);
  float dry = mk.g + uVeg.y + (a.r - 0.5) * 0.75 + (b.g - 0.5) * 0.55 + (c.r - 0.5) * 0.2;
  // straw stands mostly where the sward is long, between green growth
  g.gold = smoothstep(0.5, 0.98, dry) * (1.0 - g.turf * 0.85) * mix(0.35, 1.0, smoothstep(0.66, 0.96, len));
  float red = uVeg.w * smoothstep(0.42, 0.66, a.g);
  // swards grow in patches: rank clumps beside cropped ground
  float tall = smoothstep(0.34, 0.68, b.r + (c.g - 0.5) * 0.55);
  float h = mix(0.3, 0.57, g.gold) * mix(0.45, 1.4, tall) * mix(0.7, 1.15, len);
  g.height = mix(h, 0.085 + 0.11 * smoothstep(0.3, 0.7, c.r), g.turf) * uVeg.x * (1.0 - 0.6 * g.wood);
  // dark rank patches break up a hillside
  vec4 d = GROWTH_NOISE(xz / 48.0 + 0.43);
  g.rough = smoothstep(0.52, 0.68, d.g * 0.55 + b.g * 0.25 + d.r * 0.2) * (1.0 - g.turf);
  g.gold *= 1.0 - 0.7 * g.rough;
  g.height *= 1.0 + 0.2 * g.rough;
  g.seed = uVeg.z * mix(0.4, 1.0, g.gold) * (1.0 - g.turf) * smoothstep(0.3, 0.62, c.g + (b.r - 0.5) * 0.5);

  vec3 deep = vec3(0.05, 0.092, 0.017), lush = vec3(0.14, 0.19, 0.028), olive = vec3(0.12, 0.128, 0.038);
  g.tip = mix(deep, lush, smoothstep(0.34, 0.66, a.g + (c.r - 0.5) * 0.4));
  g.tip = mix(g.tip, olive, smoothstep(0.5, 0.75, b.r) * 0.7) * uFlowers.w;
  g.straw = mix(vec3(0.2, 0.135, 0.034), vec3(0.23, 0.092, 0.022), red);
  // beaten by a downpour straw bleaches: pale stems with little colour in them
  g.straw = mix(g.straw, vec3(0.19, 0.175, 0.095), sat((uWeather.x - 0.6) * 4.0));
  g.base = mix(vec3(0.016, 0.033, 0.007), vec3(0.04, 0.042, 0.011), g.gold);
  g.tip = mix(g.tip, vec3(0.038, 0.052, 0.017), g.rough * 0.85);
  g.head = mix(vec3(0.24, 0.22, 0.11), mix(vec3(0.33, 0.19, 0.046), vec3(0.31, 0.128, 0.038), red), sat(g.gold * 1.5));
  g.head = mix(g.head, vec3(0.32, 0.29, 0.17), sat((uWeather.x - 0.6) * 4.0));
  g.seed *= 1.0 - 0.6 * g.rough;
  g.head *= 1.0 - 0.35 * g.rough;
  g.gold *= 1.0 - 0.6 * bank;
  g.seed *= 1.0 - 0.45 * bank;
  g.tip *= 1.0 - 0.32 * bank;
  g.straw *= 1.0 - 0.25 * bank;
  g.base *= 1.0 - 0.3 * bank;
  return g;
}
`;
