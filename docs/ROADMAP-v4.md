# RebellPack Studio — v4 roadmap proposal

Status: **proposal for review** (2026-12-24), written after the v3 pre-stable audit (beta.15).
Baseline: v3.0.0 (Home screen, jobs, context menus, categories, editors and animation builder do **not** exist yet —
this document is the plan for them).

Your list is a good one. Nothing in it is rejected; below each point is either accepted as written, or refined with a
suggested shape, a dependency, or a clarification question. The roadmap at the end groups the work into five releases
that can each ship as betas behind the existing CI pipeline.

---

## 1. Review of the list

### 1.1 Declutter the app, ask the user what they want to do at start, show only the options for that job

**Accepted — this is the single biggest improvement on the list.** Today the sidebar shows 16 workspaces to everyone,
which is intimidating for a non-technical user who only wants to migrate a pack or swap a texture.

Suggested shape:

- **Home screen** replaces the first launch view: "What do you want to do?" with large cards —
  *Migrate an older pack*, *Create a new pack*, *Open and edit a pack*, *Validate a pack*,
  *Change a pack's version*, and a quieter *Advanced (all tools)* card. Also "Open recent" list below.
- Each job puts the app in **Guided mode**: the sidebar collapses to the handful of workspaces that job needs
  (e.g. *Create a new pack* shows only the wizard, then *Editor* + *Export*). A small "All tools" switch in the
  header turns on **Advanced mode** (the full sidebar, remembered per user in `config.json`).
- The job label stays in the header ("Migrating → Create and export") so the user always knows where they are.
- "Change version" job: for now two honest operations — *(a)* update a modern pack's format numbers
  (`pack_format` / `min_format` / `max_format`) to the latest supported 26.x, and *(b)* the existing 1.12 → 26.x
  migration. Downgrading arbitrary versions is not supported and should not be offered.
  Changing the **target** version beyond 26.x would need rename maps per version (same pattern as `rename_maps.json`);
  the architecture supports it, but it is data work, not code — worth deciding which versions are wanted
  (see §3).
- After a job completes, show a **job-complete dialog**: "Done — what next?" with only the context-appropriate
  options for the selected pack (e.g. after Migrate: *Validate*, *Open editors*, *Export / Deploy*, *Finish*) plus
  *Close*. This reuses the intent-dialog pattern already in the app.

Notes: the "job" is a small piece of state (job kind + selected pack + completed steps), not a new router; the
existing pages are reused inside guided mode.

### 1.2 Create a new pack from scratch, based on vanilla or a custom pack

**Accepted with a refinement on "download vanilla".** The app already downloads the vanilla client jar
(26.4.1, ~40 MB, cached in app data) — and must keep not shipping any Mojang assets itself. So:

- **Base: Empty template** — the existing template creator (folder structure + `pack.mcmeta` + optional
  placeholder resolution).
- **Base: Vanilla** — build the new pack on the user's machine from the already-downloaded jar: either (a) a clean
  26.x-shaped skeleton (pack.mcmeta, pack.png, empty `textures/{block,item,entity,gui,…}` and `models`, `items`
  definitions), or (b) *copy selected vanilla folders* (e.g. all block textures) as a starting point — the user picks.
  No new download, no redistribution concern.
- **Base: Another pack** — clone an existing folder/ZIP into the new pack (same import pipeline as today, with the
  legacy guard), asking whether to keep the old pack untouched (always) and whether to strip screenshots/docs.
- Wizard fields: name, description, target version (26.x format numbers), icon (`pack.png`, default generated),
  base, resolution (for empty template). Result lands wherever the user chooses, then goes straight to the
  job-complete dialog → editor.

### 1.3 Texture list with right-click context menu

**Accepted.** The browser buttons stay, and the same actions go on right-click: *View*, *Open in Editor*,
*Open in new window*, *Open in external editor* (system image editor), *Export copy…*, *Rename* (existing reference-
aware rename), *Reveal in Explorer*, *Copy path*, *Delete*, *Properties* (size, dimensions, animated or not).
Notes: implemented as a small reusable in-app context-menu component (webviews have no native menus); keyboard
reachable (context-menu key / Shift+F10) and Escape closes; destructive items (*Delete*) get the existing confirm.

### 1.4 Models list with right-click context menu

**Accepted**, same component and same convention: *Open in Editor*, *Open in new window*, *Open in external editor*
(.json → default editor; optionally "Open in Blockbench" when installed — already supported in Diff & Repair),
*Export copy…*, *Reveal*, *Copy path*, *Properties*. Model list should include item definitions too (already
listed alongside models since beta.13).

### 1.5 Edit / import / create new textures or models

**Accepted.** Additions to the existing *New* row in the Model Editor and to the Texture Browser:

- Textures: *Import image…* (PNG validated, optional resize to power-of-two), *New texture…* — blank of chosen size
  (16/32/64/128) with optional template (solid colour, checker placeholder, transparent), then opens in the editor.
  Drag-and-drop of an image file onto a list imports it at the matching path.
- Models: *New model from template…* gallery (cube, slab, stairs, door, plant/cross, fence post, flat item sprite —
  the presets already exist inside the visual editor; this just exposes them as starting points), and
  *Import model JSON…* with parent/texture validation. Both write into the pack and open in the editor.
- Models already support "New row" from presets; the gallery is the missing user-facing entry point.

### 1.6 "In the editor we must have any tool that is useful"

**Accepted as a direction, not as an infinite wishlist.** Concrete tool set proposed, in priority order:

1. Selection foundation: rectangle select, magic wand (§1.9), select all / deselect, move selection, copy / cut /
   paste (inside the window and across windows via the system clipboard when possible).
2. Shapes: line, rectangle, ellipsis, with a pixel-perfect option; outline / filled toggle.
3. Adjustments: hue / saturation (§1.10), brightness / contrast, desaturate, invert, grayscale, replace colour.
4. Utilities: mirror X / mirror Y painting symmetry, grid overlay, tile-preview (4×4 tiling to judge seams),
   zoom to fit / 1:1, keyboard shortcuts on every tool, multi-step undo/redo.
5. Later, if still useful: clone/stamp, dither, noise, outline helper.

Kept out on purpose: anything that makes it a full painting suite (layers, blend modes, fonts) — at that point an
external editor / Blockbench is the better tool and we already offer "Open in external editor".

### 1.7 Editors open in a new window

**Accepted, with a suggested architecture.** Tauri supports multiple webview windows; each would load the same
frontend with a route like `window=texture&rel=…` and register its own editor shell. Requirements:

- A small Rust command to open/focus an editor window (no extra capability permissions needed for the webview;
  frontend stays sandboxed by CSP).
- Cross-window sync: saves broadcast a Tauri event ("pack-changed") so the main window refreshes counts, the
  texture/model lists and the other editors' "modified on disk" badge.
- Closing a window with unsaved pixels asks the usual confirm inside that window.

Suggestion (refinement): make the editor shell support **tabs** first ("Open in editor" opens a tab in the main
window) and "Open in new window" pops a tab out. That gives the multi-open experience the user wants without
requiring a separate OS window for every texture; see §1.8.

### 1.8 Multiple open textures/models, picking colours from other textures

**Accepted; this is the hardest item on the list and needs a design decision.** Two possible shapes:

- **Tabs in one editor window (suggested first).** The editor keeps N open documents as tabs. The eyedropper can
  sample from the *active* tab; to sample from another texture the user switches tabs (or pins a "Reference" pane
  showing a second document beside the canvas while painting on the first). This solves "pick colours from other
  textures" without OS windows, and is the natural base for §1.7's pop-out.
- **True OS windows with cross-window picking.** Each window is its own document; picking a colour from another
  window then needs either a message bus or a **screen eyedropper** (Rust command sampling the pixel under the
  cursor on the desktop — Windows API `GetCursorPos` + `GetPixel`/magnification). The screen eyedropper is ~40
  lines and is genuinely more useful ("pick the colour I see in the browser or another app"), and it also works
  for a window that overlaps the editor.

Suggestion: build tabs + reference pane first (v4.1), and the pop-out-window + screen eyedropper as the polish step.

### 1.9 Magic wand in the texture editor

**Accepted.** Flood-fill selection by colour with a tolerance slider (0–100 %), contiguous or global toggle, and
"add to selection" modifier. Needs the selection-mask foundation from §1.6; all region operations (fill, delete,
hue/saturation, copy) then apply to the mask. Marching-ants overlay drawn on a separate canvas so the sprite is
never modified. Straightforward canvas work; the tolerance comparison is on RGBA (alpha included).

### 1.10 Hue / saturation adjustment for the selected area or the whole texture

**Accepted.** An *Adjust…* panel: sliders for hue (−180…180°), saturation (−100…100), lightness/value, plus
brightness/contrast in the same panel. Live preview is drawn on a preview buffer; *Apply* writes to the undo stack,
*Cancel* restores. Target = active selection mask if there is one, otherwise the whole texture — exactly as asked.

### 1.11 Categories for textures and models

**Accepted.** Category chips above the list, derived from the pack path using the vanilla 26.x taxonomy
already embedded in the app (`vanilla_26_4_paths.json`): Items, Blocks, Entity, Armour, GUI, HUD, Particles,
Mob effects, Paintings, Environment, Font, Colormap, Misc/Other. Rules: exact path segment match where vanilla
has one, then a documented fallback map (`textures/item` → Items, `textures/block` → Blocks, `textures/models/armor`
→ Armour, `textures/gui` → GUI…), unknown paths → Other. Never hides files: "All" is always the first chip, and
search works across categories. Same for models: Blocks / Items / Item definitions / Other. Later optional:
user tags saved in pack meta (out of scope for now).

### 1.12 Editor must show colour codes

**Needs one clarification** (see §3): do you mean hexadecimal/RGB readouts for pixels (e.g. `#7F3A12 · RGBA 127,58,18,255`
under the cursor, and hex input in the colour picker), or Minecraft's `§` formatting codes / named colours for text
(description, lang files)? Suggested default: show hex + RGB + RGBA everywhere in the pixel tools, and add a small
Minecraft colour-name lookup in the text-editing places; full `§` text-code editing belongs to a lang/description
tool, not the pixel editor.

### 1.13 Recent colours in the editor

**Accepted — cheap and useful.** A "Recent" strip before the extracted texture palette, filled from every colour the
user picked or painted (deduplicated, most-recent-first, capped ~24), persisted in `config.json` so it survives
restarts. Current colours on the strip can be clicked to select and right-clicked to remove.

### 1.14 Animated textures in the texture editor

**Accepted — extend, do not reinvent.** The `.png.mcmeta` read/write, JSON editor and strip playback already exist.
Missing user-facing pieces, in order: an **animation strip builder** (pick frame width/height or column count → the
editor cuts the sprite sheet into frames and writes the `.mcmeta`), **timing controls** (default frame time,
per-frame durations, `interpolate` toggle → written into the JSON), a **frame timeline** for reordering/duplicating
frames, and a preview that loops at the real speed. A "This is an animated texture" badge in the Texture Browser and
the right-click *Properties*.

---

## 2. Roadmap

Ordered by user value per effort. Each phase is its own beta series; stable v3.0.0 can ship from beta.15 as the base
checkpoint before v4 work starts (or v4 work can begin straight away — your call).

### v4.0 — "Home and Jobs" (declutter) — *the phase that changes how the app feels*
- Home screen with job cards + Open recent + Advanced.
- Guided mode: sidebar filtered per job; job breadcrumb in the header; Advanced toggle persisted.
- Job flows wired end to end: Migrate (existing pipeline, one click), Create new pack wizard (empty / vanilla skeleton /
  vanilla folders / clone custom), Validate, Change version (format numbers update + 1.12 migration route), Open & edit.
- Job-complete dialog with contextual next steps.
- Sidebar regrouped: Home / Jobs; in Advanced: Tools, Editors, Pack health, Library.
- Acceptance: a first-time user can go from launch to a validated, exported pack without ever seeing the full sidebar;
  every existing workspace still reachable from Advanced.

### v4.1 — "Lists and Context" — *faster everything*
- Reusable context-menu component (mouse + keyboard) on Texture Browser, Model Editor lists, Vanilla Library,
  Inspector (same actions where meaningful).
- Import / New texture dialog (sizes, templates) and New model gallery + Import model JSON.
- Texture and Model categories (chips, path taxonomy, Other fallback), search across categories.
- Editor **tabs** (multi-document) with reference pane for colour picking; "pop out to new window" (Tauri window +
  cross-window `pack-changed` events) and the screen eyedropper command.
- Acceptance: right-click works on both lists; a new texture can be created and painted in under 10 seconds;
  two textures open at once with colour picked from one to the other; pop-out window saves and main window reflects it.

### v4.2 — "Texture Studio" — *the editor grows up*
- Selection foundation: rectangle select, magic wand (tolerance, contiguous/global, add), select all / none,
  copy/cut/paste, move selection, marching ants.
- Shapes: line, rectangle, ellipse (pixel-perfect, fill/outline).
- Adjust panel: hue/saturation/lightness, brightness/contrast, desaturate, invert, grayscale, replace colour —
  applied to selection or whole texture, live preview, undoable.
- Mirror X / Y symmetry, grid overlay, tile preview, shortcuts, multi-step undo/redo polish.
- Colour UX: hex/RGB/RGBA readout + input, recent colours persisted, palette extraction.
- Animation: strip builder, timing controls, frame timeline, real-speed looping preview; browser badge.
- Acceptance: cut a mob's eyes out with the wand, shift their hue, save; build an animated texture from a 4×4 strip
  with per-frame timing and see it animate in-game preview.

### v4.3 — "Models and Export" — *closing the loop on models*
- Model Editor: import/new gallery polish, context-menu hookups, external editor choice (Blockbench), per-element
  face picking convenience, texture categories in the texture picker.
- Export polish: Export selected textures/models as ZIP, right-click *Export copy…*, drag-out where supported.
- Acceptance: create a model from a gallery template, import its texture, export both, open in game.

### v4.4 — "Versions and Bases" — *shipped as v4.4.0-beta.1 (older migration targets)*
- ✅ Older migration targets: **1.20.1** and **1.16.5** (pack_format 15 / 6) alongside the current 26.x target.
  Each target profile is built from that version's official client jar by `scripts/build_target_profiles.py`
  (asset path manifest, entity texture sizes for the UV aspect check, rename maps projected from the 26.x maps —
  a target is only accepted at ≥ 80 % rename coverage). Armour stays in `textures/models/armor/` for older
  targets; the 1.12 cow fits 1.16.5/1.20.1 and is carried over (26.x still refuses it). New targets are added
  by appending a spec to TARGETS in the script and re-running it.
- Vanilla-folder copy options in the new-pack wizard (if not already delivered in v4.0).
- ✅ Deferred editor utilities: **Stamp** clone-brush tool (T), **Dither** (50% checkerboard fill) and **Outline** — shipped in v4.5.0-beta.1, together with migration targets **1.19.4** and **1.18.2**.
- ✅ **Custom pack target (merge into a base pack)** — *Another pack folder…* on the Migrate screen (v4.6.0-beta.1, merge semantics in v4.7.0-beta.1): the output starts as a full copy of the chosen pack and the migrated source files are layered on top; base pack metadata and files your pack does not provide are carried over.

---

## 3. Decisions (recorded 2026-12-24)

1. **"Colour codes" = HEX and RGB.** The pixel tools show hex + RGB/RGBA readouts under the cursor and in the colour
   picker, and accept hex input. Minecraft `§` text formatting codes are **not** part of the pixel editor.
2. **Multi-open editors — tabs + reference pane first.** One editor window holds tabs for the open textures/models,
   with a side reference pane showing a second texture so colours can be picked from it. Separate OS windows (pop-out)
   come later in v4.1. This confirms §1.7/§1.8 as written.
3. **Versions — 26.x only until v4.4.** Change version / format-number updates stay on 26.x for now. Migration to older
   targets (1.8, 1.12, 1.16 …, whichever maps build reliably) is deferred to **v4.4**, data-driven: each target needs
   its own rename map and vanilla path list, built from that version's client jar the same way the 26.4 maps were; the
   UI will only list targets with complete map data.
4. **Stable v3.0.0 — promoted.** v3.0.0 shipped stable from beta.15 on 2026-12-24; v4 work starts as v4.0 betas on
   top of it.
