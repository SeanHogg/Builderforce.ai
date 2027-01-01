import { afterEach, expect, it, vi } from "vitest";

/* regression: a session nobody named stood in the list under the English text the API keeps for it, whatever the editor's language. */

vi.mock("vscode", () => ({
  EventEmitter: class { event = () => ({ dispose: () => undefined }); fire() {} dispose() {} },
  TreeItem: class { constructor(readonly label: string) {} },
  ThemeIcon: class {},
  MarkdownString: class { constructor(readonly value: string) {} },
  TreeItemCollapsibleState: { None: 0, Expanded: 2 },
  l10n: { t: (text: string) => (text === "Untitled Session" ? "Unbenannte Session" : text) },
}));
vi.mock("../gateway/gateway", () => ({ SECRET_KEY: "key" }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => undefined, onProjectChange: () => ({ dispose: () => undefined }) }));
vi.mock("../project/projectNames", () => ({ projectLabel: () => "" }));
vi.mock("../diagnostics/attention", () => ({ attentionFor: () => undefined, attentionIcon: vi.fn(), attentionDescriptionPrefix: vi.fn() }));
vi.mock("./sessionsSnapshotStore", () => ({ SessionsSnapshotStore: class { current = undefined; onDidChange() {} dispose() {} } }));

import { UNNAMED_SESSION } from "@builderforce/creation-canvas-contract";
import { sessionsLibraryRows } from "./sessionsLibrary";
import { SessionsTreeProvider } from "./sessionsTree";

const subscriptions: { dispose(): void }[] = [];
afterEach(() => { subscriptions.splice(0).forEach((part) => part.dispose()); });

function itemOf(title: string) {
  const globalState = { get: (_key: string, fallback: unknown) => fallback, update: async () => undefined };
  const tree = new SessionsTreeProvider({} as never, { globalState, subscriptions } as never);
  const [row] = sessionsLibraryRows({ sessions: [{ id: "s1", title, revision: 1, lastActivityAt: "2026-12-01T10:00:00.000Z" }], chats: [] });
  const item = tree.getTreeItem({ nodeType: "item", group: "all", row: row! });
  return { label: item.label, tooltip: (item.tooltip as { value: string }).value, opened: item.command!.arguments![0].title };
}

it.each([UNNAMED_SESSION, "Untitled board", ""])("regression: a session nobody named (%j) has the editor's own default as its row, its tooltip and the record it opens", (title) => {
  expect(itemOf(title)).toEqual({ label: "Unbenannte Session", tooltip: expect.stringContaining("**Unbenannte Session**"), opened: "Unbenannte Session" });
});

it("a name somebody gave stands as it is", () => {
  expect(itemOf("Budget")).toEqual({ label: "Budget", tooltip: expect.stringContaining("**Budget**"), opened: "Budget" });
});
