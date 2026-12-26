/** The two reads every verify plans from: the package's declared scripts and the runner its root lockfile names. */
import { describe, expect, it, vi } from "vitest";
import { detectRunner, readPackageScripts, type VerifySandbox } from "../../src/index.js";

const sandbox = (patch: Partial<VerifySandbox>): VerifySandbox => ({ read: async () => null, list: async () => [], ...patch });

describe("readPackageScripts", () => {
  it("returns the string scripts only", async () => {
    const read = async () => JSON.stringify({ scripts: { typecheck: "tsc", bad: 3 } });
    expect(await readPackageScripts(sandbox({ read }))).toEqual({ typecheck: "tsc" });
  });

  it("is null for a missing, malformed or script-less package.json", async () => {
    for (const text of [null, "{", "{}", '{"scripts":[]}']) expect(await readPackageScripts(sandbox({ read: async () => text }))).toBeNull();
  });

  it("regression: a host without `onError` still gets null for a read that failed; one with it is told", async () => {
    const read = async () => { throw new Error("gone"); };
    expect(await readPackageScripts(sandbox({ read }))).toBeNull();
    const onError = vi.fn();
    await readPackageScripts(sandbox({ read, onError }));
    expect(onError).toHaveBeenCalledWith("read", expect.any(Error));
  });
});

describe("detectRunner", () => {
  const holding = (...files: string[]) => sandbox({ list: async (glob) => files.filter((f) => f === glob || f.endsWith(`/${glob}`)) });

  it("takes the runner from a root lockfile, pnpm first, npm when none does", async () => {
    expect(await detectRunner(holding("pnpm-lock.yaml", "yarn.lock"))).toBe("pnpm");
    expect(await detectRunner(holding("yarn.lock"))).toBe("yarn");
    expect(await detectRunner(holding("packages/x/yarn.lock"))).toBe("npm");
  });

  it("is npm when the listing fails", async () => {
    expect(await detectRunner(sandbox({ list: async () => { throw new Error("gone"); } }))).toBe("npm");
  });
});
