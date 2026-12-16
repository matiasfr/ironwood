#!/usr/bin/env python3
"""Golden Age kit: build, slice, measure and review every source in this folder.

    .local/art-venv/bin/python art/golden/verify.py            # build all, compare with metrics.json
    .local/art-venv/bin/python art/golden/verify.py --write    # build all, rewrite metrics.json
    .local/art-venv/bin/python art/golden/verify.py coach      # one model, review sheets only

Reads art/golden, art/wagon.sculta and tools/glb_to_slices.py. Writes only the
ignored .local/golden-preview and, with --write, metrics.json. In a linked
worktree the native binaries come from the main checkout's tools/bin.
"""
import argparse
import hashlib
import json
import math
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / ".local/golden-preview"
EXT = ".exe" if sys.platform == "win32" else ""
sys.path.insert(0, str(ROOT / "tools"))
from glb_to_slices import load_glb, voxelize_frame_to_slices, build_check_sheet  # noqa: E402

POSES = 12
# Planner product name: texels per metre, sources joined in order, kind.
MODELS = {
    "sovereign": (26, ["sovereign.sculta"], "engine"),
    "coach": (26, ["../wagon.sculta", "coach.sculta"], "vehicle"),
    "millwork": (26, ["millwork.sculta"], "cargo"),
    "joinery": (20, ["joinery.sculta"], "building"),
    "pavilion": (20, ["pavilion.sculta"], "building"),
}
RIG = "express"  # the BoneDry product, as "saddle" is to kestrel and "rebuild" to monarch
# Authored constants the geometry is checked against, in art/rolling-stock.json terms.
STOCK = {
    "sovereign": {"wheelRadius": 0.30, "axles": [-0.38, 0.38], "drawbar": 0.28, "sourceDuration": 1.2,
                  "carryingAxles": [-0.86, 1.04], "carryingWheelRadius": 0.15, "crankRadius": 0.11, "mainRod": 0.33},
    "coach": {"wheelRadius": 0.18, "axles": [-0.53, 0.53], "drawbar": 0.26},
}
ENVELOPES = {  # [[min], [max]] the model must stay inside, from the assets it sits beside
    "coach": ("art/van.sculta and art/open.sculta", [[-0.94, -0.51, 0], [0.94, 0.51, 1.6]]),
    "millwork": ("art/freight/lumber.sculta", [[-0.715, -0.3695, 0], [0.715, 0.3695, 0.663]]),
    "joinery": ("art/freight/mill.sculta", [[-1.77, -1.0615, 0], [1.77, 1.0615, 3.34]]),
    "pavilion": ("art/station.sculta, widened to a 4.0 x 2.4 m plot", [[-2.0, -1.42, 0], [2.0, 1.42, 3.34]]),
}


def binaries():
    main = Path(subprocess.run(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], cwd=ROOT,
                               capture_output=True, text=True, check=True).stdout.strip()).parent
    for base in (ROOT, main):
        if (base / f"tools/bin/sculta{EXT}").is_file():
            return base / "tools/bin"
    raise SystemExit("tools/bin/sculta not found in this checkout or the main one")


def source(file):
    # The same join planner_assets.py applies before Planner's bare-alias lint.
    return re.sub(r"\n\s*\|", " |", file.read_text(encoding="utf-8"))


def text_hash(file):
    return hashlib.sha256(file.read_text(encoding="utf-8").encode("utf-8")).hexdigest()


def run(cmd, stdin=None):
    done = subprocess.run([str(c) for c in cmd], input=stdin, capture_output=True, text=True, cwd=OUT)
    if done.returncode:
        raise SystemExit(f"{Path(str(cmd[0])).name} {cmd[1]} failed ({done.returncode}):\n{done.stdout[-3000:]}\n{done.stderr[-3000:]}")
    return done.stdout


def build_sculta(bins, name):
    code = "\n".join(source(HERE / part) for part in MODELS[name][1])
    glb = OUT / f"{name}.glb"
    text = run([bins / f"sculta{EXT}", "eval", "--strict", "--scene", "--out", glb,
                "--render", OUT / f"{name}_4view.png", "--size", "1024", "-"], code)
    if not text.startswith("OK") or "WT=fail" in text or re.search(r"\bNM=[1-9]", text) or re.search(r"\bB=[1-9]", text):
        raise SystemExit(f"{name}: Sculta strict check failed\n{text[:2000]}")
    return glb


def build_rig(bins, name, glb):
    code = source(HERE / f"{name}.bd").replace(f'"{name}.glb"', f'"{glb.as_posix()}"')
    outs = [OUT / f"{name}_anim.glb", OUT / f"{name}_cycle.png"]
    cmd = [bins / f"bonedry{EXT}", "eval", "--strict", "--json"]
    for path in outs:
        cmd += ["--out", path]
    return outs[0], json.loads(run(cmd + ["-"], code))


def render_studio(bins, files):
    code = source(HERE / "studio.jolt")
    for key, path in files.items():
        code = code.replace("${" + key + ":file}", path.as_posix())
    script = OUT / "studio.resolved.jolt"
    script.write_text(code, encoding="utf-8")
    text = run([bins / f"jolteon{EXT}", "eval", script, "--out", OUT / "golden_studio.png"])
    size = Image.open(OUT / "golden_studio.png").size
    if "strict=PASS" not in text or size != (1280, 720):
        raise SystemExit(f"Jolteon strict oracle failed or wrong size {size}\n{text[-1500:]}")
    return text.splitlines()[0]


def slice_model(name, glb, poses):
    """Grid, layer count and voxels exactly as tools/bake_table.py bake_model lays them out."""
    density = MODELS[name][0]
    evaluate, clip = load_glb(glb)
    times = [clip["duration"] * i / poses for i in range(poses)] if poses > 1 else [None]
    frames = [evaluate(t) for t in times]
    pts = np.concatenate([v for parts in frames for v, _, _ in parts])
    low, high = pts.min(axis=0), pts.max(axis=0)
    pitch = 1 / density
    w, h = [math.ceil((span + 3 * pitch) / pitch) for span in (high - low)[:2]]
    w += w % 2
    h += h % 2
    count = math.ceil((high[2] - low[2]) / pitch)
    corner = np.array([0.5 * (high[0] + low[0] - w * pitch), 0.5 * (high[1] + low[1] - h * pitch), low[2]])
    voxels = np.stack([voxelize_frame_to_slices(parts, corner, w, h, count, pitch) for parts in frames])
    assert np.isin(voxels[..., 3], (0, 255)).all() and voxels[0, 0, ..., 3].any()
    return evaluate, frames, clip, low, high, corner, voxels


def grow(mask):
    """One 26-neighbour dilation."""
    for axis in range(3):
        wide = np.pad(mask, [(1, 1) if a == axis else (0, 0) for a in range(3)])
        index = [slice(None)] * 3
        index[axis] = slice(0, -2)
        low = wide[tuple(index)]
        index[axis] = slice(2, None)
        mask = mask | low | wide[tuple(index)]
    return mask


def islands(solid):
    """Sizes of the 26-connected pieces of one sliced pose. A single entry means nothing floats."""
    left, sizes = solid.copy(), []
    while left.any():
        reach = np.zeros_like(left)
        reach[tuple(np.argwhere(left)[0])] = True
        while True:
            wider = grow(reach) & left
            if wider.sum() == reach.sum():
                break
            reach = wider
        sizes.append(int(reach.sum()))
        left &= ~reach
    return sorted(sizes, reverse=True)


def elevation(pose, near_row_zero):
    """Side elevation of one sliced pose: the first texel met from one side of the stack."""
    order = pose if near_row_zero else pose[:, ::-1]
    solid = order[..., 3] > 0
    view = np.take_along_axis(order, solid.argmax(axis=1)[:, None, :, None], axis=1)[:, 0]
    view[~solid.any(axis=1)] = 0
    view = view[::-1]
    return view[:, ::-1] if near_row_zero else view


def pose_sheet(voxels, path, scale, columns):
    """Every pose square-on from both sides. Top of each pair is the -Y side with +X to the right."""
    poses, layers, _, width, _ = voxels.shape
    gap, rows = 6, math.ceil(poses / columns)
    cell_w, cell_h = width + gap, 2 * (layers + gap)
    sheet = np.zeros((rows * cell_h, columns * cell_w, 4), dtype=np.uint8)
    sheet[...] = (92, 104, 96, 255)
    for i, pose in enumerate(voxels):
        x, y = (i % columns) * cell_w + gap // 2, (i // columns) * cell_h + gap // 2
        for j, near in enumerate((False, True)):
            view = elevation(pose, near)
            block = sheet[y + j * (layers + gap):y + j * (layers + gap) + layers, x:x + width]
            block[view[..., 3] > 0] = view[view[..., 3] > 0]
    Image.fromarray(sheet).resize((sheet.shape[1] * scale, sheet.shape[0] * scale), Image.NEAREST).save(path)


def r(value, places=4):
    return round(float(value), places) + 0.0


def box_of(frame, wanted):
    pts = np.concatenate([v for v, _, m in frame if wanted(str(m["name"]))])
    return pts.min(axis=0), pts.max(axis=0)


def measure(name, evaluate, frames, clip, low, high, corner, voxels, report):
    density, parts, kind = MODELS[name]
    solid = voxels[..., 3] > 0
    pieces = [islands(pose) for pose in solid]
    out = {
        "kind": kind,
        "sources": [(HERE / p).resolve().relative_to(ROOT).as_posix() for p in parts],
        "texelsPerMetre": density,
        "bounds": [[r(v) for v in low], [r(v) for v in high]],
        "sizeMetres": [r(v) for v in high - low],
        "cell": [int(voxels.shape[3]), int(voxels.shape[2])],
        "layers": int(voxels.shape[1]),
        "emptyLayers": [int(k) for k in range(solid.shape[1]) if not solid[0, k].any()],
        # Texel of the model origin inside the cell, row zero at +Y. Use as the Page pivot.
        "pivot": [r(-corner[0] * density, 2), r((corner[1] + voxels.shape[2] / density) * density, 2), 0],
        "texels": int(solid[0].sum()),
        "islands": [len(p) for p in pieces],
        "parts": len(frames[0]),
    }
    assert all(len(p) == 1 for p in pieces), f"{name}: detached texels {pieces}"
    assert abs(low[2]) < 0.005, f"{name}: does not rest on z = 0"
    if name in ENVELOPES:
        reference, (lo, hi) = ENVELOPES[name]
        assert np.all(low >= np.array(lo) - 0.001) and np.all(high <= np.array(hi) + 0.001), f"{name}: outside {reference}"
        out["envelope"] = {"reference": reference, "bounds": [lo, hi]}
    if name in STOCK:
        spec = STOCK[name]
        vehicle = {"id": name, "sourceOriginX": 0}
        if kind == "engine":
            vehicle["sourceDuration"] = spec["sourceDuration"]
        vehicle.update({"wheelRadius": spec["wheelRadius"], "axles": spec["axles"], "bounds": out["bounds"],
                        "rear": [r(low[0]), 0, spec["drawbar"]], "front": [r(high[0]), 0, spec["drawbar"]]})
        out["vehicle"] = vehicle
    if kind == "engine":
        spec, first = STOCK[name], frames[0]
        last = evaluate(clip["duration"])
        seam = max(float(np.abs(a[0] - b[0]).max()) for a, b in zip(first, last))
        contacts = [float(min(v[:, 2].min() for v, _, _ in frame)) for frame in frames]
        drivers = [v for v, _, m in first if "wheel" in str(m["name"])]
        centres = sorted({r(0.5 * (v[:, 0].min() + v[:, 0].max()), 3) for v in drivers})
        tyre_low, tyre_high = box_of(first, lambda m: m == "tyre")
        trucks = sorted({r(0.5 * (v[:, 0].min() + v[:, 0].max()), 3) for v, _, m in first if "truck" in str(m["name"])})
        lamp_low, lamp_high = max((box_of([p], lambda m: True) for p in first if str(p[2]["name"]) == "lamp"),
                                  key=lambda box: box[1][0])
        top = max(first, key=lambda p: p[0][:, 2].max())[0]
        # The same direction test as bake_model: the rearmost rim point of the first
        # wheel part rises through a quarter turn of forward travel.
        quarter = next(v for v, _, m in evaluate(clip["duration"] / 4) if "wheel" in str(m["name"]))
        rise = float(quarter[np.argmin(drivers[0][:, 0]), 2])
        moving = [str(m["name"]) for (a, _, m), (b, _, _) in zip(first, frames[1]) if np.abs(a - b).max() > 1e-6]
        assert math.isclose(clip["duration"], spec["sourceDuration"], abs_tol=1e-5)
        assert centres == spec["axles"] and trucks == spec["carryingAxles"], (centres, trucks)
        assert abs(tyre_high[2] - 2 * spec["wheelRadius"]) < 1e-4 and seam < 1e-4 and rise > 0.43
        assert max(abs(c) for c in contacts) < 0.005 and report["clip_frames"] == 37
        assert report["max_loop_residual_m"] < 1e-6
        assert all(not np.array_equal(voxels[i], voxels[i - 1]) for i in range(len(voxels)))
        out["vehicle"].update({"lamp": [r(v, 3) for v in 0.5 * (lamp_low + lamp_high)],
                               "chimney": [r(0.5 * (top[:, 0].min() + top[:, 0].max()), 3), 0, r(high[2])]})
        rods = [box_of(f, lambda m: m in ("steel", "bright")) for f in frames]
        out.update({
            "poses": len(frames), "clip": clip["name"], "clipFrames": report["clip_frames"],
            "links": report["links"], "joints": report["joints"], "closedLoops": report["loops"],
            "loopResidualMetres": report["max_loop_residual_m"], "seamResidualMetres": seam,
            "contactsMetres": [r(c, 5) for c in contacts],
            "contactRangeMillimetres": [r(min(contacts) * 1000, 3), r(max(contacts) * 1000, 3)],
            "quarterTurnRimHeight": r(rise), "movingMaterials": sorted(set(moving)),
            "carryingAxles": spec["carryingAxles"], "carryingWheelRadius": spec["carryingWheelRadius"],
            "crankRadius": spec["crankRadius"], "mainRodLength": spec["mainRod"],
            "rodSweep": [[r(v) for v in np.min([b[0] for b in rods], axis=0)], [r(v) for v in np.max([b[1] for b in rods], axis=0)]],
        })
        for key in ("lamp", "chimney", "rear", "front"):
            anchor = np.array(out["vehicle"][key])
            assert np.all(low - 0.001 <= anchor) and np.all(anchor <= high + 0.001), key
    if kind == "vehicle":
        assert out["bounds"][0][0] == -0.94 and out["bounds"][1][0] == 0.94, "coach drawbar ends moved"
    return out


def same(a, b, tolerance=2e-4):
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(same(a[k], b[k], tolerance) for k in a)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(same(x, y, tolerance) for x, y in zip(a, b))
    if isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool):
        return abs(a - b) <= tolerance
    return a == b


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("models", nargs="*", help="subset to build; skips the studio and the metrics comparison")
    parser.add_argument("--write", action="store_true", help="rewrite metrics.json from this build")
    args = parser.parse_args()
    bins = binaries()
    (OUT / "slices").mkdir(parents=True, exist_ok=True)
    files, measured = {}, {}
    for name in args.models or list(MODELS):
        glb, report, poses = build_sculta(bins, name), None, 1
        files[name] = glb
        if MODELS[name][2] == "engine":
            glb, report = build_rig(bins, name, glb)
            files[RIG], poses = glb, POSES
        sliced = slice_model(name, glb, poses)
        voxels = sliced[-1]
        build_check_sheet(voxels[0], OUT / "slices" / f"{name}_stack_check.png")
        pose_sheet(voxels, OUT / "slices" / f"{name}_elevations.png", 4 if poses > 1 else 6, 4 if poses > 1 else 1)
        m = measured[name] = measure(name, *sliced, report)
        print(f"{name}: cell {m['cell'][0]}x{m['cell'][1]}, {m['layers']} layers, {m['texels']} texels, "
              f"bounds {m['bounds'][0]} to {m['bounds'][1]}"
              + (f", loop residual {m['loopResidualMetres']:.3g} m, seam {m['seamResidualMetres']:.3g} m, "
                 f"contact {m['contactRangeMillimetres']} mm" if report else ""))
    if args.models:
        return
    print("studio:", render_studio(bins, files))
    record = {
        "version": 1, "units": "m", "forward": "+X", "up": "+Z", "rowZero": "+Y",
        "origin": "midpoint of driving wheel contacts for stock, centre of the footprint at ground level otherwise",
        "rollingStock": {name: measured[name].pop("vehicle") for name in STOCK},
        "models": measured,
        "studio": {"source": "art/golden/studio.jolt", "size": [1280, 720], "strict": "PASS",
                   "imports": ["pavilion", "joinery", RIG, "coach", "millwork"]},
        "sources": {p.name: text_hash(p) for p in sorted(HERE.iterdir()) if p.suffix in (".sculta", ".bd", ".jolt")}
                   | {"wagon.sculta": text_hash(HERE.parent / "wagon.sculta")},
    }
    target = HERE / "metrics.json"
    if args.write:
        target.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
        print("wrote", target.relative_to(ROOT).as_posix())
    elif not target.is_file() or not same(json.loads(target.read_text(encoding="utf-8")), record):
        raise SystemExit("metrics.json does not match this build. Review the change, then rerun with --write.")
    else:
        print("metrics.json matches this build")


if __name__ == "__main__":
    main()
