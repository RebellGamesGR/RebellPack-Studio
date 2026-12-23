# RebellPack Studio v3.0.0-beta.9 — BETA

Model Editor and Live Preview now work on modern packs that ship no `assets/minecraft/models` folder — which is every
migrated 1.12 pack.

## Model Editor

- The model list now shows **your pack's models plus all 4,267 vanilla 26.4 models** (tagged `vanilla`).
- Open any model — pack or vanilla — in the Visual / JSON editor. Vanilla models get a `vanilla` badge and **Save
  writes a copy into your pack** (`assets/minecraft/models/<path>`), turning it into an override.
- A **New** row above the list creates a fresh model JSON (a `cube_all` template) in your pack.
- Vanilla models need the downloaded client jar (~40 MB); if it's missing the sidebar offers **Download vanilla** —
  one click, straight from Mojang's official files.

## Live Preview

- Lists pack models and vanilla 26.4 models together; a vanilla model is resolved through the pack first, then the
  client jar, so its textures show whatever your pack overrides and vanilla for the rest.
- Shows the same one-click vanilla download prompt if the jar isn't there yet.

## Verified on a pack without a models folder

- 4,267 models listed, download prompt → jar downloaded, `block/oak_planks.json` opened in the visual editor with the
  cube rendered, Save created the pack override and removed the vanilla badge, New created and opened
  `block/test_model.json`, Live Preview rendered the vanilla model as a block cube.

## Notes

- Pre-release: stable stays on v2.3.0; beta.8 is superseded by this build.
