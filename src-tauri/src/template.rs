//! Starter template pack generator (port of tools/create_template_pack.py).

use std::fs;
use std::path::Path;

use crate::fsutil;

pub fn create_template_pack(parent_dir: &str, name: &str, resolution: u32) -> Result<String, String> {
    let parent = fsutil::trimmed(parent_dir);
    let parent_path = Path::new(&parent);
    if !parent_path.is_dir() {
        return Err(format!("Output folder does not exist: {parent}"));
    }
    let clean_name: String = name
        .trim()
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-' || *c == ' ')
        .collect();
    let clean_name = if clean_name.is_empty() {
        "MyPack".to_string()
    } else {
        clean_name
    };
    if resolution == 0 {
        return Err("Resolution must be a positive number.".into());
    }
    let pack_dir = format!("{parent}/{clean_name}_{resolution}x");
    let root = Path::new(&pack_dir);
    fs::create_dir_all(root.join("assets").join("minecraft").join("textures").join("block"))
        .map_err(|e| format!("Cannot create template folder: {e}"))?;
    fs::create_dir_all(root.join("assets").join("minecraft").join("textures").join("item"))
        .map_err(|e| format!("Cannot create template folder: {e}"))?;
    fs::create_dir_all(root.join("assets").join("minecraft").join("textures").join("entity"))
        .map_err(|e| format!("Cannot create template folder: {e}"))?;

    let meta = serde_json::json!({
        "pack": {
            "description": format!("{clean_name} {resolution}x template"),
            "min_format": 97,
            "max_format": 104
        }
    });
    fs::write(
        root.join("pack.mcmeta"),
        serde_json::to_string_pretty(&meta).unwrap_or_default(),
    )
    .map_err(|e| format!("Cannot write pack.mcmeta: {e}"))?;
    fs::write(
        root.join("README.txt"),
        "Template pack created by RebellPack Studio.\nAdd your textures under assets/minecraft/textures/.\n",
    )
    .map_err(|e| format!("Cannot write README.txt: {e}"))?;
    Ok(pack_dir)
}
