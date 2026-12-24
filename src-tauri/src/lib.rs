//! RebellPack Studio — Tauri v2 backend (Rust) for the Minecraft resource pack toolkit.

pub mod anim;
pub mod backup;
pub mod blockbench;
pub mod commands;
pub mod config;
pub mod data;
pub mod diff;
pub mod export;
pub mod fsutil;
pub mod gui;
pub mod hygiene;
pub mod inspect;
pub mod launchers;
pub mod migrate;
pub mod model;
pub mod newpack;
pub mod packedit;
pub mod packmeta;
pub mod pngutil;
pub mod preview;
pub mod repair;
pub mod template;
pub mod texture;
pub mod validate;
pub mod vanilla;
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
            commands::migration_targets,
            commands::inspect_migration_target,
            commands::export_pack,
            commands::pack_is_legacy,
            commands::repair_pack,
            commands::diff_packs,
            commands::list_backups,
            commands::restore_backup,
            commands::create_template_pack,
            commands::create_new_pack,
            commands::create_texture,
            commands::import_texture,
            commands::import_json_file,
            commands::copy_file,
            commands::delete_pack_file,
            commands::open_editor_window,
            commands::pick_screen_color,
            commands::export_zip,
            commands::launch_blockbench_file,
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
            commands::check_references,
            commands::find_unused_textures,
            commands::find_duplicate_textures,
            commands::replace_text,
            commands::rename_texture,
            commands::rename_file,
            commands::read_animation,
            commands::write_animation,
            commands::vanilla_status,
            commands::download_vanilla,
            commands::vanilla_assets,
            commands::vanilla_asset_b64,
            commands::vanilla_override,
            commands::detect_launchers,
            commands::deploy_pack,
            commands::resolve_resourcepacks,
            commands::unpack_zip,
            commands::read_pack_meta,
            commands::write_pack_meta,
            commands::set_pack_icon,
            commands::preview_model,
            commands::list_all_models,
            commands::read_model_source,
        ])
        .run(tauri::generate_context!())
        .expect("error while running RebellPack Studio");
}
