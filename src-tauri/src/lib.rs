//! Hypeline for macOS: a thin native shell around the same React app the web uses.
//!
//! Native responsibilities live here, everything else stays in the frontend:
//!   - menu bar (tray) item with the next release countdown and a dropdown of the
//!     next tracked releases; the frontend pushes its contents via `update_tray`
//!   - app menus (incl. Edit, so Cmd+C/V work in text fields)
//!   - close-to-tray: closing the window hides it; Cmd+Q (or tray → Quit) quits
//!   - dock click re-opens the window
//!   - deep links (`hypeline://auth/callback?...`) bring the window forward; the
//!     frontend finishes sign-in
//!   - window size/position remembered; optional start at login (hidden in the tray)

use serde::Deserialize;
use tauri::{
    image::Image,
    menu::{Menu, MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder},
    tray::{TrayIcon, TrayIconBuilder},
    AppHandle, Emitter, Manager, RunEvent, WindowEvent, Wry,
};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_window_state::StateFlags;

const TRAY_ID: &str = "main";
/// Passed by the login item so a start at login stays out of the way.
const HIDDEN_ARG: &str = "--hidden";

/// One row of the tray dropdown, sent by the frontend.
#[derive(Deserialize)]
struct TrayRelease {
    id: i64,
    label: String,
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Show the window and tell the frontend to route to `path`.
fn open_path(app: &AppHandle, path: &str) {
    show_main(app);
    let _ = app.emit("navigate", path.to_string());
}

fn tray_menu(app: &AppHandle, releases: &[TrayRelease]) -> tauri::Result<Menu<Wry>> {
    let mut menu = MenuBuilder::new(app);
    if releases.is_empty() {
        menu = menu.item(&MenuItemBuilder::with_id("none", "No tracked releases with a date").enabled(false).build(app)?);
    } else {
        menu = menu.item(&MenuItemBuilder::with_id("header", "Next releases").enabled(false).build(app)?);
        for r in releases.iter().take(5) {
            menu = menu.item(&MenuItemBuilder::with_id(format!("game:{}", r.id), &r.label).build(app)?);
        }
        menu = menu.item(&MenuItemBuilder::with_id("nav:/tracked", "All tracked games…").build(app)?);
    }
    menu.separator()
        .item(&MenuItemBuilder::with_id("open", "Open Hypeline").build(app)?)
        .item(&MenuItemBuilder::with_id("quit", "Quit Hypeline").accelerator("CmdOrCtrl+Q").build(app)?)
        .build()
}

/// Called by the frontend whenever tracking or the date changes.
/// `title` is the text beside the menu bar icon, e.g. "GTA VI · 12d" (empty for icon only).
#[tauri::command]
fn update_tray(app: AppHandle, title: Option<String>, tooltip: Option<String>, releases: Vec<TrayRelease>) -> Result<(), String> {
    let tray: TrayIcon = app.tray_by_id(TRAY_ID).ok_or("tray not ready")?;
    let menu = tray_menu(&app, &releases).map_err(|e| e.to_string())?;
    tray.set_menu(Some(menu)).map_err(|e| e.to_string())?;
    tray.set_title(title.filter(|t| !t.is_empty())).map_err(|e| e.to_string())?;
    tray.set_tooltip(tooltip.or(Some("Hypeline".into()))).map_err(|e| e.to_string())?;
    Ok(())
}

fn app_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let app_sub = SubmenuBuilder::new(app, "Hypeline")
        .item(&PredefinedMenuItem::about(app, Some("About Hypeline"), None)?)
        .separator()
        .item(&MenuItemBuilder::with_id("nav:/settings", "Settings…").accelerator("CmdOrCtrl+,").build(app)?)
        .separator()
        .item(&PredefinedMenuItem::hide(app, None)?)
        .item(&PredefinedMenuItem::hide_others(app, None)?)
        .item(&PredefinedMenuItem::show_all(app, None)?)
        .separator()
        .item(&MenuItemBuilder::with_id("quit", "Quit Hypeline").accelerator("CmdOrCtrl+Q").build(app)?)
        .build()?;
    // Without an Edit menu, macOS webviews ignore Cmd+C / Cmd+V / Cmd+A.
    let edit = SubmenuBuilder::new(app, "Edit")
        .item(&PredefinedMenuItem::undo(app, None)?)
        .item(&PredefinedMenuItem::redo(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, None)?)
        .item(&PredefinedMenuItem::copy(app, None)?)
        .item(&PredefinedMenuItem::paste(app, None)?)
        .item(&PredefinedMenuItem::select_all(app, None)?)
        .build()?;
    let view = SubmenuBuilder::new(app, "View")
        .item(&MenuItemBuilder::with_id("nav:/", "Timeline").accelerator("CmdOrCtrl+1").build(app)?)
        .item(&MenuItemBuilder::with_id("nav:/calendar", "Calendar").accelerator("CmdOrCtrl+2").build(app)?)
        .item(&MenuItemBuilder::with_id("nav:/tracked", "Tracked").accelerator("CmdOrCtrl+3").build(app)?)
        .separator()
        .item(&PredefinedMenuItem::fullscreen(app, None)?)
        .build()?;
    let window = SubmenuBuilder::new(app, "Window")
        .item(&PredefinedMenuItem::minimize(app, None)?)
        .item(&PredefinedMenuItem::maximize(app, Some("Zoom"))?)
        .separator()
        // Cmd+W closes = hides to the menu bar (see CloseRequested below).
        .item(&PredefinedMenuItem::close_window(app, None)?)
        .build()?;
    MenuBuilder::new(app).items(&[&app_sub, &edit, &view, &window]).build()
}

/// Menu ids shared by the app menu and the tray menu.
fn handle_menu_id(app: &AppHandle, id: &str) {
    match id {
        "open" => show_main(app),
        "quit" => app.exit(0),
        _ if id.starts_with("game:") => open_path(app, &format!("/game/{}", &id[5..])),
        _ if id.starts_with("nav:") => open_path(app, &id[4..]),
        _ => {}
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        // Restore size/position, but never restore "hidden" (we hide on close).
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::all() & !StateFlags::VISIBLE)
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![HIDDEN_ARG])))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![update_tray])
        .setup(|app| {
            let handle = app.handle().clone();

            app.set_menu(app_menu(&handle)?)?;
            app.on_menu_event(|app, e| handle_menu_id(app, e.id().as_ref()));

            TrayIconBuilder::with_id(TRAY_ID)
                // Template image: macOS tints it for light/dark menu bars.
                .icon_templated(Image::from_bytes(include_bytes!("../icons/tray@2x.png"))?)
                .tooltip("Hypeline")
                .menu(&tray_menu(&handle, &[])?)
                .show_menu_on_left_click(true)
                .on_menu_event(|app, e| handle_menu_id(app, e.id().as_ref()))
                .build(app)?;

            // A deep link (e.g. the sign-in email) should surface the app; the
            // frontend's onOpenUrl listener handles the URL itself.
            let dl = handle.clone();
            app.deep_link().on_open_url(move |_| show_main(&dl));

            if std::env::args().any(|a| a == HIDDEN_ARG) {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.hide();
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Close button / Cmd+W: keep running in the menu bar.
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Hypeline");

    app.run(|handle, event| {
        // Clicking the dock icon while the window is hidden.
        if let RunEvent::Reopen { has_visible_windows, .. } = event {
            if !has_visible_windows {
                show_main(handle);
            }
        }
    });
}
