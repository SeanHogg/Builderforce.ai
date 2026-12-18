import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  /** The folder's files, as the workspace read serves them. */
  files: new Map<string, string>(),
  /** The files each repo-map extraction read, in order. */
  extracted: [] as string[],
  /** Providers built, per folder. */
  built: [] as string[],
}));

vi.mock("../tools/localCapabilities", () => ({
  buildLocalCapabilityProvider: (folder: string) => {
    h.built.push(folder);
    return {
      capabilities: new Set(),
      repoRead: {
        listFiles: async () => ({ ok: true, paths: [...h.files.keys()] }),
        readFile: async (path: string) => (h.files.has(path) ? { ok: true, content: h.files.get(path)! } : { ok: false, error: "missing" }),
      },
    };
  },
}));
vi.mock("../runDelta/analyzers/l3Binding", () => ({ indexerL3Binding: () => undefined }));
vi.mock("@builderforce/code/graph", async (importOriginal) => {
  const graph = await importOriginal<typeof import("@builderforce/code/graph")>();
  const extract = (path: string, content: string) => { h.extracted.push(path); return graph.extractFileFacts(path, content); };
  return { ...graph, repoMapPort: { ...graph.repoMapPort, createIndex: () => graph.repoMapPort.createIndex({ extract }) } };
});
vi.mock("@builderforce/agent-tools/knowledge", async (importOriginal) => {
  const knowledge = await importOriginal<typeof import("@builderforce/agent-tools/knowledge")>();
  // The job's repo-map read, exactly as the analysis makes it, with the analyzers left out.
  return { ...knowledge, analyseWorkspaceExtracted: async (deps: Parameters<typeof knowledge.readRepoGraph>[0]) => ({ graph: await knowledge.readRepoGraph(deps) }) };
});

import { runL3Job } from "./l3WorkerJob";

describe("L3 jobs on one folder share the folder's repo map", () => {
  // regression: every job built a fresh capability provider, so the repo map (held per workspace read) was rebuilt from scratch.
  it("regression: a second job on the folder re-extracts only the changed file", async () => {
    h.files.set("src/invoice.ts", "export function total(lines: number[]) { return lines.length; }\n");
    h.files.set("src/tax.ts", "import { total } from './invoice';\nexport const tax = (n: number[]) => total(n) * 0.2;\n");
    h.files.set("src/report.ts", "import { tax } from './tax';\nexport function report() { return tax([1]); }\n");
    const job = { folderPath: "/ws-reuse", rootId: "r" };

    await runL3Job(job);
    expect([...h.extracted].sort()).toEqual(["src/invoice.ts", "src/report.ts", "src/tax.ts"]);

    h.extracted.length = 0;
    h.files.set("src/tax.ts", "import { total } from './invoice';\nexport const vat = (n: number[]) => total(n) * 0.25;\n");
    await runL3Job(job);

    expect(h.extracted).toEqual(["src/tax.ts"]);
    expect(h.built).toEqual(["/ws-reuse"]);
  });
});
