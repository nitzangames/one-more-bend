// What a device is and what it therefore draws: pure choices, made once before anything is
// allocated. board/device.js reads the browser; balance.tiers holds what each class of device gets.
import { TIER_FULL, TIER_LOW, TIER_PHONE } from '../enums.js';

const PHONE_SCREEN = 600; // CSS px across the narrower side: below this a touch screen is a phone
// GPUs that will not carry the full picture: drawn by the processor, or old integrated ones
const WEAK_GPU = /swiftshader|llvmpipe|software|basic render|intel.*\bu?hd graphics/i;
// mobile GPUs, which on a touch screen of any size get the lighter picture
const MOBILE_GPU = /mali|adreno|powervr|videocore|xclipse|apple gpu/i;

// d: { coarse, screen (narrower side, CSS px), gpu (renderer name), maxTexture, failed }
export function pickTier(d) {
  if (d.failed) return TIER_LOW;
  if (d.coarse && (d.screen <= PHONE_SCREEN || MOBILE_GPU.test(d.gpu))) return TIER_PHONE;
  if (WEAK_GPU.test(d.gpu) || d.maxTexture < 8192) return TIER_PHONE;
  return TIER_FULL;
}

const plain = (v) => !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;

// Sections merge; arrays and numbers are replaced.
function merge(base, over) {
  const out = { ...base };
  for (const k in over) out[k] = plain(over[k]) && plain(base[k]) ? merge(base[k], over[k]) : over[k];
  return out;
}

// The balance a device of this class plays by: a copy, so the full one is never touched.
export function forTier(balance, tier) {
  return balance.tiers[tier] ? merge(balance, balance.tiers[tier]) : balance;
}
