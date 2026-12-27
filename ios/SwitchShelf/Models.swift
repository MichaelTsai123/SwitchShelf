import Foundation

/// Palette assigned to new accounts, in order.
let accountPalette: [String] = [
    "#3B82F6", "#22C55E", "#F59E0B", "#EF4444",
    "#8B5CF6", "#EC4899", "#14B8A6", "#F97316"
]


// MARK: - Service catalog (SwitchShelf multi-service accounts)

/// One selectable service in the Add Account picker. `id` is the
/// stable `serviceId` written to accounts.json and backups; never
/// rename an id once shipped. `homeUrl` is the page the account's
/// web view opens first. The custom preset has no fixed home: the
/// user supplies an https URL, stored on the account itself.
struct ServicePreset: Identifiable, Equatable {
    let id: String
    let label: String
    let homeUrl: String
    let systemImage: String

    var homeHost: String? { URL(string: homeUrl)?.host?.lowercased() }
}

/// The preset catalog shared by every SwitchShelf platform.
/// Contract: serviceId is one of muse / claude / chatgpt / gemini /
/// deepseek / instagram / tiktok / x / threads / facebook / google /
/// custom (default muse), homeUrl defaults to https://muse.ai/.
enum ServiceCatalog {
    static let defaultServiceId = "muse"
    static let defaultHomeUrl = "https://muse.ai/"

    static let all: [ServicePreset] = [
        ServicePreset(id: "muse", label: "Muse", homeUrl: "https://muse.ai/", systemImage: "sparkles"),
        ServicePreset(id: "claude", label: "Claude", homeUrl: "https://claude.ai/", systemImage: "brain.head.profile"),
        ServicePreset(id: "chatgpt", label: "ChatGPT", homeUrl: "https://chatgpt.com/", systemImage: "bubble.left.and.bubble.right"),
        ServicePreset(id: "gemini", label: "Gemini", homeUrl: "https://gemini.google.com/", systemImage: "wand.and.stars"),
        ServicePreset(id: "deepseek", label: "DeepSeek", homeUrl: "https://chat.deepseek.com/", systemImage: "magnifyingglass"),
        ServicePreset(id: "instagram", label: "Instagram", homeUrl: "https://instagram.com/", systemImage: "camera"),
        ServicePreset(id: "tiktok", label: "TikTok", homeUrl: "https://tiktok.com/", systemImage: "music.note"),
        ServicePreset(id: "x", label: "X", homeUrl: "https://x.com/", systemImage: "at"),
        ServicePreset(id: "threads", label: "Threads", homeUrl: "https://threads.net/", systemImage: "text.bubble"),
        ServicePreset(id: "facebook", label: "Facebook", homeUrl: "https://facebook.com/", systemImage: "person.2"),
        ServicePreset(id: "google", label: "Google", homeUrl: "https://myaccount.google.com/", systemImage: "g.circle"),
        // Custom: homeUrl is the user's own https URL, validated by
        // validatedCustomHomeUrl below. The empty preset homeUrl is
        // never loaded directly.
        ServicePreset(id: "custom", label: "Custom", homeUrl: "", systemImage: "globe")
    ]

    static func preset(id: String?) -> ServicePreset {
        let key = (id ?? defaultServiceId).trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return all.first { $0.id == key } ?? all[0]
    }

    /// Unknown / missing ids decode as muse, so a backup written
    /// before services existed (no serviceId at all) is a Muse
    /// account, and a future unknown id never breaks decoding.
    static func normalizedServiceId(_ id: String?) -> String {
        preset(id: id).id
    }

    /// The canonical homeUrl for an account: the preset's own URL
    /// for preset services (a stored value that disagrees is
    /// ignored, so a hand-edited file cannot point a "Claude"
    /// account at another site), the validated stored URL for
    /// custom, and the Muse default when nothing usable is stored.
    static func normalizedHomeUrl(serviceId: String?, homeUrl: String?) -> String {
        let preset = preset(id: serviceId)
        if preset.id != "custom" { return preset.homeUrl }
        if let homeUrl, let validated = validatedCustomHomeUrl(homeUrl) {
            return validated
        }
        return defaultHomeUrl
    }

    /// Validates a user-typed custom home URL: https only, a real
    /// host, no credentials embedded. A bare host ("example.com")
    /// is upgraded to https. Returns the normalized absolute
    /// string, or nil when unusable.
    static func validatedCustomHomeUrl(_ raw: String) -> String? {
        var text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { return nil }
        if !text.contains("://") { text = "https://" + text }
        guard var components = URLComponents(string: text),
              components.scheme?.lowercased() == "https",
              let host = components.host, !host.isEmpty,
              components.user == nil, components.password == nil,
              AccountProxySettings.isValidHost(host) else { return nil }
        components.scheme = "https"
        components.host = host.lowercased()
        if components.path.isEmpty { components.path = "/" }
        return components.url?.absoluteString
    }

    static func homeURL(serviceId: String?, homeUrl: String?) -> URL {
        URL(string: normalizedHomeUrl(serviceId: serviceId, homeUrl: homeUrl))
            ?? URL(string: defaultHomeUrl)!
    }

    /// Cookie domain for pasted cookies that carry no domain of
    /// their own: the home host as a domain cookie, e.g.
    /// ".instagram.com" for an Instagram account, ".muse.ai" for
    /// Muse (the historical default).
    static func cookieDomain(homeUrl: String?) -> String {
        guard let host = URL(string: homeUrl ?? defaultHomeUrl)?.host?.lowercased(),
              !host.isEmpty else { return ".muse.ai" }
        return "." + host
    }

    /// Exact-or-subdomain host match, the one rule used for preset
    /// hosts and auth hosts alike. Never `contains`: that would
    /// match google.com.evil.com.
    static func hostMatches(_ host: String?, domain: String) -> Bool {
        guard let host = host?.lowercased() else { return false }
        let domain = domain.lowercased()
        return host == domain || host.hasSuffix("." + domain)
    }

    /// Is this host the account's own service (its home host or a
    /// subdomain of it)? For Muse that is muse.ai and below; for
    /// Instagram, instagram.com and www.instagram.com; for a custom
    /// account, its own host tree.
    static func isHomeHost(_ host: String?, serviceId: String?, homeUrl: String?) -> Bool {
        guard let homeHost = homeURL(serviceId: serviceId, homeUrl: homeUrl).host else {
            return false
        }
        return hostMatches(host, domain: homeHost)
    }

    /// Sign-in hosts every service may reach in-app: Google, Apple
    /// and Facebook/Meta identity providers. Exact-or-subdomain.
    static let authDomains = [
        "google.com", "googleapis.com", "googleusercontent.com",
        "apple.com", "icloud.com",
        "facebook.com", "fb.com", "meta.com", "meta.ai",
        "instagram.com", "threads.net"
    ]

    static func isAuthHost(_ host: String?) -> Bool {
        authDomains.contains { hostMatches(host, domain: $0) }
    }
}

/// A single account (Muse by default, or another service) with its own isolated cookie jar.
/// Each account gets its own WKWebView + persistent WKWebsiteDataStore
/// (keyed by the account UUID), which is the source of truth for the login.
/// `cookies` below is only a guarded mirror, kept for backup export.
struct MuseAccount: Identifiable, Codable, Equatable {
    var id: UUID
    /// Which service this account belongs to (ServiceCatalog).
    /// Missing in accounts.json / backups from before SwitchShelf:
    /// decodes as "muse". Quota, auto-approve and group chats are
    /// Muse-only; every other service is an isolated web session
    /// with its own proxy, nothing more.
    var serviceId: String = ServiceCatalog.defaultServiceId
    /// The page this account opens first. Preset services always
    /// normalize to the preset URL; custom keeps the user's https
    /// URL. Missing in old data: decodes as https://muse.ai/.
    var homeUrl: String = ServiceCatalog.defaultHomeUrl
    var name: String
    var email: String?
    var colorHex: String
    var cookies: [StoredCookie]
    var createdAt: Date
    var lastOpenedAt: Date?
    /// Optional on purpose: accounts.json written before per-account
    /// proxy existed has no such key and must keep decoding (the
    /// hand-written decoder below uses decodeIfPresent). The proxy
    /// PASSWORD is never in here — it lives in the Keychain
    /// (AccountStore.swift), so it cannot leak into accounts.json or
    /// the plain cookie backup, whose format (PlainCookieBackupAccount
    /// below) has no proxy field at all and is deliberately unchanged.
    var proxy: AccountProxySettings?
    /// Per-account auto-approve opt-in (v1.7.6), three states:
    /// OFF (autoApprove false, the default), Filtered (autoApprove
    /// true, autoApproveFull false — danger cards stay manual), Full
    /// (both true — every standard one-time Allow/Approve card is
    /// clicked, payment/delete/password included; "Always allow"
    /// still never). An account that was simply ON before modes
    /// existed decodes as Filtered. Local to this device — the plain
    /// cookie backup has neither field, so the mode never travels
    /// with an export/import.
    var autoApprove: Bool = false
    var autoApproveFull: Bool = false

    /// Badge wording for the account card.
    var autoApproveModeLabel: String {
        if !autoApprove { return "OFF" }
        return autoApproveFull ? L("Full") : L("Filtered")
    }

    var service: ServicePreset { ServiceCatalog.preset(id: serviceId) }
    var isMuse: Bool { serviceId == ServiceCatalog.defaultServiceId }
    /// Normalized home URL actually loaded by the web view.
    var homeURL: URL { ServiceCatalog.homeURL(serviceId: serviceId, homeUrl: homeUrl) }
    var homeHost: String { homeURL.host ?? "muse.ai" }

    init(
        id: UUID = UUID(),
        serviceId: String = ServiceCatalog.defaultServiceId,
        homeUrl: String? = nil,
        name: String,
        email: String? = nil,
        colorHex: String,
        cookies: [StoredCookie] = [],
        createdAt: Date = Date(),
        lastOpenedAt: Date? = nil,
        proxy: AccountProxySettings? = nil,
        autoApprove: Bool = false,
        autoApproveFull: Bool = false
    ) {
        self.id = id
        self.serviceId = ServiceCatalog.normalizedServiceId(serviceId)
        self.homeUrl = ServiceCatalog.normalizedHomeUrl(serviceId: serviceId, homeUrl: homeUrl)
        self.name = name
        self.email = email
        self.colorHex = colorHex
        self.cookies = cookies
        self.createdAt = createdAt
        self.lastOpenedAt = lastOpenedAt
        self.proxy = proxy
        self.autoApprove = autoApprove
        self.autoApproveFull = autoApproveFull
    }

    // proxy MUST stay in CodingKeys: with a hand-written decoder the
    // synthesized encoder encodes exactly these keys, so omitting
    // proxy here would silently drop it on every save.
    enum CodingKeys: String, CodingKey {
        case id, serviceId, homeUrl, name, email, colorHex, cookies, createdAt, lastOpenedAt, proxy, autoApprove, autoApproveFull
    }

    /// Hand-written so accounts.json from older builds (no proxy /
    /// autoApprove keys) still decodes, proxy nil + setting OFF.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        // Absent in pre-SwitchShelf accounts.json and backups:
        // those accounts are Muse accounts on muse.ai.
        serviceId = ServiceCatalog.normalizedServiceId(
            try c.decodeIfPresent(String.self, forKey: .serviceId))
        homeUrl = ServiceCatalog.normalizedHomeUrl(
            serviceId: serviceId,
            homeUrl: try c.decodeIfPresent(String.self, forKey: .homeUrl))
        name = try c.decode(String.self, forKey: .name)
        email = try c.decodeIfPresent(String.self, forKey: .email)
        colorHex = try c.decode(String.self, forKey: .colorHex)
        cookies = try c.decodeIfPresent([StoredCookie].self, forKey: .cookies) ?? []
        createdAt = try c.decodeIfPresent(Date.self, forKey: .createdAt) ?? Date()
        lastOpenedAt = try c.decodeIfPresent(Date.self, forKey: .lastOpenedAt)
        proxy = try c.decodeIfPresent(AccountProxySettings.self, forKey: .proxy)
        // Auto-approve is Muse-only: a non-Muse account can never
        // decode as ON, whatever a hand-edited file claims.
        // Decode first: `try` cannot sit inside the `&&` autoclosure.
        let storedAutoApprove = try c.decodeIfPresent(Bool.self, forKey: .autoApprove) ?? false
        autoApprove = serviceId == ServiceCatalog.defaultServiceId && storedAutoApprove
        // Absent in older accounts.json: ON meant Filtered, never Full.
        let storedAutoApproveFull = try c.decodeIfPresent(Bool.self, forKey: .autoApproveFull) ?? false
        autoApproveFull = autoApprove && storedAutoApproveFull
    }

    var isLoggedIn: Bool { !cookies.isEmpty }
    var cookieCount: Int { cookies.count }
}

/// One auto-approved click, for the audit log. Time + account + the
/// button label only — never the approval card's text.
struct AutoApproveLogEntry: Identifiable, Codable, Equatable {
    var id: UUID = UUID()
    var accountID: UUID
    var accountName: String
    var at: Date
    var label: String
}

/// One stored cookie.
///
/// The coding keys match the Mac app's PlainCookieBackup format, so a backup
/// exported on the Mac can be imported here and vice versa.
struct StoredCookie: Codable, Equatable {
    var name: String
    var value: String
    var domain: String
    var path: String
    var expiresDate: TimeInterval?
    var isSecure: Bool
    var isHTTPOnly: Bool
    var sameSite: String?
    /// Optional on purpose: accounts.json written by older builds has
    /// neither field, and must keep decoding. Keys match the Mac app's
    /// CookieSpec (hostOnly / session).
    var hostOnly: Bool?
    var session: Bool?

    enum CodingKeys: String, CodingKey {
        case name
        case value
        case domain
        case path
        case expiresDate = "expirationDate"
        case isSecure = "secure"
        case isHTTPOnly = "httpOnly"
        case sameSite
        case hostOnly
        case session
    }

    init(
        name: String,
        value: String,
        domain: String,
        path: String = "/",
        expiresDate: TimeInterval? = nil,
        isSecure: Bool = false,
        isHTTPOnly: Bool = false,
        sameSite: String? = nil,
        hostOnly: Bool? = nil,
        session: Bool? = nil
    ) {
        self.name = name
        self.value = value
        self.domain = domain
        self.path = path
        self.expiresDate = expiresDate
        self.isSecure = isSecure
        self.isHTTPOnly = isHTTPOnly
        self.sameSite = sameSite
        self.hostOnly = hostOnly
        self.session = session
    }
}

/// Plain (unencrypted) backup format, identical to the Mac app's export.
/// Treat a backup file like a password: whoever holds it is logged in.
struct PlainCookieBackup: Codable {
    var app: String = "SwitchShelf"
    var version: Int = 1
    var exportedAt: String
    var accounts: [PlainCookieBackupAccount]
}

struct PlainCookieBackupAccount: Codable {
    var name: String
    var email: String?
    var cookies: [StoredCookie]
    /// Absent in Muse Switcher backups: those accounts are Muse.
    var serviceId: String = ServiceCatalog.defaultServiceId
    var homeUrl: String = ServiceCatalog.defaultHomeUrl

    enum CodingKeys: String, CodingKey {
        case name, email, cookies, serviceId, homeUrl
    }

    init(name: String, email: String?, cookies: [StoredCookie],
         serviceId: String = ServiceCatalog.defaultServiceId,
         homeUrl: String? = nil) {
        self.name = name
        self.email = email
        self.cookies = cookies
        self.serviceId = ServiceCatalog.normalizedServiceId(serviceId)
        self.homeUrl = ServiceCatalog.normalizedHomeUrl(serviceId: serviceId, homeUrl: homeUrl)
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = try c.decode(String.self, forKey: .name)
        email = try c.decodeIfPresent(String.self, forKey: .email)
        cookies = try c.decodeIfPresent([StoredCookie].self, forKey: .cookies) ?? []
        serviceId = ServiceCatalog.normalizedServiceId(
            try c.decodeIfPresent(String.self, forKey: .serviceId))
        homeUrl = ServiceCatalog.normalizedHomeUrl(
            serviceId: serviceId,
            homeUrl: try c.decodeIfPresent(String.self, forKey: .homeUrl))
    }
}

/// What the sidebar has selected.
enum SidebarSelection: Hashable {
    case dashboard
    case account(UUID)
}

// MARK: - Per-account proxy

/// Proxy protocol for one account, matching the desktop app's
/// `proxyUrl` schemes (macOS ExternalTransport.normalizeAccountProxy
/// accepts http/https/socks5; https there means a TLS-wrapped CONNECT
/// endpoint, which residential providers almost never issue — the
/// paste parser below rejects it with an explanation instead of
/// silently speaking plaintext to a TLS port).
enum ProxyType: String, Codable, CaseIterable {
    case http
    case socks5

    var label: String {
        switch self {
        case .http: return "HTTP"
        case .socks5: return "SOCKS5"
        }
    }
}

/// One account's dedicated proxy, without its password.
///
/// On iOS this is truly per account: WebViewManager sets it as
/// `proxyConfigurations` on that account's own WKWebsiteDataStore
/// (iOS 17+), the same mechanism the Mac app uses, so accounts —
/// including group-chat members running at the same time — each keep
/// their own exit IP. The password is stored separately in the
/// Keychain, keyed by the account UUID.
struct AccountProxySettings: Codable, Equatable {
    var enabled: Bool
    var type: ProxyType
    var host: String
    var port: Int
    var username: String?

    /// True when traffic should actually go through this proxy:
    /// switched on AND well-formed. A malformed saved setting (only
    /// possible from a hand-edited accounts.json — the UI validates)
    /// falls back to a direct connection rather than a broken one.
    var isActive: Bool { enabled && validationError == nil }

    var validationError: String? {
        Self.validate(host: host, port: port, username: username)
    }

    /// Identity of the effective route, for change detection. The
    /// password is not part of it; a password-only change is reported
    /// separately by ProxyPasswordChange and also forces a reload.
    var effectiveKey: String {
        guard isActive else { return "direct" }
        return "\(type.rawValue)://\(host.lowercased()):\(port)|\(username ?? "")"
    }

    /// Short card indicator naming the SOURCE ("Account proxy" /
    /// "Global proxy") plus the endpoint so two routes can be told
    /// apart. Never includes the username or password.
    func badgeText(source: ProxySource) -> String {
        if enabled {
            return "\(source.label) · \(type.label) \(host):\(port)"
        }
        return "\(L("Proxy off")) · \(type.label) \(host):\(port)"
    }

    /// This account's own proxy, labelled as such. Kept for the
    /// configured-but-off state, where no route is in effect yet.
    var badgeText: String { badgeText(source: .account) }

    /// Endpoint for display in brackets, IPv6-safe.
    var displayHost: String { host.contains(":") ? "[\(host)]" : host }

    /// Masked URL for display: scheme, username and endpoint, with
    /// the password replaced by bullets. The raw password is never
    /// reconstructed for the UI.
    var maskedUrlString: String {
        if let username, !username.isEmpty {
            return "\(type.rawValue)://\(username):••••@\(displayHost):\(port)"
        }
        return "\(type.rawValue)://\(displayHost):\(port)"
    }

    /// The `globalProxyUrl` value persisted locally (UserDefaults,
    /// see GlobalProxyStore): scheme + username + endpoint, NO
    /// password — that lives in the Keychain, exactly like an
    /// account proxy password. URLComponents percent-encodes the
    /// username so GlobalProxyStore.load() round-trips it.
    var storedGlobalProxyUrl: String? {
        var components = URLComponents()
        components.scheme = type.rawValue
        components.user = username
        components.host = host
        components.port = port
        return components.url?.absoluteString
    }

    /// Field validation shared by the settings form and the paste
    /// parser. Returns a plain-language problem, or nil when usable.
    /// The password itself is validated by the form, which knows
    /// whether one is already saved in the Keychain.
    static func validate(host: String, port: Int, username: String?) -> String? {
        let trimmedHost = host.trimmingCharacters(in: .whitespaces)
        if trimmedHost.isEmpty {
            return L("Enter the proxy host — the address your provider gave you, like gate.example.com or 203.0.113.10.")
        }
        if !isValidHost(trimmedHost) {
            return String(format: L("\"%@\" does not look like a host. Use only the address, without http://, a port, or a path — for example gate.example.com."), trimmedHost)
        }
        if !(1...65535).contains(port) {
            return L("The port must be a number between 1 and 65535, like 8080 or 1080.")
        }
        if let username, username.contains(where: { $0.isWhitespace }) {
            return L("The username cannot contain spaces. Copy it exactly as your provider gave it.")
        }
        return nil
    }

    /// Hostname labels, an IPv4 literal, or an IPv6 literal (without
    /// brackets). Deliberately stricter than "anything without a
    /// space": a pasted URL or host:port in this field is the common
    /// beginner mistake and must be caught here, not at connect time.
    static func isValidHost(_ host: String) -> Bool {
        if host.contains(":") {
            // IPv6 literal: hex groups and colons only, at least one
            // "::" or the full eight groups is left to the resolver —
            // this only rejects obvious non-addresses.
            return host.count <= 45
                && host.allSatisfy { $0.isHexDigit || $0 == ":" || $0 == "." }
        }
        if host.count > 253 { return false }
        let labels = host.split(separator: ".", omittingEmptySubsequences: false)
        if labels.isEmpty { return false }
        for label in labels {
            if label.isEmpty || label.count > 63 { return false }
            if label.hasPrefix("-") || label.hasSuffix("-") { return false }
            if !label.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" }) {
                return false
            }
        }
        // An all-numeric dotted quad must be a real IPv4 address, so
        // 999.1.1.1 is rejected instead of failing mysteriously later.
        if labels.count == 4, labels.allSatisfy({ $0.allSatisfy(\.isNumber) }) {
            return labels.allSatisfy { (Int($0) ?? 256) <= 255 }
        }
        return true
    }

    /// Parses what providers actually hand out:
    ///   protocol://user:pass@host:port   (protocol = http or socks5)
    ///   protocol://host:port
    ///   host:port:user:pass              (common provider list format)
    ///   user:pass@host:port              (assumed HTTP; the form shows
    ///                                     the type so it can be fixed)
    /// Returns the settings (enabled) and the password separately, so
    /// the caller can put the password in the Keychain and never in
    /// accounts.json. Nil when the text is none of those shapes.
    static func parse(
        _ raw: String,
        allowUsernameWithoutPassword: Bool = false
    ) -> (settings: AccountProxySettings, password: String?)? {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { return nil }

        if text.contains("://") {
            guard let components = URLComponents(string: text),
                  let scheme = components.scheme?.lowercased(),
                  let host = components.host, !host.isEmpty,
                  let port = components.port else { return nil }
            let type: ProxyType
            switch scheme {
            case "http": type = .http
            case "socks5", "socks5h", "socks": type = .socks5
            default: return nil
            }
            // URLComponents already percent-decodes user/password; a
            // second decoding pass would corrupt a literal %.
            let username = components.user.flatMap { $0.isEmpty ? nil : $0 }
            let password = components.password.flatMap { $0.isEmpty ? nil : $0 }
            // A username with no password is only acceptable when
            // re-reading the stored globalProxyUrl, whose password
            // was deliberately stripped into the Keychain. User
            // input must always carry both or neither.
            if password != nil && username == nil { return nil }
            if username != nil && password == nil && !allowUsernameWithoutPassword {
                return nil
            }
            let settings = AccountProxySettings(
                enabled: true, type: type, host: host, port: port, username: username)
            guard settings.validationError == nil else { return nil }
            return (settings, password)
        }

        if text.contains("@") {
            // No scheme: retry as HTTP so URLComponents does the
            // userinfo/host/port split (and percent-decoding).
            return parse("http://" + text)
        }

        // host:port:user:pass — password may itself contain colons,
        // so only the first three fields are split off.
        let parts = text.split(separator: ":", maxSplits: 3, omittingEmptySubsequences: false)
        if parts.count == 4, let port = Int(parts[1]) {
            let host = String(parts[0])
            let username = String(parts[2])
            let password = String(parts[3])
            if username.isEmpty || password.isEmpty { return nil }
            let settings = AccountProxySettings(
                enabled: true, type: .http, host: host, port: port, username: username)
            guard settings.validationError == nil else { return nil }
            return (settings, password)
        }
        return nil
    }
}

/// What a proxy save should do with the Keychain password. `keep`
/// means the form's password field was left blank over a saved one.
enum ProxyPasswordChange: Equatable {
    case keep
    case set(String)
    case remove
}

/// Where an account's effective route comes from. Every badge,
/// Check IP result and health line names this, so a global route
/// is never mistaken for the account's own proxy (or vice versa).
enum ProxySource: Equatable {
    case account
    case global
    case direct

    var label: String {
        switch self {
        case .account: return L("Account proxy")
        case .global: return L("Global proxy")
        case .direct: return L("Direct (no proxy)")
        }
    }

    /// Short capsule wording for the account card / grid / Monitor.
    var badgeLabel: String {
        switch self {
        case .account: return L("ACCOUNT PROXY")
        case .global: return L("GLOBAL PROXY")
        case .direct: return L("Direct (no proxy)")
        }
    }
}

/// The route one account actually uses, resolved once so the web
/// view, badges, Check IP and health check can never disagree:
/// the account's own ACTIVE proxy wins; otherwise the global
/// proxy (Settings) if set; otherwise direct. A configured-but-
/// off (or malformed) account proxy does not block the global
/// fallback — "blank / off uses global" is the stated rule, and
/// there is no per-account direct exemption while a global proxy
/// is set. `settings` is nil only for direct.
struct EffectiveProxy: Equatable {
    let settings: AccountProxySettings?
    let source: ProxySource

    /// Identity of the effective route for change detection,
    /// source included: switching account→global at the same
    /// endpoint still rebuilds the view, because the credential
    /// source changed even though the endpoint did not.
    var effectiveKey: String {
        guard let settings, settings.isActive else { return "direct" }
        return "\(source == .account ? "account" : "global"):\(settings.effectiveKey)"
    }

    /// "Account proxy · SOCKS5 host:port" / "Global proxy · …" /
    /// "Direct (no proxy)". Never includes credentials.
    var badgeText: String {
        guard let settings, settings.isActive else {
            return L("Direct (no proxy)")
        }
        return settings.badgeText(source: source)
    }
}

extension MuseAccount {
    /// This account's effective route given the saved global
    /// proxy (nil when none is set). Pure: callers pass the global
    /// settings they already hold (AccountStore) or just loaded
    /// (GlobalProxyStore), so the priority rule lives in one place.
    func effectiveProxy(global: AccountProxySettings?) -> EffectiveProxy {
        if let proxy, proxy.isActive {
            return EffectiveProxy(settings: proxy, source: .account)
        }
        if let global, global.isActive {
            return EffectiveProxy(settings: global, source: .global)
        }
        return EffectiveProxy(settings: nil, source: .direct)
    }
}
