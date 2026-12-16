# Ironwood art production

The game reads the baked PNG and JSON pages in [assets/baked](../assets/baked). Installing or running the game only needs Node and npm. Native model work uses a separate project-local setup. Nothing is registered in an agent or system configuration.

## Rebuild on Apple Silicon

The Milestone D2 bake used Python 3.14.10, NumPy 2.5.5 and Pillow 13.0.0 in `.local/art-venv`, Planner 0.2.2 at `6635236` in `.local/planner`, and native binaries under `tools/bin/`. From a provisioned checkout, run the following from the project root.

```sh
export PATH="$PWD/.local/runtime:$PATH"
npm run art:verify
npm run bake
npm run bake:icons -- --audit
npm test -- tests/assets.test.ts
```

The D2 graph exported 28 products in 40.78 s on this Mac. The unchanged repeat hit 28 of 28 in 6.7 ms. A wagon paint edit changed 1,044 texels with the silhouette intact. A boiler change rebuilt Chestnut and its rig. A mill roof edit rebuilt the mill and freight studio. Each revert restored all 28 from cache. A fresh process hit 28 of 28 in 7.1 ms. SHA-256 comparisons covered the 16 production pages and manifests including provenance, 71 SVGs, Clipen provenance and the generated icon module. All 89 files matched before and after the full bake, cached bake and strict icon audit.

## Rebuild on Windows

Run these from the repository root. The setup command needs Python, Git and network access. Later bakes work locally without the network. Tested with Python 3.14.3, NumPy 2.5.5 and Pillow 13.0.0.

```powershell
npm.cmd run art:setup
npm.cmd run art:verify
npm.cmd run bake
node art/icons/build.mjs --audit
npm.cmd run bake:audio
npx.cmd playwright install chromium
npm.cmd run bake:room
```

[art.py](art.py) creates an isolated environment under `.local/art-venv` with [pinned dependencies](art-requirements.txt) and checks out [Planner 0.2.2 at commit 6635236](https://github.com/wrong-nebula/planner/tree/66352363ba101004d0d538bbc868c8fd72385903) in `.local/planner`. It checks the revision and gateway sources on use. Keep the six native binaries in `tools/bin`. [planner_assets.py](planner_assets.py) sets process-local paths for Sculta, BoneDry, RootCause, HullYeah and Jolteon. It opens the local gateway with four workers, submits `achieve` and closes the worker pool on exit. Run `npm.cmd run bake` after a source edit. Run `npm.cmd run art:verify` for a fresh graph and full comparison.

| Product | Source | Deliverables |
| --- | --- | --- |
| engine | [Reference locomotive](../prototypes/train-stack-test/train.sculta) | Named GLB assembly and four views |
| wheels | [Reference rig](../prototypes/train-stack-test/train.bd) with the engine GLB dependency substituted in memory | Animated GLB and contact sheet |
| open, van | [Common chassis](../art/wagon.sculta) plus [open wagon](../art/open.sculta) or [guard van](../art/van.sculta) | Two static GLBs and four-view sheets |
| station | [Station kit](../art/station.sculta) | Static GLB and four views |
| kestrel, saddle | [Kestrel assembly](../art/freight/kestrel.sculta) and [wheel rig](../art/freight/kestrel.bd) | Blue saddle tank and 12 animated wheel poses |
| monarch, rebuild | [Monarch assembly](../art/industrial/monarch.sculta) and [wheel rig](../art/industrial/monarch.bd) | Industrial refit with 12 animated poses on Chestnut’s axle centres |
| quay, barge, folly | [Copper Quay](../art/industrial/quay.sculta), [moored barge](../art/industrial/barge.sculta) and [Copper Folly](../art/industrial/folly.sculta) | Freight warehouse, river traffic and the inland scenic landmark |
| logs, lumber | [Bound logs](../art/freight/logs.sculta) and [sawn boards](../art/freight/lumber.sculta) | Two independent bundles for wagons, racks and cranes |
| camp, mill, market | [Timber camp](../art/freight/camp.sculta), [sawmill](../art/freight/mill.sculta), [town market](../art/freight/market.sculta) | Three buildings with separate roof and plank finishing passes |
| pine, outcrop, stone | RootCause [Scots pine](../art/freight/pine.rc) and [rock](../art/freight/outcrop.rc), followed by a [HullYeah pass](../art/freight/stone.hull) on the rock | Pine and repaired stone for the clearing and mill plots |
| sovereign, express | [Sovereign](../art/golden/sovereign.sculta) and [BoneDry rig](../art/golden/sovereign.bd) | Crimson engine with 12 quartered wheel poses |
| coach, millwork | [Chassis](../art/wagon.sculta) followed by the [clerestory body](../art/golden/coach.sculta), [crated joinery](../art/golden/millwork.sculta) | 39 coach layers and 15 crate layers |
| joinery, pavilion | [Timber Joinery](../art/golden/joinery.sculta), [Grand Pavilion](../art/golden/pavilion.sculta) | Full-size works and excursion hall |
| golden_studio | [Golden Age lighting](../art/golden/studio.jolt) | Strict 1280 × 720 review of the assembled kit |
| studio | [Jolteon inspection scene](../art/freight/studio.jolt) | Strict 1280 × 720 review of the rig, works, cargo, camp and market under one light rig |

Use `.local/asset-cache/latest.json` to find the most recent native GLBs and previews. For example, open the file listed in `studio.files.file` to check the assembled scene before judging the slices. Sculta and BoneDry run in strict mode. Chestnut’s first wheel point rises on the rear side during forward travel. Its loop closes at 1.2 seconds. The animation is indexed by distance, with a 0.24 m wheel radius. The 41 layers and 12 poses must reproduce the supplied RGBA pixels exactly. The guard van's empty final slice keeps its original height index.

## Cache and validation

Planner uses an in-memory cache. The local adapter rechecks SHA-256 digests before restoring its most recent 64 records across invocations. It reads the cache's internal record list pinned to 0.2.2. Check that adapter before changing Planner versions. The five gateway binaries, 28 graph inputs, 26 GLBs and eight shipped PNGs are fingerprinted in [provenance.json](../assets/baked/provenance.json). Generated staging folders, previews, cache index and intermediate arrays stay in the ignored `.local/asset-cache` and are disposable.

The verification command starts with a fresh graph even if variants exist on disk. The earlier Milestone B Windows run built all 16 of its products, then hit all 16 on repeat. Changing the open wagon’s paint ran just that model and changed 1,044 sliced texels with its silhouette intact. A Chestnut boiler change ran the engine and its rig. A mill roof change ran the mill and its Jolteon scene. Every revert hit the complete cache. Keep the HullYeah pass to welding and normal repair here. An extra UV packing pass assigned different seams on repeat exports of the same 2,836 triangles. The Z-slicer uses the solid material colours, so the stone needs no UV atlas. Running `npm.cmd run bake` in a new process recovered all 16 results and verified each page before reuse. The test edits exist only in memory and the local cache.

The baker normalizes line endings when hashing text, so Windows and LF checkouts agree. It compares binary inputs byte for byte. [Asset tests](../tests/assets.test.ts) check the freight sources, slicer, finish pass, rolling stock dimensions, sheet hashes, pitch and pose data in Node with all art services stopped. The original [station life](../art/station-life/README.md) page has its own production script. Rebuild that first if changing the attendants or signals, then run the table bake to update page hashes.

## Slicing and review

[bake_table.py](bake_table.py) feeds Planner's GLBs into the [existing slicer](glb_to_slices.py), independently of the gateway. It converts glTF to Z-up, points +X forward and uses +Y for row zero. All four engine designs, coaches, wagons and their cargo use 26 texels/m. The station, sawmill, Joinery, Pavilion, camp, market, pine, stone, quay, barge and folly use 20. The RootCause pine gets a narrow diorama silhouette and evergreen needles because the slicer reads solid material colours. [Finish corrections](finish.py) add hand-placed courses, patina, grain and window highlights. The raw slice key includes GLB, slicer, dependencies, settings, bake code and [paint corrections](finish.py). The separate painted layers and page packing run on every bake. Corners, wheel direction, contact, clip continuity, alpha, preview dimensions and reference atlas checks precede publication. Inspect `.local/asset-cache/*-angles.png` after changing art. Compare silhouettes with the [eight views](../prototypes/train-stack-test/train_stack_check.png) and rotate slowly in the game.

[Landscape](landscape.py) and [small props](props.py) generate the remaining voxel pages directly from authored dimensions, palette and fixed cosmetic seeds. `src/render` also creates track from the current plan and small fittings from horizontal palette layers. No planner, Python, GLB parser or runtime voxelizer is shipped with the game.

## Runtime contract

[Rolling stock](../art/rolling-stock.json) defines the frame of reference, physical bounds, wheel contacts, drawbar ends, lamp and chimney in metres. The original engine uses wheel centres at X = −0.34 and +0.42, so the baked origin moves forward 0.04 m to the axle midpoint. The measured wheel contacts vary from −1.9 to +3.7 mm across 12 poses. The verification pass checks every pose within 5 mm of the contact plane and checks the combined bounds within 1 mm. It also checks that the rig returns to its initial geometry and that every attachment lies within the body bounds.

The [freight page](../assets/baked/freight.json) combines 12 poses each of Kestrel (46 layers) and Monarch (48 layers) with two bundles and eight scenery stacks. Its 772 distinct cells occupy 1024 × 1866 pixels and 7,643,136 RGBA8 bytes. The [terrain page](../assets/baked/terrain.json) holds Willowmere and both five-layer, 16 m leaves at 16 texels/m. The 1032 × 1490 page uses 6,150,720 RGBA8 bytes. The copper crossing follows the player’s surveyed rail samples and is rebuilt with the plan. During the reveal the [hinge](../src/render/plinth.ts) carries a temporary copy of the leaf’s ground layers and timber panel. Once it lands the extended table shares the original batches. [The yard](../src/render/yard.ts) uses the same stack at both ends of every lift. It takes one visible bundle off the source, swings it between measured load slots and settles it on the destination. Only the 20 Hz simulation changes ownership. Reduced motion keeps the load on the source until the transfer completes. There are no pre-rendered camera angles in the game.

The [Golden Age page](../assets/baked/golden.json) packs 369 distinct cells on a dedicated 1024 × 1066 texture (4,366,336 RGBA8 bytes). The renderer loads the page with the other sheets. Its static building batch and moving stock batch are hidden until the terrace is present. The [measurement sheet](../art/golden/metrics.json) gives the Sovereign a 68 × 30 cell, 48 layers and an axle pivot at (30.1, 15). Other Golden Age models pivot at cell centre. The driver radius is 0.30 m on the express and 0.24 m on the other locomotives. Both the wheel poses and the running gear use the stock specification. The [clearance sweeps](../tests/golden-clearance.test.ts) cover the 1.40 m nose, complete consist, passing roads, bridges and Hollow Hill. The two coaches trail the pivot by 2.55 m and 4.95 m.

The full view initially needed 47 draws after the western leaf opened. [Scenery](../src/render/scenery.ts) now packs each 8 m column into one instanced draw, checks its 6 m patches individually against the camera and uploads a column only when its contents or visibility change. Hollow Hill uses its own cutaway shader. [Track](../src/render/track.ts) culls 44 chunks independently. The original eight columns stay resident. The western leaf adds a second page of three columns at x = −16 m. The [Scenic reveal](../design/evidence/d2-rail-repaint.json) repainted four chunks, down from 36. Over seven local Node repeats after a first pass, median CPU time to prepare the rail texture fell from 51.86 ms to 2.88 ms. Repainting a complete plan with newly created edges still took about 94 ms. These figures exclude GPU upload. The [rail texture test](../tests/golden-clearance.test.ts) reassembles each row in world order and checks the original SHA-256 values both before and after connecting the two approaches and adding the passing roads. [Production checks](measure-company.ts) require fewer than 40 draw calls and exactly 43,393,760 decoded RGBA8 bytes before the terrace and 49,234,400 afterward. This sum includes the two color palettes and both rail textures. It excludes driver overhead, framebuffers and other browser allocations.

The [four production runs](../design/evidence/d2-production.json) measured 20 draws in the 1870 overview. Opening the terrace raised this to 24 on Direct and Scenic. The full Golden Express fleet of nine vehicles took 25 at the end of the 1910 spin in both WebKit and Chromium. The day 8 camera follows the express and includes only four vehicles at these two viewport sizes. Both [phone runs at 130%](../design/evidence/d2-phone-production.json) had seven vehicles visible in the day 8 sample. Use the day 7 and day 9 views to check the entire fleet.

The Chestnut manifest maps 12 poses × 41 layers to 172 distinct cells. Each cell holds its pixel rectangle. A zero rectangle preserves an empty height step. The 924 × 390 packed RGBA8 texture uses 1,441,440 bytes in place of the reference's 3,526,656 bytes. Normal tests validate page hashes, atlas rectangles and shape metadata without invoking the gateway. The renderer uses the baked coupling points, wheel radius and attachment positions. Shader transforms, picking and motion share the same axes. `npm.cmd run benchmark` exercises both the packed and reference sheets in separate browser contexts.

## Clipen icons

[icons.clipen](../art/icons/icons.clipen) is the source for 71 heritage silhouettes, including the clock, cash coin, valuation mark, log and lumber bundles, works, wagon, receipt and transfer symbols. [The icon build](../art/icons/build.mjs) runs the sixth native engine, `tools/bin/clipen` (`.exe` on Windows), in strict mode. [Icon provenance](../art/icons/provenance.json) records the source, builder and all path digests, including the sixteen badge faces, catalogue, watch, quay and cup. It writes individual SVGs and replaces only the generated shapes in [icons.tsx](../src/ui/icons.tsx). Use `npm.cmd run bake:icons` for incremental builds. The audit command above rebuilds every icon and writes palette sheets under `art/icons/.audit`. Inspect `sheet-1x.png` and the actual toolbar on the smallest viewport.

## Workshop background

[The room](../assets/workshop.svg) is original vector art. After editing it, use `npx.cmd playwright install chromium` once and `npm.cmd run bake:room` to rasterize the blurred room at 800 × 500. [The bake](bake-room.ts) uses local Chromium. The game samples one opaque background in Three.js. This avoids repainting filtered SVG behind a transparent canvas in WebKit. The room alone uses smooth filtering in the world. The miniature layers remain nearest-filtered.

The same command renders the static enamel faces from [the original CSS](../src/ui/table.css) into [four transparent PNGs](../assets/enamel) at 2× resolution. Each carries a 40 CSS pixel margin for the shadow. [Nine-slice borders](../src/ui/enamel.css) stretch the centres while keeping the corners, rivets and brass edges at their intended dimensions. Text, icons, switches, focus and pressed states remain live HTML. Re-run `npm.cmd run bake:room` after changing the enamel materials. Keep the extra stylesheet separate so that the bake always sees the source CSS.

The [browser checks](../tests/e2e/visual.spec.ts) also compare the original and packed locomotive at each reference angle and measure real engine visibility at the two stations and crossings.

## Sound

Ordinary effects share [one set of cues](../src/render/cues.ts) between the Web Audio synthesizer and [offline sound bake](bake-audio.ts). Run `npm run bake:audio` after changing those cues. Reviewed recordings live separately in [C](../assets/sound/c/) and [D](../assets/sound/d/). Keep external relative WAVs for the HTML audio path. [RailwaySound](../src/render/sound.ts) uses decoded buffers where Web Audio is available and reusable PCM media elements otherwise. Channel volume and mute apply to both.

| D recording | Calibration | Trigger |
| --- | ---: | --- |
| whistle-era3 | 0.22 | The Sovereign’s whistle |
| passenger-bell | 0.36 | Boarding, arrivals and the Pavilion bell |
| joinery-craft | 0.28 | Completed Fine Millwork |
| trait-earned | 0.18 | A new service trait |
| save-stamp | 0.30 | Explicit backup export |
| hobby-open | 0.16 | Hobby Room |
| company-seal | 0.42 | New charter |
| badge-chime-4 | 0.24 | Fourth strike at original pitch and the fifth on a separate voice |

The enamel strip spaces strikes 90 ms apart. Slot IV plays at rate 1.0 with a 0.68 event multiplier. Slot V borrows the same recording two semitones higher at 0.51. PCM pitch preservation is off for pitched playback. At full channel volume the five per-voice gains sum to 0.7888, even before accounting for each recording’s headroom. This bounds a single chord independently of its stagger. A separate [48 kHz mix of the five sources](../design/evidence/d2-chimes.json) peaked at −13.85 dBFS with the whistle channel at full volume and −22.25 dBFS at the default level. This calculation uses linear interpolation and excludes other effects, browser output processing and physical playback. The [asset checks](../tests/assets.test.ts) pin the eight original digests, lengths, format and gains. The [sound journeys](../tests/e2e/sound.spec.ts) exercise both paths through real controls and a five-slot delivery.
