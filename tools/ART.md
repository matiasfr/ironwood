# Ironwood art production

The game reads the baked PNG and JSON pages in [assets/baked](../assets/baked). Installing or running the game only needs Node and npm. Native model work uses a separate project-local setup. Nothing is registered in an agent or system configuration.

## Rebuild on Windows

Run these from the repository root. The setup command needs Python, Git and network access. Later bakes work locally without the network. Tested with Python 3.14.3, NumPy 2.5.5 and Pillow 13.0.0.

```powershell
npm.cmd run art:setup
npm.cmd run art:verify
npm.cmd run bake
```

[art.py](art.py) creates an isolated environment under `.local/art-venv` with [pinned dependencies](art-requirements.txt) and checks out [Planner 0.2.2 at commit 6635236](https://github.com/wrong-nebula/planner/tree/66352363ba101004d0d538bbc868c8fd72385903) in `.local/planner`. It checks the revision and gateway sources on use. Keep `tools/bin/sculta-mcp.exe` from Sculta 0.4.7 and `tools/bin/bonedry.exe` 0.2.0 in place. [planner_assets.py](planner_assets.py) sets `SCULTA_MCP_BIN` and `BONEDRY_MCP_BIN` for the bake process only. It opens the local gateway with four workers, submits `achieve` and closes the worker pool on exit. Run `npm.cmd run bake` after a source edit. Run `npm.cmd run art:verify` for a fresh graph and full comparison.

| Product | Source | Deliverables |
| --- | --- | --- |
| engine | [Reference locomotive](../prototypes/train-stack-test/train.sculta) | Named GLB assembly and four views |
| wheels | [Reference rig](../prototypes/train-stack-test/train.bd) with the engine GLB dependency substituted in memory | Animated GLB and contact sheet |
| open, van | [Common chassis](../art/wagon.sculta) plus [open wagon](../art/open.sculta) or [guard van](../art/van.sculta) | Two static GLBs and four-view sheets |
| station | [Station kit](../art/station.sculta) | Static GLB and four views |

Use `.local/asset-cache/latest.json` to find the most recent native GLBs and previews. Sculta and BoneDry run in strict mode. The locomotive's first wheel point rises on the rear side during forward travel. Its loop closes at 1.2 seconds. The animation is indexed by distance, with a 0.24 m wheel radius. The 41 layers and 12 poses must reproduce the supplied RGBA pixels exactly. The guard van's empty final slice keeps its original height index.

## Cache and validation

Planner uses an in-memory cache. The local adapter rechecks SHA-256 digests before restoring its most recent 32 records across invocations. It reads the cache's internal record list pinned to 0.2.2. Check that adapter before changing Planner versions. Native binaries, graph sources and GLBs are fingerprinted in [provenance.json](../assets/baked/provenance.json). Generated staging folders, previews, cache index and intermediate arrays stay in the ignored `.local/asset-cache` and are disposable.

The verification command starts with a clean graph even if test variants exist on disk. On this Windows host all five products ran, then all five hit on repeat. A controlled single change to the open wagon's paint ran only that model and changed 1,044 sliced texels with the same alpha silhouette. Reverting hit all five. A boiler change ran the locomotive and dependent rig only. The original graph then hit all five again, including in a new process. Test variants are in memory and the local cache only. Neither edited reference was written to the source tree.

I also ran setup from an empty local tooling directory on Windows. The detached checkout reported the pinned revision, and the new virtual environment imported Planner, NumPy and Pillow. The final verification run took 519.8 ms for the five native products and 2.2 ms for the unchanged request. Those timings exclude Python slicing, packing and preview work. A clean install needs network access once. Repeating a bake uses only local tools and source files.

## Slicing and review

[bake_table.py](bake_table.py) feeds Planner's GLBs into the [existing slicer](glb_to_slices.py), independently of the gateway. It converts glTF to Z-up, points +X forward and uses +Y for row zero. Stock uses 26 texels/m, the station uses 20. The raw slice key includes GLB, slicer, dependencies, settings, bake code and [paint corrections](finish.py). The separate painted layers and page packing run on every bake. Corners, wheel direction, contact, clip continuity, alpha, preview dimensions and reference atlas checks precede publication. Inspect `.local/asset-cache/*-angles.png` after changing art. Compare silhouettes with the [eight views](../prototypes/train-stack-test/train_stack_check.png) and rotate slowly in the game.

[Landscape](landscape.py) and [small props](props.py) generate the remaining voxel pages directly from authored dimensions, palette and fixed cosmetic seeds. `src/render` also creates track from the current plan and small fittings from horizontal palette layers. No planner, Python, GLB parser or runtime voxelizer is shipped with the game.

## Runtime contract

[Rolling stock](../art/rolling-stock.json) defines the frame of reference, physical bounds, wheel contacts, drawbar ends, lamp and chimney in metres. The original engine uses wheel centres at X = −0.34 and +0.42, so the baked origin moves forward 0.04 m to the axle midpoint. The measured wheel contacts vary from −1.9 to +3.7 mm across 12 poses. The verification pass checks every pose within 5 mm of the contact plane and checks the combined bounds within 1 mm. It also checks that the rig returns to its initial geometry and that every attachment lies within the body bounds.

The engine manifest maps 12 poses × 41 layers to 172 distinct cells. Each cell holds its pixel rectangle. A zero rectangle preserves an empty height step. The 924 × 390 packed RGBA8 texture uses 1,441,440 bytes in place of the reference's 3,526,656 bytes. Normal tests validate page hashes, atlas rectangles and shape metadata without invoking the gateway. The renderer uses the baked coupling points, wheel radius and attachment positions. Shader transforms, picking and motion share the same axes. `npm.cmd run benchmark` exercises both the packed and reference sheets in separate browser contexts.

## Workshop background

[The room](../assets/workshop.svg) is original vector art. After editing it, use `npx.cmd playwright install chromium` once and `npm.cmd run bake:room` to rasterize the blurred room at 800 × 500. [The bake](bake-room.ts) uses local Chromium. The game samples one opaque background in Three.js. This avoids repainting filtered SVG behind a transparent canvas in WebKit. The room alone uses smooth filtering. The miniature layers remain nearest-filtered.

The final Windows rerun of `art:verify`, `bake:room` and `bake:audio` reproduced all 20 shipped bake, room and audio files byte for byte. The [browser checks](../tests/e2e/visual.spec.ts) also compare the original and packed locomotive at each reference angle and measure real engine visibility at the two stations and crossings.

## Sound

The primary Web Audio synthesizer and [offline sound bake](bake-audio.ts) share [one set of cues](../src/render/cues.ts). The Windows WebKit test build exposes media playback without an AudioContext. On those builds a bounded set of nine reusable audio elements plays local 22,050 Hz mono PCM files. The three independent levels and mute work on both paths. WebKit rejected a blob URL in testing but accepted a normal relative file. Keep the clips as external assets.

Run `npm.cmd run bake:audio` after changing a cue. This deterministic Node task is independent of native model production. The [sound tests](../tests/e2e/sound.spec.ts) sample the Web Audio bus on supported browsers and check real media playback events, channel levels and mute on the PCM path.
