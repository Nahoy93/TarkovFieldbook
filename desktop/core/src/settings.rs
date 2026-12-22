//! What the shell remembers between starts: the folders the player chose, whether the site has
//! ever loaded, a newer version of the program it has seen, and how often it began to install
//! one. One small JSON file in the app's own data folder. Everything else the player sets is the
//! site's to remember, as in a browser.

use serde::{Deserialize, Serialize};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// The Logs folder the player chose, when the one found was wrong or none was found.
    pub logs: Option<PathBuf>,
    /// The Screenshots folder the player chose.
    pub shots: Option<PathBuf>,
    /// The site has loaded at least once, so its saved copy can start without a network.
    pub seen: bool,
    /// A newer version of the program that is out, as last seen: the next start knows of it at
    /// once, before it has asked again.
    pub newer: Option<String>,
    /// The version whose install was last begun, and how many times: one that does not take
    /// (the installer is stopped by something) is not begun by itself again and again.
    pub tried: Option<Tried>,
}

/// An install that was begun.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Tried {
    pub version: String,
    pub times: u32,
}

impl Settings {
    /// How many times an install of `version` was begun.
    pub fn tried(&self, version: &str) -> u32 {
        self.tried
            .as_ref()
            .filter(|tried| tried.version == version)
            .map_or(0, |tried| tried.times)
    }

    /// Notes that an install of `version` begins now.
    pub fn begin_install(&mut self, version: &str) {
        self.tried = Some(Tried {
            version: version.to_string(),
            times: self.tried(version).saturating_add(1),
        });
    }
}

/// The settings as saved; a missing or damaged file is the settings of a first start.
pub fn load(path: &Path) -> Settings {
    fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

/// Saves the settings: written beside the file and moved over it, so a crash leaves the old or the new.
pub fn save(path: &Path, settings: &Settings) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let text = serde_json::to_string_pretty(settings).map_err(io::Error::other)?;
    let beside = path.with_extension("json.new");
    fs::write(&beside, text)?;
    fs::rename(&beside, path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn remembers_what_was_saved() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("deeper").join("settings.json");
        assert_eq!(load(&path), Settings::default());
        let settings = Settings {
            logs: Some("C:/Games/EFT/Logs".into()),
            shots: None,
            seen: true,
            newer: Some("0.2.0".into()),
            tried: Some(Tried {
                version: "0.2.0".into(),
                times: 1,
            }),
        };
        save(&path, &settings).unwrap();
        assert_eq!(load(&path), settings);
        save(&path, &Settings::default()).unwrap();
        assert_eq!(load(&path), Settings::default());
    }

    #[test]
    fn counts_the_installs_begun_of_one_version() {
        let mut settings = Settings::default();
        assert_eq!(settings.tried("0.2.0"), 0);
        settings.begin_install("0.2.0");
        settings.begin_install("0.2.0");
        assert_eq!(settings.tried("0.2.0"), 2);
        assert_eq!(settings.tried("0.3.0"), 0, "another version has not been tried");
        settings.begin_install("0.3.0");
        assert_eq!(
            (settings.tried("0.3.0"), settings.tried("0.2.0")),
            (1, 0),
            "the count is of the last version tried"
        );
        settings.tried = Some(Tried {
            version: "0.3.0".into(),
            times: u32::MAX,
        });
        settings.begin_install("0.3.0");
        assert_eq!(settings.tried("0.3.0"), u32::MAX);
    }

    #[test]
    fn a_damaged_or_older_file_starts_fresh_or_fills_in() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        fs::write(&path, "{ not json").unwrap();
        assert_eq!(load(&path), Settings::default());
        fs::write(&path, r#"{ "seen": true, "keys": true, "something_newer": 1 }"#).unwrap();
        assert_eq!(
            load(&path),
            Settings {
                seen: true,
                ..Settings::default()
            }
        );
    }
}
