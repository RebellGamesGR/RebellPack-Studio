//! Small path and filesystem helpers shared by the Rust tools.

use std::path::{Path, PathBuf};
use walkdir::WalkDir;

/// All files below `dir`, sorted for deterministic output.
pub fn walk_files(dir: &Path) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = WalkDir::new(dir)
        .follow_links(false)
        .into_iter()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().is_file())
        .map(|e| e.into_path())
        .collect();
    files.sort();
    files
}

/// `path` relative to `base`, with forward slashes (stable across platforms and inside ZIPs).
pub fn rel_forward(base: &Path, path: &Path) -> String {
    path.strip_prefix(base)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

/// Drop trailing slashes from a user-supplied folder path.
pub fn trimmed(dir: &str) -> String {
    dir.trim_end_matches(['/', '\\']).to_string()
}

/// Folder name of a path (no trailing slash required).
pub fn file_name_of(dir: &str) -> String {
    let t = trimmed(dir);
    Path::new(&t)
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default()
}

/// Parent folder of a path, as a string.
pub fn parent_of(dir: &str) -> String {
    let t = trimmed(dir);
    Path::new(&t)
        .parent()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default()
}

/// Sibling folder path: `<dir>_<suffix>`.
pub fn sibling(dir: &str, suffix: &str) -> String {
    format!("{}_{}", trimmed(dir), suffix)
}
