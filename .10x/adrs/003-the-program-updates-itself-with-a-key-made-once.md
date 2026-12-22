# ADR-003: The program updates itself from this repository's releases, signed with a key made once in a workflow

**Status:** Accepted (the owner chose proposal W12, "Programmet uppdaterar sig självt", on the page "TarkovFieldbook som Windows-app", 17 Dec 2026). The owner's part, a setting in GitHub made once, is still to be done.
**Date:** 2026-12-17
**Feature:** windows-app
**Author:** 10x-Team (Architect + Staff Engineer + Security)

## Context

The site inside the program is always the newest, but the program's own code (the window, the bridge, the keys) changes only with a new installer. The owner chose that the program fetch and install its new version itself "when the game does not seem to be running", and was promised that every update is signed, "so the app installs only what comes from your GitHub account", for one setting in GitHub that takes a couple of minutes.

That adds two things ADR-001 said the shell would not have: network code of its own, and a secret to keep. A program that installs what it downloads is the most dangerous thing in the project: whoever can sign and publish an update runs code on every player's computer.

What is known of the ground: the repository is public and `main` is not protected; several threads of Claude push branches to it; the session that builds this cannot write the repository's secrets and must never see one; the owner sets things up in a browser, sometimes on a phone.

## Decision

**The update.** Tauri's updater plugin, on Windows only and only in a program built with a public key (`plugins.updater.pubkey`). It asks `https://github.com/Nahoy93/TarkovFieldbook/releases/latest/download/latest.json`, over https with Windows' own TLS, and installs the NSIS installer that answer names only when the installer's signature fits the public key *and* names the version the answer claims (`requireSignedVersion`), so an old release cannot be passed off as a new one. Downgrades are never taken. The installer runs in passive mode (it shows progress and asks nothing) and starts the new version.

**Who decides.** The shell decides *what* is installed (it asks again, checks and installs); the site decides *when* (`src/desktop/update.ts`). A version known at the start is installed without a question when the player left that on (the default), the game's logs have been silent for ten minutes and no raid is on in the app; otherwise it is offered in a banner and installed on a click. "The game seems on" is read from the logs' last write and the app's own raid status, never from a process. The shell counts the installs it began per version in its own file; after two that did not take it never begins another by itself, and the app shows where to download it.

**The key.** Made once by a workflow (`desktop-key.yml`, run by hand on `main`), with Tauri's own tool. The public half is committed into `tauri.conf.json`. The private half is committed too (`src-tauri/update.key`), locked by Tauri's tool with a password that exists only as a secret of the repository: the owner types it into GitHub's settings and nowhere else. The workflow refuses a password that is short or simple, and refuses to make a second key.

**The release.** Made from `main` alone, of a version that has no release yet, after every test passed. The installer is built without any secret. A last job of its own, in the GitHub environment `release`, signs it (the only step that reads the password), checks the signature a second time with Node's own cryptography against the committed public key (`ci/minisign.mjs`), and publishes the release as a draft first. The owner is told to limit the environment `release` to `main`, so a workflow on another branch cannot read the password.

**Before the key exists** the program is built without a public key: it asks nobody, installs nothing and says so. Merging the pull request publishes nothing.

## Alternatives Considered

| Alternative | Pros | Cons | Why Not |
|-------------|------|------|---------|
| The owner makes the key on their own computer and pastes both halves into GitHub's secrets (Tauri's documented way) | The private half is never public, not even locked | Needs Node and Tauri's tool on the owner's computer and a terminal; a key file to keep safe by hand | The owner asked for a Windows app, not a toolchain. The locked key with a strong password is safe enough, and the steps are a browser's |
| A token of the owner's that lets a workflow write secrets, so the workflow stores the key itself | Nothing public | A long-lived token with more rights than the key it protects, in the same place | Worse than what it replaces |
| No signature: trust https and GitHub | Nothing to keep | Anyone who can publish a release (any workflow on any branch) installs code on every player's computer | Not acceptable for a program that installs by itself |
| Sigstore, or GitHub's build attestations, checked by the program | No key to keep at all | Tauri's updater checks minisign signatures; the program would need a verifier of its own for a far larger format | Too much new code in the one place that must be simple |
| A bought code-signing certificate (proposal W14) | No Windows warning at the first install | Costs money every year; does not replace the update's own signature | Not chosen by the owner |
| Only tell that a newer version is out, with a link (proposal W13) | No network code in the shell, no key | The player installs by hand each time | The owner chose W12 |
| The shell decides when to install, by looking for the game's process | Exact | Breaks the first rule: the program never looks at processes | Never |

## Consequences

### Positive
- A player installs once. Later versions arrive by themselves, and never in a raid.
- An update is installed only if it was signed with the key, for the version it claims to be. A release published by anyone without the password is refused by every installed program, twice at most, with a message.
- The password is read by one small job, on `main`, that builds nothing.
- The whole flow is tested with real installers on Windows on every change to the program (`e2e/installer.mjs`), with a key made for the run.

### Negative
- The shell has network code of its own now, and a dependency that downloads and runs an installer. ADR-001's "no network code in the shell" holds for everything but this.
- The locked private key is public. Its safety is the password's length and randomness, for as long as the key is used. The workflow can refuse a weak password but cannot know a reused one.
- The owner has a setting to make and a password to keep.
- During an update the installer runs from a temporary folder, which the rules otherwise avoid; it is started by itself only when the game is silent.

### Risks
- **The password is lost, or the key must be replaced** (it leaked): installed programs trust the first key alone, so they can never update themselves again. Everyone installs the next version by hand. Mitigation: the owner is told to keep the password in a password manager; the workflow makes no second key by itself; the app shows where to download after two failed tries.
- **The password is weak or leaks** (a branch's workflow reads it, when the environment is not limited to `main`): whoever has it can sign. To install anything they must also publish a release in the repository. Mitigation: the environment limited to `main`; the workflow's password rules; only one job ever reads it.
- **Someone who can push to `main`** can do everything the owner can, with or without a key. Not mitigated here: `main` is not protected, which is the owner's choice.
- **A bad release** (the program does not start) cannot be fixed by an update, since the fixed version is installed by the broken one. Mitigation: every release has passed the tests on Windows, including a real install and update; a release can be deleted on GitHub, after which nobody else gets it.
- **GitHub's "latest release"** is what programs ask for. If another kind of release is ever published in this repository and marked latest, programs find no `latest.json` and simply do not update. Mitigation: documented; the tag is `desktop-v<version>`.

## Dependencies
- Depends on ADR-001 and ADR-002, on Tauri's updater plugin and command line tool (the signature's format and the version it names), on GitHub's releases and environments.
- Constrains: the key is made once; the version in `desktop/Cargo.toml` is what releases; a release is never built with the tests' feature (`e2e`), which the workflow checks in the built program.
