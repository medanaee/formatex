#![allow(dead_code)]

use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;
use xz2::read::XzDecoder;

pub const FOOTER_MAGIC: &[u8; 8] = b"FMTXPKG1";
pub const FOOTER_SIZE: usize = 96;

#[derive(Debug, Clone)]
pub struct PayloadMeta {
    pub stub_size: u64,
    pub compressed_size: u64,
    pub original_size: u64,
    pub sha256: [u8; 32],
    pub version: String,
}

#[allow(dead_code)]
impl PayloadMeta {
    pub fn to_bytes(&self) -> [u8; FOOTER_SIZE] {
        let mut buf = [0u8; FOOTER_SIZE];
        buf[0..8].copy_from_slice(&self.stub_size.to_le_bytes());
        buf[8..16].copy_from_slice(&self.compressed_size.to_le_bytes());
        buf[16..24].copy_from_slice(&self.original_size.to_le_bytes());
        buf[24..56].copy_from_slice(&self.sha256);
        let ver_bytes = self.version.as_bytes();
        let len = ver_bytes.len().min(32);
        buf[56..56 + len].copy_from_slice(&ver_bytes[..len]);
        buf[88..96].copy_from_slice(FOOTER_MAGIC);
        buf
    }

    pub fn from_bytes(buf: &[u8; FOOTER_SIZE]) -> Option<Self> {
        if &buf[88..96] != FOOTER_MAGIC {
            return None;
        }
        let stub_size = u64::from_le_bytes(buf[0..8].try_into().ok()?);
        let compressed_size = u64::from_le_bytes(buf[8..16].try_into().ok()?);
        let original_size = u64::from_le_bytes(buf[16..24].try_into().ok()?);
        let mut sha256 = [0u8; 32];
        sha256.copy_from_slice(&buf[24..56]);
        let ver_end = buf[56..88].iter().position(|&b| b == 0).unwrap_or(32);
        let version = String::from_utf8_lossy(&buf[56..56 + ver_end]).to_string();
        Some(Self {
            stub_size,
            compressed_size,
            original_size,
            sha256,
            version,
        })
    }
}

/// Reads payload metadata from the end of `exe_path`, if present.
pub fn read_payload_meta(exe_path: &Path) -> io::Result<Option<PayloadMeta>> {
    let mut file = File::open(exe_path)?;
    let total_len = file.metadata()?.len();
    if total_len < FOOTER_SIZE as u64 {
        return Ok(None);
    }
    file.seek(SeekFrom::End(-(FOOTER_SIZE as i64)))?;
    let mut buf = [0u8; FOOTER_SIZE];
    file.read_exact(&mut buf)?;
    let Some(meta) = PayloadMeta::from_bytes(&buf) else {
        return Ok(None);
    };
    if meta.stub_size + meta.compressed_size + FOOTER_SIZE as u64 != total_len {
        return Ok(None);
    }
    Ok(Some(meta))
}

/// Extracts and verifies the embedded LZMA2-compressed `formatex.exe` to `dest_path`,
/// calling `on_progress(written_bytes, total_bytes)` frequently.
pub fn extract_payload<F>(
    exe_path: &Path,
    meta: &PayloadMeta,
    dest_path: &Path,
    mut on_progress: F,
) -> io::Result<()>
where
    F: FnMut(u64, u64),
{
    let mut src = File::open(exe_path)?;
    src.seek(SeekFrom::Start(meta.stub_size))?;
    let limited = src.take(meta.compressed_size);
    let mut decoder = XzDecoder::new(limited);

    let mut out = File::create(dest_path)?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    let mut written: u64 = 0;

    loop {
        let n = decoder.read(&mut buf)?;
        if n == 0 {
            break;
        }
        out.write_all(&buf[..n])?;
        hasher.update(&buf[..n]);
        written += n as u64;
        on_progress(written, meta.original_size);
    }
    out.flush()?;

    let digest: [u8; 32] = hasher.finalize().into();
    if digest != meta.sha256 {
        let _ = std::fs::remove_file(dest_path);
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "SHA-256 verification failed: installer payload may be corrupted",
        ));
    }
    Ok(())
}

/// Copies only the lightweight installer executable stub (without the embedded app payload)
/// to `dest_path` so it serves as a ~4 MB `uninstall.exe`.
pub fn copy_stub_only(exe_path: &Path, stub_size: u64, dest_path: &Path) -> io::Result<()> {
    let src = File::open(exe_path)?;
    let mut limited = src.take(stub_size);
    let mut out = File::create(dest_path)?;
    io::copy(&mut limited, &mut out)?;
    out.flush()?;
    Ok(())
}
