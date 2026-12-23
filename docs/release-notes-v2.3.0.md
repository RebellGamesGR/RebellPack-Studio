# RebellPack Studio v2.3.0

The studio no longer carries any resource pack's data inside it. Everything embedded is vanilla Minecraft
reference data now, and the migration targets the official 26.4 client's own asset list — so the app works on
any pack you select, not on one specific pack's layout.

## What changed

- **Migration target table is the real vanilla manifest.** The old table was a listing of the RebellCraft pack's
  migrated folder: 914 of its 5,146 entries were that pack's files (an `optifine/ctm` tree, custom GUI sprites,
  `item/custom/...`) and 7,553 vanilla assets were missing. The replacement, `vanilla_26_4_paths.json`, is every file
  in Mojang's official 26.4 client jar under `assets/minecraft/` — 11,785 paths.
- **`pack.mcmeta` / `pack.png`** are handled by the migration code, not by the target table.
- **New guard test** fails the build if a pack-specific path (outside `assets/minecraft/`, `/optifine/`, `/custom/`)
  or a non-vanilla GUI reference key ever appears in the embedded data.
- The rename maps and GUI reference sizes were already vanilla-only (all 572 GUI reference sizes match the real jar
  pixel for pixel) and are unchanged.
- The Python studio tools carry the same table and loading change.

## Result on the 1.12 pack

Mapped 1135, unresolved 120 (was 1136 / 119), collisions 26, 1229 files — with one mis-mapping fixed: the legacy
`textures/gui/icons.png` used to be written to the pack's `optifine/textures/icons.png` because the old target table
contained that pack path and the two share a file name; it now stays at `textures/gui/icons.png`. Legacy GUI sheets
that vanilla 26.4.1 no longer has (`gui/demo_background.png`, `gui/icons.png`, `gui/options_background.png`, ...) are
reported unresolved and kept on their original paths.

## Notes

- Installed 2.1.x / 2.2.x copies update themselves to 2.3.0 through the in-app updater.
- v2.0.0 predates the updater and must be replaced once by installing a current setup.
