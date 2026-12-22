//! Seeing that something changed: a new session, a log that grew, a new screenshot. One look
//! compares a short stamp of each folder with the last look's; the shell looks once a second and
//! tells the site only when a stamp differs.
//!
//! A hidden page's timers are slowed by the web view, so the site cannot be left to poll by itself
//! while the game is in front. These looks are cheap: names and sizes, no file is opened to be read.

use crate::{list, names};
use std::path::Path;

/// What changed since the last look.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Change {
    /// A session came or went, or a log of the newest session grew.
    Logs,
    /// A screenshot came or went.
    Shots,
}

impl Change {
    pub fn name(self) -> &'static str {
        match self {
            Change::Logs => "logs",
            Change::Shots => "shots",
        }
    }
}

/// Remembers each folder's stamp between looks.
#[derive(Debug, Default)]
pub struct Watch {
    logs: Option<String>,
    shots: Option<String>,
}

/// The Logs folder's stamp: its sessions, and the names and sizes of the newest session's logs
/// (the session the game is writing). A folder that cannot be read has the stamp "none".
pub fn logs_stamp(root: &Path) -> String {
    let Ok(sessions) = list::sessions(root) else { return "none".into() };
    let files = names::newest_session(sessions.iter().map(String::as_str))
        .and_then(|newest| list::log_files(root, newest).ok())
        .map(|files| list::files_stamp(&files))
        .unwrap_or_default();
    format!("{}/{files}", list::stamp(sessions.iter().map(String::as_str)))
}

/// The Screenshots folder's stamp: the names of its screenshots with a position.
pub fn shots_stamp(dir: &Path) -> String {
    match list::shots(dir) {
        Ok(shots) => list::stamp(shots.iter().map(String::as_str)),
        Err(_) => "none".into(),
    }
}

impl Watch {
    pub fn new() -> Self {
        Self::default()
    }

    /// Looks at both folders (those there are) and says what changed. The first look reports both,
    /// so whoever just started listening reads once and cannot have missed anything.
    pub fn look(&mut self, logs: Option<&Path>, shots: Option<&Path>) -> Vec<Change> {
        let mut changes = Vec::new();
        let now = logs.map(logs_stamp);
        if now != self.logs {
            if now.is_some() {
                changes.push(Change::Logs);
            }
            self.logs = now;
        }
        let now = shots.map(shots_stamp);
        if now != self.shots {
            if now.is_some() {
                changes.push(Change::Shots);
            }
            self.shots = now;
        }
        changes
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::{create_dir, remove_file, write, OpenOptions};
    use std::io::Write;

    const OLD: &str = "log_2026.12.17_9-05-22_1.0.0.5.42334";
    const NEW: &str = "log_2026.12.17_18-03-22_1.0.0.5.42334";

    #[test]
    fn the_first_look_reports_both_and_a_quiet_one_nothing() {
        let logs = tempfile::tempdir().unwrap();
        let shots = tempfile::tempdir().unwrap();
        let mut watch = Watch::new();
        assert_eq!(watch.look(Some(logs.path()), Some(shots.path())), [Change::Logs, Change::Shots]);
        assert_eq!(watch.look(Some(logs.path()), Some(shots.path())), []);
        assert_eq!(watch.look(Some(logs.path()), Some(shots.path())), []);
    }

    #[test]
    fn sees_a_new_session_and_a_growing_log_of_the_newest_session_only() {
        let logs = tempfile::tempdir().unwrap();
        create_dir(logs.path().join(OLD)).unwrap();
        write(logs.path().join(OLD).join("a application.log"), "one\n").unwrap();
        let mut watch = Watch::new();
        watch.look(Some(logs.path()), None);

        let mut old = OpenOptions::new()
            .append(true)
            .open(logs.path().join(OLD).join("a application.log"))
            .unwrap();
        old.write_all(b"two\n").unwrap();
        assert_eq!(watch.look(Some(logs.path()), None), [Change::Logs], "the newest session's log grew");

        create_dir(logs.path().join(NEW)).unwrap();
        assert_eq!(watch.look(Some(logs.path()), None), [Change::Logs], "a new session");

        write(logs.path().join(NEW).join("b notifications.log"), "x\n").unwrap();
        assert_eq!(watch.look(Some(logs.path()), None), [Change::Logs], "a new log file");

        old.write_all(b"three\n").unwrap();
        assert_eq!(
            watch.look(Some(logs.path()), None),
            [],
            "an older session is not the one being written"
        );
    }

    #[test]
    fn sees_screenshots_come_and_go_also_in_a_folder_that_appears_later() {
        let home = tempfile::tempdir().unwrap();
        let shots = home.path().join("Screenshots");
        let mut watch = Watch::new();
        assert_eq!(watch.look(None, Some(&shots)), [Change::Shots]);
        assert_eq!(watch.look(None, Some(&shots)), []);
        create_dir(&shots).unwrap();
        assert_eq!(watch.look(None, Some(&shots)), [], "an empty folder says the same as none");
        let shot = shots.join("2026-12-17[18-22]_1.0, 2.0, 3.0_0.0, 0.0, 0.0, 1.0_12.34 (0).png");
        write(&shot, "").unwrap();
        assert_eq!(watch.look(None, Some(&shots)), [Change::Shots]);
        write(shots.join("notes.txt"), "").unwrap();
        write(shots.join("holiday.png"), "").unwrap();
        assert_eq!(watch.look(None, Some(&shots)), [], "only screenshots with a position count");
        remove_file(&shot).unwrap();
        assert_eq!(watch.look(None, Some(&shots)), [Change::Shots]);
    }

    #[test]
    fn a_folder_given_later_is_reported_and_one_taken_away_is_not() {
        let logs = tempfile::tempdir().unwrap();
        let mut watch = Watch::new();
        assert_eq!(watch.look(None, None), []);
        assert_eq!(watch.look(Some(logs.path()), None), [Change::Logs]);
        assert_eq!(watch.look(None, None), []);
        assert_eq!(watch.look(Some(logs.path()), None), [Change::Logs]);
    }

    #[test]
    fn a_logs_folder_that_cannot_be_read_is_seen_when_it_comes_back() {
        let home = tempfile::tempdir().unwrap();
        let logs = home.path().join("Logs");
        let mut watch = Watch::new();
        assert_eq!(watch.look(Some(&logs), None), [Change::Logs]);
        assert_eq!(watch.look(Some(&logs), None), []);
        create_dir(&logs).unwrap();
        assert_eq!(watch.look(Some(&logs), None), [Change::Logs]);
    }
}
