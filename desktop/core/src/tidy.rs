//! Which screenshots are old enough to be tidied away, when the player asked for that: those with a
//! position in their name (the only pictures the app has any business with) that are older than a
//! number of days. Finding them is all this crate does; the shell moves them to the recycle bin.
//!
//! A screenshot is old only when two things agree: the day in its name, and the time the file was
//! last written. A picture copied back into the folder yesterday is not old, whatever its name says,
//! and neither is one whose name says today on a computer whose clock was wrong.

use crate::{names, Error};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const DAY: u64 = 24 * 60 * 60;

/// For how many days screenshots are kept: at least one, at most a year.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Days(u32);

impl Days {
    pub const FEWEST: u32 = 1;
    pub const MOST: u32 = 365;

    /// None for a number of days the shell does not take (0 would tidy away today's screenshots).
    pub fn new(days: u32) -> Option<Self> {
        (Self::FEWEST..=Self::MOST).contains(&days).then_some(Self(days))
    }

    pub fn get(self) -> u32 {
        self.0
    }
}

/// The days from 1 January 1970 to a date of the calendar; None for a date that is none.
fn day_number(year: u32, month: u32, day: u32) -> Option<i64> {
    if !(1970..=9999).contains(&year) || !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    // The civil calendar counted in eras of 400 years, with March as the first month of a year.
    let year = i64::from(year) - i64::from(month <= 2);
    let era = year.div_euclid(400);
    let of_era = year.rem_euclid(400);
    let month = i64::from(month);
    let of_year = (153 * (if month > 2 { month - 3 } else { month + 9 }) + 2) / 5 + i64::from(day) - 1;
    Some(era * 146_097 + of_era * 365 + of_era / 4 - of_era / 100 + of_year - 719_468)
}

/// Whether a screenshot's name says it was taken more than `days` days before `now`.
///
/// The name carries the computer's own time and `now` is counted in universal time, which is up to
/// a day ahead of or behind it: so the name must be more than `days` whole days back. A screenshot
/// is then kept up to a day longer than asked, and never a day shorter.
fn old_by_name(name: &str, days: Days, now: SystemTime) -> bool {
    let Some([year, month, day, ..]) = names::position_shot(name) else {
        return false;
    };
    let Some(taken) = day_number(year, month, day) else {
        return false;
    };
    let Ok(since) = now.duration_since(UNIX_EPOCH) else {
        return false;
    };
    let today = (since.as_secs() / DAY) as i64;
    today - taken > i64::from(days.get())
}

/// The screenshots with a position in their name that are older than `days` days, by their name
/// and by the file's own time both, by name. Only files that lie in the folder itself: no folder is
/// gone into and no link is followed. A folder that is not there has none.
pub fn old_shots(dir: &Path, days: Days, now: SystemTime) -> Result<Vec<PathBuf>, Error> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e.into()),
    };
    let long_enough = Duration::from_secs(u64::from(days.get()) * DAY);
    let mut out = Vec::new();
    for entry in entries {
        let entry = entry?;
        if !entry.file_type().is_ok_and(|kind| kind.is_file()) {
            continue;
        }
        let Ok(name) = entry.file_name().into_string() else { continue };
        if !old_by_name(&name, days, now) {
            continue;
        }
        // Written in the future, or at a time the system will not tell: not old.
        let written = entry.metadata().and_then(|meta| meta.modified()).ok();
        if written
            .and_then(|at| now.duration_since(at).ok())
            .is_some_and(|age| age >= long_enough)
        {
            out.push(entry.path());
        }
    }
    out.sort();
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::{create_dir, File};

    /// 17 December 2026, 18:30 universal time.
    fn now() -> SystemTime {
        UNIX_EPOCH + Duration::from_secs(20_804 * DAY + 18 * 3600 + 30 * 60)
    }

    fn shot(date: &str) -> String {
        format!("{date}[18-22]_-124.5, 1.2, 33.9_0.0, 0.7, 0.0, 0.7_12.34 (0).png")
    }

    /// Makes a file that was last written a number of hours before `now`.
    fn written(dir: &Path, name: &str, hours_ago: u64) -> PathBuf {
        let path = dir.join(name);
        let file = File::create(&path).unwrap();
        file.set_modified(now() - Duration::from_secs(hours_ago * 3600)).unwrap();
        path
    }

    fn names_of(paths: &[PathBuf]) -> Vec<String> {
        paths
            .iter()
            .map(|p| p.file_name().unwrap().to_string_lossy().into_owned())
            .collect()
    }

    #[test]
    fn counts_the_days_of_the_calendar() {
        assert_eq!(day_number(1970, 1, 1), Some(0));
        assert_eq!(day_number(2000, 3, 1), Some(11_017));
        assert_eq!(day_number(2024, 2, 29), Some(19_782));
        assert_eq!(day_number(2026, 12, 17), Some(20_804));
        assert_eq!(day_number(2026, 13, 1), None);
        assert_eq!(day_number(2026, 0, 1), None);
        assert_eq!(day_number(2026, 1, 32), None);
        assert_eq!(day_number(1969, 12, 31), None);
    }

    #[test]
    fn takes_only_a_sane_number_of_days() {
        assert_eq!(Days::new(0), None);
        assert_eq!(Days::new(1).map(Days::get), Some(1));
        assert_eq!(Days::new(365).map(Days::get), Some(365));
        assert_eq!(Days::new(366), None);
        assert_eq!(Days::new(u32::MAX), None);
    }

    #[test]
    fn finds_the_position_screenshots_older_than_the_days_asked() {
        let dir = tempfile::tempdir().unwrap();
        let old = written(dir.path(), &shot("2026-12-01"), 16 * 24);
        let older = written(dir.path(), &shot("2026-11-20"), 27 * 24);
        written(dir.path(), &shot("2026-12-16"), 24);
        written(dir.path(), &shot("2026-12-17"), 1);
        let found = old_shots(dir.path(), Days::new(14).unwrap(), now()).unwrap();
        assert_eq!(found, [older.clone(), old.clone()]);
        assert_eq!(old_shots(dir.path(), Days::new(20).unwrap(), now()).unwrap(), [older]);
        assert!(old_shots(dir.path(), Days::new(60).unwrap(), now()).unwrap().is_empty());
    }

    #[test]
    fn keeps_a_screenshot_a_day_longer_rather_than_a_day_shorter() {
        let dir = tempfile::tempdir().unwrap();
        // Taken on the 14th by its name, three days and a bit ago by the file: the computer's own
        // day may be a day off universal time, so three days asked keeps it until the fourth.
        written(dir.path(), &shot("2026-12-14"), 3 * 24 + 1);
        let gone = written(dir.path(), &shot("2026-12-13"), 4 * 24 + 1);
        assert_eq!(old_shots(dir.path(), Days::new(3).unwrap(), now()).unwrap(), [gone]);
    }

    #[test]
    fn leaves_every_other_file_alone() {
        let dir = tempfile::tempdir().unwrap();
        for name in [
            "holiday 2020-01-01.png",
            "2020-01-01[18-22].png",
            "2020-01-01[18-22]_1, 2, 3_0, 0, 0, 1.png.exe",
            "2020-01-01[18-22]_1, 2, 3_0, 0, 0, 1.txt",
            "notes.txt",
            "2020-13-45[18-22]_1, 2, 3_0, 0, 0, 1.png",
        ] {
            written(dir.path(), name, 24 * 400);
        }
        // A folder with a screenshot's name, and an old screenshot inside a folder.
        create_dir(dir.path().join(shot("2020-01-02"))).unwrap();
        create_dir(dir.path().join("kept")).unwrap();
        written(&dir.path().join("kept"), &shot("2020-01-03"), 24 * 400);
        let one = written(dir.path(), &shot("2020-01-01"), 24 * 400);
        assert_eq!(
            names_of(&old_shots(dir.path(), Days::new(1).unwrap(), now()).unwrap()),
            names_of(&[one])
        );
    }

    #[test]
    fn the_name_and_the_file_must_both_be_old() {
        let dir = tempfile::tempdir().unwrap();
        // An old name on a file written an hour ago (copied back from a backup) …
        written(dir.path(), &shot("2026-01-01"), 1);
        // … a new name on a file that seems old (the clock was wrong once) …
        written(dir.path(), &shot("2026-12-17"), 24 * 90);
        // … and a file written "tomorrow".
        let ahead = dir.path().join(shot("2026-02-02"));
        File::create(&ahead)
            .unwrap()
            .set_modified(now() + Duration::from_secs(DAY))
            .unwrap();
        assert!(old_shots(dir.path(), Days::new(7).unwrap(), now()).unwrap().is_empty());
    }

    #[cfg(unix)]
    #[test]
    fn follows_no_link() {
        let dir = tempfile::tempdir().unwrap();
        let elsewhere = tempfile::tempdir().unwrap();
        let target = written(elsewhere.path(), &shot("2020-01-01"), 24 * 400);
        std::os::unix::fs::symlink(&target, dir.path().join(shot("2020-01-01"))).unwrap();
        assert!(old_shots(dir.path(), Days::new(1).unwrap(), now()).unwrap().is_empty());
    }

    #[test]
    fn a_folder_that_is_not_there_has_nothing_to_tidy() {
        let dir = tempfile::tempdir().unwrap();
        assert!(old_shots(&dir.path().join("Screenshots"), Days::new(7).unwrap(), now())
            .unwrap()
            .is_empty());
    }
}
