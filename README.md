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

Every picture is a frame drawn by the game.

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

With `--frames <folder>` (or the `MOCKUP_FRAMES` variable) pointing at the reference video's frames
(`f_0001.jpg` and so on), it also writes `shots/film_compare.mp4` (reference on the left) and prints
the mean colour difference of each shot.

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
the film, `?nosave=1` neither reads nor writes saved data, `?rs=0.8` fixes the drawing resolution.
