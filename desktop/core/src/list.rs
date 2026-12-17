//! What is in the two folders: the sessions of the Logs folder, a session's log files with their
//! sizes, and the names of the screenshots. Each listing has a stamp, so the site can ask "anything
//! new since this?" and get a short no.

use crate::{names, Error};
use serde::Serialize;
use std::fs;
use std::path::Path;
use std::time::SystemTime;

/// A log file and how long it is now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct LogFile {
    pub name: String,
    pub size: u64,
}

/// The session folders (`log_*`), oldest first. Links and junctions are left out: only real folders.
pub fn sessions(root: &Path) -> Result<Vec<String>, Error> {
    let mut out = Vec::new();
    for entry in fs::read_dir(root)? {
        let entry = entry?;
        let Ok(name) = entry.file_name().into_string() else { continue };
        if names::session_ok(&name) && entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
            out.push(name);
        }
    }
    out.sort_by(|a, b| names::session_order(a, b));
    Ok(out)
}

/// One session's `.log` files, by name.
///
/// The size is asked of the file itself. A directory listing on Windows carries a size too, but it
/// is filled in lazily for a file another program holds open, and the game holds its logs open: the
/// listing can say a log stopped growing an hour ago while lines are still arriving.
pub fn log_files(root: &Path, session: &str) -> Result<Vec<LogFile>, Error> {
    if !names::session_ok(session) {
        return Err(Error::BadName);
    }
    let dir = root.join(session);
    if !fs::symlink_metadata(&dir)?.is_dir() {
        return Err(Error::NotFound);
    }
    let mut out = Vec::new();
    for entry in fs::read_dir(&dir)? {
        let entry = entry?;
        let Ok(name) = entry.file_name().into_string() else { continue };
        if !names::log_file_ok(&name) || !entry.file_type().map(|t| t.is_file()).unwrap_or(false) {
            continue;
        }
        // Gone between the listing and the question: left out.
        if let Ok(meta) = fs::metadata(entry.path()) {
            out.push(LogFile { name, size: meta.len() });
        }
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

/// When the game last wrote to its logs: the newest change among the log files of the newest
/// session. It tells whether the game seems to be running, without a question about any process.
/// Only the listing and the files' times are looked at; no file is opened. None: no session.
pub fn last_written(root: &Path) -> Option<SystemTime> {
    let sessions = sessions(root).ok()?;
    let dir = root.join(sessions.last()?);
    let mut newest: Option<SystemTime> = None;
    for entry in fs::read_dir(&dir).ok()?.flatten() {
        let Ok(name) = entry.file_name().into_string() else { continue };
        if !names::log_file_ok(&name) || !entry.file_type().is_ok_and(|kind| kind.is_file()) {
            continue;
        }
        // Asked of the file itself, as its size is: the listing's time lags for a file held open.
        if let Ok(written) = fs::metadata(entry.path()).and_then(|meta| meta.modified()) {
            newest = Some(newest.map_or(written, |before| before.max(written)));
        }
    }
    newest
}

/// The names of the screenshots that carry a position, by name: the only names of this folder the
/// site is ever told (the player may have chosen a folder with other pictures in it). The game makes
/// the folder with the first screenshot, so a folder that is not there yet has none.
pub fn shots(dir: &Path) -> Result<Vec<String>, Error> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e.into()),
    };
    let mut out = Vec::new();
    for entry in entries {
        let entry = entry?;
        // The listing itself says what each entry is: no file is opened or asked about.
        if !entry.file_type().is_ok_and(|kind| kind.is_file()) {
            continue;
        }
        let Ok(name) = entry.file_name().into_string() else { continue };
        if names::position_shot(&name).is_some() {
            out.push(name);
        }
    }
    out.sort();
    Ok(out)
}

/// A short fingerprint of a listing (FNV-1a over every part), the same for the same listing.
pub fn stamp<'a>(parts: impl IntoIterator<Item = &'a str>) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    let mut count: u64 = 0;
    for part in parts {
        for byte in part.bytes().chain(std::iter::once(0)) {
            hash ^= u64::from(byte);
            hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
        }
        count += 1;
    }
    format!("{count:x}-{hash:016x}")
}

/// The stamp of a session's files: their names and sizes.
pub fn files_stamp(files: &[LogFile]) -> String {
    let parts: Vec<String> = files.iter().map(|f| format!("{}\u{1}{}", f.name, f.size)).collect();
    stamp(parts.iter().map(String::as_str))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::{create_dir, write};

    const MORNING: &str = "log_2026.12.17_9-05-22_1.0.0.5.42334";
    const EVENING: &str = "log_2026.12.17_18-03-22_1.0.0.5.42334";

    #[test]
    fn lists_sessions_oldest_first_and_only_real_log_folders() {
        let root = tempfile::tempdir().unwrap();
        create_dir(root.path().join(EVENING)).unwrap();
        create_dir(root.path().join(MORNING)).unwrap();
        create_dir(root.path().join("crashes")).unwrap();
        write(root.path().join("log_a_file_not_a_folder"), "x").unwrap();
        assert_eq!(sessions(root.path()).unwrap(), [MORNING, EVENING]);
    }

    #[test]
    fn a_missing_logs_folder_is_not_found() {
        let root = tempfile::tempdir().unwrap();
        assert_eq!(sessions(&root.path().join("gone")), Err(Error::NotFound));
        assert_eq!(log_files(root.path(), MORNING), Err(Error::NotFound));
    }

    #[test]
    fn lists_a_sessions_log_files_with_their_sizes() {
        let root = tempfile::tempdir().unwrap();
        let dir = root.path().join(MORNING);
        create_dir(&dir).unwrap();
        write(dir.join("x notifications.log"), "12345").unwrap();
        write(dir.join("x application.log"), "123").unwrap();
        write(dir.join("readme.txt"), "no").unwrap();
        create_dir(dir.join("folder.log")).unwrap();
        let files = log_files(root.path(), MORNING).unwrap();
        assert_eq!(
            files,
            [
                LogFile {
                    name: "x application.log".into(),
                    size: 3
                },
                LogFile {
                    name: "x notifications.log".into(),
                    size: 5
                }
            ]
        );
    }

    #[test]
    fn refuses_a_session_name_that_climbs_out() {
        let root = tempfile::tempdir().unwrap();
        create_dir(root.path().join("inside")).unwrap();
        for bad in ["..", "log_/..", "log_x/../../etc", "inside", "log_..\\.."] {
            assert_eq!(log_files(&root.path().join("inside"), bad), Err(Error::BadName), "{bad:?}");
        }
    }

    #[cfg(unix)]
    #[test]
    fn leaves_out_links() {
        let root = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        write(outside.path().join("secret.log"), "secret").unwrap();
        std::os::unix::fs::symlink(outside.path(), root.path().join("log_link")).unwrap();
        assert_eq!(sessions(root.path()).unwrap(), Vec::<String>::new());
        assert_eq!(log_files(root.path(), "log_link"), Err(Error::NotFound));

        let dir = root.path().join(MORNING);
        create_dir(&dir).unwrap();
        std::os::unix::fs::symlink(outside.path().join("secret.log"), dir.join("linked.log")).unwrap();
        assert_eq!(log_files(root.path(), MORNING).unwrap(), []);
    }

    #[test]
    fn tells_when_the_game_last_wrote_to_its_logs() {
        use std::time::{Duration, SystemTime};
        let root = tempfile::tempdir().unwrap();
        assert_eq!(last_written(&root.path().join("gone")), None);
        assert_eq!(last_written(root.path()), None, "no session yet");

        let at = |file: &std::path::Path, ago: u64| {
            let time = SystemTime::now() - Duration::from_secs(ago);
            fs::File::options().write(true).open(file).unwrap().set_modified(time).unwrap();
            time
        };
        // An older session written to a moment ago does not count: the newest session is the game's.
        let morning = root.path().join(MORNING);
        create_dir(&morning).unwrap();
        write(morning.join("x application.log"), "late").unwrap();
        let evening = root.path().join(EVENING);
        create_dir(&evening).unwrap();
        assert_eq!(last_written(root.path()), None, "a session without a log yet");
        write(evening.join("x application.log"), "one").unwrap();
        write(evening.join("x backend.log"), "two").unwrap();
        write(evening.join("notes.txt"), "not a log").unwrap();
        at(&evening.join("x application.log"), 3600);
        let newest = at(&evening.join("x backend.log"), 900);
        let found = last_written(root.path()).unwrap();
        let apart = found.duration_since(newest).or_else(|_| newest.duration_since(found)).unwrap();
        assert!(
            apart < Duration::from_secs(2),
            "the newest log of the newest session, not {apart:?} from it"
        );
    }

    #[test]
    fn lists_screenshot_names_only() {
        let root = tempfile::tempdir().unwrap();
        assert_eq!(shots(&root.path().join("not yet")).unwrap(), Vec::<String>::new());
        write(
            root.path().join("2026-12-17[18-22]_1.0, 2.0, 3.0_0.0, 0.0, 0.0, 1.0_12.34 (0).png"),
            "",
        )
        .unwrap();
        write(root.path().join("holiday.PNG"), "").unwrap();
        write(root.path().join("notes.txt"), "").unwrap();
        create_dir(root.path().join("2026-12-17[18-23]_1.0, 2.0, 3.0_0.0, 0.0, 0.0, 1.0_12.34 (1).png")).unwrap();
        assert_eq!(
            shots(root.path()).unwrap(),
            ["2026-12-17[18-22]_1.0, 2.0, 3.0_0.0, 0.0, 0.0, 1.0_12.34 (0).png"]
        );
    }

    #[test]
    fn a_stamp_changes_with_the_listing() {
        let a = stamp(["one", "two"]);
        assert_eq!(a, stamp(["one", "two"]));
        assert_ne!(a, stamp(["one", "two", "three"]));
        assert_ne!(a, stamp(["onet", "wo"]));
        assert_ne!(stamp([]), stamp([""]));
        let grown = [LogFile {
            name: "a.log".into(),
            size: 2,
        }];
        assert_ne!(
            files_stamp(&[LogFile {
                name: "a.log".into(),
                size: 1
            }]),
            files_stamp(&grown)
        );
    }
}
