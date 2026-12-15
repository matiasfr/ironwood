# Station life

Stationmasters, a platform semaphore and close-up props for Alderbrook and Pine Ridge. Everything here bakes into one page, [station-life.png](../../assets/baked/station-life.png) with [station-life.json](../../assets/baked/station-life.json), at 26 texels/m like the rolling stock.

```powershell
.local\art-venv\Scripts\python.exe tools\bake_station_life.py
```

The [bake](../../tools/bake_station_life.py) uses the same pinned Goal Planner and native tools as [the table bake](../../tools/ART.md), plus `tools/bin/jolteon-mcp.exe` for the studio sheets (`--no-studio` skips them). In a linked worktree it reads `.local/planner` and `tools/bin` from the main checkout. Review sheets go to `.local/station-life-audit`. Measured footprints, heights and source hashes are recorded in [metrics.json](metrics.json).

| Models | Source | Route |
| --- | --- | --- |
| `master_alder_*`, `master_pine_*` | [master_alder.sculta](master_alder.sculta), [master_pine.sculta](master_pine.sculta), [master.bd](master.bd), [poses.json](poses.json) | Sculta figure of 37 links, BoneDry rig of 13 hinges, one clip per pose held at its last frame |
| `semaphore_stop`, `semaphore_clear` | [semaphore.sculta](semaphore.sculta), [semaphore.bd](semaphore.bd) | BoneDry drops the blade 45 degrees, which swings the green glass in front of the lamp |
| `water_column`, `tool_rack`, `flower_baskets`, `shelter_bench` | one `.sculta` each | Static Sculta assemblies |
| Studio sheets | [studio.jolt](studio.jolt) | Jolteon renders of the posed models |

## Frame

Metres, Z up, ground at z = 0, row zero toward +Y. One texel is `u = 1/26` in the sources.

- Stationmasters face +X, toward the track. The flag is in the right hand (−Y), the lantern in the left. `approach` turns the head and shoulders to the figure's left (+Y) and `depart` looks right, so a train should arrive from +Y. Flip the signs of `twist` and `yaw` in [poses.json](poses.json) for the other direction.
- The four poses of a figure share one cell size and one pivot, on the midpoint between the boots, so swapping poses never moves the feet. The two semaphore states share theirs the same way, on the post.
- The semaphore blade lies along +X and reads broadside from ±Y. The water crane's spout reaches +X. The tool rack, flower stand and shelter open toward −Y.

## Authoring rules the slicer imposes

- Each named part is one watertight solid in one colour. The slicer fills each part separately, and where parts overlap the one with the smaller surface is painted last. A two-colour object is two parts.
- A horizontal face that lies exactly on a layer boundary bleeds into the neighbouring layer. Keep small details inside their layer, for example an eye from 18.1 u to 18.9 u.
- A feature thinner than one texel in Z can fall between two slice planes. Anything that moves with a pose needs at least 1 u in every direction.
- The slicer stamps the whole footprint of a sloping face into each layer it touches. The bake therefore splits every triangle to under a texel first. Without that a tilted staff comes out as a board.
- BoneDry solves a chain iteratively from the previous frame. Every joint is actuated in every clip, on a 300-frame cubic ease, and the bake fails if the last frames still move. Joints left out of a clip swing freely.
- Material names containing `lamp`, `lantern` or `glow` are baked unshaded as lights.

The bake's own paint follows [finish.py](../../tools/finish.py): warm light on faces open to the sky, shade under brims, eaves and hems, darker feet, then tweed flecks, shingle courses and plank seams keyed on material. It never changes the silhouette.
