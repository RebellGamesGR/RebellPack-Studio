//! Locating and launching Blockbench, plus opening files/folders/URLs in the OS shell.

use std::path::{Path, PathBuf};
use std::process::Command;

fn path_lookup(names: &[&str]) -> Option<PathBuf> {
    let paths = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&paths) {
        for name in names {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

/// Find Blockbench on PATH, in its usual install folders, or under LOCALAPPDATA/Programs.
pub fn find_blockbench() -> Option<String> {
    let exe_names: &[&str] = if cfg!(windows) {
        &["Blockbench.exe", "blockbench.exe"]
    } else {
        &["blockbench", "Blockbench"]
    };
    if let Some(p) = path_lookup(exe_names) {
        return Some(p.to_string_lossy().to_string());
    }

    let mut candidates: Vec<PathBuf> = Vec::new();
    if cfg!(windows) {
        candidates.push(PathBuf::from(r"C:\Program Files\Blockbench\Blockbench.exe"));
        candidates.push(PathBuf::from(
            r"C:\Program Files (x86)\Blockbench\Blockbench.exe",
        ));
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            let local = PathBuf::from(local);
            candidates.push(local.join("Programs").join("Blockbench").join("Blockbench.exe"));
            candidates.push(local.join("Programs").join("blockbench").join("Blockbench.exe"));
            // Shallow scan of LOCALAPPDATA/Programs for an app-folder install.
            let programs = local.join("Programs");
            if programs.is_dir() {
                if let Ok(rd) = std::fs::read_dir(&programs) {
                    for entry in rd.flatten() {
                        let p = entry.path().join("Blockbench.exe");
                        candidates.push(p);
                    }
                }
            }
        }
    } else if cfg!(target_os = "macos") {
        candidates.push(PathBuf::from("/Applications/Blockbench.app/Contents/MacOS/Blockbench"));
        if let Ok(home) = std::env::var("HOME") {
            candidates.push(PathBuf::from(home).join("Applications/Blockbench.app/Contents/MacOS/Blockbench"));
        }
    } else {
        candidates.push(PathBuf::from("/usr/bin/blockbench"));
        candidates.push(PathBuf::from("/usr/local/bin/blockbench"));
        candidates.push(PathBuf::from("/opt/Blockbench/blockbench"));
        candidates.push(PathBuf::from("/snap/bin/blockbench"));
        if let Ok(home) = std::env::var("HOME") {
            candidates.push(PathBuf::from(&home).join(".local/bin/blockbench"));
            candidates.push(PathBuf::from(&home).join(".local/share/flatpak/exports/bin/net.blockbench.Blockbench"));
            candidates.push(PathBuf::from(&home).join(".var/app/net.blockbench.Blockbench"));
        }
    }
    for p in candidates {
        if p.is_file() {
            return Some(p.to_string_lossy().to_string());
        }
    }
    None
}

/// Launch Blockbench and return the binary that was started. Errors if it is not installed.
pub fn launch_blockbench() -> Result<String, String> {
    let path = find_blockbench()
        .ok_or_else(|| "Blockbench was not found on this computer.".to_string())?;
    Command::new(&path)
        .spawn()
        .map_err(|e| format!("Could not launch Blockbench: {e}"))?;
    Ok(path)
}

/// Launch Blockbench opening a specific model file (Blockbench accepts a file path argument).
pub fn launch_blockbench_file(path: &str) -> Result<String, String> {
    let trimmed = crate::fsutil::trimmed(path);
    let p = Path::new(&trimmed);
    if !p.is_file() {
        return Err(format!("File does not exist: {trimmed}"));
    }
    let exe = find_blockbench().ok_or_else(|| "Blockbench was not found on this computer.".to_string())?;
    Command::new(&exe)
        .arg(p)
        .spawn()
        .map_err(|e| format!("Could not launch Blockbench: {e}"))?;
    Ok(exe)
}

/// Open a file or folder in the OS default app. `reveal` selects the item in Explorer/Finder.
pub fn open_path(path: &str, reveal: bool) -> Result<(), String> {
    let p = Path::new(path);
    if !p.exists() {
        return Err(format!("Path does not exist: {path}"));
    }
    if cfg!(windows) {
        let mut cmd = Command::new("explorer.exe");
        if reveal && p.is_file() {
            cmd.arg(format!("/select,\"{}\"", p.display()));
        } else {
            cmd.arg(p);
        }
        cmd.spawn()
            .map_err(|e| format!("Could not open in Explorer: {e}"))?;
    } else if cfg!(target_os = "macos") {
        let mut cmd = Command::new("open");
        if reveal && p.is_file() {
            cmd.arg("-R");
        }
        cmd.arg(p);
        cmd.spawn().map_err(|e| format!("Could not open: {e}"))?;
    } else {
        let target = if reveal && p.is_file() {
            p.parent().unwrap_or(p)
        } else {
            p
        };
        Command::new("xdg-open")
            .arg(target)
            .spawn()
            .map_err(|e| format!("Could not open: {e}"))?;
    }
    Ok(())
}

/// Open an http(s) link in the default browser.
pub fn open_url(url: &str) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Only http and https links can be opened.".into());
    }
    // Never hand a URL to a shell: reject whitespace/control characters and shell metacharacters.
    if url.chars().any(|c| c.is_control() || c.is_whitespace())
        || url.contains(['"', '\'', '`', '&', '|', '<', '>', '^'])
    {
        return Err("The link contains characters that are not allowed.".into());
    }
    if cfg!(windows) {
        // rundll32 speaks to the shell association directly — no cmd.exe parsing in between.
        Command::new("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", url])
            .spawn()
            .map_err(|e| format!("Could not open browser: {e}"))?;
    } else if cfg!(target_os = "macos") {
        Command::new("open").arg(url).spawn().map_err(|e| e.to_string())?;
    } else {
        Command::new("xdg-open").arg(url).spawn().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Open a file with the OS default application (no reveal).
pub fn open_file(path: &str) -> Result<(), String> {
    open_path(path, false)
}

/// Return the Blockbench download page URL (used by the UI).
pub const BLOCKBENCH_DOWNLOAD_URL: &str = "https://www.blockbench.net/downloads";
