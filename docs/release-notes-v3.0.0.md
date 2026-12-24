# RebellPack Studio v3.0.0

The **editing release** — and the first stable v3. Everything already in v2.3.0 (migration, validation, repair,
textures, templates, backups, inspector, Blockbench) is still here, and v3 adds a real pixel editor, a visual
model editor, pack hygiene, a vanilla library, one-click deploy and a truly portable build.

This page summarises what changed since v2.3.0. The full per-beta history is in `CHANGELOG.md`.

## Editing

- **Texture Editor** — pixel painting with pencil, eraser, fill and eyedropper, swap-palette, flip and rotate,
  multi-step undo, zoom, live palette; a `.png.mcmeta` animation editor with JSON sidecar save and a strip preview.
  Reachable in one click from the Texture Browser (**Paint in editor**).
- **Model Editor is visual** — isometric canvas with drag-to-move, drag-to-resize face handles, Shift-lift, rotation,
  zoom and single-step undo. It follows `parent` chains (stairs, doors, slabs render as themselves), paints the real
  textures, and edits textures, elements, rotation, faces and UVs back into the JSON; a JSON tab is still one click
  away.
- **Easier modelling** — named presets (cube, slab up/down, stairs, door, post, plant), *Copy parent shape*,
  *Open parent*, *Set all 6 faces to*, per-face thumbnails, and a searchable texture picker with 20 px previews.
- **Vanilla models and item definitions without a models folder** — every modern pack can browse all 4,267 vanilla
  26.4 models and 1,686 item definitions (tagged `vanilla`); saving one writes an override into the pack, and *New*
  starts from a template.
- **Pack Hygiene** — reference checker (every JSON texture/model reference validated against the pack and vanilla),
  unused texture finder, duplicate finder, find & replace with diff preview, and reference-aware texture rename.
- **GUI Tools** — GUI Checker against 572 vanilla 26.4.1 reference sizes, **Overlay Compare** (your sheet drawn over
  the vanilla sheet with an opacity slider) and a GUI Sheet Slicer.
- **Vanilla Library** — download the official 26.4.1 client jar (about 40 MB, cached locally), browse all 11,785
  assets, preview textures, and override them straight into your pack.
- **Deploy & Pack Info** — launcher detection (official launcher, Prism, MultiMC, GDLauncher), **Locate folder…**
  with a folder picker for any instance, one-click *Export & install* into `resourcepacks`, plus `pack.mcmeta` and
  `pack.png` editors.

## Migrating old packs

- **Import intent dialog** — importing a folder, ZIP or dropped file asks what you want to do; an un-migrated 1.12
  pack is flagged and steered to **Migrate** instead of being exported as-is.
- **One-click migration** — *Run Migration* uses the selected pack directly when it is a legacy pack; output, ZIP
  and report are written beside it.
- **Broken mobs fixed** — 1.12 entity textures whose modern layout no longer matches (cow, pig, mooshroom, rabbits,
  magma cube, 15 bed sheets) are now blocked by an aspect-ratio check instead of being mapped onto the wrong size,
  and the report lists them as incompatible.
- **Post-migration health check** — validation and the reference checker run automatically on the fresh output, with
  a summary card and a collapsible list of anything missing.

## Workflow and housekeeping

- Guided Workflow console with console output and migration statistics; **unload pack** button beside the pack chip.
- **Portable mode** — drop `portable.txt` next to the executable and settings plus the vanilla library live in
  `data\` beside it (the portable ZIP ships with the marker); delete it to go back to `%APPDATA%`.
- **Security hardening** — a strict Content-Security-Policy for the webview, link opening no longer goes through
  `cmd.exe` and rejects shell metacharacters, Explorer reveal quotes its path.
- **Live Preview removed** — its model canvas duplicated the Model Editor; the GUI overlay moved into GUI Tools.
- Fresh v3 screenshots in the README.

## Installing and updating

- **Installed copies** of 2.1.x–2.3.0 (and the v3 betas) update themselves to 3.0.0 through the in-app updater.
- **Portable copies** are updated by downloading the new portable ZIP.
- Windows binaries are not Authenticode-signed, so SmartScreen may warn on first launch: **More info → Run anyway**.
  The updater packages themselves are signed with the updater key.

## Known limitations

- Windows x64 is the tested platform; CI also compiles and tests on Linux x64 and macOS arm64.
- Migration targets 1.12 → 26.x today; selecting an arbitrary older target version is not offered yet.
- Sounds, languages, fonts, shaders and colormaps are not editable yet — textures, models, item definitions, GUI
  sheets, pack metadata and animation sidecars are.

The full v4 plan (job-based home screen, context menus, categories, multi-window editors, selection and adjustment
tools, animation builder) is in `docs/ROADMAP-v4.md`.
