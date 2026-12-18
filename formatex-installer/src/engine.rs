use crate::payload::{self, PayloadMeta};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
use winreg::enums::*;
#[cfg(windows)]
use winreg::RegKey;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const WEBVIEW2_BOOTSTRAPPER_URL: &str = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

#[derive(Debug, Clone)]
pub struct LegacyNsis {
    pub reg_subkey: String,
    pub uninstall_cmd: String,
    pub install_dir: Option<PathBuf>,
    pub version: Option<String>,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct LegacyMsi {
    pub product_code: String,
    pub version: Option<String>,
    pub install_dir: Option<PathBuf>,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct SystemState {
    pub custom_install_dir: Option<PathBuf>,
    pub installed_version: Option<String>,
    pub legacy_nsis: Vec<LegacyNsis>,
    pub legacy_msi: Vec<LegacyMsi>,
    pub default_install_dir: PathBuf,
    pub app_data_dir: PathBuf,
    pub local_data_dir: PathBuf,
    pub webview2_installed: bool,
    pub system_dark_mode: bool,
}

impl SystemState {
    pub fn has_any_install(&self) -> bool {
        self.custom_install_dir.is_some()
            || !self.legacy_nsis.is_empty()
            || !self.legacy_msi.is_empty()
    }

    pub fn effective_existing_dir(&self) -> Option<PathBuf> {
        if let Some(dir) = &self.custom_install_dir {
            return Some(dir.clone());
        }
        if let Some(nsis) = self.legacy_nsis.first() {
            if let Some(dir) = &nsis.install_dir {
                return Some(dir.clone());
            }
        }
        None
    }

    pub fn effective_existing_version(&self) -> Option<String> {
        self.installed_version
            .clone()
            .or_else(|| self.legacy_nsis.first().and_then(|n| n.version.clone()))
            .or_else(|| self.legacy_msi.first().and_then(|m| m.version.clone()))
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
    #[cfg(windows)]
    {
        use windows_sys::Win32::Foundation::SYSTEMTIME;
        use windows_sys::Win32::System::SystemInformation::GetLocalTime;
        let mut st: SYSTEMTIME = unsafe { std::mem::zeroed() };
        unsafe { GetLocalTime(&mut st) };
        format!("{:02}:{:02}:{:02}", st.wHour, st.wMinute, st.wSecond)
    }
    #[cfg(not(windows))]
    {
        "00:00:00".to_string()
    }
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

pub fn detect_system_state() -> SystemState {
    let local_app_data = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Users\Default\AppData\Local"));
    let roaming_app_data = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Users\Default\AppData\Roaming"));

    let default_install_dir = local_app_data.join("Formatex");
    let app_data_dir = roaming_app_data.join("com.formatex.org");
    let local_data_dir = local_app_data.join("com.formatex.org");

    let mut custom_install_dir: Option<PathBuf> = None;
    let mut installed_version: Option<String> = None;
    let mut legacy_nsis = Vec::new();
    let mut legacy_msi = Vec::new();

    #[cfg(windows)]
    {
        // 1. Scan HKCU Uninstall keys (our custom installer + legacy NSIS)
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if let Ok(uninst) = hkcu.open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Uninstall")
        {
            for name in uninst.enum_keys().flatten() {
                let Ok(sub) = uninst.open_subkey(&name) else {
                    continue;
                };
                let display_name: String = sub.get_value("DisplayName").unwrap_or_default();
                if !display_name.eq_ignore_ascii_case("Formatex") {
                    continue;
                }
                let version: Option<String> = sub.get_value("DisplayVersion").ok();
                let loc: Option<PathBuf> = sub
                    .get_value::<String, _>("InstallLocation")
                    .ok()
                    .filter(|s| !s.trim().is_empty())
                    .map(|s| PathBuf::from(s.trim_matches('"')));
                let is_custom: u32 = sub.get_value("FormatexCustomInstaller").unwrap_or(0);
                if is_custom == 1 {
                    custom_install_dir = loc;
                    installed_version = version;
                } else {
                    let uninstall_cmd: String = sub.get_value("UninstallString").unwrap_or_default();
                    legacy_nsis.push(LegacyNsis {
                        reg_subkey: name,
                        uninstall_cmd,
                        install_dir: loc,
                        version,
                    });
                }
            }
        }

        // 2. Scan HKLM Uninstall keys (legacy WiX MSI — both 64-bit and WOW6432Node)
        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
        for root_path in [
            r"Software\Microsoft\Windows\CurrentVersion\Uninstall",
            r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
        ] {
            if let Ok(uninst) = hklm.open_subkey(root_path) {
                for name in uninst.enum_keys().flatten() {
                    let Ok(sub) = uninst.open_subkey(&name) else {
                        continue;
                    };
                    let display_name: String = sub.get_value("DisplayName").unwrap_or_default();
                    if !display_name.eq_ignore_ascii_case("Formatex") {
                        continue;
                    }
                    let version: Option<String> = sub.get_value("DisplayVersion").ok();
                    let loc: Option<PathBuf> = sub
                        .get_value::<String, _>("InstallLocation")
                        .ok()
                        .filter(|s| !s.trim().is_empty())
                        .map(|s| PathBuf::from(s.trim_matches('"')));
                    let windows_installer: u32 = sub.get_value("WindowsInstaller").unwrap_or(0);
                    if windows_installer == 1 || (name.starts_with('{') && name.ends_with('}')) {
                        if !legacy_msi.iter().any(|m: &LegacyMsi| m.product_code == name) {
                            legacy_msi.push(LegacyMsi {
                                product_code: name,
                                version,
                                install_dir: loc,
                            });
                        }
                    }
                }
            }
        }
    }

    // Fallback: if formatex.exe exists in default_install_dir without registry entry
    if custom_install_dir.is_none()
        && legacy_nsis.is_empty()
        && default_install_dir.join("formatex.exe").exists()
    {
        custom_install_dir = Some(default_install_dir.clone());
    }

    SystemState {
        custom_install_dir,
        installed_version,
        legacy_nsis,
        legacy_msi,
        default_install_dir,
        app_data_dir,
        local_data_dir,
        webview2_installed: is_webview2_installed(),
        system_dark_mode: is_system_dark_mode(),
    }
}

pub fn is_system_dark_mode() -> bool {
    #[cfg(windows)]
    {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if let Ok(key) =
            hkcu.open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
        {
            let light: u32 = key.get_value("AppsUseLightTheme").unwrap_or(1);
            return light == 0;
        }
    }
    true
}

pub fn is_webview2_installed() -> bool {
    #[cfg(windows)]
    {
        const CLIENT_GUID: &str = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
        let paths = [
            (
                HKEY_LOCAL_MACHINE,
                format!(r"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{CLIENT_GUID}"),
            ),
            (
                HKEY_LOCAL_MACHINE,
                format!(r"SOFTWARE\Microsoft\EdgeUpdate\Clients\{CLIENT_GUID}"),
            ),
            (
                HKEY_CURRENT_USER,
                format!(r"Software\Microsoft\EdgeUpdate\Clients\{CLIENT_GUID}"),
            ),
        ];
        for (hive, path) in paths {
            let root = RegKey::predef(hive);
            if let Ok(key) = root.open_subkey(&path) {
                if let Ok(pv) = key.get_value::<String, _>("pv") {
                    if !pv.is_empty() && pv != "0.0.0.0" {
                        return true;
                    }
                }
            }
        }
        false
    }
    #[cfg(not(windows))]
    {
        true
    }
}

#[cfg(windows)]
fn stop_running_formatex<F: FnMut(ProgressEvent)>(cb: &mut F) {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows_sys::Win32::System::Threading::{
        OpenProcess, TerminateProcess, WaitForSingleObject, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE,
    };

    let current_pid = std::process::id();
    let mut terminated = 0u32;

    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == windows_sys::Win32::Foundation::INVALID_HANDLE_VALUE {
            return;
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        if Process32FirstW(snap, &mut entry) != 0 {
            loop {
                let end = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let name = String::from_utf16_lossy(&entry.szExeFile[..end]);
                if name.eq_ignore_ascii_case("formatex.exe") && entry.th32ProcessID != current_pid {
                    emit_log(
                        cb,
                        format!("Closing running Formatex process (PID {})...", entry.th32ProcessID),
                    );
                    let handle = OpenProcess(
                        PROCESS_TERMINATE | PROCESS_SYNCHRONIZE,
                        0,
                        entry.th32ProcessID,
                    );
                    if !handle.is_null() {
                        TerminateProcess(handle, 0);
                        WaitForSingleObject(handle, 5000);
                        CloseHandle(handle);
                        terminated += 1;
                    }
                }
                if Process32NextW(snap, &mut entry) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snap);
    }

    if terminated > 0 {
        std::thread::sleep(Duration::from_millis(400));
        emit_log(cb, format!("Closed {terminated} running Formatex instance(s)."));
    } else {
        emit_log(cb, "No running Formatex process detected.");
    }
}

#[cfg(windows)]
fn cleanup_legacy_installs<F: FnMut(ProgressEvent)>(
    state: &SystemState,
    target_dir: &Path,
    cb: &mut F,
) {
    // 1. Clean legacy NSIS installs
    for nsis in &state.legacy_nsis {
        emit_log(
            cb,
            format!(
                "Found legacy NSIS installation ({}), removing cleanly...",
                nsis.reg_subkey
            ),
        );
        let uninst_exe = nsis.uninstall_cmd.trim().trim_matches('"');
        if !uninst_exe.is_empty() && Path::new(uninst_exe).exists() {
            emit_log(cb, format!("Running legacy uninstaller silently: {uninst_exe} /S"));
            match Command::new(uninst_exe)
                .arg("/S")
                .creation_flags(CREATE_NO_WINDOW)
                .status()
            {
                Ok(s) => emit_log(cb, format!("Legacy NSIS uninstaller exited with {s}.")),
                Err(e) => emit_log(cb, format!("Warning: legacy NSIS uninstaller error: {e}")),
            }
            std::thread::sleep(Duration::from_millis(500));
        }
        // Clean up leftover registry entry if NSIS didn't remove it
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if let Ok(uninst) = hkcu.open_subkey_with_flags(
            r"Software\Microsoft\Windows\CurrentVersion\Uninstall",
            KEY_WRITE,
        ) {
            let _ = uninst.delete_subkey_all(&nsis.reg_subkey);
        }
        // Remove old install directory if it's different from target_dir and not user data
        if let Some(old_dir) = &nsis.install_dir {
            if !paths_equal(old_dir, target_dir) && old_dir.exists() {
                emit_log(cb, format!("Removing legacy NSIS folder: {}", old_dir.display()));
                let _ = fs::remove_dir_all(old_dir);
            }
        }
    }

    // 2. Clean legacy WiX MSI installs (requires UAC via ShellExecuteW "runas" for per-machine MSI)
    for msi in &state.legacy_msi {
        emit_log(
            cb,
            format!(
                "Found legacy MSI installation ({}), uninstalling via msiexec...",
                msi.product_code
            ),
        );
        let args = format!("/x {} /qn /norestart", msi.product_code);
        match run_elevated_and_wait("msiexec.exe", &args) {
            Ok(code) => emit_log(cb, format!("Legacy MSI uninstall completed (exit code {code}).")),
            Err(e) => emit_log(
                cb,
                format!("Warning: could not remove legacy MSI ({e}). Continuing installation."),
            ),
        }
    }
}

#[cfg(windows)]
fn run_elevated_and_wait(file: &str, params: &str) -> Result<u32, String> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{
        GetExitCodeProcess, WaitForSingleObject, INFINITE,
    };
    use windows_sys::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_HIDE;

    let verb: Vec<u16> = "runas\0".encode_utf16().collect();
    let file_w: Vec<u16> = file.encode_utf16().chain(std::iter::once(0)).collect();
    let params_w: Vec<u16> = params.encode_utf16().chain(std::iter::once(0)).collect();

    let mut info: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
    info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
    info.fMask = SEE_MASK_NOCLOSEPROCESS;
    info.lpVerb = verb.as_ptr();
    info.lpFile = file_w.as_ptr();
    info.lpParameters = params_w.as_ptr();
    info.nShow = SW_HIDE;

    let ok = unsafe { ShellExecuteExW(&mut info) };
    if ok == 0 {
        return Err("UAC elevation was cancelled or failed".to_string());
    }
    let mut exit_code: u32 = 0;
    if !info.hProcess.is_null() {
        unsafe {
            WaitForSingleObject(info.hProcess, INFINITE);
            GetExitCodeProcess(info.hProcess, &mut exit_code);
            CloseHandle(info.hProcess);
        }
    }
    Ok(exit_code)
}

#[cfg(windows)]
fn ensure_webview2<F: FnMut(ProgressEvent)>(cb: &mut F) -> Result<(), String> {
    if is_webview2_installed() {
        emit_log(cb, "Microsoft Edge WebView2 Runtime is already installed.");
        return Ok(());
    }

    emit_log(
        cb,
        "WebView2 Runtime not detected. Downloading official Microsoft Evergreen Bootstrapper...",
    );
    emit_stage(
        cb,
        0.24,
        "Downloading WebView2 Runtime...",
        "در حال دانلود پیش‌نیاز WebView2...",
    );

    let temp_exe = std::env::temp_dir().join("MicrosoftEdgeWebview2Setup.exe");
    let dl = Command::new("curl.exe")
        .args(["-fsSL", "-o", &temp_exe.to_string_lossy(), WEBVIEW2_BOOTSTRAPPER_URL])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Failed to invoke curl.exe for WebView2 download: {e}"))?;
    if !dl.success() {
        return Err(format!("Failed to download WebView2 bootstrapper (exit {dl})"));
    }
    let bytes = fs::metadata(&temp_exe).map(|m| m.len()).unwrap_or(0);

    emit_log(
        cb,
        format!(
            "Downloaded WebView2 bootstrapper ({:.2} MB). Installing silently...",
            bytes as f64 / (1024.0 * 1024.0)
        ),
    );
    emit_stage(
        cb,
        0.30,
        "Installing WebView2 Runtime...",
        "در حال نصب پیش‌نیاز WebView2...",
    );

    let status = Command::new(&temp_exe)
        .args(["/silent", "/install"])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Failed running WebView2 installer: {e}"))?;
    let _ = fs::remove_file(&temp_exe);

    if status.success() || is_webview2_installed() {
        emit_log(cb, "WebView2 Runtime installed successfully.");
        Ok(())
    } else {
        Err(format!("WebView2 installer exited with status {status}"))
    }
}

#[cfg(windows)]
fn register_windows_integration<F: FnMut(ProgressEvent)>(
    install_dir: &Path,
    exe_path: &Path,
    uninst_path: &Path,
    version: &str,
    original_size_bytes: u64,
    register_context_menu: bool,
    cb: &mut F,
) -> Result<(), String> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let exe_str = exe_path.to_string_lossy().to_string();
    let dir_str = install_dir.to_string_lossy().to_string();
    let uninst_str = format!("\"{}\" --uninstall", uninst_path.to_string_lossy());
    let size_kb = (original_size_bytes / 1024).max(1) as u32;

    // 1. Add / Remove Programs (Uninstall)
    emit_log(cb, "Registering in Windows Apps & Features (HKCU\\...\\Uninstall\\Formatex)...");
    let (uninst, _) = hkcu
        .create_subkey(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Formatex")
        .map_err(|e| format!("Failed writing Uninstall registry key: {e}"))?;
    uninst.set_value("DisplayName", &"Formatex").ok();
    uninst.set_value("DisplayVersion", &version).ok();
    uninst.set_value("Publisher", &"Formatex").ok();
    uninst.set_value("InstallLocation", &dir_str).ok();
    uninst.set_value("DisplayIcon", &format!("{exe_str},0")).ok();
    uninst.set_value("UninstallString", &uninst_str).ok();
    uninst.set_value("QuietUninstallString", &uninst_str).ok();
    uninst.set_value("EstimatedSize", &size_kb).ok();
    uninst.set_value("NoModify", &1u32).ok();
    uninst.set_value("NoRepair", &1u32).ok();
    uninst.set_value("FormatexCustomInstaller", &1u32).ok();

    // 2. App Paths (Win+R -> formatex)
    emit_log(cb, "Registering App Paths (Win+R -> formatex)...");
    if let Ok((app_paths, _)) =
        hkcu.create_subkey(r"Software\Microsoft\Windows\CurrentVersion\App Paths\formatex.exe")
    {
        app_paths.set_value("", &exe_str).ok();
        app_paths.set_value("Path", &dir_str).ok();
    }

    // 3. Open With for .md / .markdown (does NOT hijack default .md handler)
    emit_log(cb, "Registering Open With handler for .md and .markdown files...");
    if let Ok((app_key, _)) = hkcu.create_subkey(r"Software\Classes\Applications\formatex.exe") {
        app_key.set_value("FriendlyAppName", &"Formatex").ok();
        if let Ok((icon, _)) = app_key.create_subkey("DefaultIcon") {
            icon.set_value("", &format!("{exe_str},0")).ok();
        }
        if let Ok((cmd, _)) = app_key.create_subkey(r"shell\open\command") {
            cmd.set_value("", &format!("\"{exe_str}\" \"%1\"")).ok();
        }
        if let Ok((supported, _)) = app_key.create_subkey("SupportedTypes") {
            supported.set_value(".md", &"").ok();
            supported.set_value(".markdown", &"").ok();
        }
    }

    if let Ok((progid, _)) = hkcu.create_subkey(r"Software\Classes\Formatex.Markdown") {
        progid.set_value("", &"Formatex Markdown Document").ok();
        if let Ok((icon, _)) = progid.create_subkey("DefaultIcon") {
            icon.set_value("", &format!("{exe_str},0")).ok();
        }
        if let Ok((cmd, _)) = progid.create_subkey(r"shell\open\command") {
            cmd.set_value("", &format!("\"{exe_str}\" \"%1\"")).ok();
        }
    }

    for ext in [".md", ".markdown"] {
        if let Ok((owp, _)) = hkcu.create_subkey(format!(r"Software\Classes\{ext}\OpenWithProgids"))
        {
            owp.set_value("Formatex.Markdown", &"").ok();
        }
    }

    // 4. Folder Context Menu ("Open with Formatex")
    if register_context_menu {
        emit_log(cb, "Registering folder context menu ('Open with Formatex')...");
        if let Ok((dir_shell, _)) =
            hkcu.create_subkey(r"Software\Classes\Directory\shell\Formatex")
        {
            dir_shell.set_value("", &"Open with Formatex").ok();
            dir_shell.set_value("Icon", &format!("{exe_str},0")).ok();
            if let Ok((cmd, _)) = dir_shell.create_subkey("command") {
                cmd.set_value("", &format!("\"{exe_str}\" \"%1\"")).ok();
            }
        }
        if let Ok((bg_shell, _)) =
            hkcu.create_subkey(r"Software\Classes\Directory\Background\shell\Formatex")
        {
            bg_shell.set_value("", &"Open with Formatex").ok();
            bg_shell.set_value("Icon", &format!("{exe_str},0")).ok();
            if let Ok((cmd, _)) = bg_shell.create_subkey("command") {
                cmd.set_value("", &format!("\"{exe_str}\" \"%V\"")).ok();
            }
        }
    }

    notify_shell_assoc_changed();
    Ok(())
}

#[cfg(windows)]
fn unregister_windows_integration<F: FnMut(ProgressEvent)>(cb: &mut F) {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    emit_log(cb, "Removing Windows registry entries and shell associations...");

    let keys_to_delete = [
        r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Formatex",
        r"Software\Microsoft\Windows\CurrentVersion\App Paths\formatex.exe",
        r"Software\Classes\Applications\formatex.exe",
        r"Software\Classes\Formatex.Markdown",
        r"Software\Classes\Directory\shell\Formatex",
        r"Software\Classes\Directory\Background\shell\Formatex",
    ];
    for key in keys_to_delete {
        let _ = hkcu.delete_subkey_all(key);
    }

    for ext in [".md", ".markdown"] {
        if let Ok(owp) = hkcu.open_subkey_with_flags(
            format!(r"Software\Classes\{ext}\OpenWithProgids"),
            KEY_WRITE,
        ) {
            let _ = owp.delete_value("Formatex.Markdown");
        }
    }

    notify_shell_assoc_changed();
}

#[cfg(windows)]
fn notify_shell_assoc_changed() {
    use windows_sys::Win32::UI::Shell::{SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNF_FLUSH};
    unsafe {
        SHChangeNotify(
            SHCNE_ASSOCCHANGED as i32,
            SHCNF_FLUSH,
            std::ptr::null(),
            std::ptr::null(),
        );
    }
}

#[cfg(windows)]
fn create_shortcut(target: &Path, shortcut_path: &Path, working_dir: &Path) -> Result<(), String> {
    if let Some(parent) = shortcut_path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let mut sl = mslnk::ShellLink::new(target)
        .map_err(|e| format!("Failed creating ShellLink: {e}"))?;
    sl.set_working_dir(Some(working_dir.to_string_lossy().to_string()));
    sl.set_name(Some("Formatex".to_string()));
    sl.set_icon_location(Some(target.to_string_lossy().to_string()));
    sl.create_lnk(shortcut_path)
        .map_err(|e| format!("Failed writing shortcut {}: {e}", shortcut_path.display()))
}

fn start_menu_shortcut_path() -> Option<PathBuf> {
    std::env::var_os("APPDATA").map(|p| {
        PathBuf::from(p)
            .join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs")
            .join("Formatex.lnk")
    })
}

fn desktop_shortcut_path() -> Option<PathBuf> {
    std::env::var_os("USERPROFILE").map(|p| PathBuf::from(p).join("Desktop").join("Formatex.lnk"))
}

fn paths_equal(a: &Path, b: &Path) -> bool {
    a.to_string_lossy()
        .trim_end_matches(['\\', '/'])
        .eq_ignore_ascii_case(b.to_string_lossy().trim_end_matches(['\\', '/']))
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

    // Stage 1: Stop running app
    emit_stage(
        &mut cb,
        0.06,
        "Checking running processes...",
        "بررسی پروسه‌های در حال اجرا...",
    );
    #[cfg(windows)]
    stop_running_formatex(&mut cb);

    // Stage 2: Clean legacy NSIS/MSI installs
    if !state.legacy_nsis.is_empty() || !state.legacy_msi.is_empty() {
        emit_stage(
            &mut cb,
            0.14,
            "Removing legacy installations...",
            "پاکسازی نسخه‌های قدیمی (MSI / NSIS)...",
        );
        #[cfg(windows)]
        cleanup_legacy_installs(state, &opts.install_dir, &mut cb);
    }

    // Stage 3: Check WebView2
    emit_stage(
        &mut cb,
        0.22,
        "Checking WebView2 Runtime...",
        "بررسی پیش‌نیاز WebView2...",
    );
    #[cfg(windows)]
    if let Err(e) = ensure_webview2(&mut cb) {
        emit_log(&mut cb, format!("ERROR: {e}"));
        cb(ProgressEvent::Finished {
            success: false,
            message_en: e.clone(),
            message_fa: format!("خطا در نصب WebView2: {e}"),
            launched_exe: None,
        });
        return;
    }

    // Stage 4: Extract LZMA2 payload with real byte-by-byte progress (0.35 -> 0.82)
    emit_stage(
        &mut cb,
        0.35,
        "Extracting Formatex...",
        "در حال استخراج فایل‌های Formatex...",
    );
    if let Err(e) = fs::create_dir_all(&opts.install_dir) {
        let msg = format!("Failed to create directory {}: {e}", opts.install_dir.display());
        emit_log(&mut cb, format!("ERROR: {msg}"));
        cb(ProgressEvent::Finished {
            success: false,
            message_en: msg.clone(),
            message_fa: format!("خطا در ساخت پوشه نصب: {e}"),
            launched_exe: None,
        });
        return;
    }

    let target_exe = opts.install_dir.join("formatex.exe");
    emit_log(
        &mut cb,
        format!(
            "Decompressing payload ({:.2} MB -> {:.2} MB)...",
            meta.compressed_size as f64 / (1024.0 * 1024.0),
            meta.original_size as f64 / (1024.0 * 1024.0)
        ),
    );

    let mut last_percent_emit = 0.35f32;
    if let Err(e) = payload::extract_payload(current_exe, meta, &target_exe, |written, total| {
        let frac = if total > 0 {
            (written as f32 / total as f32).clamp(0.0, 1.0)
        } else {
            1.0
        };
        let pct = 0.35 + frac * 0.47;
        if pct - last_percent_emit >= 0.01 || written >= total {
            last_percent_emit = pct;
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
    emit_log(&mut cb, "SHA-256 integrity check passed.");

    // Stage 5: Write lightweight uninstaller stub (without payload)
    emit_stage(
        &mut cb,
        0.85,
        "Creating uninstaller...",
        "در حال ساخت برنامه حذف (Uninstaller)...",
    );
    let uninst_exe = opts.install_dir.join("uninstall.exe");
    if let Err(e) = payload::copy_stub_only(current_exe, meta.stub_size, &uninst_exe) {
        emit_log(&mut cb, format!("Warning: could not write uninstall.exe: {e}"));
    } else {
        emit_log(
            &mut cb,
            format!(
                "Created lightweight uninstall.exe ({:.2} MB).",
                meta.stub_size as f64 / (1024.0 * 1024.0)
            ),
        );
    }

    // Stage 6: Register Windows integration
    emit_stage(
        &mut cb,
        0.90,
        "Registering application & file associations...",
        "ثبت برنامه در ویندوز و منوی Open With...",
    );
    #[cfg(windows)]
    if let Err(e) = register_windows_integration(
        &opts.install_dir,
        &target_exe,
        &uninst_exe,
        &meta.version,
        meta.original_size,
        opts.register_context_menu,
        &mut cb,
    ) {
        emit_log(&mut cb, format!("ERROR: {e}"));
        cb(ProgressEvent::Finished {
            success: false,
            message_en: e.clone(),
            message_fa: format!("خطا در ثبت رجیستری ویندوز: {e}"),
            launched_exe: None,
        });
        return;
    }

    // Stage 7: Shortcuts
    emit_stage(
        &mut cb,
        0.96,
        "Creating shortcuts...",
        "در حال ساخت میانبرها...",
    );
    #[cfg(windows)]
    {
        if let Some(sm) = start_menu_shortcut_path() {
            match create_shortcut(&target_exe, &sm, &opts.install_dir) {
                Ok(()) => emit_log(&mut cb, format!("Created Start Menu shortcut: {}", sm.display())),
                Err(e) => emit_log(&mut cb, format!("Warning: Start Menu shortcut failed: {e}")),
            }
        }
        if opts.create_desktop_shortcut {
            if let Some(desk) = desktop_shortcut_path() {
                match create_shortcut(&target_exe, &desk, &opts.install_dir) {
                    Ok(()) => emit_log(&mut cb, format!("Created Desktop shortcut: {}", desk.display())),
                    Err(e) => emit_log(&mut cb, format!("Warning: Desktop shortcut failed: {e}")),
                }
            }
        }
    }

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
        launched_exe: Some(target_exe),
    });
}

pub fn run_uninstall<F: FnMut(ProgressEvent)>(
    current_exe: &Path,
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
    #[cfg(windows)]
    stop_running_formatex(&mut cb);

    // Clean any legacy MSI/NSIS too if present
    if !state.legacy_nsis.is_empty() || !state.legacy_msi.is_empty() {
        emit_stage(
            &mut cb,
            0.30,
            "Removing legacy installations...",
            "پاکسازی نسخه‌های قدیمی...",
        );
        #[cfg(windows)]
        cleanup_legacy_installs(state, &opts.install_dir, &mut cb);
    }

    emit_stage(
        &mut cb,
        0.45,
        "Removing registry entries...",
        "حذف ورودی‌های رجیستری ویندوز...",
    );
    #[cfg(windows)]
    unregister_windows_integration(&mut cb);

    emit_stage(
        &mut cb,
        0.60,
        "Removing shortcuts...",
        "حذف میانبرها...",
    );
    if let Some(sm) = start_menu_shortcut_path() {
        if sm.exists() {
            let _ = fs::remove_file(&sm);
            emit_log(&mut cb, format!("Removed Start Menu shortcut: {}", sm.display()));
        }
    }
    if let Some(desk) = desktop_shortcut_path() {
        if desk.exists() {
            let _ = fs::remove_file(&desk);
            emit_log(&mut cb, format!("Removed Desktop shortcut: {}", desk.display()));
        }
    }

    emit_stage(
        &mut cb,
        0.75,
        "Removing application files...",
        "حذف فایل‌های برنامه...",
    );
    let exe_in_dir = opts.install_dir.join("formatex.exe");
    if exe_in_dir.exists() {
        match fs::remove_file(&exe_in_dir) {
            Ok(()) => emit_log(&mut cb, format!("Removed {}", exe_in_dir.display())),
            Err(e) => emit_log(&mut cb, format!("Warning: could not remove formatex.exe: {e}")),
        }
    }

    let uninst_in_dir = opts.install_dir.join("uninstall.exe");
    let running_self_uninstaller = paths_equal(current_exe, &uninst_in_dir);
    if !running_self_uninstaller {
        if uninst_in_dir.exists() {
            let _ = fs::remove_file(&uninst_in_dir);
        }
        if opts.install_dir.exists() {
            let _ = fs::remove_dir_all(&opts.install_dir);
            emit_log(&mut cb, format!("Removed {}", opts.install_dir.display()));
        }
    } else {
        // Schedule self-deletion after this process exits
        #[cfg(windows)]
        {
            let dir_s = opts.install_dir.to_string_lossy().to_string();
            let cmd = format!("timeout /t 2 /nobreak >nul & rmdir /s /q \"{dir_s}\"");
            let _ = Command::new("cmd.exe")
                .args(["/C", &cmd])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
            emit_log(
                &mut cb,
                "Scheduled automatic cleanup of uninstall.exe after exit.",
            );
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
            format!(
                "User data preserved safely at {}",
                state.app_data_dir.display()
            ),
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
