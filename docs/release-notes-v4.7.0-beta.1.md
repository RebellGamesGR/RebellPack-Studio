# RebellPack Studio v4.7.0-beta.1 — custom pack targets now merge (keep the base pack's files)

Pre-release on top of stable v4.4.0.

## What changed

Choosing **Another pack folder…** on the Migrate screen now produces a **merge into that base pack**:

- The output starts as a **full copy of the chosen pack** — every asset it ships (textures, models, blockstates,
  sounds, item definitions, `pack.png`, anything else).
- Your pack's textures and models are then migrated and **layered on top**: where both have the same path, your
  file replaces the base pack's; where your pack has nothing, the base pack's file stays.
- Textures your pack cannot provide at a path (old UV layout vs the base pack's texture) are skipped so the base
  texture stays — never overwritten by a mangled legacy texture.
- `pack.mcmeta` comes from the base pack (its format, overlays, filters …) with your pack's description.
- The report records `mode: merge into base pack`, the base file count, and the Workflow stats show
  **Base files** alongside your pack's counts.

Example: migrating `RebellPack_1.12_Full_v1.0` with `Faithful-32x-26.4` chosen as the base produces a pack with
RebellPack's supported textures and models plus everything else from Faithful-32x-26.4.

## Also in this beta

All of v4.6 (custom pack target, `_26.4` output naming fix), v4.5 (Stamp clone-brush with T, Dither, Outline,
targets 1.19.4 and 1.18.2) and the stable v4.4.0 feature set.
