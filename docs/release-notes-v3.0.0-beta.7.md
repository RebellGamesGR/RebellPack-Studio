# RebellPack Studio v3.0.0-beta.7 — BETA

Fixes the mobs that looked broken after migrating a 1.12 pack (cow, pig, mooshroom, rabbits, magma cube).

## What was wrong

- The migrator moved 1.12 entity textures onto modern mob textures whose models and UV layouts were redesigned:
  the 1.21.5 cow/pig/mooshroom/rabbit redesign uses square 64×64 textures while the old files are 2:1 — the old
  images were stretched over the new models and came out mangled. The same applied to the magma cube and the
  zombie pigman → piglin mapping.

## What changed

- The studio now knows the dimensions of every vanilla 26.4 entity texture (`entity_texture_sizes.json`). A legacy
  PNG is never mapped onto a modern entity texture with a different aspect ratio, and if the direct target is blocked
  the file is not rescued by an unrelated texture that happens to share its name.
- Those textures stay on their legacy paths, so Minecraft falls back to the vanilla mob instead of a mangled one. The
  migration report lists them under "Legacy textures not carried over (modern model uses a different texture layout —
  vanilla texture will be used)", and the Workflow result card shows them as well.
- Unresolved files keep their re-organised legacy path rather than an invented name (e.g. `entity/pig/pig_saddle.png`,
  not `entity/pig/pig_pig_saddle.png`).
- On the 1.12 Lite pack: mapped 1107, unresolved 148, 27 incompatible entity textures (cow, mooshroom, pig, 8 rabbits,
  magma cube, 15 bed sheets). Cow/pig HD textures that fit the modern layout (sheep, wolf, horses, villagers, …) are
  still carried over.

## After updating

Re-run Workflow → Migrate and reload the pack in Minecraft (restart or F3+T) — the new report will list the skipped
textures and cows/pigs will wear their vanilla skins again.

## Notes

- Pre-release: stable stays on v2.3.0; beta.6 is superseded by this build.
