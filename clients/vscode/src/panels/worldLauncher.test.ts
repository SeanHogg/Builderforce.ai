import { describe, expect, it, vi } from "vitest";

const editor = vi.hoisted(() => ({
  commands: new Map<string, () => unknown>(),
  executed: [] as string[],
  visibility: undefined as undefined | ((e: { visible: boolean }) => void),
  view: { badge: undefined as unknown },
  disposed: 0,
}));
vi.mock("vscode", () => {
  const disposable = () => ({ dispose: () => { editor.disposed += 1; } });
  return {
    Disposable: { from: (...parts: { dispose(): void }[]) => ({ dispose: () => parts.forEach((part) => part.dispose()) }) },
    TreeItem: class {},
    l10n: { t: (message: string) => message },
    commands: {
      executeCommand: async (id: string) => { editor.executed.push(id); },
      registerCommand: (id: string, run: () => unknown) => { editor.commands.set(id, run); return disposable(); },
    },
    window: {
      createTreeView: () => Object.assign(editor.view, disposable(), {
        onDidChangeVisibility: (listener: (e: { visible: boolean }) => void) => { editor.visibility = listener; return disposable(); },
      }),
    },
  };
});
vi.mock("../diagnostics/errorReporter", () => ({ surfaceError: vi.fn() }));

import { surfaceError } from "../diagnostics/errorReporter";
import { RESTORED_VIEW_MS, WorldLauncher, registerWorldLauncher, type WorldLauncherPorts } from "./worldLauncher";

/** Ports that record the order of their calls, and a clock. */
function setup(over: Partial<WorldLauncherPorts> = {}) {
  const calls: string[] = [];
  let time = 0;
  const step = (name: string) => async () => { calls.push(name); };
  const report = vi.fn();
  const launcher = new WorldLauncher({
    openWorld: step("world"), openChat: step("chat"), leaveSidebar: step("leave"), focusChat: step("focus"), report, now: () => time, ...over,
  });
  return { launcher, calls, report, pass: (ms: number) => { time += ms; } };
}

describe("the BuilderForce icon", () => {
  it("opens the World and the chat, then closes the sidebar and leaves the cursor in the chat", async () => {
    const { launcher, calls, pass } = setup();
    pass(RESTORED_VIEW_MS);
    await expect(launcher.onVisibility(true)).resolves.toBe(true);
    expect(calls).toEqual(["world", "chat", "leave", "focus"]);
  });

  it("regression: one press is one launch, and closing the sidebar does not start another", async () => {
    let launcher!: WorldLauncher;
    const calls: string[] = [];
    const made = setup({
      openWorld: async () => { calls.push("world"); },
      // The editor reports the view hidden, and may report it shown again, while the launch is still running.
      leaveSidebar: async () => { void launcher.onVisibility(false); void launcher.onVisibility(true); },
    });
    launcher = made.launcher;
    made.pass(RESTORED_VIEW_MS);
    await launcher.onVisibility(true);
    await launcher.onVisibility(false);
    expect(calls).toEqual(["world"]);
  });

  it("regression: a view restored with the window does not open the World unasked", async () => {
    const { launcher, calls, pass } = setup();
    pass(RESTORED_VIEW_MS - 1);
    await expect(launcher.onVisibility(true)).resolves.toBe(false);
    expect(calls).toEqual([]);
    // Its button still works at once.
    await launcher.launch();
    expect(calls[0]).toBe("world");
  });

  it("keeps the sidebar, with its button, when opening fails, says why, and can try again", async () => {
    const failure = new Error("no session");
    const openWorld = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue(undefined);
    const { launcher, calls, report } = setup({ openWorld });
    await expect(launcher.launch()).resolves.toBe(false);
    expect(report).toHaveBeenCalledWith(failure);
    expect(calls).toEqual([]);
    await expect(launcher.launch()).resolves.toBe(true);
    expect(calls).toEqual(["chat", "leave", "focus"]);
  });
});

describe("registerWorldLauncher", () => {
  const open = () => ({ openWorld: vi.fn(async () => undefined), openChat: vi.fn(async () => undefined), focusChat: vi.fn(async () => true) });

  it("regression: leaves the sidebar on another view before closing it, so opening it again does not launch", async () => {
    editor.executed.length = 0;
    const ports = open();
    registerWorldLauncher(ports);
    await editor.commands.get("builderforce.openWorldAndChat")!();
    expect(ports.openChat).toHaveBeenCalledTimes(1);
    expect(editor.executed).toEqual(["workbench.view.explorer", "workbench.action.closeSidebar"]);
  });

  it("opens nothing at registration, badges the icon, and tells the person when opening failed", async () => {
    const ports = open();
    const view = registerWorldLauncher(ports);
    expect(ports.openWorld).not.toHaveBeenCalled();
    view.setBadge({ value: 3, tooltip: "three" });
    expect(editor.view.badge).toEqual({ value: 3, tooltip: "three" });
    ports.openWorld.mockRejectedValueOnce(new Error("offline"));
    await editor.commands.get("builderforce.openWorldAndChat")!();
    expect(surfaceError).toHaveBeenCalledWith(expect.any(Error), "command:openWorldAndChat", expect.stringContaining("try again"));
    editor.disposed = 0;
    view.dispose();
    expect(editor.disposed).toBe(3);
  });
});
