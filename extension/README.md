# TarkovFieldbook Morse

A browser add-on for Chrome and Edge that lets the chat's Morse code keys work while the game has focus. A web page gets no keys then; an add-on's "global" shortcuts do, and Chrome allows them as Ctrl+Shift and a digit.

- **Ctrl+Shift+1**: a dot
- **Ctrl+Shift+2**: a dash
- **Ctrl+Shift+3**: send

The app must be open (a tab or the installed app). The keys go to the app's window used last, where the chat turns them into letters: a pause of three dots ends a letter, of seven a word, and eight dots take the last letter away. You hear each dot and dash, two short tones when the message goes, and a low tone when a letter is not known or the message cannot go.

## Install

1. Download `tarkovfieldbook-morse.zip` from the chat's Morse settings (or take this folder) and unpack it.
2. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on Developer mode.
3. Choose **Load unpacked** and pick the folder `tarkovfieldbook-morse`.
4. Reload the app. The chat's Morse settings say that the add-on is installed.

The keys can be changed at `chrome://extensions/shortcuts` (Edge: `edge://extensions/shortcuts`); keep their scope "Global" so they work in the game.

## What it can do

It reads nothing and sends nothing anywhere. It may run only on the app's pages (`https://nahoy93.github.io/TarkovFieldbook/`), where it passes the three keys to the page; the chat sends the message as it sends any other.
