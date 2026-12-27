/**
 * SwitchShelf service catalog — the single source of truth for which
 * sites an account container can point at.
 *
 * Contract (all platforms): every account carries `serviceId` +
 * `homeUrl`. Accounts saved before services existed have neither field
 * and decode as Muse (`serviceId: "muse"`, home https://muse.ai/).
 * Muse-only capabilities (quota, auto-approve, group chat, skills)
 * key off `isMuseService` / `isMuseAccount`; per-account proxy applies
 * to every service.
 */

export type ServiceId =
  | "muse"
  | "claude"
  | "chatgpt"
  | "gemini"
  | "deepseek"
  | "instagram"
  | "tiktok"
  | "x"
  | "threads"
  | "facebook"
  | "google"
  | "custom";

export interface ServicePreset {
  id: ServiceId;
  label: string;
  /** Preset home page. Empty for `custom` (the user supplies the URL). */
  homeUrl: string;
  /**
   * Hosts that belong to the service itself (a host matches itself and
   * any subdomain). Used for in-app navigation and cookie scoping.
   * Empty for `custom` — the home URL's host is used instead.
   */
  hosts: string[];
}

/**
 * Auth hosts that may legitimately appear inside any account container
 * during sign-in (Google / Apple / Facebook / Meta SSO). Navigation to
 * these stays in-app for every service; anything else that is not a
 * preset host opens in the system browser.
 */
export const AUTH_HOSTS: readonly string[] = [
  "accounts.google.com",
  "google.com",
  "googleapis.com",
  "googleusercontent.com",
  "gstatic.com",
  "appleid.apple.com",
  "idmsa.apple.com",
  "apple.com",
  "icloud.com",
  "facebook.com",
  "fb.com",
  "fbsbx.com",
  "meta.com",
  "meta.ai",
];

export const SERVICE_PRESETS: readonly ServicePreset[] = [
  {
    id: "muse",
    label: "Muse",
    homeUrl: "https://muse.ai/",
    hosts: ["muse.ai", "meta.com", "meta.ai"],
  },
  {
    id: "claude",
    label: "Claude",
    homeUrl: "https://claude.ai/",
    hosts: ["claude.ai", "anthropic.com"],
  },
  {
    id: "chatgpt",
    label: "ChatGPT",
    homeUrl: "https://chatgpt.com/",
    hosts: ["chatgpt.com", "openai.com"],
  },
  {
    id: "gemini",
    label: "Gemini",
    homeUrl: "https://gemini.google.com/",
    hosts: ["gemini.google.com", "google.com"],
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    homeUrl: "https://chat.deepseek.com/",
    hosts: ["chat.deepseek.com", "deepseek.com"],
  },
  {
    id: "instagram",
    label: "Instagram",
    homeUrl: "https://www.instagram.com/",
    hosts: ["instagram.com", "cdninstagram.com"],
  },
  {
    id: "tiktok",
    label: "TikTok",
    homeUrl: "https://www.tiktok.com/",
    hosts: ["tiktok.com"],
  },
  {
    id: "x",
    label: "X",
    homeUrl: "https://x.com/",
    hosts: ["x.com", "twitter.com"],
  },
  {
    id: "threads",
    label: "Threads",
    homeUrl: "https://www.threads.net/",
    hosts: ["threads.net", "threads.com", "instagram.com"],
  },
  {
    id: "facebook",
    label: "Facebook",
    homeUrl: "https://www.facebook.com/",
    hosts: ["facebook.com", "fb.com", "meta.com"],
  },
  {
    id: "google",
    label: "Google",
    homeUrl: "https://myaccount.google.com/",
    hosts: ["myaccount.google.com", "google.com"],
  },
  {
    id: "custom",
    label: "Custom",
    homeUrl: "",
    hosts: [],
  },
];

export const DEFAULT_SERVICE_ID: ServiceId = "muse";
export const DEFAULT_HOME_URL = "https://muse.ai/";

const PRESET_BY_ID = new Map<ServiceId, ServicePreset>(
  SERVICE_PRESETS.map((p) => [p.id, p])
);

export function isServiceId(raw: unknown): raw is ServiceId {
  return typeof raw === "string" && PRESET_BY_ID.has(raw as ServiceId);
}

/** Unknown / missing service ids decode as Muse (pre-service accounts). */
export function normalizeServiceId(raw: unknown): ServiceId {
  return isServiceId(raw) ? raw : DEFAULT_SERVICE_ID;
}

export function servicePreset(serviceId: unknown): ServicePreset {
  return PRESET_BY_ID.get(normalizeServiceId(serviceId))!;
}

export function serviceLabel(serviceId: unknown): string {
  return servicePreset(serviceId).label;
}

export function isMuseService(serviceId: unknown): boolean {
  return normalizeServiceId(serviceId) === "muse";
}

/**
 * Validates a user-supplied home URL. Only https with a real host is
 * accepted; a bare host ("example.com/path") is upgraded to https.
 * Returns the normalized URL string, or null when invalid.
 */
export function normalizeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let text = raw.trim();
  if (!text) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    // Bare host or host/path typed by the user.
    if (/^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?([/?#].*)?$/i.test(text)) {
      text = `https://${text}`;
    } else {
      return null;
    }
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (!url.hostname || !url.hostname.includes(".")) return null;
  // Credentials in a home URL would leak into logs/screenshots; refuse.
  if (url.username || url.password) return null;
  return url.toString();
}

/**
 * Resolves the effective home URL for an account.
 * - Preset services: a stored valid https URL wins (it is normally the
 *   preset home), otherwise the preset home.
 * - Custom: the stored URL must be valid https; null when it is not,
 *   so callers creating an account can reject it instead of guessing.
 */
export function normalizeHomeUrl(serviceId: unknown, rawHomeUrl: unknown): string | null {
  const preset = servicePreset(serviceId);
  const stored = normalizeHttpsUrl(rawHomeUrl);
  if (preset.id === "custom") return stored;
  return stored ?? preset.homeUrl;
}

/** Home URL that is always loadable (corrupt custom data -> Muse home). */
export function resolvedHomeUrl(serviceId: unknown, rawHomeUrl: unknown): string {
  return normalizeHomeUrl(serviceId, rawHomeUrl) ?? DEFAULT_HOME_URL;
}

export interface AccountServiceInfo {
  serviceId: ServiceId;
  label: string;
  homeUrl: string;
  homeHost: string;
  isMuse: boolean;
}

/** Resolves service fields off any account-shaped record (tolerant). */
export function accountServiceInfo(
  account: { serviceId?: unknown; homeUrl?: unknown } | null | undefined
): AccountServiceInfo {
  const serviceId = normalizeServiceId(account?.serviceId);
  const homeUrl = resolvedHomeUrl(serviceId, account?.homeUrl);
  let homeHost = "";
  try {
    homeHost = new URL(homeUrl).hostname.toLowerCase();
  } catch {
    homeHost = "";
  }
  return {
    serviceId,
    label: serviceLabel(serviceId),
    homeUrl,
    homeHost,
    isMuse: serviceId === "muse",
  };
}

export function isMuseAccount(
  account: { serviceId?: unknown } | null | undefined
): boolean {
  return normalizeServiceId(account?.serviceId) === "muse";
}

export function hostMatchesDomain(host: string, domain: string): boolean {
  const cleanHost = host.trim().replace(/^\.+/, "").toLowerCase();
  const cleanDomain = domain.trim().replace(/^\.+/, "").toLowerCase();
  if (!cleanHost || !cleanDomain) return false;
  return cleanHost === cleanDomain || cleanHost.endsWith(`.${cleanDomain}`);
}

/**
 * Hosts allowed to navigate inside the account container: the preset's
 * own hosts (or the custom home host) plus the shared auth hosts.
 */
export function inAppHostsFor(serviceId: unknown, homeUrl?: unknown): string[] {
  const preset = servicePreset(serviceId);
  const own = [...preset.hosts];
  if (preset.id === "custom") {
    const info = accountServiceInfo({ serviceId, homeUrl });
    if (info.homeHost) own.push(info.homeHost);
  }
  return [...own, ...AUTH_HOSTS];
}

export function isInAppHost(
  host: string,
  serviceId: unknown,
  homeUrl?: unknown
): boolean {
  if (!host) return false;
  return inAppHostsFor(serviceId, homeUrl).some((domain) =>
    hostMatchesDomain(host, domain)
  );
}

/**
 * Cookie domains that belong to an account of this service, for cookie
 * import/export/backup scoping. Muse keeps its historical wider list
 * (see cookies.ts); other services scope to their preset hosts plus
 * the auth hosts their sign-in flow sets cookies on.
 */
export function cookieDomainsFor(serviceId: unknown, homeUrl?: unknown): string[] {
  const preset = servicePreset(serviceId);
  if (preset.id === "custom") {
    const info = accountServiceInfo({ serviceId, homeUrl });
    return info.homeHost ? [info.homeHost, ...AUTH_HOSTS] : [...AUTH_HOSTS];
  }
  return [...preset.hosts, ...AUTH_HOSTS];
}

export function isAllowedCookieDomainFor(
  domain: string,
  serviceId: unknown,
  homeUrl?: unknown
): boolean {
  return cookieDomainsFor(serviceId, homeUrl).some((allowed) =>
    hostMatchesDomain(domain, allowed)
  );
}
