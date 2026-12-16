# Ironwood · Milestone D2

**The Golden Age · 1910 · December 16, 2026**

Local `ironwood-d2/0.5.0` on `master` uses rules 5, content `763d062f` and save schema 1. Start with the [play instructions](../README.md#play-milestone-d2--the-golden-age). The [campaign guide](campaign.md#timber-joinery-and-the-excursion-line) lists fares and freight rates. The [upgrade guide](upgrades.md#the-sixteen-progressions) lists all 16 badges and their three ranks.

## What to try in 1910

1. Meet the Industrial target and accept the last receipt. The Gazette opens a new growth account, a fresh watch allowance, slot V and two picks per morning. Choose **Willowmere regatta** for six Pavilion arrivals or **Arts & Crafts exhibition** for three crate sales on the third Golden Age day. The rewards are $850 and $950 respectively.
2. Find **Grand Pavilion** on the western terrace. Confirm both suggested connections for $407, then choose **Serve Pavilion**. The railway can use the valley or lake and the bridge or quay independently. **Watch platform** frames the arriving express. **Bell** lights the windows even when muted.
3. Commission **The Sovereign** with one coach, then add the other for 12 seats. Follow a party through a stop and inspect its destination, ticket count and fare. Three separate passenger stations replenish their queues. A useful second-day distinction is **First Class**, which pays $3 per passenger on subsequent days.
4. **Sawmill** remains a one-tap tool through Industrial. The 1910 **Works** drawer adds **Timber Joinery**. With the mill in Brook Meadow, place the Joinery at Hollow Hill. Inspect the crane, inventory and payment for lumber arriving there, then track the crated Fine Millwork to Pine Ridge or Copper Quay. The book requires both earlier payments on the same unit before the third leg earns its completion bonus.
5. Open the **Hobby Room**. Inspect the crimson express in the Cabinet, check the three ranks of each new badge and look for the company’s closing era in the Ledger. The historical campaign ends after the third era. Sandbox continues beyond day 9.

## Nine-day comparisons

These [seed 1830 journeys](evidence/d2-campaign.json) use Ironwood Railway on Entrepreneur. Each growth column starts at the preceding era’s closing valuation. The recorded receipts and day hashes match at 1×, uneven 4× and after an unchanged rewind. The touch test also draws the first Pavilion approach backwards. Its nine daily hashes match, while its final plan hash records the reversed section.

| Service | Pioneer growth | Industrial growth | Golden Age growth | Closing cash | Outcome hash | Wins in 100 seeds |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| Direct | 9,086 | 280,939 | 8,400,201 | $6,300 | `9fd8ee4d` | 56 |
| Scenic | 42,118 | 1,313,952 | 39,457,510 | $7,584 | `37a4f95b` | 88 |
| Golden Express | 42,118 | 1,313,952 | 994,850,267 | $7,195 | `1f4718ad` | 98 |

The express carried 15, 15 and 24 people to their destinations over the final three days. Fares totalled $3,956. Seventeen alighted at the Pavilion, eight on regatta day. Four productive lumber deliveries earned $416 at the Joinery on day 8. The same four crates sold at the quay for $1,972 on day 9. The regatta paid once.

The [300-campaign sweep](evidence/d2-sweep.json) used seeds 1830–1929 for all three strategies. Direct, Scenic and Golden Express won 33, 86 and 93 times in nine days, then saved another 23, two and five companies with a rescue dispatch. The fixed Golden Age target of 1,250,000 leaves a route to victory for a small railway. Stacking Gold prestige effects can exceed it by orders of magnitude. A [second set of 300 campaigns](evidence/d2-holdout.json) used seeds 1930–2029. Direct won 39 times in nine days and saved 17 more companies. Scenic won 81 and saved two. Golden Express won 90 and saved five. The two sweeps used the same purchasing and badge priorities. See the [target comparison](campaign.md#timber-joinery-and-the-excursion-line) for the tradeoff between keeping a freight-only win within reach and rewarding the third leg. Player difficulty still needs an owner playtest.

## Art, clearance and sound

The [native workflow](../tools/ART.md) rebuilt 28 products, including both studios, in 40.78 s. The unchanged repeat hit 28/28 in 6.7 ms. A fresh `npm run bake` hit 28/28 in 7.1 ms. The strict Clipen audit regenerated 71 silhouettes. [All 89 SHA-256 digests](evidence/d2-art.sha256) matched after each step. The dedicated 1,024 × 1,066 [Golden Age page](../assets/baked/golden.png) holds 369 distinct cells and decodes to 4,366,336 bytes. The 68 × 30 express cell pivots at (30.1, 15). Its 12 poses follow the 0.30 m driver radius from the rolling stock data.

The 1.40 m front overhang needs its own stopping mark and headway. The [clearance tests](../tests/golden-clearance.test.ts) sweep all four circuits at 10 mm intervals, including both bridges, the footbridge, tunnel and opposing platforms. The coaches also clear each other on a sustained 1.83 m radius bend. The [traffic trial](evidence/d2-traffic.json) checks every occupied block, oriented vehicle pair, cargo balance and ticket count, including the first frame after a track edit.

The [audio tests](../tests/e2e/sound.spec.ts) exercise the eight reviewed sources through both decoded Web Audio buffers and HTML audio. The fourth strike retains the original pitch, 0.24 asset gain and 0.68 event multiplier. The fifth uses a separate voice two semitones higher at 0.51. Slots sound 90 ms apart. The tests check source, level, timing and successful playback. A [five-note mix of the sources](evidence/d2-chimes.json) peaked at −13.85 dBFS for a single delivery with the whistle channel turned all the way up. This excludes other concurrent effects and physical playback.

## Recovery

The [migration tests](../tests/golden.test.ts) replay checksummed D1 journals for a moving train, a pending receipt and a six-day victory. Four Crown Heritage receipts exposed a problem with updating badge descriptions. The importer verifies the original D1 sentences before displaying the current explanation. The phone journey also caught a hint that had lost the direction of Station Master’s effect. Bronze and Silver still tell the player to look immediately left. Gold checks both neighbours. Recomputing the checksum after changing the sentence still fails the comparison. An old victory opens at the 1910 Gazette with the Industrial settlement applied once. Unknown versions and D1 Sandbox campaigns past the former ending remain protected and exportable. The new journal preserves boarding parties, lift and crafting progress, service distinctions, stock and the watch. The touch journey reloads a paused day 8 at tick 602, closes day 9 and checks the exported books against their replay.

An [independent compatibility check](evidence/d2-compatibility.json) generated 378 backups with the D1 code from `f00ad69`. It covered the first four checkpoints in all twelve company and difficulty combinations plus Direct and Scenic journeys on seeds 1830–1841. All 153 dispatches recovered paused at their saved ticks, 165 receipts reopened, 23 former victories unlocked the new era, and one defeat stayed a defeat. The other 36 cases were first contracts, plans and drafts. Each migrated save also survived a D2 export and import.

The [24 Golden Age charter runs](evidence/d2-charters.json) combine all three companies, four modes and both 1910 contracts. Ironwood and Crown Heritage on Tycoon deferred the rebuild and Joinery by a day to stay within budget. The runs exported the pending day 9 receipt, reloaded it and verified one payment. All 18 historical companies won and restarted with their original setup. The six Sandbox companies played through day 10 without another contract payment. All 24 saved the three service histories, including 54 arrivals on The Sovereign.

The [production interruption trial](evidence/d2-interruption.json) closed a live tab twice per browser. From tick 110 on day 1, WebKit reopened at tick 80 and Chromium at 110. From tick 615 on day 8, WebKit recovered at tick 581 and Chromium at 583, within the two-second autosave interval. Both resumed with the watch intact, two crates crafted, 22 passengers delivered and Monarch loading at the Joinery. Exporting each paused backup and replaying to its exact tick reproduced the entire state. Both recovered companies reached day 9 with hash `b2ddf490` for day 8 and a Cabinet entry showing 30 cumulative passengers and the First Class distinction.

A WebKit trace caught a lost context during the initial WebGL texture query. Startup now retries a lost canvas twice while keeping the same open save. Separate regressions reproduce the loss and confirm that a genuine limit below 4,096 still presents the export and recovery screen. Runtime context loss continues to pause at the same train position.

## Local verification

The native kit landed at `f606f6e`, the playable campaign at `081a462` and the scenery and small-screen fixes at `71c77a5`. Commit `d84443c` gives the traffic trial separate measurements for Monarch and the guard’s van. Commit `f3f2258` corrects badge readiness and the last Golden Age offer. Commits `67bf4c0` and `5cb9788` preserve D1’s original receipt text and the rank-specific Station Master hint. Commit `ffff42e` adds a [separate charter test](../tests/charters.stress.ts). Commit `210fe15` keeps all three Works plots accessible during placement, after **Fit table** and on resize. Commit `1f03784` retains the original rail texture when the terrace opens. The verified revision `6390b89` adds the 12-day Sandbox trial and two full production journeys at phone scale. The [verification record](evidence/d2-verification.json) lists checks, UTC times and capture hashes. These checks ran in sequence on the local Apple M1 Max Mac with 32 GiB, macOS 27.3, Node 26.13.0 and npm 11.20.0. Both browser engines ran locally. The iPad and phone views use simulated viewports and touch input. Physical iPad Safari and the owner's own playtest remain open. Nothing was pushed or deployed.

| Check | Observed result |
| --- | --- |
| `npm run art:verify` → `npm run bake` → `npm run bake:icons -- --audit` | 28/28 warm Planner hits, 71/71 Clipen icons, 89 identical file hashes on each pass |
| `npm run check` | Typecheck, tests, replay and build passed in 2.48 s |
| `npm test` | 205 passed in 19 files, 2.05 s |
| `npm run test:traffic` | 536 days, 471,680 ticks, 1,694 edits and 4,103 freight deliveries in 7.16 s |
| `npm run test:e2e:parity` | 14 passed in 61.27 s across both browsers, covering all six places by nameplate, model and Find |
| `npm run test:e2e:webkit` | 91 passed in 92.37 s. Two multi-touch injection tests require Chromium CDP |
| `npm run test:e2e:chromium` | 93 passed in 80.35 s, including both multi-touch tests |
| `npm run snap` | 236 WebKit views in 86.50 s, including 129 nameplate checks |
| `npm run snap -- --browser chromium --out .local/snap/chromium` | 236 Chromium views in 105.16 s, including 129 nameplate checks |
| `npm run benchmark:campaign` | Four production companies, 36 dispatches, eight planning spins and four restarts in 470.20 s |
| `node tests/interruption.smoke.ts` | Four live tab closures, four paused recoveries and matching exports in 68.53 s |
| Replay and migration checks | 27 seed 1830 receipts and two 300-campaign sweeps in 15.51 s. All 378 D1 migrations and round trips passed in 8.31 s |
| `node tests/charters.stress.ts` | 24 charter and contract combinations in 3.26 s |
| `node tests/endurance.stress.ts` | 128 continuous Sandbox timetables with 128 restores in 22.15 s |
| `npm run benchmark:campaign -- --phone` | Two more production companies, 18 dispatches, four spins and two restarts at 130% in 243.82 s |
| `.local/art-venv/bin/python art/golden/verify.py` | Five independent model builds, all 12 express poses and the studio matched the kit metrics in 54.89 s. All 89 production digests still matched afterward |
| Supplementary Sandbox check | 512 days with order changes, 64 mid-trip restores and 3,556 accepted edits in 14.76 s |

All three trains made progress on each of the 192 Golden Age days, with Chestnut or Monarch, Kestrel and The Sovereign. The tests exercised all four circuits. For 48 of those days the trial reversed the mill and Joinery, then equipped all four Gold engineering badges independently of the normal draft. Minimum measured clearances were 48 mm within a train, 97 mm between trains and 131 mm for the express against another train. The longest recorded wait for a block was 810 ticks (40.5 seconds at 1×). The express served 3,012 passengers, including 567 arrivals at Grand Pavilion. The freight engines delivered 373 lumber bundles to the Joinery and sold 324 crates. No overlap, duplicate reservation or deadlock was detected.

The [Sandbox trial](evidence/d2-continuity.json) ran from day 7 through day 18. Its [128 timetables](../tests/endurance.stress.ts) combine all four circuits, four legal pairs of works plots, both original-engine configurations, both express lengths and both commissioning orders. Each railway reopened from a JSON backup after day 12. All trains moved on all 1,536 days. On 32 of the 4,608 train-days the train stayed between main stations through sunset. Each reached a main station at least once in every pair of consecutive dispatches. The longest continuous stop was 859 ticks including loading. The longest traffic wait was 838 ticks (41.9 seconds at 1×). Even the shortest day’s movement was 3.759 m. There were 8,687 main-station arrivals over 1,351,680 ticks. Minimum separations were 48 mm within a consist, 98 mm between trains and 131 mm for the express against other trains.

In an additional [local trial with changing train orders](evidence/d2-switching.json), 64 three-engine companies made 3,556 accepted edits over 512 days. Each reopened from a moving backup on day 10. The 450,560 ticks included 7,469 passenger arrivals and 254 crate sales. Five individual train-days ended without a main-station arrival, but each train moved on every dispatch. The three traffic trials covered 2,584 days and 2,273,920 ticks without a detected collision, duplicate reservation or deadlock. Long waits on single track still warrant a playtest.

## Production performance

[Four production companies](evidence/d2-production.json) ran the nine days in WebKit 27.2 and Chromium 160.0.8195.19. [Two phone campaigns](evidence/d2-phone-production.json) used the same production build and 130% interface size. All six used the public controls and the ordinary 4× dispatch speed. Every sunset matched the replay for net cash, valuation and era growth. The tests read the prior day’s hash from diagnostics on mornings 2–9. The final result hash covers all nine accepted days. The last three receipts also matched the passenger counts, fares and crate counts. Each run restarted and took a new contract. Of 35,768 callbacks across 54 dispatches, no consecutive pair in a dispatch was more than 50 ms apart. The longest planning interval across all 12 spins was 47 ms.

| Browser and viewport | Service | Mean fps | Daily fps | Worst daily p95, ms | Max, ms | Gaps over 50 ms | Day 7 spin fps | Spin draws |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| WebKit iPad | Scenic | 60.18 | 60.2 | 19 | 31 | 0 | 59.89 | 24 |
| Chromium desktop | Direct | 60.00 | 60 | 16.8 | 16.8 | 0 | 59.8 | 24 |
| WebKit iPad | Golden Express | 60.18 | 60.2 | 19 | 29 | 0 | 60 | 25 |
| Chromium desktop | Golden Express | 60.00 | 60 | 16.8 | 16.8 | 0 | 60 | 25 |
| WebKit phone | Golden Express | 60.18 | 60.2 | 19 | 27 | 0 | 59.99 | 25 |
| Chromium phone | Golden Express | 60.00 | 60 | 16.8 | 16.8 | 0 | 60 | 25 |

The dispatch frame rate counts `requestAnimationFrame` callbacks while the train panel is visible and divides that count by elapsed time through the first receipt frame. The p95 and maximum use the intervals between the callbacks. The separate 5-second planning orbits ran on days 4 and 7. The four Golden Express orbits on day 7 included all nine vehicles. These measurements describe browser scheduling on this Mac. Hardware presentation and thermal behaviour on a physical phone or iPad remain unmeasured.

The first 1910 overview used 47 draws. Batching patches of scenery in columns brought the full fleet below the 40-draw limit. Before the rail page split, the initial Scenic and Direct orbits at the terrace reveal included gaps of 137 and 66.6 ms respectively. Keeping the eight original rail columns in place cut [CPU time for the added rail page](evidence/d2-rail-repaint.json) from 51.86 to 2.88 ms in the median local trial. The final planning samples used 17–25 draws. Decoded textures totalled 43,393,760 bytes through Industrial and 49,234,400 with the terrace. The [art notes](../tools/ART.md#runtime-contract) describe what the renderer counts.

## Visual evidence

Both browser runs used a 1,366 × 768 desktop at 1×, a 1,210 × 748 iPad at 2× and a 640 × 360 landscape phone at 2×. The images below are unmodified screenshots of the same seed 1830 company with interface size set to 130%. The smaller screens have touch enabled.

The visual review covered all 156 Golden Age views side by side on contact sheets and all 17 selected originals at full resolution. The final reports flagged no clipped controls, covered targets, undersized touch controls or page errors. Longer orders, receipts and equipment panels scroll vertically. At the widest zoom, Find still lists the stops whose labels yield to other controls.

The [destination test](../tests/e2e/parity.spec.ts) enters each place by its nameplate, building and Find result. It checks that the plaque and available actions agree, and that the company state stays unchanged. Grand Pavilion has a separate input check on the platform apron. With the railway muted, ringing either the Pavilion or the Quay bell brightened the windows in the WebGL image. The test waits for the light to fade and checks that the previous brightness returns.

Review of the first phone captures caught the upper half of Hollow Hill under the strip and the two nearby plots sharing a sliver of their touch targets. Checking the centre of a button had missed both. The [layout audit](../tests/visual/drawing.ts) now checks the entire 44 px square against neighbouring plots and controls. The [touch test](../tests/e2e/golden.spec.ts) also caught the longer overlap warning running into slot V. The shorter message offers Hollow Hill, and the dock now marks conflicting placements **Unavailable**.

| Capture | Viewport | Browser |
| --- | --- | --- |
| [1910 Gazette](evidence/d2-webkit-desktop-gazette.png) | Desktop | WebKit |
| [Western terrace before construction](evidence/d2-chromium-desktop-terrace.png) | Desktop | Chromium |
| [Pavilion fares and lit bell](evidence/d2-chromium-ipad-pavilion.png) | iPad | Chromium |
| [Works drawer with both industries](evidence/d2-webkit-desktop-works.png) | Desktop | WebKit |
| [Three clear plots below the five-slot strip](evidence/d2-chromium-phone-plot.png) | Phone | Chromium |
| [Express stock and coach prerequisite](evidence/d2-chromium-phone-catalogue.png) | Phone | Chromium |
| [Five-slot planning strip](evidence/d2-webkit-phone-five-slots.png) | Phone | WebKit |
| [The Sovereign and two coaches at Grand Pavilion](evidence/d2-webkit-ipad-boarding.png) | iPad | WebKit |
| [Destination parties and fares](evidence/d2-chromium-desktop-manifest.png) | Desktop | Chromium |
| [Lumber payment and live Joinery inventory](evidence/d2-webkit-desktop-joinery.png) | Desktop | WebKit |
| [Craning the fourth crate onto Monarch](evidence/d2-chromium-desktop-millwork.png) | Desktop | Chromium |
| [Slot V awarding ×9 at Copper Quay](evidence/d2-webkit-desktop-fifth-strike.png) | Desktop | WebKit |
| [Day 9 fares, crate sales and regatta](evidence/d2-chromium-desktop-receipt.png) | Desktop | Chromium |
| [All three growth accounts](evidence/d2-webkit-phone-victory.png) | Phone | WebKit |
| [All 16 badges and Master Joiner ranks](evidence/d2-webkit-phone-album.png) | Phone | WebKit |
| [The Sovereign’s Cabinet and First Class award](evidence/d2-chromium-desktop-cabinet.png) | Desktop | Chromium |
| [Completed company in the Ledger](evidence/d2-chromium-phone-ledger.png) | Phone | Chromium |

The Day 9 screenshot shows slots I, II, III and V firing. The fourth pin in this campaign is an engineering upgrade. A separate audio test replaces Night Express with Freight Contract to trigger all five in one sale. The closing receipt shows $6,345 before the regatta reward. Accepting the receipt adds $850 once and takes the company to $7,195.

---

## Archive · Milestone D1 · December 16, 2026

**Living Company, Durable Saves & Multi-Era Foundation · 2026-12-16 UTC**

Local build `ironwood-d1/0.4.0` on `master` uses rules version 4, content `a1e00c79` and save schema 1. The implementation and tests are at `f58beef`, based on `9b5ef38`. Start with the [play instructions](../README.md#play-milestone-d2--the-golden-age).

## What to try

1. A first visit opens Willowmere on Ironwood Railway, Hobbyist, seed 1830. Pick a contract to play immediately. **New company** offers all [three companies](upgrades.md#milestone-d1--companies-and-service-books), [four modes](campaign.md#milestone-d1--living-company) and an optional seed. Replacing an active company shows both setups, focuses **Cancel** and offers an export. Restart at an ending keeps the chosen charter and seed.
2. Open the accounts plate for the **Hobby Room**. A badge pick records the highest rank discovered. An accepted working day updates the locomotive cabinet. Completed runs enter the ledger with their valuations, company, difficulty and seed. **Use setup** prepares another attempt. Collecting never changes a new company’s budget, skills or draft.
3. In **Train orders**, open an engine’s service history. A day can earn Workhorse, Iron Distance or Wharf Regular. Entering a later era can make an engine a Veteran. The receipt explains each new award. Rewind discards that day’s service. Rebuilding Chestnut as Monarch keeps its book.
4. Run a Sandbox railway below both targets. The third Pioneer dispatch still opens Industrial. The last era continues past its third day with regular drafts and unlimited rewinds. Planning is untimed. The ordinary track, freight and traffic rules still apply.

## Saving and interruption

The [store](../src/persistence/store.ts) uses native IndexedDB with no added packages. The [session manager](../src/persistence/manager.ts) serializes confirmed actions. The campaign and profile occupy separate rows and commit as one generation. The transaction checks the previous generation before writing. A stale tab can export or reload. Damage to one book restores both from the preceding good pair. A separate, checksummed index records which pair committed last.

Dispatch waits at tick zero for its departure to commit. Only small index records change during the trip. Reopening replays to the last durable tick and pauses without spending a rewind. The pending receipt and departure stay together until rewind or acceptance. Each acceptance, grant and later choice has a place in the run’s decision history. Reopening never pays it twice.

**Settings → Save & export** downloads both books. [Import validation](../src/persistence/schema.ts) checks the fingerprint and versions, validates commands with Zod, replays them in a separate session and compares the saved railway and pending receipt. The player sees both versions before replacement. The pre-import copy remains available until the next import. Quota errors offer retry, export and an explicit option to continue without saving. The [storage contract](technical-design.md#d1-storage-contract) covers file limits, incompatible builds and the limits of local storage.

## Replay compatibility

The [classic replay](../src/sim/replay.ts) compares the same physical and economic fields as C+ for Ironwood Railway on Entrepreneur. It retains the C+ identifier and content marker inside that comparison. D1 labels the actual build and charter separately and checks the complete saved state, including histories, during recovery. Other charters use the D1 fields in their outcome hashes.

| Seed 1830 comparison | C+ and D1 result |
| --- | --- |
| Direct and Scenic | `ab9f10ab` and `51564703` |
| Mortgage and boiler surrender | `0c5dbd64` and `181aa412` |
| Both restarts | `e6236697` |
| Opening day, extra wagon and opposing service | `090991b0`, `39fe11b5` and `d4dbfed6` |

The [campaign](evidence/campaign-d1.json) and [recovery](evidence/recovery-d1.json) reports match the archived C+ outcomes field for field after excluding version and charter labels. The opening-day checks match the pre-change checkout. Rerunning `npm run replay -- --plan sweep --seed 1` reproduced the [100-seed report](evidence/sweep-cplus.json) byte for byte, including all defeated seeds. The two scripted strategies won 77 Direct and 97 Scenic campaigns.

One intentional rules change shows up on **seed 52**. The lead engine starts the Direct rescue with 512 m behind it. The [controlled comparison](../tests/living.test.ts) removes just Iron Distance from a second copy. The trait cuts running costs from $210 to $200 and increases Industrial growth from 114,478 to 114,676.

The [traffic comparison](evidence/traffic-d1.json) isolates Workhorse. C+ delivered 2,554 loads, including 208 at the quay. D1 delivered six more, one of them at the quay. Repeating the trial with only the two-tick lift reduction disabled in memory restored every C+ counter. Wait maxima, minimum clearances, displacements and assisted returns stayed the same in all three trials.

## Verification on macOS

The checks use the project runtime, Node 26.13.0 and npm 11.20.0. Each command runs separately.

| Check | Observed result |
| --- | --- |
| `npm run check` | Typecheck, Vitest, replay and the production build passed in 2.50 s. |
| `npm test` | 175 passed in 17 files in 1.87 s. |
| `npm run test:traffic` | 344 days, 302,720 ticks, 1,130 edits, 2,560 deliveries and 209 quay deliveries in 3.36 s. The smallest coupled and opposing gaps were 48 mm and 89 mm. |
| `npm run test:e2e:parity` | 12 passed in 38.8 s across WebKit and Chromium. |
| `npm run test:e2e:webkit` | 79 passed in 81.08 s. Two Chromium-only multi-touch tests skipped. |
| `npm run test:e2e:chromium` | All 81 passed in 64.91 s, including both multi-touch tests. |
| `npm run snap` | 173 WebKit views in 63.18 s. |
| `npm run snap -- --browser chromium --out .local/snap/chromium` | 173 Chromium views in 76.83 s. |
| `node tests/interruption.smoke.ts` | Both production tabs closed in motion at tick 110 and reopened paused at tick 80 with both rewinds. |
| `npm run benchmark:campaign` | [Scenic in WebKit](evidence/production-d1-webkit.json) and [Direct in Chromium](evidence/production-d1-chromium.json) each reached victory and restarted. All 12 days matched the corresponding 4× replay on the ordinary production clock. |

The [persistence suite](../tests/persistence.test.ts) checks write ordering, older generations, racing decisions, a lost index, quota errors and corrupted imports. The [browser tests](../tests/e2e/durable.spec.ts) exercise native storage, including a second tab, a forced transaction abort, hidden-page recovery, receipt and draft reloads, the file picker, replacement and the retained pre-import backup. The phone checks cover the whole button inside the scrollable panel and verify that the replacement warning stays in view at 130%.

An additional headless check played all 12 company and mode combinations on seeds 1830, 52 and the two safe integer extremes. Each used the opening loop, skipped the drafts and took a mortgage whenever available. Across 48 runs, 1,644 in-memory store reads and 372 portable round trips reproduced the live railway, records, profile, receipt and allowances. This deliberately weak line reached defeat on all 36 limited runs. Each Sandbox run was still playable after nine accepted days.

The [production interruption test](evidence/interruption-d1.json) used the regular clock and the public export controls. Both browsers recovered 1.5 seconds behind the last visible position. Resuming and reloading at sunset preserved +$382 and +1,261 valuation. The next export showed exactly one accepted day, one day of engine service and one Bronze Scenic Route badge. Both day hashes were `8165d588`.

#In an additional [local trial with changing train orders](evidence/d2-switching.json), 64 three-engine companies made 3,556 accepted edits over 512 days. Each reopened from a moving backup on day 10. The 450,560 ticks included 7,469 passenger arrivals and 254 crate sales. Five individual train-days ended without a main-station arrival, but each train moved on every dispatch. The three traffic trials covered 2,584 days and 2,273,920 ticks without a detected collision, duplicate reservation or deadlock. Long waits on single track still warrant a playtest.

## Production performance

[Four production companies](evidence/d2-production.json) ran the nine days in WebKit 27.2 and Chromium 160.0.8195.19. [Two phone campaigns](evidence/d2-phone-production.json) used the same production build and 130% interface size. All six used the public controls and the ordinary 4× dispatch speed. Every sunset matched the replay for net cash, valuation and era growth. The tests read the prior day’s hash from diagnostics on mornings 2–9. The final result hash covers all nine accepted days. The last three receipts also matched the passenger counts, fares and crate counts. Each run restarted and took a new contract. Of 35,768 callbacks across 54 dispatches, no consecutive pair in a dispatch was more than 50 ms apart. The longest planning interval across all 12 spins was 47 ms.

| Browser and viewport | Service | Mean fps | Daily fps | Worst daily p95, ms | Max, ms | Gaps over 50 ms | Day 7 spin fps | Spin draws |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| WebKit iPad | Scenic | 60.18 | 60.2 | 19 | 31 | 0 | 59.89 | 24 |
| Chromium desktop | Direct | 60.00 | 60 | 16.8 | 16.8 | 0 | 59.8 | 24 |
| WebKit iPad | Golden Express | 60.18 | 60.2 | 19 | 29 | 0 | 60 | 25 |
| Chromium desktop | Golden Express | 60.00 | 60 | 16.8 | 16.8 | 0 | 60 | 25 |
| WebKit phone | Golden Express | 60.18 | 60.2 | 19 | 27 | 0 | 59.99 | 25 |
| Chromium phone | Golden Express | 60.00 | 60 | 16.8 | 16.8 | 0 | 60 | 25 |

The dispatch frame rate counts `requestAnimationFrame` callbacks while the train panel is visible and divides that count by elapsed time through the first receipt frame. The p95 and maximum use the intervals between the callbacks. The separate 5-second planning orbits ran on days 4 and 7. The four Golden Express orbits on day 7 included all nine vehicles. These measurements describe browser scheduling on this Mac. Hardware presentation and thermal behaviour on a physical phone or iPad remain unmeasured.

The first 1910 overview used 47 draws. Batching patches of scenery in columns brought the full fleet below the 40-draw limit. Before the rail page split, the initial Scenic and Direct orbits at the terrace reveal included gaps of 137 and 66.6 ms respectively. Keeping the eight original rail columns in place cut [CPU time for the added rail page](evidence/d2-rail-repaint.json) from 51.86 to 2.88 ms in the median local trial. The final planning samples used 17–25 draws. Decoded textures totalled 43,393,760 bytes through Industrial and 49,234,400 with the terrace. The [art notes](../tools/ART.md#runtime-contract) describe what the renderer counts.

## Visual evidence at 130%

I inspected six D1 views in both browsers at 1366 × 768, 1210 × 748 at 2× and 640 × 360 at 2×. All 36 showed the new controls and text without overlap. The phone album fits all 12 badges beside the selected rank details. The expanded service book fits above the calling order, which scrolls with the rest of the Orders drawer. Each full report checked 101 nameplates and recorded zero errors, clipped or covered elements or undersized touch targets. The iPad and phone checks used Mac browser emulation. Physical devices remain untested.

| View | Original capture |
| --- | --- |
| Blackstone & Co. on Tycoon | [Company selection · Chromium desktop](evidence/d1-company-select.png) |
| Four discoveries and the Scenic Route ranks | [Badge album · Chromium phone](evidence/d1-album.png) |
| Monarch after six days, 560 m and 56 deliveries | [Cabinet · WebKit desktop](evidence/d1-cabinet.png) |
| Chestnut at the opening of Industrial | [Service history · WebKit phone](evidence/d1-traits.png) |
| Completed company and reusable setup | [Ledger · Chromium phone](evidence/d1-ledger.png) |
| Local generation and portable files | [Save and export · Chromium iPad](evidence/d1-backups.png) |

## Where Wave 2 attaches

The [era table](../src/content/company.ts) owns targets, duration, events, slot counts, picks and leaf unlocks. The final era follows the array length. [Placement](../src/sim/planning.ts) uses the industry catalogue for price, plots, occupancy and clearance. The sawmill goes through this path today. [Places and payment anchors](../src/content/places.ts) connect actual receiving yards to the map. The [world](../src/render/world.ts) and [service controls](../src/ui/working.tsx) follow the active fleet by engine ID.

A one-off headless trial supplied test data in memory to the two content modules. With a two-day third era, the Scenic decisions reached a newspaper on day six and victory on day eight. The harbor stayed open. The new era granted five slots, three picks, a fresh watch and a contract that resolved on its second day. A second industry rejected an early placement and an occupied site, charged once on a free site and survived undo, redo and JSON recovery. The engine registry created a third statistics key. This trial covered catalogue changes and progression only.

D1 ended with Industrial. The D2 section above records the expansion to the Golden Age. See the [expansion notes](technical-design.md#d1-expansion-points).

## Archive · Milestone C+ at 9b5ef38

**Depth & Agency · Willowmere · 1830 and 1870 · local build 0.3.1 · 2026-12-16 UTC**

Start with the [play instructions](../README.md#play-milestone-d2--the-golden-age), the [badge progressions](upgrades.md#the-sixteen-progressions) and the [campaign rules](campaign.md#from-willowmere-to-copper-quay). The original C+ game commit was `510f7c8` on top of `bd46d94`. The seed is `1830`. The two charters require **7,400** growth in Pioneer and **75,000 more** in Industrial.

## Leaving a track proposal and continuing from a free end

The iPad follow-up in `1d73048` takes two familiar conventions from rail builders. [Transport Fever 2](https://www.transportfever2.com/wiki/gamemanual/streetstracks.html) lets the player confirm or dismiss a proposed section. [Factorio](https://wiki.factorio.com/Rail_planner) continues from the new rail end. In Ironwood, tapping away dismisses a preview and starting another section is optional.

**Leave the preview.** Once both ends are set, a tap or click off the line and its handles clears the drawing, quote and any train return warning. Dragging away from the handles pans. Pinching, opening Settings or looking in Find preserves the proposal. Choosing a destination or switching to Orders, Catalogue or badges clears it. A different open pin can start the next drawing directly. The same tap-away gesture releases a section chooser, adjustment, removal or proposed service change. No cash, cargo, reservation, undo step or replay entry changes.

**Keep the railway.** Tapping away from the Copper Quay return leaves the paid approach and one real open end. Pan and Dispatch are available immediately on the existing circuit. An introductory table with no circuit keeps Lay track ready. The opening gap still has to be closed to run trains.

**Continue the line.** A double ring highlights the new free end or the other end of the wharf. Tap or click its **+**, or press N then Enter. A checkmark shows the selected start, including on bare ground or partway along a rail. Tap it again, use the cancel button or press Escape to release it. A different point sets the second end. Selecting the start alone leaves Dispatch available. Selection and dismissal are silent and use no motion. Only a confirmed build plays the construction cue. [Input checks](../tests/e2e/track-dismiss.spec.ts), [gesture tests](../tests/e2e/gestures.spec.ts), [audio checks](../tests/e2e/stations.spec.ts) and the [overlay audit](../tests/visual/drawing.ts) exercise this with pointer, keyboard, touch, mute and reduced motion.

### Verification of tap-away and continuation

All gates ran in sequence at `1d73048` on macOS using the local Node 26.13.0 and npm 11.20.0 runtime.

| Check | Result |
| --- | --- |
| Typecheck, unit tests, replay and production build | `npm run check` passed in 1.66 s. The separate Vitest run passed 152 tests in 15 files in 1.24 s. |
| Traffic stress | 344 days, 302,720 ticks, 1,130 edits, 31 assisted returns, 47 displacements and 2,554 deliveries in 2.98 s. No collisions, deadlocks or clearance violations. |
| Playwright | 12 parity checks passed in 36.2 s. WebKit passed 67 tests in 54.9 s with two Chromium-only multi-touch skips. Chromium passed all 69 in 48.2 s. |
| Visual audit | WebKit captured 155 views in 56.68 s. Chromium captured 155 in 68.71 s. Neither report found errors, clipped or covered controls, or targets below 44 × 44 CSS px. All 101 visible nameplates matched. |
| Seed 1830 | Both replay logs matched `fe908fc` byte for byte. Content `a3841bf1`, Direct `ab9f10ab`, Scenic `51564703`, mortgage `0c5dbd64`, boiler `181aa412`, restarts `e6236697`. |

Inspect `ipad-occupied-track-130.png` and `ipad-cleared-130.png` in `.local/snap/latest/` (WebKit) or `.local/snap/chromium/`. The $234 proposal disappears, cash stays at $2,143 and Kestrel keeps its log wagon at the bridge. Compare `ipad-extend-130.png` with `ipad-continue-130.png` for the next start. All four have `desktop-` and `phone-` versions.

An additional one-finger Chromium run at 1210 × 748 and 640 × 360 kept the quote during a 24 px pan, then cleared it on a tap with 2 px of drift on each axis. The camera, journal and simulation remained unchanged by that tap. In both cases the player could redraw from the quay pin, confirm, undo, redo and dispatch. Each run delivered three additional loads and ended with hash `13e6b55f`. [Physical iPad testing](prototype.md#drawing-through-traffic-on-ipad) is still outstanding.

## Drawing around obstacles and through occupied points

The owner’s iPad playtest on `fe908fc` put Kestrel’s cab over the Brook bridge turnout while the player was trying to connect Copper Quay. The [three-day reproduction](../tests/occupied.ts) brings Kestrel to within 326 mm of the points, hauling two logs. Chestnut is still unloading at Pine Ridge. Local commits `84f3797`, `eeb8115` and `c529242` address this case and the misleading red preview across obstacles.

**Occupied track.** Lay track, Adjust and Remove pick the rail or joint under a train. Pan lets an open pin start a line and a turnout open the section chooser. The [edit and route quotes](../src/sim/planning.ts) check the whole consist on the proposed service. A split under Chestnut’s last wagon leaves both trains exactly in place. A return that replaces Kestrel’s approach names its return to Pine Ridge before confirmation. Switching the standard loop can send both trains back to separate Pine Ridge berths. Each keeps cargo, distance earned and any unfinished transfer there. A return clears reservations and pays nothing. Closing the wharf uses the preceding private berth unless a loaded consignment needs the quay. [Occupied-track tests](../tests/occupied.test.ts) cover the buyer promise, Monarch, recovery, planning history, rewind and later delivery.

**Auto-route.** [Live drawing](../src/sim/routing.ts) tries the direct fit, then pairs of 100 mm bends. When ordinary bends fail it searches a bounded set of straight and curved steps with a water, obstacle and track map. Compound sections meet the rail tangents, check the 1,830 mm radius along each cubic and pass the ordinary wheelbase, clearance, price and service checks. A repeated snapped target reuses the quote until the endpoints, mode or planning revision change. One confirm records one bend or a sequence of integer-millimetre cubic controls. One undo removes the entire section. [Routing tests](../tests/routing.test.ts) cover parallel rails, the Folly, lake, station, mill, quay, river crossings, cuts, resale, undo and replay. The search can miss a route. A red preview still lets the player move an end or build a shorter section.

**Interaction contract.** In Lay track the pressed **Auto-route** button starts on. Tap, click, activate the focused button or press D to try **Manual** on the same pair of ends. The label, icon, live line, ticket and Confirm state update immediately. A switch click accompanies the change. The dashed line and return text are informational. Drag the handles or use G and the arrows to adjust the line. If the quay return has no room to turn at the fixed bridge end, the ticket suggests moving along East curve toward Pine Ridge. Both selected ends stay put until the player moves one. Confirm or cancel a proposed move with the buttons or Enter and Escape. [Drawing tests](../tests/e2e/drawing.spec.ts) exercise pointer, touch, keyboard, mute and reduced motion. [Audio tests](../tests/e2e/stations.spec.ts) check the sound. The [layout audit](../tests/visual/drawing.ts) compares full button rectangles, the ticket and the surrounding controls at 130% interface size.

### Local verification of the track editor

The following checks ran sequentially on macOS with the project runtime (Node 26.13.0 and npm 11.20.0) at `c529242`.

| Gate | Observed result |
| --- | --- |
| `npm run check` | Typecheck, unit tests, campaign replay and production build passed in 1.70 s. |
| `npm test` | 149 passed in 15 files in 1.28 s. |
| `npm run test:traffic` | 344 days, 302,720 ticks, 1,130 edits and 2,554 deliveries in 2.93 s. The 32 bridge scenarios included 31 assisted East curve returns and 47 train displacements. No collisions, deadlocks or clearance violations. Minimum gaps were 48 mm between coupled vehicles and 89 mm between opposing trains. |
| `npm run test:e2e:parity` | All 12 passed in 36.9 s across WebKit and Chromium. |
| `npm run test:e2e:webkit` | 59 passed in 50.9 s. Two Chromium-only multi-touch cases skipped. |
| `npm run test:e2e:chromium` | All 61 passed in 44.0 s, including both multi-touch cases. |
| `npm run snap` | WebKit captured 146 views in 54.89 s. |
| `npm run snap -- --browser chromium --out .local/snap/chromium` | Chromium captured 146 views in 66.82 s. |

**Replay parity.** The output of `npm run replay -- --seed 1830` and `npm run replay -- --plan recovery --seed 1830` matched the output from `fe908fc` byte for byte. The results also matched the checked-in [campaign](evidence/campaign-cplus.json) and [recovery](evidence/recovery-cplus.json) records. Content stayed at `a3841bf1`, Direct at `ab9f10ab`, Scenic at `51564703`, mortgage at `0c5dbd64`, boiler at `181aa412` and both restarts at `e6236697`.

**Additional traffic checks.** Two local probes applied the planning rules to copies of trains in motion or working at stations. Across 879 serviceable switches they checked 1,038 unchanged train positions and 720 quoted returns. These included 55 empty Chestnut returns from the wharf to Alderbrook and 39 empty Kestrel returns to Pine Ridge. Another 392 attempts retained the promised quay delivery and 321 had no clear relief road on the requested circuit. The probes dispatched 324 of the serviceable plans for 285,120 further ticks with no overlapping vehicles or conflicting reservations.

**Screen review.** Both reports recorded zero errors, clipped controls, covered controls or touch targets smaller than 44 × 44 CSS px. All 92 nameplates agreed across browsers. Each run included 18 new views at 130% interface size on desktop (1366 × 768), iPad (1210 × 748 at 2×) and phone (640 × 360 at 2×). The drawing tests also checked button and ticket overlap at 11 viewport sizes. Review the PNGs in `.local/snap/latest/` for WebKit and `.local/snap/chromium/` for Chromium. Compare `desktop-auto-route-130` with `desktop-manual-130` for the lake, `ipad-bridge-end-130` with `ipad-occupied-track-130` for the $234 return under Kestrel, and `phone-occupied-route-130` for the two-train quote.

**Touch and timing.** An additional one-finger Chromium check at both mobile sizes verified the lake detour, bridge hint and Kestrel ticket while the finger was still down. After confirmation, undo and redo, each dispatch delivered three more loads with the same hash (`13e6b55f`). Two local passes per browser and one in Node agreed on the selected edits, prices and rejections across 3,580 drawing calls per pass. Repeating a snapped endpoint 10,000 times caused no further preview updates. The lake and Folly detour took at most 1 ms at the 95th percentile. Across 31 East curve destinations the 95th percentile was 2–3 ms in WebKit and 3.4–3.7 ms in Chromium, with individual calls up to 7 and 12.3 ms respectively.

Short pointer drags across the lake and along East curve ran at about 60 frames per second in both desktop browsers at the iPad viewport. WebKit recorded 15 and 29 frames, Chromium 136 and 121. No frame interval exceeded 20 ms. Sustained performance and touch feel in Safari on a physical iPad remain [playtest questions](prototype.md#drawing-through-traffic-on-ipad).

## Phase 1 · Destination & Affordance Consistency Hardening

**A map nameplate is a promise.** Local game commit `e41b391` builds on `0c13d8f` with the same `ironwood-c+/0.3.1` simulation. The [presentation catalogue](../src/content/places.ts) covers every freight `Stop`. It uses the surveyed layout for Copper Quay, with Industrial and later eras as the default when layout is unspecified. It resolves the Sawmill from the committed plot and the baked stack dimensions. A construction preview has no destination of its own. Visiting through Find ends the preview and restores the committed model. Undo and redo close the mill plaque if its site changes or the mill disappears. Rewind and restart clear selection and preview.

[Map buttons](../src/ui/map.tsx), [model picking](../src/input/stations.ts) and [Find](../src/ui/directory.tsx) all open the same plaque. A button or Find frames the site. A model tap keeps the camera in place. The two scenic captions use plain italic map lettering. Copper Quay’s bell lights the warehouse and shows **Bell rung** even when muted. Reduced motion holds the light steady.

### Phase 1 verification on Apple Silicon

Run from the project root with `export PATH="$PWD/.local/runtime:$PATH"` (Node 26.13.0, npm 11.20.0). Run browser jobs one at a time. The [local pre-deploy smoke](../tests/e2e/parity.spec.ts) checks all three Pioneer and four Industrial destinations. Touch and pointer cover the model, nameplate and Find. Keyboard covers the nameplate and Find. Each visit checks the plaque, actions, camera, Escape, state and hashes. It also measures the wharf light on the WebGL canvas. The production bundles contain no test clock or state inspection hooks.

| Gate | Observed result |
| --- | --- |
| `npm run check` and `npm test` | Typecheck, unit tests, replay and production build passed in 2.15 s. The separate run passed 128 tests in 13 files. [Availability and history](../tests/places.test.ts) cover unplaced, all three plots, preview, undo, redo, rewind, restart and future eras. [Picking](../tests/stations.test.ts) covers 16 angles at two sizes per plot, including rail precedence. |
| `npm run test:e2e:parity` | 12 passed in 35.4 s across WebKit and Chromium. |
| `npm run test:e2e:webkit` | 52 passed in 49.3 s. Two Chromium-only multi-touch cases skipped. |
| `npm run test:e2e:chromium` | All 54 passed in 39.7 s, including both multi-touch cases. |
| `npm run snap` then `npm run snap -- --browser chromium --out .local/snap/chromium` | 128 views per browser in 49.72 s and 59.94 s. 82 visible nameplate instances per browser, with the same IDs in each matching view. Zero audit failures, clipped or covered controls, or targets below 44 × 44 CSS px. |

Both seed 1830 replay logs matched the pre-change runs byte for byte and matched the checked-in [campaign](evidence/campaign-cplus.json) and [recovery](evidence/recovery-cplus.json) data. Content `a3841bf1`, Direct `ab9f10ab`, Scenic `51564703`, mortgage `0c5dbd64`, boiler surrender `181aa412`, both restarts `e6236697`.

The rotation test first reproduced a marker covering Alderbrook on a phone in both engines. Signs now yield to controls, pins, markers and payments. An additional local sweep at 130% interface size checked 486 camera and gameplay combinations per engine. All 902 visible nameplate instances per engine were clear of map annotations and passed the center hit test. Visual review covered desktop, iPad-sized and phone captures. Review `desktop-expanded.png`, `ipad-quay-open.png`, `ipad-quay-bell.png`, `phone-scenic-close.png` and `phone-mill-open.png` in `.local/snap/latest/` or `.local/snap/chromium/`. Physical iPad Safari remains a separate playtest. The Pages workflow is unchanged. This pass stayed local.

## What the owner found on iPad

On a physical iPad running Safari at Milestone C (`bd46d94`), the owner enjoyed seeing cargo move and the badge multipliers fire. Once the three slots filled, the owner wanted to improve the badges already there. Skipping an unwanted replacement paid nothing. The eastern leaf felt small, Copper Quay did not respond to a tap, the track was already built and its route was hidden in the catalogue. The owner kept dispatching the old circuit. Closing a single gap offered too little say over the shape of the railway.

## Decisions in this pass

- **Keep the opening short.** Join the pins for $67, place the $260 Sawmill from the dock and pull Dispatch. The $473 left buys a wagon or a second engine. The sawmill remains the only placeable industry.
- **Give a full strip a future.** Every badge can reach Silver and Gold in place. A full strip with two eligible pins gets two upgrades and a new replacement option. One eligible pin always gets a card. The $120 skip is spendable that morning and booked once as opening capital. It earns no valuation. The rank travels with the badge. Replacing it starts the new badge at Bronze. Undo, redo, recovery and the pocket watch preserve the resulting strip and accounts.
- **Allow eight choices across six days.** Pioneer gives one pick before days 2 and 3. The newspaper opens slot IV and each Industrial morning gives two consecutive three-card hands. Five picks across the whole run would allow only one upgrade after filling four slots. The Industrial target rises from 40,000 to 75,000. The first export dispatch on the Scenic plan reaches 72,554, leaving a reason to keep improving.
- **Make position count.** Gold Station Master reads both adjacent Prestige results. Between Scenic Route II and Heavy Hauler II on a full train passing both sights, it repeats ×14 as ×15 and ×3 as ×4. The strip shows ×60 in the Master slot. The book shows both contributions. There are at most five stamps on a delivery, no repeat cash and no copy chains or cycles. Four sounding slots play the original three chimes in sequence, then the first an octave higher, 90 ms apart. Pinning an upgrade uses the original snap.
- **Let the player build the harbor.** The 16 m leaf brings the table to 47 m wide. Only the short 4.4 m berth arrives at the wharf. The old circuit remains usable before, during and after construction. Draw and confirm a $112 approach and a $301 return across the river, or shape them differently. **Serve quay** and **Use bridge** retain the matching upstream passing line. The station nameplate and the warehouse both open the plaque. It quotes the live tariff and demand and offers directions, service, camera, orders and bell controls.
- **Respect the occupied track.** An engine unloading at Brook Meadow can straddle the suggested turnout. The guide then offers a cut 1.7 m along the shore, $96 on the original bend. Only confirming the edit cuts the rail. The [seed 21 regression](../tests/depth.test.ts) checks the occupied case, pose, reservations and in-progress unload. Both engines can use the shared wharf road. Loaded wagons keep their promised buyer. Meadow straight, Lakeside bend, East curve, Ridge straight, West curve and the two new links support edits. The fixed station pieces, trestle, tunnel, walk, approach, depot and wharf stay protected.

## Reproduce two winning builds

Run `npm run replay -- --seed 1830` for [the complete comparison](evidence/campaign-cplus.json). Both choose Pioneer fair, build the opening gap and site Brook Meadow. Both buy a second wagon before day 2 and rebuild Chestnut as Monarch for $2,100 on day 4. Each day runs to all 880 ticks. The [runner](../tools/campaign.ts) checks identical days, ledger and offer hashes and final results at 1×, 4× and after unchanged rewinds in both eras.

| Day | Direct choices | Growth | Scenic choices | Growth |
| --- | --- | ---: | --- | ---: |
| 1 | Opening line | 1,261 | Opening line | 1,261 |
| 2 | Quick Hoist | 4,479 | Scenic Route and the +1,400 mm inland curve | 7,699 |
| 3 | Heavy Hauler | 9,086 | Station Master in slot II | 42,118 |
| 4 | Great station roof, Station Master and Living History. Stay on Brook bridge. | 21,041 | Steamship launch, Heavy Hauler and Night Express. Build and serve Copper Quay. | 72,554 |
| 5 | Heavy Hauler II and Station Master II | 121,082 | Station Master II and Heavy Hauler II | 311,899 |
| 6 | Heavy Hauler III and Living History II | 280,939 | Station Master III and Scenic Route II | 1,313,952 |

The growth counter restarts at the newspaper. Direct runs 62.352 m, misses the roof payment at 4/6 and wins with **$3,090**, hash `ab9f10ab`. Scenic draws the approach, then nudges the return left once (−200 mm from the quay) before confirming. The $415 branch and Monarch leave **$27**. Its 93.941 m route exports 4, 4 and 8 bundles. The launch pays $520 on the final day for 8/4. Scenic wins with **$4,321**, hash `51564703`. Both use content `a3841bf1`.

[Recovery](evidence/recovery-cplus.json) uses `npm run replay -- --plan recovery`. A mortgage ends in defeat on dispatch 4 at 6,427 (`0c5dbd64`). Buying a wagon and surrendering Improved Boiler saves Pioneer at 9,043, then Industrial falls short at 9,296 on dispatch 7 (`181aa412`). Both reproduce at 1×, 4× and after rewind, recover from the journal and restart at `e6236697`. Seed 52 also exercises an Industrial rescue from 65,941 to 114,478 and Victory.

[Seeds 1–100](evidence/sweep-cplus.json) use `npm run replay -- --plan sweep --seed 1`. Direct wins 55 in six days and 22 via rescue. Scenic wins 90 in six days and seven via rescue. All 100 Scenic companies actually export. Seeds 21, 76 and 81 have already used the rescue in Pioneer and miss the Industrial target. **Scenic wins more often under these fixed priorities.** The two strategies also choose different badges and contracts. This comparison measures those decisions together. In a separate matched test, the shorter line scores higher without Scenic Route and the inland curve wins with Silver Scenic Route.

## Local verification on Apple Silicon

For the original C+ verification at `510f7c8`, the Mac used Node 26.13.0 and npm 11.20.0. All checks below ran from the project root with `export PATH="$PWD/.local/runtime:$PATH"`.

| Gate | Observed result |
| --- | --- |
| `npm run check` | Types, Vitest, campaign replay and production build passed in 1.93 s. A separate `npm test` passed 114 tests across 12 files. |
| `npm run test:traffic` | 312 days (240 Pioneer, 72 Industrial), 274,560 ticks and 1,027 edits in 4.75 s. The 24 branch builds ran 55 quay days. Of 2,259 deliveries, 170 reached Copper Quay, including 26 by Kestrel. No overlaps, conflicting claims, circular waits or stalled engines. Every traffic wait had a holder of a requested resource. Minimum clearance was 48 mm within a train and 97 mm between trains. The longest traffic wait reached 549 ticks (27.45 s). |
| `npm run bake` and `npm run art:verify` | Warm bake hit all 21 entries. The independent rebuild, controlled edits and reversions passed. All 14 baked file hashes matched after the rebuild. |
| `npm run snap` | WebKit, 121 views in 43.94 s. Zero errors, clipped controls, covered controls or touch targets below 44 × 44 CSS px. |
| `npm run snap -- --browser chromium --out .local/snap/chromium` | Chromium, 121 views in 55.41 s. The same four counts were zero. |
| `npm run test:e2e:webkit` | 46 passed in 39.8 s, zero failures. Two Chromium-only multi-touch injections skipped. |
| `npm run test:e2e:chromium` | All 48 passed in 34.6 s, including both multi-touch tests. |

The [campaign browser tests](../tests/e2e/campaign.spec.ts) exercise a keyboard-only trial branch undone before the Direct run, phone touch at 130%, an off-label tap on the 3D wharf, an iPad-sized reverse bridge drawn by touch, route changes and independent train orders. On the two-engine run Chestnut sells three bundles and Kestrel sells two on the contract day. This pays the launch at 5/4, separately from $240 of draft capital. A separate test replaces Quick Hoist with Grand Junction, takes the next $120, moves the new badge to IV and commissions Kestrel. Rewind restores $945 and the same strip. The repeated receipt has one credit and identical totals. The [sound tests](../tests/e2e/sound.spec.ts) also drag both links and check the actual audio buffers and their four scheduled strikes.

### Visual review

Inspected WebKit captures at desktop 1366 × 768, iPad-sized 1210 × 748 @2× and phone 640 × 360 @2×, including 130% interface size. Also checked Chromium phone views. The review led to a clearer **Use bridge** action on compact screens, a wider wharf camera to keep wagons clear of the plaque, and space around the badges, station labels and payment signs. A WebKit touch regression checks that tapping the warehouse does not also activate the newly opened plaque.

- [The full-strip hand](evidence/cplus-masterwork.png) shows both upgrade steps alongside a replacement and the cash skip. [Four ranked slots](evidence/cplus-ranked.png) show the three rim colors and pip counts. [The Gold repeat](evidence/cplus-gold-strike.png) shows ×14, ×60 and ×3 on the same delivery, worth $61 and 307,440 valuation.
- [The unfolded table](evidence/cplus-expanded.png) shows the open approach alongside the intact Pioneer loop. [The disconnected plaque](evidence/cplus-quay-open.png) compares both lumber prices and frames the build action.
- [Kestrel unloading](evidence/cplus-kestrel-wharf.png) shows seven orders remaining at the wharf as Chestnut loads logs. The shots are original WebKit frames. The full sheets and `report.json` files are under `.local/snap/latest/` and `.local/snap/chromium/` after the commands above.

### Art and production files

The five-layer leaf measures 256 × 296 texels. The terrain atlas is 1016 × 1192 (4,844,288 decoded RGBA bytes), 129,440 bytes on disk, up 20,518 bytes. The production output has 43 files totaling 2,877,578 bytes, one terrain atlas and no verification clock controls. The PWA tree, entry HTML, audio builder and nine Milestone C WAVs are unchanged from `bd46d94`. Each of the nine shipped sound files also matched the source WAV byte for byte. No icon rebake was needed.

| Changed bake | SHA-256 |
| --- | --- |
| `assets/baked/terrain.png` | `720b35bfd3b838f77043f57b09cdafafb7de5f110182f74c80e37734dbc24dcd` |
| `assets/baked/terrain.json` | `694c966f9adf8ed3d84d263c4bab17bc9f8e002279198bf95c76fd7d83ce4e96` |
| `assets/baked/provenance.json` | `eaa696f3799c1d76d0cff14f837e2c873e8277be35c8383da94b94e2d624d320` |

### Production clock and remaining playtest

[Four opening-day measurements](evidence/working-day-cplus.json) from `npm run benchmark:day -- --browser webkit` and the corresponding Chromium command matched the Node receipts, hashes and morning train state. Desktop WebKit ran the 1× opening in 43.999 s. WebKit with two engines at iPad size, WebKit with a second wagon at phone size and Chromium on desktop each ran 4× in 11.000 s. All four recorded 60 fps with no interval above 22 ms.

The production runner, `npm run benchmark:campaign`, played six days at normal 4× in each browser on the Apple M1 Max. It followed Monarch on day 4, fitted the full table on day 5, checked receipts and subsequent mornings against Node, verified both final hashes and restarted. Both runs had zero errors and no external HTTP requests.

| Company | Duration per dispatch | Highest day p95 / max ms | Spin fps | Spin p50 / p95 / max ms | Draws / layers / vehicles |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Scenic, WebKit 27.2](evidence/production-cplus-webkit.json) · 1210 × 748 @2× | 11.016–11.019 s | 19 / 22 | 60 | 17 / 18 / 19 | 38 / 11,126 / 4 |
| [Direct, Chromium 160](evidence/production-cplus-chromium.json) · 1366 × 768 | 11.016 s | 16.8 / 16.8 | 60 | 16.7 / 16.7 / 16.8 | 38 / 11,253 / 4 |

The first Scenic spin ended with no vehicles visible because **Show connection** left the camera on the harbor. The [runner](../tools/measure-company.ts) now fits the expanded table before the five-second spin and checks for all four vehicles at the end. The table reports those reruns. Each recorded 300 samples and zero intervals over 33 ms. CPU p95 was 1 ms for WebKit and 0.7 ms for Chromium.

These are desktop browser measurements. Physical iPad Safari performance, perceived timing of the first build and whether players find the harbor and change their plans without hints remain open. The [next playtest](prototype.md#c--depth--agency) covers those questions. The game still uses an in-memory journal for recovery. Reloading opens a fresh company.

## Archive · Milestone C at bd46d94

**A reason to rebuild · Willowmere · 1830 and 1870 · local build 0.3.0 · 2026-12-15 UTC**

Start from [the play instructions](../README.md#play-milestone-d2--the-golden-age). This slice builds on `1bf0809`. The [two charters](../src/content/company.ts) require **7,400** Pioneer valuation, then **40,000 more** in Industrial. Each era has three regular working days. The targets stay fixed even after an exceptional result. Reloading starts a new company. The command journal, departure, planning history and last receipt live in memory.

### Changes from the owner’s Milestone B iPad playtest

The owner reported **60.00 fps recent / 60.01 fps 5s orbit, 17 ms p50 & p95, 18 ms spin max, 0 frames > 33 ms, 1 ms CPU/frame, 31 draws, 8,046 layers, 6 vehicles, 0 errors, exact 0.2.0 replay match 450044fd** on the physical iPad. These readings belong to B.

- **Opening choice.** B left $673 from $1,000 after $67 of track and a $260 mill. The owner could buy the $175 wagon and $440 Kestrel together and miss the cost of Kestrel’s bridge waits. C starts with $800. Closing the same gap and placing the mill leaves $473. Buying a wagon leaves $298. Choosing Kestrel leaves $33. The catalogue flags the shared track and the receipt measures actual waits. The regular sunrise grant is $55.
- **Station flags.** The [stationmasters](../src/render/stationLife.ts) stand 0.20 m farther back at Alderbrook and 0.21 m farther back at Pine Ridge. The raised arm turns along the platform. Nearby fittings leave room for the salute. The [browser test](../tests/e2e/stations.spec.ts) projects the occupied texel edges of the baked poses against the vehicle envelope. It caught the old Alderbrook overlap and passes on the new placements at both stations.
- **Dock.** Sawmill stays one tap away. Copper Quay is an export buyer for finished lumber. It adds a reason to change the route and keeps a single placeable works. The owner asked for a Works or Buildings drawer if a second placeable industry arrives.
- **Feel and sound.** The owner praised the tactile railway, smooth play and hero-sized miniatures. C keeps the 20 Hz simulation, distance-indexed wheels, stacked sprites, baked enamel controls and Safari pinch guard. The next gesture resumes either a suspended or an interrupted AudioContext. Slot chimes use the whistles and bells channel with a pitched bell on the PCM fallback.

### How the company works

1. Select a public contract. On day 3 the Canal timber tender pays $320 for six logs, or the Pioneer fair pays $210 for four lumber. Industrial offers $520 for four quay sales at the Steamship launch or $360 for six lumber anywhere for the Great station roof. Only that day counts. Missing a contract loses its cash prize. The era check uses valuation growth alone.
2. Build, shop and change orders in the same untimed plan. Each [dispatch](../src/session/session.ts) retains its departure revision and operates on a copy. All 880 ticks run at every speed. At sunset inspect the receipt, then rewind or accept. One watch per era sits outside the restored state. The saved tick and the departure each retain their playback speed. Undo, redo, earlier receipts, offers, independent random streams, cargo identities and queues survive a rewind.
3. The [three badge slots](../src/sim/badges.ts) trigger left to right. Freight Contract, Timber Bounty and Board Merchant add cash. Improved Boiler, Quick Hoist and Night Express change acceleration, lift time or speed. Heavy Hauler, Scenic Route, Grand Junction, Living History and Long Haul reward physical deliveries. Station Master repeats the adjacent Prestige effect on its left once. Invalid slots, duplicates, cycles and repeat chains are rejected. The strip shows eligibility and flashes on use. The expanded consignment book lists triggers, missed conditions and after-cost valuation.
4. Acceptance posts the contract once. At a regular sunrise, take one free badge from the relevant, unrestricted and wildcard draws, or skip. Replace an occupied slot when full. Use **U** to move badges and **C** for stock, routes and one-day hires. A $65 reroll changes the hire selection independently of the draft. Stock stays available. Return an unused purchase for its full cost during planning. Previous-day stock resells for 75% rounded down. Early success leaves all remaining days playable. At 150% the next catalogue adds a choice. At 250% it also includes the patent regulator. End-of-Pioneer rewards carry through the first Industrial morning.
5. The Willowmere Gazette announces an eight-metre eastern leaf, eight daily export orders and the $2,100 Monarch rebuild. The forest gains four storage slots. The table opens on returning to the map. Reduced motion seats the leaf immediately. Existing track, cargo, accrued mileage, lift progress, reservations and calls carry over. The longer quay option adds a call before Pine Ridge. A loaded consignment keeps its destination. With the mill at Brook Meadow, lumber pays $125 in town and $214 at the quay. The rebuild raises Chestnut’s speed limit from 3.4 to 4.9 m/s and doubles its running rate to $2/m.
6. A miss can buy one extra dispatch per company. Give up a badge, auction an eligible empty Kestrel to creditors or take a $350 mortgage. The mortgage can put the books into debt while the existing railway keeps operating. The auction requires a valid service after removal. Rescue carries the railway forward without another grant, draft or contract. A second miss closes the company. **Restart** clears the railway, history, purchases, score, allowances and journal after either ending.

### Reproduce the route decision

Run `npm run replay` on seed 1830, build `ironwood-c/0.3.0`, content `cd497f38`. [The comparison](evidence/campaign-c.json) contains every accepted day, ledger hash and offer hash. At 1×, uneven 4× and unchanged watch replay, both campaigns matched throughout. Cash below includes the contract payout and precedes the next morning’s grant. Badge order is left to right.

| Company | Era | Growth / target | Cash | Active badges | Day 3 contract | Closing day hash |
| --- | --- | ---: | ---: | --- | --- | --- |
| Direct | Pioneer | 9,086 / 7,400 | $2,489 | Quick Hoist, Heavy Hauler | Pioneer fair 4/4, +$210 | `cc666715` |
| Direct | Industrial | 64,813 / 40,000 | $3,128 | Living History, Heavy Hauler, Station Master | Great station roof 4/6, +$0 | `67050bfd` |
| Scenic | Pioneer | 42,118 / 7,400 | $2,487 | Scenic Route, Station Master | Pioneer fair 4/4, +$210 | `e32e02a6` |
| Scenic | Industrial | 288,074 / 40,000 | $4,796 | Scenic Route, Station Master, Heavy Hauler | Steamship launch 8/4, +$520 | `b626e366` |

Both start with a straight gap, Brook Meadow and Chestnut, buy a wagon on the second morning and rebuild on the fourth. Direct keeps Brook bridge and replaces Quick Hoist on day 5. It ends with **73,899 lifetime, Victory `cdd636a5`**. Scenic bends the line inland 1.4 m on day 2, adds the quay call on day 4 and finishes with **330,192 lifetime, Victory `4263388e`**. The fair reward matters. Scenic opens Industrial with $2,542, just $2 more than the combined cost of Monarch and Kestrel.

**Isolate the decision.** On day 2 the same wagon earns +$876 on either alignment. Without badges, straight scores 3,225 and inland 3,222. With Scenic Route, straight still scores 3,225 but inland reaches 6,438. A loaded train must pass both Copper Folly and Willowmere Lake on that productive leg. Milling clears the scenic stamps. The $7 change earns early success at 7,699 on day 2. Give each line the same Station Master next morning and the straight line closes Pioneer at 6,746, needing rescue. The curve reaches 42,118. Operating cash gains remain +$382, +$876 and +$618 on both.

For the owner’s opening choice use `npm run replay -- --plan baseline --compare`. With the same day 1 calls, Chestnut earns +$382 and +1,261 (`640be824`). The extra wagon earns +$631 and +2,302 (`dc9328b1`). Kestrel spends 6.1 s waiting at Brook bridge and the pair earns +$309 and +1,249 (`269da3b4`). Placement and orders can change that outcome.

[Campaign tests](../tests/campaign.test.ts) also cover a missed charter with a successful contract, unchanged rescue replay, protection of a loaded Kestrel, a valid creditor auction, surrender followed by recovery, exhausted rescue followed by Defeat, and both restarts. On seed 4, Direct misses Industrial at 28,641. A mortgage and one extra dispatch reach 44,750 with no repeat prize or grant. The seventh dispatch wins the run.

**Variation across drafts.** Running [compareRoutes](../tools/campaign.ts) for each integer seed from 0 through 99 gave 200 route histories covering 1,275 accepted days. The 1×, 4× and unchanged watch variants agreed throughout, including 400 watch uses. Direct won 44 in six dispatches and another 21 after rescue. Scenic won 81 in six and another seven after rescue. The other 35 Direct and 12 Scenic attempts lost on the seventh dispatch. These are the outcomes of two fixed drafting priorities and purchasing plans. The difference makes the strength of Scenic Route with Station Master worth watching in human play.

### Local verification · Apple Silicon

On this Mac, from the project root, use the following commands and open the loopback address Vite prints. Playwright’s WebKit and Chromium binaries must already be installed for the automated browser passes. Run browser jobs one at a time because they share the verification output directory.

```sh
export PATH="$PWD/.local/runtime:$PATH"
npm ci
npm run dev
```

- **Install and launch.** Node 26.13.0 and npm 11.20.0 on macOS arm64. `npm ci --offline --no-audit` installed 55 packages in 1 s from the local cache. npm warned about the unapproved optional fsevents install script. It did not block install, tests or launch. `npm run dev -- --port 5179 --strictPort` was ready in 95 ms. WebKit touch at 1210 × 748 @2× built the line, ran the first day at 4× on the normal clock, rewound and dispatched again. Both receipts showed +$382 and +1,261. The watch stayed spent. One acceptance led to the same three offers and $910 with zero errors. The development server was stopped.
- **Core gates.** `npm run typecheck`, `npm test` (86 tests in 11 files), `npm run build`, `npm run replay` and `npm run check` passed. The parallel check took 1.21 s. The ledger test includes +$650 net and +31,200 valuation. The production build contained 29 files, 2,304,192 bytes in all, including 941,859 bytes of JavaScript before compression. The output scan found no GLBs, gateway code, visual fixtures, loopback URLs or fast-clock hooks.
- **Reproducibility.** A clean `git checkout-index` export with only tracked files installed from the offline npm cache and passed `npm run check` in 2.68 s. Its campaign JSON and all production files matched byte for byte, without the local art toolchain, running gateway or build caches.
- **Traffic.** `npm run test:traffic` passed in 4.85 s on seed 1830. It inspected 240 timber and 72 Industrial days, including 47 on the quay line. Across 274,560 ticks, 1,076 edits and 2,278 deliveries, 118 sales landed at the quay. Minimum measured clearance was 48 mm within consists and 81 mm between opposing trains. Maximum traffic, supply and platform wait ages were 401, 43 and 64 ticks respectively. The endurance fixture retains B’s funding where two simultaneous purchases are needed. The Industrial trials play through all three Pioneer days using C’s actual budget.
- **Regressions checked.** A train still loading at the mill can have its next call set to the mill. The receipt now follows the cyclic orders to identify the buyer. The order editor protects all three boards promised to Copper Quay at sunset on day 5. A dedicated log train and a dedicated board train share the mill but deliver to different yards, so Grand Junction stays inactive. The watch restores the departure speed even after saving at an odd tick. A phone nameplate clears the badge tray without taking taps from the station roof. Restart and rewind clear earlier steam, exhaust cadence, station signals and sunset light.

#### Browser verification and visual review

- `npm run test:e2e:webkit` passed 43 cases in 31.2 s. Two Chromium-only multitouch injection cases were skipped. `npm run test:e2e:chromium` passed all 45 in 28.3 s. No failures. The [full journeys](../tests/e2e/campaign.spec.ts) include keyboard-only Direct, reduced-motion Scenic by touch, badge replacement, a missed contract on a winning run, an unchanged watch after a reroll, recovery, defeat and restart.
- `npm run snap` captured 96 WebKit views in 35.39 s. `npm run snap -- --browser chromium --out .local/snap/chromium` captured the same 96 in 45.02 s. Both reported **zero errors, clipped controls, covered controls or targets under 44 × 44 CSS px**. Each sheet includes 22 campaign views at each of 1366 × 768, 1210 × 748 @2× and 640 × 360 @2×. The first event uses the default scale. The remaining campaign views, including the returning event on restart, use 130%. The [audit](../tools/snap.ts) measures active controls, including selects. Fixed controls are also hit-tested at the centre. Projected world markers can leave the viewport and scrollable content can extend vertically.
- Visual review caught a station label crowding the badge tray on phones and leftover steam beyond the closed table on restart. Both were corrected and rechecked. In the [draft](evidence/c-draft.png), take Scenic Route and then pin Station Master on its right. The [two flashes](evidence/c-triggers.png) coincide with a +$61 delivery worth +9,882 valuation. The [open table](evidence/c-expanded.png) keeps the inward curve and adds the eastern viaduct. [Monarch at Copper Quay](evidence/c-quay.png) is unloading lumber. The four files are original WebKit captures. Additional views, sheet and JSON report are in `.local/snap/latest/` and `.local/snap/chromium/` after the two commands.

#### Ordinary production clocks

The snapshot and end-to-end tests can hold ticks or accelerate the simulation in a verification build. The measurements below use production assets, the visible controls and normal elapsed time on the Apple M1 Max. The browser runs were sequential.

[Opening days](evidence/working-day-c.json) came from `npm run benchmark:day -- --browser webkit` and the corresponding Chromium command. All four matched Node on the receipt, prior hash and next morning state, with no errors or intervals over 50 ms.

| Engine and viewport | Purchase | Speed | Seconds | fps | p95 / max ms | Day hash |
| --- | --- | --- | ---: | ---: | ---: | --- |
| WebKit 1920 × 1080 | None | 1× | 44.002 | 60 | 19 / 29 | `640be824` |
| WebKit 1210 × 748 @2× | Kestrel | 4× | 11.000 | 60 | 19 / 24 | `269da3b4` |
| WebKit 640 × 360 @2× | Wagon | 4× | 10.999 | 60 | 19 / 21 | `dc9328b1` |
| Chromium 1920 × 1080 | None | 4× | 10.999 | 60 | 16.8 / 16.8 | `640be824` |

`npm run benchmark:campaign` played both six-day companies on the production build at 4×. The [runner](../tools/measure-company.ts) checks each receipt and era total. On subsequent mornings, it compares the previous day hash, accepted count, route length and badge order against Node. It follows Monarch on day 4, returns to the whole table on day 5, verifies the final replay code and opens a new company after Victory. Both passed with zero console or page errors and zero external HTTP requests. The orbit numbers are from the built-in 5-second check after fitting Monarch on the expanded table.

| Route and browser | Range of day lengths | Highest day p95 / max ms | Orbit fps | Orbit p50 / p95 / max ms | Draws / layers / vehicles | Victory |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Scenic in WebKit](evidence/production-c-webkit.json) 1210 × 748 @2× | 11.012–11.022 s | 19 / 30 | 60.12 | 17 / 19 / 19 | 34 / 9,817 / 4 | `4263388e` |
| [Direct in Chromium](evidence/production-c-chromium.json) 1366 × 768 | 11.016 s | 16.8 / 16.8 | 60.00 | 16.7 / 16.8 / 16.8 | 34 / 9,847 / 4 | `cdd636a5` |

Each orbit recorded 300 samples and no interval above 33 ms. The p95 CPU time per frame was 2 ms in WebKit and 2.8 ms in Chromium. The complete two-company command took 152.42 s. Both production reports and the [four opening days](evidence/working-day-c.json) use the same build and content hash as the [headless comparison](evidence/campaign-c.json).

### Rebuilding the miniatures

The [art workflow](../tools/ART.md) lists the source files and pins. [Monarch](../art/industrial/monarch.sculta) uses a [BoneDry drive rig](../art/industrial/monarch.bd) with 22 links and 21 joints. The 37-frame check closed its loop at zero residual. The final sprite is 12 wheel poses of 48 layers. Copper Folly, the quay warehouse and barge share the freight page. The leaf adds five terrain layers. Both pages use the existing batches. The temporary hinge geometry is released when the leaf seats. Sixteen new marks, including the twelve enamel badges, are authored in [Clipen](../art/icons/icons.clipen).

With the pinned local Planner and native arm64 engines, `npm run art:verify` rebuilt 21/21 nodes in 1,218.9 ms and reused 21/21 in 4.2 ms. A wagon paint change rebuilt only the open wagon and changed 1,044 texels with the same silhouette. The boiler rebuilt the engine and wheels. The mill roof rebuilt the mill and studio. All three restorations reused 21/21. A new-process `npm run bake` hit all 21 nodes. `npm run bake:icons -- --audit` rebuilt 60 icons, and the following incremental bake reused all 60. The two PNGs, their metadata, both provenance files and generated UI icons matched byte for byte across repeats.

| File | SHA-256 |
| --- | --- |
| [Freight page](../assets/baked/freight.png) | `03f4bdb9329e2f762e886f6c480b52299cf922f9b7cda767c16adf93016f0bca` |
| [Terrain page](../assets/baked/terrain.png) | `b34858945667953c630f6e4c137584f448917d99c792a9890295b5ad9cc794d0` |
| [Stack provenance](../assets/baked/provenance.json) | `8bcc0f28bd275212d2eab30b555ce8e0ed4ae87d022a38a49352a011594b5ff2` |
| [Icon provenance](../art/icons/provenance.json) | `39ee1984435e2db1ce81b19721efc3a9295a9d4aa773dbeafd686604ea78056d` |

#### Isolated renderer

[Four passes of 120 frames](evidence/renderer-c.json) used `npm run benchmark -- --browser webkit --passes 4 --frames 120` and the same command with `chromium`. These results use the isolated fixture at 1920 × 1080, with a 960 × 540 canvas, on an M1 Max. Each cell gives fps and p95 frame interval in ms for the fourth pass. The synthetic fleets exercise drawing only. The playable game has up to two locomotives.

| Engine | Freight 1× | Freight 4× | 50 trains | 100 trains | 100 markers |
| --- | ---: | ---: | ---: | ---: | ---: |
| WebKit 27.2 | 60.39 / 18 | 60.15 / 18 | 60.03 / 18 | 60.00 / 18 | 60.73 / 17 |
| Chromium 160.0.8195.19 on Metal | 60.00 / 16.8 | 60.00 / 16.7 | 60.00 / 16.7 | 60.00 / 16.7 | 60.00 / 16.8 |

The freight views used at most 28 draws. The decoded table textures total 35,697,824 bytes. Forty edit/undo pairs ended with the same 38 geometries and 14 textures, with at most four changed chunks per operation. There was one interval over 50 ms in the first WebKit overview and none in Chromium across the packed runs. GPU timings were unavailable in WebKit. First packed-frame submission took 317 ms in WebKit and 271.7 ms in Chromium.

### What still needs players

This is the end of [Milestone C](implementation-handoff.md#build-sequence-and-acceptance-gates). These M1 Max runs reproduce browser behavior at the specified viewports. The owner’s iPad benchmark covers B only. C still needs physical iPad and phone checks, a real iOS interruption and a sustained mobile thermal run. The Web Audio tests simulated suspended and interrupted states and checked resume calls and note timing. Firefox was intentionally outside this Mac pass.

The [five-player session](prototype.md) is still open. Look for at least three voluntary rebuilds, four correct bottleneck diagnoses, three badge-driven changes and three voluntary replays. Ask players how they read capital and valuation and whether Kestrel’s waits changed their next purchase. Rates, multipliers and thresholds remain provisional. A seeded winning strategy cannot tell us whether the opening feels tense.

Scope ends at the second charter. There are no durable saves, later eras, map generation, passenger transfers, museum, standalone sandbox, network services or deployment in this change.

## Archive · Milestone B at 810dbae

**A railway worth improving · Willowmere · 1830 · local build 0.2.0**

This revision builds on Milestone A at `06c3099`. It ends at [Milestone B](implementation-handoff.md#build-sequence-and-acceptance-gates). It has no draft, badges, rotating shop, events, era progression, rewind, recovery purchase or win/loss screen. Plans, accepted days and receipts live in memory. Reloading opens a fresh table.

### Play the timber railway

From the repository root use [the Windows setup](../README.md#play-milestone-d2--the-golden-age) or Node 26 with npm. With the project runtime installed, these are the tested commands.

```powershell
$env:Path = "$PWD\.local\runtime;$env:Path"
npm.cmd ci
npm.cmd run dev
```

1. Open the local URL Vite prints. Tap both brass pins and confirm the track. Place the **Sawmill** at **Brook Meadow**. From a fresh table the keyboard sequence is N, Enter, N, Enter, Enter, M, Enter. Use the arrows during placement to compare the other two plots.
2. Pull **Dispatch** or press Space. F follows Chestnut. Watch the crane put two log bundles in the wagon, the sawmill take the logs and supply boards, and Pine Ridge buy the finished load. The clock runs from 6 am to 6 pm in 44 seconds at 1×. Keys 1, 2 and 3 select 1×, 2× and 4×. Pause to inspect the manifest, queues, stock and map.
3. Open **Consignment book** on the printed receipt. Dismiss it to inspect the suspended train and use **Receipt** or P to reopen it. Choose **Plan day 2**. Cash includes the next $90 grant. Valuation, parcels, orders, work in progress, odometers and reservations carry over. The market refreshes demand. **Last receipt** retains yesterday’s figures.
4. Use **Orders** or O to change the calls, add a wagon or commission Kestrel. Ctrl+Z, Ctrl+Y and **Reset railway** work throughout planning. Camera moves, map searches, station plaques, daylight overrides and audio have no effect on the dispatch. **Settings → Device diagnostics** includes the live hash and queue details alongside the reference replay.

### What changed

- [Freight content](../src/content/freight.ts) defines the day, costs, rates, stock limits, plots and station roads. [Planning](../src/sim/planning.ts) prices track by length, keeps the original value across splits and stores reversible revisions. The opening grant is $1,000. Straight track costs $67, the mill $260, a second open wagon $175 and Kestrel $440 including its passing tracks. Moving the mill is free. New purchases refund in full and prior-day sales return 75% rounded down. A sale cannot strand a consignment.
- [The fixed-tick day](../src/sim/day.ts) advances the forest, mill, town and both trains at 20 Hz. Each lift takes 16 ticks. Milling takes 32. A crew delay, a bounded wait for goods and a contested stretch have separate counters and signs. Reserving mill space for inbound logs prevents a full yard from tying up every empty wagon. Regular pickups raise forest yield and storage. Deliveries raise the next morning’s demand.
- [Traffic](../src/sim/traffic.ts) reserves the entire stretch to a private full-length station berth. A mill stop inside the stretch keeps its reservation. The oldest conflicting request goes first, with a stable train ID for ties. A train releases the stretch only after its last wagon clears the turnout. Unsupported approaches and disconnected orders get a specific explanation before departure. The edit preview names each affected train. Removing occupied rails sends that train back loaded, with no payment for the move.
- [The ledger](../src/sim/ledger.ts) tracks contiguous ordinal ranges, origin, processing site and paid stages. Individual lifts create unique settlements. The engine’s distance costs since its prior payment reduce the next eligible margin. Positive margins count twice for logs and four times for lumber. Losses, remaining running costs and shared upkeep count once. The distance premium uses geographical endpoints and the completion bonus applies at town. The coin is spendable cash. The separate valuation symbol is the cumulative score. [The receipt](../src/ui/receipt.tsx), map payments and diagnostics read the same events.
- [The yard](../src/render/yard.ts) uses the [native baked art](../tools/ART.md), including the blue saddle tank, timber camp, mill, market and two physical loads. Every lift moves a bundle between visible rack and wagon positions. The published count changes when the lift completes. Reduced motion shows the final placement without swinging the crane. The stationmasters, flags, lamps, tunnel reveal, station visits, map directory, Safari zoom handling, PCM fallback and independent sound controls remain available.

### Seeded comparison

Run `npm.cmd run replay -- --seed 1830 --compare`. The three fresh starts share the same gap, plot, calling order and rates. Build `ironwood-b/0.2.0` has content hash `7e9cf10c`. Each run records tick zero and 44 one-second checkpoints, ending on tick 880.

| Day 1 plan | Logs paid | Lumber paid | Net operations | Cash at sunset | Valuation growth | Final hash |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Chestnut | 4 | 2 | +$382 | $1,055 | +1,261 | `450044fd` |
| Chestnut with extra wagon | 4 | 4 | +$631 | $1,129 | +2,302 | `c75ef782` |
| Chestnut and Kestrel | 6 | 2 | +$309 | $542 | +1,249 | `634d97bb` |

Chestnut left Alderbrook full twice, leaving six logs at its last pickup. The second wagon doubled capacity to four and got two more finished bundles to town before sunset. The extra $249 from operations covered the $175 purchase with $74 to spare. In the opposing run Kestrel spent 6.1 seconds waiting for Brook bridge. Its extra log receipts did not cover the additional mileage and upkeep. Each paper prints one measured observation. Buying the wagon **after** the baseline day is a different experiment. Two bundles are already in transit. Day 2 pays for six finished bundles and earns $876 net.

Placement changes the choice. Repeating the standard calling order with the works at Hollow Hill, Chestnut alone delivered four finished bundles in three days and earned $463 from operations. With Kestrel coming from the other direction, the railway delivered twelve and earned $1,405 despite the tunnel waits. After the $440 purchase and the same grants, the second plan closed day 3 with **$502 more cash**. Both results are covered by the accounting tests.

### Verification on Windows · 2026-12-15 UTC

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

### Performance evidence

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

### Limits and next pass

Willowmere offers three surveyed mill plots, a two-wagon maximum for Chestnut and one open wagon on the opposing Kestrel. The required passing roads come with Kestrel and use the original eastern and ridge approaches. This conservative reservation design holds a whole stretch to the next safe station. It supports the playable circuit and checks edited geometry before dispatch. A general multi-line signal network remains outside this build. Prices, grants and the 75% resale rate are provisional.

The owner’s physical iPad results below predate the timber railway. Windows emulation cannot certify Safari gestures, assistive technology, sustained mobile thermals, battery life or the 60 fps integrated graphics target. The next pass is an independent playtest and visual review of B, particularly how readily players can read a crane transfer and diagnose the bridge or wagon constraint. Human observations belong in the [playtest study](prototype.md). No publishing or Milestone C work was performed.

## Archive · Milestone A at 06c3099

**Local working note · Willowmere · seed 1830**
Scope ends at [A, a railway worth watching](implementation-handoff.md#build-sequence-and-acceptance-gates). The owner completed one iPad playtest. The following historical record covers that playtest and the earlier build. The architecture and art decisions are in the [technical design](technical-design.md), including ADR 002 for Goal Planner.

### Launch

From the repository root with Node 26 and npm, run `npm.cmd ci` and `npm.cmd run dev`. Open the loopback URL Vite prints. For the tested Windows x64 versions, first run `npm.cmd run runtime:win` and prepend `.local/runtime` to the current shell's PATH as shown in [the README](../README.md#play-milestone-d2--the-golden-age). The checksum-pinned Node download had a valid OpenJS signature. This leaves the system-wide Node selection intact.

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
