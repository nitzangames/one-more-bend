# Shot 4: frames 0279-0346 (68 frames, 2.27 s), chase cam over a crest, storm and lightning

All px are 1920x1080. "est" marks estimates. Per-frame data is in `shot4_track.json`.

**Timing:** the source is 24 fps in a 30 fps file. Frames 283, 288, 293, 298, 303, 308, 313, 318, 323, 328, 333, 338, 343 repeat the previous frame (diff < 0.25/255). The film render must hold these too.

## Camera
- **Model (est):** f = 1100 px (hfov 82 deg, about 20 mm full-frame). f, and so every distance and speed, is good to about +-20%.
- **Height above road:** 2.1 m at f279, rising to about 2.6 m at f346 (the roof comes into view).
- **Distance behind rear bumper:** 5.9 m (f279), 5.2 m (f310-320), 5.4 m (f346).
- **Lateral:** 0.65 m left of the car centreline, drifting to 0.7 m right of it. It crosses directly behind at about f302.
- **Pitch down:** 4.4 deg (279), 6.2 (291), 8.0 (305), 9.8 (320), 11.3 (338), 11.7 (346). It follows the road over the crest, fastest early and easing out.
- **Yaw:** turns 5 deg left over the shot, following the road curve.
- **Roll:** 1 deg or less. **Shake:** none; far features fit a cubic to under 1 px rms. No bumps.
- **horizonY:** far-ridge y + 52 px, i.e. 0.421 to 0.289 (+-0.04). The far hills stand about 2.7 deg above eye level.
- **Car in frame:** centre x goes 0.573 to 0.436, bottom 0.79 to 0.92. It moves smoothly down and left.
- **Car yaw (aspect to line of sight):** -6 deg (left flank barely visible) to +8 deg (right flank, side windows, mirror). Heading relative to the camera is constant, about +1 deg.
- **Car roll:** tail-light line -3.8 deg (right side high) at 279, 0 at 321, +1.2 at 345.
- **Motion blur:** radial from the road vanishing point, about (1000, 460-530). Streaks are 40-80 px at the bottom corners and near wall, about 20 px on the near sign at f296-299, none on car or far field. About 180 deg shutter (est).
- **Flash frames are crisper:** at 301 the wall is about 2.4x sharper than at 300; 311 is moderately sharper. Lightning "freezes" the motion.
- **Depth of field:** none. Softness in the distance is haze only.
- **Speed:** about 14 m/s (50 km/h); near sign and gate give 15, far sign 12. Travel is about 32 m.

## Layout
Origin: car centre on the road at f279. x right, z forward, y up. Camera at f279 = (-0.6, 2.1, -7.8). Car rear is at z = -1.95. Car z(f) is about 14.5*(f-279)/30.

**Road** (single lane, width 3.1 m; car runs 0.35 m right of centre). Centreline c(z), gentle left curve, R about 350 m:

| z | -10 | 0 | 8 | 16 | 24 | 32 | 40 | 48 | 56 |
|---|---|---|---|---|---|---|---|---|---|
| x | -0.35 | -0.35 | -0.45 | -0.7 | -1.2 | -1.8 | -2.6 | -3.6 | -4.8 |
| y | 0 | 0 | 0 | -0.5 | -1.4 | -2.5 | -3.6 | -4.7 | -5.8 |

The road is level up to a crest at z about +8, then descends at about 8 deg (14%). It vanishes into fog at z about +40-55; the signs imply a sharper left bend beyond.

**Left side** (offsets from centreline):
- Grass verge from c-1.55 to c-3.4 (1.8 m).
- Dry-stone wall, inner face c-3.4, about 0.9 m high including cope, 0.5 m thick. Continuous from behind the camera to fog at z about +50. The top line sags in the far part.
- Stones: irregular, 0.25-0.45 m long x 0.12-0.2 m high (est). Cope is a row of rounded stones set on edge/upright.
- Beyond the wall the ground falls steeply into a deep valley (est -25 deg for 25 m, floor 20-30 m down). An orange dry-grass band lies on that slope (f279-299, x 0-300, y 700-820).

**Right side:**
- Grass verge from c+1.55 to c+3.6.
- Tumbled, broken stone line at c+4.0 to 4.8, 0.2-0.5 m high, intermittent.
- Post-and-wire fence at c+5.3: dark wooden posts 1.0-1.15 m, about 0.1 m thick, every 2 m, 2-3 wires.
- Hillside rising about 20 deg to a brow at x = +20 to +30, 7-9 m up, with a treeline on it.
- Two thin pale transverse strips (drain grips, est; about 0.25 m wide, running 1.8 m from the road edge, tan about #7a7458, soft) at z about +25 and +35. Strongest at f329-332 (y 785-860); the second shows at f335-341 (y 655-690).

**Props** (estimated positions):

| item | x | z | size | visible |
|---|---|---|---|---|
| Near sign: UK-style triangle, red border, white face, black left-bend arrow, thin dark post | -4.5 (just behind wall) | +7 | side 0.75, bottom 1.0, apex 1.65 m | 279-299 |
| Far sign, same type | -6 (behind wall) | +45 | same | about 297-346, apex (859,568) to (744,540) |
| Field gate: dark 5-bar, post at left end | post +7.2, bars extend right 2.7 m | +18 | post 1.15 m, base about 0.8 m above road | 279-about 314 |
| Small dark gate/board at road's far right | c+3 | +55 | about 1.0 x 0.6 m | about 305-346 |

**Trees** (all sway in wind):
- **Birches:** cluster of 3 (two large, one thinner), x -25, z +58, rooted about 10 m below road, 10-12 m tall, sparse drooping light foliage, thin trunks. Screen x 500-720 at 279, 250-640 at 346.
- **Tall conifer (spruce):** x +52, z +74, about 8 m, on the brow.
- **Large broadleaf crown:** x +29, z +78, top about 9 m above start road.
- **Lone conifer:** x +32, z +160, about 14 m, hazed, with 1-2 smaller round trees beside it.
- **Brow treeline:** 8-12 mixed spruce and broadleaf, z +60 to +130, running from screen (1290,480) to (1860,330) at 279.

**Water:** none. **Buildings:** a very faint dark barn-like block in the valley fog at screen about (1010-1095, 545-575) at f279 (low confidence).

**Hill silhouettes, left to right** (screen y at f279; azimuth = atan((x-960)/1100)):
1. Far blue ridge: y 365 at x=0 (-41 deg), 378 at 200, a rocky knob at (212,373), dip 388 at 240, then tree clumps 370-385 across x 350-700.
2. Far ridge continues: 405-413 at x 800-1030, with a row of thin spiky conifers at x 1030-1200 (tips 398-405), then passes behind the right slope.
3. Mid layer: fields with golden sunlit strips, x 420-720, y 440-500, sloping down to the right.
4. Dark wooded hill on the left: x 0-450, crest y about 440.
5. Rounded wooded knoll mid-valley: x 700-830, crest about 470. Fainter wooded folds at x 830-1100, y 480-580, dissolving in fog.
6. Right grass slope: from (1100,575) rising to (1920,365).

## Materials
- **Road, z below about +5 (f279-296):** pale wet mud/fine gravel. Two ruts carry long bright sky-reflection streaks (#857c73); centre and edges are browner (#635e54). Ragged muddy edges, no mirror puddles.
- **Road, beyond (from about f299):** dark wet asphalt (#272b2c to #4c4c4e) with fine dark cracks (longitudinal and branching), crumbled gravel edges, grass tufts and moss creeping in. Semi-gloss, lighter toward the distance (#5b5851). The change is gradual over z +5 to +12.
- **Under/behind car:** a car-width dark column to the bottom of frame, tinted dark red (#271d1e) by wet reflection of the tail lights. Slight flare at the bottom.
- **Left verge:** tall dense grass and fern-like fronds, 0.4-0.7 m, mid green (#32361d shaded), some orange dry stalks and pale seed heads.
- **Right verge:** shorter 0.2-0.4 m olive grass (#2e301a, #405229 in flash).
- **Right slope:** 0.4-0.6 m meadow grass, green with many tan seed heads. Gold/orange when rim-lit early (#af9e7a, #be9e7a); pale yellow-green sparkle later (#b1a384).
- **Wall:** dark grey-brown wet stone (#25261d to #302d25), little sheen, dark gaps.
- **Foliage:** dull olive, desaturated by haze.

## Light and colour
- **Sun (est):** hidden by cloud, ahead and 15-35 deg right, about 20 deg elevation. Backlight: grass tips and slope crest rim-lit; car rear, near wall face and foreground are flat and dim.
- **Shadows:** no hard cast shadows, only the dark column under the car.
- **Sky:** textured dark grey-blue overcast. A warm bright opening/light shaft top-centre (x about 1000, y 0-300) widens downward. From about f320 it is cooler and neutral, with a visible slanting shaft toward the valley fog.
- **Fog:** (1) blue-grey aerial haze on the far ridge; (2) lighter haze between mid hills; (3) a bright warm-grey fog bank in the valley ahead-right (x 1000-1250, y 450-600) that swallows the road end. It thickens late in the shot (black point rises).
- **Grade:** desaturated, soft highlights, mild vignette (est 15-20%).

sRGB, 15x15 px means (small patches for lights):

| sample | f288 | f330 | other |
|---|---|---|---|
| sky top L / C / R | #676e75 / #9d9892 / #78787a | #5f676a / #9da1a2 / #838486 | |
| sky mid L / centre glow | #6c737b / #b2a9a0 | #70777c / #adadad | 311 L #7e8891 |
| sky horizon L / C | #6d7b88 / #b4b2ad | #6b7479 / #abb0b3 | 311 C #aeb6ba |
| far hill L / centre hazed | #566169 / #949087 | #505b61 / #959a9d | |
| mid forest / mid lit field | #4a483f / #797568 | #444847 / #7f8078 | 311 field #b2b5a6 |
| valley fog | #8d8880 | #a09c92 | |
| lit grass crest / slope | #af9e7a / #4e4027 | #b1a384 / #918970 | |
| shaded grass R / L | #2e301a / #32361d | #252a1b / #222a19 | 311 R #405229 |
| road wet lit / shaded | #857c73 / #271d1e | #605d56 / #272b2c | |
| wall top / shaded | #25261d / #302d25 | #2c2b24 / #1c2119 | |
| car grey hatch / bumper shade | #5d676d / #12120e | #5a6466 / #392420 | roof #737776; flash glint #e8e8ec |
| tail light | #cc0001 | #e90005 | |

No water. Luma p1 / p99 / mean saturation: f279 26/179/0.21; 297 12/179/0.20; 301 16/185/0.21 (p99.9 226); 311 16/184/0.18 (p99.9 241); 330 12/181/0.17; 346 32/180/0.16. Mean RGB goes (101,98,88) at 279 to (95,97,88) at 346.

## Events
| frames | event |
|---|---|
| 279-346 | Red tail/brake lights on, constant. No headlight beam visible, no exhaust flame, no wiper motion, no birds, no camera bump, no lens droplets or flare. |
| 279-299 | Sunlit droplets in the sky glow (x 750-1400, y 80-400): warm-white short strokes, "\" 20-45 deg. A few streaks below the car. |
| 279-about 300 | Pale wheel wake/spray on the road beside and behind the rear wheels, mostly right (x 1250-1420, y 820-1000). |
| 279-about 299 | Pale see-through patch at the top of the rear window (sky through the cabin), shrinking as the camera rises. |
| 296-300 | Near sign rushes off the left edge. |
| 301 | **Lightning stroke 1.** Sky mean 138 to 151. Rear face of car goes silhouette-dark (plate unreadable). Dense rain starts. |
| 301-316 | Full bolt: core 5-6 px, white with blue tint, faint glow. Flicker (sky mean 144-147). |
| 311 | **Flash 2, the brightest.** Ground mean 51 to 70, sky 153. Valley fields turn green and visible, roof glint at (880,636), rear face dark again. |
| 312-315 | Decay: 147, 147, 143, 141. |
| 317-318 | Bolt thins to 3 px. |
| 319-320 | Bolt breaks into beads. |
| 321-325 | Single remnant dot near (768,50), then gone. |
| about 305-346 | Raindrop speckle on the rear window, increasing. |

**Bolt path at f301** (px): (768,0) (762,28) (758,54) (742,80) (738,106) (736,132) (741,158) (743,184) (744,210) (756,236) (770,262) (783,288) (799,314) (821,340) (835,363 = strike point on the far hill). It is world-fixed: at 311 it is +10 x, -24 y (ends (852,339)); at 316 it ends about (862,328). No branches.

**Rain** (dense 301-346): 1-2 px wide, low contrast (+15-25 levels), length 20-90 px (median about 30), about 300-500 visible on flash frames, about 150-250 later (est). Sky streaks nearly vanish after about f320; lower-frame ones remain. Angle from horizontal (+ = "/", falling down-left):
- Upper-left sky: -10 to +10 deg (near horizontal).
- Over left valley: 0 to +16 deg.
- Upper-right sky: sparse, +15 to +25 deg.
- Bottom centre, under car: +30 to +48 deg (typically +40), longest and brightest.
- Bottom-left: +20 to +40 deg.
- Bottom-right: the "\" texture there is grass motion blur, not rain.

## Car details visible
- Lancia Delta Integrale-style 5-door hatch, 3.9 x 1.70 x 1.38 m, flat grey-blue.
- Roof spoiler at the top of the hatch: dark, with "GLINA".
- Black whip antenna on the roof.
- Dark rear window with a parked rear wiper angled along its base; water speckle.
- A thin black bent strap/branch sticking about 0.45 m out left at spoiler height; it flexes over the shot.
- Tail lights: tall stacks at both corners (red, dark amber-brown gap, red), about 0.13 x 0.35 m.
- White plate "HL 017" with a small dot, black text.
- Orange-red pinstripe across the bumper top, continuing diagonally up the rear quarter.
- Dark lower bumper with white "ROWEK" (left) and "KOLEINA" (right).
- Exhaust tip lower left.
- Black mud flaps with "GLINA" (white left, red right).
- Right side (late): side windows, white door mirror, white lettering on the flank.
- Wheels are mostly lost in shadow.

## Top ten, ranked
1. Stormy backlit sky with a warm light shaft over a bright fog-filled valley (depth layers).
2. Rim-lit golden grass slope and treeline on the right against a dark green foreground.
3. Lightning bolt with double flash (301, 311).
4. Sharp car with strong radial motion blur on verges and wall.
5. Glowing red tail lights and their red reflection column on wet road.
6. Driving rain streaks, slanted and denser low in frame.
7. Dry-stone wall with a drop to layered blue hills on the left.
8. Wet surface changing from pale rutted mud to dark cracked asphalt.
9. Crest move: camera pitches down and rises, horizon climbing from 0.42 to 0.29, road curving left.
10. Muted grade (p99 about 180, saturation 0.16-0.21), with the near sign, gate and fence posts selling speed.

## Tracking notes
- **carBox:** tail-light colour segmentation per frame plus hand-measured edge offsets at 8 keyframes (+-8 px; bottom least certain, about +-15 px). Antenna, strap and spray are excluded.
- **Landmarks (11):** template-tracked, or monotone-spline interpolated between hand-picked keyframes (those frames are listed in `interpolatedFrames`). The left wall end is fog-limited (+-10 px).
- **Extra JSON fields:** `camPitchDownDeg`, `tailLights`, `srcFrame24`, `dupOfPrevious`, `lightningBolt`.
