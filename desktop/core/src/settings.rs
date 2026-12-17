//! What the app remembers between starts: the folders the player chose, whether the game keys are
//! on, and whether the site has ever loaded. One small JSON file in the app's own data folder.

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
    /// Whether the Morse keys are taken while the app runs (Ctrl+Shift+1, 2, 3).
    pub keys: bool,
    /// The site has loaded at least once, so its saved copy can start without a network.
    pub seen: bool,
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
            keys: true,
            seen: true,
        };
        save(&path, &settings).unwrap();
        assert_eq!(load(&path), settings);
        save(&path, &Settings::default()).unwrap();
        assert_eq!(load(&path), Settings::default());
    }

    #[test]
    fn a_damaged_or_older_file_starts_fresh_or_fills_in() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        fs::write(&path, "{ not json").unwrap();
        assert_eq!(load(&path), Settings::default());
        fs::write(&path, r#"{ "keys": true, "something_newer": 1 }"#).unwrap();
        assert_eq!(
            load(&path),
            Settings {
                keys: true,
                ..Settings::default()
            }
        );
    }
}
