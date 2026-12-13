import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { createOxcParse, loadOxc, type OxcLoadDeps } from "./oxcParse";

const ANALYZERS = path.join("ext", "out", "analyzers");
const FALLBACK = path.join("ext", "src", "somewhere");
const MANIFEST = path.join(ANALYZERS, "node_modules", "oxc-parser", "package.json");
const ENTRY = path.resolve("oxc", "index.js");

function deps(opts: { installed: boolean; importUrl?: (url: string) => Promise<unknown> }) {
  const anchors: string[] = [];
  const resolve = vi.fn((_id: string) => ENTRY);
  const importUrl = vi.fn(opts.importUrl ?? (async () => ({ parseSync: (file: string, source: string) => ({ file, source }) })));
  const value: OxcLoadDeps = {
    analyzersDir: ANALYZERS,
    fallbackDir: FALLBACK,
    exists: (file) => opts.installed && file === MANIFEST,
    resolveFrom: (dir) => { anchors.push(dir); return resolve; },
    importUrl,
  };
  return { value, anchors, resolve, importUrl };
}

describe("oxcParse", () => {
  it("regression: resolves from the bundled analyzers install when it exists and IMPORTS it by file URL (ESM-only)", async () => {
    const d = deps({ installed: true });
    const result = await createOxcParse(d.value)("a.ts", "const a = 1;");
    expect(d.anchors).toEqual([ANALYZERS]);
    expect(d.resolve).toHaveBeenCalledWith("oxc-parser");
    expect(d.importUrl).toHaveBeenCalledWith(pathToFileURL(ENTRY).href);
    expect(result).toEqual({ file: "a.ts", source: "const a = 1;" });
  });

  it("regression: falls back to the injected anchor (the real one) when the install is absent", async () => {
    const d = deps({ installed: false });
    await loadOxc(d.value);
    expect(d.anchors).toEqual([FALLBACK]);
  });

  it("regression: a load failure rejects, never resolves to an empty result", async () => {
    const d = deps({ installed: true, importUrl: async () => { throw new Error("Cannot find module 'oxc-parser'"); } });
    const parse = createOxcParse(d.value);
    await expect(parse("a.ts", "x")).rejects.toThrow(/oxc-parser/);
    await expect(parse("b.ts", "y")).rejects.toThrow(/oxc-parser/);
  });

  it("regression: a REJECTED load is not cached: the next call retries and can succeed", async () => {
    let attempts = 0;
    const d = deps({
      installed: true,
      importUrl: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error("transient");
        return { parseSync: (file: string) => ({ file }) };
      },
    });
    const parse = createOxcParse(d.value);
    await expect(parse("a.ts", "x")).rejects.toThrow("transient");
    await expect(parse("b.ts", "y")).resolves.toEqual({ file: "b.ts" });
    expect(attempts).toBe(2);
  });

  it("loads the module once across parses", async () => {
    const d = deps({ installed: true });
    const parse = createOxcParse(d.value);
    await parse("a.ts", "1");
    await parse("b.ts", "2");
    expect(d.importUrl).toHaveBeenCalledTimes(1);
  });
});
