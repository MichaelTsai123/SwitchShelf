package com.fallahibagaskara.museswitcher

import java.net.URI
import java.util.Locale

/**
 * Service presets for SwitchShelf accounts.
 *
 * Account contract (shared with the other platforms): every account
 * carries `serviceId` (one of the ids below, default "muse") and
 * `homeUrl` (default "https://muse.ai/"). Old Muse Switcher data and
 * backups have neither field and decode as muse / https://muse.ai/.
 *
 * Only Muse accounts get quota, auto-approve and group chats — those
 * features read muse.ai pages. Every service gets the isolated
 * profile, the per-account proxy relay and cookie import/export.
 */
data class ServicePreset(
    val id: String,
    val label: String,
    /** Preset home page; empty for custom (the user supplies it). */
    val homeUrl: String,
    /**
     * Hosts (exact or subdomain) that stay in-app for this service:
     * the service's own hosts plus the sign-in / identity hosts its
     * login flow legitimately crosses. Anything else is an ordinary
     * external link and goes to the real browser (auth-flow
     * containment in WebViewManager still covers an armed sign-in).
     */
    val inAppHosts: List<String>,
    /** Badge tint on account cards. */
    val colorHex: String
) {
    val isMuse: Boolean get() = id == ServiceCatalog.MUSE_ID
    val isCustom: Boolean get() = id == ServiceCatalog.CUSTOM_ID
    /** Host of the preset home page, for display; "" for custom. */
    val homeHost: String get() = ServiceCatalog.hostOf(homeUrl)
}

object ServiceCatalog {
    const val MUSE_ID = "muse"
    const val CUSTOM_ID = "custom"
    const val DEFAULT_HOME_URL = "https://muse.ai/"

    /** Identity hosts shared by most sign-in flows. */
    private val COMMON_AUTH_HOSTS = listOf(
        "google.com", "googleapis.com", "googleusercontent.com",
        "apple.com", "icloud.com",
        "microsoft.com", "microsoftonline.com", "live.com"
    )

    /** Meta-family hosts (Muse / Instagram / Threads / Facebook login). */
    private val META_HOSTS = listOf(
        "meta.com", "meta.ai", "facebook.com", "fb.com", "instagram.com"
    )

    /**
     * Muse connector OAuth hosts, carried over from the Muse-only
     * app: connecting a third-party tool from muse.ai legitimately
     * crosses these, so they stay in-app for Muse accounts only.
     */
    private val MUSE_CONNECTOR_HOSTS = listOf(
        "onedrive.com", "sharepoint.com", "dropbox.com", "box.com",
        "notion.so", "notion.com", "github.com", "gitlab.com",
        "slack.com", "atlassian.com", "linear.app", "figma.com",
        "zoom.us", "discord.com", "x.com", "twitter.com",
        "spotify.com", "airtable.com", "calendly.com",
        "hubspot.com", "salesforce.com", "stripe.com"
    )

    val presets: List<ServicePreset> = listOf(
        ServicePreset(
            MUSE_ID, "Muse", DEFAULT_HOME_URL,
            listOf("muse.ai") + META_HOSTS + COMMON_AUTH_HOSTS +
                MUSE_CONNECTOR_HOSTS,
            "#3B82F6"
        ),
        ServicePreset(
            "claude", "Claude", "https://claude.ai/",
            listOf("claude.ai", "anthropic.com") + COMMON_AUTH_HOSTS,
            "#D97757"
        ),
        ServicePreset(
            "chatgpt", "ChatGPT", "https://chatgpt.com/",
            listOf("chatgpt.com", "openai.com") + COMMON_AUTH_HOSTS,
            "#10A37F"
        ),
        ServicePreset(
            "gemini", "Gemini", "https://gemini.google.com/",
            listOf("gemini.google.com") + COMMON_AUTH_HOSTS,
            "#8B5CF6"
        ),
        ServicePreset(
            "deepseek", "DeepSeek", "https://chat.deepseek.com/",
            listOf("chat.deepseek.com", "deepseek.com") + COMMON_AUTH_HOSTS,
            "#4D6BFE"
        ),
        ServicePreset(
            "instagram", "Instagram", "https://instagram.com/",
            listOf("instagram.com") + META_HOSTS + COMMON_AUTH_HOSTS,
            "#EC4899"
        ),
        ServicePreset(
            "tiktok", "TikTok", "https://tiktok.com/",
            listOf("tiktok.com") + META_HOSTS + COMMON_AUTH_HOSTS,
            "#111827"
        ),
        ServicePreset(
            "x", "X", "https://x.com/",
            listOf("x.com", "twitter.com") + COMMON_AUTH_HOSTS,
            "#000000"
        ),
        ServicePreset(
            "threads", "Threads", "https://threads.net/",
            listOf("threads.net", "threads.com") + META_HOSTS +
                COMMON_AUTH_HOSTS,
            "#374151"
        ),
        ServicePreset(
            "facebook", "Facebook", "https://facebook.com/",
            listOf("facebook.com") + META_HOSTS + COMMON_AUTH_HOSTS,
            "#1877F2"
        ),
        ServicePreset(
            "google", "Google", "https://myaccount.google.com/",
            listOf("myaccount.google.com") + COMMON_AUTH_HOSTS,
            "#F59E0B"
        ),
        ServicePreset(
            CUSTOM_ID, "Custom", "",
            COMMON_AUTH_HOSTS,
            "#14B8A6"
        )
    )

    private val byId: Map<String, ServicePreset> = presets.associateBy { it.id }

    /** Unknown / missing ids decode as Muse (the pre-SwitchShelf default). */
    fun preset(serviceId: String?): ServicePreset =
        byId[serviceId?.trim()?.lowercase(Locale.ROOT)] ?: byId.getValue(MUSE_ID)

    fun isKnown(serviceId: String?): Boolean =
        serviceId?.trim()?.lowercase(Locale.ROOT) in byId

    /** Lowercase host of [url], or "" when it has none. */
    fun hostOf(url: String?): String {
        if (url.isNullOrBlank()) return ""
        return try {
            URI(url.trim()).host?.lowercase(Locale.ROOT) ?: ""
        } catch (e: Exception) {
            ""
        }
    }

    /** Exact-or-subdomain host match (never a substring/contains match). */
    fun hostMatches(host: String?, domain: String): Boolean {
        val h = host?.lowercase(Locale.ROOT)?.trimEnd('.').orEmpty()
        val d = domain.lowercase(Locale.ROOT).trimEnd('.')
        return h.isNotEmpty() && d.isNotEmpty() && (h == d || h.endsWith(".$d"))
    }

    /**
     * Normalises a user-supplied home URL, or null when it is not a
     * usable https URL. A bare host ("example.com/path") is accepted
     * and upgraded to https; http is upgraded too — SwitchShelf never
     * loads a cleartext home page (the manifest forbids cleartext).
     * Credentials in the URL are refused, never stored.
     */
    fun normalizeHomeUrl(raw: String?): String? {
        var text = raw?.trim().orEmpty()
        if (text.isEmpty()) return null
        if (!text.contains("://")) text = "https://$text"
        val uri = try { URI(text) } catch (e: Exception) { return null }
        val scheme = uri.scheme?.lowercase(Locale.ROOT)
        if (scheme != "https" && scheme != "http") return null
        if (uri.userInfo != null) return null
        val host = uri.host?.lowercase(Locale.ROOT) ?: return null
        if (!isValidHomeHost(host)) return null
        val port = if (uri.port > 0 && uri.port != 443) ":${uri.port}" else ""
        val path = uri.rawPath?.ifEmpty { "/" } ?: "/"
        val query = uri.rawQuery?.let { "?$it" } ?: ""
        return "https://$host$port$path$query"
    }

    private fun isValidHomeHost(host: String): Boolean {
        if (host.length > 253 || !host.contains('.')) {
            // Single-label hosts (intranet names, "localhost") are not
            // a public https home page; refuse rather than guess.
            return false
        }
        return host.split('.').all { label ->
            label.isNotEmpty() && label.length <= 63 &&
                !label.startsWith("-") && !label.endsWith("-") &&
                label.all { it.isLetterOrDigit() || it == '-' }
        }
    }

    /**
     * The effective (serviceId, homeUrl) for stored/imported data:
     * unknown service -> muse; preset without a usable homeUrl ->
     * the preset home; a valid https homeUrl is kept as-is (a preset
     * account may legitimately start on a sub-page); custom without a
     * usable URL falls back to a harmless placeholder the user can
     * see and replace, never to another service's page.
     */
    fun resolve(serviceId: String?, homeUrl: String?): Pair<String, String> {
        val preset = preset(serviceId)
        val normalized = normalizeHomeUrl(homeUrl)
        val home = when {
            normalized != null -> normalized
            preset.isCustom -> "https://example.com/"
            else -> preset.homeUrl
        }
        return preset.id to home
    }

    /**
     * True when [host] may stay in-app for an account of [serviceId]
     * whose home page is [homeUrl]: the preset's own + auth hosts,
     * plus the home host itself (custom sites, preset sub-pages).
     */
    fun isInAppHost(serviceId: String?, homeUrl: String?, host: String?): Boolean {
        val h = host?.lowercase(Locale.ROOT)?.trimEnd('.').orEmpty()
        if (h.isEmpty()) return false
        val preset = preset(serviceId)
        if (preset.inAppHosts.any { hostMatches(h, it) }) return true
        val homeHost = hostOf(homeUrl)
        if (homeHost.isEmpty()) return false
        if (hostMatches(h, homeHost)) return true
        // www.example.com home: the bare domain is the same site.
        if (homeHost.startsWith("www.") &&
            hostMatches(h, homeHost.removePrefix("www."))
        ) return true
        return false
    }

    /** True when [host] is the account's own service host (not auth). */
    fun isServiceHost(serviceId: String?, homeUrl: String?, host: String?): Boolean {
        val h = host?.lowercase(Locale.ROOT)?.trimEnd('.').orEmpty()
        if (h.isEmpty()) return false
        val preset = preset(serviceId)
        if (!preset.isCustom && hostMatches(h, preset.homeHost)) return true
        // Sibling service hosts that are the service itself, not an IdP.
        val own = when (preset.id) {
            "claude" -> listOf("anthropic.com")
            "chatgpt" -> listOf("openai.com")
            "deepseek" -> listOf("deepseek.com")
            "x" -> listOf("twitter.com")
            "threads" -> listOf("threads.com", "instagram.com")
            "instagram", "facebook" -> listOf("facebook.com", "instagram.com")
            else -> emptyList()
        }
        if (own.any { hostMatches(h, it) }) return true
        val homeHost = hostOf(homeUrl)
        return homeHost.isNotEmpty() && hostMatches(h, homeHost)
    }
}
