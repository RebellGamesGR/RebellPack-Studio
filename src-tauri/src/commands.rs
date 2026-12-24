//! Tauri command wrappers exposed to the React frontend.

use serde::Serialize;
use std::fs;
use std::path::Path;

use crate::config::{load_config, save_config as write_config, Config};
use crate::fsutil;
use crate::{
    anim, backup, blockbench, diff, export, gui, hygiene, inspect, launchers, migrate, model, newpack, packedit,
    packmeta, preview, repair, template, texture, validate, vanilla,
};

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
    target: Option<String>,
    target_pack_dir: Option<String>,
) -> Result<migrate::MigrateResult, String> {
    migrate::migrate_pack_full(&source_dir, output_dir, target, target_pack_dir)
}

#[tauri::command]
pub fn migration_targets() -> Vec<migrate::TargetInfo> {
    migrate::target_list()
}

/// Inspect the pack folder chosen as a custom migration target (layout manifest + pack format).
#[tauri::command]
pub fn inspect_migration_target(pack_dir: String) -> Result<migrate::CustomTargetInfo, String> {
    migrate::inspect_custom_target(&pack_dir)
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
pub fn create_new_pack(
    parent_dir: String,
    name: String,
    description: String,
    base: String,
    source_dir: Option<String>,
) -> Result<newpack::NewPackResult, String> {
    newpack::create_new_pack(&parent_dir, &name, &description, &base, source_dir.as_deref())
}

// ---------------------------------------------------------------- v4.1: pack editing helpers

#[tauri::command]
pub fn create_texture(pack_dir: String, rel: String, width: u32, height: u32, template: String) -> Result<String, String> {
    packedit::create_texture(&pack_dir, &rel, width, height, &template)
}

#[tauri::command]
pub fn import_texture(pack_dir: String, source_path: String, rel: String) -> Result<String, String> {
    packedit::import_texture(&pack_dir, &source_path, &rel)
}

#[tauri::command]
pub fn import_json_file(pack_dir: String, source_path: String, rel: String) -> Result<String, String> {
    packedit::import_json_file(&pack_dir, &source_path, &rel)
}

#[tauri::command]
pub fn copy_file(src_path: String, dest_path: String) -> Result<String, String> {
    packedit::copy_file(&src_path, &dest_path)
}

#[tauri::command]
pub fn delete_pack_file(pack_dir: String, rel: String) -> Result<String, String> {
    packedit::delete_pack_file(&pack_dir, &rel)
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

// ---------------------------------------------------------------- v3: hygiene & refactoring

#[tauri::command]
pub fn check_references(pack_dir: String) -> Result<hygiene::RefReport, String> {
    hygiene::check_references(&pack_dir)
}

#[tauri::command]
pub fn find_unused_textures(pack_dir: String) -> Result<hygiene::UnusedReport, String> {
    hygiene::find_unused(&pack_dir)
}

#[tauri::command]
pub fn find_duplicate_textures(pack_dir: String) -> Result<hygiene::DupReport, String> {
    hygiene::find_duplicates(&pack_dir)
}

#[tauri::command]
pub fn replace_text(
    pack_dir: String,
    find: String,
    replace: String,
    ext_filter: String,
    case_sensitive: bool,
    dry_run: bool,
) -> Result<hygiene::ReplaceReport, String> {
    hygiene::replace_text(&pack_dir, &find, &replace, &ext_filter, case_sensitive, dry_run)
}

#[tauri::command]
pub fn rename_texture(
    pack_dir: String,
    old_rel: String,
    new_rel: String,
    dry_run: bool,
) -> Result<hygiene::RenameReport, String> {
    hygiene::rename_texture(&pack_dir, &old_rel, &new_rel, dry_run)
}

#[tauri::command]
pub fn rename_file(
    pack_dir: String,
    old_rel: String,
    new_rel: String,
    dry_run: bool,
) -> Result<hygiene::RenameReport, String> {
    hygiene::rename_file(&pack_dir, &old_rel, &new_rel, dry_run)
}

// ---------------------------------------------------------------- v3: animation sidecars

#[tauri::command]
pub fn read_animation(png_path: String) -> anim::AnimInfo {
    anim::read_animation(&png_path)
}

#[tauri::command]
pub fn write_animation(png_path: String, content: String) -> Result<anim::AnimInfo, String> {
    anim::write_animation(&png_path, &content)
}

// ---------------------------------------------------------------- v3: vanilla library

#[tauri::command]
pub fn vanilla_status() -> vanilla::VanillaStatus {
    vanilla::status()
}

#[tauri::command]
pub fn download_vanilla() -> Result<vanilla::VanillaStatus, String> {
    vanilla::download()
}

#[tauri::command]
pub fn vanilla_assets(filter: String) -> Vec<String> {
    vanilla::assets(&filter)
}

#[tauri::command]
pub fn vanilla_asset_b64(entry: String) -> Result<String, String> {
    vanilla::asset_b64(&entry)
}

#[tauri::command]
pub fn vanilla_override(pack_dir: String, entry: String) -> Result<Vec<String>, String> {
    vanilla::override_with_sidecar(&pack_dir, &entry)
}

// ---------------------------------------------------------------- v3: deploy & launchers

#[tauri::command]
pub fn detect_launchers() -> Vec<launchers::LauncherTarget> {
    launchers::detect_launchers()
}

#[tauri::command]
pub fn deploy_pack(resourcepacks_dir: String, zip_path: String) -> Result<String, String> {
    launchers::deploy_pack(&resourcepacks_dir, &zip_path)
}

/// True when the pack looks like an un-migrated pre-1.13 (1.12-era) pack.
#[tauri::command]
pub fn pack_is_legacy(pack_dir: String) -> bool {
    export::is_legacy_pack(std::path::Path::new(&crate::fsutil::trimmed(&pack_dir)))
}

/// Resolve a user-picked folder (resourcepacks, game folder, instance root, …) to its resourcepacks path.
#[tauri::command]
pub fn resolve_resourcepacks(path: String) -> String {
    launchers::resolve_resourcepacks(&path)
}

#[tauri::command]
pub fn unpack_zip(zip_path: String) -> Result<String, String> {
    launchers::unpack_zip(&zip_path)
}

// ---------------------------------------------------------------- v3: pack metadata / icon / preview

#[tauri::command]
pub fn read_pack_meta(pack_dir: String) -> packmeta::PackMetaInfo {
    packmeta::read_pack_meta(&pack_dir)
}

#[tauri::command]
pub fn write_pack_meta(
    pack_dir: String,
    description: String,
    min_format: u32,
    max_format: Option<u32>,
) -> Result<String, String> {
    packmeta::write_pack_meta(&pack_dir, &description, min_format, max_format)
}

#[tauri::command]
pub fn set_pack_icon(pack_dir: String, source_png: String) -> Result<String, String> {
    packmeta::set_pack_icon(&pack_dir, &source_png)
}

#[tauri::command]
pub fn preview_model(pack_dir: String, model_rel: String) -> Result<preview::ModelInfo, String> {
    preview::resolve_model(&pack_dir, &model_rel)
}

/// Pack models + vanilla 26.4 models, for Live Preview and the Model Editor.
#[tauri::command]
pub fn list_all_models(pack_dir: String) -> preview::ModelListing {
    preview::list_all_models(&pack_dir)
}

/// Read a model JSON from the pack, or from the vanilla client jar when the pack has no such file.
#[tauri::command]
pub fn read_model_source(pack_dir: String, model_rel: String) -> Result<preview::ModelSource, String> {
    preview::read_model_source(&pack_dir, &model_rel)
}

// ---------------------------------------------------------------- v4.1: pop-out editor windows & screen picker

fn pct_encode(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

/// Open a texture or model in its own OS window (a second webview loading the same frontend with
/// `?window=texture|model&pack=…&rel=…`). Returns the new window label.
///
/// Must be `async`: a synchronous command runs on the main thread and `build()` deadlocks there while
/// WebView2 creates the window.
#[tauri::command]
pub async fn open_editor_window(app: tauri::AppHandle, kind: String, pack_dir: String, rel: String) -> Result<String, String> {
    use tauri::{WebviewUrl, WebviewWindowBuilder};
    let k = match kind.as_str() {
        "texture" | "model" => kind.as_str(),
        _ => return Err("Unknown editor window kind.".into()),
    };
    let nonce = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let label = format!("editor-{k}-{nonce}");
    let file = rel.rsplit('/').next().unwrap_or(&rel);
    let title = format!("{file} — RebellPack Studio");
    let url = format!(
        "index.html?window={k}&pack={}&rel={}",
        pct_encode(&pack_dir),
        pct_encode(&rel)
    );
    let (w, h) = if k == "model" { (1280.0, 840.0) } else { (1120.0, 760.0) };
    WebviewWindowBuilder::new(&app, &label, WebviewUrl::App(url.into()))
        .title(title)
        .inner_size(w, h)
        .min_inner_size(760.0, 520.0)
        .build()
        .map_err(|e| format!("Cannot open the editor window: {e}"))?;
    Ok(label)
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ScreenPick {
    pub hex: String,
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

#[cfg(windows)]
fn pick_screen_rgb() -> Result<(u8, u8, u8), String> {
    #[repr(C)]
    struct Point {
        x: i32,
        y: i32,
    }
    #[link(name = "user32")]
    extern "system" {
        fn GetCursorPos(p: *mut Point) -> i32;
        fn GetDC(hwnd: *mut core::ffi::c_void) -> *mut core::ffi::c_void;
        fn ReleaseDC(hwnd: *mut core::ffi::c_void, hdc: *mut core::ffi::c_void) -> i32;
    }
    #[link(name = "gdi32")]
    extern "system" {
        fn GetPixel(hdc: *mut core::ffi::c_void, x: i32, y: i32) -> u32;
    }
    unsafe {
        let mut p = Point { x: 0, y: 0 };
        if GetCursorPos(&mut p) == 0 {
            return Err("Could not read the cursor position.".into());
        }
        let hdc = GetDC(core::ptr::null_mut());
        if hdc.is_null() {
            return Err("Could not access the screen.".into());
        }
        let c = GetPixel(hdc, p.x, p.y);
        ReleaseDC(core::ptr::null_mut(), hdc);
        if c == 0xFFFF_FFFF {
            return Err("The pixel under the cursor could not be read.".into());
        }
        Ok(((c & 0xFF) as u8, ((c >> 8) & 0xFF) as u8, ((c >> 16) & 0xFF) as u8))
    }
}

#[cfg(not(windows))]
fn pick_screen_rgb() -> Result<(u8, u8, u8), String> {
    Err("Screen colour picking is not available on this system yet (Windows only) — use the eyedropper inside a texture, or type a hex code.".into())
}

/// Colour of the desktop pixel under the mouse cursor (used by the editor's "Screen pick").
#[tauri::command]
pub fn pick_screen_color() -> Result<ScreenPick, String> {
    let (r, g, b) = pick_screen_rgb()?;
    Ok(ScreenPick {
        hex: format!("#{r:02x}{g:02x}{b:02x}"),
        r,
        g,
        b,
    })
}

// ---------------------------------------------------------------- v4.3: export bundle & Blockbench file

#[tauri::command]
pub fn export_zip(pack_dir: String, rels: Vec<String>, dest_zip: String) -> Result<packedit::ExportZipResult, String> {
    packedit::export_zip(&pack_dir, &rels, &dest_zip)
}

#[tauri::command]
pub fn launch_blockbench_file(path: String) -> Result<String, String> {
    blockbench::launch_blockbench_file(&path)
}

