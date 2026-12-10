# Brick Builder

Build with shiny plastic bricks on a 20×20 stud baseplate in three.js. Later steps
turn any build into a **seed** string that a website can drop in as an animated hero background.

> Status: step 2 of 4 (builder + seeds). The hero player and the npm package come next.

## Run it

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173).

## Controls

The **Build** panel (left, or bottom on phones) holds bricks, plates and colors. The **Controls** bar (top) holds Settings, camera mode and the editing tools. **Settings** (gear) holds the control mode (Alpha / Beta), the **baseplate size** (default 20×20, no upper limit; it can't shrink below what your build needs, and big plates can get slow) and the selection outline switch. Your choices are remembered.

### Control modes

In both modes you **press and hold a brick (about half a second) to select it** before you can move it. You can keep holding and drag straight away. A selected brick lifts and floats, together with every brick stacked on it. Then drag it to move the whole stack, use Rotate, pick a color to repaint it, or press Delete to remove the stack. Tap it again, or tap empty space, to put it down. Dragging a brick that isn't selected just moves the camera.

- **AlphaControl**: pick a brick in the panel, then click the plate to place it, or quickly click a brick to stack on top of it (dragging it in works too).
- **BetaControl**: bricks only come in by dragging them from the panel onto the plate. A quick tap on a brick does nothing.

### Camera mode

Turn on **Camera** (or press C) and every drag only moves the camera, so you can't move a brick by accident while you look around.

### Shortcuts

| Action | Keyboard / mouse |
| --- | --- |
| Rotate | R |
| Camera mode | C |
| Delete | Delete / X (selected or hovered brick), or drag a brick onto the Build panel |
| Undo / redo | Ctrl+Z / Ctrl+Shift+Z |
| Deselect / cancel drag | Esc |
| Orbit / zoom / pan | Drag empty space / wheel / right-drag (one finger / pinch / two fingers on touch) |

Your build is autosaved in the browser.

## Seeds

Open **Share** in the Controls bar to get the seed for your build. It updates live as you build. You can also:

- **Copy seed**: copy it to the clipboard.
- **Load**: paste a seed (or JSON) to load a build. If it would replace bricks, it asks first.
- **Export JSON / Open file**: save or open a readable `.json` version.

A seed looks like `bb1.ABQEEAQICAAMCAgJAwAGCQoGJQACAgA`. It holds the plate size and every brick's type, color, position, rotation and build order. A 96-brick house on a 20×20 plate is about 240 characters, and it fits in an HTML attribute or a URL.

How it's packed (`src/core/seed.js`):

- `bb1.` prefix = format version 1. A future format gets a new prefix, so old seeds keep working.
- Every number is a variable-length integer: 1 byte up to 127, then 2 or 3 bytes. There's no upper limit on plate size or positions.
- The data is compressed (deflate) when that makes it shorter, then base64url-encoded, so it's safe in URLs and attributes.
- Brick types and colors are stored as indexes into append-only catalogs in `constants.js`. Only ever add to the end of those lists.

```js
import { encodeSeed, decodeSeed } from './src/core/seed.js';
const seed = await encodeSeed({ size: 20, bricks: [{ t: 4, c: 4, x: 8, z: 8, y: 0, r: 0 }] });
const build = await decodeSeed(seed); // { size, bricks }
```

### Safety with seeds from other people

Seeds and JSON are fully decoded and checked **before anything is drawn**:

- **Impossible builds are always refused**, with a plain error. That means a plate over 4096×4096, more than 200,000 bricks, absurd heights, or seeds that unpack to more than 16 MB (decompression bombs).
- **Heavy but possible builds** (plate over 1000×1000 or more than 20,000 bricks) show a warning in the builder, and only load after you press **Load anyway**. Settings asks the same way before setting a plate over 1000.
- **Autosaves are checked the same way**, so a broken or tampered save can't break the page.

Limits live in `LIMITS` in `src/core/seed.js`.

Run the seed tests with `npm test`.

## Hero player (`<brick-hero>`)

Plays a seed as an animated background: bricks drop in bottom layer first, the camera slowly
orbits, and with `loop` the build comes apart and starts again. Visitors only watch; the page
scrolls normally over it. Try it with **Share → Preview as hero**, or open `hero.html`.

```html
<script type="module" src="/src/player/brick-hero.js"></script>

<brick-hero seed="bb1.…" loop orbit="6" style="position:absolute; inset:0"></brick-hero>
```

| Attribute | Default | What it does |
|---|---|---|
| `seed` | | the build to play (change it to play another) |
| `duration` | `6` | seconds for the whole build animation |
| `speed` | | bricks per second (overrides `duration`) |
| `loop` | off | build, hold, take apart, build again |
| `hold` | `3` | seconds to show the finished build before looping |
| `orbit` | `6` | camera orbit in degrees per second, `0` = still |
| `angle` | `30` | camera height in degrees |
| `frame` | `build` | `build` zooms to the bricks, `plate` shows the whole baseplate |
| `background` | `studio` | `studio` (soft white room) or `transparent` (your page shows through) |
| `baseplate` | shown | `hide` shows only the bricks |
| `quality` | `auto` | `high`, `medium` or `low` |
| `interactive` | off | let visitors drag to orbit and zoom |
| `allow-heavy` | off | play seeds over the warning limits (plates over 1000×1000, over 20,000 bricks) |
| `paused` | off | start paused |

Events: `ready`, `built`, `error` (`event.detail.message`). Methods: `play()`, `pause()`, `restart()`.

It creates nothing until it scrolls near the screen, stops rendering when off screen or in a
hidden tab, and shows the finished build with no movement for visitors who prefer reduced motion.
Heavy seeds are refused (with an `error` event) unless you add `allow-heavy`, since visitors
can't be asked; impossible seeds are always refused.

## Code layout

```
src/
  core/        shared by the builder and the hero player
    constants.js   dimensions, brick catalog, color palette (order = seed format, append only)
    geometry.js    brick + stud geometry (cached per size)
    materials.js   glossy ABS plastic material
    stage.js       renderer, soft white studio, overhead softbox lighting, baseplate, camera
    seed.js        seed + JSON encode/decode and validation
  builder/
    builder.js     placement, stacking, drag/move/delete, undo, autosave
    ui.js          build panel, controls bar, settings
    share.js       Share popover (seed, load, JSON)
    style.css
  player/
    brick-hero.js  the <brick-hero> web component
  main.js          builder page (index.html)
hero.html          hero demo page
test/
  seed.test.mjs    round-trip and error tests (npm test)
```

## License

MIT
