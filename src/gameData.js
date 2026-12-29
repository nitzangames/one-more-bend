// Every TypedArray the game will ever use, created once. No methods; logic/ is the only writer.
import { FEV_COUNT, MOOD_COUNT, MP_COUNT, QUALITY_AUTO, RC_COUNT, SURF_STRIDE } from './enums.js';

const NO_BLOCK = -2147483648;

export function allocateGameData(gd, balance) {
  const rc = balance.road.cap, t = balance.terrain, w = balance.walls, p = balance.props, f = balance.features;
  const nodes = balance.road.nodeCap, inst = balance.road.instCap;
  gd.seed = balance.defaultSeed;
  gd.originZ = 0; // absolute z = local z + originZ (changes only on rebase)
  gd.rebaseCount = 0; // renderer: shift remembered camera matrices when this changes
  gd.worldEpoch = 0;  // renderer: upload the world's meshes again when this changes (load, warp, rebase)
  gd.terrainEpoch = 0; // the window was emptied: the terrain textures go up again whole (not at a rebase)
  gd.time = 0;
  gd.overflow = 0; // counts ring capacity violations; stays 0 in a healthy run

  // noise tables
  gd.noisePerm = new Uint16Array(2048);
  gd.noiseGX = new Float64Array(1024);
  gd.noiseGZ = new Float64Array(1024);

  // recipes compiled to turtle lists (entry k of a recipe is its k-th road point)
  let points = 0;
  for (let i = 0; i < balance.recipes.length; i++) points += balance.recipes[i].road.length;
  gd.rcStart = new Int32Array(RC_COUNT);
  gd.rcCount = new Int32Array(RC_COUNT);
  gd.rcLen = new Float64Array(points);    // length of the segment ending at this point
  gd.rcTurn = new Float64Array(points);   // heading change before that segment, rad
  gd.rcLocal = new Float64Array(points);  // cumulative length from the first point
  gd.rcHead0 = new Float64Array(RC_COUNT); // heading of the first chord in the anchor frame
  gd.rcAnchorS = new Float64Array(RC_COUNT);
  gd.rcMinRel = new Float64Array(RC_COUNT);
  gd.rcMaxRel = new Float64Array(RC_COUNT);
  gd.rcNetTurn = new Float64Array(RC_COUNT);
  gd.rcMinY = new Float64Array(RC_COUNT);
  gd.rcMaxY = new Float64Array(RC_COUNT);
  gd.rcKappa = new Float64Array(RC_COUNT); // sharpest authored turn, rad/m
  gd.rcGrade = new Float64Array(RC_COUNT);    // steepest segment

  // generator
  gd.genX = 0; gd.genY = 0; gd.genZ = 0; gd.genHeading = 0;
  gd.genChoice = 0; gd.genPrologue = 0; gd.genExit = 0; gd.genLast = -1;
  gd.nextRecipe = -1; gd.nextMirror = 0; gd.nextTurnScale = 1; gd.nextLenScale = 1; gd.nextYOff = 0;
  gd.nextHeading = 0; gd.predReach = 0; // wanted entry heading; scratch of the route prediction
  gd.nodeHead = 0; gd.rsNode = 0; gd.rsArc = 0; gd.instHead = 0; gd.finalInst = 0;
  gd.finalZ = 0; gd.finalS = 0; // end of the road whose scenery is complete
  gd.roadPending = 0; gd.roadAt = 0; gd.roadTarget = 0; // a long virtual drive being made in steps (logic/stream.js)
  gd.nodeX = new Float64Array(nodes);
  gd.nodeZ = new Float64Array(nodes);
  gd.nodeY = new Float64Array(nodes);
  gd.nodeHalfW = new Float64Array(nodes);
  gd.nodeBankL = new Float64Array(nodes);
  gd.nodeBankR = new Float64Array(nodes);
  gd.nodeLocal = new Float64Array(nodes); // unscaled recipe-local s of this point
  gd.nodeInst = new Int32Array(nodes);    // instance of the segment ending here
  gd.nodeS = new Float64Array(nodes);     // world s, filled while resampling
  gd.arcTab = new Float64Array(256);      // arc length table of the segment being resampled
  gd.instRecipe = new Int32Array(inst);
  gd.instMirror = new Uint8Array(inst);
  gd.instVaried = new Uint8Array(inst);
  gd.instDetour = new Uint8Array(inst);
  gd.instNode0 = new Int32Array(inst);
  gd.instNode1 = new Int32Array(inst);
  gd.instSeed = new Uint32Array(inst);
  gd.instMood = new Int32Array(inst);
  gd.instAnchorX = new Float64Array(inst);
  gd.instAnchorZ = new Float64Array(inst);
  gd.instHeading = new Float64Array(inst); // world heading of the anchor frame's +z
  gd.instY = new Float64Array(inst);       // height offset of a varied copy
  // surface blend state: wet, puddle, dirt, dash, dry, grassL, grassR
  gd.surfFrom = new Float64Array(7);
  gd.surfTo = new Float64Array(7);
  gd.surfCur = new Float64Array(7);
  gd.surfKey = -1; gd.surfS = 0;

  // road samples every 2 m, id & (cap - 1)
  gd.trackHead = 0; gd.trackTail = 0;
  gd.trackX = new Float32Array(rc);
  gd.trackY = new Float32Array(rc);
  gd.trackZ = new Float32Array(rc);
  gd.trackHeading = new Float32Array(rc);
  gd.trackPitch = new Float32Array(rc);
  gd.trackHalfW = new Float32Array(rc);
  gd.trackCurv = new Float32Array(rc);
  gd.trackS = new Float64Array(rc);
  gd.trackRecipe = new Uint8Array(rc);
  gd.trackFlags = new Uint8Array(rc);
  gd.trackLimL = new Float32Array(rc); // drivable distance left of the centreline (positive)
  gd.trackLimR = new Float32Array(rc);
  gd.trackSurf = new Float32Array(rc * SURF_STRIDE);
  gd.trackBankL = new Float32Array(rc);
  gd.trackBankR = new Float32Array(rc);
  gd.trackDry = new Float32Array(rc);
  gd.trackGrassL = new Float32Array(rc);
  gd.trackGrassR = new Float32Array(rc);
  // query results (trackQuery, sampleAtS)
  gd.qIdx = 0; gd.qS = 0; gd.qLat = 0; gd.qHeading = 0; gd.qDist = 0;
  gd.qX = 0; gd.qY = 0; gd.qZ = 0; gd.qPitch = 0; gd.qHalfW = 0;

  // terrain windows
  gd.heightNear = new Float32Array(t.nearSize * t.nearSize);
  gd.maskNear = new Uint8Array(t.nearSize * t.nearSize * 4);
  gd.heightFar = new Float32Array(t.farSize * t.farSize);
  gd.blockX = new Int32Array(1024).fill(NO_BLOCK);
  gd.blockZ = new Int32Array(1024).fill(NO_BLOCK);
  gd.blockDirty = new Uint8Array(1024);
  gd.blockStale = new Uint8Array(1024);
  // a slot that holds no heights because no camera of the film can see it (logic/filmCache.js)
  gd.blockHollow = new Uint8Array(1024);
  gd.slotEntry = new Int32Array(1024).fill(-1); // the cache entry whose heights and mask the slot holds
  gd.pickSlot = 0; gd.pickX = 0; gd.pickZ = 0; // the block streaming wants next
  gd.keyA = 0; gd.keyB = 0; // fingerprint of a block (logic/terrain.js blockKey)
  gd.blockMinY = new Float32Array(1024);
  gd.blockMaxY = new Float32Array(1024);
  gd.farBlockX = new Int32Array(256).fill(NO_BLOCK);
  gd.farBlockZ = new Int32Array(256).fill(NO_BLOCK);
  gd.farBlockDirty = new Uint8Array(256);
  gd.farBlockStale = new Uint8Array(256);
  gd.farBlockMinY = new Float32Array(256);
  gd.farBlockMaxY = new Float32Array(256);

  // scratch for terrain evaluation: one block plus a 1-texel apron
  const e = (t.blockTexels + 2) * (t.blockTexels + 2);
  gd.eH = new Float64Array(e);
  gd.eW = new Float64Array(e);
  gd.eWY = new Float64Array(e);
  gd.eWSlope = new Float64Array(e);
  gd.eWHW = new Float64Array(e);
  gd.eWDry = new Float64Array(e);
  gd.eWGrass = new Float64Array(e);
  gd.eD2 = new Float64Array(e);
  gd.eNearY = new Float64Array(e);
  gd.eNearHW = new Float64Array(e);
  gd.eBridgeD2 = new Float64Array(e);
  gd.eBridgeY = new Float64Array(e);
  gd.eDist = new Float64Array(e);   // result: distance to the road centreline (capped)
  gd.eHW = new Float64Array(e);     // result: half width of that road
  gd.eKeep = new Float64Array(e);    // how much water may carve here (0 next to the road)
  gd.eLift = new Float64Array(e);    // height added by ridge lines
  // road chords near the grid being baked, for the valley the road cuts through ridge lines
  gd.cutAX = new Float64Array(512);
  gd.cutAZ = new Float64Array(512);
  gd.cutDX = new Float64Array(512);
  gd.cutDZ = new Float64Array(512);
  gd.cutN = 0;
  // noise fields of the grid being evaluated
  gd.nA = new Float64Array(e);
  gd.nBump = new Float64Array(e);
  gd.nShore = new Float64Array(e);
  gd.nRipple = new Float64Array(e);
  gd.nBroad = new Float64Array(e);
  gd.nFine = new Float64Array(e);
  gd.nGrass = new Float64Array(e);
  gd.nBlob = new Float64Array(e);
  gd.nOne = new Float64Array(1);
  gd.eWood = new Float64Array(17 * 17);    // woodland density on a 6 m lattice over the block
  gd.eConifer = new Float64Array(17 * 17);
  gd.ovFeat = new Int32Array(f.cap);
  gd.ovPad = new Int32Array(p.padCap);
  gd.ovVeg = new Int32Array(f.vegCap);
  gd.ovFeatN = 0; gd.ovPadN = 0; gd.ovVegN = 0;

  // trees per block slot
  const trees = 1024 * balance.trees.perBlock;
  gd.treeX = new Float32Array(trees);
  gd.treeY = new Float32Array(trees);
  gd.treeZ = new Float32Array(trees);
  gd.treeScale = new Float32Array(trees);
  gd.treeRot = new Float32Array(trees);
  gd.treeTint = new Float32Array(trees);
  gd.treeType = new Uint8Array(trees);
  gd.treeBlockCount = new Uint8Array(1024);

  // walls: the ring of road chunks, then a ring of pieces of field wall away from the road
  const slots = w.chunks + w.lineSlots;
  gd.stoneData = new Float32Array(slots * w.maxStones * 8);
  gd.stoneCount = new Int32Array(slots);
  gd.chunkId = new Int32Array(slots).fill(-1);
  gd.chunkDirty = new Uint8Array(slots);
  gd.lineHead = 0;
  gd.wallSegLat = new Float32Array(rc * 2);  // per sample and side (0 left, 1 right)
  gd.wallSegH = new Float32Array(rc * 2);
  gd.wallSegStyle = new Uint8Array(rc * 2);
  gd.wallGround = new Float64Array(w.chunkLen + 1);
  // per slot, side and metre: x, ground y, z, height, style (the far ribbon and the shade inside)
  gd.wallLine = new Float32Array(slots * 2 * (w.chunkLen + 1) * 5);
  gd.wallX = 0; gd.wallZ = 0; gd.wallHeading = 0;

  // props: a pending queue (filled when a recipe is finished) feeds the visible ring near the car
  gd.propHead = 0; gd.propTail = 0;
  gd.propX = new Float32Array(p.cap);
  gd.propY = new Float32Array(p.cap);
  gd.propZ = new Float32Array(p.cap);
  gd.propYaw = new Float32Array(p.cap);
  gd.propScale = new Float32Array(p.cap);
  gd.propHScale = new Float32Array(p.cap);
  gd.propType = new Uint8Array(p.cap);
  gd.propS = new Float64Array(p.cap);
  gd.pendHead = 0; gd.pendTail = 0;
  gd.pendX = new Float64Array(p.pendingCap);
  gd.pendY = new Float64Array(p.pendingCap);
  gd.pendZ = new Float64Array(p.pendingCap);
  gd.pendYaw = new Float64Array(p.pendingCap);
  gd.pendScale = new Float64Array(p.pendingCap);
  gd.pendHScale = new Float32Array(p.pendingCap);
  gd.pendType = new Uint8Array(p.pendingCap);
  gd.pendS = new Float64Array(p.pendingCap);
  gd.pendLift = new Float32Array(p.pendingCap);
  gd.pendKey = new Int16Array(p.pendingCap); // index into the recipe's props, -1 for anything else
  gd.wireHead = 0; gd.wireTail = 0;
  gd.wireData = new Float32Array(p.wireCap * 6);
  gd.wireS = new Float64Array(p.wireCap);
  gd.pwireHead = 0; gd.pwireTail = 0;
  gd.pwireData = new Float64Array(p.wireCap * 6);
  gd.pwireS = new Float64Array(p.wireCap);
  gd.pwireEnd = new Int32Array(p.wireCap * 2); // pending slots of the two props each wire hangs on
  gd.arcX = 0; gd.arcZ = 0; // scratch of the road generator
  gd.padHead = 0;
  gd.padX = new Float64Array(p.padCap);
  gd.padZ = new Float64Array(p.padCap);
  gd.padY = new Float64Array(p.padCap);
  gd.padR = new Float64Array(p.padCap);

  // terrain features and vegetation patches (world space)
  gd.featHead = 0;
  gd.featType = new Uint8Array(f.cap);
  gd.featX = new Float64Array(f.cap);
  gd.featZ = new Float64Array(f.cap);
  gd.featH = new Float64Array(f.cap);
  gd.featH2 = new Float64Array(f.cap); // ridge: half the rise along it; basin: strength
  gd.featSX = new Float64Array(f.cap);
  gd.featSZ = new Float64Array(f.cap);
  gd.featRot = new Float64Array(f.cap);
  gd.vegHead = 0;
  gd.vegKind = new Uint8Array(f.vegCap);
  gd.vegX = new Float64Array(f.vegCap);
  gd.vegZ = new Float64Array(f.vegCap);
  gd.vegR = new Float64Array(f.vegCap);
  gd.vegDensity = new Float64Array(f.vegCap); // blob density, or scale of a single tree
  gd.vegScale = new Float64Array(f.vegCap);   // tree size within a blob
  gd.vegType = new Uint8Array(f.vegCap);      // mix for blobs, species for single trees
  gd.vegKey = new Uint32Array(f.vegCap);      // stable hash seed
  gd.ptX = 0; gd.ptZ = 0; gd.ptRot = 0; gd.ptS = 0; // placement scratch

  // painted light and bare earth: ellipses in the world (logic/place.js), drawn into paintMap round
  // the car (logic/paint.js). paintRev moves when the map changed.
  gd.paintHead = 0;
  gd.paintX = new Float64Array(f.paintCap);
  gd.paintZ = new Float64Array(f.paintCap);
  gd.paintRX = new Float32Array(f.paintCap);
  gd.paintRZ = new Float32Array(f.paintCap);
  gd.paintRot = new Float32Array(f.paintCap); // world heading of the rz axis
  gd.paintKind = new Uint8Array(f.paintCap);
  gd.paintK = new Float32Array(f.paintCap);
  gd.paintMap = new Uint8Array(f.paintSize * f.paintSize * 4);
  gd.paintMapX = 0; gd.paintMapZ = 0; gd.paintMapHead = -1; gd.paintRev = 0;

  gd.moodKeyHead = 0;
  gd.moodKeyS = new Float64Array(f.moodCap);
  gd.moodKeyId = new Uint8Array(f.moodCap);
  gd.moodKeySunAz = new Float32Array(f.moodCap);

  // car (logic/car.js). carSpeed is along the nose (negative in reverse), carLatV to the right.
  gd.carX = 0; gd.carY = 0; gd.carZ = 0; gd.carHeading = 0; gd.carPitch = 0; gd.carRoll = 0;
  gd.carSpeed = 0; gd.carLatV = 0; gd.carYawRate = 0; gd.carSteer = 0; gd.carThrottle = 0; gd.carBrake = 0;
  gd.carRpm = 0; gd.carGear = 1; gd.carS = 0; gd.carLat = 0; gd.carTrackIdx = 0; gd.carSlip = 0;
  gd.carShift = 0; gd.carScrape = 0; gd.carOdo = 0; gd.carHandbrake = 0;
  gd.carAccLong = 0; gd.carAccLat = 0; gd.carOffroad = 0; gd.carWet = 0; gd.carDirt = 0;
  // walls: the side of the car one is touching (-1 left, 1 right), and the swing after a hit
  gd.carContact = 0; gd.carHit = 0; gd.carHitH = 0; gd.carHitDir = 0;
  gd.carEnd = 0; gd.endNoted = 0; // held at an open end of the road: -1 the near one, 1 the far one
  gd.susHeave = 0; gd.susHeaveV = 0; gd.susPitch = 0; gd.susPitchV = 0; gd.susRoll = 0; gd.susRollV = 0;
  gd.groundPitch = 0; gd.groundRoll = 0;
  gd.wheelSpin = new Float32Array(balance.car.wheels);
  gd.wheelSteer = new Float32Array(balance.car.wheels);
  gd.wheelY = new Float32Array(balance.car.wheels);
  gd.wheelSlip = new Float32Array(balance.car.wheels);
  gd.wheelWater = new Float32Array(balance.car.wheels);
  gd.wheelGround = new Float64Array(balance.car.wheels);

  // input: held controls and counted key presses are staged by the board, the rest belongs to logic
  gd.inThrottle = 0; gd.inBrake = 0; gd.inSteer = 0; gd.inHandbrake = 0;
  gd.inCamera = 0; gd.inAutopilot = 0; gd.inReset = 0; gd.inFilm = 0;
  gd.inHide = 0; gd.inMute = 0; gd.inRecord = 0; gd.inPause = 0;
  gd.ctlThrottle = 0; gd.ctlBrake = 0; gd.ctlSteer = 0; gd.ctlHandbrake = 0; // what drives the car
  gd.autopilot = 0; gd.cruise = 0; gd.stuckT = 0; // cruise > 0 overrides the mood's speed
  gd.showHud = 0; gd.showFps = 0; gd.muted = 0; gd.recording = 0; gd.paused = 0;
  gd.hold = 0;       // something outside lies over the game (a site's overlay): the world stands still
  gd.menuHidden = 0; // bit per menu row this device or site cannot offer
  // pause menu and title: staged by the board (moves, clicks, a typed world number), used by logic
  gd.inStart = 0; gd.inMenuMove = 0; gd.inMenuAdjust = 0; gd.inMenuActivate = 0;
  gd.inMenuPick = -1; gd.inMenuValue = 0; gd.inSeed = -1; gd.inRecordFail = 0; gd.inRecordEnd = 0;
  gd.titleOn = 0; gd.menuFocus = 0; gd.seedDraft = balance.defaultSeed;
  gd.note = 0; gd.noteSeq = 0; gd.stuckHint = 0;
  // settings (kept between visits by logic/metaData.js)
  gd.quality = QUALITY_AUTO; gd.volume = 0.8;
  // adaptive quality (logic/quality.js): the render scale in use and the controller's sums
  gd.renderScale = balance.quality.steps[balance.quality.steps.length - 1]; gd.qStep = balance.quality.steps.length - 1; gd.qSum = 0; gd.qCount = 0;
  gd.qGood = 0; gd.qHold = 0; gd.qTried = 0; gd.qFrom = 0; gd.qCapped = 0; gd.qBackoff = 0; gd.qSettle = balance.quality.settle;
  // distances driven by the player, m
  gd.bestM = 0; gd.totalM = 0;
  // world rebuilds (new world number, back from the film, continuing a saved drive)
  gd.resumeS = balance.startS; gd.gameS = balance.startS; gd.gameAutopilot = 1; gd.bakeProgress = 1;
  gd.filmOnce = 0;
  // one-off sounds and flames (logic/exhaust.js, logic/film.js): the audio fires when a count moves
  gd.popT = 0; gd.popGap = 0; gd.popCount = 0; gd.splashCount = 0;
  gd.lastThrottle = 0; gd.lastGear = 1; gd.lastDeep = 0;

  gd.mood = new Float32Array(MOOD_COUNT);
  gd.env = new Float32Array(MP_COUNT); // mood parameters blended at the car (logic/mood.js)
  gd.sunAz = 0; gd.sunDim = 1; gd.envRefY = 0; gd.wetness = 0;
  // extra pool of sunlight through the clouds, for scenes that light one particular hill
  gd.sunPatchX = 0; gd.sunPatchZ = 0; gd.sunPatchR = 1; gd.sunPatchK = 0;

  // lightning. boltPts is a list of segments: points 2i and 2i+1; boltW is each point's width 0..1
  gd.boltPts = new Float32Array(balance.boltPoints * 3);
  gd.boltW = new Float32Array(balance.boltPoints);
  gd.boltCount = 0; gd.boltAlpha = 0; gd.boltAge = 1e9; gd.boltSlot = -1;
  gd.flash = 0; gd.thunderT = 0; gd.strikeCount = 0; // audio: a new strike when strikeCount moves
  // how thick the rain falls, and how far the wind has carried everything it moves. Accumulated per
  // tick: time times the mood's speed would race while two moods blend
  gd.rainFall = 0;
  gd.driftCloud = 0; gd.driftMist = 0; gd.driftWind = 0; gd.driftGust = 0; gd.phaseSway = 0; gd.phaseLeaf = 0;

  // camera (logic/camera.js)
  gd.camX = 0; gd.camY = 0; gd.camZ = 0; gd.camYaw = 0; gd.camPitch = 0; gd.camRoll = 0; gd.camFov = 1; gd.camMode = 0;
  gd.cutCount = 0; // renderer: drop the temporal history when this changes
  gd.camSnap = 1; gd.camFrame = 0; gd.camFrameV = 0; gd.camSlope = 0; gd.camPlain = 0; gd.camFloor = 0;
  gd.camOff = new Float64Array(6);  // behind, up, lateral, yaw, pitch, vfov after smoothing
  gd.camOffV = new Float64Array(6);
  gd.camGoal = new Float64Array(6);
  gd.camKeyHead = 0;
  gd.camKeyS = new Float64Array(balance.camera.keyCap);
  gd.camKey = new Float32Array(balance.camera.keyCap * 6);

  // film (logic/film.js)
  gd.filmActive = 0; gd.filmState = 0; gd.filmFrame = 1; gd.filmShot = 0; gd.filmTime = 0;
  gd.filmExact = 0; // 1 = hold the video's repeated frames instead of moving smoothly
  gd.filmLoops = 0; gd.gameSeed = balance.defaultSeed;
  gd.filmAnchorX = 0; gd.filmAnchorY = 0; gd.filmAnchorZ = 0; gd.filmAnchorH = 0;
  gd.filmPose = new Float64Array(13);
  gd.filmCache = null; // made when the film is first played: allocateFilmCache
  gd.filmPrep = -1; gd.filmPrepAt = -1; // the shot being prepared and how far through it
  gd.filmCached = -1; // the shot whose cached blocks streaming takes, -1 none
  gd.filmRestore = 0; // 1 = on the way back: take the drive's blocks from the cache
  gd.filmNext = 0;    // the shot to show once prepared
  gd.terrainCut = -1; // gd.terrainEpoch of a cut filled from the cache: only changed blocks go up
  gd.viewAspect = 16 / 9; // input: width over height of the picture (main.js)
  gd.filmCh = new Float32Array(FEV_COUNT);
  gd.flame = 0; // exhaust flame 0..1

  const n = balance.particles;
  gd.partCount = 0; gd.partSpawn = 0;
  gd.partAccum = new Float64Array(22); // one carry-over per emitter
  gd.partX = new Float32Array(n);
  gd.partY = new Float32Array(n);
  gd.partZ = new Float32Array(n);
  gd.partVX = new Float32Array(n);
  gd.partVY = new Float32Array(n);
  gd.partVZ = new Float32Array(n);
  gd.partLife = new Float32Array(n);
  gd.partMaxLife = new Float32Array(n);
  gd.partSize = new Float32Array(n);
  gd.partKind = new Uint8Array(n);
  gd.partSeed = new Float32Array(n);
  gd.birdCount = 0;
  gd.birdX = new Float32Array(balance.birds);
  gd.birdY = new Float32Array(balance.birds);
  gd.birdZ = new Float32Array(balance.birds);
  gd.birdPhase = new Float32Array(balance.birds);
  gd.flockSlot = -1; gd.flockX = 0; gd.flockY = 0; gd.flockZ = 0; gd.flockH = 0;
}

// The film's cache (logic/filmCache.js): packed blocks in pages of words, and for each shot what to copy
// where at its cut. The one allocation made after the start: only a player who plays the film needs it,
// and it is dropped if the graphics are lost.
function filmStore(mb, entries) {
  return {
    pages: [], floats: [], used: 0,        // words handed out
    cap: Math.floor((mb * 1e6) / 4),
    entryN: 0,
    at: new Int32Array(entries), words: new Int32Array(entries), kind: new Uint8Array(entries),
    keyA: new Int32Array(entries), keyB: new Int32Array(entries), trees: new Uint8Array(entries),
    minY: new Float32Array(entries), maxY: new Float32Array(entries),
    table: new Int32Array(entries * 2),    // open addressing on keyA: entry + 1
  };
}

export function allocateFilmCache(balance) {
  const m = balance.filmMode, shots = balance.film.shots.length;
  const near = m.cacheSide * m.cacheSide, far = 256, chunks = balance.walls.chunks;
  return {
    ...filmStore(m.cacheMB, 8192),         // what the shots share
    drive: filmStore(m.driveMB, 1100),     // the world the player left, to come back to
    lo: 0, hi: 0,                          // the screen shapes covered
    aspects: new Float64Array(4), aspectN: 0,
    ready: new Uint8Array(shots),
    nearN: new Int32Array(shots), nearX: new Int32Array(shots * near), nearZ: new Int32Array(shots * near),
    see: new Uint8Array(shots * near), nearEntry: new Int32Array(shots * near),
    farX: new Int32Array(shots * far), farZ: new Int32Array(shots * far), farEntry: new Int32Array(shots * far),
    chunkN: new Int32Array(shots), chunkId: new Int32Array(shots * chunks), chunkStones: new Int32Array(shots * chunks),
    chunkEntry: new Int32Array(shots * chunks),
    seen: new Uint8Array(near),            // scratch: what the camera can see (logic/filmView.js)
    pose: new Float64Array(13),
  };
}
