import SwiftUI
import UniformTypeIdentifiers

/// Adds an account two ways: log in inside the app, or paste/import cookies.
/// Same behavior as before the redesign — same validation, same cookie
/// parsing, same backup-file handling — just in the app's design language:
/// a gradient header, explained choices, and one clear primary button.
struct AddAccountView: View {
    @AppStorage("appLanguage") private var appLanguage = "en"
    @EnvironmentObject private var store: AccountStore
    @Environment(\.dismiss) private var dismiss

    @State private var mode = 0 // 0 = login in app, 1 = import cookies
    @State private var serviceId = ServiceCatalog.defaultServiceId
    @State private var customHomeUrl = ""
    @State private var name = ""
    @State private var email = ""
    @State private var importText = ""
    @State private var showImporter = false
    @State private var activeTutorial: AddAccountTutorial?
    @State private var proxyURL = ""
    @State private var errorMessage: String?
    @State private var showError = false
    @State private var encryptedImportData: Data?
    @State private var importSummary: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    header
                }
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets(top: 8, leading: 0, bottom: 8, trailing: 0))

                Section {
                    Picker(selection: $mode) {
                        Text(L("Login in app")).tag(0)
                        Text(L("Import cookies")).tag(1)
                    } label: {
                        Text(L("Method"))
                    }
                    .pickerStyle(.segmented)
                    .accessibilityLabel(L("How to add this account"))
                }
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0))

                serviceSection

                Section {
                    TextField(L("Name"), text: $name)
                        .textContentType(.nickname)
                    TextField(L("Email (optional)"), text: $email)
                        .keyboardType(.emailAddress)
                        .textContentType(.emailAddress)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } header: {
                    Text(L("Account"))
                } footer: {
                    Text(L("The name is only a label in this app, so make it easy to tell apart — for example the account's purpose."))
                }

                proxySection

                if mode == 0 {
                    loginSections
                } else {
                    importSections
                }
            }
            .navigationTitle(L("Add account"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L("Cancel")) { dismiss() }
                }
            }
            .fileImporter(isPresented: $showImporter, allowedContentTypes: [.json, UTType(filenameExtension: "musebackup") ?? .data, .data], allowsMultipleSelection: false) { result in
                importFile(result: result)
            }
            .sheet(item: $activeTutorial) { tutorial in
                switch tutorial {
                case .cookies:
                    CookieTutorialView()
                case .proxy:
                    ProxyTutorialView()
                }
            }
            .sheet(isPresented: Binding(
                get: { encryptedImportData != nil },
                set: { if !$0 { encryptedImportData = nil } }
            )) {
                if let encryptedImportData {
                    EncryptedBackupImportView(data: encryptedImportData) { message in
                        importSummary = message
                    }
                }
            }
            .alert(L("Import backup"), isPresented: Binding(
                get: { importSummary != nil },
                set: { if !$0 { importSummary = nil } }
            )) {
                Button("OK", role: .cancel) { dismiss() }
            } message: {
                Text(importSummary ?? "")
            }
            .alert(L("Could not add account"), isPresented: $showError) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(errorMessage ?? "")
            }
        }
    }

    // MARK: - Pieces

    private var header: some View {
        HStack(spacing: 14) {
            Image(systemName: "person.crop.circle.badge.plus")
                .font(.system(size: 26, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 60, height: 60)
                .background(RoundedRectangle(cornerRadius: 17, style: .continuous).fill(AppTheme.heroGradient))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(L("Add an account"))
                    .font(.title3.weight(.bold))
                Text(L("Its own isolated session, switchable any time without logging in again."))
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 4)
    }

    @ViewBuilder
    private var loginSections: some View {
        Section {
            Label {
                Text(String(format: L("After creating the account, %@ opens in its own isolated view. Sign in once — your session is saved automatically."), selectedHomeHost))
                    .font(.callout)
                    .foregroundStyle(.secondary)
            } icon: {
                Image(systemName: "lock.shield")
                    .foregroundStyle(Color.indigo)
            }
        }
        Section {
            Button {
                createLoginAccount()
            } label: {
                Label(L("Create account"), systemImage: "arrow.right.circle.fill")
                    .font(.headline)
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty || !customHomeUrlIsValid)
            .listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0))
        }
    }

    @ViewBuilder
    private var importSections: some View {
        Section {
            Button {
                activeTutorial = .cookies
            } label: {
                HStack(spacing: 12) {
                    Image(systemName: "questionmark.circle.fill")
                        .font(.title2)
                        .foregroundStyle(Color.indigo)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(L("How do I get my cookies?"))
                            .font(.headline)
                            .foregroundStyle(.primary)
                        Text(L("Step by step, in plain words — from SwitchShelf on your computer or from your browser. Ada ringkasan Bahasa Indonesia juga."))
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.leading)
                    }
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.tertiary)
                        .accessibilityHidden(true)
                }
                .padding(.vertical, 4)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint(L("Opens a step-by-step cookie tutorial"))
        }
        Section {
            TextEditor(text: $importText)
                .frame(minHeight: 140)
                .font(.system(.body, design: .monospaced))
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .accessibilityLabel(L("Pasted cookies"))
        } header: {
            Text(L("Paste cookies"))
        } footer: {
            Text(L("Accepts a JSON array, Netscape cookies.txt, or a raw name=value; header. Get them from the Cookie Editor browser extension on your Mac."))
        }
        Section {
            Button {
                importPastedCookies()
            } label: {
                Label(L("Import cookies"), systemImage: "square.and.arrow.down")
                    .font(.headline)
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .disabled(importText.trimmingCharacters(in: .whitespaces).isEmpty || !customHomeUrlIsValid)
            .listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0))
            Button {
                showImporter = true
            } label: {
                Label(L("Choose a file…"), systemImage: "folder")
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity)
            }
            .listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0))
        } footer: {
            Text(L("A full SwitchShelf or Muse Switcher backup file works here too — every account in it is added with its own service, duplicates skipped. Old backups without a service become Muse accounts."))
        }
    }

    /// Service picker: every preset plus Custom (own https URL).
    /// The choice applies to login-in-app and pasted/file cookies;
    /// a full backup file carries each account's own service and
    /// ignores this picker.
    @ViewBuilder
    private var serviceSection: some View {
        Section {
            Picker(selection: $serviceId) {
                ForEach(ServiceCatalog.all) { preset in
                    Label(preset.id == "custom" ? L("Custom") : preset.label,
                          systemImage: preset.systemImage)
                        .tag(preset.id)
                }
            } label: {
                Text(L("Service"))
            }
            if serviceId == "custom" {
                TextField("https://example.com/", text: $customHomeUrl)
                    .keyboardType(.URL)
                    .textContentType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .accessibilityLabel(L("Custom home URL, https only"))
                if !customHomeUrl.trimmingCharacters(in: .whitespaces).isEmpty
                    && !customHomeUrlIsValid {
                    Label(L("Enter an https URL with a host, like https://example.com/ — no username or password in the URL."),
                          systemImage: "exclamationmark.triangle.fill")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.orange)
                }
            }
        } header: {
            Text(L("Service"))
        } footer: {
            Text(serviceId == ServiceCatalog.defaultServiceId
                ? L("Muse accounts get quota, auto-approve and group chats. Every service gets its own isolated session and can use its own proxy.")
                : L("This service gets its own isolated session and can use its own proxy. Quota, auto-approve and group chats are Muse-only and stay hidden for this account."))
        }
    }

    private var selectedPreset: ServicePreset {
        ServiceCatalog.preset(id: serviceId)
    }

    private var customHomeUrlIsValid: Bool {
        serviceId != "custom"
            || ServiceCatalog.validatedCustomHomeUrl(customHomeUrl) != nil
    }

    /// The homeUrl stored on the new account: preset URL, or the
    /// validated custom URL. Nil only when custom input is invalid,
    /// which the buttons above already block.
    private var selectedHomeUrl: String? {
        if serviceId == "custom" {
            return ServiceCatalog.validatedCustomHomeUrl(customHomeUrl)
        }
        return selectedPreset.homeUrl
    }

    private var selectedHomeHost: String {
        guard let selectedHomeUrl,
              let host = URL(string: selectedHomeUrl)?.host else {
            return L("the service")
        }
        return host
    }

    /// Optional dedicated proxy, desktop create-account parity: set
    /// it here and even the first sign-in leaves via the proxy,
    /// instead of signing in from the phone's IP and switching after.
    @ViewBuilder
    private var proxySection: some View {
        Section {
            TextField("protocol://user:pass@host:port", text: $proxyURL)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .keyboardType(.URL)
                .accessibilityLabel(L("Dedicated proxy address, optional"))
            Button {
                activeTutorial = .proxy
            } label: {
                Label(L("How do I get a proxy?"), systemImage: "questionmark.circle.fill")
            }
        } header: {
            Text(L("Dedicated proxy (optional)"))
        } footer: {
            if let global = store.globalProxy {
                Text(String(format: L("Leave empty to use the global proxy (%@) from Settings. Fill this in only to give this account its own proxy, which then wins over the global one. Accepts http:// or socks5:// with user:pass@host:port, or host:port:user:pass. It applies to the account created here; a multi-account backup file keeps each account proxy-free (the global proxy still applies), set account proxies afterwards from the account card. Never use a free proxy for a logged-in account."), global.maskedUrlString))
            } else {
                Text(L("Leave empty for your normal connection (no global proxy is set in Settings). Accepts http:// or socks5:// with user:pass@host:port, or host:port:user:pass. It applies to the account created here; a multi-account backup file keeps each account proxy-free, set them afterwards from the account card. Never use a free proxy for a logged-in account."))
            }
        }
    }

    /// Parses the optional proxy field. Returns nil settings for an
    /// empty field, and shows the error + returns the sentinel
    /// `.invalid` when text was typed but does not parse, so no
    /// account is created half-configured.
    private enum ProxyFieldResult {
        case none
        case invalid
        case parsed(AccountProxySettings, String?)
    }

    private func parsedProxyField() -> ProxyFieldResult {
        let text = proxyURL.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { return .none }
        guard let parsed = AccountProxySettings.parse(text) else {
            errorMessage = L("That proxy address does not look right. Use protocol://user:pass@host:port (protocol is http or socks5) or host:port:user:pass — or clear the field to use your normal connection.")
            showError = true
            return .invalid
        }
        return .parsed(parsed.settings, parsed.password)
    }

    // MARK: - Actions

    private func accountName() -> String {
        let trimmed = name.trimmingCharacters(in: .whitespaces)
        return trimmed.isEmpty ? String(format: L("Account %@"), "\(store.accounts.count + 1)") : trimmed
    }

    private func createLoginAccount() {
        var proxy: AccountProxySettings? = nil
        var proxyPassword: String? = nil
        switch parsedProxyField() {
        case .invalid:
            return
        case .none:
            break
        case .parsed(let settings, let password):
            proxy = settings
            proxyPassword = password
        }
        guard let homeUrl = selectedHomeUrl else {
            errorMessage = L("Enter an https URL with a host, like https://example.com/ — no username or password in the URL.")
            showError = true
            return
        }
        let account = store.addAccount(
            name: accountName(), email: email.isEmpty ? nil : email,
            proxy: proxy, proxyPassword: proxyPassword,
            serviceId: serviceId, homeUrl: homeUrl)
        store.selectAccount(id: account.id)
        dismiss()
    }

    private func importPastedCookies() {
        guard let homeUrl = selectedHomeUrl else {
            errorMessage = L("Enter an https URL with a host, like https://example.com/ — no username or password in the URL.")
            showError = true
            return
        }
        let cookies = CookieSync.parseCookieInput(importText, homeUrl: homeUrl)
        guard !cookies.isEmpty else {
            errorMessage = L("No cookies found. Paste a JSON array, Netscape cookies.txt, or a raw Cookie header.")
            showError = true
            return
        }
        var proxy: AccountProxySettings? = nil
        var proxyPassword: String? = nil
        switch parsedProxyField() {
        case .invalid:
            return
        case .none:
            break
        case .parsed(let settings, let password):
            proxy = settings
            proxyPassword = password
        }
        let account = store.addAccount(
            name: accountName(), email: email.isEmpty ? nil : email, cookies: cookies,
            proxy: proxy, proxyPassword: proxyPassword,
            serviceId: serviceId, homeUrl: homeUrl)
        store.selectAccount(id: account.id)
        dismiss()
    }

    private func importFile(result: Result<[URL], Error>) {
        switch result {
        case .success(let urls):
            guard let url = urls.first else { return }
            guard url.startAccessingSecurityScopedResource() else {
                errorMessage = L("Could not access the selected file.")
                showError = true
                return
            }
            defer { url.stopAccessingSecurityScopedResource() }
            guard let data = try? Data(contentsOf: url) else {
                errorMessage = L("Could not read the selected file.")
                showError = true
                return
            }
            // An encrypted .musebackup asks for its password first.
            if EncryptedBackup.isEncryptedBackup(data) {
                encryptedImportData = data
                return
            }
            // A full backup first, otherwise treat the file as cookie text.
            let backup = CookieSync.importData(data, existing: store.accounts)
            if !backup.added.isEmpty || backup.skipped > 0 {
                for account in backup.added {
                    let added = store.addAccount(
                        name: account.name, email: account.email, cookies: account.cookies,
                        serviceId: account.serviceId, homeUrl: account.homeUrl)
                    store.selectAccount(id: added.id)
                }
                dismiss()
                return
            }
            if let text = String(data: data, encoding: .utf8),
               let homeUrl = selectedHomeUrl {
                let cookies = CookieSync.parseCookieInput(text, homeUrl: homeUrl)
                if !cookies.isEmpty {
                    var proxy: AccountProxySettings? = nil
                    var proxyPassword: String? = nil
                    switch parsedProxyField() {
                    case .invalid:
                        return
                    case .none:
                        break
                    case .parsed(let settings, let password):
                        proxy = settings
                        proxyPassword = password
                    }
                    let account = store.addAccount(
                        name: accountName(), email: email.isEmpty ? nil : email, cookies: cookies,
                        proxy: proxy, proxyPassword: proxyPassword,
                        serviceId: serviceId, homeUrl: homeUrl)
                    store.selectAccount(id: account.id)
                    dismiss()
                    return
                }
            }
            errorMessage = L("No cookies found in this file.")
            showError = true
        case .failure:
            errorMessage = L("Could not read the selected file.")
            showError = true
        }
    }
}

/// One tutorial sheet at a time from the add-account form.
private enum AddAccountTutorial: Identifiable {
    case cookies
    case proxy

    var id: String {
        switch self {
        case .cookies: return "cookies"
        case .proxy: return "proxy"
        }
    }
}
