<p align="center">
  <img src="app-icon.png" alt="RebellPack Studio icon" width="112" />
</p>

<h1 align="center">RebellPack Studio</h1>

<p align="center">
  A workflow-oriented toolkit for Minecraft resource packs — <strong>migrate, validate, repair, browse, edit and export</strong> without touching a single file by hand.
</p>

<p align="center">
  <a href="https://github.com/RebellGamesGR/RebellPack-Studio/releases/latest"><img src="https://img.shields.io/badge/release-v4.4.0-green" alt="Release"></a>
  <a href="https://github.com/RebellGamesGR/RebellPack-Studio/actions/workflows/ci.yml"><img src="https://github.com/RebellGamesGR/RebellPack-Studio/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20macOS-3ecf8e" alt="Platform">
  <img src="https://img.shields.io/badge/Tauri-2-24C8DB" alt="Tauri 2">
  <img src="https://img.shields.io/badge/Rust-backend-dea584" alt="Rust">
  <img src="https://img.shields.io/badge/React-19-61dafb" alt="React 19">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-8e99ad" alt="MIT License"></a>
</p>

RebellPack Studio started life as a Python/Tkinter collection of helper scripts for keeping a large custom resource pack
alive through Minecraft's resource pack format changes. Version 2 is a ground-up rebuild as a single desktop
application — **Tauri 2 + React + TypeScript** in the frontend, **Rust** for every file operation — with vanilla
reference data baked straight into the binary: the 1.12 → modern rename maps, the official 26.4 client's asset
manifest as the migration target table, and vanilla GUI texture sizes. Nothing from any resource pack is bundled —
the studio works on whatever pack the user selects.

---

## Screenshots

| Home — "What do you want to do?" | Dashboard |
| --- | --- |
| ![Home](docs/screenshots/home.png) | ![Dashboard](docs/screenshots/dashboard.png) |

| Texture browser | Texture editor |
| --- | --- |
| ![Texture browser](docs/screenshots/textures.png) | ![Texture editor](docs/screenshots/texture-editor.png) |

| Model editor — visual canvas | Pack hygiene |
| --- | --- |
| ![Model editor](docs/screenshots/model-editor.png) | ![Pack hygiene](docs/screenshots/hygiene.png) |

| Validator | GUI checker |
| --- | --- |
| ![Validator](docs/screenshots/validator.png) | ![GUI checker](docs/screenshots/gui-checker.png) |

| Workflow console | Light theme |
| --- | --- |
| ![Workflow](docs/screenshots/workflow.png) | ![Dashboard light theme](docs/screenshots/dashboard-light.png) |

| Deploy & pack info | Vanilla library |
| --- | --- |
| ![Deploy](docs/screenshots/deploy.png) | ![Vanilla library](docs/screenshots/vanilla.png) |

---

## Download & install

Grab a build from the [**Releases**](https://github.com/RebellGamesGR/RebellPack-Studio/releases) page.

> **v4.4.0 — stable, for Windows, Linux and macOS.** The first stable v4: Home & jobs, the Texture Studio, model
> export and the older migration targets (1.20.1, 1.16.5), now with **Linux x64** (`.deb`, `.AppImage`) and
> **macOS universal** (`.dmg`, `.zip`) builds in the same release. Installed v2.1.x–v3.0.0 Windows copies are offered
> this update by the in-app updater; see `docs/release-notes-v4.4.0.md` for the full notes.

| Platform | Asset | What it is |
| --- | --- | --- |
| Windows x64 | `RebellPack-Studio-4.4.0-x64-setup.exe` | Installer (per-user, no admin prompt) — **use this one for automatic updates** |
| Windows x64 | `RebellPack-Studio-4.4.0-windows-x64-portable.zip` | Portable build — unzip anywhere and run `RebellPack Studio.exe`; settings and the vanilla library stay in its `data\` folder (no automatic updates) |
| Linux x64 | `RebellPack-Studio-4.4.0-linux-x64.deb` | Debian/Ubuntu package — `sudo apt install ./<file>` |
| Linux x64 | `RebellPack-Studio-4.4.0-linux-x64.AppImage` | Single-file app — `chmod +x` and run; updates itself through the in-app updater |
| macOS 10.15+ | `RebellPack-Studio-4.4.0-macos-universal.dmg` | Universal disk image (Apple Silicon + Intel) |
| macOS 10.15+ | `RebellPack-Studio-4.4.0-macos-universal.zip` | The same `.app` zipped |

Requirements: **Windows** 10/11 x64 (Microsoft Edge WebView2 runtime — preinstalled on Windows 11 and current
Windows 10); **macOS** 10.15 or newer, universal; **Linux** x64 with WebKitGTK 4.1 (the `.deb` pulls it in, the
AppImage bundles it). No other dependencies — the app has no runtime data files and only contacts the internet to
check for updates and download the vanilla library on request.

> ### ⚠️ Unsigned builds — what to expect on first launch
>
> Release binaries are **not code-signed with a paid certificate**; macOS builds are ad-hoc signed only. The system will
> warn once — that is expected and the full click-by-click guide is in [`docs/INSTALL.md`](docs/INSTALL.md):
>
> - **Windows:** "Windows protected your PC" → **More info → Run anyway**.
> - **macOS:** "Not Opened — Apple could not verify…" → **System Settings → Privacy & Security → Open Anyway**, or
>   `xattr -dr com.apple.quarantine "/Applications/RebellPack Studio.app"`.
> - **Linux:** no warning; `.deb` via `sudo apt install ./<file>`, AppImage via `chmod +x` and run
>   (Ubuntu 22.04: `sudo apt install libfuse2`).
>
> Every release includes `SHA256SUMS.txt` — verify your download as shown in `docs/INSTALL.md`.

### Updates

Installed copies update themselves from GitHub Releases. A couple of seconds after start (and any time from the
sidebar's **Check for updates** button or the About page) the studio fetches `latest.json` from the newest release,
compares versions, shows the release notes and — on confirmation — downloads the signed update package, verifies it
with the public key embedded in the app and installs it over the current version, restarting into it. Packs and
settings are untouched, and the automatic check can be switched off in About.

- Updater manifest: `latest.json` attached to every release (`version`, `notes`, `pub_date`, `platforms` with
  `windows-x86_64`, `linux-x86_64`, `darwin-aarch64` and `darwin-x86_64` entries; the two macOS keys share the universal
  `.app.tar.gz`). Windows installer and Linux AppImage update in place; `.deb`, the portable ZIP and `.dmg` installs are
  updated by downloading a new release.
- Signing: update packages are signed with a minisign key; only the public key ships in the app. A release without a
  matching signature is refused.
- Automatic updates start with **v2.1.0**; v2.0.0 predates the updater and must be replaced by installing a 2.1.x setup once.
- Every release carries `SHA256SUMS.txt` and its checksums in the release notes body.

## What it does

- **Migrate** an old 1.12-era resource pack to the 26.x layout — or to **Minecraft 1.20.1**, **1.19.4**, **1.18.2**, **1.16.5**, or **merged into another custom pack folder** (**Another pack folder…** on the Migrate screen): the output starts as a full copy of that pack (all its files) and your pack's textures and models are layered on top — where both have the same path yours replaces the base pack's file; everything your pack does not provide (other textures, models, blockstates, sounds, item definitions …) comes from the base pack. The base pack's file list, pack format and entity texture sizes are read from that folder. Folder reorganisations (`textures/blocks` → `textures/block`,
  `textures/effect` → `textures/mob_effect`, …), block/item/entity rename maps, cross-folder moves, mob-prefixed entity
  textures, a deterministic fallback for ambiguous files, an unresolved-file report, and a clean ZIP of the result.
- **Validate** a pack: `pack.mcmeta`, full decode of every PNG, JSON / `.mcmeta` parsing, uppercase or spaced paths,
  stray files in the pack root, and panorama cubemap completeness and size consistency.
- **Repair** safely: every destructive action writes a `*_backup_YYYYMMDD_HHMMSS.zip` next to the pack first. Repair
  removes mismatched panorama sides, legacy `models/` and `blockstates/` folders, and obsolete unicode font pages.
- **Compare** two pack versions with an asset diff (added / removed files with counts).
- **Browse textures**: thumbnails and pixel-crisp previews of every PNG, dimension and size facts, search, reveal in
  Explorer, and nearest-neighbour resizing — one texture or the whole pack — while GUI sheets, font pages and
  `pack.png` are protected and copied unchanged.
- **Edit models**: JSON editor with validation, single-file texture-path remapping, and backup + batch remap of every
  model in a folder.
- **Inspect** every file in the pack: type, size, PNG dimensions, JSON element/texture counts, animation frame times,
  `.properties` line counts.
- **GUI tools**: compare GUI sheet sizes against vanilla 26.4.1 reference sizes (OK / MISMATCH / BROKEN / CUSTOM), and
  slice a GUI sheet into `rNN_cNN.png` tiles with a live grid overlay.
- **Backups**: list the backup ZIPs next to the pack and restore one into a fresh folder — the current pack is never
  overwritten.
- **Create template packs** at 16, 32, 64, 128 or 256 px with the modern `pack.mcmeta` and texture folders in place.
- **Export** a clean, installable ZIP, skipping `.DS_Store` and `__MACOSX` artifacts.
- **Blockbench** is detected automatically (PATH, Program Files, or `%LOCALAPPDATA%\Programs`) and can be launched
  from inside the studio; the download page opens if it is not installed.
- **Paint textures** in a pixel editor: pencil, eraser, flood fill, eyedropper, palette swap, flip / rotate, undo and
  save, plus an animation sidebar that edits `.png.mcmeta` (frametime, interpolate, frames) and plays the frame strip.
- **Live preview** models: resolve `parent` chains and render block cubes (top/side textures) or flat item sprites from
  your pack's textures, with pack / vanilla / missing badges per texture variable.
- **GUI overlay**: compare any GUI sheet with the official vanilla texture at the same path (opacity slider).
- **Pack hygiene**: broken-reference checker (texture, model and `#variable` references resolved against the pack and
  the vanilla 26.4 manifest), unused textures, duplicate textures, find & replace across text files with diff
  preview, and rename-a-texture with automatic JSON reference updates. Every write takes a backup ZIP first.
- **Vanilla Library**: downloads the official 26.4.1 client jar from Mojang, lets you browse all 11,785
  `assets/minecraft` paths, preview them and override any of them in your pack (with `.mcmeta` sidecars).
- **Deploy**: detects vanilla, Prism (incl. portable installs on any drive), Modrinth, MultiMC, GDLauncher and CurseForge instances and installs the exported
  ZIP into the chosen `resourcepacks` folder — or use **Locate folder…** to pick any instance/game/resourcepacks folder
  yourself (remembered between sessions). Edit `pack.mcmeta` and set the `pack.png` icon (128×128) in the same place.
- **Drag & drop** a pack folder or a ZIP onto the window; **undo** (Ctrl+Z) in the Model JSON editor.
- **Dark and light themes**, activity log, and confirmation dialogs on every destructive action.

Everything lives in one window: the sidebar switches between Dashboard, Workflow, All Tools and a dedicated workspace
for each tool, and the selected pack is shared across all of them.

## Quick start

1. Click the pack chip in the top bar and choose your resource pack folder.
2. Open **Workflow** and run **Migration** if the pack predates 1.13 (the output is written next to the source pack as
   `<name>_26.4`, with a ZIP and report).
3. Run **Validate** — fix or repair anything it flags.
4. Use **Texture Browser**, **Model Editor** and **GUI Tools** to adjust the pack; the inspector and backups are there
   when you need them.
5. Run **Export Pack** to build `<pack>_export.zip` and drop it into your `resourcepacks` folder.

The **Workflow Guide** page in the app walks through the same steps with jump links, and **About** has the quick start
on demand.

## How the migration works

For every file in the legacy pack the studio builds a set of candidate modern paths:

1. **Cross-folder overrides** for the handful of files that moved between folders (e.g.
   `entity/zombie_pigman.png` → `entity/piglin/zombified_piglin.png`, `entity/cow/cow.png` → `entity/cow/cow_temperate.png`).
2. **Directory reorganisation** (`textures/blocks/` → `textures/block/`, `textures/items/` → `textures/item/`,
   `textures/effect/` → `textures/mob_effect/`, `textures/entity/endercrystal/` → `textures/entity/end_crystal/`).
3. **Rename maps** for block, item and entity textures.
4. **Entity naming** — 1.12 `entity/<mob>/<variant>.png` maps to `entity/<mob>/<mob>_<variant>.png`.
5. **Same-file-name candidates** from the target 26.4 path list.

Candidates that actually exist in the 26.4 path list are preferred; the one sharing the longest matching folder prefix
wins. When several tie, the candidate derived directly from the legacy path (steps 1–4) is chosen, then lexicographic
order — the result is deterministic and keeps textures in their proper folder. Files with no in-scope candidate are
copied on their legacy path and listed in the migration report.

Example run on a real 1.12 pack (1,679 files):

```
source 1679 · copied 1255 · mapped 1104 · unresolved 151 · skipped 424 · collisions 26
```

`skipped` covers files that do not belong in a modern pack (legacy `models/` and `blockstates/`, unicode font pages,
panorama sides — those are rebuilt by the game or by the repair step).

## Reference

| Workspace | What it is for |
| --- | --- |
| **Home** | "What do you want to do?" job cards (Migrate / Create / Edit / Validate / Change version), current pack, open recent — guided mode hides every tool a job does not need; *Show all tools* switches to the full sidebar (advanced mode) |
| **New Pack** *(v4)* | Create a pack from an empty 26.x template, from the official vanilla 26.4.1 textures, or by cloning another pack |
| **Change Version** *(v4)* | Update a modern pack's format numbers to latest 26.x in one click, or route a legacy pack to Migrate |
| **Dashboard** | Pack health at a glance: file/PNG counts, size, errors, warnings, workflow stepper, activity log |
| **Workflow** | Guided one-window actions: migrate, validate, auto-fix, export, with console output and migration stats |
| **All Tools** | Launch pad with every workspace grouped by stage |
| **Older targets** *(v4.4–v4.5)* | Migrate a legacy 1.12 pack to the current **26.x** layout or to **1.20.1** (15) / **1.19.4** (13) / **1.18.2** (8) / **1.16.5** (6) — target-specific rename maps, path manifests and entity texture sizes built from each version's official client jar; writes that version's `pack_format` and keeps pre-26.x folders (armour layers, old paths) in place |
| **Custom pack target — merge into a base pack** *(v4.6–v4.7)* | **Another pack folder…** on the Migrate screen: pick any resource pack folder and the migration produces a **merge** — the output starts as a full copy of that base pack (every file it ships), then your pack's files are renamed onto the base pack's paths and layered on top (same path → yours wins; UV-incompatible textures leave the base pack's texture in place). Its `assets/minecraft` file list is the manifest, its `pack.mcmeta` (format, overlays, other keys) is kept with your description, its entity texture sizes drive the UV check, and the rename maps are projected onto the files it actually ships. Output defaults to `<pack>_<base folder name>`; the report records `mode: merge into base pack` and the base file count |
| **Workflow** | Guided one-window actions inside the Migrate job (target version chips → migration → 26.x health check → validate → export) |
| **Validator** | Full pack health checks with filterable issues (All / Errors / Warnings / Passed) |
| **Vanilla Library** | Downloaded 26.4.1 client jar: browse all vanilla assets, preview, override into the pack |
| **Deploy & Pack Info** | Launcher detection + "Export & install" into resourcepacks, `pack.mcmeta` editor, `pack.png` icon setter |
| **Texture Browser** | Searchable PNG grid with category chips (Items, Blocks, Entity, Armor, GUI/HUD, …), **anim** badge on animated textures, Ctrl-click multi-select + **Export ZIP** (sidecars included), right-click menu (open in editor / new window / external editor / export copy / reveal / copy path / delete), **New texture** & **Import image** dialogs, single and batch resize |
| **Texture Editor** | Studio tools: **tabs** + **Reference** colour-picking pane, Select & **Magic Wand** (tolerance, global), Copy/Cut/Paste, **Line / Rect / Ellipse**, **Adjust** (hue/saturation/lightness/brightness/contrast live preview) + invert/desaturate/grayscale, **Mirror X/Y**, **Grid**, **Tiles** preview, **Stamp** (clone-brush placement of the copied selection, T), **Dither** (50% checkerboard fill in the current colour) and **Outline** (1-pixel border around opaque pixels), keyboard shortcuts (B E G I M W L R O T, Ctrl+Z/A/D/C/X/V/S), hex input + RGB hover readout + **recent colours**; **animation builder** (frame time, interpolate, frame timeline with reorder/duplicate/skip, per-frame time, real-speed preview, loop length) |
| **Pack Hygiene** | Reference checker, unused textures, duplicates, find & replace with diff preview, rename texture with reference update |
| **Model Editor** | Visual 3D editor with inherited-geometry preview, drag/resize handles, presets, categorised texture picker (Items / Blocks / Entity / GUI …), vanilla models and item definitions; category chips (Blocks / Items / Item definitions), Ctrl-click multi-select + **Export ZIP**, **Export model + textures…** bundle, **Open in Blockbench**, duplicate / rename / copy JSON from the list, per-face quick cycle buttons + All on/off, right-click menu, **Gallery** templates and **Import JSON** — plus raw JSON and bulk remap |
| **Inspector** | Searchable file table with metadata; double-click opens the file |
| **GUI Tools** | GUI Checker, Overlay Compare (pack sheet drawn over vanilla with an opacity slider) and GUI Sheet Slicer in tabs |
| **Diff & Repair** | Asset diff, one-click repair with backup, Blockbench launch |
| **Backups** | List backups beside the pack and restore to a new folder |
| **Template Pack** | Starter pack generator (name, resolution, output folder) |
| **Workflow Guide / About** | Recommended order of operations, version info, quick start |

### Where things are stored

- `%APPDATA%\RebellPackStudio\config.json` — `last_pack`, `dark_mode`, `welcome_seen`, `auto_check_updates`, `skip_version`, `custom_resourcepacks`. The studio also reads the legacy
  `%APPDATA%\RebellCraftStudio\config.json`, so the last pack selected in the Python studio carries over.
- **Portable mode**: when a `portable.txt` marker sits next to the executable (the portable ZIP ships with one), the
  studio keeps `config.json` and the vanilla library in a `data\` folder beside the exe instead — move the folder
  anywhere, including a USB stick, and your settings travel with it.
- Migrated packs: `<source>_26.4\` plus `<source>_26.4.zip` and `<source>_26.4_migration_report.txt` next to the source.
- Resized packs: `<pack>_resized_<resolution>\` next to the pack.
- Backups: `<pack>_backup_<YYYYMMDD_HHMMSS>.zip` next to the pack.
- Restored backups: `<pack>_restored_<YYYYMMDD_HHMMSS>\` next to the pack.
- GUI slices: `<sheet>_slices\rNN_cNN.png` next to the sheet.
- Exports: `<pack>_export.zip` next to the pack.
- Vanilla library: `%APPDATA%\RebellPackStudio\vanilla\client-26.4.1.jar` (downloaded on demand from Mojang) — or
  `data\vanilla\client-26.4.1.jar` in portable mode.

## Development

Requirements: Node.js 20+, npm, a Rust toolchain (`rustc`/`cargo` stable) with the MSVC build tools on Windows, and the
Tauri prerequisites for your platform.

```bash
npm install              # frontend dependencies
npm run tauri dev        # Vite on http://localhost:1420 + the Tauri window with hot reload

npm run typecheck        # tsc --noEmit
npm run test:rust        # cargo test --manifest-path src-tauri/Cargo.toml
npm run build            # typecheck + production frontend bundle
npm run tauri build      # release exe + NSIS installer under src-tauri/target/release/bundle
```

### Releasing

Releases are built and published by [`.github/workflows/release.yml`](.github/workflows/release.yml). To cut version
X.Y.Z:

1. Bump the version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json` together and add
   `docs/release-notes-vX.Y.Z.md` (used as the GitHub release body; the update dialog gets the opening lines).
2. Commit, push `main`, then tag and push the tag:

   ```bash
   git tag vX.Y.Z && git push origin vX.Y.Z
   ```

3. The workflow builds on **Windows x64, Linux x64 and macOS (universal)** in parallel. Each job runs the typecheck
   and Rust tests, then the signed bundle build with `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
   (Windows: NSIS; Linux: `.deb` + `.AppImage`; macOS: universal `.app` + `.dmg`, ad-hoc signed), stages its files with
   `scripts/package_release.py stage --platform <os>` and uploads them to a **draft** release. A final job downloads the
   drafts, runs `scripts/package_release.py assemble` to write the multi-platform `latest.json`, `SHA256SUMS.txt` and
   the release body, and publishes the release (pre-release when the tag contains a hyphen).

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs the typecheck, frontend build, Rust tests and a release
build without bundling on Windows x64, Linux x64 (ubuntu-22.04) and macOS arm64, on every push to `main` and on pull
requests.

#### Windows code signing (optional)

Release binaries are unsigned unless the repository has a code-signing certificate. To enable Authenticode signing,
buy an OV/EV code-signing certificate as a `.pfx` and add two secrets:

```bash
base64 -w0 cert.pfx | gh secret set WINDOWS_CERTIFICATE_PFX_BASE64 --repo RebellGamesGR/RebellPack-Studio
gh secret set WINDOWS_CERTIFICATE_PASSWORD --repo RebellGamesGR/RebellPack-Studio   # prompts for the value
```

The release workflow then runs `scripts/sign_windows.ps1` right after `tauri build`: it signs
`target/release/rebellpack-studio.exe` and the NSIS installer with `signtool` (SHA-256, DigiCert RFC 3161 timestamp),
then re-runs `tauri signer sign` on the installer because Authenticode changed the bytes the updater signature covers.
Without those secrets the step prints a notice and changes nothing.

Manual fallback (same result, from a machine that holds the signing key):

```bash
export TAURI_SIGNING_PRIVATE_KEY="$HOME/.tauri/rebellpack-studio.key"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="<key password>"
npm run tauri build
python scripts/package_release.py --tag vX.Y.Z
gh release create vX.Y.Z --title "RebellPack Studio vX.Y.Z" --notes-file release-assets/release-body.md \
  release-assets/RebellPack-Studio-X.Y.Z-x64-setup.exe \
  release-assets/RebellPack-Studio-X.Y.Z-windows-x64-portable.zip \
  release-assets/latest.json release-assets/SHA256SUMS.txt
```

`package_release.py` reads the version from `tauri.conf.json`, refuses a mismatched tag, builds the portable ZIP from
`packaging/portable-README.txt` (exe + README.txt + LICENSE + `portable.txt` marker for portable mode) and writes `latest.json` whose
`platforms.windows-x86_64.signature` is the installer's `.sig` and whose `url` points at that release's installer
asset. The running app polls `https://github.com/RebellGamesGR/RebellPack-Studio/releases/latest/download/latest.json`.
The signing private key and password live only in the repository secrets (`gh secret set`) and on the release
manager's machine — never in git; losing the key means shipped installs can no longer be updated.

The Rust test suite (9 tests) covers:

- migrate → validate → export → repair → backup/restore round trip on a synthetic pack,
- validator findings: corrupt PNG, invalid JSON, stray root files, incomplete and mismatched panorama,
- repair: panorama removal, legacy folders, unicode font pages, backup ZIP contents, restored state,
- GUI checker classification (OK / MISMATCH / BROKEN / CUSTOM) against real reference entries,
- inspector, template creator, pack diff, texture listing/loading and resize protection,
- model JSON validate / remap / batch remap with backup and broken-file accounting,
- v3 hygiene: reference checker (texture / model / variable), unused and duplicate textures, find & replace dry-run
  and apply with backup, texture rename updating model JSON, animation sidecars, pack.mcmeta + icon setter, model
  preview resolution, deploy into resourcepacks and ZIP unpack,
- `real_pack_migration_matches_python_baseline` — migrates the real 1.12 pack and checks the exact part counts against a
  fresh run of the original Python migration, determinism, spot-check destinations and a zero-error validation pass.

### Project structure

```
src/                      React frontend
  api.ts                  typed invoke wrappers + native dialog helpers
  store.tsx               studio context: config, pack, summary, validation, log, confirm, toast
  components/             Icon, Modal, LogPanel, Stepper, Overlays (confirm, toast, welcome)
  pages/                  Dashboard, Workflow, Tools, Validate, Textures, TextureEditor, Models, Preview,
                          Hygiene, Inspector, GuiTools (checker + slicer), Repair, Backups, Vanilla, Deploy,
                          Template, Guide, About
  styles.css              theme tokens (dark/light) + all styling
src-tauri/
  src/lib.rs              module list and Tauri command registration
  src/main.rs             entry point
  src/commands.rs         #[tauri::command] wrappers exposed to the frontend
  src/migrate.rs          migration engine (candidate paths, rename maps, report, ZIP)
  src/validate.rs         validator
  src/repair.rs           backup + one-click repair
  src/export.rs           clean ZIP export
  src/backup.rs           backup listing and restore-to-new-folder
  src/diff.rs             asset diff between packs
  src/inspect.rs          pack inspector scan
  src/gui.rs              GUI checker
  src/model.rs            model JSON validation, remap, batch remap
  src/texture.rs          texture listing/loading, nearest-neighbour resize
  src/template.rs         template pack creator
  src/blockbench.rs       Blockbench detection/launch, open file/folder/URL
  src/pngutil.rs          PNG header dims, full decode verify, RGBA8 decode/encode, resize
  src/ziputil.rs          zip directory / extract / list entries
  src/config.rs           shared config file
  src/data.rs             embedded vanilla reference data (rename maps, asset manifest, GUI sizes)
  src/tests.rs            Rust test suite
  data/                   rename_maps.json, vanilla_26_4_paths.json, gui_reference_sizes.json — vanilla only, no pack files
docs/screenshots/         screenshots used in this README
  src/hygiene.rs         reference checker, unused/duplicates, find & replace, rename with refs
  src/anim.rs            .png.mcmeta animation sidecar read/write
  src/vanilla.rs         official client jar download + asset listing + override into pack
  src/launchers.rs       launcher detection, deploy into resourcepacks, ZIP unpack
  src/packmeta.rs        pack.mcmeta editor + 128x128 pack.png icon setter
  src/preview.rs         model parent-chain / texture resolution for the previewer
docs/release-notes-v*.md  release bodies (also read by scripts/package_release.py)
scripts/package_release.py  stages installer/portable ZIP/latest.json/release body from a build
scripts/sign_windows.ps1  optional Authenticode signing (no-op without the certificate secrets)
packaging/portable-README.txt  README dropped into the portable ZIP ({{VERSION}} placeholder)
.github/workflows/        ci.yml (typecheck + tests), release.yml (signed build + release on v* tags)
```

The reference JSON files under `src-tauri/data/` are the shared source of truth with the original Python studio
(`RebellPack/tools/`), so the two implementations cannot drift apart. They contain vanilla Minecraft data only:
rename maps come from the 1.12 → modern vanilla renames, `vanilla_26_4_paths.json` is the list of every file inside
Mojang's official 26.4 client jar under `assets/minecraft/` (11,785 entries), and `gui_reference_sizes.json` holds the
pixel dimensions of the vanilla GUI textures. A test (`embedded_reference_data_is_vanilla_only`) fails the build if a
pack-specific path ever sneaks back in.

## Design notes

- **Safety first.** Repair, auto-fix, batch remap and restore never overwrite existing work: they create a timestamped
  backup ZIP or write to a new sibling folder, and the UI asks for confirmation before any destructive step.
- **No hidden state.** The studio only changes files inside the pack you selected, its sibling output folders, and its
  own config file.
- **Offline and self-contained.** Reference data is compiled into the executable. The only network call is the
  update check on installed builds, which can be switched off in About.
- **PNG handling** is done in Rust with the `png` crate: IHDR header reads for fast dimension listing, full decode for
  validation, RGBA normalisation for resizing, and round-trip encoding for GUI tiles.
- **ZIP handling** uses forward-slash entries on every platform.

## Limitations and roadmap

- Migration targets: the current 26.x layout plus **1.20.1**, **1.19.4**, **1.18.2** and **1.16.5** (profiles built from
  each version's official client jar by `scripts/build_target_profiles.py`), or **merged into any custom pack folder** via Another pack folder… (the output is a copy of that base pack with your files layered on top). Older 1.8-era targets are not offered.
  Sounds, languages, fonts, shaders and colormaps are not editable yet.
- The Vanilla Library download and the update check are the only features that use the network (both optional).
  Model previews resolve parent chains from the vanilla jar only once it has been downloaded; without it, parents
  fall back to heuristic cube detection.
- Windows x64 is the tested platform. Since v4.4.0-beta.2 the release workflow also publishes **Linux x64** and
  **macOS universal** builds; every release runs the typecheck and Rust tests on all three runners, but the Linux and
  macOS GUIs have not yet had a full manual run-through on physical machines.
- Release binaries are unsigned unless the optional Authenticode secrets are configured (macOS: ad-hoc signed only);
  updater packages are always signed with the updater key (integrity of updates). First-launch steps for every platform
  are in `docs/INSTALL.md`.
- Automatic in-place updates apply to the Windows installer and the Linux AppImage (macOS `.app` entries exist in
  `latest.json` but are not field-tested yet); the portable ZIP, `.deb` and `.dmg` installs are updated by downloading a
  new release.
- The screen colour picker ("Pick from screen" in the Texture Editor) is Windows-only; eyedropper and hex input work
  everywhere.
- The studio targets modern Minecraft resource pack layouts (formats 97–104, i.e. 26.x) and the 1.12 legacy layout that
  the rename maps cover.

## Credits and licence

Built by [RebellCraft](https://github.com/RebellGamesGR) for maintaining the RebellCraft network resource pack. Uses
[Tauri](https://tauri.app), [React](https://react.dev), [Vite](https://vite.dev) and the Rust crates `zip`, `png`,
`serde`, `walkdir`, `chrono` and `base64`.

Licensed under the [MIT License](LICENSE).

Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft. "Minecraft" is a trademark
of Mojang Synergies AB.
