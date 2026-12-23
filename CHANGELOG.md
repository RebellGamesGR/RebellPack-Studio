# Changelog

All notable changes to RebellPack Studio are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [2.3.0] — 2026-12-23

### No resource pack data ships with the studio any more

- The migration target table was the migrated RebellCraft pack's own file listing: 914 of its 5,146 entries came from
  that pack (897 `optifine/ctm` paths, custom GUI sprites such as `gui/sprites/friends/*`, `item/custom/redstone_torch.png`,
  pack root files) and 7,553 real vanilla assets were missing. It is replaced by `vanilla_26_4_paths.json` — every file
  inside Mojang's official 26.4 client jar under `assets/minecraft/` (11,785 paths, taken straight from the client jar).
- `pack.mcmeta` and `pack.png` are recognised by the migration code itself instead of being target-table entries.
  `gui_reference_sizes.json` (572 vanilla GUI texture dimensions, every one verified against the real client jar) and
  `rename_maps.json` were already vanilla-only and are unchanged.
- New test `embedded_reference_data_is_vanilla_only` fails if any target path is outside `assets/minecraft/`, contains
  `/optifine/` or `/custom/`, or if a GUI reference key is not a vanilla GUI texture; the manifest must hold >11,000 paths.
- Real 1.12 pack: mapped 1135, unresolved 120 (was 1136 / 119 against the pack-polluted table), collisions 26, unique
  files 1229. The output fixes a real mis-mapping the pack data had caused: the legacy `textures/gui/icons.png` used to
  collide by file name with the pack's `optifine/textures/icons.png` in the target table and was written there; it now
  stays at `textures/gui/icons.png`. `texts/splashes.txt` maps to its real vanilla path; legacy GUI sheets no longer in
  vanilla 26.4.1 (`gui/demo_background.png`, `gui/icons.png`, `gui/options_background.png`, ...) are reported unresolved.
- The Python studio (`tools/migrate_pack.py`, `tools/vanilla_26_4_paths.json`) carries the same change.

## [2.2.0] — 2026-12-23

### Migration: rename-map audit against the vanilla 26.4.1 client

- Corrected rename targets that still pointed at interim 1.13 names: dye items now map to
  `black_dye`, `blue_dye`, `brown_dye`, `green_dye`, `red_dye`, `white_dye`, `yellow_dye` (they went to
  `ink_sac`, `lapis_lazuli`, `cocoa_beans`, `cactus_green`, `rose_red`, `bone_meal`, `dandelion_yellow`);
  `purpur_pillar` → `purpur_pillar_side`; `quartz_block_lines` → `quartz_pillar_side`; the dead
  `flower_paeonia`, `command_block`, `hopper_inside` entries that would have overwritten the pack's own
  already-modern textures are gone.
- New mappings: `grass_path_side`/`grass_path_top` → `dirt_path_side`/`dirt_path_top`,
  `stone_slab_side` → `smooth_stone_slab_side`, `broken_elytra` → `elytra_broken`,
  `projectiles/tipped_arrow` → `projectiles/arrow_tipped`, `illager/illusionist` → `illager/illusioner`,
  `sheep/sheep_fur` → `sheep/sheep_wool`, `armorstand/wood` → `armorstand/armorstand`,
  `villager/priest` → `villager/profession/cleric`, `zombie_villager/zombie_butcher` →
  `zombie_villager/profession/butcher`, `shulker/shulker_silver` → `shulker/shulker_light_gray`.
- Armour: `textures/models/armor/*_layer_1` → `textures/entity/equipment/humanoid/*`, `*_layer_2` →
  `textures/entity/equipment/humanoid_leggings/*` (all five materials plus the leather overlays).
- Animated-texture sidecars: `*.png.mcmeta` files now split as `<stem>.png.mcmeta` and map through the
  same rename entry as their PNG (`portal`, `prismarine_rough`, `fire_layer_0/1`).
- Real 1.12 pack: mapped 1104 → 1136, unresolved 151 → 119, duplicate destinations unchanged at 26,
  unique files still 1229. The Python tools (`tools/migrate_pack.py` + `tools/rename_maps.json`) carry
  the same data and code change, and the Rust test baseline was updated.

### CI and release

- `ci.yml` now runs on Windows, Linux (ubuntu-22.04) and macOS (arm64): typecheck, frontend build,
  `cargo test` and a release build without bundling on all three.
- `release.yml` gained an optional Authenticode step (`scripts/sign_windows.ps1`): with the
  `WINDOWS_CERTIFICATE_PFX_BASE64` and `WINDOWS_CERTIFICATE_PASSWORD` secrets set it signs the app
  executable and the NSIS installer with sha256 + DigiCert timestamp and refreshes the updater `.sig`;
  without them it is a no-op and binaries stay unsigned as before.

## [2.1.2] — 2026-12-23

### Added

- **CI** (`.github/workflows/ci.yml`): typecheck, frontend build and the Rust test suite run on every push to `main` and
  every pull request.
- **Tag-driven releases** (`.github/workflows/release.yml`): pushing a `vX.Y.Z` tag builds the signed installer with the
  repository secrets, packages the installer, portable ZIP, `latest.json`, `SHA256SUMS.txt` and checksummed release
  body (`scripts/package_release.py`) and publishes the GitHub release. See the README's *Releasing* section.
- The portable ZIP is now built from `packaging/portable-README.txt` (exe + README.txt + LICENSE) by the packaging
  script instead of being staged by hand.
- `repository`, `homepage`, `bugs`, `license` and `description` metadata in `package.json`; `license`, `repository`,
  `homepage` in `Cargo.toml`.

## [2.1.1] — 2026-12-23

### Added

- **Skip this version** in the update dialog. The skipped version stays quiet in the startup check and in the sidebar
  button until a newer one appears; `Check for updates` on the About page still shows it, and installing clears the skip.
  Stored as `skip_version` in the shared config file and shown (with a Clear button) on the About page.

## [2.1.0] — 2026-12-23

### Added

- **Automatic updates from GitHub Releases.** The studio now uses the Tauri updater plugin: a couple of seconds after
  start (and any time from the sidebar's **Check for updates** button or the **Updates** card on the About page) it
  fetches `latest.json` from the newest GitHub release, compares versions, shows the release notes, downloads the signed
  updater package, verifies its signature with the public key embedded in the app and installs it over the current
  version. The app restarts into the new version; packs and settings are untouched.
- **Updates settings** — the automatic check on startup can be switched off in About
  (`auto_check_updates`, stored in the shared config file).
- **Dynamic version display** — sidebar, status bar and About read the version from the running binary.
- Release assets now include the signed `*.nsis.zip` updater package and the `latest.json` manifest served by the
  updater endpoint.

### Notes

- Automatic updates start with v2.1.0. v2.0.0 was published before the updater existed and must be replaced by
  installing v2.1.0 once; every later version updates itself.
- The portable ZIP does not self-update (install the new portable build by hand).

## [2.0.0] — 2026-12-23

First public release: the Tauri v2 / Rust rewrite of the original Python/Tkinter studio, with every tool from the
Python version available in one window. See `docs/release-notes-v2.0.0.md` for the release announcement.

### Added

- **Tauri v2 desktop shell** (Windows x64 installer + portable ZIP) with React 19 + TypeScript + Vite frontend and a
  Rust backend.
- **Dashboard** — pack summary cards (files, PNG textures, pack size, errors, warnings), pack health bars, a five-step
  workflow stepper and an activity log.
- **Workflow** — one-window guided actions: migrate a legacy pack, validate, auto-fix + validate, export a clean ZIP,
  with a mono console and migration statistics.
- **Migrate Pack** — portable 1.12 → 26.x migration with folder reorganisation, rename maps, cross-folder moves,
  unresolved-file report and a clean ZIP of the result.
- **Pack Validator** — `pack.mcmeta` checks, full PNG decoding, JSON/`.mcmeta` parsing, path naming, pack-root
  cleanliness, panorama cubemap consistency, filterable issue list.
- **Diff & Repair** — asset diff between two pack versions, one-click repair (mismatched panorama sides, legacy
  `models/` and `blockstates/` folders, obsolete unicode font pages) with automatic backup ZIP, and Blockbench
  detection + launch.
- **Texture Browser** — every PNG in the pack with thumbnails, dimensions, search, pixel-crisp preview, and
  nearest-neighbour resize of one texture or the whole pack (GUI sheets, font pages and `pack.png` are protected and
  copied unchanged).
- **Model JSON Editor** — edit model JSON with live validation, remap legacy texture paths in the open file, or
  backup + remap every model in a folder.
- **Pack Inspector** — searchable table of every file with type, size, PNG dimensions and JSON / animation /
  properties metadata; double-click opens the file.
- **GUI Tools** — GUI Checker (compare GUI sheet sizes with vanilla 26.4.1 reference sizes: OK / MISMATCH / BROKEN /
  CUSTOM) and GUI Sheet Slicer (preview with grid overlay, slice into `rNN_cNN.png` tiles).
- **Backup Manager** — list the backup ZIPs next to the pack and restore one into a new folder (the current pack is
  never overwritten).
- **Template Pack Creator** — generate a starter pack at 16, 32, 64, 128 or 256 px with the 26.x `pack.mcmeta` and
  texture folders ready.
- **Dark and light themes**, persisted with the last selected pack in `%APPDATA%/RebellPackStudio/config.json` — the
  same file the Python studio used, so settings carry over.
- **Rust test suite** (`cargo test`, 7 tests) including a real-pack migration check against the Python baseline and a
  full round-trip on a synthetic pack.

### Changed

- Pack migration is deterministic: when several modern paths fit equally well, the candidate derived directly from the
  legacy path (folder reorg, rename map, mob-prefixed entity name) wins, then lexicographic order. The Python tool
  picked among tied candidates in Python `set` order, so its collision count and some destinations varied run to run.
- ZIP entries are always written with forward slashes (the Python `zipfile.write` on Windows produced backslashes for
  migrated packs).
- Reference data (`rename_maps.json`, `target_26_3_paths.json`, `gui_reference_sizes.json`) is embedded into the
  binary at compile time, so the app has no runtime data folder to lose.

[2.0.0]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v2.0.0
[2.1.0]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v2.1.0
[2.1.1]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v2.1.1
[2.1.2]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v2.1.2
[2.2.0]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v2.2.0
[2.3.0]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v2.3.0
