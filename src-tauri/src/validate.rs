//! Pack validator (port of tools/pack_validator.py): metadata, root cleanliness, PNG integrity,
//! JSON parsing, path casing and panorama cubemap consistency.

use serde::Serialize;
use std::fs;
use std::path::Path;

use crate::fsutil;
use crate::pngutil;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Issue {
    /// "error" | "warn" | "ok" | "summary"
    pub level: String,
    /// Full human-readable line, e.g. "ERROR: bad PNG ...".
    pub message: String,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct ValidateResult {
    pub issues: Vec<Issue>,
    pub errors: u32,
    pub warnings: u32,
    pub files: u32,
    pub pngs: u32,
    pub bad_pngs: u32,
    pub bad_json: u32,
    pub summary: String,
}

fn push(issues: &mut Vec<Issue>, line: String) {
    let level = if line.starts_with("ERROR:") {
        "error"
    } else if line.starts_with("WARN:") {
        "warn"
    } else {
        "ok"
    };
    issues.push(Issue {
        level: level.to_string(),
        message: line,
    });
}

pub fn validate_pack(pack_dir: &str) -> Result<ValidateResult, String> {
    let dir_str = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir_str);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir_str}"));
    }

    let mut issues: Vec<Issue> = Vec::new();
    let mut errors: u32 = 0;
    let mut warnings: u32 = 0;

    // --- pack.mcmeta ---
    let meta_path = root.join("pack.mcmeta");
    match fs::read_to_string(&meta_path) {
        Err(e) => {
            push(&mut issues, format!("ERROR: pack.mcmeta invalid: {e}"));
            errors += 1;
        }
        Ok(raw) => match serde_json::from_str::<serde_json::Value>(&raw) {
            Err(e) => {
                push(&mut issues, format!("ERROR: pack.mcmeta invalid: {e}"));
                errors += 1;
            }
            Ok(meta) => {
                let pack = meta.get("pack");
                let has_fmt = pack.map(|p| p.get("pack_format").is_some() || p.get("min_format").is_some()).unwrap_or(false);
                if !has_fmt {
                    push(
                        &mut issues,
                        "ERROR: pack.mcmeta has neither pack_format nor min_format".to_string(),
                    );
                    errors += 1;
                } else {
                    push(&mut issues, "OK: pack.mcmeta parsed".to_string());
                }
            }
        },
    }

    // --- root cleanliness ---
    let allowed = ["assets", "pack.mcmeta", "pack.png"];
    let mut extras: Vec<String> = Vec::new();
    if let Ok(rd) = fs::read_dir(root) {
        for entry in rd.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if !allowed.contains(&name.as_str()) {
                extras.push(name);
            }
        }
    }
    extras.sort();
    if !extras.is_empty() {
        let shown: Vec<String> = extras.iter().take(10).cloned().collect();
        push(
            &mut issues,
            format!("WARN: unexpected files in pack root: {}", shown.join(", ")),
        );
        warnings += 1;
    }

    // --- file scan ---
    let mut png_count: u32 = 0;
    let mut bad_png: u32 = 0;
    let mut json_bad: u32 = 0;
    let mut bad_names: u32 = 0;
    let mut bad_colormaps: u32 = 0;
    let mut total: u32 = 0;

    for full in fsutil::walk_files(root) {
        let rel = fsutil::rel_forward(root, &full);
        total += 1;

        if rel.chars().any(|c| c.is_uppercase() || c == ' ') {
            bad_names += 1;
            if bad_names <= 10 {
                push(&mut issues, format!("WARN: uppercase/space in path: {rel}"));
            }
        }
        let low = rel.to_lowercase();
        if low.ends_with(".png") {
            png_count += 1;
            if let Err(e) = pngutil::verify(&full) {
                bad_png += 1;
                push(&mut issues, format!("ERROR: bad PNG {rel} ({e})"));
            }
        }
        // Colormaps must be 256x256 — a stray texture mapped into textures/colormap/ breaks
        // grass and foliage tinting in game (grass turns magenta).
        if low.contains("/textures/colormap/") && low.ends_with(".png") {
            if let Ok((w, h)) = pngutil::file_dims(&full) {
                if (w, h) != (256, 256) {
                    bad_colormaps += 1;
                    if bad_colormaps <= 10 {
                        push(
                            &mut issues,
                            format!("WARN: {rel} is {w}×{h}; colormaps must be 256×256 or grass/foliage tint breaks"),
                        );
                    }
                }
            }
        }
        if low.ends_with(".json") || low.ends_with(".mcmeta") {
            let parsed = fs::read_to_string(&full)
                .ok()
                .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok());
            if parsed.is_none() {
                json_bad += 1;
                if json_bad <= 10 {
                    let why = fs::read_to_string(&full)
                        .err()
                        .map(|e| e.to_string())
                        .or_else(|| {
                            fs::read_to_string(&full)
                                .ok()
                                .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).err())
                                .map(|e| e.to_string())
                        })
                        .unwrap_or_else(|| "unreadable".to_string());
                    push(&mut issues, format!("ERROR: invalid JSON {rel} ({why})"));
                }
            }
        }
    }

    if bad_names > 10 {
        push(
            &mut issues,
            format!("WARN: {bad_names} total paths contain uppercase or spaces"),
        );
    }
    if bad_names > 0 {
        warnings += 1;
    }
    if json_bad > 0 {
        errors += json_bad;
    }
    warnings += bad_colormaps;
    if bad_png == 0 {
        push(&mut issues, format!("OK: all {png_count} PNGs decoded"));
    } else {
        errors += bad_png;
    }
    if json_bad == 0 {
        push(&mut issues, "OK: all JSON and .mcmeta files parsed".to_string());
    }

    // --- panorama cubemap consistency ---
    let pano_dir = root
        .join("assets")
        .join("minecraft")
        .join("textures")
        .join("gui")
        .join("title")
        .join("background");
    let panes: Vec<String> = (0..6)
        .map(|i| format!("panorama_{i}.png"))
        .filter(|n| pano_dir.join(n).is_file())
        .collect();
    if !panes.is_empty() {
        if panes.len() != 6 {
            push(
                &mut issues,
                format!(
                    "ERROR: panorama is incomplete ({} of 6 sides) - delete all panorama files or provide all 6",
                    panes.len()
                ),
            );
            errors += 1;
        } else {
            let mut sizes: Vec<(String, Result<(u32, u32), String>)> = Vec::new();
            for name in &panes {
                match pngutil::file_dims(&pano_dir.join(name)) {
                    Ok(d) => sizes.push((name.clone(), Ok(d))),
                    Err(e) => {
                        push(&mut issues, format!("ERROR: cannot read {name}: {e}"));
                        errors += 1;
                    }
                }
            }
            if let Some((_, Ok(first))) = sizes.first() {
                let first = *first;
                let mismatched: Vec<String> = sizes
                    .iter()
                    .filter_map(|(n, s)| match s {
                        Ok(d) if *d != first => Some(n.clone()),
                        _ => None,
                    })
                    .collect();
                if mismatched.is_empty() {
                    push(
                        &mut issues,
                        format!("OK: panorama sides match ({}x{})", first.0, first.1),
                    );
                } else {
                    push(
                        &mut issues,
                        format!(
                            "ERROR: panorama sides mismatch: {} (first={}x{})",
                            mismatched.join(", "),
                            first.0,
                            first.1
                        ),
                    );
                    errors += 1;
                }
            }
        }
    }

    let summary = format!("SUMMARY: {errors} errors, {warnings} warnings, {total} files");
    issues.push(Issue {
        level: "summary".to_string(),
        message: summary.clone(),
    });

    Ok(ValidateResult {
        issues,
        errors,
        warnings,
        files: total,
        pngs: png_count,
        bad_pngs: bad_png,
        bad_json: json_bad,
        summary,
    })
}
