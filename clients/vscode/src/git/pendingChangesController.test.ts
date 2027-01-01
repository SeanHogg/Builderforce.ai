import { beforeEach, describe, expect, it, vi } from "vitest";

const editor = vi.hoisted(() => ({ commands: new Map<string, (...args: unknown[]) => unknown>(), executeCommand: vi.fn(async (..._args: unknown[]) => undefined as unknown), warn: vi.fn() }));
vi.mock("vscode", () => ({
  EventEmitter: class {
    private readonly listeners = new Set<() => void>();
    event = (listener: () => void) => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; };
    fire = () => this.listeners.forEach((listener) => listener());
    dispose = () => this.listeners.clear();
  },
  Uri: { file: (path: string) => ({ path }) },
  l10n: { t: (message: string, arg: string) => message.replace("{0}", arg) },
  window: { showWarningMessage: editor.warn },
  commands: {
    executeCommand: editor.executeCommand,
    registerCommand: (id: string, run: () => unknown) => { editor.commands.set(id, run); return { dispose: () => editor.commands.delete(id) }; },
  },
}));
const git = vi.hoisted(() => ({ total: 0, moved: undefined as undefined | (() => void), refreshPendingChanges: vi.fn() }));
vi.mock("./gitChanges", () => ({
  detectPendingChanges: async () => ({ total: git.total, repos: [] }),
  refreshPendingChanges: git.refreshPendingChanges,
  watchPendingChanges: (listener: () => void) => { git.moved = listener; return { dispose: () => { git.moved = undefined; } }; },
}));

import { PendingChangesController, openPendingChange } from "./pendingChangesController";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("PendingChangesController", () => {
  beforeEach(() => { editor.executeCommand.mockReset().mockResolvedValue(undefined); editor.warn.mockClear(); git.total = 0; });

  it("counts what git reports, and again whenever git moves", async () => {
    git.total = 2;
    const changes = new PendingChangesController(async () => undefined);
    const heard = vi.fn();
    changes.onDidChange(heard);
    await flush();
    expect(changes.total).toBe(2);
    git.total = 0;
    git.moved!();
    await flush();
    expect(changes.total).toBe(0);
    expect(heard).toHaveBeenCalledTimes(2);
    changes.dispose();
    expect(editor.commands.size).toBe(0);
  });

  it("regression: the former Changes section's commands still work, and open the World's Changes", async () => {
    const openWorld = vi.fn(async () => undefined);
    const changes = new PendingChangesController(openWorld);
    const change = { path: "c:/p/a.ts", status: "modified" };
    await editor.commands.get("builderforce.openChange")!(change);
    await editor.commands.get("builderforce.reviewChanges")!();
    expect(openWorld.mock.calls).toEqual([[change], []]);
    await editor.commands.get("builderforce.openSourceControl")!();
    expect(editor.executeCommand).toHaveBeenCalledWith("workbench.view.scm");
    await editor.commands.get("builderforce.refreshChanges")!();
    expect(git.refreshPendingChanges).toHaveBeenCalledOnce();
    changes.dispose();
  });
});

describe("openPendingChange", () => {
  beforeEach(() => { editor.executeCommand.mockReset().mockResolvedValue(undefined); editor.warn.mockClear(); });

  it("opens the diff, or the file itself when there is nothing to compare it with", async () => {
    await openPendingChange({ path: "a.ts", status: "modified" } as never);
    expect(editor.executeCommand).toHaveBeenLastCalledWith("git.openChange", { path: "a.ts" });
    await openPendingChange({ path: "b.ts", status: "untracked" } as never);
    expect(editor.executeCommand).toHaveBeenLastCalledWith("vscode.open", { path: "b.ts" });
  });

  it("says so when neither can be opened", async () => {
    editor.executeCommand.mockRejectedValue(new Error("gone"));
    await openPendingChange({ path: "a.ts", status: "deleted" } as never);
    expect(editor.warn).toHaveBeenCalledWith(expect.stringContaining("a.ts"));
  });
});
