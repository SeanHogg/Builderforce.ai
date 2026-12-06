import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BACKGROUND_BEAT_MS,
  EDITOR_MACHINE_HEADER,
  EDITOR_VERSION_HEADER,
  editorPresenceHeaders,
  extensionVersionOf,
  presenceNeedsOwnCall,
} from "./editorPresenceHeaders";

describe("editorPresenceHeaders", () => {
  it("names the editor in the two headers the api reads", () => {
    expect(editorPresenceHeaders("1.2.3", "dev-box")).toEqual({
      "x-bf-editor-machine": "dev-box",
      "x-bf-editor-version": "1.2.3",
    });
    expect([EDITOR_MACHINE_HEADER, EDITOR_VERSION_HEADER]).toEqual(["x-bf-editor-machine", "x-bf-editor-version"]);
  });

  it("reads the version from the package, defaulting like connect always did", () => {
    expect(extensionVersionOf({ extension: { packageJSON: { version: "4.5.6" } } })).toBe("4.5.6");
    expect(extensionVersionOf({ extension: { packageJSON: {} } })).toBe("0.0.0");
  });

  it("presence needs its own call only while sync is not granted", () => {
    expect(presenceNeedsOwnCall(true)).toBe(false);
    expect(presenceNeedsOwnCall(false)).toBe(true);
    expect(presenceNeedsOwnCall(undefined)).toBe(true);
  });
});

describe("regression: chat sync and presence are one 15-minute call", () => {
  it("the one background beat is 15 minutes", () => {
    expect(BACKGROUND_BEAT_MS).toBe(15 * 60_000);
  });

  it("the sync heartbeat runs on that beat and its transport carries the presence headers", () => {
    const source = readFileSync(new URL("../chat/chatSyncHost.ts", import.meta.url), "utf8");
    expect(source).toMatch(/const HEARTBEAT_MS = BACKGROUND_BEAT_MS;/);
    expect(source).toMatch(/\.\.\.editorPresenceHeaders\(extensionVersionOf\(ctx\)\)/);
  });

  it("the standalone connect beat steps aside while sync is granted", () => {
    const source = readFileSync(new URL("../extension.ts", import.meta.url), "utf8");
    expect(source).toMatch(/if \(!presenceNeedsOwnCall\(platformPolicy\(\)\.allows\("synchronize"\)\)\) return;/);
    expect(source).toMatch(/const BEAT_MS = BACKGROUND_BEAT_MS;/);
  });
});
