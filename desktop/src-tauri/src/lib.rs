//! TarkovFieldbook for Windows: a small shell around the published site. It shows the site in the
//! system's web view and gives it what a browser cannot: the game's log and screenshot folders
//! without asking each time, keys that work while the game has the focus, and notifications.
//!
//! What it never does is in desktop/README.md and ADR-001: it does not touch the game's process,
//! writes nothing in the game's folders, sends the game no keys and draws nothing over it. The
//! pages talk to the network, as they do in a browser; the shell itself does so for one thing
//! only, and only when it was built with a key for it: to update itself (update.rs).

mod bridge;
mod keys;
mod shell;
mod site;
mod tidy;
mod update;

use serde::Serialize;
use shell::{Shell, WINDOW};
use site::Go;
use std::path::{Path, PathBuf};
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Manager, State, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_window_state::StateFlags;

/// The site's background, so the window is never white while a page loads.
const BACKGROUND: tauri::window::Color = tauri::window::Color(0x11, 0x14, 0x0f, 0xff);

/// What the web view is started with on Windows. The first is what Tauri passes by default. The
/// rest keep the page awake while the game is in front of it: a web view otherwise slows a hidden
/// page's timers to a crawl, and the app is hidden exactly when it has to follow the game. The
/// last lets the Morse tones sound before the first click in the window.
#[cfg(windows)]
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,IntensiveWakeUpThrottling \
    --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows \
    --autoplay-policy=no-user-gesture-required";

/// The web view's arguments. A build for the end-to-end tests adds what the test driver asks for
/// through the environment (the port it talks to the web view on).
#[cfg(windows)]
fn browser_args() -> String {
    #[cfg(feature = "e2e")]
    if let Ok(more) = std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS") {
        return format!("{BROWSER_ARGS} {more}");
    }
    BROWSER_ARGS.to_string()
}

#[derive(Debug, Serialize)]
struct Start {
    /// Where the site is.
    site: String,
    /// The site has loaded here before, so its saved copy can start without a network.
    seen: bool,
    version: String,
}

/// The start page asks where to go.
#[tauri::command]
fn start_info(app: AppHandle, shell: State<'_, Shell>) -> Start {
    Start {
        site: site::site().into(),
        seen: shell.settings().seen,
        version: app.package_info().version.to_string(),
    }
}

/// Brings the window to the front: the app was started a second time.
fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(WINDOW) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// The app's own data folder (the settings; the web view keeps the site's memory beside it).
fn data_folder(app: &tauri::App) -> tauri::Result<PathBuf> {
    #[cfg(feature = "e2e")]
    if let Some(given) = std::env::var_os("TFB_DATA").filter(|v| !v.is_empty()) {
        return Ok(PathBuf::from(given));
    }
    app.path().app_local_data_dir()
}

/// Lets the test site use the bridge, as capabilities/site.json lets the real one: the same
/// permissions, another address. Only in a build for the end-to-end tests.
#[cfg(feature = "e2e")]
fn let_test_site_in(app: &tauri::App, site: &Url) -> tauri::Result<()> {
    let mut capability: serde_json::Value = serde_json::from_str(include_str!("../capabilities/site.json")).expect("site.json is JSON");
    capability["identifier"] = "site-e2e".into();
    capability["remote"]["urls"] = serde_json::json!([format!("{site}*")]);
    app.add_capability(capability.to_string())
}

fn open_window(app: &tauri::App, site: Url, data: &Path) -> tauri::Result<()> {
    let home = site.clone();
    let window = WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::App("index.html".into()))
        .title("TarkovFieldbook")
        .inner_size(1280.0, 860.0)
        .min_inner_size(400.0, 560.0)
        .center()
        .background_color(BACKGROUND)
        .initialization_script(include_str!("page.js"))
        // Files dropped on the page go to the page, as in a browser.
        .disable_drag_drop_handler()
        .zoom_hotkeys_enabled(true)
        .on_navigation(move |to| match site::judge(to, &home) {
            Go::Here => true,
            Go::Browser => {
                site::open_in_browser(to);
                false
            }
            Go::Nowhere => false,
        })
        // A link that asks for a new window (the wiki, GitHub) opens in the player's browser.
        .on_new_window(|to, _| {
            site::open_in_browser(&to);
            NewWindowResponse::Deny
        });
    #[cfg(windows)]
    let window = window.additional_browser_args(&browser_args());
    // A fresh browser memory for each run of the end-to-end tests.
    #[cfg(feature = "e2e")]
    let window = window.data_directory(data.join("webview"));
    let _ = (site, data);
    window.build()?;
    Ok(())
}

/// Whether this start may run beside another one. Never, but in the end-to-end tests of sharing
/// and chat, where two players' apps run on one computer (TFB_BESIDE).
fn beside() -> bool {
    #[cfg(feature = "e2e")]
    if std::env::var_os("TFB_BESIDE").is_some_and(|v| !v.is_empty()) {
        return true;
    }
    false
}

pub fn run() {
    let context = tauri::generate_context!();
    // A program built with a key updates itself; one built without asks nobody and installs nothing.
    let signed = cfg!(windows) && update::key(context.config()).is_some();
    let mut builder = tauri::Builder::default();
    // First, so a second start hands over to the first before anything else is set up.
    if !beside() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)));
    }
    #[cfg(windows)]
    if signed {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }
    builder
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().with_handler(keys::heard).build())
        .invoke_handler(tauri::generate_handler![
            start_info,
            bridge::bridge_hello,
            bridge::bridge_find,
            bridge::bridge_pick,
            bridge::bridge_list,
            bridge::bridge_read,
            bridge::bridge_watch,
            bridge::bridge_keys,
            bridge::bridge_notify,
            bridge::bridge_tidy,
            bridge::bridge_update,
        ])
        .setup(move |app| {
            let data = data_folder(app)?;
            // The end-to-end tests wait for the program they started to end, so they must know which it is.
            #[cfg(feature = "e2e")]
            let _ = std::fs::write(data.join("pid.txt"), std::process::id().to_string());
            app.manage(Shell::open(&data));
            app.manage(update::Updates::new(signed));
            let site = site::site();
            #[cfg(feature = "e2e")]
            let_test_site_in(app, &site)?;
            open_window(app, site, &data)?;
            update::watch(app.handle());
            Ok(())
        })
        .run(context)
        .expect("TarkovFieldbook could not start");
}
