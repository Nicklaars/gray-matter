# Gray Matter

A first-person portal puzzle game that runs in your browser. Two portals, one brain, 25 test chambers.

![A light bridge sent through a portal and across a goo pit](docs/bridge.jpg)

## Play

**[Play in your browser](https://nicklaars.github.io/gray-matter/)**

- Or download `gray-matter.html` from the [latest release](../../releases/latest) and double-click it.
- Or run it from source with Node: `node tools/serve.mjs`, then open http://localhost:8123.

You need a keyboard, a mouse and a browser with WebGL 2 (current Chrome, Edge or Firefox).

## Controls

| Action | Default |
| --- | --- |
| Move | W A S D |
| Jump | Space |
| Fire portal A / B | Left / right click |
| Pick up, drop, press | E |
| Zoom | Hold Z |
| Restart chamber | R |
| Pause | Esc |

Everything except Pause can be rebound under **Settings > Controls**. The pause menu also has a hint for each chamber.

## What's in it

- Momentum-preserving portals on walls, floors and ceilings, with portals visible inside portals
- Cubes, buttons, timers, lasers, lens cubes, light bridges, launch plates, lifts, grates and portal-wiping fields
- Four quality presets plus individual graphics settings. Ultra adds 125% supersampling, 8x MSAA, full ray-traced reflections and nine levels of portal depth. Adaptive resolution lowers the resolution if the frame rate drops.
- Progress, best times and settings saved in your browser

![A lens cube bending a laser into a receiver](docs/lens.jpg)

## How it works

There are no dependencies and no asset files. Models, textures and sounds are generated in code.

| File | Job |
| --- | --- |
| `js/sim.js` | Deterministic physics and puzzle logic, no browser code |
| `js/levels.js` | The 25 chambers |
| `js/bake.js` | Area lights, two bounces and ambient occlusion, baked when a chamber loads |
| `js/render.js`, `js/shaders.js` | WebGL 2 renderer with stencil-buffer portal recursion |
| `js/scene.js`, `js/models.js`, `js/textures.js`, `js/audio.js` | Visuals and sound |
| `js/main.js`, `js/ui.js`, `js/settings.js` | Game loop, menus and settings |

`node tests/solve.mjs` has a bot play every chamber with the same inputs a player has, and fails if any chamber cannot be finished. It contains solutions, so it also contains spoilers.

`node tools/bundle.mjs` builds the single-file version into `dist/`.

This is an original fan-made game inspired by Valve's *Portal*. It is not affiliated with Valve and uses none of its assets.
