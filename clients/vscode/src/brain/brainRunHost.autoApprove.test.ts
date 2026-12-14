/**
 * The person's Auto switch on the REAL host loop: one live state per root chat, read at every approval by the chat's own run and by
 * every sub-agent it dispatched; internal runs (an audit) never overwrite it; a destructive command keeps asking, with its reason.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { getGlobalRunState, getRunSnapshot, resetBrainRunStore } from "@seanhogg/builderforce-brain-embedded";
import { createBrainRunHost } from "./brainRunHost";
import { createAutoApproveState } from "../agents/autoApproveState";
import { freshChatId, ports, sink, start, toolDef } from "./brainRunHostTestKit";

const REASON = "Auto is on, but this command is destructive.";
const isChild = (ctx: { messages: Array<{ content?: unknown }> }): boolean => String(ctx.messages[0]?.content ?? "").includes("sub-agent spawned by");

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
          if (ctx.turn === 0) return { toolCalls: [{ name: "spawn_agent", args: { label: "edit things", task: "Edit the files.", role: "code" } }] };
          // Like a real owner, wait on the child: without it the finish hold re-prompts the owner every few ms, and a child
          // paused on a person's answer looks hung (no progress) to it and is stopped.
          if (ctx.turn === 1) return { toolCalls: [{ name: "wait_agents", args: {} }] };
          return { text: "Carrying on." };
        },
      }),
    );
    return { host, asked };
  }

  /** With Auto off the ROOT asks before it spawns (spawn_agent is a mutating call): answer that one, so the child exists. */
  const allowSpawn = async (chatId: number, host: ReturnType<typeof createBrainRunHost>): Promise<void> => {
    await vi.waitFor(() => expect(getRunSnapshot(chatId).pendingConfirm?.name).toBe("spawn_agent"));
    host.confirm(chatId, true);
  };

  /** The child run key: the one run awaiting an answer that is not the chat's own. */
  const awaitingChild = (chatId: number): number | undefined => getGlobalRunState().awaiting.find((key) => key !== chatId);

  it("regression: flipping Auto ON for the root chat answers a live child's paused call and auto-approves its next one", async () => {
    const chatId = freshChatId();
    const edit = toolDef("edit_file", { mutating: true });
    const { host } = hostWithChild([
      { name: "edit_file", args: { path: "a.ts" } },
      { name: "edit_file", args: { path: "b.ts" } },
    ], [edit]);
    // The owner holds its finish while its sub-agent works (`ownerFinishHold`), so the start settles only after the child does.
    const done = start(chatId, host, { autoApprove: false, userTurn: "have a sub-agent edit a.ts and b.ts" });
    await allowSpawn(chatId, host);
    await vi.waitFor(() => expect(awaitingChild(chatId)).toBeDefined());
    const childKey = awaitingChild(chatId)!;
    expect(edit.calls).toHaveLength(0);

    host.setAutoApprove(chatId, true);

    // The paused call ran, and the child's NEXT mutating call never asked.
    await vi.waitFor(() => expect(edit.calls).toHaveLength(2));
    expect(getRunSnapshot(childKey).pendingConfirm).toBeNull();
    await done;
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
    // The panel's start says Auto is on (it is the person's word on the switch, `hostAutoApprove.noteStart`).
    const done = start(chatId, host, { autoApprove: true, userTurn: "have a sub-agent reset the repo" });

    await vi.waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0]?.autoPauseReason).toBe(REASON);
    expect(shell.calls).toHaveLength(0);
    await done;
  });

  it("regression: flipping Auto on does not answer a paused destructive command", async () => {
    const chatId = freshChatId();
    const shell = toolDef("run_command", { mutating: true });
    const { host } = hostWithChild([{ name: "run_command", args: { command: "git clean -fd" } }], [shell]);
    const done = start(chatId, host, { autoApprove: false, userTurn: "have a sub-agent clean the repo" });
    await allowSpawn(chatId, host);
    await vi.waitFor(() => expect(awaitingChild(chatId)).toBeDefined());

    host.setAutoApprove(chatId, true);
    await new Promise((r) => setTimeout(r, 20));
    const childKey = awaitingChild(chatId)!;
    expect(childKey).toBeDefined();
    expect(shell.calls).toHaveLength(0);
    // Declined, the child finishes and releases its owner.
    host.confirm(childKey, false);
    await done;
  });
});

describe("an internal run never overwrites the person's Auto choice", () => {
  /** Edits until a tool result (even a declined one) is in the transcript, then answers. The loop re-prompts with a user-role
   *  message after a decline, so keying on the last user message would ask for the edit forever. */
  const editOncePerTurn = () => (ctx: { messages: Array<{ role: string }> }) =>
    ctx.messages.some((m) => m.role === "tool") ? { text: "Done." } : { toolCalls: [{ name: "edit_file", args: { path: "a.ts" } }] };

  it("regression: Auto is on for the person's chat, an audit run (its OWN chat id, autoApprove:false) asks, and the person's switch is untouched", async () => {
    const chatId = freshChatId();
    // In production an audit runs on its own chat, never on the person's.
    const auditChatId = freshChatId();
    const edit = toolDef("edit_file", { mutating: true });
    const state = createAutoApproveState();
    const host = createBrainRunHost(ports({ tools: [edit], autoApprove: state, script: editOncePerTurn() }));
    host.setAutoApprove(chatId, true);

    const audit = start(auditChatId, host, { autoApprove: false, userTurn: "audit it", audit: { auditId: "quality-audit", runId: "r1" } });
    await vi.waitFor(() => expect(getRunSnapshot(auditChatId).pendingConfirm?.name).toBe("edit_file"));
    host.confirm(auditChatId, false);
    await audit;

    // The audit asked on its own value, said nothing about the person's switch, and left nothing stored under its own chat.
    expect(state.of(chatId)).toBe(true);
    expect(state.of(auditChatId, true)).toBe(true);
    expect(state.of(auditChatId, false)).toBe(false);
    expect(edit.calls).toHaveLength(0);
  });

  it("regression: flipping Auto ON does not answer an audit run's pending confirm", async () => {
    const auditChatId = freshChatId();
    const edit = toolDef("edit_file", { mutating: true });
    const host = createBrainRunHost(ports({ tools: [edit], autoApprove: createAutoApproveState(), script: editOncePerTurn() }));
    const audit = start(auditChatId, host, { autoApprove: false, userTurn: "audit it", audit: { auditId: "quality-audit", runId: "r2" } });
    await vi.waitFor(() => expect(getRunSnapshot(auditChatId).pendingConfirm?.name).toBe("edit_file"));

    host.setAutoApprove(auditChatId, true);
    await new Promise((r) => setTimeout(r, 20));
    expect(getRunSnapshot(auditChatId).pendingConfirm?.name).toBe("edit_file");
    expect(edit.calls).toHaveLength(0);

    host.confirm(auditChatId, false);
    await audit;
  });
});

describe("the panel's start is the person's word on Auto", () => {
  it("regression: Auto stored ON, the panel (reopened) starts a run with autoApprove:false - the run asks and the switch reads off", async () => {
    const chatId = freshChatId();
    const edit = toolDef("edit_file", { mutating: true });
    const state = createAutoApproveState();
    const host = createBrainRunHost(
      ports({ tools: [edit], autoApprove: state, script: [{ toolCalls: [{ name: "edit_file", args: { path: "a.ts" } }] }, { text: "Edited." }] }),
    );
    state.set(chatId, true);

    const done = start(chatId, host, { autoApprove: false });
    await vi.waitFor(() => expect(getRunSnapshot(chatId).pendingConfirm?.name).toBe("edit_file"));
    expect(state.of(chatId, true)).toBe(false);
    expect(edit.calls).toHaveLength(0);

    host.confirm(chatId, true);
    await done;
  });

  it("regression: a start with autoApprove:true turns the stored switch on", async () => {
    const chatId = freshChatId();
    const state = createAutoApproveState();
    const host = createBrainRunHost(ports({ autoApprove: state, script: [{ text: "ok" }] }));
    state.set(chatId, false);
    await start(chatId, host, { autoApprove: true });
    expect(state.of(chatId)).toBe(true);
  });

  it("regression: closing (deleting) a chat forgets its stored switch", () => {
    const chatId = freshChatId();
    const state = createAutoApproveState();
    const host = createBrainRunHost(ports({ autoApprove: state, script: [{ text: "ok" }] }));
    host.setAutoApprove(chatId, true);
    host.chatClosed(chatId);
    expect(state.of(chatId, false)).toBe(false);
    expect(state.of(chatId, true)).toBe(true);
  });
});

describe("the pending confirm carries why it still asks in Auto", () => {
  /** The pending confirm of the latest `run.sync` a panel was sent for the chat. */
  const lastPending = (frames: Array<{ type: string; chatId?: number; snapshot?: { pendingConfirm: unknown } }>, chatId: number) =>
    frames.filter((f) => f.type === "run.sync" && f.chatId === chatId).at(-1)?.snapshot?.pendingConfirm as { name: string; autoPauseReason?: string } | null | undefined;

  async function pausedOn(call: { name: string; args: Record<string, unknown> }, autoApprove: boolean) {
    const chatId = freshChatId();
    const tool = toolDef(call.name, { mutating: true });
    const host = createBrainRunHost(
      ports({
        tools: [tool],
        autoApprove: createAutoApproveState(),
        labels: { blockedByPolicy: (r) => `blocked: ${r}`, pausedEvenInAuto: REASON },
        script: [{ toolCalls: [call] }, { text: "Done." }],
      }),
    );
    const s = sink();
    host.attach(s);
    const done = start(chatId, host, { autoApprove });
    await vi.waitFor(() => expect(getRunSnapshot(chatId).pendingConfirm?.name).toBe(call.name));
    return { chatId, host, frames: s.frames as never as Parameters<typeof lastPending>[0], done };
  }

  it("regression: a destructive command under Auto is relayed with the host's reason", async () => {
    const { chatId, host, frames, done } = await pausedOn({ name: "run_command", args: { command: "git reset --hard HEAD~1" } }, true);
    await vi.waitFor(() => expect(lastPending(frames, chatId)?.autoPauseReason).toBe(REASON));
    host.confirm(chatId, false);
    await done;
  });

  it("regression: an ordinary approval card under Auto-off carries no reason, so the panel shows no destructive note", async () => {
    const { chatId, host, frames, done } = await pausedOn({ name: "edit_file", args: { path: "a.ts" } }, false);
    await vi.waitFor(() => expect(lastPending(frames, chatId)?.name).toBe("edit_file"));
    expect(lastPending(frames, chatId)?.autoPauseReason).toBeUndefined();
    host.confirm(chatId, false);
    await done;
  });

  it("regression: a destructive command with Auto OFF carries no reason; flipping Auto ON keeps it asking and then relays the reason", async () => {
    const { chatId, host, frames, done } = await pausedOn({ name: "run_command", args: { command: "git clean -fd" } }, false);
    expect(lastPending(frames, chatId)?.autoPauseReason).toBeUndefined();
    host.setAutoApprove(chatId, true);
    await vi.waitFor(() => expect(lastPending(frames, chatId)?.autoPauseReason).toBe(REASON));
    expect(getRunSnapshot(chatId).pendingConfirm?.name).toBe("run_command");
    host.confirm(chatId, false);
    await done;
  });
});
