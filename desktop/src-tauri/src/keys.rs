//! The Morse keys that work while the game has the focus. Windows is asked for each key the plain
//! way (RegisterHotKey, through Tauri's plugin): the system then tells the shell when that one key
//! is pressed. Nothing listens to the keyboard as a whole, and nothing is ever sent to the game.
//!
//! The keys are the three fixed ones (Ctrl+Shift+1 a dot, 2 a dash, 3 send), and two of the
//! player's own: a Morse key that is held (a short press is a dot, a long one a dash) and a send
//! key. The site keeps the choice and says it again each time it starts; the shell keeps nothing.

use crate::shell::{tell, Event, Shell};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutEvent, ShortcutState};

/// What a key means to the site.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Key {
    Dot,
    Dash,
    Send,
    /// The held key: the site measures the press.
    Morse,
}

/// What the site asks for.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Want {
    /// Whether the keys are to work in the game at all.
    pub on: bool,
    /// The player's own Morse key, by its `KeyboardEvent.code` ("F8").
    #[serde(default)]
    pub morse: Option<String>,
    /// The player's own send key.
    #[serde(default)]
    pub send: Option<String>,
}

/// What became of it. The keys are named "dot", "dash", "send" (the fixed three), "morse" and
/// "own-send" (the player's own).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Report {
    pub on: bool,
    /// The keys that work in the game now.
    pub got: Vec<&'static str>,
    /// Another program has the key: Windows gives a key to one program only.
    pub busy: Vec<&'static str>,
    /// The player's own key cannot be taken from every program (a letter, say): it works in the app only.
    pub refused: Vec<&'static str>,
}

/// A key the shell asks the system for, and holds once it got it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Taken {
    /// Its name in the report.
    name: &'static str,
    shortcut: Shortcut,
    /// What it means to the site.
    key: Key,
    /// Its Windows key code, to see when it is let go.
    #[cfg_attr(not(windows), allow(dead_code))]
    vk: u16,
}

/// The keys held now, and whether the Morse key is down.
#[derive(Debug, Default)]
pub struct Held {
    taken: Vec<Taken>,
    report: Report,
    down: bool,
}

/// A key of the player's own that may be taken from every program while the app runs: one that
/// types nothing. Letters, digits, Space, Enter and the like are refused, or nobody could write
/// with them anywhere, and a page gone wrong could listen to what is typed. Gives the key and its
/// Windows key code.
pub fn own_key(code: &str) -> Option<(Code, u16)> {
    let number = |prefix: &str| code.strip_prefix(prefix).and_then(|n| n.parse::<u16>().ok());
    let vk = match code {
        "NumpadMultiply" => 0x6a,
        "NumpadAdd" => 0x6b,
        "NumpadSubtract" => 0x6d,
        "NumpadDecimal" => 0x6e,
        "NumpadDivide" => 0x6f,
        "PageUp" => 0x21,
        "PageDown" => 0x22,
        "End" => 0x23,
        "Home" => 0x24,
        "Insert" => 0x2d,
        "Pause" => 0x13,
        "ScrollLock" => 0x91,
        _ => match (number("F"), number("Numpad")) {
            (Some(n @ 1..=24), _) if code == format!("F{n}") => 0x70 + n - 1,
            (_, Some(n @ 0..=9)) if code == format!("Numpad{n}") => 0x60 + n,
            _ => return None,
        },
    };
    Some((code.parse().ok()?, vk))
}

/// The fixed three, as the browser add-on has them.
fn fixed() -> [Taken; 3] {
    let combo = Some(Modifiers::CONTROL | Modifiers::SHIFT);
    let key = |name, code, key, vk| Taken {
        name,
        shortcut: Shortcut::new(combo, code),
        key,
        vk,
    };
    [
        key("dot", Code::Digit1, Key::Dot, 0x31),
        key("dash", Code::Digit2, Key::Dash, 0x32),
        key("send", Code::Digit3, Key::Send, 0x33),
    ]
}

/// The keys to ask the system for, and the player's own that cannot be asked for.
fn plan(want: &Want) -> (Vec<Taken>, Vec<&'static str>) {
    let mut ask = Vec::new();
    let mut refused = Vec::new();
    if !want.on {
        return (ask, refused);
    }
    ask.extend(fixed());
    let own = [("morse", &want.morse, Key::Morse), ("own-send", &want.send, Key::Send)];
    for (name, code, key) in own {
        let Some(code) = code.as_deref().filter(|c| !c.is_empty()) else {
            continue;
        };
        match own_key(code).map(|(code, vk)| (Shortcut::new(None, code), vk)) {
            // One key cannot be both.
            Some((shortcut, vk)) if !ask.iter().any(|a| a.shortcut == shortcut) => ask.push(Taken { name, shortcut, key, vk }),
            _ => refused.push(name),
        }
    }
    (ask, refused)
}

/// Lets go of the keys held and takes the ones wanted. Not on the main thread: the plugin does its
/// work there and is waited for.
pub fn apply(app: &AppHandle, want: &Want) -> Report {
    let shell = app.state::<Shell>();
    let shortcuts = app.global_shortcut();
    let before = std::mem::take(&mut *shell.keys.lock().unwrap());
    for taken in before.taken {
        let _ = shortcuts.unregister(taken.shortcut);
    }
    let (ask, refused) = plan(want);
    let mut held = Held {
        report: Report {
            on: want.on,
            refused,
            ..Report::default()
        },
        ..Held::default()
    };
    for key in ask {
        match shortcuts.register(key.shortcut) {
            Ok(()) => {
                held.taken.push(key);
                held.report.got.push(key.name);
            }
            Err(_) => held.report.busy.push(key.name),
        }
    }
    let report = held.report.clone();
    *shell.keys.lock().unwrap() = held;
    report
}

/// What the keys are now.
pub fn report(app: &AppHandle) -> Report {
    app.state::<Shell>().keys.lock().unwrap().report.clone()
}

/// The system says one of the keys was pressed or let go.
pub fn heard(app: &AppHandle, shortcut: &Shortcut, event: ShortcutEvent) {
    let shell = app.state::<Shell>();
    let at = shell.at();
    let pressed = event.state == ShortcutState::Pressed;
    let taken = {
        let mut held = shell.keys.lock().unwrap();
        let Some(taken) = held.taken.iter().find(|t| t.shortcut.id() == shortcut.id()).copied() else {
            return;
        };
        if taken.key == Key::Morse {
            // A press while it is down, or a release while it is up, says nothing new.
            if held.down == pressed {
                return;
            }
            // On Windows the release is this file's to see (below), sooner than the plugin's.
            if pressed || !cfg!(windows) {
                held.down = pressed;
            }
        }
        taken
    };
    match (taken.key, pressed) {
        (Key::Morse, true) => {
            tell(
                app,
                Event::Key {
                    id: Key::Morse,
                    down: true,
                    at,
                },
            );
            #[cfg(windows)]
            until_released(app.clone(), taken.vk);
        }
        (Key::Morse, false) => {
            #[cfg(not(windows))]
            tell(
                app,
                Event::Key {
                    id: Key::Morse,
                    down: false,
                    at,
                },
            );
        }
        (key, true) => tell(app, Event::Key { id: key, down: true, at }),
        _ => {}
    }
}

/// Windows tells when a key it gave is pressed, not when it is let go. The length of the press is
/// the whole point of a Morse key, so while it is down, and only then, the shell asks every few
/// milliseconds whether that one key is still held (GetAsyncKeyState). The plugin asks too, but
/// only twenty times a second, which would blur a dot into a dash at speed.
#[cfg(windows)]
fn until_released(app: AppHandle, vk: u16) {
    use std::time::{Duration, Instant};
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
    /// No press is longer: a key that sticks must not hold the tone forever.
    const LONGEST: Duration = Duration::from_secs(10);
    std::thread::spawn(move || {
        let since = Instant::now();
        // SAFETY: GetAsyncKeyState takes a key code and returns its state; it touches no memory of ours.
        while unsafe { GetAsyncKeyState(i32::from(vk)) } < 0 && since.elapsed() < LONGEST {
            std::thread::sleep(Duration::from_millis(4));
        }
        let shell = app.state::<Shell>();
        let at = shell.at();
        shell.keys.lock().unwrap().down = false;
        // Told also when the keys were asked for anew meanwhile: a release too many does nothing
        // at the site, and one too few would leave its tone sounding.
        tell(
            &app,
            Event::Key {
                id: Key::Morse,
                down: false,
                at,
            },
        );
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(want: &Want) -> (Vec<&'static str>, Vec<&'static str>) {
        let (ask, refused) = plan(want);
        (ask.into_iter().map(|key| key.name).collect(), refused)
    }

    fn want(morse: Option<&str>, send: Option<&str>) -> Want {
        Want {
            on: true,
            morse: morse.map(str::to_string),
            send: send.map(str::to_string),
        }
    }

    #[test]
    fn off_asks_for_no_key() {
        let off = Want {
            on: false,
            morse: Some("F8".into()),
            send: Some("F9".into()),
        };
        assert_eq!(names(&off), (vec![], vec![]));
    }

    #[test]
    fn on_asks_for_the_fixed_three_and_the_players_own() {
        assert_eq!(names(&want(None, None)), (vec!["dot", "dash", "send"], vec![]));
        assert_eq!(
            names(&want(Some("F8"), Some("F9"))),
            (vec!["dot", "dash", "send", "morse", "own-send"], vec![])
        );
        assert_eq!(names(&want(Some(""), None)), (vec!["dot", "dash", "send"], vec![]));
        let (ask, _) = plan(&want(Some("F8"), None));
        let morse = ask.iter().find(|key| key.name == "morse").unwrap();
        assert_eq!(
            (morse.shortcut, morse.key, morse.vk),
            (Shortcut::new(None, Code::F8), Key::Morse, 0x77)
        );
        // The fixed three are Ctrl+Shift and a digit, as the browser add-on has them.
        let combo = Some(Modifiers::CONTROL | Modifiers::SHIFT);
        assert_eq!(ask[0].shortcut, Shortcut::new(combo, Code::Digit1));
        assert_eq!(ask[2].shortcut, Shortcut::new(combo, Code::Digit3));
    }

    #[test]
    fn a_key_that_types_is_never_taken_from_every_program() {
        for typing in [
            "KeyA",
            "KeyK",
            "Digit1",
            "Space",
            "Enter",
            "Backspace",
            "Tab",
            "Escape",
            "Delete",
            "ArrowUp",
            "ShiftLeft",
            "ControlRight",
            "AltLeft",
            "MetaLeft",
            "Comma",
            "Minus",
            "CapsLock",
            "NumpadEnter",
            "NumLock",
            "PrintScreen",
            "F0",
            "F25",
            "F08",
            "Numpad10",
            "f8",
            " F8",
            "F8 ",
            "F8\0",
            "",
        ] {
            assert!(own_key(typing).is_none(), "{typing:?} must be refused");
        }
        assert_eq!(
            names(&want(Some("KeyK"), Some("Space"))),
            (vec!["dot", "dash", "send"], vec!["morse", "own-send"])
        );
    }

    #[test]
    fn the_keys_that_type_nothing_are_taken_with_their_windows_codes() {
        assert_eq!(own_key("F1"), Some((Code::F1, 0x70)));
        assert_eq!(own_key("F12"), Some((Code::F12, 0x7b)));
        assert_eq!(own_key("F24"), Some((Code::F24, 0x87)));
        assert_eq!(own_key("Numpad0"), Some((Code::Numpad0, 0x60)));
        assert_eq!(own_key("Numpad9"), Some((Code::Numpad9, 0x69)));
        assert_eq!(own_key("NumpadAdd"), Some((Code::NumpadAdd, 0x6b)));
        assert_eq!(own_key("Insert"), Some((Code::Insert, 0x2d)));
        assert_eq!(own_key("Pause"), Some((Code::Pause, 0x13)));
        assert_eq!(own_key("ScrollLock"), Some((Code::ScrollLock, 0x91)));
        assert_eq!(own_key("PageDown"), Some((Code::PageDown, 0x22)));
    }

    #[test]
    fn one_key_cannot_be_both_the_morse_key_and_the_send_key() {
        assert_eq!(
            names(&want(Some("F8"), Some("F8"))),
            (vec!["dot", "dash", "send", "morse"], vec!["own-send"])
        );
    }
}
