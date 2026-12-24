# RebellPack Studio v4.6.0-beta.1 — migrate into another custom pack

Pre-release on top of stable v4.4.0 (the stable channel keeps serving v4.4.0).

## Another pack folder… as a migration target

The Migrate screen's **Target version** row now ends with **Another pack folder…**. Pick any resource pack folder and the
studio migrates your 1.12-era pack **into that pack's layout**:

- file paths are chosen from the files that pack actually ships (`assets/minecraft/**`);
- `pack.mcmeta` gets the same style and numbers as that pack (`pack_format: n`, or its `min_format` / `max_format`
  range);
- entity textures are checked against that pack's `textures/entity` sizes, so a 64×32 legacy cow is not forced onto a
  64×64 cow texture the custom pack uses;
- armour and other cross-folder moves are applied only when the target pack actually has the destination
  (an old-style custom pack keeps `textures/models/armor/…`; a modern one with `entity/equipment/…` gets the armour there);
- the output folder defaults to `<pack>_<target folder name>`, and the migration report names the custom target.

The hint under the chips shows what was read from the pack — asset file count, entity texture count, and the format that
will be written. Clicking the chip again lets you pick a different folder.

## Also in this beta

Everything from v4.5.0-beta.1: Texture Editor **Stamp** clone-brush (T), **Dither** and **Outline**, and migration
targets **1.19.4** and **1.18.2**.
