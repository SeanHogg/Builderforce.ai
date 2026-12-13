import { describe, expect, it, vi } from "vitest";
import { createAutoApproveState } from "../agents/autoApproveState";
import { createHostAutoApprove } from "./hostAutoApprove";

const REASON = "Auto is on, but this command is destructive.";
const RESET = { name: "run_command", args: { command: "git reset --hard" } };
const EDIT = { name: "edit_file", args: { path: "a.ts" } };
const lineage = { rootChatId: 7, ownerKey: 7, ownerName: "Lead", handle: "a1", label: "work", agent: { ref: "acp:x", name: "X" }, depth: 1 } as never;

function setup(over: { specs?: Map<number, { autoApprove: boolean; audit?: { auditId: string; runId: string } }>; knows?: boolean; reason?: string | undefined; children?: number[] } = {}) {
  const auto = createAutoApproveState();
  const pendings = new Map<number, { name: string; args: unknown } | null>();
  const resolve = vi.fn();
  const sync = vi.fn();
  const host = createHostAutoApprove({
    auto,
    specs: over.specs ?? new Map(),
    registry: { viewsIn: () => (over.children ?? []).map((key) => ({ key }) as never), lineageOf: (key) => (key < 0 ? lineage : null) },
    approvals: { knows: () => over.knows ?? true, pausesInAuto: (_key, name, args) => name === "run_command" && (args as { command?: string }).command === "git reset --hard" },
    reason: () => ("reason" in over ? over.reason : REASON),
    pendingOf: (key) => pendings.get(key) ?? null,
    resolve,
    sync,
  });
  return { host, auto, pendings, resolve, sync };
}

describe("noteStart", () => {
  it("regression: a top-level start writes the panel's switch, replacing the stored one", () => {
    const { host, auto } = setup();
    auto.set(1, true);
    host.noteStart({ chatId: 1, autoApprove: false } as never);
    expect(auto.of(1, true)).toBe(false);
  });

  it("an audit's and a sub-agent's start write nothing", () => {
    const { host, auto } = setup();
    auto.set(1, true);
    host.noteStart({ chatId: 1, autoApprove: false, audit: { auditId: "a", runId: "r" } } as never);
    host.noteStart({ chatId: -5, autoApprove: false, child: { lineage } } as never);
    expect(auto.of(1)).toBe(true);
    expect(auto.of(-5, true)).toBe(true);
    expect(auto.of(-5, false)).toBe(false);
  });
});

describe("autoApproveOf", () => {
  it("is the stored word, else the one the chat last ran with", () => {
    const { host, auto } = setup({ specs: new Map([[2, { autoApprove: true }]]) });
    expect(host.autoApproveOf(2)).toBe(true);
    auto.set(2, false);
    expect(host.autoApproveOf(2)).toBe(false);
    expect(host.autoApproveOf(3)).toBe(false);
  });
});

describe("autoPauseOf", () => {
  it("gives the reason only for a call Auto never covers, while Auto is on", () => {
    const { host, auto } = setup();
    auto.set(1, true);
    expect(host.autoPauseOf(1, RESET)).toBe(REASON);
    expect(host.autoPauseOf(1, EDIT)).toBeUndefined();
  });

  it("regression: Auto off means no reason, and a sub-agent reads its owner tree's switch", () => {
    const { host, auto } = setup();
    expect(host.autoPauseOf(1, RESET)).toBeUndefined();
    auto.set(7, true);
    expect(host.autoPauseOf(-1, RESET)).toBe(REASON);
  });

  it("an audit run is judged by its own value, never the person's", () => {
    const specs = new Map([[1, { autoApprove: false, audit: { auditId: "a", runId: "r" } }]]);
    const { host, auto } = setup({ specs });
    auto.set(1, true);
    expect(host.autoPauseOf(1, RESET)).toBeUndefined();
  });

  it("with no reason words the host says none", () => {
    const { host, auto } = setup({ reason: undefined });
    auto.set(1, true);
    expect(host.autoPauseOf(1, RESET)).toBeUndefined();
  });

  it("regression: a run that registered no predicate (a local ACP agent) is judged by its command", () => {
    const { host, auto } = setup({ knows: false });
    auto.set(1, true);
    expect(host.autoPauseOf(1, { name: "Bash", args: { command: "git clean -fd" } })).toBe(REASON);
    expect(host.autoPauseOf(1, { name: "Bash", args: { command: "ls" } })).toBeUndefined();
  });
});

describe("setAutoApprove", () => {
  it("remembers the word and answers what the chat and its sub-agents are paused on, except a destructive command", () => {
    const { host, auto, pendings, resolve, sync } = setup({ children: [-1] });
    pendings.set(1, EDIT);
    pendings.set(-1, RESET);
    host.setAutoApprove(1, true);
    expect(auto.of(1)).toBe(true);
    expect(resolve).toHaveBeenCalledOnce();
    expect(resolve).toHaveBeenCalledWith(1, true);
    expect(sync).toHaveBeenCalledWith(-1);
  });

  it("regression: an audit run's pending confirm is never answered by the switch", () => {
    const specs = new Map([[1, { autoApprove: false, audit: { auditId: "a", runId: "r" } }]]);
    const { host, pendings, resolve } = setup({ specs });
    pendings.set(1, EDIT);
    host.setAutoApprove(1, true);
    expect(resolve).not.toHaveBeenCalled();
  });

  it("flipping OFF answers nothing and re-syncs a card so its note drops", () => {
    const { host, pendings, resolve, sync } = setup();
    pendings.set(1, RESET);
    host.setAutoApprove(1, false);
    expect(resolve).not.toHaveBeenCalled();
    expect(sync).toHaveBeenCalledWith(1);
  });
});

describe("chatClosed", () => {
  it("forgets the chat's word", () => {
    const { host, auto } = setup();
    auto.set(4, true);
    host.chatClosed(4);
    expect(auto.of(4, false)).toBe(false);
  });
});
