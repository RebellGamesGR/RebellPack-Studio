#!/usr/bin/env python3
"""Stage and package a RebellPack Studio release after `npm run tauri build`.

Works in two steps so the release workflow can build on several operating systems:

  python scripts/package_release.py stage --platform windows|linux|macos [--out release-assets]
      Runs on that platform's runner. Copies/normalises the build artefacts into --out and
      writes `stage-<platform>.json` (deliverable names + updater signature/payload info).

  python scripts/package_release.py assemble [--out release-assets]
      Runs once after every platform staged (on Linux, in CI). Reads the stage-*.json files,
      writes `latest.json` (all platforms), `SHA256SUMS.txt` and `release-body.md`, and removes
      the stage files. Exits non-zero when a platform stage is missing or the tag does not
      match the version in tauri.conf.json.

Deliverables per platform (no spaces, no underscores in the product name):

  windows  RebellPack-Studio-<ver>-x64-setup.exe            NSIS installer (also the updater payload)
           RebellPack-Studio-<ver>-windows-x64-portable.zip portable build (exe + README + LICENSE + portable.txt)
  linux    RebellPack-Studio-<ver>-linux-x64.deb            Debian/Ubuntu package
           RebellPack-Studio-<ver>-linux-x64.AppImage       single-file app (also the updater payload; needs the .sig tauri writes next to it)
  macos    RebellPack-Studio-<ver>-macos-universal.dmg      universal (arm64 + x64) disk image
           RebellPack-Studio-<ver>-macos-universal.zip      zipped .app (ditto, symlinks preserved)
           RebellPack-Studio-<ver>-macos-universal.app.tar.gz universal updater payload (tar.gz + .sig)

Environment (optional, CI provides them): GITHUB_REF_NAME, GITHUB_REPOSITORY.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PRODUCT = "RebellPack Studio"
EXE_STEM = "rebellpack-studio"
DEFAULT_REPO = "RebellGamesGR/RebellPack-Studio"
PLATFORMS = ["windows", "linux", "macos"]
UPDATER_KEYS = {
    "windows": ["windows-x86_64"],
    "linux": ["linux-x86_64"],
    "macos": ["darwin-aarch64", "darwin-x86_64"],
}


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


def read_sig(path: Path) -> str:
    if not path.is_file():
        raise SystemExit(f"error: missing updater signature {path}")
    sig = path.read_text(encoding="utf-8").strip()
    if len(sig) < 100:
        raise SystemExit(
            f"error: {path} looks empty — was TAURI_SIGNING_PRIVATE_KEY set for the build?"
        )
    return sig


def one(pattern: str, base: Path) -> Path:
    matches = sorted(base.glob(pattern))
    if not matches:
        listing = ", ".join(sorted(p.name for p in base.iterdir())) if base.is_dir() else "folder missing"
        raise SystemExit(f"error: no file matching {pattern} in {base} ({listing})")
    return matches[0]


def version_and_tag(args: argparse.Namespace) -> tuple[str, str]:
    conf = json.loads((ROOT / "src-tauri" / "tauri.conf.json").read_text(encoding="utf-8"))
    version = conf["version"]
    tag = args.tag or f"v{version}"
    if tag != f"v{version}":
        raise SystemExit(f"error: tag {tag!r} does not match tauri.conf.json version {version!r}")
    return version, tag


def clean_out(out: Path) -> None:
    if out.is_dir():
        shutil.rmtree(out)
    out.mkdir(parents=True)


def stage_windows(version: str, out: Path) -> dict:
    target = ROOT / "src-tauri" / "target" / "release"
    build_exe = target / f"{EXE_STEM}.exe"
    setup = one("*-setup.exe", target / "bundle" / "nsis")
    sig_file = Path(str(setup) + ".sig")
    for required in (build_exe, setup, sig_file):
        if not required.is_file():
            raise SystemExit(f"error: missing build artefact {required}")
    signature = read_sig(sig_file)

    installer_name = f"RebellPack-Studio-{version}-x64-setup.exe"
    shutil.copy2(setup, out / installer_name)

    zip_name = f"RebellPack-Studio-{version}-windows-x64-portable.zip"
    top = f"{PRODUCT} {version}"
    readme_template = (ROOT / "packaging" / "portable-README.txt").read_text(encoding="utf-8").replace("{{VERSION}}", version)
    with zipfile.ZipFile(out / zip_name, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        zf.write(build_exe, f"{top}/{PRODUCT}.exe")
        zf.writestr(f"{top}/README.txt", readme_template.replace("\n", "\r\n").encode("utf-8"))
        zf.write(ROOT / "LICENSE", f"{top}/LICENSE")
        zf.writestr(
            f"{top}/portable.txt",
            "Portable mode marker for RebellPack Studio.\r\n"
            "Settings (config.json) and the downloaded vanilla library are kept in the \"data\" folder "
            "next to this file, so the whole folder can be moved or copied.\r\n"
            "Delete this file to store settings in %APPDATA%\\RebellPackStudio instead.\r\n",
        )
    return {
        "files": [installer_name, zip_name],
        "updater": {"signature": signature, "payload": installer_name},
    }


def stage_linux(version: str, out: Path) -> dict:
    bundle = ROOT / "src-tauri" / "target" / "release" / "bundle"
    deb = one("*.deb", bundle / "deb")
    appimage = one("*.AppImage", bundle / "appimage")
    # Tauri signs the AppImage itself for the Linux updater (an `.AppImage.sig` sits next to it).
    sig_candidates = [Path(str(appimage) + ".sig"), bundle / "appimage" / "*.AppImage.tar.gz.sig"]
    sig_path = next((c for c in sig_candidates if c.is_file()), Path(str(appimage) + ".sig"))
    sig = read_sig(sig_path)

    deb_name = f"RebellPack-Studio-{version}-linux-x64.deb"
    app_name = f"RebellPack-Studio-{version}-linux-x64.AppImage"
    shutil.copy2(deb, out / deb_name)
    shutil.copy2(appimage, out / app_name)
    os.chmod(out / app_name, 0o755)
    return {
        "files": [deb_name, app_name],
        "updater": {"signature": sig, "payload": app_name},
    }


def stage_macos(version: str, out: Path, target_triple: str) -> dict:
    release = ROOT / "src-tauri" / "target" / target_triple / "release"
    bundle = release / "bundle"
    app = one("*.app", bundle / "macos")
    if not app.is_dir():
        raise SystemExit(f"error: expected an .app bundle, got {app}")
    tar_gz = one("*.app.tar.gz", bundle / "macos")
    sig = read_sig(Path(str(tar_gz) + ".sig"))
    dmg = one("*.dmg", bundle / "dmg")

    zip_name = f"RebellPack-Studio-{version}-macos-universal.zip"
    dmg_name = f"RebellPack-Studio-{version}-macos-universal.dmg"
    tar_name = f"RebellPack-Studio-{version}-macos-universal.app.tar.gz"
    # ditto keeps symlinks and permissions inside .app frameworks (zipfile would flatten them).
    subprocess.run(
        ["ditto", "-c", "-k", "--sequesterRsrc", "--keepParent", str(app), str(out / zip_name)],
        check=True,
    )
    shutil.copy2(dmg, out / dmg_name)
    shutil.copy2(tar_gz, out / tar_name)
    return {
        "files": [dmg_name, zip_name, tar_name],
        "updater": {"signature": sig, "payload": tar_name},
    }


def cmd_stage(args: argparse.Namespace) -> int:
    version, tag = version_and_tag(args)
    out = Path(args.out)
    if not out.is_absolute():
        out = ROOT / out
    clean_out(out)
    if args.platform == "windows":
        meta = stage_windows(version, out)
    elif args.platform == "linux":
        meta = stage_linux(version, out)
    else:
        meta = stage_macos(version, out, args.mac_target or "universal-apple-darwin")
    for name in meta["files"]:
        f = out / name
        if not f.is_file() or f.stat().st_size < 1024:
            raise SystemExit(f"error: staged file missing or too small: {f}")
    meta["platform"] = args.platform
    meta["version"] = version
    meta["tag"] = tag
    (out / f"stage-{args.platform}.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    print(f"staged {args.platform} for {version}:")
    for name in meta["files"]:
        print(f"  {name}  {human_size((out / name).stat().st_size)}")
    return 0


def short_notes(body: str) -> str:
    lines: list[str] = []
    for line in body.splitlines():
        if line.startswith("#"):
            if lines:
                break
            lines.append(line.lstrip("# ").strip())
        elif line.strip():
            lines.append(line.strip())
        if sum(len(x) for x in lines) > 600:
            break
    return "\n".join(lines)[:900]


def cmd_assemble(args: argparse.Namespace) -> int:
    version, tag = version_and_tag(args)
    out = Path(args.out)
    if not out.is_absolute():
        out = ROOT / out
    metas: dict[str, dict] = {}
    for platform in PLATFORMS:
        stage_file = out / f"stage-{platform}.json"
        if not stage_file.is_file():
            if args.allow_missing:
                print(f"warning: no stage for {platform} — that platform will be left out of latest.json")
                continue
            raise SystemExit(f"error: missing stage for {platform} ({stage_file}); build it first")
        metas[platform] = json.loads(stage_file.read_text(encoding="utf-8"))

    deliverables: list[Path] = []
    platforms: dict[str, dict] = {}
    repo = args.repo
    for platform in PLATFORMS:
        meta = metas.get(platform)
        if not meta:
            continue
        for name in meta["files"]:
            f = out / name
            if not f.is_file():
                raise SystemExit(f"error: staged file disappeared: {f}")
            deliverables.append(f)
        up = meta["updater"]
        url = f"https://github.com/{repo}/releases/download/{tag}/{up['payload']}"
        for key in UPDATER_KEYS[platform]:
            platforms[key] = {"signature": up["signature"], "url": url}

    notes_path = ROOT / "docs" / f"release-notes-{tag}.md"
    body = notes_path.read_text(encoding="utf-8").strip() if notes_path.is_file() else f"RebellPack Studio {version}"
    manifest = {
        "version": version,
        "notes": short_notes(body),
        "pub_date": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "platforms": platforms,
    }
    latest = out / "latest.json"
    latest.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    sums = [(f.name, sha256(f)) for f in deliverables]
    sums.append(("latest.json", sha256(latest)))
    (out / "SHA256SUMS.txt").write_text("".join(f"{digest} *{name}\n" for name, digest in sums), encoding="utf-8")

    body_lines = [
        body.rstrip(),
        "",
        "## Downloads",
        "",
        "| Platform | File | What it is |",
        "| --- | --- | --- |",
    ]
    what = {
        "-x64-setup.exe": "Windows installer (auto-updates)",
        "-windows-x64-portable.zip": "Windows portable build (unzip and run; no auto-update)",
        "-linux-x64.deb": "Linux package (Debian/Ubuntu: `sudo apt install ./<file>`)",
        "-linux-x64.AppImage": "Linux AppImage (single file, updates itself in place)",
        "-macos-universal.dmg": "macOS disk image, universal (Apple Silicon + Intel)",
        "-macos-universal.zip": "macOS `.app` zipped",
        "-macos-universal.app.tar.gz": "macOS updater payload",
    }
    plat_of = {"windows": "Windows x64", "linux": "Linux x64", "macos": "macOS universal"}
    for platform in PLATFORMS:
        if platform in metas:
            for name in metas[platform]["files"]:
                desc = next((v for k, v in what.items() if name.endswith(k)), "")
                body_lines.append(f"| {plat_of[platform]} | `{name}` | {desc} |")
    body_lines += [
        "",
        "> **Unsigned builds.** Binaries are not code-signed (macOS builds are ad-hoc signed only). Windows SmartScreen",
        "> and macOS Gatekeeper will warn on first launch — see `docs/INSTALL.md` in the repository for the exact steps.",
        "",
        "## Build checksums",
        "",
        "| File | Size | SHA-256 |",
        "| --- | --- | --- |",
    ]
    for f in deliverables:
        body_lines.append(f"| `{f.name}` | {human_size(f.stat().st_size)} | `{sha256(f)}` |")
    body_lines += [
        "",
        f"Updater manifest: `latest.json` (version `{version}`, endpoint `releases/latest/download/latest.json`, "
        f"platforms: {', '.join(sorted(platforms))}).",
        "",
    ]
    (out / "release-body.md").write_text("\n".join(body_lines), encoding="utf-8")

    for platform in metas:
        (out / f"stage-{platform}.json").unlink()

    print(f"assembled RebellPack Studio {version} into {out}")
    for f in deliverables:
        print(f"  {f.name}  {human_size(f.stat().st_size)}  {sha256(f)}")
    print(f"  latest.json  platforms: {', '.join(sorted(platforms))}")
    return 0


def main() -> int:
    # --tag / --repo / --out are accepted both before and after the sub-command
    # (e.g. `package_release.py --out x stage --platform linux` and
    #  `package_release.py stage --platform linux --out x` are equivalent).
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--tag", default=argparse.SUPPRESS, help="release tag, e.g. v2.1.2")
    common.add_argument("--repo", default=argparse.SUPPRESS, help="GitHub owner/name")
    common.add_argument("--out", default=argparse.SUPPRESS, help="artifact folder (default: release-assets)")

    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--tag", default=os.environ.get("GITHUB_REF_NAME", ""), help="release tag, e.g. v2.1.2")
    parser.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", DEFAULT_REPO), help="GitHub owner/name")
    parser.add_argument("--out", default="release-assets", help="artifact folder (default: release-assets)")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_stage = sub.add_parser("stage", parents=[common], help="stage one platform's deliverables after `tauri build`")
    p_stage.add_argument("--platform", required=True, choices=PLATFORMS)
    p_stage.add_argument("--mac-target", default="universal-apple-darwin", help="macOS cargo target dir (default universal)")
    p_stage.set_defaults(func=cmd_stage)

    p_assemble = sub.add_parser("assemble", parents=[common], help="write latest.json, checksums and release body from all stages")
    p_assemble.add_argument("--allow-missing", action="store_true", help="assemble with whatever platforms were staged")
    p_assemble.set_defaults(func=cmd_assemble)

    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
