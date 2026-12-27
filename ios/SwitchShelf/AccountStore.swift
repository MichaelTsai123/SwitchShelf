import Foundation
import Security

/// The source of truth for accounts. Persists to accounts.json in
/// Application Support on every change.
@MainActor
final class AccountStore: ObservableObject {
    @Published var accounts: [MuseAccount] = []
    @Published var selection: SidebarSelection? = .dashboard
    /// The Settings global proxy (nil = none): fallback route for
    /// every account without its own ACTIVE proxy. Local to this
    /// iPhone only — persisted as the masked `globalProxyUrl`
    /// UserDefaults value (no password; that is in the Keychain)
    /// and deliberately excluded from every backup/export format,
    /// exactly like per-account proxy settings. Published so
    /// badges, detail, health and the watcher refresh the moment
    /// it changes.
    @Published private(set) var globalProxy: AccountProxySettings?
    /// Audit log of auto-approved clicks (newest last, capped at 100).
    @Published private(set) var autoApproveLog: [AutoApproveLogEntry] = []

    private let fileURL: URL
    private let autoApproveLogURL: URL
    private let selectionKey = "switchshelf-selected-account"

    init() {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        try? FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
        self.fileURL = support.appendingPathComponent("accounts.json")
        self.autoApproveLogURL = support.appendingPathComponent("auto-approve-log.json")
        self.globalProxy = GlobalProxyStore.load()
        load()
        if let data = try? Data(contentsOf: autoApproveLogURL),
           let decoded = try? JSONDecoder().decode([AutoApproveLogEntry].self, from: data) {
            autoApproveLog = decoded
        }
        if let raw = UserDefaults.standard.string(forKey: selectionKey),
           let uuid = UUID(uuidString: raw),
           accounts.contains(where: { $0.id == uuid }) {
            selection = .account(uuid)
        }
        // Lets WebViewManager mirror cookies after each page load without
        // every view having to hand it the store.
        WebViewManager.shared.attach(store: self)
    }

    // MARK: - Persistence

    private func load() {
        guard let data = try? Data(contentsOf: fileURL) else { return }
        guard let decoded = try? JSONDecoder().decode([MuseAccount].self, from: data) else { return }
        accounts = decoded
    }

    private func save() {
        guard let data = try? JSONEncoder().encode(accounts) else { return }
        try? data.write(to: fileURL, options: .atomic)
    }

    // MARK: - CRUD

    @discardableResult
    func addAccount(
        name: String,
        email: String? = nil,
        cookies: [StoredCookie] = [],
        proxy: AccountProxySettings? = nil,
        proxyPassword: String? = nil,
        serviceId: String = ServiceCatalog.defaultServiceId,
        homeUrl: String? = nil
    ) -> MuseAccount {
        let color = accountPalette[accounts.count % accountPalette.count]
        let account = MuseAccount(
            serviceId: serviceId, homeUrl: homeUrl,
            name: name, email: email, colorHex: color, cookies: cookies, proxy: proxy)
        accounts.append(account)
        save()
        // The password goes to the Keychain under the new account's
        // UUID, never into accounts.json (see MuseAccount.proxy).
        if let proxyPassword, !proxyPassword.isEmpty {
            ProxyKeychain.save(password: proxyPassword, accountID: account.id)
        }
        return account
    }

    /// Adds an account restored from an encrypted backup, keeping
    /// the backup's UUID so group-chat members still point at it.
    /// No-op when the id already exists (the importer dedups by
    /// name/email first; this is the floor). Auto-approve and
    /// account proxy are local per device and never restored here;
    /// the imported account simply falls back to this iPhone's
    /// global proxy, if one is set, like any proxy-free account.
    @discardableResult
    func addImportedAccount(_ account: MuseAccount) -> Bool {
        guard !accounts.contains(where: { $0.id == account.id }) else { return false }
        var restored = account
        restored.autoApprove = false
        restored.autoApproveFull = false
        restored.proxy = nil
        accounts.append(restored)
        save()
        return true
    }

    /// Saves (or clears, with nil) one account's proxy. The password
    /// change is applied to the Keychain first; if that fails nothing
    /// is saved and false is returned so the form can say so instead
    /// of leaving a proxy that can never authenticate.
    ///
    /// When the effective route changed, the account's live web view
    /// is discarded (its persistent data store — the login — is kept):
    /// a WKWebView's existing web-content process may keep using the
    /// old proxy route, so the next open rebuilds the view and the
    /// proxy is applied to the data store before anything loads,
    /// exactly like the desktop app recreating the view on a proxy
    /// change. ContentView detects the discarded view and recreates.
    @discardableResult
    func updateProxy(
        id: UUID,
        settings: AccountProxySettings?,
        passwordChange: ProxyPasswordChange
    ) -> Bool {
        guard let index = accounts.firstIndex(where: { $0.id == id }) else { return false }
        switch passwordChange {
        case .keep:
            break
        case .set(let password):
            guard ProxyKeychain.save(password: password, accountID: id) else { return false }
        case .remove:
            ProxyKeychain.delete(accountID: id)
        }
        // Compare EFFECTIVE routes (account > global > direct),
        // not just the account field: removing/disabling the
        // account proxy while a global proxy is set changes the
        // route to global, and saving an account proxy over a
        // global route changes it to the account's — both must
        // rebuild the live view before anything else loads.
        let oldKey = accounts[index].effectiveProxy(global: globalProxy).effectiveKey
        accounts[index].proxy = settings
        save()
        let newEffective = accounts[index].effectiveProxy(global: globalProxy)
        if oldKey != newEffective.effectiveKey
            || (passwordChange != .keep && newEffective.source == .account) {
            WebViewManager.shared.discardWebView(for: id)
        }
        return true
    }

    // MARK: - Global proxy

    /// One account's effective route (account proxy if active,
    /// else the global proxy if set, else direct) — the single
    /// resolution badges, detail, Check IP and health all read.
    func effectiveProxy(for account: MuseAccount) -> EffectiveProxy {
        account.effectiveProxy(global: globalProxy)
    }

    /// Whether a global proxy password is saved, so Settings can
    /// show the masked endpoint without ever displaying it.
    func hasGlobalProxyPassword() -> Bool {
        ProxyKeychain.loadGlobal() != nil
    }

    /// The saved global password, for Test / Check IP only. Never
    /// shown in the UI and never written anywhere but the
    /// Keychain item it came from.
    func globalProxyPassword() -> String? {
        ProxyKeychain.loadGlobal()
    }

    /// Saves (or clears, with nil) the global proxy and applies it
    /// IMMEDIATELY: every live account whose effective route
    /// changes — i.e. accounts without their own active proxy —
    /// has its web view discarded (login kept), so the next render
    /// / open rebuilds it through the new route before anything
    /// loads, and the hidden auto-approve watcher re-mounts via
    /// ContentView's globalProxy onChange. Accounts with their
    /// own active proxy are untouched. A dead global proxy then
    /// fails those accounts' loads closed (allowFailover stays
    /// false) instead of leaking the phone's real IP.
    ///
    /// The password change hits the Keychain first; if that fails
    /// nothing is saved and false is returned. Only the masked
    /// `globalProxyUrl` (no password) is persisted, in
    /// UserDefaults — local to this iPhone and outside every
    /// backup/export format.
    @discardableResult
    func updateGlobalProxy(
        settings: AccountProxySettings?,
        passwordChange: ProxyPasswordChange
    ) -> Bool {
        // Resolve everything that can fail before touching the
        // Keychain or the stored value, so a failed save changes
        // nothing at all.
        var normalized: AccountProxySettings?
        var storedUrl: String?
        if let settings {
            var value = settings
            value.enabled = true
            guard value.isActive, let stored = value.storedGlobalProxyUrl else {
                return false
            }
            normalized = value
            storedUrl = stored
        }
        switch passwordChange {
        case .keep:
            break
        case .set(let password):
            guard ProxyKeychain.saveGlobal(password: password) else { return false }
        case .remove:
            ProxyKeychain.deleteGlobal()
        }
        let oldGlobal = globalProxy
        if let normalized, let storedUrl {
            GlobalProxyStore.save(storedUrl: storedUrl)
            globalProxy = normalized
        } else {
            GlobalProxyStore.clear()
            globalProxy = nil
        }
        let routeChanged = (oldGlobal?.effectiveKey ?? "direct")
            != (globalProxy?.effectiveKey ?? "direct")
        if routeChanged || passwordChange != .keep {
            for account in accounts where account.proxy?.isActive != true {
                WebViewManager.shared.discardWebView(for: account.id)
            }
        }
        return true
    }

    /// Whether a proxy password is saved for this account, so the
    /// form can show "saved — leave blank to keep" without ever
    /// displaying the password itself.
    func hasProxyPassword(id: UUID) -> Bool {
        ProxyKeychain.load(accountID: id) != nil
    }

    func removeAccount(id: UUID) {
        removeAccounts(ids: [id])
    }

    /// Deletes several accounts in one pass — the only delete path, so a
    /// single delete and Manage accounts' Select mode can never drift.
    /// IDs that no longer exist are ignored.
    ///
    /// The order matters, even though everything here is synchronous on
    /// the main actor (so no async completion can interleave with it):
    ///
    /// 1. If the open account is going away, selection returns to the
    ///    dashboard first — through selectDashboard(), so the persisted
    ///    selection key is cleared too, not left pointing at a dead UUID.
    /// 2. The rows leave `accounts` and accounts.json is written once.
    ///    From here on a cookie save that was already in flight cannot
    ///    write anything back: updateCookies (and recordOpened) guard on
    ///    the account still existing.
    /// 3. Each account's live web view is discarded and its persistent
    ///    website data store purged — otherwise the login outlives the
    ///    account. Discarding also cancels any debounced cookie save.
    /// 4. Quota snapshots / refreshing state are forgotten and the disk
    ///    cache rewritten once; QuotaService tombstones the IDs, so a
    ///    quota read still in flight in a discarded web view cannot
    ///    publish (and re-cache) a snapshot for a deleted account.
    ///
    /// Account UUIDs are never reused, so nothing can inherit what a
    /// deleted account left behind.
    func removeAccounts(ids: Set<UUID>) {
        let existing = Set(accounts.map { $0.id })
        let doomed = ids.intersection(existing)
        guard !doomed.isEmpty else { return }

        if case let .account(selectedID) = selection, doomed.contains(selectedID) {
            selectDashboard()
        }
        accounts.removeAll { doomed.contains($0.id) }
        save()
        for id in doomed {
            // The proxy password must not outlive the account either.
            ProxyKeychain.delete(accountID: id)
            WebViewManager.shared.purgeAccountData(for: id)
        }
        QuotaService.shared.forget(accountIDs: doomed)
    }

    /// Per-account auto-approve opt-in. Persists, then flips the flag in
    /// the account's live page (if any) so it takes effect immediately;
    /// a page loaded later gets the stored value at document start and
    /// again on navigation finish.
    func setAutoApprove(id: UUID, enabled: Bool, full: Bool = false) {
        guard let index = accounts.firstIndex(where: { $0.id == id }) else { return }
        // Muse-only: a non-Muse account can never be switched on,
        // whatever path asks. Turning off always works.
        let enabled = enabled && accounts[index].isMuse
        accounts[index].autoApprove = enabled
        // Full only ever rides on an explicit ON; turning off clears it
        // so a later Filtered turn-on can never resurrect Full.
        accounts[index].autoApproveFull = enabled && full
        save()
        WebViewManager.shared.applyAutoApprove(
            accountID: id, enabled: enabled, full: enabled && full)
    }

    /// Appends drained page-side clicks to the audit log.
    func appendAutoApproveLog(_ entries: [AutoApproveLogEntry]) {
        guard !entries.isEmpty else { return }
        autoApproveLog.append(contentsOf: entries)
        if autoApproveLog.count > 100 {
            autoApproveLog.removeFirst(autoApproveLog.count - 100)
        }
        if let data = try? JSONEncoder().encode(autoApproveLog) {
            try? data.write(to: autoApproveLogURL, options: .atomic)
        }
    }

    func renameAccount(id: UUID, newName: String) {
        guard let index = accounts.firstIndex(where: { $0.id == id }) else { return }
        accounts[index].name = newName
        save()
    }

    func moveAccounts(fromOffsets: IndexSet, toOffset: Int) {
        accounts.move(fromOffsets: fromOffsets, toOffset: toOffset)
        save()
    }

    /// Updates the cookie mirror used for backup export.
    ///
    /// Guarded: the live persistent data store is the source of truth, and
    /// a read from it can legitimately come back empty or partial (web view
    /// still seeding, WebKit process restarted, page mid-redirect). Writing
    /// that over a good mirror is how a working login used to be lost, so:
    /// 1. a non-empty mirror is never replaced by an empty set;
    /// 2. if the mirror holds an auth cookie (non-empty value, name matched
    ///    by CookieSync.isAuthCookieName) and the new set holds none at all,
    ///    the new set is refused.
    /// A set that still has some auth cookie is accepted, so normal server
    /// cookie rotation keeps flowing into the mirror. Side effect, accepted
    /// on purpose: logging out inside the web page does not clear the mirror
    /// (delete the account for that).
    func updateCookies(id: UUID, cookies: [StoredCookie]) {
        guard let index = accounts.firstIndex(where: { $0.id == id }) else { return }
        let existing = accounts[index].cookies
        if cookies.isEmpty && !existing.isEmpty { return }
        let hasAuth = { (set: [StoredCookie]) in
            set.contains { !$0.value.isEmpty && CookieSync.isAuthCookieName($0.name) }
        }
        if hasAuth(existing) && !hasAuth(cookies) { return }
        // Only write when something actually changed, to avoid disk churn.
        if existing != cookies {
            accounts[index].cookies = cookies
            save()
        }
    }

    func recordOpened(id: UUID) {
        guard let index = accounts.firstIndex(where: { $0.id == id }) else { return }
        accounts[index].lastOpenedAt = Date()
        save()
    }

    func account(id: UUID) -> MuseAccount? {
        accounts.first { $0.id == id }
    }

    func selectAccount(id: UUID) {
        selection = .account(id)
        UserDefaults.standard.set(id.uuidString, forKey: selectionKey)
    }

    func selectDashboard() {
        selection = .dashboard
        UserDefaults.standard.removeObject(forKey: selectionKey)
    }
}

/// The persisted global proxy: ONE masked `globalProxyUrl` value in
/// UserDefaults (scheme + username + host + port, never the
/// password). Local to this iPhone and read by no backup/export
/// code path — encrypted backup, plain cookie backup and selected-
/// accounts export all serialize accounts/groups only, so the
/// global proxy cannot travel with them. WebViewManager reads it
/// through load() at web-view creation, so every creation path
/// (account screen, hidden watcher, group chat) resolves the same
/// effective route AccountStore publishes.
enum GlobalProxyStore {
    static let defaultsKey = "globalProxyUrl"

    /// The saved global proxy settings, or nil when none is set
    /// (or the stored value no longer parses/validates — only
    /// possible if UserDefaults was hand-edited, since Settings
    /// validates before saving; the password, if any, is then
    /// simply never used).
    static func load() -> AccountProxySettings? {
        guard let raw = UserDefaults.standard.string(forKey: defaultsKey),
              let parsed = AccountProxySettings.parse(
                raw, allowUsernameWithoutPassword: true),
              parsed.settings.isActive else { return nil }
        return parsed.settings
    }

    static func save(storedUrl: String) {
        UserDefaults.standard.set(storedUrl, forKey: defaultsKey)
    }

    static func clear() {
        UserDefaults.standard.removeObject(forKey: defaultsKey)
    }
}

/// Proxy passwords in the iOS Keychain, one generic-password item per
/// account UUID, plus one for the global proxy. ThisDeviceOnly +
/// AfterFirstUnlock: the password is usable whenever the app runs
/// after the phone's first unlock, is never synced to iCloud, and
/// does not migrate to a new phone in a backup — re-entering it
/// there is the safe failure mode. It is deliberately not part of
/// accounts.json, the stored globalProxyUrl, or any backup/export.
enum ProxyKeychain {
    private static let service = "com.fallahibagaskara.switchshelf.proxy"
    /// Keychain account key for the global proxy password. Not a
    /// UUID, so it can never collide with an account item.
    private static let globalKey = "global-proxy"

    private static func query(key: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key
        ]
    }

    @discardableResult
    static func save(password: String, accountID: UUID) -> Bool {
        save(password: password, key: accountID.uuidString)
    }

    @discardableResult
    static func saveGlobal(password: String) -> Bool {
        save(password: password, key: globalKey)
    }

    @discardableResult
    private static func save(password: String, key: String) -> Bool {
        let data = Data(password.utf8)
        var attributes = query(key: key)
        attributes[kSecValueData as String] = data
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let addStatus = SecItemAdd(attributes as CFDictionary, nil)
        if addStatus == errSecSuccess { return true }
        guard addStatus == errSecDuplicateItem else { return false }
        let update: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]
        return SecItemUpdate(query(key: key) as CFDictionary,
                             update as CFDictionary) == errSecSuccess
    }

    static func load(accountID: UUID) -> String? {
        load(key: accountID.uuidString)
    }

    static func loadGlobal() -> String? {
        load(key: globalKey)
    }

    private static func load(key: String) -> String? {
        var attributes = query(key: key)
        attributes[kSecReturnData as String] = true
        attributes[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        guard SecItemCopyMatching(attributes as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func delete(accountID: UUID) {
        SecItemDelete(query(key: accountID.uuidString) as CFDictionary)
    }

    static func deleteGlobal() {
        SecItemDelete(query(key: globalKey) as CFDictionary)
    }
}
