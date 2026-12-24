//! Pack editing helpers (v4.1): create blank textures, import images/JSON into a pack, export
//! copies of single files and delete files from inside a pack — all with strict path guards.

use serde::Serialize;
use std::fs;
use std::path::Path;

use crate::fsutil;
use crate::pngutil;

/// A pack-relative path that is allowed to be written: forward slashes, inside `assets/`,
/// no parent-directory segments, no drive/colon, no control characters.
pub fn safe_rel(rel: &str) -> Result<String, String> {
    let r = rel.trim().replace('\\', "/");
    if r.is_empty()
        || r.starts_with('/')
        || r.contains("..")
        || r.contains(':')
        || r.chars().any(|c| c.is_control() || c == '*' || c == '?' || c == '"' || c == '<' || c == '>' || c == '|')
    {
        return Err("That path is not allowed inside the pack.".into());
    }
    if !r.starts_with("assets/") {
        return Err("Files must live under assets/ in the pack.".into());
    }
    Ok(r)
}

fn pack_root(pack_dir: &str) -> Result<std::path::PathBuf, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = std::path::PathBuf::from(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }
    Ok(root)
}

fn write_in_pack(pack_dir: &str, rel: &str, bytes: &[u8]) -> Result<String, String> {
    let root = pack_root(pack_dir)?;
    let rel = safe_rel(rel)?;
    let dest = root.join(&rel);
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Cannot create folder: {e}"))?;
    }
    fs::write(&dest, bytes).map_err(|e| format!("Cannot write {rel}: {e}"))?;
    Ok(dest.to_string_lossy().to_string())
}

fn texture_rel(rel: &str) -> Result<String, String> {
    let r = safe_rel(rel)?;
    let lower = r.to_lowercase();
    if !lower.contains("/textures/") || !lower.ends_with(".png") {
        return Err("Textures must be .png files under assets/<namespace>/textures/.".into());
    }
    Ok(r)
}

/// Create a blank PNG texture inside the pack.
/// `template`: `"transparent"`, `"white"` or `"checker"` (8×8 grey checkerboard).
pub fn create_texture(
    pack_dir: &str,
    rel: &str,
    width: u32,
    height: u32,
    template: &str,
) -> Result<String, String> {
    let root = pack_root(pack_dir)?;
    let rel = texture_rel(rel)?;
    if width == 0 || height == 0 || width > 4096 || height > 4096 {
        return Err("Texture size must be between 1 and 4096 pixels.".into());
    }
    let mut px = vec![0u8; (width as usize) * (height as usize) * 4];
    match template {
        "transparent" => {}
        "white" => {
            for chunk in px.chunks_exact_mut(4) {
                chunk.copy_from_slice(&[255, 255, 255, 255]);
            }
        }
        "checker" => {
            for y in 0..height {
                for x in 0..width {
                    let cx = (x * 8 / width.max(1)).min(7);
                    let cy = (y * 8 / height.max(1)).min(7);
                    let c = if (cx + cy) % 2 == 0 { 200u8 } else { 140u8 };
                    let i = ((y * width + x) * 4) as usize;
                    px[i] = c;
                    px[i + 1] = c;
                    px[i + 2] = c;
                    px[i + 3] = 255;
                }
            }
        }
        other => return Err(format!("Unknown texture template: {other}")),
    }
    let dest = root.join(&rel);
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Cannot create folder: {e}"))?;
    }
    pngutil::write_rgba_png(&dest, width, height, &px)?;
    Ok(dest.to_string_lossy().to_string())
}

/// Import an existing image file as a pack texture. The image is decoded and re-encoded as RGBA
/// PNG, so non-PNG / corrupt files are rejected before anything is written.
pub fn import_texture(pack_dir: &str, source_path: &str, rel: &str) -> Result<String, String> {
    let root = pack_root(pack_dir)?;
    let rel = texture_rel(rel)?;
    let src = fsutil::trimmed(source_path);
    let (w, h, pixels) = pngutil::decode_rgba(Path::new(&src))
        .map_err(|e| format!("That image cannot be read as a PNG: {e}"))?;
    let dest = root.join(&rel);
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Cannot create folder: {e}"))?;
    }
    pngutil::write_rgba_png(&dest, w, h, &pixels)?;
    Ok(dest.to_string_lossy().to_string())
}

/// Import a JSON file (model or item definition) into the pack. Must be valid JSON and live under
/// `assets/minecraft/models/` or `assets/minecraft/items/`.
pub fn import_json_file(pack_dir: &str, source_path: &str, rel: &str) -> Result<String, String> {
    let rel = safe_rel(rel)?;
    let lower = rel.to_lowercase();
    if !lower.ends_with(".json")
        || !(lower.starts_with("assets/minecraft/models/") || lower.starts_with("assets/minecraft/items/"))
    {
        return Err("Models must be .json files under assets/minecraft/models/ or assets/minecraft/items/.".into());
    }
    let src = fsutil::trimmed(source_path);
    let text = fs::read_to_string(&src).map_err(|e| format!("Cannot read the model file: {e}"))?;
    let value: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| format!("That file is not valid JSON: {e}"))?;
    let pretty = serde_json::to_string_pretty(&value).map_err(|e| e.to_string())? + "\n";
    write_in_pack(pack_dir, &rel, pretty.as_bytes())
}

/// Export (copy) a single file to a destination chosen by the user (save dialog).
pub fn copy_file(src_path: &str, dest_path: &str) -> Result<String, String> {
    let src_trimmed = fsutil::trimmed(src_path);
    let src = Path::new(&src_trimmed);
    if !src.is_file() {
        return Err(format!("File does not exist: {src_trimmed}"));
    }
    let dest_raw = fsutil::trimmed(dest_path);
    let dest = Path::new(&dest_raw);
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).map_err(|e| format!("Cannot create the destination folder: {e}"))?;
        }
    }
    fs::copy(src, dest).map_err(|e| format!("Cannot copy the file: {e}"))?;
    Ok(dest_raw)
}

/// Delete a file inside the pack (must be under `assets/`). A companion `.mcmeta` sidecar for a
/// deleted PNG is removed too. Returns the deleted relative path.
pub fn delete_pack_file(pack_dir: &str, rel: &str) -> Result<String, String> {
    let root = pack_root(pack_dir)?;
    let rel = safe_rel(rel)?;
    let root_canon = fs::canonicalize(&root).map_err(|e| format!("Cannot read the pack folder: {e}"))?;
    let target = root.join(&rel);
    let target_canon = fs::canonicalize(&target).map_err(|e| format!("File does not exist: {e}"))?;
    if !target_canon.starts_with(&root_canon) {
        return Err("That file is outside the pack folder.".into());
    }
    if !target_canon.is_file() {
        return Err("Only files can be deleted.".into());
    }
    fs::remove_file(&target_canon).map_err(|e| format!("Cannot delete {rel}: {e}"))?;
    if rel.to_lowercase().ends_with(".png") {
        let sidecar = root.join(format!("{rel}.mcmeta"));
        if sidecar.is_file() {
            let _ = fs::remove_file(&sidecar);
        }
    }
    Ok(rel)
}


#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct ExportZipResult {
    pub zip_path: String,
    pub files: u32,
    pub skipped: Vec<String>,
}

/// Write selected pack files into a new ZIP (entries keep their pack-relative `assets/…` paths).
/// A `.png.mcmeta` sidecar next to a selected PNG is included automatically. Entries that do not
/// exist in the pack (or have an unsafe path) are listed in `skipped` instead of failing the export.
pub fn export_zip(pack_dir: &str, rels: &[String], dest_zip: &str) -> Result<ExportZipResult, String> {
    let root = pack_root(pack_dir)?;
    let dest_raw = fsutil::trimmed(dest_zip);
    if dest_raw.is_empty() {
        return Err("Choose where to save the ZIP.".into());
    }
    let mut skipped: Vec<String> = Vec::new();
    let mut seen: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
    let mut items: Vec<(String, Vec<u8>)> = Vec::new();
    for rel in rels {
        let safe = match safe_rel(rel) {
            Ok(r) => r,
            Err(_) => {
                skipped.push(rel.clone());
                continue;
            }
        };
        if !seen.insert(safe.clone()) {
            continue;
        }
        let full = root.join(&safe);
        if !full.is_file() {
            skipped.push(safe);
            continue;
        }
        let bytes = fs::read(&full).map_err(|e| format!("Cannot read {safe}: {e}"))?;
        items.push((safe.clone(), bytes));
        if safe.to_lowercase().ends_with(".png") {
            let side = format!("{safe}.mcmeta");
            let sp = root.join(&side);
            if sp.is_file() && seen.insert(side.clone()) {
                let sb = fs::read(&sp).map_err(|e| format!("Cannot read {side}: {e}"))?;
                items.push((side, sb));
            }
        }
    }
    if items.is_empty() {
        return Err("None of the selected files exist in the pack.".into());
    }
    let dest = std::path::PathBuf::from(&dest_raw);
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).map_err(|e| format!("Cannot create the destination folder: {e}"))?;
        }
    }
    let file = fs::File::create(&dest).map_err(|e| format!("Cannot create the ZIP: {e}"))?;
    let mut zw = zip::ZipWriter::new(std::io::BufWriter::new(file));
    let options = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    for (name, bytes) in &items {
        zw.start_file(name.clone(), options)
            .map_err(|e| format!("Cannot add {name} to the ZIP: {e}"))?;
        std::io::Write::write_all(&mut zw, bytes).map_err(|e| format!("Cannot write {name}: {e}"))?;
    }
    let inner = zw.finish().map_err(|e| format!("Cannot finish the ZIP: {e}"))?;
    drop(inner);
    Ok(ExportZipResult {
        zip_path: dest_raw,
        files: items.len() as u32,
        skipped,
    })
}
