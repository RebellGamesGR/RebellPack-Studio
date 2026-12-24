# RebellPack Studio v4.4.0-beta.2 — Linux and macOS builds, older migration targets, installation guide

## Linux and macOS builds

The studio now ships for **Windows x64, Linux x64 and macOS (universal, Apple Silicon + Intel)** from the same release:

- **Windows** — NSIS installer (auto-updates) and the portable ZIP, unchanged.
- **Linux** — `.deb` package and a single-file `.AppImage` (the AppImage updates itself through the in-app updater).
- **macOS** — universal `.dmg` and a zipped `.app` (ad-hoc signed so Apple Silicon will launch it).

Each platform is built and tested on its own GitHub runner (typecheck, Rust test suite, bundle build) and the release
is assembled once from all three.

### Unsigned builds — read before installing

Binaries are **not signed with a paid certificate** (macOS builds are ad-hoc signed only). Windows SmartScreen and
macOS Gatekeeper will warn on first launch — the exact click-by-click steps for every platform are in
[`docs/INSTALL.md`](https://github.com/RebellGamesGR/RebellPack-Studio/blob/main/docs/INSTALL.md):

- Windows: "Windows protected your PC" → **More info** → **Run anyway**.
- macOS: dismiss the warning, then **System Settings → Privacy & Security → Open Anyway**; or
  `xattr -dr com.apple.quarantine "/Applications/RebellPack Studio.app"`.
- Linux: no warning; `.deb` via `sudo apt install ./<file>`, AppImage via `chmod +x` and run.

## Older migration targets (from v4.4.0-beta.1)

A legacy 1.12 pack can now be migrated to **Minecraft 1.20.1** or **1.16.5** as well as the current 26.x layout.
Each older target carries its own data, built from that version's official client jar — asset paths, entity texture
sizes for the UV fit check — and 1.12 rename maps projected onto that version (96 % coverage for both targets). Older
targets keep pre-26.x folders (armour layers stay in `textures/models/armor/`), write that version's `pack_format`
(15 / 6) and leave out textures that do not fit the version's mob models. Pick the target in the **Target version**
chips on the Migrate screen.

## Cross-platform fixes and polish

- Fixed a test that hard-coded Windows backslashes (it failed on Linux/macOS CI); the suite is green on all three.
- Blockbench discovery knows the macOS (`/Applications/Blockbench.app`) and Linux (`/usr/bin`, `/usr/local/bin`,
  `/opt`, `~/.local/bin`, snap and Flatpak) locations.
- Launcher detection finds PrismLauncher installed through Flatpak on Linux.
- The screen colour picker explains clearly on macOS/Linux that it is Windows-only (eyedropper and hex input still
  work there).
- The release pipeline was rewritten: one build job per operating system uploads to a draft release, and a final job
  assembles `latest.json` with **windows-x86_64, linux-x86_64, darwin-aarch64 and darwin-x86_64** entries, the
  checksums and the release notes.

## Still in beta

v4.x remains a pre-release: the stable channel and the automatic update offered to v3.0.0 installations stay at
**v3.0.0** until a stable v4 is promoted. Linux and macOS builds compile and pass tests in CI; they have not yet had a
manual run on physical Linux/macOS machines — please report anything odd.
