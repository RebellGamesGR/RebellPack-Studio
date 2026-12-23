RebellPack Studio {{VERSION}} — portable build (Windows x64)
===========================================================

RebellPack Studio is a workflow-oriented toolkit for Minecraft resource packs:
migrate (1.12 -> 26.x), validate, repair, browse textures, edit model JSON,
check/slice GUI sheets, manage backups, create template packs and export a
clean installable ZIP.

RUN
  Double-click "RebellPack Studio.exe". No installation needed.
  Requires the Microsoft Edge WebView2 runtime (preinstalled on Windows 11 and
  current Windows 10). Windows 10/11 x64 only.

FIRST STEPS
  1. Click the pack chip in the top bar and select your resource pack folder.
  2. Open "Workflow" and run Migration if the pack is from 1.12 (output: <name>_26.3).
  3. Run Validate and repair anything it flags.
  4. Browse textures / edit models / GUI tools as needed.
  5. Run Export Pack to build <pack>_export.zip.

SAFETY
  Repair, auto-fix, batch remap and backup restore never overwrite existing
  work: they create a timestamped backup ZIP or a new sibling folder first.

UPDATES
  Installed copies (the setup installer) update themselves from GitHub Releases:
  the studio checks for a new version on start and from About -> Updates.
  The portable build is updated by downloading the new portable ZIP.

SETTINGS
  %APPDATA%\RebellPackStudio\config.json  (last pack, dark/light theme)
  The studio also reads the legacy %APPDATA%\RebellCraftStudio\config.json.

  The binary is not code-signed, so Windows SmartScreen may warn on first
  launch: choose "More info" -> "Run anyway".

Project, documentation and issues:
  https://github.com/RebellGamesGR/RebellPack-Studio

MIT License. Not an official Minecraft product; not associated with Mojang or Microsoft.
