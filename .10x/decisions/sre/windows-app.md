# Windows app: keeping it working

There is no server of the program's own to watch: it is a window around the published site, on the player's computer. What can break, how it shows, and what to do.

## What it leans on

| Thing | If it is down | The player sees |
| --- | --- | --- |
| The site on GitHub Pages | The saved copy starts (service worker). A first start ever needs it. | Nothing, or the start page's "no network" with a button to try again |
| The sync server (Cloudflare) | Sharing, friends' positions, own devices and the chat wait | The site's own notes, as in a browser; following the game goes on |
| GitHub's releases | No update is found | Nothing. The program asks again in six hours |
| The game's log format | A line the site does not know is skipped | A quest is not marked, or the raid chip stays idle. "Läs loggarna" still reads what it knows |
| WebView2 on the computer | Windows 10 without it gets it from the installer (needs a network once) | The installer fetches it |

Nothing the program does can stop the game or the site. Its worst failure is that it stops following, and says so.

## How a problem is noticed

There is no telemetry, on purpose: the program sends nothing about the player anywhere. Problems are noticed by:

- **The workflow "Windows app"** on every change: unit tests on Linux and Windows, the whole program end to end on both, and a real install and update on Windows. A red run names the failing test on its page.
- **The nightly data build** of the site, as before, for the game data.
- **The player**: the app says what it cannot do (no folder found, a key that Windows would not give, an update that failed with where to get it by hand).

## Runbook

- **"The app does not follow the game."** Inställningar, Windows-appen: are both folders shown ("Spelets loggar", "Skärmdumpar")? If not, "Byt mapp" or "Hitta den åt mig". Does it say "Följer spelet"? If not, start it under "Hämta från spelet". Has the game written a log since (a session folder `log_…` with today's date)? "Läs loggarna" reads the old ones.
- **"No position on the map."** Is the screenshot in Documents\Escape from Tarkov\Screenshots, with a position in its name? The game puts one there only in a raid.
- **"The Morse keys do nothing in the game."** The chat says which keys Windows gave. A key another program holds (the browser add-on, a recorder) cannot be taken: close that program or choose another key. The keys are taken only while there is someone to chat with.
- **"No notifications."** Windows' own settings for notifications and "do not disturb" decide (full-screen games turn it on). Allow TarkovFieldbook there.
- **"It did not update."** Inställningar, Windows-appen shows the version, a newer one if known, and why not; "Leta efter en ny version" asks at once. After two tries it shows the download link. A build from a branch never updates itself.
- **A release that breaks the program:** delete the release and its tag on GitHub at once (nobody else gets it), fix, raise the version, release again. See `.10x/decisions/devops/windows-app.md`.
- **The game changed its log:** the site's parser (`src/app/logs.ts`) is where to look; the fix deploys with the site, with no new installer.
- **BSG says something about third-party tools:** the rules the program keeps are in `desktop/README.md`. If BSG forbids reading the log folder, the answer is to stop offering the installer (delete the releases) and say so on the site.

## Where the program keeps things

- `%LOCALAPPDATA%\io.github.nahoy93.tarkovfieldbook\settings.json`: the chosen folders, whether the site has loaded once, a newer version it heard of, how often it began to install it.
- The same folder holds the web view's profile: the site's saved progress, sync keys and offline copy. Uninstalling leaves it unless the player ticks the box to remove the app's data, so a reinstall keeps the progress.
- Nothing is written anywhere else, and nothing in the game's folders.
