# RebellPack Studio v2.2.0

Migration quality release: the rename maps were audited file by file against the real vanilla 26.4.1
client (11,785 assets) and 32 more of the old 1.12 pack's textures now land on their modern
counterparts. CI also builds on Linux and macOS now, and the release pipeline can optionally
Authenticode-sign the binaries.

## What's new

- **More files migrated, wrong targets corrected.** Dyes pointed at interim 1.13 names (`cactus_green`,
  `rose_red`, …) and now map to the modern `*_dye` items. New mappings cover `dirt_path`, `smooth_stone_slab_side`,
  `elytra_broken`, `arrow_tipped`, `illusioner`, `sheep_wool`, `armorstand`, villager / zombie villager
  professions and `shulker_light_gray`; armour `models/armor/*_layer_1|2` moves to the equipment textures
  (`entity/equipment/humanoid` / `humanoid_leggings`); animated `*.png.mcmeta` sidecars follow their PNG's
  rename (`nether_portal`, `prismarine`, `fire_0/1`).
- Real 1.12 pack result: **mapped 1136 (was 1104), unresolved 119 (was 151)**, same 26 duplicate-destination
  groups and the same 1229 files in the output, validating with 0 errors / 0 warnings.
- **CI on three platforms:** Windows x64, Linux x64 (ubuntu-22.04) and macOS arm64 run the typecheck, the
  frontend build, `cargo test` and a release build without bundling.
- **Optional code signing:** setting `WINDOWS_CERTIFICATE_PFX_BASE64` and `WINDOWS_CERTIFICATE_PASSWORD`
  repository secrets makes the release workflow Authenticode-sign the app and installer; without them the
  build is unsigned exactly as before.
- The Python studio's `tools/migrate_pack.py` and `tools/rename_maps.json` carry the same map and
  `.png.mcmeta` change.

## Notes

- Installed 2.1.x copies update themselves to 2.2.0 through the in-app updater.
- v2.0.0 predates the updater and must be replaced once by installing a 2.1.x/2.2.0 setup.
- The portable ZIP is not self-updating.
