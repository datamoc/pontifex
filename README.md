# Pontifex — bridge builder

A 2D bridge construction game built with **MWG** (`@datamoc/mwg` **0.54.1**, PixiJS rendering): a single
HTML file that opens by double-click, offline. **Every graphic is an SVG** drawn for this game (no third-party
asset): they are compiled into the page, and vehicles are rebuilt from the groups inside their own drawing
(wheels turn, the bonnet pops open when crushed) — see `assets/README.md`.

**Play online**: https://datamoc.github.io/pontifex/

GitHub Pages publishes `dist/standalone.html` as `index.html` on every push to `main`.

**Play offline**: open `dist/standalone.html` (≈ 1 MB, art, MIDI and SoundFont included). Click or tap the
start point, then the end point, to place a beam; dragging works too. On a phone, pinch to zoom and move two
fingers together to pan; orange anchor points are fixed; right-click or the “Effacer” (Erase) tool removes a
beam; **Tester** (or Space) launches the car. The cursor snaps to the nearest attachable point, and the next
beam starts from the end of the previous one (clicking beyond the material's span starts over elsewhere).
Shortcuts: `1`–`5` materials, `X` erase, `G` grid, `Ctrl+Z` / `Ctrl+Y` undo/redo, `Esc` cancels a selected
starting point or closes a window. Clicking the start point again also cancels the selection.
Stars: ★ cross the gap · ★ keep ≥ 20 % of the budget · ★ maximum stress < 75 %.

> **The game interface is currently French only.** `content/i18n.fr.json` is the single translation catalogue,
> and the game always displays French text. Adding a language means generating another catalogue from the MWL
> sources (see “MWL content and JSON exchange”).

## Biomes and living scenery

One biome is drawn at random per group of three consecutive scenarios (and remembered for the session), out of
nine moods. Sky, terrain, objects and the three landscape layers follow that biome. The mood stays stable while
testing a bridge. Six pedestrians walk the banks. Animals stay still behind the scenery; only birds drawn in
flight move across the sky, and birds with visible legs stay perched. Each pedestrian has a 20 % chance of being
a cyclist, with a pedalling animation and a higher speed.
Pedestrians and cyclists use MWG skeletons (`Skeleton` and `SkeletalSprite`): the SVGs are split into limbs and
animated in real time by the game. Walking follows the character's speed; the cyclist's legs track the pedals
through inverse kinematics, with no pre-computed frames. The 96 old walk images and 8 pedalling images stay in
the sources, but the build keeps them out of the published page; the manifest keeps their historical metadata.

## Progression and materials

Banks in the built-in levels are spaced in multiples of 12 m, so a flat deck can be built from whole spans
(except “Le Petit Gué”, 20 m: two deck arcs). A new level starts at 24 m; the editor's gap buttons add or remove
12 m.

Materials arrive progressively (✦ = new): 1 deck only, one beam between 2 points (6 cells) · 1bis + wood,
10 cells (20 m), a taut deck breaks quickly — two deck arcs and nothing else earn three stars · 2 + wood ·
3 + steel · 6 + **thin cable** (tension only: stays, hangers) · 7 + **load-bearing cable** (thick cable tensed
between pylons). A thin cable attaches **anywhere along a load-bearing cable**: the carrier cable is then cut in
two and a node is created. Built-in levels are written in MWL in `content/levels.mwl`, then compiled to
TypeScript data.

## Campaign

Levels 1 to 9 are hand-written; the **27 levels 10 to 36** (`content/levels_campagne.mwl`) form nine chapters of
three, one chapter per biome: wood and lenticular bridge, steel and low anchors, piers on islets, ships head-on,
stays, suspension, archipelago, convoys, mastery. Each level stays locked until the previous one has at least
one star.

The file is **generated** by `npm run campaign` (`tools/campaign.ts`): for each level the tool searches for the
cheapest bridge that crosses in simulation (truss, stays or suspension), then sets the budget to its cost times
a margin that tightens from 2.1 down to 1.3. It also writes the reference bridges into
`test/fixtures/campaign-solutions.json`, which are not shipped in the page; `test/campaign.test.ts` replays them
(victory, budget, second star, editor rules: grid, length, materials). To add a level, add a template to
`TEMPLATES`, run `npm run campaign` again, then `npm test`. Bank gaps are multiples of 12 m, and ids must not
reuse 301 to 310.

## Ships

A level may declare `<event type="ship" time="1" shipType="medium" x="400">` (`small`, `medium` or `large`, at
most 10 per level; `x` is optional and defaults to the middle of the channel; JSON form:
`events: [{ type: 'ship', time, shipType, x? }]`). The channel runs under the bridge along the axis of the view:
at `time` the ship arrives **head-on**, small behind the bridge, then its hull occupies the bridge plane for
`length / speed` seconds before it moves away, passing in front. Its clearance envelope is the **cross-section**
of the hull — a rectangle (cargo ships) or a triangle (sailing ship), fixed at abscissa `x`: see `SHIPS` in
`src/data.ts` and `src/ship.ts`. Any beam touching that envelope breaks, including one that spans over it without
having an endpoint inside; so it is possible to pass beside it, at the same height. While building, a yellow
outline shows the section to keep clear. An envelope must fit inside the channel and overlap no islet. Level 9
“Le Passage du Cargo” introduces it; tests live in `test/ships.test.ts` and `e2e/ships.mjs`.

## Level editor

Levels menu → **＋ Nouveau niveau** (or ✎ Éditer). **Anchor / Pylon / Islet** tools (click to place, click again
to remove), buttons for bank gap, road and water height, budget, vehicle (mass follows size) and allowed
materials. **▶ Tester** runs the draft: cross it with a bridge and it becomes the *reference solution* (✔ in the
list). **Enregistrer** keeps the level in the browser; **Exporter** produces a `.json` file (also copied to the
clipboard); dropping a `.json` on the page, or *Importer (presse-papiers)*, adds it. An imported file is always
validated (`src/level.ts`).

## MWL content and JSON exchange

`content/levels.mwl` describes the nine hand-written levels with the Pontifex-specific tag `bridge_level` and its
children `anchor`, `tower`, `island`, `view`. Names and hints carry the translation marker `_("…")`.
`content/catalog.mwl` holds the typed tables of materials and vehicles; each level references their identifiers.
Level identifiers are what saved stars attach to: keep their values and the level order stable.

`npm run content` compiles and validates these files with the public MWL API, checks references and level rules,
then produces `src/generated/content.ts` and `content/i18n.fr.json`. These outputs are versioned; change them
through the MWL sources. Compilation automatically precedes build, tests and typecheck. The French catalogue
prepares for translation; the game always displays French text.

MWL is used here for authoring content, without imposing its scenario runtime on the game's physics. Levels made
by players are still imported and exported as JSON, with the same `parseSpec` validation as MWL levels. Material
and vehicle-sprite identifier types are generated by `emitTableTypes` into `src/generated/catalog.ts`: the MWL
tables are their source of truth. Saved games also stay in JSON. MWL import/export in the editor was evaluated:
it would need a parser and a serialiser in the browser. For today's single-level exchanges it does not pay for
itself yet; it remains a possible extension.

### Integrating a player creation

A developer can convert a file exported by the editor into MWL:

```sh
npm run level:convert -- pontifex-mon-pont.json --id 9 --label 8 --output content/zz-mon-pont.mwl
npm run content
npm run typecheck
```

Choose an unused positive identifier and keep it afterwards: saved stars attach to it. `--label` is optional
(defaults to the identifier). `--output` is optional: without it the script writes the MWL to standard output (for
a direct redirect, use `npx tsx tools/convert-level.ts …`). The converter refuses to overwrite an existing file
and validates the level before writing. The `zz-` prefix places the file after the current levels in
compilation order. Names and hints become translatable; framing and the reference solution, when present, are
kept. Solutions use the `bridge_solution`, `bridge_node`, `bridge_beam` tags. This conversion validates the data;
it does not certify that the bridge passes the simulation. To extend the campaign, also add a reference bridge and
the matching feasibility tests in `test/`.

## Development

```
npm install
npm run content        # MWL → TypeScript data + translation catalogue
npm run dev            # compiles content, then starts Vite (re-run content after editing MWL)
npm run build          # vite build → dist/standalone.html (+ dist/index.html, game.js, assets/: multi-file build)
npm test               # physics, editor, content, assets, build, walkers, ships, scene, campaign — no browser (node --test via tsx)
npm run e2e            # real Chrome over file:// : mouse building, levels, failure, mobile gestures
npm run e2e:music      # the eight tracks, pause, transitions, mute, tab visibility, local-only playback
npm run e2e:sfx        # each sound effect, and “Son OFF” cutting them
npm run e2e:ships      # ship arrival, hull breaking beams, hooter
npm run e2e:tooltips   # icon-only buttons, tooltip text, no tooltip under a window
npm run e2e:levels     # level list, locks, navigation, “Mes niveaux”
npm run e2e:scroll     # tile transitions, window pop-in, scrollable lists
npm run check          # typecheck + test + build + every e2e suite above
npm run campaign       # regenerates content/levels_campagne.mwl and its reference-bridge fixtures
npm run gen:biomes     # redraws biome drafts into assets/biomes/ (never shipped — see assets/README.md)
npm run assets:report  # after build: e2e/out/assets-report.json (weight per asset, duplicates)
node e2e/visual-check.mjs   # after build: turning wheels + crash effects, as screenshots
node e2e/win-smoke.mjs dist/standalone.html win.png   # Windows smoke test (Node + Chrome on Windows)
```
`#debug` at the end of the URL exposes the scene as `window.__pontifex` (used by `e2e/`).

## Organisation

| file | role |
| --- | --- |
| `src/physics.ts` | bridge simulation on MWG's `XpbdWorld`, fixed timestep, deterministic, no rendering (efforts as forces, breaking, cables in tension only) |
| `content/*.mwl`, `tools/build-content.ts` | built-in levels, material and vehicle tables, validation and generation |
| `tools/campaign.ts`, `content/levels_campagne.mwl` | campaign generator: cheapest passing bridge, budgets, reference-bridge fixtures |
| `src/data.ts`, `src/generated/content.ts`, `src/generated/catalog.ts` | types and compiled data (mass follows vehicle size; identifiers typed from the MWL tables) |
| `src/level.ts`, `src/levels.ts`, `src/custom-levels.ts` | level format (`LevelSpec`), import validation, built-in and player levels |
| `src/level-navigation.ts`, `src/progress.ts` | locks, first/previous/next/last, saved stars |
| `src/editor.ts`, `src/editor-ui.ts` | level editor: pure tested operations, then the interface |
| `src/scene.ts` | MWG scene: editor, simulation, interface (`Button`, `Bar`, `Window`, `Label`…) |
| `src/render.ts`, `src/art.ts` | vector drawing (`Shape2D`); scenery and vehicles from SVG (`loadBinary` + `sanitizeSvg` + `loadSvgParts`, textures rasterised at 2×) |
| `src/biomes.ts`, `src/population.ts`, `src/walker-rig.ts`, `src/skeletal-walkers.ts`, `src/skeletal-cyclist.ts` | the nine biomes, pedestrians and cyclists, their skeletons and inverse kinematics |
| `src/ship.ts` | ships: head-on arrival, hull cross-section as clearance envelope |
| `src/music.ts`, `src/music-catalog.ts` | background music: MWG render pipeline, queue, controls |
| `src/audio.ts` | synthesised sound effects (no audio file) |
| `test/` | engine tests + reference bridge for each level (three-star feasibility included) |
| `MWG-FEEDBACK.md` | **gaps and improvement ideas found in MWG**, with links to the issues they became |

## Credits

Artwork: **SVGs drawn for the game**, in `assets/` (licences and slicing: `assets/README.md`).

Music: **eight tracks**, with automatic chaining and **Pause / Reprendre** (pause / resume) and **Suivant**
(next) controls. The **Musique** menu lists authors and licences; its list scrolls with the wheel or the ↑/↓
buttons. **Sans musique** (no music) stops playback and **Son OFF** suspends the accompaniment too. Track
choice, pause and tab visibility are independent of the simulation speed.

- Gymnopedie n° 1 — Satie, Mutopia (public domain), the default track.
- Méditation de Thaïs — Massenet, MIDI file (after Massenet), CC BY-SA 4.0.
- Marche turque, K. 331 — Mozart, Mutopia (public domain).
- Les Sauvages — Rameau, keyboard version from the Nouvelles Suites (public domain), whose theme returns in
  Les Indes galantes; this file is not the complete opera.
- Symphonie n° 7, II. Allegretto and Symphonie n° 5, I — Beethoven, complete orchestral movements, Mutopia
  (public domain).
- Ancient Mysteries — Sperry Lion, LLC (2024), CC0; Theme Song [8-bit] — nene, CC0.

Sources, sequence authors and licences are kept in `assets/credits.json` and `dist/assets/CREDITS.txt`. Public
domain compositions remain under their input licence; the Méditation keeps its CC BY-SA 4.0 licence, played as
MIDI through synthesis.

The eight MIDI files (~230 KB) are in `assets/music/`, with the GM SoundFont
`assets/soundfonts/microgm-opt.sf2` supplied by MWG. At build time, MWG's `compile-resources` keeps from the
SoundFont only the instruments these MIDI files actually request; `renderMidiToBufferAsync` renders each track to
PCM on a worker (sampled instruments, MWG's synthesiser for a missing program) and the track plays as an audio
buffer. The next track is rendered ahead of time during the last seconds of the current one, in the browser's
idle time (`MidiRenderQueue`): chaining happens with no silence and no CPU spike on the transition. Sweeping an
engine or selecting “Sans musique” really cancels the worker (`AbortSignal`) instead of waiting for a result nobody
wants. The symphonies play to the end. Everything is embedded and works offline.

To add a track: drop the `.mid` in `assets/music/` and add it to `src/music-catalog.ts`; the `musique` test checks
the SoundFont covers its instruments, and the build reduces the SoundFont accordingly.

Simulation: standing start, **50 km/h** ceiling, slope taken into account, 9.81 m/s² gravity for the vehicle. The
engine injects a **constant power**, derived from each vehicle's 0 to 100 km/h time (`zeroTo100` in
`content/catalog.mwl`: 10 s, 13 s, 17 s): a(v) = 5000 / (t100 · v) in km/h/s, capped at 20 km/h/s by grip at low
speed — so acceleration is strong from a standstill, then less as the ceiling approaches. With no contact, no
drive: horizontal momentum kept and a fall under gravity. **Temps réel** (real time) and **Ralenti ×½** (half
speed) share the same physics steps; slow motion takes twice as long to play them. Wheels turn according to the
distance actually travelled.

### MWG and asset weight

The game uses `@datamoc/mwg` 0.54.1. The build selects files with `assetFiles` (`tools/runtime-assets.ts`): drafts
in `assets/garbage/`, the old walk and pedal cycles, and the generator's output are not shipped. `biomes/`, `svg/`
and `levels/` stay in `UNUSED_DIRECTORIES` even though only the last two exist today: `npm run gen:biomes` writes
its drafts to `assets/biomes/`, and they must never reach the page. The duplicate drafts that had accumulated in
the repository were removed on 31 October 2026 (179 files, none referenced by the game, its manifest or its
tests).

After `npm run build`, run `npm run assets:report` to produce `e2e/out/assets-report.json` (raw/gzip/brotli weight
and duplicates for the selected assets).

`@datamoc/mwg-retro-audio` 0.7.1 (historical synths and sound chips) is installed and evaluated but **not
imported**, so it costs the page nothing: neither `retro:mt32` nor `registerRetroWorkerMidiEngines` appears anywhere
in `dist/game.js`. Its worker engines do work — `renderMidiToBufferAsync(midi, { synth: 'retro:mt32' })` renders off
the main thread — but the 1987-89 ROM-less synth timbres do not suit a classical repertoire played with sampled
instruments. See the measurements and the reasoning in `MWG-FEEDBACK.md`.

Local audio check after compiling: `npm run e2e:music` (plays the eight tracks, pause, chaining, mute and tab
visibility).
