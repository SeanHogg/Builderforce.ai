/**
 * AE-G077 Phase 2 call site: a finished person's review (`reviewRoot(...).run`) hands the folder's extract-cache sweep the root, the
 * folder, the content hashes of the files it listed and a busy gate — through `sweepAfterReview`, never the bare collector.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localSqliteAvailable } from "@builderforce/agent-tools/node-local-sqlite";

const mocks = vi.hoisted(() => ({
  folder: "",
  files: new Map<string, string>(),
  fixture: {} as Record<string, string>,
  sweep: vi.fn(async (..._args: unknown[]) => 0),
}));

vi.mock("vscode", () => ({
  workspace: { get workspaceFolders() { return [{ uri: { fsPath: mocks.folder } }]; } },
  window: {},
  l10n: { t: (m: string) => m },
}));
vi.mock("../bfApi", () => ({ fetchAuthed: async () => new Response("{}", { status: 429 }) }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => undefined }));
vi.mock("../tools/capabilityContext", () => ({ currentCapabilityInputs: () => ({ signedIn: false, synchronize: false, gatewayInference: false, connectedFeatures: false }) }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn(), reportExtensionError: vi.fn() }));
vi.mock("../tools/localCapabilities", () => ({ buildLocalCapabilityProvider: () => ({}) }));
vi.mock("../workspace/workspaceSymbols", () => ({ workspaceSymbolIndex: () => ({ filesUnder: async () => [] }) }));
vi.mock("./index/hostKnowledgeIndex", () => ({ getHostKnowledgeIndex: async () => undefined }));
vi.mock("./knowledgeFs", () => ({
  vscodeKnowledgeFs: () => ({ readDirectory: async () => { throw new Error("ENOENT"); }, stat: async () => { throw new Error("ENOENT"); }, readFile: async () => new Uint8Array() }),
  workspaceKnowledgeFiles: () => ({
    read: async (name: string) => mocks.files.get(name),
    write: async (name: string, text: string) => { mocks.files.set(name, text); },
  }),
}));
vi.mock("./vscodeDirectorySource", () => ({
  createDirectorySource: (o: { rootId: string; title: string }) => ({
    rootId: o.rootId,
    title: o.title,
    skippedFolders: () => [],
    async *list() {
      for (const [p, text] of Object.entries(mocks.fixture)) yield { path: p, hash: `h:${p}:${text.length}`, size: text.length };
    },
    async read(p: string) {
      return { id: p, tenantId: "code", title: p, content: { kind: "text", text: mocks.fixture[p] ?? "", mediaType: "text/typescript" } };
    },
  }),
  EVENT_LOOP_YIELD_EVERY: 250,
  eventLoopYield: async () => undefined,
}));
vi.mock("./knowledgeJudgement", () => ({ editorJudgement: async () => undefined, judgeConfigured: async () => false }));
vi.mock("@builderforce/agent-tools/prefetch", () => ({ readPartitions: async () => undefined }));
vi.mock("@builderforce/agent-tools/node-git-history", () => ({ gitHistoryPort: async () => undefined }));
vi.mock("@builderforce/code/graph", () => ({ repoMapPort: {} }));
vi.mock("@seanhogg/builderforce-brain-embedded", () => ({ NOT_SIGNED_IN: "not-signed-in" }));
vi.mock("@builderforce/agent-tools/knowledge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@builderforce/agent-tools/knowledge")>()),
  workspaceCodeAnalyzers: () => ({ analyse: async () => [] }),
}));
vi.mock("./postReviewSweep", () => ({ sweepAfterReview: (...args: unknown[]) => mocks.sweep(...args) }));

import { forgetRootPorts } from "@builderforce/agent-tools/knowledge";
import { closeFolderKnowledge } from "./folderKnowledge";
import { reviewRoot } from "./knowledgeService";
import { rootForPath } from "./knowledgeRoots";
import { disposeReplicas } from "./knowledgeReplica";

beforeEach(() => {
  mocks.sweep.mockClear();
  mocks.fixture = { "src/a.ts": "export const a = 1;\n", "src/b.ts": "import { a } from \"./a\";\nexport const b = a;\n" };
  mocks.folder = fs.mkdtempSync(path.join(os.tmpdir(), "bf-postsweep-"));
});
afterEach(async () => { await disposeReplicas(); await closeFolderKnowledge(); forgetRootPorts(); });

describe.skipIf(!localSqliteAvailable())("knowledgeService reviewRoot().run", () => {
  it("regression: after the review it sweeps the folder's extract cache through sweepAfterReview with the plan's hashes", async () => {
    const root = rootForPath(mocks.folder, [{ path: mocks.folder }])!;
    const review = reviewRoot({} as never, root);
    const planned = await review.plan();
    await review.run({ plan: planned });
    expect(mocks.sweep).toHaveBeenCalledTimes(1);
    const deps = mocks.sweep.mock.calls[0]![0] as { rootId: string; folderPath: string; listed: string[]; busy: () => boolean };
    expect(deps.rootId).toBe(root.rootId);
    expect(deps.folderPath).toBe(root.folderPath);
    expect(deps.listed).toEqual(planned.files.map((f) => f.hash));
    expect(deps.listed.length).toBe(2);
    expect(deps.busy()).toBe(false); // the review has ended
  }, 60_000);

  it("a review with no plan sweeps with no listed hashes (the manifests' retained hashes alone)", async () => {
    const root = rootForPath(mocks.folder, [{ path: mocks.folder }])!;
    await reviewRoot({} as never, root).run({});
    expect((mocks.sweep.mock.calls[0]![0] as { listed: string[] }).listed).toEqual([]);
  }, 60_000);
});
