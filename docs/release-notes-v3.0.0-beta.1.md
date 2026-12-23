# RebellPack Studio v3.0.0-beta.1 — BETA

The big "editing" update: pack hygiene and refactors, a real texture editor with animation sidecars, live
previews, a vanilla asset library and one-click deploy. This is a **beta** (pre-release) build — install it
manually; stable 2.x installs are not auto-updated to pre-releases.

## New workspaces in this beta

- **Pack Hygiene** — references checker (texture / model / variable references resolved against your pack and
  vanilla 26.4), unused textures, duplicate textures, find & replace across text files with diff preview and
  backup, and rename-a-texture with automatic update of every JSON reference.
- **Texture Editor** — pencil, eraser, flood fill, eyedropper, palette swap, flip / rotate, undo, save; plus an
  animation sidebar that reads and writes `.png.mcmeta` and plays the frame strip with the real frame timings.
- **Live Preview** — model preview (parent chain resolved, cube or flat sprite rendered with your textures) and a
  GUI overlay comparing your sheet with vanilla underneath.
- **Vanilla Library** — downloads the official 26.4.1 client jar from Mojang, lets you browse all 11,785
  `assets/minecraft` paths, preview them and override any file into your pack in one click.
- **Deploy & Pack Info** — launcher detection (vanilla, Prism, Modrinth, MultiMC, GDLauncher, CurseForge),
  "Export & install" into the chosen resourcepacks folder, a pack.mcmeta editor and a pack.png icon setter.

## Also new

- Drag & drop a pack folder or a ZIP onto the window.
- Undo (Ctrl+Z) in the Model JSON editor.
- Rust test suite extended to 9 tests covering every new backend feature.

## Notes

- The stable update channel (v2.3.0) is unchanged; pre-releases are skipped by `releases/latest`.
- Windows binaries are unsigned unless code-signing secrets are configured, as before.
