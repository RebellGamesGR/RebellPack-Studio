//! Launcher detection and one-click deploy (v3): find common Minecraft launcher folders,
//! copy the exported ZIP into an instance's `resourcepacks` folder and unpack dropped ZIPs.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

use crate::ziputil;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LauncherTarget {
    pub id: String,
    pub label: String,
    /// `resourcepacks` folder of this instance.
    pub resourcepacks: String,
    pub exists: bool,
    pub kind: String,
}

fn env_dir(key: &str) -> Option<PathBuf> {
    std::env::var_os(key)
        .map(PathBuf::from)
        .filter(|p| !p.as_os_str().is_empty())
}

fn home_dir() -> Option<PathBuf> {
    env_dir("HOME").or_else(|| env_dir("USERPROFILE"))
}

fn config_root() -> Option<PathBuf> {
    if cfg!(windows) {
        env_dir("APPDATA")
    } else if cfg!(target_os = "macos") {
        home_dir().map(|h| h.join("Library").join("Application Support"))
    } else {
        home_dir().map(|h| h.join(".config"))
    }
}

fn push_target(out: &mut Vec<LauncherTarget>, id: &str, label: &str, kind: &str, dir: &Path) {
    let rp = dir.join("resourcepacks");
    out.push(LauncherTarget {
        id: id.to_string(),
        label: label.to_string(),
        resourcepacks: rp.to_string_lossy().to_string(),
        exists: rp.is_dir(),
        kind: kind.to_string(),
    });
}

fn add_instances(out: &mut Vec<LauncherTarget>, id: &str, kind: &str, base: &Path, sub: &str) {
    if !base.is_dir() {
        return;
    }
    if let Ok(rd) = fs::read_dir(base) {
        let mut dirs: Vec<PathBuf> = rd.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
        dirs.sort();
        for d in dirs {
            let name = d.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            let inner = d.join(sub);
            if inner.is_dir() {
                push_target(out, &format!("{id}:{name}"), &format!("{kind} · {name}"), kind, &inner);
            }
        }
    }
}

/// Portable launcher installs (e.g. `E:\PrismLauncher`) live at a drive root instead of %APPDATA%.
fn drive_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    if cfg!(windows) {
        for letter in b'C'..=b'Z' {
            let p = PathBuf::from(format!("{}:\\", letter as char));
            if p.is_dir() {
                roots.push(p);
            }
        }
    }
    roots
}

/// Detect common launchers and their `resourcepacks` folders across platforms.
pub fn detect_launchers() -> Vec<LauncherTarget> {
    let mut out: Vec<LauncherTarget> = Vec::new();

    // Default (vanilla launcher) game folder
    let dot_mc: Option<PathBuf> = if cfg!(windows) {
        env_dir("APPDATA").map(|p| p.join(".minecraft"))
    } else if cfg!(target_os = "macos") {
        home_dir().map(|h| h.join("Library").join("Application Support").join("minecraft"))
    } else {
        home_dir().map(|h| h.join(".minecraft"))
    };
    if let Some(base) = &dot_mc {
        if base.is_dir() {
            push_target(&mut out, "vanilla", "Minecraft (launcher default)", "vanilla", base);
        }
    }

    if let Some(cfg_root) = config_root() {
        add_instances(
            &mut out,
            "prism",
            "Prism",
            &cfg_root.join("PrismLauncher").join("instances"),
            "minecraft",
        );
        add_instances(
            &mut out,
            "modrinth",
            "Modrinth",
            &cfg_root.join("ModrinthApp").join("profiles"),
            "",
        );
        add_instances(
            &mut out,
            "multimc",
            "MultiMC",
            &cfg_root.join("MultiMC").join("instances"),
            ".minecraft",
        );
        add_instances(
            &mut out,
            "gdlauncher",
            "GDLauncher",
            &cfg_root.join("gdlauncher_next").join("instances"),
            "",
        );
    }
    if cfg!(windows) {
        if let Some(home) = home_dir() {
            add_instances(
                &mut out,
                "curseforge",
                "CurseForge",
                &home.join("curseforge").join("minecraft").join("Instances"),
                "",
            );
        }
    }
    if cfg!(target_os = "linux") {
        // Flatpak installs keep their data under ~/.var/app/<app-id>/data instead of ~/.config.
        if let Some(home) = home_dir() {
            add_instances(
                &mut out,
                "prism-flatpak",
                "Prism (Flatpak)",
                &home
                    .join(".var")
                    .join("app")
                    .join("org.prismlauncher.PrismLauncher")
                    .join("data")
                    .join("PrismLauncher")
                    .join("instances"),
                "minecraft",
            );
        }
    }
    // Portable installs: an unpacked PrismLauncher / MultiMC sitting at a drive root (D:\PrismLauncher, E:\PrismLauncher ...).
    for root in drive_roots() {
        add_instances(
            &mut out,
            "prism",
            "Prism",
            &root.join("PrismLauncher").join("instances"),
            "minecraft",
        );
        add_instances(
            &mut out,
            "multimc",
            "MultiMC",
            &root.join("MultiMC").join("instances"),
            ".minecraft",
        );
    }
    // dedupe by resourcepacks path
    let mut seen = std::collections::HashSet::new();
    out.retain(|t| seen.insert(t.resourcepacks.to_lowercase()));
    out
}

/// Turn a user-picked folder into the `resourcepacks` folder to install into.
/// Accepts the resourcepacks folder itself, a game folder (containing `resourcepacks`), a Prism/MultiMC
/// instance root (containing `minecraft/`), or any other folder (→ `<folder>/resourcepacks`).
pub fn resolve_resourcepacks(input: &str) -> String {
    let dir = crate::fsutil::trimmed(input.trim());
    if dir.is_empty() {
        return String::new();
    }
    let p = Path::new(&dir);
    let base = p
        .file_name()
        .map(|n| n.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if base == "resourcepacks" {
        return dir.clone();
    }
    let mc_rp = p.join("minecraft").join("resourcepacks");
    if mc_rp.is_dir() {
        return mc_rp.to_string_lossy().to_string();
    }
    let rp = p.join("resourcepacks");
    if rp.is_dir() {
        return rp.to_string_lossy().to_string();
    }
    if p.join("minecraft").is_dir() {
        return mc_rp.to_string_lossy().to_string();
    }
    rp.to_string_lossy().to_string()
}

/// Copy an exported pack ZIP into a `resourcepacks` folder (creating the folder if needed).
pub fn deploy_pack(resourcepacks_dir: &str, zip_path: &str) -> Result<String, String> {
    let zip = Path::new(zip_path);
    if !zip.is_file() {
        return Err(format!("Pack ZIP does not exist: {zip_path}"));
    }
    let dir = crate::fsutil::trimmed(resourcepacks_dir);
    if dir.is_empty() {
        return Err("Choose a launcher / resourcepacks folder first.".into());
    }
    fs::create_dir_all(&dir).map_err(|e| format!("Cannot create resourcepacks folder: {e}"))?;
    let name = zip
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "pack.zip".to_string());
    let dest = Path::new(&dir).join(name);
    fs::copy(zip, &dest).map_err(|e| format!("Cannot copy pack into {dir}: {e}"))?;
    Ok(dest.to_string_lossy().to_string())
}

/// Extract a dropped ZIP next to itself and return the new folder (used by drag & drop).
pub fn unpack_zip(zip_path: &str) -> Result<String, String> {
    let zip = Path::new(zip_path);
    if !zip.is_file() {
        return Err(format!("Not a file: {zip_path}"));
    }
    let stem = zip
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "pack".to_string());
    let parent = zip.parent().map(|p| p.to_path_buf()).unwrap_or_else(|| PathBuf::from("."));
    let mut dest = parent.join(&stem);
    let mut n = 2;
    while dest.exists() {
        dest = parent.join(format!("{stem}_{n}"));
        n += 1;
        if n > 50 {
            return Err("Could not find a free folder name to unpack into.".into());
        }
    }
    ziputil::extract_zip(zip, &dest)?;
    Ok(dest.to_string_lossy().to_string())
}
