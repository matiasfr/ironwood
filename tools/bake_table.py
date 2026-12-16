"""Project art bake. GLB -> sampled +Z slices -> corrected, packed pages."""
import argparse
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
import os
import platform
import math

import numpy as np
import PIL
from PIL import Image
from art import ROOT
from planner_assets import build_models, provenance, CACHE, PROTOTYPE, digest
from glb_to_slices import load_glb, voxelize_frame_to_slices, build_check_sheet
from finish import detail
from landscape import landscape


def source_hash(file):
    """Hash checked-in text the same way on LF and CRLF checkouts."""
    return hashlib.sha256(file.read_text(encoding="utf-8").encode("utf-8")).hexdigest()


OUTPUT = ROOT / "assets/baked"
OUTPUT.mkdir(exist_ok=True, parents=True)
SLICER = source_hash(ROOT / "tools/glb_to_slices.py")
STOCK = ROOT / "art/rolling-stock.json"
METADATA = json.loads(STOCK.read_text(encoding="utf-8"))
COORDS = {k: METADATA[k] for k in ("units", "forward", "up", "rowZero", "origin")}
PAGE_CACHE = CACHE / "pages.json"


def _voxelize_task(args):
    return voxelize_frame_to_slices(*args)


def _page_key(parts):
    return hashlib.sha256(json.dumps(parts).encode()).hexdigest()


def _page_hit(cache, name, key, files):
    entry = cache.get(name)
    if not entry or entry.get("key") != key:
        return False
    stored = entry.get("files", {})
    if set(stored) != set(files):
        return False
    return all((OUTPUT / f).is_file() and digest(OUTPUT / f) == stored[f] for f in files)


def _record_page(cache, name, key, files):
    cache[name] = {"key": key, "files": {f: digest(OUTPUT / f) for f in files}}


def bake_model(name, model, resolution, poses=1, force=False):
    inputs = (digest(model), SLICER, source_hash(ROOT / "tools/finish.py"), source_hash(ROOT / "tools/bake_table.py"), source_hash(STOCK),
              platform.python_version(), np.__version__, PIL.__version__, resolution, poses)
    key = hashlib.sha256(json.dumps(inputs).encode()).hexdigest()
    cache = CACHE / f"{name}-{key}.npy"
    if cache.exists() and not force:
        return np.load(cache, allow_pickle=False)
    evaluate, clip = load_glb(model)
    times = [None]
    if poses > 1:
        assert math.isclose(clip["duration"], METADATA[name]["sourceDuration"], abs_tol=1e-5)
        times = [clip["duration"] * (i / poses) for i in range(poses)]
        first, last = evaluate(0), evaluate(clip["duration"])
        assert all(np.allclose(a[0], b[0], atol=0.0001) for a, b in zip(first, last))
        # On the first wheel the rearmost rim point rises during forward travel.
        a = next(v for v, _, m in first if "wheel" in str(m))
        b = next(v for v, _, m in evaluate(0.3) if "wheel" in str(m))
        assert b[np.argmin(a[:, 0]), 2] > 0.43
    frames = [evaluate(t) for t in times]
    # RootCause includes below-ground roots and rock. Set each on its own
    # contact plane and give the pine a narrow silhouette at diorama scale.
    if name in ("pine", "stone"):
        floor = min(v[:, 2].min() for v, _, _ in frames[0])
        for verts, _, material in frames[0]:
            verts[:, 2] -= floor
            if name == "pine":
                verts *= [0.31, 0.31, 0.68]
                # The slicer doesn't sample the leaf cards' texture.
                if material["name"] == "scots_pine_needles":
                    material["srgb"] = np.array([0.18, 0.426, 0.289])
    pts = np.concatenate([v for parts in frames for v, _, _ in parts])
    low, high = pts.min(axis=0), pts.max(axis=0)
    # The polygon wheels fluctuate by less than 5 mm across the reference
    # loop. Check every contact against the common plane before slicing.
    assert all(abs(min(v[:, 2].min() for v, _, _ in frame)) < 0.005 for frame in frames)
    if name in METADATA:
        spec = METADATA[name]
        offset = np.array([spec["sourceOriginX"], 0, 0])
        assert np.allclose([low - offset, high - offset], spec["bounds"], atol=0.001)
        for side in ("rear", "front"):
            assert spec[side][1] == 0 and 0.25 <= spec[side][2] <= 0.29
        for key in ("lamp", "chimney", "rear", "front"):
            if key in spec:
                anchor = np.array(spec[key]) + offset
                assert np.all(low - 0.001 <= anchor) and np.all(anchor <= high + 0.001)
    pitch = 1 / resolution
    w, h = [math.ceil((span + 3 * pitch) / pitch) for span in (high - low)[:2]]
    w += w % 2
    h += h % 2
    count = math.ceil((high[2] - low[2]) / pitch)
    corner = np.array([0.5 * (high[0] + low[0] - w * pitch), 0.5 * (high[1] + low[1] - h * pitch), low[2]])
    print(f"Slice {name}: {w}x{h} x {count} layers x {poses} poses")
    if len(frames) > 1:
        workers = max(1, min(len(frames), os.cpu_count() or 1))
        tasks = [(parts, corner, w, h, count, pitch) for parts in frames]
        with ProcessPoolExecutor(max_workers=workers) as pool:
            voxels = np.stack(list(pool.map(_voxelize_task, tasks)))
    else:
        voxels = np.stack([voxelize_frame_to_slices(parts, corner, w, h, count, pitch) for parts in frames])
    assert np.isin(voxels[..., 3], (0, 255)).all()
    assert voxels[0, 0, ..., 3].any()
    np.save(cache, voxels)
    return voxels


def check_paint(before, after):
    a, b = [detail("open", bake_model("open", path, 26)[0], 26) for path in (before, after)]
    assert np.array_equal(a[..., 3], b[..., 3])
    changed = (a != b).any(axis=-1).sum()
    assert changed > 0
    print(f"Controlled edit: {changed} changed wagon texels, silhouette unchanged")


class Page:
    """Shelf packer with one transparent texel of gutter on each side."""
    def __init__(self, width=1024):
        self.width = width
        self.cells = {}
        self.rows = []
        self.models = {}
        self.x = self.y = self.row_height = 0

    def add(self, name, layers, density, pivot=None):
        _, h, w, _ = layers.shape
        rects = []
        for layer in layers:
            if not layer[..., 3].any():
                rects.append([0, 0, 0, 0])
                continue
            key = (w, h, layer.tobytes())
            if key not in self.cells:
                if self.x + w + 2 > self.width:
                    self.x = 0
                    self.y += self.row_height
                    self.row_height = 0
                rect = [self.x + 1, self.y + 1, w, h]
                self.cells[key] = rect
                self.rows.append((rect, layer))
                self.x += w + 2
                self.row_height = max(self.row_height, h + 2)
            rects.append(self.cells[key])
        self.models[name] = {"width": w, "height": h, "pitch": 1 / density,
                             "pivot": pivot or [w / 2, h / 2, 0], "layers": rects}

    def save(self, name, **metadata):
        height = self.y + self.row_height
        assert max(self.width, height) <= 4096
        pixels = np.zeros((height, self.width, 4), dtype=np.uint8)
        for (x, y, w, h), layer in self.rows:
            pixels[y:y+h, x:x+w] = layer
        Image.fromarray(pixels).save(OUTPUT / (name + ".png"), optimize=True)
        manifest = {"version": 1, "id": name, "size": [self.width, height], **metadata, "models": self.models}
        (OUTPUT / (name + ".json")).write_text(json.dumps(manifest, separators=(",", ":")) + "\n", encoding="utf-8")
        print(f"Pack {name}: {len(self.cells)} distinct cells, {self.width}x{height}, {pixels.nbytes} RGBA8 bytes")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    models = build_models(args.verify, check_paint)
    env = (platform.python_version(), np.__version__, PIL.__version__)
    finish_hash = source_hash(ROOT / "tools/finish.py")
    baker_hash = source_hash(ROOT / "tools/bake_table.py")
    stock_hash = source_hash(STOCK)
    landscape_hash = source_hash(ROOT / "tools/landscape.py")
    props_hash = source_hash(ROOT / "tools/props.py")
    page_cache = {}
    if not args.verify and PAGE_CACHE.is_file():
        try:
            page_cache = json.loads(PAGE_CACHE.read_text(encoding="utf-8"))
        except Exception:
            page_cache = {}

    engine_key = _page_key((digest(models["wheels"]), SLICER, baker_hash, stock_hash, digest(PROTOTYPE / "train_anim_slices.png"), *env))
    engine_files = ("engine.png", "engine.json")
    if not args.verify and _page_hit(page_cache, "engine", engine_key, engine_files):
        print("Pack engine: cached")
    else:
        engine = Page(14 * 66)
        poses = bake_model("chestnut", models["wheels"], 26, 12, args.verify)
        original = np.array(Image.open(PROTOTYPE / "train_anim_slices.png"))
        reconstructed = poses.transpose(0, 2, 1, 3, 4).reshape(original.shape)
        assert np.array_equal(original, reconstructed), "Reference locomotive changed"
        for i, layers in enumerate(poses):
            engine.add(str(i), layers, 26, pivot=[32 - 0.04 * 26, 14, 0])
        assert len(engine.cells) == 172
        engine.save("engine", coordinates=COORDS, vehicle=METADATA["chestnut"], poses=list(range(len(poses))))
        _record_page(page_cache, "engine", engine_key, engine_files)

    railway_key = _page_key((digest(models["station"]), digest(models["open"]), digest(models["van"]), SLICER, finish_hash, baker_hash, stock_hash, *env))
    railway_files = ("railway.png", "railway.json")
    if not args.verify and _page_hit(page_cache, "railway", railway_key, railway_files):
        print("Pack railway: cached")
    else:
        stock = Page()
        for name, scale in (("station", 20), ("open", 26), ("van", 26)):
            layers = detail(name, bake_model(name, models[name], scale, force=args.verify)[0], scale)
            stock.add(name, layers, scale)
            build_check_sheet(layers, CACHE / (name + "-angles.png"))
            if name == "station":
                stock.add("ridge", detail("ridge", bake_model(name, models[name], scale)[0], scale), scale)
        stock.save("railway", coordinates=COORDS, vehicles={k: METADATA[k] for k in ("open", "van")})
        _record_page(page_cache, "railway", railway_key, railway_files)

    freight = {"logs": 26, "lumber": 26, "mill": 20, "market": 20, "camp": 20, "pine": 20, "stone": 20,
               "quay": 20, "folly": 20, "barge": 20}
    freight_key = _page_key(([digest(models[k]) for k in ["saddle", "rebuild", *freight]], freight, SLICER,
                             finish_hash, baker_hash, stock_hash, *env))
    freight_files = ("freight.png", "freight.json")
    if not args.verify and _page_hit(page_cache, "freight", freight_key, freight_files):
        print("Pack freight: cached")
    else:
        works = Page()
        frames = bake_model("kestrel", models["saddle"], 26, 12, args.verify)
        assert all(not np.array_equal(frames[i], frames[i - 1]) for i in range(len(frames)))
        for i, layers in enumerate(frames):
            works.add(str(i), layers, 26)
        build_check_sheet(frames[0], CACHE / "kestrel-angles.png")
        for name, scale in freight.items():
            layers = detail(name, bake_model(name, models[name], scale, force=args.verify)[0], scale)
            works.add(name, layers, scale)
            build_check_sheet(layers, CACHE / (name + "-angles.png"))
        monarch = bake_model("monarch", models["rebuild"], 26, 12, args.verify)
        assert all(not np.array_equal(pose, monarch[i-1]) for i, pose in enumerate(monarch))
        for i, layers in enumerate(monarch):
            works.add("monarch" + str(i), layers, 26)
        build_check_sheet(monarch[0], CACHE / "monarch-angles.png")
        works.save("freight", coordinates=COORDS, vehicle=METADATA["kestrel"], poses=list(range(len(frames))),
                   rebuild=METADATA["monarch"])
        _record_page(page_cache, "freight", freight_key, freight_files)

    golden = {"pavilion": 20, "joinery": 20, "coach": 26, "millwork": 26}
    golden_key = _page_key(([digest(models[k]) for k in ["express", *golden]], golden, SLICER,
                            baker_hash, stock_hash, *env))
    golden_files = ("golden.png", "golden.json")
    if not args.verify and _page_hit(page_cache, "golden", golden_key, golden_files):
        print("Pack golden: cached")
    else:
        express = Page()
        frames = bake_model("sovereign", models["express"], 26, 12, args.verify)
        assert len({pose.tobytes() for pose in frames}) == len(frames)
        for name, scale in golden.items():
            layers = bake_model(name, models[name], scale, force=args.verify)[0]
            express.add(name, layers, scale)
            build_check_sheet(layers, CACHE / (name + "-angles.png"))
        # A 0.15 m longer nose shifts the bounds centre ahead of the driving axles.
        for i, layers in enumerate(frames):
            express.add(str(i), layers, 26, pivot=[30.1, 15, 0])
        build_check_sheet(frames[0], CACHE / "sovereign-angles.png")
        express.save("golden", coordinates=COORDS, vehicle=METADATA["sovereign"], coach=METADATA["coach"],
                     poses=list(range(len(frames))))
        _record_page(page_cache, "golden", golden_key, golden_files)

    landscape_key = _page_key((landscape_hash, props_hash, baker_hash, *env))
    landscape_files = ("terrain.png", "terrain.json", "walnut.png", "decor.png", "decor.json")
    if not args.verify and _page_hit(page_cache, "landscape", landscape_key, landscape_files):
        print("Pack terrain/decor: cached")
    else:
        landscape(Page, OUTPUT)
        _record_page(page_cache, "landscape", landscape_key, landscape_files)

    PAGE_CACHE.write_text(json.dumps(page_cache, indent=2) + "\n", encoding="utf-8")
    record = {**provenance(models), "python": platform.python_version(), "numpy": np.__version__,
              "pillow": PIL.__version__, "slicer": SLICER, "corrections": finish_hash,
              "metadata": stock_hash, "landscape": landscape_hash,
              "props": props_hash, "baker": baker_hash,
              "texelsPerMetre": {"engine": 26, "kestrel": 26, "monarch": 26, "wagons": 26, "station": 20, "meadow": 16,
                                 "sovereign": 26, **freight, **golden},
              "pages": {p.name: digest(p) for p in sorted(OUTPUT.glob("*.png"))}}
    prov_path = OUTPUT / "provenance.json"
    prov_text = json.dumps(record, indent=2) + "\n"
    if not prov_path.is_file() or prov_path.read_text(encoding="utf-8") != prov_text:
        prov_path.write_text(prov_text, encoding="utf-8")


if __name__ == "__main__":
    main()
