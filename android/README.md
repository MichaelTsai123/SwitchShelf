# SwitchShelf for Android

A native Android version of SwitchShelf — many accounts, each on its own
shelf. Not on the Play Store — download the ready-made `.apk` from Releases
and install it directly (see [Install on Android](docs/INSTALL-ANDROID.md)),
or build it yourself below.

Each account gets its own isolated WebView profile with its own cookie jar,
so switching accounts is one tap and never logs you out of the others.
Accounts can be **Muse** (`muse.ai`), **Claude**, **ChatGPT**, **Gemini**,
**DeepSeek**, **Instagram**, **TikTok**, **X**, **Threads**, **Facebook**,
**Google**, or any **custom https site**. The account contract is
`serviceId` + `homeUrl` (default `muse` / `https://muse.ai/`); old Muse
Switcher accounts and backups have neither field and import as Muse.

First SwitchShelf Android release: **v0.1.0** (`versionCode 1`,
`applicationId com.fallahibagaskara.switchshelf`), in the same GitHub
Release as the macOS, Windows, Linux, and iOS builds. Version numbers are
shared across platforms. SwitchShelf is a new app identity, so it installs
beside Muse Switcher rather than over it — import your old backup and your
accounts come with you.

## Features

- **Isolated multi-account containers** — one WebView profile per account
  (Android WebView multi-profile), so logins stay separate and switching
  never asks you to sign in again. The web view requests the desktop site,
  so Muse shows the real desktop muse.ai UI, not a cut-down mobile page.
- **Service picker + custom URL** — add an account for a preset service or
  any https site. In-app navigation stays on the service's own hosts plus
  its sign-in/auth hosts; ordinary external links open in your browser,
  and an armed sign-in flow is contained in-app until it lands back.
- **Dashboard home** — your accounts in one place with a service badge,
  login status, and (Muse only) two-row quota: Free plan remaining and
  Additional tokens remaining, never merged.
- **Muse-only extras** — quota, auto-approve (OFF / Filtered / Full,
  "Always allow" never auto-clicked), and group chats work with Muse
  accounts only, because they read muse.ai pages.
- **Per-account proxy for every service** — HTTP/SOCKS5 with
  username/password auth through a fail-closed loopback relay. Android's
  proxy is process-wide, so the app switches it to the account in use
  before that account loads; a dead proxy fails the load instead of
  silently using your real IP.
- **Add accounts** — log in inside the app, import cookies (JSON array,
  Netscape, or raw header; domain-less cookies bind to the service's home
  host), or bring accounts over with a backup.
- **Backups** — encrypted `.musebackup` (same envelope as desktop; old
  Muse Switcher files import as-is) and plain cookies backup (JSON).
  Plain backups carry `serviceId`/`homeUrl`; auto-approve and proxy
  settings stay local per device and never travel.
- **English + Bahasa Indonesia** interface, switchable in Settings and
  applied immediately. No other UI languages.
- **Update check** against this repo's GitHub Releases, with in-app
  download and install of the new `.apk`.

> A cookies backup **is** your login. Anyone who gets that file can open
> your accounts without your password. Keep it private and never send it
> to anyone.

## Requirements (using the app)

- An Android phone with **Android 8.0 or later**
- An **up-to-date Android System WebView**. Keeping every account's login
  in its own isolated profile needs a fairly new WebView; if yours is too
  old, the app shows a blocking screen that says so instead of mixing your
  accounts together. Updating takes a minute in the Play Store — the
  [install guide](docs/INSTALL-ANDROID.md) walks through it in plain
  language (English and Bahasa Indonesia).

No account, no payment, and no Play Store listing: the `.apk` installs
directly. Android will ask you to allow installs from your browser or file
manager once, and Play Protect may warn that the developer is unknown —
that is normal for an app installed outside the Play Store, and the guide
explains what you are agreeing to.

## Install (ready-made .apk)

Download `SwitchShelf-<version>.apk` from
[Releases](https://github.com/fallahibagaskara/switchshelf/releases) and
open it on the phone. Full beginner guide, English and Bahasa Indonesia —
including the WebView update, the Play Protect warning, and how updates
work: **[docs/INSTALL-ANDROID.md](docs/INSTALL-ANDROID.md)**.

## Requirements (building it yourself)

- **JDK 17**
- **Android Studio** (current stable), or just the Android SDK with
  **platform 35** — the app compiles and targets SDK 35, and runs on
  Android 8.0+ (`minSdk 26`)
- **Gradle 8.9** if you build from the command line without the project
  wrapper (Android Studio brings its own tooling). The build uses Android
  Gradle Plugin 8.7.x and Kotlin 2.0.21; the exact versions are pinned in
  the Gradle files in this folder.

## Build it yourself

**Android Studio:** clone this repo, open the **`android/`** folder (not
the repo root), let it sync, plug in your phone with USB debugging on, and
press **Run**. For a shareable file: **Build → Build App Bundle(s) /
APK(s) → Build APK(s)**.

**Command line:**

```bash
git clone https://github.com/fallahibagaskara/switchshelf.git
cd switchshelf/android

# If the Gradle wrapper is in this folder:
./gradlew assembleRelease
# …otherwise, with Gradle 8.9 installed and JDK 17 active:
gradle assembleRelease

# Result:
#   app/build/outputs/apk/release/*.apk
```

You do not need to create a keystore to get an installable `.apk`: when no
release keystore is configured through the environment
(`ANDROID_KEYSTORE_BASE64` or `ANDROID_KEYSTORE_PATH`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`),
the release build falls back to debug signing. That is fine for your own
phone, with one honest catch — Android only updates an app in place when
the new `.apk` is signed with the **same** key as the installed one. If
the signature changes (a different machine's debug key, or moving from a
debug-signed build to a properly signed one), export a backup first,
uninstall, install the new `.apk`, and import the backup. Uninstalling
deletes the app's logins, which is exactly what the backup is for.

Static check without an Android SDK:

```bash
python3 android/tools/verify.py
```

## Structure

```text
android/
  app/
    build.gradle.kts       app id, SDK levels, version, signing fallback
    src/main/
      AndroidManifest.xml  label "SwitchShelf"
      java/com/fallahibagaskara/museswitcher/   Kotlin app code (Views)
      res/                                      icons, themes
  docs/
    INSTALL-ANDROID.md     beginner install guide (EN + ID)
  tools/
    verify.py              static verification (no Android SDK needed)
  README.md                this file
```

Installed identity: `applicationId com.fallahibagaskara.switchshelf`,
launcher label **SwitchShelf**. The Kotlin package folder and Gradle
namespace deliberately keep the old `com.fallahibagaskara.museswitcher`
name — renaming the package would touch every file for no user-visible
gain, and the namespace does not need to match the applicationId.

The app is plain Kotlin with Android Views — no Electron, no bundled
browser; it uses the phone's own Android System WebView, which is why
keeping WebView updated matters.

## CI

Pushes to `main` that touch `android/` (and pull requests, and manual
runs) build an installable `.apk` on GitHub Actions
(`.github/workflows/build-android.yml` at the repo root, JDK 17 on
Ubuntu) and keep it as a workflow artifact, with its size and SHA-256 in
the log. That artifact is how a change gets tested on a real phone before
any release. The workflow uses the Gradle wrapper in `android/` when it
is present and installs Gradle 8.9 when it is not, and it never requires
signing secrets.

Releases are shared with the other platforms: one version, one GitHub
Release, macOS + Windows + Linux + iOS + Android assets together. A
version tag also runs `.github/workflows/release-android.yml`, which
first checks that the tag matches the Android `versionName` (so the
platforms cannot drift apart silently), then builds
`SwitchShelf-<version>.apk` plus its `.sha256` and attaches exactly those
two files to that same release, creating the release first if nobody has
yet. The workflow can also be run manually to get the `.apk` as an
artifact without making a release.

## What it is not (yet)

- No Play Store distribution by design; updating means the in-app update
  check or downloading the newest `.apk` from Releases (the install guide
  covers it, including the signature case above).
- No Phone Link relay — this app *is* a phone client — and no desktop
  external-agent API/CLI.
- Quota, auto-approve and group chats are Muse-only (see above); other
  services are isolated containers with proxy, not feature clones.
- This is the first SwitchShelf Android version. If something the Mac or
  iOS app does is missing here, that is a gap to report, not a promise
  already made.

## License

MIT, same as the rest of this repository — see [`../LICENSE`](../LICENSE).
SwitchShelf descends from
[lucaisgrowing/muse-switcher](https://github.com/lucaisgrowing/muse-switcher)
through Fallahi Bagaskara's Muse Switcher fork; the original project and its
authors are credited in full, and the Android app follows the same
license and attribution.
