# Low-poly fox (three.js)

A single-file, low-poly fox rendered with [three.js](https://threejs.org/). It is built only from
primitives (icosahedrons, cones, cylinders) grouped into body, head, snout, ears, legs, a bushy tail
and eyes. There is no build step and no CDN: the page loads three.js from `node_modules`.

## Run it

```sh
npm install                 # installs three into ./node_modules
python3 -m http.server 8000 # or any static server from this folder
```

Then open <http://localhost:8000/index.html>.

Opening `index.html` straight from the file system (`file://`) will not work, because browsers block
ES module imports from `file://` URLs. Serve the folder over HTTP.

## What's in it

- **Model:** a fox assembled from groups: torso, chest bib, neck, head (skull, cream cheeks,
  muzzle, nose), two ears with inner cones, two eyes with glints, four legs with dark socks and feet,
  and a three-part tail with a cream tip.
- **Lighting and shadows:** a hemisphere light for sky fill and a warm directional sun with soft
  PCF shadows on a ground disc. The sky is a gradient background, and fog blends the ground into the
  horizon.
- **Idle animation:** breathing (a scale pulse on the torso and head group), a slow head turn with a
  small nod, ear twitches, a tail that sways with a lagging tip, and a blink every 2.5 to 6 seconds.
- **Camera controls:** `OrbitControls` from `three/addons`. Drag to orbit, scroll or pinch to zoom.
  Panning is disabled, and the camera cannot go below the ground.
- **Responsive:** a resize handler sets the renderer size, widens the field of view on portrait
  screens, and dollies the camera back when the fox would otherwise be cropped. It renders at 360px
  and 1440px wide with no horizontal scroll.

## Files

- `index.html`: the whole app (markup, styles, import map and script).
- `package.json`: declares the `three` dependency.
- `node_modules/three`: installed by `npm install`.

## Testing

The page was tested in headless Chromium with Playwright at 360×740 (touch) and 1440×900. The checks
covered: the canvas fills the viewport, there is no horizontal scroll, the scene renders, the idle
animation changes frames, mouse drag and touch swipe orbit the camera, wheel zoom works, the resize
handler resizes the canvas, and there are no console errors or failed requests.
