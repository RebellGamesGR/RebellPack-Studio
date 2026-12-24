# RebellPack Studio v4.6.0-beta.2 — migration output name matches the target (26.4)

Pre-release on top of stable v4.4.0.

## Fixed

Migrating to the current target ("Minecraft 26.4 (current)") used to name the output **`<pack>_26.3`** — a leftover
from the older naming. It now writes **`<pack>_26.4`**, `<pack>_26.4.zip` and `<pack>_26.4_migration_report.txt`,
matching the target chip, the target id and the 26.x format range written into `pack.mcmeta`. The "Migrate to 26.4"
prompt in the pack-intent dialog and the README examples follow. Existing `_26.3` folders from earlier runs are not
touched.

## Also in this beta

Everything from v4.6.0-beta.1 (custom pack target via **Another pack folder…**), v4.5.0-beta.1 (Texture Editor
**Stamp** clone-brush with T, **Dither**, **Outline**, migration targets **1.19.4** and **1.18.2**) and the stable
v4.4.0 feature set.
