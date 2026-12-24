# Changelog

All notable changes to RebellPack Studio are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [4.7.0-beta.1] — 2026-12-24 — BETA

Custom pack targets become a **merge**: migrating into another custom pack now keeps everything that pack
ships and layers your pack's files on top — the case of "migrate RebellPack_1.12 into Faithful-32x-26.4":
the result has your pack's textures/models where it supports them and everything else from Faithful.

### Merge into the base pack

- After the output folder is created, **every file of the custom target pack is copied in first** (assets,
  models, blockstates, sounds, item definitions, pack.png — its whole tree). The migrated source files are then
  written over that base; `stats.baseFiles` (shown as "Base files" in the stats and in the report as
  `base files (from custom target): N`) counts what came from the base pack. Files the source does not
  provide stay from the base — nothing of the base pack is dropped.
- Same destination path → the migrated source file wins (your texture replaces the base pack's texture).
- A source texture whose UV layout does not fit the base pack's texture at that path is left out entirely in
  merge mode, so the base pack's texture stays (instead of the legacy texture overwriting it).
- `pack.mcmeta`: the base pack's file is kept (its `pack_format` / `min_format` + `max_format`, `overlays`,
  filters and any other keys) with the source's description substituted when the source has one. Source
  `pack.png` overrides the base one when present.
- Report: new `mode: merge into base pack …` line and the base file count; Rust test extended
  (`migrate_into_custom_pack_target_layout`): base-only texture + entity texture present in the output, source
  file bytes replace the base file bytes at the same path, base `overlays` key preserved, base 64×64 cow kept
  when the legacy cow is UV-incompatible, `baseFiles == 8` (7 assets + pack.mcmeta) → 14/14.
- Workflow UI: confirm dialog and hint explain the merge ("the output starts as a full copy of that pack with
  your pack's files layered on top: yours replaces the base where paths match, everything else comes from the
  base pack"), log shows `base files N`, the Last-migration stats grid gained a "Base files" cell, completion
  message reports the carried-over count.

## [4.6.0-beta.2] — 2026-12-24 — BETA

Fix: the current 26.x migration target printed **26.3** in its output name while the target chooser said 26.4.

- `data.rs::CURRENT_TARGET_SUFFIX` is now `26.4`, so migrating to the current target writes
  `<source>_26.4\`, `<source>_26.4.zip` and `<source>_26.4_migration_report.txt` — consistent with the
  "Minecraft 26.4 (current)" chip, the target id and `pack.mcmeta`'s 26.x format range.
- UI fallbacks and texts updated: Workflow's default suffix fallback, the pack-intent modal ("Migrate to 26.4"),
  `packaging/portable-README.txt`, README examples. Older names (`_26.3`) are not produced any more; previously
  migrated `_26.3` folders are of course untouched.
- Rust test asserts the default current-target output ends with `_26.4` (folder, ZIP and report).

## [4.6.0-beta.1] — 2026-12-24 — BETA

Custom pack targets: migrate a legacy pack into the layout of **another resource pack folder**.

### Migrate into another custom pack ("Another pack folder…")

- The Migrate screen's **Target version** chips gained an **Another pack folder…** chip. Pick any resource pack
  folder and the studio reads it into a one-off target profile:
  - its `assets/minecraft/**` file list becomes the migration manifest (destinations must exist in that pack);
  - its `pack.mcmeta` format is copied — classic `pack_format: n` or the `min_format` / `max_format` range;
  - its `textures/entity/**` PNG dimensions drive the UV aspect check;
  - the 1.12 → modern rename maps are projected onto the files that pack ships (modern name when present, legacy
    basename when that is what the pack has, otherwise unresolved);
  - the 26.x cross-folder moves (armour → equipment textures, etc.) apply only when the target pack actually ships
    the destination (e.g. a custom pack with `entity/equipment/humanoid/` gets the armour, a pre-1.21 style custom
    pack keeps `textures/models/armor/`).
- Default output folder `<source>_<target folder name>`; the confirm dialog and hint name the pack, its asset count,
  entity-texture count and format; the result opens like any migration and the report starts with
  `target: custom (Custom pack “<name>”)`. The 26.x health check is skipped for custom targets (a custom pack holds
  files the 26.4 manifest does not know), with mapped / unresolved / UV-mismatch counts shown instead.
- Backend: `migrate.rs::custom_target_profile`, `inspect_custom_target` (`CustomTargetInfo {label, suffix, packFormat,
  minFormat, maxFormat, assets, entityTextures}`), `migrate_pack_full(source, output, target, custom_dir)`;
  `migrate_pack` command takes `target_pack_dir`; new command `inspect_migration_target`. `TargetProfile` now carries
  owned `cross` pairs and `min_format` / `max_format`.
- Rust test `migrate_into_custom_pack_target_layout` (14/14) covers a `pack_format 15` custom target (armour stays,
  projected rename maps, pack format + description copied, default folder suffix), a modern range-format custom target
  (armour cross-move applied, 64×32 cow flagged against the 64×64 target, `min_format`/`max_format` written) and the
  error messages for a folder without `assets/minecraft`. Confirms Python parity on blocked textures: they stay on
  their legacy path, never mapped to a redesigned mob's new names.

## [4.5.0-beta.1] — 2026-12-24 — BETA

Editor utilities deferred from the v4 roadmap, plus two more migration targets.

### Texture Editor utilities

- **Stamp** (toolbar button or `T`): a clone-brush. With a copied selection (Copy / Ctrl+C) chosen, clicking
  anywhere on the canvas places the copied pixels centred on that pixel; dragging stamps along the path (one undo
  step per stroke). Respects the active selection, skips fully transparent source pixels, and explains itself if
  the clipboard is empty.
- **Dither**: fills a 50% checkerboard (`(x + y) even`) of the current brush colour over the selection or the whole
  texture — the usual pixel-art dither fill. One undo step.
- **Outline**: adds a 1-pixel outline in the current brush colour around every opaque pixel (4-neighbourhood),
  restricted to the selection when one is active; never overwrites opaque pixels. One undo step.

### More older migration targets

- **Minecraft 1.19.4** (pack_format 13) and **Minecraft 1.18.2** (pack_format 8) added to the target list via
  `scripts/build_target_profiles.py` (each 96 % rename coverage; 7,647 / 6,493 asset paths; 465 / 405 entity
  textures). Target chooser now reads 26.4 · 1.20.1 · 1.19.4 · 1.18.2 · 1.16.5. Armour layers stay on the pre-1.21
  `textures/models/armor/` path for both; the 1.12 cow fits both versions and is carried over. Rust test covers
  both new targets (13/13).

## [4.4.0] — 2026-12-24 — STABLE

First stable v4: Windows x64, Linux x64 and macOS universal builds in one release. Collects v4.0 (Home & jobs),
v4.1 (lists, context menus, tabs + reference pane, pop-out editors, screen picker), v4.2 (Texture Studio: selection,
wand, shapes, adjustments, mirror, grid, tiles, animation timeline), v4.3 (multi-select ZIP export, model + textures
bundle, Blockbench open, duplicate/rename/copy JSON, per-face quick tools), v4.4 (older migration targets 1.20.1,
1.16.5) and v4.4.0-beta.2 (multi-platform release pipeline, unsigned-build guide `docs/INSTALL.md`). Full notes:
`docs/release-notes-v4.4.0.md`.

## [4.4.0-beta.2] — 2026-12-24 — BETA

Linux and macOS release builds, the unsigned-builds installation guide, and cross-platform polish.

### Multi-platform releases

- `release.yml` rewritten: parallel build jobs for **Windows x64** (NSIS), **Linux x64** (`deb` + `AppImage`) and
  **macOS universal** (`app` + `dmg`, built with `--target universal-apple-darwin`), each running typecheck + Rust tests
  + signed bundle build (`TAURI_SIGNING_PRIVATE_KEY`), staging via `scripts/package_release.py stage --platform …` and
  uploading to a **draft** release. A final job downloads the drafts, runs `package_release.py assemble` to write a
  multi-platform `latest.json` (`windows-x86_64`, `linux-x86_64`, `darwin-aarch64`, `darwin-x86_64`), `SHA256SUMS.txt`
  and the release body (with a per-platform Downloads table and the unsigned-builds notice), removes the stage files and
  publishes the release (pre-release for hyphenated tags).
- `scripts/package_release.py` rewritten as `stage` / `assemble`; assembles deliverables
  `RebellPack-Studio-<ver>-{x64-setup.exe, windows-x64-portable.zip, linux-x64.deb, linux-x64.AppImage,
  macos-universal.dmg, macos-universal.zip, macos-universal.app.tar.gz}` (macOS `.app` zipped with `ditto` to keep
  symlinks; the Linux AppImage is itself the updater payload, signed via the `.AppImage.sig` tauri writes next to it).
- `tauri.conf.json`: `bundle.macOS.signingIdentity = "-"` (ad-hoc), `minimumSystemVersion 10.15`, `icon.icns` added.
- Cross-platform fixes: Rust test no longer hard-codes Windows backslashes (passes on Linux/macOS CI); Blockbench
  discovery covers `/Applications/Blockbench.app`, `~/Applications/…`, `/opt/Blockbench`, snap and Flatpak; Flatpak
  PrismLauncher instances detected on Linux; the screen colour picker explains on macOS/Linux that it is Windows-only.
- Docs: new **`docs/INSTALL.md`** — step-by-step first-launch instructions for the unsigned Windows build (SmartScreen
  → More info → Run anyway), ad-hoc signed macOS build (System Settings → Privacy & Security → Open Anyway, right-click
  Open, `xattr` command), Linux `.deb` / AppImage (incl. `libfuse2`), SHA-256 verification commands and an updates-by-
  platform table. README download section, badges, updater notes and limitations updated to match.

## [4.4.0-beta.1] — 2026-12-24 — BETA

Older migration targets: a legacy 1.12 pack can now be migrated not only to the current 26.x layout
but also to **Minecraft 1.20.1** or **Minecraft 1.16.5**.

### Data built from real Mojang client jars

- New `scripts/build_target_profiles.py` downloads each target version's official client jar, lists every
  `assets/minecraft/` file (the manifest migration is checked against), measures all `textures/entity/**`
  PNGs, and projects the 1.12 → 26.x rename maps onto that version (modern name kept if the jar ships it;
  the legacy basename used when that version still has it, e.g. 1.16's `block/grass_path.png`; otherwise the
  entry stays and is reported as unresolved). A target is refused when fewer than 80 % of its rename targets
  resolve. Result: `src-tauri/data/target_profiles.json` (1.20.1 — 7,590 paths, 481 entity textures,
  96 % rename coverage; 1.16.5 — 5,509 paths, 400 entity textures, 96 %). Only vanilla data is embedded.
- Targets: **26.4 (current, default)**, **1.20.1** (pack_format 15), **1.16.5** (pack_format 6).

### Target-aware migration

- `data.rs`: `TargetProfile` (paths, entity texture sizes, rename maps, cross-folder overrides, pack format),
  `target_profiles()`, `find_target()`; `CURRENT_CROSS` holds the 26.x-only cross-folder moves (armour →
  equipment textures, spectral arrow, evoker fangs). `migrate.rs` maps against the selected profile: older
  targets keep armour in `textures/models/armor/` and old folders, use that version's entity texture sizes
  for the aspect check (the 1.12 cow fits 1.16.5 and is carried over; 26.x still refuses it), and write
  classic `pack.mcmeta` (`pack_format: 6` / `15`) instead of `min_format` / `max_format`. Default output
  folder `<name>_1.16.5` / `<name>_1.20.1`; default 26.x output stays `<name>_26.3`. Report has a `target:` line.
- New command `migration_targets`; `migrate_pack` accepts `target`. Rust test
  `migrate_to_older_targets_uses_version_layouts_and_pack_format` (13/13) covers 1.16.5, 1.20.1, unknown
  target rejection and 26.x unchanged.

### UI

- Migrate screen: **Target version** chips (26.4 current · 1.20.1 · 1.16.5) with a one-line explanation of
  what the older layout does; the confirm dialog names the layout and the output folder. For older targets
  the 26.x-specific post-migration health check is skipped and the completion dialog reports mapped/unmapped
  counts plus textures left out for that version's mob models.

## [4.3.0-beta.2] — 2026-12-24 — BETA

Completes v4.3 "Models and Export": model file management from the list and per-face quick tools in the visual editor.

### Model list: duplicate, rename, copy JSON

- Context menu additions (Model Editor list): **Duplicate…** and **Rename…** open a small dialog (pre-filled name,
  collision check — it refuses to overwrite an existing file, names sanitised to safe characters). Duplicate copies
  the model in the same folder; Rename moves the file (copy + delete) and keeps editing the new file. **Copy JSON**
  puts the model's JSON text on the clipboard — works for vanilla entries too (read from the client jar).
- After either action the list reloads and the new model is opened; the log records `Duplicated … → …` /
  `Renamed … → …`.

### Per-face quick tools (visual Model Editor)

- A row of six compact face buttons (**N S E W U D**) above the face table: each shows whether the face is on and which
  texture variable it uses; **click to cycle** that face through off → #var1 → #var2 → … without touching the dropdowns.
- **All on** / **All off** buttons turn every face on (with the chosen/first texture) or off in one click — handy on
  freshly copied parent geometry.

### Notes

- `npx tsc --noEmit` clean; Rust suite 12/12. v4.3 is now feature-complete. Next: v4.4 (older migration targets,
  data-driven rename maps) — or whatever you prefer first.

## [4.3.0-beta.1] — 2026-12-24 — BETA

**Models and Export** — first v4.3 beta: multi-select ZIP export, export a model with its textures, Blockbench
integration for a model file, and texture categories inside the Model Editor's texture picker.

### Export

- New Rust `packedit::export_zip(pack_dir, rels, dest_zip)` + command `export_zip`: writes the selected pack files
  into a ZIP keeping their `assets/…` paths, automatically adds the `.png.mcmeta` sidecar of any selected PNG,
  de-duplicates entries, and reports non-pack / unsafe / missing entries in `skipped` instead of failing. Unit test
  `v43_export_zip_bundles_files_and_skips_missing` (12 tests green).
- **Texture Browser**: Ctrl-click thumbnails to multi-select (tick badge, accent outline); the toolbar shows
  "N selected · Clear · Export ZIP…" which saves the chosen textures (+ sidecars) via a save dialog.
- **Model Editor**: Ctrl-click pack models to multi-select with the same bar; the context menu also has
  **Export model + textures…** — reads the model's texture variables and bundles the model JSON with every referenced
  texture that lives in the pack (vanilla-only textures are listed as skipped). Both reveal the ZIP afterwards.

### Blockbench

- New command `launch_blockbench_file(path)` opens a specific model JSON in Blockbench (Blockbench accepts a file
  argument). Model context menu: **Open in Blockbench** (enabled when Blockbench is found, otherwise labelled
  "not installed" and disabled).

### Model Editor texture picker

- Category chips inside the texture picker (All, Items, Blocks, Entity, Armor, GUI / HUD, Particles, Paintings,
  Environment, …) with counts for the current Pack/Vanilla scope, combined with the search box — pick the right
  texture without scrolling through thousands.

### Notes

- `npx tsc --noEmit` clean.
- Next v4.3 beta: further model-editor conveniences (duplicate/rename a model from the list, copy JSON, per-face
  quick tools) and drag-out polish.

## [4.2.0-beta.2] — 2026-12-24 — BETA

**Texture Studio, part 2** — symmetry, grid, tiling preview, keyboard shortcuts and the animation builder. This
completes v4.2.

### Painting helpers

- **Mirror X / Mirror Y** checkboxes: every pencil, eraser, shape and fill stroke is mirrored across the vertical
  and/or horizontal centre line of the texture (diagonal mirror when both are on). Selection masks still apply.
- **Grid** toggle: pixel grid overlay on the canvas (cell follows zoom — per pixel when zoomed 8× or more).
- **Tiles** toggle: 4×4 tiling preview beside the palette — judge whether a texture repeats without seams.

### Keyboard shortcuts (Texture Editor)

- Tools: **B** pencil, **E** eraser, **G** fill, **I** picker, **M** select, **W** wand, **L** line, **R** rect,
  **O** ellipse. **Ctrl+Z** undo, **Ctrl+A** select all, **Ctrl+D** deselect, **Ctrl+C / X / V** copy / cut / paste,
  **Ctrl+S** save, **Delete / Backspace** clears the selected pixels, **Esc** deselects. Shortcuts are ignored while
  typing in inputs, and button tooltips show the key.

### Animation builder

- Shown automatically when the texture is a vertical strip (height = frames × width) or has `.mcmeta` frames:
  - **Frame time** input (ticks, 1 tick = 50 ms) and **Interpolate frames** checkbox write `frametime` / `interpolate`.
  - **Frame timeline**: one chip per playback frame with its strip-frame number, per-frame time input, and buttons to
    move earlier/later, duplicate or skip a frame — written into `animation.frames` (as plain indexes or
    `{index,time}` objects). **Sequential** resets the playback order to 0, 1, 2….
  - The preview plays at real speed from these timings and shows the estimated loop length ("Loop ≈ N ms").
  - Single-frame textures explain how to become animated (vertical strip); the timeline appears on its own.
- **Texture Browser**: thumbnails of textures that have a `.png.mcmeta` sidecar show a small **anim** badge
  (`TextureEntry.anim` added in Rust, true when the sidecar file exists).

### Notes

- `npx tsc --noEmit` clean; Rust suite 11/11. v4.2 is now feature-complete (selection/wand/shapes/adjust/colour UX
  from beta.1 + symmetry/grid/tiles/shortcuts/animation builder here).

## [4.2.0-beta.1] — 2026-12-24 — BETA

**Texture Studio, part 1** — selection tools, the magic wand, shapes, colour adjustments and colour readouts in the
Texture Editor.

### Selection

- **Select tool** (rectangular marquee, live drag preview) and **Magic wand** (flood-select by colour, tolerance
  slider 0–100%, "whole texture" global toggle, Shift-click adds to the selection). Selection is drawn as a
  dashed black/white outline on an overlay canvas.
- **All / None / Copy / Cut / Paste** buttons; copy/cut use an internal clipboard (transparent outside the mask) and
  Paste stamps at the selection's top-left corner — the clipboard survives tab switches in the window.
- Painting, erasing, fill, replace-colour and all adjustments respect the selection; **All** selects the whole
  texture, **None** clears it. Selection resets when switching tabs, opening a texture or rotating/flipping.

### Shapes

- **Line**, **Rect** and **Ellipse** tools with live preview while dragging; "Filled shape" toggle for rectangle and
  ellipse; brush size and the colour field apply; masked by the selection.

### Adjustments

- **Adjust…** panel: Hue, Saturation, Lightness, Brightness and Contrast sliders with **live preview**, **Apply** and
  **Cancel** (one undo entry, one log line). Applies to the selection when there is one, otherwise the whole texture;
  fully transparent pixels are left alone.
- Quick one-click ops: **Invert**, **Desaturate**, **Grayscale** (respect the selection).

### Colour UX

- Toolbar hex field next to the colour picker (type `#rrggbb` to set the colour) and a live **hover readout**
  (`x, y · #hex · rgba(…)`) for the pixel under the cursor.
- **Recent colours** row: every colour you pick (canvas picker, reference pane, screen picker, palette, hex field,
  colour picker) is remembered newest-first in `config.recent_colors` (capped at 24) and shown as clickable swatches.

### Notes

- Still to come for v4.2 (next beta): mirror X/Y symmetry while painting, grid overlay, tile preview, keyboard
  shortcuts, and the animation builder (strip splitter, timing controls, frame timeline, speed-accurate preview,
  animated badge in the Texture Browser).
- `config.rs` gained `recent_colors: Vec<String>` with a serde default; `npx tsc --noEmit` clean.

## [4.1.0-beta.2] — 2026-12-24 — BETA

Completes the v4.1 "Lists and Context" beta: pop-out editor windows, screen colour picking, and context menus on the
remaining lists.

### Pop-out editor windows

- New command `open_editor_window(kind, pack_dir, rel)` opens a real second OS window (Tauri webview) loading the same
  frontend with `?window=texture|model&pack=…&rel=…`; the pop-out shell shows a compact header ("separate window"
  badge, pack name, theme toggle) and only that editor. The pack comes from the URL and never overwrites `last_pack`.
- **Open in new window** added to the Texture Browser and Model Editor context menus, and a **Pop out** button in the
  Texture Editor toolbar. The model pop-out opens the model directly (vanilla entries included).
- **Cross-window sync**: saving in any window emits a `pack-changed` event; every window refreshes its pack summary and
  logs `Updated in another window`. An editor showing that file reloads it from disk when it has no local edits
  (active document or parked tab); if it has unsaved edits it keeps them and says so.

### Screen colour picking

- New command `pick_screen_color` (Windows: `GetCursorPos` + `GetPixel` via user32/gdi32, no extra crates) returns the
  colour of the desktop pixel under the cursor.
- Texture Editor **Screen pick** button: click it, point at any colour on the screen (another window, the desktop, the
  game), and after 2.5 s the pixel under the cursor becomes the brush colour.

### Context menus on the remaining lists

- **Vanilla Library** entries: View · Override in pack · Copy asset path · Copy file name.
- **Inspector** rows: Open file · Export copy… · Reveal in Explorer · Copy path.

### Notes

- `npx tsc --noEmit` clean; Rust suite 11/11 (user32/gdi32 calls compile on Windows only; other platforms get a clear
  "screen picking is Windows only" message).

## [4.1.0-beta.1] — 2026-12-24 — BETA

**Lists and Context** — first v4.1 beta: right-click context menus, texture/model categories, new/import dialogs,
and a texture editor with tabs and a reference pane for colour picking.

### Context menus (right-click)

- New reusable `ContextMenu` component (fixed-position, viewport-clamped, closes on click-outside / Escape).
- **Texture Browser** thumbnails (right-click selects the texture): View · Open in editor · Open in external editor ·
  Export copy… (save dialog + copy) · Reveal in Explorer · Copy path · Delete… (with confirm; removes `.mcmeta` too).
- **Model Editor** list rows: Open in editor · Open in external editor · Export copy… · Reveal in Explorer ·
  Copy path · Delete… — disabled where a vanilla entry has no file on disk.
- New Rust module `packedit.rs` with `create_texture`, `import_texture`, `import_json_file`, `copy_file`,
  `delete_pack_file` — path guards (only `assets/`, no `..`, no colons/wildcards), canonical-path check on delete,
  PNG decode/re-encode on import, JSON validation on model import. Rust test `v4_packedit_create_import_copy_delete`
  (11 tests green).

### Categories

- Texture Browser category chips with counts: All, Items, Blocks, Entity, Armor, GUI / HUD, Particles, Mob effects,
  Paintings, Environment, Font, Colormap, Other — derived from the vanilla path taxonomy (`src/lib/categories.ts`),
  combined with search, All always first.
- Model Editor chips: All, Blocks, Items, Item definitions, Other — understands pack rels (`block/x.json`), vanilla
  rels (`models/block/x.json`) and item definitions (`items/x.json`).

### New / import dialogs

- **New texture…** dialog: destination folder (datalist of existing texture folders), file name, size chips
  (16–256), starting fill (transparent / white / checker). **Import image…** picks a PNG and re-encodes it into the
  pack. Both open the result straight in the Texture Editor.
- **Model gallery / Import JSON**: "Gallery" opens six parent-based templates (cube, slab, stairs, door, plant,
  item sprite) with texture hints; "Import" validates an existing JSON and writes it as a block model, item model or
  item definition. Both open the result immediately.

### Texture Editor: tabs + reference pane

- Multiple textures stay open as **tabs** — unsaved pixel edits survive switching (no more discard prompt when opening
  another texture); tabs show an unsaved dot and close with × (confirm only when dirty).
- **Reference** button shows a second texture beside the canvas (any pack texture or open tab, unsaved pixels
  included); clicking the reference picks that pixel's colour as the brush colour.

### Fixed

- **Vanilla model / item-definition overrides saved to the wrong path**: saving a vanilla entry wrote to
  `assets/minecraft/models/models/...` (and `models/items/...` for item definitions) instead of
  `assets/minecraft/models/...` / `assets/minecraft/items/...`. Path resolution now uses `modelPackPath` for save and
  reload; verified on a vanilla model override.

### Still to come in v4.1

- Pop-out OS editor windows, the screen eyedropper command, and context menus on the Vanilla Library / Inspector
  lists — planned for the next v4.1 beta.

## [4.0.0-beta.1] — 2026-12-24 — BETA

**Home and Jobs** — the first v4 beta. The studio now starts on a Home screen that asks what you want to do and
shows only the tools for that job.

### Home screen & guided mode

- **Home** replaces the old first view: five job cards — *Migrate an older pack*, *Create a new pack*, *Open and edit
  a pack*, *Validate a pack*, *Change a pack's version* — plus a **Current pack** strip and **Open recent** (last 8
  packs, persisted in config as `recent_packs`).
- **Guided mode**: starting a job collapses the sidebar to that job's pages, with the job name in the sidebar and a
  job badge in the header. *Change job* returns to Home; *Show all tools* switches to **Advanced mode**
  (`advanced_mode` in config) with the full, regrouped sidebar (Start / Edit / Check & ship / Help).
- **Job-complete dialog**: when a job finishes (migration, validation, version update, new pack) a dialog shows the
  context-appropriate next steps — continue with the pack or close back to Home.
- In guided mode, choosing a pack folder no longer pops the "what do you want to do?" intent dialog — the job already
  says what you are doing. Advanced mode keeps the intent dialog as before.

### Create a new pack (new wizard)

- New page **New Pack** (`create`): name, description and a base choice —
  *Empty template* (26.x skeleton, `pack.mcmeta` 97–104, generated 128×128 `pack.png` icon, README),
  *Vanilla textures* (the skeleton plus every vanilla 26.4.1 texture extracted from the downloaded client jar,
  with an inline download button when the jar is missing), or *Clone another pack* (copy of an existing folder).
- New Rust module `newpack.rs` + command `create_new_pack(parent_dir, name, description, base, source_dir)`:
  name sanitising, no-overwrite unique folder names, clone-into-itself refusal, zip-slip guards; covered by a new
  Rust test (empty skeleton/mcmeta/128px icon/description default, clone copy, refusals) — 10/10 tests green.

### Change a pack's version (new page)

- New page **Change Version** (`version`): for modern packs it shows the current format numbers and updates
  `pack.mcmeta` to the latest 26.x format (97–104) in one click (description preserved), then offers next steps.
  For legacy packs it explains that format numbers alone are not enough and routes to *Migrate to 26.x*.
  Older target versions are listed as planned for v4.4.
- **Validator job**: running validation inside the Validate job ends with the job-complete dialog (passed → open the
  editors / export; problems → review & repair).
- Workflow shows a migration intro card in the Migrate job, and migration completion opens the job-complete dialog
  after the health check.

### Fixed/notes

- Sidebar regrouped for advanced mode; Template Pack stays reachable from All Tools.
- `npx tsc --noEmit` clean; Rust `cargo test` 10/10.

## [3.0.0] — 2026-12-24 — STABLE

First stable v3 release. Same feature set as v3.0.0-beta.15 (the pre-stable audit fixed duplicate Live Preview,
simplified migration, added Paint in editor, and hardened CSP / URL opening), promoted to the stable channel after
real-pack play-testing in PrismLauncher. Installed 2.1.x–2.3.0 copies are offered 3.0.0 by the in-app updater.

Headline changes since v2.3.0: pixel Texture Editor with animation sidecar editing; visual Model Editor (parent-chain
geometry, vanilla models, item definitions, presets, texture picker, drag/resize handles); Pack Hygiene; Vanilla
Library; Deploy & Pack Info with Locate folder; GUI Overlay Compare; import intent dialog and one-click legacy
migration; 1.12 entity-texture aspect blocking; post-migration health check; portable mode (`portable.txt` →
`data\`); strict CSP and hardened link opening. Full notes: `docs/release-notes-v3.0.0.md`.

## [3.0.0-beta.15] — 2026-12-24 — BETA

Pre-stable audit: de-duplication, simpler migration, faster editing, security hardening. Same feature set as
beta.14, minus the duplicate workspace.

### Removed duplicate workspace — Live Preview

The Live Preview page repeated things the pack can already show elsewhere: its model canvas was an older, simpler
renderer than the Model Editor's visual canvas (no parent chains, no textures inherited from vanilla, no editing),
and its GUI overlay belonged with the other GUI tools.

- The GUI **Overlay Compare** (your sheet drawn over the official vanilla sheet, opacity slider, vanilla-jar prompt)
  now lives as a third tab in **GUI Tools**, next to GUI Checker and GUI Sheet Slicer.
- `src/pages/Preview.tsx` is deleted; the sidebar, All Tools launcher and page metadata no longer list Live Preview.
- Model previewing lives in the **Model Editor** only (full parent-chain geometry, textures, item definitions).

### Simpler migration

- **Run Migration** now migrates the pack that is already selected when it is an un-migrated 1.12 pack — one click,
  no folder picker again. The picker only appears when the current pack is already modern (or none is selected).

### Faster editing

- **Paint in editor**: the Texture Browser's selected-texture panel has a button that jumps straight to the Texture
  Editor with that texture open (via a `pendingTexture` hand-off in the store).
- Model Editor page subtitle and tool descriptions now reflect the v3 visual editor; All Tools cards updated.

### Security hardening

- **Content-Security-Policy** added to `tauri.conf.json` (`default-src 'self'; script-src 'self'; style-src 'self'
  'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' ipc: http://ipc.localhost; frame-src 'none';
  object-src 'none'; base-uri 'self'`). Previously the webview ran with no CSP.
- **`open_url` no longer goes through `cmd.exe`**: on Windows it calls `rundll32.exe url.dll,FileProtocolHandler`
  directly, and the URL is rejected if it contains whitespace, control characters or any of `" ' ` & | < > ^` — so a
  crafted link cannot inject shell commands.
- **Explorer reveal** now quotes the `/select,"path"` argument, so paths with commas or spaces behave.
- Audited and confirmed safe: ZIP extraction uses `enclosed_name` (zip-slip blocked), vanilla override entries are
  validated against the client jar's own entry list (no path traversal into the pack), hygiene rename targets reject
  `..` and `:`, npm production dependencies report 0 vulnerabilities, and no key/secret/password values are tracked in
  the repository.

### Verified

- `npx tsc --noEmit` clean; Rust `cargo test` 9/9.
- Installed beta.15: app loads under the new CSP (React UI + Tauri IPC working), sidebar/All Tools no longer list Live
  Preview, GUI Tools shows three tabs and Overlay Compare renders a pack GUI sheet over vanilla with the opacity
  slider, Texture Browser → Paint in editor opens that texture in the editor, and Run Migration on a selected 1.12
  scratch pack runs without the folder picker.

## [3.0.0-beta.7] — 2026-12-23 — BETA

### Fix: grass turned magenta after migrating a 1.12 pack

- **Cause**: the rename map had `tallgrass → grass`; since `textures/block/grass.png` does not exist in 26.x, the
  same-filename fallback matched `textures/colormap/grass.png` (the biome grass colormap) and the pack's 32×32
  transparent `tallgrass.png` was written there. That replaced the tint colormap in game, so grass rendered magenta.
- **Rename map audit against the 26.4.1 vanilla client**: fixed stale targets — `tallgrass → short_grass`,
  `anvil_slightly_damaged → chipped_anvil_top`, `anvil_very_damaged → damaged_anvil_top`,
  `enchanting_table_base → enchanting_table_bottom`, `end_portal_frame_empty → end_portal_frame_top`,
  `snowman → snow_golem/snow_golem`, llama decor → `equipment/llama_body/*`, llama body entries dropped (names are
  `llama/llama_*` again). Removed entries with no modern equivalent: carpet textures (carpets use wool), pressure-plate
  textures (use planks), `piston_normal`, `piston_inventory_*`, `map_filled_markings`, item `houstonia`/`paeonia`.
  Every remaining map entry now points at a file that exists in vanilla 26.4.1 (asserted by a unit test).
- **Migrator guard**: when a rename-map entry's target does not exist in the target version, same-basename matches in
  other folders are no longer allowed to rescue it — the file stays unresolved instead of landing in a wrong folder.
- **Validator**: a colormap that is not 256×256 (e.g. a stray texture in `textures/colormap/`) is now flagged with a
  warning explaining that grass/foliage tint will break.
- Python `tools/rename_maps.json` synced.

## [3.0.0-beta.14] — 2026-12-23 — BETA

### Truly portable build

- A `portable.txt` marker file next to the executable switches the studio to portable mode: `config.json` and the
  downloaded vanilla library (`vanilla/client-26.4.1.jar`) are kept in a `data\` folder beside the program instead of
  `%APPDATA%\RebellPackStudio`. The folder can be moved or copied (USB stick, another PC) with settings intact; the host
  machine's `%APPDATA%` config (and the legacy RebellCraftStudio config) are ignored in this mode.
- The portable ZIP now ships `portable.txt` next to the exe, so the portable download is portable out of the box; the
  installer build has no marker and keeps `%APPDATA%`. Delete the marker to opt out.
- `scripts/package_release.py` includes the marker and `packaging/portable-README.txt` documents `data\config.json`,
  `data\vanilla\…` and the WebView2 cache note. Unit test for the marker detection; README notes updated.
- Fresh v3 screenshots added to `docs/screenshots/` (model editor with the interactive canvas, live preview, texture
  editor, pack hygiene, deploy, vanilla library) and linked in the README.

## [3.0.0-beta.13] — 2026-12-23 — BETA

### Migration health check · modern item definitions · drag-to-resize

- **Health check after migrating** — Workflow now validates the migrated pack and runs the reference checker straight
  after a migration: a card shows validation errors/warnings, references checked and missing count, with the list of
  missing references (file, reference, expected path, kind). A clean migration reads "Clean — nothing missing".
- **Item definitions (`assets/minecraft/items/*.json`)** — listed alongside models (pack + all 1,686 vanilla ones).
  Preview resolves a definition to the model it points at (`items/oak_door.json → item/oak_door`) and renders it; the
  Model Editor opens definitions as JSON with an info card and an **Open model** button that jumps to the visual editor
  for the linked model. `resolve_model` / `read_model_source` / `list_all_models` handle `items/` paths.
- **Drag-to-resize** — the selected cube shows amber face handles; drag one to change that side's From/To coordinate
  (snapped to 0.25, keeping at least 0.25 thickness), one undo step on release, Shift-lift and drag-to-move still work.

## [3.0.0-beta.12] — 2026-12-23 — BETA

### Direct manipulation on the model preview canvas

- The isometric preview is now interactive: **drag a cube** to move it on the ground plane (snaps to 0.25 units),
  **hold Shift while dragging** to lift/lower it, **drag empty space** to rotate the view (yaw + pitch), **mouse wheel**
  to zoom (0.4×–3×), and a **Reset view** button back to the default isometric angle.
- Clicking a cube in the preview selects it (hit-testing on the projected faces, topmost face wins); the move is one
  undo step (committed on release, not per mouse-move) and goes through the normal Save button.
- Rendering now uses a proper orthographic orbit camera (yaw/pitch basis vectors) instead of the fixed projection.

## [3.0.0-beta.11] — 2026-12-23 — BETA

### Model editor made easier for non-technical users

- **Texture picker** — every texture variable has a Pick button (image icon) that opens a searchable list of your pack's
  textures and vanilla's, with 20 px thumbnails and pack/vanilla badges; click one and the variable is set. No more
  typing `block/oak_planks`.
- **Add part presets** — next to "+ Cube" an *Add part* row: Slab ↓, Slab ↑, Stairs (two cubes, vanilla shape),
  Door (3 px panel), Post (fence post), Plant (two crossed planes at 45°, vanilla cross layout). Each uses the first
  available texture variable for its faces.
- **Copy parent shape / Open parent** — when geometry is inherited (stairs, doors, cube_all …), two buttons appear:
  copy the parent's cubes into the file so they become editable, or jump straight to the parent model.
- **Face helpers** — a "Set all 6 faces to" dropdown + Apply row, and a thumbnail of the chosen texture on every face row.

## [3.0.0-beta.10] — 2026-12-23 — BETA

### Visual model editor shows the real shape (parent geometry), not always a cube

- Modern block models keep their geometry in a parent — `oak_stairs.json` → `block/stairs`, doors →
  `block/door_bottom_left|…`, `cube_all` → `cube` — so the visual preview (which only read the file's own
  `elements`) showed every model as a plain cube. `ModelVisual` now follows the `parent` chain (pack first, then the
  vanilla client jar), inherits texture variables with the child overriding, and renders the inherited elements when
  the file defines none; cubes the file owns still take priority. Inherited variables and the origin
  (`block/stairs`, 2 element(s)) are shown in the panel.
- Item sprites (`item/oak_door`, `parent: builtin/generated` / `layer0`) are drawn as a flat 2D image instead of a cube.
- Verified in the installed build: `block/oak_stairs.json` renders the two-step stair shape, `block/oak_door_bottom_left.json`
  renders the thin door panel, `block/oak_planks.json` the plank cube, `item/oak_door.json` the flat door sprite.

## [3.0.0-beta.9] — 2026-12-23 — BETA

### Model Editor & Live Preview work on modern packs (no models folder)

- Modern packs (and every migrated 1.12 pack) ship no `assets/minecraft/models` folder, so both workspaces showed a
  dead "no models" state. They now offer **pack models + all 4,267 vanilla 26.4 models** (from the embedded manifest):
  `list_all_models(packDir)` and `read_model_source(packDir, rel)` (pack first, vanilla client jar second).
- **Model Editor**: pick any vanilla model → opens in the Visual/JSON editor with a "vanilla" badge; **Save writes a
  copy into your pack** at `assets/minecraft/models/<rel>` (the pack override). A **New model** row (name + New)
  creates a `cube_all` template in the pack. Vanilla models/textures need the downloaded client jar — the sidebar
  offers a one-click *Download vanilla* (~40 MB). `write_text` now creates missing parent folders, so saving into a
  pack without a models folder works.
- **Live Preview**: lists pack models plus vanilla 26.4 models (tagged `vanilla`) and resolves them through
  `resolve_model` (pack → vanilla jar); shows the same one-click download prompt when the jar is missing.
- Verified on a pack with no models folder: 4,267 rows, download prompt → jar available, opened
  `block/oak_planks.json` from the jar in the visual editor (cube rendered), Save created the pack override and
  dropped the vanilla badge, New created and opened `block/test_model.json`, Live Preview rendered the vanilla model
  as a block cube with pack textures.

## [3.0.0-beta.8] — 2026-12-23 — BETA

### Mobs with broken textures after migration (cow, pig, mooshroom, rabbits, magma cube)

- Cause: the migrator carried 1.12 entity textures onto modern mobs whose model + UV layout were redesigned
  (1.21.5 cow/pig/mooshroom/rabbit, magma cube, 1.16 zombified piglin). A 2:1 legacy texture on a square
  64×64 modern one renders mangled — exactly the cow/pig in the screenshots.
- Fix: embedded `entity_texture_sizes.json` (every vanilla 26.4 entity texture's dimensions). Migration no longer
  maps a legacy PNG onto a modern entity texture with a **different aspect ratio**, and when the direct target is
  blocked it never falls back to an unrelated same-named texture (a rabbit skin could land on a llama body). Such
  files stay on their legacy paths, the game uses the vanilla mob, and the report lists them under "Legacy textures
  not carried over". `zombie_pigman.png` is no longer mapped to the piglin model; `cow.png`/`pig.png`/`mooshroom.png`
  cross-mappings removed; unresolved leftovers keep their re-organised legacy path instead of an invented name
  (`pig/pig_saddle.png` instead of `pig/pig_pig_saddle.png`).
- Real 1.12 pack: mapped 1107, unresolved 148, 27 incompatible entity textures (cow, mooshroom, pig, 8 rabbits,
  magma cube, 15 bed sheets). Python `tools/migrate_pack.py` updated to match.

## [3.0.0-beta.6] — 2026-12-23 — BETA

### Ask on import · Unload pack · Visual model editor

- **What do you want to do with this pack?** — every import (folder picker, drag-and-drop, ZIP drop) now opens a dialog:
  *Browse & edit*, *Migrate to 26.3* (highlighted for pre-1.13 packs, with a warning banner) or *Close pack*.
  Backed by a new `pack_is_legacy` command (`export::is_legacy_pack`).
- **Unload pack** — an ✕ button next to the pack chip clears the pack (`last_pack`, summary, validation) and returns the
  studio to the "No pack selected" state; *Close pack* in the import dialog does the same.
- **Visual model editor** — the Model Editor has a *Visual* / *JSON* switch. The visual tab renders the model's cubes
  in an isometric preview (textured faces, shading, selected cube outlined, full-cube fallback for parent-only models)
  and edits them through forms: texture variables (rename, path, pack/vanilla thumbnail), elements (add, duplicate,
  delete, from/to, rotation axis/angle/origin, shade) and faces (on/off, texture variable, UV with auto defaults,
  cullface). Every change is written back into the JSON, shares the undo stack and the Save button; invalid JSON falls
  back to the JSON tab with a hint.

## [3.0.0-beta.5] — 2026-12-23 — BETA

### Export refuses an un-migrated pre-1.13 pack

- The owner exported a 1.12 backup folder straight to a ZIP and loaded it in 26.4.1 → 113 log warnings (missing
  textures/models) because that pack was never migrated (`pack_format: 4`, `textures/blocks/planks_oak.png`).
- `export_pack` now checks `is_legacy_pack` (pack_format ≤ 4, or an old `textures/blocks` / `textures/items` folder)
  and returns: "This looks like a pre-1.13 (1.12) pack that has not been migrated — 26.x would show missing textures
  and models. Run Workflow → Migrate first, then export the migrated folder." Applies to Export everywhere and to
  Deploy's Export & install. Unit-tested with old-layout and pack_format-4 packs; migrated packs export unchanged.

## [3.0.0-beta.4] — 2026-12-23 — BETA

### Deploy: pick any folder yourself ("Locate folder…")

- New button on the Deploy page opens a folder picker so the user can point at whatever they like: a Prism/MultiMC
  **instance folder** (`…/instances/26.4.1`), a game folder (containing `resourcepacks`), the `resourcepacks` folder
  itself, or any other folder (a `resourcepacks` subfolder is created there). Resolved server-side by
  `resolve_resourcepacks` (`launchers.rs`, unit-tested for all four shapes).
- The chosen folder appears as a selectable "Custom folder" target and is remembered in the config
  (`custom_resourcepacks`) so it shows up again next time.

## [3.0.0-beta.3] — 2026-12-23 — BETA

### Deploy finds portable launchers

- Launcher detection now also looks at drive roots for portable installs — `D:\PrismLauncher`, `E:\PrismLauncher`,
  `<drive>:\MultiMC` — in addition to the `%APPDATA%` locations. On the maintainer's machine this lists all 13
  `E:\PrismLauncher\instances\*` (26.4.1, 26.3, 1.12.2, modpacks …) with their `minecraft\resourcepacks` folders.

## [3.0.0-beta.2] — 2026-12-23 — BETA

### Fixes from the first UI-level pass on the beta

- **Live Preview canvases were clipped**: the shared `.preview-stage` has a fixed 220 px height; model previews and the
  GUI overlay now use a free-height stage (`.preview-stage-free`), so the full cube / sheet is visible.
- **Status bar stuck on "Saving .mcmeta…"** after saving or removing an animation sidecar — the status now updates to
  "Animation saved …" / "Animation sidecar removed …".
- The GUI overlay texture list no longer includes `pack.png`; it lists `textures/gui/**` only.

## [3.0.0-beta.1] — 2026-12-23 — BETA

### Pack hygiene & refactoring (new "Pack Hygiene" workspace)

- **Reference checker**: scans every JSON model / blockstate / items file and resolves each texture, model,
  `parent` and `#variable` reference against the pack itself and the vanilla 26.4 manifest; lists everything
  that would render as a missing texture in game.
- **Unused textures**: pack textures that neither override a vanilla file nor are referenced by any JSON or
  `.properties` file (optifine CTM folders excluded).
- **Duplicate textures**: byte-identical PNG groups by size + content hash, with wasted space.
- **Find & replace across text files** (JSON / .mcmeta / .properties / .txt, optional case sensitivity) with a
  line-level diff preview; applying takes a full backup ZIP first.
- **Refactor rename**: rename a texture and rewrite every JSON reference to it automatically (plus its `.mcmeta`
  sidecar), with preview and automatic backup.

### Texture editor & animation sidecars (new "Texture Editor" workspace)

- Pixel editor: pencil, eraser, flood fill, eyedropper, brush sizes, zoom, hex colour picker, palette of the
  texture's own colours with one-click palette swap ("replace all pixels of colour A with colour B"), flip
  horizontal/vertical, rotate 90°, 30-step undo, save as RGBA PNG.
- **Animation sidebar**: reads and writes `.png.mcmeta` (frametime, interpolate, frames list or numbered frames),
  detects the vertical frame strip, plays the animation with per-frame timing, frame stepping, template insert,
  and remove.

### Live Preview (new workspace)

- **Model preview**: resolves a model's `parent` chain (pack first, then the downloaded vanilla jar when present),
  flattens texture variables, and renders a block cube isometric-style from the top/side textures (or a flat
  sprite for item models), with per-variable badges (pack / vanilla / missing).
- **GUI overlay**: shows a pack GUI sheet (or any GUI texture) with the official vanilla texture at the same path
  underneath, an opacity slider and an opacity/blend view.

### Vanilla Library (new workspace)

- Downloads the official 26.4.1 client jar from Mojang's public endpoints into the app data folder (one click,
  about 43 MB), lists all 11,785 `assets/minecraft/**` paths by filter, previews PNGs and
  **overrides any vanilla file into the user's pack in one click** (with its `.mcmeta` sidecar when it has one).
- Added the `ureq` crate for the download.

### Deploy & Pack Info (new workspace)

- Detects vanilla (.minecraft), Prism, Modrinth, MultiMC, GDLauncher and CurseForge instances and installs the
  exported ZIP straight into the chosen `resourcepacks` folder ("Export & install").
- **pack.mcmeta editor** (description, min_format, max_format) and **pack.png icon setter** (any PNG, resized to
  128×128 nearest-neighbour).
- **Drag & drop**: dropping a pack folder onto the window selects it; dropping a ZIP unpacks it next to the ZIP
  and selects the folder (`unpack_zip`).

### Modelling & editor polish

- "Undo" for the Model JSON editor (Ctrl+Z / Undo button, 100 steps).
- All new Rust logic covered by the test suite (now 9 tests) including hygiene, rename/refactor with backup,
  animation sidecars, pack.meta, icon, preview resolution, deploy and unpack.

### Notes

- Released as a **beta** (GitHub pre-release): the stable updater endpoint ignores pre-releases, so installed
  2.x copies are not auto-updated to this build; v2.3.0 stays the latest stable.
- Features that need the internet: Vanilla Library download (Mojang piston-meta) and the existing update check.

## [2.3.0] — 2026-12-23

### No resource pack data ships with the studio any more

- The migration target table was the migrated RebellCraft pack's own file listing: 914 of its 5,146 entries came from
  that pack (897 `optifine/ctm` paths, custom GUI sprites such as `gui/sprites/friends/*`, `item/custom/redstone_torch.png`,
  pack root files) and 7,553 real vanilla assets were missing. It is replaced by `vanilla_26_4_paths.json` — every file
  inside Mojang's official 26.4 client jar under `assets/minecraft/` (11,785 paths, taken straight from the client jar).
- `pack.mcmeta` and `pack.png` are recognised by the migration code itself instead of being target-table entries.
  `gui_reference_sizes.json` (572 vanilla GUI texture dimensions, every one verified against the real client jar) and
  `rename_maps.json` were already vanilla-only and are unchanged.
- New test `embedded_reference_data_is_vanilla_only` fails if any target path is outside `assets/minecraft/`, contains
  `/optifine/` or `/custom/`, or if a GUI reference key is not a vanilla GUI texture; the manifest must hold >11,000 paths.
- Real 1.12 pack: mapped 1135, unresolved 120 (was 1136 / 119 against the pack-polluted table), collisions 26, unique
  files 1229. The output fixes a real mis-mapping the pack data had caused: the legacy `textures/gui/icons.png` used to
  collide by file name with the pack's `optifine/textures/icons.png` in the target table and was written there; it now
  stays at `textures/gui/icons.png`. `texts/splashes.txt` maps to its real vanilla path; legacy GUI sheets no longer in
  vanilla 26.4.1 (`gui/demo_background.png`, `gui/icons.png`, `gui/options_background.png`, ...) are reported unresolved.
- The Python studio (`tools/migrate_pack.py`, `tools/vanilla_26_4_paths.json`) carries the same change.

## [2.2.0] — 2026-12-23

### Migration: rename-map audit against the vanilla 26.4.1 client

- Corrected rename targets that still pointed at interim 1.13 names: dye items now map to
  `black_dye`, `blue_dye`, `brown_dye`, `green_dye`, `red_dye`, `white_dye`, `yellow_dye` (they went to
  `ink_sac`, `lapis_lazuli`, `cocoa_beans`, `cactus_green`, `rose_red`, `bone_meal`, `dandelion_yellow`);
  `purpur_pillar` → `purpur_pillar_side`; `quartz_block_lines` → `quartz_pillar_side`; the dead
  `flower_paeonia`, `command_block`, `hopper_inside` entries that would have overwritten the pack's own
  already-modern textures are gone.
- New mappings: `grass_path_side`/`grass_path_top` → `dirt_path_side`/`dirt_path_top`,
  `stone_slab_side` → `smooth_stone_slab_side`, `broken_elytra` → `elytra_broken`,
  `projectiles/tipped_arrow` → `projectiles/arrow_tipped`, `illager/illusionist` → `illager/illusioner`,
  `sheep/sheep_fur` → `sheep/sheep_wool`, `armorstand/wood` → `armorstand/armorstand`,
  `villager/priest` → `villager/profession/cleric`, `zombie_villager/zombie_butcher` →
  `zombie_villager/profession/butcher`, `shulker/shulker_silver` → `shulker/shulker_light_gray`.
- Armour: `textures/models/armor/*_layer_1` → `textures/entity/equipment/humanoid/*`, `*_layer_2` →
  `textures/entity/equipment/humanoid_leggings/*` (all five materials plus the leather overlays).
- Animated-texture sidecars: `*.png.mcmeta` files now split as `<stem>.png.mcmeta` and map through the
  same rename entry as their PNG (`portal`, `prismarine_rough`, `fire_layer_0/1`).
- Real 1.12 pack: mapped 1104 → 1136, unresolved 151 → 119, duplicate destinations unchanged at 26,
  unique files still 1229. The Python tools (`tools/migrate_pack.py` + `tools/rename_maps.json`) carry
  the same data and code change, and the Rust test baseline was updated.

### CI and release

- `ci.yml` now runs on Windows, Linux (ubuntu-22.04) and macOS (arm64): typecheck, frontend build,
  `cargo test` and a release build without bundling on all three.
- `release.yml` gained an optional Authenticode step (`scripts/sign_windows.ps1`): with the
  `WINDOWS_CERTIFICATE_PFX_BASE64` and `WINDOWS_CERTIFICATE_PASSWORD` secrets set it signs the app
  executable and the NSIS installer with sha256 + DigiCert timestamp and refreshes the updater `.sig`;
  without them it is a no-op and binaries stay unsigned as before.

## [2.1.2] — 2026-12-23

### Added

- **CI** (`.github/workflows/ci.yml`): typecheck, frontend build and the Rust test suite run on every push to `main` and
  every pull request.
- **Tag-driven releases** (`.github/workflows/release.yml`): pushing a `vX.Y.Z` tag builds the signed installer with the
  repository secrets, packages the installer, portable ZIP, `latest.json`, `SHA256SUMS.txt` and checksummed release
  body (`scripts/package_release.py`) and publishes the GitHub release. See the README's *Releasing* section.
- The portable ZIP is now built from `packaging/portable-README.txt` (exe + README.txt + LICENSE) by the packaging
  script instead of being staged by hand.
- `repository`, `homepage`, `bugs`, `license` and `description` metadata in `package.json`; `license`, `repository`,
  `homepage` in `Cargo.toml`.

## [2.1.1] — 2026-12-23

### Added

- **Skip this version** in the update dialog. The skipped version stays quiet in the startup check and in the sidebar
  button until a newer one appears; `Check for updates` on the About page still shows it, and installing clears the skip.
  Stored as `skip_version` in the shared config file and shown (with a Clear button) on the About page.

## [2.1.0] — 2026-12-23

### Added

- **Automatic updates from GitHub Releases.** The studio now uses the Tauri updater plugin: a couple of seconds after
  start (and any time from the sidebar's **Check for updates** button or the **Updates** card on the About page) it
  fetches `latest.json` from the newest GitHub release, compares versions, shows the release notes, downloads the signed
  updater package, verifies its signature with the public key embedded in the app and installs it over the current
  version. The app restarts into the new version; packs and settings are untouched.
- **Updates settings** — the automatic check on startup can be switched off in About
  (`auto_check_updates`, stored in the shared config file).
- **Dynamic version display** — sidebar, status bar and About read the version from the running binary.
- Release assets now include the signed `*.nsis.zip` updater package and the `latest.json` manifest served by the
  updater endpoint.

### Notes

- Automatic updates start with v2.1.0. v2.0.0 was published before the updater existed and must be replaced by
  installing v2.1.0 once; every later version updates itself.
- The portable ZIP does not self-update (install the new portable build by hand).

## [2.0.0] — 2026-12-23

First public release: the Tauri v2 / Rust rewrite of the original Python/Tkinter studio, with every tool from the
Python version available in one window. See `docs/release-notes-v2.0.0.md` for the release announcement.

### Added

- **Tauri v2 desktop shell** (Windows x64 installer + portable ZIP) with React 19 + TypeScript + Vite frontend and a
  Rust backend.
- **Dashboard** — pack summary cards (files, PNG textures, pack size, errors, warnings), pack health bars, a five-step
  workflow stepper and an activity log.
- **Workflow** — one-window guided actions: migrate a legacy pack, validate, auto-fix + validate, export a clean ZIP,
  with a mono console and migration statistics.
- **Migrate Pack** — portable 1.12 → 26.x migration with folder reorganisation, rename maps, cross-folder moves,
  unresolved-file report and a clean ZIP of the result.
- **Pack Validator** — `pack.mcmeta` checks, full PNG decoding, JSON/`.mcmeta` parsing, path naming, pack-root
  cleanliness, panorama cubemap consistency, filterable issue list.
- **Diff & Repair** — asset diff between two pack versions, one-click repair (mismatched panorama sides, legacy
  `models/` and `blockstates/` folders, obsolete unicode font pages) with automatic backup ZIP, and Blockbench
  detection + launch.
- **Texture Browser** — every PNG in the pack with thumbnails, dimensions, search, pixel-crisp preview, and
  nearest-neighbour resize of one texture or the whole pack (GUI sheets, font pages and `pack.png` are protected and
  copied unchanged).
- **Model JSON Editor** — edit model JSON with live validation, remap legacy texture paths in the open file, or
  backup + remap every model in a folder.
- **Pack Inspector** — searchable table of every file with type, size, PNG dimensions and JSON / animation /
  properties metadata; double-click opens the file.
- **GUI Tools** — GUI Checker (compare GUI sheet sizes with vanilla 26.4.1 reference sizes: OK / MISMATCH / BROKEN /
  CUSTOM) and GUI Sheet Slicer (preview with grid overlay, slice into `rNN_cNN.png` tiles).
- **Backup Manager** — list the backup ZIPs next to the pack and restore one into a new folder (the current pack is
  never overwritten).
- **Template Pack Creator** — generate a starter pack at 16, 32, 64, 128 or 256 px with the 26.x `pack.mcmeta` and
  texture folders ready.
- **Dark and light themes**, persisted with the last selected pack in `%APPDATA%/RebellPackStudio/config.json` — the
  same file the Python studio used, so settings carry over.
- **Rust test suite** (`cargo test`, 7 tests) including a real-pack migration check against the Python baseline and a
  full round-trip on a synthetic pack.

### Changed

- Pack migration is deterministic: when several modern paths fit equally well, the candidate derived directly from the
  legacy path (folder reorg, rename map, mob-prefixed entity name) wins, then lexicographic order. The Python tool
  picked among tied candidates in Python `set` order, so its collision count and some destinations varied run to run.
- ZIP entries are always written with forward slashes (the Python `zipfile.write` on Windows produced backslashes for
  migrated packs).
- Reference data (`rename_maps.json`, `target_26_3_paths.json`, `gui_reference_sizes.json`) is embedded into the
  binary at compile time, so the app has no runtime data folder to lose.

[2.0.0]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v2.0.0
[2.1.0]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v2.1.0
[2.1.1]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v2.1.1
[2.1.2]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v2.1.2
[2.2.0]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v2.2.0
[2.3.0]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v2.3.0
[3.0.0-beta.1]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v3.0.0-beta.1
[3.0.0-beta.2]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v3.0.0-beta.2
[3.0.0-beta.3]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v3.0.0-beta.3
[3.0.0-beta.4]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v3.0.0-beta.4
[3.0.0-beta.5]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v3.0.0-beta.5
[3.0.0-beta.6]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v3.0.0-beta.6
[3.0.0-beta.8]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v3.0.0-beta.8
[3.0.0-beta.7]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v3.0.0-beta.7
[3.0.0-beta.9]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v3.0.0-beta.9
[3.0.0-beta.10]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v3.0.0-beta.10
[3.0.0-beta.11]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v3.0.0-beta.11
[3.0.0-beta.12]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v3.0.0-beta.12
[3.0.0-beta.13]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v3.0.0-beta.13
[3.0.0-beta.14]: https://github.com/RebellGamesGR/RebellPack-Studio/releases/tag/v3.0.0-beta.14
