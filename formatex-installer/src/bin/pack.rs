use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::{self, Read, Write};
use std::path::PathBuf;
use xz2::stream::{Check, Filters, LzmaOptions, Stream};
use xz2::write::XzEncoder;

#[path = "../payload.rs"]
mod payload;

use payload::PayloadMeta;

fn main() -> io::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    let mut installer_path: Option<PathBuf> = None;
    let mut app_path: Option<PathBuf> = None;
    let mut version: Option<String> = None;
    let mut out_path: Option<PathBuf> = None;

    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--installer" => {
                i += 1;
                installer_path = args.get(i).map(PathBuf::from);
            }
            "--app" => {
                i += 1;
                app_path = args.get(i).map(PathBuf::from);
            }
            "--version" => {
                i += 1;
                version = args.get(i).cloned();
            }
            "--out" => {
                i += 1;
                out_path = args.get(i).map(PathBuf::from);
            }
            other => {
                eprintln!("Unknown argument: {other}");
                std::process::exit(1);
            }
        }
        i += 1;
    }

    let installer_path = installer_path.expect("Missing --installer <path>");
    let app_path = app_path.expect("Missing --app <path>");
    let version = version.expect("Missing --version <semver>");
    let out_path = out_path.expect("Missing --out <path>");

    println!("Packing Formatex v{version}...");
    let stub_bytes = std::fs::read(&installer_path)?;
    let stub_size = stub_bytes.len() as u64;

    let mut app_file = File::open(&app_path)?;
    let original_size = app_file.metadata()?.len();

    println!(
        "Compressing {} ({:.2} MB) with LZMA2 preset 9 extreme + x86 BCJ filter...",
        app_path.display(),
        original_size as f64 / (1024.0 * 1024.0)
    );

    // Maximum compression for x86_64 PE executable: x86 BCJ filter + LZMA2 preset 9 extreme (bit 31)
    let mut filters = Filters::new();
    filters.x86();
    let lzma_opts = LzmaOptions::new_preset(9 | (1 << 31))
        .expect("Failed to create LZMA2 preset 9 extreme options");
    filters.lzma2(&lzma_opts);

    let stream = Stream::new_stream_encoder(&filters, Check::Crc64)
        .expect("Failed to create XZ stream encoder");
    let mut encoder = XzEncoder::new_stream(Vec::new(), stream);

    let mut hasher = Sha256::new();
    let mut buf = [0u8; 128 * 1024];
    loop {
        let n = app_file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        encoder.write_all(&buf[..n])?;
    }
    let compressed = encoder.finish()?;
    let compressed_size = compressed.len() as u64;
    let sha256: [u8; 32] = hasher.finalize().into();

    if let Some(parent) = out_path.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)?;
        }
    }

    let meta = PayloadMeta {
        stub_size,
        compressed_size,
        original_size,
        sha256,
        version: version.clone(),
    };

    let mut out = File::create(&out_path)?;
    out.write_all(&stub_bytes)?;
    out.write_all(&compressed)?;
    out.write_all(&meta.to_bytes())?;
    out.flush()?;

    let final_size = stub_size + compressed_size + payload::FOOTER_SIZE as u64;
    println!(
        "Done: {} -> {:.2} MB (stub {:.2} MB + payload {:.2} MB, ratio {:.1}%)",
        out_path.display(),
        final_size as f64 / (1024.0 * 1024.0),
        stub_size as f64 / (1024.0 * 1024.0),
        compressed_size as f64 / (1024.0 * 1024.0),
        (compressed_size as f64 / original_size as f64) * 100.0
    );

    Ok(())
}
