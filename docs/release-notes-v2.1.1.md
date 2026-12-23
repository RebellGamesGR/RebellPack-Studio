# RebellPack Studio v2.1.1

A small update-services release: **Skip this version** in the update dialog, and the first release delivered through the
automatic updater itself.

## Downloads

| File | Size | SHA-256 |
| --- | --- | --- |
| `RebellPack-Studio-2.1.1-x64-setup.exe` (Windows installer — recommended, enables automatic updates) | 2.1 MB | `f380fb8d40a334ffd7855977f4f0662f6a98d17ae651dbd3ac1c7943dcf85853` |
| `RebellPack-Studio-2.1.1-windows-x64-portable.zip` (unzip & run; updated by downloading the new ZIP) | 2.5 MB | `3a809e2e983bfe06b120a125d14fb29b4bfae118dcb1e099acb289728cfa707c` |

Windows 10/11 x64, Microsoft Edge WebView2 runtime. Unsigned binaries — SmartScreen may ask for **More info → Run anyway**.

## What's new

- **Skip this version.** The update dialog now has a *Skip this version* button next to *Later* and *Install update*.
  A skipped version stays quiet in the startup check and in the sidebar's update button until a newer release appears;
  **Check for updates** on the About page always shows it, and installing any update clears the skip. The About page
  shows which version is currently skipped, with a *Clear* button (`skip_version` in the config file).
- Version 2.1.0 installs update themselves to 2.1.1 through GitHub Releases — the release's `latest.json` points at the
  installer above and carries its signature.

## Notes

- v2.0.0 predates the updater and must be replaced once by installing the v2.1.1 setup.
- The portable ZIP is not self-updating.
