# Ironwood · Milestone A

**Local working note · Willowmere · seed 1830**  
Scope ends at [A, a railway worth watching](implementation-handoff.md#build-sequence-and-acceptance-gates). The owner completed one iPad playtest. This revision addresses that feedback and stops before Milestone B. The architecture and art decisions are in the [technical design](technical-design.md), including ADR 002 for Goal Planner.

## Launch

From the repository root with Node 26 and npm, run `npm.cmd ci` and `npm.cmd run dev`. Open the loopback URL Vite prints. For the tested Windows x64 versions, first run `npm.cmd run runtime:win` and prepend `.local/runtime` to the current shell's PATH as shown in [the README](../README.md#play-milestone-a). The checksum-pinned Node download had a valid OpenJS signature. This leaves the system-wide Node selection intact.

Join the two brass pins, change the bend if desired, confirm and press **Dispatch**. The keyboard sequence is N, Enter, N, Enter, Enter, Space. F follows Chestnut, Q and E rotate, H returns to the table, and 1, 2 and 3 set 1×, 2× and 4×. Use **Find** or L to locate a station, train, junction or track section. Try **Junction** after the first connection. Switch routes before departure. Ctrl+Z and Ctrl+Y undo and redo. A reload starts afresh.

[Tunnel reveal](evidence/tunnel.png) · [Find on map](evidence/directory.png) · [Junction signs](evidence/junction.png). These are unedited Windows WebKit captures of the updated production game at the reported iPad viewport of 1210 × 748 CSS pixels and DPR 2.

Earlier build · [Opening view](evidence/willowmere.png) · [Adding a turnout](evidence/turnout.png) · [Following Chestnut](evidence/chestnut.png). All three are unedited 1280 × 720 captures of the interactive game in Windows WebKit.

## Implementation log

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

## First iPad playtest and refinements · 2026-12-15 UTC

The owner liked the sound, zoom and overall appearance. They found the tunnel cut abrupt, station search hard to discover and the junction symbol too small. A pinch near the controls could also magnify the entire Safari page, after which the canvas intercepted the attempt to zoom out. The device measurements below came from that first build, before these changes.

- In follow mode, the [tunnel opening](../src/render/tunnel.ts) travels with the engine, wagon and guard van. Near rock and the shadows of objects on the hill use the same ordered dither as the foreground trees. The hill stays intact in the ordinary table view. [Visual tests](../tests/e2e/visual.spec.ts) compare both portals across a 4 mm step and the same camera with and without the reveal. In the side-on WebKit fixture, the opening at 42 m changed 7,094 of 50,176 pixels in a 224 × 224 crop. The bridge still occludes the train.
- The magnifying glass opens [Find on map](../src/ui/directory.tsx) with both stations at the top. Tap a row to show it on the map. L focuses the field for keyboard search. A station and its platform have separate results. Enter shows the first match and Escape clears before closing. The search field stays put as results change. A compact layout keeps the first result visible above a landscape keyboard. Station labels now use the building coordinates and the new zoom level when centring the view.
- The [junction sign](../art/icons/icons.clipen) grew from 23 px to 34–44 px, with a heavier fork and lamp. The toolbar and Find list use the same new outline. The Clipen build verified all 32 shapes and checked area after reimport. [Directory tests](../tests/e2e/directory.spec.ts) cover touch, keyboard, filtering, focus and junction sizing.
- The [touch controls](../src/input/controls.ts) guard against Safari page gestures starting over buttons or gaps. Dialogs keep vertical scrolling. A tab already magnified releases touch gestures to the browser until normal scale returns. [Gesture tests](../tests/e2e/gestures.spec.ts) check event cancellation on all three engines. Chromium also exercised two-finger zoom and twist, a pinch over the menu, one-finger scrolling and a real inward pinch from a forced 170% page scale back to 100% without moving the railway.
- Windows WebKit can exercise the event handlers and viewport layout. The native iPad Safari gesture recognizer and on-screen keyboard still need physical confirmation on the updated build.
- The owner wants **clearer feedback at stops** so arrival, the time spent at the platform and departure are visible on the railway. A short loading or unloading animation is a candidate. This pass preserves the existing timetable, audio and camera controls. It adds no cargo rules or Milestone B systems.

## Verification

Checked the stable distribution tags on 2026-12-14 Pacific time. The tested local runtime is [Node 26.15.0](https://nodejs.org/en/blog/release/v26.15.0) and [npm 12.2.3](https://registry.npmjs.org/npm/latest). [Three.js 0.187.0](https://registry.npmjs.org/three/latest), [Vite 8.4.3](https://registry.npmjs.org/vite/latest), Preact 11.3.0, Zod 4.6.7, TypeScript 7.0.2, Playwright 1.66.0, Vitest 5.1.2, fast-check 4.11.0 and the two type packages are pinned in the [project](../package.json) and [lockfile](../package-lock.json). All ten direct packages matched their published latest tags. `npm.cmd outdated --json` returned an empty object.

The CLI, WebKit, Chromium and Firefox agree on every checkpoint for the bent route and the turnout. Seed 1830, build `ironwood-a/0.1.0`, content `05087ef7`, rules 1. All runs visit Alderbrook, Pine Ridge, then Alderbrook. The replay command defaults to a bent connection. A single click on each pin and confirmation gives the straight connection.

| Route | Length | Ticks at 20 Hz | Final hash |
| --- | ---: | ---: | --- |
| Straight | 62.352 m | 606 | `f3f9b9eb` |
| 1.0 m bend | 62.724 m | 611 | `56adfe58` |
| Second route, −1.4 m bend | 63.056 m | 613 | `8b043653` |

## Checks and outstanding evidence

- `npm.cmd ci`, `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run build`, `npm.cmd run replay -- --seed 1830` and `npm.cmd run dev` passed. Vitest ran 25 tests in seven files, including generated geometry cases, wheel phase at rest, uninterrupted coupling, grade seams, equal-length route fingerprints, history, speed changes and tick recovery. The development server returned HTTP 200 on loopback. `npm.cmd run check` also passed on the revised build. Its 22 production files total 1,641,698 uncompressed bytes. The entry HTML SHA-256 is `bcaa9c730c19a48bb8994c6a4e09b9f9276fc347e341e6676ba89fd6e5b68051`.
- Install test browsers once with `npx.cmd playwright install webkit chromium firefox`. Run `npm.cmd run test:e2e` for the [browser suite](../tests/e2e). The final four-worker run passed **64 checks with zero failures and five capability skips** in 46.6 seconds on Windows. Coverage includes all four iPad reports. The engines were WebKit 27.2, Chromium 160.0.8195.19 and Firefox 162.0. The two multi-touch injection scenarios use Chromium’s protocol and skip on WebKit and Firefox. The Web Audio analyser was skipped on the WebKit build without AudioContext. Tap-only editing, PCM media playback and all visual comparisons passed on all three. The verification build adds the isolated engineering fixture. The normal build includes no fixture, GLB, gateway, native tools, or source atlas.
- WebKit on Windows sometimes sent the end event without a preceding playing event for a short clip. Firefox could send the playing event twice. The PCM test now checks media time, volume, end events and actual play requests while muted. Chromium and Firefox also measure the Web Audio output. The owner reported that the sound on iPad was good. During parallel testing the Windows WebKit fallback sometimes paused a newly loaded clip at zero. The event trace showed a redundant seek before any audio had played. [PCM playback](../src/render/sound.ts) now rewinds only a voice that has advanced. With four workers, the same 12-run check went from three failures to 12 passes. No samples, mix levels or Web Audio settings changed.
- In the [visual checks](../tests/e2e/visual.spec.ts), thirteen positions at eight yaw angles exercise both stations, the tunnel, cuts through scenery and partial bridge occlusion. Eight close views compare the packed and reference sheets at a tolerance of 0.1% changed pixels per crop. The marker test checks zoom thresholds, facing and selection. Repeated edits leave geometry and texture counts unchanged.
- A separate test served the normal production output locally below `/ironwood/`. WebKit with a 1024 × 768 CSS viewport, touch and DPR 2 rendered a 1024 × 768 world. Tapping the ends, bending the line, adding a junction, travelling at 4×, following, rotating, pausing, resuming, returning to Alderbrook, undoing and redoing all worked. The revised production bundle also ran at 1210 × 748 with touch and DPR 2. Search, keyboard focus order, the gold station label, both junctions, a pause inside Hollow Hill, camera rotation, arrival and undo/redo all worked. Both checks completed without page errors or failed requests. The normal bundle excludes the verification speed multiplier.
- **Primary platform** is WebKit. The owner prefers WebGPU if legacy support would cost visual quality or performance. A retains the approved Three.js WebGL 2 stack. All intended art and effects are present. This Windows WebKit runner exposed no `navigator.gpu`, and a usable WebGPU device was unavailable in the other local headless runs. These tests cannot establish a WebGPU speed comparison. No second renderer or reduced art set was introduced.
- **Still unmeasured** are sustained dispatch on the iPad, iPhone Safari, Android Chrome, an integrated desktop GPU, power draw and thermal behaviour. The benchmark plan's 15-minute warmup and two-minute mobile measurement remain open.

## WebKit performance

### Physical iPad · Safari 27.2 · 2026-12-15 UTC

The owner's [GitHub Pages build](https://matiasfr.github.io/ironwood/) reported a five-second orbit at **60 fps**. The report was exported during planning at 1210 × 748 CSS and backing pixels, DPR 2, zoom 1.377. The scene reported three vehicles, 6,841 layers and 26 draws. No errors were recorded. Safari returned a WebGPU adapter. Three.js rendered this sample through WebGL 2, so a WebGPU performance comparison remains open.

| Sample | Frames | Average fps | Median | p95 | Maximum | Over 33.4 ms | Over 50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Five-second spin | 300 | 60.00 | 17 ms | 17 ms | 17 ms | 0 | 0 |
| Recent at export | 300 | 57.76 | 17 ms | 25 ms | 55 ms | 6 | 1 |

Both samples reported 1 ms p95 CPU work. [The probe](../src/ui/diagnostics.ts) clears its 300-frame history when the spin starts, temporarily turns off follow, then restores it. The recent window can overlap the spin. It cannot establish independent moving-train performance. The built-in seed 1830 replay agreed with a fresh local CLI run at 611 ticks, content `05087ef7` and final hash `56adfe58`. That replay runs separately from the player's route.

### Earlier Windows automation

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

## Playtest boundary

A has no score, operating clock, deliveries, capacity changes, money, shop or second train. Length is shown on edits. Two test routes can be chosen when a passing loop exists. The table, history and preferences are local to this session. There is no campaign save. The iPad report came from the subsequent GitHub Pages playtest.

The owner’s iPad observations are recorded above. The [five-player study](prototype.md) still has no voluntary rebuild count. Its signal is three new players choosing to rebuild after completing a circuit. Automated play cannot establish that preference. Milestone B remains unstarted.
