# RebellPack Studio v3.0.0-beta.12 — BETA

The model preview is now a canvas you can work in directly.

## Drag cubes on the preview

- **Drag a cube** → it moves along the ground plane (X/Z), snapping to 0.25 units, and the From/To boxes update.
- **Hold Shift while dragging** → the cube moves up/down instead.
- **Drag empty space** → the view rotates freely (yaw and pitch); **mouse wheel** zooms (0.4×–3×); **Reset view** returns
  to the default isometric angle.
- **Click a cube** → selects it, using hit-testing on the projected faces (the front-most face wins).

## Details

- A drag is committed as one change on mouse release — it goes through the same undo stack and Save button, so a
  misplaced drag is a single Ctrl+Z.
- Rendering uses a proper orthographic orbit camera now, so faces shade and sort correctly from any angle.
- Cubes you dragged in a vanilla model are saved into your pack like any other edit (Save writes the override).

## Verified on the installed build

- Copied the parent cube of `block/oak_planks.json`, dragged the cube on the canvas: From/To updated and the JSON tab
  reflected the new coordinates; dragging empty space rotated the view and Reset view restored it; the wheel zoomed.

## Notes

- Pre-release: stable stays on v2.3.0; beta.11 is superseded by this build.
