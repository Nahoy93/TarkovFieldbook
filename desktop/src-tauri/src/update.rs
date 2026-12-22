//! The program updates itself: it asks GitHub whether a newer version of it is out and, when the
//! site says the time is right, downloads that version's installer and runs it.
//!
//! This is the one place where the shell itself talks to the network. Three things keep it narrow:
//! - the address it asks is fixed when the program is built (tauri.conf.json), and no page can
//!   change it or name a file to install;
//! - an installer is run only if it carries the signature of the key whose public half is built
//!   into this program, made for the very version the answer names;
//! - a program built without a key asks nobody and installs nothing.
//!
//! A build for the end-to-end tests never asks GitHub, whatever key it was built with: it asks the
//! address a test gives it, or nobody. No test can install a real release on the computer it runs on.
//!
//! The site decides when (not while the game seems to be running: src/desktop/update.ts). The
//! shell decides what. It does not look for the game's process to know whether the game runs: it
//! tells the site when the game last wrote to its logs, and the site knows of a raid from them.

use crate::shell::{tell, Event, Kind, Shell};
use fieldbook_core::list;
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime};
use tauri::{AppHandle, Manager};

/// Why an update could not be asked about or installed: a short word the site knows.
type Fail = &'static str;

/// This program does not update itself (it was built without a key, or not for Windows).
const OFF: Fail = "off";
/// Nothing newer is out.
#[cfg(windows)]
const NO_UPDATE: Fail = "no-update";
/// An install is going on already.
const BUSY: Fail = "busy";
/// The network, the signature or the installer failed.
#[cfg(any(windows, feature = "e2e"))]
const FAILED: Fail = "failed";

/// The first question comes this long after the start, when the window has had time to show.
const FIRST: Duration = Duration::from_secs(4);
/// … and then a few times a day, for a program left running.
const EVERY: Duration = Duration::from_secs(6 * 3600);
/// A page cannot make the shell ask more often than this.
const AT_MOST_EVERY: Duration = Duration::from_secs(60);

/// What the site is told about updates.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Report {
    /// This program can update itself.
    pub on: bool,
    /// A newer version that is out, as far as the shell knows.
    pub version: Option<String>,
    /// How many seconds ago the game last wrote to its logs. None: no Logs folder is known, or
    /// it holds no session.
    pub quiet: Option<u64>,
    /// How many times an install of that version was begun: one that does not take is not begun
    /// by itself for ever.
    pub tried: u32,
}

/// What the site asks about updates.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Act {
    /// What the shell knows now.
    Look,
    /// Ask whether a newer version is out.
    Check,
    /// Download the newer version, check its signature and run its installer. The program ends.
    Install,
}

/// How this program updates itself.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Way {
    Off,
    /// From GitHub, by the key built in. (A build for the end-to-end tests asks the address a
    /// test gives it instead, by the key built in all the same.)
    #[cfg(windows)]
    Signed,
    /// A build for the end-to-end tests is told a newer version (TFB_UPDATE) and only notes that
    /// it "installed" it: the tests are about when the app updates, not about the network.
    #[cfg(feature = "e2e")]
    Pretend(String),
}

pub struct Updates {
    way: Way,
    /// When the shell last asked.
    asked: Mutex<Option<Instant>>,
    /// One install at a time.
    installing: AtomicBool,
}

/// The public half of the key that updates are signed with, from the program's configuration
/// (plugins.updater.pubkey in tauri.conf.json). None: this build does not update itself.
pub fn key(config: &tauri::Config) -> Option<String> {
    let key = config.plugins.0.get("updater")?.get("pubkey")?.as_str()?.trim();
    (!key.is_empty()).then(|| key.to_string())
}

impl Updates {
    /// `signed`: the program was built with a key (and with the part that uses it).
    pub fn new(signed: bool) -> Self {
        #[cfg(feature = "e2e")]
        if let Some(version) = std::env::var("TFB_UPDATE").ok().filter(|v| !v.is_empty()) {
            return Self::with(Way::Pretend(version));
        }
        // A build for the end-to-end tests that is given no address to ask (TFB_UPDATE_URL) asks
        // nobody: it is as a program built without a key, whatever key it was built with.
        #[cfg(feature = "e2e")]
        let signed = signed && std::env::var_os("TFB_UPDATE_URL").is_some_and(|v| !v.is_empty());
        #[cfg(windows)]
        if signed {
            return Self::with(Way::Signed);
        }
        let _ = signed;
        Self::with(Way::Off)
    }

    fn with(way: Way) -> Self {
        Self {
            way,
            asked: Mutex::new(None),
            installing: AtomicBool::new(false),
        }
    }

    pub fn on(&self) -> bool {
        self.way != Way::Off
    }
}

/// Whether `version` is newer than the running one. A version that cannot be read is not.
fn newer_than(version: &str, running: &semver::Version) -> bool {
    semver::Version::parse(version).is_ok_and(|v| v > *running)
}

/// How long ago a moment was, in whole seconds; a moment still to come (a clock set back) is now.
fn seconds_since(then: SystemTime, now: SystemTime) -> u64 {
    now.duration_since(then).map(|d| d.as_secs()).unwrap_or(0)
}

/// What the shell knows now: no question is asked of the network.
pub fn report(app: &AppHandle) -> Report {
    let shell = app.state::<Shell>();
    let settings = shell.settings();
    let version = settings.newer.clone().filter(|v| newer_than(v, &app.package_info().version));
    Report {
        on: app.state::<Updates>().on(),
        tried: version.as_deref().map_or(0, |v| settings.tried(v)),
        version,
        quiet: shell
            .folder(Kind::Logs)
            .and_then(|logs| list::last_written(&logs))
            .map(|written| seconds_since(written, SystemTime::now())),
    }
}

/// Asks whether a newer version is out, remembers the answer, and tells the site of a version it
/// has not heard of. `anyway`: also when the shell asked a moment ago (its own questions).
pub async fn check(app: &AppHandle, anyway: bool) -> Result<(), Fail> {
    let updates = app.state::<Updates>();
    if !updates.on() {
        return Err(OFF);
    }
    {
        let mut asked = updates.asked.lock().unwrap();
        if !anyway && asked.is_some_and(|at| at.elapsed() < AT_MOST_EVERY) {
            return Ok(());
        }
        *asked = Some(Instant::now());
    }
    let found = ask(app, &updates.way).await?;
    let shell = app.state::<Shell>();
    if shell.settings().newer != found {
        shell.change(|s| s.newer = found.clone());
        if let Some(version) = found.filter(|v| newer_than(v, &app.package_info().version)) {
            tell(app, Event::Update { version });
        }
    }
    Ok(())
}

/// The newer version that is out, if any, as the program's way of updating finds it.
async fn ask(app: &AppHandle, way: &Way) -> Result<Option<String>, Fail> {
    let _ = app;
    match way {
        Way::Off => Err(OFF),
        #[cfg(windows)]
        Way::Signed => Ok(signed::newer(app)
            .await
            .map_err(|why| failed(app, why))?
            .map(|update| update.version)),
        #[cfg(feature = "e2e")]
        Way::Pretend(version) => Ok(Some(version.clone())),
    }
}

/// Installs the newer version. When it works the program ends here, and the installer starts
/// the new one; it comes back only with why it did not.
pub async fn install(app: &AppHandle) -> Result<(), Fail> {
    let updates = app.state::<Updates>();
    if !updates.on() {
        return Err(OFF);
    }
    if updates.installing.swap(true, Ordering::SeqCst) {
        return Err(BUSY);
    }
    let done = install_now(app, &updates.way).await;
    updates.installing.store(false, Ordering::SeqCst);
    done
}

async fn install_now(app: &AppHandle, way: &Way) -> Result<(), Fail> {
    let _ = app;
    match way {
        Way::Off => Err(OFF),
        #[cfg(windows)]
        Way::Signed => {
            // Asked again now: what is installed is what is out at this moment, not what was seen before.
            let Some(update) = signed::newer(app).await.map_err(|why| failed(app, why))? else {
                app.state::<Shell>().change(|s| s.newer = None);
                return Err(NO_UPDATE);
            };
            app.state::<Shell>().change(|s| s.begin_install(&update.version));
            signed::install(update).await.map_err(|why| failed(app, why))
        }
        #[cfg(feature = "e2e")]
        Way::Pretend(version) => {
            let shell = app.state::<Shell>();
            shell.change(|s| s.begin_install(version));
            // TFB_UPDATE_FAILS: the pretend installer is stopped by something, as a real one may be.
            if std::env::var_os("TFB_UPDATE_FAILS").is_some_and(|v| !v.is_empty()) {
                return Err(failed(app, "told to fail".into()));
            }
            std::fs::write(shell.data().join("updated.txt"), version).map_err(|why| failed(app, why.to_string()))?;
            app.exit(0);
            Ok(())
        }
    }
}

/// Says why on the program's own error output (a developer's console), and gives the site the
/// short word. A build for the end-to-end tests also writes the reason down (update-errors.txt in
/// its data folder), so a test can tell a refused signature from a download that failed.
#[cfg(any(windows, feature = "e2e"))]
fn failed(app: &AppHandle, why: String) -> Fail {
    eprintln!("the update: {why}");
    #[cfg(feature = "e2e")]
    {
        use std::io::Write;
        let file = app.state::<Shell>().data().join("update-errors.txt");
        if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(file) {
            let _ = writeln!(file, "{}", why.replace('\n', " "));
        }
    }
    let _ = app;
    FAILED
}

/// Asks a moment after the start and then a few times a day, for as long as the program runs.
/// A program that does not update itself asks nothing.
pub fn watch(app: &AppHandle) {
    if !app.state::<Updates>().on() {
        return;
    }
    let app = app.clone();
    let asking = std::thread::Builder::new().name("update".into()).spawn(move || {
        std::thread::sleep(FIRST);
        loop {
            // No network, or GitHub does not answer: the next question may fare better.
            let _ = tauri::async_runtime::block_on(check(&app, true));
            std::thread::sleep(EVERY);
        }
    });
    if let Err(why) = asking {
        eprintln!("the update: could not start asking: {why}");
    }
}

/// The real thing, on Windows: Tauri's updater, which checks the signature before anything runs.
#[cfg(windows)]
mod signed {
    use super::*;
    use tauri_plugin_updater::{Update, UpdaterExt};

    /// How long GitHub gets to answer the question, and to hand over the installer.
    const PATIENCE: Duration = Duration::from_secs(20);
    const DOWNLOAD: Duration = Duration::from_secs(600);

    /// The newer version that is out, if any.
    pub async fn newer(app: &AppHandle) -> Result<Option<Update>, String> {
        let builder = app.updater_builder().timeout(PATIENCE);
        // The end-to-end tests serve an update from this computer (TFB_UPDATE_URL). A build for
        // them asks that address and no other: without one that can be read it does not ask GitHub.
        #[cfg(feature = "e2e")]
        let builder = match std::env::var("TFB_UPDATE_URL").ok().and_then(|url| url.parse().ok()) {
            Some(url) => builder.endpoints(vec![url]).map_err(|why| why.to_string())?,
            None => return Err("TFB_UPDATE_URL is not an address".into()),
        };
        let updater = builder.build().map_err(|why| why.to_string())?;
        updater.check().await.map_err(|why| why.to_string())
    }

    /// Downloads the installer, checks its signature and runs it. The installer shows its progress,
    /// asks nothing (tauri.conf.json: installMode), and starts the new version when it is done. On
    /// success the program has ended before this returns.
    pub async fn install(mut update: Update) -> Result<(), String> {
        update.timeout = Some(DOWNLOAD);
        update.download_and_install(|_, _| {}, || {}).await.map_err(|why| why.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_version_above_the_running_one_is_newer() {
        let running = semver::Version::parse("0.2.0").unwrap();
        assert!(newer_than("0.2.1", &running));
        assert!(newer_than("1.0.0", &running));
        assert!(!newer_than("0.2.0", &running), "the same version");
        assert!(!newer_than("0.1.9", &running), "an older one");
        assert!(
            !newer_than("0.2.1-beta.1", &semver::Version::parse("0.2.1").unwrap()),
            "a test version of the running one"
        );
        assert!(
            newer_than("0.2.0", &semver::Version::parse("0.2.0-e2e").unwrap()),
            "the release of a test version"
        );
        assert!(!newer_than("newest", &running), "not a version at all");
        assert!(!newer_than("", &running));
    }

    #[test]
    fn the_time_since_the_games_last_log_line_never_goes_below_zero() {
        let now = SystemTime::now();
        assert_eq!(seconds_since(now - Duration::from_secs(90), now), 90);
        assert_eq!(seconds_since(now + Duration::from_secs(30), now), 0, "a clock set back");
    }

    #[test]
    fn the_key_comes_from_the_configuration_and_an_empty_one_is_none() {
        let config = |updater: serde_json::Value| {
            let mut config = tauri::Config::default();
            config.plugins.0.insert("updater".into(), updater);
            config
        };
        assert_eq!(key(&tauri::Config::default()), None);
        assert_eq!(key(&config(serde_json::json!({ "pubkey": "" }))), None);
        assert_eq!(key(&config(serde_json::json!({ "pubkey": "  \n" }))), None);
        assert_eq!(key(&config(serde_json::json!({ "endpoints": [] }))), None);
        assert_eq!(
            key(&config(serde_json::json!({ "pubkey": " dW50cnVzdGVk\n" }))),
            Some("dW50cnVzdGVk".into())
        );
    }

    #[test]
    fn a_program_built_without_a_key_does_not_update_itself() {
        // (A build for the end-to-end tests may be told a pretend version; the tests do not tell it one.)
        assert!(!Updates::new(false).on());
        // One built with a key does, on Windows. A build for the end-to-end tests does only when
        // a test gives it an address to ask, and nothing gives it one here.
        assert_eq!(Updates::new(true).on(), cfg!(all(windows, not(feature = "e2e"))));
    }

    #[test]
    fn the_site_asks_in_these_words_and_is_answered_in_these() {
        assert_eq!(serde_json::from_str::<Act>(r#""look""#).unwrap(), Act::Look);
        assert_eq!(serde_json::from_str::<Act>(r#""check""#).unwrap(), Act::Check);
        assert_eq!(serde_json::from_str::<Act>(r#""install""#).unwrap(), Act::Install);
        let report = Report {
            on: true,
            version: Some("0.2.0".into()),
            quiet: Some(700),
            tried: 1,
        };
        assert_eq!(
            serde_json::to_string(&report).unwrap(),
            r#"{"on":true,"version":"0.2.0","quiet":700,"tried":1}"#
        );
    }
}
