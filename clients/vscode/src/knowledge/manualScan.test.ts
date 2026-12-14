import { expect, it, vi } from "vitest";
import { knowledgePrefetchExecutors, KNOWLEDGE_REVIEW_DIR, OPEN_KNOWLEDGE_REVIEW_COMMAND } from "@builderforce/agent-tools/prefetch";

const mocks = vi.hoisted(() => ({ readDirectory: vi.fn(), readFile: vi.fn(), pick: vi.fn(), scopes: vi.fn(), warn: vi.fn() }));
vi.mock("./knowledgeFs", () => ({ vscodeKnowledgeFs: () => mocks }));
vi.mock("./knowledgeService", () => ({ openRoot: () => ({ store: { scopes: mocks.scopes } }) }));
vi.mock("./graphWorker", () => ({}));
vi.mock("vscode", () => ({
  Uri: class {}, l10n: { t: (text: string) => text }, workspace: { workspaceFolders: [] },
  window: { showOpenDialog: mocks.pick, showWarningMessage: mocks.warn },
}));
import { rootModules, rememberModuleFiles } from "./rootModules";
import { knowledgeFolder } from "./knowledgeFolder";
import { storedPackScope } from "./packs/packReview";

it("regression: opening chat knowledge before a scan never lists directories, and after a scan only listed config files are probed", async () => {
  const root = { rootId: "manual", rootPath: "/ws", title: "ws" };
  mocks.readFile.mockResolvedValue(new TextEncoder().encode("{}"));
  await rootModules(root, () => []);
  expect(mocks.readDirectory).not.toHaveBeenCalled();
  mocks.readFile.mockClear();
  rememberModuleFiles(root, [{ path: "src/a.ts" }, { path: "src/tsconfig.json" }]);
  await rootModules(root, () => []);
  expect(mocks.readFile.mock.calls.map(([path]) => path)).toEqual(["/ws/src/tsconfig.json"]);
  expect(mocks.readDirectory).not.toHaveBeenCalled();
});

it("regression: a chat review opens the Visualizer for the named folder without a plan or walk", async () => {
  const executors = knowledgePrefetchExecutors({ rootId: () => "r", showGraph: vi.fn() });
  const review = executors[KNOWLEDGE_REVIEW_DIR]!;
  expect(review.preview).toBeUndefined();
  const reply = await review.run("review ./contracts", new AbortController().signal);
  expect(reply?.chips?.[0]).toMatchObject({ command: OPEN_KNOWLEDGE_REVIEW_COMMAND, args: { dir: "contracts" } });
});

it("regression: pack creation and update require an existing reviewed scope and keep its review timestamp", async () => {
  const root = { rootId: "ws", rootPath: "/ws", folderPath: "/ws", title: "ws", rel: "" };
  mocks.scopes.mockResolvedValueOnce([]).mockResolvedValueOnce([{ rootId: "ws", lastReviewedAt: "2026-12-13" }]);
  await expect(storedPackScope({} as never, root)).resolves.toBeUndefined();
  expect(mocks.warn).toHaveBeenCalledOnce();
  await expect(storedPackScope({} as never, root)).resolves.toEqual({ reviewedAt: "2026-12-13" });
});

it("selects a single folder using the calling command's label and returns its URI", async () => {
  const uri = { fsPath: "/ws" };
  mocks.pick.mockResolvedValue([uri]);
  expect(await knowledgeFolder(undefined, "Pick folder")).toBe(uri);
  expect(mocks.pick).toHaveBeenCalledWith({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false, openLabel: "Pick folder" });
});
