//! RebellPack Studio — Tauri v2 backend (Rust) for the Minecraft resource pack toolkit.

pub mod backup;
pub mod blockbench;
pub mod commands;
pub mod config;
pub mod data;
pub mod diff;
pub mod export;
pub mod fsutil;
pub mod gui;
pub mod inspect;
pub mod migrate;
pub mod model;
pub mod pngutil;
pub mod repair;
pub mod template;
pub mod texture;
pub mod validate;
pub mod ziputil;

#[cfg(test)]
mod tests;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            commands::get_config,
            commands::save_config,
            commands::analyze_pack,
            commands::validate_pack,
            commands::migrate_pack,
            commands::export_pack,
            commands::repair_pack,
            commands::diff_packs,
            commands::list_backups,
            commands::restore_backup,
            commands::create_template_pack,
            commands::scan_pack,
            commands::gui_check,
            commands::list_textures,
            commands::load_texture,
            commands::save_png_rgba,
            commands::resize_all_pack,
            commands::resize_selected,
            commands::list_models,
            commands::read_text,
            commands::write_text,
            commands::validate_json,
            commands::remap_json_text,
            commands::remap_all_models,
            commands::find_blockbench,
            commands::launch_blockbench,
            commands::open_path,
            commands::open_file,
            commands::open_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running RebellPack Studio");
}
