//! The bridge: everything the site may ask the shell for, and nothing else is given to any page
//! (capabilities/site.json). The site does the thinking; the shell finds two folders, lists them,
//! reads a log from where the site stopped, says when something changed, hears the Morse keys,
//! shows a notification, moves old screenshots to the recycle bin and updates the program.
//!
//! No command takes a path. A log is named by its session folder and its file, and both names are
//! checked (fieldbook_core::names) before they are looked for inside the Logs folder; the folders
//! themselves come from the system or from the player's own hand in the system's folder picker.

use crate::keys;
use crate::shell::{tell, Event, Folder, Kind, Shell};
use crate::tidy::{self, Tidied};
use crate::update;
use fieldbook_core::list::{self, LogFile};
use fieldbook_core::read::{self, Piece};
use fieldbook_core::tidy::Days;
use fieldbook_core::watch::{Change, Watch};
use fieldbook_core::{find, Error};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::time::Duration;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_notification::NotificationExt;

/// The bridge's version. The site asks for it and uses only what that version has.
pub const API: u32 = 1;

/// Why a command could not do what it was asked: a short word the site knows.
type Fail = &'static str;

/// No folder of that kind is known.
const NO_FOLDER: Fail = "no-folder";

fn fail(error: Error) -> Fail {
    error.code()
}

#[derive(Debug, Serialize)]
pub struct Hello {
    api: u32,
    /// The program's version ("0.1.0").
    version: String,
    os: &'static str,
    logs: Folder,
    shots: Folder,
    keys: keys::Report,
    update: update::Report,
}

/// The site says hello when it starts: what the shell is, and the folders as they are now. From
/// here on the shell knows the site has loaded once, so its saved copy can start without a network.
#[tauri::command(async)]
pub fn bridge_hello(app: AppHandle, shell: State<'_, Shell>) -> Hello {
    if !shell.settings().seen {
        shell.change(|s| s.seen = true);
    }
    Hello {
        api: API,
        version: app.package_info().version.to_string(),
        os: std::env::consts::OS,
        logs: shell.info(Kind::Logs),
        shots: shell.info(Kind::Shots),
        keys: keys::report(&app),
        update: update::report(&app),
    }
}

/// Looks for a folder again; with `forget`, the player's own choice is dropped first.
#[tauri::command(async)]
pub fn bridge_find(shell: State<'_, Shell>, kind: Kind, forget: bool) -> Folder {
    if forget {
        shell.change(|s| match kind {
            Kind::Logs => s.logs = None,
            Kind::Shots => s.shots = None,
        });
    }
    shell.search();
    shell.info(kind)
}

/// The player picks a folder in the system's own folder picker. For the logs, the game's folder,
/// its Logs folder or one session all mean the Logs folder. None: the picker was closed.
#[tauri::command]
pub async fn bridge_pick(app: AppHandle, kind: Kind) -> Result<Option<Folder>, Fail> {
    let from = app.state::<Shell>().folder(kind).filter(|f| f.is_dir());
    let Some(choice) = pick_folder(&app, kind, from).await else {
        return Ok(None);
    };
    let folder = match kind {
        Kind::Logs => find::logs_from_choice(&choice),
        Kind::Shots => choice,
    };
    if !folder.is_dir() {
        return Err(Error::NotFound.code());
    }
    let shell = app.state::<Shell>();
    shell.change(|s| match kind {
        Kind::Logs => s.logs = Some(folder),
        Kind::Shots => s.shots = Some(folder),
    });
    Ok(Some(shell.info(kind)))
}

/// The system's folder picker, on the main thread as Windows wants it, over the app's window.
#[cfg(all(windows, not(feature = "e2e")))]
async fn pick_folder(app: &AppHandle, kind: Kind, from: Option<PathBuf>) -> Option<PathBuf> {
    let (answer, mut asked) = tauri::async_runtime::channel(1);
    let window = app.get_webview_window(crate::shell::WINDOW);
    let title = match kind {
        Kind::Logs => "TarkovFieldbook: Logs",
        Kind::Shots => "TarkovFieldbook: Screenshots",
    };
    app.run_on_main_thread(move || {
        let mut dialog = rfd::FileDialog::new().set_title(title);
        if let Some(window) = &window {
            dialog = dialog.set_parent(window);
        }
        if let Some(from) = from.or_else(|| match kind {
            Kind::Logs => None,
            Kind::Shots => find::documents(),
        }) {
            dialog = dialog.set_directory(from);
        }
        let _ = answer.blocking_send(dialog.pick_folder());
    })
    .ok()?;
    asked.recv().await.flatten()
}

/// The end-to-end tests cannot click in a system dialog: the picker's answer is TFB_PICK.
#[cfg(feature = "e2e")]
async fn pick_folder(_: &AppHandle, _: Kind, _: Option<PathBuf>) -> Option<PathBuf> {
    std::env::var_os("TFB_PICK").filter(|p| !p.is_empty()).map(PathBuf::from)
}

/// The app is for Windows; on another system (a developer's) there is no picker.
#[cfg(all(not(windows), not(feature = "e2e")))]
async fn pick_folder(_: &AppHandle, _: Kind, _: Option<PathBuf>) -> Option<PathBuf> {
    None
}

/// What to list.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum What {
    /// The Logs folder's sessions, oldest first.
    Sessions,
    /// One session's log files, with their sizes.
    Logs,
    /// The names of the screenshots with a position.
    Shots,
}

#[derive(Debug, Default, Serialize)]
pub struct Listing {
    /// A fingerprint of the listing: sent back with the next question, the answer is just `same`
    /// while nothing changed, so a long list of screenshots is not sent again and again.
    stamp: String,
    same: bool,
    names: Vec<String>,
    files: Vec<LogFile>,
}

#[tauri::command(async)]
pub fn bridge_list(shell: State<'_, Shell>, what: What, session: Option<String>, stamp: Option<String>) -> Result<Listing, Fail> {
    let mut listing = match what {
        What::Sessions => {
            let names = list::sessions(&shell.folder(Kind::Logs).ok_or(NO_FOLDER)?).map_err(fail)?;
            Listing {
                stamp: list::stamp(names.iter().map(String::as_str)),
                names,
                ..Listing::default()
            }
        }
        What::Logs => {
            let session = session.ok_or(Error::BadName.code())?;
            let files = list::log_files(&shell.folder(Kind::Logs).ok_or(NO_FOLDER)?, &session).map_err(fail)?;
            Listing {
                stamp: list::files_stamp(&files),
                files,
                ..Listing::default()
            }
        }
        What::Shots => {
            let names = list::shots(&shell.folder(Kind::Shots).ok_or(NO_FOLDER)?).map_err(fail)?;
            Listing {
                stamp: list::stamp(names.iter().map(String::as_str)),
                names,
                ..Listing::default()
            }
        }
    };
    if stamp.is_some_and(|before| before == listing.stamp) {
        listing = Listing {
            stamp: listing.stamp,
            same: true,
            ..Listing::default()
        };
    }
    Ok(listing)
}

/// Reads a log of a session from a byte offset: whole lines, at most a megabyte at a time.
#[tauri::command(async)]
pub fn bridge_read(shell: State<'_, Shell>, session: String, file: String, from: u64) -> Result<Piece, Fail> {
    read::read_log(&shell.folder(Kind::Logs).ok_or(NO_FOLDER)?, &session, &file, from).map_err(fail)
}

/// Starts telling the site when the folders it follows change (`tfb-shell` events with "logs" or
/// "shots"), in place of any watch before it. With neither, the shell looks in no folder at all.
///
/// The shell looks once a second, at names and sizes only. The site cannot be left to do it: a
/// page's timers are slowed while the game is in front of it.
#[tauri::command(async)]
pub fn bridge_watch(app: AppHandle, shell: State<'_, Shell>, logs: bool, shots: bool) {
    let me = shell.watching.fetch_add(1, Ordering::SeqCst) + 1;
    if !logs && !shots {
        return;
    }
    let spawned = std::thread::Builder::new().name("watch".into()).spawn(move || {
        let shell = app.state::<Shell>();
        let mut watch = Watch::new();
        while shell.watching.load(Ordering::SeqCst) == me {
            let logs = logs.then(|| shell.folder(Kind::Logs)).flatten();
            let shots = shots.then(|| shell.folder(Kind::Shots)).flatten();
            for change in watch.look(logs.as_deref(), shots.as_deref()) {
                tell(
                    &app,
                    match change {
                        Change::Logs => Event::Logs,
                        Change::Shots => Event::Shots,
                    },
                );
            }
            std::thread::sleep(Duration::from_secs(1));
        }
    });
    if let Err(error) = spawned {
        eprintln!("the folders are not watched: {error}");
    }
}

/// Takes the Morse keys the site wants, in place of those held before, and says which it got.
#[tauri::command(async)]
pub fn bridge_keys(app: AppHandle, want: keys::Want) -> keys::Report {
    keys::apply(&app, &want)
}

/// A title or a body as a notification shows it: no control characters, and not too long.
fn clip(text: &str, longest: usize) -> String {
    text.chars()
        .filter(|c| !c.is_control())
        .take(longest)
        .collect::<String>()
        .trim()
        .to_string()
}

/// Shows a Windows notification (a countdown is done, a friend wrote).
#[tauri::command(async)]
pub fn bridge_notify(app: AppHandle, shell: State<'_, Shell>, title: String, body: Option<String>) -> Result<(), Fail> {
    let title = clip(&title, 120);
    if title.is_empty() {
        return Err(Error::BadName.code());
    }
    if !shell.may_notify() {
        return Err("too-many");
    }
    let body = body.map(|b| clip(&b, 400)).filter(|b| !b.is_empty());
    #[cfg(feature = "e2e")]
    written_down(&title, body.as_deref());
    let mut notification = app.notification().builder().title(title);
    if let Some(body) = body {
        notification = notification.body(body);
    }
    notification.show().map_err(|_| "io")
}

/// Moves the screenshots with a position in their name that are older than `days` days to the
/// recycle bin, or (`dry`) only counts them. The site says how old and nothing else: which files
/// those are is the shell's own finding, in the Screenshots folder alone (see tidy.rs).
#[tauri::command(async)]
pub fn bridge_tidy(shell: State<'_, Shell>, days: u32, dry: bool) -> Result<Tidied, Fail> {
    let days = Days::new(days).ok_or("bad-days")?;
    let folder = shell.folder(Kind::Shots).ok_or(NO_FOLDER)?;
    // One run at a time: a second one waits, and then finds what the first left.
    let _one = shell.tidying.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    tidy::tidy(&folder, days, dry).map_err(fail)
}

/// What the shell knows of a newer version of the program (`look`), after asking GitHub again
/// (`check`), or: install it (`install`). The site says when; what is installed, and from where,
/// is the shell's own business (see update.rs). After an install that works there is no answer:
/// the program has ended, and the installer starts the new one.
#[tauri::command]
pub async fn bridge_update(app: AppHandle, act: update::Act) -> Result<update::Report, Fail> {
    match act {
        update::Act::Look => {}
        update::Act::Check => update::check(&app, false).await?,
        update::Act::Install => update::install(&app).await?,
    }
    Ok(update::report(&app))
}

/// A build for the end-to-end tests also writes each notification down, since a test cannot read
/// the screen's corner: a line of JSON in notices.txt, in the folder the test gave.
#[cfg(feature = "e2e")]
fn written_down(title: &str, body: Option<&str>) {
    use std::io::Write;
    let Some(data) = std::env::var_os("TFB_DATA") else { return };
    let file = std::path::Path::new(&data).join("notices.txt");
    if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(file) {
        let _ = writeln!(file, "{}", serde_json::json!({ "title": title, "body": body }));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_notification_shows_plain_text_of_a_sane_length() {
        assert_eq!(clip("  Generator nivå 2 är klar\n", 120), "Generator nivå 2 är klar");
        assert_eq!(clip("a\u{0}b\u{7}c\r\nd", 120), "abcd");
        assert_eq!(clip(&"å".repeat(500), 120).chars().count(), 120);
        assert_eq!(clip("\n\t", 120), "");
    }
}
