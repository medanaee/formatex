//! Six-file component packages, their JSON contracts and the generated native registry.
//! Built-ins and user overrides share components/<name>/{manifest.toml,schema.json,docs.json,
//! typst.typ,html.tsx,html.css}. manifest.json beside the user folders records origins and
//! disabled packages. Core preparation reads a data-only catalog; PDF loads Typst code.

use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, RwLock};

use regex::Regex;
use serde::{Deserialize, Serialize};
use tauri::State;
use typst::foundations::Label;
use typst::introspection::{Introspector, MetadataElem};
use typst::utils::PicoStr;
use typst_layout::PagedDocument;

use crate::compile::{Diagnostic, Engine, convert_all};
use crate::engine;
use crate::themes::{self, UserTheme};
use crate::world::ProjectWorld;

const DEFAULT_CONFIG: &str = include_str!("../../engine/config.toml");
const COMPONENT_FILES: [&str; 6] = ["manifest.toml", "schema.json", "docs.json", "typst.typ", "html.tsx", "html.css"];

#[derive(Default, Serialize, Deserialize)]
struct Manifest {
    #[serde(default)]
    disabled: BTreeSet<String>,
    /// Where a component came from: "user" or "store". Built-ins are not listed.
    #[serde(default)]
    origins: BTreeMap<String, String>,
    /// Optional per-package tag prefix (e.g. "ui-" -> <ui-card>). "f-" is reserved for Formatex built-ins.
    #[serde(default)]
    prefixes: BTreeMap<String, String>,
    /// Content hashes of the last seeded built-in packages: unmodified built-ins auto-update on app upgrade.
    #[serde(default)]
    seeded_hashes: BTreeMap<String, String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ComponentInfo {
    /// Unique package identifier declared in manifest.toml (required, e.g. "formatex-alert").
    pub id: String,
    pub name: String,
    /// Package version declared in manifest.toml (required, e.g. "1.0.0").
    pub version: String,
    /// "builtin", "user" or "store"
    pub origin: String,
    /// A built-in whose files on disk differ from the bundled version.
    pub modified: bool,
    pub enabled: bool,
    pub tags: Vec<String>,
    /// Whether this component is interactive (HTML-side JS/client behavior).
    pub interactive: bool,
    /// Whether this component provides a Typst/PDF backend.
    pub has_typ: bool,
    /// Whether this component provides an HTML backend.
    pub has_html: bool,
    /// Optional author from manifest.toml.
    pub author: Option<String>,
    /// Optional short description from manifest.toml.
    pub description: Option<String>,
    /// Optional license from manifest.toml.
    pub license: Option<String>,
    /// Optional categories from manifest.toml.
    pub categories: Vec<String>,
    /// Optional tag prefix assigned to this package (e.g. "ui-").
    pub prefix: Option<String>,
    /// Optional README file path declared in manifest.toml (e.g. "README.md").
    pub readme: Option<String>,
    /// Optional icon file path declared in manifest.toml (e.g. "icon.svg").
    pub icon: Option<String>,
    /// Data URL (`data:image/svg+xml;base64,...` or `data:image/png;base64,...`) for the component's icon, when present.
    pub icon_data: Option<String>,
    /// Why the component is left out of the registry (missing `-tags`, a tag declared twice, ...).
    pub problem: Option<String>,
}

#[derive(Default)]
struct LibState {
    registry: String,
    catalog: String,
    /// `src/themes.typ` as the engine sees it: the built-in themes and the user's.
    themes_typ: String,
    infos: Vec<ComponentInfo>,
}

pub struct ComponentLibrary {
    dir: PathBuf,
    /// The user's themes (`<app data>/themes.json`, next to the components folder).
    themes_path: PathBuf,
    themes: RwLock<BTreeMap<String, UserTheme>>,
    state: RwLock<LibState>,
    schema: Mutex<Option<Arc<serde_json::Value>>>,
    /// Checks compile the whole registry: one at a time.
    check: Mutex<()>,
    /// Grows with every reload: a kept world built on an older library is rebuilt.
    generation: AtomicU64,
}

// ----- reading a component's source -----

struct Parsed {
    has_tags: bool,
    rules: bool,
    scope: bool,
    schema: bool,
    /// `<name>-docs`: what the component is for, in both languages, and an example (the skill generator reads it).
    docs: bool,
    interactive: bool,
    order: i32,
    tags: Vec<String>,
}

/// What a component file declares, found the way the engine's generator does: by its `#let <name>-...` lines.
fn parse(name: &str, text: &str) -> Parsed {
    let esc = regex::escape(name);
    let has = |suffix: &str| Regex::new(&format!(r"(?m)^#let\s+{esc}-{suffix}")).unwrap().is_match(text);
    let order = Regex::new(r"(?m)^//\s*rules-order:\s*(-?\d+)")
        .unwrap()
        .captures(text)
        .and_then(|c| c[1].parse().ok())
        .unwrap_or(100);

    // The tag names: keys at the indentation of the first key, between `#let <name>-tags = (` and the `)` in column 0
    let mut tags = Vec::new();
    let start = Regex::new(&format!(r"^#let\s+{esc}-tags\s*=")).unwrap();
    let key = Regex::new(r#"^(\s+)"?([A-Za-z][\w-]*)"?\s*:\s*\S"#).unwrap();
    let lines: Vec<&str> = text.lines().collect();
    if let Some(index) = lines.iter().position(|line| start.is_match(line)) {
        let empty = lines[index].trim_end().ends_with("(:)");
        let mut indent: Option<usize> = None;
        for line in lines.iter().skip(index + 1) {
            if empty || line.starts_with(')') {
                break;
            }
            if let Some(found) = key.captures(line) {
                let width = found[1].len();
                if *indent.get_or_insert(width) == width {
                    tags.push(found[2].to_string());
                }
            }
        }
    }

    Parsed {
        has_tags: has("tags\\s*="),
        rules: has("rules\\b"),
        scope: has("scope\\b"),
        schema: has("schema\\s*="),
        docs: has("docs\\s*="),
        interactive: false,
        order,
        tags,
    }
}

/// A component name: lowercase letters, digits and `-`, starting with a letter. Not `_registry`.
pub fn valid_name(name: &str) -> bool {
    Regex::new(r"^[a-z][a-z0-9-]{0,39}$").unwrap().is_match(name)
}

/// Validates a package's mandatory `prefix` field in manifest.toml.
/// Empty `""` is reserved for Formatex built-in/verified components (gives priority on bare tags);
/// third-party/user components must declare a non-empty lowercase English prefix (e.g. `"ui"` -> `<ui:card>`).
pub fn valid_prefix(prefix: &str, allows_empty: bool) -> Result<(), String> {
    if prefix.is_empty() {
        if allows_empty {
            return Ok(());
        }
        return Err("Empty prefix \"\" is reserved for Formatex built-in components; declare a non-empty prefix (e.g. prefix = \"ui\")".into());
    }
    if !Regex::new(r"^[a-z][a-z0-9-]{0,15}$").unwrap().is_match(prefix) {
        return Err("Prefix must start with a lowercase letter and contain only lowercase letters, digits or '-' (e.g. \"ui\")".into());
    }
    Ok(())
}

/// Deterministic FNV-1a 64-bit hash over a package's known files (used to detect user edits vs unmodified built-ins).
fn fnv1a_package(files: &[(&str, &[u8])]) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for (name, bytes) in files {
        for &b in name.as_bytes() {
            hash ^= b as u64;
            hash = hash.wrapping_mul(0x100000001b3);
        }
        hash ^= 0xff;
        hash = hash.wrapping_mul(0x100000001b3);
        for &b in *bytes {
            hash ^= b as u64;
            hash = hash.wrapping_mul(0x100000001b3);
        }
        hash ^= 0xfe;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

fn builtin_package_files(name: &str) -> Vec<(&'static str, &'static [u8])> {
    COMPONENT_FILES
        .iter()
        .filter_map(|&file| engine::file(&format!("components/{name}/{file}")).map(|bytes| (file, bytes)))
        .collect()
}

fn builtin_package_hash(name: &str) -> String {
    let files = builtin_package_files(name);
    fnv1a_package(&files)
}

fn disk_package_hash(pkg_dir: &std::path::Path) -> Option<String> {
    if !pkg_dir.is_dir() {
        return None;
    }
    let mut owned: Vec<(&'static str, Vec<u8>)> = Vec::new();
    for &file in &COMPONENT_FILES {
        if let Ok(bytes) = fs::read(pkg_dir.join(file)) {
            owned.push((file, bytes));
        }
    }
    if owned.is_empty() {
        return None;
    }
    let refs: Vec<(&str, &[u8])> = owned.iter().map(|(f, b)| (*f, b.as_slice())).collect();
    Some(fnv1a_package(&refs))
}

fn safe_relative_asset(value: Option<&toml::Value>) -> Option<String> {
    let s = value.and_then(toml::Value::as_str)?.trim();
    if s.is_empty() || s.contains("..") || s.contains('/') || s.contains('\\') || s.contains(':') {
        return None;
    }
    Some(s.to_string())
}

/// Accepts either a safe relative image filename (e.g. `"icon.svg"`) or a Lucide icon name
/// (e.g. `"terminal"`, `"triangle-alert"`, `"lucide:terminal"`).
fn parse_icon_spec(value: Option<&toml::Value>) -> Option<String> {
    let s = value.and_then(toml::Value::as_str)?.trim();
    if s.is_empty() || s.contains("..") || s.contains('/') || s.contains('\\') {
        return None;
    }
    if let Some(rest) = s.strip_prefix("lucide:") {
        let name = rest.trim();
        if !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            return Some(name.to_string());
        }
        return None;
    }
    if s.contains(':') {
        return None;
    }
    Some(s.to_string())
}

fn read_icon_data_url(pkg_dir: &std::path::Path, name: &str, icon: &str) -> Option<String> {
    use base64::Engine as _;
    let mime = if icon.ends_with(".svg") {
        "image/svg+xml"
    } else if icon.ends_with(".png") {
        "image/png"
    } else if icon.ends_with(".webp") {
        "image/webp"
    } else if icon.ends_with(".jpg") || icon.ends_with(".jpeg") {
        "image/jpeg"
    } else {
        return None;
    };
    let bytes = fs::read(pkg_dir.join(icon))
        .ok()
        .or_else(|| engine::file(&format!("components/{name}/{icon}")).map(|b| b.to_vec()))?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    Some(format!("data:{mime};base64,{encoded}"))
}

const DIR_CORE: &str = "core";
const DIR_MARKETPLACE: &str = "marketplace";
const DIR_CUSTOM: &str = "custom";

struct Entry {
    name: String,
    prefix: Option<String>,
    parsed: Parsed,
}

/// The text of `components/_registry.typ` for the components given, and ambiguous bare-tag traps when multiple prefixed packages collide.
fn generate_registry(entries: &[Entry], ambiguous: &BTreeMap<String, Vec<String>>) -> String {
    let mut out = String::from("#import \"/components/_catalog.typ\": *\n#let _pfx-tags(t, s, p) = t + t.pairs().filter(((k, _)) => not s.at(k, default: (:)).at(\"scoped\", default: false)).map(((k, v)) => (p + \":\" + k, v)).to-dict()\n");
    if !ambiguous.is_empty() {
        out += "#import \"/src/core.typ\": at-of\n";
    }
    for entry in entries.iter().filter(|entry| entry.parsed.has_tags) {
        let mut names = vec![format!("{}-tags", entry.name)];
        if entry.parsed.rules { names.push(format!("{}-rules", entry.name)); }
        if entry.parsed.scope { names.push(format!("{}-scope", entry.name)); }
        out += &format!("#import \"/components/{}/typst.typ\": {}\n", entry.name, names.join(", "));
    }
    out += "#import \"/src/lib/schema.typ\": wrap-tags\n";
    let join = |parts: Vec<String>| std::iter::once("(:)".to_string()).chain(parts).collect::<Vec<_>>().join(" + ");
    // Merge prefixed packages first, then empty-prefix (Formatex) packages last so Formatex wins on bare tags.
    let mut raw_parts: Vec<String> = entries
        .iter()
        .filter(|e| e.parsed.has_tags && e.prefix.is_some())
        .map(|e| format!("_pfx-tags({}-tags, json(\"/components/{}/schema.json\"), {:?})", e.name, e.name, e.prefix.as_deref().unwrap()))
        .chain(
            entries
                .iter()
                .filter(|e| e.parsed.has_tags && e.prefix.is_none())
                .map(|e| format!("{}-tags", e.name)),
        )
        .collect();
    if !ambiguous.is_empty() {
        let traps: Vec<String> = ambiguous
            .iter()
            .map(|(tag, prefixes)| {
                let choices = prefixes.iter().map(|p| format!("<{p}:{tag}>")).collect::<Vec<_>>().join(" or ");
                let msg = format!("Ambiguous tag <{tag}>: specify a prefix ({choices})");
                format!("{tag:?}: (attrs, body) => assert(false, message: at-of(attrs) + {msg:?})")
            })
            .collect();
        raw_parts.push(format!("({})", traps.join(", ")));
    }
    out += &format!("#let raw-tags = {}\n", join(raw_parts));
    out += "#let html-tags = wrap-tags(raw-tags, all-schemas)\n";
    out += &format!("#let scope-extras = {}\n", join(entries.iter().filter(|e| e.parsed.scope).map(|e| format!("{}-scope", e.name)).collect()));
    out += "#let all-rules(doc) = {\n";
    let mut ruled: Vec<&Entry> = entries.iter().filter(|e| e.parsed.rules).collect();
    ruled.sort_by(|a, b| (a.parsed.order, &a.name).cmp(&(b.parsed.order, &b.name)));
    for entry in ruled {
        out += &format!("  show: {}-rules\n", entry.name);
    }
    out += "  doc\n}\n";
    out
}

impl ComponentLibrary {
    pub fn new(dir: PathBuf) -> Self {
        let themes_path = dir.parent().unwrap_or(&dir).join("themes.json");
        let stored: BTreeMap<String, UserTheme> = fs::read_to_string(&themes_path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        let library = Self {
            dir,
            themes_path,
            themes: RwLock::new(themes::sanitize(stored, &themes::builtin_names(&builtin_themes()))),
            state: RwLock::default(),
            schema: Mutex::new(None),
            check: Mutex::new(()),
            generation: AtomicU64::new(0),
        };
        library.seed_builtins();
        library.reload();
        library
    }

    /// Global components folder on disk (`<app data>/components/`).
    pub fn dir(&self) -> &std::path::Path {
        &self.dir
    }

    fn core_dir(&self) -> PathBuf {
        self.dir.join(DIR_CORE)
    }

    fn marketplace_dir(&self) -> PathBuf {
        self.dir.join(DIR_MARKETPLACE)
    }

    fn custom_dir(&self) -> PathBuf {
        self.dir.join(DIR_CUSTOM)
    }

    /// Resolves the on-disk folder for a component package across `core/`, `marketplace/`, and `custom/`.
    fn resolve_pkg_dir(&self, name: &str) -> PathBuf {
        if builtin_source(name).is_some() {
            return self.core_dir().join(name);
        }
        let custom = self.custom_dir().join(name);
        if custom.is_dir() {
            return custom;
        }
        let store = self.marketplace_dir().join(name);
        if store.is_dir() {
            return store;
        }
        custom
    }

    /// Ensures `core/`, `marketplace/`, and `custom/` exist and migrates any legacy flat `components/<name>/`
    /// folders into the appropriate subfolder.
    fn migrate_flat_layout(&self) {
        let _ = fs::create_dir_all(self.core_dir());
        let _ = fs::create_dir_all(self.marketplace_dir());
        let _ = fs::create_dir_all(self.custom_dir());
        let manifest: Manifest = fs::read_to_string(self.manifest_path()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        let Ok(read) = fs::read_dir(&self.dir) else { return };
        for item in read.flatten() {
            let path = item.path();
            if !path.is_dir() {
                continue;
            }
            let name = path.file_name().and_then(|s| s.to_str()).unwrap_or("").to_string();
            if matches!(name.as_str(), DIR_CORE | DIR_MARKETPLACE | DIR_CUSTOM) || !valid_name(&name) {
                continue;
            }
            let target_parent = if builtin_source(&name).is_some() {
                self.core_dir()
            } else if manifest.origins.get(&name).map(String::as_str) == Some("store") {
                self.marketplace_dir()
            } else {
                self.custom_dir()
            };
            let dest = target_parent.join(&name);
            if dest.exists() {
                let _ = fs::remove_dir_all(&path);
            } else {
                let _ = fs::rename(&path, &dest);
            }
        }
    }

    /// Materializes every built-in component package into `<app data>/components/core/<name>/` so users and external editors
    /// can inspect and edit them directly. Unmodified built-ins auto-update on app upgrades; user-edited ones are preserved.
    fn seed_builtins(&self) {
        if fs::create_dir_all(&self.dir).is_err() {
            return;
        }
        self.migrate_flat_layout();
        let mut manifest: Manifest = fs::read_to_string(self.manifest_path()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        let mut manifest_dirty = false;
        for (name, _) in engine::builtin_components() {
            let embedded = builtin_package_files(&name);
            if embedded.is_empty() {
                continue;
            }
            let target_hash = fnv1a_package(&embedded);
            let pkg_dir = self.core_dir().join(&name);
            let current_hash = disk_package_hash(&pkg_dir);
            let should_write = match current_hash.as_deref() {
                None => true,
                Some(disk) if disk == target_hash => {
                    if manifest.seeded_hashes.get(&name).map(String::as_str) != Some(target_hash.as_str()) {
                        manifest.seeded_hashes.insert(name.clone(), target_hash.clone());
                        manifest_dirty = true;
                    }
                    false
                }
                Some(disk) => manifest.seeded_hashes.get(&name).map(String::as_str) == Some(disk),
            };
            if should_write && fs::create_dir_all(&pkg_dir).is_ok() {
                let mut ok = true;
                for (file, bytes) in &embedded {
                    if fs::write(pkg_dir.join(file), bytes).is_err() {
                        ok = false;
                        break;
                    }
                }
                if ok {
                    manifest.seeded_hashes.insert(name, target_hash);
                    manifest_dirty = true;
                }
            }
        }
        if manifest_dirty {
            let _ = fs::write(self.manifest_path(), serde_json::to_string_pretty(&manifest).unwrap());
        }
    }

    fn manifest_path(&self) -> PathBuf {
        self.dir.join("manifest.json")
    }

    /// Reads components from `core/`, `marketplace/`, and `custom/` and regenerates the registry. Forgets the cached schema.
    pub fn reload(&self) {
        let mut user: BTreeMap<String, String> = BTreeMap::new();
        let mut disk_origin: BTreeMap<String, &str> = BTreeMap::new();
        for (subdir, bucket_origin) in [(self.core_dir(), "builtin"), (self.marketplace_dir(), "store"), (self.custom_dir(), "user")] {
            if let Ok(read) = fs::read_dir(&subdir) {
                for item in read.flatten() {
                    let path = item.path();
                    let name = path.file_name().and_then(|s| s.to_str()).unwrap_or("").to_string();
                    if path.is_dir() && valid_name(&name) {
                        user.insert(name.clone(), fs::read_to_string(path.join("typst.typ")).unwrap_or_default());
                        disk_origin.insert(name, bucket_origin);
                    }
                }
            }
        }
        let manifest: Manifest = fs::read_to_string(self.manifest_path()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();

        let builtin: BTreeMap<String, &str> = engine::builtin_components().into_iter().collect();
        let names: BTreeSet<&String> = builtin.keys().chain(user.keys()).collect();

        let mut infos = Vec::new();
        let mut included = Vec::new();
        let mut declared: HashMap<String, String> = HashMap::new();
        let mut declared_ids: HashMap<String, String> = HashMap::new();
        let mut bare_owners: BTreeMap<String, Vec<String>> = BTreeMap::new();
        for name in names {
            let source: &str = user.get(name).map(String::as_str).or_else(|| builtin.get(name).copied()).unwrap_or("");
            let mut parsed = parse(name, source);
            let package_manifest = self.package_file(name, "manifest.toml").and_then(|text| toml::from_str::<toml::Value>(&text).ok());
            let typ_enabled = package_manifest.as_ref().and_then(|value| value.get("typ")).and_then(toml::Value::as_bool) != Some(false);
            let html_enabled = package_manifest.as_ref().and_then(|value| value.get("html")).and_then(toml::Value::as_bool) != Some(false);
            parsed.has_tags &= typ_enabled;
            parsed.rules &= typ_enabled;
            parsed.scope &= typ_enabled;
            let contract = self.package_file(name, "schema.json").and_then(|source| serde_json::from_str::<serde_json::Value>(&source).ok());
            parsed.schema = contract.as_ref().is_some_and(|value| value.is_object());
            parsed.docs = self.package_file(name, "docs.json").is_some();
            parsed.interactive = package_manifest.as_ref().and_then(|value| value.get("interactive")).and_then(toml::Value::as_bool) == Some(true);
            let manifest_prefix = package_manifest
                .as_ref()
                .and_then(|value| value.get("prefix"))
                .and_then(toml::Value::as_str)
                .map(|s| s.trim().to_string());
            let pkg_prefix = manifest_prefix
                .as_deref()
                .filter(|p| !p.is_empty())
                .map(str::to_string)
                .or_else(|| manifest.prefixes.get(name).filter(|p| !p.is_empty()).cloned());
            let mut top_level_tags: Vec<String> = Vec::new();
            let mut qualified_tags: Vec<String> = Vec::new();
            if let Some(object) = contract.as_ref().and_then(|value| value.as_object()) {
                parsed.tags = object.keys().cloned().collect();
                for (tag, spec) in object {
                    if spec.get("scoped").and_then(serde_json::Value::as_bool) == Some(true) {
                        continue;
                    }
                    top_level_tags.push(tag.clone());
                    qualified_tags.push(match &pkg_prefix {
                        Some(p) => format!("{p}:{tag}"),
                        None => tag.clone(),
                    });
                }
            }
            let pkg_id = package_manifest
                .as_ref()
                .and_then(|value| value.get("id"))
                .and_then(toml::Value::as_str)
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            let version = package_manifest
                .as_ref()
                .and_then(|value| value.get("version"))
                .and_then(toml::Value::as_str)
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            let has_html = html_enabled && self.package_file(name, "html.tsx").is_some();
            let has_typ = parsed.has_tags;
            let is_builtin = builtin.contains_key(name);
            let allows_empty_prefix = is_builtin
                || package_manifest.as_ref().and_then(|v| v.get("verified")).and_then(toml::Value::as_bool) == Some(true);
            let enabled = !manifest.disabled.contains(name);
            let mut problem = None;
            if package_manifest.is_none() {
                problem = Some("manifest.toml must contain a valid component manifest".into());
            } else if pkg_id.is_none() {
                problem = Some(format!("manifest.toml must declare a unique id (e.g. id = \"my-{name}\")"));
            } else if version.is_none() {
                problem = Some("manifest.toml must declare a version (e.g. version = \"1.0.0\")".into());
            } else if manifest_prefix.is_none() {
                problem = Some("manifest.toml must declare a prefix (e.g. prefix = \"ui\")".into());
            } else if let Err(prefix_err) = valid_prefix(manifest_prefix.as_deref().unwrap_or(""), allows_empty_prefix) {
                problem = Some(prefix_err);
            } else if !has_typ && !has_html {
                problem = Some("a package needs typst.typ or html.tsx".into());
            } else if !parsed.schema {
                problem = Some("schema.json must contain the tag schemas".into());
            } else if enabled {
                if let Some(other) = pkg_id.as_deref().and_then(|id| declared_ids.get(id)) {
                    problem = Some(format!("the component id `{}` is already declared by `{}`", pkg_id.as_deref().unwrap_or(""), other));
                } else if let Some(clash) = qualified_tags.iter().find_map(|tag| declared.get(tag).map(|other| (tag, other))) {
                    problem = Some(format!("the tag <{}> is already declared by `{}`", clash.0, clash.1));
                }
            }
            let origin = if is_builtin {
                "builtin".to_string()
            } else if let Some(&bucket) = disk_origin.get(name) {
                bucket.to_string()
            } else {
                manifest.origins.get(name).cloned().unwrap_or_else(|| "user".to_string())
            };
            let pkg_dir = self.resolve_pkg_dir(name);
            let modified = is_builtin
                && disk_package_hash(&pkg_dir).as_deref() != Some(builtin_package_hash(name).as_str());
            let prefix = pkg_prefix.clone();
            let readme = safe_relative_asset(package_manifest.as_ref().and_then(|v| v.get("readme")));
            let icon = parse_icon_spec(package_manifest.as_ref().and_then(|v| v.get("icon")));
            let icon_data = icon.as_deref().and_then(|file| read_icon_data_url(&pkg_dir, name, file));
            let opt_str = |key: &str| {
                package_manifest
                    .as_ref()
                    .and_then(|v| v.get(key))
                    .and_then(toml::Value::as_str)
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
            };
            let categories = package_manifest
                .as_ref()
                .and_then(|v| v.get("categories"))
                .and_then(toml::Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .filter_map(|v| v.as_str().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()))
                        .collect()
                })
                .unwrap_or_default();
            infos.push(ComponentInfo {
                id: pkg_id.clone().unwrap_or_default(),
                name: name.clone(),
                version: version.unwrap_or_default(),
                origin,
                modified,
                enabled,
                tags: parsed.tags.clone(),
                interactive: parsed.interactive,
                has_typ,
                has_html,
                author: opt_str("author"),
                description: opt_str("description"),
                license: opt_str("license"),
                categories,
                prefix,
                readme,
                icon,
                icon_data,
                problem: problem.clone(),
            });
            if enabled && problem.is_none() {
                if let Some(id) = pkg_id {
                    declared_ids.insert(id, name.clone());
                }
                for tag in &qualified_tags {
                    declared.insert(tag.clone(), name.clone());
                }
                for tag in &top_level_tags {
                    bare_owners.entry(tag.clone()).or_default().push(pkg_prefix.clone().unwrap_or_default());
                }
                included.push(Entry { name: name.clone(), prefix: pkg_prefix, parsed });
            }
        }

        // Bare top-level tags claimed by 2+ non-empty-prefix packages (with no Formatex `""` owner) are ambiguous.
        let ambiguous: BTreeMap<String, Vec<String>> = bare_owners
            .into_iter()
            .filter(|(_, owners)| owners.len() > 1 && !owners.iter().any(|p| p.is_empty()))
            .collect();

        let registry = generate_registry(&included, &ambiguous);
        let sum = |values: Vec<String>| std::iter::once("(:)".to_string()).chain(values).collect::<Vec<_>>().join(" + ");
        let schema_expr = |entry: &Entry| match &entry.prefix {
            Some(p) => format!("_pfx-schema(json(\"/components/{}/schema.json\"), {:?})", entry.name, p),
            None => format!("json(\"/components/{}/schema.json\")", entry.name),
        };
        let ordered_schema_parts: Vec<String> = included
            .iter()
            .filter(|e| e.parsed.schema && e.prefix.is_some())
            .map(schema_expr)
            .chain(included.iter().filter(|e| e.parsed.schema && e.prefix.is_none()).map(schema_expr))
            .collect();
        let mut catalog = format!(
            "// Generated data-only catalog.\n#let _pfx-schema(s, p) = s + s.pairs().filter(((_, v)) => not v.at(\"scoped\", default: false)).map(((k, v)) => (p + \":\" + k, v)).to-dict()\n#let all-schemas = {}\n#let component-tags = ({})\n#let component-docs = ({})\n",
            sum(ordered_schema_parts),
            included.iter().map(|entry| format!("{}: ({}).keys()", entry.name, schema_expr(entry))).collect::<Vec<_>>().join(", "),
            included.iter().filter(|entry| entry.parsed.docs).map(|entry| format!("{}: json(\"/components/{}/docs.json\")", entry.name, entry.name)).collect::<Vec<_>>().join(", ")
        );
        catalog += &format!("#let html-only-tags = {}\n", sum(included.iter().filter(|entry| !entry.parsed.has_tags).map(|entry| format!("({}).keys()", schema_expr(entry))).collect()).replace("(:)", "()"));
        catalog += &format!("#let interactive-tags = {}\n", sum(included.iter().filter(|entry| entry.parsed.interactive || !entry.parsed.has_tags).map(|entry| format!("({}).keys()", schema_expr(entry))).collect()).replace("(:)", "()"));
        let themes_typ = themes::generate(&builtin_themes(), &self.themes.read().unwrap_or_else(|e| e.into_inner()));
        *self.state.write().unwrap_or_else(|e| e.into_inner()) = LibState { registry, catalog, themes_typ, infos };
        *self.schema.lock().unwrap_or_else(|e| e.into_inner()) = None;
        self.generation.fetch_add(1, Ordering::SeqCst);
    }

    /// The bytes of the engine's `src/themes.typ`, with the user's themes added.
    pub fn themes_source(&self) -> Vec<u8> {
        self.state.read().unwrap_or_else(|e| e.into_inner()).themes_typ.clone().into_bytes()
    }

    pub fn custom_themes(&self) -> Vec<String> {
        self.themes.read().unwrap_or_else(|e| e.into_inner()).keys().cloned().collect()
    }

    /// Replaces the user's themes: they are kept in `themes.json`, and the engine sees them from the next compilation.
    pub fn set_themes(&self, themes: BTreeMap<String, UserTheme>) -> Result<(), String> {
        let clean = themes::sanitize(themes, &themes::builtin_names(&builtin_themes()));
        if let Some(parent) = self.themes_path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        fs::write(&self.themes_path, serde_json::to_string_pretty(&clean).unwrap()).map_err(|e| e.to_string())?;
        *self.themes.write().unwrap_or_else(|e| e.into_inner()) = clean;
        self.reload();
        Ok(())
    }

    pub fn generation(&self) -> u64 {
        self.generation.load(Ordering::SeqCst)
    }

    /// The bytes of a `components/...` path of the engine: the generated registry, a user's component, or the built-in one.
    pub fn source_for(&self, path: &str) -> Option<Cow<'static, [u8]>> {
        let file = path.strip_prefix("components/")?;
        let state = self.state.read().unwrap_or_else(|e| e.into_inner());
        if file == "_registry.typ" {
            return Some(Cow::Owned(state.registry.clone().into_bytes()));
        }
        if file == "_catalog.typ" { return Some(Cow::Owned(state.catalog.clone().into_bytes())); }
        drop(state);
        let (name, file) = file.split_once('/')?;
        self.package_file(name, file).map(|text| Cow::Owned(text.into_bytes()))
    }

    pub fn list(&self) -> Vec<ComponentInfo> {
        self.state.read().unwrap_or_else(|e| e.into_inner()).infos.clone()
    }

    pub fn source(&self, name: &str) -> Option<String> {
        self.package_file(name, "typst.typ")
    }

    pub fn readme_source(&self, name: &str) -> Option<String> {
        if !valid_name(name) {
            return None;
        }
        let manifest_text = self.package_file(name, "manifest.toml")?;
        let manifest = toml::from_str::<toml::Value>(&manifest_text).ok()?;
        let file = safe_relative_asset(manifest.get("readme"))?;
        fs::read_to_string(self.resolve_pkg_dir(name).join(&file))
            .ok()
            .or_else(|| engine::file(&format!("components/{name}/{file}")).and_then(|b| std::str::from_utf8(b).ok()).map(str::to_string))
    }

    pub fn package_file(&self, name: &str, file: &str) -> Option<String> {
        if !valid_name(name) || !COMPONENT_FILES.contains(&file) { return None; }
        fs::read_to_string(self.resolve_pkg_dir(name).join(file)).ok().or_else(|| engine::file(&format!("components/{name}/{file}")).and_then(|bytes| std::str::from_utf8(bytes).ok()).map(str::to_string))
    }

    pub fn save_file(&self, name: &str, file: &str, source: &str, origin: &str) -> Result<(), String> {
        if !valid_name(name) || !COMPONENT_FILES.contains(&file) { return Err("Invalid component package path".into()); }
        let pkg_dir = if builtin_source(name).is_some() {
            self.core_dir().join(name)
        } else if origin == "store" || self.marketplace_dir().join(name).is_dir() {
            self.marketplace_dir().join(name)
        } else {
            self.custom_dir().join(name)
        };
        fs::create_dir_all(&pkg_dir).map_err(|error| error.to_string())?;
        fs::write(pkg_dir.join(file), source).map_err(|error| error.to_string())?;
        if builtin_source(name).is_none() {
            let effective_origin = if pkg_dir.starts_with(self.marketplace_dir()) { "store" } else { origin };
            self.write_manifest(|manifest| { manifest.origins.insert(name.to_string(), effective_origin.to_string()); })?;
        }
        self.reload();
        Ok(())
    }

    fn write_manifest(&self, edit: impl FnOnce(&mut Manifest)) -> Result<(), String> {
        let mut manifest: Manifest = fs::read_to_string(self.manifest_path()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        edit(&mut manifest);
        fs::create_dir_all(&self.dir).map_err(|e| e.to_string())?;
        fs::write(self.manifest_path(), serde_json::to_string_pretty(&manifest).unwrap()).map_err(|e| e.to_string())
    }

    pub fn save(&self, name: &str, source: &str, origin: &str) -> Result<(), String> {
        self.save_file(name, "typst.typ", source, origin)
    }

    /// Deletes a user's component, or reverts a built-in component on disk back to its pristine bundled version.
    pub fn delete(&self, name: &str) -> Result<(), String> {
        if !valid_name(name) {
            return Err(format!("invalid component name {name:?}"));
        }
        let embedded = builtin_package_files(name);
        if !embedded.is_empty() {
            let path = self.core_dir().join(name);
            fs::create_dir_all(&path).map_err(|e| e.to_string())?;
            for (file, bytes) in &embedded {
                fs::write(path.join(file), bytes).map_err(|e| e.to_string())?;
            }
            let target_hash = fnv1a_package(&embedded);
            self.write_manifest(|m| {
                m.origins.remove(name);
                m.disabled.remove(name);
                m.prefixes.remove(name);
                m.seeded_hashes.insert(name.to_string(), target_hash);
            })?;
        } else {
            for path in [self.custom_dir().join(name), self.marketplace_dir().join(name)] {
                if path.exists() {
                    for file in COMPONENT_FILES {
                        let target = path.join(file);
                        if target.is_file() {
                            fs::remove_file(target).map_err(|e| e.to_string())?;
                        }
                    }
                    let _ = fs::remove_dir_all(&path);
                }
            }
            self.write_manifest(|m| {
                m.origins.remove(name);
                m.disabled.remove(name);
                m.prefixes.remove(name);
            })?;
        }
        self.reload();
        Ok(())
    }

    pub fn set_prefix(&self, name: &str, prefix: &str) -> Result<(), String> {
        if !valid_name(name) {
            return Err(format!("invalid component name {name:?}"));
        }
        let is_builtin = builtin_source(name).is_some();
        valid_prefix(prefix, is_builtin)?;
        self.write_manifest(|m| {
            if prefix.is_empty() {
                m.prefixes.remove(name);
            } else {
                m.prefixes.insert(name.to_string(), prefix.to_string());
            }
        })?;
        self.reload();
        Ok(())
    }

    pub fn install_store_package(&self, name: &str, files: &BTreeMap<String, String>, prefix: &str) -> Result<(), String> {
        if !valid_name(name) {
            return Err(format!("invalid component name {name:?}"));
        }
        if !prefix.is_empty() {
            valid_prefix(prefix, false)?;
        }
        let dest = self.marketplace_dir().join(name);
        fs::create_dir_all(&dest).map_err(|e| e.to_string())?;
        for (file, content) in files {
            fs::write(dest.join(file), content).map_err(|e| e.to_string())?;
        }
        self.write_manifest(|m| {
            m.origins.insert(name.to_string(), "store".to_string());
            m.disabled.remove(name);
            if prefix.is_empty() {
                m.prefixes.remove(name);
            } else {
                m.prefixes.insert(name.to_string(), prefix.to_string());
            }
        })?;
        self.reload();
        Ok(())
    }

    pub fn set_enabled(&self, name: &str, enabled: bool) -> Result<(), String> {
        self.write_manifest(|m| {
            if enabled {
                m.disabled.remove(name);
            } else {
                m.disabled.insert(name.to_string());
            }
        })?;
        self.reload();
        Ok(())
    }
}

/// The engine's own `src/themes.typ`.
fn builtin_themes() -> String {
    engine::file("src/themes.typ").map(|bytes| String::from_utf8_lossy(bytes).into_owned()).unwrap_or_default()
}

fn builtin_source(name: &str) -> Option<String> {
    engine::builtin_components().into_iter().find(|(n, _)| n == name).map(|(_, text)| text.to_string())
}

// ----- the schema: compile the engine's `tools/schema.typ` and read what it exposes -----

/// Compiles `tools/schema.typ` (which imports the registry, hence every component) and returns its `<schemas>` metadata as
/// JSON. This both **validates** the library (a component that does not load shows up as a diagnostic) and gives autocomplete
/// the schema of every tag, the user's included.
pub fn compute_schema(engine: &Engine) -> (Option<serde_json::Value>, Vec<Diagnostic>) {
    let extra: HashMap<String, Vec<u8>> = HashMap::from([
        ("config.toml".to_string(), DEFAULT_CONFIG.as_bytes().to_vec()),
        ("main.md".to_string(), b"# probe\n".to_vec()),
    ]);
    let inputs = HashMap::from([("source".to_string(), "main.md".to_string())]);
    schema_in(engine, None, &inputs, extra)
}

/// The same, as one project sees it: its `config.toml` and the front matter of `inputs.source` say which component files of the
/// project add their tags (the `components` setting). `dir` is the project folder; `extra` are unsaved texts.
pub(crate) fn schema_in(engine: &Engine, dir: Option<PathBuf>, inputs: &HashMap<String, String>, extra: HashMap<String, Vec<u8>>) -> (Option<serde_json::Value>, Vec<Diagnostic>) {
    let _guard = engine.components.check.lock().unwrap_or_else(|e| e.into_inner());
    let world = ProjectWorld::new(dir, engine::SCHEMA_ENTRY, engine.packages.clone(), engine.fonts.get(), engine.components.clone(), inputs, extra);

    let warned = typst::compile::<PagedDocument>(&world);
    let mut diagnostics: Vec<Diagnostic> = warned.warnings.iter().flat_map(|d| convert_all(&world, d)).collect();
    let document = match warned.output {
        Ok(document) => document,
        Err(errors) => {
            diagnostics.extend(errors.iter().flat_map(|d| convert_all(&world, d)));
            typst::comemo::evict(10);
            return (None, diagnostics);
        }
    };
    typst::comemo::evict(10);
    let mut value = Label::new(PicoStr::intern("schemas"))
        .and_then(|label| document.introspector().query_label(label).ok())
        .and_then(|content| content.to_packed::<MetadataElem>())
        .and_then(|metadata| serde_json::to_value(&metadata.value).ok());
    // Which of the themes are the user's (the others ship with the engine)
    if let Some(object) = value.as_mut().and_then(|v| v.as_object_mut()) {
        object.insert("customThemes".into(), serde_json::json!(engine.components.custom_themes()));
    }
    (value, diagnostics)
}

/// The schema, cached until the library changes.
fn schema(engine: &Engine) -> Result<Arc<serde_json::Value>, String> {
    if let Some(cached) = engine.components.schema.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
        return Ok(cached.clone());
    }
    let (value, diagnostics) = compute_schema(engine);
    match value {
        Some(value) => {
            let value = Arc::new(value);
            *engine.components.schema.lock().unwrap_or_else(|e| e.into_inner()) = Some(value.clone());
            Ok(value)
        }
        None => Err(diagnostics.iter().find(|d| d.is_error()).map(|d| d.message().to_string()).unwrap_or_else(|| "the schema could not be read".into())),
    }
}

// ----- commands -----

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceOutput {
    /// The text in use (the user's version when there is one).
    source: String,
    /// The built-in version, when the component is a built-in.
    builtin: Option<String>,
}

#[derive(Serialize)]
pub struct CheckOutput {
    /// Whether the whole library loads.
    ok: bool,
    diagnostics: Vec<Diagnostic>,
}

/// After a change: compile the registry, keep the schema when it works, say what is wrong when it does not.
pub(crate) fn check_library(engine: &Engine) -> CheckOutput {
    check(engine)
}

fn check(engine: &Engine) -> CheckOutput {
    let (value, diagnostics) = compute_schema(engine);
    let ok = value.is_some();
    if let Some(value) = value {
        *engine.components.schema.lock().unwrap_or_else(|e| e.into_inner()) = Some(Arc::new(value));
    }
    CheckOutput { ok, diagnostics }
}

#[tauri::command]
pub fn components_list(engine: State<'_, Arc<Engine>>) -> Vec<ComponentInfo> {
    engine.components.list()
}

#[tauri::command]
pub fn component_packages(engine: State<'_, Arc<Engine>>) -> BTreeMap<String, BTreeMap<String, String>> {
    engine.components.list().iter().filter(|info| info.enabled && info.problem.is_none()).map(|info| {
        let mut files: BTreeMap<String, String> = COMPONENT_FILES
            .iter()
            .filter_map(|file| engine.components.package_file(&info.name, file).map(|text| (file.to_string(), text)))
            .collect();
        if let Some(prefix) = &info.prefix {
            files.insert("_prefix".to_string(), prefix.clone());
        }
        (info.name.clone(), files)
    }).collect()
}

#[tauri::command]
pub fn component_readme(engine: State<'_, Arc<Engine>>, name: String) -> Option<String> {
    engine.components.readme_source(&name)
}

#[tauri::command]
pub fn component_source(engine: State<'_, Arc<Engine>>, name: String, file: Option<String>) -> Result<SourceOutput, String> {
    let file = file.as_deref().unwrap_or("typst.typ");
    let source = engine.components.package_file(&name, file).unwrap_or_default();
    let builtin = engine::file(&format!("components/{name}/{file}")).and_then(|bytes| std::str::from_utf8(bytes).ok()).map(str::to_string);
    Ok(SourceOutput { source, builtin })
}

#[tauri::command]
pub async fn component_save(engine: State<'_, Arc<Engine>>, name: String, source: String, origin: Option<String>, file: Option<String>) -> Result<CheckOutput, String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        engine.components.save_file(&name, file.as_deref().unwrap_or("typst.typ"), &source, origin.as_deref().unwrap_or("user"))?;
        Ok(check(&engine))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn component_delete(engine: State<'_, Arc<Engine>>, name: String) -> Result<CheckOutput, String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        engine.components.delete(&name)?;
        Ok(check(&engine))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn component_set_enabled(engine: State<'_, Arc<Engine>>, name: String, enabled: bool) -> Result<CheckOutput, String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        engine.components.set_enabled(&name, enabled)?;
        Ok(check(&engine))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Sets or clears an optional tag prefix for a component package (e.g. "ui-"). "f-" is reserved for built-ins.
#[tauri::command]
pub async fn component_set_prefix(engine: State<'_, Arc<Engine>>, name: String, prefix: String) -> Result<CheckOutput, String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        engine.components.set_prefix(&name, &prefix)?;
        Ok(check(&engine))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Returns the global components directory path on disk (`<app data>/components`).
#[tauri::command]
pub fn components_dir(engine: State<'_, Arc<Engine>>) -> String {
    engine.components.dir().to_string_lossy().into_owned()
}

/// Opens the global components directory in the OS file manager.
#[tauri::command]
pub fn components_open_dir(app: tauri::AppHandle, engine: State<'_, Arc<Engine>>) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let dir = engine.components.dir();
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    app.opener()
        .open_path(dir.to_string_lossy().into_owned(), None::<&str>)
        .map_err(|e| e.to_string())
}

/// Sets the user's themes (from the app settings): they appear in the engine, in `theme = "..."` and in the schema.
#[tauri::command]
pub async fn themes_set(engine: State<'_, Arc<Engine>>, themes: BTreeMap<String, UserTheme>) -> Result<CheckOutput, String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        engine.components.set_themes(themes)?;
        Ok(check(&engine))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The schema as the open project sees it: every enabled tag, plus those of the component files the project lists in its
/// `components` setting. `None` when it cannot be read right now (the project's own error shows in the compile); the caller
/// keeps the last schema then.
#[tauri::command]
pub async fn project_schema(
    engine: State<'_, Arc<Engine>>,
    project_id: String,
    main: String,
    overrides: Option<HashMap<String, String>>,
) -> Result<Option<serde_json::Value>, String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        crate::compile::check_relative(&main)?;
        let dir = crate::compile::project_dir(&engine, &project_id)?;
        let extra = crate::compile::overrides_to_bytes(overrides.unwrap_or_default(), false)?;
        let inputs = HashMap::from([("source".to_string(), main)]);
        Ok(schema_in(&engine, Some(dir), &inputs, extra).0)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The schema of every enabled tag, built-in and the user's.
#[tauri::command]
pub async fn engine_schema(engine: State<'_, Arc<Engine>>) -> Result<serde_json::Value, String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || schema(&engine).map(|value| (*value).clone())).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn package(library: &ComponentLibrary, name: &str, tag: &str) {
        library.save_file(name, "manifest.toml", &format!("id = \"test-{name}\"\nname = \"{name}\"\nversion = \"1.0.0\"\nprefix = \"{name}\"\n"), "user").unwrap();
        library.save_file(name, "schema.json", &format!(r#"{{"{tag}":{{"kind":"inline","attrs":{{}}}}}}"#), "user").unwrap();
        library.save_file(name, "docs.json", "{}", "user").unwrap();
    }

    #[test]
    fn reads_what_a_component_declares() {
        let text = "#let demo-tags = (\n    a: (attrs, body) => body,\n    \"b-c\": (attrs, body) => body,\n)\n#let demo-schema = (:)\n// rules-order: 5\n#let demo-rules(doc) = doc\n";
        let parsed = parse("demo", text);
        assert!(parsed.has_tags && parsed.schema && parsed.rules && !parsed.scope);
        assert_eq!(parsed.tags, ["a", "b-c"]);
        assert_eq!(parsed.order, 5);
        assert!(parse("empty", "#let empty-tags = (:)\n").tags.is_empty());
    }

    #[test]
    fn generates_the_registry_like_the_engine_script() {
        let entries = vec![
            Entry { name: "alert".into(), parsed: parse("alert", "#let alert-tags = (\n  alert: 1,\n)\n#let alert-schema = (:)\n#let alert-docs = (:)\n") },
            Entry { name: "lists".into(), parsed: parse("lists", "#let lists-tags = (:)\n#let lists-rules(doc) = doc\n#let lists-scope = (:)\n") },
        ];
        let registry = generate_registry(&entries, &BTreeMap::new());
        assert!(registry.contains("#import \"/components/alert/typst.typ\": alert-tags\n"));
        assert!(registry.contains("#import \"/components/lists/typst.typ\": lists-tags, lists-rules, lists-scope\n"));
        assert!(registry.contains("#let raw-tags = (:) + alert-tags + lists-tags\n"));
        assert!(registry.contains("  show: lists-rules\n  doc\n}"));
    }

    #[test]
    fn the_built_in_registry_matches_the_engines_own() {
        let dir = std::env::temp_dir().join(format!("formatex-lib-{}", std::process::id()));
        let library = ComponentLibrary::new(dir.clone());
        let generated = String::from_utf8(library.source_for("components/_registry.typ").unwrap().into_owned()).unwrap();
        let engine_own = String::from_utf8(engine::file("components/_registry.typ").unwrap().to_vec()).unwrap();
        // Same imports and the same sums, apart from the header comment
        let body = |text: &str| text.lines().skip(1).collect::<Vec<_>>().join("\n");
        assert_eq!(body(&generated), body(&engine_own));
        assert!(library.list().iter().all(|c| c.problem.is_none()), "{:?}", library.list().iter().filter_map(|c| c.problem.clone()).collect::<Vec<_>>());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn a_user_component_joins_the_registry_and_a_broken_one_is_left_out() {
        let dir = std::env::temp_dir().join(format!("formatex-lib2-{}", std::process::id()));
        let library = ComponentLibrary::new(dir.clone());
        package(&library, "hello", "hello");
        library.save("hello", "#let hello-tags = (\n  hello: (attrs, body) => body,\n)\n#let hello-schema = (:)\n", "user").unwrap();
        let registry = String::from_utf8(library.source_for("components/_registry.typ").unwrap().into_owned()).unwrap();
        assert!(registry.contains("/components/hello/typst.typ"));

        library.save("broken", "// no tags here\n", "user").unwrap();
        let info = library.list();
        assert!(info.iter().find(|c| c.name == "broken").unwrap().problem.is_some());
        assert!(!String::from_utf8(library.source_for("components/_registry.typ").unwrap().into_owned()).unwrap().contains("broken.typ"));

        // A tag declared by two components: the second is left out
        package(&library, "twin", "hello");
        library.save("twin", "#let twin-tags = (\n  hello: (attrs, body) => body,\n)\n#let twin-schema = (:)\n", "user").unwrap();
        assert!(library.list().iter().find(|c| c.name == "twin").unwrap().problem.as_deref().unwrap().contains("<hello>"));

        library.set_enabled("hello", false).unwrap();
        assert!(!library.list().iter().find(|c| c.name == "hello").unwrap().enabled);
        library.delete("hello").unwrap();
        assert!(library.source("hello").is_none());
        assert!(library.save("../x", "", "user").is_err());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn builtins_are_materialized_on_disk_and_f_prefix_is_reserved() {
        let dir = std::env::temp_dir().join(format!("formatex-lib3-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let library = ComponentLibrary::new(dir.clone());
        assert!(dir.join("core").join("alert").join("typst.typ").is_file());
        assert!(dir.join("core").join("terminal").join("schema.json").is_file());
        let alert = library.list().into_iter().find(|c| c.name == "alert").unwrap();
        assert!(!alert.modified);

        // Editing a built-in on disk marks it modified; delete reverts it cleanly.
        let path = dir.join("core").join("alert").join("html.css");
        let original = fs::read_to_string(&path).unwrap();
        fs::write(&path, format!("{original}\n/* user edit */\n")).unwrap();
        library.reload();
        assert!(library.list().into_iter().find(|c| c.name == "alert").unwrap().modified);
        library.delete("alert").unwrap();
        assert!(!library.list().into_iter().find(|c| c.name == "alert").unwrap().modified);

        // Empty "" prefix is reserved for Formatex built-ins; third-party must declare a non-empty prefix.
        assert!(valid_prefix("", false).is_err());
        assert!(valid_prefix("", true).is_ok());
        assert!(valid_prefix("ui", false).is_ok());
        assert!(valid_prefix("UI", false).is_err());

        let _ = fs::remove_dir_all(dir);
    }
}
