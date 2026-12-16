# Ironwood | Technical design

**Authoritative architecture specification · 2026-12-14 · Three.js selected**

[Design index](README.md) · [Astra implementation handoff](implementation-handoff.md) · [Prototype and playtests](prototype.md)

Build the full game as a browser application with **strict TypeScript, Three.js WebGLRenderer (WebGL 2), a Preact interface and a deterministic simulation that runs without a browser**. Serve a versioned static build over HTTPS. Preserve the Sculta → BoneDry → GLB → offline slice workflow. The most important custom graphics work is a depth-tested batch of pixel slices shared by trains, structures, terrain and track.

The gameplay chapters own D01–D48. This document owns production architecture and technical requirements. The handoff defines the scope and acceptance gates for the first local vertical slice. The owner selected Three.js after five interview rounds. The implementation choices below are the working engineering baseline. Exact tick frequency, chunk dimensions, asset packing, benchmark fixture sizes and quality thresholds are adjustable with evidence. At discovery the repository contained the train experiment. The game and benchmark remained unimplemented.

| Read first | Use for |
| --- | --- |
| [Requirements](#production-requirements) · [Boundaries](#architecture-boundaries) | Product targets, dependency direction and responsibilities |
| [Rendering and assets](#rendering-and-asset-production) · [Interface](#interface-accessibility-and-sound) | Pixel stacks, terrain, controls, access and audio |
| [Simulation](#deterministic-simulation) · [Saves](#saves-and-interruption-recovery) | Rules, traffic, replay, persistence and migration |
| [Dependencies](#dependency-budget) · [Workflow](#development-release-and-rollback) | Package choices, tests, AI-assisted maintenance and distribution |
| [Risks](#technical-risks-and-mitigations) · [Benchmark](#benchmark-specification) | Failure signals, mitigation and performance evidence |
| [Decision matrix](#weighted-decision-matrix) · [ADR 001](#adr-001) · [ADR 002](#adr-002) | Engine comparison, browser architecture and offline asset orchestration |

## Production requirements

| Area | Production requirement |
| --- | --- |
| Release | Full desktop browser game, landscape tablets and landscape phones. Standalone site. Online launch, then a loaded campaign can finish offline. |
| Input | Mouse, touch and full keyboard operation. On touch, tap endpoints, adjust large handles and confirm. Preserve assisted drawing and reversible planning. |
| Art | Genuine stacks nearly everywhere, including terrain and track. Maintain the chunky 64-pixel locomotive style. Scripted models, repeatable bakes and separate corrections. |
| Camera | Smooth 360° orthographic yaw with optional snap points, fixed elevation, zoom and follow. Moving direction and queue markers at overview scale. |
| Atmosphere | Baked shading, changing daylight tint, soft contact shadows, lamps and steam. Warm wood and a softly blurred room frame the railway. |
| Scale | 50–100 trains on a late regional table as a performance target, with no new gameplay cap. Target 60 fps at 1080p on recent integrated graphics, sustained 30 fps on midrange phones after 15 minutes and 60 where practical. |
| Rules | Traceable cargo and passenger groups. Identical authoritative results across supported browsers with the same version, content, seed and command stream. |
| Persistence | Local autosaves, near-interruption recovery, portable backup of campaign and hobby room, developer-authored expansions. No account required. |
| Access | Screen-reader access to network information and receipts, full keyboard actions, adjustable UI, remapping, reduced motion and non-color cues. |
| Maintenance | Text-first edits, fast seeded command-line checks, browser preview, real device checks and player-exported diagnostics. |

## Architecture boundaries

Use one package and one lockfile initially. The following names describe responsibilities, with no proposed internal framework or runtime plugin system.

| Boundary | Owns | Contract |
| --- | --- | --- |
| Content | Stable definitions for engines, badges, eras, recipes, maps and asset references | Validate once, reject broken references and supply immutable definitions plus a content hash. |
| Simulation | Network, motion, reservations, shipments, scores, randomness, progression | Accept canonical commands and fixed ticks. Return authoritative state, a ledger and ordered events. No DOM, GPU, storage or wall-clock calls. |
| Session | Planning history, phase transitions, replay, save transactions and playback speed | Translate input into validated commands. Publish previous and current poses, changed IDs and summaries. |
| Presentation | Three.js table, screen-space markers and Web Audio | Interpolate poses, draw visible batches, play event cues. Camera, steam and audio never change outcomes. |
| Interface | Preact, semantic HTML, CSS and input mappings | Expose the same commands to keyboard, touch and pointer users. Read accessible summaries from the same ledger that drives effects. |
| Platform | IndexedDB, import/export, loading, focus and diagnostics | Handle browser capabilities at the edge. A test runner can supply in-memory substitutes. |

**Example.** A player taps a second station. The preview displays the fitted curve and its cost. Confirming sends one quantized edit to the simulation. Acceptance invalidates only affected routes and terrain chunks and schedules an autosave. When a delayed train finally delivers, one ledger entry drives the station popup, badge sequence, spoken summary and receipt. A second tap, animation replay or screen refresh cannot pay it again.

Start with a single main loop. The simulation advances in small fixed steps, rendering interpolates, and HTML receives event-driven updates. Reuse buffers for moving objects. Do not rebuild the component tree for each wheel position. Move the simulation to one dedicated worker only if measured CPU contention survives routing and allocation fixes. The same command and snapshot types can cross that boundary.

## Rendering and asset production

### What the prototype establishes

The [model](../prototypes/train-stack-test/train.sculta) has 13 parts, including four wheels. The [rig](../prototypes/train-stack-test/train.bd) defines a 1.2-second wheel loop. The [animated GLB](../prototypes/train-stack-test/train_anim.glb) contains that duration. The [manifest](../prototypes/train-stack-test/train_manifest.json) specifies 12 frames at 12 fps, so the [viewer](../prototypes/train-stack-test/viewer.html) shows a one-second cycle. It draws each layer separately in Canvas 2D and reads pixels back for a silhouette. Use the [eight-angle sheet](../prototypes/train-stack-test/train_stack_check.png) as the style reference. The viewer tests one isolated object and supplies no evidence about fleet performance, bridges or replay.

| Observation from the existing asset | Consequence |
| --- | --- |
| 64 × 28 texels per slice, 41 layers at 26 voxels/m, 12 poses | Retain the chunky scale. Improve rod visibility, coupling points and silhouettes at the same density first. |
| [Atlas](../prototypes/train-stack-test/train_anim_slices.png) is 2,624 × 336, alpha is always 0 or 255 | Treat solid art as opaque cutouts with depth writes. Steam and glows use a separate pass. |
| Of 492 cells, 172 are byte-distinct. Layers 13–40 never change. | Shared RGBA8 data could drop from 3.36 to 1.18 MiB per model before padding, indexing or GPU overhead. The frame-time effect remains unmeasured. |
| The animated export loses explicit emissive factors present in the [static GLB](../prototypes/train-stack-test/train.glb). The [slicer](../tools/glb_to_slices.py) also recognizes lamp names. | Supply explicit lamp and steam anchors in the asset metadata. Do not infer all effects from colors or names. |

### Authoring contract

Use [Goal Planner](https://github.com/wrong-nebula/planner) to coordinate offline model and animation builds from milestone A onward. Keep the product graph in the project and pin the gateway revision. Request only the assets needed. Independent models can build in parallel, and each rig consumes its declared model output. Use the same graph for supported preview and validation jobs when this saves repeated work. See [ADR 002](#adr-002).

1. Keep the original experiment intact. Author parameterized Sculta geometry in meters, facing +X with +Z up. Retain named parts and the [four-view reference](../prototypes/train-stack-test/train_4view.png). Rig moving assemblies in BoneDry when needed. Use a static GLB for fixed objects.
2. Bake offline with a pinned version of the existing Python, NumPy and Pillow pipeline. Convert glTF +Y-up once to the game convention using position `(x, -z, y)` and quaternion `(qx, -qz, qy, qw)`. Keep image-row orientation explicit. The inspected exports identify Sculta 0.4.7 and BoneDry 0.2.0. Record actual tool versions, source hashes and bake settings when regenerating. The supplied binaries are Windows tools. Make ordinary game builds consume baked assets without a native tool install.
3. Extend the PNG and JSON contract with schema version, stable asset ID, bounds, cell rectangles, layer pitch, pivot, pose-to-cell indices, source duration, wheel radius, front and rear coupling anchors, lamp and chimney positions. Preserve baked four-band shading. Keep optional corrections in separate source data applied before deduplication. Pack nearest-filtered pages with gutters and check the device texture limit. A repeated locomotive shares its atlas.
4. Validate alpha, bounds, axis conversion, contact height, coupler alignment, clip continuity and loop direction. Check silhouettes against the eight reference angles and a slow continuous spin. Review generated differences. The first slice can consume the current atlas directly with a small metadata adapter.

### Depth and drawing

Use one [Three.js orthographic camera](https://threejs.org/docs/pages/OrthographicCamera.html) and one WebGL 2 context. Make Z the up axis. Start near 34° above the table to match the viewer’s 0.56 ground foreshortening. Calibrate vertical scale separately against the reference because the viewer offsets slices by one pixel independently of pitch. Lock that projection for the art set. Allow continuous yaw with optional snaps, pan, follow and zoom. Use the same projection for hit testing and overlays.

- **Layer batches.** Use [instanced quads](https://threejs.org/docs/pages/InstancedBufferGeometry.html) grouped by atlas page, material and visible region. A compact instance supplies object pose, slice elevation and atlas rectangle. Transform each layer in world space. In a small GLSL material, discard transparent texels before writing color and depth. Render opaque cutouts with depth testing and writing enabled. A bridge deck can hide the chimney while leaving the front visible. Avoid one scene object per layer and global whole-train sorting.
- **Track and terrain.** Keep a smooth authoritative curve with a distance and grade table. Sample it into occupied sleeper, rail and ballast cells on one world-aligned grid. Build horizontal strata for those cells, terrain, bridge supports and decks. Preserve holes for tunnels and separate crossing heights. Cache static chunks with a one-cell neighbor border for seam decisions. Give each cell one owner, resolve overlapping materials once and rebuild only dirty chunks and affected neighbors. Keep a lightweight preview separate from committed content.
- **Coverage.** Skip empty spans and fully enclosed interiors while keeping every exposed step and tunnel wall. At steep edges or high zoom, test thin vertical side faces on exposed slice boundaries if horizontal slices separate. Preserve the stepped silhouette and genuine layers. Never flatten a track, train or bridge to hide a sorting defect. Validate with a camera orbit across chunk seams and overlapping routes.
- **Motion.** Interpolate from simulated distance along the actual path history through junctions. Sample each vehicle’s front and rear support points to derive its center, yaw and grade. Store enough path for the whole consist, including at sunset. Wheel phase follows distance divided by circumference, with direction and phase preserved at rest. Drive rods from that phase. Keep steam anchored in world space after emission.
- **Atmosphere.** Apply a daylight tint to baked colors, soft contact shadows at the correct supporting height, warm lamps and bounded steam particles. Draw translucent effects after solids, depth-tested with depth writes off, ordered where they overlap. Hide intervening tunnel cutaway slices for a followed train. Use a preblurred room, wooden table edge and restrained shadows. If outlines help, use a low-resolution mask pass. Avoid CPU pixel readback during play.
- **Pixel clarity.** Start with a 960 × 540 world target at 1920 × 1080 output and nearest upscaling. Scale the world independently of crisp HTML. Prefer integer presentation scales and test motion for shimmer. Round once at composition where needed. Rounding each wagon or slice independently causes jitter. Constrain device-pixel-ratio growth on phones. See [WebGL batching and resolution guidance](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices).
- **Overview.** Cull offscreen chunks, then simplify scenery and tiny vehicles by projected size. Transition to moving direction markers, queue counts and non-color route patterns with different entry and exit thresholds to prevent flicker. Preserve the selected train and route. Zooming back restores articulated stacks at the same simulated position. The whole network continues at every zoom.
- **Recovery.** Feature-test WebGL 2 and required texture limits. If unavailable, explain the limitation and keep backup export available. Pause presentation on context loss, rebuild GPU resources from retained assets on restoration and resume from unchanged simulation state.

## Interface, accessibility and sound

- **Construction.** Tap start and destination, then tap a handle and nudge it or drag to refine. Confirm is one undoable action. Use a visible list for ambiguous picks, including upper and lower tracks. In navigation mode one finger pans. Two fingers zoom and rotate. Cancel partial gestures on interruption. Limit custom touch handling to the board. Preserve page zoom outside it.
- **Keyboard.** Provide a searchable list of stations, trains and junctions, a movable map cursor with fine/coarse steps, snap cycling, handle selection, nudge, confirm and cancel. Expose pan, rotation, follow, playback, badge arrangement and every menu action without a drag. Restore focus after closing panels. Retain [proposed desktop bindings and accessibility features](presentation.md) as remappable defaults. See [W3C guidance for dragging alternatives](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html).
- **Small screens.** Use one collapsible bottom or side panel at a time, safe-area insets, large handles and roughly 44–48 CSS pixel action targets. Keep active endpoints visible above panels. Test a compact 640 × 360 CSS viewport with enlarged text. Use full-screen receipts and an expandable station list when needed. Retain the view and selection on resize.
- **Accessible information.** [Canvas pixels carry no semantic object information](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/canvas). Supply actual HTML lists, headings, buttons and receipt tables. Expose queue reason and duration, demand, stock, route sequence, badge eligibility and both money totals. Announce selections, phase changes and user-requested summaries. Avoid live announcements for every train. Use patterned routes, icons and text. Test keyboard-only completion, VoiceOver, TalkBack and a desktop screen reader. A fully nonvisual spatial editor remains outside the agreed scope.
- **Sound and motion.** Unlock [Web Audio](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices) on an intentional interaction. Pool nearby clatter and steam voices, prioritize the lever and whistles, combine rapid scoring accents at fast-forward and offer independent levels. Reduced motion disables animated camera travel and reduces steam and scoring motion. A receipt remains available for missed cues.

### World Entity & Interactive Affordance Acceptance Rule

For every new visible entity, declare whether it is actionable, what activation does, which inputs support it, what the player sees and hears in confirmation, and which automated test proves it. Feedback must remain clear with sound muted and motion reduced. An entity that wears an interactive treatment inherits its full contract.

**A map nameplate is a promise.** Reserve enamel signs for `PlaceNameplate` buttons with a unique service stop ID, an accessible name and a clear 44 × 44 CSS px minimum target. The sign, the model and Find must open the same named plaque. The sign and Find frame the destination. A model tap preserves the camera. Keep available stops in Find even when a sign would cover a handle, train or payment. Give scenery its own caption style. Verify [input parity](../tests/e2e/parity.spec.ts) separately from [visible target geometry](../tests/visual/nameplates.ts).

## Deterministic simulation

### Commands, time and replay

- Only validated commands mutate plans. Use stable IDs for nodes, curved edges, facilities, stock, trains, routes, shipments and content. Quantize canonical edit parameters before costing and commitment. Do not replay screen coordinates. Preview and commit use the same geometry and price functions. Commit an edit atomically or return an actionable error. Keep unlimited undo, redo and reset for the current planning phase, separate from the departure snapshot.
- Auto-route runs in the editor. Record the selected bend in an ordinary build command. For a compound curve add integer-millimetre cubic controls and intermediate knots in travel order. Revalidate the curve from those parameters on replay. The search, pointer samples and cache stay outside the journal. One confirmed line creates one editable, splittable section and one history entry.
- Start at **20 fixed ticks per simulated second**. A regular 30–45 second dispatch uses 600–900 ticks. Test 1×, 2× and 4× by executing the same ordered ticks. Longer working hours add ticks. Speed and display refresh affect viewing only. Let overloaded playback take longer instead of skipping operations. Pause on tab hiding and resume intentionally without a wall-clock catch-up burst.
- Use integer units for tick counts, distance, speed, capacity and money with explicit rounding and validated safe bounds. Carry fractional distance remainders forward. Quantize curve controls, sample with a fixed subdivision rule and specify integer distance rounding. Keep [implementation-dependent math approximations](https://tc39.es/ecma262/multipage/numbers-and-dates.html) such as trigonometry out of authoritative branch decisions. Use integer or rational multipliers. Use BigInt for unbounded valuation and [decimal strings in JSON](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/BigInt#use_within_json).
- Version the pseudorandom generator. Isolate named streams for maps, offers, events and simulation. Snapshot stream states and outstanding offers. Cosmetic draws can never consume those streams. Resolve simultaneous requests by documented priority, then stable ID. Commit events in canonical order. Replays carry build ID, content hash, rules version, seed, initial state and ordered commands. Compare periodic hashes of sorted authoritative state and ledger, excluding camera, particles, audio and storage timestamps.
- Separate data from behavior. First-party packs supply stable keys for maps, engines, eras, goods, recipes, prices and badge parameters. Validate references, ranges and effect graphs before a run. New effects use tested, typed handlers. Reject cycles, bound retriggers and apply positional effects in a fixed order. Keep old identifiers or supply explicit migrations. Public scripting and third-party mods are outside launch scope.

### Traffic, cargo and scoring

**Traffic must progress on every admitted serviceable network (D46).** Precompute connected paths and conflict sets after affected edits. Start with atomic reservations from a safe point to the next guaranteed safe space, including the entire train’s clearance. Acquire every needed resource together. Never enter a conflict while waiting to acquire its exit. Release track only when the tail clears. Abstract station waiting space separately from limited loading capacity.

For the slice, reserve through to the next station where a shorter safe segment cannot be established. Admit a passing loop as a waiting point only if the consist fits and the exit cannot form a circular wait. Preflight reachability, train length, opposing movements and safe endpoints. Give the oldest eligible request priority and prevent younger conflicting departures from repeatedly taking a needed free segment. Explain unsupported layouts before commitment. Aging alone cannot prove progress. Log blockers, generate cyclic cases and verify that every continuously serviceable request eventually clears. Distinguish a supply wait from a traffic wait. A diagnostic watchdog must never silently teleport a train.

Preserve train positions, cargo, unfinished trips and reservations at sunset and across expansions. After a track edit or route switch, compare the occupied rail from the last axle to the front buffer on the surveyed road. Keep the train in place if the geometry matches, including across a new junction. Otherwise quote its return before confirmation, clear its reservation and put it at its last stop with its cargo and no revenue. Use separate berths for opposing trains. If the wharf closes, use the preceding private berth. A loaded consignment retains its promised buyer and can prevent a switch that would remove that buyer.

Group demand only where origin, destination, stage and routing constraints agree. Keep count, lineage and prior payments through splits, transfers and merges. Route passengers by destination when that production feature arrives. Cache routing by network revision and demand class.

Each accepted productive leg has a unique settlement ID. A transfer or repeated event cannot pay twice. Record all expenses once. Use the same ledger for popups, badge highlights, receipts, guidance and progression. Separate spendable capital from era valuation growth. Reproduce [+$650 and +31,200](economy.md). Keep unresolved shared-cost allocation, rescue interactions and balance values configurable in the slice.

## Saves and interruption recovery

The lifecycle is planning → committed departure → automated dispatch → frozen receipt → rewind or accept → era resolution when due → next rewards and draft or ending. A pending receipt may display projected totals. Only acceptance or a separately recorded subsequent decision commits permanent progress.

| Boundary | Durable action | On reopening |
| --- | --- | --- |
| Planning, draft, shop, rescue and event decisions | Save confirmed edits and choices, history sufficient for planning undo, offers, balances and RNG. Exclude gestures in progress. | Restore the last durable decision and the correct phase. |
| Lever pulled | Validate and commit the immutable departure snapshot, run/day/attempt ID, content version, ledger baseline, RNG and tick zero before movement. | Resume the same committed plan. |
| Dispatch | Persist a small tick cursor roughly every two seconds and on hiding when possible. Retain the departure. | Replay silently to the last durable tick, reconstruct the ledger and pause near the interruption. No rewind is consumed. |
| Sunset | Write the final state and pending receipt together. Keep the departure. | Return to the receipt with the same choices. |
| Rewind | Restore the departure, ledger, offers and RNG. Decrement the allowance outside the restored snapshot in the same transaction. | Return to editable planning without a reroll or permanent reward. |
| Accept | Atomically record acceptance ID, campaign, profile changes and next phase. Key each later grant, rescue or draft by its own decision ID. | Resume the pending choice or next phase without duplicating a reward. |

Use [IndexedDB transactions](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API) with a generation counter, previous good save and last committed pointer. Reject stale writes from another tab or an old tick cursor. Serialize writes and check the generation inside the transaction. Report failed/quota-limited saves visibly, retain the old generation and offer retry and portable export. [Visibility changes](https://developer.mozilla.org/en-US/docs/Web/API/Document/visibilitychange_event) supplement periodic writes. A closing tab cannot guarantee completion.

Export a bounded, versioned JSON envelope with schema, build and rules versions, content hash, campaign, hobby-room profile, recovery data and checksum. Validate before replacing anything. Preview conflicts, retain a backup and migrate a copy one version at a time. Keep profile and run logically distinct. Request persistent storage when appropriate and make backups easy to find. [WebKit decides whether to grant persistence](https://webkit.org/blog/14403/updates-to-storage-policy/). Local data can be lost.

**Updates.** Require identical outcomes for same-version replay. Historical replay under changed rules is outside scope. Finish interrupted dispatches under their original rules before migration. Retain the matching versioned recovery artifact on the same origin for supported saves. If unavailable, preserve the original, offer export and explain the incompatibility. Never resimulate a committed day using new rules without consent. Test migrations for planning, dispatch, pending receipt and accepted rewards.

### D1 storage contract

[SaveManager](../src/persistence/manager.ts) connects the session journal to the [native IndexedDB store](../src/persistence/store.ts). The browser database is `ironwood`, version 1. Its `saves` object store contains a small `head`, a checksummed `index-backup`, two alternating `campaign/` and `profile/` pairs and one pre-import `backup`. The head records a monotonic generation, the current and previous slots, the run and decision identity, a seal and any dispatch cursor. The separate index backup omits the live cursor and records which slot committed last. If that pointer is lost, recovery verifies both books and repairs the index with a new generation. It never infers commit order from the length of a run. Node tests substitute an in-memory transactional driver. A browser storage error stays visible and offers retry or export. The player may explicitly continue without saving.

- Each confirmed command or sunset freezes the data before joining a serial queue. A read/write transaction checks the generation and decision inside the transaction, writes the inactive pair and switches the pointer. The promise resolves on transaction completion. The most recent acceptance ID and every decision’s journal position belong to one run ID. A conflicting tab must reload or export its own copy.
- During a trip the campaign row holds the immutable departure at tick zero. Only the small index rows change at approximately two seconds of playback, a speed change or pause, including when hidden. The cursor is bound to the departure seal and attempt. Damaged cursor data can fall back to the sealed departure without spending a watch. A damaged campaign or profile falls back as a pair to the preceding good slot. Neither path mixes generations.
- [Recovery](../src/session/session.ts) reconstructs the confirmed command history, including planning undo and redo, offers and RNG, then runs the active departure silently to the durable tick and pauses. The [schema](../src/persistence/schema.ts) verifies the complete materialized railway, allowances and any pending receipt against replay. Imported state objects never drive game logic. The separate [profile](../src/persistence/profile.ts) records discoveries, accepted engine service and completed campaigns.
- **Save & export** writes schema 1 JSON, bounded to 4 MiB and 12,000 journal decisions. These file limits leave long local Sandbox sessions playable. The FNV-1a fingerprint detects accidental changes. It provides no authentication. Zod checks the envelope, profile, command types, field bounds and content identity before a separate session can be previewed. Confirming replacement stores both incoming books and the previous local pair with its current cursor atomically. The next import replaces that backup. Browser persistence is opt-in and the browser can decline.
- This is the first durable schema. C+ had no persistent campaigns to migrate. D1 requires the matching schema, build, rules version and content hash. A mismatched local save is protected and can be exported for its original build. There is no cross-version playback or migration artifact yet. The earlier [handoff](implementation-handoff.md) describes the in-memory slice.

### D1 expansion points

Era definitions own the year, day count, event pair, targets, slot count, daily picks and table leaf. The final index comes from the data. Opening the harbor remains effective in later eras. The industry catalogue supplies eligible plots, price, era and clearance to the same placement and track checks. The live sawmill uses the generic industry command. The original mill command is still understood by the reference replays.

Engine IDs drive the train display, service selector, ledger and statistics. Each actual payment chooses its map anchor from the receiving stop. A new industry still needs its survey, cargo and production rules, assets, plaque and tests. A new engine still needs valid traffic paths, commissioning rules and art. D1 includes no playable Golden content.

## Dependency budget

Pin compatible stable releases in the eventual lockfile. Upgrade the renderer and its types together. No packages were installed during discovery.

| Dependency | Reason to carry it |
| --- | --- |
| [three](https://threejs.org/docs/pages/WebGLRenderer.html) | One renderer for orthographic projection, buffers, depth, render targets and shaders. Avoid a second canvas engine. |
| [preact](https://preactjs.com/guide/v10/typescript/) | Typed semantic UI for the roster, store, draft, settings and receipt. Standard DOM controls keep accessibility and focus testable. No separate state library. |
| Native IndexedDB | D1 uses a typed promise helper for transactions, changes of version and completion. A save is confirmed only after commit. |
| [zod](https://zod.dev/basics) | Validate content, backups and migrations at trust boundaries. Infer corresponding types. Keep validation and cloning out of ticks. |
| [Node.js 26 LTS](https://nodejs.org/en/download/current/), npm, [TypeScript](https://www.typescriptlang.org/tsconfig/strict.html), [Three typings](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/three) | Match the available Node major and use one reproducible command-line toolchain. Enable strict checks and indexed-access checks. Use matching `@types/three` when required by the chosen release. |
| [Vite](https://vite.dev/guide/build.html) | Fast local preview and static production assets. Run [type checking separately](https://vite.dev/guide/features.html#transpile-only). |
| [Vitest](https://vitest.dev/guide/features), [fast-check](https://fast-check.dev/docs/tutorials/quick-start/read-test-reports/) | Seeded scenarios and generated tests that shrink failures in edits, transfer accounting, badge graphs and reservations. |
| [Playwright Test](https://playwright.dev/docs/browsers) | Exercise real builds in Chromium, Firefox and WebKit. Its WebKit build differs from Safari, so retain physical device checks. |
| [wrong-nebula/planner](https://github.com/wrong-nebula/planner) | Coordinate offline asset dependencies, reuse engine processes and cache model outputs. Record the pinned revision and reproducible invocation with the bake tooling. |
| Sculta, BoneDry, Python, NumPy and Pillow | Offline authoring, animation and the [existing slicer](../tools/glb_to_slices.py). Keep the toolchain out of browser downloads and ordinary UI edits. |

Use browser APIs for events, audio, files, hashing and storage. Start without a physics engine, ECS framework, large UI kit, separate animation library, WebAssembly module, server database, analytics SDK or service worker. Each introduces a second place to debug behavior the game can already express.

## Development, release and rollback

1. **Make small changes.** Each rule or content change names its owning design decision, a seed and an expected player-visible result. Keep source definitions, test fixtures and generated art separate. AI-assisted edits should explain changed hashes, score deltas and screenshots. Review changes to expected results independently of the implementation.
2. **Fast local loop.** Proposed commands are `npm ci`, `npm run typecheck`, `npm test`, `npm run replay -- --seed 1830`, `npm run dev`, `npm run build` and `npm run test:e2e`. These are future interfaces. On this Windows host `npm.cmd` works where the PowerShell shim is blocked.
3. **Automate.** Per change, validate content, run unit and generated scenarios, compare state hashes across browsers, build and smoke-test the built assets. Pin [visual baselines to a fixed environment](https://playwright.dev/docs/test-snapshots). Test full two-era acceptance, both recovery branches, input lock, interrupted writes, offline completion and representative real devices before release. Keep human rebuild and diagnosis tests from the [playtest plan](prototype.md).
4. **Ship a self-contained session.** Keep a stable HTTPS origin for saves. Publish hashed immutable files before switching the revalidated entry document. Fetch and verify all required campaign code, data, art and sound before indicating offline readiness. Keep compressed asset bytes available locally, decode and upload only visible sets. Test cutting the network before an era expansion. Missing optional assets must not stall play. A fresh launch or discarded tab may require connectivity.
5. **Manage versions.** Promote a tested artifact through preview and production. Retain previous assets and compatible recovery code. Detect new versions at safe phase boundaries. A rollback restores a compatible build and preserves pre-migration data. Never let an older build overwrite a newer save. See [recovery rules](#saves-and-interruption-recovery).
6. **Diagnose locally.** Expose developer counters for draw calls, visible layers, frame and tick percentiles, allocation spikes, route recalculations, queue age and the last accepted command. Let players review and download a bounded diagnostic file containing version, content hash, seed, minimal replay state, tick hashes and error details. Omit free-text names, credentials, unrelated profile data and precise identifiers. No automatic uploads.

## Technical risks and mitigations

| Signal | First response |
| --- | --- |
| Frame time rises sharply under a close camera | Measure covered pixels, then reduce transparent padding, buried terrain and effects. See [rendering](#rendering-and-asset-production). |
| Mid-zoom rotation shows cracks, depth flashes or wheel slip | Compare occupancy, anchors and depth at chunk boundaries before commissioning more art. |
| Fast-forward starves input, or a phone gets slower after warming up | Profile the CPU and GPU separately. Lower visual work before altering execution placement. Preserve every tick. |
| A queue stops making progress or browsers disagree | Save the first divergent tick and wait graph. Treat the layout or scheduler defect as a release blocker. |
| A browser purges storage or an update interrupts a day | Use portable backup, committed generations, compatible replay recovery and explicit save status. |
| New asset tools or AI-generated rules silently change outcomes | Pin the tools, validate schemas, run differential fixtures and require review of changed baselines. |

## Benchmark specification

**Status · Planned, no measurements yet.** Use the selected Three.js path in a small deterministic fixture inside the eventual project. Reuse its camera, asset loader, movement and layer batches in milestone A. The fixture supplies engineering evidence alongside the vertical slice. It does not add a fourth gameplay milestone.

### Fixture

- Seed **1830**. One short curved incline over a chunk seam, a single-track bridge with an opposing approach, a lower crossing, a passing loop, a short tunnel cutaway, a station, a tall building and a grove. Use the existing locomotive, simple stacked wagons with coupler anchors and a small set of repeatable scenery assets. Include steam, lamps, a queue marker, HTML selection and day tint.
- First inspect one engine and two wagons. Repeat the module to distribute **50 and 100 trains** over distinct loops sharing a few approaches. Use five wagons per train and 40 stops as synthetic inputs. Those counts are adjustable workload assumptions. Add a crowded junction view with at least 12 consists in frame. Log visible vehicles, submitted layers, occupied pixels where measurable, draws, dirty chunks and unique texture bytes. A 100-train marker-only view cannot establish close-up performance.
- Script a full yaw sweep in both directions, camera snaps, a follow shot over the incline and beneath the bridge, a planning edit at the seam and a zoom through each detail threshold. Verify all eight reference angles, intermediate motion, direction markers, taps on overlapping paths and selected-train continuity. Benchmark one cold start and three warmed runs with the same camera path and seed. Compare packed and unmodified atlas residency, then isolate effects and scenery costs one switch at a time.
- Run dispatch at normal and fast speeds, rewind unchanged, and recover from a saved tick. Use simple scripted loads and one ledger fixture. Add complete accounting, offers and reservations to the same tests as B and C supply them. Keep isolated geometry tests distinct from claims about traffic progress.

### Evidence and acceptance

| Test | Proposed pass condition |
| --- | --- |
| Desktop | Recent integrated GPU, 1920 × 1080 output. Aim for 60 fps with a 16.7 ms frame budget. Measure Chrome, Firefox and Safari on supported systems. Record p50, p95, p99, missed refreshes and frames over 50 ms. |
| Mobile | Physical midrange Android Chrome and iPhone Safari in landscape, plus tablet smoke checks. After a 15-minute repeated workload, sustain 30 fps or better during the next two minutes with a 33.3 ms budget. Target 60 where practical. Record heat-related slowdown, resolution and power mode. |
| Pacing | For each measured view, target at least 99% of the target average rate and p95 presented intervals within 5% of the target interval, allowing refresh jitter. Report continuous motion separately from loading. Investigate repeated stalls over 50 ms even if the average passes. |
| Correctness | Zero wrong bridge occlusions, holes between chunks, moving wheels at rest, detached wagons, invalid picks or shifted selections. Match saved reference views in a fixed environment. Review rotating footage separately for shimmer. |
| Simulation | Same tick hashes, queue order, cargo, balances, valuation and offers across normal, accelerated, recovered and unchanged replay on the same build. Compare rewind allowance separately because it is consumed intentionally. Report CPU time per tick and the first divergence. |
| Reliability | After repeated edits, zoom cycles and context loss, restore the same state without unbounded resource growth. Test offline era transition, storage denial and import failure when persistence is integrated. |

Record build and content hashes, browser, device, GPU when available, viewport, world resolution, pixel ratio and quality tier. Capture CPU work separately from frame intervals, plus disjoint-checked [WebGL 2 GPU timer queries](https://developer.mozilla.org/en-US/docs/Web/API/EXT_disjoint_timer_query) where available. Report unavailable counters explicitly. Keep the seed, replay and frames for each failure. Compare a physical phone against its own warmed baseline.

If fill rate dominates, reduce transparent area, hidden strata, steam and world resolution. If submissions dominate, inspect atlas splits, chunk sizes and buffer churn. If ticks dominate, inspect route invalidation and queue contention before trying a worker. Re-test the same camera path after each change. Keep the agreed art, network size and simulation outcomes intact.

## Weighted decision matrix

**Three.js is selected.** Babylon.js is the closest alternative. The one-point difference is too small to establish a speed or quality advantage. These scores estimate engineering fit from the interview, local assets and linked documentation. No engine has been timed on Ironwood.

### Requirements that a score cannot override

- The full campaign must work on desktop browsers, landscape tablets and landscape phones, including Safari and Android Chrome. A fresh launch needs a network connection. A loaded campaign must survive loss of that connection.
- Use actual pixel stacks on rolling stock, scenery, track and terrain. Preserve the ability to follow a train under a bridge through a full rotation and to read queues at table scale.
- Sustain 60 fps at 1080p output on recent integrated desktop graphics and 30 fps on midrange phones after 15 minutes. Keep 50–100 trains simulated even when represented by markers.
- Match authoritative outcomes across supported browsers for a fixed build, content, seed and commands. Provide full keyboard control, accessible network information and recoverable local saves.

The [benchmark](#benchmark-specification) tests the riskiest assumptions. The full acceptance suite still applies to the finished game. A candidate that fails a required device or behavior needs a fix or replacement regardless of its score.

### Weighted assessment

Rate each axis 1–5. **5** means a strong direct fit, **4** bounded integration work, **3** significant integration or an important uncertainty, **2** substantial extra ownership, **1** a fundamental conflict. Each score contributes its weight multiplied by its rating divided by five. Weights are an architectural judgment based on the five interview rounds.

| Candidate | World 25% | Performance 20% | Browser 20% | Upkeep 15% | Iteration 10% | Diagnosis 10% | /100 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| TypeScript + Three.js (WebGL 2) | 5 | 4 | 5 | 4 | 5 | 4 | **91** |
| TypeScript + Babylon.js (WebGL 2) | 5 | 4 | 5 | 3 | 5 | 5 | **90** |
| TypeScript + PixiJS (WebGL) | 3 | 4 | 5 | 3 | 5 | 4 | **78** |
| TypeScript + custom WebGL 2 | 4 | 4 | 5 | 2 | 4 | 3 | **76** |
| Godot 4 + GDScript (Compatibility) | 5 | 3 | 3 | 3 | 3 | 4 | **72** |
| TypeScript + custom WebGPU (only) | 4 | 4 | 2 | 2 | 4 | 3 | **64** |

- **World** covers orthographic depth, arbitrary yaw, cutouts, stacked slopes, chunk culling, outlines and steam. Built-in photorealistic lighting carries little weight.
- **Performance** estimates control over batching, memory, overdraw and mobile workload. The browser renderers all get 4 pending measurements. A lower-level API earns no automatic speed bonus.
- **Browser** includes device reach, semantic HTML, touch, persistence, offline session continuity and static delivery.
- **Upkeep** counts the graphics and integration machinery the team would own. **Iteration** measures the edit → typed check → seeded test → live preview loop. **Diagnosis** covers inspection, repeatable tests and debugging across devices.

### What separates the candidates

**Three.js.** [WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html), [orthographic projection](https://threejs.org/docs/pages/OrthographicCamera.html) and [instanced geometry](https://threejs.org/docs/pages/InstancedBufferGeometry.html) provide the GPU plumbing. Ironwood supplies a small slice shader, chunk visibility and the mapping from track distance to pose. It still needs its own batch counters and selection inspector. The main risk is accumulating special cases for terrain. Keep the shader and batch builder together behind one drawing interface.

**Babylon.js.** [Thin instances](https://doc.babylonjs.com/features/featuresDeepDive/mesh/copies/thinInstances) accept custom attributes and updatable buffers. A batch is visible as a unit, so group by chunk and keep moving vehicles separate. [Inspector V2](https://doc.babylonjs.com/toolsAndResources/inspectorv2) gives it the diagnostic advantage. Its scene and material system offers more features than this baked-art game needs. Controlling imports and feature registration adds some ownership under [Babylon's modular packaging](https://doc.babylonjs.com/setup/frameworkPackages/es6Support/treeShaking/). Measure the actual delivered bundle and adapter size. Babylon could win if its inspector shortens the debugging loop.

**PixiJS.** The 2D scene graph suits badges, diagrams and markers. The accessible UI already belongs in HTML. A train threading between bridge supports needs per-pixel depth. Pixi exposes [custom meshes](https://pixijs.com/8.x/guides/components/scene-objects/mesh) and [depth state](https://pixijs.download/release/docs/rendering.State.html), so this is possible. We would supply more of the camera, depth target and world pipeline ourselves. Its [renderer guide](https://pixijs.com/8.x/guides/components/renderers) recommends WebGL for production. Reconsider if the art shifts to precomposed directional sprites.

**Custom WebGL 2.** [Instanced draws](https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext/drawElementsInstanced) could express the core effect with a very small set of passes. The team would own resource lifetime, shader diagnostics, batching, projection, picking, lost-context recovery and device testing. Try a raw pass only if profiling shows repeatable engine overhead after reducing overdraw. A raw API cannot remove the cost of the same covered pixels.

**Godot 4 with GDScript.** [MultiMesh](https://docs.godotengine.org/en/stable/tutorials/performance/using_multimesh.html), [alpha scissor](https://docs.godotengine.org/en/stable/tutorials/3d/standard_material_3d.html) and [headless tools](https://docs.godotengine.org/en/stable/tutorials/editor/command_line_tutorial.html) make this a genuine alternative. Its editor would be valuable for hand-built scenes. [Web export](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html) uses WebAssembly and WebGL 2 Compatibility, currently excludes Godot 4 C#, and adds hosting constraints for threads. Semantic browser UI and portable browser saves would require extra integration through the [JavaScript bridge](https://docs.godotengine.org/en/stable/tutorials/platform/web/javascript_bridge.html). Startup, memory and cross-browser replay remain test questions. Re-score for a native-first or editor-led release.

**Custom WebGPU.** Compute-based culling could become useful for much larger visible worlds. The moving-marker overview removes much of that demand. [Browser availability](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API) makes a WebGPU-only baseline risky until every target device passes. A second renderer doubles several verification paths. [Three's WebGPU renderer](https://threejs.org/docs/pages/WebGPURenderer.html) can fall back to WebGL 2, but [GLSL ShaderMaterial](https://threejs.org/docs/pages/ShaderMaterial.html) is specific to WebGLRenderer. Switching to the dual-backend renderer would require a material port. [Babylon also supports both backends](https://doc.babylonjs.com/setup/support/webGPU).

### Sensitivity and limits

Move five percentage points from upkeep to diagnosis. Three.js stays at **91**, Babylon.js reaches **92**. If Babylon proved equally easy to maintain, its upkeep rating would rise to 4 and it would reach **93** with the original weights. The owner selected Three.js. Benchmark that path alone. If it misses a hard target, isolate the workload and optimize it before considering any new engine decision.

TypeScript earns its place through direct browser integration, shared simulation fixtures and the chosen text-first workflow. Static types cannot validate imported saves or make arithmetic deterministic. A repeated CPU miss in a profiled simulation kernel would justify comparing a small WebAssembly implementation against the same fixtures. Moving the whole game or maintaining two rule implementations would need stronger evidence.

## ADR 001

**Three.js for the browser railway**

**Date** 2026-12-14 · **Status** Accepted · **Decision owner** Ironwood project owner

**Context.** Ironwood needs adjustable curved track made of pixels, continuous rotation, occlusion at bridges, a touch-first browser interface and a regional simulation reproducible on a laptop from a phone report. The existing turntable establishes the style. The full game has no measured rendering baseline yet.

**Decision.** Use strict TypeScript, Three.js WebGL 2 with instanced depth-tested stacks, semantic HTML and an engine-independent fixed-tick simulation. Bake art offline. Use local, portable versioned saves and a static HTTPS release. The project owner explicitly selected Three.js after the [weighted comparison](#weighted-decision-matrix).

**Consequences.** A single browser codebase can run the rules headlessly and expose the network to assistive technology. Ironwood owns slice batching, stepped track generation, accessibility outside the canvas, replay arithmetic and save recovery. The major unknown is sustained mobile rendering cost. Monitor it with the [benchmark](#benchmark-specification). Alternative engines remain documented for traceability. Reopen this decision only with evidence of an unmet requirement after targeted fixes or a material change of platform or art direction.

## ADR 002

**Goal Planner for offline asset production**

**Date** 2026-12-14 · **Status** Accepted for milestone A · **Decision owner** Ironwood project owner

**Context.** Locomotives, wagons, buildings and their variants share source models and intermediate exports. Changing a single rig should leave unrelated models alone. The project needs a repeatable asset build on Windows while keeping normal development and gameplay independent of native authoring tools.

**Decision.** Use Planner’s [native Sculta and BoneDry support](https://github.com/wrong-nebula/planner/blob/main/planner/engines.py) through the local gateway. Let the asset build pass the resulting GLBs to Ironwood’s Python slicer. Keep the PNG and JSON contract stable. Normal dev, tests, production bundling and browser play consume baked assets without launching the gateway.

**Cache boundary.** Planner tracks its own products. For the separate slicing step, reuse an atlas only when the GLB content hash, slicer and dependency versions, bake settings, metadata and art corrections match. Treat caches as disposable. Retain authored sources, the graph, version pins and enough information to regenerate the outputs from scratch.

**Verification.** Record a clean bake, an unchanged repeat with cache receipts and a controlled edit to one input. Confirm unrelated products stay cached, changed outputs reach the slicer and the resulting stack renders correctly. Check that a normal build still works with the gateway stopped. Record measured results and limitations in the implementation progress note.
