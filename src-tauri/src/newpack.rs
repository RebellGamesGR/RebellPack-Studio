//! New pack creation (v4): start a resource pack from an empty 26.x template, from the vanilla
//! textures of the downloaded client jar, or as a clone of an existing custom pack.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

use crate::fsutil;
use crate::pngutil;
use crate::vanilla;

/// Pack format range used by modern 26.x packs (same numbers the template creator and validator use).
pub const LATEST_MIN_FORMAT: u32 = 97;
pub const LATEST_MAX_FORMAT: u32 = 104;

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct NewPackResult {
    pub dir: String,
    pub name: String,
    pub base: String,
    pub copied: u64,
    pub skipped: u64,
    pub min_format: u32,
    pub max_format: u32,
}

fn clean_pack_name(name: &str) -> String {
    let clean: String = name
        .trim()
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-' || *c == ' ')
        .collect();
    let clean = clean.trim().trim_matches('.').to_string();
    if clean.is_empty() {
        "MyPack".to_string()
    } else {
        clean
    }
}

fn unique_dir(parent: &Path, name: &str) -> PathBuf {
    let first = parent.join(name);
    if !first.exists() {
        return first;
    }
    for n in 2..1000 {
        let candidate = parent.join(format!("{name}_{n}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    parent.join(format!("{name}_{}", std::process::id()))
}

fn write_meta(root: &Path, description: &str) -> Result<(), String> {
    let meta = serde_json::json!({
        "pack": {
            "description": description,
            "min_format": LATEST_MIN_FORMAT,
            "max_format": LATEST_MAX_FORMAT
        }
    });
    fs::write(
        root.join("pack.mcmeta"),
        serde_json::to_string_pretty(&meta).unwrap_or_default() + "\n",
    )
    .map_err(|e| format!("Cannot write pack.mcmeta: {e}"))
}

/// Deterministic 128×128 icon so a brand-new pack is recognisable in the in-game pack list.
fn write_icon(root: &Path, name: &str) -> Result<(), String> {
    const SIZE: usize = 128;
    let mut px = vec![0u8; SIZE * SIZE * 4];
    let mut hash: u32 = 2166136261;
    for b in name.bytes() {
        hash ^= b as u32;
        hash = hash.wrapping_mul(16777619);
    }
    let palette: [[u8; 3]; 5] = [
        [91, 140, 255],
        [62, 207, 142],
        [245, 185, 74],
        [255, 107, 107],
        [176, 124, 255],
    ];
    let accent = palette[(hash as usize) % palette.len()];
    let accent_hi = [
        (accent[0] as u16 + 40).min(255) as u8,
        (accent[1] as u16 + 40).min(255) as u8,
        (accent[2] as u16 + 40).min(255) as u8,
    ];
    let accent_lo = [
        (accent[0] as f32 * 0.62) as u8,
        (accent[1] as f32 * 0.62) as u8,
        (accent[2] as f32 * 0.62) as u8,
    ];
    let bg: [u8; 4] = [18, 23, 33, 255];
    for y in 0..SIZE {
        for x in 0..SIZE {
            let i = (y * SIZE + x) * 4;
            px[i..i + 4].copy_from_slice(&bg);
        }
    }
    // rounded square badge, 4×4 pixel "block" grid inside
    let (x0, y0, x1, y1) = (22usize, 22usize, 106usize, 106usize);
    let r = 16i32;
    for y in y0..y1 {
        for x in x0..x1 {
            // rounded corners
            let dx = if (x as i32) < x0 as i32 + r { x0 as i32 + r - x as i32 } else if (x as i32) >= x1 as i32 - r { x as i32 - (x1 as i32 - r - 1) } else { 0 };
            let dy = if (y as i32) < y0 as i32 + r { y0 as i32 + r - y as i32 } else if (y as i32) >= y1 as i32 - r { y as i32 - (y1 as i32 - r - 1) } else { 0 };
            if dx > 0 && dy > 0 && dx * dx + dy * dy > r * r {
                continue;
            }
            let i = (y * SIZE + x) * 4;
            let border = x < x0 + 4 || x >= x1 - 4 || y < y0 + 4 || y >= y1 - 4;
            let color: [u8; 4] = if border {
                [accent[0], accent[1], accent[2], 255]
            } else {
                // 4×4 grid of squares; darker / lighter variants give it a "texture pack" feel
                let gx = (x - x0 - 4) / 20;
                let gy = (y - y0 - 4) / 20;
                if gx >= 4 || gy >= 4 {
                    [18, 23, 33, 255]
                } else if (gx + gy) % 4 == 0 {
                    [accent_hi[0], accent_hi[1], accent_hi[2], 255]
                } else if (gx + gy) % 2 == 0 {
                    [accent[0], accent[1], accent[2], 255]
                } else {
                    [accent_lo[0], accent_lo[1], accent_lo[2], 255]
                }
            };
            px[i..i + 4].copy_from_slice(&color);
        }
    }
    pngutil::write_rgba_png(&root.join("pack.png"), SIZE as u32, SIZE as u32, &px)
}

fn create_skeleton(root: &Path, description: &str, name: &str) -> Result<(), String> {
    let dirs = [
        "assets/minecraft/textures/block",
        "assets/minecraft/textures/item",
        "assets/minecraft/textures/entity",
        "assets/minecraft/textures/gui",
        "assets/minecraft/textures/environment",
        "assets/minecraft/textures/particle",
        "assets/minecraft/textures/painting",
        "assets/minecraft/textures/mob_effect",
        "assets/minecraft/models/block",
        "assets/minecraft/models/item",
        "assets/minecraft/items",
    ];
    for d in dirs {
        fs::create_dir_all(root.join(d)).map_err(|e| format!("Cannot create {d}: {e}"))?;
    }
    write_meta(root, description)?;
    write_icon(root, name)?;
    fs::write(
        root.join("README.txt"),
        format!(
            "{name}\nCreated with RebellPack Studio.\n\nPut your textures under assets/minecraft/textures/.\n\
             Use the Texture Editor to paint them, or the Model Editor to adjust models and item definitions.\n"
        ),
    )
    .map_err(|e| format!("Cannot write README.txt: {e}"))?;
    Ok(())
}

fn copy_tree(src: &Path, dst: &Path, copied: &mut u64, skipped: &mut u64) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("Cannot create {}: {e}", dst.display()))?;
    let entries = fs::read_dir(src).map_err(|e| format!("Cannot read {}: {e}", src.display()))?;
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name();
        let target = dst.join(&name);
        let ft = match entry.file_type() {
            Ok(t) => t,
            Err(_) => {
                *skipped += 1;
                continue;
            }
        };
        if ft.is_symlink() {
            *skipped += 1;
        } else if ft.is_dir() {
            copy_tree(&path, &target, copied, skipped)?;
        } else if ft.is_file() {
            match fs::copy(&path, &target) {
                Ok(_) => *copied += 1,
                Err(_) => *skipped += 1,
            }
        } else {
            *skipped += 1;
        }
    }
    Ok(())
}

fn copy_vanilla_textures(root: &Path, copied: &mut u64, skipped: &mut u64) -> Result<(), String> {
    let jar = vanilla::jar_path();
    if !vanilla::status().available {
        return Err(
            "The vanilla library is not downloaded yet. Download it first (about 40 MB, one time).".into(),
        );
    }
    let entries = vanilla::assets("assets/minecraft/textures/");
    if entries.is_empty() {
        return Err("No vanilla textures were found in the embedded manifest.".into());
    }
    // Open the jar ONCE and read every entry from the same archive — reopening it per file made a
    // vanilla-based pack take minutes (4,231 texture entries).
    let file = fs::File::open(&jar).map_err(|e| format!("Cannot open the vanilla jar: {e}"))?;
    let mut archive =
        zip::ZipArchive::new(file).map_err(|e| format!("Cannot read the vanilla jar: {e}"))?;
    for entry in entries {
        // zip-slip guard: only plain manifest entries under assets/minecraft/textures/ are accepted
        if !entry.starts_with("assets/minecraft/textures/") || entry.contains("..") {
            *skipped += 1;
            continue;
        }
        match archive.by_name(&entry) {
            Ok(mut zf) => {
                let mut bytes = Vec::with_capacity(zf.size() as usize);
                if std::io::Read::read_to_end(&mut zf, &mut bytes).is_err() {
                    *skipped += 1;
                    continue;
                }
                let dest = root.join(&entry);
                if let Some(parent) = dest.parent() {
                    if fs::create_dir_all(parent).is_err() {
                        *skipped += 1;
                        continue;
                    }
                }
                match fs::write(&dest, &bytes) {
                    Ok(_) => *copied += 1,
                    Err(_) => *skipped += 1,
                }
            }
            Err(_) => *skipped += 1,
        }
    }
    Ok(())
}

/// Create a new pack.
///
/// `base`:
/// - `"empty"`   — clean 26.x folder skeleton + `pack.mcmeta` + generated icon
/// - `"vanilla"` — skeleton plus every vanilla 26.4.1 texture from the downloaded client jar
/// - `"clone"`   — a copy of `source_dir` (another custom pack)
pub fn create_new_pack(
    parent_dir: &str,
    name: &str,
    description: &str,
    base: &str,
    source_dir: Option<&str>,
) -> Result<NewPackResult, String> {
    let parent = fsutil::trimmed(parent_dir);
    let parent_path = Path::new(&parent);
    if !parent_path.is_dir() {
        return Err(format!("Output folder does not exist: {parent}"));
    }
    let base = match base {
        "empty" | "vanilla" | "clone" => base,
        other => return Err(format!("Unknown pack base: {other}")),
    };
    let clean_name = clean_pack_name(name);
    let dest = unique_dir(parent_path, &clean_name);
    let desc = if description.trim().is_empty() {
        format!("{clean_name} — created with RebellPack Studio")
    } else {
        description.trim().to_string()
    };

    let mut result = NewPackResult {
        dir: dest.to_string_lossy().to_string(),
        name: clean_name.clone(),
        base: base.to_string(),
        min_format: LATEST_MIN_FORMAT,
        max_format: LATEST_MAX_FORMAT,
        ..Default::default()
    };

    match base {
        "empty" => {
            create_skeleton(&dest, &desc, &clean_name)?;
        }
        "vanilla" => {
            // Check the jar before creating anything so a missing download does not leave an empty folder.
            if !vanilla::status().available {
                return Err(
                    "The vanilla library is not downloaded yet. Download it first (about 40 MB, one time).".into(),
                );
            }
            create_skeleton(&dest, &desc, &clean_name)?;
            copy_vanilla_textures(&dest, &mut result.copied, &mut result.skipped)?;
        }
        "clone" => {
            let src_raw = source_dir.unwrap_or("");
            let src_trimmed = fsutil::trimmed(src_raw);
            let src = Path::new(&src_trimmed);
            if !src.is_dir() {
                return Err("Pick an existing pack folder to clone.".into());
            }
            let src_canon = fs::canonicalize(src).map_err(|e| format!("Cannot read source pack: {e}"))?;
            let dst_canon = fs::canonicalize(parent_path)
                .map(|p| p.join(dest.file_name().unwrap_or_default()))
                .unwrap_or_else(|_| dest.clone());
            if dst_canon.starts_with(&src_canon) {
                return Err("The new pack cannot be created inside the pack being cloned.".into());
            }
            if src_canon.starts_with(&dst_canon) {
                return Err("The pack being cloned cannot be inside the new pack folder.".into());
            }
            copy_tree(&src_canon, &dest, &mut result.copied, &mut result.skipped)?;
            // A cloned legacy pack keeps its own pack.mcmeta so it behaves exactly like the original.
        }
        _ => unreachable!(),
    }

    Ok(result)
}
