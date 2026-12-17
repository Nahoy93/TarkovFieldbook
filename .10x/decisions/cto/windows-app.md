# Windows app: strategy

- **Build it.** A browser tab needs Chrome or Edge, a permission click after every restart, a visible tab and an add-on for keys in the game. A program of our own removes all four. Nothing bought or borrowed does this for our app; TarkovMonitor is a different product (and GPL, so its code is not used: only facts about the log format and where the game lives).
- **Direction:** Tauri 2 on Windows' WebView2, showing the published site (`.10x/adrs/001-windows-app-shell-shows-the-site.md`). Electron and a built-in copy of the site were weighed and put to the owner on a card; the owner chose Tauri showing the site (17 Dec 2026).
- **Cost:** Rust in the repository and a Windows build in CI. No new service, no new server, no paid certificate (the installer is unsigned; Windows warns once).
- **Risk the owner carries:** BSG's licence gives BSG the last word on any outside tool. The owner was told on the proposal page that the risk is very small but not zero.
- **Read for this** (the owner agreed to it on 17 Dec 2026): Tauri's documentation and source, Microsoft's code-signing page, TarkovMonitor's README and two source files, BattlEye's FAQ, secret.club's 2019 analysis, tarkovseason.com and tarkov.nexus on bans, PC Gamer on BSG and datamining. BSG's own licence page could not be opened (the site blocks the sandbox). The wiki and tarkov.dev were not read.
