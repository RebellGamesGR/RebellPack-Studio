#!/usr/bin/env python3
"""Stage and package a RebellPack Studio release after `npm run tauri build`.

Reads the version from src-tauri/tauri.conf.json, then writes into release-assets/:

  RebellPack-Studio-<ver>-x64-setup.exe            copy of the NSIS installer (also the updater payload)
  RebellPack-Studio-<ver>-windows-x64-portable.zip portable build: exe + README.txt + LICENSE
  latest.json                                       updater manifest (signature = installer .sig contents)
  SHA256SUMS.txt                                    checksums of the above artefacts
  release-body.md                                   release notes + checksums, for `gh release create --notes-file`

Usage:  python scripts/package_release.py [--tag vX.Y.Z] [--repo owner/name]

Environment (optional, CI provides them): GITHUB_REF_NAME, GITHUB_REPOSITORY.
Exits non-zero if the tag does not match the version in tauri.conf.json or if a build artefact is missing.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import shutil
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PRODUCT = "RebellPack Studio"
EXE_STEM = "rebellpack-studio"
DEFAULT_REPO = "RebellGamesGR/RebellPack-Studio"


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def human_size(n: int) -> str:
    if n >= 1024 * 1024:
        return f"{n / (1024 * 1024):.1f} MB"
    return f"{n / 1024:.1f} KB"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--tag", default=os.environ.get("GITHUB_REF_NAME", ""), help="release tag, e.g. v2.1.2")
    parser.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", DEFAULT_REPO), help="GitHub owner/name")
    args = parser.parse_args()

    conf = json.loads((ROOT / "src-tauri" / "tauri.conf.json").read_text(encoding="utf-8"))
    version = conf["version"]
    tag = args.tag or f"v{version}"
    if tag != f"v{version}":
        print(f"error: tag {tag!r} does not match tauri.conf.json version {version!r}", file=sys.stderr)
        return 1

    target = ROOT / "src-tauri" / "target" / "release"
    bundle = target / "bundle" / "nsis"
    build_exe = target / f"{EXE_STEM}.exe"
    setup = bundle / f"{PRODUCT}_{version}_x64-setup.exe"
    sig_file = Path(str(setup) + ".sig")
    for required in (build_exe, setup, sig_file):
        if not required.is_file():
            print(f"error: missing build artefact {required}", file=sys.stderr)
            return 1
    signature = sig_file.read_text(encoding="utf-8").strip()
    if len(signature) < 100:
        print("error: installer signature looks empty — was TAURI_SIGNING_PRIVATE_KEY set for the build?", file=sys.stderr)
        return 1

    out = ROOT / "release-assets"
    if out.is_dir():
        shutil.rmtree(out)
    out.mkdir(parents=True)

    # 1. Installer (public name, no spaces)
    installer_name = f"RebellPack-Studio-{version}-x64-setup.exe"
    installer_path = out / installer_name
    shutil.copy2(setup, installer_path)

    # 2. Portable ZIP
    zip_name = f"RebellPack-Studio-{version}-windows-x64-portable.zip"
    zip_path = out / zip_name
    top = f"{PRODUCT} {version}"
    readme_template = (ROOT / "packaging" / "portable-README.txt").read_text(encoding="utf-8").replace("{{VERSION}}", version)
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        zf.write(build_exe, f"{top}/{PRODUCT}.exe")
        zf.writestr(f"{top}/README.txt", readme_template.replace("\n", "\r\n").encode("utf-8"))
        zf.write(ROOT / "LICENSE", f"{top}/LICENSE")
        # Portable mode marker: settings + vanilla library live in <exe folder>/data
        zf.writestr(
            f"{top}/portable.txt",
            "Portable mode marker for RebellPack Studio.\r\n"
            "Settings (config.json) and the downloaded vanilla library are kept in the \"data\" folder "
            "next to this file, so the whole folder can be moved or copied.\r\n"
            "Delete this file to store settings in %APPDATA%\\RebellPackStudio instead.\r\n",
        )

    # 3. Updater manifest
    notes_path = ROOT / "docs" / f"release-notes-{tag}.md"
    if notes_path.is_file():
        body = notes_path.read_text(encoding="utf-8").strip()
    else:
        body = f"RebellPack Studio {version}"
    # Short plain-text notes for the in-app update dialog.
    short_lines: list[str] = []
    for line in body.splitlines():
        if line.startswith("#"):
            if short_lines:
                break
            short_lines.append(line.lstrip("# ").strip())
        elif line.strip():
            short_lines.append(line.strip())
        if sum(len(x) for x in short_lines) > 600:
            break
    short_notes = "\n".join(short_lines)[:900]

    manifest = {
        "version": version,
        "notes": short_notes,
        "pub_date": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "platforms": {
            "windows-x86_64": {
                "signature": signature,
                "url": f"https://github.com/{args.repo}/releases/download/{tag}/{installer_name}",
            }
        },
    }
    (out / "latest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    # 4. Checksums + release body
    sums = [
        (installer_path.name, sha256(installer_path)),
        (zip_path.name, sha256(zip_path)),
        ("latest.json", sha256(out / "latest.json")),
    ]
    (out / "SHA256SUMS.txt").write_text("".join(f"{digest} *{name}\n" for name, digest in sums), encoding="utf-8")

    body_lines = [body.rstrip(), "", "## Build checksums", "", "| File | Size | SHA-256 |", "| --- | --- | --- |"]
    for name, digest in sums[:2]:
        body_lines.append(f"| `{name}` | {human_size((out / name).stat().st_size)} | `{digest}` |")
    body_lines += ["", f"Updater manifest: `latest.json` (version `{version}`, endpoint `releases/latest/download/latest.json`).", ""]
    (out / "release-body.md").write_text("\n".join(body_lines), encoding="utf-8")

    print(f"packaged RebellPack Studio {version} into {out}")
    for name, digest in sums:
        print(f"  {name}  {digest}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
