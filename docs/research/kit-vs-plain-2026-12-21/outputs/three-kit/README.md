# Low-poly fox (three.js)

A single-page, low-poly 3D fox built from primitives and groups, with soft shadows, an idle animation and hand-written orbit controls. No build step and no CDN.

## Run

```bash
npm install
npx serve .            # or: python3 -m http.server 8000
```

Then open the printed address (for example http://localhost:8000). ES modules do not load from `file://`, so a local server is needed.

## Controls

- Mouse: drag to orbit, scroll to zoom.
- Touch: drag to orbit, pinch to zoom.

## Idle animation

- Breathing: the body swells slightly.
- Head: turns slowly left and right, with a small nod.
- Ears: twitch.
- Tail: sways, with each segment lagging the one before.
- Eyes: blink at random intervals.

## Files

- `index.html`: the whole page. The scene, the fox and the controls live in one module script.
- `node_modules/three`: loaded through the import map in `index.html`.
