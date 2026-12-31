<p align="center">
  <img src="./docs/assets/logo.webp" alt="Logo SwitchShelf" width="128" />
</p>

# SwitchShelf — Klien Multi-Akun Native untuk Meta Muse (`muse.ai`) di macOS, Windows, Linux, iOS & Android

> **SwitchShelf adalah penerus Muse Switcher.** Muse Switcher sudah
> **dibekukan / ditinggalkan** dan tidak akan menerima update lagi; semua
> pengembangan berlanjut di sini. Pindahan dari Muse Switcher? Backup lama
> terenkripsi `.musebackup` dan backup cookie biasa bisa langsung diimpor —
> lihat **[MIGRATION.md](./MIGRATION.md)**.

> **Kredit & garis keturunan:** SwitchShelf berasal dari
> [lucaisgrowing/muse-switcher](https://github.com/lucaisgrowing/muse-switcher)
> (lisensi MIT — upstream yang membangun klien desktop, pelacakan kuota, grup
> chat desktop, Phone Link / Muse Relay, tools `SKILL.md`, plugin,
> sinkronisasi WebDAV/terenkripsi, proxy per akun, dan auto-update), lewat
> fork Fallahi Bagaskara
> [fallahibagaskara/muse-switcher](https://github.com/fallahibagaskara/muse-switcher)
> ("Muse Switcher"), yang menambahkan antarmuka English/Bahasa Indonesia,
> dashboard home, backup cookie biasa, aplikasi native iOS dan Android,
> auto-approve per akun, dan satu versi/rilis bersama untuk semua platform.
> Copyright asli dan lisensi MIT dipertahankan utuh — lihat
> [`LICENSE`](./LICENSE).

<p align="left">
  <a href="./README.md">English</a> | <strong>Bahasa Indonesia</strong> ·
  <a href="https://fallahibagaskara.github.io/SwitchShelf/id.html">Website</a> ·
  <a href="https://github.com/fallahibagaskara/switchshelf/releases/latest">Unduh (macOS .dmg / Windows .exe / Linux / iOS .ipa / Android .apk)</a> ·
  <a href="./MIGRATION.md">Migrasi dari Muse Switcher</a>
</p>

<p align="center">
  <img src="./docs/assets/showcase.png" alt="Showcase SwitchShelf: split view desktop dengan Claude dan Muse berdampingan, dan app iOS dalam mockup iPhone" width="100%" />
</p>

**SwitchShelf** adalah klien native ultra-ringan (tanpa Electron / Chromium
bawaan) untuk **Meta Muse ([muse.ai](https://muse.ai))** yang menaruh
setiap akun di raknya sendiri: login terisolasi level OS, pindah akun instan,
kuota langsung, dan grup chat — di **lima platform dari satu repo, satu versi,
satu rilis**: macOS, Windows, Linux, iOS, dan Android.

## Platform

| Platform | Stack | Catatan |
| --- | --- | --- |
| **macOS 14+** | Swift 6 + AppKit + WebKit (`WKWebsiteDataStore` per akun) | Build Apple Silicon + Intel |
| **Windows 10/11** | Rust + Tauri v2 + Edge WebView2 | Belum ditandatangani; SmartScreen → "Info selengkapnya" → "Tetap jalankan" |
| **Linux** | Rust + Tauri v2 + WebKitGTK | Baru di SwitchShelf |
| **iOS** | SwiftUI + WKWebView, UI desktop `muse.ai` asli | Tidak ada di App Store; `.ipa` unsigned, signing Apple ID gratis tahan 7 hari — panduan: [ios/docs/INSTALL-WITHOUT-MAC.md](ios/docs/INSTALL-WITHOUT-MAC.md) |
| **Android 8.0+** | Kotlin, satu profil WebView terisolasi per akun | `.apk` universal, butuh Android System WebView terbaru — panduan: [android/docs/INSTALL-ANDROID.md](android/docs/INSTALL-ANDROID.md) |

Semua platform menampilkan **UI desktop muse.ai asli** (Spaces, Library,
memeriksa hasil kerja Muse), bukan halaman mobile yang dipangkas.

## Fitur

- **Kontainer multi-akun terisolasi** — satu login persisten terpisah per
  akun; cookie dan storage situs tidak pernah tercampur. Pindah instan,
  pencarian akun, tag/pin.
- **Kuota langsung, dua baris di mana-mana** — sisa Free plan dan sisa
  Additional tokens, di kartu akun, grid, dan Monitor; lompat satu klik ke
  akun dengan kuota terbanyak dan serah terima percakapan antar akun
  ("Continue").
- **Grup chat multi-akun** — grup persisten, mention `@all` / `@member`,
  Parallel / Review / A2A, role, konteks bersama, auto-select `@Muse`,
  compare/adopt.
- **Proxy per akun** — HTTP/SOCKS5 dengan auth username/password di desktop,
  iOS, dan Android, fail-closed, dengan badge yang terlihat, exit IP, dan
  Cek IP.
- **Proxy global (semua platform)** — Pengaturan → Proxy global mengatur satu
  proxy HTTP/SOCKS5 (username/password didukung, kredensial ditampilkan
  tersamar) untuk semua akun yang tidak punya proxy sendiri. Proxy akun
  sendiri selalu menang; tanpa proxy global, akun kosong tetap langsung /
  ikut sistem seperti sebelumnya. Simpan langsung berlaku — akun terbuka
  tanpa proxy sendiri dimuat ulang lewat proxy ini, akun dengan proxy
  sendiri tidak disentuh — dan proxy global yang mati/tidak valid gagal
  tertutup dengan badge error, bukan diam-diam memakai IP aslimu. Badge,
  health check, dan Cek IP memberi label sumbernya ("Proxy global" vs
  "Proxy akun") beserta IP keluar terverifikasi. Hanya lokal di perangkat:
  tidak ikut backup, sinkronisasi, maupun ekspor. Catatan Linux: mengganti
  proxy global langsung berlaku, tapi menghapusnya baru berlaku penuh
  setelah SwitchShelf di-restart.
- **Auto-approve (opt-in, per akun)** — OFF / Filtered / Full. Filtered
  menyetujui prompt publish/upload rutin; prompt pembayaran, password,
  hapus murni, dan email ke orang selalu manual. **"Always allow" tidak
  pernah di-auto-click, di mode apa pun.**
- **Pilih akun untuk export atau hapus** — Select / Select all di desktop
  (Dashboard dan sidebar), iOS, dan Android; export hanya akun terpilih
  sebagai `.musebackup` terenkripsi atau JSON biasa, atau hapus bersama.
- **Backup & sinkronisasi lintas platform** — `.musebackup` terenkripsi
  (PBKDF2-SHA256 + AES-256-GCM, termasuk grup chat), export/import cookie
  biasa, dan sinkronisasi WebDAV terenkripsi. File backup pada dasarnya
  adalah login penuh — perlakukan seperti password.
- **Phone Link / Muse Relay** — pasangkan ponsel lewat QR untuk membawa akun
  desktop di kantong, lewat LAN/Tailscale atau relay Cloudflare Worker milikmu
  sendiri yang terenkripsi ujung-ke-ujung AES-256-GCM (`relay-worker/`).
- **Tools `SKILL.md` & plugin**, health check di Pengaturan, unduhan
  media/ZIP di dalam aplikasi, cek update.
- **Antarmuka English + Bahasa Indonesia** di semua platform, bisa diganti di
  Pengaturan dan langsung berlaku.

Pengaturan auto-approve dan proxy disimpan **lokal per perangkat** by design
dan tidak ikut dalam backup; akun hasil impor mulai dengan auto-approve OFF.

## Migrasi dari Muse Switcher

Muse Switcher (fork) dibekukan — tidak ada update, perbaikan, atau rilis lagi.
SwitchShelf adalah penerusnya dan mengimpor backup-nya apa adanya:

1. Di Muse Switcher, export `.musebackup` terenkripsi (disarankan) atau
   backup cookie biasa.
2. Instal SwitchShelf lalu impor file-nya (Pengaturan → Backup → Import).
3. Atur ulang opsi per perangkat (proxy, auto-approve) — itu memang tidak
   pernah ikut backup.
4. Biarkan Muse Switcher tetap terinstal sampai semua akun terbuka benar di
   SwitchShelf, baru hapus.

Teks pengumuman lengkap dan panduan langkah demi langkah:
**[MIGRATION.md](./MIGRATION.md)**.

## Build

UI desktop adalah TypeScript/Vite bersama (`src/`); tiap platform punya shell
native sendiri (`macos/`, `windows/`, `ios/`, `android/`). Lihat README per
platform ([ios/README.md](ios/README.md), [android/README.md](android/README.md))
dan script `package.json` (`npm run build:app`, `npm run build:win`,
`npm run typecheck`, `npm test`).

## Lisensi

MIT — lihat [`LICENSE`](./LICENSE). Karya asli © kontributor muse-switcher
([lucaisgrowing/muse-switcher](https://github.com/lucaisgrowing/muse-switcher));
fork Muse Switcher dan SwitchShelf oleh Fallahi Bagaskara
([fallahibagaskara](https://github.com/fallahibagaskara)). SwitchShelf adalah
klien open-source independen dan tidak berafiliasi dengan Meta.

## Services / Layanan

Preset accounts: **Muse, Claude, ChatGPT, Gemini, DeepSeek, Instagram,
TikTok, X, Threads, Facebook, Google**, plus any custom HTTPS site.
Every account — every service — gets its own isolated session and its own
per-account proxy (HTTP/SOCKS5 with username/password, fail-closed, visible
exit IP). Quota, auto-approve, group chats and skills are Muse-only
capabilities; other services get switching, proxy, backup and health check.
Interface languages: **English and Bahasa Indonesia only**.

