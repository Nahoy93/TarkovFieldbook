# The sync server

A small [Cloudflare Worker](https://developers.cloudflare.com/workers/) that keeps the progress players share: between their own devices (sync) and with friends (a read-only link per friend). The site works without it; with no server address in the build, it offers no sharing at all.

## What it keeps, and what it can read

Nothing it can read. The app encrypts everything in the browser (AES-GCM, 256-bit key, gzip first) before it is sent, with a key that only the links carry: `#/sync/<id>.<token>.<key>` for the player's own devices, `#/friend/<id>.<key>` for a friend. The part after `#` never leaves the browser, so neither GitHub Pages nor the server sees the key.

Each record is one [Durable Object](https://developers.cloudflare.com/durable-objects/) (SQLite storage, the kind the free plan has), named by a random 128-bit id, holding:

- the encrypted text (at most 96 KB),
- a version number (writes that start from an older version get a 409 with the current record, which the app merges and sends again),
- when it was last written,
- the SHA-256 of the write token: only a device that has the token can change or delete the record.

A record not written for 180 days is deleted (an alarm on the object). A player's own record holds all their progress, their shares and their friends' links; a share holds only what a friend sees (faction, level, quests, ticked objectives, hideout and loyalty levels, and, while the player's map shows where they are from a screenshot in the game, that position, the map and the game mode, for 30 minutes after the screenshot) and is written by the player's devices whenever that changes. Stopping a share deletes its record, so that friend's link stops working; the others go on.

The server answers only pages from the origins in `ORIGINS` (wrangler.jsonc). Cloudflare's own logs (observability) are off.

## The API

| Request | Answer |
| --- | --- |
| `GET /v1/profiles/:id` | 200 `{ version, updatedAt, data }`, or 404 |
| `PUT /v1/profiles/:id` with `Authorization: Bearer <token>` and `{ data, version }` | 200 `{ version, updatedAt }`; 409 `{ version, updatedAt, data }` when the server has another version; 403 for another token; 413 when too large |
| `DELETE /v1/profiles/:id` with `Authorization: Bearer <token>` | 204; 403 for another token |

`version: null` writes whatever the server has (the shares). The first write to an id claims it for its token.

## Running it locally

```sh
cd sync
npm ci
npm run dev          # http://localhost:8787, with local storage in sync/.wrangler
```

Then start the app with the address (from the repository root): `VITE_SYNC_URL=http://localhost:8787 npm run dev`. The server's tests run with the app's: `npm test` (sync/worker.test.ts, with a stand-in for the Workers runtime).

## Putting it online

It costs nothing on Cloudflare's free plan for a group of friends. The free plan allows 100,000 requests a day to Durable Objects and 5 GB of stored data, and its daily limits reset at 00:00 UTC. Each open app reads its own record about once a minute and each friend's every three minutes: five friends who play four hours a day make a few thousand requests. While the map is open and the player follows their screenshots, or a friend shows where they are, the friends are read every 20 seconds, and each new screenshot writes each of the player's shares once: five friends who do that for four hours make about 20,000 requests, a fifth of the free plan's day. Above a limit, requests fail until the reset; the app then says it could not sync and tries again later.

The steps follow Cloudflare's documentation as of 14 Dec 2026 ([GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/), [account and zone IDs](https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/), [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/), [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing)).

1. Create a free Cloudflare account and open **Workers & Pages**. Check that **Your subdomain** shows a `workers.dev` address; choose a name if it asks for one.
2. Create an account API token: **Manage account → Account API tokens → Create Token**, under **Permission policies** the template **Edit Cloudflare Workers**, limited to your account. (A user token from **My Profile → API Tokens** with the same template works too.)
3. Copy the account ID: **Workers & Pages → Account Details → Account ID**, or search the dashboard for "Copy account ID".
4. In this repository on GitHub: **Settings → Secrets and variables → Actions → New repository secret**: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
5. Run the workflow **Deploy the sync server** (Actions tab, Run workflow). Its log ends with the server's address, `https://tarkovfieldbook-sync.<subdomain>.workers.dev`. If it says the account needs a `workers.dev` subdomain, do step 1 again.
6. Add that address as a repository *variable* (same page, Variables tab): `SYNC_URL`.
7. Run **Deploy to GitHub Pages** (or wait for the nightly run). The site then has the **Share and sync** tab in its settings, and its content security policy allows the server.

Later changes to `sync/` deploy by themselves when they reach `main`. To move the site to another address, change `ORIGINS` in wrangler.jsonc.
