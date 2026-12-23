# RebellPack Studio v3.0.0-beta.13 — BETA

Three additions in one build: a post-migration health check, modern item definitions, and drag-to-resize on the model
canvas.

## Health check after migrating

- Right after a migration the Workflow validates the new pack and runs the reference checker. A card reports validation
  errors / warnings, how many references were checked and how many are missing — and lists every missing reference
  (file, written reference, expected path, kind). The grass-colormap and mob-layout bugs both showed up in game; this
  puts that check in front of you before you launch Minecraft.

## Modern item definitions (`assets/minecraft/items/*.json`)

- Item definitions are listed next to models — your pack's plus all 1,686 vanilla ones — as `items/<name>.json`.
- Live Preview resolves a definition to the model it points at (`items/oak_door.json → item/oak_door`) and renders it.
- Model Editor opens definitions as JSON with an info card showing the linked model and an **Open model** button that
  jumps straight into the visual editor for that model.

## Drag-to-resize on the canvas

- Selecting a cube shows amber handles on its faces; drag a handle to push or pull that side (0.25 units, minimum
  0.25 thickness — it never lets From cross To). Dragging the cube itself still moves it, Shift still lifts it, and
  each resize is a single undo step.

## Verified on the installed build

- Item definitions listed; `items/oak_door.json` previewed via its model; Open model opened `item/oak_door.json`
  (flat sprite); face-handle drag changed To from 16 to 17.5; health-check APIs checked against a scratch pack.

## Notes

- Pre-release: stable stays on v2.3.0; beta.12 is superseded by this build.
