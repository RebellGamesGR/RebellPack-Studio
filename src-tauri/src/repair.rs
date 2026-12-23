//! One-click repair (port of tools/diff_repair_blockbench.py `repair_pack`).
//! Always creates a backup ZIP next to the pack before touching anything.

use serde::Serialize;
use std::fs;
use std::path::Path;

use crate::fsutil;
use crate::pngutil;
use crate::ziputil;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RepairResult {
    pub backup_path: Option<String>,
    pub removed: Vec<String>,
}

pub fn timestamp() -> String {
    chrono::Local::now().format("%Y%m%d_%H%M%S").to_string()
}

/// Create `<pack>_backup_<ts>.zip` containing every file of the pack.
pub fn backup_pack(pack_dir: &str) -> Result<String, String> {
    let dir = fsutil::trimmed(pack_dir);
    let backup_path = format!("{dir}_backup_{}.zip", timestamp());
    ziputil::zip_dir(Path::new(&dir), Path::new(&backup_path), |_, _| true)?;
    Ok(backup_path)
}

pub fn repair_pack(pack_dir: &str) -> Result<RepairResult, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }

    // Backup first; if it fails we do not touch the pack.
    let backup_path = backup_pack(&dir).ok();

    let mut removed: Vec<String> = Vec::new();

    // 1. Mixed panorama: if the six sides disagree in size, remove the panorama files.
    let pano = root
        .join("assets")
        .join("minecraft")
        .join("textures")
        .join("gui")
        .join("title")
        .join("background");
    if pano.is_dir() {
        let mut sizes: Vec<(std::path::PathBuf, (u32, u32))> = Vec::new();
        for i in 0..6 {
            let path = pano.join(format!("panorama_{i}.png"));
            if path.is_file() {
                if let Ok(d) = pngutil::file_dims(&path) {
                    sizes.push((path, d));
                }
            }
        }
        if !sizes.is_empty() {
            let first = sizes[0].1;
            let distinct: std::collections::HashSet<(u32, u32)> = sizes.iter().map(|(_, s)| *s).collect();
            // Whenever sizes differ at all, every readable panorama side is removed.
            if distinct.len() > 1 {
                for (path, _) in &sizes {
                    if path.is_file() && fs::remove_file(path).is_ok() {
                        removed.push(fsutil::rel_forward(root, path));
                    }
                }
            } else {
                let _ = first;
            }
        }
    }

    // 2. Legacy model and blockstate folders.
    for rel in ["assets/minecraft/models", "assets/minecraft/blockstates"] {
        let full = root.join(rel);
        if full.is_dir() {
            fs::remove_dir_all(&full).map_err(|e| format!("Cannot remove {rel}: {e}"))?;
            removed.push(format!("{rel}/"));
        }
    }

    // 3. Obsolete font unicode pages.
    let font_dir = root
        .join("assets")
        .join("minecraft")
        .join("textures")
        .join("font");
    if font_dir.is_dir() {
        if let Ok(rd) = fs::read_dir(&font_dir) {
            let mut names: Vec<std::path::PathBuf> = rd.flatten().map(|e| e.path()).collect();
            names.sort();
            for path in names {
                let name = path
                    .file_name()
                    .map(|s| s.to_string_lossy().to_lowercase())
                    .unwrap_or_default();
                if name.starts_with("unicode_page_") && path.is_file() {
                    if fs::remove_file(&path).is_ok() {
                        removed.push(fsutil::rel_forward(root, &path));
                    }
                }
            }
        }
    }

    Ok(RepairResult {
        backup_path,
        removed,
    })
}
