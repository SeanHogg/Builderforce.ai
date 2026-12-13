/** A local ACP agent's destructive command still asks in Auto, and the Auto switch's flip never answers it. */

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
const requestFor = (rawInput: unknown) => ({ sessionId: "s", toolCall: { toolCallId: "t1", title: "Bash", rawInput }, options: OPTIONS }) as unknown as RequestPermissionRequest;
const RESET = requestFor({ command: "git reset --hard HEAD~1" });
const SAFE = requestFor({ command: "git status" });

function harness(turn: (permissions: (r: RequestPermissionRequest, s: string) => Promise<unknown>, runs: ReturnType<typeof createLocalAgentRuns>) => Promise<void>) {
  const auto = createAutoApproveState();
  const confirm = vi.fn(async () => true);
  const control = { signal: new AbortController().signal, text: vi.fn(), trace: vi.fn(), append: vi.fn(), correlate: vi.fn(), confirm };
  const storeConfirm = vi.fn();
  // eslint-disable-next-line prefer-const
  let runs!: ReturnType<typeof createLocalAgentRuns>;
  runs = createLocalAgentRuns({
    agents: {
      resolve: async () => ({}) as never,
      definition: async () => ({ label: "Codex", detectBin: "codex" }) as never,
      unavailableDetail: async () => undefined,
    },
    pool: {
      runTurn: vi.fn(async (_id: string, _cwd: string, input: { permissions?: never }, _w: (u: SessionUpdate) => void) => {
        await turn(input.permissions as never, runs);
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
  return { runs, auto, confirm, storeConfirm };
}

const START = { chatId: 3, localAgent: "codex", systemPrompt: "", userTurn: "go", evermind: false };

describe("a local ACP agent in Auto", () => {
  it("regression: a destructive command still asks a person while Auto is on", async () => {
    const answers: unknown[] = [];
    const { runs, confirm } = harness(async (permissions) => { answers.push(await permissions(RESET, "s")); });
    await runs.start({ ...START, autoApprove: true } as never);
    expect(confirm).toHaveBeenCalledOnce();
    expect(answers).toEqual([{ outcome: { outcome: "selected", optionId: "once" } }]);
  });

  it("regression: a destructive command given as an argv array still asks", async () => {
    const { runs, confirm } = harness(async (permissions) => { await permissions(requestFor({ command: ["git", "clean", "-fd"] }), "s"); });
    await runs.start({ ...START, autoApprove: true } as never);
    expect(confirm).toHaveBeenCalledOnce();
  });

  it("an ordinary command is still auto-approved with no card", async () => {
    const { runs, confirm } = harness(async (permissions) => { await permissions(SAFE, "s"); });
    await runs.start({ ...START, autoApprove: true } as never);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("regression: flipping Auto on does not answer a pending destructive request, and does answer an ordinary one", async () => {
    let storeConfirm!: ReturnType<typeof vi.fn>;
    const { runs, storeConfirm: sc } = harness(async (permissions, r) => {
      const asked = permissions(RESET, "s");
      r.setAutoApprove(3, true);
      expect(storeConfirm).not.toHaveBeenCalled();
      await asked;
      // The destructive request was answered (by the person, here the scripted confirm): the next, ordinary one is not pending when flipped.
      r.setAutoApprove(3, true);
      expect(storeConfirm).toHaveBeenCalledWith(3, true);
    });
    storeConfirm = sc;
    await runs.start({ ...START, autoApprove: false } as never);
  });

  it("regression: a panel start writes its switch, so a reopened panel's `false` replaces the stored `true`", async () => {
    const { runs, auto } = harness(async () => undefined);
    auto.set(3, true);
    await runs.start({ ...START, autoApprove: false } as never);
    expect(auto.of(3, true)).toBe(false);
  });

  it("regression: a sub-agent's start never overwrites its owner's switch", async () => {
    const lineage = { rootChatId: 3, ownerKey: 3, ownerName: "Lead", handle: "codex-1", label: "fix", agent: { ref: "acp:codex", name: "Codex" }, depth: 1 };
    const { runs, auto } = harness(async () => undefined);
    auto.set(3, true);
    await runs.start({ ...START, chatId: -2_000_000_100, autoApprove: false, child: { lineage } } as never);
    expect(auto.of(3)).toBe(true);
  });
});
