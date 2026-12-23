# RebellPack Studio v3.0.0-beta.2 — BETA

Fixes from the first UI-level pass over the beta. Same feature set as beta.1 — see the beta.1 notes for the full
list (Pack Hygiene, Texture Editor, Live Preview, Vanilla Library, Deploy & Pack Info).

## Fixed

- **Live Preview canvases clipped**: model previews and the GUI overlay now use a free-height stage, so the whole cube
  or GUI sheet is visible instead of the top 220 px.
- **Status bar stuck on "Saving .mcmeta…"** after saving or removing an animation sidecar now clears to the saved state.
- The GUI overlay list shows `textures/gui/**` only (no longer `pack.png`).

## Verified in this beta

- Texture Editor driven through the UI (pointer events on the canvas): pencil + fill changed pixels, save rewrote the PNG,
  the .mcmeta template could be saved and removed, and the header flipped Unsaved → Saved.
- Pack Hygiene panels: references (3 JSON files / 5 references / 0 missing on a demo pack), unused, duplicates, and the
  rename preview showing a line-level diff.
- Deploy: pack.mcmeta edited and saved from the UI, then Export & install wrote the ZIP into a launcher resourcepacks folder.

## Notes

- Pre-release: the stable update channel (v2.3.0) is unchanged and beta.1 is superseded by this build.
