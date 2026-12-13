import { describe, expect, it, vi } from "vitest";

/**
 * A local chat the local-work command deletes (the linked ticket failed after the chat was made) is a CLOSED chat: the run host is told
 * (`BrainRunHost.chatClosed`), as the Sessions tree's delete and archive tell it, so what it kept for the chat's owners is released.
 */
const fakes = vi.hoisted(() => {
  const handlers = new Map<string, (...args: unknown[]) => unknown>();
  const persistence = { createChat: vi.fn(async () => ({ id: 41 })), deleteChat: vi.fn(async () => undefined) };
  const repo = { getProject: vi.fn(async () => ({ id: "p1" })), createProject: vi.fn(), createTicket: vi.fn(async () => { throw new Error("ticket store down"); }) };
  return { handlers, persistence, repo };
});

vi.mock("vscode", () => ({
  window: { createTreeView: vi.fn(() => ({ dispose: () => undefined })), showQuickPick: vi.fn(), showInputBox: vi.fn(), showInformationMessage: vi.fn() },
  commands: { registerCommand: vi.fn((id: string, handler: (...args: unknown[]) => unknown) => { fakes.handlers.set(id, handler); return { dispose: () => undefined }; }) },
  l10n: { t: (text: string) => text },
}));
vi.mock("../localFirst/localFirstStore", () => ({
  localBrainApplication: () => ({
    store: {},
    deviceId: "d",
    durableStore: { view: async () => ({ records: [] }) },
    persistence: fakes.persistence,
    identity: { clientIdFor: async () => "chat-client-41" },
  }),
}));
vi.mock("./localWorkRepository", () => ({ createLocalWorkRepository: () => fakes.repo }));
vi.mock("./localWorkTreeProvider", () => ({ LocalWorkTreeProvider: class { dispose() {} refresh() {} }, ticketStatusText: (value: string) => value }));
vi.mock("../workspace/openWorkspace", () => ({ openWorkspace: vi.fn() }));
vi.mock("../projects/createProjectInteractive", () => ({ promptForProjectName: vi.fn() }));
vi.mock("../sync/syncStatusPresenter", () => ({ presentRecordSyncStatus: vi.fn() }));
vi.mock("../diagnostics/errorReporter", () => ({ surfaceError: vi.fn() }));

import { registerLocalWork } from "./registerLocalWork";

describe("registerLocalWork: closing a chat it deleted", () => {
  it("regression: a linked ticket that fails after its chat was made deletes the chat AND tells the run host the chat is closed", async () => {
    const closed = vi.fn();
    registerLocalWork({ subscriptions: [] } as never, closed);
    const create = fakes.handlers.get("builderforce.localWork.createLinkedTicket")!;
    await expect(create({ projectId: "p1", title: "Fix the parser" })).rejects.toThrow("ticket store down");
    expect(fakes.persistence.deleteChat).toHaveBeenCalledWith(41);
    expect(closed).toHaveBeenCalledWith(41);
  });

  it("regression: the run host is told BEFORE the chat is deleted (the one removal sequence), not after", async () => {
    const order: string[] = [];
    fakes.persistence.deleteChat.mockImplementationOnce(async () => { order.push("delete"); return undefined; });
    registerLocalWork({ subscriptions: [] } as never, () => { order.push("stop"); });
    const create = fakes.handlers.get("builderforce.localWork.createLinkedTicket")!;
    await expect(create({ projectId: "p1", title: "Fix the parser" })).rejects.toThrow("ticket store down");
    expect(order).toEqual(["stop", "delete"]);
  });

  it("regression: a cleanup that fails is reported, and the ticket's own error is still the one thrown", async () => {
    fakes.persistence.deleteChat.mockImplementationOnce(async () => { throw new Error("disk"); });
    registerLocalWork({ subscriptions: [] } as never);
    const create = fakes.handlers.get("builderforce.localWork.createLinkedTicket")!;
    await expect(create({ projectId: "p1", title: "Fix the parser" })).rejects.toThrow("ticket store down");
    const { surfaceError } = await import("../diagnostics/errorReporter");
    expect(surfaceError).toHaveBeenCalledWith(expect.objectContaining({ message: "disk" }), "command:localWork.createLinkedTicket.cleanup", expect.stringContaining("Could not remove the chat"));
  });

  it("works with no host to tell (the activation order may not have one yet)", async () => {
    registerLocalWork({ subscriptions: [] } as never);
    const create = fakes.handlers.get("builderforce.localWork.createLinkedTicket")!;
    await expect(create({ projectId: "p1", title: "Fix the parser" })).rejects.toThrow("ticket store down");
  });
});
