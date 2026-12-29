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

// Failed starts are counted for each version of the game. A record is {v, n, owed}: how many starts of
// version v have failed, and whether a run on the lowest settings is still owed for the last one.
export function readStarts(text) {
  try {
    const r = JSON.parse(text);
    if (typeof r?.v === 'string' && Number.isInteger(r.n) && r.n >= 0) return { v: r.v, n: r.n, owed: r.owed ? 1 : 0 };
  } catch {
    // damaged: as if there were none
  }
  return null;
}

// The record to keep at a new start. failed: whether the start before it came to grief.
export function countStart(record, failed, version) {
  // another version may well run where the last did not: none of that one's failures count. With no
  // record at all the failure was noted before starts were counted, and counts.
  if (record && record.v !== version) return { v: version, n: 0, owed: 0 };
  return { v: version, n: (record?.n ?? 0) + (failed ? 1 : 0), owed: failed || record?.owed ? 1 : 0 };
}

// After one failure the lowest settings once, then the usual ones; after a second, the lowest until
// the version changes: a machine that cannot hold its class would otherwise fail every other visit.
export const startsLow = (record) => !!record.owed || record.n >= 2;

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
