//! Formatex Component Marketplace client: fetches `index.json`, optional package READMEs,
//! and installs validated package bundles globally (`<app data>/components/<name>`) or
//! locally into a project (`<project>/extras/<name>`).

use std::collections::BTreeMap;
use std::fs;
use std::sync::Arc;
use std::time::Duration;

use serde::Deserialize;
use tauri::State;

use crate::compile::{Engine, project_dir};
use crate::components::{CheckOutput, check_library, valid_name, valid_prefix};

pub const DEFAULT_REGISTRY_URL: &str = "https://formatex-marketplace.medanaee.workers.dev";
const TIMEOUT: Duration = Duration::from_secs(12);
const ALLOWED_EXTS: [&str; 7] = [".toml", ".json", ".typ", ".tsx", ".css", ".md", ".svg"];

#[derive(Deserialize)]
struct PackageBundle {
    name: String,
    #[allow(dead_code)]
    version: String,
    files: BTreeMap<String, String>,
}

fn base_url(registry_url: Option<String>) -> Result<String, String> {
    let raw = registry_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_REGISTRY_URL);
    if !raw.starts_with("https://") && !raw.starts_with("http://127.0.0.1") && !raw.starts_with("http://localhost") {
        return Err("Marketplace URL must use https:// (or localhost for local development)".into());
    }
    Ok(raw.trim_end_matches('/').to_string())
}

fn fetch_text(url: &str) -> Result<String, String> {
    let agent = ureq::AgentBuilder::new().timeout(TIMEOUT).build();
    let response = agent.get(url).call().map_err(|e| format!("Failed to reach marketplace ({url}): {e}"))?;
    response.into_string().map_err(|e| format!("Failed to read marketplace response: {e}"))
}

fn valid_bundle_filename(file: &str) -> bool {
    if file.is_empty() || file.contains("..") || file.contains('/') || file.contains('\\') || file.contains(':') {
        return false;
    }
    ALLOWED_EXTS.iter().any(|ext| file.ends_with(ext))
}

fn fetch_bundle(registry_url: Option<String>, name: &str) -> Result<PackageBundle, String> {
    if !valid_name(name) {
        return Err(format!("Invalid component name {name:?}"));
    }
    let url = format!("{}/packages/{name}.json", base_url(registry_url)?);
    let text = fetch_text(&url)?;
    let bundle: PackageBundle = serde_json::from_str(&text).map_err(|e| format!("Invalid marketplace package JSON: {e}"))?;
    if bundle.name != name {
        return Err(format!("Package name mismatch: expected {name:?}, got {:?}", bundle.name));
    }
    if !bundle.files.contains_key("manifest.toml") || !bundle.files.contains_key("schema.json") {
        return Err("Marketplace package is missing manifest.toml or schema.json".into());
    }
    for file in bundle.files.keys() {
        if !valid_bundle_filename(file) {
            return Err(format!("Unsafe filename in package bundle: {file:?}"));
        }
    }
    Ok(bundle)
}

#[tauri::command]
pub async fn marketplace_index(registry_url: Option<String>) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let url = format!("{}/index.json", base_url(registry_url)?);
        let text = fetch_text(&url)?;
        serde_json::from_str(&text).map_err(|e| format!("Invalid marketplace index JSON: {e}"))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn marketplace_readme(registry_url: Option<String>, path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !path.starts_with("/readmes/") || path.contains("..") {
            return Err("Invalid readme path".into());
        }
        let url = format!("{}{path}", base_url(registry_url)?);
        fetch_text(&url)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn marketplace_install_global(
    engine: State<'_, Arc<Engine>>,
    registry_url: Option<String>,
    name: String,
    prefix: Option<String>,
) -> Result<CheckOutput, String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let pfx = prefix.as_deref().unwrap_or("").trim();
        if !pfx.is_empty() {
            valid_prefix(pfx, false)?;
        }
        let bundle = fetch_bundle(registry_url, &name)?;
        engine.components.install_store_package(&name, &bundle.files, pfx)?;
        Ok(check_library(&engine))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn marketplace_install_project(
    engine: State<'_, Arc<Engine>>,
    registry_url: Option<String>,
    project_id: String,
    name: String,
) -> Result<String, String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let bundle = fetch_bundle(registry_url, &name)?;
        let root = project_dir(&engine, &project_id)?;
        let rel = format!("extras/{name}");
        let dest = root.join("extras").join(&name);
        fs::create_dir_all(&dest).map_err(|e| e.to_string())?;
        for (file, content) in &bundle.files {
            fs::write(dest.join(file), content).map_err(|e| e.to_string())?;
        }
        Ok(rel)
    })
    .await
    .map_err(|e| e.to_string())?
}
