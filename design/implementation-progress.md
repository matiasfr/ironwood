# Ironwood · Milestone B

**A railway worth improving · Willowmere · 1830 · local build 0.2.0**

This revision builds on Milestone A at `06c3099`. It ends at [Milestone B](implementation-handoff.md#build-sequence-and-acceptance-gates). It has no draft, badges, rotating shop, events, era progression, rewind, recovery purchase or win/loss screen. Plans, accepted days and receipts live in memory. Reloading opens a fresh table.

## Play the timber railway

From the repository root use [the Windows setup](../README.md#play-milestone-b) or Node 26 with npm. With the project runtime installed, these are the tested commands.

```powershell
$env:Path = "$PWD\.local\runtime;$env:Path"
npm.cmd ci
npm.cmd run dev
```

1. Open the local URL Vite prints. Tap both brass pins and confirm the track. Place the **Sawmill** at **Brook Meadow**. From a fresh table the keyboard sequence is N, Enter, N, Enter, Enter, M, Enter. Use the arrows during placement to compare the other two plots.
2. Pull **Dispatch** or press Space. F follows Chestnut. Watch the crane put two log bundles in the wagon, the sawmill take the logs and supply boards, and Pine Ridge buy the finished load. The clock runs from 6 am to 6 pm in 44 seconds at 1×. Keys 1, 2 and 3 select 1×, 2× and 4×. Pause to inspect the manifest, queues, stock and map.
3. Open **Consignment book** on the printed receipt. Dismiss it to inspect the suspended train and use **Receipt** or P to reopen it. Choose **Plan day 2**. Cash includes the next $90 grant. Valuation, parcels, orders, work in progress, odometers and reservations carry over. The market refreshes demand. **Last receipt** retains yesterday’s figures.
4. Use **Orders** or O to change the calls, add a wagon or commission Kestrel. Ctrl+Z, Ctrl+Y and **Reset railway** work throughout planning. Camera moves, map searches, station plaques, daylight overrides and audio have no effect on the dispatch. **Settings → Device diagnostics** includes the live hash and queue details alongside the reference replay.

## What changed

- [Freight content](../src/content/freight.ts) defines the day, costs, rates, stock limits, plots and station roads. [Planning](../src/sim/planning.ts) prices track by length, keeps the original value across splits and stores reversible revisions. The opening grant is $1,000. Straight track costs $67, the mill $260, a second open wagon $175 and Kestrel $440 including its passing tracks. Moving the mill is free. New purchases refund in full and prior-day sales return 75% rounded down. A sale cannot strand a consignment.
- [The fixed-tick day](../src/sim/day.ts) advances the forest, mill, town and both trains at 20 Hz. Each lift takes 16 ticks. Milling takes 32. A crew delay, a bounded wait for goods and a contested stretch have separate counters and signs. Reserving mill space for inbound logs prevents a full yard from tying up every empty wagon. Regular pickups raise forest yield and storage. Deliveries raise the next morning’s demand.
- [Traffic](../src/sim/traffic.ts) reserves the entire stretch to a private full-length station berth. A mill stop inside the stretch keeps its reservation. The oldest conflicting request goes first, with a stable train ID for ties. A train releases the stretch only after its last wagon clears the turnout. Unsupported approaches and disconnected orders get a specific explanation before departure. The edit preview names each affected train. Removing occupied rails sends that train back loaded, with no payment for the move.
- [The ledger](../src/sim/ledger.ts) tracks contiguous ordinal ranges, origin, processing site and paid stages. Individual lifts create unique settlements. The engine’s distance costs since its prior payment reduce the next eligible margin. Positive margins count twice for logs and four times for lumber. Losses, remaining running costs and shared upkeep count once. The distance premium uses geographical endpoints and the completion bonus applies at town. The coin is spendable cash. The separate valuation symbol is the cumulative score. [The receipt](../src/ui/receipt.tsx), map payments and diagnostics read the same events.
- [The yard](../src/render/yard.ts) uses the [native baked art](../tools/ART.md), including the blue saddle tank, timber camp, mill, market and two physical loads. Every lift moves a bundle between visible rack and wagon positions. The published count changes when the lift completes. Reduced motion shows the final placement without swinging the crane. The stationmasters, flags, lamps, tunnel reveal, station visits, map directory, Safari zoom handling, PCM fallback and independent sound controls remain available.

## Seeded comparison

Run `npm.cmd run replay -- --seed 1830 --compare`. The three fresh starts share the same gap, plot, calling order and rates. Build `ironwood-b/0.2.0` has content hash `7e9cf10c`. Each run records tick zero and 44 one-second checkpoints, ending on tick 880.

| Day 1 plan | Logs paid | Lumber paid | Net operations | Cash at sunset | Valuation growth | Final hash |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Chestnut | 4 | 2 | +$382 | $1,055 | +1,261 | `450044fd` |
| Chestnut with extra wagon | 4 | 4 | +$631 | $1,129 | +2,302 | `c75ef782` |
| Chestnut and Kestrel | 6 | 2 | +$309 | $542 | +1,249 | `634d97bb` |

Chestnut left Alderbrook full twice, leaving six logs at its last pickup. The second wagon doubled capacity to four and got two more finished bundles to town before sunset. The extra $249 from operations covered the $175 purchase with $74 to spare. In the opposing run Kestrel spent 6.1 seconds waiting for Brook bridge. Its extra log receipts did not cover the additional mileage and upkeep. Each paper prints one measured observation. Buying the wagon **after** the baseline day is a different experiment. Two bundles are already in transit. Day 2 pays for six finished bundles and earns $876 net.

Placement changes the choice. Repeating the standard calling order with the works at Hollow Hill, Chestnut alone delivered four finished bundles in three days and earned $463 from operations. With Kestrel coming from the other direction, the railway delivered twelve and earned $1,405 despite the tunnel waits. After the $440 purchase and the same grants, the second plan closed day 3 with **$502 more cash**. Both results are covered by the accounting tests.

## Verification on Windows · 2026-12-15 UTC

- Node 26.15.0 and npm 12.2.3 from the local runtime. An existing Vite process held two native modules open on Windows. Moving those two in-use package directories under ignored `.local` left that process intact. `npm.cmd ci` then installed 55 packages and reported zero vulnerabilities. `npm.cmd run dev` served the playable table. Fresh and existing servers both passed a keyboard build to the $673 ready state. The smoke server was stopped. The dependencies and strict compiler settings are unchanged from A.
- A second install used only files from the Git index and `npm.cmd ci --offline --no-audit` with a populated npm cache. It had no native art binaries or project-local Python environment. It passed `npm.cmd run check` and produced the same three replay hashes. Pinning LF on the HTML entry and its icon removed Windows checkout differences. All 29 production files then matched byte for byte.
- `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run build` and `npm.cmd run check` passed. The parallel check finished in 1.96 seconds. The production bundle has no tick-hold or accelerated test controls, engineering scene, native authoring services or GLBs. The verification build advances real rules through every tick before holding a selected frame.
- On the existing development server, a touch-controlled WebKit run with both engines at Hollow Hill played to sunset at 2× and 4× on consecutive days. The receipts matched Node at +$321 and +$663 with hashes `b35dd0fa` and `04b07e84`. The loaded engine could not be sold on day 2. The $330 sale of the empty engine on day 3 and its undo both worked. No page or console errors occurred.
- [Session and planning tests](../tests/session.test.ts) compare all 45 hashes at 1×, 2× and 4× and restore a dispatch paused at the bridge queue. An uneven-frame test also compares state, reservations, cargo, ledger and hashes across three consecutive 1× and 4× days. [Accounting tests](../tests/economy.test.ts) reproduce the worked example of +$650 and +31,200 using a numeric test factor. They reject duplicate and forged stages, reconcile eight days of operating costs and measure a mill relocation separately from overnight lumber.
- The [reservation suite](../tests/traffic.test.ts) exercises an independent circular wait, tail release, aging, rebuilt points and 48 opposing-train days across sites, bends and train lengths. `npm.cmd run test:traffic` extends this to [seeded edit trials](../tests/traffic.stress.ts) with per-tick [oriented body and buffer measurements](../tests/clearance.ts).
- [Art verification](../tools/ART.md) ran the 16 Planner products fresh in 2,078.7 ms and reused all 16 in 9.4 ms before slicing. Changing the mill roof rebuilt the mill and its Jolteon preview alone. Repeating a complete cold bake reproduced every generated file, including the provenance record. All 70 hashes matched across the baked pages, PCM, room, 44 Clipen SVGs and generated icon component. Rebaking the room and four new enamel faces with `npm.cmd run bake:room` repeated 74 of 74 hashes. The original reference locomotive and station life pages remain intact.

The 59 tests in the normal check include the seeded improvement, two displaced trains returned to the same station, a loaded train returned after lifting occupied track, invalid routes, planning refunds and 75% resale of committed wagons, locomotives and rails, in-flight reservations, stock recovery and consecutive sunset freezes. The longer trial covered **240 days and 211,200 ticks** across 20 sessions. It made 834 accepted revisions and recorded 1,598 deliveries. The maximum observed wait ages were 347 ticks for traffic, 43 for stock and 64 for crews. The smallest observed separations rounded down to 48 mm between coupled bodies and 92 mm between opposing vehicles including their buffers. Each train finished at least one stretch every day. All units reconciled and there was no overlap, duplicate event or simultaneous claim to a stretch.

For the browser checks, install the project’s Playwright browsers once with `npx.cmd playwright install chromium firefox webkit`. The [freight scenarios](../tests/e2e/freight.spec.ts) cover the build, a plot move, calling orders, a purchase and refund, a two-engine dispatch, a loaded track repair, both kinds of waiting, the receipt and continued service on day 2. The touch scenarios check controls for a 44 × 44 CSS pixel minimum at 130% interface size in 1210 × 748 and 640 × 360 landscape viewports at 2× device pixel ratio. Browser errors, console errors and external requests fail the tests.

- `npm.cmd run test:e2e:webkit` passed 35 tests with three capability skips. `npm.cmd run test:e2e` passed 109 with five skips across the three engines. Two synthetic multi-touch scenarios use Chromium’s DevTools protocol and skip on each of the other browsers. The Web Audio analyser check skips on Windows WebKit. Its PCM fallback was exercised.
- `npm.cmd run snap` captured 28 WebKit views in 22.41 seconds. All reported zero clipped or covered controls, undersized touch targets and browser errors. Use `-- --views desktop-hollow,desktop-loading` for targeted checks or `-- --jobs 1` to capture sequentially. The full sheet, individual images and telemetry are in `.local/snap/latest`. Inspected examples include the [forest lift](evidence/loading.png), [mill unloading](evidence/unloading.png), [bridge queue](evidence/traffic.png), [printed paper](evidence/receipt.png) and [landscape phone receipt](evidence/phone-receipt.png).

The close-up visual fixture compares the four transfers at ticks 25, 159, 193 and 385 with the corresponding reduced-motion frames. Each shows more than 1,000 changed pixels and retains the dispatch hash across both modes, camera rotations and train selection. It also checks actual engine visibility around the circuit. A passing locomotive can briefly obscure the other at a low angle. The tunnel and foreground mill use the dithered reveal in follow view. I also inspected all three mill sites from the table and follow cameras. The westbound train now draws its open wagons fully clear of the [Hollow Hill portal](evidence/hollow.png). The [eastbound Kestrel](evidence/kestrel.png) uses the same cranes from the other direction. A clearance test measures the wagon corners at both unloading positions.

## Performance evidence

`npm.cmd run benchmark -- --browser all --passes 4 --frames 120` exercised the isolated renderer in a 1920 × 1080 viewport with a 960 × 540 pixel-art canvas on Windows x64 build 26300, Core i9-10900K, RTX 3080. The freight scenes orbit both active trains and the mill starting at tick 130. Columns show the fourth pass, with the frame rate in fps and the 95th percentile requestAnimationFrame interval in milliseconds. The [renderer report](evidence/renderer-b.json) also pools the three warm passes, with p50, p95, p99, missed refreshes, the original locomotive comparison and GPU availability. The synthetic fleet remains a separate load test.

| Browser | Freight 1× | Freight 4× | 100 trains | 100 markers | Edit and undo p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| WebKit 27.2 | 51.8 / 21.0 | 51.9 / 21.0 | 49.1 / 22.0 | 31.4 / 35.0 | 41.0 ms |
| Chromium 160.0.8195.19 | 60.0 / 16.8 | 60.0 / 16.7 | 60.0 / 16.7 | 60.0 / 16.7 | 45.6 ms |
| Firefox 162.0 | 36.5 / 32.0 | 35.6 / 32.0 | 35.8 / 31.9 | 36.9 / 32.1 | 62.0 ms |

The freight scene submitted at most 28 draws. The table textures account for 29,192,032 decoded bytes. The 40 edit/undo pairs changed at most four chunks each way and held at 38 geometries and 14 textures in every browser. Chromium’s p95 freight CPU frame was 0.6 ms, the GPU query measured 1.26 to 1.35 ms, and a tick took 0.1 ms at p95. The other two browsers lacked GPU timers and their CPU clocks resolved single ticks to 0 or 1 ms. Across all packed views and passes, intervals above 50 ms numbered zero on WebKit, one on Chromium and zero on Firefox. Raw measurements and frames are regenerated in `.local/measurements`.

[Five complete working days](evidence/working-day.json) used `npm.cmd run benchmark:day` and the regular production build. [The runner](../tools/measure-day.ts) starts the clock from the ordinary controls, waits for the real receipt, checks the printed observation and totals, then compares the next morning’s balances, positions, cargo, activities, reservations, next stops and prior hash against Node. All five matched with zero errors. These figures include the full interface. The iPad and phone rows use touch emulation in Windows WebKit.

| Browser and viewport | Plan | Elapsed seconds | fps | p95 interval | Longest interval |
| --- | --- | ---: | ---: | ---: | ---: |
| WebKit 1920 × 1080 | Chestnut 1× | 43.968 | 26.3 | 47 ms | 52 ms |
| WebKit 1210 × 748 at 2× DPR | Opposing 4× | 10.991 | 13.6 | 80 ms | 94 ms |
| WebKit 640 × 360 at 2× DPR | Wagon 4× | 10.982 | 26.5 | 47 ms | 55 ms |
| Chromium 1920 × 1080 | Chestnut 4× | 10.883 | 58.7 | 16.8 ms | 216.6 ms |
| Firefox 1366 × 768 | Opposing 4× | 11.010 | 39.6 | 31.58 ms | 32.02 ms |

Windows WebKit spends substantial time compositing the full interface. Baking the enamel faces lifted the measured iPad-size run from 9.7 to 13.6 fps and the desktop run from 21.8 to 26.3 fps. Frame pacing remains below target there. Chromium had a single 216.6 ms interval above 50 ms. These are individual runs on a developer machine. The clock, delivery history and reservations use fixed simulation ticks throughout.

## Limits and next pass

Willowmere offers three surveyed mill plots, a two-wagon maximum for Chestnut and one open wagon on the opposing Kestrel. The required passing roads come with Kestrel and use the original eastern and ridge approaches. This conservative reservation design holds a whole stretch to the next safe station. It supports the playable circuit and checks edited geometry before dispatch. A general multi-line signal network remains outside this build. Prices, grants and the 75% resale rate are provisional.

The owner’s physical iPad results below predate the timber railway. Windows emulation cannot certify Safari gestures, assistive technology, sustained mobile thermals, battery life or the 60 fps integrated graphics target. The next pass is an independent playtest and visual review of B, particularly how readily players can read a crane transfer and diagnose the bridge or wagon constraint. Human observations belong in the [playtest study](prototype.md). No publishing or Milestone C work was performed.

## Archive · Milestone A at 06c3099

**Local working note · Willowmere · seed 1830**
Scope ends at [A, a railway worth watching](implementation-handoff.md#build-sequence-and-acceptance-gates). The owner completed one iPad playtest. The following historical record covers that playtest and the earlier build. The architecture and art decisions are in the [technical design](technical-design.md), including ADR 002 for Goal Planner.

### Launch

From the repository root with Node 26 and npm, run `npm.cmd ci` and `npm.cmd run dev`. Open the loopback URL Vite prints. For the tested Windows x64 versions, first run `npm.cmd run runtime:win` and prepend `.local/runtime` to the current shell's PATH as shown in [the README](../README.md#play-milestone-b). The checksum-pinned Node download had a valid OpenJS signature. This leaves the system-wide Node selection intact.

Join the two brass pins, change the bend if desired, confirm and press **Dispatch**. The keyboard sequence is N, Enter, N, Enter, Enter, Space. F follows Chestnut, Q and E rotate, H returns to the table, and 1, 2 and 3 set 1×, 2× and 4×. Use **Find** or L to locate a station, train, junction or track section. Try **Junction** after the first connection. Switch routes before departure. Ctrl+Z and Ctrl+Y undo and redo. A reload starts afresh.

[Tunnel reveal](evidence/tunnel.png) · [Find on map](evidence/directory.png) · [Junction signs](evidence/junction.png). These are unedited Windows WebKit captures of the updated production game at the reported iPad viewport of 1210 × 748 CSS pixels and DPR 2.

Earlier build · [Opening view](evidence/willowmere.png) · [Adding a turnout](evidence/turnout.png) · [Following Chestnut](evidence/chestnut.png). All three are unedited 1280 × 720 captures of the interactive game in Windows WebKit.

### Implementation log

- Waited for the design session's completed run and read the handoff, specification, index and seven chapters. Kept the original train experiment, native tools, skills and documentation. The workspace started on master with an edited README and untracked project files.
- Introduced one root Vite package and lockfile. Began with a failing-condition test for a disconnected line and a first seeded circuit. `src/content`, `src/sim` and `src/session` own the map, canonical track edits, fixed 20 Hz test circuit and in-memory history. `tools/replay.ts` exercises these rules without a DOM or graphics context.
- Adopted Planner after the owner's additional approval. The real Windows gateway drives the existing Sculta locomotive and BoneDry rig, shared wagon chassis, open wagon, van and station. See [art production](../tools/ART.md). The copied geometry and rig exports were byte-identical to the references. Native sources in the train experiment are unchanged.
- Added the Three.js table in `src/render` and the art sources in `art`, `tools` and `assets`. Corrected an empty top slice in the runtime validator, rebuilt a cramped mobile toolbar, adjusted a clearance check by the footbridge and replaced a whole-hill toggle with a camera-relative cutaway. Tested both crossings at 4×. A train-envelope test exposed corner overlap on bent track. Longer drawbars, a gentler deflection and a minimum radius now give 49 mm clearance on the tightest preset curve.
- Added Preact, Pointer Events, keyboard bindings, camera controls and HTML network information in `src/input` and `src/ui`. The default gap is between the two brass markers in front. Track through the depot, platforms, tunnel and bridges is fixed. Planning is untimed, edits are reversible, and a completed circuit returns to the same editable plan. End run abandons the test trip.
- Extended the fixed footbridge section to include its approaches, removed a special clearance exception and preserved sampled shapes when cutting a curved rail. This changed the seeded content hash. The replay includes a fingerprint of every route sample to distinguish mirror-image edits of equal length. Planning history shares its command prefixes and keeps the final wheel phase at rest.
- Added [browser checks](../tests/e2e) against a separate verification build and a [rendering fixture](../tests/visual) that imports the same game modules. Verified the deck occlusion in both directions. A steep slope exposed overlapping ballast from neighbouring samples. Assigning a single height per ground cell restored the sleepers. The synthetic fleet also uncovered an ignored parent transform in the shader.
- Refined the follow camera after the station hid most of the engine from behind. Station roofs open to show a furnished room, nearby trees yield around the engine, and the bridge still covers the train at the crossing. A separate diagnostic pass measures real depth-tested fragments. It uses no readback in the playable build. Undo brings hidden open ends into frame, edit shortcuts return focus to the canvas, and the arrival message leaves the choice to rebuild to the player.
- Moved the softly focused workshop into an opaque background texture to avoid WebKit repainting a filtered SVG behind the canvas. Kept integer upscaling for the world at 1080p and native HTML for the interface. Added nine local PCM cues for browsers with media playback but no Web Audio. The lever, steam and whistle keep their independent levels.
- Ran Planner 0.2.2 at `66352363ba101004d0d538bbc868c8fd72385903` on Windows using Sculta 0.4.7 and BoneDry 0.2.0. Five fresh products took 519.8 ms and the unchanged graph hit all five in 2.2 ms, excluding slice work. One paint change rebuilt only the open wagon and changed 1,044 texels with the same silhouette. A boiler change rebuilt only the engine and rig. Restoring the input hit all five. Repeating every bake reproduced all 20 shipped files byte for byte. See [setup, sources and limitations](../tools/ART.md).

### First iPad playtest and refinements · 2026-12-15 UTC

The owner liked the sound, zoom and overall appearance. They found the tunnel cut abrupt, station search hard to discover and the junction symbol too small. A pinch near the controls could also magnify the entire Safari page, after which the canvas intercepted the attempt to zoom out. The device measurements below came from that first build, before these changes.

- In follow mode, the [tunnel opening](../src/render/tunnel.ts) travels with the engine, wagon and guard van. Near rock and the shadows of objects on the hill use the same ordered dither as the foreground trees. The hill stays intact in the ordinary table view. [Visual tests](../tests/e2e/visual.spec.ts) compare both portals across a 4 mm step and the same camera with and without the reveal. In the side-on WebKit fixture, the opening at 42 m changed 7,094 of 50,176 pixels in a 224 × 224 crop. The bridge still occludes the train.
- The magnifying glass opens [Find on map](../src/ui/directory.tsx) with both stations at the top. Tap a row to show it on the map. L focuses the field for keyboard search. A station and its platform have separate results. Enter shows the first match and Escape clears before closing. The search field stays put as results change. A compact layout keeps the first result visible above a landscape keyboard. Station labels now use the building coordinates and the new zoom level when centring the view.
- The [junction sign](../art/icons/icons.clipen) grew from 23 px to 34–44 px, with a heavier fork and lamp. The toolbar and Find list use the same new outline. The Clipen build verified all 32 shapes and checked area after reimport. [Directory tests](../tests/e2e/directory.spec.ts) cover touch, keyboard, filtering, focus and junction sizing.
- The [touch controls](../src/input/controls.ts) guard against Safari page gestures starting over buttons or gaps. Dialogs keep vertical scrolling. A tab already magnified releases touch gestures to the browser until normal scale returns. [Gesture tests](../tests/e2e/gestures.spec.ts) check event cancellation on all three engines. Chromium also exercised two-finger zoom and twist, a pinch over the menu, one-finger scrolling and a real inward pinch from a forced 170% page scale back to 100% without moving the railway.
- Windows WebKit can exercise the event handlers and viewport layout. The native iPad Safari gesture recognizer and on-screen keyboard still need physical confirmation on the updated build.
- The owner wants **clearer feedback at stops** so arrival, the time spent at the platform and departure are visible on the railway. A short loading or unloading animation is a candidate. This pass preserves the existing timetable, audio and camera controls. It adds no cargo rules or Milestone B systems.

### Verification

Checked the stable distribution tags on 2026-12-14 Pacific time. The tested local runtime is [Node 26.15.0](https://nodejs.org/en/blog/release/v26.15.0) and [npm 12.2.3](https://registry.npmjs.org/npm/latest). [Three.js 0.187.0](https://registry.npmjs.org/three/latest), [Vite 8.4.3](https://registry.npmjs.org/vite/latest), Preact 11.3.0, Zod 4.6.7, TypeScript 7.0.2, Playwright 1.66.0, Vitest 5.1.2, fast-check 4.11.0 and the two type packages are pinned in the [project](../package.json) and [lockfile](../package-lock.json). All ten direct packages matched their published latest tags. `npm.cmd outdated --json` returned an empty object.

The CLI, WebKit, Chromium and Firefox agree on every checkpoint for the bent route and the turnout. Seed 1830, build `ironwood-a/0.1.0`, content `05087ef7`, rules 1. All runs visit Alderbrook, Pine Ridge, then Alderbrook. The replay command defaults to a bent connection. A single click on each pin and confirmation gives the straight connection.

| Route | Length | Ticks at 20 Hz | Final hash |
| --- | ---: | ---: | --- |
| Straight | 62.352 m | 606 | `f3f9b9eb` |
| 1.0 m bend | 62.724 m | 611 | `56adfe58` |
| Second route, −1.4 m bend | 63.056 m | 613 | `8b043653` |

### Checks and outstanding evidence

- `npm.cmd ci`, `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run build`, `npm.cmd run replay -- --seed 1830` and `npm.cmd run dev` passed. Vitest ran 25 tests in seven files, including generated geometry cases, wheel phase at rest, uninterrupted coupling, grade seams, equal-length route fingerprints, history, speed changes and tick recovery. The development server returned HTTP 200 on loopback. `npm.cmd run check` also passed on the revised build. Its 22 production files total 1,641,698 uncompressed bytes. The entry HTML SHA-256 is `bcaa9c730c19a48bb8994c6a4e09b9f9276fc347e341e6676ba89fd6e5b68051`.
- Install test browsers once with `npx.cmd playwright install webkit chromium firefox`. Run `npm.cmd run test:e2e` for the [browser suite](../tests/e2e). The final four-worker run passed **64 checks with zero failures and five capability skips** in 46.6 seconds on Windows. Coverage includes all four iPad reports. The engines were WebKit 27.2, Chromium 160.0.8195.19 and Firefox 162.0. The two multi-touch injection scenarios use Chromium’s protocol and skip on WebKit and Firefox. The Web Audio analyser was skipped on the WebKit build without AudioContext. Tap-only editing, PCM media playback and all visual comparisons passed on all three. The verification build adds the isolated engineering fixture. The normal build includes no fixture, GLB, gateway, native tools, or source atlas.
- WebKit on Windows sometimes sent the end event without a preceding playing event for a short clip. Firefox could send the playing event twice. The PCM test now checks media time, volume, end events and actual play requests while muted. Chromium and Firefox also measure the Web Audio output. The owner reported that the sound on iPad was good. During parallel testing the Windows WebKit fallback sometimes paused a newly loaded clip at zero. The event trace showed a redundant seek before any audio had played. [PCM playback](../src/render/sound.ts) now rewinds only a voice that has advanced. With four workers, the same 12-run check went from three failures to 12 passes. No samples, mix levels or Web Audio settings changed.
- In the [visual checks](../tests/e2e/visual.spec.ts), thirteen positions at eight yaw angles exercise both stations, the tunnel, cuts through scenery and partial bridge occlusion. Eight close views compare the packed and reference sheets at a tolerance of 0.1% changed pixels per crop. The marker test checks zoom thresholds, facing and selection. Repeated edits leave geometry and texture counts unchanged.
- A separate test served the normal production output locally below `/ironwood/`. WebKit with a 1024 × 768 CSS viewport, touch and DPR 2 rendered a 1024 × 768 world. Tapping the ends, bending the line, adding a junction, travelling at 4×, following, rotating, pausing, resuming, returning to Alderbrook, undoing and redoing all worked. The revised production bundle also ran at 1210 × 748 with touch and DPR 2. Search, keyboard focus order, the gold station label, both junctions, a pause inside Hollow Hill, camera rotation, arrival and undo/redo all worked. Both checks completed without page errors or failed requests. The normal bundle excludes the verification speed multiplier.
- **Primary platform** is WebKit. The owner prefers WebGPU if legacy support would cost visual quality or performance. A retains the approved Three.js WebGL 2 stack. All intended art and effects are present. This Windows WebKit runner exposed no `navigator.gpu`, and a usable WebGPU device was unavailable in the other local headless runs. These tests cannot establish a WebGPU speed comparison. No second renderer or reduced art set was introduced.
- **Still unmeasured** are sustained dispatch on the iPad, iPhone Safari, Android Chrome, an integrated desktop GPU, power draw and thermal behaviour. The benchmark plan's 15-minute warmup and two-minute mobile measurement remain open.

### WebKit performance

#### Physical iPad · Safari 27.2 · 2026-12-15 UTC

The owner's [GitHub Pages build](https://matiasfr.github.io/ironwood/) reported a five-second orbit at **60 fps**. The report was exported during planning at 1210 × 748 CSS and backing pixels, DPR 2, zoom 1.377. The scene reported three vehicles, 6,841 layers and 26 draws. No errors were recorded. Safari returned a WebGPU adapter. Three.js rendered this sample through WebGL 2, so a WebGPU performance comparison remains open.

| Sample | Frames | Average fps | Median | p95 | Maximum | Over 33.4 ms | Over 50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Five-second spin | 300 | 60.00 | 17 ms | 17 ms | 17 ms | 0 | 0 |
| Recent at export | 300 | 57.76 | 17 ms | 25 ms | 55 ms | 6 | 1 |

Both samples reported 1 ms p95 CPU work. [The probe](../src/ui/diagnostics.ts) clears its 300-frame history when the spin starts, temporarily turns off follow, then restores it. The recent window can overlap the spin. It cannot establish independent moving-train performance. The built-in seed 1830 replay agreed with a fresh local CLI run at 611 ticks, content `05087ef7` and final hash `56adfe58`. That replay runs separately from the player's route.

#### Earlier Windows automation

The automated circuit passed. The Windows WebKit runner missed the proposed desktop and tablet pacing goals with the full interface. The isolated renderer alone overstates game performance. The iPad-sized run had repeated frames longer than 50 ms. On this host, even clearing the WebGL canvas without drawing the train was expensive under the full interface. Removing interface shadows helped a little. Removing the entire interface still fell short. A change of graphics API alone has no demonstrated benefit here.

The [timing record](evidence/webkit.json) distinguishes the production game from the engineering fixture. Both ran on Windows x64 build 26300, Core i9-10900K, RTX 3080, Playwright WebKit 27.2. The runner masked its GPU as Apple GPU and did not expose disjoint GPU timers. These are requestAnimationFrame intervals. Actual presentation, heat and battery cost were unavailable. The production sample ran a straight circuit at 1× with the normal controls, six initial frames and 90 measured intervals per view. The last two viewports emulate touch at DPR 2. The 1080p run used DPR 1.

| CSS viewport | World | Follow fps | Orbit fps | Follow / orbit p95 | Frames over 50 ms, combined |
| --- | --- | ---: | ---: | ---: | ---: |
| 1920 × 1080 | 960 × 540 | 34.1 | 32.1 | 38 / 42 ms | 1 of 180 |
| 1024 × 768 | 1024 × 768 | 20.9 | 20.9 | 58 / 58 ms | 40 of 180 |
| 844 × 390 | 844 × 390 | 38.6 | 36.9 | 31 / 32 ms | 0 of 180 |

The earlier engineering pass used `npm.cmd run benchmark -- --browser all --passes 4 --frames 180`. With the filtered SVG room behind a transparent canvas, last-pass orbit measured 20.2 fps in WebKit, 60.0 in Chromium and 40.9 in Firefox. The main improvement came from moving the room into the renderer. A short final WebKit check used `npm.cmd run benchmark -- --browser webkit --passes 4 --frames 32`. Run the browser tests and this command separately. Both rebuild the same verification directory. Raw local results and captures go to `.local/measurements`.

In the final isolated fixture, the three warm passes together averaged 60.6 fps on orbit, 60.3 following and 60.3 on the incline. Each had 19 ms p95, above the 17.5 ms desktop target. No sampled motion frame exceeded 50 ms in this short fixture. Packed engine residency was 1,441,440 bytes versus 3,526,656 original, with 23,658,336 estimated texture bytes for the table. The first packed frame submitted in 492 ms. Forty edit/undo pairs changed at most four chunks per operation. Geometry and texture counts held at 35 and 12. Pairs took 26 ms median and 81 ms p95, including submission of both frames.

Synthetic 50 and 100 train views measured 58.9 and 59.2 fps warm with at least 31 and 39 train centres in frame respectively. The 100-marker view measured 46.6 fps. These workloads exercise rendering and basic movement only. The playable railway has one engine. Reservations, accounting, traffic fairness and campaign replay remain outside A.

### Playtest boundary

A has no score, operating clock, deliveries, capacity changes, money, shop or second train. Length is shown on edits. Two test routes can be chosen when a passing loop exists. The table, history and preferences are local to this session. There is no campaign save. The iPad report came from the subsequent GitHub Pages playtest.

The owner’s iPad observations are recorded above. The [five-player study](prototype.md) still has no voluntary rebuild count. Its signal is three new players choosing to rebuild after completing a circuit. Automated play cannot establish that preference.
