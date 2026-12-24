# Installing RebellPack Studio — unsigned builds

RebellPack Studio's binaries are **not code-signed with a commercial certificate**. Windows, macOS and Linux all let
the app run, but Windows and macOS show a warning the first time. This page says exactly what you will see and what to
click. Nothing is wrong with the download — the warnings appear because there is no paid certificate attached to the
binaries, not because anything was detected in them.

If you prefer to trust nothing, every release also ships `SHA256SUMS.txt` and repeats the checksums in the release
notes — see [Verify your download](#verify-your-download) at the end.

---

## Windows 10 / 11 (x64)

Files: `RebellPack-Studio-<ver>-x64-setup.exe` (installer, auto-updates) or `RebellPack-Studio-<ver>-windows-x64-portable.zip`
(unzip and run `RebellPack Studio.exe` from the `RebellPack Studio <ver>` folder; no install, no auto-update).

1. Double-click the installer (or run the portable exe).
2. Windows shows a blue dialog: **"Windows protected your PC"** — *Microsoft Defender SmartScreen prevented an
   unrecognized app from starting.*
3. Click **More info** (small link under the text), check that the app is *RebellPack Studio* and the publisher is
   *Unknown publisher*, then click **Run anyway**.
4. The installer runs per-user — no administrator prompt, no UAC. It installs under
   `%LOCALAPPDATA%\Programs\RebellPack Studio` and creates Start-menu and desktop shortcuts.

The SmartScreen prompt is remembered per file. If you download a new version, it may ask once more.

If your browser instead shows a "file isn't commonly downloaded" warning, choose **Keep** (or **Keep anyway**) before
running it.

Requirement: the **Microsoft Edge WebView2 runtime** (preinstalled on Windows 11 and current Windows 10; the installer
bundles it when missing).

## macOS 10.15 or newer (universal — Apple Silicon and Intel)

Files: `RebellPack-Studio-<ver>-macos-universal.dmg` (drag to Applications) or `...-macos-universal.zip` (unzip, drag
`RebellPack Studio.app` to Applications).

The macOS builds are **ad-hoc signed** — enough for Apple Silicon to run them at all — but they are **not notarized**
by Apple, because that needs a paid Apple Developer ID certificate. On first launch macOS will refuse:

> **"RebellPack Studio" Not Opened.** Apple could not verify "RebellPack Studio" is free of malware that may harm your
> Mac or compromise your privacy.

Any of the three methods below lets it run (you only have to do this once per download):

**Method A — System Settings (recommended; works on every macOS from 10.15 to the current release)**

1. Try to open RebellPack Studio once, then dismiss the warning (**Done**).
2. Open **System Settings** (or *System Preferences* on older macOS) → **Privacy & Security**.
3. Scroll down to the **Security** section. You will see *"RebellPack Studio" was blocked to protect your Mac* →
   click **Open Anyway**.
4. Confirm with Touch ID or your password, then click **Open**.
5. From now on the app opens normally and can be updated from inside the app.

**Method B — right-click (macOS 15 Sequoia and newer: use Method A instead)**

1. In **Finder → Applications**, right-click (or Control-click) **RebellPack Studio**.
2. Choose **Open**, then confirm **Open** in the dialog.

**Method C — remove the quarantine flag in Terminal**

```bash
xattr -dr com.apple.quarantine "/Applications/RebellPack Studio.app"
open "/Applications/RebellPack Studio.app"
```

Why the warning: the app is signed with an ad-hoc signature (so Apple Silicon hardware will execute it) instead of an
Apple Developer ID certificate, and it has not been through Apple's notarization service. If you build the app yourself
from source, macOS behaves the same way unless you sign it with your own Developer ID.

## Linux (x64)

Files: `RebellPack-Studio-<ver>-linux-x64.deb` (Debian / Ubuntu package) or `RebellPack-Studio-<ver>-linux-x64.AppImage`
(single file, auto-updates).

**Debian / Ubuntu / Linux Mint**

```bash
sudo apt install ./RebellPack-Studio-<ver>-linux-x64.deb
```

`apt` pulls in the runtime dependency (WebKitGTK 4.1) automatically. After installation, launch *RebellPack Studio*
from your applications menu or run `rebellpack-studio` in a terminal.

If you prefer `dpkg`: `sudo dpkg -i RebellPack-Studio-<ver>-linux-x64.deb`, then `sudo apt -f install` for the
dependencies.

**AppImage**

```bash
chmod +x RebellPack-Studio-<ver>-linux-x64.AppImage
./RebellPack-Studio-<ver>-linux-x64.AppImage
```

If you use a file manager instead: right-click the file → *Properties* → *Permissions* → allow executing it, then
double-click. On Ubuntu 22.04 the AppImage needs FUSE 2: `sudo apt install libfuse2`. On systems without it, run it with
`./RebellPack-Studio-<ver>-linux-x64.AppImage --appimage-extract-and-run`.

Linux has no signature warning. The AppImage bundles WebKitGTK; the `.deb` uses the distribution's copy.

## Verify your download

Each release lists `SHA256SUMS.txt` and repeats every checksum in the release notes. Compare the hash of the file you
downloaded against it:

Windows (PowerShell or cmd)

```powershell
Get-FileHash .\RebellPack-Studio-<ver>-x64-setup.exe -Algorithm SHA256
```

macOS Terminal

```bash
shasum -a 256 ~/Downloads/RebellPack-Studio-<ver>-macos-universal.dmg
```

Linux Terminal

```bash
sha256sum ~/Downloads/RebellPack-Studio-<ver>-linux-x64.AppImage
```

## Updates by platform

| Install type | How it updates |
| --- | --- |
| Windows installer | In-app updater (About → Check for updates, or the automatic check on start-up) |
| Windows portable ZIP | Download a new release and replace the folder; keep your `data\` folder |
| Linux AppImage | In-app updater (the AppImage replaces itself; run it from a writable folder) |
| Linux `.deb` | Download and install the new `.deb` |
| macOS `.dmg` / `.zip` | Download a new release and replace the app in Applications (the macOS in-app updater entries exist in `latest.json` but are not field-tested yet) |

## Known platform differences

- **Screen colour picker** (the "Pick from screen" button in the Texture Editor) is Windows-only for now. The eyedropper
  inside a texture, the reference pane and typing a hex code work on every platform; on macOS and Linux the button
  explains this instead of picking.
- **Linux and macOS builds** are compiled and tested on real GitHub runners for every release (typecheck, Rust tests,
  bundle build) but have not yet had a full manual run-through on physical Linux / macOS machines by the maintainer.
  If something misbehaves, please open an issue with your distribution / macOS version.
