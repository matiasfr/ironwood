<img src="assets/icon.svg" width="64" height="64" alt="">

# Ironwood

Build a railway through the ages.

[Game design document](design/README.md) · [Prototype and playtests](design/prototype.md)

## Play Milestone A

Use Node 26 and a WebGL 2 browser. To match the tested Windows x64 toolchain, run these commands in PowerShell from the repository root. The optional first two lines download Node 26.15.0 and npm 12.2.3 for this project and select them in this shell.

```powershell
npm.cmd run runtime:win
$env:Path = "$PWD\.local\runtime;$env:Path"
npm.cmd ci
npm.cmd run dev
```

Open the local address Vite prints. Connect the two brass pins by tapping each one or dragging between them. Adjust the bend if you like, confirm, then pull **Dispatch**. Chestnut runs from Alderbrook to Pine Ridge and back. The table is editable again on arrival.

Use the hand tool to pan, the wheel to zoom, Q and E to rotate, F to follow, H to fit the table and Space to dispatch or pause. The question mark opens the controls. The keyboard path from a fresh table is N, Enter, N, Enter, Enter, Space. Refreshing starts a new session.

Tap **Find** (the magnifying glass) to see both stations first, or press L to type a search. Choose **Show on map** or press Enter for the first match. Escape clears a search, then closes the list.

On a touch screen, pinch or twist on the railway to zoom or rotate it. If a restored tab has the whole page magnified, pinch inward on the table to return the page to normal size. The next pinch controls the railway again.

The [implementation log](design/implementation-progress.md) covers the local checks, results and playtest boundary. The [art workflow](tools/ART.md) is optional. The game includes baked pages and has no running asset service.

Created in [T3 Code](https://t3.codes).
