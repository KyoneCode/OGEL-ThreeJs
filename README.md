# OGEL - a shiny plastic bricks builder sandbox game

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

| Action | Mouse / keyboard | Touch |
| --- | --- | --- |
| Place a brick | Drag it from the palette onto the plate, or pick it and click | Tap a brick, then tap the plate |
| Stack | Click on top of another brick | Tap on top |
| Move a brick | Drag it | Drag it |
| Delete | Drag it onto the palette, use the Delete tool, or hover it and press Delete / X | Delete tool, or drag onto the palette |
| Rotate | R or the Rotate button | Rotate button |
| Undo / redo | Ctrl+Z / Ctrl+Shift+Z | Buttons |
| Orbit / zoom / pan | Drag empty space / wheel / right-drag | One finger / pinch / two fingers |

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
