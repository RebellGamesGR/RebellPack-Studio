//! Reference data embedded at compile time so the app is self-contained.
//!
//! Everything in here comes from vanilla Minecraft only — legacy rename maps, the vanilla
//! 26.4 asset manifest that migration targets, and vanilla GUI reference sizes. No resource
//! pack's own files are embedded: the studio works on whatever pack the user selects.

use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

pub const RENAME_MAPS_JSON: &str = include_str!("../data/rename_maps.json");
pub const TARGET_PATHS_JSON: &str = include_str!("../data/vanilla_26_4_paths.json");
/// Older migration targets built from official client jars by `scripts/build_target_profiles.py`.
pub const TARGET_PROFILES_JSON: &str = include_str!("../data/target_profiles.json");
pub const GUI_REFERENCE_JSON: &str = include_str!("../data/gui_reference_sizes.json");
/// Dimensions of every vanilla 26.4 `textures/entity/**` PNG — used to spot legacy entity
/// textures whose UV layout changed (aspect ratio differs), e.g. the 64x64 cow/pig redesign.
pub const ENTITY_SIZES_JSON: &str = include_str!("../data/entity_texture_sizes.json");

/// Raw JSON shape of rename_maps.json.
#[derive(Deserialize)]
struct RawMaps {
    #[serde(default)]
    block: HashMap<String, String>,
    #[serde(default)]
    item: HashMap<String, String>,
    #[serde(default)]
    entity: HashMap<String, String>,
}

pub struct RenameMaps {
    pub block: HashMap<String, String>,
    pub item: HashMap<String, String>,
    pub entity: HashMap<String, String>,
}

/// block / item / entity rename maps (legacy 1.12 name -> modern name).
pub fn rename_maps() -> &'static RenameMaps {
    static MAPS: OnceLock<RenameMaps> = OnceLock::new();
    MAPS.get_or_init(|| {
        let raw: RawMaps = serde_json::from_str(RENAME_MAPS_JSON).unwrap_or(RawMaps {
            block: HashMap::new(),
            item: HashMap::new(),
            entity: HashMap::new(),
        });
        RenameMaps {
            block: raw.block,
            item: raw.item,
            entity: raw.entity,
        }
    })
}

/// Every file the vanilla 26.4 client ships under `assets/minecraft` (11,785 paths).
/// Migration destinations must be in this set; nothing here belongs to any particular pack.
pub fn target_paths() -> &'static HashSet<String> {
    static PATHS: OnceLock<HashSet<String>> = OnceLock::new();
    PATHS.get_or_init(|| {
        let list: Vec<String> = serde_json::from_str(TARGET_PATHS_JSON).unwrap_or_default();
        list.into_iter().collect()
    })
}

/// Reference GUI image dimensions keyed by pack-relative path.
pub fn gui_reference() -> &'static HashMap<String, [u32; 2]> {
    static REF: OnceLock<HashMap<String, [u32; 2]>> = OnceLock::new();
    REF.get_or_init(|| serde_json::from_str(GUI_REFERENCE_JSON).unwrap_or_default())
}

/// Vanilla 26.4 entity texture dimensions keyed by pack-relative path.
pub fn entity_sizes() -> &'static HashMap<String, [u32; 2]> {
    static SIZES: OnceLock<HashMap<String, [u32; 2]>> = OnceLock::new();
    SIZES.get_or_init(|| serde_json::from_str(ENTITY_SIZES_JSON).unwrap_or_default())
}


// ---------------------------------------------------------------------------
// Migration targets
// ---------------------------------------------------------------------------

/// Id of the current target (the 26.x layout the rest of the app validates against).
pub const CURRENT_TARGET_ID: &str = "26.4";
/// Folder suffix used for the default 26.x migration output (`<name>_26.4` — matches the target id
/// and label shown in the UI).
pub const CURRENT_TARGET_SUFFIX: &str = "26.4";

/// A destination layout for migration. The current target reuses the existing embedded 26.4 data;
/// older targets come from `target_profiles.json` (paths, entity texture sizes and 1.12 rename maps
/// projected from a real client jar of that version).
pub struct TargetProfile {
    pub id: String,
    pub label: String,
    /// Suffix appended to the source folder name for the default output folder.
    pub suffix: String,
    /// `None` writes a `min_format` / `max_format` range (values in `min_format` / `max_format`);
    /// `Some(n)` writes the classic `pack_format: n`.
    pub pack_format: Option<u32>,
    pub min_format: u32,
    pub max_format: u32,
    pub paths: HashSet<String>,
    pub entity_sizes: HashMap<String, [u32; 2]>,
    pub block: HashMap<String, String>,
    pub item: HashMap<String, String>,
    pub entity: HashMap<String, String>,
    /// Cross-folder overrides (legacy path -> target path). Empty for older vanilla targets;
    /// a custom target keeps only the pairs whose destination exists in that pack.
    pub cross: Vec<(String, String)>,
}

/// Cross-folder moves that only exist in the current 26.x layout (armour layers became equipment
/// textures, a few projectiles moved to `item/`, …). Older targets keep the legacy folders.
pub const CURRENT_CROSS: &[(&str, &str)] = &[
    (
        "assets/minecraft/textures/entity/projectiles/spectral_arrow.png",
        "assets/minecraft/textures/item/spectral_arrow.png",
    ),
    (
        "assets/minecraft/textures/entity/illager/fangs.png",
        "assets/minecraft/textures/entity/illager/evoker_fangs.png",
    ),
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

#[derive(Deserialize)]
struct RawProfile {
    id: String,
    label: String,
    #[serde(rename = "packFormat")]
    pack_format: u32,
    paths: Vec<String>,
    #[serde(rename = "entitySizes")]
    entity_sizes: HashMap<String, [u32; 2]>,
    renames: RawMaps,
}

/// All migration targets, current 26.x first. Profiles from target_profiles.json are listed
/// newest version first so the selector reads 26.x, 1.20.1, 1.16.5.
pub fn target_profiles() -> &'static [TargetProfile] {
    static PROFILES: OnceLock<Vec<TargetProfile>> = OnceLock::new();
    PROFILES.get_or_init(|| {
        let mut out: Vec<TargetProfile> = Vec::new();
        let cur = rename_maps();
        out.push(TargetProfile {
            id: CURRENT_TARGET_ID.to_string(),
            label: "Minecraft 26.4 (current)".to_string(),
            suffix: CURRENT_TARGET_SUFFIX.to_string(),
            pack_format: None,
            min_format: 97,
            max_format: 104,
            paths: target_paths().clone(),
            entity_sizes: entity_sizes().clone(),
            block: cur.block.clone(),
            item: cur.item.clone(),
            entity: cur.entity.clone(),
            cross: CURRENT_CROSS.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect(),
        });
        let mut raw: Vec<RawProfile> = serde_json::from_str(TARGET_PROFILES_JSON).unwrap_or_default();
        // Newest target first: compare numeric components ("1.20.1" > "1.16.5").
        raw.sort_by(|a, b| {
            let key = |v: &str| -> Vec<u32> { v.split('.').filter_map(|x| x.parse().ok()).collect() };
            key(&b.id).cmp(&key(&a.id))
        });
        for r in raw {
            out.push(TargetProfile {
                suffix: r.id.clone(),
                id: r.id,
                label: r.label,
                pack_format: Some(r.pack_format),
                min_format: 97,
                max_format: 104,
                paths: r.paths.into_iter().map(|x| format!("assets/minecraft/{x}")).collect(),
                entity_sizes: r.entity_sizes,
                block: r.renames.block,
                item: r.renames.item,
                entity: r.renames.entity,
                cross: Vec::new(),
            });
        }
        out
    })
}

/// Look up a migration target by id. `None` or empty selects the current 26.x target.
pub fn find_target(id: Option<&str>) -> Option<&'static TargetProfile> {
    let profiles = target_profiles();
    match id.map(str::trim).filter(|s| !s.is_empty()) {
        None => profiles.first(),
        Some(want) => profiles.iter().find(|p| p.id.eq_ignore_ascii_case(want) || p.suffix.eq_ignore_ascii_case(want)),
    }
}
