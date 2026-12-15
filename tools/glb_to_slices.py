#!/usr/bin/env python3
"""
glb_to_slices.py — Stage 4 Z-Slice Sprite-Stacker for Sculta & BoneDry .glb assets.

Converts a static Sculta .glb or an animated BoneDry .glb into:
  1. Classic horizontal Z-slice strip PNG (ground slice left -> roof slice right)
  2. Multi-frame animated slice atlas PNG + JSON manifest (when animations are present)
  3. 8-angle 360-deg visual QA check sheet PNG (with 1px silhouette outline & contact shadow)
  4. Self-contained interactive HTML5 Canvas turntable & animation viewer

Zero external dependencies beyond Python stdlib + NumPy + Pillow.
Follows the wrong-nebula sprite-stacking-stack coordinate contract:
  glTF +Y-up -> canonical +Z-up via pos(x, -z, y) and quat(qx, -qz, qy, qw).
"""

import argparse
import base64
import io
import json
import math
import os
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw


COMP_DTYPE = {
    5120: np.int8,
    5121: np.uint8,
    5122: np.int16,
    5123: np.uint16,
    5125: np.uint32,
    5126: np.float32,
}
TYPE_COUNTS = {
    "SCALAR": 1,
    "VEC2": 2,
    "VEC3": 3,
    "VEC4": 4,
    "MAT4": 16,
}


def linear_to_srgb(c: np.ndarray) -> np.ndarray:
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.0031308, 12.92 * c, 1.055 * np.power(c, 1.0 / 2.4) - 0.055)


def gltf_pos_to_zup(v: np.ndarray) -> np.ndarray:
    """Convert (..., 3) glTF +Y-up coordinates to canonical +Z-up: (x, -z, y)."""
    out = np.empty_like(v)
    out[..., 0] = v[..., 0]
    out[..., 1] = -v[..., 2]
    out[..., 2] = v[..., 1]
    return out


def gltf_quat_to_zup(q: np.ndarray) -> np.ndarray:
    """Convert glTF +Y-up quaternion [qx, qy, qz, qw] to canonical +Z-up: [qx, -qz, qy, qw]."""
    out = np.array([q[0], -q[2], q[1], q[3]], dtype=np.float64)
    n = np.linalg.norm(out)
    return out / n if n > 1e-12 else np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)


def quat_to_mat3(q: np.ndarray) -> np.ndarray:
    x, y, z, w = q
    return np.array(
        [
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
        ],
        dtype=np.float64,
    )


def slerp(q0: np.ndarray, q1: np.ndarray, t: float) -> np.ndarray:
    dot = float(np.dot(q0, q1))
    if dot < 0.0:
        q1 = -q1
        dot = -dot
    if dot > 0.9995:
        out = q0 + t * (q1 - q0)
        return out / np.linalg.norm(out)
    theta = math.acos(max(-1.0, min(1.0, dot)))
    s0 = math.sin((1.0 - t) * theta) / math.sin(theta)
    s1 = math.sin(t * theta) / math.sin(theta)
    out = s0 * q0 + s1 * q1
    return out / np.linalg.norm(out)


def load_glb(path: Path):
    with open(path, "rb") as f:
        magic, version, total_len = struct.unpack("<III", f.read(12))
        if magic != 0x46546C67:
            raise ValueError(f"Not a valid GLB file: {path}")
        json_len, json_type = struct.unpack("<II", f.read(8))
        gltf = json.loads(f.read(json_len).decode("utf-8"))
        bin_chunk = b""
        if f.tell() < total_len:
            bin_len, bin_type = struct.unpack("<II", f.read(8))
            bin_chunk = f.read(bin_len)

    def read_accessor(acc_idx: int) -> np.ndarray:
        acc = gltf["accessors"][acc_idx]
        bv = gltf["bufferViews"][acc["bufferView"]]
        dtype = COMP_DTYPE[acc["componentType"]]
        ncomp = TYPE_COUNTS[acc["type"]]
        count = acc["count"]
        offset = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        stride = bv.get("byteStride", 0)
        item_bytes = np.dtype(dtype).itemsize * ncomp
        if stride and stride != item_bytes:
            raw = np.frombuffer(bin_chunk, dtype=np.uint8, count=stride * count, offset=offset)
            raw = raw.reshape(count, stride)[:, :item_bytes].copy()
            arr = raw.view(dtype).reshape(count, ncomp)
        else:
            arr = np.frombuffer(bin_chunk, dtype=dtype, count=count * ncomp, offset=offset)
            arr = arr.reshape(count, ncomp) if ncomp > 1 else arr.reshape(count)
        return arr.astype(np.float64 if dtype == np.float32 else np.int64, copy=True)

    # Extract materials (convert glTF linear RGB -> sRGB)
    materials = []
    for m in gltf.get("materials", []):
        pbr = m.get("pbrMetallicRoughness", {})
        base_lin = np.array(pbr.get("baseColorFactor", [0.7, 0.7, 0.7, 1.0])[:3], dtype=np.float64)
        base_srgb = linear_to_srgb(base_lin)
        emissive = np.array(m.get("emissiveFactor", [0.0, 0.0, 0.0])[:3], dtype=np.float64)
        is_emissive = float(np.max(emissive)) > 0.05 or "lamp" in m.get("name", "").lower() or "lantern" in m.get("name", "").lower() or "glow" in m.get("name", "").lower()
        materials.append(
            {
                "name": m.get("name", "mat"),
                "srgb": base_srgb,
                "metallic": float(pbr.get("metallicFactor", 0.0)),
                "roughness": float(pbr.get("roughnessFactor", 0.5)),
                "emissive": is_emissive,
            }
        )
    if not materials:
        materials.append({"name": "default", "srgb": np.array([0.75, 0.75, 0.75]), "metallic": 0.0, "roughness": 0.5, "emissive": False})

    # Extract meshes
    meshes = []
    for mesh in gltf.get("meshes", []):
        prims = []
        for prim in mesh.get("primitives", []):
            pos_yup = read_accessor(prim["attributes"]["POSITION"])
            pos_zup = gltf_pos_to_zup(pos_yup)
            if "indices" in prim:
                idx = read_accessor(prim["indices"]).astype(np.int64).reshape(-1, 3)
            else:
                idx = np.arange(len(pos_zup), dtype=np.int64).reshape(-1, 3)
            mat_idx = prim.get("material", 0)
            prims.append({"verts": pos_zup, "tris": idx, "mat": materials[mat_idx]})
        meshes.append(prims)

    # Node hierarchy & static transforms (converted to +Z-up)
    nodes = gltf.get("nodes", [])
    parent_map = {}
    for i, node in enumerate(nodes):
        for ch in node.get("children", []):
            parent_map[ch] = i

    base_trs = []
    for node in nodes:
        t = gltf_pos_to_zup(np.array(node.get("translation", [0.0, 0.0, 0.0]), dtype=np.float64))
        r = gltf_quat_to_zup(np.array(node.get("rotation", [0.0, 0.0, 0.0, 1.0]), dtype=np.float64))
        s_raw = node.get("scale", [1.0, 1.0, 1.0])
        s = np.array([s_raw[0], s_raw[2], s_raw[1]], dtype=np.float64)
        base_trs.append((t, r, s))

    # Extract first animation (if present)
    animations = gltf.get("animations", [])
    anim_info = None
    if animations:
        anim = animations[0]
        channels = {}
        max_time = 0.0
        for ch in anim.get("channels", []):
            tgt = ch["target"]
            if "node" not in tgt:
                continue
            n_idx = tgt["node"]
            path_name = tgt["path"]
            samp = anim["samplers"][ch["sampler"]]
            times = read_accessor(samp["input"]).reshape(-1)
            vals = read_accessor(samp["output"])
            if len(times) > 0:
                max_time = max(max_time, float(times[-1]))
            channels.setdefault(n_idx, {})[path_name] = (times, vals)
        anim_info = {
            "name": anim.get("name", "clip"),
            "duration": max_time,
            "channels": channels,
        }

    def sample_track(times, vals, t, is_quat=False):
        if t <= times[0]:
            v = vals[0]
        elif t >= times[-1]:
            v = vals[-1]
        else:
            hi = int(np.searchsorted(times, t, side="right"))
            lo = max(0, hi - 1)
            dt = times[hi] - times[lo]
            u = float((t - times[lo]) / dt) if dt > 1e-9 else 0.0
            if is_quat:
                q0 = gltf_quat_to_zup(vals[lo])
                q1 = gltf_quat_to_zup(vals[hi])
                return slerp(q0, q1, u)
            v = vals[lo] * (1.0 - u) + vals[hi] * u
        return gltf_quat_to_zup(v) if is_quat else gltf_pos_to_zup(v)

    def world_matrix(n_idx: int, t_sec):
        t, r, s = base_trs[n_idx]
        if anim_info is not None and t_sec is not None and n_idx in anim_info["channels"]:
            ch_map = anim_info["channels"][n_idx]
            if "translation" in ch_map:
                t = sample_track(*ch_map["translation"], t_sec, is_quat=False)
            if "rotation" in ch_map:
                r = sample_track(*ch_map["rotation"], t_sec, is_quat=True)
        R = quat_to_mat3(r) * s[None, :]
        M = np.eye(4, dtype=np.float64)
        M[:3, :3] = R
        M[:3, 3] = t
        if n_idx in parent_map:
            return world_matrix(parent_map[n_idx], t_sec) @ M
        return M

    def evaluate_frame(t_sec):
        """Return list of (world_verts, tris, mat) for all mesh-bearing nodes at time t_sec."""
        out = []
        for i, node in enumerate(nodes):
            if "mesh" not in node:
                continue
            M = world_matrix(i, t_sec)
            R = M[:3, :3]
            T = M[:3, 3]
            for prim in meshes[node["mesh"]]:
                v_world = (prim["verts"] @ R.T) + T[None, :]
                out.append((v_world, prim["tris"], prim["mat"]))
        return out

    return evaluate_frame, anim_info


def shade_toon_4band(srgb: np.ndarray, normal: np.ndarray, z_frac: float, is_emissive: bool) -> np.ndarray:
    """4-band studio toon shading with subtle hue-shifted shadows and height AO."""
    if is_emissive:
        return np.clip(srgb * 1.12, 0.0, 1.0)
    # Key light from front-top-right, soft cool bounce
    light_dir = np.array([0.48, -0.38, 0.79], dtype=np.float64)
    light_dir /= np.linalg.norm(light_dir)
    ndotl = float(np.dot(normal, light_dir))
    # 4 crisp tonal bands
    if ndotl > 0.62:
        mul = np.array([1.14, 1.12, 1.05])   # warm highlight
    elif ndotl > 0.22:
        mul = np.array([1.00, 1.00, 1.00])   # crisp midtone
    elif ndotl > -0.18:
        mul = np.array([0.80, 0.82, 0.88])   # cool shaded mid
    else:
        mul = np.array([0.60, 0.63, 0.72])   # deep cool shadow
    # Gentle bottom-to-top grounding AO (keeps tracks grounded, roofs bright)
    ao = 0.86 + 0.16 * z_frac
    return np.clip(srgb * mul * ao, 0.0, 1.0)


def voxelize_frame_to_slices(parts, bounds_min, grid_w, grid_h, grid_z, dz):
    """
    Watertight per-part Z-slice voxelizer:
    - Slices each watertight mesh part at each plane z_k = z_min + (k + 0.5) * dz via exact
      triangle-plane segment intersection + 2D scanline even-odd fill.
    - Also captures near-horizontal triangle faces overlapping [z_k - 0.5*dz, z_k + 0.5*dz]
      so flat roofs/decks carry true upward normals and crisp top highlights.
    - Returns RGBA array of shape (grid_z, grid_h, grid_w, 4) uint8.
    """
    occ = np.zeros((grid_z, grid_h, grid_w), dtype=bool)
    albedo = np.zeros((grid_z, grid_h, grid_w, 3), dtype=np.float32)
    normal_acc = np.zeros((grid_z, grid_h, grid_w, 3), dtype=np.float32)
    normal_cnt = np.zeros((grid_z, grid_h, grid_w), dtype=np.float32)
    emissive = np.zeros((grid_z, grid_h, grid_w), dtype=bool)

    x0, y0, z0 = bounds_min
    inv_dz = 1.0 / dz

    # Precompute pixel center coords in world XY
    xs_world = x0 + (np.arange(grid_w) + 0.5) * dz
    ys_world = y0 + (np.arange(grid_h) + 0.5) * dz

    for verts, tris, mat in parts:
        tri_v = verts[tris]  # (T, 3, 3)
        e1 = tri_v[:, 1] - tri_v[:, 0]
        e2 = tri_v[:, 2] - tri_v[:, 0]
        fn = np.cross(e1, e2)
        fn_len = np.linalg.norm(fn, axis=1, keepdims=True)
        fn = np.where(fn_len > 1e-12, fn / np.maximum(fn_len, 1e-12), np.array([0.0, 0.0, 1.0]))

        tz_min = tri_v[:, :, 2].min(axis=1)
        tz_max = tri_v[:, :, 2].max(axis=1)

        p_zmin = max(0, int(math.floor((verts[:, 2].min() - z0) * inv_dz)))
        p_zmax = min(grid_z - 1, int(math.ceil((verts[:, 2].max() - z0) * inv_dz)))
        col = mat["srgb"].astype(np.float32)
        is_em = mat["emissive"]

        for k in range(p_zmin, p_zmax + 1):
            zk = z0 + (k + 0.5) * dz

            # 1) Exact watertight cross-section via triangle-plane intersection segments
            # Strict straddle test (v < zk <= v) avoids double-counting shared vertices
            active = np.where((tz_min <= zk) & (tz_max >= zk))[0]
            if len(active) == 0:
                continue

            segs = []  # (x1, y1, x2, y2, nx, ny, nz)
            for ti in active:
                v = tri_v[ti]
                d = v[:, 2] - zk
                pts = []
                for a, b in ((0, 1), (1, 2), (2, 0)):
                    da, db = d[a], d[b]
                    if (da < 0.0 and db >= 0.0) or (db < 0.0 and da >= 0.0):
                        u = da / (da - db)
                        p = v[a] + u * (v[b] - v[a])
                        pts.append((p[0], p[1]))
                if len(pts) == 2:
                    segs.append((pts[0][0], pts[0][1], pts[1][0], pts[1][1], fn[ti, 0], fn[ti, 1], fn[ti, 2]))

            if segs:
                # Scanline fill along Y pixel centers
                seg_arr = np.array(segs, dtype=np.float64)
                sy1, sy2 = seg_arr[:, 1], seg_arr[:, 3]
                y_lo = max(0, int(math.floor((min(sy1.min(), sy2.min()) - y0) * inv_dz)))
                y_hi = min(grid_h - 1, int(math.ceil((max(sy1.max(), sy2.max()) - y0) * inv_dz)))

                for iy in range(y_lo, y_hi + 1):
                    yk = ys_world[iy]
                    mask = ((sy1 <= yk) & (sy2 > yk)) | ((sy2 <= yk) & (sy1 > yk))
                    if not np.any(mask):
                        continue
                    s_hit = seg_arr[mask]
                    u = (yk - s_hit[:, 1]) / (s_hit[:, 3] - s_hit[:, 1])
                    x_hits = s_hit[:, 0] + u * (s_hit[:, 2] - s_hit[:, 0])
                    order = np.argsort(x_hits)
                    x_hits = x_hits[order]
                    s_hit = s_hit[order]

                    # Fill pairs [2j, 2j+1]
                    for j in range(0, len(x_hits) - 1, 2):
                        xa, xb = x_hits[j], x_hits[j + 1]
                        ix0 = max(0, int(math.ceil((xa - x0) * inv_dz - 0.5)))
                        ix1 = min(grid_w - 1, int(math.floor((xb - x0) * inv_dz - 0.5)))
                        if ix1 >= ix0:
                            occ[k, iy, ix0 : ix1 + 1] = True
                            albedo[k, iy, ix0 : ix1 + 1] = col
                            emissive[k, iy, ix0 : ix1 + 1] = is_em
                            # Record boundary normals on left/right crossings
                            normal_acc[k, iy, ix0] += s_hit[j, 4:7]
                            normal_cnt[k, iy, ix0] += 1.0
                            normal_acc[k, iy, ix1] += s_hit[j + 1, 4:7]
                            normal_cnt[k, iy, ix1] += 1.0

                # Also stamp perimeter pixels along each segment so thin walls & Y-facing normals are sharp
                for x1, y1, x2, y2, nx, ny, nz in segs:
                    dist = math.hypot(x2 - x1, y2 - y1)
                    steps = max(1, int(math.ceil(dist * inv_dz * 2.0)))
                    ts = np.linspace(0.0, 1.0, steps + 1)
                    pxs = np.floor((x1 + ts * (x2 - x1) - x0) * inv_dz).astype(np.int64)
                    pys = np.floor((y1 + ts * (y2 - y1) - y0) * inv_dz).astype(np.int64)
                    valid = (pxs >= 0) & (pxs < grid_w) & (pys >= 0) & (pys < grid_h)
                    pxs, pys = pxs[valid], pys[valid]
                    occ[k, pys, pxs] = True
                    albedo[k, pys, pxs] = col
                    emissive[k, pys, pxs] = is_em
                    normal_acc[k, pys, pxs] += np.array([nx, ny, nz], dtype=np.float32)
                    normal_cnt[k, pys, pxs] += 1.0

            # 2) Capture nearly horizontal surface triangles in this Z slab for clean top/bottom shading
            slab = np.where((tz_min <= zk + 0.52 * dz) & (tz_max >= zk - 0.52 * dz) & (np.abs(fn[:, 2]) > 0.55))[0]
            for ti in slab:
                v = tri_v[ti]
                n_vec = fn[ti].astype(np.float32)
                xmin_i = max(0, int(math.floor((v[:, 0].min() - x0) * inv_dz)))
                xmax_i = min(grid_w - 1, int(math.ceil((v[:, 0].max() - x0) * inv_dz)))
                ymin_i = max(0, int(math.floor((v[:, 1].min() - y0) * inv_dz)))
                ymax_i = min(grid_h - 1, int(math.ceil((v[:, 1].max() - y0) * inv_dz)))
                if xmax_i < xmin_i or ymax_i < ymin_i:
                    continue
                gx, gy = np.meshgrid(xs_world[xmin_i : xmax_i + 1], ys_world[ymin_i : ymax_i + 1])
                # 2D barycentric test
                ax, ay = v[0, 0], v[0, 1]
                bx, by = v[1, 0], v[1, 1]
                cx, cy = v[2, 0], v[2, 1]
                denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
                if abs(denom) < 1e-12:
                    continue
                w0 = ((by - cy) * (gx - cx) + (cx - bx) * (gy - cy)) / denom
                w1 = ((cy - ay) * (gx - cx) + (ax - cx) * (gy - cy)) / denom
                w2 = 1.0 - w0 - w1
                inside = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
                if not np.any(inside):
                    continue
                sub_occ = occ[k, ymin_i : ymax_i + 1, xmin_i : xmax_i + 1]
                sub_alb = albedo[k, ymin_i : ymax_i + 1, xmin_i : xmax_i + 1]
                sub_em = emissive[k, ymin_i : ymax_i + 1, xmin_i : xmax_i + 1]
                sub_na = normal_acc[k, ymin_i : ymax_i + 1, xmin_i : xmax_i + 1]
                sub_nc = normal_cnt[k, ymin_i : ymax_i + 1, xmin_i : xmax_i + 1]
                sub_occ[inside] = True
                sub_alb[inside] = col
                sub_em[inside] = is_em
                sub_na[inside] += n_vec * 2.0
                sub_nc[inside] += 2.0

    # Shade every occupied voxel cleanly
    rgba = np.zeros((grid_z, grid_h, grid_w, 4), dtype=np.uint8)
    for k in range(grid_z):
        z_frac = k / max(1, grid_z - 1)
        above_occ = occ[k + 1] if k + 1 < grid_z else np.zeros((grid_h, grid_w), dtype=bool)
        ys, xs = np.where(occ[k])
        for iy, ix in zip(ys, xs):
            if normal_cnt[k, iy, ix] > 0:
                n = normal_acc[k, iy, ix] / normal_cnt[k, iy, ix]
                if not above_occ[iy, ix]:
                    n = n + np.array([0.0, 0.0, 0.85], dtype=np.float32)
                nl = float(np.linalg.norm(n))
                n = n / nl if nl > 1e-6 else np.array([0.0, 0.0, 1.0])
            else:
                n = np.array([0.0, 0.0, 1.0], dtype=np.float32) if not above_occ[iy, ix] else np.array([0.2, -0.2, 0.6], dtype=np.float32)
                n /= np.linalg.norm(n)
            c = shade_toon_4band(albedo[k, iy, ix], n, z_frac, bool(emissive[k, iy, ix]))
            rgba[k, iy, ix, :3] = np.clip(np.round(c * 255.0), 0, 255).astype(np.uint8)
            rgba[k, iy, ix, 3] = 255

    # Flip Y so image row 0 corresponds to +Y (standard top-down sprite orientation)
    return rgba[:, ::-1, :, :]


def render_stack_angle(slices_rgba: np.ndarray, yaw_deg: float, squash: float = 0.56, spacing: float = 1.0, pad: int = 12, outline: bool = True) -> Image.Image:
    """Render a Z-slice stack (N, H, W, 4) at arbitrary yaw using crisp nearest-neighbor rotation + 1px silhouette outline."""
    n_layers, h, w, _ = slices_rgba.shape
    diag = int(math.ceil(math.hypot(w, h))) + pad * 2
    out_w = diag
    out_h = int(math.ceil(diag * squash + n_layers * spacing)) + pad * 2

    canvas = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    cx = out_w // 2
    base_y = out_h - pad - int(round(diag * squash * 0.5))

    for k in range(n_layers):
        sl = Image.fromarray(slices_rgba[k], mode="RGBA")
        # Rotate around center, nearest neighbor
        rot = sl.rotate(yaw_deg, resample=Image.NEAREST, expand=True)
        rw, rh = rot.size
        sh = max(1, int(round(rh * squash)))
        squashed = rot.resize((rw, sh), resample=Image.NEAREST)
        x = cx - rw // 2
        y = base_y - sh // 2 - int(round(k * spacing))
        canvas.alpha_composite(squashed, (x, y))

    if outline:
        arr = np.array(canvas)
        a = arr[:, :, 3] > 0
        # 4-neighbor outer 1px crisp dark outline
        dil = a.copy()
        dil[1:, :] |= a[:-1, :]
        dil[:-1, :] |= a[1:, :]
        dil[:, 1:] |= a[:, :-1]
        dil[:, :-1] |= a[:, 1:]
        edge = dil & (~a)
        arr[edge] = [20, 22, 30, 255]
        canvas = Image.fromarray(arr, mode="RGBA")

    return canvas


def build_check_sheet(slices_rgba: np.ndarray, out_path: Path, scale: int = 3):
    """Build an 8-angle 360-deg turnaround + exploded Z-slice inspection sheet."""
    angles = [35, 80, 125, 170, 215, 260, 305, 350]
    renders = [render_stack_angle(slices_rgba, a, squash=0.56, spacing=1.0, outline=True) for a in angles]
    exploded = render_stack_angle(slices_rgba, 35, squash=0.56, spacing=2.3, outline=True)

    rw = max(r.width for r in renders)
    rh = max(r.height for r in renders)
    cell_w = rw * scale + 24
    cell_h = rh * scale + 36

    sheet_w = cell_w * 4
    exp_h = exploded.height * scale + 40
    sheet_h = cell_h * 2 + exp_h + 20

    sheet = Image.new("RGBA", (sheet_w, sheet_h), (242, 244, 248, 255))
    draw = ImageDraw.Draw(sheet)

    for idx, (ang, r) in enumerate(zip(angles, renders)):
        col = idx % 4
        row = idx // 4
        x0 = col * cell_w
        y0 = row * cell_h
        # Alternating light/dark backdrop on bottom row to verify outline readability
        bg = (242, 244, 248, 255) if row == 0 else (30, 34, 46, 255)
        fg = (36, 40, 52, 255) if row == 0 else (220, 226, 238, 255)
        draw.rectangle([x0 + 4, y0 + 4, x0 + cell_w - 4, y0 + cell_h - 4], fill=bg)
        up = r.resize((r.width * scale, r.height * scale), resample=Image.NEAREST)
        px = x0 + (cell_w - up.width) // 2
        py = y0 + 26 + (cell_h - 32 - up.height) // 2
        sheet.alpha_composite(up, (px, py))
        draw.text((x0 + 12, y0 + 10), f"{ang} deg", fill=fg)

    # Bottom panel: exploded stack + raw slice strip preview
    by0 = cell_h * 2 + 6
    draw.rectangle([4, by0, sheet_w - 4, sheet_h - 6], fill=(24, 28, 38, 255))
    exp_up = exploded.resize((exploded.width * scale, exploded.height * scale), resample=Image.NEAREST)
    sheet.alpha_composite(exp_up, (28, by0 + 26))
    draw.text((16, by0 + 8), f"Exploded Z-Slices ({slices_rgba.shape[0]} layers @ {slices_rgba.shape[2]}x{slices_rgba.shape[1]}px)", fill=(230, 234, 244, 255))

    # Show sample slices along the right half
    n_layers = slices_rgba.shape[0]
    sample_idx = np.linspace(0, n_layers - 1, min(12, n_layers)).round().astype(int)
    sx0 = exp_up.width + 64
    sy0 = by0 + 44
    sw = slices_rgba.shape[2] * 2
    sh = slices_rgba.shape[1] * 2
    cols_s = max(1, (sheet_w - sx0 - 16) // (sw + 10))
    for i, k in enumerate(sample_idx):
        sc = i % cols_s
        sr = i // cols_s
        sl_im = Image.fromarray(slices_rgba[k], mode="RGBA").resize((sw, sh), resample=Image.NEAREST)
        px = sx0 + sc * (sw + 10)
        py = sy0 + sr * (sh + 24)
        if py + sh < sheet_h - 10:
            draw.rectangle([px - 2, py - 2, px + sw + 1, py + sh + 1], outline=(70, 78, 96, 255))
            sheet.alpha_composite(sl_im, (px, py))
            draw.text((px, py + sh + 3), f"z={k}", fill=(170, 180, 200, 255))

    sheet.convert("RGB").save(out_path)


def build_html_viewer(atlas_png_bytes: bytes, manifest: dict, out_path: Path, title: str):
    b64 = base64.b64encode(atlas_png_bytes).decode("ascii")
    manifest_json = json.dumps(manifest)
    html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>{title} — Sprite-Stack Viewer</title>
<style>
  * {{ box-sizing: border-box; }}
  html, body {{ margin: 0; padding: 0; font-family: var(--font-sans, system-ui, -apple-system, sans-serif); color: var(--foreground, #e8edf7); }}
  .wrap {{ display: flex; flex-direction: column; align-items: center; gap: 10px; width: 100%; }}
  .meta {{ font-size: 12px; color: var(--muted-foreground, #96a2bb); text-align: center; }}
  .stage {{
    position: relative; width: 100%; max-width: 680px;
    background: radial-gradient(circle at 50% 62%, #232a3d 0%, #121622 78%);
    border: 1px solid var(--border, #2b3348); border-radius: var(--radius, 12px);
    overflow: hidden; cursor: grab; display: flex; justify-content: center;
  }}
  .stage:active {{ cursor: grabbing; }}
  canvas {{ display: block; width: 100%; max-width: 640px; height: 360px; image-rendering: pixelated; }}
  .controls {{
    display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; justify-content: center;
    background: var(--card, #1a2030); border: 1px solid var(--border, #2b3348);
    border-radius: var(--radius, 10px); padding: 10px 14px; font-size: 12px; width: 100%; max-width: 680px;
  }}
  .controls label {{ display: flex; align-items: center; gap: 6px; }}
  button {{
    background: var(--secondary, #2c3752); color: var(--secondary-foreground, #eef3ff);
    border: 1px solid var(--border, #3f4e73); border-radius: 6px;
    padding: 5px 10px; font-size: 12px; cursor: pointer;
  }}
  button.active {{ background: var(--primary, #c94738); color: var(--primary-foreground, #fff); border-color: transparent; }}
</style>
</head>
<body>
<div class="wrap">
  <div class="stage">
    <canvas id="c" width="640" height="360"></canvas>
  </div>
  <div class="controls">
    <button id="btnSpin" class="active">Auto-Orbit</button>
    <button id="btnAnim" class="active">Play Wheels</button>
    <button id="btnOutline" class="active">1px Outline</button>
    <label>Pitch <input id="squash" type="range" min="0.35" max="0.85" step="0.02" value="0.56" /></label>
    <label>Spread <input id="spacing" type="range" min="0.8" max="2.6" step="0.05" value="1.0" /></label>
    <label>Zoom <input id="zoom" type="range" min="2" max="7" step="1" value="4" /></label>
  </div>
  <div class="meta">Drag horizontally to orbit 360&deg; &middot; {manifest["layers"]} Z-slices ({manifest["width"]}&times;{manifest["height"]}px) &middot; {manifest["frames"]} BoneDry frames @ {manifest["fps"]} fps</div>
</div>
<script>
const MANIFEST = {manifest_json};
const img = new Image();
img.src = "data:image/png;base64,{b64}";

const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false;

const off = document.createElement("canvas");
const octx = off.getContext("2d", {{ willReadFrequently: true }});

let yaw = 0.62;
let autoSpin = true;
let playAnim = true;
let showOutline = true;
let animTime = 0;
let dragging = false;
let lastX = 0;

const btnSpin = document.getElementById("btnSpin");
const btnAnim = document.getElementById("btnAnim");
const btnOutline = document.getElementById("btnOutline");
const squashEl = document.getElementById("squash");
const spacingEl = document.getElementById("spacing");
const zoomEl = document.getElementById("zoom");

btnSpin.onclick = () => {{ autoSpin = !autoSpin; btnSpin.classList.toggle("active", autoSpin); }};
btnAnim.onclick = () => {{ playAnim = !playAnim; btnAnim.classList.toggle("active", playAnim); }};
btnOutline.onclick = () => {{ showOutline = !showOutline; btnOutline.classList.toggle("active", showOutline); }};

canvas.addEventListener("pointerdown", e => {{ dragging = true; lastX = e.clientX; autoSpin = false; btnSpin.classList.remove("active"); canvas.setPointerCapture(e.pointerId); }});
canvas.addEventListener("pointermove", e => {{ if (!dragging) return; yaw += (e.clientX - lastX) * 0.012; lastX = e.clientX; }});
canvas.addEventListener("pointerup", () => {{ dragging = false; }});

let lastTs = performance.now();
function loop(ts) {{
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  if (autoSpin) yaw += dt * 0.65;
  if (playAnim && MANIFEST.frames > 1) animTime += dt;

  const squash = parseFloat(squashEl.value);
  const spacing = parseFloat(spacingEl.value);
  const zoom = parseInt(zoomEl.value, 10);

  const w = MANIFEST.width;
  const h = MANIFEST.height;
  const layers = MANIFEST.layers;
  const frameIdx = MANIFEST.frames > 1 ? Math.floor(animTime * MANIFEST.fps) % MANIFEST.frames : 0;

  const rw = Math.ceil(canvas.width / zoom);
  const rh = Math.ceil(canvas.height / zoom);
  if (off.width !== rw || off.height !== rh) {{ off.width = rw; off.height = rh; }}
  octx.imageSmoothingEnabled = false;
  octx.clearRect(0, 0, rw, rh);

  const cx = Math.floor(rw / 2);
  const cy = Math.floor(rh * 0.74);

  // Soft ground contact shadow
  octx.save();
  octx.translate(cx, cy + 2);
  octx.scale(1, squash);
  octx.rotate(-yaw);
  octx.fillStyle = "rgba(0,0,0,0.34)";
  octx.fillRect(-Math.floor(w * 0.44), -Math.floor(h * 0.36), Math.floor(w * 0.88), Math.floor(h * 0.72));
  octx.restore();

  if (img.complete && img.naturalWidth > 0) {{
    for (let z = 0; z < layers; z++) {{
      octx.save();
      octx.translate(cx, Math.round(cy - z * spacing));
      octx.scale(1, squash);
      octx.rotate(-yaw);
      octx.drawImage(img, z * w, frameIdx * h, w, h, -Math.floor(w / 2), -Math.floor(h / 2), w, h);
      octx.restore();
    }}

    if (showOutline) {{
      const id = octx.getImageData(0, 0, rw, rh);
      const d = id.data;
      const out = new Uint8ClampedArray(d);
      for (let y = 1; y < rh - 1; y++) {{
        for (let x = 1; x < rw - 1; x++) {{
          const i = (y * rw + x) * 4;
          if (d[i + 3] === 0) {{
            if (d[i - 4 + 3] > 180 || d[i + 4 + 3] > 180 || d[i - rw * 4 + 3] > 180 || d[i + rw * 4 + 3] > 180) {{
              out[i] = 18; out[i + 1] = 20; out[i + 2] = 28; out[i + 3] = 255;
            }}
          }}
        }}
      }}
      id.data.set(out);
      octx.putImageData(id, 0, 0);
    }}
  }}

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(off, 0, 0, rw, rh, 0, 0, rw * zoom, rh * zoom);
  requestAnimationFrame(loop);
}}
img.onload = () => requestAnimationFrame(loop);
</script>
</body>
</html>
"""
    out_path.write_text(html, encoding="utf-8")


def main():
    ap = argparse.ArgumentParser(description="Slice a Sculta/BoneDry GLB into Z-slice sprite-stack assets.")
    ap.add_argument("glb", type=Path, help="Input .glb file (static Sculta or animated BoneDry)")
    ap.add_argument("--out-dir", type=Path, required=True, help="Output directory")
    ap.add_argument("--prefix", type=str, default="sprite", help="Output filename prefix")
    ap.add_argument("--vox-per-m", type=float, default=28.0, help="Voxel density (voxels per meter)")
    ap.add_argument("--frames", type=int, default=12, help="Number of frames to sample if animated")
    ap.add_argument("--fps", type=int, default=12, help="Playback FPS for sampled animation frames")
    ap.add_argument("--title", type=str, default="Sprite Stack", help="Title for interactive HTML viewer")
    args = ap.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    eval_frame, anim_info = load_glb(args.glb)

    if anim_info is not None and anim_info["duration"] > 0 and args.frames > 1:
        times = [anim_info["duration"] * (i / args.frames) for i in range(args.frames)]
        clip_name = anim_info["name"]
    else:
        times = [None]
        clip_name = "static"

    frame_parts = [eval_frame(t) for t in times]

    # Global tight bounds across all frames (centered XY for wobble-free 360 rotation)
    all_pts = np.concatenate([v for parts in frame_parts for (v, _, _) in parts], axis=0)
    vmin = all_pts.min(axis=0)
    vmax = all_pts.max(axis=0)

    dz = 1.0 / args.vox_per_m
    pad_xy = dz * 1.5
    cx = 0.5 * (vmin[0] + vmax[0])
    cy = 0.5 * (vmin[1] + vmax[1])
    span_x = (vmax[0] - vmin[0]) + 2.0 * pad_xy
    span_y = (vmax[1] - vmin[1]) + 2.0 * pad_xy

    # Make grid_w / grid_h even for symmetric rotation center
    grid_w = int(math.ceil(span_x / dz))
    grid_h = int(math.ceil(span_y / dz))
    if grid_w % 2 == 1:
        grid_w += 1
    if grid_h % 2 == 1:
        grid_h += 1
    grid_z = max(1, int(math.ceil((vmax[2] - vmin[2]) / dz)))

    bounds_min = np.array([cx - 0.5 * grid_w * dz, cy - 0.5 * grid_h * dz, vmin[2]], dtype=np.float64)

    print(f"Slicing {args.glb.name}: {len(times)} frame(s), grid={grid_w}x{grid_h}x{grid_z} ({args.vox_per_m} vox/m)")

    all_slices = []
    for fi, parts in enumerate(frame_parts):
        sl = voxelize_frame_to_slices(parts, bounds_min, grid_w, grid_h, grid_z, dz)
        all_slices.append(sl)

    # Save frame 0 classic horizontal slice strip
    strip0 = np.concatenate([all_slices[0][k] for k in range(grid_z)], axis=1)
    strip0_path = args.out_dir / f"{args.prefix}_slices.png"
    Image.fromarray(strip0, mode="RGBA").save(strip0_path)

    # Save full multi-frame atlas (rows = frames, cols = Z slices)
    atlas_rows = [np.concatenate([fr[k] for k in range(grid_z)], axis=1) for fr in all_slices]
    atlas = np.concatenate(atlas_rows, axis=0)
    atlas_path = args.out_dir / f"{args.prefix}_anim_slices.png"
    atlas_im = Image.fromarray(atlas, mode="RGBA")
    atlas_im.save(atlas_path)

    buf = io.BytesIO()
    atlas_im.save(buf, format="PNG")
    atlas_bytes = buf.getvalue()

    manifest = {
        "name": args.prefix,
        "width": grid_w,
        "height": grid_h,
        "layers": grid_z,
        "frames": len(all_slices),
        "fps": args.fps,
        "vox_per_m": args.vox_per_m,
        "pivot": [grid_w / 2.0, grid_h / 2.0, 0.0],
        "clip": clip_name,
        "strip": strip0_path.name,
        "atlas": atlas_path.name,
    }
    manifest_path = args.out_dir / f"{args.prefix}_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    # Visual QA check sheet
    check_path = args.out_dir / f"{args.prefix}_stack_check.png"
    build_check_sheet(all_slices[0], check_path, scale=3)

    # Self-contained HTML5 Canvas interactive viewer
    viewer_path = args.out_dir / "viewer.html"
    build_html_viewer(atlas_bytes, manifest, viewer_path, title=args.title)

    print(f"Wrote: {strip0_path.name}, {atlas_path.name}, {manifest_path.name}, {check_path.name}, {viewer_path.name}")


if __name__ == "__main__":
    main()
