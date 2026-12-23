//! Animated texture sidecar (`.png.mcmeta`) reading and writing.

use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::path::PathBuf;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AnimInfo {
    pub exists: bool,
    /// Path of the `.png.mcmeta` sidecar.
    pub path: String,
    pub raw: String,
    /// Parsed helper values (0 / false when absent).
    pub frametime: u32,
    pub interpolate: bool,
    pub has_frames: bool,
}

fn meta_path_of(png_path: &str) -> String {
    format!("{png_path}.mcmeta")
}

fn info_from(png_path: &str, exists: bool, raw: String) -> AnimInfo {
    let mut frametime = 1u32;
    let mut interpolate = false;
    let mut has_frames = false;
    if let Ok(v) = serde_json::from_str::<Value>(&raw) {
        if let Some(anim) = v.get("animation") {
            if let Some(ft) = anim.get("frametime").and_then(|x| x.as_u64()) {
                frametime = ft as u32;
            }
            interpolate = anim.get("interpolate").and_then(|x| x.as_bool()).unwrap_or(false);
            has_frames = anim.get("frames").map(|f| f.is_array()).unwrap_or(false);
        }
    }
    AnimInfo {
        exists,
        path: meta_path_of(png_path),
        raw,
        frametime,
        interpolate,
        has_frames,
    }
}

/// Read the `.png.mcmeta` sidecar of a texture (`png_path` is the PNG file path).
pub fn read_animation(png_path: &str) -> AnimInfo {
    let meta = PathBuf::from(meta_path_of(png_path));
    match fs::read_to_string(&meta) {
        Ok(raw) => info_from(png_path, true, raw),
        Err(_) => info_from(png_path, false, String::new()),
    }
}

/// Write the `.png.mcmeta` sidecar. Empty content deletes the sidecar. JSON must be an object.
pub fn write_animation(png_path: &str, content: &str) -> Result<AnimInfo, String> {
    let meta = PathBuf::from(meta_path_of(png_path));
    let trimmed = content.trim();
    if trimmed.is_empty() {
        if meta.is_file() {
            fs::remove_file(&meta).map_err(|e| format!("Cannot remove .mcmeta: {e}"))?;
        }
        return Ok(info_from(png_path, false, String::new()));
    }
    let val: Value = serde_json::from_str(trimmed).map_err(|e| format!("Invalid JSON: {e}"))?;
    if !val.is_object() {
        return Err("The .mcmeta content must be a JSON object.".into());
    }
    if val.get("animation").is_none() {
        return Err("Missing the \"animation\" section.".into());
    }
    let out = serde_json::to_string_pretty(&val).map_err(|e| e.to_string())? + "\n";
    fs::write(&meta, out.clone()).map_err(|e| format!("Cannot write .mcmeta: {e}"))?;
    Ok(info_from(png_path, true, out))
}
