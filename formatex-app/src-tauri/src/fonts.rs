//! Fonts available to the compiler.
//!
//! Order matters (earlier fonts win when two match equally): fonts the user imported, then the operating system's fonts, then
//! the few fonts Typst embeds. On desktop (Windows, macOS, Linux) the system fonts are read; on Android the user imports
//! fonts (`<app data>/fonts`), and the system font folder is scanned as a fallback.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};

use include_dir::{Dir, include_dir};
use serde::Serialize;
use typst::foundations::Bytes;
use typst::text::{Font, FontInfo, FontWeight};
use typst_kit::fonts::{self, FontPath, FontStore};

/// The fonts that ship with the app (`formatex-app/fonts`): the families the engine's feels, code blocks and icons use, so a
/// document looks the same on a machine, or an Android phone, that has none of them installed.
static BUNDLED: Dir<'static> = include_dir!("$CARGO_MANIFEST_DIR/../fonts");
static MATH_FONTS: Dir<'static> = include_dir!("$CARGO_MANIFEST_DIR/../../formatex-html/assets/fonts");

pub struct FontService {
    fonts_dir: PathBuf,
    store: RwLock<Option<Arc<FontStore>>>,
}

#[derive(Serialize)]
pub struct FamilyInfo {
    pub family: String,
    pub faces: usize,
    /// "imported", "system" or "embedded"
    pub origin: &'static str,
}

impl FontService {
    pub fn new(fonts_dir: PathBuf) -> Self {
        Self { fonts_dir, store: RwLock::new(None) }
    }

    /// The font store; scans the fonts on first use (a second or two with many system fonts).
    pub fn get(&self) -> Arc<FontStore> {
        if let Some(store) = self.store.read().unwrap_or_else(|e| e.into_inner()).as_ref() {
            return store.clone();
        }
        let mut slot = self.store.write().unwrap_or_else(|e| e.into_inner());
        // Another thread may have finished while this one waited for the lock
        if let Some(store) = slot.as_ref() {
            return store.clone();
        }
        let store = Arc::new(build(&self.fonts_dir));
        *slot = Some(store.clone());
        store
    }

    /// Forgets the scanned fonts; the next `get()` scans again (after the user imported or removed a font).
    pub fn reload(&self) {
        *self.store.write().unwrap_or_else(|e| e.into_inner()) = None;
    }

    /// Every font family, once, with where it comes from.
    pub fn families(&self) -> Vec<FamilyInfo> {
        let store = self.get();
        let mut out: BTreeMap<String, (usize, &'static str)> = BTreeMap::new();
        let mut index = 0;
        while let Some(info) = store.book().info(index) {
            let origin = origin(&store, index, &self.fonts_dir);
            let entry = out.entry(info.family.clone()).or_insert((0, origin));
            entry.0 += 1;
            index += 1;
        }
        out.into_iter()
            .map(|(family, (faces, origin))| FamilyInfo { family, faces, origin })
            .collect()
    }
}

fn origin(store: &FontStore, index: usize, fonts_dir: &Path) -> &'static str {
    let Some(source) = store.source(index) else { return "system" };
    let any: &dyn std::any::Any = source;
    match any.downcast_ref::<FontPath>() {
        Some(path) if path.path.starts_with(fonts_dir) => "imported",
        Some(_) => "system",
        None => "embedded",
    }
}

/// The bundled fonts, as entries of the font store.
fn bundled() -> impl Iterator<Item = (Font, FontInfo)> {
    BUNDLED
        .files()
        .chain(MATH_FONTS.files())
        .filter(|file| file.path().extension().is_some_and(|e| e == "ttf" || e == "otf"))
        .flat_map(|file| Font::iter(Bytes::new(file.contents())))
        .map(|font| {
            let info = font.info().clone();
            (font, info)
        })
}

/// How much lighter than its real weight a family is listed. Pelak's regular and bold read thin, so each of its faces is listed one
/// step lighter: a request for regular (400) finds its Medium, bold (700) its ExtraBold. Only the listing changes, the font files
/// do not; the PDF and the HTML export (which declares a Persian face at its listed weight) both read it.
fn lighter_by(family: &str) -> u16 {
    if family.eq_ignore_ascii_case("Pelak") { 100 } else { 0 }
}

/// Lists a face at the weight `lighter_by` gives its family; installed and imported copies too, so they match the bundled ones.
fn listed<T>(entries: impl IntoIterator<Item = (T, FontInfo)>) -> impl Iterator<Item = (T, FontInfo)> {
    entries.into_iter().map(|(source, mut info)| {
        let shift = lighter_by(&info.family);
        if shift > 0 {
            let weight = info.variant.weight.to_number().saturating_sub(shift).max(100);
            info.variant.weight = FontWeight::from_number(weight);
        }
        (source, info)
    })
}

fn build(fonts_dir: &Path) -> FontStore {
    let mut store = FontStore::new();
    if fonts_dir.exists() {
        store.extend(listed(fonts::scan(fonts_dir)));
    }
    store.extend(listed(fonts::system()));
    #[cfg(target_os = "android")]
    store.extend(listed(fonts::scan(Path::new("/system/fonts"))));
    // The app's own fonts come after the user's and the system's (those win), before the few Typst embeds
    store.extend(listed(bundled()));
    store.extend(fonts::embedded());
    store
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The families the engine asks for are all in the app.
    #[test]
    fn the_bundled_fonts_cover_the_engine() {
        let families: std::collections::BTreeSet<String> = bundled().map(|(_, info)| info.family).collect();
        for wanted in ["Vazirmatn", "Lexend", "Pelak", "IRANSansX", "Anonymous Pro", "JetBrains Mono", "Vazir Code", "XB Niloofar", "Font Awesome 7 Brands"] {
            assert!(families.iter().any(|family| family.starts_with(wanted)), "{wanted} is not bundled: {families:?}");
        }
        assert!(families.iter().any(|family| family.starts_with("Font Awesome 7 Pro")), "{families:?}");
    }

    /// Pelak, and only Pelak, is drawn one step heavier: regular finds its Medium, bold its ExtraBold.
    #[test]
    fn pelak_is_drawn_one_step_heavier() {
        let store = build(&std::env::temp_dir().join("formatex-fonts-weight-test"));
        let book = store.book();
        let picked = |family: &str, weight: u16| {
            let variant = typst::text::FontVariant { weight: FontWeight::from_number(weight), ..Default::default() };
            let index = book.select(&family.to_lowercase(), variant).expect(family);
            store.font(index).expect(family).info().variant.weight.to_number()
        };
        assert_eq!(picked("Pelak", 400), 500);
        assert_eq!(picked("Pelak", 700), 800);
        // Every other face is listed at its own weight
        let mut index = 0;
        while let Some(info) = book.info(index) {
            if !info.family.eq_ignore_ascii_case("Pelak") {
                assert_eq!(info.variant.weight, store.font(index).expect(&info.family).info().variant.weight, "{}", info.family);
            }
            index += 1;
        }
    }
}
