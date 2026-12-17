//! Finding the game's folders, so the player need not point at them: the Logs folder inside the
//! game's own folder (installed by BSG's launcher or by Steam), and the Screenshots folder in
//! Documents. Where the game lives is read from the same places Windows' "Apps" list and Steam
//! use; the facts (key names, Steam's app number, `Logs` or `build\Logs`) follow what
//! TarkovMonitor documents in the open.
//!
//! Nothing here asks about running programs: an install is a folder, whether the game runs or not.

use crate::{list, names};
use std::fs;
use std::path::{Path, PathBuf};

/// The game's number at Steam.
pub const STEAM_APP: &str = "3932890";
const UNINSTALL: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall";
const STEAM: &str = r"SOFTWARE\Valve\Steam";
/// The folder Steam gives the game when its manifest names none.
const STEAM_FOLDER: &str = "Escape from Tarkov";
/// The game's folder in Documents, and its screenshots.
const DOCUMENTS_FOLDER: &str = "Escape From Tarkov";
const SHOTS_FOLDER: &str = "Screenshots";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Hive {
    User,
    Machine,
}

/// Where Windows keeps what is installed. Made up in tests, and empty off Windows.
pub trait Registry {
    /// The text values of that name under the key, in the 64-bit and the 32-bit view, each once.
    fn texts(&self, hive: Hive, key: &str, value: &str) -> Vec<String>;
}

/// No registry: nothing is found, and the player picks the folder.
pub struct NoRegistry;

impl Registry for NoRegistry {
    fn texts(&self, _: Hive, _: &str, _: &str) -> Vec<String> {
        Vec::new()
    }
}

/// Windows' registry, read only.
#[cfg(windows)]
pub struct WindowsRegistry;

#[cfg(windows)]
impl Registry for WindowsRegistry {
    fn texts(&self, hive: Hive, key: &str, value: &str) -> Vec<String> {
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY};
        use winreg::RegKey;
        let root = RegKey::predef(match hive {
            Hive::User => HKEY_CURRENT_USER,
            Hive::Machine => HKEY_LOCAL_MACHINE,
        });
        let mut out: Vec<String> = Vec::new();
        for view in [KEY_WOW64_64KEY, KEY_WOW64_32KEY] {
            let Ok(opened) = root.open_subkey_with_flags(key, KEY_READ | view) else {
                continue;
            };
            let Ok(text) = opened.get_value::<String, _>(value) else { continue };
            if !text.trim().is_empty() && !out.contains(&text) {
                out.push(text);
            }
        }
        out
    }
}

/// The registry of the system this runs on.
pub fn system_registry() -> Box<dyn Registry + Send + Sync> {
    #[cfg(windows)]
    {
        Box::new(WindowsRegistry)
    }
    #[cfg(not(windows))]
    {
        Box::new(NoRegistry)
    }
}

/// A folder path as a registry or Steam file writes it: quotes and a trailing separator off.
fn folder(text: &str) -> Option<PathBuf> {
    let text = text.trim().trim_matches('"').trim();
    let text = text.trim_end_matches(['\\', '/']);
    // A bare drive ("C:") names the drive's current folder, not its root: not an install folder.
    (text.len() > 2).then(|| PathBuf::from(text))
}

fn add(list: &mut Vec<PathBuf>, path: PathBuf) {
    if !list.contains(&path) {
        list.push(path);
    }
}

/// The folders the game may be installed in: BSG's launcher's first, then Steam's. Each once; a
/// folder named here need not exist any more.
pub fn game_folders(registry: &dyn Registry) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for name in ["EscapeFromTarkov", &format!("Steam App {STEAM_APP}")] {
        for hive in [Hive::Machine, Hive::User] {
            for text in registry.texts(hive, &format!(r"{UNINSTALL}\{name}"), "InstallLocation") {
                if let Some(path) = folder(&text) {
                    add(&mut out, path);
                }
            }
        }
    }
    for (hive, value) in [(Hive::User, "SteamPath"), (Hive::Machine, "InstallPath")] {
        for text in registry.texts(hive, STEAM, value) {
            let Some(steam) = folder(&text) else { continue };
            for library in steam_libraries_of(&steam) {
                if let Some(game) = steam_game_in(&library) {
                    add(&mut out, game);
                }
            }
        }
    }
    out
}

/// Steam's own folder and the libraries its list names.
fn steam_libraries_of(steam: &Path) -> Vec<PathBuf> {
    let mut out = vec![steam.to_path_buf()];
    for list in [
        steam.join("steamapps").join("libraryfolders.vdf"),
        steam.join("config").join("libraryfolders.vdf"),
    ] {
        let Ok(text) = fs::read_to_string(list) else { continue };
        for library in steam_libraries(&text) {
            add(&mut out, library);
        }
    }
    out
}

/// The game's folder in one Steam library, when the library has the game.
fn steam_game_in(library: &Path) -> Option<PathBuf> {
    let apps = library.join("steamapps");
    let named = fs::read_to_string(apps.join(format!("appmanifest_{STEAM_APP}.acf")))
        .ok()
        .and_then(|text| steam_install_dir(&text));
    let game = apps.join("common").join(named.as_deref().unwrap_or(STEAM_FOLDER));
    game.is_dir().then_some(game)
}

/// One piece of Steam's text files: a quoted text, or a brace.
#[derive(Debug, PartialEq, Eq)]
enum Token {
    Text(String),
    Open,
    Close,
}

/// Splits one of Steam's text files (`"key" "value"` pairs and `{ }` blocks) into its pieces.
fn tokens(text: &str) -> Vec<Token> {
    let mut out = Vec::new();
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '{' => out.push(Token::Open),
            '}' => out.push(Token::Close),
            '"' => {
                let mut value = String::new();
                while let Some(c) = chars.next() {
                    match c {
                        '"' => break,
                        '\\' => match chars.next() {
                            Some('n') => value.push('\n'),
                            Some('t') => value.push('\t'),
                            Some(other) => value.push(other),
                            None => break,
                        },
                        other => value.push(other),
                    }
                }
                out.push(Token::Text(value));
            }
            '/' if chars.peek() == Some(&'/') => {
                for c in chars.by_ref() {
                    if c == '\n' {
                        break;
                    }
                }
            }
            c if c.is_whitespace() => {}
            other => {
                // A text without quotes: up to the next blank or brace.
                let mut value = String::from(other);
                while let Some(&c) = chars.peek() {
                    if c.is_whitespace() || matches!(c, '{' | '}' | '"') {
                        break;
                    }
                    value.push(c);
                    chars.next();
                }
                out.push(Token::Text(value));
            }
        }
    }
    out
}

/// The values of a key (`"key" "value"`), anywhere in the file.
fn values(text: &str, key: &str) -> Vec<String> {
    let all = tokens(text);
    let mut out = Vec::new();
    for pair in all.windows(2) {
        if let [Token::Text(k), Token::Text(v)] = pair {
            if k.eq_ignore_ascii_case(key) {
                out.push(v.clone());
            }
        }
    }
    out
}

/// The libraries Steam's `libraryfolders.vdf` names.
pub fn steam_libraries(vdf: &str) -> Vec<PathBuf> {
    values(vdf, "path").iter().filter_map(|text| folder(text)).collect()
}

/// The game's folder name in a library, from its `appmanifest_*.acf`: one plain folder name.
pub fn steam_install_dir(acf: &str) -> Option<String> {
    let name = values(acf, "installdir").into_iter().next()?;
    let plain = !name.is_empty() && name != "." && name != ".." && !name.contains(['/', '\\', ':']);
    plain.then_some(name)
}

/// The Logs folder of a game folder: `Logs`, or `build\Logs`.
pub fn logs_in(game: &Path) -> Option<PathBuf> {
    [game.join("Logs"), game.join("build").join("Logs")]
        .into_iter()
        .find(|p| p.is_dir())
}

/// When a Logs folder's newest session started (none: no session yet).
fn last_played(logs: &Path) -> Option<[u32; 6]> {
    let sessions = list::sessions(logs).ok()?;
    names::newest_session(sessions.iter().map(String::as_str)).and_then(names::session_time)
}

/// The game's Logs folder. With more than one install (the launcher's and Steam's), the one
/// played last; with none played yet, the first found.
pub fn find_logs(registry: &dyn Registry) -> Option<PathBuf> {
    let mut best: Option<(Option<[u32; 6]>, PathBuf)> = None;
    for logs in game_folders(registry).iter().filter_map(|game| logs_in(game)) {
        let played = last_played(&logs);
        if best.as_ref().is_none_or(|(at, _)| played > *at) {
            best = Some((played, logs));
        }
    }
    best.map(|(_, logs)| logs)
}

/// The Logs folder a picked folder means: the folder itself when it holds sessions, the Logs
/// folder inside it when it is the game's folder, the folder above when it is one session.
pub fn logs_from_choice(choice: &Path) -> PathBuf {
    if list::sessions(choice).map(|s| !s.is_empty()).unwrap_or(false) {
        return choice.to_path_buf();
    }
    if let Some(logs) = logs_in(choice) {
        return logs;
    }
    let is_session = choice.file_name().and_then(|n| n.to_str()).is_some_and(names::session_ok);
    match choice.parent() {
        Some(parent) if is_session => parent.to_path_buf(),
        _ => choice.to_path_buf(),
    }
}

/// The player's Documents folder, also when OneDrive or the player moved it.
pub fn documents() -> Option<PathBuf> {
    dirs::document_dir()
}

/// The game's Screenshots folder in Documents. The game makes it with the first screenshot, so it
/// is named here whether it is there yet or not.
pub fn find_shots(documents: Option<&Path>) -> Option<PathBuf> {
    documents
        .filter(|d| d.is_dir())
        .map(|d| d.join(DOCUMENTS_FOLDER).join(SHOTS_FOLDER))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;
    use std::fs::{create_dir_all, write};

    #[derive(Default)]
    struct Made(HashMap<(Hive, String, String), Vec<String>>);

    impl Made {
        fn with(mut self, hive: Hive, key: &str, value: &str, text: &str) -> Self {
            self.0
                .entry((hive, key.to_string(), value.to_string()))
                .or_default()
                .push(text.to_string());
            self
        }
    }

    impl Registry for Made {
        fn texts(&self, hive: Hive, key: &str, value: &str) -> Vec<String> {
            self.0.get(&(hive, key.to_string(), value.to_string())).cloned().unwrap_or_default()
        }
    }

    const BSG: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\EscapeFromTarkov";
    const STEAM_APP_KEY: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Steam App 3932890";

    fn text(path: &Path) -> String {
        path.to_str().unwrap().to_string()
    }

    #[test]
    fn finds_the_launchers_install_with_logs_or_build_logs() {
        let disk = tempfile::tempdir().unwrap();
        let game = disk.path().join("Battlestate Games").join("Escape from Tarkov");
        create_dir_all(game.join("Logs")).unwrap();
        let registry = Made::default().with(Hive::Machine, BSG, "InstallLocation", &format!("\"{}\\\"", text(&game)));
        assert_eq!(game_folders(&registry), std::slice::from_ref(&game));
        assert_eq!(find_logs(&registry), Some(game.join("Logs")));

        let newer = disk.path().join("EFT");
        create_dir_all(newer.join("build").join("Logs")).unwrap();
        let registry = Made::default().with(Hive::User, BSG, "InstallLocation", &text(&newer));
        assert_eq!(find_logs(&registry), Some(newer.join("build").join("Logs")));
    }

    #[test]
    fn nothing_installed_finds_nothing() {
        assert_eq!(find_logs(&NoRegistry), None);
        let gone = Made::default().with(Hive::Machine, BSG, "InstallLocation", "Z:/no/such/folder");
        assert_eq!(find_logs(&gone), None);
        let empty = Made::default()
            .with(Hive::Machine, BSG, "InstallLocation", "  ")
            .with(Hive::Machine, BSG, "InstallLocation", "C:");
        assert_eq!(game_folders(&empty), Vec::<PathBuf>::new());
    }

    #[test]
    fn finds_the_game_in_a_steam_library_on_another_disk() {
        let disk = tempfile::tempdir().unwrap();
        let steam = disk.path().join("Program Files (x86)").join("Steam");
        let library = disk.path().join("SteamLibrary");
        create_dir_all(steam.join("steamapps")).unwrap();
        let game = library.join("steamapps").join("common").join("EFT Live");
        create_dir_all(game.join("build").join("Logs")).unwrap();
        // Steam writes its paths with doubled backslashes; on other systems the test's own path has none.
        let escaped = text(&library).replace('\\', "\\\\");
        write(
            steam.join("steamapps").join("libraryfolders.vdf"),
            format!("\"libraryfolders\"\n{{\n\t\"0\"\n\t{{\n\t\t\"path\"\t\t\"{}\"\n\t\t\"apps\"\n\t\t{{\n\t\t\t\"228980\"\t\t\"1\"\n\t\t}}\n\t}}\n\t\"1\"\n\t{{\n\t\t\"path\"\t\t\"{escaped}\"\n\t}}\n}}\n", text(&steam).replace('\\', "\\\\")),
        )
        .unwrap();
        write(
            library.join("steamapps").join("appmanifest_3932890.acf"),
            "\"AppState\"\n{\n\t\"appid\"\t\t\"3932890\"\n\t\"name\"\t\t\"Escape from Tarkov\"\n\t\"installdir\"\t\t\"EFT Live\"\n}\n",
        )
        .unwrap();
        let registry = Made::default().with(Hive::User, STEAM, "SteamPath", &text(&steam));
        assert_eq!(game_folders(&registry), std::slice::from_ref(&game));
        assert_eq!(find_logs(&registry), Some(game.join("build").join("Logs")));
    }

    #[test]
    fn finds_steams_default_folder_without_a_manifest_and_steams_own_uninstall_entry() {
        let disk = tempfile::tempdir().unwrap();
        let steam = disk.path().join("Steam");
        let game = steam.join("steamapps").join("common").join("Escape from Tarkov");
        create_dir_all(game.join("Logs")).unwrap();
        let by_path = Made::default().with(Hive::Machine, STEAM, "InstallPath", &text(&steam));
        assert_eq!(find_logs(&by_path), Some(game.join("Logs")));
        let by_entry = Made::default().with(Hive::Machine, STEAM_APP_KEY, "InstallLocation", &text(&game));
        assert_eq!(find_logs(&by_entry), Some(game.join("Logs")));
    }

    #[test]
    fn with_two_installs_the_one_played_last_wins() {
        let disk = tempfile::tempdir().unwrap();
        let launcher = disk.path().join("BSG");
        let steam_game = disk.path().join("SteamGame");
        create_dir_all(launcher.join("Logs").join("log_2026.12.17_9-05-22_1.0")).unwrap();
        create_dir_all(steam_game.join("Logs").join("log_2026.12.17_18-03-22_1.0")).unwrap();
        let registry = Made::default().with(Hive::Machine, BSG, "InstallLocation", &text(&launcher)).with(
            Hive::Machine,
            STEAM_APP_KEY,
            "InstallLocation",
            &text(&steam_game),
        );
        assert_eq!(find_logs(&registry), Some(steam_game.join("Logs")));

        // Neither played yet: the launcher's, which is asked first.
        let disk = tempfile::tempdir().unwrap();
        let (a, b) = (disk.path().join("A"), disk.path().join("B"));
        create_dir_all(a.join("Logs")).unwrap();
        create_dir_all(b.join("Logs")).unwrap();
        let registry = Made::default().with(Hive::Machine, BSG, "InstallLocation", &text(&a)).with(
            Hive::Machine,
            STEAM_APP_KEY,
            "InstallLocation",
            &text(&b),
        );
        assert_eq!(find_logs(&registry), Some(a.join("Logs")));
    }

    #[test]
    fn reads_steams_text_files() {
        let vdf = "\"libraryfolders\"\n{\n\t// a comment\n\t\"0\"\n\t{\n\t\t\"path\"\t\t\"C:\\\\Program Files (x86)\\\\Steam\"\n\t\t\"label\"\t\t\"\"\n\t}\n\t\"1\" { \"PATH\" \"D:\\\\Spel\\\\Steam två\" }\n}";
        assert_eq!(
            steam_libraries(vdf),
            [PathBuf::from(r"C:\Program Files (x86)\Steam"), PathBuf::from(r"D:\Spel\Steam två")]
        );
        assert_eq!(values(r#""name" "say \"hi\"\n""#, "name"), ["say \"hi\"\n"]);
        assert_eq!(steam_libraries(""), Vec::<PathBuf>::new());
        assert_eq!(steam_libraries("\"path\""), Vec::<PathBuf>::new());
        assert_eq!(steam_libraries("path E:\\Games"), [PathBuf::from(r"E:\Games")]);
        assert_eq!(
            steam_install_dir("\"AppState\" { \"installdir\" \"Escape from Tarkov\" }"),
            Some("Escape from Tarkov".into())
        );
        for bad in ["..", "a/b", "a\\\\b", "C:", ""] {
            assert_eq!(steam_install_dir(&format!("\"installdir\" \"{bad}\"")), None, "{bad:?}");
        }
        assert_eq!(steam_install_dir("\"name\" \"x\""), None);
    }

    #[test]
    fn a_picked_folder_means_its_logs() {
        let disk = tempfile::tempdir().unwrap();
        let game = disk.path().join("Escape from Tarkov");
        let logs = game.join("Logs");
        let session = logs.join("log_2026.12.17_18-03-22_1.0");
        create_dir_all(&session).unwrap();
        assert_eq!(logs_from_choice(&logs), logs);
        assert_eq!(logs_from_choice(&game), logs);
        assert_eq!(logs_from_choice(&session), logs);
        let fresh = disk.path().join("Fresh").join("Logs");
        create_dir_all(&fresh).unwrap();
        assert_eq!(logs_from_choice(&fresh), fresh);
        assert_eq!(logs_from_choice(disk.path()), disk.path());
    }

    #[test]
    fn the_screenshots_are_in_documents_also_before_the_first_one() {
        let home = tempfile::tempdir().unwrap();
        let documents = home.path().join("OneDrive").join("Dokument");
        assert_eq!(find_shots(Some(&documents)), None, "no Documents folder, no screenshots");
        create_dir_all(&documents).unwrap();
        assert_eq!(
            find_shots(Some(&documents)),
            Some(documents.join("Escape From Tarkov").join("Screenshots"))
        );
        assert_eq!(find_shots(None), None);
    }
}
