# Golden Age kit (Era 3, 1910)

Source models for the Sovereign express engine, a clerestory coach, the Timber Joinery, the Willowmere Grand Pavilion and a millwork crate. Milestone D2 uses these sources on the [Golden Age atlas](../../assets/baked/golden.json). See the [production workflow](../../tools/ART.md) for the complete graph and runtime checks. Every number below is in [metrics.json](metrics.json), which [verify.py](verify.py) regenerates and compares.

```sh
.local/art-venv/bin/python art/golden/verify.py            # build all, compare with metrics.json
.local/art-venv/bin/python art/golden/verify.py --write    # build all, rewrite metrics.json
.local/art-venv/bin/python art/golden/verify.py coach      # one model, review sheets only
```

On Windows the interpreter is `.local\art-venv\Scripts\python.exe`. The script needs only the pinned `tools/bin` binaries, NumPy and Pillow, and in a linked worktree it takes `tools/bin` from the main checkout. It writes to the ignored `.local/golden-preview`:

| File | Content |
| --- | --- |
| `<name>.glb`, `<name>_4view.png` | Sculta strict build and its four-view sheet |
| `sovereign_anim.glb`, `sovereign_cycle.png` | BoneDry strict rig and its 8-frame sheet |
| `golden_studio.png` | Jolteon strict render of [studio.jolt](studio.jolt), 1280×720 |
| `slices/<name>_stack_check.png` | The slicer's own eight-angle sheet and layer strip |
| `slices/<name>_elevations.png` | Both side elevations of the sliced stack, one row pair per pose |

## Sources

| Product | Source | Texels/m | Size (m) | Cell × layers |
| --- | --- | --- | --- | --- |
| `sovereign` | [sovereign.sculta](sovereign.sculta), 43 parts | 26 | 2.50 × 1.03 × 1.83 | 68×30 × 48 |
| `express` | [sovereign.bd](sovereign.bd) on `sovereign` | 26 | same, 12 poses | same |
| `coach` | [../wagon.sculta](../wagon.sculta) then [coach.sculta](coach.sculta) | 26 | 1.88 × 1.00 × 1.485 | 52×30 × 39 |
| `millwork` | [millwork.sculta](millwork.sculta) | 26 | 1.43 × 0.739 × 0.56 | 42×24 × 15 |
| `joinery` | [joinery.sculta](joinery.sculta) | 20 | 3.43 × 2.04 × 3.095 | 72×44 × 62 |
| `pavilion` | [pavilion.sculta](pavilion.sculta) | 20 | 4.00 × 2.40 × 3.17 | 84×52 × 64 |

`coach.sculta` is an overlay like `open.sculta` and `van.sculta`: it has no `units` line and builds only after `wagon.sculta`. Cell and layer counts come from the same grid arithmetic as `bake_model`.

## Frame

Metres, +X forward, Z up, rail head at z = 0, row zero toward +Y.

- **Sovereign.** Origin at the midpoint of the driving wheel contacts. Bounds (−1.10, −0.515, 0) to (1.40, 0.515, 1.83). Driving axles at x = ±0.38, radius 0.30, so `motion.ts` poses it on the same ±380 mm samples as the other engines. Carrying axles at x = −0.86 and 1.04, radius 0.15. Drawbar at z = 0.28 on both ends: rear (−1.10, 0, 0.28) as on Chestnut, front (1.40, 0, 0.28) at the pilot nose. Headlamp lens centre (1.17, 0, 1.385), chimney top (0.90, 0, 1.83).
- **Coach.** The wagon chassis unchanged: axles ±0.53, radius 0.18, drawbars (±0.94, 0, 0.26). Bounds (−0.94, −0.50, 0) to (0.94, 0.50, 1.485), inside the van's envelope.
- **Millwork.** Lumber's footprint exactly, ±0.715 × ±0.3695, 0.56 tall (lumber is 0.60, logs 0.663). Centred pivot at ground level, so it drops onto the open wagon wherever lumber does.
- **Joinery.** ±1.715 × ±1.02 × 3.095, inside the sawmill's ±1.77 × ±1.06 × 3.34. Intake rack on −X, loading dock and jib crane on +X, matching the mill's in and out sides. Door and signboard face −Y.
- **Pavilion.** ±2.0 × ±1.2 × 3.17 on a 4.0 × 2.4 m plinth. The station is 3.96 m long, so the length matches; the depth is 2.4 m against the station's 2.465 m. Clock gable, steps and lanterns face −Y, the boarding side. The terrace parapet is on +Y.

## Sovereign rig

`sovereign.bd` loads `sovereign.glb`, fixes 28 static parts to the chassis and drives one 1.2 s clip, `drive`, at 30 fps (37 frames, as `monarch.bd`).

- Drivers turn 0→360°, carrying wheels 0→720°. The cranks are quartered: the left pin starts forward, the right pin starts down.
- Coupling rods hang from the rear drivers and counter-rotate 0→−360°, so they stay level.
- Each main rod is a real slider-crank: crosshead on a slider, rod on a gudgeon hinge, closed onto the front driver's crank pin with `loop_connect`. Crank radius 0.11, rod length 0.33, crosshead stroke 0.22.

The two closed loops mean the residual is solved, not identically zero. Measured on the exported clip:

| Check | Sovereign | Monarch | Limit |
| --- | --- | --- | --- |
| BoneDry `max_loop_residual_m` | 1.48e-8 m | 0.0 (no loops) | — |
| Frame 0 against frame 36, worst vertex | 1.68e-6 m | 3.7e-9 m | 1e-4 m in `bake_model` |
| Wheel contact, 12 poses | 0.0 mm | | 5 mm |
| Rear rim point of the first driver at t = 0.3 s | 0.55 m | | > 0.43 m (forward rotation) |
| Rods and crossheads, swept | x −0.532..1.115, y ±0.467, z 0.148..0.452 | | inside the bounds |

`bonedry eval --strict --deny-warnings` exits 0 with swept-collision lint on. If a literal 0.0 loop residual is required, replace the two `loop_connect` lines and the crosshead and gudgeon joints with fixed joints; the coupling rods alone close exactly, as on Monarch.

## Authoring rules the slicer imposes

- **Paint order is by part name.** The slicer paints parts in GLB order and later parts overwrite. Sculta writes nodes alphabetically, so in a static model a detail must sort after its base (`vault`, `vault_ribs`). BoneDry writes them in reverse, so in `sovereign.sculta` a detail must sort before its base (`bands` < `boiler`, `beltline` < `bunker`, `covers` < `cylinders`).
- Only the drivers use a material whose name contains `wheel` (`wheel_crimson`). `bake_model` takes the first such part for its forward-rotation check, so carrying wheels use `truck_crimson` and tyres `tyre`.
- Tyres are a static part and the spoked centres rotate inside them, which keeps the contact at 0.0 mm in every pose.
- Sculta shares one mesh between identical parts, including rotated copies, and rotates the node. The right drivers carry a handed crank collar and balance weight so they export as their own mesh; without it the quartered right side seamed at 1.2e-5 m.
- A horizontal face within half a texel of a layer boundary bleeds into the next layer. Keep such faces about 4 mm clear of multiples of 1/26 m or 1/20 m.
- `lamp`, `lantern` and `glow` in a material name bake unshaded: cab and coach windows, headlamp, skylights, pavilion glazing, cupola and globes.

## Wiring reference

In `tools/planner_assets.py`, beside the existing products:

```python
golden = ART / "golden"
**{k: cad(k, source(golden / (k + ".sculta"))) for k in ("sovereign", "millwork", "joinery", "pavilion")},
"coach": cad("coach", wagon + "\n" + source(golden / "coach.sculta")),
"express": {"engine": "bonedry", "kind": "animation", "requires": {"sovereign": "assembly"},
            "code": source(golden / "sovereign.bd").replace('"sovereign.glb"', '"${sovereign:file}"'),
            "output": {"file": "sovereign_anim.glb", "preview": "sovereign_cycle.png"}, "png_size": [1280, 480]},
```

`studio.jolt` imports `${pavilion:file}`, `${joinery:file}`, `${express:file}`, `${coach:file}` and `${millwork:file}`, and renders 1280×720 like the freight studio.

In `art/rolling-stock.json`, copy the `sovereign` and `coach` objects from `rollingStock` in [metrics.json](metrics.json) unchanged. They already use that file's keys, and `bake_model` checks its bounds, drawbars, lamp and chimney against them.

In `tools/bake_table.py`:

```python
sovereign = bake_model("sovereign", models["express"], 26, 12, args.verify)   # 68x30 x 48 layers x 12 poses
coach = bake_model("coach", models["coach"], 26)                              # 52x30 x 39
# millwork 26, joinery 20, pavilion 20 share the dedicated Golden Age page
```

The Sovereign's pivot is the source origin: column 30.1, row 15 of its 68×30 cell (the cell is centred on the bounds, whose centre is x = 0.15). The other four pivot on the cell centre.

For the game: `wheelRadius` is 0.30 where Chestnut, Kestrel and Monarch are 0.24, so wheel phase must come from the Sovereign's own entry. The rear drawbar is at −1.10 like Chestnut's, so the 2350 mm engine-to-wagon spacing in `motion.ts` holds. The front reaches 1.40 m where Chestnut's reaches 1.18 m; nothing in this kit tests that overhang against scenery on the tightest curve, so check it once the engine runs.
