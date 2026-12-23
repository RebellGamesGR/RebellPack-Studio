//! Pack metadata editor (v3): read/write `pack.mcmeta` and set the 128×128 `pack.png` icon.

use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::path::Path;

use crate::fsutil;
use crate::pngutil;

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct PackMetaInfo {
    pub raw: String,
    pub description: String,
    pub min_format: Option<u32>,
    pub max_format: Option<u32>,
    pub pack_format: Option<u32>,
    pub has_icon: bool,
}

fn text_of(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Object(m) => m
            .get("text")
            .and_then(|t| t.as_str())
            .map(|s| s.to_string())
            .unwrap_or_else(|| v.to_string()),
        _ => String::new(),
    }
}

pub fn read_pack_meta(pack_dir: &str) -> PackMetaInfo {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    let mut info = PackMetaInfo {
        has_icon: root.join("pack.png").is_file(),
        ..Default::default()
    };
    if let Ok(raw) = fs::read_to_string(root.join("pack.mcmeta")) {
        info.raw = raw.clone();
        if let Ok(v) = serde_json::from_str::<Value>(&raw) {
            if let Some(pack) = v.get("pack") {
                if let Some(d) = pack.get("description") {
                    info.description = text_of(d);
                }
                info.min_format = pack.get("min_format").and_then(|x| x.as_u64()).map(|x| x as u32);
                info.max_format = pack.get("max_format").and_then(|x| x.as_u64()).map(|x| x as u32);
                info.pack_format = pack.get("pack_format").and_then(|x| x.as_u64()).map(|x| x as u32);
            }
        }
    }
    info
}

/// Write `pack.mcmeta` with a description and format range (26.x packs use min_format/max_format).
pub fn write_pack_meta(
    pack_dir: &str,
    description: &str,
    min_format: u32,
    max_format: Option<u32>,
) -> Result<String, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }
    if min_format == 0 {
        return Err("Minimum format must be at least 1.".into());
    }
    let mut pack = serde_json::Map::new();
    pack.insert("description".into(), Value::String(description.to_string()));
    pack.insert("min_format".into(), Value::from(min_format));
    if let Some(max) = max_format {
        if max < min_format {
            return Err("Maximum format cannot be lower than the minimum format.".into());
        }
        pack.insert("max_format".into(), Value::from(max));
    }
    let doc = serde_json::json!({ "pack": Value::Object(pack) });
    let path = root.join("pack.mcmeta");
    let text = serde_json::to_string_pretty(&doc).map_err(|e| e.to_string())? + "\n";
    fs::write(&path, text).map_err(|e| format!("Cannot write pack.mcmeta: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

/// Copy a PNG into the pack as `pack.png`, resized (nearest) to the standard 128×128 icon.
pub fn set_pack_icon(pack_dir: &str, source_png: &str) -> Result<String, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }
    let src = Path::new(source_png);
    if !src.is_file() {
        return Err(format!("Image does not exist: {source_png}"));
    }
    let (w, h, pixels) = pngutil::decode_rgba(src)?;
    let (nw, nh) = (128u32, 128u32);
    let mut out = vec![0u8; (nw as usize) * (nh as usize) * 4];
    for y in 0..nh {
        let sy = ((y as f64 * h as f64) / nh as f64).floor().min((h - 1) as f64) as usize;
        for x in 0..nw {
            let sx = ((x as f64 * w as f64) / nw as f64).floor().min((w - 1) as f64) as usize;
            let s = (sy * w as usize + sx) * 4;
            let d = (y as usize * nw as usize + x as usize) * 4;
            out[d..d + 4].copy_from_slice(&pixels[s..s + 4]);
        }
    }
    let dest = root.join("pack.png");
    pngutil::write_rgba_png(&dest, nw, nh, &out)?;
    Ok(dest.to_string_lossy().to_string())
}
