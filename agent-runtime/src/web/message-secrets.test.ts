import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  makeCacheableSignalKeyStore,
  MessageSecretStore,
  useMultiFileAuthState,
  type SignalKeyStore,
} from "@whiskeysockets/baileys";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withoutMessageSecrets } from "./message-secrets.js";

const ME = "15550001111@s.whatsapp.net";
const KEY = { remoteJid: "15550002222@s.whatsapp.net", fromMe: false, id: "MESSAGE1" };
const MESSAGE = { conversation: "hi", messageContextInfo: { messageSecret: new Uint8Array(32) } };

describe("withoutMessageSecrets", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "bf-message-secrets-"));
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  const openKeys = async () =>
    makeCacheableSignalKeyStore((await useMultiFileAuthState(dir)).state.keys);
  const secretFiles = async () =>
    (await fs.readdir(dir)).filter((name) => name.startsWith("message-secret"));

  /** Baileys' own store receives one message and writes what it has queued. */
  const receive = async (keys: SignalKeyStore) => {
    const secrets = new MessageSecretStore(keys, () => ME);
    secrets.remember(KEY, MESSAGE, 1);
    await secrets.flush();
    secrets.close();
    return secrets;
  };

  it("regression: a message leaves no file behind, as every message did in the Baileys folder", async () => {
    await receive(await openKeys());
    expect(await secretFiles()).toHaveLength(1);
    await fs.rm(path.join(dir, (await secretFiles())[0] ?? ""));

    const secrets = await receive(withoutMessageSecrets(await openKeys()));
    expect(await secretFiles()).toEqual([]);
    // This run still has it in memory; the next one does not find it.
    expect(await secrets.get(KEY)).toBeDefined();
    const afterRestart = new MessageSecretStore(withoutMessageSecrets(await openKeys()), () => ME);
    expect(await afterRestart.get(KEY)).toBeUndefined();
  });

  it("writes and reads every other record, also in the same call", async () => {
    const keys = withoutMessageSecrets(await openKeys());
    await keys.set({
      "lid-mapping": { "15550002222": "42" },
      "message-secret": { one: { secret: Buffer.alloc(32) } },
    });
    expect(await keys.get("lid-mapping", ["15550002222"])).toEqual({ "15550002222": "42" });
    expect(await secretFiles()).toEqual([]);
  });

  it("leaves files of an earlier run alone", async () => {
    await receive(await openKeys());
    const before = await secretFiles();
    const keys = withoutMessageSecrets(await openKeys());
    const id = before[0]?.slice("message-secret-".length, -".json".length) ?? "";
    await keys.set({ "message-secret": { [id]: null } });
    expect(await keys.get("message-secret", [id])).toEqual({});
    expect(await secretFiles()).toEqual(before);
  });
});
