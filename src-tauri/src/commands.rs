//! Tauri command wrappers exposed to the React frontend.

use serde::Serialize;
use std::fs;
use std::path::Path;

use crate::config::{load_config, save_config as write_config, Config};
use crate::fsutil;
use crate::{backup, blockbench, diff, export, gui, inspect, migrate, model, repair, template, texture, validate};

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct PackSummary {
    pub path: String,
    pub name: String,
    pub exists: bool,
    pub files: u32,
    pub pngs: u32,
    pub size_bytes: u64,
    pub errors: u32,
    pub warnings: u32,
    pub healthy: bool,
    pub hint: String,
}

#[tauri::command]
pub fn get_config() -> Config {
    load_config()
}

#[tauri::command]
pub fn save_config(config: Config) -> Result<(), String> {
    write_config(&config)
}

/// Dashboard summary: file count, PNG count, total size and validation totals for a pack.
#[tauri::command]
pub fn analyze_pack(pack_dir: String) -> PackSummary {
    let dir = fsutil::trimmed(&pack_dir);
    let root = Path::new(&dir);
    let mut summary = PackSummary {
        path: dir.clone(),
        name: fsutil::file_name_of(&dir),
        ..Default::default()
    };
    if dir.is_empty() || !root.is_dir() {
        summary.hint = "No pack selected. Select a pack folder to begin.".to_string();
        return summary;
    }
    summary.exists = true;
    for full in fsutil::walk_files(root) {
        summary.files += 1;
        summary.size_bytes += fs::metadata(&full).map(|m| m.len()).unwrap_or(0);
        if full
            .file_name()
            .map(|n| n.to_string_lossy().to_lowercase().ends_with(".png"))
            .unwrap_or(false)
        {
            summary.pngs += 1;
        }
    }
    match validate::validate_pack(&dir) {
        Ok(v) => {
            summary.errors = v.errors;
            summary.warnings = v.warnings;
        }
        Err(e) => {
            summary.errors = 1;
            summary.hint = format!("Validation could not run: {e}");
            return summary;
        }
    }
    summary.healthy = summary.errors == 0;
    summary.hint = if summary.errors > 0 {
        "Issues found. Run repair, then validate again.".to_string()
    } else if summary.warnings > 0 {
        "No blocking errors. Review the warnings, then continue editing or export.".to_string()
    } else {
        "Pack looks healthy. You can browse textures, edit models or export.".to_string()
    };
    summary
}

#[tauri::command]
pub fn validate_pack(pack_dir: String) -> Result<validate::ValidateResult, String> {
    validate::validate_pack(&pack_dir)
}

#[tauri::command]
pub fn migrate_pack(
    source_dir: String,
    output_dir: Option<String>,
) -> Result<migrate::MigrateResult, String> {
    migrate::migrate_pack(&source_dir, output_dir)
}

#[tauri::command]
pub fn export_pack(pack_dir: String) -> Result<export::ExportResult, String> {
    export::export_pack(&pack_dir)
}

#[tauri::command]
pub fn repair_pack(pack_dir: String) -> Result<repair::RepairResult, String> {
    repair::repair_pack(&pack_dir)
}

#[tauri::command]
pub fn diff_packs(old_dir: String, new_dir: String) -> Result<diff::DiffResult, String> {
    diff::diff_packs(&old_dir, &new_dir)
}

#[tauri::command]
pub fn list_backups(pack_dir: String) -> Result<Vec<backup::BackupEntry>, String> {
    backup::list_backups(&pack_dir)
}

#[tauri::command]
pub fn restore_backup(zip_path: String, pack_dir: String) -> Result<String, String> {
    backup::restore_backup(&zip_path, &pack_dir)
}

#[tauri::command]
pub fn create_template_pack(
    parent_dir: String,
    name: String,
    resolution: u32,
) -> Result<String, String> {
    template::create_template_pack(&parent_dir, &name, resolution)
}

#[tauri::command]
pub fn scan_pack(pack_dir: String) -> Result<Vec<inspect::InspectRow>, String> {
    inspect::scan_pack(&pack_dir)
}

#[tauri::command]
pub fn gui_check(pack_dir: String) -> Result<gui::GuiReport, String> {
    gui::gui_check(&pack_dir)
}

#[tauri::command]
pub fn list_textures(pack_dir: String) -> Result<Vec<texture::TextureEntry>, String> {
    texture::list_textures(&pack_dir)
}

#[tauri::command]
pub fn load_texture(path: String) -> Result<texture::TextureData, String> {
    texture::load_texture(&path)
}

#[tauri::command]
pub fn save_png_rgba(
    path: String,
    width: u32,
    height: u32,
    rgba_b64: String,
) -> Result<(), String> {
    texture::save_png_rgba(&path, width, height, &rgba_b64)
}

#[tauri::command]
pub fn resize_all_pack(
    pack_dir: String,
    from_res: u32,
    to_res: u32,
) -> Result<texture::ResizeResult, String> {
    texture::resize_all_pack(&pack_dir, from_res, to_res)
}

#[tauri::command]
pub fn resize_selected(
    pack_dir: String,
    rel: String,
    from_res: u32,
    to_res: u32,
) -> Result<String, String> {
    texture::resize_selected(&pack_dir, &rel, from_res, to_res)
}

#[tauri::command]
pub fn list_models(folder: String) -> Result<Vec<String>, String> {
    model::list_models(&folder)
}

#[tauri::command]
pub fn read_text(path: String) -> Result<String, String> {
    model::read_text(&path)
}

#[tauri::command]
pub fn write_text(path: String, content: String, pretty_json: bool) -> Result<(), String> {
    model::write_text(&path, &content, pretty_json)
}

#[tauri::command]
pub fn validate_json(content: String) -> model::JsonCheck {
    model::validate_json(&content)
}

#[tauri::command]
pub fn remap_json_text(content: String) -> Result<model::RemapTextResult, String> {
    model::remap_json_text(&content)
}

#[tauri::command]
pub fn remap_all_models(models_dir: String) -> Result<model::RemapAllResult, String> {
    model::remap_all_models(&models_dir)
}

#[tauri::command]
pub fn find_blockbench() -> Option<String> {
    blockbench::find_blockbench()
}

#[tauri::command]
pub fn launch_blockbench() -> Result<String, String> {
    blockbench::launch_blockbench()
}

#[tauri::command]
pub fn open_path(path: String, reveal: bool) -> Result<(), String> {
    blockbench::open_path(&path, reveal)
}

#[tauri::command]
pub fn open_file(path: String) -> Result<(), String> {
    blockbench::open_file(&path)
}

#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    blockbench::open_url(&url)
}
