# Shot 5 (frames 0347-0419): crane-up over the village bend

Data: `shot5_track.json` (per frame: carBox, carYawDeg, horizonY, solved camera pose, car world position, brakeLights, dup; 12 landmarks).
All boxes and points are 0..1 of the frame. World coords used everywhere below: **origin = road surface under the car centre at f347; x right, y up, z forward** (f347 view yaw = 0).

## Method and confidence
- Camera solved by bundle adjustment (2283 tracks, median reprojection 0.55 px, f converged from 3 different starts). Gravity from the two telegraph poles. Camera angles and pixel landmarks are reliable to about 0.2 deg / 2 px.
- Metric scale 10 m per solve unit, from car tail-light spacing 1.34 m; cross-checks: milk churn 0.73 m, satellite dish 0.63 m, door 2.2 m, poles 8 m. **Metres are +-7%** near, +-20% beyond 60 m.
- Road edges and ground points are ray/ground intersections (estimates, about +-0.5 m near, +-2 m at the bend).

## Time base
73 video frames at 30 fps = 2.43 s. **Source is 24 fps pulled down to 30**: 348, 353, 358, 363, 368, 373, 378, 383, 388, 393, 398, 403, 408, 413, 418 are copies of the previous frame (58 unique). The film renderer must repeat these.

## Camera
- Focal 1102 px at 1920 wide: **vfov 52.2 deg, hfov 82.1 deg**. Fixed, no zoom.
- One smooth drone/crane move: forward, slightly left, **up**, **pan left 20 deg**, **tilt down 8.5 deg**. No shake or bumps (residual from a smooth fit < 6 mm, < 0.04 deg). Roll about 0.

| f | x | y (height) | z | yaw (+right) | pitch (+up) | horizonY |
|---|---|---|---|---|---|---|
|347|-2.20|2.02|-12.2|0.0|+1.45|0.526|
|359|-2.72|2.39|-7.9|-0.6|+0.52|0.507|
|371|-3.28|3.04|-3.9|-3.1|-0.96|0.480|
|383|-3.78|3.78|-0.8|-7.3|-2.48|0.450|
|395|-4.34|4.67|+2.2|-12.4|-4.20|0.418|
|407|-4.88|5.59|+4.8|-16.8|-5.78|0.388|
|419|-5.35|6.40|+6.9|-20.1|-7.01|0.375|

- Speeds: forward 12 m/s at start, 5 m/s at end; climb 0.6 -> 2.2 m/s; lateral -1.3 m/s.
- Distance camera to car rear: 10.5 m (347) -> 13 m (383) -> 17 m (419).
- The camera climbs **between the overhead wires**: at 419 it is about 0.4 m from the left conductor, so the wires become thick dark diagonals across the upper frame.
- Motion blur: radial/ground blur from camera motion only. Strongest bottom corners and the near-left shed, 347-360 (ground moves 60-120 px per source frame; visible streaks 30-60 px, about a 180 deg shutter, estimate). By 416 it is 15-30 px of motion. Car, sky and mid distance are sharp.
- Depth of field: none. Distance softness is fog. No obvious lens flare, CA or strong vignette (at most ~10%, estimate).

## Car motion
| f | centre x | centre z | heading (deg, - = left) | speed m/s |
|---|---|---|---|---|
|347|0.0|-0.2|-1.3|13.5|
|359|-0.3|5.1|-3.8|12.5|
|371|-0.8|10.1|-5.9|11.5|
|383|-1.3|14.2|-7.5|10.5|
|395|-2.0|18.6|-9.0|9.8|
|407|-2.7|22.4|-9.7|9.4|
|419|-3.3|26.1|-9.6|9.8|

- Braking through the shot (lights on from f352). Average about 11 m/s.
- Starts 0.7 m right of the road centre, ends on the centre.
- carYawDeg relative to the camera-to-car ray: **-10 at 347 to -16 at 419** (nose left, left flank visible). Estimate +-3 deg.
- carBox width 0.119 -> 0.089 of frame; box centre moves (0.613, 0.649) -> (0.774, 0.721).

## Layout plan

### Road (single-track lane, width 4.5 m; 3.3 m behind the start)
Centreline (x, z, y):
(-0.5,-7, 0), (-0.7,0, 0), (-1.1,7, 0), (-1.5,13, -0.05), (-2.3,20, -0.2), (-3.6,26, -0.45), (-5.6,31, -0.65), (-8.5,36, -0.9), (-11.5,39.5, -1.1), (-15.4,42.5, -1.3), (-20,45, -1.5), (-25,46.5, -1.7).
- Curves left, heading -2 deg at z=0 to about -70 deg at z=45. It then passes **behind the mid house**, drops into the valley and reappears as a pale wet winding lane around (-70..-130, 95..145, y about -5).
- **Gravel side path to the house** leaves the left edge at z=2 and runs back-left: (-2.3,2), (-3.3,-0.6), (-4.8,-3), (-5.7,-6), (-6.5,-7). Width 1.5-2 m, passes in front of the wall end.
- **Cobbled side track up to the yard** forks right at about (-1,31) and climbs to (1,37), (6,46), (19,70) (about 27 deg right of forward). Width about 3 m, ends at a gravel yard about 5 m above road level.

### Terrain
- Left: grass verge 2 m wide to the wall; beyond it the ground falls: y -1.8 at x=-12 (house 1), -3.3 at (-25,40) (mid house), -5 to -7 at x<-35 (valley floor). The field between road and mid house is a rounded grassy mound.
- Right: verge then a bank rising at 15-25 deg to about +5 m at x=12-25 (yard, tree stump at (23,5,21)).
- Far: valley on the left, hills beyond (see skyline).

### Wall (dry stone, left of road)
- From the pillar (-5.3, z=4.5) to the main pole (-6.3, z=17.5). Parallel to the road, about 2 m off its edge.
- Body 0.65-0.75 m tall, 0.45 m thick, rubble stones 0.2-0.4 m; **cope = rounded stones on edge, about 0.6 m long**, one row, gaps visible.
- Near end: square dressed-stone pillar 0.55 x 0.55 m, top y=0.74-0.9, pale flat chamfered cap. A **red post box** (0.45 x 0.5 m) on its road side, at (-5.1, 4.4).

### Buildings (all dark stone, slate roofs, two chimneys)
1. **House 1 (near left)**, ground y=-1.85. Gable wall faces the road (+x) at x=-12.5, z=8..13; front wall faces back toward the start camera (-z) at z about 7, x=-12.5..-20. Ridge runs along x. Eaves y=0.84, chimney tops y=4.7 at (-12.9, z=9.8) and about (-19, z=10). Flat-roofed annex z=13..16 (roof y 0.8 down to -0.2, white fascia). Door lintel (-15.4, 0.26, 6.8), white lintels and sills. On the gable: **satellite dish** 0.63 m at (-12.2, 0.4, 11.6), grey utility box, small square window, service-wire bracket. At its base: **4 white milk churns** (0.73 m) on a low ledge z=8..12, a plank bench (-12.1,-1.4,15.3).
2. **Outbuilding (near-left foreground, 347-356 only)**: stone wall with a pale slab roof edge; roof-edge corner at (-7.3, 0.4, -3.4), about 2.2 m tall, extends back toward the camera.
3. **Mid house**, ground y=-3.3, at about (-26, 39). Ridge 5.6 m between chimneys (-28,2.7,36.8) and (-24.4,2.7,41.1), heading 40 deg. Footprint about 7 x 5.5 m, eaves y=0.1. Facade faces the camera/road: two white-framed 4-pane windows, central pale door.
4. **Far barn/house** at about (-3, 49), on a raised platform with a ~1 m retaining wall. Chimneys (-5.1,8,46.3) and (-0.9,7.9,51); ridge heading 42 deg; about 7 x 6 m, eaves about 4.5. Lean-to on the camera side with a pale grey sheet/slate roof from (-3.7,4.7,44.5) down to (3.2,3.6,46.1). Small white dish, small windows. Red/yellow advertising boards along its roadside fence.

### Poles and wires
- **Main pole** (-5.9, z=16.7): wood, 0.28 m dia, top y=8.1; cross-arm about 2 m with 2-3 insulators and V braces; **street lamp** arm to the right, flat head tip at (-4.15, 6.95, 17). Two metal bands / a pale conduit near the base.
- **Pole 2** (-13.1, z=35.8): top y=7.0, cross-arm, diagonal stay strut on the left (A shape).
- Pole 3 (-37, 59), top y=3; 2-3 more small poles marching down the valley road. One with a small lamp arm.
- **3 overhead conductors** from the main pole back over the camera: left one (x,y) = (-6.6,7.3) at z=16.7, (-5.0,6.0) at z=0, (-3.9,5.2) at z=-12; right one (-5.1,7.35) / (-3.7,6.8) / (-2.7,6.4); middle between. Diameter about 2.5 cm. More wires main pole -> pole 2 -> pole 3, and a service drop to house 1's gable.

### Props
- **KOWE sign**: white board about 3.9 x 0.8 m, anvil/T logo + "KOWE" in dark letters, thin red strip below, from (-13.8,-0.2,47) to (-10.9,0.1,44.4), outside of the bend. A small white slatted gate beside it.
- Red triangle warning sign on a post (-20,-0.1,52).
- Roadside marker posts (dark square plate 0.5 x 0.6 m on a post, top ~1.1 m) right of the road: (2.8,16.8), (2.1,22.3), (1.2,29.9).
- **Wrapped silage bales** (two white, two pale green, ~1.5 m) in a row on the yard around (12,5,49). Another white bale stack in the low field, about (-35,-5,25). Small blue barrel by the mid house.

### Vegetation
- **Big hawthorn-like bush** at (-9, z=3), top y=1.6 (about 3 m tall, 4 m wide), small leaves, dark green; blurred foreground in 359-383.
- Bright green bushes (-28,-1.5 top, 27) beside the mid house, with yellow-tan tall grass around.
- Dark round tree at the far left edge (408-419), about (-70, 60) (estimate).
- Dead stump/shrub on the right bank (23, 5, 21).
- Mid distance: round deciduous trees behind pole 2 and the barn (60-120 m), soft in mist.
- Conifer row: 10-15 m spruces on the ridge straight ahead at about 225 m. Right of it a dense rounded broadleaf wood (170-200 m, top y 20-28). Left hill crest: a conifer clump at 320 m. **Lone round tree** on the left hill at (-244, 34, 237).

### Skyline, left to right (world azimuth deg : elevation deg; measured from 347 and 419, which agree)
-61:1.9, -56:3.0, -52:3.4 (tree clump), -46:4.4, -42:5.2, -37:6.4, -34:7.2, -28:8.0, -23:8.1, **-19:8.8 (left hill summit, conifer crest)**, -18:6.8, -13:6.2, -9:6.0, -4:8.9, -1:9.8, **+5:10.4 (spruce row under sun)**, +11:9.0, +13:7.4, +17:7.2, +20:6.4, +27:9.6, +32:10.1 (broadleaf wood), +36:8.5, +41:9.1.
Behind the nearer hill there are 2-3 receding field ridges, each paler. Far details: a thin spire-like silhouette and a small farm building with shed on the left slopes.

## Materials
- **Road**: wet muddy broken tarmac/gravel. Very dark brown-grey (#33342E near), lumpy stones and clods 0.1-0.3 m, two darker wheel ruts with raised centre. Grazing sheen makes it paler far off (#55564B to #808177 at the bend). Faded white centre dashes about 1.5 x 0.12 m, broken, visible from 362.
- **Puddles** (bright sky reflection, small, irregular): right wheel track about (-1.2, 25-27), 0.5 x 2 m; left side (-4..-5.6, 23-26); long reflective wet patches on the bend (-9..-24, 34..47), very visible 409-419. Dark potholes before the fork.
- **Grass**: verge short, dense, dark olive (#3B3D31), 5-10 cm. Mound field tufty 0.3-0.5 m with tan seed heads (#363C30 to #414137). Right bank long weeds and grass with small yellow flowers (#494936 to #575641). Distant meadows yellow-green where lit (#6D7060 to #787D68).
- **Stone**: dark grey-brown rubble with mortar, strong small-scale light/dark speckle; wall copes slightly paler and glossy from damp.
- **Roofs**: dark stone slate in courses (#2A2B24 to #313328). Chimney pots terracotta (#403429, redder at 419).
- **Foliage**: small leaf cards, dark in backlight with slightly yellow-green edges.
- **Water**: none apart from puddles.

## Light and colour
- **Sun: azimuth +0.5 deg, elevation 10.8 deg** (straight ahead of the start heading, just above the spruce tips), veiled by thin cloud: a large soft cream glow, no hard disc. It sits at frame x 963 at f347 and x 1388 at f419 due to the pan.
- Full backlight: every camera-facing surface is in sky-lit shade; thin rim light on roofs, chimney right edges, car roof and wet road. **No crisp cast shadows.**
- Sky: pale blue-grey gradient, warm cream around the sun; thin wispy grey cloud top-left, cream-lit cumulus puffs rising right of the sun.
- **God rays**: soft diagonal shafts fanning down-left from the sun through the valley mist, clear 388-419; faint near the barn 347-360.
- **Fog layers**: (1) flat ground-mist band over the right field and road, 30-100 m, 1-3 m thick, warm; (2) sun in-scatter cone around the barn and spruces (strongest 347-375); (3) cool blue-grey drifting strata in the left valley; (4) distance haze on hills. Estimate: exponential height fog, density about 0.01 /m near the ground, about 0.004 /m higher.

| sample (15x15 median) | hex |
|---|---|
|sky top, cloud / clear (347 / 419)|#A6A498 / #929EAC|
|sky mid left / right|#9CA5B4 / #9DA6AF (419: #95A7BB)|
|sky horizon left / right|#9CADB7 / #9DA6AB|
|sun glow core|#F6F0D3 (347), #F9FADA (419)|
|lit cloud / grey cloud|#DED7B8 / #A6A498|
|far hills|#6E7674 - #708080; lower slope #8C978E|
|mid hill / valley field / valley fog|#636E6A / #5D6865 / #5A635B|
|fog warm mid / right band / around barn|#AAA689 / #A39F8A / #B0AB8D|
|conifers under sun / trees right|#ACA985 / #5B5A44|
|grass lit / shaded|#6D7060 / #2F3527|
|road lit (wet far) / shaded|#808177 (puddle #908E7E) / #33342E|
|wall lit cope / shaded|#57584B / #38382E|
|house gable lit stone / shaded|#5C6057 / #2C2C25|
|car white lit (roof) / shaded (tailgate)|#999B86 (419 #8A8981) / #5B5C58 (cooler #7D8084)|
|brake light|#A03938 patch, core about (180,50,55)|
|water|none|

- Tone: luma 1st percentile 35-47 (**lifted blacks**), 99th 228-242, max 255 only at the sun. Median 117 (347) -> 92 (419). Mean HSV saturation 0.14-0.155 (sky 0.09-0.12, ground 0.16-0.20). Cool sky against olive-warm mist.

## Events by frame
- 347: hard cut in. Lights dim (lamps unlit dark red).
- 347-351: cluster of ~25 small dark bits right of the car, about screen (1440-1550, 645-720), drifting right ~36 px/frame and fading; gone by 352 (debris/leaves or small birds, unclear).
- 347-356: soft dark diagonal streak at top, screen about (970-1110, 10-230), fading out (near-lens blurred object, unclear).
- **352: brake lights on**, stay on to 419.
- 347-419: sparse sunlit rain/drizzle streaks, at most ~5 visible; 12-30 px long, 2-3 px wide, cream-white, 30-45 deg from vertical (top leaning right), moving down-left 30-70 px per source frame. Clearest: 347/349 at (946,576)->(917,596); 374-382 from (1023,446) down to (996,599); 382-390 near (1110-1175, 530-720); 409-417 around (1300-1420, 300-500).
- 362-419: faded centre-line dashes visible near bottom-right.
- **381-389: white water splash puff** behind the left rear wheel (peak 384-386).
- 347-419: continuous thin grey spray/mist behind the rear wheels (no dirt roost).
- 347-419: sky flock of 6 birds: screen box (580-665, 250-330) at 347, (548-633, 205-295) at 377, (620-700, 178-268) at 397, (660-737, 157-245) at 419. They fly left relative to the world.
- ~387-419: second dense flock (~40 small birds) over the valley: (320-400, 540-555) -> (408-515, 495-530).
- 395-419: side livery on the car flank becomes readable as the camera rises.
- 409-419: puddle glints right of the car.
- No lightning, headlights, exhaust flame, wiper motion, or camera bump.

## Car details visible here
White 5-door Delta-Integrale-type hatch with boxy flared arches; black rear roof spoiler with small pale script lettering (illegible); thin roof antenna; black-framed rear window with driver silhouette and roll-cage tubes visible (347-360); rear wiper parked, angled; plate "HL 017" (white, black text, black surround); tall two-tier tail lamps at the corners (dark upper, red lower that lights for braking); thin red-orange pinstripe across the rear bumper and along the sills; black lower bumper/valance; mud speckle on the lower tailgate; white mirror; brown/orange stripe graphics low on the doors; dark wheels, mostly hidden in spray. Roof becomes visible as the camera climbs and catches the brightest car value.

## Ten things that make the shot, ranked
1. Low veiled sun dead ahead: full backlight, cream glow, silhouettes, lifted-black muted grade.
2. Layered mist with warm-to-cool shift and god rays.
3. The single smooth crane-up + pan-left + tilt-down that opens the valley.
4. Main pole, street lamp and the converging wires the camera rises through.
5. Three stone houses with chimney silhouettes stepping into depth.
6. Dark wet road sweeping left with sheen, puddles and broken centre dashes.
7. White car with red brake lights as the only crisp high-contrast, saturated accent.
8. Dry-stone wall, pillar and red post box as the leading line, with strong near-field parallax and motion blur.
9. Skyline: spruce row under the sun, rounded hill with crest conifers and lone tree.
10. Small life: two bird flocks, sunlit drizzle streaks, spray and splash, bales, sign, churns, dish.
