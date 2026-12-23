# RebellPack Studio v3.0.0-beta.14 — BETA

The portable ZIP is now genuinely portable.

## Portable mode

- A `portable.txt` marker next to the executable tells the studio to keep its data beside itself:

  - `data\config.json` — last pack, theme, preferences
  - `data\vanilla\client-26.4.1.jar` — the downloaded vanilla library

- Move or copy the whole folder (USB stick, another PC) and your settings come with it. In portable mode the host
  machine's `%APPDATA%\RebellPackStudio` (and legacy RebellCraftStudio) config is ignored, so nothing from the PC leaks
  into the stick. The Edge WebView2 cache still lives in `%LOCALAPPDATA%` — harmless, rebuilt automatically.
- The portable ZIP ships the marker next to the exe. The installer build has no marker and keeps `%APPDATA%` as
  before; delete `portable.txt` to switch a portable copy back.

## Also in this build

- `packaging/portable-README.txt` documents the portable layout, and `scripts/package_release.py` writes the marker
  file into the ZIP.
- Fresh v3 screenshots in `docs/screenshots/` (model editor with the interactive canvas, live preview, texture editor,
  pack hygiene, deploy, vanilla library) linked from the README.

## Verified

- Unit test for the marker detection; built copy run from a folder with `portable.txt`: config written to
  `data\config.json`, vanilla jar path reported as `data\vanilla\client-26.4.1.jar`.

## Notes

- Pre-release: stable stays on v2.3.0; beta.13 is superseded by this build.
