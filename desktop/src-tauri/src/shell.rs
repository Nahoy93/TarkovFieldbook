//! What the shell keeps while it runs: the folders, the little it remembers between starts, and
//! the way it tells the site that something happened.

use crate::keys;
use fieldbook_core::list;
use fieldbook_core::settings::{self, Settings};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicU64;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

/// The window's name in the capabilities.
pub const WINDOW: &str = "main";

/// The two folders of the game the shell looks in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Logs,
    Shots,
}

/// A folder, as the site is told about it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Folder {
    /// Where it is, to show the player. None: not found, and none chosen.
    pub path: Option<String>,
    /// The folder's own name.
    pub name: Option<String>,
    /// The player chose it; else the shell found it.
    pub chosen: bool,
    /// It is there now.
    pub there: bool,
    /// How many sessions a Logs folder holds (none or the wrong folder: 0).
    pub sessions: Option<usize>,
}

/// The folders found without the player's help.
#[derive(Debug, Clone, Default)]
struct Found {
    logs: Option<PathBuf>,
    shots: Option<PathBuf>,
}

/// Something the site is told as it happens.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "t", rename_all = "lowercase")]
pub enum Event {
    /// A session came, or a log of the newest session grew.
    Logs,
    /// A screenshot with a position came or went.
    Shots,
    /// One of the Morse keys, heard while any program has the focus.
    Key {
        id: keys::Key,
        down: bool,
        /// Milliseconds since the shell started: what the lengths of dots, dashes and pauses are measured by.
        at: f64,
    },
    /// A newer version of the program is out, and the shell had not heard of it before.
    Update { version: String },
}

pub struct Shell {
    /// The settings file.
    file: PathBuf,
    settings: Mutex<Settings>,
    found: Mutex<Option<Found>>,
    /// The number of the watch that is on now: a watch stops when another one has started.
    pub watching: AtomicU64,
    pub keys: Mutex<keys::Held>,
    started: Instant,
    /// When the last notifications were shown.
    notices: Mutex<Vec<Instant>>,
    /// Held while old screenshots are moved to the recycle bin: one run at a time.
    pub tidying: Mutex<()>,
}

/// At most this many notifications a minute: a page gone wrong cannot flood the screen.
const NOTICES_A_MINUTE: usize = 12;

impl Shell {
    /// The shell's state, with the settings of the last run from `data` (the app's own data folder).
    pub fn open(data: &Path) -> Self {
        let file = data.join("settings.json");
        Self {
            settings: Mutex::new(settings::load(&file)),
            file,
            found: Mutex::new(None),
            watching: AtomicU64::new(0),
            keys: Mutex::new(keys::Held::default()),
            started: Instant::now(),
            notices: Mutex::new(Vec::new()),
            tidying: Mutex::new(()),
        }
    }

    pub fn settings(&self) -> Settings {
        self.settings.lock().unwrap().clone()
    }

    /// The app's own data folder, where the settings are.
    #[cfg(feature = "e2e")]
    pub fn data(&self) -> &Path {
        self.file.parent().unwrap_or(Path::new("."))
    }

    /// Changes the settings and saves them. A save that fails (a full disk) costs only the memory
    /// of the change: the next start asks or searches again.
    pub fn change(&self, change: impl FnOnce(&mut Settings)) {
        let mut settings = self.settings.lock().unwrap();
        change(&mut settings);
        if let Err(error) = settings::save(&self.file, &settings) {
            eprintln!("the settings were not saved: {error}");
        }
    }

    /// Milliseconds since the shell started.
    pub fn at(&self) -> f64 {
        self.started.elapsed().as_secs_f64() * 1000.0
    }

    /// Looks for the game's folders again (the registry, Steam's library list, Documents).
    pub fn search(&self) {
        *self.found.lock().unwrap() = Some(search());
    }

    fn found(&self) -> Found {
        self.found.lock().unwrap().get_or_insert_with(search).clone()
    }

    /// The folder the player chose, if any.
    fn chosen(&self, kind: Kind) -> Option<PathBuf> {
        let settings = self.settings.lock().unwrap();
        match kind {
            Kind::Logs => settings.logs.clone(),
            Kind::Shots => settings.shots.clone(),
        }
    }

    /// The folder in use: the one the player chose, else the one found. A chosen folder that is
    /// gone (the game was moved) gives way to a found one that is there.
    pub fn folder(&self, kind: Kind) -> Option<PathBuf> {
        let found = || match kind {
            Kind::Logs => self.found().logs,
            Kind::Shots => self.found().shots,
        };
        match self.chosen(kind) {
            Some(chosen) if chosen.is_dir() => Some(chosen),
            Some(chosen) => found().filter(|f| f.is_dir()).or(Some(chosen)),
            None => found(),
        }
    }

    pub fn info(&self, kind: Kind) -> Folder {
        let folder = self.folder(kind);
        let chosen = folder.is_some() && self.chosen(kind) == folder;
        Folder {
            path: folder.as_ref().map(|f| f.display().to_string()),
            name: folder
                .as_ref()
                .and_then(|f| f.file_name())
                .map(|n| n.to_string_lossy().into_owned()),
            chosen,
            there: folder.as_ref().is_some_and(|f| f.is_dir()),
            sessions: match (kind, &folder) {
                (Kind::Logs, Some(folder)) => Some(list::sessions(folder).map(|s| s.len()).unwrap_or(0)),
                _ => None,
            },
        }
    }

    /// Whether one more notification may show now.
    pub fn may_notify(&self) -> bool {
        let mut notices = self.notices.lock().unwrap();
        let now = Instant::now();
        notices.retain(|at| now.duration_since(*at) < Duration::from_secs(60));
        if notices.len() >= NOTICES_A_MINUTE {
            return false;
        }
        notices.push(now);
        true
    }
}

/// Finds the game's folders. A build for the end-to-end tests is told them instead (TFB_LOGS and
/// TFB_SHOTS; unset or empty: not found), so a test never depends on what is installed.
fn search() -> Found {
    #[cfg(feature = "e2e")]
    {
        let given = |name: &str| std::env::var_os(name).filter(|v| !v.is_empty()).map(PathBuf::from);
        Found {
            logs: given("TFB_LOGS"),
            shots: given("TFB_SHOTS"),
        }
    }
    #[cfg(not(feature = "e2e"))]
    {
        use fieldbook_core::find;
        Found {
            logs: find::find_logs(find::system_registry().as_ref()),
            shots: find::find_shots(find::documents().as_deref()),
        }
    }
}

/// Tells the page in the window that something happened: an event `tfb-shell` on its window, with
/// the event as its detail. The site listens for it (src/desktop/bridge.ts); the start page does not.
pub fn tell(app: &AppHandle, event: Event) {
    let Some(window) = app.get_webview_window(WINDOW) else { return };
    let Ok(detail) = serde_json::to_string(&event) else { return };
    let _ = window.eval(format!("window.dispatchEvent(new CustomEvent('tfb-shell',{{detail:{detail}}}))"));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn events_are_told_in_the_words_the_site_listens_for() {
        let json = |event| serde_json::to_string(&event).unwrap();
        assert_eq!(json(Event::Logs), r#"{"t":"logs"}"#);
        assert_eq!(json(Event::Shots), r#"{"t":"shots"}"#);
        assert_eq!(
            json(Event::Key {
                id: keys::Key::Morse,
                down: true,
                at: 1234.5
            }),
            r#"{"t":"key","id":"morse","down":true,"at":1234.5}"#
        );
        assert_eq!(
            json(Event::Update { version: "0.2.0".into() }),
            r#"{"t":"update","version":"0.2.0"}"#
        );
    }

    #[test]
    fn a_chosen_folder_wins_over_a_found_one_and_is_remembered() {
        let data = tempfile::tempdir().unwrap();
        let game = tempfile::tempdir().unwrap();
        let logs = game.path().join("Logs");
        std::fs::create_dir_all(logs.join("log_2026.12.17_18-03-22_1.0.0.5.42334")).unwrap();
        let shell = Shell::open(data.path());
        *shell.found.lock().unwrap() = Some(Found::default());
        assert_eq!(shell.folder(Kind::Logs), None);
        let none = shell.info(Kind::Logs);
        assert_eq!((none.path, none.chosen, none.there, none.sessions), (None, false, false, None));

        shell.change(|s| s.logs = Some(logs.clone()));
        let info = shell.info(Kind::Logs);
        assert_eq!(info.path.as_deref(), Some(logs.to_str().unwrap()));
        assert_eq!(
            (info.name.as_deref(), info.chosen, info.there, info.sessions),
            (Some("Logs"), true, true, Some(1))
        );
        // The next start remembers it.
        assert_eq!(Shell::open(data.path()).settings().logs, Some(logs));
    }

    #[test]
    fn a_chosen_folder_that_is_gone_gives_way_to_a_found_one_that_is_there() {
        let data = tempfile::tempdir().unwrap();
        let old = tempfile::tempdir().unwrap();
        let now = tempfile::tempdir().unwrap();
        let moved = old.path().join("Logs");
        let found = now.path().join("Logs");
        std::fs::create_dir_all(&found).unwrap();
        let shell = Shell::open(data.path());
        shell.change(|s| s.logs = Some(moved.clone()));

        // Nothing found either: the chosen folder is still named, as not there.
        *shell.found.lock().unwrap() = Some(Found::default());
        let info = shell.info(Kind::Logs);
        assert_eq!((info.path.as_deref(), info.chosen, info.there), (moved.to_str(), true, false));

        // The game is found somewhere else: that folder is used, and it is not the player's choice.
        *shell.found.lock().unwrap() = Some(Found {
            logs: Some(found.clone()),
            shots: None,
        });
        assert_eq!(shell.folder(Kind::Logs), Some(found.clone()));
        let info = shell.info(Kind::Logs);
        assert_eq!((info.path.as_deref(), info.chosen, info.there), (found.to_str(), false, true));

        // The chosen folder is back (a drive plugged in again): the player's choice wins as before.
        std::fs::create_dir_all(&moved).unwrap();
        assert_eq!(shell.folder(Kind::Logs), Some(moved));
        assert!(shell.info(Kind::Logs).chosen);
    }

    #[test]
    fn notifications_are_held_to_a_few_a_minute() {
        let data = tempfile::tempdir().unwrap();
        let shell = Shell::open(data.path());
        assert!((0..NOTICES_A_MINUTE).all(|_| shell.may_notify()));
        assert!(!shell.may_notify());
    }
}
