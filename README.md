# Brick Builder

Build with shiny plastic bricks on a stud baseplate in three.js, save the build as a short
**seed** string, and drop it into any website as an animated hero background with one tag:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/brick-builder@0.2/dist/brick-hero.standalone.js"></script>

<brick-hero seed="bb1.AAwDEAQDAwAMCAMDAwAGBAQG" loop></brick-hero>
```

## Run the builder

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173). That's the landing page; the
builder is at `/builder.html`. Build something, open **Share**, and copy the seed.

`builder.html#seed=bb1.…` opens a seed straight in the builder (it asks first if you already
have bricks on the plate). The seed stays in the URL hash, so it never reaches a server.

### Host the website

`npm run build:site` writes a static site to `build/site/`: the landing page (`index.html`),
the builder (`builder.html`) and the hero demo (`hero.html`). All links are relative, so it
works from any folder.

- **GitHub Pages:** publish `build/site/` (for example with the `actions/deploy-pages` action).
- **Netlify / Vercel:** build command `npm run build:site`, output folder `build/site`.

## Use the hero on your site

**With a bundler (Vite, webpack, Next.js, …)**, install it next to three.js, so your page loads
three.js only once:

```bash
npm install brick-builder three
```

```js
import 'brick-builder';                                   // registers <brick-hero>
import { decodeSeed, encodeSeed } from 'brick-builder/seed'; // optional: work with seeds in code
```

**Without a build step**, load the standalone file (three.js is bundled in, ~157 kB gzipped)
from a CDN or copy it from `dist/` to your own server:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/brick-builder@0.2/dist/brick-hero.standalone.js"></script>
```

Then put the tag where the background goes. It fills its parent, so give the parent a size:

```html
<section style="position:relative; height:100vh">
  <brick-hero seed="bb1.…" loop style="position:absolute; inset:0"></brick-hero>
  <h1 style="position:relative">Your headline</h1>
</section>
```

It's a standard web component, so it works the same in React, Vue, Svelte or plain HTML
(in React 19 pass attributes as usual: `<brick-hero seed={seed} loop="" />`). Load it in the
browser only (for Next.js, import it inside a client component or `useEffect`). TypeScript
types are included.

## Controls

The **Build** panel (left, or bottom on phones) holds bricks, plates, tiles, ramps and colors. **Tiles** are flat plates with a smooth top and **ramps** are sloped wedges (shallow or steep; Rotate turns which way they face). Neither has studs: a part can lean on or overhang them, but it needs at least one stud under it, so nothing can rest on tiles or ramps alone. They sit on studs like any brick. The **Controls** bar (top) holds Settings, camera mode and the editing tools. **Settings** (gear) holds the control mode (Beta by default, or Alpha; your pick is remembered), the **baseplate size** (default 20×20, no upper limit; it can't shrink below what your build needs, and big plates can get slow) and the selection outline switch. Your choices are remembered.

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

| Attribute | Default | What it does |
|---|---|---|
| `seed` | | the build to play (change it to play another) |
| `duration` | `6` | seconds for the whole build animation |
| `speed` | | bricks per second (overrides `duration`) |
| `loop` | off | build, hold, take apart, build again |
| `hold` | `3` | seconds to show the finished build before looping |
| `orbit` | `6` | camera orbit in degrees per second, `0` = still |
| `angle` | `30` | camera height in degrees (5 to 85) |
| `zoom` | `1` | closer (above 1) or further (below 1) than the automatic framing |
| `frame` | `build` | `build` zooms to the bricks, `plate` shows the whole baseplate |
| `background` | `studio` | `studio` (soft white room) or `transparent` (your page shows through) |
| `baseplate` | shown | `hide` shows only the bricks |
| `quality` | `auto` | `high`, `medium` or `low`. `auto` picks a tier from the device (phones get `medium`, weak phones `low`) and then lowers resolution, and if needed drops shadows, when the frame rate falls under ~48 fps. `low` is the performance mode (no shadows, simpler bricks). Changing the attribute later switches live, so you can wire it to a graphics setting on your site: `hero.setAttribute('quality', 'low')` |
| `max-fps` | none | Cap the frame rate, e.g. `30` to keep phones cool and save battery (camera moves less smoothly). Can be changed live |
| `interactive` | off | let visitors drag to orbit and zoom |
| `allow-heavy` | off | play seeds over the warning limits (plates over 1000×1000, over 20,000 bricks) |
| `paused` | off | start paused |

Events: `ready`, `built`, `error` (`event.detail.message`). Methods: `play()`, `pause()`, `restart()`. Read-only: `brickCount`, `placedCount`.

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
    sound.js       brick snap sounds on select / deselect / place (Web Audio, random clip)
    style.css
  player/
    brick-hero.js  the <brick-hero> web component
  site/            landing page: site.js, site.css, i18n.js (EN / ID), samples.js (generated)
  main.js          builder page (builder.html)
index.html         landing page
builder.html       the builder
public/audio/      snap sound clips (see Credits)
hero.html          hero demo page
scripts/           sample builds as code (house, rocket, robot); node scripts/samples.mjs
types/             TypeScript types for the package
vite.config.js     builder site build (npm run build:site -> build/site/)
vite.lib.config.js package build (npm run build -> dist/)
test/
  seed.test.mjs    round-trip and error tests (npm test)
```

## Publishing (maintainers)

1. Bump `version` in `package.json`.
2. `npm publish` (runs the tests and `npm run build` first). jsDelivr and unpkg serve the
   files a few minutes later.

`npm pack --dry-run` shows exactly what goes into the package (`dist/`, `types/`, README,
LICENSE).

## Credits

Brick snap sound effects by **rioforce** on freesound.org, from the
[LEGO sounds pack](https://freesound.org/people/rioforce/packs/14369/), released under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Credit isn't required, but thank you!

## License

Brick Builder is **free for noncommercial use** under the
[PolyForm Noncommercial License 1.0.0](LICENSE): personal projects, learning, schools,
hobby sites, research and charities are all fine.

**The hero player is free on any website, commercial ones included.** An Additional Permission
in the [LICENSE](LICENSE) lets anyone use the unmodified `<brick-hero>` player from the npm
package or a CDN to show builds on their site, free of charge. Setting its attributes and
bundling it with your site is fine; changing its code, or selling or redistributing it on its own
or inside a developer product (library, template, theme, plugin, site builder), is not.

**Other commercial use?** Modifying the code, using the builder in a commercial product, or
anything else the Additional Permission doesn't cover needs a commercial license.
Contact: tiogamersjuga@gmail.com
