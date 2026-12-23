# RebellPack Studio v3.0.0-beta.5 — BETA

One guard added after a real 1.12-pack export was loaded un-migrated in 26.4.1 and showed missing textures.

## Export now refuses an un-migrated 1.12-era pack

- If the selected pack looks pre-1.13 — `pack_format` 4 or lower in pack.mcmeta, or the old `textures/blocks` /
  `textures/items` layout — Export (and Deploy's Export & install) stops with: "This looks like a pre-1.13 (1.12) pack
  that has not been migrated — 26.x would show missing textures and models. Run Workflow → Migrate first, then export
  the migrated folder."
- Migrated packs are unaffected; the guard is unit-tested for both old-layout and pack_format-4 folders.

## Notes

- Pre-release: stable stays on v2.3.0; beta.4 is superseded by this build.
