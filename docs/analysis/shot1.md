# Shot 1 (f0001-0103, 3.43 s): wet hillside bend, camera cranes down and swings left behind the rally car

## 0. Read first
- **The footage is 24 fps inside 30 fps.** Every 5th frame repeats the previous one: f % 5 == 3 (3, 8, 13 ... 103). Film mode: animate at 24 fps (`src24` in the JSON) and repeat those frames.
- Data: `shot1_track.json`. Per frame: carBox (0..1), carYawDeg, horizonY, plus cam pose, car pose, brake 0..1, birds, src24, dup. 17 landmarks with 3D position and pts.
- Frame "M" used everywhere: origin = road under car centre at f0001; **x right, y up, z forward** along road there (three.js: negate z). Yaw/heading + = turned right.
- Method: structure-from-motion on static features (0.7 px median reprojection, so camera rotation is solid), scale from a fitted 3.9 x 1.7 x 1.38 m car (metric scale about +/-10%). Anything beyond ~300 m is +/-30%.
- Reference images: `shot1_topdown.jpg` (ortho road/wall map in M), `shot1_road_strip.jpg` (road unrolled; its "s" = metres ahead of car f0001 + 10.7, d = metres right of centreline).

## 1. Camera
- f = **1213 px** at 1920x1080: hfov 76.7 deg, **vfov 48.0 deg** (~23 mm full-frame). Centre principal point. **Roll 0** (world-level, measured < 0.1 deg). No shake, no bumps: smooth spline move. No DoF (all sharp; far softness is haze).
- One continuous move: drives forward at 14 -> 17 -> 15 m/s (car 13 m/s), descends, yaws left 60 deg, tilts up 10 deg. It starts 1.2 m outside the wall and ends directly over the wall.

| f | cam pos x,y,z (M) | yaw | pitch down | height above road | dist to car | car pos x,y,z | car heading | carYaw | horizonY |
|--|--|--|--|--|--|--|--|--|--|
|1|5.3, 6.2, -13.0|-8.9|15.0|3.5|15.1|0, 0, 0|0|22.2|0.200|
|13|5.4, 5.2, -7.6|-11.4|14.2|3.6|14.8|-0.2, -0.7, 5.0|-2.6|21.0|0.215|
|25|5.4, 3.9, -1.4|-16.1|12.8|3.4|14.3|-0.8, -1.5, 10.6|-7.1|20.0|0.246|
|37|5.2, 2.5, 5.1|-22.7|11.1|2.9|13.4|-1.7, -2.2, 15.9|-12.5|20.3|0.279|
|49|4.6, 1.7, 11.1|-30.0|10.6|2.9|12.6|-3.1, -2.7, 20.5|-17.7|21.8|0.291|
|61|3.3, 0.8, 17.9|-39.1|10.0|2.7|11.6|-5.1, -3.3, 25.3|-24.8|23.4|0.302|
|73|1.2, -0.2, 23.8|-47.5|8.9|2.4|10.7|-7.4, -3.7, 29.5|-31.2|25.3|0.324|
|85|-1.8, -1.2, 29.8|-56.7|7.6|2.1|9.8|-10.5, -4.2, 33.8|-38.5|27.1|0.350|
|97|-5.5, -2.0, 35.2|-65.5|6.0|1.8|9.1|-14.1, -4.7, 37.6|-45.9|28.4|0.381|
|103|-7.2, -2.3, 37.1|-68.8|5.2|1.8|9.0|-15.7, -4.8, 39.0|-48.7|28.8|0.397|

- carBox: f1 [.292,.584,.414,.718]; f25 [.313,.582,.436,.719]; f49 [.316,.573,.458,.725]; f73 [.296,.565,.475,.747]; f103 [.266,.547,.495,.754]. Car stays left-of-centre, grows from 235 px to 440 px wide.
- carYaw = car heading minus camera-to-car line of sight (+ = nose right; we always see rear + right flank).
- **Motion blur**: about a 180-220 deg shutter at 24 fps (estimate). Ground motion per 24 fps frame: bottom centre/right 35 px (f1), 45-50 (f30), 50-57 (f60), ~95 on the nearest grass/wall (f101); side edges 17-30; car 5-8 (nearly sharp); far hills 6-17 (yaw pan). Streaks radiate down/outward; strongest in bottom corners and the foreground wall from f85.

## 2. Layout (M, metres)
**Road**: dirt, width **4.2 m**, left-hand bend (radius ~40-60 m, tightest around z 20-40), downhill 13% at the start easing to 7% (z 45), banked ~5 deg with the outside (right) higher (estimate). Car drives 0.5-0.9 m left of centre.
Centreline (x, y, z; heading):
(0.7, 2.1, -10.7; 8) (0.7, 1.1, -5.7; -4) (0.5, 0.2, -0.7; 0) (0.4, -0.6, 4.3; -2) (0.1, -1.3, 9.3; -6) (-0.5, -2.0, 14.3; -9) (-1.6, -2.5, 19.1; -16) (-3.3, -3.1, 23.8; -24) (-5.6, -3.5, 28.3; -29) (-8.3, -4.0, 32.5; -38) (-11.7, -4.4, 36.2; -46) (-15.4, -4.8, 39.5; -50) (-19.4, -5.0, 42.6; -55) (-23.7, -5.2, 45.1; -63) (-28.3, -5.2, 47.1; -69) (-33.0, -5.1, 48.8; -71)
Beyond ~z 48 it keeps turning left and vanishes behind the left bank/crest.

**Right side, going out from road centre**: verge 2.1-3.5 m (dense short grass); **dry-stone wall centred 3.8 m right of centreline**; meadow from 4.5 m, level to ~8 m, then falls ~20-25 deg (-1.5 m at 9-14 m, -3 to -5 m at 14-25 m) toward the valley.
**Wall**: continuous, no ends or gaps visible, from behind the camera to the far bend. Top ~1.2 m above local ground, ~0.55 m thick (estimate). Body: flat stones 0.2-0.5 x 0.1-0.2 m. Cope: upright/tilted stones set across the wall, 0.2-0.35 m thick along it, uneven heights, giving a sawtooth skyline (notches every ~0.5-0.7 m).
Wall top points (x,y,z): (4.6,3.0,-8.9) (4.6,2.2,-4.6) (4.6,1.5,-0.1) (4.2,0.4,7.3) (3.7,-0.3,13.4) (1.6,-1.1,20.7) (-0.6,-1.7,26.4) (-3.9,-2.4,32.2) (-7.3,-2.9,36.9) (-10.5,-3.3,40.4) (-16.7,-3.8,45.7) (-25.6,-3.9,45.9) (-28.9,-4.3,53.9)

**Left side**: flat meadow for z < 8; beyond it a rising bank: +0.5-1 m at 5-8 m left of centre, +1.5-2.5 m at 8-12 m, +3.5-4.5 m at 12-25 m. By f88 it fills the upper left as a shrubby hillock. Small broken lip and a few dark rocks at the road edge (rock at (-7.0,-2.9,19.0), ~0.4 m).

**Vegetation (left, estimates)**: (a) irregular upright two-leader shrub/young conifer ~3 m tall at (-13, 21), tip y=+2.5 (main silhouette of early frames); (b) round dark shrub ~2 m tall, 3 m wide at (-11, 12); (c) hedge-like belt of small-leaved shrubs 1.5-3 m along the bank top (-13,20) -> (-27,38); (d) 2-3 m saplings (lighter green) at (-20..-30, 36..45). No trees on the right near the road.

**Valley and water**: still lake ~105-115 m below the road (estimate), 420-900 m away, azimuth -1 to +30 deg and beyond (right of the road); long mirror reflections of the far-shore treeline; wooded spur on the right shore at 310-570 m, az +23..+30. A flat hazy valley floor continues ahead-left.

**Hills, left to right** (azimuth from road-forward at f0001, elevation above camera level):
skyline az:el -96:3.1, -84:2.6, -75:1.9, -66:2.3, -60:2.5, -54:2.2, -48:3.3, -42:4.0, -36:4.7, -30:5.1, -27:5.9, -24:6.6, -21:6.9, -15:6.6, -9:6.2, -3:5.9, 0:5.5, +6:5.3, +12:5.4, +15:5.3, +18:4.2, +21:3.6, +24:3.3, +27:3.4
- az -96..-65: flat distant ridge with very faint blue mountains (several km). On it: 3 thin masts/turbines (~90 m, 2-3 km), a ruined tower/chimney with a block building (~22 m, ~750 m), a row of ~9 cypresses (~600 m).
- az -62..-25: dark wooded ridge ~600-750 m (ragged tree-crown edge, one see-through hole), sparse cypresses on top.
- az -25..+30: higher smooth hill ~1.5 km with a dense cypress clump at the summit (az -19, el 7.5), lit tan field patches; farther knoll with tree clump (~2.5 km, az +14) and two lone round trees (az +20).
- In front of these, lower down: a second forested ridge with conifer tips descending to the right into the lake fog (~700 m).

Landmarks in JSON (pos in M, dist from f1 camera): summit_cypress_tip(-476,195,1368; 1475) f1-85; right_knoll_peak(600,240,2428) f1-38; right_ridge_round_tree f1-26; tall_bush_tip(-13.4,2.5,21.1) f1-58; lake_reflection_tip f1-56; shore_right_twin_trees f1-6; forest_ridge_hole f19-103; cypress_row_tip f36-103; ruin_chimney_top f56-103; pole1/2/3_top f62/69-103; roadside_rock f20-59; road_puddle(-14,-4.7,38) f35-85; wall_top_13m/26m/40m_ahead. `projectedFrames` = reprojected from 3D rather than pixel-matched.

## 3. Materials
- **Road**: wet, dark, compacted dirt/fine gravel, faint longitudinal streaks; base #383e41 (near) / #3c3d38 (mid), far #54595b; wet sheen #646969; puddles reflect sky #697986-#6d7e8b. Edges ragged with a 0.1-0.2 m crumbled lip.
  - Ruts: two thin dark continuous grooves ~0.1 m wide at d = +0.7 (strong, sharp, almost double-lined) and d = -1.1 (faint).
  - Potholes (dark round, x,z, diameter m): (0.4,7.2) .85; (-0.1,-0.7) .3; (0.2,16.2) .6; (-2.0,17.7) .2; (-0.3,18.8) .35; (-1.8,19.3) .75; (-1.7,21.9) .25; (-4.8,23.6) .5; (-4.1,25.3) .45; (-18.6,41.6) .6; (-22.1,43.8) .3
  - Puddles: A big irregular sheet across the centre from (-12.4,36.9) to (-15.4,39.5), ~1.6 x 4 m (car drives through it f~95-103); B strip on the right half (-14.4,40.7)-(-20.2,45), 0.8 m wide; C scattered thin ones at (-27,46), (-31,48). Thin wet patches elsewhere.
  - No cracks visible.
- **Grass** (heights estimated): right meadow: seed-head grass 0.5-0.8 m, tan/orange heads over green bases, lit #5a482e-#847d53, patches of lush yellow-green #72853b (brightest around s 35-45), bent in clumps. Verge: dense fine green 0.1-0.3 m, dark #2d2e1e-#404a2e, tall golden tufts against the wall from z ~15 on (very prominent, backlit, f64+). Left bank: 0.3-0.6 m olive grass with pale cream seed heads, lit #41452c-#4a5136, shade #30362c. Foreground stalks cross the lens at f100-103 (orange, blurred).
- **Wall stone**: dark grey #282821 (shade) / #2e362d; lichen/pale faces #5a5849, a few near-white speckles on the outer (right) face.
- **Foliage**: dark matte green #272f1e shade, #394929 lit.
- **Water**: glassy, no visible ripple; #a8a99a, reflections #99a092; milky from haze.

## 4. Light and colour
- **Sun** (estimate): low, ~12 deg elevation, azimuth ~+60 deg (right and ahead of the road at f0001), out of frame. Evidence: warm glow and faint diagonal light shafts top right at f1-30; wall's road face dark, outer face lit; car right flank cream-lit while rear is cool blue-grey; meadow grass rim-lit. Soft contrast; no hard cast shadows on the road; left foreground lies in broad soft shade.
- **Sky**: pale blue, warming to cream-yellow near the sun. f1: top left #7c95ab, mid left #849ba9, above hills #98a8b0, top right #e6e3c1, glow #fafbd2. f103: top #909bad, mid #8fadd1, horizon #9cb7c1, thin cloud veil #95a0a6-#9ca2a2. By azimuth at el 7: -90 #93adc3, -60 #94afc8, -40 #92aec8, 0 #a8b4b1, +10 #b3bbb0, +20 #c3c6b4. Small lit cumulus puffs low on the right (#b1b9b3); large soft grey-white veil high up, more evident from f30.
- **Haze/fog**: strong aerial perspective plus horizontal valley mist bands (brighter bands at elevation ~+1 and ~-6 deg, seen from f1); ridge bases dissolve, crests stay crisp. Cool blue-grey left, warm pale right. fog left #5d6767, centre #757f7c, right #aaae96; valley haze R at f103 #707c79.
- **Hills**: ~700 m dark forest #516066 / #647275 (f103 #6d8085); 1.5 km #77868b (cypress clump #657880); 2.5 km sun side #9da69b; far mountains #8da5ae; lit fields mid #829494.
- **Car**: white lit #918d7b (f1 side #827e6f), white rear/shade #6c717d-#6a6c74, hatch f103 #969fae; green #1d2822-#2f3a34; red stripe #9c2b2c; brake lamp lit #ab0413, unlit #372223.
- **Grade**: black point p1 luma 38-44 (lifted), median 92-116, p99 220 (f1) -> 182 (f45+, glow leaves frame); mean saturation 0.20-0.22; mean RGB ~(102,110,100). Exposure rises ~6% over f1-50 (same sky direction brightens), then holds. Muted, olive-teal shadows, warm highlights.

## 5. Events
- **Brake lamps** (lower red segment; snap on, fade off over ~7 frames; per-frame `brake`): on 1-6, fade 7-14, on 15-35, dim 36-39, on 40-46, half 47-54, on 55-60, fade 61-63, **off 64-71**, on 72, fade 73-85, on 86, fade 87-95, **off 96-101**, on 102-103. Red reflection in the wet road under the car (f26-27, f40-41, f101-102).
- **Spray**: all shot, from rear wheels (smaller from fronts): soft grey-white mist (#555c62, alpha ~0.3-0.5) with droplet speckles, up to bumper height (~0.6 m), trailing ~5 m behind car centre. From f60 it drifts over the left verge; f86+ short horizontal droplet streaks flick left; f97-103 puddle hit: denser, sharper splash with water reflections.
- **Birds**: 12 dark birds (~9 x 7 px, #253040-#45596e) in a slanting single line with a two-bird offset mid-line. Appear at left edge ~f36; screen centroid f44 (105,286), f54 (218,261), f64 (330,245), f74 (437,232), f84 (529,219), f94 (608,204), f103 (663,195), spanning y 90-300 at the end. World direction az -61 el 1 -> az -82 el 10. Wings flap (~3 Hz, estimate). f44-103 per-bird positions in JSON (f36-43 approximate).
- None: rain, wiper motion, lightning, headlights, exhaust flames, camera bumps, lens flare sprite/droplets, visible vignette or chromatic aberration.

## 6. Car details visible
Lancia Delta Integrale-type 5-door hatch. White upper; dark green lower body and bumper; orange-red double pinstripe along sill line, bumper and up onto the C-pillar; pale green C-pillar triangle. Black roof spoiler at the hatch top with white "GLINA" (readable from ~f40); white plate "HL 017" (black text); "17" black on rear door; large white "GLINA" on doors; "ZIEMIA" (blue-grey, rear door), "KOLEINA" (rear quarter), "ROWEK" and "KOLEINA" on rear bumper; small driver-name decal on rear side window; small red emblem on the green ahead of the rear wheel. Tall vertical tail lamps (dark red/amber top, bright red bottom). Black window frames and glass, parked rear wiper, short roof aerial, a thin bent whip sticking out left of the spoiler, black mirrors, box-flared arches, **white multi-spoke wheels** (radius ~0.30 m, wheelbase 2.48). Mud speckles build on the rear panel and flank from ~f85. Body leans 2 -> 9 deg left-side-down (mostly road bank). Rides level, no visible bouncing.

## 7. What makes this shot, ranked
1. Crane-down + 60 deg left swing flying along the wall: starts high looking into the valley, ends low with the wall looming past the lens.
2. Layered misty hills with crisp tree crests and strong aerial perspective (4-5 depth steps).
3. Low side sun: golden rim-lit meadow grass and warm glow against cool shaded road, verge and car rear.
4. Glossy wet dirt road with dark ruts, potholes and sky-blue puddles curving along the hillside.
5. Dry-stone wall with sawtooth cope leading the eye round the bend.
6. Dense, varied, wind-bent grass with motion-blur streaks, against a sharp car.
7. Spray mist trailing from the wheels.
8. The car's white/green/orange livery and pulsing red brake lamps.
9. Mirror lake under the fog on the right.
10. Scale details: bird line, cypress clump, ruin, masts, the lone foreground shrub.
