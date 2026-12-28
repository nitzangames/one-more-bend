# Camera solve summary

Files per shot: `solve_shotN.json`, `solve_shotN.png` (top view + time series) in this folder.

## Read first (applies to all shots)
- **The video is 24 fps inside 30 fps.** Every frame with f % 5 == 3 repeats the previous one (listed in `duplicateFrames`). For frame-exact playback keep them; for free running drop them and play at 24 fps.
- **There is no camera shake.** After removing the repeats the solved path is smooth to about 1-4 mm and 0.005 deg RMS. The residual is still stored in `frames[].shake`.
- Frame: metres, x right, y up, z forward. This is **left-handed**. For three.js / raw WebGL, negate z (yaw then turns the other way about +Y).
- yawDeg + = right, pitchDeg + = up, rollDeg + = camera right side dipped. Roll is nearly zero everywhere.
- Apply `carPitchDeg` / `carRollDeg` (added to the schema): the roads slope, and a level car sits up to 40 px wrong.
- Renderer: perspective with vertical FOV `fovY_deg`, 16:9, principal point at the centre.
- Scale comes from fitting a 3.9 x 1.70 x 1.38 m car silhouette on the road surface.

## Overview

| shot | frames | focal px (1920) | fovY deg | hfov deg | m/unit | SfM reproj px | car speed m/s (km/h) | camera over road m | cam-car m | car IoU | confidence |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 1-103 | 1216 | 47.9 | 76.6 | 4.31 | 0.50 | 12.9 (46) | 2.1 - 4.1 | 9.6 - 15.6 | 0.95 | high |
| 2 | 104-190 | 1158 | 50.0 | 79.3 | 2.21 | 0.59 | 12.4 (45) | 2.5 - 10.1 | 15.7 - 17.4 | 0.93 | high |
| 3 | 191-278 | 1122 | 51.4 | 81.1 | 5.88 | 0.62 | 23.6 (85) | 1.2 - 1.8 | 7.4 - 11.0 | 0.89 | medium |
| 4 | 279-346 | 1180 | 49.2 | 78.3 | 3.18 | 0.54 | 17.5 (63) | 1.8 - 3.0 | 7.5 - 8.3 | 0.91 | medium-high |
| 5 | 347-419 | 1119 | 51.5 | 81.2 | 1.75 | 0.54 | 11.9 (43) | 2.2 - 6.9 | 13.8 - 23.0 | 0.92 | high |

## Shot 1 (frames 1-103)

Car fit very consistent (scale IQR 0.5%). Road descends about 6 deg through a ~60 deg left-hand bend; lake/valley to the right.

Camera speed 15.8 m/s. Road width 4.82 m. Walls: right h=1.2 m.

| f | cam x | cam y | cam z | yaw | pitch | car x | car y | car z | car yaw | cam over road | cam-car | car m/s |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 5.1 | 6.2 | -13.5 | -7.4 | -14.4 | 0.0 | 0.0 | 0.0 | 0.0 | 4.1 | 15.6 | 14 |
| 11 | 5.3 | 5.4 | -8.7 | -9.5 | -13.7 | -0.1 | -0.7 | 4.6 | -2.1 | 4.0 | 15.6 | 13 |
| 21 | 5.4 | 4.4 | -3.8 | -12.9 | -12.6 | -0.4 | -1.3 | 9.1 | -5.1 | 3.9 | 15.2 | 14 |
| 31 | 5.5 | 3.3 | 1.3 | -17.6 | -11.2 | -1.1 | -1.8 | 13.6 | -8.5 | 3.5 | 14.9 | 14 |
| 41 | 5.4 | 2.4 | 6.5 | -23.4 | -10.2 | -1.9 | -2.2 | 17.6 | -13.4 | 3.3 | 14.0 | 12 |
| 51 | 4.9 | 1.8 | 12.0 | -30.1 | -9.8 | -3.2 | -2.7 | 21.7 | -18.0 | 3.2 | 13.4 | 13 |
| 61 | 3.9 | 1.1 | 17.4 | -37.5 | -9.4 | -4.5 | -3.0 | 25.4 | -24.9 | 3.1 | 12.3 | 12 |
| 71 | 2.3 | 0.3 | 22.7 | -44.9 | -8.5 | -6.6 | -3.3 | 29.1 | -30.0 | 2.8 | 11.5 | 13 |
| 81 | 0.1 | -0.4 | 27.7 | -52.3 | -7.5 | -8.8 | -3.6 | 32.6 | -36.3 | 2.5 | 10.6 | 12 |
| 91 | -2.6 | -1.1 | 32.3 | -59.4 | -6.4 | -11.5 | -4.0 | 35.9 | -41.7 | 2.2 | 10.1 | 14 |
| 101 | -5.6 | -1.6 | 36.5 | -66.3 | -5.1 | -14.6 | -4.3 | 38.9 | -47.0 | 2.1 | 9.7 | 11 |
| 103 | -6.0 | -1.7 | 37.0 | -67.1 | -4.9 | -15.0 | -4.3 | 39.2 | -48.0 | 2.1 | 9.6 | 12 |

![shot 1](solve_shot1.png)

## Shot 2 (frames 104-190)

Best parallax. Crane-down while yawing left. Gravity is set from the lake shoreline (a 2.8 deg pitch correction over the camera-axis estimate). Downhill ~10 deg.

Camera speed 10.9 m/s. Road width 5.51 m. Walls: far_right h=1.4 m, near_left h=0.6 m.
Landmarks (x, z; height): tower_on_far_hill (-115, 466; 17.1 m); lake_tree (-9, 87; 11.6 m); arch_bridge (-52, 123; 2.4 m); boulder_left (-15, 6; 0.6 m).

| f | cam x | cam y | cam z | yaw | pitch | car x | car y | car z | car yaw | cam over road | cam-car | car m/s |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 104 | -10.2 | 11.4 | -8.1 | 13.4 | -29.4 | 0.0 | 0.0 | 0.0 | 0.0 | 10.1 | 17.3 | 9 |
| 114 | -8.4 | 10.1 | -7.5 | 5.6 | -27.2 | -0.4 | -0.9 | 2.8 | -13.0 | 8.8 | 17.1 | 8 |
| 124 | -6.9 | 8.6 | -6.5 | -1.5 | -24.6 | -1.5 | -1.4 | 5.3 | -21.9 | 7.5 | 16.4 | 9 |
| 134 | -5.6 | 7.0 | -4.9 | -8.0 | -21.9 | -3.1 | -2.0 | 8.0 | -30.3 | 6.2 | 16.0 | 10 |
| 144 | -4.8 | 5.4 | -2.9 | -13.9 | -19.1 | -5.1 | -2.5 | 10.8 | -33.2 | 5.0 | 15.8 | 11 |
| 154 | -4.7 | 3.8 | -0.3 | -18.9 | -16.5 | -7.6 | -3.2 | 13.9 | -34.8 | 3.9 | 16.1 | 14 |
| 164 | -5.9 | 2.2 | 2.8 | -22.3 | -14.3 | -10.6 | -4.1 | 18.1 | -36.3 | 3.2 | 17.2 | 16 |
| 174 | -8.6 | 0.8 | 6.6 | -23.5 | -13.0 | -13.9 | -5.1 | 22.1 | -36.9 | 3.0 | 17.4 | 17 |
| 184 | -12.4 | -0.5 | 11.0 | -23.6 | -12.3 | -17.3 | -6.0 | 26.4 | -37.5 | 2.7 | 17.1 | 15 |
| 190 | -14.8 | -1.2 | 13.8 | -23.5 | -12.2 | -19.4 | -6.5 | 28.6 | -37.5 | 2.5 | 16.4 | 15 |

![shot 2](solve_shot2.png)

## Shot 3 (frames 191-278)

Weakest: blur and rain leave few road features; road plane from photometric alignment. Scale about +/-10%, so speed and heights carry that too.

Camera speed 24.2 m/s. Road width 4.73 m. Walls: left h=1.0 m, left_far height n/a, right_far height n/a, right height n/a.
Landmarks (x, z; height): tower_on_far_hill (-68, 482; 21.5 m); road_sign (-4, 24; 0.9 m).

| f | cam x | cam y | cam z | yaw | pitch | car x | car y | car z | car yaw | cam over road | cam-car | car m/s |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 191 | -2.2 | 3.2 | -9.2 | 5.4 | -5.1 | 0.0 | 0.0 | 0.0 | 0.0 | 1.7 | 10.0 | 27 |
| 201 | -2.3 | 1.6 | -1.1 | 5.6 | -3.3 | 0.0 | -1.6 | 8.9 | 1.1 | 1.6 | 10.7 | 27 |
| 211 | -2.0 | 0.1 | 7.6 | 5.3 | -0.9 | 0.1 | -2.9 | 18.0 | 2.1 | 1.6 | 11.0 | 27 |
| 221 | -1.7 | -1.3 | 16.6 | 4.6 | 1.0 | 0.4 | -3.7 | 26.4 | 3.9 | 1.6 | 10.3 | 25 |
| 231 | -1.4 | -2.3 | 25.4 | 2.5 | 1.1 | 0.7 | -3.9 | 34.7 | 1.1 | 1.4 | 9.6 | 23 |
| 241 | -1.0 | -2.7 | 33.7 | -2.3 | 0.8 | 0.6 | -4.2 | 41.9 | 0.5 | 1.2 | 8.5 | 22 |
| 251 | -0.6 | -2.9 | 41.5 | -9.8 | 1.5 | 0.5 | -4.9 | 49.3 | 6.8 | 1.5 | 8.1 | 25 |
| 261 | -0.4 | -3.3 | 49.1 | -19.7 | 3.8 | -1.0 | -5.8 | 57.4 | -25.8 | 1.7 | 8.7 | 22 |
| 271 | -0.9 | -3.9 | 56.2 | -30.4 | 7.3 | -3.2 | -6.0 | 63.7 | -38.5 | 1.4 | 8.1 | 19 |
| 278 | -1.6 | -4.1 | 60.5 | -36.7 | 9.3 | -4.5 | -5.8 | 67.2 | -29.3 | 1.8 | 7.4 | 18 |

![shot 3](solve_shot3.png)

## Shot 4 (frames 279-346)

Focal fixed (forward motion). Road plane from photometric alignment. Scale about +/-6%. Downhill ~7 deg.

Camera speed 17.7 m/s. Road width 3.49 m. Walls: left h=0.6 m, right height n/a.
Landmarks (x, z; height): warning_sign (-6, 10; 1.2 m); gate_post (6, 26; 1.3 m); fence_post_a (31, 79; 3.7 m); fence_post_b (14, 22; 1.3 m).

| f | cam x | cam y | cam z | yaw | pitch | car x | car y | car z | car yaw | cam over road | cam-car | car m/s |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 279 | -0.1 | 2.4 | -7.9 | -6.4 | -5.3 | 0.0 | 0.0 | 0.0 | 0.0 | 1.8 | 8.2 | 19 |
| 289 | -0.5 | 2.1 | -1.4 | -7.3 | -6.6 | -0.9 | -0.6 | 6.0 | -5.7 | 2.0 | 7.9 | 18 |
| 299 | -0.9 | 1.7 | 4.8 | -8.3 | -7.8 | -1.7 | -1.3 | 12.0 | -8.7 | 2.0 | 7.8 | 17 |
| 309 | -1.2 | 1.2 | 10.5 | -9.3 | -8.9 | -2.4 | -1.9 | 17.3 | -9.7 | 2.0 | 7.6 | 16 |
| 319 | -1.6 | 0.7 | 15.8 | -10.0 | -10.0 | -3.1 | -2.6 | 22.4 | -10.1 | 2.2 | 7.5 | 17 |
| 329 | -2.1 | 0.1 | 21.4 | -10.5 | -10.8 | -3.8 | -3.4 | 28.0 | -9.8 | 2.5 | 7.7 | 17 |
| 339 | -2.7 | -0.7 | 27.1 | -10.8 | -11.5 | -4.6 | -4.4 | 33.9 | -8.8 | 3.0 | 7.9 | 19 |
| 346 | -3.2 | -1.3 | 31.4 | -11.1 | -11.8 | -5.1 | -5.1 | 38.5 | -7.5 | 3.0 | 8.3 | 19 |

![shot 4](solve_shot4.png)

## Shot 5 (frames 347-419)

Best constrained: telephone poles come out vertical within 0.2 deg and 8.2-8.4 m tall; drone-style crane up while pulling after the car.

Camera speed 9.0 m/s. Road width 5.06 m. Walls: left h=0.7 m.
Landmarks (x, z; height): pole_main_street_lamp (-4, 17; 8.4 m); pole_second (-9, 38; 8.2 m); house_right_chimney (1, 48; 7.1 m); house_near_left_chimney (-12, 11; 2.0 m); house_far_left_chimney (-25, 43; 6.7 m).

| f | cam x | cam y | cam z | yaw | pitch | car x | car y | car z | car yaw | cam over road | cam-car | car m/s |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 347 | -4.4 | 1.9 | -13.6 | 7.8 | 2.5 | 0.0 | 0.0 | 0.0 | 0.0 | 2.2 | 14.4 | 10 |
| 357 | -4.3 | 2.3 | -9.5 | 7.3 | 1.7 | -0.0 | 0.1 | 3.6 | 2.8 | 2.5 | 13.9 | 12 |
| 367 | -4.3 | 2.9 | -5.8 | 5.7 | 0.6 | 0.1 | 0.2 | 7.9 | 2.7 | 3.1 | 14.6 | 14 |
| 377 | -4.3 | 3.6 | -2.6 | 2.5 | -0.7 | 0.6 | 0.1 | 13.2 | -1.0 | 3.7 | 16.9 | 14 |
| 387 | -4.4 | 4.4 | 0.2 | -1.5 | -2.0 | 0.6 | 0.1 | 17.2 | -0.0 | 4.4 | 18.2 | 11 |
| 397 | -4.5 | 5.2 | 2.7 | -5.4 | -3.4 | 0.4 | 0.2 | 20.5 | 0.8 | 5.2 | 19.2 | 12 |
| 407 | -4.7 | 6.1 | 4.9 | -8.8 | -4.6 | 0.5 | 0.2 | 24.6 | -2.7 | 6.0 | 21.1 | 11 |
| 417 | -4.8 | 6.9 | 7.0 | -11.7 | -5.7 | 0.2 | 0.1 | 28.2 | -6.4 | 6.8 | 22.8 | 9 |
| 419 | -4.8 | 7.0 | 7.2 | -12.0 | -5.8 | 0.2 | 0.1 | 28.6 | -6.8 | 6.9 | 23.0 | 10 |

![shot 5](solve_shot5.png)

## Limits
- Road edges and wall lines come from hand-picked pixels lifted onto the road surface. Expect about 0.3 m near the car and several metres beyond 50 m.
- Distant scenery depth (hills, tower at ~500 m) is rough.
- Car IoU compares a coarse hatchback hull with the segmented car in every frame with a detection; car position is interpolated in frames 311, 347, 349, 351, 385.
