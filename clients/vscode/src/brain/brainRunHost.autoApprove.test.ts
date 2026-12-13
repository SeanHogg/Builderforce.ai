/**
 * The person's Auto switch on the REAL host loop: one live state per root chat, read at every approval by the chat's own run and by
 * every sub-agent it dispatched; internal runs (an audit) never overwrite it; a destructive command keeps asking, with its reason.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { getGlobalRunState, getRunSnapshot, resetBrainRunStore } from "@seanhogg/builderforce-brain-embedded";
import { createBrainRunHost } from "./brainRunHost";
import { createAutoApproveState } from "../agents/autoApproveState";
import { freshChatId, ports, start, toolDef } from "./brainRunHostTestKit";

const REASON = "Auto is on, but this command is destructive.";
const isChild = (ctx: { messages: Array<{ content?: unknown }> }): boolean => String(ctx.messages[0]?.content ?? "").includes("sub-agent spawned by");
const lastUser = (ctx: { messages: Array<{ role: string; content?: unknown }> }): string =>
  String(ctx.messages.filter((m) => m.role === "user").at(-1)?.content ?? "");

beforeEach(() => resetBrainRunStore());

describe("a sub-agent follows the person's live Auto switch", () => {
  /** A host whose root spawns ONE child; the child then makes `calls` in order, then answers. */
  function hostWithChild(calls: Array<{ name: string; args: Record<string, unknown> }>, tools: ReturnType<typeof toolDef>[]) {
    let childStep = 0;
    const asked: Array<{ autoPauseReason?: string; label: string }> = [];
    const host = createBrainRunHost(
      ports({
        delegation: true,
        tools,
        autoApprove: createAutoApproveState(),
        labels: { blockedByPolicy: (r) => `blocked: ${r}`, pausedEvenInAuto: REASON },
        script: (ctx) => {
          if (isChild(ctx)) {
            const call = calls[childStep++];
            return call ? { toolCalls: [call] } : { text: "Child done." };
          }
          if (ctx.turn === 0) return { toolCalls: [{ name: "spawn_agent", args: { label: "edit things", task: "Edit the files.", role: "implement" } }] };
          return { text: "Carrying on." };
        },
      }),
    );
    return { host, asked };
  }

  /** The child run key: the one run awaiting an answer that is not the chat's own. */
  const awaitingChild = (chatId: number): number | undefined => getGlobalRunState().awaiting.find((key) => key !== chatId);

  it("regression: flipping Auto ON for the root chat answers a live child's paused call and auto-approves its next one", async () => {
    const chatId = freshChatId();
    const edit = toolDef("edit_file", { mutating: true });
    const { host } = hostWithChild([
      { name: "edit_file", args: { path: "a.ts" } },
      { name: "edit_file", args: { path: "b.ts" } },
    ], [edit]);
    await start(chatId, host, { autoApprove: false, userTurn: "have a sub-agent edit a.ts and b.ts" });
    await vi.waitFor(() => expect(awaitingChild(chatId)).toBeDefined());
    const childKey = awaitingChild(chatId)!;
    expect(edit.calls).toHaveLength(0);

    host.setAutoApprove(chatId, true);

    // The paused call ran, and the child's NEXT mutating call never asked.
    await vi.waitFor(() => expect(edit.calls).toHaveLength(2));
    expect(getRunSnapshot(childKey).pendingConfirm).toBeNull();
  });

  it("regression: a destructive run_command still pauses a child in Auto, and its approval request carries the reason", async () => {
    const chatId = freshChatId();
    const shell = toolDef("run_command", { mutating: true });
    const { host, asked } = hostWithChild([{ name: "run_command", args: { command: "git reset --hard HEAD~1" } }], [shell]);
    host.registerApprover(chatId, async (req) => {
      asked.push({ label: req.label, ...(req.autoPauseReason ? { autoPauseReason: req.autoPauseReason } : {}) });
      return false;
    });
    host.setAutoApprove(chatId, true);
    await start(chatId, host, { autoApprove: false, userTurn: "have a sub-agent reset the repo" });

    await vi.waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0]?.autoPauseReason).toBe(REASON);
    expect(shell.calls).toHaveLength(0);
  });

  it("regression: flipping Auto on does not answer a paused destructive command", async () => {
    const chatId = freshChatId();
    const shell = toolDef("run_command", { mutating: true });
    const { host } = hostWithChild([{ name: "run_command", args: { command: "git clean -fd" } }], [shell]);
    await start(chatId, host, { autoApprove: false, userTurn: "have a sub-agent clean the repo" });
    await vi.waitFor(() => expect(awaitingChild(chatId)).toBeDefined());

    host.setAutoApprove(chatId, true);
    await new Promise((r) => setTimeout(r, 20));
    expect(awaitingChild(chatId)).toBeDefined();
    expect(shell.calls).toHaveLength(0);
  });
});

describe("an internal run never overwrites the person's Auto choice", () => {
  it("regression: Auto is on for a chat, an audit run (autoApprove:false) starts on it, and Auto is still on", async () => {
    const chatId = freshChatId();
    const edit = toolDef("edit_file", { mutating: true });
    const seen = new Map<string, number>();
    const host = createBrainRunHost(
      ports({
        tools: [edit],
        autoApprove: createAutoApproveState(),
        script: (ctx) => {
          const turn = lastUser(ctx);
          const n = seen.get(turn) ?? 0;
          seen.set(turn, n + 1);
          return n === 0 ? { toolCalls: [{ name: "edit_file", args: { path: "a.ts" } }] } : { text: "Done." };
        },
      }),
    );
    host.setAutoApprove(chatId, true);

    // The audit run carries its own explicit `autoApprove:false`: it asks, and says nothing about the person's switch.
    const audit = start(chatId, host, { autoApprove: false, userTurn: "audit it", audit: { auditId: "quality-audit", runId: "r1" } });
    await vi.waitFor(() => expect(getRunSnapshot(chatId).pendingConfirm?.name).toBe("edit_file"));
    host.confirm(chatId, false);
    await audit;

    // The person's own next turn, started with the SAME stale `autoApprove:false`, still finds Auto on: no card.
    await start(chatId, host, { autoApprove: false, userTurn: "now edit for me" });
    expect(edit.calls).toHaveLength(1);
    expect(getRunSnapshot(chatId).pendingConfirm).toBeNull();
  });
});
