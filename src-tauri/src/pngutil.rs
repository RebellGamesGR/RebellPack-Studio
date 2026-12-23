//! PNG helpers: header-only dimension reads, full decode verification, RGBA8 decode/encode,
//! nearest-neighbour resize and base64 data URLs.

use base64::Engine;
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::Path;

pub const PNG_SIG: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];

/// Read width/height straight out of the IHDR chunk (bytes 16..24) without decoding pixels.
pub fn header_dims(bytes: &[u8]) -> Option<(u32, u32)> {
    if bytes.len() < 24 || bytes[..8] != PNG_SIG || &bytes[12..16] != b"IHDR" {
        return None;
    }
    let w = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
    let h = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
    if w == 0 || h == 0 {
        None
    } else {
        Some((w, h))
    }
}

/// Dimensions from the file header only. Cheap; reports "not a PNG" for truncated/garbage files.
pub fn file_dims(path: &Path) -> Result<(u32, u32), String> {
    let mut f = File::open(path).map_err(|e| e.to_string())?;
    let mut buf = [0u8; 24];
    f.read_exact(&mut buf).map_err(|e| e.to_string())?;
    header_dims(&buf).ok_or_else(|| "not a PNG file".to_string())
}

/// Fully decode the PNG to prove it is intact (mirrors PIL's `Image.verify()`).
pub fn verify(path: &Path) -> Result<(u32, u32), String> {
    let file = File::open(path).map_err(|e| e.to_string())?;
    let decoder = png::Decoder::new(BufReader::new(file));
    let mut reader = decoder.read_info().map_err(|e| e.to_string())?;
    let size = reader
        .output_buffer_size()
        .ok_or_else(|| "image is too large".to_string())?;
    let mut buf = vec![0u8; size];
    let info = reader.next_frame(&mut buf).map_err(|e| e.to_string())?;
    Ok((info.width, info.height))
}

/// Decode any PNG (palette, grayscale, RGB, RGBA, 16-bit) into an RGBA8 buffer.
pub fn decode_rgba(path: &Path) -> Result<(u32, u32, Vec<u8>), String> {
    let file = File::open(path).map_err(|e| e.to_string())?;
    let mut decoder = png::Decoder::new(BufReader::new(file));
    decoder.set_transformations(png::Transformations::normalize_to_color8());
    let mut reader = decoder.read_info().map_err(|e| e.to_string())?;
    let size = reader
        .output_buffer_size()
        .ok_or_else(|| "image is too large".to_string())?;
    let mut buf = vec![0u8; size];
    let info = reader.next_frame(&mut buf).map_err(|e| e.to_string())?;
    let (color, depth) = reader.output_color_type();
    if depth != png::BitDepth::Eight {
        return Err(format!("unsupported bit depth: {depth:?}"));
    }
    let pixel_bytes = info.line_size * info.height as usize;
    let src = &buf[..pixel_bytes.min(buf.len())];
    let n = (info.width as usize) * (info.height as usize);
    let mut out = Vec::with_capacity(n * 4);
    match color {
        png::ColorType::Rgba => {
            if src.len() < n * 4 {
                return Err("truncated pixel data".into());
            }
            out.extend_from_slice(&src[..n * 4]);
        }
        png::ColorType::Rgb => {
            if src.len() < n * 3 {
                return Err("truncated pixel data".into());
            }
            for px in src[..n * 3].chunks_exact(3) {
                out.extend_from_slice(&[px[0], px[1], px[2], 255]);
            }
        }
        png::ColorType::Grayscale => {
            if src.len() < n {
                return Err("truncated pixel data".into());
            }
            for &g in &src[..n] {
                out.extend_from_slice(&[g, g, g, 255]);
            }
        }
        png::ColorType::GrayscaleAlpha => {
            if src.len() < n * 2 {
                return Err("truncated pixel data".into());
            }
            for px in src[..n * 2].chunks_exact(2) {
                out.extend_from_slice(&[px[0], px[0], px[0], px[1]]);
            }
        }
        other => return Err(format!("unsupported colour type: {other:?}")),
    }
    Ok((info.width, info.height, out))
}

/// Write RGBA8 pixels as an 8-bit RGBA PNG, creating parent folders as needed.
pub fn write_rgba_png(path: &Path, width: u32, height: u32, rgba: &[u8]) -> Result<(), String> {
    let expected = (width as usize) * (height as usize) * 4;
    if rgba.len() != expected {
        return Err(format!(
            "pixel buffer is {} bytes, expected {} for {}x{}",
            rgba.len(),
            expected,
            width,
            height
        ));
    }
    if width == 0 || height == 0 {
        return Err("image dimensions must be positive".into());
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("cannot create folder: {e}"))?;
    }
    let file = File::create(path).map_err(|e| format!("cannot create file: {e}"))?;
    let mut encoder = png::Encoder::new(std::io::BufWriter::new(file), width, height);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    let mut writer = encoder.write_header().map_err(|e| e.to_string())?;
    writer.write_image_data(rgba).map_err(|e| e.to_string())?;
    writer.finish().map_err(|e| e.to_string())?;
    Ok(())
}

/// Nearest-neighbour resize (like PIL `Image.NEAREST`), preserving the pixel-art look.
pub fn resize_nearest(src: &Path, dst: &Path, factor: f64) -> Result<(u32, u32), String> {
    let (w, h, pixels) = decode_rgba(src)?;
    let nw = ((w as f64 * factor).round() as i64).max(1) as u32;
    let nh = ((h as f64 * factor).round() as i64).max(1) as u32;
    let mut out = vec![0u8; (nw as usize) * (nh as usize) * 4];
    for y in 0..nh {
        let sy = ((y as f64 * h as f64) / nh as f64).floor().min((h - 1) as f64) as usize;
        for x in 0..nw {
            let sx = ((x as f64 * w as f64) / nw as f64).floor().min((w - 1) as f64) as usize;
            let s = (sy * w as usize + sx) * 4;
            let d = (y as usize * nw as usize + x as usize) * 4;
            out[d..d + 4].copy_from_slice(&pixels[s..s + 4]);
        }
    }
    write_rgba_png(dst, nw, nh, &out)?;
    Ok((nw, nh))
}

pub fn to_base64(bytes: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

pub fn from_base64(text: &str) -> Result<Vec<u8>, String> {
    base64::engine::general_purpose::STANDARD
        .decode(text)
        .map_err(|e| format!("invalid base64 data: {e}"))
}
