import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readJsonFileWithFallback, writeJsonFileAtomically } from "./json-store.js";
import { withLockedJsonFile } from "./locked-json-file.js";

describe("withLockedJsonFile", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-locked-json-"));
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("creates a missing store from the fallback before running the callback", async () => {
    const filePath = path.join(dir, "nested", "store.json");
    const seen = await withLockedJsonFile(filePath, { items: ["seed"] }, async () =>
      readJsonFileWithFallback(filePath, { items: [] as string[] }),
    );
    expect(seen).toEqual({ value: { items: ["seed"] }, exists: true });
  });

  it("keeps an existing store, holds the lock during the callback and releases it on failure", async () => {
    const filePath = path.join(dir, "store.json");
    await writeJsonFileAtomically(filePath, { items: ["kept"] });

    await expect(
      withLockedJsonFile(filePath, { items: [] }, async () => {
        await fs.access(`${filePath}.lock`);
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    await expect(fs.access(`${filePath}.lock`)).rejects.toThrow();
    const { value } = await readJsonFileWithFallback(filePath, { items: [] as string[] });
    expect(value).toEqual({ items: ["kept"] });
  });

  async function appendItem(filePath: string, item: string): Promise<void> {
    await withLockedJsonFile(filePath, { items: [] }, async () => {
      const { value } = await readJsonFileWithFallback(filePath, { items: [] as string[] });
      await writeJsonFileAtomically(filePath, { items: [...value.items, item] });
    });
  }

  it("regression: concurrent updates in one process all survive, however the path is spelled", async () => {
    const filePath = path.join(dir, "store.json");
    const sameFile = `${dir}${path.sep}.${path.sep}store.json`;
    const items = Array.from({ length: 12 }, (_, index) => `item-${index}`);

    await Promise.all(
      items.map((item, index) => appendItem(index % 2 === 0 ? filePath : sameFile, item)),
    );

    const { value } = await readJsonFileWithFallback(filePath, { items: [] as string[] });
    expect(value.items.toSorted()).toEqual(items.toSorted());
  });

  it("regression: two loaded copies of the module share one queue per file", async () => {
    const filePath = path.join(dir, "store.json");
    vi.resetModules();
    const secondCopy = await import("./locked-json-file.js");
    expect(secondCopy.withLockedJsonFile).not.toBe(withLockedJsonFile);

    let slowHasRead = () => {};
    const read = new Promise<void>((resolve) => {
      slowHasRead = resolve;
    });
    const slow = withLockedJsonFile(filePath, { items: [] }, async () => {
      const { value } = await readJsonFileWithFallback(filePath, { items: [] as string[] });
      slowHasRead();
      await new Promise((resolve) => setTimeout(resolve, 100));
      await writeJsonFileAtomically(filePath, { items: [...value.items, "slow"] });
    });
    await read;
    await secondCopy.withLockedJsonFile(filePath, { items: [] }, async () => {
      const { value } = await readJsonFileWithFallback(filePath, { items: [] as string[] });
      await writeJsonFileAtomically(filePath, { items: [...value.items, "second"] });
    });
    await slow;

    const { value } = await readJsonFileWithFallback(filePath, { items: [] as string[] });
    expect(value).toEqual({ items: ["slow", "second"] });
  });

  it.skipIf(process.platform === "win32")(
    "regression: missing directories are created private to the user",
    async () => {
      const outer = path.join(dir, "state");
      const inner = path.join(outer, "credentials");
      // A usual umask leaves a directory made without a mode readable by others (0755).
      const previousUmask = process.umask(0o022);
      try {
        await withLockedJsonFile(path.join(inner, "store.json"), { items: [] }, async () => {});
      } finally {
        process.umask(previousUmask);
      }

      for (const created of [outer, inner]) {
        expect((await fs.stat(created)).mode & 0o777).toBe(0o700);
      }
    },
  );

  it("a failed update does not block or fail the next one", async () => {
    const filePath = path.join(dir, "store.json");
    const failed = withLockedJsonFile(filePath, { items: [] }, async () => {
      throw new Error("boom");
    });
    const next = appendItem(filePath, "after");

    await expect(failed).rejects.toThrow("boom");
    await next;
    const { value } = await readJsonFileWithFallback(filePath, { items: [] as string[] });
    expect(value).toEqual({ items: ["after"] });
  });

  it("an update of one file does not wait for another file", async () => {
    let finishSlow = () => {};
    let slowStarted = () => {};
    const started = new Promise<void>((resolve) => {
      slowStarted = resolve;
    });
    const slow = withLockedJsonFile(path.join(dir, "slow.json"), { items: [] }, async () => {
      slowStarted();
      await new Promise<void>((resolve) => {
        finishSlow = resolve;
      });
    });
    await started;

    const other = path.join(dir, "other.json");
    await appendItem(other, "done");
    const { value } = await readJsonFileWithFallback(other, { items: [] as string[] });
    expect(value).toEqual({ items: ["done"] });

    finishSlow();
    await slow;
  });
});
