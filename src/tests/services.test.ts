import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SERVICE_PRESETS,
  accountServiceInfo,
  isAllowedCookieDomainFor,
  isInAppHost,
  isMuseAccount,
  isServiceId,
  normalizeHomeUrl,
  normalizeHttpsUrl,
  normalizeServiceId,
  resolvedHomeUrl,
  serviceLabel,
} from "../shared/services";

describe("service preset catalog", () => {
  it("covers every contract service exactly once", () => {
    const ids = SERVICE_PRESETS.map((p) => p.id);
    assert.deepEqual(ids, [
      "muse",
      "claude",
      "chatgpt",
      "gemini",
      "deepseek",
      "instagram",
      "tiktok",
      "x",
      "threads",
      "facebook",
      "google",
      "custom",
    ]);
    assert.equal(new Set(ids).size, ids.length);
  });

  it("preset homes match the contract hosts", () => {
    const home = (id: string) => SERVICE_PRESETS.find((p) => p.id === id)!.homeUrl;
    assert.equal(home("muse"), "https://muse.ai/");
    assert.equal(new URL(home("claude")).hostname, "claude.ai");
    assert.equal(new URL(home("chatgpt")).hostname, "chatgpt.com");
    assert.equal(new URL(home("gemini")).hostname, "gemini.google.com");
    assert.equal(new URL(home("deepseek")).hostname, "chat.deepseek.com");
    assert.ok(new URL(home("instagram")).hostname.endsWith("instagram.com"));
    assert.ok(new URL(home("tiktok")).hostname.endsWith("tiktok.com"));
    assert.equal(new URL(home("x")).hostname, "x.com");
    assert.ok(new URL(home("threads")).hostname.endsWith("threads.net"));
    assert.ok(new URL(home("facebook")).hostname.endsWith("facebook.com"));
    assert.equal(new URL(home("google")).hostname, "myaccount.google.com");
    assert.equal(home("custom"), "");
    for (const preset of SERVICE_PRESETS) {
      if (preset.id !== "custom") {
        assert.ok(preset.homeUrl.startsWith("https://"), preset.id);
        assert.ok(preset.hosts.length > 0, preset.id);
      }
      assert.ok(preset.label.length > 0, preset.id);
    }
  });
});

describe("service normalization / legacy decode", () => {
  it("missing or unknown serviceId decodes as muse", () => {
    assert.equal(normalizeServiceId(undefined), "muse");
    assert.equal(normalizeServiceId(null), "muse");
    assert.equal(normalizeServiceId(""), "muse");
    assert.equal(normalizeServiceId("myspace"), "muse");
    assert.equal(normalizeServiceId("claude"), "claude");
    assert.equal(isServiceId("custom"), true);
    assert.equal(isServiceId("nope"), false);
  });

  it("legacy account without service fields is a Muse account", () => {
    const info = accountServiceInfo({});
    assert.equal(info.serviceId, "muse");
    assert.equal(info.homeUrl, "https://muse.ai/");
    assert.equal(info.homeHost, "muse.ai");
    assert.equal(info.isMuse, true);
    assert.equal(isMuseAccount({}), true);
    assert.equal(isMuseAccount({ serviceId: "instagram" }), false);
    assert.equal(serviceLabel("chatgpt"), "ChatGPT");
    assert.equal(serviceLabel(undefined), "Muse");
  });

  it("preset account falls back to preset home when stored url is junk", () => {
    assert.equal(normalizeHomeUrl("claude", undefined), "https://claude.ai/");
    assert.equal(normalizeHomeUrl("claude", "not a url"), "https://claude.ai/");
    assert.equal(normalizeHomeUrl("claude", "http://claude.ai/"), "https://claude.ai/");
    assert.equal(
      normalizeHomeUrl("claude", "https://claude.ai/new"),
      "https://claude.ai/new"
    );
  });
});

describe("custom home URL validation", () => {
  it("accepts https and bare hosts, rejects everything else", () => {
    assert.equal(normalizeHttpsUrl("https://example.com/app"), "https://example.com/app");
    assert.equal(normalizeHttpsUrl("example.com/app"), "https://example.com/app");
    assert.equal(normalizeHttpsUrl("http://example.com/"), null);
    assert.equal(normalizeHttpsUrl("javascript:alert(1)"), null);
    assert.equal(normalizeHttpsUrl("https://user:pass@example.com/"), null);
    assert.equal(normalizeHttpsUrl("https://localhost/"), null);
    assert.equal(normalizeHttpsUrl(""), null);
    assert.equal(normalizeHttpsUrl(undefined), null);
  });

  it("custom without a valid url resolves to null (create must reject)", () => {
    assert.equal(normalizeHomeUrl("custom", ""), null);
    assert.equal(normalizeHomeUrl("custom", "http://example.com"), null);
    assert.equal(
      normalizeHomeUrl("custom", "https://example.com/"),
      "https://example.com/"
    );
    // Corrupt stored data still yields a loadable fallback.
    assert.equal(resolvedHomeUrl("custom", "junk"), "https://muse.ai/");
  });
});

describe("in-app navigation + cookie scoping", () => {
  it("preset hosts and auth hosts stay in-app, others do not", () => {
    assert.equal(isInAppHost("claude.ai", "claude"), true);
    assert.equal(isInAppHost("www.claude.ai", "claude"), true);
    assert.equal(isInAppHost("accounts.google.com", "claude"), true);
    assert.equal(isInAppHost("appleid.apple.com", "instagram"), true);
    assert.equal(isInAppHost("www.facebook.com", "instagram"), true);
    assert.equal(isInAppHost("evil.example.com", "claude"), false);
    assert.equal(isInAppHost("notclaude.ai", "claude"), false);
    assert.equal(isInAppHost("", "claude"), false);
  });

  it("custom accounts allow their home host plus auth hosts", () => {
    const home = "https://app.example.com/";
    assert.equal(isInAppHost("app.example.com", "custom", home), true);
    assert.equal(isInAppHost("sub.app.example.com", "custom", home), true);
    assert.equal(isInAppHost("example.com", "custom", home), false);
    assert.equal(isInAppHost("accounts.google.com", "custom", home), true);
  });

  it("cookie domains scope to the service", () => {
    assert.equal(isAllowedCookieDomainFor(".claude.ai", "claude"), true);
    assert.equal(isAllowedCookieDomainFor(".chatgpt.com", "claude"), false);
    assert.equal(isAllowedCookieDomainFor(".instagram.com", "instagram"), true);
    assert.equal(
      isAllowedCookieDomainFor(".example.com", "custom", "https://example.com/"),
      true
    );
    assert.equal(
      isAllowedCookieDomainFor(".other.com", "custom", "https://example.com/"),
      false
    );
  });
});
