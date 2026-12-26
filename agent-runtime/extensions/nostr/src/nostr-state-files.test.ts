import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { PluginRuntime } from "@seanhogg/builderforce-agents/plugin-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  readNostrBusState,
  readNostrProfileState,
  writeNostrBusState,
  writeNostrProfileState,
} from "./nostr-state-store.js";
import { setNostrRuntime } from "./runtime.js";

describe("nostr state files", () => {
  let dir = "";

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-nostr-files-"));
    setNostrRuntime({ state: { resolveStateDir: () => dir } } as unknown as PluginRuntime);
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  const store = async (file: string, text: string) => {
    await fs.mkdir(path.join(dir, "nostr"), { recursive: true });
    await fs.writeFile(path.join(dir, "nostr", file), text);
  };

  it("bus and profile state keep their own file names", async () => {
    await writeNostrBusState({ accountId: "a b", lastProcessedAt: 1, gatewayStartedAt: 2 });
    await writeNostrProfileState({
      lastPublishedAt: 3,
      lastPublishedEventId: "e",
      lastPublishResults: { "wss://r": "ok" },
    });
    expect((await fs.readdir(path.join(dir, "nostr"))).toSorted()).toEqual([
      "bus-state-a_b.json",
      "profile-state-default.json",
    ]);
    expect(await readNostrProfileState({})).toEqual({
      version: 1,
      lastPublishedAt: 3,
      lastPublishedEventId: "e",
      lastPublishResults: { "wss://r": "ok" },
    });
  });

  it("a version 1 bus state upgrades with no recent events", async () => {
    await store(
      "bus-state-default.json",
      JSON.stringify({ version: 1, lastProcessedAt: 5, recentEventIds: ["x"] }),
    );
    expect(await readNostrBusState({})).toEqual({
      version: 2,
      lastProcessedAt: 5,
      gatewayStartedAt: null,
      recentEventIds: [],
    });
  });

  it("drops wrongly typed fields and reads an unusable file as null", async () => {
    await store(
      "bus-state-default.json",
      JSON.stringify({ version: 2, lastProcessedAt: "5", recentEventIds: ["x", 1] }),
    );
    expect(await readNostrBusState({})).toEqual({
      version: 2,
      lastProcessedAt: null,
      gatewayStartedAt: null,
      recentEventIds: ["x"],
    });

    for (const text of ["{", "null", "7", '{"version":9}']) {
      await store("bus-state-default.json", text);
      await store("profile-state-default.json", text);
      expect(await readNostrBusState({})).toBeNull();
      expect(await readNostrProfileState({})).toBeNull();
    }
    expect(await readNostrProfileState({ accountId: "missing" })).toBeNull();
  });
});
