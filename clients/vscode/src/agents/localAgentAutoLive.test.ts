import { describe, expect, it, vi } from "vitest";
import type { RequestPermissionRequest, SessionUpdate } from "@agentclientprotocol/sdk";

vi.mock("vscode", () => ({ l10n: { t: (s: string) => s } }));
vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));

import { createAutoApproveState } from "./autoApproveState";
import { createLocalAgentRuns } from "./localAgentWebviewRun";

const OPTIONS = [
  { optionId: "once", kind: "allow_once", name: "Allow" },
  { optionId: "no", kind: "reject_once", name: "Reject" },
];
const request = { sessionId: "s", toolCall: { toolCallId: "t1", title: "Edit a.ts", rawInput: { path: "a.ts" } }, options: OPTIONS } as unknown as RequestPermissionRequest;
const lineage = { rootChatId: 3, ownerKey: 3, ownerName: "Lead", handle: "codex-1", label: "fix", agent: { ref: "acp:codex", name: "Codex" }, depth: 1 };

function harness(turn: (permissions: (r: RequestPermissionRequest, s: string) => Promise<unknown>) => Promise<void>) {
  const auto = createAutoApproveState();
  const confirm = vi.fn(async () => true);
  const control = { signal: new AbortController().signal, text: vi.fn(), trace: vi.fn(), append: vi.fn(), correlate: vi.fn(), confirm };
  const storeConfirm = vi.fn();
  const runs = createLocalAgentRuns({
    agents: {
      resolve: async () => ({}) as never,
      definition: async () => ({ label: "Codex", detectBin: "codex" }) as never,
      unavailableDetail: async () => undefined,
    },
    pool: {
      runTurn: vi.fn(async (_id: string, _cwd: string, input: { permissions?: never }, write: (u: SessionUpdate) => void) => {
        await turn(input.permissions as never);
        // A reply, so the run does not see an empty end_turn and issue a second "report now" turn.
        write({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "done" } } as SessionUpdate);
        return { sessionId: "s1", stopReason: "end_turn" as const };
      }),
    } as never,
    sessions: { get: () => undefined, set: async () => undefined },
    relay: () => ({ broadcast: vi.fn(), release: vi.fn() }),
    broadcast: vi.fn(),
    store: { start: async (_c: number, engine: (c: never) => Promise<void>) => { await engine(control as never); return true; }, stop: vi.fn(), confirm: storeConfirm },
    persistence: { sendMessages: vi.fn(async () => []) } as never,
    cwd: () => "/ws",
    autoApprove: auto,
  });
  return { runs, auto, confirm };
}

describe("local ACP agents follow the person's live Auto switch", () => {
  it("regression: Auto flipped ON mid-run auto-approves a sub-agent's NEXT permission request", async () => {
    const answers: unknown[] = [];
    let flip!: () => void;
    const { runs, auto, confirm } = harness(async (permissions) => {
      flip();
      answers.push(await permissions(request, "s"));
    });
    flip = () => auto.set(3, true);
    await runs.start({ chatId: -2_000_000_000, localAgent: "codex", systemPrompt: "", userTurn: "go", autoApprove: false, evermind: false, child: { lineage } } as never);
    expect(confirm).not.toHaveBeenCalled();
    expect(answers).toEqual([{ outcome: { outcome: "selected", optionId: "once" } }]);
  });

  it("regression: a sub-agent started while the person's switch is already ON (its captured value false) auto-approves", async () => {
    const answers: unknown[] = [];
    const { runs, auto, confirm } = harness(async (permissions) => { answers.push(await permissions(request, "s")); });
    auto.set(3, true);
    await runs.start({ chatId: -2_000_000_001, localAgent: "codex", systemPrompt: "", userTurn: "go", autoApprove: false, evermind: false, child: { lineage } } as never);
    expect(confirm).not.toHaveBeenCalled();
    expect(answers).toEqual([{ outcome: { outcome: "selected", optionId: "once" } }]);
  });

  it("still asks while the switch is off", async () => {
    const { runs, confirm } = harness(async (permissions) => { await permissions(request, "s"); });
    await runs.start({ chatId: -2_000_000_002, localAgent: "codex", systemPrompt: "", userTurn: "go", autoApprove: false, evermind: false, child: { lineage } } as never);
    expect(confirm).toHaveBeenCalledOnce();
  });
});
