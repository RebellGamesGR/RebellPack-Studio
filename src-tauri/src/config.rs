//! Persistent studio config, stored in the same place as the Python tools so the two
//! applications share the last selected pack and theme preference.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

fn default_true() -> bool {
    true
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Config {
    #[serde(default)]
    pub last_pack: String,
    #[serde(default = "default_true")]
    pub dark_mode: bool,
    #[serde(default)]
    pub welcome_seen: bool,
    #[serde(default = "default_true")]
    pub auto_check_updates: bool,
    #[serde(default)]
    pub skip_version: String,
    /// Folder the user picked manually as a deploy target (resolved to its `resourcepacks` dir).
    #[serde(default)]
    pub custom_resourcepacks: String,
    /// v4: full tool sidebar (advanced mode) instead of the job-guided sidebar.
    #[serde(default)]
    pub advanced_mode: bool,
    /// v4: recently opened pack folders, newest first (Home screen "Open recent").
    #[serde(default)]
    pub recent_packs: Vec<String>,
    /// v4.2: recent brush colours in the texture editor, newest first (hex strings).
    #[serde(default)]
    pub recent_colors: Vec<String>,
}

impl Default for Config {
    fn default() -> Self {
        Config {
            last_pack: String::new(),
            dark_mode: true,
            welcome_seen: false,
            auto_check_updates: true,
            skip_version: String::new(),
            custom_resourcepacks: String::new(),
            advanced_mode: false,
            recent_packs: Vec::new(),
            recent_colors: Vec::new(),
        }
    }
}

fn appdata() -> Option<PathBuf> {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .filter(|p| !p.as_os_str().is_empty())
}

fn home() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .filter(|p| !p.as_os_str().is_empty())
}

fn config_root() -> PathBuf {
    if let Some(appdata) = appdata() {
        return appdata;
    }
    if cfg!(target_os = "macos") {
        if let Some(home) = home() {
            return home.join("Library").join("Application Support");
        }
    } else if let Some(home) = home() {
        return home.join(".config");
    }
    PathBuf::from(".config")
}

/// Portable mode: a `portable.txt` marker file next to the executable makes the studio keep its
/// config and the downloaded vanilla library in `<exe folder>/data`, so the whole folder can be
/// moved (USB stick, another PC). Installed copies have no marker and use %APPDATA% as before.
pub fn portable_data_dir(exe_dir: &Path) -> Option<PathBuf> {
    if exe_dir.join("portable.txt").is_file() {
        return Some(exe_dir.join("data"));
    }
    None
}

fn portable_config_dir() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    portable_data_dir(exe.parent()?)
}

pub fn config_dir() -> PathBuf {
    if let Some(portable) = portable_config_dir() {
        return portable;
    }
    config_root().join("RebellPackStudio")
}

pub fn config_path() -> PathBuf {
    config_dir().join("config.json")
}

/// Legacy folder used before the app was renamed from RebellCraft Studio.
fn legacy_config_path() -> PathBuf {
    config_root().join("RebellCraftStudio").join("config.json")
}

/// Load the first config file that parses; otherwise defaults. In portable mode only the
/// folder's own config counts (never the host machine's %APPDATA% settings).
pub fn load_config() -> Config {
    let legacy = if portable_config_dir().is_some() {
        PathBuf::new()
    } else {
        legacy_config_path()
    };
    for path in [config_path(), legacy] {
        if let Ok(raw) = fs::read_to_string(&path) {
            if let Ok(cfg) = serde_json::from_str::<Config>(&raw) {
                return cfg;
            }
        }
    }
    Config::default()
}

pub fn save_config(cfg: &Config) -> Result<(), String> {
    let dir = config_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Cannot create config folder: {e}"))?;
    let raw = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(config_path(), raw).map_err(|e| format!("Cannot write config: {e}"))
}
