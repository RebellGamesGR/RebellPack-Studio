#!/usr/bin/env python3
"""Build embedded migration target profiles from official Mojang client jars.

For every target version listed in TARGETS this script:

  1. Downloads that version's client jar (cached under .cache-targets/).
  2. Lists every file the vanilla client ships under `assets/minecraft/` — the target manifest
     migration is checked against (same idea as data/vanilla_26_4_paths.json for 26.4).
  3. Measures the dimensions of every `textures/entity/**` PNG, so migration can refuse legacy
     textures whose UV layout does not match that version's model (aspect ratio test).
  4. Projects the 1.12 -> 26.x rename maps in data/rename_maps.json onto the target version:
       - the modern name is kept when that file exists in the target jar;
       - otherwise the legacy basename is mapped to itself when the target still ships it
         (e.g. 1.16 still has `block/grass_path.png`, which 26.x renamed to `dirt_path`);
       - otherwise the entry is kept unchanged and acts as a "stale" entry, so migration reports
         the file as unresolved instead of rescuing it with an unrelated same-name match.

The result is written to src-tauri/data/target_profiles.json (committed, embedded at compile
time). Only vanilla asset paths, sizes and rename maps are stored — no resource-pack data.

Usage:  python scripts/build_target_profiles.py [--no-network]
"""

from __future__ import annotations

import argparse
import io
import json
import sys
import urllib.request
import zipfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "src-tauri" / "data"
CACHE = ROOT / ".cache-targets"
MANIFEST_URL = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json"
PREFIX = "assets/minecraft/"
UA = {"User-Agent": "RebellPack-Studio-target-profile-builder/1.0"}

# Extra migration targets (the current 26.x target stays in its own data files).
# mcmeta: "legacy" writes {"pack": {"pack_format": N, ...}} as every version before 26.x expects.
# New targets are only accepted by the builder when the projected rename maps keep a high share
# of modern names (see COVERAGE_MIN) — a version whose asset layout diverges too much is refused.
TARGETS = [
    {
        "id": "1.16.5",
        "version": "1.16.5",
        "label": "Minecraft 1.16.5",
        "packFormat": 6,
        "mcmeta": "legacy",
        "reorg": True,
    },
    {
        "id": "1.18.2",
        "version": "1.18.2",
        "label": "Minecraft 1.18.2",
        "packFormat": 8,
        "mcmeta": "legacy",
        "reorg": True,
    },
    {
        "id": "1.19.4",
        "version": "1.19.4",
        "label": "Minecraft 1.19.4",
        "packFormat": 13,
        "mcmeta": "legacy",
        "reorg": True,
    },
    {
        "id": "1.20.1",
        "version": "1.20.1",
        "label": "Minecraft 1.20.1",
        "packFormat": 15,
        "mcmeta": "legacy",
        "reorg": True,
    },
]
COVERAGE_MIN = 0.80  # share of rename-map targets that must resolve to a real file in the target jar


def fetch(url: str, dest: Path | None = None) -> bytes:
    if dest is not None and dest.is_file() and dest.stat().st_size > 0:
        return dest.read_bytes()
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as resp:
        data = resp.read()
    if dest is not None:
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
    return data


def client_jar(version: str) -> Path:
    manifest = json.loads(fetch(MANIFEST_URL, CACHE / "version_manifest_v2.json"))
    meta_url = next(v["url"] for v in manifest["versions"] if v["id"] == version)
    meta = json.loads(fetch(meta_url, CACHE / f"{version}.json"))
    client = meta["downloads"]["client"]
    jar = CACHE / f"{version}-client.jar"
    if not jar.is_file() or jar.stat().st_size != client["size"]:
        fetch(client["url"], None)
        req = urllib.request.Request(client["url"], headers=UA)
        with urllib.request.urlopen(req, timeout=300) as resp:
            jar.parent.mkdir(parents=True, exist_ok=True)
            jar.write_bytes(resp.read())
    return jar


def read_jar(jar: Path):
    paths: list[str] = []
    entity_sizes: dict[str, list[int]] = {}
    with zipfile.ZipFile(jar) as zf:
        for info in zf.infolist():
            name = info.filename
            if info.is_dir() or not name.startswith(PREFIX):
                continue
            rel = name[len(PREFIX):]
            paths.append(rel)
            if rel.startswith("textures/entity/") and rel.endswith(".png"):
                try:
                    with Image.open(io.BytesIO(zf.read(info))) as im:
                        entity_sizes["assets/minecraft/" + rel] = [im.width, im.height]
                except Exception:
                    pass
    return sorted(paths), entity_sizes


def project_maps(base: dict, paths: set[str]) -> tuple[dict, dict]:
    """Project the 26.x rename maps onto one older target. Returns (maps, counters)."""
    out: dict[str, dict[str, str]] = {}
    counters = {"modern": 0, "legacy": 0, "stale": 0}
    for cat in ("block", "item", "entity"):
        src = base.get(cat, {})
        dst: dict[str, str] = {}
        prefix = f"textures/{cat}/"
        for old, modern in src.items():
            if f"{prefix}{modern}.png" in paths:
                dst[old] = modern
                counters["modern"] += 1
            elif f"{prefix}{old}.png" in paths:
                dst[old] = old
                counters["legacy"] += 1
            else:
                dst[old] = modern
                counters["stale"] += 1
        out[cat] = dst
    return out, counters


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-network", action="store_true", help="use only jars already in .cache-targets/")
    args = ap.parse_args()

    base = json.loads((DATA / "rename_maps.json").read_text(encoding="utf-8"))
    profiles = []
    ok = True
    for spec in TARGETS:
        try:
            jar = client_jar(spec["version"])
        except Exception as exc:  # noqa: BLE001
            if args.no_network:
                print(f"SKIP {spec['id']}: {exc}")
                continue
            raise
        paths_list, entity_sizes = read_jar(jar)
        paths = set(paths_list)
        maps, counters = project_maps(base, paths)
        total = sum(counters[k] for k in ("modern", "legacy"))
        coverage = total / max(1, sum(counters.values()))
        print(
            f"{spec['id']}: {len(paths_list)} asset paths, {len(entity_sizes)} entity textures, "
            f"rename map modern={counters['modern']} legacy={counters['legacy']} stale={counters['stale']} "
            f"coverage={coverage:.1%}"
        )
        if coverage < COVERAGE_MIN:
            print(f"  REFUSED: coverage below {COVERAGE_MIN:.0%} — target not included", file=sys.stderr)
            ok = False
            continue
        profiles.append(
            {
                "id": spec["id"],
                "label": spec["label"],
                "packFormat": spec["packFormat"],
                "mcmeta": spec["mcmeta"],
                "reorg": spec["reorg"],
                "paths": paths_list,
                "entitySizes": entity_sizes,
                "renames": maps,
                "coverage": round(coverage, 3),
            }
        )
    out = DATA / "target_profiles.json"
    out.write_text(json.dumps(profiles, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {out} ({out.stat().st_size} bytes, {len(profiles)} targets)")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
