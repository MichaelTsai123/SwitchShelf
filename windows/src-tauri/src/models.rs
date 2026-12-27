use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

pub fn now_ms() -> i64 {
  SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .map(|d| d.as_millis() as i64)
    .unwrap_or(0)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuotaDetail {
  pub plan_label: String,
  pub plan_value: String,
  pub plan_subtext: Option<String>,
  pub plan_used_percent: Option<i32>,
  pub extra_label: Option<String>,
  pub extra_value: Option<String>,
  pub extra_subtext: Option<String>,
  pub extra_used_percent: Option<i32>,
}

/// SwitchShelf account service contract. `serviceId` defaults to
/// "muse" and `homeUrl` to "https://muse.ai/" so legacy Muse
/// Switcher stores/backups (which have neither field) load unchanged.
/// Quota, auto-approve and group-chat membership are Muse-only;
/// per-account proxy and the isolated container apply to every
/// service.
pub const SERVICE_IDS: [&str; 12] = [
  "muse", "claude", "chatgpt", "gemini", "deepseek", "instagram", "tiktok", "x", "threads",
  "facebook", "google", "custom",
];

pub fn default_service_id() -> String {
  "muse".to_string()
}

pub fn default_home_url() -> String {
  "https://muse.ai/".to_string()
}

/// Preset home page per service; `custom` has none (the user supplies
/// an https URL at creation time).
pub fn service_preset_home_url(service_id: &str) -> Option<&'static str> {
  match service_id {
    "muse" => Some("https://muse.ai/"),
    "claude" => Some("https://claude.ai/"),
    "chatgpt" => Some("https://chatgpt.com/"),
    "gemini" => Some("https://gemini.google.com/"),
    "deepseek" => Some("https://chat.deepseek.com/"),
    "instagram" => Some("https://www.instagram.com/"),
    "tiktok" => Some("https://www.tiktok.com/"),
    "x" => Some("https://x.com/"),
    "threads" => Some("https://www.threads.net/"),
    "facebook" => Some("https://www.facebook.com/"),
    "google" => Some("https://myaccount.google.com/"),
    _ => None,
  }
}

pub fn normalize_service_id(raw: Option<&str>) -> Result<String, String> {
  let s = raw.unwrap_or("").trim().to_ascii_lowercase();
  if s.is_empty() {
    return Ok(default_service_id());
  }
  if SERVICE_IDS.contains(&s.as_str()) {
    Ok(s)
  } else {
    Err(format!("Unknown serviceId: {s}"))
  }
}

fn host_matches_root(host: &str, root: &str) -> bool {
  host == root || host.ends_with(&format!(".{root}"))
}

/// Host roots (host itself or any subdomain) an account container may
/// navigate to for its own service, before auth/captcha hosts.
fn service_navigation_roots(service_id: &str) -> &'static [&'static str] {
  match service_id {
    "muse" => &["muse.ai", "meta.com", "facebook.com", "instagram.com"],
    "claude" => &["claude.ai", "anthropic.com"],
    "chatgpt" => &["chatgpt.com", "openai.com"],
    "gemini" => &["gemini.google.com"],
    "deepseek" => &["deepseek.com"],
    "instagram" => &["instagram.com", "facebook.com", "meta.com"],
    "tiktok" => &["tiktok.com", "facebook.com", "instagram.com", "x.com", "twitter.com"],
    "x" => &["x.com", "twitter.com"],
    "threads" => &["threads.net", "threads.com", "instagram.com", "facebook.com", "meta.com"],
    "facebook" => &["facebook.com", "meta.com", "instagram.com", "messenger.com"],
    "google" => &["myaccount.google.com"],
    _ => &[],
  }
}

/// Exact auth/captcha/checkout hosts allowed in every container that
/// offers third-party sign-in. Deliberately exact hosts (not whole
/// google.com / microsoft.com) so a container cannot wander into
/// unrelated products of the same vendor.
const COMMON_AUTH_HOSTS: &[&str] = &[
  "accounts.google.com",
  "appleid.apple.com",
  "login.microsoftonline.com",
  "login.live.com",
  "account.live.com",
  "www.google.com",
  "www.recaptcha.net",
  "recaptcha.net",
  "challenges.cloudflare.com",
];

const COMMON_AUTH_ROOTS: &[&str] = &["hcaptcha.com", "auth0.com", "okta.com", "stripe.com"];

fn google_auth_hosts() -> &'static [&'static str] {
  &[
    "accounts.google.com",
    "myaccount.google.com",
    "www.google.com",
    "support.google.com",
    "accounts.youtube.com",
    "www.recaptcha.net",
    "recaptcha.net",
    "challenges.cloudflare.com",
  ]
}

/// True when `url` may load inside the container for this account:
/// https on the preset host (or the custom home host / its
/// subdomains) plus known auth hosts. `about:`/`blob:` are allowed
/// for in-page previews; everything else is blocked in-container.
pub fn is_navigation_allowed(service_id: &str, home_url: &str, url: &url::Url) -> bool {
  match url.scheme() {
    "about" | "blob" => return true,
    "https" => {}
    _ => return false,
  }
  let Some(host) = url.host_str().map(|h| h.to_ascii_lowercase()) else {
    return false;
  };
  if service_navigation_roots(service_id)
    .iter()
    .any(|root| host_matches_root(&host, root))
  {
    return true;
  }
  if service_id == "custom" {
    if let Ok(home) = url::Url::parse(home_url) {
      if let Some(home_host) = home.host_str().map(|h| h.to_ascii_lowercase()) {
        if host_matches_root(&host, &home_host) {
          return true;
        }
      }
    }
  }
  if matches!(service_id, "gemini" | "google") {
    return google_auth_hosts().contains(&host.as_str())
      || COMMON_AUTH_ROOTS.iter().any(|r| host_matches_root(&host, r));
  }
  COMMON_AUTH_HOSTS.contains(&host.as_str())
    || COMMON_AUTH_ROOTS.iter().any(|r| host_matches_root(&host, r))
}

/// Cookie domains that may be imported into / exported from a
/// container. Wider than navigation for Google services because the
/// session cookie is scoped to `.google.com`.
pub fn is_cookie_domain_allowed(service_id: &str, home_url: &str, domain: &str) -> bool {
  let d = domain.trim().trim_start_matches('.').to_ascii_lowercase();
  if d.is_empty() || !d.contains('.') {
    return false;
  }
  let roots: &[&str] = match service_id {
    "muse" => &["muse.ai", "meta.com", "facebook.com", "instagram.com"],
    "claude" => &["claude.ai", "anthropic.com"],
    "chatgpt" => &["chatgpt.com", "openai.com"],
    "gemini" | "google" => &["google.com"],
    "deepseek" => &["deepseek.com"],
    "instagram" => &["instagram.com", "facebook.com", "meta.com"],
    "tiktok" => &["tiktok.com"],
    "x" => &["x.com", "twitter.com"],
    "threads" => &["threads.net", "threads.com", "instagram.com", "meta.com", "facebook.com"],
    "facebook" => &["facebook.com", "meta.com", "instagram.com", "messenger.com"],
    "custom" => {
      return url::Url::parse(home_url)
        .ok()
        .and_then(|u| u.host_str().map(|h| h.to_ascii_lowercase()))
        .map(|home_host| {
          host_matches_root(&d, &home_host) || host_matches_root(&home_host, &d)
        })
        .unwrap_or(false);
    }
    _ => &["muse.ai", "meta.com", "facebook.com"],
  };
  roots.iter().any(|root| host_matches_root(&d, root))
}

/// Validates/normalises the home URL for a service. Presets default
/// to their preset page and reject a home URL on another service's
/// host (label spoofing); `custom` requires an explicit https URL.
/// Credentials embedded in the URL are always rejected.
pub fn validate_home_url(service_id: &str, raw: Option<&str>) -> Result<String, String> {
  let trimmed = raw.unwrap_or("").trim();
  if trimmed.is_empty() {
    return match service_preset_home_url(service_id) {
      Some(home) => Ok(home.to_string()),
      None => Err("A custom account needs an https home URL".into()),
    };
  }
  let mut parsed = url::Url::parse(trimmed).map_err(|_| "Invalid home URL".to_string())?;
  if parsed.scheme() != "https" {
    return Err("Home URL must start with https://".into());
  }
  if !parsed.username().is_empty() || parsed.password().is_some() {
    return Err("Home URL must not contain a username or password".into());
  }
  let host = parsed
    .host_str()
    .map(|h| h.to_ascii_lowercase())
    .filter(|h| !h.is_empty())
    .ok_or_else(|| "Home URL is missing a host".to_string())?;
  if service_id != "custom" && !is_navigation_allowed(service_id, "", &parsed) {
    return Err(format!(
      "Home URL host {host} does not belong to the {service_id} service"
    ));
  }
  parsed.set_fragment(None);
  if parsed.path().is_empty() {
    parsed.set_path("/");
  }
  Ok(parsed.to_string())
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuseAccountRecord {
  pub id: String,
  pub alias: String,
  #[serde(default = "default_service_id")]
  pub service_id: String,
  #[serde(default = "default_home_url")]
  pub home_url: String,
  pub email: Option<String>,
  pub display_name: Option<String>,
  #[serde(default)]
  pub note: String,
  #[serde(default = "now_ms")]
  pub created_at_ms: i64,
  #[serde(default)]
  pub auto_alias: bool,
  pub proxy_url: Option<String>,
  pub timezone: Option<String>,
  pub avatar_url: Option<String>,
  pub quota_text: Option<String>,
  pub quota_percent: Option<i32>,
  pub quota_detail: Option<QuotaDetail>,
  #[serde(default = "default_unknown")]
  pub auth_state: String,
  pub cookie_expires_at_ms: Option<i64>,
  #[serde(default)]
  pub cookie_session_only: bool,
  pub last_synced_at_ms: Option<i64>,
  #[serde(default)]
  pub pinned: bool,
  #[serde(default)]
  pub tags: Vec<String>,
  #[serde(default)]
  pub email_locked: bool,
  /// Per-account auto-approve opt-in (v1.7.6), default OFF. Local to
  /// this device: stripped from backup/sync payloads, never in the
  /// plain cookie backup. `auto_approve` is the boolean mirror of
  /// `auto_approve_mode` ("off" | "filtered" | "full"); accounts
  /// marked ON before modes existed load as "filtered".
  #[serde(default)]
  pub auto_approve: bool,
  #[serde(default)]
  pub auto_approve_mode: String,
}

impl MuseAccountRecord {
  pub fn is_muse(&self) -> bool {
    self.service_id.trim().eq_ignore_ascii_case("muse")
  }

  /// Home page to load in the container; falls back to the preset
  /// (or Muse) if a stored value no longer validates.
  pub fn home_url_or_default(&self) -> String {
    validate_home_url(&self.service_id, Some(&self.home_url))
      .unwrap_or_else(|_| default_home_url())
  }

  /// Normalises service fields loaded from disk / a backup. Unknown
  /// services with a valid https home become `custom`; anything else
  /// falls back to the Muse preset. Non-Muse accounts never carry
  /// quota or an auto-approve mode.
  pub fn normalize_service_fields(&mut self) {
    match normalize_service_id(Some(&self.service_id)) {
      Ok(sid) => self.service_id = sid,
      Err(_) => {
        if validate_home_url("custom", Some(&self.home_url)).is_ok() {
          self.service_id = "custom".into();
        } else {
          self.service_id = default_service_id();
          self.home_url = default_home_url();
        }
      }
    }
    match validate_home_url(&self.service_id, Some(&self.home_url)) {
      Ok(home) => self.home_url = home,
      Err(_) => {
        if self.service_id == "custom" {
          self.service_id = default_service_id();
        }
        self.home_url = service_preset_home_url(&self.service_id)
          .unwrap_or("https://muse.ai/")
          .to_string();
      }
    }
    if !self.is_muse() {
      self.quota_text = None;
      self.quota_percent = None;
      self.quota_detail = None;
      self.auto_approve = false;
      self.auto_approve_mode = "off".into();
    }
  }

  pub fn auto_approve_mode_effective(&self) -> &'static str {
    if !self.is_muse() {
      return "off";
    }
    match self.auto_approve_mode.as_str() {
      "filtered" => "filtered",
      "full" => "full",
      "off" => "off",
      _ => {
        if self.auto_approve {
          "filtered"
        } else {
          "off"
        }
      }
    }
  }

  pub fn auto_approve_on(&self) -> bool {
    self.auto_approve_mode_effective() != "off"
  }

  pub fn set_auto_approve_mode(&mut self, mode: &str) {
    // Auto-approve is a Muse-only feature; other services stay OFF
    // no matter what a stale store or backup claims.
    let mode = if self.is_muse() { mode } else { "off" };
    self.auto_approve_mode = match mode {
      "filtered" => "filtered".into(),
      "full" => "full".into(),
      _ => "off".into(),
    };
    self.auto_approve = self.auto_approve_mode != "off";
  }
}

fn default_unknown() -> String {
  "unknown".to_string()
}

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemberKey {
  pub kind: String,
  pub id: String,
}

impl MemberKey {
  pub fn key_id(&self) -> String {
    format!("{}:{}", self.kind, self.id)
  }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupSharedSkill {
  pub id: String,
  pub name: String,
  #[serde(default)]
  pub description: String,
  #[serde(default)]
  pub content: String,
  #[serde(default = "default_true")]
  pub enabled: bool,
  pub global_skill_id: Option<String>,
}

fn default_true() -> bool {
  true
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupMemberRole {
  pub member: MemberKey,
  pub role: String,
}

fn deserialize_null_default<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
  T: Default + Deserialize<'de>,
  D: serde::Deserializer<'de>,
{
  let opt = Option::deserialize(deserializer)?;
  Ok(opt.unwrap_or_default())
}

fn deserialize_thread_bindings<'de, D>(deserializer: D) -> Result<HashMap<String, String>, D::Error>
where
  D: serde::Deserializer<'de>,
{
  let val = Option::<serde_json::Value>::deserialize(deserializer)?;
  let mut map = HashMap::new();
  match val {
    Some(serde_json::Value::Object(obj)) => {
      for (k, v) in obj {
        if let Some(url) = v.as_str() {
          map.insert(k, url.to_string());
        } else if let Some(url) = v.get("threadUrl").and_then(|u| u.as_str()) {
          map.insert(k, url.to_string());
        }
      }
    }
    Some(serde_json::Value::Array(arr)) => {
      for item in arr {
        let Some(url) = item.get("threadUrl").and_then(|v| v.as_str()) else {
          continue;
        };
        if let Some(member) = item.get("member") {
          let kind = member.get("kind").and_then(|v| v.as_str()).unwrap_or("muse");
          if let Some(id) = member.get("id").and_then(|v| v.as_str()) {
            map.insert(format!("{kind}:{id}"), url.to_string());
          }
        }
      }
    }
    _ => {}
  }
  Ok(map)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupChatAttachment {
  #[serde(default)]
  pub id: String,
  #[serde(default)]
  pub name: String,
  #[serde(default)]
  pub mime_type: String,
  #[serde(default)]
  pub data_url: String,
  #[serde(default)]
  pub size_bytes: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupQuoteRef {
  #[serde(default)]
  pub message_id: String,
  #[serde(default)]
  pub sender_name: String,
  #[serde(default)]
  pub snippet: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupChatMessage {
  pub id: String,
  pub role: String,
  pub sender: Option<MemberKey>,
  pub sender_name: String,
  #[serde(default)]
  pub content: String,
  #[serde(default = "now_ms")]
  pub created_at_ms: i64,
  #[serde(default = "default_done")]
  pub status: String,
  #[serde(default)]
  pub targets: Vec<MemberKey>,
  pub error: Option<String>,
  pub stage_label: Option<String>,
  #[serde(default, deserialize_with = "deserialize_null_default")]
  pub hop_depth: i32,
  pub auto_routed_channel: Option<String>,
  #[serde(default, deserialize_with = "deserialize_null_default", skip_serializing_if = "Vec::is_empty")]
  pub attachments: Vec<GroupChatAttachment>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub quote: Option<GroupQuoteRef>,
}

fn default_done() -> String {
  "done".to_string()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupChatRecord {
  pub id: String,
  pub name: String,
  #[serde(default)]
  pub members: Vec<MemberKey>,
  #[serde(default = "now_ms")]
  pub created_at_ms: i64,
  #[serde(default)]
  pub messages: Vec<GroupChatMessage>,
  #[serde(default)]
  pub shared_context: String,
  #[serde(default)]
  pub shared_skills: Vec<GroupSharedSkill>,
  #[serde(default)]
  pub member_roles: Vec<GroupMemberRole>,
  #[serde(default = "default_parallel")]
  pub workflow_mode: String,
  #[serde(default = "default_hops")]
  pub max_relay_hops: i32,
  #[serde(default, deserialize_with = "deserialize_thread_bindings")]
  pub thread_bindings: HashMap<String, String>,
}

fn default_parallel() -> String {
  "parallel".to_string()
}
fn default_hops() -> i32 {
  2
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalAgentRecord {
  pub id: String,
  pub kind: String,
  pub name: String,
  #[serde(default = "now_ms")]
  pub created_at_ms: i64,
  pub base_url: Option<String>,
  pub api_key: Option<String>,
  pub model: Option<String>,
  pub command: Option<String>,
  #[serde(default)]
  pub args: Vec<String>,
  pub workdir: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillRecord {
  pub id: String,
  pub name: String,
  pub slug: String,
  #[serde(default)]
  pub description: String,
  #[serde(default)]
  pub category: String,
  #[serde(default)]
  pub content: String,
  #[serde(default = "default_true")]
  pub enabled: bool,
  #[serde(default = "default_global")]
  pub scope: String,
  pub source_path: Option<String>,
  pub plugin_id: Option<String>,
  #[serde(default = "now_ms")]
  pub updated_at_ms: i64,
}

fn default_global() -> String {
  "global".to_string()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginSlashCommand {
  pub command: String,
  pub title: String,
  #[serde(default)]
  pub description: String,
  pub template: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginWebhookAction {
  pub id: String,
  pub name: String,
  #[serde(default)]
  pub description: String,
  pub url: String,
  pub method: String,
  pub headers: Option<HashMap<String, String>>,
  pub body_template: Option<String>,
  pub insert_mode: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginBundledSkill {
  pub name: String,
  pub slug: Option<String>,
  #[serde(default)]
  pub description: String,
  pub category: Option<String>,
  pub content: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginRecord {
  pub id: String,
  pub name: String,
  pub version: String,
  #[serde(default)]
  pub description: String,
  #[serde(default)]
  pub author: String,
  #[serde(default)]
  pub builtin: bool,
  #[serde(default = "default_true")]
  pub enabled: bool,
  #[serde(default)]
  pub category: String,
  #[serde(default)]
  pub config: HashMap<String, serde_json::Value>,
  pub custom_css: Option<String>,
  pub slash_commands: Option<Vec<PluginSlashCommand>>,
  pub webhooks: Option<Vec<PluginWebhookAction>>,
  pub bundled_skills: Option<Vec<PluginBundledSkill>>,
  #[serde(default = "now_ms")]
  pub updated_at_ms: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickPromptRecord {
  pub id: String,
  pub label: String,
  pub content: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SiteAdapterConfig {
  pub id: String,
  pub name: String,
  #[serde(default)]
  pub host_patterns: Vec<String>,
  #[serde(default)]
  pub composer_selectors: Vec<String>,
  #[serde(default)]
  pub send_button_selectors: Vec<String>,
  #[serde(default)]
  pub stop_button_selectors: Vec<String>,
  #[serde(default)]
  pub message_list_selectors: Vec<String>,
  #[serde(default)]
  pub assistant_message_selectors: Vec<String>,
  #[serde(default)]
  pub new_chat_selectors: Vec<String>,
  pub new_chat_url: Option<String>,
  #[serde(default)]
  pub thread_url_patterns: Vec<String>,
  #[serde(default)]
  pub transient_status_words: Vec<String>,
  #[serde(default)]
  pub chat_api_patterns: Vec<String>,
  #[serde(default)]
  pub prefer_enter_submit: bool,
  #[serde(default)]
  pub async_agent: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SiteAdaptersSnapshot {
  pub adapters: Vec<SiteAdapterConfig>,
  pub has_overrides: bool,
  pub override_json: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebDavConfig {
  #[serde(default)]
  pub url: String,
  #[serde(default)]
  pub username: String,
  #[serde(default)]
  pub password: String,
  #[serde(default = "default_dav_file")]
  pub filename: String,
}

fn default_dav_file() -> String {
  "switchshelf-sync.musebackup".to_string()
}

impl Default for WebDavConfig {
  fn default() -> Self {
    Self {
      url: String::new(),
      username: String::new(),
      password: String::new(),
      filename: default_dav_file(),
    }
  }
}

pub fn generate_random_hex(byte_count: usize) -> String {
  use rand::RngCore;
  let mut buf = vec![0u8; byte_count];
  rand::rngs::OsRng.fill_bytes(&mut buf);
  buf.iter().map(|b| format!("{:02x}", b)).collect()
}

pub fn generate_relay_e2ee_key() -> String {
  use base64::Engine;
  use rand::RngCore;
  let mut buf = [0u8; 32];
  rand::rngs::OsRng.fill_bytes(&mut buf);
  base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(buf)
}

fn default_relay_port() -> u16 {
  17420
}
fn default_relay_token() -> String {
  generate_random_hex(16)
}
fn default_relay_room() -> String {
  generate_random_hex(12)
}
fn default_relay_key() -> String {
  generate_relay_e2ee_key()
}
fn default_mobile_base_url() -> String {
  "https://fallahibagaskara.github.io/switchshelf/mobile/".to_string()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayConfig {
  #[serde(default)]
  pub enabled: bool,
  #[serde(default = "default_relay_port")]
  pub port: u16,
  #[serde(default = "default_relay_token")]
  pub token: String,
  #[serde(default)]
  pub relay_url: String,
  #[serde(default = "default_relay_room")]
  pub room_id: String,
  #[serde(default = "default_relay_key")]
  pub e2ee_key: String,
  #[serde(default = "default_mobile_base_url")]
  pub mobile_base_url: String,
}

impl Default for RelayConfig {
  fn default() -> Self {
    Self {
      enabled: false,
      port: default_relay_port(),
      token: default_relay_token(),
      relay_url: String::new(),
      room_id: default_relay_room(),
      e2ee_key: default_relay_key(),
      mobile_base_url: default_mobile_base_url(),
    }
  }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayState {
  pub running: bool,
  pub port: u16,
  pub lan_urls: Vec<String>,
  pub pair_url: Option<String>,
  pub remote_connected: bool,
  pub remote_pair_url: Option<String>,
  pub last_client_at_ms: Option<i64>,
  pub connected_peers: usize,
  pub error: Option<String>,
}

impl RelayState {
  pub fn idle(port: u16) -> Self {
    Self {
      running: false,
      port,
      lan_urls: Vec::new(),
      pair_url: None,
      remote_connected: false,
      remote_pair_url: None,
      last_client_at_ms: None,
      connected_peers: 0,
      error: None,
    }
  }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowBounds {
  pub x: i32,
  pub y: i32,
  pub width: u32,
  pub height: u32,
  #[serde(default)]
  pub maximized: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
  #[serde(default = "default_system")]
  pub theme: String,
  #[serde(default = "default_true")]
  pub minimize_to_tray: bool,
  #[serde(default = "default_shortcut")]
  pub global_shortcut: String,
  #[serde(default)]
  pub auto_approve: bool,
  #[serde(default)]
  pub isolate_same_proxy_keep_alive: bool,
  #[serde(default = "default_warm_limit")]
  pub same_proxy_warm_limit: i32,
  #[serde(default = "default_true")]
  pub pause_background_connections: bool,
  #[serde(default = "default_true")]
  pub desktop_notifications: bool,
  #[serde(default = "default_sync_mins")]
  pub silent_sync_interval_mins: i32,
  #[serde(default)]
  pub skills_watch_dir: String,
  #[serde(default)]
  pub download_dir: String,
  #[serde(default)]
  pub webdav: WebDavConfig,
  #[serde(default = "default_true")]
  pub auto_check_updates: bool,
  #[serde(default)]
  pub relay: RelayConfig,
  /// Desktop global proxy (Windows/Linux): accounts with their own
  /// proxy keep it, blank-proxy accounts inherit this, None =
  /// direct/system. Local-only — BackupPayload carries no settings,
  /// so it is excluded from backup/sync/export by construction.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub global_proxy_url: Option<String>,
  #[serde(default)]
  pub window_bounds: Option<WindowBounds>,
}

fn default_system() -> String {
  "system".to_string()
}
fn default_shortcut() -> String {
  "CommandOrControl+Shift+M".to_string()
}
fn default_warm_limit() -> i32 {
  2
}
fn default_sync_mins() -> i32 {
  15
}

impl Default for AppSettings {
  fn default() -> Self {
    Self {
      theme: default_system(),
      minimize_to_tray: true,
      global_shortcut: default_shortcut(),
      auto_approve: false,
      isolate_same_proxy_keep_alive: false,
      same_proxy_warm_limit: 2,
      pause_background_connections: true,
      desktop_notifications: true,
      silent_sync_interval_mins: 15,
      skills_watch_dir: String::new(),
      download_dir: String::new(),
      webdav: WebDavConfig::default(),
      auto_check_updates: true,
      relay: RelayConfig::default(),
      global_proxy_url: None,
      window_bounds: None,
    }
  }
}

/// Effective proxy for an account: its own if set, else the desktop
/// global proxy if set, else None (direct/system). Account wins.
/// Returns (url, source) with source "account" | "global".
pub fn effective_proxy(
  account_proxy_url: Option<&str>,
  global_proxy_url: Option<&str>,
) -> Option<(String, &'static str)> {
  if let Some(own) = account_proxy_url.map(str::trim).filter(|s| !s.is_empty()) {
    return Some((own.to_string(), "account"));
  }
  if let Some(global) = global_proxy_url.map(str::trim).filter(|s| !s.is_empty()) {
    return Some((global.to_string(), "global"));
  }
  None
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateState {
  pub status: String,
  pub current_version: String,
  pub latest_version: Option<String>,
  pub has_update: bool,
  pub release_title: Option<String>,
  pub release_notes: Option<String>,
  pub release_url: Option<String>,
  pub download_url: Option<String>,
  pub asset_name: Option<String>,
  pub asset_size: Option<i64>,
  #[serde(default)]
  pub asset_sha256: Option<String>,
  pub published_at: Option<String>,
  pub checked_at_ms: Option<i64>,
  pub progress: f64,
  pub message: Option<String>,
}

impl UpdateState {
  pub fn initial(ver: &str) -> Self {
    Self {
      status: "idle".to_string(),
      current_version: ver.to_string(),
      latest_version: None,
      has_update: false,
      release_title: None,
      release_notes: None,
      release_url: None,
      download_url: None,
      asset_name: None,
      asset_size: None,
      asset_sha256: None,
      published_at: None,
      checked_at_ms: None,
      progress: 0.0,
      message: None,
    }
  }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CookieSpec {
  pub name: String,
  pub value: String,
  pub domain: String,
  pub path: String,
  pub secure: bool,
  pub http_only: bool,
  pub same_site: Option<String>,
  pub expiration_date: Option<f64>,
  pub host_only: Option<bool>,
  pub session: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountPageError {
  pub account_id: String,
  pub message: String,
}

/// Live per-account proxy state for the card/sub-bar badge; `label`
/// is scheme://host:port, never credentials. Mirrors macOS Models.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountProxyState {
  pub account_id: String,
  pub state: String,
  /// "account" (own proxy) | "global" (inherited desktop global).
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub source: Option<String>,
  pub label: String,
  pub exit_ip: Option<String>,
  pub message: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountBotState {
  pub account_id: String,
  pub status: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub auto_approve_count: Option<u32>,
}

/// One auto-approved click for the audit log: time + account + button
/// label only, never the approval card's text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoApproveLogEntry {
  pub id: String,
  pub account_id: String,
  pub alias: String,
  pub at_ms: i64,
  pub label: String,
  /// "filtered" | "full" — which mode clicked. Absent in old entries.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub mode: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadItemRecord {
  pub id: String,
  pub filename: String,
  pub path: String,
  pub received_bytes: i64,
  pub total_bytes: i64,
  pub status: String,
  pub error: Option<String>,
  pub updated_at_ms: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuseAccountDayUsage {
  pub account_id: String,
  #[serde(default)]
  pub alias: String,
  #[serde(default)]
  pub turns: u64,
  #[serde(default)]
  pub estimated_input_tokens: u64,
  #[serde(default)]
  pub estimated_output_tokens: u64,
  #[serde(default)]
  pub quota_delta_percent: i64,
  #[serde(default)]
  pub last_seen_used_percent: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ByokModelDayUsage {
  pub source: String,
  pub provider_id: String,
  #[serde(default)]
  pub provider_name: String,
  #[serde(default)]
  pub model: String,
  #[serde(default)]
  pub requests: u64,
  #[serde(default)]
  pub input_tokens: u64,
  #[serde(default)]
  pub output_tokens: u64,
  #[serde(default)]
  pub total_tokens: u64,
  #[serde(default)]
  pub exact_requests: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageDayBucket {
  pub date: String,
  #[serde(default)]
  pub muse_accounts: HashMap<String, MuseAccountDayUsage>,
  #[serde(default)]
  pub byok_models: HashMap<String, ByokModelDayUsage>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageHourBucket {
  pub hour_start_ms: i64,
  #[serde(default)]
  pub muse_accounts: HashMap<String, MuseAccountDayUsage>,
  #[serde(default)]
  pub byok_models: HashMap<String, ByokModelDayUsage>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageLedger {
  #[serde(default = "default_backup_version")]
  pub version: i32,
  #[serde(default = "now_ms")]
  pub updated_at_ms: i64,
  #[serde(default)]
  pub days: Vec<UsageDayBucket>,
  #[serde(default)]
  pub hours: Vec<UsageHourBucket>,
}

impl Default for UsageLedger {
  fn default() -> Self {
    Self {
      version: 1,
      updated_at_ms: now_ms(),
      days: Vec::new(),
      hours: Vec::new(),
    }
  }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuseStoreFile {
  #[serde(default = "default_store_ver")]
  pub version: i32,
  #[serde(default)]
  pub accounts: Vec<MuseAccountRecord>,
  pub last_active_account_id: Option<String>,
  #[serde(default)]
  pub group_chats: Vec<GroupChatRecord>,
  #[serde(default)]
  pub external_agents: Vec<ExternalAgentRecord>,
  #[serde(default)]
  pub skills: Vec<SkillRecord>,
  #[serde(default)]
  pub plugins: Vec<PluginRecord>,
  #[serde(default = "default_quick_prompts")]
  pub quick_prompts: Vec<QuickPromptRecord>,
  #[serde(default)]
  pub site_adapter_overrides: Vec<SiteAdapterConfig>,
  #[serde(default)]
  pub settings: AppSettings,
  /// Audit log of auto-approved clicks (newest last, capped). Local
  /// only: not part of any backup/sync payload.
  #[serde(default)]
  pub auto_approve_log: Vec<AutoApproveLogEntry>,
}

fn default_store_ver() -> i32 {
  3
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagerSnapshot {
  pub platform: String,
  pub app_version: String,
  pub active_section: String,
  pub accounts: Vec<MuseAccountRecord>,
  pub active_account_id: Option<String>,
  pub warm_account_ids: Vec<String>,
  pub account_errors: Vec<AccountPageError>,
  pub account_bot_states: Vec<AccountBotState>,
  pub proxy_states: Vec<AccountProxyState>,
  pub syncing_account_ids: Vec<String>,
  pub group_chats: Vec<GroupChatRecord>,
  pub active_group_id: Option<String>,
  pub external_agents: Vec<ExternalAgentRecord>,
  #[serde(default)]
  pub usage_ledger: Option<UsageLedger>,
  pub skills: Vec<SkillRecord>,
  pub plugins: Vec<PluginRecord>,
  pub quick_prompts: Vec<QuickPromptRecord>,
  pub site_adapters: SiteAdaptersSnapshot,
  pub settings: AppSettings,
  pub global_shortcut_active: bool,
  pub global_shortcut_error: Option<String>,
  pub notice: Option<String>,
  pub user_data_dir: String,
  pub skills_dir: String,
  pub update_state: UpdateState,
  pub downloads: Vec<DownloadItemRecord>,
  pub relay_state: RelayState,
  pub auto_approve_log: Vec<AutoApproveLogEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyTestResult {
  pub ok: bool,
  pub status_code: Option<i32>,
  pub latency_ms: i64,
  pub message: String,
  /// Exit IP seen through the tested proxy chain. None when no proxy was
  /// configured (the lookup does not run then) or when it failed; the
  /// failure lands in `exit_ip_error` and is never masked by a direct
  /// lookup, which would report the machine's real IP instead.
  #[serde(default)]
  pub exit_ip: Option<String>,
  /// Two-letter country code for the exit IP, when the endpoint gives one.
  #[serde(default)]
  pub exit_country: Option<String>,
  /// Why the exit IP lookup failed, with proxy credentials redacted.
  /// `ok` keeps describing muse.ai connectivity only.
  #[serde(default)]
  pub exit_ip_error: Option<String>,
}

fn default_backup_version() -> i32 {
  1
}
fn default_backup_kdf() -> String {
  "pbkdf2-sha256".to_string()
}
fn default_backup_iterations() -> u32 {
  120_000
}
fn default_backup_cipher() -> String {
  "AES-256-GCM".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupPayload {
  #[serde(default = "default_backup_version")]
  pub version: i32,
  #[serde(default = "now_ms")]
  pub exported_at_ms: i64,
  #[serde(default)]
  pub accounts: Vec<MuseAccountRecord>,
  #[serde(default)]
  pub account_cookies: HashMap<String, Vec<CookieSpec>>,
  #[serde(default)]
  pub group_chats: Vec<GroupChatRecord>,
  #[serde(default)]
  pub external_agents: Vec<ExternalAgentRecord>,
  #[serde(default)]
  pub quick_prompts: Vec<QuickPromptRecord>,
  #[serde(default)]
  pub skills: Vec<SkillRecord>,
  #[serde(default)]
  pub plugins: Vec<PluginRecord>,
  #[serde(default)]
  pub site_adapter_overrides: Vec<SiteAdapterConfig>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSummary {
  #[serde(default)]
  pub account_count: usize,
  #[serde(default)]
  pub cookie_account_count: usize,
  #[serde(default)]
  pub group_count: usize,
  #[serde(default)]
  pub skill_count: usize,
  #[serde(default)]
  pub plugin_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupEnvelope {
  pub format: String,
  #[serde(default = "default_backup_version")]
  pub version: i32,
  #[serde(default = "default_backup_kdf")]
  pub kdf: String,
  #[serde(default = "default_backup_iterations")]
  pub iterations: u32,
  #[serde(default = "default_backup_cipher")]
  pub cipher: String,
  pub salt: String,
  pub iv: String,
  pub tag: String,
  pub ciphertext: String,
  #[serde(default = "now_ms", alias = "createdAtMs")]
  pub exported_at_ms: i64,
  #[serde(default)]
  pub summary: BackupSummary,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncImportSummary {
  pub added_accounts: usize,
  pub updated_accounts: usize,
  pub imported_cookie_accounts: usize,
  pub merged_groups: usize,
  pub merged_external_agents: usize,
  pub merged_skills: usize,
  pub merged_plugins: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebDavTestResult {
  pub ok: bool,
  pub status_code: Option<i32>,
  pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebDavPushResult {
  pub ok: bool,
  pub remote_url: String,
  pub account_count: usize,
  pub size_bytes: usize,
}

pub fn default_quick_prompts() -> Vec<QuickPromptRecord> {
  vec![
    QuickPromptRecord {
      id: "qp-summary".into(),
      label: "总结要点".into(),
      content: "请将上述内容提炼为 3~5 条核心结论，并列出下一步行动项：".into(),
    },
    QuickPromptRecord {
      id: "qp-verify".into(),
      label: "核查来源".into(),
      content: "请逐条核查上述结论中的关键事实与数据来源，标出不确定项：".into(),
    },
    QuickPromptRecord {
      id: "qp-table".into(),
      label: "转成表格".into(),
      content: "请把上述信息整理为结构化 Markdown 对比表格，突出差异与结论：".into(),
    },
    QuickPromptRecord {
      id: "qp-continue".into(),
      label: "继续深入".into(),
      content: "请顺着当前思路继续展开细节，补充可执行方案与潜在风险：".into(),
    },
  ]
}

pub fn default_skills(ts: i64) -> Vec<SkillRecord> {
  vec![
    SkillRecord {
      id: "skill-research-brief".into(),
      name: "深度调研简报".into(),
      slug: "research-brief".into(),
      description: "先给结论，再按事实、数据来源、竞品对比、风险与建议分节输出。".into(),
      category: "调研分析".into(),
      content: "# 深度调研简报规范\n- 开篇先给出 3 句以内的核心结论。\n- 区分【已核实事实】与【合理推断】，关键结论标注来源或依据。\n- 至少列出 2 条反面观点或潜在风险。\n- 结尾附带可执行的下一步行动清单。".into(),
      enabled: true,
      scope: "global".into(),
      source_path: None,
      plugin_id: None,
      updated_at_ms: ts,
    },
    SkillRecord {
      id: "skill-code-reviewer".into(),
      name: "严格代码评审".into(),
      slug: "code-reviewer".into(),
      description: "按 P0/P1/P2 优先级定位安全漏洞、并发竞态与边界缺陷并给出最小修复补丁。".into(),
      category: "研发工程".into(),
      content: "# 严格代码评审清单\n- 按 P0（阻断/安全）、P1（逻辑缺陷/性能）、P2（可维护性）分级。\n- 重点核查空值边界、并发锁、鉴权越权、错误吞没与资源泄漏。\n- 每条问题给出具体代码位置与最小可行修复方案。".into(),
      enabled: true,
      scope: "global".into(),
      source_path: None,
      plugin_id: None,
      updated_at_ms: ts,
    },
    SkillRecord {
      id: "skill-concise-cn".into(),
      name: "精炼中文表达".into(),
      slug: "concise-cn".into(),
      description: "去除空话与客套，直击要点，优先使用短句与结构化列表。".into(),
      category: "写作排版".into(),
      content: "# 精炼表达约束\n- 禁止开场寒暄和复述问题。\n- 优先用编号列表与 Markdown 表格表达复杂信息。\n- 若问题存在关键前提缺失，先给最优默认答案，再补充 1~2 个澄清问题。".into(),
      enabled: true,
      scope: "global".into(),
      source_path: None,
      plugin_id: None,
      updated_at_ms: ts,
    },
  ]
}

pub fn default_builtin_plugins(ts: i64) -> Vec<PluginRecord> {
  let mut p1_cfg = HashMap::new();
  p1_cfg.insert("preferSingleAllow".into(), serde_json::json!(true));
  p1_cfg.insert("cooldownMs".into(), serde_json::json!(4000));
  p1_cfg.insert("extraDangerKeywords".into(), serde_json::json!(""));

  let mut p2_cfg = HashMap::new();
  p2_cfg.insert("triggerPrefix".into(), serde_json::json!("/"));

  let mut p3_cfg = HashMap::new();
  p3_cfg.insert("includeTimestamp".into(), serde_json::json!(true));

  let mut p4_cfg = HashMap::new();
  p4_cfg.insert("wideChat".into(), serde_json::json!(true));

  let mut p5_cfg = HashMap::new();
  p5_cfg.insert("intervalMins".into(), serde_json::json!(15));
  p5_cfg.insert("isolateSameProxy".into(), serde_json::json!(false));

  vec![
    PluginRecord {
      id: "builtin-auto-approve".into(),
      name: "Muse 自动授权确认守护".into(),
      version: "1.0.0".into(),
      description: "Per-account opt-in (off by default): choose Filtered or Full in an account's settings and only that account auto-clicks one-time tool Allow buttons. Filtered keeps payment, sending mail/messages to people, pure deletes, passwords and anything ambiguous manual; Full allows every standard one-time Allow card. Always allow is never clicked in either mode. This plugin toggle does not enable it; it only carries the cooldown / extra danger-word config.".into(),
      author: "SwitchShelf".into(),
      builtin: true,
      enabled: false,
      category: "automation".into(),
      config: p1_cfg,
      custom_css: None,
      slash_commands: None,
      webhooks: None,
      bundled_skills: None,
      updated_at_ms: ts,
    },
    PluginRecord {
      id: "builtin-quick-skill-palette".into(),
      name: "页内 Skill 快捷指令 (/slash)".into(),
      version: "1.0.0".into(),
      description: "在 Muse 对话框中输入 / 触发全局 Skill 与插件快捷指令补全，一键展开技能模板，并支持顶栏快捷注入。".into(),
      author: "SwitchShelf".into(),
      builtin: true,
      enabled: true,
      category: "prompt".into(),
      config: p2_cfg,
      custom_css: None,
      slash_commands: Some(vec![
        PluginSlashCommand {
          command: "summary".into(),
          title: "总结要点".into(),
          description: "将当前内容提炼为 3-5 条核心结论".into(),
          template: "请将以下内容提炼为 3~5 条核心结论，并列出待办事项：\n\n{{input}}".into(),
        },
        PluginSlashCommand {
          command: "translate".into(),
          title: "中英互译（信达雅）".into(),
          description: "自动识别语言并给出自然流畅的译文".into(),
          template: "请将以下内容自然流畅地翻译（中文翻英文，其他语言翻简体中文），保留术语准确性：\n\n{{input}}".into(),
        },
      ]),
      webhooks: None,
      bundled_skills: None,
      updated_at_ms: ts,
    },
    PluginRecord {
      id: "builtin-conversation-exporter".into(),
      name: "Muse 对话导出 Markdown".into(),
      version: "1.0.0".into(),
      description: "一键提取当前 Muse 会话的完整消息记录，导出为结构化 Markdown 文件。".into(),
      author: "SwitchShelf".into(),
      builtin: true,
      enabled: true,
      category: "automation".into(),
      config: p3_cfg,
      custom_css: None,
      slash_commands: None,
      webhooks: None,
      bundled_skills: None,
      updated_at_ms: ts,
    },
    PluginRecord {
      id: "builtin-custom-theme-css".into(),
      name: "Muse 页面布局与样式增强".into(),
      version: "1.0.0".into(),
      description: "向 Muse 页面安全注入自定义 CSS（如宽屏对话、紧凑排版、隐藏冗余横幅等）。".into(),
      author: "SwitchShelf".into(),
      builtin: true,
      enabled: false,
      category: "ui".into(),
      config: p4_cfg,
      custom_css: Some("/* Muse 宽屏阅读增强 */\nmain [class*='max-w-'] { max-width: 1080px !important; }".into()),
      slash_commands: None,
      webhooks: None,
      bundled_skills: None,
      updated_at_ms: ts,
    },
    PluginRecord {
      id: "builtin-quota-keepalive".into(),
      name: "后台保活与额度自动巡检".into(),
      version: "1.0.0".into(),
      description: "定时检测已登录 Muse 账号的会话有效性与订阅/额外额度，支持后台预热秒切与可选同代理隔离。".into(),
      author: "SwitchShelf".into(),
      builtin: true,
      enabled: true,
      category: "automation".into(),
      config: p5_cfg,
      custom_css: None,
      slash_commands: None,
      webhooks: None,
      bundled_skills: None,
      updated_at_ms: ts,
    },
  ]
}

pub fn ensure_builtin_plugins(existing: Vec<PluginRecord>) -> Vec<PluginRecord> {
  let defaults = default_builtin_plugins(now_ms());
  let mut by_id: HashMap<String, PluginRecord> = HashMap::new();
  for p in &existing {
    by_id.insert(p.id.clone(), p.clone());
  }
  let mut out = Vec::new();
  for def in defaults {
    if let Some(mut prev) = by_id.remove(&def.id) {
      prev.builtin = true;
      prev.author = def.author.clone();
      for (k, v) in def.config {
        prev.config.entry(k).or_insert(v);
      }
      out.push(prev);
    } else {
      out.push(def);
    }
  }
  for custom in existing {
    if !custom.builtin {
      out.push(custom);
    }
  }
  out
}

pub fn builtin_site_adapters() -> Vec<SiteAdapterConfig> {
  let sv = |items: &[&str]| items.iter().map(|s| (*s).to_string()).collect::<Vec<_>>();
  vec![
    SiteAdapterConfig {
      id: "muse".into(),
      name: "Muse · Meta".into(),
      host_patterns: sv(&["muse.ai", "*.muse.ai"]),
      composer_selectors: sv(&["textarea[placeholder*=\"消息\"]", "textarea[placeholder*=\"訊息\"]", "textarea[placeholder*=\"Message\" i]", "textarea"]),
      send_button_selectors: sv(&["button[aria-label*=\"发送\"]", "button[title*=\"发送\"]", "button[aria-label*=\"傳送\"]", "button[title*=\"傳送\"]", "button[aria-label*=\"送出\"]", "button[title*=\"送出\"]", "button[aria-label*=\"發送\"]", "button[title*=\"發送\"]", "button[aria-label*=\"Send\" i]", "button[title*=\"Send\" i]", "button[type=\"submit\"]"]),
      stop_button_selectors: sv(&["button[aria-label*=\"停止\"]", "button[aria-label*=\"Stop\" i]", "button[data-testid*=\"stop\" i]"]),
      message_list_selectors: sv(&["[data-testid=\"message-list\"]"]),
      assistant_message_selectors: sv(&["[data-message-author-role=\"assistant\"]", "[data-testid*=\"assistant\" i]"]),
      new_chat_selectors: sv(&["button[aria-label*=\"新对话\"]", "button[aria-label*=\"新對話\"]", "button[aria-label*=\"开始旁聊\"]", "button[aria-label*=\"開始旁聊\"]", "button[aria-label*=\"发起旁聊\"]", "button[aria-label*=\"發起旁聊\"]", "button[aria-label*=\"新建旁聊\"]", "button[aria-label*=\"建立旁聊\"]", "button[aria-label*=\"新增旁聊\"]", "button[aria-label*=\"開啟旁聊\"]", "button[aria-label*=\"New side chat\" i]", "button[aria-label*=\"New chat\" i]", "a[aria-label*=\"新對話\"]", "a[aria-label*=\"New chat\" i]", "button[aria-label*=\"新副聊天室\"]", "button[aria-label*=\"新增副聊天室\"]", "button[aria-label*=\"建立副聊天室\"]", "button[aria-label*=\"開始副聊天室\"]", "button[aria-label*=\"開啟副聊天室\"]", "button[title*=\"新副聊天室\"]", "button[title*=\"建立副聊天室\"]", "a[aria-label*=\"新副聊天室\"]", "a[aria-label*=\"建立副聊天室\"]"]),
      new_chat_url: Some("https://muse.ai/".into()),
      thread_url_patterns: sv(&["/c/", "/chat/", "/thread/", "/s/"]),
      transient_status_words: sv(&[
        "正在预热", "预热中", "空闲中", "已连接", "连接中", "正在连接", "仍在发送中", "发送中", "仍在傳送中", "傳送中", "送出中", "正在傳送", "正在送出", "正在發送", "仍在發送中",
        "努力工作中", "工作中", "努力思考中", "检索中", "正在检索", "正在回复", "回复中",
        "正在分析", "分析中", "正在查询", "查询中", "正在处理", "处理中", "正在生成", "生成中",
        "正在准备", "准备中", "搜索中", "正在搜索", "正在搜索网页", "正在联网搜索",
        "Researching channels", "Researching", "Searching", "加载中", "待命中",
      ]),
      chat_api_patterns: sv(&["/api/", "/events", "/chat", "/view"]),
      prefer_enter_submit: false,
      async_agent: true,
    },
    SiteAdapterConfig {
      id: "generic".into(),
      name: "通用适配兜底".into(),
      host_patterns: sv(&["*"]),
      composer_selectors: sv(&["textarea", "[contenteditable=\"true\"]", "[role=\"textbox\"]"]),
      send_button_selectors: sv(&["button[data-testid*=\"send\" i]", "button[aria-label*=\"Send\" i]", "button[aria-label*=\"发送\"]", "button[aria-label*=\"傳送\"]", "button[aria-label*=\"送出\"]", "button[aria-label*=\"發送\"]", "button[type=\"submit\"]"]),
      stop_button_selectors: sv(&["button[aria-label*=\"Stop\" i]", "button[aria-label*=\"停止\"]", "button[data-testid*=\"stop\" i]", "[aria-busy=\"true\"]"]),
      message_list_selectors: sv(&["[data-testid=\"message-list\"]", "[data-testid*=\"chat-messages\" i]"]),
      assistant_message_selectors: sv(&["[data-message-author-role=\"assistant\"]", "[data-role=\"assistant\"]"]),
      new_chat_selectors: sv(&["button[aria-label*=\"New chat\" i]", "button[aria-label*=\"新对话\"]", "button[aria-label*=\"新對話\"]", "button[aria-label*=\"New side chat\" i]", "button[aria-label*=\"新副聊天室\"]", "button[aria-label*=\"建立副聊天室\"]", "a[aria-label*=\"新副聊天室\"]"]),
      new_chat_url: None,
      thread_url_patterns: sv(&["/c/", "/chat/", "/app/", "/s/", "cid="]),
      transient_status_words: vec![],
      chat_api_patterns: sv(&["/api/", "/chat", "/conversation", "/completion", "/stream"]),
      prefer_enter_submit: false,
      async_agent: false,
    },
  ]
}

pub fn merge_site_adapters(overrides: &[SiteAdapterConfig]) -> Vec<SiteAdapterConfig> {
  let mut result = builtin_site_adapters();
  for ov in overrides {
    if let Some(idx) = result.iter().position(|a| a.id == ov.id) {
      result[idx] = ov.clone();
    } else if let Some(g_idx) = result.iter().position(|a| a.id == "generic") {
      result.insert(g_idx, ov.clone());
    } else {
      result.push(ov.clone());
    }
  }
  result
}

pub fn resolve_adapter_for_host(overrides: &[SiteAdapterConfig], host: &str) -> SiteAdapterConfig {
  let h = host.trim().to_lowercase();
  let adapters = merge_site_adapters(overrides);
  for a in &adapters {
    if a.id == "generic" {
      continue;
    }
    for pat in &a.host_patterns {
      let p = pat.trim().to_lowercase();
      if p == "*" {
        return a.clone();
      }
      if let Some(suf) = p.strip_prefix("*.") {
        if h == suf || h.ends_with(&format!(".{suf}")) {
          return a.clone();
        }
      } else if h == p {
        return a.clone();
      }
    }
  }
  adapters
    .into_iter()
    .find(|a| a.id == "generic")
    .unwrap_or_else(|| builtin_site_adapters().remove(1))
}

pub fn create_default_store() -> MuseStoreFile {
  let ts = now_ms();
  MuseStoreFile {
    version: 3,
    accounts: vec![],
    last_active_account_id: None,
    group_chats: vec![],
    external_agents: vec![],
    skills: default_skills(ts),
    plugins: default_builtin_plugins(ts),
    quick_prompts: default_quick_prompts(),
    site_adapter_overrides: vec![],
    settings: AppSettings::default(),
    auto_approve_log: vec![],
  }
}

pub fn load_store(path: &Path) -> MuseStoreFile {
  let Ok(raw) = fs::read_to_string(path) else {
    return create_default_store();
  };
  let Ok(mut parsed) = serde_json::from_str::<MuseStoreFile>(&raw) else {
    return create_default_store();
  };
  parsed.plugins = ensure_builtin_plugins(parsed.plugins);
  if parsed.skills.is_empty() {
    parsed.skills = default_skills(now_ms());
  }
  if parsed.quick_prompts.is_empty() {
    parsed.quick_prompts = default_quick_prompts();
  }
  // v1.7.6: auto-approve is per-account opt-in only; the retired global
  // switch enables nothing. Plugin config still applies to marked
  // accounts.
  parsed.settings.auto_approve = false;
  // Normalise per-account modes (legacy ON -> Filtered) and keep the
  // boolean mirror in sync.
  for acc in &mut parsed.accounts {
    acc.normalize_service_fields();
    let mode = acc.auto_approve_mode_effective().to_string();
    acc.set_auto_approve_mode(&mode);
  }
  // SwitchShelf rebrand: an untouched legacy mobile base URL moves to
  // the new Pages site; a user-customised one is left alone.
  if parsed.settings.relay.mobile_base_url.trim()
    == "https://fallahibagaskara.github.io/muse-switcher/mobile/"
  {
    parsed.settings.relay.mobile_base_url = default_mobile_base_url();
  }
  if let Some(pl) = parsed.plugins.iter_mut().find(|p| p.id == "builtin-auto-approve") {
    pl.enabled = false;
  }
  parsed
}

pub fn save_store_atomic(store: &MuseStoreFile, path: &Path) {
  if let Some(dir) = path.parent() {
    let _ = fs::create_dir_all(dir);
  }
  let Ok(json) = serde_json::to_string_pretty(store) else {
    return;
  };
  let tmp = path.with_extension(format!("tmp.{}", uuid::Uuid::new_v4()));
  if fs::write(&tmp, json).is_ok() {
    if fs::rename(&tmp, path).is_err() {
      let _ = fs::copy(&tmp, path);
      let _ = fs::remove_file(&tmp);
    }
  }
}

#[cfg(test)]
mod service_contract_tests {
  use super::*;

  fn nav(service: &str, home: &str, url: &str) -> bool {
    is_navigation_allowed(service, home, &url::Url::parse(url).unwrap())
  }

  #[test]
  fn legacy_account_json_defaults_to_muse() {
    let acc: MuseAccountRecord = serde_json::from_str(
      r#"{"id":"a1","alias":"Old","email":null,"displayName":null,"proxyUrl":null,
          "timezone":null,"avatarUrl":null,"quotaText":null,"quotaPercent":null,
          "quotaDetail":null,"cookieExpiresAtMs":null,"lastSyncedAtMs":null}"#,
    )
    .unwrap();
    assert_eq!(acc.service_id, "muse");
    assert_eq!(acc.home_url, "https://muse.ai/");
    assert!(acc.is_muse());
  }

  #[test]
  fn preset_homes_and_validation() {
    for (sid, home) in [
      ("muse", "https://muse.ai/"),
      ("claude", "https://claude.ai/"),
      ("chatgpt", "https://chatgpt.com/"),
      ("gemini", "https://gemini.google.com/"),
      ("deepseek", "https://chat.deepseek.com/"),
      ("instagram", "https://www.instagram.com/"),
      ("tiktok", "https://www.tiktok.com/"),
      ("x", "https://x.com/"),
      ("threads", "https://www.threads.net/"),
      ("facebook", "https://www.facebook.com/"),
      ("google", "https://myaccount.google.com/"),
    ] {
      assert_eq!(validate_home_url(sid, None).unwrap(), home, "{sid}");
      assert_eq!(validate_home_url(sid, Some(home)).unwrap(), home, "{sid}");
    }
    // Bare preset hosts from the contract are accepted too.
    assert!(validate_home_url("instagram", Some("https://instagram.com/")).is_ok());
    assert!(validate_home_url("threads", Some("https://threads.net/")).is_ok());
    // A preset may not point at another service's host.
    assert!(validate_home_url("claude", Some("https://chatgpt.com/")).is_err());
    assert!(validate_home_url("claude", Some("https://claude.ai.evil.example/")).is_err());
    // Custom requires explicit https without embedded credentials.
    assert!(validate_home_url("custom", None).is_err());
    assert!(validate_home_url("custom", Some("http://example.com/")).is_err());
    assert!(validate_home_url("custom", Some("https://user:pass@example.com/")).is_err());
    assert_eq!(
      validate_home_url("custom", Some("https://app.example.com/home#frag")).unwrap(),
      "https://app.example.com/home"
    );
    assert!(normalize_service_id(Some("myspace")).is_err());
    assert_eq!(normalize_service_id(None).unwrap(), "muse");
  }

  #[test]
  fn navigation_allows_preset_and_auth_only() {
    assert!(nav("claude", "https://claude.ai/", "https://claude.ai/chat/1"));
    assert!(nav("claude", "https://claude.ai/", "https://accounts.google.com/signin"));
    assert!(nav("claude", "https://claude.ai/", "https://appleid.apple.com/auth"));
    assert!(!nav("claude", "https://claude.ai/", "https://chatgpt.com/"));
    assert!(!nav("claude", "https://claude.ai/", "https://claude.ai.evil.example/"));
    assert!(!nav("claude", "https://claude.ai/", "http://claude.ai/"));
    assert!(nav("gemini", "https://gemini.google.com/", "https://accounts.google.com/"));
    assert!(!nav("gemini", "https://gemini.google.com/", "https://mail.google.com/"));
    assert!(nav("google", "https://myaccount.google.com/", "https://myaccount.google.com/"));
    assert!(!nav("google", "https://myaccount.google.com/", "https://drive.google.com/"));
    assert!(nav("custom", "https://app.example.com/", "https://app.example.com/x"));
    assert!(nav("custom", "https://app.example.com/", "https://auth.app.example.com/x"));
    assert!(!nav("custom", "https://app.example.com/", "https://other.example.com/x"));
    assert!(nav("muse", "https://muse.ai/", "https://accountscenter.meta.com/"));
  }

  #[test]
  fn cookie_domains_are_service_scoped() {
    assert!(is_cookie_domain_allowed("claude", "https://claude.ai/", ".claude.ai"));
    assert!(!is_cookie_domain_allowed("claude", "https://claude.ai/", ".chatgpt.com"));
    assert!(is_cookie_domain_allowed("gemini", "https://gemini.google.com/", ".google.com"));
    assert!(is_cookie_domain_allowed("custom", "https://app.example.com/", ".example.com"));
    assert!(!is_cookie_domain_allowed("custom", "https://app.example.com/", ".com"));
  }

  #[test]
  fn non_muse_accounts_never_auto_approve_or_carry_quota() {
    let mut acc: MuseAccountRecord = serde_json::from_str(
      r#"{"id":"a2","alias":"IG","serviceId":"instagram","homeUrl":"https://www.instagram.com/",
          "email":null,"displayName":null,"proxyUrl":"socks5://127.0.0.1:1080",
          "timezone":null,"avatarUrl":null,"quotaText":"x","quotaPercent":50,
          "quotaDetail":null,"cookieExpiresAtMs":null,"lastSyncedAtMs":null,
          "autoApprove":true,"autoApproveMode":"full"}"#,
    )
    .unwrap();
    acc.normalize_service_fields();
    assert!(!acc.auto_approve_on());
    assert_eq!(acc.auto_approve_mode_effective(), "off");
    assert!(acc.quota_text.is_none() && acc.quota_percent.is_none());
    acc.set_auto_approve_mode("full");
    assert!(!acc.auto_approve_on());
    // Proxy is per-account for every service and survives.
    assert_eq!(acc.proxy_url.as_deref(), Some("socks5://127.0.0.1:1080"));
  }

  #[test]
  fn global_proxy_inheritance_account_wins() {
    let global = Some("socks5://127.0.0.1:1080");
    // Own proxy wins over global.
    assert_eq!(
      effective_proxy(Some("http://127.0.0.1:7890"), global),
      Some(("http://127.0.0.1:7890".to_string(), "account"))
    );
    // Blank own proxy inherits global.
    assert_eq!(
      effective_proxy(None, global),
      Some(("socks5://127.0.0.1:1080".to_string(), "global"))
    );
    assert_eq!(
      effective_proxy(Some("  "), global),
      Some(("socks5://127.0.0.1:1080".to_string(), "global"))
    );
    // Neither set: direct/system, as before global proxy existed.
    assert_eq!(effective_proxy(None, None), None);
    assert_eq!(effective_proxy(Some(""), Some(" ")), None);
    // Settings round-trip keeps it; absent in old stores = None.
    let mut settings = AppSettings::default();
    assert_eq!(settings.global_proxy_url, None);
    settings.global_proxy_url = Some("socks5://u:p@host.example:1080".into());
    let json = serde_json::to_string(&settings).unwrap();
    assert!(json.contains("\"globalProxyUrl\""));
    let back: AppSettings = serde_json::from_str(&json).unwrap();
    assert_eq!(back.global_proxy_url, settings.global_proxy_url);
    let old: AppSettings = serde_json::from_str("{}").unwrap();
    assert_eq!(old.global_proxy_url, None);
    // BackupPayload carries no settings: the global proxy can never
    // ride a backup/sync/export payload.
    let payload = BackupPayload {
      version: 1,
      exported_at_ms: 0,
      accounts: vec![],
      account_cookies: Default::default(),
      group_chats: vec![],
      external_agents: vec![],
      quick_prompts: vec![],
      skills: vec![],
      plugins: vec![],
      site_adapter_overrides: vec![],
    };
    let payload_json = serde_json::to_string(&payload).unwrap();
    assert!(!payload_json.contains("globalProxyUrl"));
    assert!(!payload_json.contains("settings"));
  }
}
