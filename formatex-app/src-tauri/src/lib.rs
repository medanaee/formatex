mod clipboard;
mod compile;
mod components;
mod engine;
mod fonts;
mod html_export;
mod ide;
mod links;
mod marketplace;
mod packages;
mod remote;
mod themes;
mod typ_blocks;
mod watcher;
mod world;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let builder = tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_clipboard_manager::init())
    .plugin(tauri_plugin_sql::Builder::default().build())
    .invoke_handler(tauri::generate_handler![
      compile::compile_project,
      compile::export_pdf,
      compile::export_html,
      compile::preview_html,
      compile::prepare_document,
      compile::render_document_graphic,
      compile::finish_document_html,
      compile::document_asset,
      compile::project_preview,
      compile::project_set_root,
      watcher::project_watch,
      ide::typst_complete,
      ide::typst_jump_from_click,
      ide::typst_jump_to_cursor,
      watcher::project_unwatch,
      compile::fonts_list,
      compile::fonts_reload,
      remote::remote_sync,
      clipboard::clipboard_import,
      clipboard::clipboard_image,
      remote::remote_list,
      remote::remote_file,
      components::components_list,
      components::component_source,
      components::component_readme,
      components::component_packages,
      components::component_save,
      components::component_delete,
      components::component_set_enabled,
      components::component_set_prefix,
      components::components_dir,
      components::components_open_dir,
      marketplace::marketplace_index,
      marketplace::marketplace_readme,
      marketplace::marketplace_install_global,
      marketplace::marketplace_install_project,
      components::engine_schema,
      components::project_schema,
      components::themes_set,
      window_set_glass,
      take_launch_target,
    ]);

  // Desktop-only single-instance in production builds only (in `tauri dev` / `dev:release`, a zombie process from
  // a previous dev session can hold the Windows Named Mutex and make every new dev launch exit with -1).
  #[cfg(all(desktop, not(dev)))]
  let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
    use tauri::{Emitter, Manager};
    if let Some(win) = app.get_webview_window("main") {
      let _ = win.unminimize();
      let _ = win.show();
      let _ = win.set_focus();
    }
    if let Some(target) = detect_launch_target_from_args(argv.iter().skip(1).map(|s| s.as_str())) {
      let _ = app.emit("open-launch-target", target);
    }
  }));

  builder
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      let engine = compile::init(app.handle())?;
      let _ = watcher::watch_components(app.handle().clone(), engine.clone());
      tauri::Manager::manage(app, engine);
      tauri::Manager::manage(app, LaunchTargetState(std::sync::Mutex::new(detect_launch_target())));
      Ok(())
    })
    // The window is gone: the app ends, whatever is still running
    .on_window_event(|_window, event| {
      if let tauri::WindowEvent::Destroyed = event {
        end_soon();
      }
    })
    .build(tauri::generate_context!())
    .expect("error while building tauri application")
    .run(|_app, event| {
      if let tauri::RunEvent::Exit = event {
        end_soon();
      }
    });
}

#[derive(Clone, serde::Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
enum LaunchTarget {
  File { path: String, name: String, content: String },
  Folder { path: String },
}

struct LaunchTargetState(std::sync::Mutex<Option<LaunchTarget>>);

fn normalize_fs_path(path: &std::path::Path) -> String {
  let canonical = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
  let text = canonical.to_string_lossy().into_owned();
  #[cfg(target_os = "windows")]
  if let Some(stripped) = text.strip_prefix(r"\\?\") {
    return stripped.to_string();
  }
  text
}

#[allow(dead_code)]
fn detect_launch_target_from_args<'a, I>(args: I) -> Option<LaunchTarget>
where
  I: IntoIterator<Item = &'a str>,
{
  for s in args {
    if s.is_empty() || s.starts_with('-') {
      continue;
    }
    let p = std::path::PathBuf::from(s);
    if p.is_dir() {
      return Some(LaunchTarget::Folder { path: normalize_fs_path(&p) });
    }
    if p.is_file() {
      let content = std::fs::read_to_string(&p).ok()?;
      let name = p.file_stem().and_then(|n| n.to_str()).unwrap_or("Untitled").to_string();
      return Some(LaunchTarget::File {
        path: normalize_fs_path(&p),
        name,
        content,
      });
    }
  }
  None
}

fn detect_launch_target() -> Option<LaunchTarget> {
  #[cfg(desktop)]
  {
    let args: Vec<String> = std::env::args_os()
      .skip(1)
      .map(|a| a.to_string_lossy().into_owned())
      .collect();
    return detect_launch_target_from_args(args.iter().map(|s| s.as_str()));
  }
  #[cfg(not(desktop))]
  None
}

#[tauri::command]
fn take_launch_target(state: tauri::State<'_, LaunchTargetState>) -> Option<LaunchTarget> {
  state.0.lock().ok().and_then(|mut guard| guard.take())
}

#[tauri::command]
fn window_set_glass(window: tauri::WebviewWindow, mode: String, dark: bool) -> Result<(), String> {
  #[cfg(target_os = "windows")]
  {
    use tauri::window::{Color, Effect, EffectsBuilder};
    let _ = window.set_theme(Some(if dark { tauri::Theme::Dark } else { tauri::Theme::Light }));
    let effects = match mode.as_str() {
      "mica" => Some(EffectsBuilder::new().effects([Effect::Mica]).build()),
      "acrylic" => {
        let tint = if dark { Color(24, 24, 28, 125) } else { Color(250, 250, 252, 145) };
        Some(EffectsBuilder::new().effects([Effect::Acrylic]).color(tint).build())
      }
      _ => None,
    };
    window.set_effects(effects).map_err(|e| e.to_string())?;
  }
  #[cfg(not(target_os = "windows"))]
  {
    let _ = (window, mode, dark);
  }
  Ok(())
}

/// Ends the process after a short grace. Folders that are watched are let go of first (a watcher is a handle on a folder with a read waiting on
/// it, and a static is not dropped when the process ends), but that happens on a thread of its own: if letting one go waits for something
/// that never comes (it did, now and then, and the closed window stayed on the screen as a ghost until the machine was restarted), the
/// process still ends, 1.5 seconds later, instead of hanging.
fn end_soon() {
  use std::sync::atomic::{AtomicBool, Ordering};
  static ENDING: AtomicBool = AtomicBool::new(false);
  if ENDING.swap(true, Ordering::SeqCst) {
    return;
  }
  std::thread::spawn(watcher::stop_all);
  std::thread::spawn(|| {
    std::thread::sleep(std::time::Duration::from_millis(1500));
    std::process::exit(0);
  });
}
