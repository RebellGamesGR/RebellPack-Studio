//! Rust-side verification of the ported tools. Run with `cargo test --manifest-path src-tauri/Cargo.toml`.

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use crate::pngutil;
use crate::{
    anim, backup, data, diff, export, fsutil, gui, hygiene, inspect, launchers, migrate, model, newpack, packedit, packmeta, preview,
    repair, template, texture, validate, ziputil,
};

fn scratch(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("rebellpack_test_{}_{}", name, std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn p(path: &Path) -> String {
    path.to_string_lossy().to_string()
}

fn write_solid_png(path: &Path, w: u32, h: u32, color: [u8; 4]) {
    let rgba: Vec<u8> = color.iter().copied().cycle().take((w * h * 4) as usize).collect();
    pngutil::write_rgba_png(path, w, h, &rgba).unwrap();
}

#[test]
fn migrate_validate_export_repair_roundtrip() {
    // Mirrors tools/selftest.py
    let tmp = scratch("roundtrip");
    let src = tmp.join("legacy");
    fs::create_dir_all(src.join("assets/minecraft/textures/blocks")).unwrap();
    fs::create_dir_all(src.join("assets/minecraft/textures/items")).unwrap();
    write_solid_png(&src.join("assets/minecraft/textures/blocks/planks_oak.png"), 16, 16, [255, 0, 0, 255]);
    write_solid_png(&src.join("assets/minecraft/textures/items/apple_golden.png"), 16, 16, [255, 0, 0, 255]);
    write_solid_png(&src.join("pack.png"), 64, 64, [255, 0, 0, 255]);
    fs::write(
        src.join("pack.mcmeta"),
        r#"{"pack": {"pack_format": 3, "description": "selftest"}}"#,
    )
    .unwrap();

    let out = tmp.join("modern");
    let mig = migrate::migrate_pack(&p(&src), Some(p(&out)), None).unwrap();
    assert!(mig.stats.mapped >= 2, "stats: {:?}", mig.stats);
    assert!(out.join("assets/minecraft/textures/block/oak_planks.png").is_file());
    assert!(out.join("assets/minecraft/textures/item/golden_apple.png").is_file());
    assert!(Path::new(&mig.zip_path).is_file());
    assert!(Path::new(&mig.report_path).is_file());
    let meta_after = fs::read_to_string(out.join("pack.mcmeta")).unwrap();
    assert!(meta_after.contains("min_format"), "{meta_after}");
    assert!(meta_after.contains("selftest"), "description should be preserved: {meta_after}");
    // Default output folder for the current 26.x target carries the 26.4 suffix (matches the target label).
    let mig_default = migrate::migrate_pack(&p(&src), None, None).unwrap();
    assert!(mig_default.out_dir.ends_with("legacy_26.4"), "{}", mig_default.out_dir);
    assert_eq!(mig_default.target, "26.4");
    assert!(tmp.join("legacy_26.4.zip").is_file());
    assert!(tmp.join("legacy_26.4_migration_report.txt").is_file());
    assert!(tmp.join("legacy_26.4/assets/minecraft/textures/block/oak_planks.png").is_file());

    let v = validate::validate_pack(&p(&out)).unwrap();
    assert_eq!(v.errors, 0, "issues: {:#?}", v.issues);
    assert!(v.summary.starts_with("SUMMARY: 0 errors"), "{}", v.summary);

    let ez = export::export_pack(&p(&out)).unwrap();
    assert!(Path::new(&ez.zip_path).is_file());
    let names = ziputil::zip_names(Path::new(&ez.zip_path)).unwrap();
    assert!(names.contains(&"pack.mcmeta".to_string()));
    assert!(!names.iter().any(|n| n.contains('\\')), "zip entries must use forward slashes: {names:?}");

    fs::create_dir_all(out.join("assets/minecraft/models/block")).unwrap();
    fs::write(out.join("assets/minecraft/models/block/oak.json"), "{}").unwrap();
    let rep = repair::repair_pack(&p(&out)).unwrap();
    assert!(rep.removed.iter().any(|r| r.contains("models")), "{:?}", rep.removed);
    let backup_path = rep.backup_path.clone().unwrap();
    assert!(Path::new(&backup_path).is_file());
    assert!(!out.join("assets/minecraft/models").exists());

    // Backup list + restore to a new folder
    let list = backup::list_backups(&p(&out)).unwrap();
    assert_eq!(list.len(), 1, "{list:?}");
    let restored = backup::restore_backup(&list[0].path, &p(&out)).unwrap();
    assert!(Path::new(&restored).join("pack.mcmeta").is_file());
    assert!(Path::new(&restored).join("assets/minecraft/models").is_dir(), "restore brings the pre-repair state back");
    assert_eq!(model::remap_ref("minecraft:blocks/planks_oak"), "minecraft:block/oak_planks");
    assert_eq!(model::remap_ref("blocks/stone_andesite_smooth"), "block/polished_andesite");
    assert_eq!(model::remap_ref("#layer0"), "#layer0");

    let _ = fs::remove_dir_all(&tmp);
}

#[test]
fn validator_reports_bad_png_json_root_and_panorama() {
    let tmp = scratch("validate");
    let pack = tmp.join("bad");
    let bg = pack.join("assets/minecraft/textures/gui/title/background");
    fs::create_dir_all(&bg).unwrap();
    fs::write(pack.join("pack.mcmeta"), r#"{"pack": {"min_format": 97, "max_format": 104}}"#).unwrap();
    fs::write(pack.join("stray.txt"), "x").unwrap();
    fs::write(pack.join("assets/broken.png"), b"not a png").unwrap();
    fs::write(pack.join("assets/bad.json"), "{ not json").unwrap();
    write_solid_png(&bg.join("panorama_0.png"), 16, 16, [1, 2, 3, 255]);
    write_solid_png(&bg.join("panorama_1.png"), 16, 16, [1, 2, 3, 255]);
    write_solid_png(&bg.join("panorama_2.png"), 32, 32, [1, 2, 3, 255]);

    let v = validate::validate_pack(&p(&pack)).unwrap();
    assert_eq!(v.bad_pngs, 1, "{:#?}", v.issues);
    assert_eq!(v.bad_json, 1);
    assert!(
        v.issues.iter().any(|i| i.message.contains("panorama is incomplete (3 of 6 sides)")),
        "{:#?}",
        v.issues
    );
    assert!(v.issues.iter().any(|i| i.message.contains("unexpected files in pack root")));
    // errors = 1 bad PNG + 1 bad JSON + 1 panorama; warnings = 1 root warning
    assert_eq!(v.errors, 3, "{}", v.summary);
    assert_eq!(v.warnings, 1, "{}", v.summary);
    let _ = fs::remove_dir_all(&tmp);
}

#[test]
fn repair_removes_mismatched_panorama_font_pages_and_keeps_a_backup() {
    let tmp = scratch("repair");
    let pack = tmp.join("p");
    let bg = pack.join("assets/minecraft/textures/gui/title/background");
    let font = pack.join("assets/minecraft/textures/font");
    fs::create_dir_all(&bg).unwrap();
    fs::create_dir_all(&font).unwrap();
    fs::create_dir_all(pack.join("assets/minecraft/blockstates")).unwrap();
    fs::write(pack.join("assets/minecraft/blockstates/oak.json"), "{}").unwrap();
    for i in 0..6 {
        let size = if i == 4 { 32 } else { 16 };
        write_solid_png(&bg.join(format!("panorama_{i}.png")), size, size, [9, 9, 9, 255]);
    }
    write_solid_png(&font.join("unicode_page_00.png"), 16, 16, [9, 9, 9, 255]);
    write_solid_png(&font.join("default.png"), 16, 16, [9, 9, 9, 255]);
    fs::write(pack.join("pack.mcmeta"), r#"{"pack": {"min_format": 97, "max_format": 104}}"#).unwrap();

    // Before repair the validator must flag the size mismatch.
    let before = validate::validate_pack(&p(&pack)).unwrap();
    assert!(
        before.issues.iter().any(|i| i.message.contains("panorama sides mismatch")),
        "{:#?}",
        before.issues
    );

    let res = repair::repair_pack(&p(&pack)).unwrap();
    assert!(res.backup_path.is_some());
    assert!(Path::new(res.backup_path.as_ref().unwrap()).is_file());
    assert_eq!(res.removed.len(), 6 + 1 + 1, "{:?}", res.removed);
    for i in 0..6 {
        assert!(!bg.join(format!("panorama_{i}.png")).exists());
    }
    assert!(!font.join("unicode_page_00.png").exists());
    assert!(font.join("default.png").exists());
    assert!(!pack.join("assets/minecraft/blockstates").exists());

    let after = validate::validate_pack(&p(&pack)).unwrap();
    assert_eq!(after.errors, 0, "{:#?}", after.issues);
    let _ = fs::remove_dir_all(&tmp);
}

#[test]
fn gui_checker_classifies_ok_mismatch_custom_broken() {
    let tmp = scratch("gui");
    let pack = tmp.join("pack");
    let gui = pack.join("assets/minecraft/textures/gui");
    fs::create_dir_all(&gui).unwrap();
    // Use three real entries from the bundled reference table.
    let mut refs: Vec<(String, [u32; 2])> = data::gui_reference()
        .iter()
        .map(|(k, v)| (k.clone(), *v))
        .collect();
    refs.sort_by(|a, b| a.0.cmp(&b.0));
    assert!(refs.len() >= 3, "gui reference table is embedded");
    let (ok_rel, ok_dims) = refs[0].clone();
    let (mismatch_rel, _) = refs[1].clone();
    let (broken_rel, _) = refs[2].clone();

    write_solid_png(&pack.join(&ok_rel), ok_dims[0], ok_dims[1], [1, 1, 1, 255]);
    write_solid_png(&pack.join(&mismatch_rel), 7, 7, [1, 1, 1, 255]);
    std::fs::create_dir_all(pack.join(&broken_rel).parent().unwrap()).unwrap();
    fs::write(pack.join(&broken_rel), b"oops").unwrap();
    write_solid_png(&gui.join("my_custom_panel.png"), 20, 20, [1, 1, 1, 255]);

    let report = gui::gui_check(&p(&pack)).unwrap();
    assert!(report.has_gui);
    let status = |rel: &str| {
        report
            .rows
            .iter()
            .find(|r| r.rel == rel)
            .map(|r| r.status.clone())
    };
    assert_eq!(status(&ok_rel).as_deref(), Some("OK"), "{:#?}", report.rows);
    assert_eq!(status(&mismatch_rel).as_deref(), Some("MISMATCH"));
    assert_eq!(status(&broken_rel).as_deref(), Some("BROKEN"));
    assert_eq!(status("assets/minecraft/textures/gui/my_custom_panel.png").as_deref(), Some("CUSTOM"));
    assert_eq!(report.ok, 1);
    assert_eq!(report.mismatch, 1);
    assert_eq!(report.broken, 1);
    assert_eq!(report.custom, 1);
    let _ = fs::remove_dir_all(&tmp);
}

#[test]
fn inspector_template_diff_and_resize_work() {
    let tmp = scratch("misc");

    // Template pack
    let tpl = template::create_template_pack(&p(&tmp), "Demo", 64).unwrap();
    assert!(Path::new(&tpl).join("pack.mcmeta").is_file());
    assert!(Path::new(&tpl).join("assets/minecraft/textures/block").is_dir());
    assert!(tpl.ends_with("Demo_64x"));

    // Add content for inspector / diff / resize
    let pack = Path::new(&tpl);
    write_solid_png(&pack.join("assets/minecraft/textures/block/stone.png"), 16, 16, [5, 5, 5, 255]);
    write_solid_png(&pack.join("assets/minecraft/textures/gui/hud.png"), 16, 16, [5, 5, 5, 255]);
    write_solid_png(&pack.join("pack.png"), 16, 16, [5, 5, 5, 255]);
    fs::create_dir_all(pack.join("assets/minecraft/models/block")).unwrap();
    fs::write(
        pack.join("assets/minecraft/models/block/stone.json"),
        r#"{"textures": {"all": "blocks/stone"}, "elements": []}"#,
    )
    .unwrap();
    fs::write(
        pack.join("assets/minecraft/textures/block/stone.png.mcmeta"),
        r#"{"animation": {"frametime": 3}}"#,
    )
    .unwrap();

    let rows = inspect::scan_pack(&p(pack)).unwrap();
    let find = |rel: &str| rows.iter().find(|r| r.rel == rel).cloned().unwrap();
    assert_eq!(find("assets/minecraft/textures/block/stone.png").dims, "16x16");
    assert_eq!(find("assets/minecraft/textures/block/stone.png.mcmeta").info, "animated, frametime=3");
    assert_eq!(find("assets/minecraft/models/block/stone.json").info, "0 elements");
    assert_eq!(find("assets/minecraft/models/block/stone.json").kind, "json");

    // Diff against a copy with one extra file
    let other = tmp.join("other");
    fs::create_dir_all(other.join("assets/minecraft/textures/block")).unwrap();
    fs::write(other.join("pack.mcmeta"), "{}").unwrap();
    write_solid_png(&other.join("assets/minecraft/textures/block/dirt.png"), 16, 16, [1, 1, 1, 255]);
    let d = diff::diff_packs(&p(&other), &p(pack)).unwrap();
    assert!(d.added.iter().any(|r| r.contains("stone.png")));
    assert!(d.removed.iter().any(|r| r.contains("dirt.png")));
    assert_eq!(d.added_count as usize, d.added.len());

    // Resize all: stone resized, GUI and pack.png protected
    let rz = texture::resize_all_pack(&p(pack), 16, 32).unwrap();
    assert_eq!(rz.resized, 1, "{rz:?}");
    assert_eq!(rz.protected_count, 2, "{rz:?}");
    let out = Path::new(&rz.out_dir);
    assert_eq!(pngutil::file_dims(&out.join("assets/minecraft/textures/block/stone.png")).unwrap(), (32, 32));
    assert_eq!(pngutil::file_dims(&out.join("assets/minecraft/textures/gui/hud.png")).unwrap(), (16, 16));
    assert!(!out.join("assets/minecraft/models/block/stone.json").exists() || out.join("assets/minecraft/models/block/stone.json").is_file());

    // Resize selected
    let dst = texture::resize_selected(&p(pack), "assets/minecraft/textures/block/stone.png", 16, 8).unwrap();
    assert_eq!(pngutil::file_dims(Path::new(&dst)).unwrap(), (8, 8));

    // Load texture returns a PNG payload
    let tex = texture::load_texture(&p(&pack.join("assets/minecraft/textures/block/stone.png"))).unwrap();
    assert_eq!((tex.width, tex.height), (16, 16));
    assert!(tex.b64.starts_with("iVBORw0KGgo"), "PNG base64 signature expected");
    let listed = texture::list_textures(&p(pack)).unwrap();
    assert!(listed.iter().any(|t| t.rel == "pack.png" && t.width == Some(16)));

    let _ = fs::remove_dir_all(&tmp);
}

#[test]
fn model_remap_and_json_editing() {
    let tmp = scratch("models");
    let models = tmp.join("models");
    fs::create_dir_all(models.join("block")).unwrap();
    let f = models.join("block/oak.json");
    fs::write(
        &f,
        r##"{"parent": "block/cube_all", "textures": {"all": "minecraft:blocks/planks_oak", "top": "#all", "side": "items/apple_golden"}}"##,
    )
    .unwrap();
    fs::write(models.join("block/broken.json"), "{ nope").unwrap();

    let text = model::read_text(&p(&f)).unwrap();
    let check = model::validate_json(&text);
    assert!(check.ok, "{check:?}");
    let bad = model::validate_json("{ nope");
    assert!(!bad.ok);
    assert!(bad.error.is_some());

    let remap = model::remap_json_text(&text).unwrap();
    assert_eq!(remap.changes, 2, "{}", remap.content);
    assert!(remap.content.contains("minecraft:block/oak_planks"));
    assert!(remap.content.contains("item/golden_apple"));
    assert!(remap.content.contains("#all"), "texture variables must stay untouched");

    let all = model::remap_all_models(&p(&models)).unwrap();
    assert_eq!(all.changed, 1, "{all:?}");
    assert_eq!(all.failed, 1, "{all:?}");
    assert!(Path::new(&all.backup).is_file());
    let after = fs::read_to_string(&f).unwrap();
    assert!(after.contains("minecraft:block/oak_planks"));
    let names = ziputil::zip_names(Path::new(&all.backup)).unwrap();
    assert!(names.contains(&"block/oak.json".to_string()));

    let listed = model::list_models(&p(&models)).unwrap();
    assert_eq!(listed, vec!["block/broken.json".to_string(), "block/oak.json".to_string()]);

    model::write_text(&p(&f), r#"{"a":1}"#, true).unwrap();
    assert_eq!(fs::read_to_string(&f).unwrap(), "{\n  \"a\": 1\n}\n");

    let _ = fs::remove_dir_all(&tmp);
}

/// The embedded reference data must be vanilla-only: the studio ships no resource pack's own
/// files. Migration targets are the vanilla 26.4 asset manifest, GUI reference keys are vanilla
/// GUI textures.
#[test]
fn embedded_reference_data_is_vanilla_only() {
    let paths = data::target_paths();
    assert!(
        paths.len() > 11_000,
        "expected the full vanilla asset manifest, got {} paths",
        paths.len()
    );
    for p in paths {
        assert!(p.starts_with("assets/minecraft/"), "non vanilla-manifest path: {p}");
        assert!(!p.contains("/optifine/"), "pack-specific path in the target table: {p}");
        assert!(!p.contains("/custom/"), "pack-specific path in the target table: {p}");
    }
    let gui = data::gui_reference();
    assert!(!gui.is_empty());
    for key in gui.keys() {
        assert!(key.starts_with("assets/minecraft/textures/gui/"), "unexpected GUI reference key: {key}");
    }
}

/// Runs the real 1.12 pack through the Rust migration: source 1679, copied 1255, mapped 1107,
/// unmapped 148, skipped 424, colliding 11 (1244 unique files). 27 legacy textures (cow, pig,
/// mooshroom, the rabbits, magma cube, 15 1.12 bed sheets) are left out because the modern entity
/// texture has a different aspect ratio (UV layout redesign) — they stay on legacy paths and the
/// game uses the vanilla mob instead of a mangled one. Python's tie-breaks depend on set iteration order (its collision
/// count and the destination of ambiguous files vary run to run); the Rust port is deterministic —
/// it prefers a candidate derived directly from the legacy path, then lexicographic order.
/// The map audit of 2026-12-23 (checked against the vanilla 26.4.1 client) moved 32 more files
/// into place (dye names, armour → equipment textures, animated `.png.mcmeta` sidecars, entity
/// renames) without adding any duplicate destinations: 26 groups before and after. The migration
/// target table is the pure vanilla 26.4 asset manifest now, so a pack's own files (old GUI
/// sheets, pack-specific folders) are reported as unresolved and kept on their original paths.
#[test]
fn real_pack_migration_matches_python_baseline() {
    let base = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("RebellPack");
    let src = base.join("RebellPack_1.12");
    if !src.is_dir() {
        eprintln!("skipping real-pack test: {} not present", src.display());
        return;
    }
    let tmp = scratch("realpack");
    let out = tmp.join("out");
    let res = migrate::migrate_pack(&p(&src), Some(p(&out)), None).unwrap();
    eprintln!("real stats: {:?}", res.stats);
    assert_eq!(res.stats.source, 1679);
    assert_eq!(res.stats.copied, 1255);
    assert_eq!(res.stats.mapped, 1107);
    assert_eq!(res.stats.unmapped, 148);
    assert_eq!(res.stats.skipped, 424);
    assert_eq!(res.unresolved.len(), 148);
    assert_eq!(res.stats.collisions, 11);
    assert_eq!(res.stats.copied - res.stats.collisions, 1244, "unique files written to the migrated pack");
    assert_eq!(res.incompatible.len(), 27, "legacy entity textures with an incompatible UV layout: {:?}", res.incompatible);
    for rel in [
        "assets/minecraft/textures/entity/cow/cow.png",
        "assets/minecraft/textures/entity/pig/pig.png",
        "assets/minecraft/textures/entity/rabbit/brown.png",
        "assets/minecraft/textures/entity/slime/magmacube.png",
    ] {
        assert!(out.join(rel).is_file(), "incompatible legacy texture should stay on its legacy path: {rel}");
    }
    for rel in [
        "assets/minecraft/textures/entity/cow/cow_temperate.png",
        "assets/minecraft/textures/entity/pig/pig_temperate.png",
        "assets/minecraft/textures/entity/rabbit/rabbit_brown.png",
        "assets/minecraft/textures/entity/rabbit/rabbit_black.png",
    ] {
        assert!(!out.join(rel).exists(), "incompatible texture must not be mapped to {rel}");
    }

    for rel in [
        "pack.mcmeta",
        "pack.png",
        "assets/minecraft/textures/block/anvil.png",
        "assets/minecraft/textures/block/chipped_anvil_top.png",
        "assets/minecraft/textures/block/dark_oak_planks.png",
        "assets/minecraft/textures/block/redstone_torch.png",
        "assets/minecraft/textures/block/brewing_stand.png",
        "assets/minecraft/textures/item/golden_apple.png",
        "assets/minecraft/textures/entity/cat/cat_red.png",
        // 2026-12-23 map audit destinations
        "assets/minecraft/textures/block/purpur_pillar_side.png",
        "assets/minecraft/textures/block/quartz_pillar_side.png",
        "assets/minecraft/textures/block/dirt_path_top.png",
        "assets/minecraft/textures/block/smooth_stone_slab_side.png",
        "assets/minecraft/textures/block/nether_portal.png.mcmeta",
        "assets/minecraft/textures/block/fire_0.png.mcmeta",
        "assets/minecraft/textures/item/green_dye.png",
        "assets/minecraft/textures/item/elytra_broken.png",
        "assets/minecraft/textures/entity/equipment/humanoid/diamond.png",
        "assets/minecraft/textures/entity/equipment/humanoid_leggings/leather_overlay.png",
        "assets/minecraft/textures/entity/illager/illusioner.png",
        "assets/minecraft/textures/entity/armorstand/armorstand.png",
        "assets/minecraft/textures/entity/shulker/shulker_light_gray.png",
        "assets/minecraft/textures/entity/projectiles/arrow_tipped.png",
        "assets/minecraft/textures/entity/villager/profession/cleric.png",
        "assets/minecraft/textures/entity/zombie_villager/profession/butcher.png",
    ] {
        assert!(out.join(rel).is_file(), "expected migrated file {rel}");
    }

    // Determinism: a second run produces the identical file set and stats.
    let out2 = tmp.join("out2");
    let res2 = migrate::migrate_pack(&p(&src), Some(p(&out2)), None).unwrap();
    let ours: BTreeSet<String> = fsutil::walk_files(&out)
        .iter()
        .map(|f| fsutil::rel_forward(&out, f))
        .collect();
    let ours2: BTreeSet<String> = fsutil::walk_files(&out2)
        .iter()
        .map(|f| fsutil::rel_forward(&out2, f))
        .collect();
    assert_eq!(ours, ours2);
    assert_eq!(res2.stats.collisions, res.stats.collisions);

    // The migrated pack validates cleanly.
    let v = validate::validate_pack(&p(&out)).unwrap();
    let errs: Vec<&str> = v
        .issues
        .iter()
        .filter(|i| i.level == "error")
        .take(10)
        .map(|i| i.message.as_str())
        .collect();
    assert_eq!(v.errors, 0, "errors: {errs:#?}");

    let _ = fs::remove_dir_all(&tmp);
}


#[test]
fn v3_hygiene_animation_packmeta_preview_and_deploy() {
    let tmp = scratch("v3");
    let pack = tmp.join("pack");
    let t = pack.join("assets/minecraft/textures");
    let m = pack.join("assets/minecraft/models");
    let b = pack.join("assets/minecraft/blockstates");
    fs::create_dir_all(t.join("block")).unwrap();
    fs::create_dir_all(m.join("block")).unwrap();
    fs::create_dir_all(b.join("block")).unwrap();

    fs::write(pack.join("pack.mcmeta"), r#"{"pack":{"pack_format":3,"description":"old"}}"#).unwrap();
    write_solid_png(&pack.join("pack.png"), 16, 16, [10, 20, 30, 255]);
    write_solid_png(&t.join("block/used.png"), 16, 16, [200, 50, 50, 255]);
    write_solid_png(&t.join("block/a.png"), 16, 16, [50, 200, 50, 255]);
    write_solid_png(&t.join("block/a_copy.png"), 16, 16, [50, 200, 50, 255]);
    write_solid_png(&t.join("block/lonely.png"), 16, 16, [0, 0, 255, 255]);

    fs::write(
        m.join("block/m.json"),
        r#"{"parent":"block/cube_all","textures":{"all":"block/used","a":"minecraft:block/a"}}"#,
    )
    .unwrap();
    fs::write(
        m.join("block/bad.json"),
        r##"{"parent":"block/cube_all","textures":{"all":"block/nope","x":"#missingvar"}}"##,
    )
    .unwrap();
    fs::write(b.join("block/m.json"), r#"{"variants":{"":{"model":"minecraft:block/m"}}}"#).unwrap();

    // --- reference check ---
    let rr = hygiene::check_references(&p(&pack)).unwrap();
    assert!(rr.files >= 3 && rr.references >= 4, "report: {rr:?}");
    assert!(rr.missing.iter().any(|x| x.reference == "block/nope" && x.kind == "texture"), "{:?}", rr.missing);
    assert!(rr.missing.iter().any(|x| x.reference == "#missingvar" && x.kind == "variable"), "{:?}", rr.missing);
    assert!(!rr.missing.iter().any(|x| x.reference == "block/used"), "{:?}", rr.missing);

    // --- unused & duplicates ---
    let un = hygiene::find_unused(&p(&pack)).unwrap();
    let rels: Vec<&str> = un.unused.iter().map(|u| u.rel.as_str()).collect();
    assert!(rels.contains(&"assets/minecraft/textures/block/lonely.png"), "{rels:?}");
    assert!(rels.contains(&"assets/minecraft/textures/block/a_copy.png"), "{rels:?}");
    assert!(!rels.contains(&"assets/minecraft/textures/block/used.png"), "{rels:?}");
    let du = hygiene::find_duplicates(&p(&pack)).unwrap();
    assert_eq!(du.groups.len(), 1, "{du:?}");
    assert_eq!(du.groups[0].files.len(), 2);
    assert!(du.wasted_bytes > 0);

    // --- find & replace (dry run then apply) ---
    let dry = hygiene::replace_text(&p(&pack), "block/used", "block/renamed", "json", true, true).unwrap();
    assert!(dry.occurrences >= 1 && dry.files_changed == 1 && !dry.applied && dry.backup.is_none());
    let model_before = fs::read_to_string(m.join("block/m.json")).unwrap();
    assert!(model_before.contains("block/used"), "dry run must not modify files");
    let applied = hygiene::replace_text(&p(&pack), "block/used", "block/renamed", "json", true, false).unwrap();
    assert!(applied.applied && applied.backup.is_some());
    assert!(fs::read_to_string(m.join("block/m.json")).unwrap().contains("block/renamed"));
    let backup_zip = PathBuf::from(applied.backup.clone().unwrap());
    assert!(backup_zip.is_file());
    // restore the original name for the next checks
    let _ = hygiene::replace_text(&p(&pack), "block/renamed", "block/used", "json", true, false).unwrap();

    // --- rename texture with reference update ---
    let old_rel = "assets/minecraft/textures/block/a.png";
    let new_rel = "assets/minecraft/textures/block/renamed_a.png";
    let rn_dry = hygiene::rename_texture(&p(&pack), old_rel, new_rel, true).unwrap();
    assert!(rn_dry.references_updated >= 1 && !rn_dry.applied, "{rn_dry:?}");
    assert!(pack.join(old_rel).is_file());
    let rn = hygiene::rename_texture(&p(&pack), old_rel, new_rel, false).unwrap();
    assert!(rn.applied && rn.backup.is_some());
    assert!(pack.join(new_rel).is_file(), "renamed file should exist");
    let after = fs::read_to_string(m.join("block/m.json")).unwrap();
    assert!(after.contains("minecraft:block/renamed_a"), "model should reference the new name: {after}");
    assert!(!after.contains("minecraft:block/a\""), "{after}");
    // renaming onto an existing file must fail
    assert!(hygiene::rename_texture(&p(&pack), "assets/minecraft/textures/block/used.png", new_rel, true).is_err());

    // --- animation sidecar ---
    let png = pack.join("assets/minecraft/textures/block/used.png");
    let info0 = anim::read_animation(&p(&png));
    assert!(!info0.exists);
    let info1 = anim::write_animation(&p(&png), r#"{"animation":{"frametime":3,"interpolate":true}}"#).unwrap();
    assert!(info1.exists && info1.frametime == 3 && info1.interpolate && !info1.has_frames);
    assert!(PathBuf::from(&info1.path).is_file());
    assert!(anim::write_animation(&p(&png), "not json").is_err());
    assert!(anim::write_animation(&p(&png), r#"{"other":{}}"#).is_err());
    let info2 = anim::write_animation(&p(&png), "").unwrap();
    assert!(!info2.exists && !PathBuf::from(&info1.path).exists());

    // --- pack.mcmeta + icon ---
    let meta = packmeta::read_pack_meta(&p(&pack));
    assert_eq!(meta.description, "old");
    assert_eq!(meta.pack_format, Some(3));
    packmeta::write_pack_meta(&p(&pack), "My pack", 97, Some(104)).unwrap();
    let meta2 = packmeta::read_pack_meta(&p(&pack));
    assert_eq!(meta2.description, "My pack");
    assert_eq!(meta2.min_format, Some(97));
    assert_eq!(meta2.max_format, Some(104));
    assert!(packmeta::write_pack_meta(&p(&pack), "x", 104, Some(97)).is_err());
    let src_png = tmp.join("icon.png");
    write_solid_png(&src_png, 32, 32, [1, 2, 3, 255]);
    packmeta::set_pack_icon(&p(&pack), &p(&src_png)).unwrap();
    assert_eq!(pngutil::file_dims(&pack.join("pack.png")).unwrap(), (128, 128));

    // --- model preview resolution ---
    let mi = preview::resolve_model(&p(&pack), "assets/minecraft/models/block/m.json").unwrap();
    assert!(mi.cube, "{mi:?}");
    let all = mi.textures.iter().find(|t| t.var == "all").expect("all var");
    assert_eq!(all.reference, "block/used");
    assert!(all.in_pack && all.png_rel == "assets/minecraft/textures/block/used.png");
    let bad = preview::resolve_model(&p(&pack), "assets/minecraft/models/block/bad.json").unwrap();
    assert!(bad.missing.iter().any(|s| s.contains("block/nope")), "{:?}", bad.missing);
    // modern item definitions (assets/minecraft/items/*.json) resolve to the model they point at
    let itdef = pack.join("assets/minecraft/items/demo_item.json");
    fs::create_dir_all(itdef.parent().unwrap()).unwrap();
    fs::write(&itdef, r#"{"model":{"type":"minecraft:model","model":"minecraft:block/m"}}"#).unwrap();
    let di = preview::resolve_model(&p(&pack), "items/demo_item.json").unwrap();
    assert!(di.model.ends_with("assets/minecraft/models/block/m.json"), "{}", di.model);
    assert!(di.definition.ends_with("assets/minecraft/items/demo_item.json"), "{}", di.definition);
    let dm = preview::read_model_source(&p(&pack), "items/demo_item.json").unwrap();
    assert_eq!(dm.source, "pack");
    assert!(dm.text.contains("minecraft:block/m"));
    let listing = preview::list_all_models(&p(&pack));
    assert!(listing.pack.iter().any(|r| r == "items/demo_item.json"), "{:?}", listing.pack);
    assert!(listing.vanilla.iter().any(|r| r == "items/oak_door.json"));

    // --- deploy + unpack ---
    let zip_src = tmp.join("export.zip");
    ziputil::zip_dir(&pack, &zip_src, |_, _| true).unwrap();
    let rp = tmp.join("resourcepacks");
    let dest = launchers::deploy_pack(&p(&rp), &p(&zip_src)).unwrap();
    assert!(Path::new(&dest).is_file());
    // resolving a user-picked folder to its resourcepacks directory
    assert_eq!(launchers::resolve_resourcepacks(&p(&rp)), p(&rp));
    // Paths are built with join() so the test also runs on Linux and macOS (a hard-coded
    // backslash is a literal character in a file name there, not a separator).
    let instance = tmp.join("inst").join("26.4.1");
    fs::create_dir_all(instance.join("minecraft").join("resourcepacks")).unwrap();
    assert_eq!(
        launchers::resolve_resourcepacks(&p(&instance)),
        p(&instance.join("minecraft").join("resourcepacks"))
    );
    let game = tmp.join("mygame");
    fs::create_dir_all(game.join("resourcepacks")).unwrap();
    assert_eq!(launchers::resolve_resourcepacks(&p(&game)), p(&game.join("resourcepacks")));
    let minecraft_only = tmp.join("inst2").join("minecraft");
    fs::create_dir_all(&minecraft_only).unwrap();
    assert_eq!(
        launchers::resolve_resourcepacks(&p(&tmp.join("inst2"))),
        p(&minecraft_only.join("resourcepacks"))
    );
    let plain = tmp.join("elsewhere");
    fs::create_dir_all(&plain).unwrap();
    assert_eq!(launchers::resolve_resourcepacks(&p(&plain)), p(&plain.join("resourcepacks")));
    assert_eq!(launchers::resolve_resourcepacks("  "), "");
    // exporting an un-migrated 1.12-era pack is refused with a pointer to Workflow
    let legacy = tmp.join("legacy112");
    fs::create_dir_all(legacy.join("assets/minecraft/textures/blocks")).unwrap();
    fs::write(legacy.join("pack.mcmeta"), r#"{"pack":{"pack_format":4,"description":"1.12"}}"#).unwrap();
    let err = export::export_pack(&p(&legacy)).unwrap_err();
    assert!(err.contains("Migrate"), "unexpected legacy export error: {err}");
    let legacy_fmt = tmp.join("legacyfmt");
    fs::create_dir_all(&legacy_fmt).unwrap();
    fs::write(legacy_fmt.join("pack.mcmeta"), r#"{"pack":{"pack_format":4,"description":"x"}}"#).unwrap();
    assert!(export::export_pack(&p(&legacy_fmt)).is_err());
    assert!(!export::is_legacy_pack(&pack));

    // --- rename map invariant + grass mapping regression (beta.7) ---
    let maps = data::rename_maps();
    let tp = data::target_paths();
    let mut stale = Vec::new();
    for (cat, map) in [("block", &maps.block), ("item", &maps.item), ("entity", &maps.entity)] {
        for (old, new) in map {
            let direct = format!("assets/minecraft/textures/{cat}/{new}.png");
            if !tp.contains(&direct) {
                stale.push(format!("{cat}/{old} -> {new}"));
            }
        }
    }
    assert!(stale.is_empty(), "rename map entries with a non-existent target: {stale:?}");
    assert_eq!(maps.block.get("tallgrass").map(String::as_str), Some("short_grass"));
    let src_leg = tmp.join("legacy_grass");
    fs::create_dir_all(src_leg.join("assets/minecraft/textures/blocks")).unwrap();
    fs::write(src_leg.join("pack.mcmeta"), r#"{"pack":{"pack_format":3,"description":"x"}}"#).unwrap();
    write_solid_png(&src_leg.join("assets/minecraft/textures/blocks/tallgrass.png"), 16, 16, [0, 255, 0, 255]);
    let mig = migrate::migrate_pack(&p(&src_leg), Some(p(&tmp.join("legacy_grass_26.4"))), None).unwrap();
    let mo = PathBuf::from(&mig.out_dir);
    assert!(mo.join("assets/minecraft/textures/block/short_grass.png").is_file(), "tallgrass -> block/short_grass.png");
    assert!(!mo.join("assets/minecraft/textures/colormap/grass.png").exists(), "must not map grass into colormap/");
    // a wrong-sized colormap is flagged by the validator
    let cm_pack = tmp.join("cm_pack");
    fs::create_dir_all(cm_pack.join("assets/minecraft/textures/colormap")).unwrap();
    fs::write(cm_pack.join("pack.mcmeta"), r#"{"pack":{"min_format":97,"max_format":104,"description":"x"}}"#).unwrap();
    write_solid_png(&cm_pack.join("assets/minecraft/textures/colormap/grass.png"), 32, 32, [100, 100, 100, 255]);
    let vr = validate::validate_pack(&p(&cm_pack)).unwrap();
    assert!(vr.issues.iter().any(|i| i.message.contains("colormaps must be 256×256")), "{:?}", vr.issues);
    // portable mode: marker file next to the exe redirects config + vanilla library to <exe>/data
    let pexe = tmp.join("portable_exe");
    fs::create_dir_all(&pexe).unwrap();
    assert_eq!(crate::config::portable_data_dir(&pexe), None);
    fs::write(pexe.join("portable.txt"), "portable").unwrap();
    assert_eq!(crate::config::portable_data_dir(&pexe), Some(pexe.join("data")));
    // write_text creates missing parent folders (new model in a pack without models/)
    let deep = tmp.join("deep/new/dir/m.json");
    model::write_text(&p(&deep), r#"{"parent":"block/cube_all"}"#, true).unwrap();
    assert!(deep.is_file());
    let unpacked = launchers::unpack_zip(&p(&zip_src)).unwrap();
    assert!(Path::new(&unpacked).join("pack.mcmeta").is_file());
    assert!(launchers::deploy_pack(&p(&rp), &p(&tmp.join("nope.zip"))).is_err());

    let _ = fs::remove_dir_all(&tmp);
}


#[test]
fn new_pack_empty_clone_and_guards() {
    let tmp = scratch("newpack");
    let parent = tmp.join("out");
    fs::create_dir_all(&parent).unwrap();

    // empty base: skeleton + pack.mcmeta + generated 128x128 icon
    let r = newpack::create_new_pack(&p(&parent), "My Test Pack!", "", "empty", None).unwrap();
    assert_eq!(r.base, "empty");
    let root = PathBuf::from(&r.dir);
    assert!(root.join("pack.mcmeta").is_file());
    assert!(root.join("pack.png").is_file());
    assert_eq!(pngutil::file_dims(&root.join("pack.png")).unwrap(), (128, 128));
    assert!(root.join("assets/minecraft/textures/block").is_dir());
    assert!(root.join("assets/minecraft/models/item").is_dir());
    assert!(root.join("assets/minecraft/items").is_dir());
    let meta: serde_json::Value = serde_json::from_str(&fs::read_to_string(root.join("pack.mcmeta")).unwrap()).unwrap();
    assert_eq!(meta["pack"]["min_format"], 97);
    assert_eq!(meta["pack"]["max_format"], 104);
    assert_eq!(
        meta["pack"]["description"],
        "My Test Pack — created with RebellPack Studio",
        "description defaults from the cleaned name"
    );

    // creating again with the same name must not overwrite the first pack
    let r2 = newpack::create_new_pack(&p(&parent), "My Test Pack!", "second", "empty", None).unwrap();
    assert_ne!(r.dir, r2.dir);
    assert!(Path::new(&r2.dir).is_dir());
    assert_eq!(r2.name, "My Test Pack", "names are cleaned to safe characters");

    // clone: copies the whole folder, keeps its own pack.mcmeta
    let clone_parent = tmp.join("clone_out");
    fs::create_dir_all(&clone_parent).unwrap();
    let c = newpack::create_new_pack(&p(&clone_parent), "Clone", "", "clone", Some(&r.dir)).unwrap();
    assert_eq!(c.base, "clone");
    let croot = PathBuf::from(&c.dir);
    assert!(croot.join("pack.mcmeta").is_file());
    assert!(croot.join("assets/minecraft/textures/block").is_dir());
    assert!(c.copied >= 2, "clone copies files (mcmeta, icon, README)");

    // cloning into itself is refused
    let bad = newpack::create_new_pack(&r.dir, "Inner", "", "clone", Some(&r.dir));
    assert!(bad.is_err());

    // unknown base and missing parent folder are refused
    assert!(newpack::create_new_pack(&p(&parent), "X", "", "weird", None).is_err());
    assert!(newpack::create_new_pack(&p(&tmp.join("nope")), "X", "", "empty", None).is_err());

    let _ = fs::remove_dir_all(&tmp);
}


#[test]
fn v4_packedit_create_import_copy_delete() {
    let tmp = scratch("packedit");
    let root = tmp.join("pack");
    fs::create_dir_all(&root).unwrap();

    // create_texture: checker template is opaque, transparent is empty
    let rel = "assets/minecraft/textures/block/new_block.png";
    let created = packedit::create_texture(&p(&root), rel, 16, 16, "checker").unwrap();
    assert!(Path::new(&created).is_file());
    let (w, h, px) = pngutil::decode_rgba(Path::new(&created)).unwrap();
    assert_eq!((w, h), (16, 16));
    assert!(px.chunks_exact(4).all(|c| c[3] == 255));
    let rel2 = "assets/minecraft/textures/item/blank.png";
    packedit::create_texture(&p(&root), rel2, 32, 32, "transparent").unwrap();
    let (_, _, px2) = pngutil::decode_rgba(&root.join(rel2)).unwrap();
    assert!(px2.iter().all(|b| *b == 0));
    // guards: bad paths / sizes / templates
    assert!(packedit::create_texture(&p(&root), "assets/minecraft/textures/../evil.png", 16, 16, "white").is_err());
    assert!(packedit::create_texture(&p(&root), "notassets/textures/x.png", 16, 16, "white").is_err());
    assert!(packedit::create_texture(&p(&root), "assets/minecraft/textures/block/x.txt", 16, 16, "white").is_err());
    assert!(packedit::create_texture(&p(&root), "assets/minecraft/textures/block/x.png", 0, 16, "white").is_err());
    assert!(packedit::create_texture(&p(&root), "assets/minecraft/textures/block/x.png", 16, 16, "rainbow").is_err());

    // import_texture: normalises an outside PNG, rejects non-PNG
    let src_png = tmp.join("outside.png");
    write_solid_png(&src_png, 8, 8, [10, 20, 30, 255]);
    let irel = "assets/minecraft/textures/entity/imported.png";
    packedit::import_texture(&p(&root), &p(&src_png), irel).unwrap();
    let (iw, ih, ipx) = pngutil::decode_rgba(&root.join(irel)).unwrap();
    assert_eq!((iw, ih), (8, 8));
    assert_eq!(&ipx[0..4], &[10, 20, 30, 255]);
    let junk = tmp.join("junk.png");
    fs::write(&junk, b"not a png at all").unwrap();
    assert!(packedit::import_texture(&p(&root), &p(&junk), "assets/minecraft/textures/block/junk.png").is_err());

    // import_json_file: validates JSON and the destination folder
    let src_json = tmp.join("m.json");
    fs::write(&src_json, "{\"parent\":\"minecraft:block/cube_all\",\"textures\":{\"all\":\"minecraft:block/stone\"}}").unwrap();
    let jrel = "assets/minecraft/models/block/my_model.json";
    packedit::import_json_file(&p(&root), &p(&src_json), jrel).unwrap();
    let saved: serde_json::Value = serde_json::from_str(&fs::read_to_string(root.join(jrel)).unwrap()).unwrap();
    assert_eq!(saved["parent"], "minecraft:block/cube_all");
    let bad_json = tmp.join("bad.json");
    fs::write(&bad_json, "{not json").unwrap();
    assert!(packedit::import_json_file(&p(&root), &p(&bad_json), "assets/minecraft/models/block/bad.json").is_err());
    assert!(packedit::import_json_file(&p(&root), &p(&src_json), "assets/minecraft/textures/block/model.json").is_err());

    // copy_file (export copy)
    let exp = tmp.join("exported.png");
    packedit::copy_file(&p(&root.join(rel)), &p(&exp)).unwrap();
    assert!(exp.is_file());
    assert!(packedit::copy_file(&p(&tmp.join("missing.png")), &p(&exp)).is_err());

    // delete_pack_file removes the file and its .mcmeta sidecar, refuses paths outside assets/ or traversal
    fs::write(root.join(format!("{rel}.mcmeta")), "{}").unwrap();
    packedit::delete_pack_file(&p(&root), rel).unwrap();
    assert!(!root.join(rel).exists());
    assert!(!root.join(format!("{rel}.mcmeta")).exists());
    assert!(packedit::delete_pack_file(&p(&root), "pack.mcmeta").is_err());
    assert!(packedit::delete_pack_file(&p(&root), "assets/../pack.mcmeta").is_err());
    let _ = fs::remove_dir_all(&tmp);
}


#[test]
fn v43_export_zip_bundles_files_and_skips_missing() {
    let tmp = scratch("exportzip");
    let root = tmp.join("pack");
    fs::create_dir_all(root.join("assets/minecraft/textures/block")).unwrap();
    fs::create_dir_all(root.join("assets/minecraft/models/block")).unwrap();
    write_solid_png(&root.join("assets/minecraft/textures/block/mine.png"), 8, 8, [1, 2, 3, 255]);
    fs::write(root.join("assets/minecraft/textures/block/mine.png.mcmeta"), "{\"animation\":{\"frametime\":2}}").unwrap();
    fs::write(root.join("assets/minecraft/models/block/mine.json"), "{\"parent\":\"minecraft:block/cube_all\"}").unwrap();

    let dest = tmp.join("out.zip");
    let rels = vec![
        "assets/minecraft/textures/block/mine.png".to_string(),
        "assets/minecraft/models/block/mine.json".to_string(),
        "assets/minecraft/models/block/missing.json".to_string(),
        "pack.mcmeta".to_string(), // outside assets/ → skipped
        "../outside.txt".to_string(), // traversal → skipped
    ];
    let r = packedit::export_zip(&p(&root), &rels, &p(&dest)).unwrap();
    assert_eq!(r.files, 3, "png + its .mcmeta sidecar + model json");
    assert_eq!(r.skipped.len(), 3, "missing + outside-assets + traversal");
    let names = ziputil::zip_names(&dest).unwrap();
    assert_eq!(
        names,
        vec![
            "assets/minecraft/models/block/mine.json".to_string(),
            "assets/minecraft/textures/block/mine.png".to_string(),
            "assets/minecraft/textures/block/mine.png.mcmeta".to_string()
        ]
    );
    // nothing exportable → error, and duplicate entries are de-duplicated
    let err = packedit::export_zip(&p(&root), &["assets/x/none.png".to_string()], &p(&tmp.join("none.zip")));
    assert!(err.is_err());
    let dup = packedit::export_zip(
        &p(&root),
        &[
            "assets/minecraft/models/block/mine.json".to_string(),
            "assets/minecraft/models/block/mine.json".to_string(),
        ],
        &p(&tmp.join("dup.zip")),
    )
    .unwrap();
    assert_eq!(dup.files, 1);
    let _ = fs::remove_dir_all(&tmp);
}


#[test]
fn migrate_to_older_targets_uses_version_layouts_and_pack_format() {
    let tmp = scratch("older_targets");
    let src = tmp.join("legacy");
    for d in [
        "assets/minecraft/textures/blocks",
        "assets/minecraft/textures/models/armor",
        "assets/minecraft/textures/entity/cow",
    ] {
        fs::create_dir_all(src.join(d)).unwrap();
    }
    write_solid_png(&src.join("assets/minecraft/textures/blocks/stone.png"), 16, 16, [1, 2, 3, 255]);
    // 1.12 diamond armour layer (64x32) — in 1.16.5 the file lives at the same path; only 26.x
    // moved it to textures/entity/equipment/humanoid.
    write_solid_png(&src.join("assets/minecraft/textures/models/armor/diamond_layer_1.png"), 64, 32, [1, 2, 3, 255]);
    // 1.12 cow (64x32) matches the 1.16.5 cow UV; the 26.x cow is 64x64 so 26.x refuses it.
    write_solid_png(&src.join("assets/minecraft/textures/entity/cow/cow.png"), 64, 32, [1, 2, 3, 255]);
    fs::write(src.join("pack.mcmeta"), r#"{"pack": {"pack_format": 3, "description": "old pack"}}"#).unwrap();

    let list = migrate::target_list();
    assert_eq!(list[0].id, data::CURRENT_TARGET_ID, "current target listed first");
    assert!(list.iter().any(|t| t.id == "1.20.1" && t.pack_format == Some(15)), "{list:?}");
    assert!(list.iter().any(|t| t.id == "1.19.4" && t.pack_format == Some(13)), "{list:?}");
    assert!(list.iter().any(|t| t.id == "1.18.2" && t.pack_format == Some(8)), "{list:?}");
    assert!(list.iter().any(|t| t.id == "1.16.5" && t.pack_format == Some(6)), "{list:?}");
    assert_eq!(list[0].pack_format, None);
    // Targets are listed newest first after the current one.
    let ids: Vec<&str> = list.iter().map(|t| t.id.as_str()).collect();
    assert_eq!(ids, vec!["26.4", "1.20.1", "1.19.4", "1.18.2", "1.16.5"], "{ids:?}");

    // Unknown target is rejected with the available ids.
    let err = migrate::migrate_pack(&p(&src), None, Some("1.7.10".into())).unwrap_err();
    assert!(err.contains("Unknown migration target") && err.contains("1.16.5"), "{err}");

    // 1.16.5 target, default output folder name uses the version suffix.
    let m16 = migrate::migrate_pack(&p(&src), None, Some("1.16.5".into())).unwrap();
    assert_eq!(m16.target, "1.16.5");
    assert!(m16.out_dir.ends_with("legacy_1.16.5"), "{}", m16.out_dir);
    let out16 = tmp.join("legacy_1.16.5");
    assert!(out16.join("assets/minecraft/textures/block/stone.png").is_file());
    assert!(out16.join("assets/minecraft/textures/models/armor/diamond_layer_1.png").is_file(), "armour stays on the 1.16 path");
    assert!(!out16.join("assets/minecraft/textures/entity/equipment").exists(), "no equipment folder in 1.16.5");
    assert!(out16.join("assets/minecraft/textures/entity/cow/cow.png").is_file(), "1.12 cow fits 1.16.5");
    assert!(!m16.incompatible.iter().any(|r| r.contains("cow")), "cow must not be blocked for 1.16.5: {:?}", m16.incompatible);
    let meta16 = fs::read_to_string(out16.join("pack.mcmeta")).unwrap();
    assert!(meta16.contains("\"pack_format\": 6"), "{meta16}");
    assert!(!meta16.contains("min_format"), "legacy targets write pack_format only: {meta16}");
    assert!(meta16.contains("old pack"), "description preserved: {meta16}");
    let report16 = fs::read_to_string(&m16.report_path).unwrap();
    assert!(report16.contains("target: 1.16.5"), "{report16}");

    // 1.20.1 target writes pack_format 15.
    let m20 = migrate::migrate_pack(&p(&src), Some(p(&tmp.join("out20"))), Some("1.20.1".into())).unwrap();
    assert_eq!(m20.target, "1.20.1");
    let meta20 = fs::read_to_string(tmp.join("out20/pack.mcmeta")).unwrap();
    assert!(meta20.contains("\"pack_format\": 15"), "{meta20}");

    // 1.19.4 (13) and 1.18.2 (8): pre-1.21 armour path, old cow fits, pack_format written.
    for (id, fmt) in [("1.19.4", 13), ("1.18.2", 8)] {
        let out = tmp.join(format!("out_{id}"));
        let m = migrate::migrate_pack(&p(&src), Some(p(&out)), Some(id.into())).unwrap();
        assert_eq!(m.target, id);
        let meta = fs::read_to_string(out.join("pack.mcmeta")).unwrap();
        assert!(meta.contains(&format!("\"pack_format\": {fmt}")), "{id}: {meta}");
        assert!(out.join("assets/minecraft/textures/models/armor/diamond_layer_1.png").is_file(), "{id}: armour stays on the pre-1.21 path");
        assert!(!out.join("assets/minecraft/textures/entity/equipment").exists(), "{id}: no equipment folder");
        assert!(out.join("assets/minecraft/textures/entity/cow/cow.png").is_file(), "{id}: 1.12 cow fits");
        assert!(out.join("assets/minecraft/textures/block/stone.png").is_file(), "{id}: block path");
    }

    // The current 26.x target still moves armour to equipment and blocks the old cow.
    let m26 = migrate::migrate_pack(&p(&src), Some(p(&tmp.join("out26"))), None).unwrap();
    assert_eq!(m26.target, data::CURRENT_TARGET_ID);
    assert!(tmp.join("out26/assets/minecraft/textures/entity/equipment/humanoid/diamond.png").is_file());
    assert!(m26.incompatible.iter().any(|r| r.contains("cow/cow.png")), "26.x must still refuse the old cow: {:?}", m26.incompatible);
    // Parity with the Python studio: a blocked texture stays on its legacy path and is never
    // mapped to the redesigned mob's new texture names.
    assert!(tmp.join("out26/assets/minecraft/textures/entity/cow/cow.png").is_file(), "blocked cow stays on its legacy path");
    let meta26 = fs::read_to_string(tmp.join("out26/pack.mcmeta")).unwrap();
    assert!(meta26.contains("min_format"), "{meta26}");

    let _ = fs::remove_dir_all(&tmp);
}


#[test]
fn migrate_into_custom_pack_target_layout() {
    let tmp = scratch("custom_target");
    // Legacy 1.12 source pack
    let src = tmp.join("legacy");
    for d in [
        "assets/minecraft/textures/blocks",
        "assets/minecraft/textures/items",
        "assets/minecraft/textures/models/armor",
        "assets/minecraft/textures/entity/cow",
    ] {
        fs::create_dir_all(src.join(d)).unwrap();
    }
    write_solid_png(&src.join("assets/minecraft/textures/blocks/stone.png"), 16, 16, [1, 2, 3, 255]);
    write_solid_png(&src.join("assets/minecraft/textures/blocks/planks_oak.png"), 16, 16, [1, 2, 3, 255]);
    write_solid_png(&src.join("assets/minecraft/textures/items/apple_golden.png"), 16, 16, [1, 2, 3, 255]);
    write_solid_png(&src.join("assets/minecraft/textures/models/armor/diamond_layer_1.png"), 64, 32, [1, 2, 3, 255]);
    write_solid_png(&src.join("assets/minecraft/textures/entity/cow/cow.png"), 64, 32, [1, 2, 3, 255]);
    fs::write(src.join("pack.mcmeta"), r#"{"pack": {"pack_format": 3, "description": "my legacy pack"}}"#).unwrap();

    // Custom target #1: an older-layout custom pack (pack_format 15, armour on the old path).
    let base = tmp.join("mybase");
    for d in [
        "assets/minecraft/textures/block",
        "assets/minecraft/textures/item",
        "assets/minecraft/textures/models/armor",
        "assets/minecraft/textures/entity/cow",
        "assets/minecraft/textures/entity/zombie",
    ] {
        fs::create_dir_all(base.join(d)).unwrap();
    }
    write_solid_png(&base.join("assets/minecraft/textures/block/stone.png"), 16, 16, [9, 9, 9, 255]);
    write_solid_png(&base.join("assets/minecraft/textures/block/oak_planks.png"), 16, 16, [9, 9, 9, 255]);
    write_solid_png(&base.join("assets/minecraft/textures/block/base_only.png"), 16, 16, [9, 9, 9, 255]);
    write_solid_png(&base.join("assets/minecraft/textures/item/golden_apple.png"), 16, 16, [9, 9, 9, 255]);
    write_solid_png(&base.join("assets/minecraft/textures/models/armor/diamond_layer_1.png"), 64, 32, [9, 9, 9, 255]);
    write_solid_png(&base.join("assets/minecraft/textures/entity/cow/cow.png"), 64, 32, [9, 9, 9, 255]);
    write_solid_png(&base.join("assets/minecraft/textures/entity/zombie/zombie.png"), 64, 64, [9, 9, 9, 255]);
    fs::write(
        base.join("pack.mcmeta"),
        r#"{"pack": {"pack_format": 15, "description": "custom base"}, "overlays": {"entries": []}}"#,
    )
    .unwrap();

    let info = migrate::inspect_custom_target(&p(&base)).unwrap();
    assert!(info.label.contains("mybase"), "{}", info.label);
    assert_eq!(info.suffix, "mybase");
    assert_eq!(info.pack_format, Some(15));
    assert_eq!(info.assets, 7, "all assets/minecraft files counted");
    assert_eq!(info.entity_textures, 2, "only textures/entity/** PNGs measured");

    // Default output folder: <source>_<target folder name>
    let mig = migrate::migrate_pack_full(&p(&src), None, None, Some(p(&base))).unwrap();
    assert_eq!(mig.target, "custom");
    assert!(mig.target_label.contains("mybase"), "{}", mig.target_label);
    assert!(mig.out_dir.ends_with("legacy_mybase"), "{}", mig.out_dir);
    // Merge: the output starts as a full copy of the base pack (7 assets + pack.mcmeta).
    assert_eq!(mig.stats.base_files, 8, "base pack files carried over: {:?}", mig.stats);
    let out = tmp.join("legacy_mybase");
    assert!(out.join("assets/minecraft/textures/block/stone.png").is_file());
    assert_eq!(
        fs::read(out.join("assets/minecraft/textures/block/stone.png")).unwrap(),
        fs::read(src.join("assets/minecraft/textures/blocks/stone.png")).unwrap(),
        "migrated source texture replaces the base pack's file at the same path"
    );
    assert!(out.join("assets/minecraft/textures/block/oak_planks.png").is_file(), "rename map projected onto the target's own files");
    assert!(out.join("assets/minecraft/textures/item/golden_apple.png").is_file());
    assert!(out.join("assets/minecraft/textures/models/armor/diamond_layer_1.png").is_file(), "armour stays: target has no equipment folder");
    assert!(!out.join("assets/minecraft/textures/entity/equipment").exists());
    assert!(out.join("assets/minecraft/textures/entity/cow/cow.png").is_file(), "cow 64x32 matches the custom target's cow");
    // Files only the base pack ships stay in the merged output.
    assert!(out.join("assets/minecraft/textures/block/base_only.png").is_file(), "base-only texture kept");
    assert!(out.join("assets/minecraft/textures/entity/zombie/zombie.png").is_file(), "base-only entity texture kept");
    let meta = fs::read_to_string(out.join("pack.mcmeta")).unwrap();
    assert!(meta.contains("\"pack_format\": 15"), "target pack format copied: {meta}");
    assert!(!meta.contains("min_format"), "{meta}");
    assert!(meta.contains("my legacy pack"), "source description kept: {meta}");
    assert!(meta.contains("overlays"), "other base pack.mcmeta keys preserved: {meta}");
    let report = fs::read_to_string(&mig.report_path).unwrap();
    assert!(report.contains("target: custom (") && report.contains("mybase"), "{report}");
    assert!(report.contains("mode: merge into base pack"), "{report}");
    assert!(report.contains("base files (from custom target): 8"), "{report}");

    // Custom target #2: a modern 26-style custom pack (range format, equipment textures, 64x64 cow).
    let modern = tmp.join("modbase");
    for d in [
        "assets/minecraft/textures/block",
        "assets/minecraft/textures/item",
        "assets/minecraft/textures/entity/equipment/humanoid",
        "assets/minecraft/textures/entity/cow",
    ] {
        fs::create_dir_all(modern.join(d)).unwrap();
    }
    write_solid_png(&modern.join("assets/minecraft/textures/block/stone.png"), 16, 16, [9, 9, 9, 255]);
    write_solid_png(&modern.join("assets/minecraft/textures/item/golden_apple.png"), 16, 16, [9, 9, 9, 255]);
    write_solid_png(&modern.join("assets/minecraft/textures/entity/equipment/humanoid/diamond.png"), 64, 32, [9, 9, 9, 255]);
    write_solid_png(&modern.join("assets/minecraft/textures/entity/cow/cow.png"), 64, 64, [9, 9, 9, 255]);
    fs::write(modern.join("pack.mcmeta"), r#"{"pack": {"min_format": 97, "max_format": 104}}"#).unwrap();
    let info2 = migrate::inspect_custom_target(&p(&modern)).unwrap();
    assert_eq!(info2.pack_format, None);
    assert_eq!((info2.min_format, info2.max_format), (97, 104));
    let out2 = tmp.join("to_modbase");
    let mig2 = migrate::migrate_pack_full(&p(&src), Some(p(&out2)), None, Some(p(&modern))).unwrap();
    assert!(out2.join("assets/minecraft/textures/entity/equipment/humanoid/diamond.png").is_file(), "armour cross-move applied because target ships the equipment path");
    assert!(mig2.incompatible.iter().any(|r| r.contains("cow/cow.png")), "64x32 cow blocked against a 64x64 target cow: {:?}", mig2.incompatible);
    assert_eq!(
        fs::read(out2.join("assets/minecraft/textures/entity/cow/cow.png")).unwrap(),
        fs::read(modern.join("assets/minecraft/textures/entity/cow/cow.png")).unwrap(),
        "merge: a UV-incompatible source texture leaves the base pack's texture in place"
    );
    assert!(mig2.stats.base_files > 0, "modern base files copied too");
    let meta2 = fs::read_to_string(out2.join("pack.mcmeta")).unwrap();
    assert!(meta2.contains("\"min_format\": 97") && meta2.contains("\"max_format\": 104"), "{meta2}");

    // Invalid folders are rejected with a clear message.
    let not_a_pack = tmp.join("empty");
    fs::create_dir_all(&not_a_pack).unwrap();
    let err = migrate::inspect_custom_target(&p(&not_a_pack)).unwrap_err();
    assert!(err.contains("no assets/minecraft"), "{err}");
    let err2 = migrate::inspect_custom_target(&p(&tmp.join("does_not_exist"))).unwrap_err();
    assert!(err2.contains("does not exist"), "{err2}");

    let _ = fs::remove_dir_all(&tmp);
}
