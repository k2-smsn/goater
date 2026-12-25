# Goater

A short 3D horror game for the browser. A shepherd searches a field at night for a goat that will not move, while something on all fours searches the same field for the shepherd. The flashlight is the only thing that gets the goat home, and also what gives the shepherd away.

![The shepherd wakes a goat with the flashlight](docs/goat.jpg)

| The barn                                                                  | The field                                                          | The monster                                                           |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------- |
| ![The shepherd beside a raised wooden barn with a lantern](docs/barn.jpg) | ![The beam of the flashlight over grass and rocks](docs/field.jpg) | ![The monster stands up in the light with red eyes](docs/monster.jpg) |

Goater is written in TypeScript with [Three.js](https://threejs.org), the only library in the finished game. All models, textures and shaders are made in code. The only files that are not are the sound recordings.

## The game

1. **Search** for the goat in the dark. It bleats when the shepherd is near, and its eyes shine.
2. **Wake** it by keeping the light on it until the bar above it is full.
3. **Lead** it home. An awake goat walks to the middle of the light, and freezes again without it.
4. **Hide** when the monster comes. It follows the light, so the way out is to turn it off, go another way and crouch in tall grass.

The night is won when the shepherd and all goats are at the barn. Every night adds something:

| Night    | What is new                                                     |
| -------- | --------------------------------------------------------------- |
| 1        | One goat, a small field and a monster with dull senses          |
| 2        | A larger field and sharper senses                               |
| 3        | A second goat                                                   |
| 4        | The monster pretends to be a goat, and looks into hiding places |
| 5        | The battery runs out, and charges at the barn                   |
| 6        | A larger field                                                  |
| 7 and up | A third goat, and a monster that gets faster                    |

| Key        | Action                                        |
| ---------- | --------------------------------------------- |
| W A S D    | Walk                                          |
| Mouse      | Look around                                   |
| Click or F | Flashlight on and off                         |
| Shift      | Hold to run                                   |
| Space or C | Hold Space to crouch, or press C to stay down |
| Esc        | Pause                                         |

On touch screens, two thumb sticks and three buttons take the place of the keys.

## Running it

Node 24 or newer is needed, because the tools run TypeScript directly.

```sh
npm install
npm run dev
```

| Command           | What it does                                        |
| ----------------- | --------------------------------------------------- |
| `npm run dev`     | Starts the game on this computer                    |
| `npm run check`   | Runs the linter, the types, the tests and the build |
| `npm test`        | Runs the tests                                      |
| `npm run format`  | Lays out all files the same way                     |
| `npm run build`   | Writes the finished game to `dist`                  |
| `npm run preview` | Serves the finished game from `dist`                |

## How it is built

The rules of the game know nothing about graphics, sound or the browser. Picture and sound only read them, and do not know each other. `tests/layers.test.ts` fails when a file uses a part it should not know.

```mermaid
flowchart TD
  game[game.ts] --> ui & render & audio & sim
  ui --> render & sim
  render --> sim
  audio --> sim
```

| Place               | What is there                                              |
| ------------------- | ---------------------------------------------------------- |
| `src/game.ts`       | The loop, and the connection between all parts             |
| `src/config.ts`     | Every number that shapes how the game plays                |
| `src/sim`           | The rules: player, goats, monster, light and sight         |
| `src/sim/layout`    | How a field is made from a seed and a night                |
| `src/render`        | The camera, the view and what all bodies share             |
| `src/render/bodies` | The shepherd, the goats and the monster, and how they move |
| `src/render/land`   | Ground, grass, trees, rocks, the wall and the barn         |
| `src/render/light`  | The night, the flashlight and what each place can see      |
| `src/audio`         | Recorded and generated sounds, and where they come from    |
| `src/ui`            | Menus, hints, captions and touch controls                  |
| `tests`             | Tests, in the same folders as the code                     |
| `tools`             | A bot that plays the game, and tools that measure it       |

### Rules that can be repeated

The rules advance in steps of 1/60 second, whatever the frame rate is, and the picture blends between two steps. All luck comes from a generator with a seed, so the same seed, night and input always give the same result. Tests use this to play whole nights without a browser.

### Light without lights

The scene has no light objects and no shadow maps. For every frame, `sightFan.ts` works out how far light and sight reach in 512 directions around the shepherd, past rocks and through grass. All materials read this small table in one shared piece of shader code, so the ground, the grass and the bodies are lit and hidden in the same way.

### Few draw calls

Grass, trees and rocks are drawn as many copies of one shape, and only where they reach into the picture. Each body is one skin with up to 20 joints. A frame takes at most about 70 draw calls. At 1920 x 1080 and medium quality, it takes 9 to 12 ms on an Intel UHD 630, which is a graphics chip inside the processor. When frames take too long, the resolution goes down by itself.

### Bodies that walk

The movements are worked out in code as well. The foot on the ground stays where it is, the hips move over it, and the knees follow from both. Springs carry the arms, the clothes and the upper body.

### A closed page

The finished page has a content security policy that only allows its own files. It sends nothing anywhere. Saved progress is checked when it is read, so a damaged save cannot stop the game.

## Tools

The browser tools need an installed Chrome and `npm run dev` in another terminal. `GOATER_URL` sets another address.

| Command                                 | What it does                                                     |
| --------------------------------------- | ---------------------------------------------------------------- |
| `node tools/balance.ts 1 1 100`         | Plays 100 first nights without graphics and prints how they went |
| `node tools/playNight.ts 4 1 careful 2` | Plays a night in Chrome with real keys and mouse                 |
| `node tools/measure.ts`                 | Measures what a frame costs in different places                  |

F3 opens an overlay with the frame time and the state of the monster. `?debug` in the address unlocks more switches, which are described in `src/options.ts`.

## Credits

The recordings come from [Freesound](https://freesound.org). [CREDITS.md](CREDITS.md) lists every one with its author and licence, and so does the title screen of the game.
