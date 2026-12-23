# RebellPack Studio v3.0.0-beta.3 — BETA

One improvement over beta.2, same feature set (Pack Hygiene, Texture Editor, Live Preview, Vanilla Library,
Deploy & Pack Info).

## Deploy finds portable launcher installs

- The Deploy page now also scans drive roots for portable PrismLauncher / MultiMC installs (`E:\PrismLauncher`,
  `D:\PrismLauncher`, `<drive>:\MultiMC`), not just the `%APPDATA%` locations. All instances of a portable install are
  listed with their `minecraft\resourcepacks` folders, so "Export & install" can drop the pack straight into the
  instance you pick. On the maintainer's machine that is 13 PrismLauncher instances including 26.4.1, 26.3 and 1.12.2.

## Notes

- Pre-release: stable stays on v2.3.0; beta.2 is superseded by this build.
