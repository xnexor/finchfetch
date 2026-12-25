# Changelog

## v1.0.3

- Saved Messages now shows how many items are already downloaded beside the
  new count, so a migrated ledger's effect is visible at a glance. Name-and-size
  duplicate matching is case-insensitive, matching the destination filesystem.

## v1.0.2

- If the synced ledger document is deleted from Saved Messages, FinchFetch
  recreates it from the local ledger on the next sign-in or download. When
  neither a local nor a synced ledger exists, Download all first warns that
  no download history was found and asks for explicit confirmation, so files
  are never silently downloaded twice.

## v1.0.1

- QR sign-in from the first launch: enter your own `api_id`/`api_hash` once,
  they are stored on this computer, and the QR code works immediately and on
  every later sign-in. No phone code needed.
- The download ledger now travels with your Telegram account: a synced copy
  (`finchfetch-ledger-v1.json`, file names/sizes/dates only — no local paths
  or credentials) lives in your own Saved Messages, is merged on sign-in and
  updated after each finished download, so a fresh install never downloads
  the same file twice.
- An earlier install's ledger found beside FinchFetch in app-data is merged
  into the current one, and its proxy adopted when the current settings
  still hold the untouched default.

## v1.0.0

First public release of FinchFetch, a desktop download manager based on
Plexo (MIT, by Anmol Kapil).

- Telegram Saved Messages: opening the dialog scans the whole chat and lists
  every not-yet-downloaded file, with scan progress and a safe stop.
  **Download all** queues the complete list; one download runs at a time.
- Permanent download ledger in the app-data folder: already-downloaded files
  stay remembered even if files or the whole download folder are moved or
  deleted, or the destination changes. Re-download only by explicit choice.
- No bundled Telegram credentials — sign in with your own `api_id`/`api_hash`.
- HTTP(S), BitTorrent and Usenet (NZB) downloads with a one-at-a-time queue,
  pause/resume, speed limits, scheduling and an optional proxy route.
- Browser extension that captures browser downloads.
- No analytics, no crash reporting, no automatic updater.
- First launch migrates settings, session, history, queue and ledger from a
  pre-rename build's app-data folder, leaving the old folder untouched.
