//! Clean ZIP export (port of tools/export_pack.py).

use serde::Serialize;
use std::path::Path;

use crate::fsutil;
use crate::ziputil;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub zip_path: String,
    pub files: u64,
}

/// True when the folder is a pre-1.13 (1.12-era) pack that has not been migrated:
/// `pack_format` 4 or lower in pack.mcmeta, or the old `textures/blocks` / `textures/items` layout.
/// Such a pack loaded in 26.x shows missing textures and black/missing block models.
pub fn is_legacy_pack(root: &Path) -> bool {
    let old_layout = root.join("assets/minecraft/textures/blocks").is_dir()
        || root.join("assets/minecraft/textures/items").is_dir();
    let old_format = std::fs::read_to_string(root.join("pack.mcmeta"))
        .ok()
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .and_then(|v| {
            v.pointer("/pack/pack_format")
                .and_then(|f| f.as_u64())
                .map(|f| f <= 4)
        })
        .unwrap_or(false);
    old_layout || old_format
}

pub const LEGACY_EXPORT_MESSAGE: &str = "This looks like a pre-1.13 (1.12) pack that has not been migrated — 26.x would show missing textures and models. Run Workflow → Migrate first, then export the migrated folder.";

pub fn export_pack(pack_dir: &str) -> Result<ExportResult, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }
    if is_legacy_pack(root) {
        return Err(LEGACY_EXPORT_MESSAGE.to_string());
    }
    let zip_path = format!("{dir}_export.zip");
    let files = ziputil::zip_dir(root, Path::new(&zip_path), |_full, rel| {
        !(rel.starts_with("__MACOSX/")
            || rel == ".DS_Store"
            || rel.ends_with("/.DS_Store")
            || rel.contains("/."))
    })?;
    Ok(ExportResult { zip_path, files })
}
