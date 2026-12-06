import { readFileSync } from "node:fs";
import * as path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@builderforce/agent-tools", () => {
  const ANALYZERS = [
    { name: "import-graph", version: "1.0.0+oxc-0.161.0", bin: "import-graph", packages: [] },
    { name: "jscpd", version: "4.0.5", bin: "jscpd", packages: ["jscpd@4.0.5"] },
    { name: "knip", version: "5.30.0", bin: "knip", packages: ["knip@5.30.0"] },
  ];
  let bundled: unknown;
  return { ANALYZERS, setBundledAnalyzers: (v: unknown) => { bundled = v; }, bundledAnalyzers: () => bundled };
});

import { bundledAnalyzers } from "@builderforce/agent-tools";
import { registerBundledAnalyzers, resolveBundledAnalyzers, type AnalyzerFs } from "./bundledAnalyzers";

const DIR = path.join("/ext", "out", "analyzers");
const pkg = (name: string) => path.join(DIR, "node_modules", name, "package.json");
const fakeFs = (manifests: Record<string, object>, present: string[]): AnalyzerFs => ({
  readText: (file) => (manifests[file] ? JSON.stringify(manifests[file]) : undefined),
  exists: (file) => present.includes(file),
});

afterEach(() => vi.clearAllMocks());

describe("bundled analyzer resolution", () => {
  it("resolves each pinned package's bin, and the in-house script, to an absolute forward-slash entry", () => {
    const entries = resolveBundledAnalyzers(DIR, fakeFs(
      {
        [pkg("jscpd")]: { version: "4.0.5", bin: { jscpd: "./bin/jscpd", other: "bin/other.js" } },
        [pkg("knip")]: { version: "5.30.0", bin: "bin/knip.js" },
      },
      [
        path.join(DIR, "import-graph.mjs"),
        path.join(DIR, "node_modules", "jscpd", "./bin/jscpd"),
        path.join(DIR, "node_modules", "knip", "bin/knip.js"),
      ],
    ));
    expect(Object.keys(entries).sort()).toEqual(["import-graph", "jscpd", "knip"]);
    for (const entry of Object.values(entries)) expect(entry).not.toContain("\\");
    expect(entries.jscpd).toMatch(/jscpd\/bin\/jscpd$/);
  });

  it("regression: the in-house import graph is its bundled script beside node_modules, never a package, and absent when not built", () => {
    expect(resolveBundledAnalyzers(DIR, fakeFs({}, [path.join(DIR, "import-graph.mjs")]))).toEqual({
      "import-graph": expect.stringMatching(/\/ext\/out\/analyzers\/import-graph\.mjs$/),
    });
    const packaged = path.join(DIR, "node_modules", "import-graph", "x.js");
    expect(resolveBundledAnalyzers(DIR, fakeFs({ [pkg("import-graph")]: { version: "1.0.0+oxc-0.161.0", bin: "x.js" } }, [packaged]))).toEqual({});
  });

  it("gives no entry to a missing package, a wrong version, or a missing script", () => {
    const entries = resolveBundledAnalyzers(DIR, fakeFs(
      {
        [pkg("jscpd")]: { version: "4.0.0", bin: { jscpd: "bin/x.mjs" } },
        [pkg("knip")]: { version: "5.30.0", bin: "bin/knip.js" },
      },
      [],
    ));
    expect(entries).toEqual({});
  });

  it("registers the entries with the runner so it never falls back to npm exec", () => {
    const entries = registerBundledAnalyzers("/definitely/not/installed");
    expect(entries).toEqual({});
    // An empty record is still 'a host that bundles': every analyzer reads not_measured, none is downloaded.
    expect(bundledAnalyzers()).toEqual({});
  });
});

describe("pins", () => {
  it("analyzers/package.json pins exactly the npm packages the REAL runner and the import graph run on", async () => {
    // The package is mocked above; the pins come from their own tiny module (the real values, no heavy imports).
    const real = await import("../../../../packages/agent-tools/src/analyzerPins");
    const manifest = JSON.parse(readFileSync(path.join(__dirname, "..", "..", "analyzers", "package.json"), "utf8")) as { dependencies: Record<string, string> };
    expect(manifest.dependencies).toEqual(real.BUNDLED_NPM_PINS);
    expect(real.BUNDLED_NPM_PINS).toMatchObject({ jscpd: real.ANALYZER_VERSIONS.jscpd, knip: real.ANALYZER_VERSIONS.knip });
    expect(real.ANALYZER_VERSIONS["import-graph"]).toContain(real.OXC_PINS["oxc-parser"]);
  });
});
