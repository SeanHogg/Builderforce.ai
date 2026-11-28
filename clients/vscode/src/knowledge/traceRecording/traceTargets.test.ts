import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { findTraceTargets, scriptConfigOf, type TraceTargetsFs } from "./traceTargets";

const ROOT = join("/repo");

/** A fake disk: `files` maps a path (with `/`) to its text; folders are implied by the files under them. */
function fakeFs(files: Record<string, string>): TraceTargetsFs {
  const norm = (p: string): string => p.replace(/\\/g, "/").replace(/^[A-Za-z]:/, "");
  const table = new Map(Object.entries(files).map(([p, text]) => [norm(p), text]));
  return {
    async readDir(path) {
      const prefix = `${norm(path).replace(/\/$/, "")}/`;
      const seen = new Map<string, boolean>();
      for (const file of table.keys()) {
        if (!file.startsWith(prefix)) continue;
        const rest = file.slice(prefix.length);
        const [name = "", ...more] = rest.split("/");
        seen.set(name, seen.get(name) === true || more.length > 0);
      }
      return [...seen].map(([name, dir]) => ({ name, dir }));
    },
    async readText(path) {
      return table.get(norm(path)) ?? null;
    },
  };
}

const pkg = (test: string | undefined, extra: Record<string, unknown> = {}): string => JSON.stringify({ name: "p", ...(test === undefined ? {} : { scripts: { test } }), ...extra });

describe("findTraceTargets", () => {
  it("finds each package with a real test script in a monorepo: runner, package manager from the root lockfile, shallowest first", async () => {
    const fs = fakeFs({
      "/repo/package.json": pkg(undefined),
      "/repo/pnpm-lock.yaml": "",
      "/repo/packages/b/package.json": pkg("vitest run"),
      "/repo/packages/b/vitest.config.ts": "",
      "/repo/packages/a/package.json": pkg("node --test"),
      "/repo/app/package.json": pkg("jest --ci"),
    });
    const targets = await findTraceTargets(fs, ROOT);
    expect(targets.map((t) => [t.rel, t.runner, t.packageManager])).toEqual([
      ["app", "jest", "pnpm"],
      ["packages/a", "node", "pnpm"],
      ["packages/b", "vitest", "pnpm"],
    ]);
    expect(targets[2]?.vitestConfig?.replace(/\\/g, "/")).toMatch(/packages\/b\/vitest\.config\.ts$/);
    expect(targets[1]?.vitestConfig).toBeNull();
  });

  it("ignores npm's default test script and a package with no test script", async () => {
    const fs = fakeFs({
      "/repo/package.json": pkg('echo "Error: no test specified" && exit 1'),
      "/repo/x/package.json": pkg(undefined),
      "/repo/y/package.json": pkg("   "),
    });
    expect(await findTraceTargets(fs, ROOT)).toEqual([]);
  });

  it("names vitest only when the script runs it; jest also from the dependencies, react-scripts and craco", async () => {
    const fs = fakeFs({
      "/repo/a/package.json": pkg("cross-env CI=1 vitest run", { devDependencies: { vitest: "^3" } }),
      "/repo/b/package.json": pkg("run-tests", { dependencies: { jest: "^29" } }),
      "/repo/c/package.json": pkg("run-tests"),
      "/repo/d/package.json": pkg("react-scripts test --watchAll=false"),
      "/repo/e/package.json": pkg("run-tests", { devDependencies: { vitest: "^3" } }),
      "/repo/f/package.json": pkg("craco test"),
    });
    const targets = await findTraceTargets(fs, ROOT);
    expect(targets.map((t) => [t.rel, t.runner])).toEqual([["a", "vitest"], ["b", "jest"], ["c", "node"], ["d", "jest"], ["e", "node"], ["f", "jest"]]);
    expect(targets[0]?.testScript).toBe("cross-env CI=1 vitest run");
  });

  it("reports a folder that cannot be read once and skips it, still finding the others", async () => {
    const inner = fakeFs({ "/repo/ok/package.json": pkg("node --test"), "/repo/locked/package.json": pkg("node --test"), "/repo/locked/deep/package.json": pkg("node --test") });
    const denied = Object.assign(new Error("EACCES"), { code: "EACCES" });
    const fs: TraceTargetsFs = {
      readDir: inner.readDir,
      readText: async (path) => { if (path.replace(/\\/g, "/").endsWith("/locked/package.json")) throw denied; return inner.readText(path); },
    };
    const report = vi.fn();
    expect((await findTraceTargets(fs, ROOT, report)).map((t) => t.rel)).toEqual(["ok"]);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(expect.stringContaining("cannot be read"), denied);
    const listing: TraceTargetsFs = { ...inner, readDir: async (path) => { if (path.replace(/\\/g, "/").endsWith("/repo")) throw denied; return inner.readDir(path); } };
    const second = vi.fn();
    expect(await findTraceTargets(listing, ROOT, second)).toEqual([]);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("finds .cts and .cjs configs", async () => {
    const fs = fakeFs({ "/repo/a/package.json": pkg("vitest"), "/repo/a/vitest.config.cts": "", "/repo/b/package.json": pkg("vitest"), "/repo/b/vite.config.cjs": "" });
    expect((await findTraceTargets(fs, ROOT)).map((t) => t.vitestConfig?.replace(/\\/g, "/").split("/").pop())).toEqual(["vitest.config.cts", "vite.config.cjs"]);
  });

  it("reads the package manager from the nearest lockfile walking up, defaulting to npm", async () => {
    const fs = fakeFs({
      "/repo/yarn.lock": "",
      "/repo/web/package.json": pkg("node --test"),
      "/repo/svc/package-lock.json": "{}",
      "/repo/svc/api/package.json": pkg("node --test"),
      "/repo/svc/bun/bun.lockb": "",
      "/repo/svc/bun/package.json": pkg("node --test"),
    });
    const by = Object.fromEntries((await findTraceTargets(fs, ROOT)).map((t) => [t.rel, t.packageManager]));
    expect(by).toEqual({ web: "yarn", "svc/api": "npm", "svc/bun": "bun" });
    const none = await findTraceTargets(fakeFs({ "/repo/package.json": pkg("node --test") }), ROOT);
    expect(none[0]?.packageManager).toBe("npm");
  });

  it("falls back to a vite config for vitest and skips node_modules, dist and other generated folders and anything deeper than 3", async () => {
    const fs = fakeFs({
      "/repo/a/package.json": pkg("vitest"),
      "/repo/a/vite.config.mjs": "",
      "/repo/node_modules/x/package.json": pkg("vitest"),
      "/repo/dist/package.json": pkg("vitest"),
      "/repo/.builderforce/package.json": pkg("vitest"),
      "/repo/l1/l2/l3/package.json": pkg("node --test"),
      "/repo/l1/l2/l3/l4/package.json": pkg("node --test"),
    });
    const targets = await findTraceTargets(fs, ROOT);
    expect(targets.map((t) => t.rel)).toEqual(["a", "l1/l2/l3"]);
    expect(targets[0]?.vitestConfig?.replace(/\\/g, "/")).toMatch(/a\/vite\.config\.mjs$/);
  });
});

describe("scriptConfigOf", () => {
  it("reads --config / -c in each spelling, unquoted", () => {
    expect(scriptConfigOf("vitest run --config vitest.ci.ts")).toBe("vitest.ci.ts");
    expect(scriptConfigOf("vitest -c=./a/v.mts")).toBe("./a/v.mts");
    expect(scriptConfigOf("vitest run --config='my dir/x.ts'")).toBe("my dir/x.ts");
    expect(scriptConfigOf("vitest run")).toBeNull();
    expect(scriptConfigOf("vitest run --coverage")).toBeNull();
  });
});
