//! Backup listing and restore (port of tools/backup_manager.py).
//! Restoring always extracts to a NEW folder and never overwrites the current pack.

use chrono::{DateTime, Local};
use serde::Serialize;
use std::fs;
use std::path::Path;

use crate::fsutil;
use crate::repair::timestamp;
use crate::ziputil;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BackupEntry {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub modified: String,
}

/// Backups live next to the pack as `<pack name>_backup_<timestamp>.zip`.
pub fn list_backups(pack_dir: &str) -> Result<Vec<BackupEntry>, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }
    let parent = root.parent().map(|p| p.to_path_buf());
    let base = fsutil::file_name_of(&dir);
    let prefix = format!("{base}_backup_");
    let mut entries: Vec<BackupEntry> = Vec::new();
    if let Some(parent) = parent {
        if let Ok(rd) = fs::read_dir(&parent) {
            for entry in rd.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if !(name.starts_with(&prefix) && name.to_lowercase().ends_with(".zip")) {
                    continue;
                }
                let full = entry.path();
                let meta = match fs::metadata(&full) {
                    Ok(m) => m,
                    Err(_) => continue,
                };
                let modified = meta
                    .modified()
                    .ok()
                    .map(|t| {
                        let dt: DateTime<Local> = t.into();
                        dt.format("%Y-%m-%d %H:%M:%S").to_string()
                    })
                    .unwrap_or_default();
                entries.push(BackupEntry {
                    path: full.to_string_lossy().to_string(),
                    name,
                    size: meta.len(),
                    modified,
                });
            }
        }
    }
    entries.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(entries)
}

/// Extract `zip_path` into `<pack>_restored_<timestamp>` and return that folder.
pub fn restore_backup(zip_path: &str, pack_dir: &str) -> Result<String, String> {
    let zip = Path::new(zip_path);
    if !zip.is_file() {
        return Err(format!("Backup file does not exist: {zip_path}"));
    }
    let dir = fsutil::trimmed(pack_dir);
    if dir.is_empty() {
        return Err("Select the pack the backup belongs to first.".into());
    }
    let dest = format!("{dir}_restored_{}", timestamp());
    ziputil::extract_zip(zip, Path::new(&dest))?;
    Ok(dest)
}
