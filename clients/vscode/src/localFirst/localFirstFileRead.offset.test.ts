import { mkdtemp, open, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { expect, it, vi } from "vitest";
import { readFileInChunks } from "./localFirstFileRead";

it("regression: reads only the requested tail in chunks, including a short last chunk", async () => {
  const root = await mkdtemp(nodePath.join(tmpdir(), "bf-positional-tail-"));
  try {
    const path = nodePath.join(root, "journal");
    await writeFile(path, "firstsecond");
    const file = await open(path, "r");
    try {
      const pause = vi.fn(async () => undefined);
      expect((await readFileInChunks(file, 10, pause, 4, 5)).toString()).toBe("second");
      expect(pause).toHaveBeenCalledTimes(2);
    } finally {
      await file.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
