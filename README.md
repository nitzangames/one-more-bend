# One More Bend

**Play it in the browser:** [nitzan.games](https://nitzan.games/play/one-more-bend) or [Harmony](https://playharmony.ai/games/07bbffd0/One-More-Bend), on a computer or a phone.

A rally drive over wet highland gravel that never ends, in plain WebGL2. No libraries, no build
step and no asset files: the landscape, the car, the weather and every sound are made by the code.

![A rally car on a wet road into a misty village at sunrise](docs/images/village-sunrise.jpg)

| | |
| --- | --- |
| ![A bend above a lake at dawn](docs/images/lakeside-dawn.jpg) | ![The road winding down to a bridge and up the far hill](docs/images/valley-bridge.jpg) |
| ![Lightning over a stone bridge](docs/images/storm-bridge.jpg) | ![Rain and lightning on the ridge road](docs/images/rain-ridge.jpg) |
| ![A lakeside bend on the endless road](docs/images/endless-lake.jpg) | ![Storm light on the endless road](docs/images/endless-storm.jpg) |

Every picture is a frame drawn by the game. [How to get this look](#how-to-get-this-look) explains how
it is made and what to ask an AI agent for.

## Run

    npm start

then open http://127.0.0.1:8080. You need Node 18 or newer and a browser with WebGL2.

The car drives itself until you take the wheel. Sound starts with your first key press or click.

## Controls

| Key | Gamepad | What it does |
| --- | --- | --- |
| Up, W | right trigger | drive |
| Down, S | left trigger | brake, then reverse |
| Left and right, A and D | left stick | steer |
| Space | A | handbrake |
| C | Y | camera: cinematic, chase, bonnet |
| P | | autopilot |
| R | | put the car back on the road |
| H | | distance, speed and world number |
| M | | sound off and on |
| F | | play the film |
| V | | record a video (press again to save it) |
| U | | full screen on and off |
| Esc | Start | menu |

The menu also sets picture quality, volume, a frame rate (FPS) counter, the world number and full screen. It works with keyboard,
mouse, gamepad or a finger.

On a touch screen the left thumb steers on the pad at the bottom left. At the bottom right are Drive,
Brake (held on, it reverses) and Hand brake, and a thumb may slide from one to the next. Camera and
Menu are at the top right. All of them work at the same time.

The game remembers your place, your distances and your settings. Quality "Auto" lowers the drawing
resolution on a slower machine to keep 60 frames a second.

## The film

F plays a short five shot film in the browser. To render it to a video file you also need ffmpeg and
Google Chrome, and Puppeteer installed globally.

    node tools/film.mjs                     shots/film.mp4, 1920x1080, 30 fps, with sound
    node tools/film.mjs --smooth60          a true 60 fps version
    node tools/film.mjs --from 100 --to 200 part of it
    node tools/film.mjs --size 1280x720     another size
    node tools/film.mjs --quality high      drawn at twice the size, then scaled down; saves stills
    node tools/film.mjs --check             compare with the previous run, frame by frame
    node tools/preview.mjs                  the film as a silent 1 MB clip for the game's Harmony page

With `--frames <folder>` (or the `MOCKUP_FRAMES` variable) pointing at the reference video's frames
(`f_0001.jpg` and so on), it also writes `shots/film_compare.mp4` (reference on the left) and prints
the mean colour difference of each shot.

## How to get this look

There is no trick shader here. The look comes from many plain layers, all lit by the same sun and all
sitting in the same air. This is one bend of the endless road, built up a layer at a time:

| | |
| --- | --- |
| ![Bare hills, a road, a lake, a car and the sky](docs/images/how/1-land.jpg)<br>**1. Land, road, water, sky.** Shapes and base materials only. | ![The same bend with trees, bushes and a stone wall](docs/images/how/2-things.jpg)<br>**2. Trees and walls.** They give the scene its size. |
| ![The same bend with tall golden grass](docs/images/how/3-grass.jpg)<br>**3. Grass.** The biggest single step. It also hides every hard edge where things meet the ground. | ![The same bend with sun shadows](docs/images/how/4-shadow.jpg)<br>**4. Sun shadows.** The verge goes dark, so the lit grass glows. |
| ![The same bend with mist in the valley](docs/images/how/5-air.jpg)<br>**5. Air.** Haze and mist push the hills back and join land to sky. | ![The finished picture with spray and motion blur](docs/images/how/6-lens.jpg)<br>**6. The lens.** Spray, motion blur, glow and colour grading. |

The same place in the other four moods. Only one table of numbers changes:

| | |
| --- | --- |
| ![Dawn](docs/images/how/mood-dawn.jpg)<br>Dawn | ![Grey daylight](docs/images/how/mood-grey.jpg)<br>Grey |
| ![Storm](docs/images/how/mood-storm.jpg)<br>Storm | ![Rain](docs/images/how/mood-rain.jpg)<br>Rain |

### How each part is made

Everything is triangles and shaders. There are no photos, scans, model files or Gaussian splats.

**Light and mood** (`src/moods.js`, `src/board/glsl/lighting.js`)
- A mood is a row of 95 numbers: sun height and colour, sky, clouds, fog, mist, rain, wetness, wind,
  plant colours and the final grade. As you drive, one row blends into the next.
- The sun stays low, 11 to 28 degrees up. Low sun gives long shadows and light through the grass.
- Two lighting functions shade everything, one for solid things and one for leaves and grass, with the
  same sun, sky and shadows. So nothing looks pasted in. The sky that is drawn is also the sky that
  lights the ground and shows in wet surfaces.
- Pools of sun, dark hollows and bare earth are placed by hand as soft ellipses (`src/logic/paint.js`).
  Uneven light is much of what makes a landscape look real.

**Air** (`src/board/glsl/fog.js`)
- Several kinds of fog work together: haze with distance, height fog, four thin sheets of mist in the
  valleys, and patches close to the ground.
- It is marched in 28 steps per ray at half resolution, and it is brighter towards the sun.
- The foreground is kept clear on purpose. Fog everywhere only looks grey.

**Land** (`src/logic/terrain.js`, `src/board/glsl/terrain.js`)
- The ground is a height field made from noise plus placed hills, ridges and lake basins, with the road
  pressed into it. It is drawn as eight nested grids, finest near the camera.
- Ten authored kinds of place (village, moor, hairpins, lakeside and so on) are varied and joined up
  without end (`src/recipes.js`).
- Twelve materials, such as turf, gravel, bark and slate, are generated on the graphics chip at load.

**Road** (`src/board/glsl/road.js`)
- Tarmac, mud, ruts, cracks and puddles are worked out for each pixel and stretched along the
  direction of travel.
- Wetness does the most work. Water fills the ruts first, lies in broken patches, and mirrors the sky,
  the car and its lamps.

**Grass and flowers** (`src/board/grass.js`, `src/board/glsl/grass.js`)
- Up to about 500 separate blades per square metre near the camera, then clumps on small cards, then
  only the ground.
- The ground is coloured by the same rule that grows the plants, so the change does not show.
- Plants grow in gradually with distance and never switch on.

**Trees** (`src/board/treeMesh.js`, `src/board/impostors.js`)
- Six kinds of tree and bush in fifteen shapes: tube trunks and limbs carrying small cards of leaves.
- Leaves are lit as if they were part of one round crown, not as flat cards. This is the fix for
  trees that look like paper.
- Far trees are flat pictures the game takes of its own trees at load.

**Walls** (`src/board/walls.js`)
- Near walls are built of separate stones, each pushed out of shape a little and set unevenly. Far away
  they become a textured strip.

**Water** (`src/board/water.js`)
- Lakes mirror the land and trees, drawn upside down at half resolution and broken up by wind ripples.

**Car** (`src/board/carMesh.js`, `src/board/carLivery.js`)
- About 17,000 triangles made by code, with the paintwork and lettering drawn on a canvas. Dirt, rain
  beads and a contact shadow under it make it belong to the road.

**The lens** (`src/board/post.js`, `src/board/fx.js`)
- Edges are smoothed over several frames. Then come motion blur, spray, rain, bloom and grading.
- The grade is light: a little exposure, contrast, warmth and colour strength for each mood, and a soft
  roll-off for the brightest tones only. A strong filter over a weak picture does not help.

**Speed.** Detail falls with distance everywhere, plant positions are computed and never stored, and
fog, reflections and contact shading are drawn at half size. Phones get smaller numbers in the same tables.

To take the layers apart yourself, run the game locally and add these to the address:

    ?s=9052&v=18&seed=3&mood=rain          one place in one mood: dawn, grey, storm, rain or sunrise
    &hide=fog,grade                        leave layers out: walls, props, trees, grass, terrain, road, car,
                                           water, sky, shadow, fog, grade, fx, blur, taa

### What to ask an AI agent

This game was made with Claude Code. It began with a short request: a reference video, "as close to
this as possible", all art made by code, look at every frame, and a road that never ends. The first
version was recognisable but rough. The quality came from what followed: measuring, comparing side by
side, and improving one scene at a time.

What made the difference:

1. **Give a reference.** A video or a few pictures say more than "atmospheric" or "realistic".
2. **Have it measured, not described.** Ask for the camera, horizon, colours and light in numbers.
3. **Make the agent look at its own pictures.** It needs a tool that renders a fixed view to a file.
   Without one it is working blind.
4. **Compare side by side** at the same frame and size, with a colour difference for each scene.
5. **One scene or one layer at a time.** "Make it look better" gets small changes everywhere.
6. **Set limits**: frame rate, resolution, no asset files, no libraries.
7. **Ask what is still wrong.** Then make the weakest thing the next job.
8. **Report faults by place.** "Something sticks out of the back left of the roof" was fixed at once.

The prompts below are distilled from that work. They have not been run word for word from an empty
folder, so expect to adjust them. Replace the parts in `<angle brackets>`.

**To start**

```text
Build <an atmospheric driving game> in plain JavaScript and WebGL2. No libraries, no engine, no asset
files: every mesh, texture and sound is made by code. The reference is <path to video or pictures>.
Match it as closely as you can.

Before writing any rendering code:
- Go through every frame of the reference. For each shot write down the camera height, angle and field
  of view, the horizon, where the main objects are, the sun's direction and height, the colours of the
  sky, land, road and haze, and what moves.
- Build a tool that renders the game at a fixed place, camera and time to an image file, and a second
  tool that puts that image beside the matching reference frame. Use both after every visual change and
  look at the results yourself.

Then build in this order, checking pictures at each step: terrain and road, sky and sun, one shared
lighting function, fog, trees and walls, grass, water, the main object, weather, and last motion blur,
bloom and colour grading.

Keep every look setting (sun, sky, fog, wetness, plant colours, grade) in one table per mood, so a new
mood is new numbers and not new code. Target <60 fps at 1920x1080 on my computer>, and measure it.
Tell me plainly what does not match yet.
```

**The look, in words the agent can build**

```text
The look I want:
- Low sun, 10 to 30 degrees up, from the side or ahead, with light coming through grass and leaves.
- Depth from air: clear foreground, haze that grows with distance and takes the colour of the sky, thin
  sheets of mist in the valleys, brighter towards the sun.
- Uneven light: cloud shadows, pools of sun and dark hollows. Never flat light over a whole hill.
- Wet ground: water in the ruts and in broken puddles that mirror the sky.
- Dense grass of separate blades near the camera that fades into ground of the same colour, with no
  visible line and nothing popping in.
- Leaves lit as one rounded crown, not as flat cards.
- Nothing perfectly clean, straight, evenly spaced or evenly coloured.
- Muted, natural colours. Do not hide a weak picture behind bloom, a filter or thick fog.
```

**To improve one scene**

```text
Work only on <scene>. Render it at <frames or places> beside the reference. List the ten most visible
differences, largest first, and say for each whether the cause is shape, material, light, air or
grading. Fix them in that order, not from the grade backwards. After each fix, render again, look, and
undo it if it did not help. Give me the colour difference before and after, check that the other scenes
did not change, and list what still differs.
```

**To find the weakest layer**

```text
Add a switch that leaves out each layer: grass, trees, walls, shadows, fog, grading, effects, blur. Render one
view with the layers added back one at a time. Look at every step. Which layer adds the least, and
which one looks wrong even by itself? Fix that one first.
```

**When things pop in**

```text
While driving, <flowers> appear suddenly close to the car. Do not guess: drive a fixed stretch at
<100 km/h>, compare neighbouring frames, and count the pixels that change suddenly, near and far. Find
which objects cause it. Make them start further away, where they are only a few pixels tall, and grow
in gradually. Measure again, and give me the cost per frame.
```

**For speed and phones**

```text
Measure the time each drawing pass takes. Reduce the most expensive one first, starting with what cannot
be seen at that distance or size. Keep the picture the same at full quality and prove it with before and
after images. For phones, use the same code with a smaller table of numbers.
```

**Before you call it done**

```text
Have a fresh agent that did not write this code review it. Give it the reference, the renders and the
code, but not your opinion. Ask it for the faults a player would notice first. Fix those, run all the
tests, then tell me what is still weaker than the reference and what you could not test.
```

This game is not a perfect match either. Its weakest scene is still the storm bridge, where the hill is
too even in colour and too flat, and the mist at sunrise has fewer layers than the reference.

## Pictures

    node tools/screens.mjs                  takes the pictures above again (needs Chrome and Puppeteer)

## Tests

    npm test

## Layout

    index.html          the page
    src/main.js         the only frame loop: input, tick, draw
    src/shell.js        saving, interface, sound and recording around the game
    src/export.js       the offline side of tools/film.mjs
    src/balance.js      every fixed number and table, checked at start
    src/gameData.js     every number that changes, allocated once
    src/logic/          the rules: road, car, camera, film, weather, menu, quality, saved data
    src/board/          what you see and press: WebGL drawing, interface, input, audio, recording
    src/audio/          the sound synthesiser, also used by the offline render and the tests
    src/film.js         the film's camera and car data (made by tools/buildfilm.mjs)
    tools/              local server, screenshots, film render, measuring tools
    test/               tests of the logic
    docs/, plans/       reference measurements and the design

Logic functions are the only writers of the game data. Drawing and sound only read it, and input
only stages key presses for the logic to take.

## Page options

Add to the address: `?seed=12` picks a world, `?film=120` shows one film frame, `?film=play` plays
the film, `?mood=` and `?hide=` take the picture apart (see [How to get this look](#how-to-get-this-look)),
`?nosave=1` neither reads nor writes saved data, `?rs=0.8` fixes the drawing resolution.
