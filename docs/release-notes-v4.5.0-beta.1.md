# RebellPack Studio v4.5.0-beta.1 — Stamp, Dither, Outline and targets 1.19.4 / 1.18.2

Pre-release on top of stable v4.4.0 (the stable channel keeps serving v4.4.0).

## Texture Editor

- **Stamp** (or press `T`) — clone-brush: copy a selection (Copy or Ctrl+C), pick Stamp, click to place it centred on
  the cursor; dragging keeps stamping along the path. One undo step per stroke.
- **Dither** — fills a 50% checkerboard of the current brush colour into the selection (or the whole texture).
- **Outline** — draws a 1-pixel outline in the current brush colour around every opaque pixel (selection-aware).

## Migration targets 1.19.4 and 1.18.2

The Migrate screen's target chooser now offers **26.4 · 1.20.1 · 1.19.4 · 1.18.2 · 1.16.5**, each with data built
from that version's official client jar (asset manifest, entity texture sizes, projected rename maps). 1.19.4 writes
`pack_format` 13 and 1.18.2 writes 8; both keep armour in `textures/models/armor/` and carry the 1.12 cow texture.
