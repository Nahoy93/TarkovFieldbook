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

/// The endings a screenshot can have (the game writes `.png`; the site reads the same ones).
const SHOT_ENDINGS: [&str; 4] = [".png", ".jpg", ".jpeg", ".bmp"];

/// Takes `count` digits off the front, as a number.
fn digits(text: &mut &str, count: usize) -> Option<u32> {
    let head = text.get(..count)?;
    if !head.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    *text = &text[count..];
    head.parse().ok()
}

/// Takes one character off the front, if it is there.
fn eat(text: &mut &str, c: char) -> Option<()> {
    *text = text.strip_prefix(c)?;
    Some(())
}

/// Takes a number off the front, as the game writes a coordinate: `-124.5`, `0`, `1.5E-05`.
fn number(text: &mut &str) -> Option<()> {
    fn run(text: &mut &str) -> Option<()> {
        let n = text.bytes().take_while(u8::is_ascii_digit).count();
        *text = &text[n..];
        (n > 0).then_some(())
    }
    if let Some(rest) = text.strip_prefix('-') {
        *text = rest;
    }
    run(text)?;
    // A fraction or an exponent only when digits follow: "1.png" is the number 1 and an ending.
    let mut ahead = *text;
    if eat(&mut ahead, '.').and_then(|()| run(&mut ahead)).is_some() {
        *text = ahead;
    }
    let mut ahead = *text;
    if ahead.starts_with(['e', 'E']) {
        ahead = &ahead[1..];
        if let Some(rest) = ahead.strip_prefix('-') {
            ahead = rest;
        }
        if run(&mut ahead).is_some() {
            *text = ahead;
        }
    }
    Some(())
}

/// Takes the comma between two coordinates, and any spaces after it.
fn comma(text: &mut &str) -> Option<()> {
    eat(text, ',')?;
    *text = text.trim_start();
    Some(())
}

/// When a screenshot with a position in its name was taken: year, month, day, hour and minute, as
/// the name says. The game names a screenshot after the time, where the player stands and where they
/// look: `2026-12-17[18-22]_-124.5, 1.2, 33.9_0.0, 0.7, 0.0, 0.7_12.34 (0).png`. Any other file is
/// none of the shell's business: it is neither listed for the site nor ever moved to the bin.
pub fn position_shot(name: &str) -> Option<[u32; 5]> {
    if name.len() > 260 {
        return None;
    }
    let lower = name.to_ascii_lowercase();
    let ending = SHOT_ENDINGS.iter().find(|end| lower.ends_with(**end))?;
    let mut rest = name.get(..name.len() - ending.len())?;
    let text = &mut rest;
    let year = digits(text, 4)?;
    eat(text, '-')?;
    let month = digits(text, 2)?;
    eat(text, '-')?;
    let day = digits(text, 2)?;
    eat(text, '[')?;
    let hour = digits(text, 2)?;
    eat(text, '-')?;
    let minute = digits(text, 2)?;
    eat(text, ']')?;
    eat(text, '_')?;
    number(text)?;
    comma(text)?;
    number(text)?;
    comma(text)?;
    number(text)?;
    eat(text, '_')?;
    number(text)?;
    for _ in 0..3 {
        comma(text)?;
        number(text)?;
    }
    // Then nothing more, or more after an underscore or a space (the game adds a number).
    (text.is_empty() || text.starts_with(['_', ' '])).then_some([year, month, day, hour, minute])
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
        assert_eq!(
            position_shot("2026-12-17[18-22]_-124.5, 1.2, 33.9_0.0, 0.7, 0.0, 0.7_12.34 (0).png"),
            Some([2026, 12, 17, 18, 22])
        );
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
    }

    #[test]
    fn knows_a_screenshot_with_a_position_from_any_other_picture() {
        // The names the site's own reader takes (src/map/position.ts) …
        for good in [
            "2026-12-17[18-22]_-124.5, 1.2, 33.9_0.0, 0.7, 0.0, 0.7_12.34 (0).png",
            "2026-12-14[20-15]_-123.45, 6.78, 90.12_0.0, 0.70711, 0.0, 0.70711_12.34 (0).png",
            "2026-01-02[03-04]_1, 2, 3_0, 0, 0, 1.png",
            "2026-01-02[03-04]_1,2,3_0,0,0,1.PNG",
            "2026-01-02[03-04]_1.5E-05, -2e3, 3_0, 0, 0, 1 (12).jpg",
            "2026-01-02[03-04]_1, 2, 3_0, 0, 0, 1_anything at all.jpeg",
            "2026-01-02[03-04]_1, 2, 3_0, 0, 0, 1.5.bmp",
        ] {
            assert!(position_shot(good).is_some(), "{good:?} has a position");
        }
        // … and those it does not.
        for bad in [
            "picture.png",
            ".png",
            "holiday 2026-12-17.jpg",
            "2026-12-17[18-22].png",
            "2026-12-17[18-22]_1, 2, 3.png",
            "2026-12-17[18-22]_1, 2, 3_0, 0, 0.png",
            "2026-12-17[18-22]_1, 2, 3_0, 0, 0, 1x.png",
            "2026-12-17[18-22]_1, 2, 3_0, 0, 0, 1.txt",
            "2026-12-17[18-22]_a, 2, 3_0, 0, 0, 1.png",
            "2026-12-17[18-22]_1, 2, 3_0, 0, 0, .png",
            "x2026-12-17[18-22]_1, 2, 3_0, 0, 0, 1.png",
            "2026-12-17[1８-22]_1, 2, 3_0, 0, 0, 1.png",
            "2026-12-17[18-22]_1, 2, 3_0, 0, 0, 1.png.exe",
        ] {
            assert_eq!(position_shot(bad), None, "{bad:?} has no position");
        }
        assert_eq!(
            position_shot(&format!("2026-01-02[03-04]_1, 2, 3_0, 0, 0, 1_{}.png", "a".repeat(260))),
            None
        );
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
