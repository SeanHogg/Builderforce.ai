import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const executeCommand = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("vscode", () => ({
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d)\}/g, (_all, n: string) => String(args[Number(n)])) },
  commands: { executeCommand },
}));
vi.mock("../../diagnostics/errorReporter", () => ({ reportExtensionError: vi.fn(async () => undefined) }));

import { reportExtensionError } from "../../diagnostics/errorReporter";
import { SECTIONS_GRACE_MS, SECTIONS_REPAINT_MS, SECTION_PAGE, WorldSectionsFeed, type SectionGroup } from "./feed";
import type { WorldSectionsFrame } from "./protocol";

interface Node { id: string; label: string; contextValue?: string; command?: { command: string; arguments?: unknown[] }; children?: Node[] }

/** A tree provider over plain nodes, with its change event. */
function treeOf(roots: () => Node[] | Promise<Node[]>) {
  const listeners = new Set<() => void>();
  return {
    provider: {
      getChildren: vi.fn(async (node?: Node) => (node ? node.children ?? [] : roots())),
      getTreeItem: (node: Node) => ({
        id: node.id, label: node.label, contextValue: node.contextValue, command: node.command,
        collapsibleState: node.children ? 1 : 0,
      }),
      onDidChangeTreeData: (listener: () => void) => { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; },
    },
    change: () => listeners.forEach((listener) => listener()),
    listeners,
  };
}

function setup(groups: unknown[]) {
  const frames: WorldSectionsFrame[] = [];
  const feed = new WorldSectionsFeed(groups as SectionGroup[], (id) => `title:${id}`, { post: (msg) => { frames.push(msg as WorldSectionsFrame); } });
  const send = (msg: Record<string, unknown>) => feed.handle(msg as never);
  return {
    feed, frames, send,
    watch: async (group: string, on = true) => { await send({ type: "agentWorld.sections.watch", group, on }); await vi.advanceTimersByTimeAsync(SECTIONS_REPAINT_MS); },
    act: (group: string, row: string, action: string) => send({ type: "agentWorld.sections.act", group, row, action }),
  };
}

const session: Node = { id: "s1", label: "Fix login", contextValue: "builderforceSession", command: { command: "open", arguments: [1] } };

describe("the World's list sections", () => {
  beforeEach(() => { vi.useFakeTimers(); executeCommand.mockClear(); });
  afterEach(() => vi.useRealTimers());

  it("regression: a list nobody is looking at is never read", async () => {
    const tree = treeOf(() => [session]);
    const onWatched = vi.fn();
    const world = setup([{ id: "chats", onWatched, sections: [{ id: "sessions", label: "Sessions", provider: tree.provider }] }]);
    tree.change();
    await vi.advanceTimersByTimeAsync(SECTIONS_REPAINT_MS);
    expect(tree.provider.getChildren).not.toHaveBeenCalled();

    await world.watch("chats");
    expect(world.frames).toHaveLength(1);
    // Changes that come together repaint once.
    tree.change();
    tree.change();
    await vi.advanceTimersByTimeAsync(SECTIONS_REPAINT_MS);
    expect(world.frames).toHaveLength(2);

    world.feed.setVisible(false);
    tree.change();
    await vi.advanceTimersByTimeAsync(SECTIONS_REPAINT_MS);
    expect(world.frames).toHaveLength(2);
    expect(onWatched.mock.calls).toEqual([[true], [false]]);

    world.feed.dispose();
    expect(tree.listeners.size).toBe(0);
  });

  it("gives each row its name, its commands and the provider's own element", async () => {
    const world = setup([{ id: "chats", count: () => 2, sections: [{ id: "sessions", label: "Sessions", provider: treeOf(() => [session]).provider, actions: [{ command: "new" }, { command: "hidden", when: () => false }] }] }]);
    await world.watch("chats");
    const frame = world.frames[0]!;
    expect(frame.count).toBe(2);
    expect(frame.sections[0]!.actions).toEqual([{ id: "new", label: "title:new" }]);
    const row = frame.sections[0]!.rows[0]!;
    expect(row).toMatchObject({ id: "chats/sessions/s1", label: "Fix login", opens: true });
    expect(row.actions.map((action) => action.id)).toEqual(["builderforce.renameSession", "builderforce.deleteSession", "builderforce.archiveSession"]);

    await world.act("chats", row.id, "open");
    expect(executeCommand).toHaveBeenLastCalledWith("open", 1);
    await world.act("chats", row.id, "builderforce.renameSession");
    expect(executeCommand).toHaveBeenLastCalledWith("builderforce.renameSession", session);
  });

  it("regression: the webview can only run an action the host put on that row", async () => {
    const world = setup([{ id: "chats", sections: [{ id: "sessions", label: "Sessions", provider: treeOf(() => [session]).provider }] }]);
    await world.watch("chats");
    await world.act("chats", "chats/sessions/s1", "workbench.action.quit");
    await world.act("chats", "chats/sessions/other", "open");
    await world.act("nowhere", "chats/sessions/s1", "open");
    expect(executeCommand).not.toHaveBeenCalled();
    await expect(world.send({ type: "something.else" })).resolves.toBe(false);
  });

  it("reads a closed section or a closed row only once it is opened, and keeps it open", async () => {
    const closed = treeOf(() => [{ id: "p", label: "Parent", children: [{ id: "c", label: "Child" }] }]);
    const world = setup([{ id: "needsYou", sections: [{ id: "done", label: "Closed", provider: closed.provider, collapsed: true }] }]);
    await world.watch("needsYou");
    expect(world.frames[0]!.sections[0]).toMatchObject({ open: false, rows: [] });
    expect(closed.provider.getChildren).not.toHaveBeenCalled();
    const open = (row: string) => world.send({ type: "agentWorld.sections.expand", group: "needsYou", row, open: true });
    await open("needsYou/done");
    expect(world.frames.at(-1)!.sections[0]!.rows[0]).toMatchObject({ label: "Parent", open: false, rows: [] });
    await open("needsYou/done/p");
    closed.change();
    await vi.advanceTimersByTimeAsync(SECTIONS_REPAINT_MS);
    expect(world.frames.at(-1)!.sections[0]!.rows[0]!.rows).toEqual([{ id: "needsYou/done/p/c", label: "Child", actions: [] }]);
  });

  it("draws a long list a page at a time", async () => {
    const many = Array.from({ length: SECTION_PAGE + 5 }, (_, n) => ({ id: String(n), label: `Row ${n}` }));
    const world = setup([{ id: "chats", sections: [{ id: "all", label: "All", provider: treeOf(() => many).provider }] }]);
    await world.watch("chats");
    const rows = world.frames[0]!.sections[0]!.rows;
    expect(rows).toHaveLength(SECTION_PAGE + 1);
    expect(rows.at(-1)).toMatchObject({ label: "Show 5 more", opens: true });
    await world.act("chats", rows.at(-1)!.id, "open");
    expect(world.frames.at(-1)!.sections[0]!.rows).toHaveLength(SECTION_PAGE + 5);
  });

  it("regression: a slow list does not hold back the others, and keeps its rows while it is read again", async () => {
    let answer: (rows: Node[]) => void = () => undefined;
    const slow = treeOf(() => new Promise<Node[]>((resolve) => { answer = resolve; }));
    const quick = treeOf(() => [session]);
    const world = setup([{ id: "chats", sections: [
      { id: "slow", label: "Tasks", provider: slow.provider },
      { id: "quick", label: "Sessions", provider: quick.provider },
    ] }]);
    await world.watch("chats");
    expect(world.frames).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(SECTIONS_GRACE_MS);
    expect(world.frames).toHaveLength(1);
    expect(world.frames[0]!.sections).toMatchObject([{ label: "Tasks", rows: [], loading: true }, { label: "Sessions", rows: [{ label: "Fix login" }] }]);

    const task: Node = { id: "t1", label: "Ship it", command: { command: "openTask", arguments: [7] } };
    answer([task]);
    await vi.advanceTimersByTimeAsync(0);
    expect(world.frames).toHaveLength(2);
    expect(world.frames[1]!.sections[0]).toMatchObject({ rows: [{ label: "Ship it" }] });
    expect(world.frames[1]!.sections[0]!.loading).toBeUndefined();

    // Read again: the rows on screen stay, and still open, until the new ones are in.
    slow.change();
    await vi.advanceTimersByTimeAsync(SECTIONS_REPAINT_MS + SECTIONS_GRACE_MS);
    expect(world.frames.at(-1)!.sections[0]).toMatchObject({ rows: [{ label: "Ship it" }] });
    await world.act("chats", "chats/slow/t1", "open");
    expect(executeCommand).toHaveBeenLastCalledWith("openTask", 7);
    answer([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(world.frames.at(-1)!.sections[0]!.rows).toEqual([]);
  });

  it("says why a list could not be read, reports it, and still draws the others", async () => {
    const world = setup([{ id: "needsYou", sections: [
      { id: "broken", label: "Tasks", provider: treeOf(() => { throw new Error("offline"); }).provider },
      { id: "empty", label: "Meetings", provider: treeOf(() => []).provider, empty: { label: "No upcoming meetings", command: "schedule" } },
      { id: "signedOut", label: "Hidden", provider: treeOf(() => [session]).provider, available: () => false },
    ] }]);
    await world.watch("needsYou");
    const [broken, empty, ...rest] = world.frames[0]!.sections;
    expect(rest).toEqual([]);
    expect(broken!.rows[0]!.label).toBe("This list could not be loaded: offline");
    expect(reportExtensionError).toHaveBeenCalled();
    expect(empty!.rows[0]).toMatchObject({ label: "No upcoming meetings", opens: true });
    await world.act("needsYou", empty!.rows[0]!.id, "open");
    expect(executeCommand).toHaveBeenCalledWith("schedule");
  });
});
