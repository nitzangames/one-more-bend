# Shot 3 (f0191-0278, 88 frames, 2.93 s): downhill to a stone bridge, lightning, climb-out left

Track data: `shot3_track.json`. Per frame: carBox, carYawDeg, horizonY, cam{x,y,z,yaw,pitch,roll}, carRear (world), brake, exhaustFlame, headlightPool, lightningBolt, flash, cloudGlow, duplicateOf. 12 landmarks with image pts and triangulated 3D.
Method: KLT + bundle adjustment (70 unique frames, 1061 tracks, 0.76 px median residual). Gravity from the zero-roll fit. Scale from the car (lamp spacing, height), agreeing with the road points; treat absolute metres as +-10%.

## 0. Cadence
24 fps content in a 30 fps file: **193,198,203,...,278 (f%5==3) are exact repeats** of the previous frame. Reproduce this for the film.

## 1. Camera
- Pinhole **f = 1108 px** at 1920x1080 (**hFOV 81.8, vFOV 52.0 deg**). Roll exactly 0. **No shake, no bumps** (rotation jitter 0.04 deg rms). No DOF, no lens flare or visible distortion.
- World frame (JSON): origin = camera at f191; x right, y up, z = horizontal forward of f191.

| f | cam x,y,z | yaw (-=left) | pitch (+=up) | horizonY | above road | behind car rear |
|---|---|---|---|---|---|---|
|191|0,0,0|0|-3.6|.435|1.8|8.1|
|199|-0.6,-1.0,5.9|0.2|-2.4|.458|1.5|8.6|
|206|-1.1,-2.0,12.3|0.1|-0.6|.489|1.4|8.9|
|216|-1.6,-3.4,21.2|-0.3|1.8|.532|1.4|8.7|
|229|-2.2,-4.6,32.3|-2.2|2.9|.552|1.25|7.9|
|241|-2.8,-4.8,42.8|-7.8|2.4|.543|1.23|6.8|
|253|-3.1,-4.7,51.4|-16.6|3.1|.556|1.5|6.2|
|262|-3.6,-5.0,59.0|-26.8|5.6|.600|1.7|5.6|
|272|-4.8,-5.3,66.1|-37.8|8.9|.660|1.85|5.3|
|278|-5.8,-5.4,69.5|-42.9|10.4|.688|1.9|5.2|

- A smooth spline chase: it descends 5 m with the road, tilts up 14 deg, yaws left 43 deg (mostly after f235, about 1.2 deg per content frame). Car sits 1.5-2.4 m right of the view axis, so right of centre in frame.
- Speed: camera 24 rising to 27 then 21 m/s; **car 26-27 m/s early, 20-22 late** (mean 23.7, about 85 km/h).
- Motion blur: camera motion only. Car is sharp; background beyond about 50 m is sharp. Strongest on the near left wall and verge (bottom-left) and left trees. Streaks about 50-80 px at f191, 80-120 px at f236-250. True flow there is 180-500 px per content frame, so short shutter (about 0.2 of a frame) or clamped blur (estimate).
- Car yaw relative to view ray (nose left = -): -18 (191), -15 (199), -11 (216), -14 (229), -16 (241), -17 (253), -29 (262), **-34 (266, drift peak)**, -23 (272), -12 (278). World heading goes about -6 to -40 deg.

## 2. Layout (metres, relative to car at f191)
Origin = road under the car centre at f191; X right, Z forward along the road there, h = height.
From JSON world: `X=cos4(x-1.4)+sin4(z-10); Z=-sin4(x-1.4)+cos4(z-10); h=y+3.1`.

**Road centreline (Z: X, h, width)**: -18: -0.5, +2.2, 4.8 | -10: -0.1, +1.3, 4.8 | 0: 0.3, 0, 4.6 | 10: 0, -1.6, 4.3 | 18: 0, -2.4, 4.5 | 25: 0.3, -2.8, 5.6 | 30: -0.5, -2.9, 5.2 | 35: -0.8, -2.9, 5.7 | 40: -1.0, -3.0, 5.5 | 47: -1.1, -3.4, 4.8 | 51: -1.8, -3.7, 4.8 | 58: -3.8, -4.2, 4.6 | 63: -6.0, -4.2, 4.6 | 72: -11.4, -3.4, 4.6 | 81: -15, -2.2, 4.5 | 90: -23, -0.4 (estimate) | 99: -35, +2 (estimate).
Shape: about 8 deg descent for Z 0-20, nearly level bridge (Z 24-41), slight further drop to a low point at Z 55-65, then a sweeping left (up to 45 deg) that climbs out.

**Walls (X,Z; height)**
- L1 dry-stone, left: (-4.8,-15) (-3.9,-2) (-4.0,6) (-3.6,16) (-2.9,23). h 1.25-1.45. Grass verge about 2 m wide between it and road.
- L bridge parapet: (-2.8,24) (-2.9,28) (-3.2,31) (-2.9,37) (-4.3,40, exit flare). h 1.05-1.2.
- R dry-stone behind a 2.5-3.5 m grass verge: (5.4,-2) (6.4,12) (6.6,21) (5.4,27), converging on the parapet. h about 1.1.
- R bridge parapet: (2.3,27) (2.2,29) (2.1,35) (2.4,40). h 1.1.
- R pale field wall after bridge (bright, f215-262): (3.4,47) (4.5,54) (4.4,58) (3.1,62) (1.1,68) (-3.4,70) (-7,75). h about 1.1.
- L low wall after bridge (outside of the bend): (-3.4,45) (-7,55) (-11,66) (-14.5,70) (-21,77) (-32,82), then over a crest. h 0.8-1.0, rounded cope.

**Props**
- Warning sign (loose chippings, red-border triangle about 0.9 m, grey post): X -4.5, Z 23, apex about 1.9 m above road; behind L1. Leaves frame left at f226.
- Marker post (white, red band, about 1.1 m): X -11, Z 80, right side of road.
- Antenna-like thin post at left wall far end; 2-3 tiny posts on the hill crest line.

**Vegetation**
- Left wood: dense dark conifer/yew-like and broadleaf, X -18..-35, Z 50-75, base h -4, **height 12-19 m**, bare trunks 0.4-0.8 m diameter visible under the canopy. It fills screen-left the whole shot.
- Shrubs/young conifers 2-4 m: behind L wall X -23, Z 65-80.
- Pink willowherb stems 1-1.3 m: X about -5.7, Z 8-20, behind L1 (whip past f206-214). Purple heather patch X -10, Z 9-20.
- Lone broadleaf on hill: top (36,118,h26), about 14 m tall, crown 10 m. Dark bush (15,117,h17), about 2 m. Small dark conifer (21,72,h4), 6-7 m (3D approximate).
- Right valley woodland: rounded broadleaf 8-15 m, X 25-100, Z 70-200, hazy.
- Far right ridge: spiky conifer block, left tip (77,403,h105).
- Skyline clump on near-hill crest: (-53,189,h45), about 10 m trees.

**Terrain / skyline** (azimuth from forward, elevation from camera)
- f191 left to right: -40: 6 deg; -35: 8; -29: 9.6; -22: 10.8; -19: 12 (left trees); -15..+5: flat 11.2-11.7 (far summit); +9: 14.3 (conifer block); +17: 11.7 (notch); +24: 12.5; +33: 13.5; +40: 14.4.
- f252 (cam near z 50): -58..-52: 23 (near tree); -39: 12; -28: 15; -16..+4: 15-16 (near hill crest); +15: 16.5; +23: 19 (tree).
- f277: -85..-80: 19-21 (tree); -72..-65: 5-8 (valley gap); -54: 9; -42: 14; -25: 20; -18..0: 19-20 (near hill).
- **Near hill**: foot at Z about 85-95 (just beyond the bend), rises at about 17 deg, rounded crest Z about 190, h +40-45, spanning X -120..+30. Its right flank falls to the valley, with a pale side track.
- **Far summit**: flat plateau Z about 470, h +95. Ruined Cornish-type **engine house** at X -84, Z 471: chimney top h +119, chimney about 22 m, roofless gabled block about 16x16 m with window holes, on the chimney's right. The near hill progressively hides it (gone by about f250).
- Thin pale field walls snake up and across the hill (one tip at (-47,112,h12)).
- Right of the bridge the ground is lower (h -5): flat meadow, with a grey-blue smooth patch at about (47,42), probably water (estimate; visible f191-200 at screen x 1800-1920, y 590-690).

## 3. Materials
- **Road, approach (Z<24)**: compacted brown dirt/gravel, longitudinal streak texture, darker rectangular patch at X -1.1..0.5, Z -4.3..-3 (f191-196), darker damp strip about 1.2 m along the right side. Lit #5f5342, shade #46403a.
- **Bridge deck**: dark wet tarmac/slab, sheen mirroring the sky (bright grey at grazing angle from the start side), 2-3 dark transverse joints at Z about 24, 32, 38. Red tail-lamp reflections (two vertical smears, strongest f229-232), orange flame reflection f240-244. Wet #43403b to #4c4945, dark #282527.
- **After bridge**: earth track, two wheel ruts with visible tread marks, grass tufts in the middle, gravel; pale in the headlight pool. Lit #9d957c, ruts #473d2d, dark foreground #1f1f1d. No deep puddles or splashes; wet patches only.
- **Grass**: verge = dense blades 0.3-0.5 m, lit #71753d, shade #344019, deep shade #292928. Hill = short tussocky grass with dry yellow tips and yellow flower specks, reddish-brown heather patches on the left flank; bright #af9f5e, lit #877940, shade #4e502d / #333424.
- **Near wall (L1)**: rounded irregular limestone, stones about 0.25-0.4 x 0.12-0.2 m, deep dark gaps, irregular upright cope stones. Lit #ac9a6b / #ab9868, gaps #544a30.
- **Bridge parapet**: castellated row of squared upright cope blocks (about 0.3 long x 0.3 tall x 0.4 deep, small gaps, heights varying) on mortared rubble, reddish-brown squared stones with pale mortar. Lit #796f4d / #5d503b, shade #333126.
- **Right walls**: same dry-stone in shadow #2b2a1f.
- Foliage: lit #494f28, shade #27271b; late near tree #373f25 with brighter yellow-green sun edges. No water ripple visible.

## 4. Light and colour
- **Sun** (estimate): from the right and a little behind the camera (azimuth about +110 deg), elevation 30-40 deg, warm. The left wall's road face is brightly lit; right wall, right verge and right strip of road are in shadow; car shadow falls 1.5-2 m to the left. Hill is patch-lit through cloud gaps: bright crest and upper-left face, shaded base and gully. Foreground darkens from f195 to f225 (frame mean luma 80 to 72).
- **Sky**: overcast storm, mottled blue-grey, darker clumps, slightly lighter toward the horizon. f191 top #535d67, mid #525e6c, horizon #585f68 (left #525c66, right #636b76). f253 top #626a79, mid #596068. f278 top #46505a, mid #505a64, horizon #595c61.
- **Haze**: warm olive mist over right valley/forest #534d33 (f216 #3f3828); far forest lit #454138, shade #4a4833; far conifers #4c4936 / #413d31; distant left ridge #37362c. Engine house #645b51.
- **Car**: white lit #bfb19e, side shade #605d4b, late #b9b2a2 / #bdaf92; bumper green #374831, spoiler #1b351f, stripe #bd6c57, plate #cfc1a7. Lamp glow #932c27. Flame core #f7d5a6, body #d99740. Sign red #621b22. Willowherb #6a364b.
- **Tone**: black p1 = 27 (15 by f278), white p99 = 151 (177 at end), mean luma 74, mean saturation 0.29. Warm land against cold sky.

## 5. Events (by frame)
- **Lightning bolt 227-250**. Single white channel (core 5-8 px, #c5d1e1, soft halo 20-30 px #7a8799), from top edge to behind the hill just right of the engine house; no branches; fixed in the world (slides right and up with the camera). At f229 px polyline: (842,0)(858,47)(841,62)(833,86)(839,119)(829,140)(834,164)(827,173)(830,188)(821,218)(827,242)(809,278)(797,329). Bolt x: 227 about 825, 234 about 860, 240 about 925 (y 80-200 only). Thins from 239, breaks into dashes 244, a few specks 245-250 (x about 990, y 20-240).
- **Flash envelope** (1 = peak): 227:1, 228:1, 229:.92, 230:.45, 231:.87, 232-233:.43, 234:.29, 235:.75, 236:.35, 237-238:.2, 239:.13, 240:.05. Three strikes (227, 231, 235). At peak (226 to 227): sky near bolt (87,97,112) to (135,147,170); far sky +12%; hill +10%; road turns bluish (+6 to +14 levels); car +25%; frame mean +16%. A pale vertical rain shaft lights up left of the bolt (screen x 640-780).
- **Second flash 251-260**: cloud-internal glow top-left (x 500-700, y 0-100) plus lit rain: 251:1, 252-253:.65, 254-256:.4, 257-258:.25, 259:.15, 260:.1. Local sky +40 levels, ground unaffected.
- **Rain** (streaks about 2 px wide, +10-30 levels, pale grey; angle + = down toward right):
  - 191-226: very sparse faint (2-4 per 1e5 px), length 15-30.
  - 227-238: dense (30-50 per 1e5 px upper left, 4-10 upper right), length median 25, up to 75; angle upper-left +13..+16, upper-right +50..+60, lower-left -9.
  - 239-250: nearly invisible.
  - 251-265: dense (17-35), length 20-35, up to 80; angle upper-left +1..+4, lower-left -12..-16, upper-right -9..+3. Fades 266-269; none noticeable 270-278.
- **Brake lights**: off 191-205 (tail lamps only: top red bright, middle amber dim, bottom dim red #861418); **on 206-278** (bottom segment saturated bright red with glow).
- **Exhaust flames** (left pipe under "ROWEK", about 16-20 px, 0.12 m, teardrop): 204-205, 212-214, 221-223, 240-248, 269-270, 272-276.
- **Headlights**: warm-white pool 3-8 m long on the road ahead of the car from 245 to 278; faint glow/mist by the pale wall from about 228.
- **Spray/dirt**: tan dust streak across the road behind the car 195-199; wheel spray band on the wet deck 227-231; mud and water flecks flung from rear wheels 251-278, dark specks building up on the white hatch.
- No birds, wiper motion, camera bumps or lens effects. Car rides about +-0.15 m over the bridge; at 227-228 the flash removes the contact shadow so it reads slightly airborne.
- Sign passes 215-226; engine house hidden about 250; bridge parapet fills lower-left 227-250 and clears the frame by about 252.

## 6. Car details visible
Lancia Delta Integrale-like hatch, white upper. Dark green lower bumper with white "ROWEK" (left) and "KOLEINA" (right); orange-red pinstripe above the green, continuing along the side with a second green/red flash on the C-pillar. Dark green roof spoiler with cream italic "GLINA". Plate "HL 017" in a recessed frame, small black handle below. Three-segment tail lamps (red / amber / red). Rear window with roll-cage X-brace and crew silhouettes; rear wiper parked diagonally. White cable/strap bundle at the rear-left roof corner; thin roof antenna. Left side (f259-272): number "17" on front door, large "GLINA" along lower door, small "KOLEINA" on rear quarter, round fuel cap, white mirror, black door handles, flared arches. "GLINA" mud flaps behind rear wheels. Exhaust tip left, red tow hook right.

## 7. Ten things that make this shot (ranked)
1. Dark blue-grey storm sky against a warm sunlit yellow-green hill.
2. The lightning strike at f227 beside the engine house, with triple flicker.
3. Dry-stone wall rushing past very close on the left, heavily motion-blurred.
4. Bridge with castellated parapets squeezing a dark wet deck.
5. Descent, bridge, climbing left bend: the camera tilts up and pans left until the hill fills the right.
6. Car: white/green livery, glowing brake lamps, red reflections, exhaust pops.
7. Engine house and chimney silhouette on a flat skyline.
8. Rain streaks that appear with each flash.
9. Dark tree mass on the left against a hazy, backlit wooded valley on the right.
10. Verge detail: long grass, pink willowherb, red triangle sign, then the headlight pool on the dirt.

## Confidence
Camera, horizon, road heights to Z 75, walls to Z 40 and hill landmarks: good (about +-10%). Road and walls beyond Z 75, water, sun angles, tree sizes, shutter: estimates. 3D for left_wall_far_end (occluding edge) and small_dark_conifer_tip is flagged low-confidence. Car boxes: 16 hand keyframes plus per-frame plate tracking (about +-8 px; clipped at the bottom f261-278).
