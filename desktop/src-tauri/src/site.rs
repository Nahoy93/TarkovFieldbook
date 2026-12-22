//! Where the window may go: the shell's own start page and the published site. Any other web
//! address opens in the player's browser, and anything else goes nowhere.

use tauri::Url;

/// The published app. The window shows it, and it alone may use the bridge: capabilities/site.json
/// names the same address (a test below holds the two together).
pub const SITE: &str = "https://nahoy93.github.io/TarkovFieldbook/";

/// The site's address. Only a build for the end-to-end tests takes another one, from TFB_SITE.
pub fn site() -> Url {
    #[cfg(feature = "e2e")]
    if let Some(url) = std::env::var("TFB_SITE").ok().and_then(|text| text.parse().ok()) {
        return url;
    }
    SITE.parse().expect("SITE is a web address")
}

/// What to do with an address the window is asked to show.
#[derive(Debug, PartialEq, Eq)]
pub enum Go {
    /// Show it in the window.
    Here,
    /// Open it in the player's browser.
    Browser,
    /// Leave it.
    Nowhere,
}

/// The start page's own address: `http://tauri.localhost` on Windows, `tauri://localhost` elsewhere.
fn is_start(to: &Url) -> bool {
    let host = to.host_str();
    if cfg!(windows) {
        matches!(to.scheme(), "http" | "https") && host == Some("tauri.localhost")
    } else {
        to.scheme() == "tauri" && host == Some("localhost")
    }
}

/// Whether an address is the site: the same origin, at or below the site's path.
pub fn is_site(to: &Url, site: &Url) -> bool {
    matches!(to.scheme(), "http" | "https") && to.origin() == site.origin() && to.path().starts_with(site.path())
}

/// Judges an address the window is asked to show.
pub fn judge(to: &Url, site: &Url) -> Go {
    if is_start(to) || is_site(to, site) {
        return Go::Here;
    }
    match to.scheme() {
        // A file the site made for the player to save (a backup) is a blob of the site's own.
        "blob" if to.origin() == site.origin() => Go::Here,
        // The empty page a web view starts from.
        "about" if to.path() == "blank" => Go::Here,
        "http" | "https" => Go::Browser,
        _ => Go::Nowhere,
    }
}

/// Opens a web address in the player's browser. Only http and https: nothing else is handed to
/// the system to open.
pub fn open_in_browser(to: &Url) {
    if !matches!(to.scheme(), "http" | "https") {
        return;
    }
    // A build for the end-to-end tests opens no browser: it writes the address down for the test.
    #[cfg(feature = "e2e")]
    if let Some(data) = std::env::var_os("TFB_DATA") {
        use std::io::Write;
        let file = std::path::Path::new(&data).join("opened.txt");
        if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(file) {
            let _ = writeln!(file, "{to}");
        }
        return;
    }
    let _ = open::that_detached(to.as_str());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn go(to: &str) -> Go {
        judge(&to.parse().unwrap(), &SITE.parse().unwrap())
    }

    #[test]
    fn the_site_and_the_start_page_show_in_the_window() {
        assert_eq!(go("https://nahoy93.github.io/TarkovFieldbook/"), Go::Here);
        assert_eq!(go("https://nahoy93.github.io/TarkovFieldbook/#/maps/customs"), Go::Here);
        assert_eq!(go("https://nahoy93.github.io/TarkovFieldbook/index.html?x=1"), Go::Here);
        assert_eq!(go("blob:https://nahoy93.github.io/0b0f0f8e-6a0a-4a52-9a3c-1b9a3b6c1d11"), Go::Here);
        assert_eq!(go("about:blank"), Go::Here);
        let start = if cfg!(windows) {
            "http://tauri.localhost/index.html"
        } else {
            "tauri://localhost/index.html"
        };
        assert_eq!(go(start), Go::Here);
    }

    #[test]
    fn every_other_web_address_opens_in_the_browser() {
        for out in [
            "https://escapefromtarkov.fandom.com/wiki/Customs",
            "https://github.com/Nahoy93/TarkovFieldbook/releases",
            "http://nahoy93.github.io/TarkovFieldbook/",
            "https://nahoy93.github.io/",
            "https://nahoy93.github.io/AnotherProject/",
            "https://nahoy93.github.io/TarkovFieldbook",
            "https://nahoy93.github.io/TarkovFieldbook/../AnotherProject/",
            "https://nahoy93.github.io/tarkovfieldbook/",
            "https://nahoy93.github.io:8443/TarkovFieldbook/",
            "https://nahoy93.github.io.example.com/TarkovFieldbook/",
            "https://nahoy93.github.io@example.com/TarkovFieldbook/",
            "blob:https://example.com/0b0f0f8e-6a0a-4a52-9a3c-1b9a3b6c1d11",
        ] {
            let judged = go(out);
            assert!(judged == Go::Browser || judged == Go::Nowhere, "{out} must not show in the window");
            assert_eq!(judged == Go::Browser, out.starts_with("http"), "{out}");
        }
    }

    #[test]
    fn anything_that_is_not_a_web_address_goes_nowhere() {
        for stop in [
            "file:///C:/Windows/System32/calc.exe",
            "javascript:alert(1)",
            "data:text/html,<p>hi",
            "steam://run/3932890",
            "ms-settings:privacy",
            "about:srcdoc",
            "mailto:someone@example.com",
        ] {
            assert_eq!(go(stop), Go::Nowhere, "{stop}");
        }
        // The other system's start address is not this system's.
        let other = if cfg!(windows) {
            "tauri://localhost/index.html"
        } else {
            "http://tauri.localhost/index.html"
        };
        assert_ne!(go(other), Go::Here);
    }

    #[test]
    fn the_site_alone_may_use_the_bridge() {
        let capability: serde_json::Value = serde_json::from_str(include_str!("../capabilities/site.json")).unwrap();
        assert_eq!(capability["remote"]["urls"], serde_json::json!([format!("{SITE}*")]));
        assert_eq!(capability["local"], false);
        assert_eq!(capability["windows"], serde_json::json!(["main"]));
        // Nothing but the bridge's own commands: no plugin's and none of Tauri's.
        for permission in capability["permissions"].as_array().unwrap() {
            let name = permission.as_str().unwrap();
            assert!(name.starts_with("allow-bridge-"), "{name} is not one of the bridge's commands");
        }
        let start: serde_json::Value = serde_json::from_str(include_str!("../capabilities/start.json")).unwrap();
        assert!(start.get("remote").is_none());
        for permission in start["permissions"].as_array().unwrap() {
            assert!(permission.as_str().unwrap().starts_with("allow-start-"));
        }
        // And the start page may ask only the site whether it is there.
        let config: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let csp = config["app"]["security"]["csp"].as_str().unwrap();
        let origin = SITE.parse::<Url>().unwrap().origin().ascii_serialization();
        assert!(
            csp.contains(&format!("connect-src 'self' ipc: http://ipc.localhost {origin};")),
            "{csp}"
        );
    }
}
