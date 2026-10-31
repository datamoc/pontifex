# Assets — SVGs drawn for this game

All the game's art is vector and original: cars, jeep, truck, trees, bushes, rocks, clouds, flame and explosion,
the nine biomes' buildings and animals, the interface icons — they are SVG files from this folder, **committed to
the repository**. No third-party images, nothing to download before building.

```
assets/
  manifest.json      geometry of every drawing: the single source for src/art.ts (351 entries)
  credits.json       sources, sequence authors and licences
  common/            vehicles, pedestrians and their baked frames, rocks, trees, clouds,
                     ships, pillars, effects — shared by every biome
  arctic/ cyberpunk/ desert/ euro_city/ euro_country/ harbour/ mountain/ tropical/ volcanic/
                     one folder per biome: sky, terrain, buildings, animals
  ui/                tool, material, speed, sound and music icons
  music/             the eight MIDI files (~230 KB)
  soundfonts/        microgm-opt.sf2, reduced at build to the instruments those MIDI files use
  svg/sprites.svg    the original sprite sheet (from the first demo) — kept, not shipped
  levels/            tutorial level draft — kept, not shipped
  garbage/           drafts — kept, excluded from the page
  powered-by-mwg.svg
preview/sheet.png    rendered overview of every drawing (outside assets/, so it stays out of the HTML)
```

`npm run assets:report` (after a build) lists what actually ships and its weight per file. The selection lives in
`tools/runtime-assets.ts`, which drops `garbage/`, `svg/`, `levels/`, the generator's `biomes/` output, and the
baked walk and pedal frames (`_f0` … `_f7`, 104 files) that skeletal animation replaced. Folder counts move as
art is added, so they are not repeated here — the report is the live answer.

## How the game consumes them

`vite.config.mts` calls `mwgPage({ assets: 'assets', assetFiles: runtimeAssetFiles() })`: every selected file is
compiled into the page as a `data:` URI, so the game runs by double-click, offline, without `fetch`. `src/art.ts`
then does three different things depending on the file:

- **scenery, decor, interface**: `load([...], { resolution: 2 })` — the whole texture, rasterised at 2× the
  drawing size so the line stays crisp when the camera frames a level (`RES` in `src/art.ts`);
- **vehicles**: `loadSvgParts(file, { resolution: 2 })` reads the SVG **text**, passes it through `sanitizeSvg`
  (which refuses by name everything not proven inert) and returns one texture per top-level `<g id="…">`,
  reassembled by `Vehicle`. That is what lets wheels turn around their hub and the bonnet pop open on a crash,
  with no sprite sheet and no bitmap in the repository;
- **pedestrians and cyclists**: `loadBinary` + `sanitizeSvg`, then `loadSvgSkeleton` builds a bone hierarchy from
  the manifest's `pivots`, and MWG's `SkeletalSprite` poses it each frame (`src/skeletal-walkers.ts`,
  `src/skeletal-cyclist.ts`). Birds isolated from a group use the same text route: re-serialise with
  `svgDataUri`, register with `Assets.add({ …, data: { resolution: 2 } })` (`src/resident-animation.ts`).

`assets/manifest.json` carries the geometry the physics and the scene need. Biome and scenery art is keyed
`<folder>/<name>` (`arctic/igloo`, `common/wind_turbine`); vehicles are read under their legacy bare keys (`car`,
`jeep`, `truck`), which is where `wheelbase`, `pivot`, `wheelRadius` and `wheels` live:

```jsonc
"car": {
  "file": "common/car.svg", "width": 100, "height": 48, "anchor": [0.5, 0.98],
  "wheelbase": 56,              // distance between the wheels, in drawing pixels
  "pivot": [54, 38],            // hitch point: middle of the wheelbase, axle line
  "wheelRadius": 9,             // drawing radius, for rolling without slipping
  "wheels": [{ "group": "wheel-rear", "at": [26, 38] }, { "group": "wheel-front", "at": [82, 38] }],
  "hood": { "pivot": [78, 20], "openAngle": -40 }
}
```

`src/art.ts` refuses to load a vehicle whose entry lacks `pivot`, `wheelbase`, `wheelRadius` or `wheels`, and
`test/assets.test.ts` checks it for every vehicle in the catalogue.

## Drawing a vehicle

A vehicle is **one SVG, one drawing**, split into top-level groups:

| group | role |
| --- | --- |
| `wheel-…` | one wheel, drawn **around its hub**: the hub position (`at` in the manifest) is also the pivot |
| `body` | the bodywork |
| `engine` | the engine, visible when the bonnet is open |
| `hood` | the bonnet, with `data-pivot="x y"` (redundant with `hood.pivot` in the manifest) |

The order of the groups in the file is the stacking order (wheels behind the body). The `viewBox` is the
drawing's frame: every part keeps the same one, so they overlap exactly as drawn.

The drawing's scale is computed, not chosen: `k = (0.6 × vehicle width) / wheelbase` (`src/art.ts`), the drawn
wheelbase becoming the physics wheelbase (`src/physics.ts`).

## Related documents

- `assets/BIOME_ASSETS.md` — the biome artwork: authoring conventions, the tint role vocabulary, and how the
  walker and cyclist rigs work.
- `npm run gen:biomes` (`src/gen/`) — regenerates the biome drawings from code into `assets/biomes/`. Those are
  drafts: the page never ships them, and the curated result lives in `common/` and the biome folders.
- `assets/credits.json` and `dist/assets/CREDITS.txt` — licences, kept with the music credits too.
