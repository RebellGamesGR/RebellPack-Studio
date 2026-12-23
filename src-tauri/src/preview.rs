//! Model preview support (v3): resolves a model's parent chain (pack first, then vanilla client
//! jar when available), flattens its texture variables to concrete PNG paths and tells the UI
//! whether the model is a block cube or a flat item sprite.

use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use crate::data::target_paths;
use crate::fsutil;
use crate::vanilla;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PreviewTexture {
    pub var: String,
    pub reference: String,
    /// Pack-relative PNG path (`assets/<ns>/textures/<ref>.png`).
    pub png_rel: String,
    pub in_pack: bool,
    pub vanilla: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    pub model: String,
    pub parent: String,
    pub cube: bool,
    pub item: bool,
    pub textures: Vec<PreviewTexture>,
    pub missing: Vec<String>,
    /// `assets/minecraft/items/<name>.json` when the previewed file is a modern item definition
    /// (which points at a model), otherwise empty.
    pub definition: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ModelListing {
    /// Models shipped by the pack itself (`assets/minecraft/models/**`).
    pub pack: Vec<String>,
    /// Models from the vanilla 26.4.1 manifest — previewable even when the pack ships none.
    pub vanilla: Vec<String>,
    /// True when the vanilla client jar is downloaded (needed to read vanilla models/textures).
    pub vanilla_available: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ModelSource {
    pub text: String,
    /// "pack" when the file exists in the pack, "vanilla" when it comes from the client jar.
    pub source: String,
    pub rel: String,
}

/// Models the Live Preview / Model Editor can offer: the pack's own models plus every vanilla model
/// from the embedded 26.4.1 manifest (modern packs usually ship no models at all). Modern item
/// definitions (`assets/minecraft/items/*.json`) are included as `items/<name>.json` entries.
pub fn list_all_models(pack_dir: &str) -> ModelListing {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    let models_dir = root.join("assets/minecraft/models");
    let mut pack = crate::model::list_models(&models_dir.to_string_lossy()).unwrap_or_default();
    let items_dir = root.join("assets/minecraft/items");
    if items_dir.is_dir() {
        let mut its: Vec<String> = fsutil::walk_files(&items_dir)
            .iter()
            .map(|f| format!("items/{}", fsutil::rel_forward(&items_dir, f)))
            .filter(|r| r.ends_with(".json"))
            .collect();
        its.sort();
        pack.extend(its);
    }
    let mut vanilla: Vec<String> = target_paths()
        .iter()
        .filter(|p| {
            p.ends_with(".json")
                && (p.starts_with("assets/minecraft/models/") || p.starts_with("assets/minecraft/items/"))
        })
        .map(|p| p.strip_prefix("assets/minecraft/").unwrap_or(p).to_string())
        .collect();
    vanilla.sort();
    ModelListing {
        pack,
        vanilla,
        vanilla_available: vanilla::status().available,
    }
}

/// Read a model's JSON from the pack, falling back to the vanilla client jar.
pub fn read_model_source(pack_dir: &str, model_rel: &str) -> Result<ModelSource, String> {
    let dir = fsutil::trimmed(pack_dir);
    let rel = model_rel.trim().replace('\\', "/");
    let rel = if rel.starts_with("assets/") {
        rel
    } else if rel.starts_with("items/") || rel.starts_with("models/") {
        format!("assets/minecraft/{rel}")
    } else {
        format!("assets/minecraft/models/{}", rel.trim_start_matches('/'))
    };
    let p = Path::new(&dir).join(&rel);
    if let Ok(text) = fs::read_to_string(&p) {
        return Ok(ModelSource {
            text,
            source: "pack".to_string(),
            rel,
        });
    }
    let jar = vanilla::jar_path();
    if jar.is_file() {
        if let Ok(bytes) = crate::ziputil::read_entry(&jar, &rel) {
            return Ok(ModelSource {
                text: String::from_utf8_lossy(&bytes).to_string(),
                source: "vanilla".to_string(),
                rel,
            });
        }
    }
    Err(format!(
        "Model not found in the pack or the vanilla library: {rel}"
    ))
}

fn split_ref(written: &str) -> (String, String) {
    match written.split_once(':') {
        Some((ns, rest)) if !ns.is_empty() => (ns.to_string(), rest.to_string()),
        _ => ("minecraft".to_string(), written.to_string()),
    }
}

fn read_model_json(pack_root: &Path, rel: &str) -> Option<Value> {
    if let Ok(raw) = fs::read_to_string(pack_root.join(rel)) {
        if let Ok(v) = serde_json::from_str::<Value>(&raw) {
            return Some(v);
        }
    }
    let jar = vanilla::jar_path();
    if jar.is_file() && target_paths().contains(&rel.to_string()) {
        if let Ok(bytes) = crate::ziputil::read_entry(&jar, rel) {
            if let Ok(v) = serde_json::from_slice::<Value>(&bytes) {
                return Some(v);
            }
        }
    }
    None
}

fn merge_textures(model: &Value, into: &mut BTreeMap<String, String>) {
    if let Some(Value::Object(tex)) = model.get("textures") {
        for (k, v) in tex {
            if let Some(s) = v.as_str() {
                into.entry(k.clone()).or_insert_with(|| s.trim().to_string());
            }
        }
    }
}

pub fn resolve_model(pack_dir: &str, model_rel: &str) -> Result<ModelInfo, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }
    let rel = model_rel.trim().replace('\\', "/");
    // accept a pack-relative path, `items/<name>.json` (modern item definition), or a bare model name
    let rel = if rel.starts_with("assets/") {
        rel
    } else if rel.starts_with("items/") || rel.starts_with("models/") {
        format!("assets/minecraft/{rel}")
    } else {
        format!("assets/minecraft/models/{}", rel.trim_start_matches('/'))
    };
    // A 1.21.4+ item definition (`assets/minecraft/items/<name>.json`) points at a model:
    // {"model": {"type": "minecraft:model", "model": "minecraft:item/oak_door"}} (or "model": "...").
    let definition = if rel.starts_with("assets/minecraft/items/") {
        let def = read_model_json(root, &rel).ok_or_else(|| format!("Item definition not found: {rel}"))?;
        let mref = def
            .get("model")
            .and_then(|m| {
                m.as_str()
                    .map(|s| s.to_string())
                    .or_else(|| m.get("model").and_then(|x| x.as_str()).map(|s| s.to_string()))
            })
            .ok_or_else(|| format!("Item definition {rel} has no \"model\" reference"))?;
        let (ns, path) = split_ref(&mref);
        let model_rel = format!("assets/{ns}/models/{}.json", path.trim_end_matches(".json"));
        (model_rel, rel)
    } else {
        (rel, String::new())
    };
    let (rel, definition) = definition;
    let Some(first) = read_model_json(root, &rel) else {
        return Err(format!("Model not found: {rel}"));
    };

    let mut textures: BTreeMap<String, String> = BTreeMap::new();
    merge_textures(&first, &mut textures);
    let parent_str = first
        .get("parent")
        .and_then(|p| p.as_str())
        .unwrap_or("")
        .to_string();
    let mut cube = first.get("elements").and_then(|e| e.as_array()).map(|a| !a.is_empty()).unwrap_or(false);
    let mut missing: Vec<String> = Vec::new();
    let mut current_parent = parent_str.clone();
    let mut depth = 0;
    while !current_parent.is_empty() && depth < 16 {
        depth += 1;
        if current_parent.starts_with("builtin/") {
            break;
        }
        let (ns, path) = split_ref(&current_parent);
        let path = path.trim_end_matches(".json").to_string();
        let parent_rel = format!("assets/{ns}/models/{path}.json");
        if path.contains("block/") || path.starts_with("block/") {
            cube = true;
        }
        match read_model_json(root, &parent_rel) {
            Some(pv) => {
                merge_textures(&pv, &mut textures);
                if pv.get("elements").and_then(|e| e.as_array()).map(|a| !a.is_empty()).unwrap_or(false) {
                    cube = true;
                }
                current_parent = pv.get("parent").and_then(|p| p.as_str()).unwrap_or("").to_string();
            }
            None => {
                missing.push(format!("parent {current_parent} not found (pack or vanilla jar)"));
                break;
            }
        }
    }
    let mut out_textures: Vec<PreviewTexture> = Vec::new();
    let manifest = target_paths();
    for (var, value) in &textures {
        let mut reference = value.clone();
        let mut guard = 0;
        while reference.starts_with('#') && guard < 10 {
            let target = &reference[1..];
            match textures.get(target) {
                Some(next) => reference = next.clone(),
                None => {
                    missing.push(format!("texture variable #{target} (for {var}) is not defined"));
                    break;
                }
            }
            guard += 1;
        }
        if reference.starts_with('#') {
            continue;
        }
        let (ns, path) = split_ref(&reference);
        let path = path.trim_end_matches(".png").to_string();
        let png_rel = format!("assets/{ns}/textures/{path}.png");
        let in_pack = root.join(&png_rel).is_file();
        let vin = manifest.contains(&png_rel);
        if !in_pack && !vin {
            missing.push(format!("texture {reference} ({png_rel}) not found in pack or vanilla"));
        }
        out_textures.push(PreviewTexture {
            var: var.clone(),
            reference,
            png_rel,
            in_pack,
            vanilla: vin,
        });
    }

    Ok(ModelInfo {
        model: rel,
        parent: parent_str,
        cube,
        item: first.get("elements").is_none() && !cube,
        textures: out_textures,
        missing,
        definition,
    })
}
