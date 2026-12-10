# Brick Builder

Build with shiny plastic bricks on a 20×20 stud baseplate in three.js. Later steps
turn any build into a **seed** string that a website can drop in as an animated hero background.

> Status: step 1 of 4 (builder scene). Seeds, the hero player and the npm package come next.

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

## Code layout

```
src/
  core/        shared by the builder and the future hero player
    constants.js   dimensions, brick catalog, color palette (order = seed format, append only)
    geometry.js    brick + stud geometry (cached per size)
    materials.js   glossy ABS plastic material
    stage.js       renderer, soft white studio, overhead softbox lighting, baseplate, camera
  builder/
    builder.js     placement, stacking, drag/move/delete, undo, autosave
    ui.js          palette panel
    style.css
  main.js
```

## License

MIT
