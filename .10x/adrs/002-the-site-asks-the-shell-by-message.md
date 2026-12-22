# ADR-002: The site asks the shell by message, through one handle the shell puts on the page

**Status:** Accepted (built on `claude/project-thread-mbn60r`; it details ADR-001, which the owner chose)
**Date:** 2026-12-17
**Feature:** windows-app
**Author:** 10x-Team (Architect + Staff Engineer)

## Context

ADR-001 gives the published site a few commands of the shell through a Tauri capability scoped to the site's address. Building it showed three things the first design had wrong or left open.

1. **How a call reaches the shell.** Tauri sends a call as a request to an address of its own (`ipc:`, on Windows `http://ipc.localhost`) and, when the page's content policy blocks that, as a message. A request tells the shell only the page's *origin*. GitHub Pages serves every project of an account under one origin, and the site lives under a path of it (`/TarkovFieldbook/`), so an origin is not enough to tell the site from another page on the same host. A message carries the page's whole address. The first design said the site's policy "must let the page reach Tauri's IPC address": that would have made the shell refuse every call, or forced the capability open to the whole origin.
2. **What the site imports.** An installed shell may be older or newer than the site it shows. Tauri's JavaScript library in the site's bundle would tie the two to one framework version, and Tauri's global object on the page would offer every page more than the bridge.
3. **Events.** The shell must tell the page when a log grew, a screenshot came, a key was pressed or a newer version is out. Tauri's own events and channels need its library on the page and permissions for its core commands.

## Decision

- The shell puts one frozen object on every page before the page's scripts run (`src-tauri/src/page.js`): `window.__tfbShell.invoke(command, args)`. It asks for `bridge_<command>` and nothing else. The site imports nothing of Tauri, and Tauri's global is off (`withGlobalTauri: false`).
- The site's content policy never names `ipc:` or `http://ipc.localhost`, so every call goes as a message, and the capability lets in `https://nahoy93.github.io/TarkovFieldbook/*` alone. `scripts/policy.test.ts` fails if the policy ever names those addresses, and the end-to-end tests run with the site's real policy and check that a page of the same host outside the path gets nothing.
- The shell tells the page by an ordinary DOM event, `tfb-shell` on the window, whose detail is one of a few fixed shapes (`logs`, `shots`, `key`, `update`), written by the shell from its own data.
- The pages get the bridge's commands and no others: every command is declared in `build.rs`, the site's capability lists `allow-bridge-*`, the start page's `allow-start-info`, and Tauri is built without `dynamic-acl`, so a release cannot be given more at run time.
- The bridge has a version (`api` in `hello`) and is only added to. It has ten commands now: the first eight, `tidy` (W6) and `update` (W12).

## Alternatives Considered

| Alternative | Pros | Cons | Why Not |
|-------------|------|------|---------|
| Let the policy reach `ipc:` and open the capability to the whole origin | Tauri's faster way for large answers | Any page under `nahoy93.github.io` could use the bridge, now or when the owner makes another project there | The bridge reads the player's files: only this site may |
| Tauri's JavaScript library and events in the site | Less code of our own | The site's bundle tied to a Tauri version; more of Tauri's commands opened to a remote page | An older installed shell must keep working with a newer site |
| A small web server in the shell on this computer, which the site calls | No framework between them | A listening port any program or page on the computer could try; needs a secret of its own | More to defend, for nothing gained |

## Consequences

### Positive
- Only the site's own pages reach the bridge, by their whole address.
- The site does not know which framework the shell is built on: the contract is one function and one event name.
- What a page may ask for is fixed when the program is built, and small enough to read.

### Negative
- Calls travel as messages, which is slower for large answers. The largest is a 1 MiB piece of log text, and that is fine.
- The site's content policy is now part of the bridge: a change to it can cut the Windows app off. The policy test guards the one rule.

### Risks
- It leans on Tauri falling back to a message when the request is blocked. If a Tauri version stops doing that, the bridge stops. Mitigation: the end-to-end tests run the real program with the site's real policy on Linux and Windows, so a Tauri upgrade that breaks it fails before a release; installed programs keep the Tauri they were built with.

## Dependencies
- Depends on ADR-001 (the shell shows the site) and on the site's content policy (`vite.config.ts`).
- Constrains: the bridge is only added to; the policy never names the shell's addresses.
