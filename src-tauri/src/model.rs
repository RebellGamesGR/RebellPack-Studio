//! Model JSON helpers (port of tools/model_json_editor.py).

use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::path::Path;

use crate::data::rename_maps;
use crate::fsutil;
use crate::repair::timestamp;
use crate::ziputil;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct JsonCheck {
    pub ok: bool,
    pub error: Option<String>,
    pub line: Option<usize>,
    pub column: Option<usize>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RemapTextResult {
    pub content: String,
    pub changes: u32,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RemapAllResult {
    pub backup: String,
    pub changed: u32,
    pub failed: u32,
}

/// `minecraft:blocks/planks_oak` -> `minecraft:block/oak_planks`, `#texture_ref` untouched.
pub fn remap_ref(value: &str) -> String {
    if value.starts_with('#') {
        return value.to_string();
    }
    let (prefix, path) = match value.split_once(':') {
        Some((ns, rest)) => (format!("{ns}:"), rest),
        None => (String::new(), value),
    };
    let maps = rename_maps();
    let remapped = if let Some(rest) = path.strip_prefix("blocks/") {
        let p = format!("block/{rest}");
        remap_typed(&p, &maps.block)
    } else if let Some(rest) = path.strip_prefix("items/") {
        let p = format!("item/{rest}");
        remap_typed(&p, &maps.item)
    } else if path.starts_with("block/") {
        remap_typed(path, &maps.block)
    } else if path.starts_with("item/") {
        remap_typed(path, &maps.item)
    } else {
        path.to_string()
    };
    format!("{prefix}{remapped}")
}

fn remap_typed(path: &str, map: &std::collections::HashMap<String, String>) -> String {
    let (folder, name) = match path.split_once('/') {
        Some((f, n)) => (f, n),
        None => ("", path),
    };
    let (stem, ext) = match name.rfind('.') {
        Some(i) if i > 0 => (&name[..i], &name[i..]),
        _ => (name, ""),
    };
    let new_stem = map.get(stem).map(|s| s.as_str()).unwrap_or(stem);
    format!("{folder}/{new_stem}{ext}")
}

fn remap_value(v: &Value, changes: &mut u32) -> Value {
    match v {
        Value::Object(map) => {
            let mut out = serde_json::Map::new();
            for (k, val) in map {
                out.insert(k.clone(), remap_value(val, changes));
            }
            Value::Object(out)
        }
        Value::Array(items) => Value::Array(items.iter().map(|i| remap_value(i, changes)).collect()),
        Value::String(s) => {
            let new = remap_ref(s);
            if &new != s {
                *changes += 1;
            }
            Value::String(new)
        }
        other => other.clone(),
    }
}

pub fn validate_json(content: &str) -> JsonCheck {
    match serde_json::from_str::<Value>(content) {
        Ok(_) => JsonCheck {
            ok: true,
            error: None,
            line: None,
            column: None,
        },
        Err(e) => JsonCheck {
            ok: false,
            error: Some(e.to_string()),
            line: Some(e.line()),
            column: Some(e.column()),
        },
    }
}

pub fn remap_json_text(content: &str) -> Result<RemapTextResult, String> {
    let data: Value = serde_json::from_str(content).map_err(|e| format!("Invalid JSON: {e}"))?;
    let mut changes = 0u32;
    let new_data = remap_value(&data, &mut changes);
    Ok(RemapTextResult {
        content: serde_json::to_string_pretty(&new_data).map_err(|e| e.to_string())? + "\n",
        changes,
    })
}

/// Recursive list of `.json` files below `folder` (relative, forward slashes).
pub fn list_models(folder: &str) -> Result<Vec<String>, String> {
    let dir = fsutil::trimmed(folder);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Folder does not exist: {dir}"));
    }
    Ok(fsutil::walk_files(root)
        .iter()
        .filter(|p| {
            p.file_name()
                .map(|n| n.to_string_lossy().to_lowercase().ends_with(".json"))
                .unwrap_or(false)
        })
        .map(|p| fsutil::rel_forward(root, p))
        .collect())
}

pub fn read_text(path: &str) -> Result<String, String> {
    fs::read_to_string(path).map_err(|e| format!("Cannot read file: {e}"))
}

/// `pretty_json` reformats through serde_json before saving (like the Python editor's Save).
pub fn write_text(path: &str, content: &str, pretty_json: bool) -> Result<(), String> {
    let out = if pretty_json {
        match serde_json::from_str::<Value>(content) {
            Ok(v) => serde_json::to_string_pretty(&v).map_err(|e| e.to_string())? + "\n",
            Err(_) => content.to_string(),
        }
    } else {
        content.to_string()
    };
    if let Some(parent) = Path::new(path).parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).map_err(|e| format!("Cannot create folder: {e}"))?;
        }
    }
    fs::write(path, out).map_err(|e| format!("Cannot write file: {e}"))
}

/// Backup the models folder, then remap texture paths in every JSON model inside it.
pub fn remap_all_models(models_dir: &str) -> Result<RemapAllResult, String> {
    let dir = fsutil::trimmed(models_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Folder does not exist: {dir}"));
    }
    let backup = format!("{dir}_backup_{}.zip", timestamp());
    ziputil::zip_dir(root, Path::new(&backup), |_, _| true)?;

    let mut changed = 0u32;
    let mut failed = 0u32;
    for full in fsutil::walk_files(root) {
        let is_json = full
            .file_name()
            .map(|n| n.to_string_lossy().to_lowercase().ends_with(".json"))
            .unwrap_or(false);
        if !is_json {
            continue;
        }
        let parsed = fs::read_to_string(&full)
            .ok()
            .and_then(|raw| serde_json::from_str::<Value>(&raw).ok());
        let Some(data) = parsed else {
            failed += 1;
            continue;
        };
        let mut changes = 0u32;
        let new_data = remap_value(&data, &mut changes);
        if changes > 0 {
            let text = serde_json::to_string_pretty(&new_data).map_err(|e| e.to_string())? + "\n";
            if fs::write(&full, text).is_ok() {
                changed += 1;
            } else {
                failed += 1;
            }
        }
    }
    Ok(RemapAllResult {
        backup,
        changed,
        failed,
    })
}
