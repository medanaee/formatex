#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod engine;
mod payload;

use engine::{InstallOptions, ProgressEvent, UninstallOptions};
use slint::ComponentHandle;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

slint::include_modules!();

fn main() -> Result<(), slint::PlatformError> {
    let current_exe = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("formatex-installer.exe"));
    let args: Vec<String> = std::env::args().collect();
    let force_uninstall = args.iter().any(|a| a.eq_ignore_ascii_case("--uninstall"));

    let payload_meta = payload::read_payload_meta(&current_exe).ok().flatten();
    let sys_state = Arc::new(engine::detect_system_state());

    let ui = InstallerWindow::new()?;
    ui.set_is_linux(cfg!(target_os = "linux"));
    ui.set_dark_mode(sys_state.system_dark_mode);
    ui.set_user_data_path(sys_state.app_data_dir.to_string_lossy().to_string().into());

    let has_payload = payload_meta.is_some();
    ui.set_has_payload(has_payload);

    let display_version = payload_meta
        .as_ref()
        .map(|m| m.version.clone())
        .or_else(|| sys_state.effective_existing_version())
        .unwrap_or_else(|| "0.10.8".to_string());
    ui.set_app_version(display_version.into());

    let existing_dir = sys_state.effective_existing_dir();
    let initial_dir = existing_dir
        .clone()
        .unwrap_or_else(|| sys_state.default_install_dir.clone());
    ui.set_install_dir(initial_dir.to_string_lossy().to_string().into());

    ui.set_has_existing_install(sys_state.has_any_install());
    ui.set_existing_version(
        sys_state
            .effective_existing_version()
            .unwrap_or_else(|| "existing".to_string())
            .into(),
    );
    ui.set_has_legacy_install(!sys_state.legacy_nsis.is_empty() || !sys_state.legacy_msi.is_empty());

    if force_uninstall || !has_payload {
        ui.set_page("uninstall".into());
    } else {
        ui.set_page("install".into());
    }

    let launched_exe_slot: Arc<Mutex<Option<PathBuf>>> = Arc::new(Mutex::new(None));

    // Browse folder
    {
        let ui_weak = ui.as_weak();
        ui.on_browse_folder(move || {
            if let Some(ui) = ui_weak.upgrade() {
                let current = PathBuf::from(ui.get_install_dir().as_str());
                let mut dialog = rfd::FileDialog::new();
                if current.exists() {
                    dialog = dialog.set_directory(&current);
                }
                if let Some(chosen) = dialog.pick_folder() {
                    ui.set_install_dir(chosen.to_string_lossy().to_string().into());
                }
            }
        });
    }

    // Copy logs
    {
        let ui_weak = ui.as_weak();
        ui.on_copy_logs(move || {
            if let Some(ui) = ui_weak.upgrade() {
                let text = ui.get_logs_text().to_string();
                if let Ok(mut cb) = arboard::Clipboard::new() {
                    let _ = cb.set_text(text);
                    ui.set_logs_copied(true);
                }
            }
        });
    }

    // Start Install
    {
        let ui_weak = ui.as_weak();
        let current_exe = current_exe.clone();
        let payload_meta = payload_meta.clone();
        let sys_state = sys_state.clone();
        let launched_slot = launched_exe_slot.clone();

        ui.on_start_install(move || {
            let Some(meta) = payload_meta.clone() else {
                return;
            };
            let Some(ui) = ui_weak.upgrade() else {
                return;
            };
            let opts = InstallOptions {
                install_dir: PathBuf::from(ui.get_install_dir().as_str()),
                create_desktop_shortcut: ui.get_create_desktop_shortcut(),
                register_context_menu: ui.get_register_context_menu(),
            };
            ui.set_logs_text("".into());
            ui.set_logs_copied(false);
            ui.set_progress(0.02);
            ui.set_page("progress".into());

            let ui_thread = ui_weak.clone();
            let exe = current_exe.clone();
            let state = sys_state.clone();
            let slot = launched_slot.clone();

            std::thread::spawn(move || {
                engine::run_install(&exe, &meta, &state, &opts, |ev| {
                    let ui_cb = ui_thread.clone();
                    let slot_cb = slot.clone();
                    let _ = slint::invoke_from_event_loop(move || {
                        if let Some(ui) = ui_cb.upgrade() {
                            apply_event(&ui, ev, &slot_cb);
                        }
                    });
                });
            });
        });
    }

    // Start Uninstall
    {
        let ui_weak = ui.as_weak();
        let current_exe = current_exe.clone();
        let sys_state = sys_state.clone();
        let launched_slot = launched_exe_slot.clone();

        ui.on_start_uninstall(move || {
            let Some(ui) = ui_weak.upgrade() else {
                return;
            };
            let delete_data = ui.get_delete_user_data() && ui.get_confirm_delete_input() == "DELETE";
            let opts = UninstallOptions {
                install_dir: PathBuf::from(ui.get_install_dir().as_str()),
                delete_user_data: delete_data,
            };
            ui.set_logs_text("".into());
            ui.set_logs_copied(false);
            ui.set_progress(0.05);
            ui.set_page("progress".into());

            let ui_thread = ui_weak.clone();
            let exe = current_exe.clone();
            let state = sys_state.clone();
            let slot = launched_slot.clone();

            std::thread::spawn(move || {
                engine::run_uninstall(&exe, &state, &opts, |ev| {
                    let ui_cb = ui_thread.clone();
                    let slot_cb = slot.clone();
                    let _ = slint::invoke_from_event_loop(move || {
                        if let Some(ui) = ui_cb.upgrade() {
                            apply_event(&ui, ev, &slot_cb);
                        }
                    });
                });
            });
        });
    }

    // Launch App
    {
        let ui_weak = ui.as_weak();
        let slot = launched_exe_slot.clone();
        ui.on_launch_app(move || {
            if let Ok(guard) = slot.lock() {
                if let Some(exe) = guard.as_ref() {
                    engine::launch_app(exe);
                }
            }
            if let Some(ui) = ui_weak.upgrade() {
                let _ = ui.hide();
            }
        });
    }

    // Close Window
    {
        let ui_weak = ui.as_weak();
        ui.on_close_window(move || {
            if let Some(ui) = ui_weak.upgrade() {
                let _ = ui.hide();
            }
        });
    }

    // Minimize Window
    {
        let ui_weak = ui.as_weak();
        ui.on_minimize_window(move || {
            if let Some(ui) = ui_weak.upgrade() {
                ui.window().set_minimized(true);
            }
        });
    }

    // Native Frameless Window Drag (Win32 HTCAPTION on Windows, winit drag_window on Wayland/X11)
    {
        #[cfg(not(windows))]
        let ui_weak = ui.as_weak();
        ui.on_start_drag(move || {
            #[cfg(windows)]
            win32_nc_action(2);
            #[cfg(not(windows))]
            if let Some(ui) = ui_weak.upgrade() {
                use slint::platform::{PointerEventButton, WindowEvent};
                use slint::winit_030::WinitWindowAccessor;
                let win = ui.window();
                let _ = win.with_winit_window(|w| {
                    let _ = w.drag_window();
                });
                // Wayland/X11 compositor takes over the pointer during drag_window() and consumes
                // the real mouse release; release Slint's TouchArea grab immediately so clicks stay responsive.
                win.dispatch_event(WindowEvent::PointerReleased {
                    position: slint::LogicalPosition::new(0.0, 0.0),
                    button: PointerEventButton::Left,
                });
            }
        });
    }

    // Apply native Windows 11 DWM rounded corners once the window is created
    #[cfg(windows)]
    let _corner_timer = {
        let timer = slint::Timer::default();
        timer.start(
            slint::TimerMode::SingleShot,
            std::time::Duration::from_millis(60),
            || {
                apply_win11_rounded_corners();
            },
        );
        timer
    };

    ui.run()
}

#[cfg(windows)]
fn win32_nc_action(hit_test: usize) {
    unsafe {
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetActiveWindow, ReleaseCapture};
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            PostMessageW, SendMessageW, WM_LBUTTONUP, WM_NCLBUTTONDOWN,
        };
        let hwnd = GetActiveWindow();
        if !hwnd.is_null() {
            ReleaseCapture();
            SendMessageW(hwnd, WM_NCLBUTTONDOWN, hit_test, 0);
            // Win32's modal drag/resize loop consumes the real WM_LBUTTONUP;
            // synthesize it back to winit/Slint so TouchArea never stays stuck pressed.
            PostMessageW(hwnd, WM_LBUTTONUP, 0, 0);
        }
    }
}

#[cfg(windows)]
fn apply_win11_rounded_corners() {
    unsafe {
        use windows_sys::Win32::Graphics::Dwm::{
            DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND,
        };
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::GetActiveWindow;
        use windows_sys::Win32::UI::WindowsAndMessaging::FindWindowW;
        let title: Vec<u16> = "Formatex Setup\0".encode_utf16().collect();
        let mut hwnd = FindWindowW(std::ptr::null(), title.as_ptr());
        if hwnd.is_null() {
            hwnd = GetActiveWindow();
        }
        if !hwnd.is_null() {
            let pref: i32 = DWMWCP_ROUND;
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_WINDOW_CORNER_PREFERENCE as u32,
                &pref as *const i32 as *const core::ffi::c_void,
                std::mem::size_of::<i32>() as u32,
            );
        }
    }
}

fn apply_event(
    ui: &InstallerWindow,
    ev: ProgressEvent,
    launched_slot: &Arc<Mutex<Option<PathBuf>>>,
) {
    match ev {
        ProgressEvent::Stage {
            percent,
            stage_en,
            stage_fa,
        } => {
            ui.set_progress(percent);
            ui.set_stage_en(stage_en.into());
            ui.set_stage_fa(stage_fa.into());
        }
        ProgressEvent::Log(line) => {
            let mut current = ui.get_logs_text().to_string();
            if !current.is_empty() {
                current.push('\n');
            }
            current.push_str(&line);
            ui.set_logs_text(current.into());
        }
        ProgressEvent::Finished {
            success,
            message_en,
            message_fa,
            launched_exe,
        } => {
            ui.set_finished_success(success);
            ui.set_done_message_en(message_en.into());
            ui.set_done_message_fa(message_fa.into());
            let has_exe = launched_exe.is_some();
            if let Ok(mut guard) = launched_slot.lock() {
                *guard = launched_exe;
            }
            ui.set_can_launch(has_exe);
            ui.set_page("done".into());
        }
    }
}
