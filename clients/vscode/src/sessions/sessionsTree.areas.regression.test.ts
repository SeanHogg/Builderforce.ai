import { afterEach, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  EventEmitter: class { event = () => ({ dispose: () => undefined }); fire() {} dispose() {} },
  TreeItem: class { constructor(readonly label: string) {} },
  ThemeIcon: class {},
  MarkdownString: class { constructor(readonly value: string) {} },
  TreeItemCollapsibleState: { None: 0, Expanded: 2 },
  Uri: { parse: (value: string) => value },
  l10n: { t: (text: string) => text },
}));
vi.mock("../gateway/gateway", () => ({ SECRET_KEY: "key" }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => undefined, onProjectChange: () => ({ dispose: () => undefined }) }));
vi.mock("../project/projectNames", () => ({ projectLabel: () => "" }));
vi.mock("../diagnostics/attention", () => ({ attentionFor: () => undefined, attentionIcon: vi.fn(), attentionDescriptionPrefix: vi.fn() }));
vi.mock("./sessionsSnapshotStore", () => ({
  SessionsSnapshotStore: class {
    current = { sessions: [], chats: [], projectNameById: new Map(), agentNames: new Map([["w-1", "Ada Maria Lopez"], ["w-2", "Bo"]]), agentAreas: new Map([["w-1", "reach"]]) };
    onDidChange() {}
    dispose() {}
  },
}));

import { AGENT_COLOUR_SLOTS, agentColourSlot } from "@builderforce/agent-world/identity";
import { sessionsLibraryRows } from "./sessionsLibrary";
import { SessionsTreeProvider } from "./sessionsTree";

const subscriptions: { dispose(): void }[] = [];
afterEach(() => { subscriptions.splice(0).forEach((part) => part.dispose()); });

it("regression: an agent in the Sessions list wears the area the workspace gave it, and the shared initials", () => {
  const globalState = { get: (_key: string, fallback: unknown) => fallback, update: async () => undefined };
  const tree = new SessionsTreeProvider({} as never, { globalState, subscriptions } as never);
  const participants = ["w-1", "w-2"].map((ref) => ({ ref, kind: "agent" }));
  const [row] = sessionsLibraryRows({ sessions: [], chats: [{ id: 1, title: "Launch", projectId: null, participants }] });
  const item = tree.getTreeItem({ nodeType: "item", group: "all", row: row! });
  const svg = Buffer.from(String(item.iconPath).split("base64,")[1]!, "base64").toString();
  expect(svg).toContain(AGENT_COLOUR_SLOTS[agentColourSlot({ id: "w-1", area: "reach" })]!.hex);
  expect(item.description).toContain("AL BO");
});
