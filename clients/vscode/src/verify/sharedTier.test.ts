import { join, resolve } from "node:path";
import { expect, it, vi } from "vitest";
import { createVerifyCache } from "./cache";
import { runFullTier } from "./fullTier";
import { runTypecheckVerify } from "./typecheck";
import type { CheckRecord } from "./types";

it("runs each package's targeted tests once and only credits files with selected tests", async () => {
  const root = resolve("workspace");
  const files = ["a.ts", "b.ts", "b.test.ts", "other.ts"].map(name => join(root, "src", name));
  const content = new Map(files.map(file => [file, "source"]));
  content.set(join(root, "src", "a.test.ts"), "test");
  content.set(join(root, "package.json"), JSON.stringify({ scripts: { "type-check": "tsc", test: "vitest" } }));
  const readText = vi.fn(async (file: string) => content.get(file) ?? null);
  const runFor = vi.fn(async (_argv: readonly string[]) => ({ exitCode: 0 }));
  const out = await runFullTier(files, {
    root, readText, cache: createVerifyCache<readonly CheckRecord[]>(),
    listDir: async () => [], diagnostics: async () => null, shell: () => ({ runFor }),
  });
  expect(runFor.mock.calls.map(([argv]) => argv)).toEqual([
    ["npm", "run", "type-check"],
    ["npx", "--no-install", "vitest", "run", "src/a.test.ts", "src/b.test.ts"],
  ]);
  expect(readText.mock.calls.filter(([file]) => file.endsWith("package.json"))).toHaveLength(2);
  expect(files.map(file => out.get(file)?.some(r => r.kind === "test" && r.outcome === "pass")))
    .toEqual([true, true, true, false]);
});

it("keeps VSIX typechecks scoped and preserves unavailable and failure evidence", async () => {
  const sandbox = { read: async () => '{"scripts":{"typecheck":"tsc","test":"vitest"}}', list: async () => ["pnpm-lock.yaml"] };
  const runFor = vi.fn(async () => ({ exitCode: 2, tail: "diagnostic" }));
  expect(await runTypecheckVerify(sandbox, { runFor }, { budgetMs: 1 })).toMatchObject([{ outcome: "unavailable", exitCode: 124 }]);
  expect(runFor).not.toHaveBeenCalled();
  expect(await runTypecheckVerify(sandbox, { runFor })).toMatchObject([
    { name: "pnpm run typecheck", outcome: "fail", exitCode: 2, outputTail: "diagnostic" },
  ]);
  expect(runFor).toHaveBeenCalledOnce();
});

it("keeps failures in the owning package and retries them on the next verification", async () => {
  const root = resolve("workspace");
  const files = ["first", "second"].map(pkg => join(root, pkg, "case.test.ts"));
  const calls: string[] = [];
  const deps = {
    root, cache: createVerifyCache<readonly CheckRecord[]>(),
    readText: async (file: string) => files.includes(file) ? "test" : file.endsWith("package.json") ? '{"scripts":{"test":"vitest"}}' : null,
    diagnostics: async () => null,
    shell: (cwd: string) => ({ runFor: async () => {
      calls.push(cwd);
      return { exitCode: cwd === join(root, "first") ? 1 : 0, tail: "failure details" };
    } }),
  };
  const result = await runFullTier(files, deps);
  expect(result.get(files[0]!)).toMatchObject([{ outcome: "fail", outputTail: "failure details" }]);
  expect(result.get(files[1]!)).toMatchObject([{ outcome: "pass" }]);
  await runFullTier(files, deps);
  expect(calls).toEqual(["first", "second", "first"].map(pkg => join(root, pkg)));
});
