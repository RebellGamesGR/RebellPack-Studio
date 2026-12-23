# RebellPack Studio v3.0.0-beta.10 — BETA

The visual model editor now shows the real shape of a model, not always a cube.

## Why every model looked like a cube

- Modern block models keep their geometry in a parent file: `block/oak_stairs.json` inherits from `block/stairs`, doors
  from `block/door_bottom_left` (and friends), `cube_all` from `cube`. The Visual tab only read the `elements` of the
  opened file, so any model without its own geometry fell back to a full-cube preview.

## What changed

- The visual preview follows the `parent` chain (your pack first, then the vanilla 26.4 client jar), merges texture
  variables with the child's definitions winning, and renders the inherited elements when the file defines none. Cubes
  a file owns still take priority and remain editable; the panel notes where geometry came from, e.g.
  "Geometry is inherited from block/stairs (2 element(s))", and lists inherited texture variables.
- Item sprites (`item/oak_door`, parent `builtin/generated`, `layer0` textures) are drawn as a flat 2D image instead of
  a cube.

## Verified on the installed build

- `block/oak_stairs.json` → the two-step oak stair shape; `block/oak_door_bottom_left.json` → the thin door panel;
  `block/oak_planks.json` → the plank cube; `item/oak_door.json` → the flat door sprite.

## Notes

- Pre-release: stable stays on v2.3.0; beta.9 is superseded by this build.
