<img src="assets/icon.svg" width="64" height="64" alt="">

# Ironwood

Build a railway through the ages.

[Game design document](design/README.md) · [Prototype and playtests](design/prototype.md)

## Play Milestone C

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

Open the address Vite prints. Choose a Pioneer contract. Its cash reward depends on day 3 alone. Grow valuation by **7,400** over the three days to keep your charter. Cash buys equipment and pays running costs. Valuation comes from profitable deliveries, the cargo carried and your badges.

1. Join the two brass pins by tapping both ends or dragging between them. Confirm the line. Choose **Sawmill**, try **Brook Meadow** and confirm the plot. With $473 left, you can afford a second wagon or another engine. Watch for empty trips and waits at Brook bridge.
2. Pull **Dispatch**. F follows the selected train. Each day lasts 44 seconds at 1×. Use 1, 2 or 3 for 1×, 2× or 4×. Space dispatches, pauses or resumes. At sunset, expand the **Consignment book** for costs, badge effects and missed triggers. A pocket watch rewinds one unaccepted day per era.
3. Accept the receipt and choose a free badge. Open the wooden strip with U to check eligibility and rearrange badges. They trigger from left to right. For **Scenic Route**, preview the inland curve in **Catalogue** (C), then confirm the bend on the table. The same book sells rolling stock and offers rotating one-day hires. **Orders** (O) sets calls. Ctrl+Z and Ctrl+Y undo and redo planning changes. P reopens the receipt.
4. After the newspaper, grow valuation by **40,000 more** in Industrial. Rebuild Chestnut as Monarch or keep the old engine. Try a new call at **Copper Quay**. Clearing a target early unlocks stretch goals while you play out the era. One emergency restructuring can buy an extra dispatch. **Restart** begins a new company after Victory or Defeat. Reloading starts fresh too.

For a keyboard start, choose a contract with Tab and Enter, then press N, Enter, N, Enter, Enter, M, Enter, Space. Use Option+Tab to visit buttons on macOS WebKit if Full Keyboard Access is off. L opens **Find**. Q and E rotate, H fits the table, and the question mark opens help. Settings includes key remapping, text scale, reduced motion and separate audio levels.

On a touch screen, pinch or twist on the railway to zoom or rotate it. If a restored tab has the whole page magnified, pinch inward on the table to return the page to normal size. The next pinch controls the railway again.

## Verify locally

- `npm run check` runs strict types, unit tests, the campaign replay and a production build. `npm run test:traffic` checks longer traffic, track and inventory trials.
- `npm run replay -- --seed 1830` compares both companies at 1×, 4× and after unchanged rewinds. For the three single-day equipment comparisons use `npm run replay -- --plan baseline --compare`.
- With Playwright WebKit and Chromium installed, run `npm run test:e2e:webkit` and `npm run test:e2e:chromium`. `npm run snap` writes the WebKit contact sheet and layout report under `.local/snap/latest/`. For a focused pass, add `-- --views ipad-triggers,ipad-unfolding,phone-quay`.
- `npm run benchmark:campaign` plays two full production runs on the ordinary clock, checks receipts and replay hashes, and records frame timings in `.local/measurements/`. Use `npm run benchmark:day -- --browser webkit` or `--browser chromium` for the opening-day comparison. The all-browser defaults of `npm run test:e2e` and `npm run benchmark:day` also require Firefox.

The [implementation log](design/implementation-progress.md) records results and limits. The [art workflow](tools/ART.md) is optional. The game ships with baked pages and needs no running asset service.

Created in [T3 Code](https://t3.codes).
