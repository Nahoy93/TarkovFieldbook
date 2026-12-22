//! Old screenshots to the recycle bin: the one thing the shell does to a file that is not its own,
//! and only when the player turned it on in the app's settings.
//!
//! The site names no file: it says a number of days, and the shell itself finds the screenshots
//! that are old enough (fieldbook_core::tidy), among those with a position in their name and
//! nowhere but in the Screenshots folder. They are moved to the system's recycle bin, where the
//! player finds them again. Nothing is ever deleted for good: a file that cannot be recycled (a
//! drive without a bin) stays where it is.

use fieldbook_core::tidy::{self, Days};
use fieldbook_core::Error;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

/// At most this many screenshots go in one run (the rest go in the next): a run stays short.
const MOST_AT_ONCE: usize = 2000;

#[derive(Debug, Default, PartialEq, Eq, Serialize)]
pub struct Tidied {
    /// How many screenshots are older than the days asked.
    pub found: usize,
    /// How many of them were moved to the recycle bin now.
    pub moved: usize,
}

/// Finds the screenshots in `folder` older than `days`, and, unless it is only a count (`dry`),
/// moves them to the recycle bin.
pub fn tidy(folder: &Path, days: Days, dry: bool) -> Result<Tidied, Error> {
    let old = tidy::old_shots(folder, days, SystemTime::now())?;
    let found = old.len();
    let moved = if dry || old.is_empty() {
        0
    } else {
        recycle(old.into_iter().take(MOST_AT_ONCE).collect())
    };
    Ok(Tidied { found, moved })
}

/// Moves files to the recycle bin, each by itself, and says how many are gone from their folder.
///
/// On a thread of its own, which ends with the work: Windows' shell is set up for the thread that
/// asks it, and no other part of the program should find a thread set up that way.
fn recycle(files: Vec<PathBuf>) -> usize {
    let work = move || {
        for file in &files {
            if let Err(error) = trash::delete(file) {
                eprintln!("a screenshot was not moved to the recycle bin: {error}");
            }
        }
        files.iter().filter(|file| gone(file)).count()
    };
    match std::thread::Builder::new().name("tidy".into()).spawn(work) {
        Ok(thread) => thread.join().unwrap_or(0),
        Err(error) => {
            eprintln!("the screenshots were not tidied: {error}");
            0
        }
    }
}

fn gone(file: &Path) -> bool {
    matches!(std::fs::symlink_metadata(file), Err(e) if e.kind() == std::io::ErrorKind::NotFound)
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;
    use std::fs::{read_dir, File};
    use std::time::Duration;

    const DAY: u64 = 24 * 60 * 60;

    fn shot(folder: &Path, date: &str, days_old: u64) -> PathBuf {
        let path = folder.join(format!("{date}[18-22]_-124.5, 1.2, 33.9_0.0, 0.7, 0.0, 0.7_12.34 (0).png"));
        let file = File::create(&path).unwrap();
        file.set_modified(SystemTime::now() - Duration::from_secs(days_old * DAY)).unwrap();
        path
    }

    fn names(folder: &Path) -> Vec<String> {
        let mut names: Vec<String> = read_dir(folder)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    /// The recycle bin of this system is a folder under XDG_DATA_HOME: the test gives it one of its
    /// own (and is the only test of this program that touches the environment).
    #[test]
    fn old_screenshots_go_to_the_recycle_bin_and_everything_else_stays() {
        let home = tempfile::tempdir_in(std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(std::env::temp_dir)).unwrap();
        std::env::set_var("XDG_DATA_HOME", home.path().join("data"));
        let folder = home.path().join("Screenshots");
        std::fs::create_dir(&folder).unwrap();
        let old = shot(&folder, "2020-01-01", 400);
        let older = shot(&folder, "2019-06-01", 600);
        let new = shot(&folder, "2099-01-01", 0);
        let other = folder.join("holiday.png");
        File::create(&other)
            .unwrap()
            .set_modified(SystemTime::now() - Duration::from_secs(900 * DAY))
            .unwrap();
        let days = Days::new(30).unwrap();

        // Counting moves nothing.
        assert_eq!(tidy(&folder, days, true).unwrap(), Tidied { found: 2, moved: 0 });
        assert_eq!(names(&folder).len(), 4);

        assert_eq!(tidy(&folder, days, false).unwrap(), Tidied { found: 2, moved: 2 });
        assert!(!old.exists() && !older.exists());
        assert!(new.exists() && other.exists());
        let bin = names(&home.path().join("data").join("Trash").join("files"));
        assert_eq!(bin.len(), 2, "{bin:?}");
        assert!(bin
            .iter()
            .all(|name| name.starts_with("2020-01-01[") || name.starts_with("2019-06-01[")));

        // Nothing is left to do, and a folder that is not there is no failure.
        assert_eq!(tidy(&folder, days, false).unwrap(), Tidied::default());
        assert_eq!(tidy(&home.path().join("gone"), days, false).unwrap(), Tidied::default());
    }
}
