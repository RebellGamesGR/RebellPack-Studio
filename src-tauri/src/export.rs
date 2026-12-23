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

pub fn export_pack(pack_dir: &str) -> Result<ExportResult, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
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
