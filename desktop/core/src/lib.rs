//! What the Windows app does on the computer itself, without a window: it finds the game's Logs
//! folder and its Screenshots folder, lists them, reads log text, and sees when something changed.
//!
//! The rules that keep it clear of the game's anti-cheat hold here by construction:
//! - nothing in this crate looks at processes, memory, windows or the keyboard;
//! - files are opened for reading only, with full sharing, and closed after each read;
//! - nothing is written outside the app's own settings file;
//! - of the screenshots only the names are read, never the pictures.
//!
//! One thing the player can turn on goes beyond reading: old screenshots with a position in their
//! name are moved to the recycle bin. This crate only finds them ([`tidy`]); the shell moves them.
//!
//! Every name that comes from the site is checked in [`names`] before it meets the file system.

pub mod find;
pub mod list;
pub mod names;
pub mod read;
pub mod settings;
pub mod tidy;
pub mod watch;

use std::fmt;

/// Why a folder or a file could not be given. The site gets the short code.
#[derive(Debug, PartialEq, Eq)]
pub enum Error {
    /// A session or file name that is not one the game writes.
    BadName,
    /// The folder or the file is not there (any more).
    NotFound,
    /// The system refused or failed the read.
    Io(String),
}

impl Error {
    pub fn code(&self) -> &'static str {
        match self {
            Error::BadName => "bad-name",
            Error::NotFound => "not-found",
            Error::Io(_) => "io",
        }
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::BadName => write!(f, "not a name the game writes"),
            Error::NotFound => write!(f, "not found"),
            Error::Io(why) => write!(f, "could not read: {why}"),
        }
    }
}

impl std::error::Error for Error {}

impl From<std::io::Error> for Error {
    fn from(e: std::io::Error) -> Self {
        if e.kind() == std::io::ErrorKind::NotFound {
            Error::NotFound
        } else {
            Error::Io(e.kind().to_string())
        }
    }
}
