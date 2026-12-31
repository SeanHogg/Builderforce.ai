import { describe, expect, it } from "vitest";
import { isLegacyWhatsAppAuthFile } from "./state-migrations.fs.js";

describe("isLegacyWhatsAppAuthFile", () => {
  it.each([
    "creds.json",
    "creds.json.bak",
    "app-state-sync-key-AAAA.json",
    "app-state-sync-version-regular.json",
    "session-123.0.json",
    "sender-key-memory-1@g.us.json",
    "pre-key-1.json",
  ])("takes %s, as before", (name) => {
    expect(isLegacyWhatsAppAuthFile(name)).toBe(true);
  });

  it.each([
    "session-123.0.json.bak",
    "creds.json.tmp",
    "identity-key-123.0.json",
    "device-list-123.json",
    "tctoken-__index.json",
    "message-secret-abc.json",
  ])("regression: takes %s, written by Baileys 7", (name) => {
    expect(isLegacyWhatsAppAuthFile(name)).toBe(true);
  });

  it.each(["oauth.json", "telegram-allowFrom.json", "lid-mapping-1_reverse.json", "session-1.txt", "my-creds.json"])(
    "leaves %s alone",
    (name) => {
      expect(isLegacyWhatsAppAuthFile(name)).toBe(false);
    },
  );
});
