import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { captureEnv } from "../test-utils/env.js";
import {
  approveChannelPairingCode,
  listChannelPairingRequests,
  readChannelAllowFromStore,
  upsertChannelPairingRequest,
} from "./pairing-store.js";

describe("pairing store under concurrent requests", () => {
  let stateDir: string;
  let env: ReturnType<typeof captureEnv>;

  beforeEach(async () => {
    env = captureEnv(["BUILDERFORCE_AGENTS_STATE_DIR", "BUILDERFORCE_AGENTS_OAUTH_DIR"]);
    stateDir = await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-pairing-concurrent-"));
    process.env.BUILDERFORCE_AGENTS_STATE_DIR = stateDir;
    delete process.env.BUILDERFORCE_AGENTS_OAUTH_DIR;
  });

  afterEach(async () => {
    env.restore();
    await fs.rm(stateDir, { recursive: true, force: true });
  });

  it("regression: every sender that is given a code has that code stored", async () => {
    // Three is the number of pending requests a channel keeps.
    const ids = ["u1", "u2", "u3"];
    const results = await Promise.all(
      ids.map(async (id) => ({
        id,
        ...(await upsertChannelPairingRequest({ channel: "discord", id })),
      })),
    );

    const stored = await listChannelPairingRequests("discord");
    expect(results.every((result) => result.created)).toBe(true);
    expect(Object.fromEntries(stored.map((entry) => [entry.id, entry.code]))).toEqual(
      Object.fromEntries(results.map((result) => [result.id, result.code])),
    );
  });

  it("regression: approving, which also updates the allow list, completes for concurrent codes", async () => {
    const first = await upsertChannelPairingRequest({ channel: "discord", id: "u1" });
    const second = await upsertChannelPairingRequest({ channel: "discord", id: "u2" });

    const approved = await Promise.all(
      [first, second].map(({ code }) => approveChannelPairingCode({ channel: "discord", code })),
    );

    expect(approved.map((entry) => entry?.id)).toEqual(["u1", "u2"]);
    expect((await readChannelAllowFromStore("discord")).toSorted()).toEqual(["u1", "u2"]);
    expect(await listChannelPairingRequests("discord")).toEqual([]);
  });
});
