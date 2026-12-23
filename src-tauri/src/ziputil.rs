//! ZIP helpers built on the `zip` crate: create from a folder, extract, list entries.

use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::Path;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::fsutil;

/// Zip every file under `dir` into `zip_path`. `skip(full_path, rel_forward)` returning false omits a file.
/// Returns the number of entries written.
pub fn zip_dir<F: Fn(&Path, &str) -> bool>(
    dir: &Path,
    zip_path: &Path,
    skip: F,
) -> Result<u64, String> {
    if !dir.is_dir() {
        return Err(format!("folder does not exist: {}", dir.display()));
    }
    if let Some(parent) = zip_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("cannot create folder: {e}"))?;
    }
    let file = File::create(zip_path).map_err(|e| format!("cannot create zip: {e}"))?;
    let mut zw = ZipWriter::new(BufWriter::new(file));
    let mut count = 0u64;
    for full in fsutil::walk_files(dir) {
        let rel = fsutil::rel_forward(dir, &full);
        if !skip(&full, &rel) {
            continue;
        }
        let options = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Deflated)
            .unix_permissions(0o644);
        zw.start_file(rel.as_str(), options)
            .map_err(|e| format!("cannot add {rel} to zip: {e}"))?;
        let bytes = std::fs::read(&full).map_err(|e| format!("cannot read {rel}: {e}"))?;
        zw.write_all(&bytes)
            .map_err(|e| format!("cannot write {rel} to zip: {e}"))?;
        count += 1;
    }
    zw.finish().map_err(|e| format!("cannot finish zip: {e}"))?;
    Ok(count)
}

/// Extract every entry of `zip_path` into `dest` (which is created if missing).
/// Entries that would escape `dest` are skipped. Returns the number of files extracted.
pub fn extract_zip(zip_path: &Path, dest: &Path) -> Result<u64, String> {
    std::fs::create_dir_all(dest).map_err(|e| format!("cannot create folder: {e}"))?;
    let file = File::open(zip_path).map_err(|e| format!("cannot open zip: {e}"))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("cannot read zip: {e}"))?;
    let mut count = 0u64;
    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| format!("cannot read zip entry {i}: {e}"))?;
        let Some(rel) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };
        let out = dest.join(rel);
        if entry.is_dir() {
            std::fs::create_dir_all(&out).map_err(|e| format!("cannot create folder: {e}"))?;
            continue;
        }
        if let Some(parent) = out.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("cannot create folder: {e}"))?;
        }
        let mut f = File::create(&out).map_err(|e| format!("cannot create file: {e}"))?;
        std::io::copy(&mut entry, &mut f).map_err(|e| format!("cannot extract file: {e}"))?;
        count += 1;
    }
    Ok(count)
}

/// Read one entry of a zip into memory.
pub fn read_entry(zip_path: &Path, name: &str) -> Result<Vec<u8>, String> {
    let file = File::open(zip_path).map_err(|e| format!("cannot open zip: {e}"))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("cannot read zip: {e}"))?;
    let mut entry = archive
        .by_name(name)
        .map_err(|e| format!("{name} not found in zip: {e}"))?;
    let mut buf = Vec::with_capacity(entry.size() as usize);
    std::io::Read::read_to_end(&mut entry, &mut buf).map_err(|e| format!("cannot read {name}: {e}"))?;
    Ok(buf)
}

/// Entry names inside a zip (used by tests and verification).
pub fn zip_names(zip_path: &Path) -> Result<Vec<String>, String> {
    let file = File::open(zip_path).map_err(|e| e.to_string())?;
    let mut archive = ZipArchive::new(file).map_err(|e| e.to_string())?;
    let mut names = Vec::with_capacity(archive.len());
    for i in 0..archive.len() {
        let entry = archive.by_index(i).map_err(|e| e.to_string())?;
        names.push(entry.name().map_err(|e| e.to_string())?.to_string());
    }
    names.sort();
    Ok(names)
}
