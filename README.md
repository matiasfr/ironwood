<img src="assets/icon.svg" width="64" height="64" alt="">

# Ironwood

Build a railway through the ages.

[Game design document](design/README.md) · [Prototype and playtests](design/prototype.md)

## Play Milestone B

Use Node 26 and a WebGL 2 browser. To match the tested Windows x64 toolchain, run these commands in PowerShell from the repository root. The optional first two lines download Node 26.15.0 and npm 12.2.3 for this project and select them in this shell.

```powershell
npm.cmd run runtime:win
$env:Path = "$PWD\.local\runtime;$env:Path"
npm.cmd ci
npm.cmd run dev
```

Open the local address Vite prints. On the Willowmere table, tap the two brass pins or drag between them. Adjust the bend if you like, confirm the track, then choose **Sawmill**. Try **Brook Meadow** first and confirm the plot. Pull **Dispatch** and press F to follow Chestnut. Watch the crane move logs into the wagon at Alderbrook and collect cut lumber for Pine Ridge.

A working day takes 44 seconds. Use 1, 2 or 3 for 1×, 2× or 4×. Space dispatches, pauses or resumes. Use the hand tool to pan, the wheel to zoom, Q and E to rotate and H to fit the table. The question mark opens the controls. From a fresh table, N, Enter, N, Enter, Enter, M, Enter, Space starts the timber line entirely by keyboard.

At sunset, inspect the receipt and the load still aboard. Choose **Plan day 2**, then **Orders** or O. Try a second open wagon, change the stops or commission Kestrel to run the other way. Both engines share Brook bridge. During planning use Ctrl+Z and Ctrl+Y to undo and redo. P reopens the last receipt. Reloading starts a fresh session.

Tap **Find** (the magnifying glass) to see both stations first, or press L to type a search. Choose **Show on map** or press Enter for the first match. Escape clears a search, then closes the list.

On a touch screen, pinch or twist on the railway to zoom or rotate it. If a restored tab has the whole page magnified, pinch inward on the table to return the page to normal size. The next pinch controls the railway again.

Run `npm.cmd run check` for strict types, unit tests, replay and a production build. Compare the three seeded plans with `npm.cmd run replay -- --seed 1830 --compare`. The [implementation log](design/implementation-progress.md) covers the local checks, results and playtest boundary. The [art workflow](tools/ART.md) is optional. The game includes baked pages and has no running asset service.

For browser checks, install the three Playwright engines once with `npx.cmd playwright install chromium firefox webkit`. Use `npm.cmd run snap` for a WebKit contact sheet in `.local/snap/latest`, or `npm.cmd run snap -- --views desktop-loading,desktop-traffic,phone-receipt` for a closer look at three moments. `npm.cmd run test:e2e` covers all three browsers. `npm.cmd run benchmark:day` checks five real-time runs of the production build against the headless rules.

Created in [T3 Code](https://t3.codes).
