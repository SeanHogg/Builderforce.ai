import { beforeEach, expect, it, vi } from "vitest";
import type { SecretStorage } from "vscode";
import type { ComposerCommandText } from "@builderforce/composer-commands";
import { fakeWorkspacePort } from "@builderforce/composer-commands/testing";

const state = vi.hoisted(() => ({
  workspace: { isTrusted: true, textDocuments: [], findFiles: vi.fn(async () => []) },
  plan: { files: [], plan: { skipped: [] } },
  review: vi.fn(async () => ({ aborted: false, readErrors: 0, extractErrors: 0 })),
  lint: vi.fn(),
}));
vi.mock("vscode", () => ({
  workspace: state.workspace, Uri: { file: (path: string) => ({ fsPath: path }) }, RelativePattern: class {},
  l10n: { t: (s: string, ...args: unknown[]) => s.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)])) },
}));
vi.mock("../tools/localCapabilities", () => ({
  buildLocalCapabilityProvider: () => ({ repoRead: { listFiles: async () => ({ ok: true, paths: [] }) } }),
}));
vi.mock("./scanLint", async importOriginal => ({
  ...await importOriginal<typeof import("./scanLint")>(), scanLint: state.lint,
}));
vi.mock("@builderforce/agent-tools/knowledge", () => ({ CODE_BADGES: { coverage: "coverage" } }));
vi.mock("./scanTestCases", () => ({ scanTestCases: async () => ({ count: 0, unmeasured: 0, details: [] }) }));
vi.mock("../knowledge/hostMemoryLow", () => ({ assertHostMemoryResampled: async () => {} }));
vi.mock("../knowledge/knowledgeRoots", () => ({ rootForPath: () => ({ rootId: "root" }) }));
vi.mock("../knowledge/knowledgeService", () => ({
  workspaceFolders: () => [{ path: "/repo" }],
  reviewRoot: () => ({ backgroundPlan: async () => state.plan, run: state.review }),
  loadGraph: async () => ({ nodes: [], stats: {}, findings: [{ kind: "security-risk", nodes: ["src/example.ts"] }] }),
}));
import { scanExecutor } from "./scan";

const port = fakeWorkspacePort([{ path: "/repo", name: "repo" }]);
const run = (fix: boolean) => scanExecutor({} as SecretStorage, port, {} as ComposerCommandText, fix)({});
const findings = { files: [{ filePath: "/repo/example.ts", messages: [{ ruleId: "semi", message: "semicolon", fix: {} }] }] };
const clean = { files: [{ filePath: "/repo/example.ts", messages: [] }] };

beforeEach(() => { vi.clearAllMocks(); state.lint.mockReset(); state.workspace.isTrusted = true; });

it("regression: /scan shares Visualizer findings, marks absent coverage, and offers a fix without writing", async () => {
  state.lint.mockResolvedValue(findings);
  const reply = await run(false);
  expect(reply).toMatchObject({ actions: [{ command: "/scan-fix" }], lines: expect.arrayContaining([
    "security-risk · src/example.ts", "Line coverage unavailable. Import an LCOV or Istanbul coverage report.",
  ]) });
  expect(state.lint.mock.calls.map(call => call[1])).toEqual([false]);
  expect(state.review).toHaveBeenCalledWith({ plan: state.plan, judgeFiles: 0, modelCalls: 0 });
});

it("regression: /scan-fix verifies edits with a separate read-only check", async () => {
  state.lint.mockResolvedValueOnce(findings).mockResolvedValueOnce(clean).mockResolvedValueOnce(clean);
  expect(await run(true)).toMatchObject({ lines: expect.arrayContaining(["ESLint findings cleared on recheck: 1"]) });
  expect(state.lint.mock.calls.map(call => call[1])).toEqual([false, true, false]);
});

it("counts all lint findings and offers fixes beyond the displayed rows", async () => {
  const messages = Array.from({ length: 81 }, (_, i) => ({ message: `issue ${i}`, fix: i === 80 }));
  state.lint.mockResolvedValue({ files: [{ filePath: "/repo/example.ts", messages }] });
  const reply = await run(false);
  expect(reply).toMatchObject({ actions: [{ command: "/scan-fix" }], lines: expect.arrayContaining([
    "ESLint findings: 81. Showing 80.",
  ]) });
  expect(reply.lines?.some(line => line.endsWith("issue 80"))).toBe(false);
});

it("regression: /scan does not lint .builderforce/cache", async () => {
  state.lint.mockResolvedValue(clean);
  await run(false);
  const excludes = (state.workspace.findFiles.mock.calls as unknown as unknown[][]).map(call => call[1]);
  expect(excludes.length).toBeGreaterThan(0);
  for (const exclude of excludes) expect(exclude).toContain(".builderforce");
});

it("regression: every ESLint failure line names the project folder", async () => {
  state.lint.mockResolvedValue({ error: { kind: "missing" } });
  const reply = await run(false);
  expect(reply).toMatchObject({ lines: expect.arrayContaining(["ESLint is not installed for repo."]) });
});

it("regression: an untrusted folder never executes workspace checks", async () => {
  state.workspace.isTrusted = false;
  expect(await run(true)).toMatchObject({ tone: "error" });
  expect(state.lint).not.toHaveBeenCalled();
});

it("regression: a graph review failure after planning reaches the command caller", async () => {
  state.lint.mockResolvedValue(clean);
  state.review.mockRejectedValueOnce(new Error("graph write failed"));
  expect(await run(false)).toMatchObject({
    tone: "error",
    lines: expect.arrayContaining([expect.stringContaining("graph write failed")]),
  });
  expect(state.review).toHaveBeenCalledOnce();
});
