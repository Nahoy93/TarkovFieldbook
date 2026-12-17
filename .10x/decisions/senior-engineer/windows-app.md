# Windows app: approach

- **Reading a growing log:** open, seek to the offset the site gave, read at most 1 MiB, cut at the last line end, close. An offset past the end means the file was replaced: answer from the start and say so. Sizes come from the file itself (`fs::metadata` of the path), never from the directory listing, which Windows fills lazily for a file another program holds open.
- **Seeing changes:** one thread, once a second, compares a cheap stamp (names and sizes) of the newest session and of the screenshot names with the last one, and sends an event only on a difference.
- **The native folder in the site:** a session's log file keeps the text it has read and its next offset, and `text()` asks only for what was added. A listing carries a stamp; "same" means the cached handles are still right.
- **Keys:** the three add-on keys, through Tauri's global-shortcut plugin (`RegisterHotKey`). They reach the page as the add-on's own messages, so `listenAddon` hears them unchanged.
- **Tricky parts:** the site's content policy must let the page reach Tauri's IPC address; WebView2 has no web notifications, so `notify` goes through the shell; a page reload must find the shell still holding its folders; timers of a hidden page are slowed, so events drive the reads.
- **End to end:** a WebDriver client of our own (a few requests) drives `tauri-driver`, so the same test runs on Linux and Windows.
