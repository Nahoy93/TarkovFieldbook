# ADR-001: The Windows app is a Tauri shell that shows the site

**Status:** Accepted (the owner chose "Tauri som visar sidan" on the card, 17 Dec 2026)
**Date:** 2026-12-17
**Feature:** windows-app
**Author:** 10x-Team (Architect + Staff Engineer)

## Context

The owner wants the app as a Windows program that follows the game's logs and screenshots by itself, clear of the anti-cheat, with sharing, the position and the chat working. The site changes several times a day (other threads merge pull requests) and its game data is rebuilt every night. In a browser, reading a folder needs Chrome or Edge, a permission click after every restart, and a visible tab; keys in the game need an add-on.

## Decision

A small Tauri 2 program (Rust, Windows' own WebView2) whose window loads the published site, `https://nahoy93.github.io/TarkovFieldbook/`. Through a Tauri capability scoped to that address the site gets eight commands of the shell's own (the folders, listing, reading log text, change events, three global keys, notifications). All game logic stays in the site's TypeScript. The shell has no network code and parses nothing.

## Alternatives Considered

| Alternative | Pros | Cons | Why Not |
|-------------|------|------|---------|
| Tauri with the site built into the installer | Works without a network from the first start; only bundled code reaches the shell | Every merge needs a release and an update on each computer; game data must be fetched apart from the app, with a schema guard; the sync server must allow a new origin; share links must be rewritten | The site moves too fast: program, data and site would drift apart. The shell is built so the page it loads is one setting, so this stays possible |
| Electron | The same Chromium everywhere; easiest to drive in tests here | About 90 MB; its bundled Chromium is only as patched as our last release; no key-up for global keys without a native add-on | A hobby project cannot promise a release for each Chromium fix; WebView2 is patched by Windows |
| .NET with WebView2 (as TarkovMonitor) | The proven neighbour of the game | A second runtime to install; cannot be built or run in the sandbox | No gain over Tauri, which uses the same WebView2 |
| A native rewrite | Smallest footprint | The whole app again in another language | Not what was asked |
| Parse the logs in Rust and send events | Follows even with the page gone | Two parsers; a new log format needs a shell release | The page is always there while the app runs; one parser in TypeScript ships with the site |

## Consequences

### Positive
- One code base and one deploy: the Windows app is always the site's newest version, data included.
- The sync server sees the site's own origin: share, sync and chat need no server change.
- The shell is small (eight commands) and rarely released.
- The browser engine is kept patched by Microsoft.

### Negative
- The first start needs a network.
- Code from the site's address drives native commands. They are few, read only, and scoped: the worst a taken-over site could do is read the game's log text and screenshot names, register the three keys and show notifications.
- Two languages in the repository (TypeScript and Rust), and a Windows build in CI.
- The app's data lives in the web view's own storage, apart from the browser's: progress moves with the sync link or a backup.

### Risks
- BSG's licence forbids software that "collects information" from the game, and BSG approves no tools. Mitigation: only passive reads of text logs and file names, as widely used tools have done for years; never touching the process; the owner is told plainly.
- The game's log format changes. Mitigation: the parser is in the site and ships with a deploy.
- WebView2 slows timers of a hidden page. Mitigation: the shell pushes change events; the web view is started with background throttling off.
- Nobody here can run the game. Mitigation: made-up folders in tests on Linux and on Windows in CI; the owner's first run is the last check.

## Dependencies
- Depends on the site staying at its address, on WebView2 (part of Windows 11, installed with the app on Windows 10), and on Tauri 2's remote capabilities.
- Constrains: bridge commands are versioned and only added to; the site must keep working with an older shell.
