# Shot 2: frames 0104-0190 (87 frames, 2.9 s at 30 fps). Crane-down reveal of valley, lake, bridge

## 0. How these numbers were obtained (read first)
- **Camera solved from the footage** (bundle adjustment, 4646 static tracks, median reprojection 0.5 px). Camera poses, focal length, horizon, static geometry: accurate. **Metric scale** comes from fitting car wheel/lamp points to a 3.9 x 1.7 x 1.38 m model: treat all metres as +/-10%.
- **World frame W** (metres): origin = car ground point at frame 104; +z = road tangent there; +x = right; +y = up. Yaw/heading in degrees from +z toward +x. Pitch negative = down.
- `shot2_track.json` has, per frame: `carBox, carYawDeg, horizonY` plus `camPosM, camYawDeg, camPitchDeg, camRollDeg(=0), carPosM, carHeadingDeg, brake, flame, flamePt, duplicateOfPrev`. 12 landmarks with `worldM` and per-frame `pts` (0..1). Landmark pts are reprojections of the solved 3D point (checked on crops; poplar and hill tree +/-6 px, road sign +/-4 px and faint before f140, far peak +/-4 px).
- To match the film, **drive the camera directly from the per-frame JSON**.
- **24 fps content in a 30 fps file**: frames 108,113,118,123,128,133,138,143,148,153,158,163,168,173,178,183,188 repeat the previous frame exactly.

## 1. Camera
- Pinhole, **f = 1160 px @1920** (hFOV 79.2 deg, vFOV 49.9 deg, ~22 mm full-frame equivalent). No distortion, **no roll, no shake, no bumps**; very smooth ease.
- Motion: starts 14 m left of the car, level with it, 12.2 m above road, looking down 29 deg and 46 deg to the right. It swoops down and in along an arc, swinging behind the car, yaw 46 -> 8.6 deg (settled from ~f170), pitch -29 -> -12.5 deg (settled ~f180). Ends ~2.6-3 m above the road surface, 4 m left of the car and 14 m behind. Height drops almost linearly (about -0.17 m per frame until f170, then -0.12).
- Camera speed 7 m/s (f104-135) rising to 19 m/s (f175-190). Camera-to-car distance 18.6 -> 16.0 -> 17.1 -> 15.7 m. Car width on screen 0.18 -> 0.10 of frame.
- horizonY = (540 - 1160*tan(-pitch))/1080: -0.10 (f104) -> 0.00 (f122) -> 0.10 (f140) -> 0.21 (f160) -> 0.26 (f190).

| f | cam x,y,z | camYaw | pitch | car x,y,z | heading | carYaw | cam-car m | car m/s | horizonY | cam m/s |
|---|---|---|---|---|---|---|---|---|---|---|
|104|-13.9, 12.2, -1.5|45.7|-29.2|0.0, 0.0, 0.0|26|-58|18.6|8.2|-0.10|7|
|116|-11.6, 10.5, -2.0|36.0|-26.4|0.9, -0.5, 3.2|15|-52|17.4|8.6|-0.03|7|
|129|-9.2, 8.5, -1.7|27.4|-23.3|1.0, -1.1, 6.8|4|-46|16.4|9.7|0.04|8|
|140|-7.1, 6.7, -0.5|20.4|-20.3|0.9, -1.7, 10.4|-2|-38|16.0|11.3|0.10|9|
|152|-5.1, 4.7, 1.9|13.8|-17.1|0.4, -2.5, 15.4|-4|-27|16.3|12.7|0.17|9|
|166|-4.3, 2.5, 6.6|9.4|-14.2|-0.2, -3.7, 22.0|-6|-20|17.1|15.6|0.23|15|
|179|-5.0, 0.7, 13.2|8.6|-12.9|-1.1, -4.8, 28.3|-6|-20|16.6|16.6|0.25|19|
|190|-6.1, -0.7, 19.8|8.6|-12.5|-2.0, -5.8, 34.1|-8|-23|15.7|16.2|0.26|19|

- **Motion blur** (shutter ~0.5 of a 24 fps frame, estimate). Image motion per content frame (px), f105 / f129 / f151 / f174 / f189: bottom-right road 10/22/35/101/120; bottom-left grass 7/13/17/44/48; right wall 21/22/31/75/82; far hills 23/17/14/2/1; car ~0 (sharp throughout). So: early = pan blur across the far field; late = strong radial streaks (30-60 px) on near road, verge, right wall and left bank, far field crisp.
- No depth of field. Softness in the distance is haze only.

## 2. Layout (metres, frame W)
Car speed: ~8 m/s at f104 accelerating to ~16.5 m/s at f176 (slight lift after braking at f181). It drifts from road centre to ~1 m right of centre early, then follows the centre line.

### Road
Single-lane, **width 5-5.6 m** (about 7.5 m at the bend under the start, z 0-10), rough edges, no markings, flat cross-section. Descends at a steady **~17%** to the bridge, then climbs.
Centreline (x, y, z):
(0.5,0,0) (0.6,-0.5,5) (0.5,-1.5,10) (-1.0,-3.4,20) (-2.0,-4.8,28) (-3.3,-6.2,36) (-5.2,-8,45) (-6.5,-9,52) (-7.8,-11,62) (-8.9,-13.5,73) (-9.5,-15.5,83) (-9.2,-16.8,92) (-5.5,-18,99) (0.4,-20,110) (6.5,-22.5,124) (11,-23,132) (17,-23.5,137) (22,-24,149) (29,-25,165) (31.5,-23.7,171) (31.5,-22.7,185) (28,-21,193) (23,-18.5,191) | hidden behind trees | (4,-13.6,220) (-1,-12.7,248) (-6.5,-10,266) (-7,-7.4,280) (-3,-5.8,293) (9,-4.2,291) | hidden | (25,16,386) (20,21,434) (12,25,460, over the ridge).
Behind the start (z<0) it curves so the incoming heading is about +25 deg (car arrives turning left).

### Right side: wall, field, lake
- **Right wall** (road side face, x,z): (5.6,0) (5.4,7) (5.1,11) (4.3,14) (3.2,20) (2.1,26) (0.1,37) (-1.5,46) (-2.6,54) (-4.3,66) (-4.4,76), then to the bend near (-3,90). Continuous, **~1.0-1.1 m high, ~0.5 m thick**; narrow grass verge (1-1.5 m) with weeds/brambles up to 0.6 m at its foot.
- **Field** beyond: falls from road level to the lake, concave; ground just behind the wall is hidden (assume ~22 deg slope for 30-40 m, then gentle to the shore; estimate). Bright meadow with seed heads, scattered bushes.
- Lower broken wall/fence line in field (x,y,z): (15,-20,77) (31,-24.6,77) (38,-23.6,61) (47,-24.6,54) (53,-24,42) (58,-23,16). A short wire-and-post fence near (12,-2,8).
- **Lake**: level **y = -25.5**. Near shore (x,z): (75,0) (71,8) (67,16) (64,25) (61,36) (56,46) (52,58) (47,71) (43,82) (44,96) (40,108) (34,119) (25,128). Far shore: (25,130) (37,120) (48,115) (58,118) (74,129) (98,130) (124,124) (145,109) (155,93) (163,78) (186,45). Continues right and behind off-frame. Thin pale/dark shore rim ~1 m. At the west end a narrow inlet passes under the bridge and continues left as a stream with pale stones (around x -30, z 150; estimate).
- **Jetty**: plank deck ~3 x 6 m with a dark end post at (69.8,-25.1,37.8).
- **Lake poplar** (single, narrow): base (42.5,-26,84), height 13 m, crown 4-5 m wide, on the shore bulge.

### Left side: verge, wall, bank
- **Left near wall**: x about -4.8, from behind the camera (z<0) to a **square end pillar** at (-5.0,10.8), pillar 0.6 x 0.6 m, ~1.2 m, pale flat pyramidal cap (cap top y -1.2). Wall ~0.9 m high. A dark drainage groove runs between road edge and wall.
- **Rock** ~1.0 x 0.7 x 0.5 m at (-9.8,-2.4,13.3).
- **Verge**: grass strip 5-7 m wide from road edge to bank toe, shallow ditch, fern/bracken clumps.
- **Bank**: toe ~5-7 m left of road edge, slope **35-40 deg**, grey rock slabs and reddish soil patches. Crest (x,y,z): (-28,2,52) (-26,0.5,50) (-25,-1,53) (-23,-4,59) (-20,-7,63) (-16.5,-11,70), dying into the valley floor at z 80-90. It is 9-12 m above the road. At z 10-20 the face reaches at least y 0 at x -13.
- On the crest: row of young pines/bushes 2-4 m. Diagonal dry-stone wall down the face (-26,0,52) -> (-19,-10,65).
- **Power pole** (timber, crossarm, 3-4 wires) top at (-60,6,108), height ~8 m (estimate).
- **White marker post** 1 m at (-13.9,-14,81). **Far left-wall end** (start of the walls around the bend): top (-12.9,-14.9,88).

### Valley and far field
- **Walls on both sides** of the road from z~88 through the bridge to z~195: ~1 m, pale (sunlit), sawtooth cope.
- **Bridge**: centre ~(19,-23,139), ~25 m long, 5 m wide, stone, **2 round arches** (~2.5 m span) with a central pier/cutwater (pier top (22.7,-24.2,141)), parapets ~1 m.
- **Warning sign** (triangle, thin post, ~2 m) on the right verge, apex (-2.2,-8.2,58). A second tiny one stands on the far side of the bend (z~100, estimate).
- **Valley woodland** left of/behind the bridge: x -60..0, z 150-200, y -21..-12, mixed rounded trees 8-12 m plus a few tall conifers near (-46,-13,170).
- **Dead snag** ~7 m at (55,-22,166).
- **Right forest** on the far shore and hillside: x 60-230, z 135-340, from water level up to y +20, dense rounded deciduous crowns 8-14 m.
- **Conifer plantation** on the upper right: x 200-330, z 280-340, pointed spruces 20-28 m, tallest tip (247,68,335).
- **Tree belt** across the main hill: x -20..65, z 300-320, y -4..+21 (dense line).
- **Lone round tree** on the hill: top (101,3.4,216), crown 10-12 m, with 4-6 small dark junipers around.
- **Main hill**: rounded grassy ridge at 430-520 m, crest y +55..+75; pale zig-zag dirt tracks and short wall lines.
- **Ruin engine house** on the ridge: chimney top (151,75,473), chimney ~18 m, broken house ~15 m wide x 12 m; to its right a wire line on small poles along the crest.
- **Far mountains** left: 2-3 overlapping ridges 0.7-2.5 km (depth weakly constrained); peak landmark (-147,59,682).

**Skyline** seen from the f176 camera (azimuth from +z, elevation above eye level, degrees): (-29,2.1) (-24,3.9) (-19,3.6) (-12,4.7 far peak) (-8,2.5 saddle) (-3,3.8) (1,4.8) (6,5.7) (11,6.3) (15,6.7) (19,6.7) (24,6.7 near ruin) (28,6.9) (32,7.0) (34,8.5) (36,9.0) (38,9.3 conifers) (40,8.4) (42,7.0) (45,7.6) (46,8.5).

## 3. Materials
- **Road**: dark grey-brown worn tarmac/compacted gravel, fine lengthwise streaks (wheel tracks), darker repair patches, fine crack network (clear at f176 left of centre, z~30), edges broken with 0.4-0.6 m of gravel and mud. No standing puddles; very slight damp sheen (warm smear behind car, f176-190). Two faint dark tyre lines behind the car at the start.
- **Verge grass**: olive-dark, 0.15-0.4 m, tufts 0.6 m, ferns; thin pale seed stalks catch light. **Bank grass**: yellow-green where lit, white flower specks, grey slab rock, soil #776043. **Field**: brightest yellow-green, patchy. **Hill**: mottled olive/straw/dark green patches.
- **Walls**: dry-stone, courses 0.12-0.2 m, stones 0.2-0.5 m, grey-buff with dark gaps and moss; **cope stones set on edge and tilted (saw-tooth)**, 0.25-0.35 m tall. Far walls read as solid pale ribbons.
- **Foliage**: dark, desaturated blue-green, soft; conifers darkest.
- **Water**: flat grey reflective, fine diagonal ripples (~0.5-1 m wavelength, low amplitude), dark mirrored band of the forest along the far shore, sky tone nearer.

## 4. Light and colour
- **Sun**: low, warm; from the **right and slightly behind**, azimuth ~125 deg from +z, elevation ~19 deg (+/-7; from pillar and car shadows). Lit: bank faces, left wall's road side, car tail and roof. Shaded: right wall's road face, car's left side.
- **Shadows**: car shadow falls left and forward ~4.5 m, fairly crisp. Pillar/left wall shadow 4.5 m onto the verge. Right wall casts a ~2.5 m saw-tooth-edged shadow band on the road's right side. Large soft cloud shadows (30-80 m) dapple the hills; foreground is mostly dim.
- **Sky**: heavy overcast slate, no blue, no sun disc; darkest soft cloud mass top-left, lightest upper right. Static (no visible cloud motion).
- **Haze**: strong aerial perspective (far mountains nearly sky colour); low mist layer around the bridge and tree bases (z 100-300, y -25..-10), most visible from f160.

| sample (15x15 mean, f176 unless noted) | hex |
|---|---|
|sky top dark left / top mid / mid / horizon / upper right|#5b6775 / #818e9c / #828e9c / #7b8795 / #8c99a9|
|far mountain / its foot|#5c676d / #556068|
|main hill lit (f176 / f140) / shade / top shade|#848c62 / #9a9f63 / #4a5551 / #5e666c|
|mid trees / valley trees / conifers|#404743 / #42463e / #495355|
|field lit / bank grass lit / bank shade / fg grass / verge|#6c704e / #5e683b / #2d381f / #27331a / #383a27|
|road lit / road lit shallow / road in car shadow (f176, f140)|#454440 / #4a4946 / #2e3336, #2d3236|
|wall cope lit (pillar f140) / right cope (f140) / right face shade (f140)|#6e6c61 / #545440 / #272b22|
|car white tail lit / roof / side shade|#bfb69e (f140 #b3b4ad) / #aab2b4 / #544d4b|
|tail lamp normal / braking pixel / flame (soft)|#d24632 (f140 #af221e) / see note / #dab183|
|fog by bridge / water / water near / water reflection (f140)|#5d6155 / #41493e / #555e5d / #434a42|
|ruin / soil patch / rock (f140)|#61676c / #776043 / #6e6e5f|

(Braking lamps are near-clipped red: 90th-percentile red channel 228-244 versus ~220 off.)

Tone: luma 1st/50th/99th percentile 23/67/131 (f104), 21/70/144 (f140), 31/72/153 (f160), 30/74/153 (f176), 26/74/155 (f190). Mean HSV saturation 0.22-0.24. Mean RGB (66,71,59) -> (75,82,71): slightly green, lifted blacks, no true whites.

## 5. Events
- f104 hard cut in (f103 is shot 1, blue sky); f191 cut out.
- **Brake lights**: on f104-108 with bloom, fading f109-115, off f116-180, **hard on f181-190** with red spill on the road behind.
- **Exhaust flame** (small orange-yellow puff ~0.15 m, ~8x9 px, left exhaust under rear bumper): **f160-161, f167-170, f172-178, f187-190**. Screen position (px) f160 (1088,711), f169 (1065,683), f176 (1076,673), f189 (1112,669).
- **Gravel flecks**: thin bright horizontal streaks 30-50 px near the rear-left wheel, f104-112; small dark debris behind rear-right wheel f176-190.
- None of: rain, lightning, birds, wiper, puddle splash, spray, dust cloud, camera bump, flare, grain (noise ~0.2 level), DoF. Headlights not visible (unknown).

## 6. Car details visible
Delta Integrale-style 5-door hatch, white. Dark green lower band (sides and rear bumper) with a salmon-red pinstripe above it. Roof number **17** in grey-green, readable from behind; door **17** black; **GLINA** on lower doors, on the roof spoiler (white on green), hood (reads upside-down from behind) and mudflaps; rear bumper **ROWEK** (left) and **KOLEINA** (right); white plate **HL 017**. Two dark hood vent slots, front splitter, box wheel arches, grey disc-like wheels, black mudflaps, stacked red/orange vertical tail lamps at hatch corners, rear wiper, roll cage through the rear glass, roof antenna, dark glass.
carYaw goes -58 deg (left side and roof dominate, f104) -> -20 deg (mostly tail, f166-179) -> -23 (f190). Negative = nose points left of view direction (+/-4 deg).

## 7. Ten things that make this shot, ranked
1. The crane-down swoop: high 3/4 view looking down, settling into a low chase view as the horizon drops from above the frame to 0.26.
2. Layered valley reveal: road S-curve -> stone bridge -> switchback up the hill -> ruin chimney on the skyline.
3. Moody light: slate storm sky against sun-dappled yellow-green hill, dim foreground.
4. Aerial haze and low mist separating the depth layers.
5. Dry-stone walls with saw-tooth cope as leading lines on both sides.
6. Grey mirror lake with reflections, shore outline, poplar and jetty.
7. Steep grassy bank with rock, wall and young pines filling the left, rising into frame as the camera drops.
8. Sharp white/green/red car with crisp side shadow against dark road.
9. Near-field radial motion blur growing through the shot.
10. Muted grade (sat ~0.23, black ~25, white ~150) with small hot accents: brake lamps and exhaust pops.
