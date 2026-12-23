//! GUI checker (port of tools/gui_checker.py): compare GUI image sizes to vanilla 26.4.1 references.

use serde::Serialize;
use std::path::Path;

use crate::data::gui_reference;
use crate::fsutil;
use crate::pngutil;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct GuiRow {
    /// "OK" | "MISMATCH" | "CUSTOM" | "BROKEN"
    pub status: String,
    pub rel: String,
    pub current: String,
    pub expected: String,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct GuiReport {
    pub rows: Vec<GuiRow>,
    pub ok: u32,
    pub mismatch: u32,
    pub custom: u32,
    pub broken: u32,
    pub has_gui: bool,
}

pub fn gui_check(pack_dir: &str) -> Result<GuiReport, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }
    let gui_root = root
        .join("assets")
        .join("minecraft")
        .join("textures")
        .join("gui");
    let mut report = GuiReport::default();
    if !gui_root.is_dir() {
        return Ok(report);
    }
    report.has_gui = true;
    let reference = gui_reference();

    for full in fsutil::walk_files(&gui_root) {
        let name_lower = full
            .file_name()
            .map(|s| s.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if !name_lower.ends_with(".png") {
            continue;
        }
        let rel = fsutil::rel_forward(root, &full);
        let current = pngutil::file_dims(&full).ok();
        let expected = reference.get(&rel).copied();
        let status = match (expected, current) {
            (None, _) => "CUSTOM",
            (Some(_), None) => "BROKEN",
            (Some(exp), Some(cur)) if (exp[0], exp[1]) != cur => "MISMATCH",
            (Some(_), Some(_)) => "OK",
        };
        match status {
            "OK" => report.ok += 1,
            "MISMATCH" => report.mismatch += 1,
            "CUSTOM" => report.custom += 1,
            _ => report.broken += 1,
        }
        report.rows.push(GuiRow {
            status: status.to_string(),
            rel,
            current: current
                .map(|(w, h)| format!("{w}x{h}"))
                .unwrap_or_else(|| "-".to_string()),
            expected: expected
                .map(|[w, h]| format!("{w}x{h}"))
                .unwrap_or_else(|| "-".to_string()),
        });
    }
    Ok(report)
}
