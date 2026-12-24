# RebellPack Studio v4.4.0 — first stable v4, now for Windows, Linux and macOS

v4.4.0 is the first **stable** release of the v4 line and the first stable release with **Linux x64** and
**macOS universal** builds alongside **Windows x64**. It collects everything since v3.0.0.

## What's new since v3.0.0

- **Home — "What do you want to do?"** Five job cards (Migrate an older pack · Create a new pack · Open and edit a
  pack · Validate a pack · Change a pack's version), the current pack and open recent packs. Guided mode hides every
  tool a job does not need; *Show all tools* switches to the full sidebar, and a job-complete dialog offers the next
  step for the pack.
- **Create a new pack** (empty template, all vanilla textures copied from the official 26.4.1 jar, or a clone of an
  existing pack folder) and **Change a pack's version** (one click rewrites a modern pack's format to 97–104).
- **Lists and context menus** — Texture Browser and Model Editor list textures and models in categories (Items, Blocks,
  Entity, Armor, GUI/HUD, Particles, …) with counts, right-click menus for view / open in editor / open in new window /
  external editor / export copy / reveal / copy path / delete. Model Editor adds a **Gallery** of parent-based
  templates and **Import JSON** with validation.
- **Texture Editor, now a Texture Studio** — pencil, eraser, flood fill, eyedropper, rectangular marquee, magic wand
  (with tolerance), line, rectangle, ellipse; brightness/contrast/hue/saturation/lightness adjustments; Mirror X/Y,
  pixel grid, 4×4 tile seam preview; copy/paste, undo (30 steps), shortcuts; recent colours; multiple open tabs with a
  **reference pane** (pick a colour straight from the other texture); pop-out editor windows; an **animation
  timeline** that writes `.png.mcmeta` (frame time, interpolation, per-frame order/duration/skip) and an "anim" badge
  in the browser. On Windows the editor can also pick a colour from anywhere on the screen.
- **Models and export** — multi-select (Ctrl-click) ZIP export for textures and models in one archive (with `.mcmeta`
  sidecars), **Export model + textures…** bundles a model with every texture it references from your pack, **Open in
  Blockbench**, a categorised texture picker inside the visual model editor, Duplicate / Rename / Copy JSON from the
  model list, per-face quick cycle buttons with All on/off.
- **Older migration targets** — a legacy 1.12 pack can now be migrated to the current 26.x layout or to
  **Minecraft 1.20.1** (pack_format 15) or **1.16.5** (pack_format 6). Each target has its own asset manifest, entity
  texture sizes and projected 1.12 rename maps built from that version's official client jar; older targets keep
  pre-26.x folders (armour layers stay in `textures/models/armor/`), write that version's `pack_format`, and leave out
  textures that do not fit that version's mob models.
- **Linux x64 and macOS universal builds** — releases now ship the Windows installer + portable ZIP, a Linux `.deb`
  and `.AppImage`, and a macOS universal `.dmg` + zipped `.app`. The updater manifest (`latest.json`) carries entries
  for `windows-x86_64`, `linux-x86_64`, `darwin-aarch64` and `darwin-x86_64`.
- Smaller things: one-click migration of the selected pack, "Paint in editor" jump from the Texture Browser,
  Blockbench discovery on macOS/Linux, Flatpak PrismLauncher detection, a CSP and hardened URL opening.

## Before you install — unsigned builds

Binaries are **not signed with a paid certificate**; macOS builds are ad-hoc signed only. Windows SmartScreen and
macOS Gatekeeper warn on first launch — the exact steps for every platform are in
[`docs/INSTALL.md`](https://github.com/RebellGamesGR/RebellPack-Studio/blob/v4.4.0/docs/INSTALL.md):

- **Windows:** "Windows protected your PC" → **More info → Run anyway**.
- **macOS:** dismiss the warning → **System Settings → Privacy & Security → Open Anyway** (or
  `xattr -dr com.apple.quarantine "/Applications/RebellPack Studio.app"`).
- **Linux:** no warning; `.deb` with `sudo apt install ./<file>`, AppImage with `chmod +x` and run
  (Ubuntu 22.04 needs `sudo apt install libfuse2`).

## Updating

Windows installations of v2.1.x–v3.0.0 are offered this update by the in-app updater (stable channel). Linux AppImage
installations update themselves through the same channel. The portable ZIP, the `.deb` and the macOS `.dmg` are
updated by downloading the new release. `latest.json` is once again a single stable manifest for every platform.

## Known limitations

- Linux and macOS builds are compiled, tested (typecheck + full Rust suite) and bundled on real GitHub runners for this
  release, but have not yet had a manual session on physical Linux/macOS machines; the in-app updater on Linux/macOS is
  wired in `latest.json` but not field-tested end to end. Please report anything odd.
- The editor's "Pick from screen" colour picker is Windows-only; the eyedropper and hex input work everywhere.
- Migration targets are 26.x, 1.20.1 and 1.16.5; sounds, languages, fonts, shaders and colormaps are not editable yet.
