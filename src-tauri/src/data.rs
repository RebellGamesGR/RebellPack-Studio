//! Shared reference data ported from the Python tools (rename maps, target paths, GUI sizes).
//! Embedded at compile time so the app is self-contained.

use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

pub const RENAME_MAPS_JSON: &str = include_str!("../data/rename_maps.json");
pub const TARGET_PATHS_JSON: &str = include_str!("../data/target_26_3_paths.json");
pub const GUI_REFERENCE_JSON: &str = include_str!("../data/gui_reference_sizes.json");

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

/// Every asset path that exists in the target (Minecraft 26.3) pack layout.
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
