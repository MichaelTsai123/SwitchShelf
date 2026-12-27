# Migrating from Muse Switcher to SwitchShelf / Migrasi dari Muse Switcher ke SwitchShelf

**SwitchShelf is the successor to Muse Switcher. Muse Switcher is frozen /
abandoned: no further updates, fixes, or releases. All development continues
in SwitchShelf** (macOS, Windows, Linux, iOS, Android — one repo, one
version, one release). Your Muse Switcher backups import into SwitchShelf
as-is; you do not need to log in again account by account.

**SwitchShelf adalah penerus Muse Switcher. Muse Switcher dibekukan /
ditinggalkan: tidak ada update, perbaikan, atau rilis lagi. Semua
pengembangan berlanjut di SwitchShelf** (macOS, Windows, Linux, iOS, Android
— satu repo, satu versi, satu rilis). Backup Muse Switcher kamu bisa
langsung diimpor ke SwitchShelf apa adanya; kamu tidak perlu login ulang satu
per satu.

---

## Copy-paste announcement for a Muse Switcher update / Teks pengumuman siap tempel untuk update Muse Switcher

### In-app banner (short) — English

> **Muse Switcher is moving to SwitchShelf.** This app is frozen and will get
> no further updates. SwitchShelf is its successor on macOS, Windows, Linux,
> iOS, and Android — export a backup here (Settings → Backup → Export), then
> import it in SwitchShelf and all your accounts come with you.
> Download: https://github.com/fallahibagaskara/switchshelf/releases/latest

### Banner dalam aplikasi (singkat) — Bahasa Indonesia

> **Muse Switcher pindah ke SwitchShelf.** Aplikasi ini dibekukan dan tidak
> akan menerima update lagi. SwitchShelf adalah penerusnya di macOS, Windows,
> Linux, iOS, dan Android — export backup di sini (Pengaturan → Backup →
> Export), lalu impor di SwitchShelf dan semua akunmu ikut pindah.
> Unduh: https://github.com/fallahibagaskara/switchshelf/releases/latest

### Release notes / update post (long) — English

> ## Muse Switcher is now SwitchShelf — please move over
>
> This is the last word from Muse Switcher: the app is **frozen and
> abandoned**. There will be no further updates, bug fixes, or releases here,
> so please don't wait for one.
>
> Development continues as **SwitchShelf**, the successor app, now on **five
> platforms**: macOS, Windows, **Linux (new)**, iOS, and Android — one repo,
> one version, one release, same isolated multi-account containers, live
> two-row quota (Free + Additional), group chats, per-account proxy,
> auto-approve, encrypted backup, and English/Bahasa Indonesia interface you
> already know.
>
> **Moving takes two minutes and keeps every login:**
>
> 1. In Muse Switcher: **Settings → Backup → Export** an encrypted
>    `.musebackup` (recommended) and remember its passphrase. A plain cookie
>    backup also works.
> 2. Install SwitchShelf:
>    https://github.com/fallahibagaskara/switchshelf/releases/latest
> 3. In SwitchShelf: **Settings → Backup → Import**, pick the file, enter the
>    passphrase. Accounts, colours, and group chats come across; duplicate
>    accounts are skipped.
> 4. Re-set per-device options (proxy, auto-approve) — those were always
>    local to each device and never part of a backup. Imported accounts start
>    with auto-approve OFF.
> 5. Keep Muse Switcher installed until every account opens correctly in
>    SwitchShelf, then uninstall it. Keep the backup file somewhere safe: it
>    is effectively a full login, so treat it like a password.
>
> SwitchShelf descends from lucaisgrowing/muse-switcher (MIT) through this
> fork; credits and license are in the new repo. Thank you for using Muse
> Switcher — see you on the shelf.

### Catatan rilis / postingan update (panjang) — Bahasa Indonesia

> ## Muse Switcher sekarang jadi SwitchShelf — yuk pindah
>
> Ini kabar terakhir dari Muse Switcher: aplikasi ini **dibekukan dan
> ditinggalkan**. Tidak akan ada update, perbaikan bug, atau rilis lagi di
> sini, jadi jangan ditunggu.
>
> Pengembangan berlanjut sebagai **SwitchShelf**, aplikasi penerusnya,
> sekarang di **lima platform**: macOS, Windows, **Linux (baru)**, iOS, dan
> Android — satu repo, satu versi, satu rilis, dengan kontainer multi-akun
> terisolasi, kuota dua baris langsung (Free + Additional), grup chat, proxy
> per akun, auto-approve, backup terenkripsi, dan antarmuka English/Bahasa
> Indonesia yang sudah kamu kenal.
>
> **Pindahnya dua menit dan semua login tetap aman:**
>
> 1. Di Muse Switcher: **Pengaturan → Backup → Export** `.musebackup`
>    terenkripsi (disarankan) dan ingat passphrase-nya. Backup cookie biasa
>    juga bisa.
> 2. Instal SwitchShelf:
>    https://github.com/fallahibagaskara/switchshelf/releases/latest
> 3. Di SwitchShelf: **Pengaturan → Backup → Import**, pilih file-nya,
>    masukkan passphrase. Akun, warna, dan grup chat ikut pindah; akun
>    duplikat dilewati.
> 4. Atur ulang opsi per perangkat (proxy, auto-approve) — itu memang selalu
>    lokal di tiap perangkat dan tidak pernah ikut backup. Akun hasil impor
>    mulai dengan auto-approve OFF.
> 5. Biarkan Muse Switcher tetap terinstal sampai semua akun terbuka benar
>    di SwitchShelf, baru uninstall. Simpan file backup di tempat aman: file
>    itu pada dasarnya login penuh, jadi perlakukan seperti password.
>
> SwitchShelf berasal dari lucaisgrowing/muse-switcher (MIT) lewat fork ini;
> kredit dan lisensinya ada di repo baru. Terima kasih sudah memakai Muse
> Switcher — sampai jumpa di rak sebelah.

---

## What carries over, what doesn't / Apa yang ikut pindah, apa yang tidak

| Item | EN | ID |
| --- | --- | --- |
| Accounts (name, colour, cookies/session) | ✅ via `.musebackup` or plain cookie backup | ✅ lewat `.musebackup` atau backup cookie biasa |
| Group chats | ✅ in encrypted `.musebackup` | ✅ di `.musebackup` terenkripsi |
| Per-account proxy | ❌ local per device — set it again | ❌ lokal per perangkat — atur ulang |
| Auto-approve mode | ❌ local per device — imported accounts start OFF | ❌ lokal per perangkat — akun impor mulai OFF |
| Language / theme | Set again in Settings (English / Bahasa Indonesia) | Atur ulang di Pengaturan (English / Bahasa Indonesia) |

## FAQ

**Will Muse Switcher keep working if I stay? / Kalau tetap di Muse Switcher,
masih jalan?**
It keeps running as-is, but it is frozen: no updates, no fixes when
muse.ai changes, no support. Move to SwitchShelf. — Aplikasinya tetap jalan
apa adanya, tapi dibekukan: tidak ada update, tidak ada perbaikan saat
muse.ai berubah, tidak ada dukungan. Pindah ke SwitchShelf.

**Do I lose my logins? / Login saya hilang?**
No — import the old backup and the sessions come with it, on any of the five
platforms. — Tidak — impor backup lama dan sesinya ikut, di platform mana pun
dari kelimanya.

**Is the backup file safe to share? / File backup aman dibagikan?**
No. Encrypted or plain, a backup is effectively a full login. Never post it
publicly; keep the passphrase separate. — Tidak. Terenkripsi atau biasa,
backup pada dasarnya adalah login penuh. Jangan pernah posting publik; simpan
passphrase terpisah.

**iOS note / Catatan iOS:** SwitchShelf iOS is still an unsigned `.ipa`
outside the App Store; free Apple ID signing lasts 7 days, then reinstall /
re-sign. Import your backup after each fresh install. — SwitchShelf iOS tetap
`.ipa` unsigned di luar App Store; signing Apple ID gratis tahan 7 hari, lalu
instal/sign ulang. Impor backup kamu setelah tiap instal baru.
