# Asteroids

A faithful clone of the 1979 arcade classic **Asteroids**, built as an
HTML5 Canvas game and packaged as a native iPhone app with
[Capacitor](https://capacitorjs.com). Vector line-art graphics, momentum-based
flight with screen wrapping, splitting asteroids, flying saucers, an
accelerating heartbeat soundtrack, and on-screen touch controls.

## Run in the browser (fast dev loop)

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # type-check + production build into dist/
npm run preview   # serve the production build on :4173
```

Open it on a phone over the network (or a tunnel) to test the touch
controls before building the native app.

## Build the iPhone app

```bash
npm run ios        # build web, sync into ios/, open Xcode
```

Then in Xcode: select your device / simulator and press Run. To install on a
physical iPhone you'll need to set a Signing Team under
**Signing & Capabilities** (a free Apple ID works for on-device dev builds).

First-time native setup (already wired into `npm run ios`, but for reference):

```bash
npx cap add ios    # one-time: create the ios/ Xcode project
npm run ios:sync   # build + copy web assets + pod install
```

## Controls

| Action | Touch | Keyboard |
| --- | --- | --- |
| Rotate | ◀ / ▶ pads (bottom-left) | ← / → (or A / D) |
| Thrust | ▲ pad (bottom-right) | ↑ (or W) |
| Fire | FIRE pad | Space |
| Hyperspace (warp) | WARP pad | Shift / H |
| Start / restart | tap | Enter |

## Scoring

| Target | Points |
| --- | --- |
| Large asteroid | 20 |
| Medium asteroid | 50 |
| Small asteroid | 100 |
| Large saucer | 200 |
| Small saucer (aims at you) | 1000 |

Extra life every 10,000 points. High score is saved in `localStorage`.

## Project layout

```
src/
  main.ts      bootstrap: canvas sizing (HiDPI + safe-area), RAF loop
  game.ts      state machine, waves, scoring, collisions, HUD
  entities.ts  Ship, Asteroid, Bullet, Saucer, Particle + vector rendering
  input.ts     touch buttons + keyboard, multi-touch hit-testing
  audio.ts     synthesized Web Audio sound effects (no asset files)
  utils.ts     math / wrap helpers
```
