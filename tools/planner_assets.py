"""Ironwood's pinned, local Goal Planner gateway. No server registration."""
from contextlib import closing
from pathlib import Path
import hashlib
import json
import os
import re
import struct
import sys
import time

from art import ROOT, LOCAL, PLANNER, REVISION, check_pin

check_pin()
sys.path.insert(0, str(PLANNER))
from planner import Operations
from planner.cache import digest

PROTOTYPE = ROOT / "prototypes/train-stack-test"
ART = ROOT / "art"
CACHE = LOCAL / "asset-cache"
CACHE.mkdir(parents=True, exist_ok=True)
EXT = ".exe" if sys.platform == "win32" else ""
BINARIES = {
    "SCULTA_MCP_BIN": ROOT / f"tools/bin/sculta-mcp{EXT}",
    "BONEDRY_MCP_BIN": ROOT / f"tools/bin/bonedry{EXT}",
    "ROOTCAUSE_MCP_BIN": ROOT / f"tools/bin/rootcause{EXT}",
    "HULLYEAH_MCP_BIN": ROOT / f"tools/bin/hullyeah-mcp{EXT}",
    "JOLTEON_MCP_BIN": ROOT / f"tools/bin/jolteon-mcp{EXT}",
}
for key, path in BINARIES.items():
    os.environ[key] = str(path)
VERSIONS = {"planner": REVISION, **{k: digest(v) for k, v in BINARIES.items()}}


def source(file):
    # Join continuations before Planner's bare-alias lint, without changing the source.
    return re.sub(r"\n\s*\|", " |", file.read_text(encoding="utf-8"))


def products():
    def cad(name, code):
        return {"engine": "sculta", "kind": "assembly", "code": code,
                "output": {"file": name + ".glb", "preview": name + ".png"}, "png_size": [512, 512]}

    wagon = source(ART / "wagon.sculta")
    timber = ART / "freight"
    industrial = ART / "industrial"
    golden = ART / "golden"
    return {
        "engine": cad("engine", source(PROTOTYPE / "train.sculta")),
        "wheels": {"engine": "bonedry", "kind": "animation", "requires": {"engine": "assembly"},
                   "code": source(PROTOTYPE / "train.bd").replace('"train.glb"', '"${engine:file}"'),
                   "output": {"file": "running.glb", "preview": "cycle.png"}, "png_size": [1280, 480]},
        "open": cad("open", wagon + "\n" + source(ART / "open.sculta")),
        "van": cad("van", wagon + "\n" + source(ART / "van.sculta")),
        "station": cad("station", source(ART / "station.sculta")),
        **{k: cad(k, source(timber / (k + ".sculta")))
           for k in ("kestrel", "logs", "lumber", "camp", "mill", "market")},
        "saddle": {"engine": "bonedry", "kind": "animation", "requires": {"kestrel": "assembly"},
                   "code": source(timber / "kestrel.bd").replace('"kestrel.glb"', '"${kestrel:file}"'),
                   "output": {"file": "kestrel_anim.glb", "preview": "kestrel_cycle.png"}, "png_size": [1280, 480]},
        **{k: cad(k, source(industrial / (k + ".sculta"))) for k in ("monarch", "quay", "folly", "barge")},
        "rebuild": {"engine": "bonedry", "kind": "animation", "requires": {"monarch": "assembly"},
                    "code": source(industrial / "monarch.bd").replace('"monarch.glb"', '"${monarch:file}"'),
                    "output": {"file": "monarch_anim.glb", "preview": "monarch_cycle.png"}, "png_size": [1280, 480]},
        **{k: cad(k, source(golden / (k + ".sculta"))) for k in ("sovereign", "millwork", "joinery", "pavilion")},
        "coach": cad("coach", wagon + "\n" + source(golden / "coach.sculta")),
        "express": {"engine": "bonedry", "kind": "animation", "requires": {"sovereign": "assembly"},
                    "code": source(golden / "sovereign.bd").replace('"sovereign.glb"', '"${sovereign:file}"'),
                    "output": {"file": "sovereign_anim.glb", "preview": "sovereign_cycle.png"}, "png_size": [1280, 480]},
        "golden_studio": {"engine": "jolteon", "code": source(golden / "studio.jolt"),
                          "output": "golden_studio.png", "png_size": [1280, 720]},
        "pine": {"engine": "rootcause", "code": source(timber / "pine.rc"), "output": "pine.glb"},
        "outcrop": {"engine": "rootcause", "code": source(timber / "outcrop.rc"), "output": "outcrop.glb"},
        "stone": {"engine": "hullyeah", "code": source(timber / "stone.hull"), "output": "stone.glb"},
        "studio": {"engine": "jolteon", "code": source(timber / "studio.jolt"),
                   "output": "freight_studio.png", "png_size": [1280, 720]},
    }


def restore_cache(gateway, file):
    # Upstream's cache lives for one session. Restore only our local, rehashed
    # immutable artifacts, and invalidate the index on toolchain changes.
    if not file.exists():
        return
    index = json.loads(file.read_text(encoding="utf-8"))
    if index.get("versions") != VERSIONS:
        return
    cache = gateway.product_state[2]
    for name, key, result in index["records"]:
        paths = {slot: Path(p).resolve() for slot, p in result["files"].items()}
        if all(p.is_relative_to(CACHE) and p.is_file() and digest(p) == result["sha256"][slot]
               for slot, p in paths.items()):
            record, stats = cache.file_result(paths)
            cache.store(name, key, record, stats)


def save_cache(gateway, file):
    # The one private detail of Planner 0.2.2 used by the disk adapter. Never
    # unpickle objects. Preserve at most 64 recent revisions of the small graph.
    entries = gateway.product_state[2]._entries
    records = [(name, key, rec.result) for (name, key), rec in list(entries.items())[-64:]]
    tmp = file.with_suffix(".tmp")
    tmp.write_text(json.dumps({"versions": VERSIONS, "records": records}, indent=2), encoding="utf-8")
    tmp.replace(file)


def build_models(verify, check_paint):
    index = CACHE / "index.json"
    graph = products()
    goals = list(graph)

    with closing(Operations(CACHE, max_workers=4)) as gateway:
        if not verify:
            restore_cache(gateway, index)

        def achieve(label, changed=None, refresh=False):
            spec = {**graph, **(changed or {})}
            start = time.perf_counter()
            result = gateway.execute_request("achieve", {"goals": goals, "products": spec, "refresh": refresh})
            elapsed = (time.perf_counter() - start) * 1000
            print(f"{label}: {elapsed:.1f} ms; ran {result['ran']}; hits {len(goals) - len(result['ran'])}/{len(goals)}")
            return result["products"], set(result["ran"])

        base, ran = achieve("Full" if verify else "Assets", refresh=verify)
        if verify:
            assert ran == set(goals)
            same, ran = achieve("Unchanged")
            assert same == base and not ran
            # Change a real material in memory. No source or checked-in bake changes.
            altered = dict(graph["open"])
            altered["code"] = altered["code"].replace("0.84,0.32,0.13", "0.43,0.32,0.13")
            changed, ran = achieve("One paint change", {"open": altered})
            assert ran == {"open"} and changed["open"]["sha256"]["file"] != base["open"]["sha256"]["file"]
            assert all(changed[k] == base[k] for k in goals if k != "open")
            check_paint(Path(base["open"]["files"]["file"]), Path(changed["open"]["files"]["file"]))
            restored, ran = achieve("Revert")
            assert not ran and restored == base
            rigged = dict(graph["engine"])
            rigged["code"] = rigged["code"].replace("0.68, 0.16, 0.15", "0.46, 0.16, 0.15")
            changed, ran = achieve("Boiler and dependent rig", {"engine": rigged})
            assert ran == {"engine", "wheels"}
            assert changed["wheels"]["sha256"]["file"] != base["wheels"]["sha256"]["file"]
            restored, ran = achieve("Restore original sources")
            assert restored == base and not ran
            works = dict(graph["mill"])
            works["code"] = works["code"].replace("0.17,0.365,0.451", "0.71,0.365,0.451")
            changed, ran = achieve("Mill roof and dependent studio", {"mill": works})
            assert ran == {"mill", "studio"}
            assert changed["studio"]["sha256"]["file"] != base["studio"]["sha256"]["file"]
            restored, ran = achieve("Restore mill")
            assert restored == base and not ran

        save_cache(gateway, index)
        (CACHE / "latest.json").write_text(json.dumps(base, indent=2), encoding="utf-8")
        models = {key: Path(value["files"]["file"]) for key, value in base.items()}
        # Source reference identity protects against a drifting native bake.
        # Across CPU architectures (x64 vs arm64), trig tie-breaking can permute
        # vertex order at identical geometry; verify exact JSON structure, part
        # counts, and sub-10um part bounds before reusing the frozen prototype GLB.
        from glb_to_slices import load_glb
        import numpy as np
        for name, file in [("engine", "train.glb"), ("wheels", "train_anim.glb")]:
            ref = PROTOTYPE / file
            if digest(models[name]) != digest(ref):
                a_bytes, b_bytes = models[name].read_bytes(), ref.read_bytes()
                a_json = json.loads(a_bytes[20:20 + struct.unpack_from("<I", a_bytes, 12)[0]])
                b_json = json.loads(b_bytes[20:20 + struct.unpack_from("<I", b_bytes, 12)[0]])
                ev_a, _ = load_glb(models[name])
                ev_b, _ = load_glb(ref)
                pa, pb = ev_a(0), ev_b(0)
                same_geom = (
                    len(a_bytes) == len(b_bytes) and a_json == b_json and len(pa) == len(pb)
                    and all(len(x[0]) == len(y[0]) and np.allclose(x[0].min(0), y[0].min(0), atol=1e-5)
                            and np.allclose(x[0].max(0), y[0].max(0), atol=1e-5) for x, y in zip(pa, pb))
                )
                if not same_geom:
                    raise ValueError(f"Reference {file} changed. Review its source and rig before rebaking.")
                models[name] = ref
        return models


def provenance(models):
    return {
        "tools": VERSIONS,
        "sources": {key: hashlib.sha256(value["code"].encode()).hexdigest() for key, value in products().items()},
        "glb": {key: digest(value) for key, value in models.items() if value.suffix == ".glb"},
    }
