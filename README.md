<img src="assets/icon.svg" width="64" height="64" alt="">

# Ironwood

Build a railway through the ages.

[Game design document](design/README.md) · [Prototype and playtests](design/prototype.md)

## Play Milestone D2 · The Golden Age

Use Node 26 or newer and a WebGL 2 browser. Run these commands from the project root. On macOS the first line selects the project runtime if installed.

```sh
export PATH="$PWD/.local/runtime:$PATH"
npm ci
npm run dev
```

On Windows, use PowerShell. The optional first two lines install Node 26.15.0 and npm 12.2.3 locally and select them in this shell.

```powershell
npm.cmd run runtime:win
$env:Path = "$PWD\.local\runtime;$env:Path"
npm.cmd ci
npm.cmd run dev
```

Open the address Vite prints. A fresh table starts **Ironwood Railway · Hobbyist** on seed 1830. Choose a Pioneer contract to play or open **New company** to pick a railway, difficulty and seed. The contract pays for meeting its objective on day 3. Grow valuation by **5,920** over the three days on Hobbyist or **7,400** on Entrepreneur. Cash buys equipment and pays running costs. Valuation comes from profitable deliveries, the cargo carried and your badges.

1. Join the two brass pins by tapping both ends or dragging between them. Confirm the line. Choose **Sawmill**, try **Brook Meadow** and confirm the plot. With $473 left, you can afford a second wagon or another engine. Watch for empty trips and waits at Brook bridge.
2. Pull **Dispatch**. F follows the selected train. Each day lasts 44 seconds at 1×. Use 1, 2 or 3 for 1×, 2× or 4×. Space dispatches, pauses or resumes. At sunset, expand the **Consignment book** for costs, badge effects and missed triggers. A pocket watch rewinds an unaccepted day. Hobbyist gives two rewinds per era and two emergency rescues across the campaign.
3. Take a new badge, rank one up in place or **Skip draft · +$120**. Open the wooden strip with U to check conditions and move badges. Try putting **Station Master** immediately after **Scenic Route**. At Gold it can repeat both neighbors. Try the **Scenic curve** suggestion or draw a passing loop with **Lay track**. You can reshape the meadow, lakeside, east, ridge and west running lines.
4. The 1870 newspaper opens slot IV, two picks each morning and a larger eastern table. Grow valuation by **60,000 more** in Industrial on Hobbyist or **75,000 more** on Entrepreneur. Keep running the Pioneer loop or tap **Copper Quay** and choose **Show connection**. Join and confirm both pairs of pins, including the return bridge. Budget $413 for the suggested lines. Tap **Serve quay** for eight daily orders with a $90 export premium. **Watch wharf** shows Chestnut, Monarch or Kestrel at work.
5. Open **Catalogue** (C) for rolling stock, one-day hires and routes. **Orders** (O) changes each train’s calls. Ctrl+Z and Ctrl+Y undo and redo planning changes. P reopens the receipt. Expand an engine’s service history to see its mileage, deliveries and earned traits. Early success unlocks stretch rewards.
6. Pass the Industrial target at the end of day 6. The **1910 Gazette** opens the western terrace, slot V and a fresh pocket watch. Choose the regatta or the exhibition. Grow valuation by another **1,000,000** on Hobbyist or **1,250,000** on Entrepreneur over days 7–9.
7. In **Find** (L), visit **Grand Pavilion**. **Show connection** marks the approach and the lake return. Join and confirm both pairs of pins ($407 at the suggested bends), then **Serve Pavilion**. The original circuits stay available. Commission **The Sovereign** ($1,450 with six seats) and optionally attach a second **Clerestory Coach** ($320). Passengers pay when they reach their ticketed destination. Check queues and fares on the three station plaques. Try **Watch platform** and **Bell** at the Pavilion.
8. In 1910, **Works** takes the Sawmill button’s place in the dock. Place a **Timber Joinery** ($490) at Hollow Hill if the mill is in Brook Meadow. A freight train can earn on each of three legs by delivering logs to the mill, taking lumber to the Joinery and carrying Fine Millwork to Pine Ridge or Copper Quay. Use **Fit table** while placing a building to see all three plots. Inspect the **Consignment book** at sunset for the individual payments.
9. The accounts plate opens the **Hobby Room**. Collect ranks for all 16 badges in the Album, inspect service books in the Cabinet and check completed campaigns in the Ledger. **Restart** repeats the charter and seed after Victory or Defeat. **New company** changes the setup. Try **Sandbox** for unlimited rewinds and continued play beyond the last era.

**Returning to the table.** Confirmed actions save in this browser. Reopen a trip paused near the last checkpoint, or return to a pending receipt with the watch still available if unspent. Use **Settings → Save & export** to download a JSON copy of the campaign and collection together. Import shows both versions before replacement and keeps a pre-import backup. Clearing site data removes local saves. The current build reads compatible D1 journals and reopens a six-day victory at the Gazette. It protects unknown builds and D1 Sandbox saves that continued beyond Industrial. See the [charters and allowances](design/campaign.md#milestone-d1--living-company).

**Lay track** starts with **Auto-route** on. Drag, tap two ends or use N and Enter. The preview bends around obstacles as you draw. Tap **Confirm** to build the whole section, or drag its middle or either end to adjust it. Tap **Auto-route** or press D to try **Manual** with the same ends. If the line stays red, move one end or try a shorter section.

**Changed your mind?** Tap away from a preview, right-click or press Escape to drop it. Drag away from the handles to pan without losing your work. With only the first end chosen, tap its checkmark to release it. After you build to open ground, tap the ringed **+** or press N and Enter to continue. You can leave the end for later and dispatch on a working circuit.

You can lay, adjust and remove track under a train. In **Pan**, tap an open pin to start building or a turnout to choose a section. Trains stay put when their rails still line up. If an edit or route switch moves one, the ticket names the train and its return stop before you confirm. It keeps its cargo and earns nothing for the move. Honour outstanding freight orders and passenger tickets before removing their destinations.

For a keyboard start, choose a contract with Tab and Enter, then press N, Enter, N, Enter, Enter, M, Enter, Space. Use Option+Tab to visit buttons on macOS WebKit if Full Keyboard Access is off. L opens **Find**. Q and E rotate, H fits the table, and the question mark opens help. Settings includes key remapping, text scale, reduced motion and separate audio levels.

On a touch screen, pinch or twist on the railway to zoom or rotate it. If a restored tab has the whole page magnified, pinch inward on the table to return the page to normal size. The next pinch controls the railway again.

## Verify locally

- `npm run check` runs strict types, unit tests, the campaign replay and a production build. `npm run test:traffic` checks longer traffic, track and inventory trials. `node tests/endurance.stress.ts` runs 128 Sandbox companies from day 7 to day 18, restoring each one from a backup after day 12.
- `node tests/charters.stress.ts` replays the two 1910 contracts for all 12 company and difficulty combinations. It checks the pending Day 9 receipt, the one-time payment, the Hobby Room and a restart or Sandbox Day 10 after export and import.
- `npm run replay -- --seed 1830` compares Direct, Scenic and Golden Express on Ironwood Railway · Entrepreneur at 1×, 4× and after unchanged rewinds. Use `npm run replay -- --plan recovery` for the mortgage, surrender and restart paths. Use `npm run replay -- --plan sweep --seed 1830` for 100 seeds per strategy or start at 1930 for a second set. The report includes the number of companies above the target at each Golden Age sunset and the distribution of growth before rescue. For the three single-day equipment comparisons use `npm run replay -- --plan baseline --compare`.
- With Playwright WebKit and Chromium installed, run `npm run test:e2e:parity`, `npm run test:e2e:webkit` and `npm run test:e2e:chromium`. `npm run snap` writes the WebKit contact sheet and layout report under `.local/snap/latest/`. Use `npm run snap -- --browser chromium --out .local/snap/chromium` for Chromium. For a focused pass, add `-- --views desktop-auto-route-130,ipad-occupied-track-130,ipad-occupied-route-130,phone-auto-route-130,phone-manual-130`.
- After `npm run check`, run `node tests/interruption.smoke.ts` to close production tabs on days 1 and 8, recover a live Joinery transfer and confirm each acceptance through the public backup controls in WebKit and Chromium.
- `npm run benchmark:campaign` plays four full nine-day production runs on the ordinary clock (Scenic and Golden Express in WebKit, Direct and Golden Express in Chromium), checks receipts and replay hashes, and records frame timings in `.local/measurements/`. Add `-- --phone` to play Golden Express in both engines at 640 × 360, 2× device scale and 130% interface size. The phone results go to `.local/measurements/phone/`. Use `npm run benchmark:day -- --browser webkit` or `--browser chromium` for the opening-day comparison. The all-browser defaults of `npm run test:e2e` and `npm run benchmark:day` also require Firefox.

The [implementation log](design/implementation-progress.md) records results and limits. Open the [Golden Age gallery](design/implementation-progress.md#visual-evidence) for the three screen sizes at 130%. The [art workflow](tools/ART.md) is optional. The game ships with baked pages and needs no running asset service.

Created in [T3 Code](https://t3.codes).
