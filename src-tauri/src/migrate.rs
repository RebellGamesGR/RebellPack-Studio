//! Portable 1.12 -> 26.x resource pack migration (port of tools/migrate_pack.py).

use serde::Serialize;
use std::collections::{BTreeSet, HashMap, HashSet};
use std::fs;
use std::path::Path;

use crate::data::TargetProfile;
use crate::fsutil;
use crate::ziputil;

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct MigrateStats {
    pub source: u64,
    pub copied: u64,
    pub mapped: u64,
    pub unmapped: u64,
    pub skipped: u64,
    pub collisions: u64,
    /// Files copied from the custom target pack as the base of a merged migration (0 for the
    /// built-in targets, which do not carry the target pack's own files).
    #[serde(default)]
    pub base_files: u64,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MigrateResult {
    /// Id of the target layout that was written (`26.4`, `1.20.1`, `1.16.5`, …).
    pub target: String,
    pub target_label: String,
    pub out_dir: String,
    pub zip_path: String,
    pub report_path: String,
    pub stats: MigrateStats,
    pub unresolved: Vec<String>,
    /// Legacy textures left out of the migrated pack because the modern texture uses a different
    /// UV layout (the game falls back to vanilla for those mobs).
    pub incompatible: Vec<String>,
}

/// True when the legacy PNG's aspect ratio differs from the vanilla 26.4 texture it would
/// replace — the modern model was rebuilt around a different UV layout, so the old texture
/// would render mangled (e.g. the 1.21.5 cow/pig redesign: modern 64x64 vs legacy 2:1).
fn aspect_mismatch(src_file: &Path, target: &str, p: &TargetProfile) -> bool {
    let Some([tw, th]) = p.entity_sizes.get(target).copied() else {
        return false;
    };
    let Ok((sw, sh)) = crate::pngutil::file_dims(src_file) else {
        return false;
    };
    if tw == 0 || th == 0 || sh == 0 {
        return false;
    }
    (sw as u64) * (th as u64) != (tw as u64) * (sh as u64)
}

/// The legacy path after folder reorganisation (`textures/blocks/x` → `textures/block/x`).
fn legacy_path(rel: &str) -> Option<String> {
    let inner = rel.strip_prefix("assets/minecraft/")?;
    Some(format!("assets/minecraft/{}", dir_reorg(inner)))
}

/// Split a file name into (stem, ext). Leading dots are not extension separators (like os.path.splitext).
fn split_ext(name: &str) -> (&str, &str) {
    // Animated textures carry a double extension: `portal.png.mcmeta` maps by the same
    // stem (`portal`) as the texture it belongs to, so treat `.png.mcmeta` as the extension.
    if let Some(stem) = name.strip_suffix(".png.mcmeta") {
        return (stem, ".png.mcmeta");
    }
    match name.rfind('.') {
        Some(i) if i > 0 => (&name[..i], &name[i..]),
        _ => (name, ""),
    }
}

/// Folder reorganisations that happened between 1.12 and modern versions.
pub fn dir_reorg(inner: &str) -> String {
    if let Some(rest) = inner.strip_prefix("textures/blocks/") {
        return format!("textures/block/{rest}");
    }
    if let Some(rest) = inner.strip_prefix("textures/items/") {
        return format!("textures/item/{rest}");
    }
    if let Some(rest) = inner.strip_prefix("textures/entity/endercrystal/") {
        return format!("textures/entity/end_crystal/{rest}");
    }
    if let Some(rest) = inner.strip_prefix("textures/effect/") {
        return format!("textures/mob_effect/{rest}");
    }
    inner.to_string()
}

/// Every candidate modern path a legacy file could map to.
pub fn candidate_paths(
    old_rel: &str,
    base_to_paths: &HashMap<String, Vec<String>>,
    p: &TargetProfile,
) -> BTreeSet<String> {
    let mut cands: BTreeSet<String> = BTreeSet::new();

    for (from, to) in &p.cross {
        if from == old_rel {
            cands.insert(to.clone());
            return cands;
        }
    }

    let Some(inner) = old_rel.strip_prefix("assets/minecraft/") else {
        cands.insert(old_rel.to_string());
        return cands;
    };
    let reorg = dir_reorg(inner);
    let maps = p;

    if let Some(name) = reorg.strip_prefix("textures/block/") {
        let (b, e) = split_ext(name);
        if let Some(new) = maps.block.get(b) {
            cands.insert(format!("assets/minecraft/textures/block/{new}{e}"));
        }
        cands.insert(format!("assets/minecraft/{reorg}"));
    } else if let Some(name) = reorg.strip_prefix("textures/item/") {
        let (b, e) = split_ext(name);
        if let Some(new) = maps.item.get(b) {
            cands.insert(format!("assets/minecraft/textures/item/{new}{e}"));
        }
        cands.insert(format!("assets/minecraft/{reorg}"));
    } else if let Some(name) = reorg.strip_prefix("textures/entity/") {
        let (b, e) = split_ext(name);
        if let Some(new) = maps.entity.get(b) {
            cands.insert(format!("assets/minecraft/textures/entity/{new}{e}"));
        }
        cands.insert(format!("assets/minecraft/{reorg}"));
        let parts: Vec<&str> = name.split('/').collect();
        if parts.len() == 2 {
            let (mob, fn_) = (parts[0], parts[1]);
            let (stem, ext) = split_ext(fn_);
            cands.insert(format!(
                "assets/minecraft/textures/entity/{mob}/{mob}_{stem}{ext}"
            ));
            let prefix = format!("assets/minecraft/textures/entity/{mob}/");
            let stem_l = stem.to_lowercase();
            for r in &p.paths {
                if r.starts_with(&prefix) {
                    let base = Path::new(r)
                        .file_name()
                        .map(|b| b.to_string_lossy().to_lowercase())
                        .unwrap_or_default();
                    if base.contains(&stem_l) {
                        cands.insert(r.clone());
                    }
                }
            }
        }
    } else {
        cands.insert(format!("assets/minecraft/{reorg}"));
    }

    // Any target path that shares a file name with a candidate (or with the legacy file).
    let snapshot: Vec<String> = cands.iter().cloned().collect();
    for cand in snapshot {
        let base = Path::new(&cand)
            .file_name()
            .map(|s| s.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if let Some(list) = base_to_paths.get(&base) {
            for p in list {
                cands.insert(p.clone());
            }
        }
    }
    let old_base = Path::new(old_rel)
        .file_name()
        .map(|s| s.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if let Some(list) = base_to_paths.get(&old_base) {
        for p in list {
            cands.insert(p.clone());
        }
    }
    cands
}

/// Candidates that come directly from the legacy path itself (folder reorg, rename map,
/// mob-prefixed entity names) — as opposed to same-file-name matches elsewhere in the target.
/// When several candidates tie on shared folder depth, these are the semantically right ones.
pub fn direct_paths(old_rel: &str, p: &TargetProfile) -> BTreeSet<String> {
    let mut direct: BTreeSet<String> = BTreeSet::new();
    for (from, to) in &p.cross {
        if from == old_rel {
            direct.insert(to.clone());
            return direct;
        }
    }
    let Some(inner) = old_rel.strip_prefix("assets/minecraft/") else {
        direct.insert(old_rel.to_string());
        return direct;
    };
    let reorg = dir_reorg(inner);
    let maps = p;
    if let Some(name) = reorg.strip_prefix("textures/block/") {
        let (b, e) = split_ext(name);
        if let Some(new) = maps.block.get(b) {
            direct.insert(format!("assets/minecraft/textures/block/{new}{e}"));
        }
        direct.insert(format!("assets/minecraft/{reorg}"));
    } else if let Some(name) = reorg.strip_prefix("textures/item/") {
        let (b, e) = split_ext(name);
        if let Some(new) = maps.item.get(b) {
            direct.insert(format!("assets/minecraft/textures/item/{new}{e}"));
        }
        direct.insert(format!("assets/minecraft/{reorg}"));
    } else if let Some(name) = reorg.strip_prefix("textures/entity/") {
        let (b, e) = split_ext(name);
        if let Some(new) = maps.entity.get(b) {
            direct.insert(format!("assets/minecraft/textures/entity/{new}{e}"));
        }
        direct.insert(format!("assets/minecraft/{reorg}"));
        let parts: Vec<&str> = name.split('/').collect();
        if parts.len() == 2 {
            let (mob, fn_) = (parts[0], parts[1]);
            let (stem, ext) = split_ext(fn_);
            direct.insert(format!(
                "assets/minecraft/textures/entity/{mob}/{mob}_{stem}{ext}"
            ));
        }
    } else {
        direct.insert(format!("assets/minecraft/{reorg}"));
    }
    direct
}

/// True when the rename map has an entry for this legacy name but its intended target
/// (`assets/minecraft/textures/{cat}/{new}{ext}`) does not exist in the target version.
/// Such an entry is stale, and the same-file-name sweep in `candidate_paths` must not be
/// allowed to rescue it somewhere semantically unrelated (1.12 `blocks/tallgrass.png` once
/// landed in `textures/colormap/grass.png`, turning grass magenta in game).
fn stale_map_target(rel: &str, tp: &HashSet<String>, p: &TargetProfile) -> bool {
    let Some(inner) = rel.strip_prefix("assets/minecraft/") else {
        return false;
    };
    let reorg = dir_reorg(inner);
    let maps = p;
    for (prefix, map) in [
        ("textures/block/", &maps.block),
        ("textures/item/", &maps.item),
        ("textures/entity/", &maps.entity),
    ] {
        if let Some(name) = reorg.strip_prefix(prefix) {
            let (b, e) = split_ext(name);
            if let Some(new) = map.get(b) {
                let direct = format!("assets/minecraft/{prefix}{new}{e}");
                return !tp.contains(&direct);
            }
            return false;
        }
    }
    false
}

/// Files that are regenerated or obsolete in the modern format and are not copied.
pub fn should_skip(rel: &str) -> bool {
    if rel.ends_with(".DS_Store") || rel.contains("/.") {
        return true;
    }
    if rel.starts_with("assets/minecraft/models/") || rel.starts_with("assets/minecraft/blockstates/") {
        return true;
    }
    if rel.contains("/textures/font/unicode_page_") {
        return true;
    }
    if rel.contains("/textures/gui/title/background/panorama_") {
        return true;
    }
    false
}

/// Migrate `source_dir` into `output_dir` (default: sibling `<name>_<target suffix>`), then write
/// the report, a zip of the output and return the stats. `target_id` selects the destination
/// layout: `None` / empty → the current 26.x target; otherwise one of the ids from
/// `crate::data::target_profiles()` (e.g. `1.20.1`, `1.16.5`).
pub fn migrate_pack(
    source_dir: &str,
    output_dir: Option<String>,
    target_id: Option<String>,
) -> Result<MigrateResult, String> {
    migrate_pack_full(source_dir, output_dir, target_id, None)
}

/// Like `migrate_pack`, but when `custom_dir` names a resource-pack folder the migration targets
/// **that pack's own layout**: its `assets/minecraft` file list (the manifest), its `pack.mcmeta`
/// format, its entity texture dimensions (for the UV aspect check) and the 1.12 rename maps
/// projected onto the files it ships.
pub fn migrate_pack_full(
    source_dir: &str,
    output_dir: Option<String>,
    target_id: Option<String>,
    custom_dir: Option<String>,
) -> Result<MigrateResult, String> {
    let custom_owned: Option<TargetProfile>;
    // A custom target acts as a *base pack*: its own files are copied into the output first and
    // the migrated source files are layered on top (merge).
    let custom_root: Option<std::path::PathBuf> = custom_dir
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(|s| std::path::PathBuf::from(fsutil::trimmed(s)));
    let merge_base = custom_root.is_some();
    let target: &TargetProfile = if let Some(dir) = custom_dir.as_deref().filter(|s| !s.trim().is_empty()) {
        custom_owned = Some(custom_target_profile(dir)?);
        custom_owned.as_ref().unwrap()
    } else {
        crate::data::find_target(target_id.as_deref()).ok_or_else(|| {
            let ids: Vec<&str> = crate::data::target_profiles().iter().map(|t| t.id.as_str()).collect();
            format!(
                "Unknown migration target “{}”. Available targets: {}",
                target_id.unwrap_or_default(),
                ids.join(", ")
            )
        })?
    };
    let src_trim = fsutil::trimmed(source_dir);
    let src = Path::new(&src_trim);
    if !src.is_dir() {
        return Err(format!("Source folder does not exist: {src_trim}"));
    }
    let out_dir = match output_dir {
        Some(o) if !o.trim().is_empty() => fsutil::trimmed(&o),
        _ => format!("{src_trim}_{}", target.suffix),
    };
    let out_path = Path::new(&out_dir);
    if out_path == src {
        return Err("The output folder cannot be the source folder.".into());
    }
    if out_path.exists() {
        if !out_path.is_dir() {
            return Err(format!("Output path exists and is not a folder: {out_dir}"));
        }
        fs::remove_dir_all(out_path).map_err(|e| format!("Cannot clear output folder: {e}"))?;
    }
    fs::create_dir_all(out_path).map_err(|e| format!("Cannot create output folder: {e}"))?;

    let tp = &target.paths;
    let mut base_to_paths: HashMap<String, Vec<String>> = HashMap::new();
    for r in tp {
        let base = Path::new(r)
            .file_name()
            .map(|s| s.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        base_to_paths.entry(base).or_default().push(r.clone());
    }

    let mut stats = MigrateStats::default();
    let mut unresolved: Vec<String> = Vec::new();
    let mut incompatible: Vec<String> = Vec::new();

    if let Some(base_root) = &custom_root {
        // Merge: start the output as a full copy of the custom target pack. Files the migrated
        // source writes at the same path replace these; everything the source does not provide
        // (other textures, models, blockstates, sounds, item definitions, pack metadata …) stays
        // from the base pack.
        for base_file in fsutil::walk_files(base_root) {
            let rel = fsutil::rel_forward(base_root, &base_file);
            let dest = out_path.join(&rel);
            if let Some(parent) = dest.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("Cannot create folder: {e}"))?;
            }
            fs::copy(&base_file, &dest).map_err(|e| format!("Cannot copy base pack file {rel}: {e}"))?;
            stats.base_files += 1;
        }
    }

    for src_file in fsutil::walk_files(src) {
        let rel = fsutil::rel_forward(src, &src_file);
        stats.source += 1;
        if should_skip(&rel) {
            stats.skipped += 1;
            continue;
        }
        let cands = candidate_paths(&rel, &base_to_paths, target);
        // The pack's root metadata files are always valid destinations (rewritten/copied below).
        // A stale rename-map entry must not be rescued by a same-basename match elsewhere.
        let stale = stale_map_target(&rel, tp, target);
        let matching: Vec<String> = if stale {
            Vec::new()
        } else {
            cands
                .iter()
                .filter(|c| tp.contains(*c) || *c == "pack.mcmeta" || *c == "pack.png")
                .cloned()
                .collect()
        };
        // A modern entity texture whose UV layout no longer fits the legacy PNG (aspect ratio
        // changed, e.g. the 64x64 cow/pig redesign) is not a valid destination — leave the old
        // texture out so the game shows the vanilla mob instead of a mangled one.
        // When every semantically direct target is blocked this way, do NOT fall back to an
        // unrelated same-basename texture elsewhere (a rabbit skin must never land on a llama).
        let direct_set = direct_paths(&rel, target);
        let compatible: Vec<String> = matching
            .iter()
            .filter(|c| !aspect_mismatch(&src_file, c, target))
            .cloned()
            .collect();
        let direct_blocked = matching
            .iter()
            .any(|c| direct_set.contains(c) && aspect_mismatch(&src_file, c, target));
        let direct_ok = compatible.iter().any(|c| direct_set.contains(c));
        let inscope: Vec<String> = if direct_blocked && !direct_ok {
            incompatible.push(rel.clone());
            Vec::new()
        } else {
            if !matching.is_empty() && compatible.is_empty() {
                incompatible.push(rel.clone());
            }
            compatible
        };
        // Merge mode: a texture whose UV layout does not fit the base pack's texture is left out
        // entirely — the base pack's own texture (already copied) stays at that path.
        if merge_base && inscope.is_empty() && incompatible.last().map(|r| r == &rel).unwrap_or(false) {
            stats.skipped += 1;
            continue;
        }
        let chosen: String;
        if !inscope.is_empty() {
            let ext = Path::new(&rel)
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            let filtered: Vec<String> = inscope
                .iter()
                .filter(|c| {
                    let lower = c.to_lowercase();
                    match ext.as_str() {
                        "png" => lower.ends_with(".png"),
                        "mcmeta" => lower.ends_with(".mcmeta"),
                        _ => true,
                    }
                })
                .cloned()
                .collect();
            let pool = if filtered.is_empty() { inscope } else { filtered };
            let best = if pool.len() == 1 {
                pool[0].clone()
            } else {
                // Prefer the candidate sharing the longest matching folder prefix; among ties keep
                // a candidate that comes directly from the legacy path (not a same-name match),
                // then fall back to lexicographic order so the result is deterministic.
                let direct = direct_set.clone();
                let mut best = pool[0].clone();
                let mut best_score: i64 = -1;
                let mut direct_best: Option<String> = None;
                let mut direct_score: i64 = -1;
                for c in &pool {
                    let common = rel
                        .split('/')
                        .zip(c.split('/'))
                        .filter(|(a, b)| a == b)
                        .count() as i64;
                    if common > best_score {
                        best_score = common;
                        best = c.clone();
                    }
                    if direct.contains(c) && common > direct_score {
                        direct_score = common;
                        direct_best = Some(c.clone());
                    }
                }
                match direct_best {
                    Some(d) if direct_score == best_score => d,
                    _ => best,
                }
            };
            chosen = best;
            stats.mapped += 1;
        } else {
            // Unresolved: keep the legacy (folder-reorganised) path rather than an invented candidate.
            chosen = match legacy_path(&rel) {
                Some(p) if cands.contains(&p) => p,
                _ => cands.iter().next().cloned().unwrap_or_else(|| rel.clone()),
            };
            stats.unmapped += 1;
            unresolved.push(rel.clone());
        }

        let dest = out_path.join(&chosen);
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Cannot create folder: {e}"))?;
        }
        if dest.exists() {
            stats.collisions += 1;
        }
        fs::copy(&src_file, &dest)
            .map_err(|e| format!("Cannot copy {rel}: {e}"))?;
        stats.copied += 1;
    }

    // pack.mcmeta: keep the original description, retarget the format.
    let src_desc: Option<serde_json::Value> = fs::read_to_string(src.join("pack.mcmeta"))
        .ok()
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
        .and_then(|v| v.get("pack").and_then(|p| p.get("description")).cloned());
    let meta = if let Some(base_root) = &custom_root {
        // Merge: keep the base pack's pack.mcmeta (format, overlays, filters …) and take the
        // source's description when the source has one.
        let mut v: serde_json::Value = fs::read_to_string(base_root.join("pack.mcmeta"))
            .ok()
            .and_then(|raw| serde_json::from_str(&raw).ok())
            .unwrap_or_else(|| serde_json::json!({}));
        if let Some(d) = &src_desc {
            if let Some(obj) = v.as_object_mut() {
                let pack = obj.entry("pack".to_string()).or_insert_with(|| serde_json::json!({}));
                if let Some(po) = pack.as_object_mut() {
                    po.insert("description".to_string(), d.clone());
                }
            }
        }
        v
    } else {
        let desc = src_desc
            .unwrap_or_else(|| serde_json::Value::String(format!("RebellPack migrated to {}", target.id)));
        match target.pack_format {
            Some(fmt) => serde_json::json!({
                "pack": {
                    "description": desc,
                    "pack_format": fmt
                }
            }),
            None => serde_json::json!({
                "pack": {
                    "description": desc,
                    "min_format": target.min_format,
                    "max_format": target.max_format
                }
            }),
        }
    };
    fs::write(
        out_path.join("pack.mcmeta"),
        serde_json::to_string_pretty(&meta).unwrap_or_default(),
    )
    .map_err(|e| format!("Cannot write pack.mcmeta: {e}"))?;
    let src_pack_png = src.join("pack.png");
    if src_pack_png.is_file() {
        let _ = fs::copy(&src_pack_png, out_path.join("pack.png"));
    }

    // Report next to the output folder.
    let report_path = format!("{out_dir}_migration_report.txt");
    let mut report = String::new();
    report.push_str(&format!(
        "Migration report: {}\n",
        chrono::Local::now().to_rfc3339()
    ));
    report.push_str(&format!("target: {} ({})\n", target.id, target.label));
    if merge_base {
        report.push_str("mode: merge into base pack (output starts as a copy of the target pack; source files are layered on top)\n");
    }
    report.push_str(&format!("source: {}\n", stats.source));
    report.push_str(&format!("copied: {}\n", stats.copied));
    if stats.base_files > 0 {
        report.push_str(&format!("base files (from custom target): {}\n", stats.base_files));
    }
    report.push_str(&format!("mapped: {}\n", stats.mapped));
    report.push_str(&format!("unmapped: {}\n", stats.unmapped));
    report.push_str(&format!("skipped: {}\n", stats.skipped));
    report.push_str(&format!("collisions: {}\n", stats.collisions));
    report.push_str("\nUnresolved files (kept on legacy paths):\n");
    for r in &unresolved {
        report.push_str(&format!("  {r}\n"));
    }
    if !incompatible.is_empty() {
        report.push_str(
            "\nLegacy textures not carried over (modern model uses a different texture layout — vanilla texture will be used):\n",
        );
        for r in &incompatible {
            report.push_str(&format!("  {r}\n"));
        }
    }
    fs::write(&report_path, report).map_err(|e| format!("Cannot write migration report: {e}"))?;

    // Zip the migrated pack next to the folder.
    let zip_path = format!("{out_dir}.zip");
    ziputil::zip_dir(out_path, Path::new(&zip_path), |_, _| true)?;

    Ok(MigrateResult {
        target: target.id.clone(),
        target_label: target.label.clone(),
        out_dir,
        zip_path,
        report_path,
        stats,
        unresolved,
        incompatible,
    })
}


/// One entry of the migration target selector.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TargetInfo {
    pub id: String,
    pub label: String,
    pub suffix: String,
    /// Pack format the target writes in `pack.mcmeta`; `None` for the 26.x range target.
    pub pack_format: Option<u32>,
}

/// Every migration target the UI may offer (current 26.x first, then older versions).
pub fn target_list() -> Vec<TargetInfo> {
    crate::data::target_profiles()
        .iter()
        .map(|t| TargetInfo {
            id: t.id.clone(),
            label: t.label.clone(),
            suffix: t.suffix.clone(),
            pack_format: t.pack_format,
        })
        .collect()
}


// ---------------------------------------------------------------------------
// Custom target: migrate into the layout of another resource pack folder
// ---------------------------------------------------------------------------

/// Summary of a custom target folder, read back by the UI before migrating.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CustomTargetInfo {
    /// Display name, e.g. `Custom pack “RebellPack-base”`.
    pub label: String,
    /// Folder name part used for the default output folder.
    pub suffix: String,
    /// `Some(n)` when the pack's pack.mcmeta uses `pack_format: n`; `None` for a
    /// `min_format` / `max_format` range.
    pub pack_format: Option<u32>,
    pub min_format: u32,
    pub max_format: u32,
    /// Number of `assets/minecraft/**` files in that pack (the manifest migration checks against).
    pub assets: usize,
    /// Number of `textures/entity/**` PNGs whose dimensions were read.
    pub entity_textures: usize,
}

/// Safe folder-name fragment from a target folder name (letters, digits, `-`, `_`).
fn target_suffix(name: &str) -> String {
    let s: String = name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    let s = s.trim_matches('_').to_string();
    if s.is_empty() { "custom".to_string() } else { s }
}

/// Read the format numbers from a target pack's `pack.mcmeta`.
/// Returns `(pack_format, min, max, label_note)`.
fn read_pack_format(root: &Path) -> (Option<u32>, u32, u32) {
    let Ok(raw) = fs::read_to_string(root.join("pack.mcmeta")) else {
        return (None, 97, 104);
    };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return (None, 97, 104);
    };
    let Some(pack) = v.get("pack") else {
        return (None, 97, 104);
    };
    if let Some(n) = pack.get("pack_format").and_then(|x| x.as_u64()) {
        return (Some(n as u32), 97, 104);
    }
    let min = pack.get("min_format").and_then(|x| x.as_u64()).unwrap_or(97) as u32;
    let max = pack.get("max_format").and_then(|x| x.as_u64()).unwrap_or(104) as u32;
    (None, min, max)
}

/// Project a 1.12 -> 26.x rename map onto the files a target pack actually ships:
/// keep the modern name when the pack has it, map to the legacy basename when the pack still
/// ships that, otherwise keep the modern name (it then counts as stale/unresolved).
fn project_map(base: &HashMap<String, String>, prefix: &str, paths: &HashSet<String>) -> HashMap<String, String> {
    let mut out = HashMap::new();
    for (old, modern) in base {
        let dst = if paths.contains(&format!("{prefix}{modern}.png")) {
            modern.clone()
        } else if paths.contains(&format!("{prefix}{old}.png")) {
            old.clone()
        } else {
            modern.clone()
        };
        out.insert(old.clone(), dst);
    }
    out
}

/// Build an in-memory migration target profile from another resource pack folder.
pub fn custom_target_profile(dir: &str) -> Result<TargetProfile, String> {
    let trimmed = fsutil::trimmed(dir);
    let root = Path::new(&trimmed);
    if !root.is_dir() {
        return Err(format!("Target pack folder does not exist: {trimmed}"));
    }
    let assets_dir = root.join("assets").join("minecraft");
    if !assets_dir.is_dir() {
        return Err(format!(
            "That folder has no assets/minecraft — choose the folder of the resource pack you want to migrate into: {trimmed}"
        ));
    }
    let mut paths: HashSet<String> = HashSet::new();
    let mut entity_sizes: HashMap<String, [u32; 2]> = HashMap::new();
    for file in fsutil::walk_files(&assets_dir) {
        let rel = fsutil::rel_forward(&assets_dir, &file);
        let full = format!("assets/minecraft/{rel}");
        if full.starts_with("assets/minecraft/textures/entity/") && full.ends_with(".png") {
            if let Ok((w, h)) = crate::pngutil::file_dims(&file) {
                entity_sizes.insert(full.clone(), [w, h]);
            }
        }
        paths.insert(full);
    }
    if paths.is_empty() {
        return Err(format!("No asset files found under assets/minecraft in: {trimmed}"));
    }
    let base = crate::data::rename_maps();
    let block = project_map(&base.block, "assets/minecraft/textures/block/", &paths);
    let item = project_map(&base.item, "assets/minecraft/textures/item/", &paths);
    let entity = project_map(&base.entity, "assets/minecraft/textures/entity/", &paths);
    let (pack_format, min_format, max_format) = read_pack_format(root);
    // Only keep the 26.x cross-folder moves whose destination this pack actually ships
    // (e.g. armour → equipment only when the target has entity/equipment/humanoid/…).
    let cross: Vec<(String, String)> = crate::data::CURRENT_CROSS
        .iter()
        .filter(|(_, to)| paths.contains(*to))
        .map(|(a, b)| (a.to_string(), b.to_string()))
        .collect();
    let name = root
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "custom".to_string());
    Ok(TargetProfile {
        id: "custom".to_string(),
        label: format!("Custom pack “{name}”"),
        suffix: target_suffix(&name),
        pack_format,
        min_format,
        max_format,
        paths,
        entity_sizes,
        block,
        item,
        entity,
        cross,
    })
}

/// Inspect a custom target folder for the Migrate screen (validates it and reports what was read).
pub fn inspect_custom_target(dir: &str) -> Result<CustomTargetInfo, String> {
    let p = custom_target_profile(dir)?;
    Ok(CustomTargetInfo {
        label: p.label.clone(),
        suffix: p.suffix.clone(),
        pack_format: p.pack_format,
        min_format: p.min_format,
        max_format: p.max_format,
        assets: p.paths.len(),
        entity_textures: p.entity_sizes.len(),
    })
}
