//! Pack inspector (port of tools/pack_inspector.py): every file with type, size,
//! PNG dimensions and a short JSON/.mcmeta/.properties summary.

use serde::Serialize;
use std::fs;
use std::path::Path;

use crate::fsutil;
use crate::pngutil;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct InspectRow {
    pub rel: String,
    pub kind: String,
    pub size: u64,
    pub dims: String,
    pub info: String,
}

pub fn scan_pack(pack_dir: &str) -> Result<Vec<InspectRow>, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }
    let mut rows: Vec<InspectRow> = Vec::new();
    for full in fsutil::walk_files(root) {
        let rel = fsutil::rel_forward(root, &full);
        let ext = Path::new(&rel)
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        let size = fs::metadata(&full).map(|m| m.len()).unwrap_or(0);
        let mut dims = String::new();
        let mut info = String::new();

        match ext.as_str() {
            "png" => match pngutil::file_dims(&full) {
                Ok((w, h)) => dims = format!("{w}x{h}"),
                Err(_) => dims = "broken".to_string(),
            },
            "json" | "mcmeta" => match fs::read_to_string(&full)
                .ok()
                .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
            {
                None => info = "INVALID JSON".to_string(),
                Some(data) => {
                    info = "JSON ok".to_string();
                    if ext == "mcmeta" {
                        if let Some(anim) = data.get("animation") {
                            if anim.is_object() {
                                let frametime = anim.get("frametime").map(|v| v.to_string()).unwrap_or_else(|| "1".to_string());
                                info = format!("animated, frametime={frametime}");
                            }
                        }
                    } else if ext == "json" {
                        if let Some(elements) = data.get("elements").and_then(|v| v.as_array()) {
                            info = format!("{} elements", elements.len());
                        } else if let Some(textures) = data.get("textures").and_then(|v| v.as_object()) {
                            info = format!("{} textures", textures.len());
                        }
                    }
                }
            },
            "properties" => {
                let lines = fs::read_to_string(&full)
                    .map(|c| c.lines().count())
                    .unwrap_or(0);
                info = format!("{lines} lines");
            }
            _ => {}
        }

        rows.push(InspectRow {
            rel,
            kind: if ext.is_empty() { "file".to_string() } else { ext },
            size,
            dims,
            info,
        });
    }
    Ok(rows)
}
