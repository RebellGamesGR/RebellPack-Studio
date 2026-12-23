//! Asset diff between two packs (port of the compare() section of diff_repair_blockbench.py).

use serde::Serialize;
use std::collections::BTreeSet;
use std::path::Path;

use crate::fsutil;

const MAX_LISTS: usize = 2000;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DiffResult {
    pub old_files: u32,
    pub new_files: u32,
    pub added_count: u32,
    pub removed_count: u32,
    pub added: Vec<String>,
    pub removed: Vec<String>,
    pub truncated: bool,
}

fn file_set(dir: &str) -> Result<BTreeSet<String>, String> {
    let d = fsutil::trimmed(dir);
    let root = Path::new(&d);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {d}"));
    }
    Ok(fsutil::walk_files(root)
        .iter()
        .map(|p| fsutil::rel_forward(root, p))
        .collect())
}

pub fn diff_packs(old_dir: &str, new_dir: &str) -> Result<DiffResult, String> {
    let old_files = file_set(old_dir)?;
    let new_files = file_set(new_dir)?;
    let removed: Vec<String> = old_files.difference(&new_files).cloned().collect();
    let added: Vec<String> = new_files.difference(&old_files).cloned().collect();
    let truncated = added.len() > MAX_LISTS || removed.len() > MAX_LISTS;
    Ok(DiffResult {
        old_files: old_files.len() as u32,
        new_files: new_files.len() as u32,
        added_count: added.len() as u32,
        removed_count: removed.len() as u32,
        added: added.into_iter().take(MAX_LISTS).collect(),
        removed: removed.into_iter().take(MAX_LISTS).collect(),
        truncated,
    })
}
