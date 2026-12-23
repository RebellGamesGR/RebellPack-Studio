# RebellPack Studio v3.0.0-beta.11 — BETA

Making the visual model editor easier for people who don't want to think in JSON.

## Texture picker

- Each texture variable gets a **Pick** button (the little image icon): a searchable list of your pack's textures plus
  vanilla's, with thumbnails and pack / vanilla badges. Click one and the variable's path is filled in — no typing
  `block/oak_planks` from memory.

## Add part presets

- Next to "+ Cube" there is now an **Add part** row: Slab ↓, Slab ↑, Stairs (the two-cube vanilla stair shape), Door
  (a 3 px panel), Post (fence post) and Plant (two crossed 45° planes, the vanilla cross layout). Each preset takes
  the first available texture variable for its faces.

## Copy parent shape · Open parent

- When a model's geometry is inherited (stairs, doors, cube_all …) two buttons appear in the Elements panel:
  **Copy parent shape** copies the parent's cubes into your model so you can edit them, and **Open parent** jumps to
  the parent model in the editor.

## Face helpers

- A **Set all 6 faces to** dropdown + Apply, and a thumbnail of the chosen texture on each face row.

## Verified on the installed build

- `block/oak_stairs.json`: Copy parent shape produced 2 cubes, preset Door added a third; texture picker searched
  `oak_planks`, picked `block/oak_planks` with thumbnail; Apply set all faces; Open parent opened `block/stairs.json`.

## Notes

- Pre-release: stable stays on v2.3.0; beta.10 is superseded by this build.
