use crate::payload::{self, PayloadMeta};
use std::collections::BTreeSet;
use std::fs;
use std::io::{BufRead, BufReader};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const ICON_PNG: &[u8] = include_bytes!("../../../formatex-app/src-tauri/icons/128x128.png");

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DistroFamily {
    Debian,
    Fedora,
    Arch,
    OpenSuse,
    Unknown,
}

#[derive(Debug, Clone)]
pub struct LegacyLinuxPkg {
    pub kind: &'static str, // "deb" or "rpm"
    pub version: Option<String>,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct SystemState {
    pub custom_install_dir: Option<PathBuf>,
    pub installed_version: Option<String>,
    pub legacy_nsis: Vec<()>,
    pub legacy_msi: Vec<LegacyLinuxPkg>,
    pub default_install_dir: PathBuf,
    pub app_data_dir: PathBuf,
    pub local_data_dir: PathBuf,
    pub system_dark_mode: bool,
    pub distro: DistroFamily,
}

impl SystemState {
    pub fn has_any_install(&self) -> bool {
        self.custom_install_dir.is_some() || !self.legacy_msi.is_empty()
    }

    pub fn effective_existing_dir(&self) -> Option<PathBuf> {
        self.custom_install_dir.clone()
    }

    pub fn effective_existing_version(&self) -> Option<String> {
        self.installed_version
            .clone()
            .or_else(|| self.legacy_msi.first().and_then(|p| p.version.clone()))
    }
}

#[derive(Debug, Clone)]
pub struct InstallOptions {
    pub install_dir: PathBuf,
    pub create_desktop_shortcut: bool,
    pub register_context_menu: bool,
}

#[derive(Debug, Clone)]
pub struct UninstallOptions {
    pub install_dir: PathBuf,
    pub delete_user_data: bool,
}

#[derive(Debug, Clone)]
pub enum ProgressEvent {
    Stage {
        percent: f32,
        stage_en: String,
        stage_fa: String,
    },
    Log(String),
    Finished {
        success: bool,
        message_en: String,
        message_fa: String,
        launched_exe: Option<PathBuf>,
    },
}

pub fn timestamp() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let h = (secs / 3600) % 24;
    let m = (secs / 60) % 60;
    let s = secs % 60;
    format!("{h:02}:{m:02}:{s:02}")
}

fn emit_log<F: FnMut(ProgressEvent)>(cb: &mut F, msg: impl Into<String>) {
    cb(ProgressEvent::Log(format!("[{}] {}", timestamp(), msg.into())));
}

fn emit_stage<F: FnMut(ProgressEvent)>(
    cb: &mut F,
    percent: f32,
    en: impl Into<String>,
    fa: impl Into<String>,
) {
    cb(ProgressEvent::Stage {
        percent: percent.clamp(0.0, 1.0),
        stage_en: en.into(),
        stage_fa: fa.into(),
    });
}

fn home_dir() -> PathBuf {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("/tmp"))
}

fn config_state_path() -> PathBuf {
    home_dir()
        .join(".config")
        .join("formatex-installer")
        .join("install.conf")
}

fn read_install_state() -> (Option<PathBuf>, Option<String>) {
    let Ok(text) = fs::read_to_string(config_state_path()) else {
        return (None, None);
    };
    let mut dir = None;
    let mut ver = None;
    for line in text.lines() {
        if let Some(v) = line.strip_prefix("install_dir=") {
            let trimmed = v.trim();
            if !trimmed.is_empty() {
                dir = Some(PathBuf::from(trimmed));
            }
        } else if let Some(v) = line.strip_prefix("version=") {
            let trimmed = v.trim();
            if !trimmed.is_empty() {
                ver = Some(trimmed.to_string());
            }
        }
    }
    (dir, ver)
}

fn write_install_state(install_dir: &Path, version: &str) -> std::io::Result<()> {
    let path = config_state_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let content = format!(
        "install_dir={}\nversion={}\n",
        install_dir.to_string_lossy(),
        version
    );
    fs::write(path, content)
}

fn detect_distro() -> DistroFamily {
    let Ok(text) = fs::read_to_string("/etc/os-release") else {
        return DistroFamily::Unknown;
    };
    let mut id = String::new();
    let mut id_like = String::new();
    for line in text.lines() {
        if let Some(v) = line.strip_prefix("ID=") {
            id = v.trim().trim_matches('"').to_lowercase();
        } else if let Some(v) = line.strip_prefix("ID_LIKE=") {
            id_like = v.trim().trim_matches('"').to_lowercase();
        }
    }
    let combined = format!("{id} {id_like}");
    if combined.contains("debian") || combined.contains("ubuntu") || combined.contains("mint") || combined.contains("pop") {
        DistroFamily::Debian
    } else if combined.contains("fedora") || combined.contains("rhel") || combined.contains("centos") || combined.contains("nobara") {
        DistroFamily::Fedora
    } else if combined.contains("arch") || combined.contains("manjaro") || combined.contains("endeavour") || combined.contains("cachyos") {
        DistroFamily::Arch
    } else if combined.contains("suse") || combined.contains("opensuse") {
        DistroFamily::OpenSuse
    } else {
        DistroFamily::Unknown
    }
}

fn detect_legacy_system_packages() -> Vec<LegacyLinuxPkg> {
    let mut found = Vec::new();
    // Check .deb (dpkg)
    if let Ok(out) = Command::new("dpkg-query")
        .args(["-W", "-f=${Status}\t${Version}", "formatex"])
        .output()
    {
        if out.status.success() {
            let stdout = String::from_utf8_lossy(&out.stdout);
            if stdout.contains("install ok installed") {
                let ver = stdout.split('\t').nth(1).map(|s| s.trim().to_string());
                found.push(LegacyLinuxPkg { kind: "deb", version: ver });
            }
        }
    }
    // Check .rpm (rpm)
    if let Ok(out) = Command::new("rpm").args(["-q", "--qf", "%{VERSION}", "formatex"]).output() {
        if out.status.success() {
            let ver = String::from_utf8_lossy(&out.stdout).trim().to_string();
            found.push(LegacyLinuxPkg {
                kind: "rpm",
                version: if ver.is_empty() { None } else { Some(ver) },
            });
        }
    }
    found
}

fn detect_dark_mode() -> bool {
    if let Ok(out) = Command::new("gsettings")
        .args(["get", "org.gnome.desktop.interface", "color-scheme"])
        .output()
    {
        if out.status.success() {
            let s = String::from_utf8_lossy(&out.stdout).to_lowercase();
            if s.contains("prefer-dark") {
                return true;
            }
            if s.contains("prefer-light") {
                return false;
            }
        }
    }
    if let Ok(kde) = fs::read_to_string(home_dir().join(".config/kdeglobals")) {
        let lower = kde.to_lowercase();
        if lower.contains("breezelight") {
            return false;
        }
    }
    true
}

pub fn detect_system_state() -> SystemState {
    let home = home_dir();
    let default_install_dir = home.join(".local/share/formatex");
    let app_data_dir = home.join(".local/share/com.formatex.org");
    let local_data_dir = home.join(".cache/com.formatex.org");

    let (mut custom_install_dir, installed_version) = read_install_state();
    if custom_install_dir.is_none() && default_install_dir.join("formatex").exists() {
        custom_install_dir = Some(default_install_dir.clone());
    }

    SystemState {
        custom_install_dir,
        installed_version,
        legacy_nsis: Vec::new(),
        legacy_msi: detect_legacy_system_packages(),
        default_install_dir,
        app_data_dir,
        local_data_dir,
        system_dark_mode: detect_dark_mode(),
        distro: detect_distro(),
    }
}

fn run_streaming_command<F: FnMut(ProgressEvent)>(
    program: &str,
    args: &[&str],
    cb: &mut F,
) -> Result<bool, String> {
    emit_log(cb, format!("$ {} {}", program, args.join(" ")));
    let mut child = Command::new(program)
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to launch {program}: {e}"))?;

    if let Some(stdout) = child.stdout.take() {
        let reader = BufReader::new(stdout);
        for line in reader.lines().map_while(Result::ok) {
            let trimmed = line.trim();
            if !trimmed.is_empty() {
                emit_log(cb, trimmed.to_string());
            }
        }
    }
    if let Some(stderr) = child.stderr.take() {
        let reader = BufReader::new(stderr);
        for line in reader.lines().map_while(Result::ok) {
            let trimmed = line.trim();
            if !trimmed.is_empty() {
                emit_log(cb, trimmed.to_string());
            }
        }
    }

    let status = child
        .wait()
        .map_err(|e| format!("Failed waiting for {program}: {e}"))?;
    Ok(status.success())
}

fn stop_running_formatex<F: FnMut(ProgressEvent)>(cb: &mut F) {
    let status = Command::new("pkill").args(["-x", "formatex"]).status();
    if let Ok(s) = status {
        if s.success() {
            emit_log(cb, "Stopped running Formatex instance.");
            std::thread::sleep(Duration::from_millis(400));
            return;
        }
    }
    emit_log(cb, "No running Formatex process detected.");
}

fn cleanup_legacy_packages<F: FnMut(ProgressEvent)>(state: &SystemState, cb: &mut F) {
    for pkg in &state.legacy_msi {
        emit_log(
            cb,
            format!("Removing legacy system {} package (requires authentication)...", pkg.kind),
        );
        let res = match pkg.kind {
            "deb" => run_streaming_command("pkexec", &["apt-get", "remove", "-y", "formatex"], cb),
            "rpm" => {
                if Command::new("dnf").arg("--version").output().is_ok() {
                    run_streaming_command("pkexec", &["dnf", "remove", "-y", "formatex"], cb)
                } else if Command::new("zypper").arg("--version").output().is_ok() {
                    run_streaming_command("pkexec", &["zypper", "--non-interactive", "remove", "formatex"], cb)
                } else {
                    run_streaming_command("pkexec", &["rpm", "-e", "formatex"], cb)
                }
            }
            _ => Ok(true),
        };
        match res {
            Ok(true) => emit_log(cb, format!("Legacy {} package removed cleanly.", pkg.kind)),
            Ok(false) => emit_log(cb, format!("Warning: legacy {} removal exited non-zero.", pkg.kind)),
            Err(e) => emit_log(cb, format!("Warning: could not remove legacy {}: {e}", pkg.kind)),
        }
    }
}

fn detect_missing_libs(binary: &Path) -> Vec<String> {
    let Ok(out) = Command::new("ldd").arg(binary).output() else {
        return Vec::new();
    };
    let stdout = String::from_utf8_lossy(&out.stdout);
    let mut missing = Vec::new();
    for line in stdout.lines() {
        if line.contains("=> not found") {
            if let Some(lib) = line.split("=>").next() {
                let name = lib.trim().to_string();
                if !name.is_empty() {
                    missing.push(name);
                }
            }
        }
    }
    missing
}

fn map_libs_to_packages(missing: &[String], distro: DistroFamily) -> Vec<&'static str> {
    let mut pkgs = BTreeSet::new();
    for lib in missing {
        let l = lib.as_str();
        if l.starts_with("libwebkit2gtk-4.1") || l.starts_with("libjavascriptcoregtk-4.1") {
            match distro {
                DistroFamily::Debian => { pkgs.insert("libwebkit2gtk-4.1-0"); }
                DistroFamily::Fedora => { pkgs.insert("webkit2gtk4.1"); }
                DistroFamily::Arch => { pkgs.insert("webkit2gtk-4.1"); }
                DistroFamily::OpenSuse => { pkgs.insert("libwebkit2gtk-4_1-0"); }
                DistroFamily::Unknown => {}
            }
        } else if l.starts_with("libgtk-3") || l.starts_with("libgdk-3") {
            match distro {
                DistroFamily::Debian => { pkgs.insert("libgtk-3-0"); }
                DistroFamily::Fedora | DistroFamily::Arch | DistroFamily::OpenSuse => { pkgs.insert("gtk3"); }
                DistroFamily::Unknown => {}
            }
        } else if l.starts_with("libayatana-appindicator3") || l.starts_with("libappindicator3") {
            match distro {
                DistroFamily::Debian => { pkgs.insert("libayatana-appindicator3-1"); }
                DistroFamily::Fedora => { pkgs.insert("libayatana-appindicator-gtk3"); }
                DistroFamily::Arch => { pkgs.insert("libayatana-appindicator"); }
                DistroFamily::OpenSuse => { pkgs.insert("libayatana-appindicator3-1"); }
                DistroFamily::Unknown => {}
            }
        } else if l.starts_with("libsoup-3.0") {
            match distro {
                DistroFamily::Debian => { pkgs.insert("libsoup-3.0-0"); }
                DistroFamily::Fedora | DistroFamily::Arch => { pkgs.insert("libsoup3"); }
                DistroFamily::OpenSuse => { pkgs.insert("libsoup-3_0-0"); }
                DistroFamily::Unknown => {}
            }
        } else if l.starts_with("libssl") || l.starts_with("libcrypto") {
            match distro {
                DistroFamily::Debian => { pkgs.insert("libssl3"); }
                DistroFamily::Fedora | DistroFamily::Arch | DistroFamily::OpenSuse => { pkgs.insert("openssl"); }
                DistroFamily::Unknown => {}
            }
        }
    }
    pkgs.into_iter().collect()
}

fn ensure_linux_dependencies<F: FnMut(ProgressEvent)>(
    binary: &Path,
    distro: DistroFamily,
    cb: &mut F,
) -> Result<(), String> {
    let missing = detect_missing_libs(binary);
    if missing.is_empty() {
        emit_log(cb, "All shared libraries are satisfied (no extra packages needed).");
        return Ok(());
    }

    emit_log(
        cb,
        format!("Missing shared libraries detected: {}", missing.join(", ")),
    );
    let pkgs = map_libs_to_packages(&missing, distro);
    if pkgs.is_empty() {
        return Err(format!(
            "Missing libraries ({}) on an unrecognized distribution. Please install WebKitGTK 4.1 & GTK 3 manually.",
            missing.join(", ")
        ));
    }

    emit_stage(
        cb,
        0.84,
        format!("Installing system dependencies ({})...", pkgs.join(", ")),
        format!("در حال نصب پیش‌نیازهای سیستم ({})...", pkgs.join("، ")),
    );

    let ok = match distro {
        DistroFamily::Debian => {
            let cmd = format!("apt-get update && apt-get install -y {}", pkgs.join(" "));
            run_streaming_command("pkexec", &["sh", "-c", &cmd], cb)?
        }
        DistroFamily::Fedora => {
            let mut args = vec!["dnf", "install", "-y"];
            args.extend_from_slice(&pkgs);
            run_streaming_command("pkexec", &args, cb)?
        }
        DistroFamily::Arch => {
            let mut args = vec!["pacman", "-S", "--needed", "--noconfirm"];
            args.extend_from_slice(&pkgs);
            run_streaming_command("pkexec", &args, cb)?
        }
        DistroFamily::OpenSuse => {
            let mut args = vec!["zypper", "--non-interactive", "install"];
            args.extend_from_slice(&pkgs);
            run_streaming_command("pkexec", &args, cb)?
        }
        DistroFamily::Unknown => false,
    };

    if !ok {
        return Err(format!(
            "Package manager failed installing dependencies: {}",
            pkgs.join(", ")
        ));
    }

    let still_missing = detect_missing_libs(binary);
    if still_missing.is_empty() {
        emit_log(cb, "All shared libraries verified via ldd.");
        Ok(())
    } else {
        emit_log(
            cb,
            format!("Warning: some libraries still reported missing: {}", still_missing.join(", ")),
        );
        Ok(())
    }
}

fn desktop_entry_content(bin_path: &Path, icon_path: &Path) -> String {
    format!(
        "[Desktop Entry]\n\
         Name=Formatex\n\
         Comment=Write Markdown, get a typeset PDF\n\
         Exec=\"{}\" %U\n\
         Icon={}\n\
         Terminal=false\n\
         Type=Application\n\
         Categories=Office;TextEditor;Utility;\n\
         MimeType=text/markdown;text/x-markdown;inode/directory;\n\
         StartupWMClass=formatex\n",
        bin_path.to_string_lossy(),
        icon_path.to_string_lossy()
    )
}

fn register_linux_desktop<F: FnMut(ProgressEvent)>(
    install_dir: &Path,
    bin_path: &Path,
    opts: &InstallOptions,
    cb: &mut F,
) -> Result<(), String> {
    let home = home_dir();

    // 1. Icon: write to install_dir (used as absolute Icon= path so KDE/Desktop shows it immediately)
    //    AND to hicolor icon theme for taskbar/launcher theme lookups.
    let local_icon = install_dir.join("formatex.png");
    fs::write(&local_icon, ICON_PNG)
        .map_err(|e| format!("Failed writing icon {}: {e}", local_icon.display()))?;
    let icon_dir = home.join(".local/share/icons/hicolor/128x128/apps");
    let _ = fs::create_dir_all(&icon_dir);
    let icon_dest = icon_dir.join("formatex.png");
    let _ = fs::write(&icon_dest, ICON_PNG);
    emit_log(cb, format!("Installed application icon: {}", local_icon.display()));

    // 2. ~/.local/bin/formatex symlink
    let local_bin = home.join(".local/bin");
    if fs::create_dir_all(&local_bin).is_ok() {
        let link = local_bin.join("formatex");
        let _ = fs::remove_file(&link);
        if std::os::unix::fs::symlink(bin_path, &link).is_ok() {
            emit_log(cb, format!("Created CLI symlink: {}", link.display()));
        }
    }

    // 3. Applications menu .desktop entry (with .md & folder Open With)
    if opts.register_context_menu {
        let apps_dir = home.join(".local/share/applications");
        fs::create_dir_all(&apps_dir)
            .map_err(|e| format!("Failed creating {}: {e}", apps_dir.display()))?;
        let desktop_file = apps_dir.join("formatex.desktop");
        fs::write(&desktop_file, desktop_entry_content(bin_path, &local_icon))
            .map_err(|e| format!("Failed writing {}: {e}", desktop_file.display()))?;
        emit_log(cb, format!("Created application menu entry: {}", desktop_file.display()));

        let _ = Command::new("update-desktop-database")
            .arg(&apps_dir)
            .output();
        let _ = Command::new("gtk-update-icon-cache")
            .args(["-f", "-t"])
            .arg(home.join(".local/share/icons/hicolor"))
            .output();
        // Refresh KDE Plasma application/icon cache if present
        if Command::new("kbuildsycoca6").arg("--noincremental").output().is_err() {
            let _ = Command::new("kbuildsycoca5").arg("--noincremental").output();
        }
    }

    // 4. Optional Desktop shortcut
    if opts.create_desktop_shortcut {
        let desk_dir = home.join("Desktop");
        if desk_dir.exists() {
            let desk_file = desk_dir.join("Formatex.desktop");
            if fs::write(&desk_file, desktop_entry_content(bin_path, &local_icon)).is_ok() {
                let _ = fs::set_permissions(&desk_file, fs::Permissions::from_mode(0o755));
                emit_log(cb, format!("Created Desktop shortcut: {}", desk_file.display()));
            }
        }
    }

    Ok(())
}

pub fn run_install<F: FnMut(ProgressEvent)>(
    current_exe: &Path,
    meta: &PayloadMeta,
    state: &SystemState,
    opts: &InstallOptions,
    mut cb: F,
) {
    emit_log(
        &mut cb,
        format!(
            "Starting Formatex v{} installation to {}",
            meta.version,
            opts.install_dir.display()
        ),
    );

    emit_stage(
        &mut cb,
        0.06,
        "Checking running processes...",
        "بررسی پروسه‌های در حال اجرا...",
    );
    stop_running_formatex(&mut cb);

    if !state.legacy_msi.is_empty() {
        emit_stage(
            &mut cb,
            0.14,
            "Removing legacy system package (.deb / .rpm)...",
            "پاکسازی پکیج قدیمی سیستم (.deb / .rpm)...",
        );
        cleanup_legacy_packages(state, &mut cb);
    }

    emit_stage(
        &mut cb,
        0.22,
        "Extracting Formatex...",
        "در حال استخراج فایل‌های Formatex...",
    );
    if let Err(e) = fs::create_dir_all(&opts.install_dir) {
        let msg = format!("Failed to create directory {}: {e}", opts.install_dir.display());
        emit_log(&mut cb, format!("ERROR: {msg}"));
        cb(ProgressEvent::Finished {
            success: false,
            message_en: msg,
            message_fa: format!("خطا در ساخت پوشه نصب: {e}"),
            launched_exe: None,
        });
        return;
    }

    let target_bin = opts.install_dir.join("formatex");
    emit_log(
        &mut cb,
        format!(
            "Decompressing payload ({:.2} MB -> {:.2} MB)...",
            meta.compressed_size as f64 / (1024.0 * 1024.0),
            meta.original_size as f64 / (1024.0 * 1024.0)
        ),
    );

    let mut last_emit = 0.22f32;
    if let Err(e) = payload::extract_payload(current_exe, meta, &target_bin, |written, total| {
        let frac = if total > 0 {
            (written as f32 / total as f32).clamp(0.0, 1.0)
        } else {
            1.0
        };
        let pct = 0.22 + frac * 0.50;
        if pct - last_emit >= 0.01 || written >= total {
            last_emit = pct;
            let mb_done = written as f64 / (1024.0 * 1024.0);
            let mb_tot = total as f64 / (1024.0 * 1024.0);
            emit_stage(
                &mut cb,
                pct,
                format!("Extracting Formatex... ({mb_done:.1} / {mb_tot:.1} MB)"),
                format!("در حال استخراج فایل‌ها... ({mb_done:.1} از {mb_tot:.1} مگابایت)"),
            );
        }
    }) {
        let msg = format!("Extraction failed: {e}");
        emit_log(&mut cb, format!("ERROR: {msg}"));
        cb(ProgressEvent::Finished {
            success: false,
            message_en: msg,
            message_fa: format!("خطا در استخراج فایل‌ها: {e}"),
            launched_exe: None,
        });
        return;
    }
    let _ = fs::set_permissions(&target_bin, fs::Permissions::from_mode(0o755));
    emit_log(&mut cb, "SHA-256 integrity check passed.");

    // Write lightweight uninstaller stub
    emit_stage(
        &mut cb,
        0.76,
        "Creating uninstaller...",
        "در حال ساخت برنامه حذف (Uninstaller)...",
    );
    let uninst_bin = opts.install_dir.join("uninstall");
    if let Err(e) = payload::copy_stub_only(current_exe, meta.stub_size, &uninst_bin) {
        emit_log(&mut cb, format!("Warning: could not write uninstall binary: {e}"));
    } else {
        let _ = fs::set_permissions(&uninst_bin, fs::Permissions::from_mode(0o755));
        emit_log(
            &mut cb,
            format!(
                "Created lightweight uninstaller ({:.2} MB).",
                meta.stub_size as f64 / (1024.0 * 1024.0)
            ),
        );
    }

    // Check & auto-install missing Linux shared library dependencies via ldd
    emit_stage(
        &mut cb,
        0.80,
        "Checking Linux shared libraries (ldd)...",
        "بررسی پیش‌نیازهای سیستمی لینوکس (ldd)...",
    );
    if let Err(e) = ensure_linux_dependencies(&target_bin, state.distro, &mut cb) {
        emit_log(&mut cb, format!("ERROR: {e}"));
        cb(ProgressEvent::Finished {
            success: false,
            message_en: e.clone(),
            message_fa: format!("خطا در نصب پیش‌نیازهای لینوکس: {e}"),
            launched_exe: None,
        });
        return;
    }

    // Desktop integration
    emit_stage(
        &mut cb,
        0.92,
        "Registering desktop entry & Open With...",
        "ثبت در منوی برنامه‌ها و باز کردن فایل‌های .md...",
    );
    if let Err(e) = register_linux_desktop(&opts.install_dir, &target_bin, opts, &mut cb) {
        emit_log(&mut cb, format!("ERROR: {e}"));
        cb(ProgressEvent::Finished {
            success: false,
            message_en: e.clone(),
            message_fa: format!("خطا در ثبت میانبر دسکتاپ: {e}"),
            launched_exe: None,
        });
        return;
    }

    let _ = write_install_state(&opts.install_dir, &meta.version);

    emit_stage(
        &mut cb,
        1.0,
        "Installation complete!",
        "نصب با موفقیت انجام شد!",
    );
    emit_log(&mut cb, "Formatex installation completed successfully.");
    cb(ProgressEvent::Finished {
        success: true,
        message_en: format!("Formatex v{} is ready to use.", meta.version),
        message_fa: format!("نسخه {} با موفقیت نصب شد و آماده استفاده است.", meta.version),
        launched_exe: Some(target_bin),
    });
}

pub fn run_uninstall<F: FnMut(ProgressEvent)>(
    _current_exe: &Path,
    state: &SystemState,
    opts: &UninstallOptions,
    mut cb: F,
) {
    emit_log(
        &mut cb,
        format!("Starting Formatex uninstallation from {}", opts.install_dir.display()),
    );

    emit_stage(
        &mut cb,
        0.15,
        "Closing running Formatex...",
        "بستن پروسه‌های در حال اجرا...",
    );
    stop_running_formatex(&mut cb);

    if !state.legacy_msi.is_empty() {
        emit_stage(
            &mut cb,
            0.30,
            "Removing legacy system package...",
            "پاکسازی پکیج قدیمی سیستم...",
        );
        cleanup_legacy_packages(state, &mut cb);
    }

    emit_stage(
        &mut cb,
        0.50,
        "Removing desktop entries & shortcuts...",
        "حذف میانبرها و فایل .desktop...",
    );
    let home = home_dir();
    let files_to_remove = [
        home.join(".local/share/applications/formatex.desktop"),
        home.join("Desktop/Formatex.desktop"),
        home.join(".local/bin/formatex"),
        home.join(".local/share/icons/hicolor/128x128/apps/formatex.png"),
        config_state_path(),
    ];
    for f in files_to_remove {
        if f.exists() || f.symlink_metadata().is_ok() {
            let _ = fs::remove_file(&f);
            emit_log(&mut cb, format!("Removed {}", f.display()));
        }
    }
    let _ = Command::new("update-desktop-database")
        .arg(home.join(".local/share/applications"))
        .output();

    emit_stage(
        &mut cb,
        0.72,
        "Removing application files...",
        "حذف فایل‌های برنامه...",
    );
    if opts.install_dir.exists() {
        match fs::remove_dir_all(&opts.install_dir) {
            Ok(()) => emit_log(&mut cb, format!("Removed {}", opts.install_dir.display())),
            Err(e) => emit_log(&mut cb, format!("Warning: could not remove {}: {e}", opts.install_dir.display())),
        }
    }

    if opts.delete_user_data {
        emit_stage(
            &mut cb,
            0.90,
            "Removing user data & documents...",
            "در حال حذف داده‌ها و اسناد کاربری...",
        );
        for data_dir in [&state.app_data_dir, &state.local_data_dir] {
            if data_dir.exists() {
                match fs::remove_dir_all(data_dir) {
                    Ok(()) => emit_log(&mut cb, format!("Deleted user data: {}", data_dir.display())),
                    Err(e) => emit_log(&mut cb, format!("Warning: failed deleting {}: {e}", data_dir.display())),
                }
            }
        }
    } else {
        emit_log(
            &mut cb,
            format!("User data preserved safely at {}", state.app_data_dir.display()),
        );
    }

    emit_stage(
        &mut cb,
        1.0,
        "Uninstallation complete!",
        "حذف برنامه با موفقیت انجام شد!",
    );
    cb(ProgressEvent::Finished {
        success: true,
        message_en: if opts.delete_user_data {
            "Formatex and all user data have been removed.".to_string()
        } else {
            "Formatex has been removed. Your documents and settings were kept safe.".to_string()
        },
        message_fa: if opts.delete_user_data {
            "برنامه Formatex و تمام داده‌های کاربری حذف شدند.".to_string()
        } else {
            "برنامه Formatex حذف شد. اسناد و تنظیمات شما دست‌نخورده باقی ماندند.".to_string()
        },
        launched_exe: None,
    });
}

pub fn launch_app(exe: &Path) {
    let _ = Command::new(exe).spawn();
}
