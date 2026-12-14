# Improvements, step 6: share and sync with friends

Step 6 of the seven the owner approved on 13 Dec 2026 (see `improvements-batch-1.md`): F5 (move progress with a QR code), F12 (a group view with friends) and F6 (optional sync between devices). It is built after step 7, whose service worker it uses. The owner chose, on 13 Dec 2026, an own small server at Cloudflare ("Egen liten server hos Cloudflare") over a shared service or files moved by hand. His note on F12: share with the friends he picks, permanently, and see their quests on the map.

The owner allowed reading Cloudflare's documentation on 14 Dec 2026. Its pages on the free plan's Durable Objects (pricing, limits, lifecycle), deploying from GitHub Actions, API tokens, the account ID and workers.dev were read; nothing else from Cloudflare. The server was run locally with wrangler and tested with a stand-in for the Workers runtime.

## What was built

- **The server** (`sync/`: `worker.ts`, `limits.ts`, `wrangler.jsonc`, `README.md`):
  - A Cloudflare Worker with one Durable Object (SQLite storage, the free plan's kind) per record, named by a random 128-bit id.
  - A record holds an encrypted text (at most 96 KB), a version, when it was written, and the SHA-256 of its write token. The first write claims an id for its token; writing or deleting needs the token.
  - A write from an older version gets 409 with the current record, which the app merges and sends again. `version: null` writes whatever the server has (the shares).
  - A record not written for 180 days is deleted by an alarm. The server answers only the origins in `ORIGINS` (`https://nahoy93.github.io`), and Cloudflare's logs are off.
  - `sync/package.json` pins wrangler 4.173.1 with a lock file. `.github/workflows/sync.yml` deploys the Worker when `sync/` changes on `main` or by hand, and only when the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` exist; without them it says so and skips.
- **End-to-end encryption** (`src/sync/crypto.ts`, `src/sync/api.ts`):
  - Everything is gzipped and encrypted in the browser (AES-GCM, 256-bit key) before it is sent.
  - The key is only in the links: `#/sync/<id>.<token>.<key>` for the player's own devices, `#/friend/<id>.<key>` for a friend (read only). The part after `#` never leaves the browser.
- **Sync between devices, F6 and F5** (`src/sync/engine.ts`, `src/sync/state.ts`, `src/overlays/SyncTab.tsx`):
  - The settings get a "Dela och synka" tab, only when the build has a server address (`VITE_SYNC_URL`). Without one the site offers no sharing at all.
  - "Slå på synk" starts it. Another device is added by a link or its QR code (`uqr`, drawn as SVG), which can be copied or shared.
  - A device pushes a change a moment after it, pulls every 60 seconds while the page is visible, and when it comes back to it.
  - A device can leave (it keeps its progress), or delete everything from the server.
- **Sharing with friends, F12** (`src/sync/friends.ts`, `src/overlays/SyncTab.tsx`, `src/overlays/LinkDialog.tsx`):
  - The player picks a name, then makes one link per friend. Each link is its own record, holding only what a friend sees: faction, level, quests, ticked objectives, hideout and loyalty levels. Stopping one deletes its record, so only that friend's link stops working.
  - A friend's link opens a dialog that asks first, adds the friend, and offers to share back at once (asking for the player's name if they have none).
  - Friends' shares are read every three minutes while the page is visible. Each friend gets one of six colours, can be hidden from the map, and can be removed with undo.
- **Friends on the map and the overview** (`src/pages/MapPage.tsx`, `src/pages/LMap.tsx`, `src/pages/Overview.tsx`):
  - A quest both have active gets dots in the friends' colours on its pin, and "Också Erik" on its row.
  - A "Med vänner" filter shows only the quests shared with friends.
  - "Vänners quests här" lists their active quests on the map that the player does not have, and a "Vänners quests" layer draws them as pins in their colours.
  - The overview's "Med vänner" card lists the friends with their level, and the maps with the most quests in common.
- **Links** (`src/app/route.ts`, `src/App.tsx`):
  - `#/sync/…` and `#/friend/…` are checked (`parseLink`), open the dialog, and leave the address at once, so the key is not left in the history.
  - A pasted text with a link in it is read too (`readLink`). A broken link, or one opened on a build without a server, gets a message.
- **How copies merge** (`src/sync/merge.ts`):
  - When two devices changed the progress before either synced, progress wins: a quest done on either is done, and the higher level counts. Elsewhere the merging device keeps its own value.
  - Removed shares and friends carry when they were removed (`removed`, at most 300). A friend added again after that stays.
  - A share stopped on one device is deleted by the others when they hear of it, and a device that leaves or starts over stops writing the shares.
- **The build:** `vite.config.ts` adds the server's origin to the content security policy's `connect-src` (`contentPolicy`, `syncOrigin`, which needs https except on localhost). `deploy.yml` passes the repository variable `SYNC_URL` as `VITE_SYNC_URL`.

## For the owner

- A guide in Swedish to the Cloudflare account, token, secrets and variable: `/mnt/project-files/granskning/guide-cloudflare-synk.md` (project files). Steps 1–4 can be done any time; steps 5–7 need this step merged.
- The guide and `sync/README.md` follow Cloudflare's documentation as of 14 Dec 2026: an account API token with the Edit Cloudflare Workers template, the account ID under Workers & Pages → Account Details, and the free plan's limits (100,000 Durable Object requests a day, 5 GB, reset at 00:00 UTC).
- The Durable Object is declared in `exports` (`storage: "sqlite"`), which Cloudflare asks new Workers to use instead of `migrations`. Checked with a dry run of the deploy and with wrangler dev.

## Deviations, trade-offs and risks

- Nothing works until the owner sets up Cloudflare. Until then the build has no server address and shows no sharing.
- There are no accounts, by design. A device that loses its saved data joins again from another device's link. If every device loses it, the record cannot be read any more and goes after 180 days; the progress itself is in the player's backups (step 1).
- Progress wins in a merge, so an untick made on one device while another also changed something can come back. It only matters when both changed before either synced.
- If every device leaves without deleting, the records stay until 180 days without writes.
- Friends' quests are up to three minutes old, and a device's own changes reach another device within about a minute while both are open.
- Anyone who has a friend link can read that share until it is stopped. A share holds no name but the one the player chose.
- The main chunk is 571 kB (181 kB gzip), up from 549 kB in step 7: mostly the new texts and the sync tab. The engine and the dialog load on demand.
- Tests: 302 (277 in step 7): the server (`sync/worker.test.ts`), crypto, merge, the engine against a fake server (`src/sync/testing.ts`), friends, links, the QR code, and an app test that adds two friends and follows them to the map and the overview.
- Checked in Chromium with the server running locally (wrangler dev) and a build with its address, on the saved real data:
  - a computer turned sync on and showed the QR code; a phone (390 × 844, Swedish) opened the link, joined, and got the progress; a quest ticked on the phone reached the computer;
  - the computer shared with "Erik", who added it, gave his name, and shared back;
  - the overview card listed Erik and the maps in common (Customs 7), the map had "Med vänner", "Också Erik", "Vänners quests här", the dots and a friend's pin;
  - the phone's settings tabs sit two by two; no console errors.
- After the rebase onto step 7's offline fix, the built site still opens every page without a network.
