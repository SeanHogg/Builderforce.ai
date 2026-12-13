import { describe, expect, it, vi } from "vitest";
import { createChildApprovalRelay } from "./childApprovalRelay";

/** A child's write prompt reaches an owner that cannot render a run cell — once, and never twice-answered. */

const lineage = { rootChatId: 7, agent: { ref: "a1", name: "Ada" } };

function setup() {
  let pending: { name: string; args: unknown } | null = null;
  const resolve = vi.fn((_key: number, _ok: boolean) => {
    pending = null;
  });
  const relay = createChildApprovalRelay({
    registry: { lineageOf: (key: number) => (key === -1 ? (lineage as never) : null) },
    pendingOf: () => pending,
    resolve,
  });
  relay.describeWith(-1, (name, args) => ({ name, args: args as Record<string, unknown>, label: `edit ${name}` }));
  return { relay, resolve, pause: (p: { name: string; args: unknown } | null) => (pending = p), current: () => pending };
}

describe("childApprovalRelay", () => {
  it("asks the chat's approver with the child's name and applies its answer", async () => {
    const { relay, resolve, pause } = setup();
    const approve = vi.fn(async (_req: { agentName?: string; label?: string }) => true);
    relay.register(7, approve);
    pause({ name: "write_file", args: { path: "a.ts" } });
    relay.changed(-1);
    relay.changed(-1);
    await vi.waitFor(() => expect(resolve).toHaveBeenCalledWith(-1, true));
    expect(approve).toHaveBeenCalledTimes(1);
    expect(approve.mock.calls[0]![0]).toMatchObject({ agentName: "Ada", label: "edit write_file" });
  });

  it("drops a late answer when the panel already answered", async () => {
    const { relay, resolve, pause } = setup();
    let answer: (ok: boolean) => void = () => undefined;
    relay.register(7, () => new Promise<boolean>((r) => (answer = r)));
    pause({ name: "write_file", args: {} });
    relay.changed(-1);
    pause(null);
    answer(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(resolve).not.toHaveBeenCalled();
  });

  it("leaves runs alone that are not children, or whose chat has no approver", () => {
    const { relay, pause } = setup();
    const approve = vi.fn(async (_req: { agentName?: string; label?: string }) => true);
    pause({ name: "write_file", args: {} });
    relay.changed(-1);
    relay.register(7, approve);
    relay.changed(5);
    expect(approve).not.toHaveBeenCalled();
  });

  it("regression: an unregistered approver is never asked again, and a newer one for the chat survives the older's unregister", () => {
    const { relay, pause } = setup();
    const old = vi.fn(async (_req: { agentName?: string; label?: string }) => true);
    const unregister = relay.register(7, old);
    unregister();
    pause({ name: "write_file", args: {} });
    relay.changed(-1);
    expect(old).not.toHaveBeenCalled();

    const first = vi.fn(async (_req: { agentName?: string; label?: string }) => true);
    const second = vi.fn(async (_req: { agentName?: string; label?: string }) => true);
    const dropFirst = relay.register(7, first);
    relay.register(7, second);
    dropFirst();
    relay.changed(-1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });
});

describe("childApprovalRelay: which calls Auto never covers", () => {
  const destructive = (name: string, args: unknown): boolean => name === "run_command" && (args as { command?: string }).command === "git reset --hard";

  it("pausesInAuto answers by the predicate the run registered, per run", () => {
    const { relay } = setup();
    relay.autoPauseWith(-1, destructive);
    expect(relay.pausesInAuto(-1, "run_command", { command: "git reset --hard" })).toBe(true);
    expect(relay.pausesInAuto(-1, "run_command", { command: "ls" })).toBe(false);
    expect(relay.pausesInAuto(-1, "edit_file", {})).toBe(false);
  });

  it("a run that registered nothing answers false, and does not borrow another run's predicate", () => {
    const { relay } = setup();
    relay.autoPauseWith(-1, () => true);
    expect(relay.pausesInAuto(-2, "run_command", { command: "git reset --hard" })).toBe(false);
  });

  it("knows says whether a run registered a predicate", () => {
    const { relay } = setup();
    expect(relay.knows(-1)).toBe(false);
    relay.autoPauseWith(-1, destructive);
    expect(relay.knows(-1)).toBe(true);
    expect(relay.knows(-2)).toBe(false);
  });

  it("regression: forget drops the run's predicate, so a finished run's rule never judges a later call", () => {
    const { relay } = setup();
    relay.autoPauseWith(-1, () => true);
    relay.forget(-1);
    expect(relay.knows(-1)).toBe(false);
    expect(relay.pausesInAuto(-1, "run_command", {})).toBe(false);
  });
});
