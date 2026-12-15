"""Station life bake: Sculta sources -> BoneDry poses -> Z slices -> one packed page.

Run with the art environment's Python from the repository root:

    .local/art-venv/Scripts/python.exe tools/bake_station_life.py

The native tools and the pinned Goal Planner are read from this checkout, or from
the main checkout when this is a linked worktree (override with IRONWOOD_ART_HOME).
Review sheets go to .local/station-life-audit. Only assets/baked/station-life.*
and art/station-life/metrics.json are written inside the tree.
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
from contextlib import closing
import hashlib
import json
import math
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import time

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "art/station-life"
OUTPUT = ROOT / "assets/baked"
AUDIT = ROOT / ".local/station-life-audit"
CACHE = AUDIT / "cache"
RES = 26                      # texels per metre, as the rolling stock
PITCH = 1 / RES
ELEVATION = math.radians(34)  # src/render/camera.ts
HOME_YAW = 0.36
MASTERS = ("master_alder", "master_pine")
POSES = ("idle", "approach", "greet", "depart")
PROPS = ("water_column", "tool_rack", "flower_baskets", "shelter_bench")
KEYS = [f"{m}_{p}" for m in MASTERS for p in POSES] + ["semaphore_stop", "semaphore_clear", *PROPS]
CLIP = 1.0                    # seconds from the rest pose to the held pose
SETTLE = 300                  # solver frames in that second
SIGNAL_DROP = 45              # degrees the blade falls from danger to clear
SLICE_RULES = 2               # bump to discard cached slices after changing refine() or grid()


def tooling():
    """The checkout that holds .local/planner and tools/bin."""
    if os.environ.get("IRONWOOD_ART_HOME"):
        return Path(os.environ["IRONWOOD_ART_HOME"])
    if (ROOT / ".local/planner").is_dir():
        return ROOT
    common = subprocess.check_output(["git", "-C", str(ROOT), "rev-parse", "--path-format=absolute",
                                      "--git-common-dir"], text=True).strip()
    return Path(common).parent


HOME = tooling()
EXT = ".exe" if sys.platform == "win32" else ""
BINARIES = {
    "SCULTA_MCP_BIN": HOME / f"tools/bin/sculta-mcp{EXT}",
    "BONEDRY_MCP_BIN": HOME / f"tools/bin/bonedry{EXT}",
    "JOLTEON_MCP_BIN": HOME / f"tools/bin/jolteon-mcp{EXT}",
}
sys.path.insert(0, str(ROOT / "tools"))
from glb_to_slices import load_glb, voxelize_frame_to_slices  # noqa: E402


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def source(name):
    # Join continuations before Planner's bare-alias lint, as planner_assets does.
    return re.sub(r"\n\s*\|", " |", (ART / name).read_text(encoding="utf-8"))


# ---------------------------------------------------------------- graph

def pose_clip(pose):
    """BoneDry actuation from the rest pose to one row of poses.json."""
    lean = pose["lean"]
    flag, lamp = pose["flag"], pose["lamp"]
    # The shoulder swings out about the body's forward axis. Above the horizontal that
    # same turn would carry the arm inward, so it is reversed to keep "out" outward.
    away = lambda arm: arm["out"] if arm["raise"] <= 90 else -arm["out"]
    angles = {
        "j_lean": lean, "j_twist": pose["twist"], "j_yaw": pose["yaw"], "j_nod": pose["nod"],
        "j_flag_out": -away(flag), "j_flag_raise": -flag["raise"], "j_flag_elbow": -flag["bend"],
        "j_flag_wrist": flag["pole"] - lean + flag["raise"] + flag["bend"],
        "j_flag_swivel": flag["swivel"],
        "j_lamp_out": away(lamp), "j_lamp_raise": -lamp["raise"], "j_lamp_elbow": -lamp["bend"],
        "j_lamp_wrist": lamp["raise"] + lamp["bend"] - lean,
    }
    # BoneDry solves the chain iteratively from the previous frame. A fine time base
    # and an ease that arrives at rest let every joint settle on its target.
    lines = [f'clip = rig | animate(name="pose", duration={CLIP}, fps={SETTLE}, loop=false)']
    lines += [f'  | actuate("{joint}", from=0, to={angle}, ease="cubic")' for joint, angle in angles.items()]
    return " ".join(lines)


def excluded(parts):
    """Toy joints and painted details overlap by design, so no pair is a collision."""
    pairs = [(a, b) for i, a in enumerate(parts) for b in parts[i + 1:]]
    return "rig = frame " + " ".join(f'| contact_exclude("{a}","{b}")' for a, b in pairs)


def part_names(code):
    # Named meshes. Scalars start with a number or a sign, helpers with an underscore.
    return re.findall(r"^(?!_)(\w+) = (?![-\d])", code, flags=re.M)


def products():
    def cad(name):
        return {"engine": "sculta", "kind": "assembly", "code": source(name + ".sculta"),
                "output": {"file": name + ".glb", "preview": name + ".png"}, "png_size": [512, 512]}

    graph = {name: cad(name) for name in (*MASTERS, "semaphore", *PROPS)}
    poses = json.loads((ART / "poses.json").read_text(encoding="utf-8"))["poses"]
    rig = source("master.bd")
    for master in MASTERS:
        base = rig.replace('"master.glb"', '"${%s:file}"' % master) + "\n" + excluded(part_names(graph[master]["code"]))
        for pose in POSES:
            graph[f"{master}_{pose}"] = {
                "engine": "bonedry", "kind": "animation", "requires": {master: "assembly"},
                "code": base + "\n" + pose_clip(poses[pose]),
                "output": {"file": "pose.glb", "preview": "pose.png"}, "png_size": [1280, 480]}
    graph["semaphore_signal"] = {
        "engine": "bonedry", "kind": "animation", "requires": {"semaphore": "assembly"},
        "code": "\n".join([
            source("semaphore.bd").replace('"semaphore.glb"', '"${semaphore:file}"'),
            excluded(part_names(graph["semaphore"]["code"])),
            f'clip = rig | animate(name="pose", duration={CLIP}, fps={SETTLE}, loop=false)'
            f' | actuate("j_arm", from=0, to={SIGNAL_DROP}, ease="cubic")']),
        "output": {"file": "signal.glb", "preview": "signal.png"}, "png_size": [1280, 480]}
    return graph


def achieve(graph, goals, label):
    for key, path in BINARIES.items():
        os.environ[key] = str(path)
    sys.path.insert(0, str(HOME / ".local/planner"))
    from planner import Operations
    store = CACHE / "planner"
    store.mkdir(parents=True, exist_ok=True)
    with closing(Operations(store, max_workers=4)) as gateway:
        start = time.perf_counter()
        result = gateway.execute_request("achieve", {"goals": goals, "products": graph, "refresh": True})
        print(f"{label}: {(time.perf_counter() - start) * 1000:.0f} ms; ran {len(result['ran'])} of {len(goals)}")
        return {key: {slot: Path(p) for slot, p in value["files"].items()}
                for key, value in result["products"].items()}


# ---------------------------------------------------------------- slicing

def held(file):
    """The final pose of a BoneDry clip, once the solver has come to rest."""
    evaluate, clip = load_glb(file)
    assert math.isclose(clip["duration"], CLIP, abs_tol=1e-4)
    rest, pose, before = evaluate(0), evaluate(CLIP), evaluate(CLIP - 3 / SETTLE)
    drift = max(float(np.abs(a[0] - b[0]).max()) for a, b in zip(pose, before))
    assert drift < 0.0015, f"{file} has not settled: {drift * 1000:.2f} mm in the last frames"
    return ordered(rest, pose)


def area(part):
    v, t, _ = part
    tri = v[t]
    return float(np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1).sum())


def ordered(rest, posed):
    # Paint big forms first so that small details win shared texels. Rank on the
    # rest pose: a rigid motion must not reorder the paint.
    order = sorted(range(len(rest)), key=lambda i: -area(rest[i]))
    return [posed[i] for i in order]


def refine(part, limit=0.8 * PITCH):
    """Split triangles until none is longer than a texel.

    The slicer stamps the whole footprint of any sloping face into each layer it
    touches. That suits a faceted roof but turns a tilted staff or sleeve into a
    board, so sloping faces must be small before they reach it.
    """
    v, t, m = part
    for _ in range(6):
        edges = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), axis=1)
        if np.linalg.norm(v[edges[:, 0]] - v[edges[:, 1]], axis=1).max() <= limit:
            break
        unique, inverse = np.unique(edges, axis=0, return_inverse=True)
        mid = len(v) + inverse.reshape(3, -1).T
        v = np.concatenate([v, (v[unique[:, 0]] + v[unique[:, 1]]) / 2])
        a, b, c = t.T
        ab, bc, ca = mid.T
        t = np.concatenate([np.stack(x, axis=1) for x in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))])
    return v, t, m


def grid(frames):
    """A texel grid shared by a group of frames, with the model origin on a texel centre."""
    pts = np.concatenate([v for parts in frames for v, _, _ in parts])
    low, high = pts.min(axis=0), pts.max(axis=0)
    assert -0.004 < low[2] < 0.02, f"Model must rest on z = 0, found {low[2]:.4f}"
    ix0, iy0 = (math.floor(low[i] / PITCH + 0.5) - 1 for i in (0, 1))
    ix1, iy1 = (math.floor(high[i] / PITCH + 0.5) + 1 for i in (0, 1))
    w, h = ix1 - ix0 + 1, iy1 - iy0 + 1
    count = math.ceil(high[2] / PITCH - 0.05)
    corner = np.array([(ix0 - 0.5) * PITCH, (iy0 - 0.5) * PITCH, 0.0])
    return corner, w, h, count, [0.5 - ix0, iy1 + 0.5, 0]


def _voxels(task):
    parts, corner, w, h, count = task
    return voxelize_frame_to_slices(parts, corner, w, h, count, PITCH)


def slice_group(name, frames, pool):
    """Returns colour volumes, material volumes, material names and pivot for a group."""
    corner, w, h, count, pivot = grid(list(frames.values()))
    names = sorted({m["name"] for parts in frames.values() for _, _, m in parts})
    out, pending = {}, {}
    for key, parts in frames.items():
        tag = hashlib.sha256()
        tag.update(json.dumps([digest(ROOT / "tools/glb_to_slices.py"), SLICE_RULES, corner.tolist(), w, h, count]).encode())
        for v, t, m in parts:
            tag.update(np.round(v, 6).tobytes() + t.tobytes())
            tag.update(json.dumps([m["name"], m["srgb"].tolist(), m["emissive"]]).encode())
        file = CACHE / f"{key}-{tag.hexdigest()[:20]}.npz"
        if file.exists():
            data = np.load(file)
            out[key] = (data["rgba"], data["ids"])
            continue
        parts = [refine(part) for part in parts]
        # A second pass with one flat, unshaded colour per material tells the paint
        # which material owns each texel.
        flat = [(v, t, {"srgb": np.full(3, (names.index(m["name"]) + 1) * 4 / 255 / 1.12), "emissive": True})
                for v, t, m in parts]
        pending[key] = (file, pool.submit(_voxels, (parts, corner, w, h, count)),
                        pool.submit(_voxels, (flat, corner, w, h, count)))
    for key, (file, shaded, coded) in pending.items():
        rgba, coded = shaded.result(), coded.result()
        ids = np.where(coded[..., 3] > 0, np.round(coded[..., 0] / 4).astype(int) - 1, -1).astype(np.int16)
        assert np.array_equal(coded[..., 3], rgba[..., 3]) and ids.max() < len(names)
        np.savez_compressed(file, rgba=rgba, ids=ids)
        out[key] = (rgba, ids)
    out = {key: out[key] for key in frames}
    print(f"Slice {name}: {w}x{h} x {count} layers x {len(frames)}")
    return out, names, pivot


# ---------------------------------------------------------------- paint

def tint(rgb, mask, factor):
    rgb[mask] = np.clip(rgb[mask] * factor, 0, 255)


def finish(key, rgba, ids, names):
    """Daylight and hand paint, in the manner of finish.py. The silhouette never changes."""
    out = rgba.copy()
    rgb = out[..., :3].astype(np.float32)
    solid = out[..., 3] > 0
    z, y, x = np.indices(solid.shape)

    def has(*materials):
        wanted = [names.index(m) for m in materials if m in names]
        return np.isin(ids, wanted) & solid

    glow = has(*[n for n in names if any(word in n for word in ("lantern", "lamp", "glow"))])
    pad = np.pad(solid, 1)
    above = pad[2:, 1:-1, 1:-1]
    # A texel on the outline whose open neighbour is roofed one or two steps up sits
    # in the shade of a brim, an eave or a hem.
    roofed = np.zeros(solid.shape, dtype=np.float32)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        open_side = ~pad[1:-1, 1 + dy:pad.shape[1] - 1 + dy, 1 + dx:pad.shape[2] - 1 + dx]
        one = pad[2:, 1 + dy:pad.shape[1] - 1 + dy, 1 + dx:pad.shape[2] - 1 + dx]
        two = np.concatenate([one[1:], np.zeros_like(one[:1])])
        roofed = np.maximum(roofed, np.where(open_side & one, 1.0, np.where(open_side & two, 0.5, 0.0)))
    shade = solid & ~glow
    depth = np.where(has("skin", "nose", "cheek", "whisker"), 0.11, 0.24)
    rgb[shade] *= (1 - depth * roofed)[shade][:, None] * np.array([1, 1, 1.04])
    # Warm top light on everything open to the sky, and feet that meet the ground.
    sky = solid & ~above & ~glow
    rgb[sky] *= [1.07, 1.045, 0.97]
    for layer, value in ((0, 0.74), (1, 0.88)):
        rgb[layer][shade[layer]] *= value

    # Hand paint, keyed on the material that owns each texel.
    tweed = has("tweed")
    tint(rgb, tweed & ((x * 3 + y * 5 + z * 7) % 6 == 0), [0.86, 0.87, 0.88])
    tint(rgb, tweed & ((x * 5 + y * 3 + z * 2) % 9 == 0), [1.10, 1.08, 1.0])
    tint(rgb, has("tweed_cap") & ((x + y * 2 + z) % 3 == 0), [0.90, 0.89, 0.88])
    coat = has("coat", "tweed")
    if key.startswith("master") and coat.any():
        tint(rgb, coat & (z == z[coat].min()), 0.82)             # a darker hem weights the coat
    shingle = has("shingle")
    tint(rgb, shingle & ((x + (z % 2) * 2) % 4 == 0), 0.84)       # staggered courses
    tint(rgb, shingle & (z % 2 == 0), 1.07)
    tint(rgb, has("board") & (x % 4 == 0), 0.84)                  # plank seams
    tint(rgb, has("crate") & (z % 2 == 0), 0.90)
    tint(rgb, has("oak") & ((x + y) % 3 == 0), 0.88)              # staves
    tint(rgb, has("grate") & (x % 2 == 0), 1.9)
    leaf = has("leaf", "leaf_light")
    tint(rgb, leaf & ((x * 7 + y * 13 + z * 5) % 5 == 0), [1.16, 1.12, 0.95])
    tint(rgb, leaf & ((x * 3 + y * 11 + z * 7) % 7 == 0), [0.82, 0.86, 0.90])
    tint(rgb, has("stone", "stone_cap") & ((x * 5 + y * 3 + z * 11) % 7 == 0), 0.92)
    out[..., :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    out[~solid] = 0
    assert np.array_equal(out[..., 3], rgba[..., 3])
    return out


# ---------------------------------------------------------------- packing

class Page:
    """Shelf packer with one transparent texel of gutter, as bake_table.Page."""
    def __init__(self, width):
        self.width = width
        self.cells, self.rows, self.models = {}, [], {}
        self.x = self.y = self.row_height = 0

    def add(self, name, layers, pivot):
        _, h, w, _ = layers.shape
        rects = []
        for layer in layers:
            if not layer[..., 3].any():
                rects.append([0, 0, 0, 0])
                continue
            key = (w, h, layer.tobytes())
            if key not in self.cells:
                if self.x + w + 2 > self.width:
                    self.x, self.y, self.row_height = 0, self.y + self.row_height, 0
                self.cells[key] = [self.x + 1, self.y + 1, w, h]
                self.rows.append((self.cells[key], layer))
                self.x += w + 2
                self.row_height = max(self.row_height, h + 2)
            rects.append(self.cells[key])
        self.models[name] = {"width": w, "height": h, "pitch": PITCH, "pivot": pivot, "layers": rects}

    @property
    def height(self):
        return self.y + self.row_height

    def pixels(self):
        pixels = np.zeros((self.height, self.width, 4), dtype=np.uint8)
        for (x, y, w, h), layer in self.rows:
            pixels[y:y + h, x:x + w] = layer
        return pixels


def pack(stacks):
    best = None
    # Tall cells first keeps the shelves tight. Take the smallest page that fits.
    order = sorted(stacks, key=lambda k: (-stacks[k][0].shape[1], k))
    for width in range(384, 1025, 32):
        page = Page(width)
        for key in order:
            page.add(key, *stacks[key])
        if page.height <= 1024 and (best is None or page.width * page.height < best.width * best.height):
            best = page
    assert best, "Station life no longer fits one 1024 page"
    best.models = {key: best.models[key] for key in KEYS}
    return best


def check_stack(data, size):
    """Mirror of readStack in src/render/stack.ts."""
    whole = lambda n: isinstance(n, int) and not isinstance(n, bool)
    assert len(size) == 2 and all(whole(n) and 0 < n <= 4096 for n in size)
    assert math.isfinite(data["pitch"]) and data["pitch"] > 0 and data["width"] > 0 and data["height"] > 0
    assert len(data["pivot"]) == 3 and all(math.isfinite(n) for n in data["pivot"])
    assert data["layers"]
    for c in data["layers"]:
        assert len(c) == 4 and all(whole(i) and i >= 0 for i in c)
        if any(c):
            assert c[2] == data["width"] and c[3] == data["height"]
            assert c[0] + data["width"] <= size[0] and c[1] + data["height"] <= size[1]


# ---------------------------------------------------------------- review sheets

def draw_stack(canvas, depth, layers, pivot, at=(0, 0, 0), yaw=0.0, view=HOME_YAW, scale=RES, origin=(0, 0)):
    """The game's stack shader on the CPU: two planes per layer, nearest texels, depth tested."""
    S, C = math.sin(ELEVATION), math.cos(ELEVATION)
    n, h, w, _ = layers.shape
    H, W = depth.shape
    cv, sv, cm, sm = math.cos(view), math.sin(view), math.cos(yaw), math.sin(yaw)
    radius = math.hypot(w, h) * PITCH
    centre_u = at[0] * cv + at[1] * sv
    centre_g = -at[0] * sv + at[1] * cv
    x0 = max(0, int(origin[0] + (centre_u - radius) * scale) - 1)
    x1 = min(W, int(origin[0] + (centre_u + radius) * scale) + 2)
    if x1 <= x0:
        return
    for i in range(n):
        layer = layers[i]
        if not layer[..., 3].any():
            continue
        for lower in (-0.5, 0.0):
            zed = at[2] + (i + 0.75 + lower - pivot[2]) * PITCH
            mid = origin[1] - (centre_g * S + zed * C) * scale
            y0 = max(0, int(mid - radius * S * scale) - 1)
            y1 = min(H, int(mid + radius * S * scale) + 2)
            if y1 <= y0:
                continue
            py, px = np.mgrid[y0:y1, x0:x1]
            u = (px + 0.5 - origin[0]) / scale
            g = ((origin[1] - py - 0.5) / scale - zed * C) / S
            X, Y = u * cv - g * sv - at[0], u * sv + g * cv - at[1]
            col = np.floor((X * cm + Y * sm) / PITCH + pivot[0]).astype(int)
            row = np.floor(pivot[1] - (-X * sm + Y * cm) / PITCH).astype(int)
            inside = (col >= 0) & (col < w) & (row >= 0) & (row < h)
            texel = layer[np.clip(row, 0, h - 1), np.clip(col, 0, w - 1)]
            d = g * C - zed * S
            hit = inside & (texel[..., 3] > 0) & (d < depth[y0:y1, x0:x1])
            canvas[y0:y1, x0:x1][hit] = texel[hit]
            depth[y0:y1, x0:x1][hit] = d[hit]


def platform(width, length):
    """A swatch of the station's plank deck (src/render/landmarks.ts), top at z = 0."""
    w, h = round(width * RES), round(length * RES)
    planks = [(0xc9, 0x95, 0x5d), (0xba, 0x83, 0x52), (0xcf, 0x9d, 0x65), (0xbc, 0x8e, 0x59)]
    top = np.zeros((h, w, 4), dtype=np.uint8)
    for x in range(w):
        board = int(x / RES / 0.167)
        top[:, x] = (*planks[board % 4], 255)
        if int((x + 1) / RES / 0.167) != board:
            top[:, x, :3] = (0x8e, 0x62, 0x3c)
    top[-3:, :, :3] = (0xf2, 0xd0, 0x90)
    side = np.zeros_like(top)
    side[..., :] = (0x6e, 0x49, 0x30, 255)
    layers = np.stack([side, side, side, top])
    return layers, [w / 2, h / 2, 3.75]


def scene(items, size, scale, origin, view=HOME_YAW, ground=(124, 158, 84)):
    canvas = np.zeros((size[1], size[0], 4), dtype=np.uint8)
    canvas[..., :] = (*ground, 255)
    depth = np.full((size[1], size[0]), np.inf)
    for layers, pivot, at, yaw in items:
        draw_stack(canvas, depth, layers, pivot, at, yaw, view, scale, origin)
    return Image.fromarray(canvas)


def label(image, text, at, fill=(255, 244, 214)):
    ImageDraw.Draw(image).text(at, text, fill=fill)


CHIPS = [("walls", (240, 189, 115)), ("brick", (173, 79, 48)), ("tiles", (189, 62, 33)), ("teal", (38, 74, 74)),
         ("beam", (117, 59, 41)), ("deck", (201, 149, 93)), ("cream", (242, 208, 144)), ("brass", (252, 179, 59)),
         ("grass", (124, 158, 84))]


def chips(image, at):
    draw = ImageDraw.Draw(image)
    for i, (name, colour) in enumerate(CHIPS):
        x = at[0] + i * 58
        draw.rectangle([x, at[1], x + 50, at[1] + 22], fill=colour, outline=(40, 30, 24))
        draw.text((x + 2, at[1] + 26), name, fill=(255, 244, 214))


def turntable(stacks, keys, file, zoom, cell, deck=1.5):
    """Each row is one model turned through eight headings at the game's camera."""
    yaws = [i * math.pi / 4 for i in range(8)]
    sheet = Image.new("RGB", (cell[0] * 8 + 150, cell[1] * len(keys) + 70), (46, 36, 30))
    floor = platform(deck, deck)
    for r, key in enumerate(keys):
        layers, pivot = stacks[key]
        label(sheet, key, (8, r * cell[1] + cell[1] // 2))
        for c, yaw in enumerate(yaws):
            view = scene([(floor[0], floor[1], (0, 0, 0), 0), (layers, pivot, (0, 0, 0), yaw)],
                         cell, RES * zoom, (cell[0] / 2, cell[1] - deck * RES * zoom * 0.42))
            sheet.paste(view, (150 + c * cell[0], r * cell[1]))
            if r == 0:
                label(sheet, f"{round(math.degrees(yaw))} deg", (154 + c * cell[0], 4))
    chips(sheet, (150, cell[1] * len(keys) + 12))
    sheet.save(file)
    return file


def closeups(stacks, keys, file, zoom=11):
    """Three-quarter front views, large enough to judge single texels."""
    cell = (330, 520)
    sheet = Image.new("RGB", (cell[0] * 4, cell[1] * (len(keys) // 4)), (46, 36, 30))
    floor = platform(1.1, 1.1)
    for i, key in enumerate(keys):
        view = scene([(floor[0], floor[1], (0, 0, 0), 0), (*stacks[key], (0, 0, 0), -math.pi / 2 - 0.25)],
                     cell, RES * zoom, (cell[0] / 2, cell[1] - 120))
        sheet.paste(view, (i % 4 * cell[0], i // 4 * cell[1]))
        label(sheet, key, (i % 4 * cell[0] + 6, i // 4 * cell[1] + 4))
    sheet.save(file)
    return file


def tableau(stacks, file):
    """Both platforms dressed, at the table's home zoom and at a close follow zoom."""
    floor = platform(7.4, 3.8)
    items = [(floor[0], floor[1], (0, 0, 0), 0)]
    turned = -math.pi / 2 + 0.2
    place = [(f"master_alder_{pose}", -2.7 + 0.82 * i, -1.15, turned) for i, pose in enumerate(POSES)]
    place += [(f"master_pine_{pose}", -2.7 + 0.82 * i, 0.0, turned) for i, pose in enumerate(POSES)]
    place += [("semaphore_stop", 1.0, -1.3, 0), ("semaphore_clear", 2.5, -1.3, 0), ("water_column", 3.0, 0.1, 0),
              ("tool_rack", 2.3, 1.3, 0), ("flower_baskets", 0.5, 1.3, 0), ("shelter_bench", -1.8, 1.2, 0)]
    for key, x, y, yaw in place:
        if key in stacks:
            items.append((*stacks[key], (x, y, 0), yaw))
    views = []
    for px_per_m, enlarge in ((32, 3), (108, 1)):
        size = (round(9.4 * px_per_m), round(6.8 * px_per_m))
        view = scene(items, size, px_per_m, (size[0] / 2, size[1] * 0.62))
        views.append(view.resize((size[0] * enlarge, size[1] * enlarge), Image.NEAREST))
    sheet = Image.new("RGB", (max(v.width for v in views), sum(v.height for v in views) + 60), (46, 36, 30))
    sheet.paste(views[0], (0, 20))
    label(sheet, "Table zoom: 32 px/m on a 1280x720 window, enlarged x3", (6, 4))
    sheet.paste(views[1], (0, views[0].height + 40))
    label(sheet, "Follow zoom: 108 px/m, actual pixels", (6, views[0].height + 24))
    chips(sheet, (sheet.width - 540, 2))
    sheet.save(file)
    return file


# ---------------------------------------------------------------- studio

def write_glb(parts, file):
    """A posed, static, Y-up copy for the Jolteon studio."""
    to_linear = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    blob, views, accessors, meshes, nodes, materials, seen = bytearray(), [], [], [], [], [], {}
    for v, t, m in parts:
        if m["name"] not in seen:
            seen[m["name"]] = len(materials)
            linear = [float(c) for c in to_linear(np.asarray(m["srgb"], dtype=np.float64))]
            entry = {"name": m["name"], "pbrMetallicRoughness": {
                "baseColorFactor": [*linear, 1.0], "metallicFactor": m["metallic"], "roughnessFactor": m["roughness"]}}
            if m["emissive"]:
                entry["emissiveFactor"] = linear
            materials.append(entry)
        # Unshared vertices give Jolteon crisp, faceted toy normals.
        tri = np.stack([v[:, 0], v[:, 2], -v[:, 1]], axis=1)[t].reshape(-1, 3).astype("<f4")
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": tri.nbytes, "target": 34962})
        blob += tri.tobytes()
        accessors.append({"bufferView": len(views) - 1, "componentType": 5126, "count": len(tri), "type": "VEC3",
                          "min": tri.min(axis=0).tolist(), "max": tri.max(axis=0).tolist()})
        meshes.append({"primitives": [{"attributes": {"POSITION": len(accessors) - 1}, "material": seen[m["name"]]}]})
        nodes.append({"mesh": len(meshes) - 1, "name": f"{m['name']}_{len(nodes)}"})
    gltf = {"asset": {"version": "2.0", "generator": "ironwood station life"}, "scene": 0,
            "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes,
            "materials": materials, "accessors": accessors, "bufferViews": views,
            "buffers": [{"byteLength": len(blob)}]}
    text = json.dumps(gltf, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    blob += b"\0" * (-len(blob) % 4)
    file.write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(blob)) +
                     struct.pack("<II", len(text), 0x4E4F534A) + text +
                     struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))


def studio(frames):
    """Jolteon lookdev sheets of the posed models, through the planner."""
    posed = AUDIT / "posed"
    posed.mkdir(parents=True, exist_ok=True)
    for key, parts in frames.items():
        write_glb(parts, posed / f"{key}.glb")
    template = (ART / "studio.jolt").read_text(encoding="utf-8")
    rows = {"studio_alder": [f"master_alder_{p}" for p in POSES], "studio_pine": [f"master_pine_{p}" for p in POSES],
            "studio_props": ["semaphore_stop", "semaphore_clear", *PROPS]}
    graph = {}
    for name, keys in rows.items():
        side = 1 if name != "studio_props" else 0   # the masters turn to face the camera
        widths = [np.ptp(np.concatenate([v[:, side] for v, _, _ in frames[k]])) + 0.3 for k in keys]
        at, cursor = [], -sum(widths) / 2
        for width in widths:
            at.append(cursor + width / 2)
            cursor += width
        models = "\n".join(
            f'm{i} = import("{(posed / (k + ".glb")).as_posix()}", as="m{i}")'
            f' | rot(0, 0, {-90 if k.startswith("master") else 0}) | move({x:.3f}, 0, 0)'
            for i, (k, x) in enumerate(zip(keys, at)))
        fov = 8 if name != "studio_props" else 15
        graph[name] = {"engine": "jolteon", "code": template.replace("#MODELS", models).replace("#FOV", str(fov)),
                       "output": name + ".png", "png_size": [1600, 900]}
    files = achieve(graph, list(graph), "Studio")
    out = []
    for name, slots in files.items():
        target = AUDIT / f"{name}.png"
        target.write_bytes(next(iter(slots.values())).read_bytes())
        out.append(target)
    return out


# ---------------------------------------------------------------- main

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-studio", action="store_true", help="skip the Jolteon lookdev renders")
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    graph = products()
    files = achieve(graph, list(graph), "Models")

    # Hold every model in its final pose.
    frames, groups = {}, {}
    for master in MASTERS:
        groups[master] = [f"{master}_{pose}" for pose in POSES]
        for key in groups[master]:
            frames[key] = held(files[key]["file"])
    rest = load_glb(files["semaphore_signal"]["file"])[0](0)
    frames["semaphore_stop"] = ordered(rest, rest)
    frames["semaphore_clear"] = held(files["semaphore_signal"]["file"])
    groups["semaphore"] = ["semaphore_stop", "semaphore_clear"]
    for prop in PROPS:
        parts = load_glb(files[prop]["file"])[0](None)
        frames[prop] = ordered(parts, parts)
        groups[prop] = [prop]

    stacks, metrics = {}, {}
    with ProcessPoolExecutor(max_workers=min(12, os.cpu_count() or 1)) as pool:
        sliced = {name: slice_group(name, {k: frames[k] for k in keys}, pool) for name, keys in groups.items()}
    for name, keys in groups.items():
        volumes, names, pivot = sliced[name]
        if name == "semaphore":
            volumes = signal_lenses(volumes, names)
        painted = {k: finish(k, rgba, ids, names) for k, (rgba, ids) in volumes.items()}
        # Crop the shared margin. One pivot serves every pose, so a swap never jumps.
        alpha = np.any([p[..., 3].any(axis=0) for p in painted.values()], axis=0)
        ys, xs = np.where(alpha)
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        for key, layers in painted.items():
            used = np.where(layers[..., 3].any(axis=(1, 2)))[0]
            layers = layers[:used.max() + 1, y0:y1, x0:x1]
            stacks[key] = (layers, [pivot[0] - int(x0), pivot[1] - int(y0), 0])
            zs, rows, cols = np.where(layers[..., 3] > 0)
            pts = np.concatenate([v for v, _, _ in frames[key]])
            metrics[key] = {
                "cell": [int(x1 - x0), int(y1 - y0)], "layers": int(len(layers)),
                "pivot": stacks[key][1],
                "footprintTexels": [int(np.ptp(cols)) + 1, int(np.ptp(rows)) + 1],
                "footprintMetres": [round(float(np.ptp(pts[:, 0])), 3), round(float(np.ptp(pts[:, 1])), 3)],
                "heightMetres": round(float(pts[:, 2].max()), 3),
                "texels": int(len(zs)),
            }

    figures = [k for k in KEYS if k.startswith("master")]
    fittings = [k for k in KEYS if not k.startswith("master")]
    sheets = [turntable(stacks, figures, AUDIT / "masters-turntable.png", 6, (236, 330)),
              closeups(stacks, figures, AUDIT / "masters-closeup.png"),
              turntable(stacks, fittings, AUDIT / "props-turntable.png", 4, (210, 330), deck=1.9),
              tableau(stacks, AUDIT / "platform-tableau.png")]
    if not args.no_studio:
        sheets += studio(frames)

    page = pack(stacks)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(page.pixels()).save(OUTPUT / "station-life.png", optimize=True)
    manifest = {"version": 1, "id": "station-life", "size": [page.width, page.height], "models": page.models}
    (OUTPUT / "station-life.json").write_text(json.dumps(manifest, separators=(",", ":")) + "\n", encoding="utf-8")
    for key in KEYS:
        check_stack(page.models[key], manifest["size"])
    size = (OUTPUT / "station-life.png").stat().st_size
    assert size < 150_000, f"station-life.png is {size} bytes"
    record = {"texelsPerMetre": RES, "page": [page.width, page.height], "pngBytes": size,
              "cells": len(page.cells), "models": {k: metrics[k] for k in KEYS},
              "sources": {p.name: hashlib.sha256(p.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
                          for p in sorted(ART.glob("*.*")) if p.suffix in (".sculta", ".bd", ".jolt") or p.name == "poses.json"},
              "tools": {k: digest(v) for k, v in BINARIES.items()}}
    (ART / "metrics.json").write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    print(f"Pack station-life: {len(page.cells)} cells, {page.width}x{page.height}, {size} PNG bytes")
    for sheet in sheets:
        print("Sheet", sheet)


def signal_lenses(volumes, names):
    """Light the spectacle glass that stands before the lamp and dim the other one."""
    lit = {"semaphore_stop": "lens_red", "semaphore_clear": "lens_green"}
    dim = {"lens_red": (92, 26, 24), "lens_green": (18, 70, 52)}
    out = {}
    for key, (rgba, ids) in volumes.items():
        rgba = rgba.copy()
        for name, colour in dim.items():
            if name in names and name != lit[key]:
                rgba[ids == names.index(name), :3] = colour
        out[key] = (rgba, ids)
    return out


if __name__ == "__main__":
    main()
