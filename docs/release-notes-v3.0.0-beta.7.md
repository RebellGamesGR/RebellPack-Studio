# RebellPack Studio v3.0.0-beta.7 — BETA

## Fixed: grass turned magenta in 26.4.1 after migrating a 1.12 pack

The 1.12 texture `blocks/tallgrass.png` was mapped to `textures/block/grass.png`, which does not exist in 26.x, so the
migrator's same-filename fallback parked it at `textures/colormap/grass.png` — the biome grass colormap. In game that
transparent 32×32 texture replaced the tint map, and grass rendered magenta.

- `tallgrass` now maps to `block/short_grass.png`.
- Rename map audited against the official 26.4.1 client: stale targets fixed (anvils, enchanting table bottom,
  end portal frame top, snow golem, llama body/decor), and entries with no modern texture removed (carpets, pressure
  plates, piston inventory/normal, filled map markings, item houstonia/paeonia). Every entry is asserted to exist in
  vanilla 26.4.1 by a unit test.
- The migrator no longer lets a same-basename match rescue a stale map entry into an unrelated folder; it stays
  unresolved.
- The validator warns when a file under `textures/colormap/` is not 256×256.

**If you migrated a 1.12 pack with beta.6 or earlier, migrate it again with this build** (Migrate overwrites the
output folder) and re-export / re-deploy. Stable remains on v2.3.0; beta.6 is superseded.
