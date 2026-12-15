# Ironwood art production

The game reads the baked PNG and JSON pages in [assets/baked](../assets/baked). Installing or running the game only needs Node and npm. Native model work uses a separate project-local setup. Nothing is registered in an agent or system configuration.

## Rebuild on Apple Silicon

The Milestone C bake used Python 3.14.10, NumPy 2.5.5 and Pillow 13.0.0 in `.local/art-venv`, Planner 0.2.2 at `6635236` in `.local/planner`, and native binaries under `tools/bin/`. From a provisioned checkout, run the following from the project root.

```sh
export PATH="$PWD/.local/runtime:$PATH"
npm run art:verify
npm run bake
npm run bake:icons -- --audit
npm test -- tests/assets.test.ts
```

The full graph exported 21 products in 1,218.9 ms. The unchanged repeat hit 21 of 21 in 4.2 ms. The wagon paint, locomotive boiler and mill roof edits rebuilt just the wagon, the locomotive and rig, and the mill and studio respectively. Every revert recovered all 21. A new process reused all 21 in 5.0 ms. The repeat matched the freight and terrain PNGs and manifests, both provenance files and the generated icon module byte for byte. Timings describe this Mac and the export graph alone.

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
| studio | [Jolteon inspection scene](../art/freight/studio.jolt) | Strict 1280 × 720 review of the rig, works, cargo, camp and market under one light rig |

Use `.local/asset-cache/latest.json` to find the most recent native GLBs and previews. For example, open the file listed in `studio.files.file` to check the assembled scene before judging the slices. Sculta and BoneDry run in strict mode. The locomotive's first wheel point rises on the rear side during forward travel. Its loop closes at 1.2 seconds. The animation is indexed by distance, with a 0.24 m wheel radius. The 41 layers and 12 poses must reproduce the supplied RGBA pixels exactly. The guard van's empty final slice keeps its original height index.

## Cache and validation

Planner uses an in-memory cache. The local adapter rechecks SHA-256 digests before restoring its most recent 32 records across invocations. It reads the cache's internal record list pinned to 0.2.2. Check that adapter before changing Planner versions. The five gateway binaries, 21 graph inputs, 20 GLBs and seven shipped PNGs are fingerprinted in [provenance.json](../assets/baked/provenance.json). Generated staging folders, previews, cache index and intermediate arrays stay in the ignored `.local/asset-cache` and are disposable.

The verification command starts with a fresh graph even if variants exist on disk. The earlier Milestone B Windows run built all 16 of its products, then hit all 16 on repeat. Changing the open wagon’s paint ran just that model and changed 1,044 sliced texels with its silhouette intact. A Chestnut boiler change ran the engine and its rig. A mill roof change ran the mill and its Jolteon scene. Every revert hit the complete cache. Keep the HullYeah pass to welding and normal repair here. An extra UV packing pass assigned different seams on repeat exports of the same 2,836 triangles. The Z-slicer uses the solid material colours, so the stone needs no UV atlas. Running `npm.cmd run bake` in a new process recovered all 16 results and verified each page before reuse. The test edits exist only in memory and the local cache.

The baker normalizes line endings when hashing text, so Windows and LF checkouts agree. It compares binary inputs byte for byte. [Asset tests](../tests/assets.test.ts) check the freight sources, slicer, finish pass, rolling stock dimensions, sheet hashes, pitch and pose data in Node with all art services stopped. The original [station life](../art/station-life/README.md) page has its own production script. Rebuild that first if changing the attendants or signals, then run the table bake to update page hashes.

## Slicing and review

[bake_table.py](bake_table.py) feeds Planner's GLBs into the [existing slicer](glb_to_slices.py), independently of the gateway. It converts glTF to Z-up, points +X forward and uses +Y for row zero. All three engines, wagons and their cargo use 26 texels/m. The station, sawmill, camp, market, pine, stone, quay, barge and folly use 20. The RootCause pine gets a narrow diorama silhouette and evergreen needles because the slicer reads solid material colours. [Finish corrections](finish.py) add hand-placed courses, patina, grain and window highlights. The raw slice key includes GLB, slicer, dependencies, settings, bake code and [paint corrections](finish.py). The separate painted layers and page packing run on every bake. Corners, wheel direction, contact, clip continuity, alpha, preview dimensions and reference atlas checks precede publication. Inspect `.local/asset-cache/*-angles.png` after changing art. Compare silhouettes with the [eight views](../prototypes/train-stack-test/train_stack_check.png) and rotate slowly in the game.

[Landscape](landscape.py) and [small props](props.py) generate the remaining voxel pages directly from authored dimensions, palette and fixed cosmetic seeds. `src/render` also creates track from the current plan and small fittings from horizontal palette layers. No planner, Python, GLB parser or runtime voxelizer is shipped with the game.

## Runtime contract

[Rolling stock](../art/rolling-stock.json) defines the frame of reference, physical bounds, wheel contacts, drawbar ends, lamp and chimney in metres. The original engine uses wheel centres at X = −0.34 and +0.42, so the baked origin moves forward 0.04 m to the axle midpoint. The measured wheel contacts vary from −1.9 to +3.7 mm across 12 poses. The verification pass checks every pose within 5 mm of the contact plane and checks the combined bounds within 1 mm. It also checks that the rig returns to its initial geometry and that every attachment lies within the body bounds.

The [freight page](../assets/baked/freight.json) combines 12 poses each of Kestrel (46 layers) and Monarch (48 layers) with two bundles and eight scenery stacks. Its 772 distinct cells occupy 1024 × 1866 pixels and 7,643,136 RGBA8 bytes. The [terrain page](../assets/baked/terrain.json) includes the five-layer eastern leaf at 16 texels/m, adding 16 metres to the table. The 256 × 296 texel leaf shares a 1016 × 1192 page with Willowmere for 4,844,288 RGBA8 bytes. The copper crossing follows the player’s surveyed rail samples and is rebuilt with the plan. During the reveal the [hinge](../src/render/plinth.ts) carries a temporary copy of the leaf’s ground layers and timber panel. Once it lands the extended table shares the original batches. [The yard](../src/render/yard.ts) uses the same stack at both ends of every lift. It takes one visible bundle off the source, swings it between measured load slots and settles it on the destination. Only the 20 Hz simulation changes ownership. Reduced motion keeps the load on the source until the transfer completes. There are no pre-rendered camera angles in the game.

The Chestnut manifest maps 12 poses × 41 layers to 172 distinct cells. Each cell holds its pixel rectangle. A zero rectangle preserves an empty height step. The 924 × 390 packed RGBA8 texture uses 1,441,440 bytes in place of the reference's 3,526,656 bytes. Normal tests validate page hashes, atlas rectangles and shape metadata without invoking the gateway. The renderer uses the baked coupling points, wheel radius and attachment positions. Shader transforms, picking and motion share the same axes. `npm.cmd run benchmark` exercises both the packed and reference sheets in separate browser contexts.

## Clipen icons

[icons.clipen](../art/icons/icons.clipen) is the source for 60 heritage silhouettes, including the clock, cash coin, valuation mark, log and lumber bundles, works, wagon, receipt and transfer symbols. [The icon build](../art/icons/build.mjs) runs the sixth native engine, `tools/bin/clipen` (`.exe` on Windows), in strict mode. [Icon provenance](../art/icons/provenance.json) records the source, builder and all path digests, including the twelve badge faces, catalogue, watch, quay and cup. It writes individual SVGs and replaces only the generated shapes in [icons.tsx](../src/ui/icons.tsx). Use `npm.cmd run bake:icons` for incremental builds. The audit command above rebuilds every icon and writes palette sheets under `art/icons/.audit`. Inspect `sheet-1x.png` and the actual toolbar on the smallest viewport.

## Workshop background

[The room](../assets/workshop.svg) is original vector art. After editing it, use `npx.cmd playwright install chromium` once and `npm.cmd run bake:room` to rasterize the blurred room at 800 × 500. [The bake](bake-room.ts) uses local Chromium. The game samples one opaque background in Three.js. This avoids repainting filtered SVG behind a transparent canvas in WebKit. The room alone uses smooth filtering in the world. The miniature layers remain nearest-filtered.

The same command renders the static enamel faces from [the original CSS](../src/ui/table.css) into [four transparent PNGs](../assets/enamel) at 2× resolution. Each carries a 40 CSS pixel margin for the shadow. [Nine-slice borders](../src/ui/enamel.css) stretch the centres while keeping the corners, rivets and brass edges at their intended dimensions. Text, icons, switches, focus and pressed states remain live HTML. Re-run `npm.cmd run bake:room` after changing the enamel materials. Keep the extra stylesheet separate so that the bake always sees the source CSS.

The [browser checks](../tests/e2e/visual.spec.ts) also compare the original and packed locomotive at each reference angle and measure real engine visibility at the two stations and crossings.

## Sound

The primary Web Audio synthesizer and [offline sound bake](bake-audio.ts) share [one set of cues](../src/render/cues.ts). The Windows WebKit test build exposes media playback without an AudioContext. On those builds a bounded set of ten reusable audio elements plays local 22,050 Hz mono PCM files. The three independent levels and mute work on both paths. WebKit rejected a blob URL in testing but accepted a normal relative file. Keep the clips as external assets. The new timber sound follows the moment a parcel reaches its wagon. The bell follows the ledger entry at the receiving platform. The same ledger triggers an ascending three-note sequence by badge slot and a high accent for exceptional deliveries. Those notes use the whistles and bells channel. The PCM path pitches the existing bell for a strike. The next gesture resumes a suspended or interrupted context.

Run `npm.cmd run bake:audio` after changing a cue. This deterministic Node task is independent of native model production. The [sound tests](../tests/e2e/sound.spec.ts) sample the Web Audio bus on supported browsers and check real media playback events, channel levels and mute on the PCM path.
