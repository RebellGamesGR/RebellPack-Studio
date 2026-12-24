//! Texture browser support (port of tools/texture_pack_browser.py): list PNGs with dimensions,
//! stream previews, resize one or all PNGs with protected GUI/font/icon paths.

use serde::Serialize;
use std::fs;
use std::path::Path;

use crate::fsutil;
use crate::pngutil;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TextureEntry {
    pub rel: String,
    pub path: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub size: u64,
    /// True when a `.png.mcmeta` sidecar (animation / texture metadata) sits next to the PNG.
    pub anim: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TextureData {
    pub b64: String,
    pub width: u32,
    pub height: u32,
    pub size: u64,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ResizeResult {
    pub out_dir: String,
    pub resized: u32,
    pub protected_count: u32,
    pub copied: u32,
    pub failed: u32,
}

pub fn list_textures(pack_dir: &str) -> Result<Vec<TextureEntry>, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }
    let mut out: Vec<TextureEntry> = Vec::new();
    for full in fsutil::walk_files(root) {
        let lower = full
            .file_name()
            .map(|n| n.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if !lower.ends_with(".png") {
            continue;
        }
        let rel = fsutil::rel_forward(root, &full);
        let (width, height) = match pngutil::file_dims(&full) {
            Ok((w, h)) => (Some(w), Some(h)),
            Err(_) => (None, None),
        };
        let size = fs::metadata(&full).map(|m| m.len()).unwrap_or(0);
        let anim = Path::new(&full).with_file_name(format!(
            "{}.mcmeta",
            full.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default()
        )).is_file();
        out.push(TextureEntry {
            path: full.to_string_lossy().to_string(),
            rel,
            width,
            height,
            size,
            anim,
        });
    }
    Ok(out)
}

/// Read a PNG from disk and hand it to the webview as base64.
pub fn load_texture(path: &str) -> Result<TextureData, String> {
    let p = Path::new(path);
    let bytes = fs::read(p).map_err(|e| format!("Cannot read texture: {e}"))?;
    let (width, height) =
        pngutil::header_dims(&bytes).ok_or_else(|| "File is not a valid PNG image".to_string())?;
    Ok(TextureData {
        b64: pngutil::to_base64(&bytes),
        width,
        height,
        size: bytes.len() as u64,
    })
}

pub fn save_png_rgba(
    path: &str,
    width: u32,
    height: u32,
    rgba_b64: &str,
) -> Result<(), String> {
    let rgba = pngutil::from_base64(rgba_b64)?;
    pngutil::write_rgba_png(Path::new(path), width, height, &rgba)
}

/// Legacy 1.12-era protection rule: never resize pack.png, GUI sheets or font pages.
pub fn is_protected(rel_norm_lower: &str) -> bool {
    rel_norm_lower == "pack.png"
        || rel_norm_lower.contains("/textures/gui/")
        || rel_norm_lower.contains("/textures/font/")
}

/// Resize every resizeable PNG of the pack into a sibling `<pack>_resized_<to>` folder.
pub fn resize_all_pack(pack_dir: &str, from: u32, to: u32) -> Result<ResizeResult, String> {
    if from == 0 || to == 0 {
        return Err("Resolutions must be positive numbers.".into());
    }
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }
    let out_dir = format!("{dir}_resized_{to}");
    let out_root = Path::new(&out_dir);
    let factor = to as f64 / from as f64;
    let mut result = ResizeResult {
        out_dir: out_dir.clone(),
        resized: 0,
        protected_count: 0,
        copied: 0,
        failed: 0,
    };

    for full in fsutil::walk_files(root) {
        let rel = fsutil::rel_forward(root, &full);
        let dst = out_root.join(&rel);
        if let Some(parent) = dst.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Cannot create folder: {e}"))?;
        }
        let is_png = full
            .file_name()
            .map(|n| n.to_string_lossy().to_lowercase().ends_with(".png"))
            .unwrap_or(false);
        if is_png {
            if is_protected(&rel.to_lowercase()) {
                if fs::copy(&full, &dst).is_ok() {
                    result.protected_count += 1;
                }
                continue;
            }
            match pngutil::resize_nearest(&full, &dst, factor) {
                Ok(_) => result.resized += 1,
                Err(_) => result.failed += 1,
            }
        } else if fs::copy(&full, &dst).is_ok() {
            result.copied += 1;
        }
    }
    Ok(result)
}

/// Resize one texture by `rel` into the same sibling `<pack>_resized_<to>` folder; returns the new path.
pub fn resize_selected(pack_dir: &str, rel: &str, from: u32, to: u32) -> Result<String, String> {
    if from == 0 || to == 0 {
        return Err("Resolutions must be positive numbers.".into());
    }
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    let src = root.join(rel);
    if !src.is_file() {
        return Err(format!("Texture does not exist: {rel}"));
    }
    let out_dir = format!("{dir}_resized_{to}");
    let dst = Path::new(&out_dir).join(rel);
    pngutil::resize_nearest(&src, &dst, to as f64 / from as f64)?;
    Ok(dst.to_string_lossy().to_string())
}

/// Slice support: save one RGBA tile (base64) as PNG, creating folders as needed. Used by the GUI slicer.
pub fn save_png_rgba_checked(
    path: &str,
    width: u32,
    height: u32,
    rgba_b64: &str,
) -> Result<String, String> {
    save_png_rgba(path, width, height, rgba_b64)?;
    Ok(path.to_string())
}
