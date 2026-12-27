import type { LanguageMode } from "../shared/types";

const LANG_STORAGE_KEY = "muse_switcher_language_v1";

/** UI languages are English + Bahasa Indonesia only. */
export type ResolvedLang = "en-US" | "id-ID";

export function loadLanguagePref(): LanguageMode {
  try {
    const raw = localStorage.getItem(LANG_STORAGE_KEY);
    if (raw === "en-US" || raw === "id-ID" || raw === "auto") return raw;
    if (raw === "zh-CN" || (raw !== null && raw.toLowerCase().startsWith("zh"))) {
      // Legacy Chinese preference: migrate to English and persist it so
      // the removed option never resurfaces.
      try { localStorage.setItem(LANG_STORAGE_KEY, "en-US"); } catch { /* ignore */ }
      return "en-US";
    }
  } catch {
    // ignore
  }
  // English-first: default to English unless the user picks otherwise.
  return "en-US";
}

export function saveLanguagePref(mode: LanguageMode): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

export function resolveLang(pref?: LanguageMode): ResolvedLang {
  const mode = pref ?? loadLanguagePref();
  if (mode === "en-US" || mode === "id-ID") return mode;
  // "auto" (and any legacy zh value that slips through) -> system:
  // Indonesian systems get Bahasa Indonesia, everything else English.
  const nav = (typeof navigator !== "undefined" ? navigator.language : "en-US") || "en-US";
  const lower = nav.toLowerCase();
  if (lower.startsWith("id") || lower.startsWith("in")) return "id-ID";
  return "en-US";
}

const DICT = {
  "en-US": {
    navAccounts: "Workspace",
    navGroups: "Group Chat",
    navSkills: "Skills & Plugins",
    addAccount: "Add Account",
    newGroup: "New Group",
    newSkill: "New Skill",
    installPlugin: "Install Plugin",
    backWorkspace: "Back to Workspace",
    pendingApprovalCount: "Pending",
    updating: "Updating",
    updatePrefix: "Update",
    miniModeTitle: "Mini Companion Window (⌘M)",
    miniExpand: "Restore Full Window",
    tasksTitle: "Scheduled Tasks Board",
    tasksEmpty: "No scheduled or recurring tasks detected across warm accounts. Open an account with scheduled tasks and rescan.",
    tasksRefresh: "Rescan",
    tasksOpenAccount: "Open",
    cmdPlaceholder: "Search accounts, commands, or prompts… (Esc to close)",
    cmdTitle: "Command Palette",
    cmdEmpty: "No matching accounts or commands",
    cmdSectionAccounts: "Switch Account",
    cmdSectionActions: "Quick Actions",
    cmdSectionPrompts: "Quick Prompts",
    cmdMiniToggle: "Toggle Mini Companion Window",
    cmdTasksOpen: "Open Scheduled Tasks Board",
    cmdBestQuota: "Switch to Best Quota Account",
    cmdHandoff: "Continue Conversation on Best Account",
    cmdRelay: "Open Mobile Relay Pairing",
    cmdTheme: "Toggle Light / Dark Theme",
    cmdLang: "Switch UI Language (EN / ID)",
    cmdLock: "Lock App Now",
    cmdZoomIn: "Zoom In Active Muse Page (⌘+)",
    cmdZoomOut: "Zoom Out Active Muse Page (⌘-)",
    cmdZoomReset: "Reset Active Muse Zoom (⌘0)",
    settingsTitle: "Preferences & Updates",
    settingsLangTitle: "Interface Language",
    settingsLangDesc: "English by default; switch between English and Bahasa Indonesia immediately.",
    settingsLangAuto: "Auto (System)",
    settingsThemeTitle: "Appearance Theme",
    settingsThemeDesc: "Follow system appearance or pin Light / Dark mode.",
    settingsThemeAuto: "Auto (System)",
    settingsThemeLight: "Light",
    settingsThemeDark: "Dark",
    settingsPinTitle: "Privacy PIN Lock",
    settingsPinDesc: "Set a 4–8 digit PIN. Display lock only (does not encrypt account data); only a hash is stored.",
    settingsPinSet: "Set PIN",
    settingsPinChange: "Change PIN",
    settingsPinClear: "Disable Lock",
    settingsPinLockNow: "Lock Now",
    lockHeading: "SwitchShelf Locked",
    lockSub: "Enter your privacy PIN to continue",
    lockPlaceholder: "Enter PIN…",
    lockUnlock: "Unlock",
    lockWrong: "Incorrect PIN, please try again",
    groupIsolateMem: "Isolate Main Memory",
    groupIsolateMemTip: "Prepends a memory-isolation notice to group prompts so group discussions don't pollute each account's main chat memory",
    capHubTitle: "Cross-Account Skill & MCP Sync",
    capHubDesc: "Audit custom Skills and MCP/Connectors installed in the active Muse account, then batch-sync them to other accounts (never reads secrets or tokens).",
    capStepAudit: "1. Send Audit Prompt",
    capStepRead: "2. Import Latest Reply",
    capStepPaste: "Paste JSON",
    capBatchSync: "Batch Sync to Target Account",
    capSyncSelected: "Target account:",
    capEmpty: "No shared capabilities yet. Click '1. Send Audit Prompt', wait for Muse to reply, then click '2. Import Latest Reply'.",
    capDelete: "Remove",
    capSyncedTag: "Synced",
  },
  "id-ID": {
    navAccounts: "Ruang Kerja",
    navGroups: "Grup Chat",
    navSkills: "Skill & Plugin",
    addAccount: "Tambah Akun",
    newGroup: "Grup Baru",
    newSkill: "Skill Baru",
    installPlugin: "Pasang Plugin",
    backWorkspace: "Kembali ke Ruang Kerja",
    pendingApprovalCount: "Menunggu",
    updating: "Memperbarui",
    updatePrefix: "Update",
    miniModeTitle: "Jendela Mini Pendamping (⌘M)",
    miniExpand: "Kembalikan Jendela Penuh",
    tasksTitle: "Papan Tugas Terjadwal",
    tasksEmpty: "Belum ada tugas terjadwal/berulang terdeteksi di akun yang aktif. Buka akun yang punya tugas terjadwal lalu pindai ulang.",
    tasksRefresh: "Pindai Ulang",
    tasksOpenAccount: "Buka",
    cmdPlaceholder: "Cari akun, perintah, atau prompt… (Esc untuk tutup)",
    cmdTitle: "Palet Perintah",
    cmdEmpty: "Tidak ada akun atau perintah yang cocok",
    cmdSectionAccounts: "Ganti Akun",
    cmdSectionActions: "Aksi Cepat",
    cmdSectionPrompts: "Prompt Cepat",
    cmdMiniToggle: "Buka/Tutup Jendela Mini Pendamping",
    cmdTasksOpen: "Buka Papan Tugas Terjadwal",
    cmdBestQuota: "Pindah ke Akun Kuota Terbanyak",
    cmdHandoff: "Lanjut Obrolan di Akun Kuota Terbanyak",
    cmdRelay: "Buka Pairing Phone Link",
    cmdTheme: "Ganti Tema Terang / Gelap",
    cmdLang: "Ganti Bahasa Antarmuka (EN / ID)",
    cmdLock: "Kunci Aplikasi Sekarang",
    cmdZoomIn: "Perbesar Halaman Muse Aktif (⌘+)",
    cmdZoomOut: "Perkecil Halaman Muse Aktif (⌘-)",
    cmdZoomReset: "Reset Zoom Muse Aktif (⌘0)",
    settingsTitle: "Preferensi & Update",
    settingsLangTitle: "Bahasa Antarmuka",
    settingsLangDesc: "Default English; ganti antara English dan Bahasa Indonesia langsung tanpa restart.",
    settingsLangAuto: "Otomatis (Sistem)",
    settingsThemeTitle: "Tema Tampilan",
    settingsThemeDesc: "Ikuti tampilan sistem atau kunci mode Terang / Gelap.",
    settingsThemeAuto: "Otomatis (Sistem)",
    settingsThemeLight: "Terang",
    settingsThemeDark: "Gelap",
    settingsPinTitle: "Kunci PIN Privasi",
    settingsPinDesc: "Atur PIN 4–8 digit. Hanya kunci tampilan (tidak mengenkripsi data akun); yang disimpan hanya hash.",
    settingsPinSet: "Atur PIN",
    settingsPinChange: "Ganti PIN",
    settingsPinClear: "Matikan Kunci",
    settingsPinLockNow: "Kunci Sekarang",
    lockHeading: "SwitchShelf Terkunci",
    lockSub: "Masukkan PIN privasi untuk lanjut",
    lockPlaceholder: "Masukkan PIN…",
    lockUnlock: "Buka Kunci",
    lockWrong: "PIN salah, coba lagi",
    groupIsolateMem: "Isolasi Memori Utama",
    groupIsolateMemTip: "Menambah pemberitahuan isolasi memori di prompt grup agar diskusi grup tidak mencemari memori chat utama tiap akun",
    capHubTitle: "Sinkron Skill & MCP Antar-Akun",
    capHubDesc: "Inventaris Skill kustom dan MCP/Connector di akun Muse aktif, lalu sinkronkan massal ke akun lain (tidak pernah membaca secret atau token).",
    capStepAudit: "1. Kirim Prompt Inventaris",
    capStepRead: "2. Impor Balasan Terakhir",
    capStepPaste: "Tempel JSON",
    capBatchSync: "Sinkron Massal ke Akun Tujuan",
    capSyncSelected: "Akun tujuan:",
    capEmpty: "Belum ada kemampuan bersama. Klik '1. Kirim Prompt Inventaris', tunggu Muse membalas, lalu klik '2. Impor Balasan Terakhir'.",
    capDelete: "Hapus",
    capSyncedTag: "Tersinkron",
  },
} as const;

export type I18nKey = keyof (typeof DICT)["en-US"];

export function t(key: I18nKey, pref?: LanguageMode): string {
  const lang = resolveLang(pref);
  return DICT[lang][key] ?? DICT["en-US"][key];
}
