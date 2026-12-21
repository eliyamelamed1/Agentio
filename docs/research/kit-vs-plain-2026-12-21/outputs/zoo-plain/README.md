# Mini Zoo

A small 3D zoo built with [three.js](https://threejs.org/) as a single page (`index.html`).
Everything is drawn from primitives: a grassy loop of dirt path, three fenced enclosures
with a fox, a penguin and an elephant, wooden signs, and lamps that come on at night.

## Run it

The page loads three.js from `node_modules`, so install once and serve the folder over HTTP
(browsers refuse ES modules from `file://`):

```sh
npm install
npx serve .          # or: python3 -m http.server 8000
```

Then open the printed address (for example http://localhost:3000 or http://localhost:8000).

## Controls

| Action | Mouse / trackpad | Touch |
| --- | --- | --- |
| Orbit | drag | one-finger drag |
| Zoom | scroll | pinch |
| Meet an animal | click it, or use the Fox / Penguin / Elephant buttons | tap it |
| Back to overview | Back button or **Escape** | Back button |
| Day / night | toggle button, top right | tap |

Clicking an animal flies the camera to a close view and opens an info card with its
habitat, diet and a fun fact.

## Files

- `index.html` - the whole app: scene, animals, UI, and the render loop.
- `package.json` - declares the `three` dependency.
- `node_modules/three/` - three.js, loaded through an import map (no CDN, no build step).

## Notes

- Target: 60 fps on a laptop. The scene uses shared geometries and materials, shadow
  maps at 2048 px, and no per-frame allocations.
- The layout works from 360 px wide phones up to large desktop screens.
