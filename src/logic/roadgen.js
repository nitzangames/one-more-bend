// The endless road generator. Recipes are turtle lists appended to the current end of the road
// (nodes), a centripetal Catmull-Rom spline through the nodes is resampled every 2 m (samples), and
// a recipe's scenery is placed once all of its samples exist. Nothing here depends on the car, so the
// world is the same however far ahead it is generated.
import {
  RC_LINK, RC_COUNT, TRACK_BRIDGE, SURF_STRIDE, WALL_NONE, MAX_KEYS,
} from '../enums.js';
import { hash3, rand3, smoothstep } from './rng.js';
import { finalizeInstance } from './place.js';

const DEG = Math.PI / 180;
const ARC_STEPS = 256;

function wrapAngle(a) {
  return a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function compileRecipes(gd, balance) {
  let off = 0;
  for (let r = 0; r < RC_COUNT; r++) {
    const road = balance.recipes[r].road;
    const n = road.length;
    gd.rcStart[r] = off;
    gd.rcCount[r] = n;
    gd.rcGrade[r] = 0;
    gd.rcKappa[r] = 0;
    if (n === 0) continue;
    let prev = Math.atan2(road[1][0] - road[0][0], road[1][1] - road[0][1]);
    let cum = 0, rel = 0, lo = 0, hi = 0, minY = road[0][2], maxY = road[0][2];
    let anchorD = Math.hypot(road[0][0], road[0][1]), anchorS = 0;
    gd.rcHead0[r] = prev;
    gd.rcLen[off] = 0; gd.rcTurn[off] = 0; gd.rcLocal[off] = 0;
    for (let k = 1; k < n; k++) {
      const dx = road[k][0] - road[k - 1][0], dz = road[k][1] - road[k - 1][1];
      const h = Math.atan2(dx, dz);
      const turn = wrapAngle(h - prev);
      cum += Math.hypot(dx, dz);
      rel += turn;
      gd.rcLen[off + k] = Math.hypot(dx, dz);
      gd.rcTurn[off + k] = turn;
      gd.rcLocal[off + k] = cum;
      gd.rcGrade[r] = Math.max(gd.rcGrade[r], Math.abs(road[k][2] - road[k - 1][2]) / gd.rcLen[off + k]);
      if (k > 1) gd.rcKappa[r] = Math.max(gd.rcKappa[r], (2 * Math.abs(turn)) / (gd.rcLen[off + k] + gd.rcLen[off + k - 1]));
      lo = Math.min(lo, rel);
      hi = Math.max(hi, rel);
      minY = Math.min(minY, road[k][2]);
      maxY = Math.max(maxY, road[k][2]);
      const d = Math.hypot(road[k][0], road[k][1]);
      if (d < anchorD) { anchorD = d; anchorS = cum; }
      prev = h;
    }
    gd.rcAnchorS[r] = anchorS;
    gd.rcMinRel[r] = lo;
    gd.rcMaxRel[r] = hi;
    gd.rcNetTurn[r] = rel;
    gd.rcMinY[r] = minY;
    gd.rcMaxY[r] = maxY;
    off += n;
  }
}

function pushNode(gd, balance, x, z, y, halfW, bankL, bankR, local, inst) {
  const i = gd.nodeHead & (balance.road.nodeCap - 1);
  gd.nodeX[i] = x;
  gd.nodeZ[i] = z;
  gd.nodeY[i] = y;
  gd.nodeHalfW[i] = halfW;
  gd.nodeBankL[i] = bankL;
  gd.nodeBankR[i] = bankR;
  gd.nodeLocal[i] = local;
  gd.nodeInst[i] = inst;
  gd.nodeHead++;
}

// Empties the road, its scenery and the generator, leaving one node at the origin.
export function resetRoad(gd, balance) {
  compileRecipes(gd, balance);
  const rc = balance.prologue[0];
  const first = balance.recipes[rc].road[0];
  gd.originZ = 0;
  gd.genX = 0; gd.genZ = 0; gd.genY = first[2];
  gd.genHeading = balance.prologueHeadingDeg[0] * DEG + gd.rcHead0[rc];
  gd.genChoice = 0; gd.genPrologue = 0; gd.genExit = 0; gd.genLast = -1; gd.nextRecipe = -1;
  gd.nodeHead = 0; gd.rsNode = 0; gd.rsArc = 0; gd.instHead = 0; gd.finalInst = 0;
  gd.finalZ = 0; gd.finalS = 0;
  gd.trackHead = 0; gd.trackTail = 0;
  gd.surfKey = -1; gd.surfS = 0;
  gd.featHead = 0; gd.vegHead = 0; gd.padHead = 0; gd.moodKeyHead = 0; gd.camKeyHead = 0;
  gd.paintHead = 0; gd.paintMapHead = -1;
  gd.pendHead = 0; gd.pendTail = 0; gd.propHead = 0; gd.propTail = 0;
  gd.pwireHead = 0; gd.pwireTail = 0; gd.wireHead = 0; gd.wireTail = 0;
  gd.chunkId.fill(-1);
  gd.stoneCount.fill(0);
  gd.wallLine.fill(0); gd.lineHead = 0;
  gd.carS = 0; gd.carTrackIdx = 0;
  pushNode(gd, balance, 0, 0, first[2], first[3], first[4], first[5], 0, 0);
}

// Heading range a (possibly mirrored and turn-scaled) recipe may be entered with.
function entryLow(gd, balance, rc, turnScale, mirror) {
  const relLow = mirror ? -gd.rcMaxRel[rc] : gd.rcMinRel[rc];
  return -(balance.road.maxHeadingDeg - 2) * DEG - relLow * turnScale;
}

function entryHigh(gd, balance, rc, turnScale, mirror) {
  const relHigh = mirror ? -gd.rcMinRel[rc] : gd.rcMaxRel[rc];
  return (balance.road.maxHeadingDeg - 2) * DEG - relHigh * turnScale;
}

// Heading the road should drift towards so x stays near the main axis.
function pullHeading(balance, x) {
  return -clamp(x / balance.variation.headingPullX, -1, 1) * balance.variation.headingPullDeg * DEG;
}

function chooseNext(gd, balance) {
  gd.nextMirror = 0; gd.nextTurnScale = 1; gd.nextLenScale = 1; gd.nextYOff = 0;
  if (gd.genPrologue < balance.prologue.length) {
    gd.nextRecipe = balance.prologue[gd.genPrologue];
    return;
  }
  const v = balance.variation, c = gd.genChoice, seed = gd.seed;
  let total = 0;
  for (let r = 0; r < RC_COUNT; r++) if (r !== gd.genLast) total += balance.weights[r];
  let pick = rand3(seed, c, 1) * total;
  let rc = -1;
  for (let r = 0; r < RC_COUNT; r++) {
    if (r === gd.genLast || balance.weights[r] === 0) continue;
    rc = r;
    pick -= balance.weights[r];
    if (pick < 0) break;
  }
  gd.nextRecipe = rc;
  if (rc === RC_LINK) return;
  gd.nextLenScale = v.lenScaleMin + (v.lenScaleMax - v.lenScaleMin) * rand3(seed, c, 2);
  gd.nextLenScale = Math.max(gd.nextLenScale, gd.rcGrade[rc] / balance.road.copyGrade);
  let ts = v.turnScaleMin + (v.turnScaleMax - v.turnScaleMin) * rand3(seed, c, 3);
  const range = gd.rcMaxRel[rc] - gd.rcMinRel[rc];
  const limit = (2 * balance.road.maxHeadingDeg - 8) * DEG;
  if (range * ts > limit) ts = limit / range;
  // nor may a copy bend tighter than the car and the walls can take
  ts = Math.min(ts, gd.nextLenScale / (gd.rcKappa[rc] * balance.road.copyRadius));
  gd.nextTurnScale = ts;
  const first = balance.recipes[rc].road[0][2];
  const off = gd.genY - first + (rand3(seed, c, 4) - 0.5) * v.yJitter;
  let low = balance.road.yMin - gd.rcMinY[rc], high = balance.road.yMax - gd.rcMaxY[rc];
  // a road beside water stays near it, its lowest point this far above; the link takes up the height
  const clear = balance.recipes[rc].waterClear;
  if (clear) {
    low = Math.max(low, clear[0] - gd.rcMinY[rc]);
    high = Math.min(high, clear[1] - gd.rcMinY[rc]);
  }
  gd.nextYOff = clamp(off, low, high);
  // choose the mirroring and entry heading whose predicted course stays near the main axis
  const target = pullHeading(balance, gd.genX);
  let best = 1e9;
  for (let mirror = 0; mirror < 2; mirror++) {
    const lo = entryLow(gd, balance, rc, ts, mirror), hi = entryHigh(gd, balance, rc, ts, mirror);
    const luck = 40 * rand3(seed, c, 5 + mirror);
    for (let option = 0; option < 3; option++) {
      const h = clamp(option === 0 ? gd.genHeading : option === 1 ? target : (lo + hi) / 2, lo, hi);
      predictRoute(gd, balance, rc, h, mirror);
      // metres beyond the comfort band, plus the price of a link that swings the road round
      const cost = Math.max(0, gd.predReach - balance.variation.comfortX) + 120 * Math.abs(h - gd.genHeading) + luck;
      if (cost < best) {
        best = cost;
        gd.nextMirror = mirror;
        gd.nextHeading = h;
      }
    }
  }
}

// How far from the axis the road would be a little after this recipe, entered with heading h.
function predictRoute(gd, balance, rc, h, mirror) {
  const sign = mirror ? -1 : 1, start = gd.rcStart[rc], limit = balance.road.maxHeadingDeg * DEG;
  let x = gd.genX, worst = 0;
  for (let k = 1; k < gd.rcCount[rc]; k++) {
    h = clamp(h + gd.rcTurn[start + k] * sign * gd.nextTurnScale, -limit, limit);
    x += Math.sin(h) * gd.rcLen[start + k] * gd.nextLenScale;
    if (Math.abs(x) > worst) worst = Math.abs(x);
  }
  gd.predReach = Math.max(worst, Math.abs(x + Math.sin(h) * balance.variation.lookAhead));
}

function beginInstance(gd, balance, rc, mirror, varied) {
  const slot = gd.instHead & (balance.road.instCap - 1);
  gd.instRecipe[slot] = rc;
  gd.instMirror[slot] = mirror;
  gd.instVaried[slot] = varied;
  gd.instDetour[slot] = 0;
  gd.instNode0[slot] = gd.nodeHead - 1;
  gd.instSeed[slot] = hash3(gd.seed, gd.instHead, 99);
  gd.instMood[slot] = -1;
  gd.instHeading[slot] = gd.genHeading;
  gd.instY[slot] = 0;
  return slot;
}

function endInstance(gd, slot) {
  gd.instNode1[slot] = gd.nodeHead - 1;
  gd.instHead++;
}

// A generated moor road turning by `turn` and climbing by `dy`, winding and cresting on the way:
// whole sine waves ride on the straight course, so both ends keep their heading and height.
function appendLink(gd, balance, turn, dy, minLen, seed) {
  const road = balance.road, rec = balance.recipes[RC_LINK], link = balance.link;
  const len = Math.max(minLen, road.linkMin, Math.abs(dy) / road.linkGrade, Math.abs(turn) * road.linkRadius);
  const n = Math.max(2, Math.ceil(len / link.step));
  const d = len / n;
  const slot = beginInstance(gd, balance, RC_LINK, 0, 1);
  const h0 = gd.genHeading, y0 = gd.genY;

  // S bends: as many waves as fit, swinging no further than the heading limit allows
  const bends = Math.round(len / link.bendWave);
  const room = road.maxHeadingDeg * DEG - Math.max(Math.abs(h0), Math.abs(h0 + turn));
  const wanted = (link.swingMin + (link.swingMax - link.swingMin) * rand3(seed, 1, 1)) * DEG;
  // running close to the heading limit there is no room to swing both ways: bend towards the axis only
  const oneSided = room < link.swingMin * DEG;
  // no tighter than bendRadius at the sharpest point of the wave
  const tight = bends === 0 ? 0 : len / (Math.PI * 2 * bends * link.bendRadius);
  const swing = bends === 0 ? 0 : oneSided ? -Math.sign(h0 + turn / 2) * Math.min(wanted * 1.5, tight * 2)
    : Math.min(room, wanted, tight) * (rand3(seed, 1, 2) < 0.5 ? -1 : 1);
  // crests and dips, within what the grade and height limits leave
  const crests = Math.max(1, Math.round(len / link.crestWave));
  const spare = Math.max(0, link.crestGrade - Math.abs(dy) / len);
  const rise = Math.max(0, Math.min(spare * len / (Math.PI * 2 * crests),
    Math.min(y0, y0 + dy) - road.yMin, road.yMax - Math.max(y0, y0 + dy)));

  for (let k = 1; k <= n; k++) {
    const u = k / n, mid = (k - 0.5) / n;
    const phase = Math.PI * 2 * bends * mid;
    const h = h0 + turn * u + swing * (oneSided ? (1 - Math.cos(phase)) / 2 : Math.sin(phase));
    gd.genX += Math.sin(h) * d;
    gd.genZ -= Math.cos(h) * d;
    gd.genY = y0 + dy * u + rise * Math.sin(Math.PI * 2 * crests * u);
    const w = rec.halfW + link.widthSwing * Math.sin(Math.PI * 2 * bends * u);
    pushNode(gd, balance, gd.genX, gd.genZ, gd.genY, w, rec.bankL, rec.bankR, k * d, gd.instHead);
  }
  gd.genHeading = h0 + turn;
  endInstance(gd, slot);
}

// Displacement of an arc turning from heading a to b at radius r, into gd.arcX/arcZ.
function arcStep(gd, a, b, r) {
  const way = b > a ? r : -r;
  gd.arcX += way * (Math.cos(a) - Math.cos(b));
  gd.arcZ += way * (Math.sin(a) - Math.sin(b));
}

// A prologue link led round a backdrop: it leaves on heading h1, comes back on h2 and ends exactly where
// the plain link would, so the scenes after it stay where they are. Both legs wind, and the middle of
// the link rides `lift` metres high: over the shoulders of the land with a view, not in a cutting.
function appendDetour(gd, balance, turn, dy, minLen, seed) {
  const link = balance.link, rec = balance.recipes[RC_LINK], way = balance.prologueDetour;
  const x0 = gd.genX, z0 = gd.genZ, y0 = gd.genY, h0 = gd.genHeading, h3 = h0 + turn;
  // lay the plain link to learn where it arrives, then take it back
  appendLink(gd, balance, turn, dy, minLen, seed);
  const x3 = gd.genX, z3 = gd.genZ;
  gd.instHead--;
  gd.nodeHead = gd.instNode0[gd.instHead & (balance.road.instCap - 1)] + 1;

  const h1 = way.headings[0] * DEG, h2 = way.headings[1] * DEG, r = way.radius;
  // the straights on h1 and h2 take up what the three arcs and the tail leave over
  gd.arcX = Math.sin(h3) * way.tail;
  gd.arcZ = -Math.cos(h3) * way.tail;
  arcStep(gd, h0, h1, r);
  arcStep(gd, h1, h2, r);
  arcStep(gd, h2, h3, r);
  const x = x3 - x0 - gd.arcX, z = z3 - z0 - gd.arcZ;
  const det = Math.sin(h2 - h1);
  const first = -(x * Math.cos(h2) + z * Math.sin(h2)) / det;
  const second = (x * Math.cos(h1) + z * Math.sin(h1)) / det;
  const bend0 = Math.abs(h1 - h0) * r, bend1 = Math.abs(h2 - h1) * r, bend2 = Math.abs(h3 - h2) * r;
  const at1 = bend0, at2 = at1 + first, at3 = at2 + bend1, at4 = at3 + second, at5 = at4 + bend2;
  const len = at5 + way.tail, n = Math.ceil(len / link.step), d = len / n;

  const slot = beginInstance(gd, balance, RC_LINK, 0, 1);
  gd.instDetour[slot] = 1;
  const bends = Math.round(len / link.bendWave), crests = Math.max(1, Math.round(len / link.crestWave));
  const lift = way.lift;
  const rise = Math.max(0, Math.min(
    Math.max(0, link.crestGrade - (Math.abs(dy) + Math.PI * lift) / len) * len / (Math.PI * 2 * crests),
    Math.min(y0, y0 + dy) - balance.road.yMin, balance.road.yMax - Math.max(y0, y0 + dy) - lift));
  let px = x0, pz = z0;
  for (let pass = 0; pass < 2; pass++) {
    // the first pass measures the end it would miss by, the second lays the nodes with that shared out
    const ex = pass === 0 ? 0 : x3 - px, ez = pass === 0 ? 0 : z3 - pz;
    px = x0; pz = z0;
    for (let k = 1; k <= n; k++) {
      const s = (k - 0.5) * d;
      const h = s < at1 ? h0 + (h1 - h0) * s / at1
        : s < at2 ? h1 + way.out * DEG * Math.sin(Math.PI * 2 * way.outWaves * (s - at1) / first)
          : s < at3 ? h1 + (h2 - h1) * (s - at2) / bend1
            : s < at4 ? h2 + way.swing * DEG * Math.sin(Math.PI * 2 * way.waves * (s - at3) / second)
              : s < at5 ? h2 + (h3 - h2) * (s - at4) / bend2 : h3;
      px += Math.sin(h) * d;
      pz -= Math.cos(h) * d;
      if (pass === 0) continue;
      const u = k / n, w = rec.halfW + link.widthSwing * Math.sin(Math.PI * 2 * bends * u);
      const ride = lift * Math.sin(Math.PI * u ** way.liftSkew) ** 2;
      gd.genY = y0 + dy * u + ride + rise * Math.sin(Math.PI * 2 * crests * u);
      pushNode(gd, balance, px + ex * u, pz + ez * u, gd.genY, w, rec.bankL, rec.bankR, k * d, gd.instHead);
    }
  }
  gd.genX = x3; gd.genZ = z3; gd.genHeading = h3;
  endInstance(gd, slot);
}

// Inserts a link road first when the next recipe cannot start where the road currently ends.
function appendLinkIfNeeded(gd, balance, rc) {
  const dy = balance.recipes[rc].road[0][2] + gd.nextYOff - gd.genY;
  let wanted, minLen = 0;
  if (gd.genPrologue < balance.prologue.length) {
    wanted = balance.prologueHeadingDeg[gd.genPrologue] * DEG + gd.rcHead0[rc];
    // the link is appended once; afterwards height and heading match and this is not reached again
    if (gd.instHead > 0 && gd.instRecipe[(gd.instHead - 1) & (balance.road.instCap - 1)] !== RC_LINK) {
      minLen = balance.prologueLinkMin[gd.genPrologue];
    }
  } else {
    wanted = gd.nextHeading;
  }
  const turn = wanted - gd.genHeading;
  if (Math.abs(dy) <= 0.3 && Math.abs(turn) <= 0.5 * DEG && minLen === 0) return false;
  // the prologue's links are the same in every world, like the rest of it
  const prologue = gd.genPrologue < balance.prologue.length;
  const seed = prologue ? hash3(balance.terrainSeed, gd.genPrologue, 5) : hash3(gd.seed, gd.genChoice, 5);
  if (minLen > 0 && gd.genPrologue === balance.prologueDetour.entry) appendDetour(gd, balance, turn, dy, minLen, seed);
  else appendLink(gd, balance, turn, dy, minLen, seed);
  return true;
}

// A link picked as scenery in its own right: a stretch of open moor.
function appendMoorLink(gd, balance) {
  const c = gd.genChoice, seed = gd.seed;
  const want = pullHeading(balance, gd.genX) + (rand3(seed, c, 6) - 0.5) * 40 * DEG;
  const turn = clamp(want - gd.genHeading, -35 * DEG, 35 * DEG);
  const dy = clamp(gd.genY + (rand3(seed, c, 7) - 0.5) * 16, balance.road.yMin, balance.road.yMax) - gd.genY;
  appendLink(gd, balance, turn, dy, 160 + 220 * rand3(seed, c, 8), hash3(seed, c, 5));
}

function pickMood(gd, balance, rc) {
  const list = balance.recipes[rc].procMoods;
  let total = 0;
  for (let k = 0; k < list.length; k++) total += list[k][1];
  let pick = rand3(gd.seed, gd.genChoice, 9) * total;
  for (let k = 0; k < list.length; k++) {
    pick -= list[k][1];
    if (pick < 0) return list[k][0];
  }
  return list[0][0];
}

function appendRecipe(gd, balance, rc) {
  const varied = gd.genPrologue < balance.prologue.length ? 0 : 1;
  const mirror = gd.nextMirror, sign = mirror ? -1 : 1;
  const ts = gd.nextTurnScale, ls = gd.nextLenScale, yOff = gd.nextYOff;
  const road = balance.recipes[rc].road, start = gd.rcStart[rc], limit = balance.road.maxHeadingDeg * DEG;
  if (varied) {
    gd.genHeading = clamp(gd.genHeading, entryLow(gd, balance, rc, ts, mirror), entryHigh(gd, balance, rc, ts, mirror));
  }
  const slot = beginInstance(gd, balance, rc, mirror, varied);
  if (varied) gd.instMood[slot] = pickMood(gd, balance, rc);
  gd.instY[slot] = yOff;
  // anchor frame placement (exact for unvaried recipes)
  const frame = gd.genHeading - gd.rcHead0[rc] * sign;
  gd.instHeading[slot] = frame;
  gd.instAnchorX[slot] = gd.genX - (Math.cos(frame) * road[0][0] + Math.sin(frame) * road[0][1]);
  gd.instAnchorZ[slot] = gd.genZ - (Math.sin(frame) * road[0][0] - Math.cos(frame) * road[0][1]);
  let h = gd.genHeading;
  for (let k = 1; k < road.length; k++) {
    h = clamp(h + gd.rcTurn[start + k] * sign * ts, -limit, limit);
    const d = gd.rcLen[start + k] * ls;
    gd.genX += Math.sin(h) * d;
    gd.genZ -= Math.cos(h) * d;
    gd.genY = road[k][2] + yOff;
    pushNode(gd, balance, gd.genX, gd.genZ, gd.genY, road[k][3], road[k][mirror ? 5 : 4], road[k][mirror ? 4 : 5],
      gd.rcLocal[start + k], gd.instHead);
  }
  gd.genHeading = h;
  endInstance(gd, slot);
}

// The road out of the last scene is the same in every world: it climbs away past the low end of that scene's
// far hills, so no later road can cut a valley through them.
function appendExit(gd, balance) {
  const exit = balance.prologueExit, turn = exit.headingDeg * DEG - gd.genHeading;
  appendLink(gd, balance, turn, exit.climb, exit.length, hash3(balance.terrainSeed, balance.prologue.length, 5));
  gd.genExit = 1;
  gd.genLast = RC_LINK;
}

// Appends exactly one instance (a recipe, or the link needed before it), then samples what it can.
export function appendNext(gd, balance) {
  if (gd.genPrologue === balance.prologue.length && gd.genExit === 0) {
    appendExit(gd, balance);
    resample(gd, balance);
    return;
  }
  if (gd.nextRecipe < 0) chooseNext(gd, balance);
  const rc = gd.nextRecipe;
  if (rc === RC_LINK) {
    appendMoorLink(gd, balance);
  } else if (appendLinkIfNeeded(gd, balance, rc)) {
    resample(gd, balance);
    return; // the chosen recipe follows on the next call
  } else {
    appendRecipe(gd, balance, rc);
    if (gd.genPrologue < balance.prologue.length) gd.genPrologue++;
  }
  gd.genLast = rc;
  gd.nextRecipe = -1;
  gd.genChoice++;
  resample(gd, balance);
}

// Road must be finished (sampled and furnished) up to local z = zAhead; the road runs towards -z.
export function ensureRoad(gd, balance, zAhead) {
  while (gd.finalZ > zAhead) appendNext(gd, balance);
}

function resample(gd, balance) {
  // segment n needs node n + 2 for its end tangent
  while (gd.rsNode + 2 < gd.nodeHead) {
    sampleSegment(gd, balance, gd.rsNode);
    gd.rsNode++;
    const mask = balance.road.instCap - 1;
    while (gd.finalInst < gd.instHead && gd.instNode1[gd.finalInst & mask] <= gd.rsNode) {
      finalizeInstance(gd, balance, gd.finalInst);
      gd.finalInst++;
    }
  }
}

// Node slope for y: harmonic mean of the neighbouring grades, so no overshoot.
function nodeSlope(a, b) {
  return a * b > 0 ? (2 * a * b) / (a + b) : 0;
}

// Centripetal Catmull-Rom from node n to n + 1, emitting a sample every 2 m of arc.
function sampleSegment(gd, balance, n) {
  const mask = balance.road.nodeCap - 1;
  const i1 = n & mask, i2 = (n + 1) & mask, i3 = (n + 2) & mask, i0 = (n - 1) & mask;
  const x1 = gd.nodeX[i1], z1 = gd.nodeZ[i1], x2 = gd.nodeX[i2], z2 = gd.nodeZ[i2];
  const x3 = gd.nodeX[i3], z3 = gd.nodeZ[i3];
  const x0 = n === 0 ? 2 * x1 - x2 : gd.nodeX[i0], z0 = n === 0 ? 2 * z1 - z2 : gd.nodeZ[i0];
  const l01 = Math.hypot(x1 - x0, z1 - z0), l12 = Math.hypot(x2 - x1, z2 - z1), l23 = Math.hypot(x3 - x2, z3 - z2);
  const t01 = Math.sqrt(l01), t12 = Math.sqrt(l12), t23 = Math.sqrt(l23);
  const m1x = x2 - x1 + t12 * ((x1 - x0) / t01 - (x2 - x0) / (t01 + t12));
  const m1z = z2 - z1 + t12 * ((z1 - z0) / t01 - (z2 - z0) / (t01 + t12));
  const m2x = x2 - x1 + t12 * ((x3 - x2) / t23 - (x3 - x1) / (t12 + t23));
  const m2z = z2 - z1 + t12 * ((z3 - z2) / t23 - (z3 - z1) / (t12 + t23));
  const ax = 2 * x1 - 2 * x2 + m1x + m2x, bx = -3 * x1 + 3 * x2 - 2 * m1x - m2x;
  const az = 2 * z1 - 2 * z2 + m1z + m2z, bz = -3 * z1 + 3 * z2 - 2 * m1z - m2z;

  const steps = Math.min(ARC_STEPS - 1, Math.max(8, Math.ceil(l12 / 0.5)));
  const arc = gd.arcTab;
  let px = x1, pz = z1;
  arc[0] = 0;
  for (let k = 1; k <= steps; k++) {
    const u = k / steps;
    const x = ((ax * u + bx) * u + m1x) * u + x1, z = ((az * u + bz) * u + m1z) * u + z1;
    arc[k] = arc[k - 1] + Math.hypot(x - px, z - pz);
    px = x; pz = z;
  }
  const len = arc[steps];
  gd.nodeS[i1] = gd.rsArc;
  gd.nodeS[i2] = gd.rsArc + len;

  const y1 = gd.nodeY[i1], y2 = gd.nodeY[i2], sec = (y2 - y1) / l12;
  const secBefore = n === 0 ? sec : (y1 - gd.nodeY[i0]) / l01, secAfter = (gd.nodeY[i3] - y2) / l23;
  const ya = nodeSlope(secBefore, sec) * len, yb = nodeSlope(sec, secAfter) * len;

  let k = 0;
  while (gd.trackHead * 2 < gd.rsArc + len) {
    const at = gd.trackHead * 2 - gd.rsArc;
    while (k < steps - 1 && arc[k + 1] < at) k++;
    const u = (k + (at - arc[k]) / (arc[k + 1] - arc[k])) / steps;
    const a = at / len, a2 = a * a, a3 = a2 * a;
    const id = gd.trackHead, cap = balance.road.cap, i = id & (cap - 1);
    if (id - gd.trackTail >= cap) { gd.trackTail = id - cap + 1; gd.overflow++; }
    gd.trackX[i] = ((ax * u + bx) * u + m1x) * u + x1;
    gd.trackZ[i] = ((az * u + bz) * u + m1z) * u + z1;
    gd.trackHeading[i] = Math.atan2((3 * ax * u + 2 * bx) * u + m1x, -((3 * az * u + 2 * bz) * u + m1z));
    gd.trackY[i] = (2 * a3 - 3 * a2 + 1) * y1 + (a3 - 2 * a2 + a) * ya + (-2 * a3 + 3 * a2) * y2 + (a3 - a2) * yb;
    gd.trackHalfW[i] = gd.nodeHalfW[i1] + (gd.nodeHalfW[i2] - gd.nodeHalfW[i1]) * a;
    gd.trackBankL[i] = gd.nodeBankL[i1] + (gd.nodeBankL[i2] - gd.nodeBankL[i1]) * a;
    gd.trackBankR[i] = gd.nodeBankR[i1] + (gd.nodeBankR[i2] - gd.nodeBankR[i1]) * a;
    const segStart = gd.nodeInst[i1] === gd.nodeInst[i2] ? gd.nodeLocal[i1] : 0;
    annotateSample(gd, balance, id, gd.nodeInst[i2], segStart + (gd.nodeLocal[i2] - segStart) * a);
    gd.trackHead++;
    smoothSamples(gd, balance, id);
  }
  gd.rsArc += len;
}

// Recipe-dependent attributes of a new sample: surface, bridge flag and open-road limits.
function annotateSample(gd, balance, id, inst, local) {
  const i = id & (balance.road.cap - 1);
  const slot = inst & (balance.road.instCap - 1);
  const rc = gd.instRecipe[slot], rec = balance.recipes[rc], mirror = gd.instMirror[slot];
  const rel = local - (rc === RC_LINK ? 0 : gd.rcAnchorS[rc]);
  gd.trackS[i] = id * 2;
  gd.trackRecipe[i] = rc;
  let flags = 0;
  for (let k = 0; k < rec.bridges.length; k++) {
    if (rel >= rec.bridges[k][0] && rel <= rec.bridges[k][1]) flags |= TRACK_BRIDGE;
  }
  gd.trackFlags[i] = flags;

  let key = 0;
  while (key + 1 < rec.keys.length && rel >= rec.keys[key + 1][0]) key++;
  const keyId = inst * MAX_KEYS + key;
  if (keyId !== gd.surfKey) {
    const k = rec.keys[key];
    const first = gd.surfKey < 0;
    for (let c = 0; c < 4; c++) gd.surfTo[c] = k[3 + c];
    gd.surfTo[4] = k[7];
    gd.surfTo[5] = rec.grass[mirror ? 1 : 0];
    gd.surfTo[6] = rec.grass[mirror ? 0 : 1];
    for (let c = 0; c < 7; c++) gd.surfFrom[c] = first ? gd.surfTo[c] : gd.surfCur[c];
    gd.surfKey = keyId;
    gd.surfS = id * 2;
  }
  const w = smoothstep(0, balance.road.surfBlend, id * 2 - gd.surfS);
  for (let c = 0; c < 7; c++) gd.surfCur[c] = gd.surfFrom[c] + (gd.surfTo[c] - gd.surfFrom[c]) * w;
  for (let c = 0; c < SURF_STRIDE; c++) gd.trackSurf[i * SURF_STRIDE + c] = gd.surfCur[c];
  gd.trackDry[i] = gd.surfCur[4];
  gd.trackGrassL[i] = gd.surfCur[5];
  gd.trackGrassR[i] = gd.surfCur[6];

  const open = gd.trackHalfW[i] + balance.walls.openLimit;
  gd.trackLimL[i] = open;
  gd.trackLimR[i] = open;
  for (let side = 0; side < 2; side++) {
    gd.wallSegStyle[i * 2 + side] = WALL_NONE;
    gd.wallSegLat[i * 2 + side] = 0;
    gd.wallSegH[i * 2 + side] = 0;
  }
}

// Pitch and curvature as central differences; the newest samples are refined as later ones arrive.
function smoothSamples(gd, balance, id) {
  const mask = balance.road.cap - 1, i = id & mask;
  if (id < 2) { gd.trackPitch[i] = 0; gd.trackCurv[i] = 0; return; }
  const prev = (id - 1) & mask, prev2 = (id - 2) & mask;
  gd.trackPitch[i] = Math.atan2(gd.trackY[i] - gd.trackY[prev], 2);
  gd.trackPitch[prev] = Math.atan2(gd.trackY[i] - gd.trackY[prev2], 4);
  gd.trackCurv[i] = gd.trackCurv[prev];
  if (id >= 6) {
    gd.trackCurv[(id - 3) & mask] = wrapAngle(gd.trackHeading[i] - gd.trackHeading[(id - 6) & mask]) / 12;
  }
}
