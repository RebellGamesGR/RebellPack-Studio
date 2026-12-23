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
