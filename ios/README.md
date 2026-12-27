# SwitchShelf for iOS

Native iOS version of SwitchShelf (successor to Muse Switcher). Not on the
App Store — build it yourself in Xcode, or install the ready-made `.ipa`
from Releases with no Mac at all (see
[Install without a Mac](docs/INSTALL-WITHOUT-MAC.md)).

Each account gets its own isolated WKWebView with its own cookie jar, so
switching accounts is one tap and never logs you out of the others. Muse
accounts show the **real desktop muse.ai UI**; other services (Claude,
ChatGPT, Gemini, DeepSeek, Instagram, TikTok, X, Threads, Facebook,
Google, or any custom https site) open their own home page in the same
isolated shell.

## Features

- **Multi-service accounts** — pick a service preset (or Custom with your
  own https URL) when adding an account. Every account carries a
  `serviceId` + `homeUrl`; old Muse Switcher backups without them import
  as Muse accounts.
- **Per-account isolation** — one WKWebView + persistent data store per
  account, so logins survive the app being killed and switching never asks
  you to sign in again. In-app navigation stays on the account's preset
  host plus Google/Apple/Facebook-Meta sign-in hosts; ordinary external
  links open in Safari.
- **Per-account proxy for every service** — dedicated HTTP/SOCKS5 proxy
  with username/password, applied before the first load, fail-closed.
- **Muse-only extras** — two-row quota (Free plan + Additional tokens),
  auto-approve (Filtered/Full, "Always allow" never auto-clicked), and
  group chats exist only for Muse accounts and stay hidden for other
  services.
- **Dashboard home** — vertical account card deck plus grid, service
  badge on every card, search by name/email/service.
- **Add accounts** — log in inside the app, or import cookies (JSON array,
  Netscape cookies.txt, or a raw `Cookie:` header); cookies without a
  domain are filed under the picked service's home host.
- **Backup** — encrypted `.musebackup` and plain cookies JSON, shared
  with the desktop apps; accounts keep their service across export/import.
- **English / Bahasa Indonesia** interface, switchable in Settings.

## Install without a Mac (Windows + iPhone)

No Mac? Every release also ships an **unsigned `.ipa`**, built by GitHub
Actions. Download it from
[Releases](https://github.com/fallahibagaskara/switchshelf/releases),
sign and install it from a Windows PC with Sideloadly or AltStore using your
own free Apple ID, and refresh it once a week (Apple's 7-day rule for free
signing — your accounts stay). Full beginner guide, English and Bahasa
Indonesia: **[docs/INSTALL-WITHOUT-MAC.md](docs/INSTALL-WITHOUT-MAC.md)**.

## Requirements (building it yourself)

- A Mac with **Xcode 16** (free from the App Store)
- An iPhone with **iOS 17 or later**
- An Apple ID (free) for personal installation

## Build & install (Xcode, free Apple ID)

1. Clone this repo and open `ios/SwitchShelf.xcodeproj` in Xcode.
   (Project, target, scheme, display name and bundle ID are SwitchShelf —
   `com.fallahibagaskara.switchshelf`, version 0.1.0 build 1.)
2. Select the **SwitchShelf** target → **Signing & Capabilities** → check
   **Automatically manage signing** and pick your personal Team (your Apple ID).
   If Xcode complains about the bundle identifier, change it to something
   unique, e.g. `com.<yourname>.switchshelf`.
3. Connect your iPhone with a cable, select it as the run destination
   (top bar, next to the scheme), then press **Run** (⌘R).
4. On the iPhone, go to **Settings → General → VPN & Device Management**,
   trust your Apple ID as a developer, then open the app.

Apps installed with a free Apple ID expire after **7 days**. Re-run from Xcode
to refresh, or use AltStore (it refreshes automatically over Wi-Fi).

## CI

Pushes to `main` that touch `ios/` build the app for the iOS Simulator on
GitHub Actions (`.github/workflows/build-ios.yml` at the repo root, unsigned).
Green CI means the project compiles.

Releases are shared across platforms: one version, one GitHub Release.
A version tag also runs `.github/workflows/release-ios.yml`: a Release
build for real iPhones with signing off, packaged as
`SwitchShelf-<version>-unsigned.ipa` and attached to that same release.
The workflow can also be run manually to get the `.ipa` as an artifact
without making a release.

## What it is not (yet)

- No Phone Link relay (this app *is* the phone client) and no desktop
  external-agent API/CLI. Group skills are manual per group — there is no
  skill library on iOS yet. Keep group chats on screen while answers come in,
  because iOS puts hidden web views to sleep.
- Quota/auto-approve/group chats for non-Muse services, by design.
- No App Store distribution by design.

## License

MIT, same as the rest of this repository — see [`../LICENSE`](../LICENSE).
