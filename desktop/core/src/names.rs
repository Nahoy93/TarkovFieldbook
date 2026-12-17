//! The names the game gives its log folders and files, and nothing else: a name from the site is
//! checked here before a path is made of it, so no request can leave the Logs folder.

/// The longest name taken.
const LONGEST: usize = 120;

fn plain(c: char) -> bool {
    c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | ' ')
}

/// Letters, digits, dots, dashes, underscores and spaces only: no folder separators, no drive or
/// stream colons, and no trailing dot or space (Windows drops those and opens another name).
fn safe(name: &str) -> bool {
    !name.is_empty() && name.len() <= LONGEST && name.chars().all(plain) && !name.ends_with(['.', ' ']) && !name.starts_with(' ')
}

/// A session folder as the game names it: `log_2026.12.17_9-05-22_1.0.0.5.42334`.
pub fn session_ok(name: &str) -> bool {
    safe(name) && name.len() > 4 && name[..4].eq_ignore_ascii_case("log_")
}

/// A log file of a session: `2026.12.17_9-05-22_1.0.0.5.42334 application_000.log`.
pub fn log_file_ok(name: &str) -> bool {
    safe(name) && name.len() > 4 && name[name.len() - 4..].eq_ignore_ascii_case(".log")
}

/// A screenshot: any `.png`. Its name carries the position; the picture is never opened.
pub fn shot_ok(name: &str) -> bool {
    name.len() > 4 && name.len() <= 260 && name.is_char_boundary(name.len() - 4) && name[name.len() - 4..].eq_ignore_ascii_case(".png")
}

/// When a session started, read from its folder's name. The game writes the hour without a leading
/// zero (`_9-05-22`), so the names do not sort by themselves: 9 o'clock would come after 18.
pub fn session_time(name: &str) -> Option<[u32; 6]> {
    let rest = name.get(4..)?;
    let (date, rest) = rest.split_once('_')?;
    let clock = rest.split('_').next()?;
    let mut out = [0u32; 6];
    let mut parts = date.split('.').chain(clock.split('-'));
    for slot in out.iter_mut() {
        let part = parts.next()?;
        if part.is_empty() || part.len() > 4 || !part.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        *slot = part.parse().ok()?;
    }
    if date.split('.').count() != 3 || clock.split('-').count() != 3 {
        return None;
    }
    Some(out)
}

/// The order of two sessions: by their start, and by name where a name has no time in it.
pub fn session_order(a: &str, b: &str) -> std::cmp::Ordering {
    session_time(a).cmp(&session_time(b)).then_with(|| a.cmp(b))
}

/// The session that started last.
pub fn newest_session<'a>(names: impl IntoIterator<Item = &'a str>) -> Option<&'a str> {
    names.into_iter().max_by(|a, b| session_order(a, b))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn takes_the_names_the_game_writes() {
        assert!(session_ok("log_2026.12.17_9-05-22_1.0.0.5.42334"));
        assert!(session_ok("log_2026.12.17_18-03-22_1.0.0.5.42334"));
        assert!(log_file_ok("2026.12.17_9-05-22_1.0.0.5.42334 application_000.log"));
        assert!(log_file_ok("2026.12.17_9-05-22_1.0.0.5.42334 notifications.LOG"));
        assert!(shot_ok("2026-12-17[18-22]_-124.5, 1.2, 33.9_0.0, 0.7, 0.0, 0.7_12.34 (0).png"));
    }

    #[test]
    fn refuses_names_that_leave_the_folder() {
        for bad in [
            "",
            "log_",
            "..",
            "log_/../secret",
            "log_..\\..\\Windows",
            "log_a/b",
            "log_a\\b",
            "log_a:stream",
            "C:\\Windows",
            "log_trailing.",
            "log_trailing ",
            "notlog_2026",
            "log_tab\tname",
            "log_é",
        ] {
            assert!(!session_ok(bad), "{bad:?} must be refused as a session");
        }
        for bad in [
            "",
            ".log",
            "a/b.log",
            "..\\a.log",
            "a.log:stream",
            "a.txt",
            "a.log ",
            "a.log.",
            "nul",
            "a\0.log",
        ] {
            assert!(!log_file_ok(bad), "{bad:?} must be refused as a log file");
        }
        assert!(!session_ok(&format!("log_{}", "a".repeat(200))));
        assert!(!shot_ok("picture.jpg"));
        assert!(!shot_ok(".png"));
    }

    #[test]
    fn orders_sessions_by_their_start_not_by_their_name() {
        let morning = "log_2026.12.17_9-05-22_1.0.0.5.42334";
        let evening = "log_2026.12.17_18-03-22_1.0.0.5.42334";
        let yesterday = "log_2026.12.16_23-59-59_1.0.0.5.42334";
        assert!(morning > evening, "the names alone sort the wrong way");
        assert_eq!(session_time(morning), Some([2026, 12, 17, 9, 5, 22]));
        assert_eq!(newest_session([morning, evening, yesterday]), Some(evening));
        assert_eq!(newest_session([yesterday, morning]), Some(morning));
        assert_eq!(newest_session(Vec::<&str>::new()), None);
    }

    #[test]
    fn a_name_without_a_time_comes_before_one_with() {
        assert_eq!(session_time("log_backup"), None);
        assert_eq!(session_time("log_2026.12_9-05-22"), None);
        assert_eq!(
            newest_session(["log_zzz", "log_2020.01.01_0-00-00_x"]),
            Some("log_2020.01.01_0-00-00_x")
        );
        assert_eq!(newest_session(["log_b", "log_a"]), Some("log_b"));
    }
}
