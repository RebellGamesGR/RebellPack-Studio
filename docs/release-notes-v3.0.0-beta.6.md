# RebellPack Studio v3.0.0-beta.6 — BETA

Three additions on top of beta.5.

## Ask on import — "What do you want to do with this pack?"

- Importing a pack (folder picker, drag-and-drop, or a dropped ZIP) now opens a dialog with the choices *Browse & edit*,
  *Migrate to 26.3*, and *Close pack*. For a pre-1.13 (1.12) pack the dialog warns about the old layout and highlights
  *Migrate to 26.3*; the migrated copy is what Export and Deploy need. Migrate jumps straight to the Workflow page.

## Unload a pack

- A small ✕ next to the pack chip closes the current pack: the summary, validation and remembered `last_pack` are
  cleared and the studio returns to "No pack selected". The import dialog's *Close pack* does the same.

## Visual model editor

- The Model Editor now has a **Visual / JSON** switch. The visual tab shows an isometric preview of the model's cubes
  with their pack (or vanilla) textures — shading per face, selected cube outlined in amber, and a full-cube preview for
  models that only inherit their parent.
- Edit through forms instead of raw JSON: texture variables (rename, path, thumbnail), elements (add cube, duplicate,
  delete, From/To coordinates, rotation axis/angle/origin, shade) and faces (on/off, texture variable, UV coordinates
  with automatic defaults, cullface). Changes are written into the JSON as you type, keep the existing Undo stack and
  Save button; a file with invalid JSON drops back to the JSON tab with a hint.

## Verified on the installed beta

- The isometric preview rendered an oak-planks cube (and a full-cube fallback for a parent-only model); adding a cube
  and editing From X → 2 updated the JSON tab (`"from": [2, 0, 0 …]`, badge Unsaved).
- The intent dialog appeared for a modern pack and for the 1.12 pack (warning + primary Migrate button); Migrate
  navigated to Workflow; ✕ unloaded the pack ("No pack selected", `last_pack` cleared).
- `pack_is_legacy`: 1.12 folder → true, migrated 26.3 folder → false.

## Notes

- Pre-release: stable stays on v2.3.0; beta.5 is superseded by this build.
