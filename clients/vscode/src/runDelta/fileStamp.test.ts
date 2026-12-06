import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { stampOf } from "./fileStamp";

let dir: string | undefined;
afterEach(async () => { if (dir) await fs.rm(dir, { recursive: true, force: true }); dir = undefined; });

describe("stampOf", () => {
  it("is stable for unchanged files, order-independent, and moves when a file's content changes", async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "stamp-"));
    await fs.writeFile(path.join(dir, "a.ts"), "one");
    await fs.writeFile(path.join(dir, "b.ts"), "two");
    const first = await stampOf(dir, ["a.ts", "b.ts"]);
    expect(await stampOf(dir, ["b.ts", "a.ts"])).toBe(first);
    await fs.writeFile(path.join(dir, "a.ts"), "one, longer");
    expect(await stampOf(dir, ["a.ts", "b.ts"])).not.toBe(first);
  });

  it("names a missing file as gone instead of failing", async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "stamp-"));
    expect(await stampOf(dir, ["nope.ts"])).toBe("nope.ts:gone");
  });
});
