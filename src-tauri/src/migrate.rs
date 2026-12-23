//! Portable 1.12 -> 26.x resource pack migration (port of tools/migrate_pack.py).

use serde::Serialize;
use std::collections::{BTreeSet, HashMap, HashSet};
use std::fs;
use std::path::Path;

use crate::data::{rename_maps, target_paths};
use crate::fsutil;
use crate::ziputil;

/// Legacy paths that moved across folders (exact overrides).
const CROSS: &[(&str, &str)] = &[
    (
        "assets/minecraft/textures/entity/projectiles/spectral_arrow.png",
        "assets/minecraft/textures/item/spectral_arrow.png",
    ),
    // NOTE: 1.12 `entity/zombie_pigman.png` is NOT mapped: the modern zombified piglin model
    // (1.16+) uses a different texture layout, so the old texture cannot fit it.
    (
        "assets/minecraft/textures/entity/illager/fangs.png",
        "assets/minecraft/textures/entity/illager/evoker_fangs.png",
    ),
    // NOTE: 1.12 `entity/cow/cow.png`, `pig/pig.png` and `mooshroom.png` are deliberately NOT mapped:
    // the 1.21.5+ cow/pig/mooshroom models were redesigned with a new 64x64 UV layout, so the old
    // 2:1 texture renders mangled. `aspect_mismatch` below blocks such mappings generically.
    // Armour: 1.12 `textures/models/armor/*_layer_1|2` became the 1.21.2+ equipment textures.
    (
        "assets/minecraft/textures/models/armor/chainmail_layer_1.png",
        "assets/minecraft/textures/entity/equipment/humanoid/chainmail.png",
    ),
    (
        "assets/minecraft/textures/models/armor/chainmail_layer_2.png",
        "assets/minecraft/textures/entity/equipment/humanoid_leggings/chainmail.png",
    ),
    (
        "assets/minecraft/textures/models/armor/diamond_layer_1.png",
        "assets/minecraft/textures/entity/equipment/humanoid/diamond.png",
    ),
    (
        "assets/minecraft/textures/models/armor/diamond_layer_2.png",
        "assets/minecraft/textures/entity/equipment/humanoid_leggings/diamond.png",
    ),
    (
        "assets/minecraft/textures/models/armor/gold_layer_1.png",
        "assets/minecraft/textures/entity/equipment/humanoid/gold.png",
    ),
    (
        "assets/minecraft/textures/models/armor/gold_layer_2.png",
        "assets/minecraft/textures/entity/equipment/humanoid_leggings/gold.png",
    ),
    (
        "assets/minecraft/textures/models/armor/iron_layer_1.png",
        "assets/minecraft/textures/entity/equipment/humanoid/iron.png",
    ),
    (
        "assets/minecraft/textures/models/armor/iron_layer_2.png",
        "assets/minecraft/textures/entity/equipment/humanoid_leggings/iron.png",
    ),
    (
        "assets/minecraft/textures/models/armor/leather_layer_1.png",
        "assets/minecraft/textures/entity/equipment/humanoid/leather.png",
    ),
    (
        "assets/minecraft/textures/models/armor/leather_layer_2.png",
        "assets/minecraft/textures/entity/equipment/humanoid_leggings/leather.png",
    ),
    (
        "assets/minecraft/textures/models/armor/leather_layer_1_overlay.png",
        "assets/minecraft/textures/entity/equipment/humanoid/leather_overlay.png",
    ),
    (
        "assets/minecraft/textures/models/armor/leather_layer_2_overlay.png",
        "assets/minecraft/textures/entity/equipment/humanoid_leggings/leather_overlay.png",
    ),
];

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct MigrateStats {
    pub source: u64,
    pub copied: u64,
    pub mapped: u64,
    pub unmapped: u64,
    pub skipped: u64,
    pub collisions: u64,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MigrateResult {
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
fn aspect_mismatch(src_file: &Path, target: &str) -> bool {
    let Some([tw, th]) = crate::data::entity_sizes().get(target).copied() else {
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
) -> BTreeSet<String> {
    let mut cands: BTreeSet<String> = BTreeSet::new();

    for (from, to) in CROSS {
        if *from == old_rel {
            cands.insert((*to).to_string());
            return cands;
        }
    }

    let Some(inner) = old_rel.strip_prefix("assets/minecraft/") else {
        cands.insert(old_rel.to_string());
        return cands;
    };
    let reorg = dir_reorg(inner);
    let maps = rename_maps();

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
            for r in target_paths() {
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
pub fn direct_paths(old_rel: &str) -> BTreeSet<String> {
    let mut direct: BTreeSet<String> = BTreeSet::new();
    for (from, to) in CROSS {
        if *from == old_rel {
            direct.insert((*to).to_string());
            return direct;
        }
    }
    let Some(inner) = old_rel.strip_prefix("assets/minecraft/") else {
        direct.insert(old_rel.to_string());
        return direct;
    };
    let reorg = dir_reorg(inner);
    let maps = rename_maps();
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
fn stale_map_target(rel: &str, tp: &HashSet<String>) -> bool {
    let Some(inner) = rel.strip_prefix("assets/minecraft/") else {
        return false;
    };
    let reorg = dir_reorg(inner);
    let maps = rename_maps();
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

/// Migrate `source_dir` into `output_dir` (default: sibling `<name>_26.3`), then write the
/// report, a zip of the output and return the stats.
pub fn migrate_pack(source_dir: &str, output_dir: Option<String>) -> Result<MigrateResult, String> {
    let src_trim = fsutil::trimmed(source_dir);
    let src = Path::new(&src_trim);
    if !src.is_dir() {
        return Err(format!("Source folder does not exist: {src_trim}"));
    }
    let out_dir = match output_dir {
        Some(o) if !o.trim().is_empty() => fsutil::trimmed(&o),
        _ => format!("{src_trim}_26.3"),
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

    let tp = target_paths();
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

    for src_file in fsutil::walk_files(src) {
        let rel = fsutil::rel_forward(src, &src_file);
        stats.source += 1;
        if should_skip(&rel) {
            stats.skipped += 1;
            continue;
        }
        let cands = candidate_paths(&rel, &base_to_paths);
        // The pack's root metadata files are always valid destinations (rewritten/copied below).
        // A stale rename-map entry must not be rescued by a same-basename match elsewhere.
        let stale = stale_map_target(&rel, tp);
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
        let direct_set = direct_paths(&rel);
        let compatible: Vec<String> = matching
            .iter()
            .filter(|c| !aspect_mismatch(&src_file, c))
            .cloned()
            .collect();
        let direct_blocked = matching
            .iter()
            .any(|c| direct_set.contains(c) && aspect_mismatch(&src_file, c));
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
                let direct = direct_paths(&rel);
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

    // pack.mcmeta: keep the original description, retarget the format range.
    let mut desc = serde_json::Value::String("RebellPack migrated to 26.3".into());
    if let Ok(raw) = fs::read_to_string(src.join("pack.mcmeta")) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
            if let Some(d) = v.get("pack").and_then(|p| p.get("description")) {
                desc = d.clone();
            }
        }
    }
    let meta = serde_json::json!({
        "pack": {
            "description": desc,
            "min_format": 97,
            "max_format": 104
        }
    });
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
    report.push_str(&format!("source: {}\n", stats.source));
    report.push_str(&format!("copied: {}\n", stats.copied));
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
        out_dir,
        zip_path,
        report_path,
        stats,
        unresolved,
        incompatible,
    })
}
