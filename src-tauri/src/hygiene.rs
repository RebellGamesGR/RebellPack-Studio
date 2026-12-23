//! Pack hygiene and refactoring (v3): texture/model reference checks, unused and duplicate
//! textures, find & replace across text files and texture rename with reference updates.
//! Every write operation takes a full backup ZIP of the pack first (dry runs never write).

use serde::Serialize;
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

use crate::data::target_paths;
use crate::fsutil;

// ---------------------------------------------------------------- reference check

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RefIssue {
    pub file: String,
    /// "texture" | "model" | "parent" | "variable"
    pub kind: String,
    /// The reference exactly as written in the JSON.
    pub reference: String,
    /// The vanilla/pack path it should resolve to.
    pub expected: String,
    /// Texture variable name, when the reference came from a `textures` map.
    pub variable: String,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct RefReport {
    pub files: usize,
    pub references: usize,
    pub missing: Vec<RefIssue>,
}

struct FoundRef {
    file: String,
    kind: &'static str,
    variable: String,
    written: String,
}

fn is_text_ext(ext: &str) -> bool {
    matches!(ext, "json" | "mcmeta" | "properties" | "txt")
}

fn ext_of(p: &Path) -> String {
    p.extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default()
}

fn text_files(root: &Path) -> Vec<(String, PathBuf)> {
    fsutil::walk_files(root)
        .into_iter()
        .filter(|p| is_text_ext(&ext_of(p)))
        .map(|p| (fsutil::rel_forward(root, &p), p))
        .collect()
}

fn split_ref(written: &str) -> (&str, &str) {
    match written.split_once(':') {
        Some((ns, rest)) if !ns.is_empty() => (ns, rest),
        _ => ("minecraft", written),
    }
}

fn strip_suffix_ci<'a>(s: &'a str, suffix: &str) -> &'a str {
    if s.len() >= suffix.len() && s[s.len() - suffix.len()..].eq_ignore_ascii_case(suffix) {
        &s[..s.len() - suffix.len()]
    } else {
        s
    }
}

fn regex_scan_refs(v: &Value, file: &str, out: &mut Vec<FoundRef>) {
    match v {
        Value::Object(map) => {
            if let Some(Value::Object(tex)) = map.get("textures") {
                for (var, val) in tex {
                    if let Some(s) = val.as_str() {
                        let s = s.trim();
                        if s.is_empty() {
                            continue;
                        }
                        out.push(FoundRef {
                            file: file.to_string(),
                            kind: if s.starts_with('#') { "variable" } else { "texture" },
                            variable: var.clone(),
                            written: s.to_string(),
                        });
                    }
                }
            }
            if let Some(Value::String(p)) = map.get("parent") {
                let p = p.trim();
                if !p.is_empty() && !p.starts_with("builtin/") {
                    out.push(FoundRef {
                        file: file.to_string(),
                        kind: "parent",
                        variable: String::new(),
                        written: p.to_string(),
                    });
                }
            }
            if let Some(Value::String(m)) = map.get("model") {
                // blockstate variants / items definitions: "model": "minecraft:block/oak_planks"
                let m = m.trim();
                if !m.is_empty() && !m.starts_with('#') && !m.starts_with("builtin/") {
                    out.push(FoundRef {
                        file: file.to_string(),
                        kind: "model",
                        variable: String::new(),
                        written: m.to_string(),
                    });
                }
            }
            for (k, val) in map {
                if k == "textures" {
                    continue;
                }
                regex_scan_refs(val, file, out);
            }
        }
        Value::Array(items) => {
            for it in items {
                regex_scan_refs(it, file, out);
            }
        }
        _ => {}
    }
}

fn json_file_vars(v: &Value, vars: &mut HashSet<String>) {
    match v {
        Value::Object(map) => {
            if let Some(Value::Object(tex)) = map.get("textures") {
                for k in tex.keys() {
                    vars.insert(k.clone());
                }
            }
            for val in map.values() {
                json_file_vars(val, vars);
            }
        }
        Value::Array(items) => {
            for it in items {
                json_file_vars(it, vars);
            }
        }
        _ => {}
    }
}

/// Check every texture / model reference under `assets/*/models`, `assets/*/blockstates` and
/// `assets/*/items` against the pack itself plus the vanilla asset manifest.
pub fn check_references(pack_dir: &str) -> Result<RefReport, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }
    let manifest = target_paths();
    let mut report = RefReport::default();
    let json_files: Vec<(String, PathBuf)> = text_files(root)
        .into_iter()
        .filter(|(_, p)| ext_of(p) == "json")
        .collect();

    for (rel, full) in &json_files {
        report.files += 1;
        let Ok(raw) = fs::read_to_string(full) else { continue };
        let Ok(val) = serde_json::from_str::<Value>(&raw) else { continue };
        let mut vars = HashSet::new();
        json_file_vars(&val, &mut vars);
        let mut refs: Vec<FoundRef> = Vec::new();
        regex_scan_refs(&val, rel, &mut refs);
        for r in refs {
            report.references += 1;
            match r.kind {
                "variable" => {
                    let name = r.written.trim_start_matches('#');
                    if !vars.contains(name) {
                        report.missing.push(RefIssue {
                            file: r.file.clone(),
                            kind: "variable".into(),
                            reference: r.written.clone(),
                            expected: format!("textures.{name}"),
                            variable: r.variable.clone(),
                        });
                    }
                }
                "texture" => {
                    let (ns, path) = split_ref(&r.written);
                    let path = strip_suffix_ci(path, ".png");
                    let expected = format!("assets/{ns}/textures/{path}.png");
                    let ok = root.join(&expected).is_file() || manifest.contains(&expected);
                    if !ok {
                        report.missing.push(RefIssue {
                            file: r.file.clone(),
                            kind: "texture".into(),
                            reference: r.written.clone(),
                            expected,
                            variable: r.variable.clone(),
                        });
                    }
                }
                kind => {
                    // model / parent reference. Bare names in blockstates are relative to models/block/.
                    let (ns, path) = split_ref(&r.written);
                    let path = strip_suffix_ci(path, ".json");
                    let mut candidates = vec![format!("assets/{ns}/models/{path}.json")];
                    if !path.starts_with("block/") && !path.starts_with("item/") {
                        candidates.push(format!("assets/{ns}/models/block/{path}.json"));
                    }
                    let ok = candidates
                        .iter()
                        .any(|c| root.join(c).is_file() || manifest.contains(c));
                    if !ok {
                        report.missing.push(RefIssue {
                            file: r.file.clone(),
                            kind: kind.into(),
                            reference: r.written.clone(),
                            expected: candidates.join(" or "),
                            variable: r.variable.clone(),
                        });
                    }
                }
            }
        }
    }
    report.missing.sort_by(|a, b| (&a.file, &a.reference).cmp(&(&b.file, &b.reference)));
    Ok(report)
}

// ---------------------------------------------------------------- unused textures

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct UnusedEntry {
    pub rel: String,
    pub size: u64,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct UnusedReport {
    pub texture_count: u32,
    pub unused: Vec<UnusedEntry>,
}

fn collect_terms(text: &str, into: &mut HashSet<String>) {
    // All values and slash-tokens are candidate texture paths.
    for raw in text.split(|c: char| matches!(c, '"' | '\'' | ' ' | '\t' | '\n' | '\r' | '=' | ',' | ':' | ';' | '(' | ')' | '{' | '}' | '[' | ']')) {
        let t = raw.trim().trim_end_matches('/');
        if t.len() < 3 || !t.contains('/') {
            continue;
        }
        let t = strip_suffix_ci(t, ".png");
        into.insert(t.to_lowercase());
        if let Some((_, rest)) = t.split_once('/') {
            if rest.starts_with("textures/") {
                into.insert(strip_suffix_ci(&rest["textures/".len()..], ".png").to_lowercase());
            }
        }
        // tokens like "minecraft:block/stone" -> also add "block/stone"
        if t.contains(':') {
            if let Some((_, rest)) = t.split_once(':') {
                into.insert(rest.to_lowercase());
            }
        }
    }
}

/// Textures of the pack that are neither vanilla overrides nor referenced by any pack JSON or
/// `.properties` file (optifine CTM folders are ignored to keep the report useful).
pub fn find_unused(pack_dir: &str) -> Result<UnusedReport, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }
    let manifest = target_paths();
    let mut terms: HashSet<String> = HashSet::new();
    for (_, full) in text_files(root) {
        if let Ok(raw) = fs::read_to_string(&full) {
            collect_terms(&raw, &mut terms);
        }
    }

    let mut report = UnusedReport::default();
    for full in fsutil::walk_files(root) {
        if ext_of(&full) != "png" {
            continue;
        }
        let rel = fsutil::rel_forward(root, &full);
        let Some(rest) = rel.strip_prefix("assets/") else { continue };
        let Some((ns, after_ns)) = rest.split_once("/textures/") else { continue };
        if rel.to_lowercase().contains("/optifine/") {
            continue;
        }
        report.texture_count += 1;
        if ns == "minecraft" && manifest.contains(&rel) {
            continue; // vanilla override — vanilla itself uses it
        }
        let tpath = strip_suffix_ci(after_ns, ".png").to_lowercase();
        let used = terms.contains(&tpath)
            || terms.contains(&format!("{ns}:{tpath}"))
            || terms.contains(&format!("textures/{tpath}"));
        if !used {
            report.unused.push(UnusedEntry {
                rel,
                size: fs::metadata(&full).map(|m| m.len()).unwrap_or(0),
            });
        }
    }
    report.unused.sort_by(|a, b| (&a.rel).cmp(&b.rel));
    Ok(report)
}

// ---------------------------------------------------------------- duplicate textures

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DupGroup {
    pub size: u64,
    pub files: Vec<String>,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct DupReport {
    pub texture_count: u32,
    pub groups: Vec<DupGroup>,
    pub wasted_bytes: u64,
}

fn fnv1a(bytes: &[u8]) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

/// PNG files of the pack that are byte-identical (grouped by size + content hash).
pub fn find_duplicates(pack_dir: &str) -> Result<DupReport, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }
    let mut report = DupReport::default();
    let mut map: BTreeMap<(u64, u64), Vec<(String, u64)>> = BTreeMap::new();
    for full in fsutil::walk_files(root) {
        if ext_of(&full) != "png" {
            continue;
        }
        let rel = fsutil::rel_forward(root, &full);
        if rel.eq_ignore_ascii_case("pack.png") {
            continue;
        }
        report.texture_count += 1;
        let Ok(bytes) = fs::read(&full) else { continue };
        let size = bytes.len() as u64;
        map.entry((size, fnv1a(&bytes))).or_default().push((rel, size));
    }
    let mut groups: Vec<DupGroup> = Vec::new();
    for (_, files) in map {
        if files.len() > 1 {
            let size = files[0].1;
            groups.push(DupGroup {
                size,
                files: files.into_iter().map(|(r, _)| r).collect(),
            });
            report.wasted_bytes += size * (groups.last().map(|g| g.files.len() as u64).unwrap_or(0) - 1);
        }
    }
    groups.sort_by(|a, b| (b.size * (b.files.len() as u64 - 1)).cmp(&(a.size * (a.files.len() as u64 - 1))));
    report.groups = groups;
    Ok(report)
}

// ---------------------------------------------------------------- find & replace

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ReplaceHit {
    pub file: String,
    pub line: usize,
    pub before: String,
    pub after: String,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct ReplaceReport {
    pub files_changed: usize,
    pub occurrences: usize,
    pub hits: Vec<ReplaceHit>,
    pub truncated: bool,
    pub applied: bool,
    pub backup: Option<String>,
}

fn select_files(root: &Path, ext_filter: &str) -> Vec<(String, PathBuf)> {
    let want = ext_filter.trim().trim_start_matches('.').to_lowercase();
    text_files(root)
        .into_iter()
        .filter(|(_, p)| want.is_empty() || want == "all" || ext_of(p) == want)
        .collect()
}

fn snippet(line: &str, limit: usize) -> String {
    let t = line.trim();
    if t.chars().count() <= limit {
        t.to_string()
    } else {
        let s: String = t.chars().take(limit).collect();
        format!("{s}…")
    }
}

fn line_occurrences(line: &str, find: &str, case_sensitive: bool) -> usize {
    if find.is_empty() {
        return 0;
    }
    let (hay, needle) = if case_sensitive {
        (line.to_string(), find.to_string())
    } else {
        (line.to_lowercase(), find.to_lowercase())
    };
    let mut n = 0;
    let mut from = 0;
    while let Some(i) = hay[from..].find(&needle) {
        n += 1;
        from += i + needle.len().max(1);
    }
    n
}

fn replace_in(line: &str, find: &str, repl: &str, case_sensitive: bool) -> String {
    if case_sensitive {
        line.replace(find, repl)
    } else {
        let lower = line.to_lowercase();
        let needle = find.to_lowercase();
        if needle.is_empty() {
            return line.to_string();
        }
        let mut out = String::new();
        let mut last = 0usize;
        let mut from = 0usize;
        while let Some(i) = lower[from..].find(&needle) {
            let start = from + i;
            out.push_str(&line[last..start]);
            out.push_str(repl);
            last = start + needle.len();
            from = last;
        }
        out.push_str(&line[last..]);
        out
    }
}

/// Find & replace across text files of the pack (`ext_filter`: "" = all text files, or an
/// extension like "json", "mcmeta", "properties", "txt"). `dry_run` only reports.
pub fn replace_text(
    pack_dir: &str,
    find: &str,
    repl: &str,
    ext_filter: &str,
    case_sensitive: bool,
    dry_run: bool,
) -> Result<ReplaceReport, String> {
    if find.is_empty() {
        return Err("Nothing to find: enter a search text.".into());
    }
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }
    let mut report = ReplaceReport::default();
    let mut writes: Vec<(PathBuf, String)> = Vec::new();
    let max_hits = 500usize;

    for (rel, full) in select_files(root, ext_filter) {
        if ext_of(&full) == "png" {
            continue;
        }
        let Ok(raw) = fs::read_to_string(&full) else { continue };
        let mut file_changed = false;
        let mut out = String::with_capacity(raw.len());
        for (idx, line) in raw.split_inclusive('\n').enumerate() {
            let n = line_occurrences(line, find, case_sensitive);
            if n == 0 {
                out.push_str(line);
                continue;
            }
            file_changed = true;
            report.occurrences += n;
            if report.hits.len() < max_hits {
                let after = replace_in(line, find, repl, case_sensitive);
                report.hits.push(ReplaceHit {
                    file: rel.clone(),
                    line: idx + 1,
                    before: snippet(line, 160),
                    after: snippet(&after, 160),
                });
            } else {
                report.truncated = true;
            }
            out.push_str(&replace_in(line, find, repl, case_sensitive));
        }
        if file_changed {
            report.files_changed += 1;
            writes.push((full, out));
        }
    }

    if !dry_run && !writes.is_empty() {
        let backup = crate::repair::backup_pack(&dir)?;
        for (path, content) in writes {
            fs::write(&path, content)
                .map_err(|e| format!("Cannot write {}: {e}", path.display()))?;
        }
        report.backup = Some(backup);
        report.applied = true;
    }
    Ok(report)
}

// ---------------------------------------------------------------- rename texture

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RenameHit {
    pub file: String,
    pub line: usize,
    pub before: String,
    pub after: String,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct RenameReport {
    pub old_rel: String,
    pub new_rel: String,
    /// Reference hits (dry run preview); on apply, files whose content was rewritten.
    pub hits: Vec<RenameHit>,
    pub files_changed: usize,
    pub references_updated: usize,
    pub moved: Vec<String>,
    pub applied: bool,
    pub backup: Option<String>,
}

fn texture_ref_of(rel: &str) -> Option<(String, String)> {
    // assets/<ns>/textures/<path>.png -> (ns, <path>)
    let rest = rel.strip_prefix("assets/")?;
    let (ns, after) = rest.split_once("/textures/")?;
    let path = strip_suffix_ci(after, ".png");
    Some((ns.to_string(), path.to_string()))
}

fn normalize_pack_rel(input: &str) -> Result<String, String> {
    let rel = input.trim().replace('\\', "/");
    let rel = rel.trim_start_matches('/').to_string();
    if rel.is_empty() || rel.contains("..") || rel.contains(':') {
        return Err(format!("Invalid pack-relative path: {input}"));
    }
    Ok(rel)
}

/// Rename a texture inside the pack and update every JSON reference to it. `dry_run` previews.
pub fn rename_texture(
    pack_dir: &str,
    old_rel: &str,
    new_rel: &str,
    dry_run: bool,
) -> Result<RenameReport, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {dir}"));
    }
    let old_rel = normalize_pack_rel(old_rel)?;
    let new_rel = normalize_pack_rel(new_rel)?;
    let old_full = root.join(&old_rel);
    let new_full = root.join(&new_rel);
    if !old_full.is_file() {
        return Err(format!("Texture does not exist: {old_rel}"));
    }
    if old_rel.to_lowercase() == new_rel.to_lowercase() {
        return Err("The new name is the same as the old name.".into());
    }
    if new_full.exists() {
        return Err(format!("A file already exists at {new_rel}"));
    }

    let mut report = RenameReport {
        old_rel: old_rel.clone(),
        new_rel: new_rel.clone(),
        ..Default::default()
    };

    let pairs: Vec<(String, String)> = match (texture_ref_of(&old_rel), texture_ref_of(&new_rel)) {
        (Some((ns, old_ref)), Some((_, new_ref))) => {
            let mut p = vec![(format!("\"{ns}:{old_ref}\""), format!("\"{ns}:{new_ref}\""))];
            if ns == "minecraft" {
                p.push((format!("\"{old_ref}\""), format!("\"{new_ref}\"")));
            }
            p
        }
        _ => Vec::new(),
    };

    let mut writes: Vec<(PathBuf, String)> = Vec::new();
    if !pairs.is_empty() {
        let json_files: Vec<(String, PathBuf)> = text_files(root)
            .into_iter()
            .filter(|(_, p)| ext_of(p) == "json")
            .collect();
        for (rel, full) in json_files {
            let Ok(raw) = fs::read_to_string(&full) else { continue };
            let mut out = raw.clone();
            for (from, to) in &pairs {
                out = out.replace(from, to);
            }
            if out != raw {
                // line-level preview
                for (i, (a, b)) in raw.lines().zip(out.lines()).enumerate() {
                    if a != b {
                        report.hits.push(RenameHit {
                            file: rel.clone(),
                            line: i + 1,
                            before: snippet(a, 160),
                            after: snippet(b, 160),
                        });
                        report.references_updated += 1;
                    }
                }
                report.files_changed += 1;
                writes.push((full, out));
            }
        }
    }

    report.moved.push(format!("{old_rel} → {new_rel}"));
    if old_full.with_extension("png.mcmeta").is_file() {
        report
            .moved
            .push(format!("{old_rel}.mcmeta → {new_rel}.mcmeta"));
    }

    if !dry_run {
        let backup = crate::repair::backup_pack(&dir)?;
        for (path, content) in writes {
            fs::write(&path, content).map_err(|e| format!("Cannot write {}: {e}", path.display()))?;
        }
        if let Some(parent) = new_full.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Cannot create folder: {e}"))?;
        }
        fs::rename(&old_full, &new_full).map_err(|e| format!("Cannot rename texture: {e}"))?;
        let old_meta = PathBuf::from(format!("{}.mcmeta", old_full.display()));
        let new_meta = PathBuf::from(format!("{}.mcmeta", new_full.display()));
        if old_meta.is_file() {
            fs::rename(&old_meta, &new_meta).map_err(|e| format!("Cannot rename .mcmeta: {e}"))?;
        }
        report.backup = Some(backup);
        report.applied = true;
    }
    Ok(report)
}

/// Rename an arbitrary pack file (not only textures) without touching references.
pub fn rename_file(pack_dir: &str, old_rel: &str, new_rel: &str, dry_run: bool) -> Result<RenameReport, String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    let old_rel = normalize_pack_rel(old_rel)?;
    let new_rel = normalize_pack_rel(new_rel)?;
    let old_full = root.join(&old_rel);
    let new_full = root.join(&new_rel);
    if !old_full.is_file() {
        return Err(format!("File does not exist: {old_rel}"));
    }
    if old_rel == new_rel {
        return Err("The new name is the same as the old name.".into());
    }
    if new_full.exists() {
        return Err(format!("A file already exists at {new_rel}"));
    }
    let mut report = RenameReport {
        old_rel: old_rel.clone(),
        new_rel: new_rel.clone(),
        moved: vec![format!("{old_rel} → {new_rel}")],
        ..Default::default()
    };
    if !dry_run {
        report.backup = Some(crate::repair::backup_pack(&dir)?);
        if let Some(parent) = new_full.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Cannot create folder: {e}"))?;
        }
        fs::rename(&old_full, &new_full).map_err(|e| format!("Cannot rename file: {e}"))?;
        report.applied = true;
    }
    Ok(report)
}

/// Helper used by tests and the UI: list pack-relative texture paths.
pub fn list_pack_textures(pack_dir: &str) -> Vec<String> {
    let dir = fsutil::trimmed(pack_dir);
    let root = Path::new(&dir);
    fsutil::walk_files(root)
        .into_iter()
        .filter(|p| ext_of(p) == "png")
        .map(|p| fsutil::rel_forward(root, &p))
        .collect()
}
