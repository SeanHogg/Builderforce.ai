/**
 * A turn with BuilderForce unreachable: every platform read rejects `TypeError("fetch failed")` (or never
 * answers) and the model is one the editor calls directly. The run still starts, on that model and its LOCAL
 * tools, each degraded step is reported through the host log, and nothing throws or stalls.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ log: vi.fn() }));
vi.mock("../host/hostLog", () => ({ hostLog: mocks.log }));
vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
}));

import { getRunSnapshot, resetBrainRunStore, type BrainStreamFn, type EvermindRunHooks } from "@seanhogg/builderforce-brain-embedded";
import { fakeGateway, type GatewayScript } from "../../harness/fakeGateway";
import type { ToolDef } from "../tools/fileTools";
import { createBrainRunHost, type BrainRunHostPorts, type RunHostMessage } from "./brainRunHost";
import { transientRunPersistence } from "../native/nativeRunStream";
import { readOrDegrade, START_READ_BUDGET_MS } from "../shared/degradedRead";
import { evermindWithinBudget } from "../memory/evermindBudget";
import { failGatewayWhenUnreachable } from "../models/gatewayOffline";

const DIRECT_MODEL = "local/kimi-code/kimi-for-coding";
const fetchFailed = () => new TypeError("fetch failed");

function localTool(name: string): ToolDef {
  return { name, description: `${name} test tool`, parameters: { type: "object", properties: {} }, mutating: false, execute: async () => JSON.stringify({ ok: true, content: "hello" }) };
}

/** The catalog as `brainToolCatalog` builds it offline: the local tools, the platform read degraded away. */
async function offlineCatalog(): Promise<ToolDef[]> {
  const platform = await readOrDegrade<ToolDef[]>("platform tool catalog", () => Promise.reject(fetchFailed()), START_READ_BUDGET_MS, [], "the run gets the local tools only");
  return [localTool("read_file"), localTool("run_command"), ...platform];
}

function offlinePorts(script: GatewayScript, over: Partial<BrainRunHostPorts> = {}) {
  const gateway = fakeGateway(script);
  const base: BrainRunHostPorts = {
    tools: offlineCatalog,
    workspaceRoot: () => "/workspace",
    modelChoice: async () => ({ model: DIRECT_MODEL, modelStrict: true }),
    stream: async () => gateway.stream as unknown as BrainStreamFn,
    persistence: transientRunPersistence(),
    evermind: () => undefined,
    labels: { blockedByPolicy: (r) => `blocked: ${r}` },
    ...over,
  };
  return { gateway, ports: base };
}

let nextChatId = 9100;
const startTurn = (host: ReturnType<typeof createBrainRunHost>, chatId: number, over: Record<string, unknown> = {}) =>
  host.start({ chatId, systemPrompt: "s", userTurn: "Explain this project", autoApprove: true, evermind: false, ...over });

beforeEach(() => {
  resetBrainRunStore();
  mocks.log.mockReset();
});

describe("a chat turn with BuilderForce unreachable", () => {
  it("regression: reaches the model with a non-empty LOCAL tool catalog and the direct model", async () => {
    const { gateway, ports } = offlinePorts([{ text: "answered offline" }]);
    const host = createBrainRunHost(ports);
    const frames: RunHostMessage[] = [];
    host.attach({ post: (m) => frames.push(m) });
    const chatId = (nextChatId += 1);
    await startTurn(host, chatId);

    expect(gateway.requests).toHaveLength(1);
    expect(gateway.requests[0]!.requestedModel).toBe(DIRECT_MODEL);
    expect(gateway.requests[0]!.advertised).toEqual(expect.arrayContaining(["read_file", "run_command"]));
    expect(frames).toContainEqual(expect.objectContaining({ type: "run.tools", count: 2 }));
    expect(frames.some((f) => f.type === "run.failed")).toBe(false);
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("platform tool catalog unavailable (unreachable: fetch failed)"));
  });

  it("regression: a project-memory recall that fetch-fails degrades to 'no memory this turn' and is reported", async () => {
    const hooks = evermindWithinBudget<EvermindRunHooks>({ recall: async () => { throw fetchFailed(); }, answer: async () => { throw fetchFailed(); } } as never);
    await expect(hooks!.recall("q")).resolves.toBeNull();
    await expect(hooks!.answer!("q", {} as never)).resolves.toBeNull();
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("project memory recall unavailable (unreachable: fetch failed)"));
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("project memory answer unavailable (unreachable: fetch failed)"));
  });

  it("regression: a project-memory recall that never answers is cut off at its budget", async () => {
    vi.useFakeTimers();
    try {
      const hooks = evermindWithinBudget<EvermindRunHooks>({ recall: () => new Promise(() => undefined) } as never, 100);
      const pending = hooks!.recall("q");
      await vi.advanceTimersByTimeAsync(101);
      await expect(pending).resolves.toBeNull();
      expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("project memory recall did not answer within 100 ms"));
    } finally {
      vi.useRealTimers();
    }
  });

  it("regression: the run-context section failing as unreachable leaves the section out; the turn still runs", async () => {
    const runContext = vi.fn(async () => { throw fetchFailed(); });
    const { gateway, ports } = offlinePorts([{ text: "ok" }], { runContext });
    const host = createBrainRunHost(ports);
    await startTurn(host, (nextChatId += 1), { projectId: 11 });

    expect(runContext).toHaveBeenCalled();
    expect(gateway.requests).toHaveLength(1);
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("platform context unavailable (unreachable: fetch failed); the prompt has no platform context."));
  });

  it("regression: a failed run-end note is reported and the finished run does not look failed", async () => {
    const sessionNote = vi.fn(async () => { throw fetchFailed(); });
    const { ports } = offlinePorts([{ toolCalls: [{ name: "read_file", args: {} }] }, { text: "done" }], { sessionNote });
    const host = createBrainRunHost(ports);
    const frames: RunHostMessage[] = [];
    host.attach({ post: (m) => frames.push(m) });
    const chatId = (nextChatId += 1);
    await startTurn(host, chatId);

    expect(sessionNote).toHaveBeenCalled();
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining(`[run note] not written for chat ${chatId}: fetch failed`));
    expect(frames.some((f) => f.type === "run.failed")).toBe(false);
    expect(frames).toContainEqual(expect.objectContaining({ type: "run.settled", chatId }));
  });

  it("regression: a gateway-only model offline fails the turn with the localized message, not 'fetch failed'", async () => {
    const real: BrainStreamFn = async () => { throw fetchFailed(); };
    const stream = failGatewayWhenUnreachable(real, { model: "gpt-5", alternative: () => DIRECT_MODEL });
    const { ports } = offlinePorts([{ text: "never" }], { modelChoice: async () => ({ model: "gpt-5", modelStrict: true }), stream: async () => stream });
    const host = createBrainRunHost(ports);
    const chatId = (nextChatId += 1);
    await startTurn(host, chatId);

    const snapshot = JSON.stringify(getRunSnapshot(chatId));
    expect(snapshot).toContain("BuilderForce can't be reached, so gpt-5 can't run right now");
    expect(snapshot).toContain(DIRECT_MODEL);
  });
});
