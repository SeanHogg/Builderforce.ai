import { afterEach, beforeEach, expect, it, vi } from "vitest";

const calls = vi.hoisted((): string[] => []);
const nameOf = (file: unknown): string => String(file).replace(/^.*[\\/]/, "").replace(/\.part-.*$/, ".part");
vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  const recorded = {
    ...fs,
    createWriteStream: ((file: string, options: { flush?: boolean }) => {
      const stream = fs.createWriteStream(file, options as never);
      if (options.flush) stream.on("close", () => calls.push(`flushed ${nameOf(file)}`));
      return stream;
    }) as typeof fs.createWriteStream,
    promises: {
      ...fs.promises,
      writeFile: (async (file: string, data: string, options: { flush?: boolean }) => {
        await fs.promises.writeFile(file, data, options);
        if (options.flush) calls.push(`flushed ${nameOf(file)}`);
      }) as typeof fs.promises.writeFile,
      rename: async (from: string, to: string) => {
        calls.push(`renamed ${nameOf(from)}`);
        await fs.promises.rename(from, to);
      },
    },
  };
  return { ...recorded, default: recorded };
});

import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { transferPart } from "./filePartTransfer.js";
import { manifestFor } from "./tenantManifest.testUtil.js";
import { TENANT_MANIFEST_SIDECAR, tenantDir, writeTenantManifest } from "./tenantSidecar.js";

/** A power cut must never leave a model that reads as ready over bytes that were only in memory. */
let dir: string;
beforeEach(() => {
  calls.length = 0;
  dir = mkdtempSync(path.join(tmpdir(), "bf-flush-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it("regression: a downloaded file is on the disk before it takes its name", async () => {
  const part = { target: path.join(dir, "model.gguf"), fetch: async () => new Response("WEIGHT"), fallbackBytes: 6 };
  await transferPart(part, () => {}, undefined);
  expect(calls).toEqual(["flushed model.gguf.part", "renamed model.gguf.part"]);
});

it("regression: so is the manifest that makes a model ready", async () => {
  mkdirSync(tenantDir(dir, "base1"), { recursive: true });
  await writeTenantManifest(dir, manifestFor({ id: "base1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] }, { "model.gguf": "WEIGHT" }));
  expect(calls).toEqual([`flushed ${TENANT_MANIFEST_SIDECAR}.part`, `renamed ${TENANT_MANIFEST_SIDECAR}.part`]);
});
