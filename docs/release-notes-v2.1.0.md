# RebellPack Studio v2.1.0

**Automatic updates from GitHub Releases.** The installed app now keeps itself current: it checks for a newer release on
start, shows the release notes, downloads the signed installer, verifies the signature and installs it over the current
version — packs and settings are never touched.

## Downloads

| File | Size | SHA-256 |
| --- | --- | --- |
| `RebellPack-Studio-2.1.0-x64-setup.exe` (Windows installer — recommended, enables automatic updates) | 2.1 MB | `8f44fb7868ea46b1d7f5554feae5da7c5335f36e244b8c30586ae5995805d6de` |
| `RebellPack-Studio-2.1.0-windows-x64-portable.zip` (unzip & run; updated by downloading the new ZIP) | 2.5 MB | `68b92a9f5d02272c8f3056e875e23192eaf53cd385e1ef2d7ed98ae086ac69f2` |

Windows 10/11 x64, Microsoft Edge WebView2 runtime (preinstalled on Windows 11). The binaries are not code-signed —
SmartScreen may ask you to confirm with **More info → Run anyway**.

## What's new

- **Automatic updates.** The app reads `latest.json` from the newest release a couple of seconds after starting (and on
  demand from the sidebar's **Check for updates** button). When a newer version exists you get a dialog with the version
  jump, the release notes and **Install update / Later**. Installing downloads the signed installer into a temp folder,
  verifies it with the public key compiled into the app and runs it over the current installation; the app restarts
  into the new version by itself.
- **Updates card on the About page** — current version, last check result and a switch to turn the startup check off
  (`auto_check_updates` in `%APPDATA%\RebellPackStudio\config.json`).
- **Version from the binary** — the sidebar, status bar and About page now show the running version instead of
  hard-coded text.
- Release pipeline publishes `latest.json` plus the signed installer. The updater signature is a minisign signature
  over the installer; a package without a valid signature is refused by the updater.

## How the updater is wired

- Plugin: `tauri-plugin-updater` + `tauri-plugin-process` (relaunch), permissions `updater:default` and
  `process:default`.
- Endpoint: `https://github.com/RebellGamesGR/RebellPack-Studio/releases/latest/download/latest.json`.
- Manifest per release: `version`, `notes`, `pub_date`, `platforms.windows-x86_64.{signature,url}`; the URL points at
  the installer asset of that release and the signature is the installer's `.sig` file.
- Install mode: passive (the NSIS installer shows its progress window, then the app restarts).

## Notes

- v2.0.0 was published before the updater existed — it cannot update itself. Install v2.1.0 once and every later
  release updates automatically.
- The portable ZIP is not self-updating: grab the new ZIP from each release.
- Everything from v2.0.0 is unchanged: migrate 1.12 packs to 26.x, validate, diff & repair with backup ZIPs, texture
  browser with protected resize, model JSON editor and remap, inspector, GUI checker and sheet slicer, backup manager,
  template pack creator, clean ZIP export. See the [README](https://github.com/RebellGamesGR/RebellPack-Studio#readme).
