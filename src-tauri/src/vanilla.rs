//! Vanilla library (v3): downloads the official Minecraft client jar from Mojang's public
//! endpoints into the app data folder, lists its `assets/minecraft` manifest and lets the user
//! browse vanilla assets and copy chosen ones into their own pack as overrides.

use serde::Serialize;
use std::fs;
use std::io::Read;
use std::path::PathBuf;
use std::time::Duration;

use crate::config;
use crate::data::target_paths;
use crate::pngutil;
use crate::ziputil;

pub const MC_VERSION: &str = "26.4.1";
const VERSION_MANIFEST_URL: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct VanillaStatus {
    pub available: bool,
    pub version: String,
    pub jar_path: String,
    pub size: u64,
}

pub fn jar_path() -> PathBuf {
    config::config_dir()
        .join("vanilla")
        .join(format!("client-{MC_VERSION}.jar"))
}

pub fn status() -> VanillaStatus {
    let p = jar_path();
    let size = fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
    VanillaStatus {
        available: size > 1_000_000,
        version: MC_VERSION.to_string(),
        jar_path: p.to_string_lossy().to_string(),
        size,
    }
}

fn http_get_bytes(url: &str) -> Result<Vec<u8>, String> {
    let resp = ureq::get(url)
        .timeout(Duration::from_secs(180))
        .call()
        .map_err(|e| format!("Download failed ({url}): {e}"))?;
    let mut buf = Vec::new();
    resp.into_reader()
        .read_to_end(&mut buf)
        .map_err(|e| format!("Download interrupted: {e}"))?;
    Ok(buf)
}

/// Resolve the client jar URL for `MC_VERSION` from Mojang's version manifest.
pub fn resolve_client_url() -> Result<String, String> {
    let manifest_bytes = http_get_bytes(VERSION_MANIFEST_URL)?;
    let manifest: serde_json::Value =
        serde_json::from_slice(&manifest_bytes).map_err(|e| format!("Bad version manifest: {e}"))?;
    let versions = manifest
        .get("versions")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "Version manifest has no versions list.".to_string())?;
    let entry = versions
        .iter()
        .find(|v| v.get("id").and_then(|i| i.as_str()) == Some(MC_VERSION))
        .ok_or_else(|| format!("Minecraft {MC_VERSION} is not listed in Mojang's version manifest."))?;
    let meta_url = entry
        .get("url")
        .and_then(|u| u.as_str())
        .ok_or_else(|| "Version entry has no metadata URL.".to_string())?;
    let meta: serde_json::Value =
        serde_json::from_slice(&http_get_bytes(meta_url)?).map_err(|e| format!("Bad version metadata: {e}"))?;
    let client_url = meta
        .get("downloads")
        .and_then(|d| d.get("client"))
        .and_then(|c| c.get("url"))
        .and_then(|u| u.as_str())
        .ok_or_else(|| "Version metadata has no client download.".to_string())?;
    Ok(client_url.to_string())
}

/// Download the vanilla client jar (about 40 MB) into the app data folder.
pub fn download() -> Result<VanillaStatus, String> {
    let dest = jar_path();
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Cannot create folder: {e}"))?;
    }
    let url = resolve_client_url()?;
    let bytes = http_get_bytes(&url)?;
    if bytes.len() < 1_000_000 {
        return Err("Downloaded client jar is unexpectedly small.".into());
    }
    let tmp = dest.with_extension("jar.part");
    fs::write(&tmp, &bytes).map_err(|e| format!("Cannot write jar: {e}"))?;
    fs::rename(&tmp, &dest).map_err(|e| format!("Cannot move jar into place: {e}"))?;
    Ok(status())
}

/// Every `assets/minecraft/**` file path of the official client (from the embedded manifest),
/// optionally filtered by a case-insensitive substring.
pub fn assets(filter: &str) -> Vec<String> {
    let needle = filter.trim().to_lowercase();
    let mut list: Vec<String> = target_paths()
        .iter()
        .filter(|p| needle.is_empty() || p.to_lowercase().contains(&needle))
        .cloned()
        .collect();
    list.sort();
    list
}

/// Base64 contents of one file from the client jar.
pub fn asset_b64(entry: &str) -> Result<String, String> {
    let p = jar_path();
    if !p.is_file() {
        return Err("Vanilla library is not downloaded yet.".into());
    }
    let bytes = ziputil::read_entry(&p, entry)?;
    Ok(pngutil::to_base64(&bytes))
}

/// Copy vanilla files (exact manifest paths) from the client jar into the pack folder.
pub fn override_assets(pack_dir: &str, paths: &[String]) -> Result<Vec<String>, String> {
    let root = PathBuf::from(crate::fsutil::trimmed(pack_dir));
    if !root.is_dir() {
        return Err(format!("Pack folder does not exist: {pack_dir}"));
    }
    let p = jar_path();
    if !p.is_file() {
        return Err("Vanilla library is not downloaded yet.".into());
    }
    let manifest = target_paths();
    let mut copied = Vec::new();
    for entry in paths {
        let entry = entry.trim();
        if !manifest.contains(entry) {
            return Err(format!("Not a vanilla asset: {entry}"));
        }
        let bytes = ziputil::read_entry(&p, entry)?;
        let dst = root.join(entry);
        if let Some(parent) = dst.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Cannot create folder: {e}"))?;
        }
        fs::write(&dst, &bytes).map_err(|e| format!("Cannot write {entry}: {e}"))?;
        copied.push(entry.to_string());
    }
    Ok(copied)
}

/// Copy a vanilla asset and its `.mcmeta` sidecar when the jar ships one.
pub fn override_with_sidecar(pack_dir: &str, entry: &str) -> Result<Vec<String>, String> {
    let mut done = override_assets(pack_dir, &[entry.to_string()])?;
    let meta = format!("{entry}.mcmeta");
    if target_paths().contains(&meta) {
        if let Ok(v) = override_assets(pack_dir, &[meta]) {
            done.extend(v);
        }
    }
    Ok(done)
}
