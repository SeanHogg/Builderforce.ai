import fs from "node:fs/promises";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let MEDIA_DIR = "";
const cleanOldMedia = vi.fn().mockResolvedValue(undefined);

vi.mock("./store.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./store.js")>();
  return {
    ...actual,
    getMediaDir: () => MEDIA_DIR,
    cleanOldMedia,
  };
});

const { startMediaServer } = await import("./server.js");
const { MEDIA_MAX_BYTES } = await import("./store.js");

// A wall-clock deadline, not a tick count: on a loaded CI runner the response's
// `finish` event and the async rm can take far more than 1000 event-loop turns.
async function waitForFileRemoval(filePath: string, deadlineMs = 5_000) {
  const deadline = Date.now() + deadlineMs;
  while (Date.now() < deadline) {
    try {
      await fs.stat(filePath);
    } catch {
      return;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`timed out waiting for ${filePath} removal`);
}

describe("media server", () => {
  let server: Awaited<ReturnType<typeof startMediaServer>>;
  let port = 0;

  beforeAll(async () => {
    MEDIA_DIR = await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-media-test-"));
    server = await startMediaServer(0, 1_000);
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await new Promise((r) => server.close(r));
    await fs.rm(MEDIA_DIR, { recursive: true, force: true });
    MEDIA_DIR = "";
  });

  it("serves media and cleans up after send", async () => {
    const file = path.join(MEDIA_DIR, "file1");
    await fs.writeFile(file, "hello");
    const res = await fetch(`http://127.0.0.1:${port}/media/file1`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("hello");
    await waitForFileRemoval(file);
  });

  it("expires old media", async () => {
    const file = path.join(MEDIA_DIR, "old");
    await fs.writeFile(file, "stale");
    const past = Date.now() - 10_000;
    await fs.utimes(file, past / 1000, past / 1000);
    const res = await fetch(`http://127.0.0.1:${port}/media/old`);
    expect(res.status).toBe(410);
    await expect(fs.stat(file)).rejects.toThrow();
  });

  it.each([
    {
      testName: "blocks path traversal attempts",
      mediaPath: "%2e%2e%2fpackage.json",
    },
    {
      testName: "rejects invalid media ids",
      mediaPath: "invalid%20id",
      setup: async () => {
        const file = path.join(MEDIA_DIR, "file2");
        await fs.writeFile(file, "hello");
      },
    },
    {
      testName: "blocks symlink escaping outside media dir",
      mediaPath: "link-out",
      setup: async () => {
        const target = path.join(process.cwd(), "package.json"); // outside MEDIA_DIR
        const link = path.join(MEDIA_DIR, "link-out");
        await fs.symlink(target, link);
      },
    },
  ] as const)("$testName", async (testCase) => {
    await testCase.setup?.();
    const res = await fetch(`http://127.0.0.1:${port}/media/${testCase.mediaPath}`);
    expect(res.status).toBe(400);
    expect(await res.text()).toBe("invalid path");
  });

  it("rejects oversized media files", async () => {
    const file = path.join(MEDIA_DIR, "big");
    await fs.writeFile(file, "");
    await fs.truncate(file, MEDIA_MAX_BYTES + 1);
    const res = await fetch(`http://127.0.0.1:${port}/media/big`);
    expect(res.status).toBe(413);
    expect(await res.text()).toBe("too large");
  });

  // The suite's own server also cleans up, so each test counts only the calls made with its TTL.
  const cleanupCalls = (ttlMs: number) =>
    cleanOldMedia.mock.calls.filter((args: unknown[]) => args[0] === ttlMs).length;
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  it("regression: closing the server stops the periodic cleanup", async () => {
    const ttlMs = 23;
    const shortLived = await startMediaServer(0, ttlMs);
    await vi.waitFor(() => expect(cleanupCalls(ttlMs)).toBeGreaterThan(0), { timeout: 5_000 });

    await new Promise((resolve) => shortLived.close(resolve));
    const callsAtClose = cleanupCalls(ttlMs);
    await wait(ttlMs * 6);

    expect(cleanupCalls(ttlMs)).toBe(callsAtClose);
  });

  it("regression: a failed listen leaves no periodic cleanup behind", async () => {
    const ttlMs = 29;
    const runtime = { log: vi.fn(), error: vi.fn(), exit: vi.fn() };

    await expect(startMediaServer(port, ttlMs, runtime)).rejects.toThrow("EADDRINUSE");
    await wait(ttlMs * 6);

    expect(runtime.error).toHaveBeenCalledTimes(1);
    expect(cleanupCalls(ttlMs)).toBe(0);
  });
});
