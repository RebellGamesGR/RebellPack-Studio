# RebellPack Studio v2.0.0

The first public release — a complete Tauri 2 / Rust rebuild of the RebellPack Studio toolkit for Minecraft resource
packs. One desktop window replaces the collection of Python helper scripts: migrate, validate, repair, browse, edit and
export, with every destructive action backed up first.

## Downloads

| File | Size | SHA-256 |
| --- | --- | --- |
| `RebellPack-Studio-2.0.0-x64-setup.exe` (Windows installer, per-user) | 1.5 MB | `c5b820a3ba429499adc607d853795c3b4c05d7f8eca77d5860e3afa38edcdb46` |
| `RebellPack-Studio-2.0.0-windows-x64-portable.zip` (unzip & run) | 1.8 MB | `d3d72c6c819f2cea72a24f467dd2ecc493a8ad6f33cd9d236e0d9e27f6c585ab` |

Windows 10/11 x64, Microsoft Edge WebView2 runtime (preinstalled on Windows 11). The binaries are not code-signed —
SmartScreen may ask you to confirm with **More info → Run anyway**.

## Highlights

- **Migrate 1.12 → 26.x** with folder reorganisation, block/item/entity rename maps, cross-folder moves, mob-prefixed
  entity textures, deterministic tie-breaking, an unresolved-file report, a ZIP and a migration report. On a real
  1.68k-file 1.12 pack: 1,255 copied, 1,104 mapped, 151 unresolved, 424 skipped.
- **Validator** — `pack.mcmeta`, full PNG decode of every texture, JSON / `.mcmeta` parsing, path naming, pack-root
  files, panorama cubemap checks, with filterable results.
- **Diff & Repair** — asset diff between two packs, one-click repair (mismatched panorama sides, legacy `models/` and
  `blockstates/`, unicode font pages) with an automatic timestamped backup ZIP, Blockbench detection and launch.
- **Texture Browser** — thumbnail grid of every PNG, pixel-crisp preview, dimensions and sizes, search, reveal in
  Explorer, nearest-neighbour resize of one texture or the whole pack with GUI sheets, font pages and `pack.png`
  protected.
- **Model JSON Editor** — validation, single-file texture path remapping and backup + batch remap of all models.
- **Pack Inspector** — searchable table of every file with PNG dimensions, JSON element/texture counts, animation
  frame times and `.properties` line counts.
- **GUI Checker & Sheet Slicer** — compare GUI sheets against vanilla 26.4.1 reference sizes and slice a sheet into
  `rNN_cNN.png` tiles with a grid overlay.
- **Backup Manager** — list backups beside the pack and restore one into a new folder.
- **Template Pack Creator** — starter packs at 16–256 px.
- **Clean ZIP export**, dark/light themes, activity log, shared settings with the Python studio.

## Under the hood

- Tauri 2.13, React 19.3 + TypeScript 5.9 + Vite 7.3, Rust backend (21 modules) with embedded reference data.
- 7 Rust tests (`cargo test`), including a real-pack migration check against a fresh run of the original Python
  migration and a full migrate → validate → export → repair → backup/restore round trip.
- MIT licensed. Not an official Minecraft product; not associated with Mojang or Microsoft.

Full documentation, screenshots and build instructions: see the [README](https://github.com/RebellGamesGR/RebellPack-Studio#readme).
