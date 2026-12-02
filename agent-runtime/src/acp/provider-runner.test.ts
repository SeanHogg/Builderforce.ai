import { EventEmitter } from "node:events";
import type {
  PermissionOption,
  RequestPermissionRequest,
  RequestPermissionResponse,
  SessionNotification,
} from "@agentclientprotocol/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FailoverError } from "../agents/failover-error.js";
import type { AcpClientOptions } from "./client.js";

const createAcpClient = vi.fn();
const callGatewayTool = vi.fn();
const emitAgentEvent = vi.fn();

vi.mock("./client.js", () => ({ createAcpClient: (opts: AcpClientOptions) => createAcpClient(opts) }));
vi.mock("../agents/tools/gateway.js", () => ({
  callGatewayTool: (...args: unknown[]) => callGatewayTool(...args),
}));
vi.mock("../infra/agent-events.js", () => ({
  emitAgentEvent: (event: unknown) => emitAgentEvent(event),
}));

const { runAcpBackend, requestAcpPermissionApproval, selectPermissionOption } = await import(
  "./provider-runner.js"
);

const SESSION_ID = "acp-session-1";
const RUN_ID = "run-1";
const WORKSPACE = "/work";

const AGENT_OPTIONS: PermissionOption[] = [
  { optionId: "a-once", name: "Allow", kind: "allow_once" },
  { optionId: "a-always", name: "Always", kind: "allow_always" },
  { optionId: "r-once", name: "Reject", kind: "reject_once" },
];

const PERMISSION_REQUEST: RequestPermissionRequest = {
  sessionId: SESSION_ID,
  toolCall: { toolCallId: "tc1", title: "bash: rm -rf build" },
  options: AGENT_OPTIONS,
};

function chunk(text: string): SessionNotification {
  return {
    sessionId: SESSION_ID,
    update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } },
  };
}

type PromptImpl = (opts: AcpClientOptions) => Promise<{ stopReason: string }>;

function stubClient(promptImpl: PromptImpl) {
  const agent = Object.assign(new EventEmitter(), { kill: vi.fn() });
  const cancel = vi.fn(async () => {});
  createAcpClient.mockImplementation(async (opts: AcpClientOptions) => ({
    agent,
    sessionId: opts.loadSessionId ?? SESSION_ID,
    client: { prompt: vi.fn(() => promptImpl(opts)), cancel },
  }));
  return { agent, cancel };
}

function run(overrides: Partial<Parameters<typeof runAcpBackend>[0]> = {}) {
  return runAcpBackend({
    backend: { command: "my-acp-agent", args: ["--stdio"], protocol: "acp" },
    workspaceDir: WORKSPACE,
    prompt: "hello",
    runId: RUN_ID,
    timeoutMs: 1_000,
    provider: "my-acp",
    model: "default",
    ...overrides,
  });
}

beforeEach(() => {
  createAcpClient.mockReset();
  callGatewayTool.mockReset();
  emitAgentEvent.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("runAcpBackend", () => {
  it("streams text chunks as assistant events and returns the accumulated reply", async () => {
    const { agent } = stubClient(async (opts) => {
      await opts.onSessionUpdate?.(chunk("Hel"));
      await opts.onSessionUpdate?.(chunk("lo"));
      return { stopReason: "end_turn" };
    });

    const result = await run();

    expect(result).toEqual({ text: "Hello", acpSessionId: SESSION_ID, stopReason: "end_turn" });
    expect(emitAgentEvent.mock.calls.map(([event]) => event)).toEqual([
      { runId: RUN_ID, stream: "assistant", data: { text: "Hel" } },
      { runId: RUN_ID, stream: "assistant", data: { text: "lo" } },
    ]);
    expect(createAcpClient).toHaveBeenCalledWith(
      expect.objectContaining({ cwd: WORKSPACE, serverCommand: "my-acp-agent", serverArgs: ["--stdio"] }),
    );
    expect(agent.kill).toHaveBeenCalled();
  });

  it("returns empty text when the agent sends no chunk", async () => {
    stubClient(async () => ({ stopReason: "end_turn" }));
    const result = await run();
    expect(result.text).toBe("");
    expect(emitAgentEvent).not.toHaveBeenCalled();
  });

  it("resumes the stored session and ignores the replayed history", async () => {
    createAcpClient.mockImplementation(async (opts: AcpClientOptions) => {
      // session/load replays history before the prompt is sent
      await opts.onSessionUpdate?.(chunk("old reply"));
      return {
        agent: Object.assign(new EventEmitter(), { kill: vi.fn() }),
        sessionId: opts.loadSessionId,
        client: {
          prompt: vi.fn(async () => {
            await opts.onSessionUpdate?.(chunk("new reply"));
            return { stopReason: "end_turn" };
          }),
          cancel: vi.fn(),
        },
      };
    });

    const result = await run({ acpSessionId: "prior" });

    expect(createAcpClient).toHaveBeenCalledWith(expect.objectContaining({ loadSessionId: "prior" }));
    expect(result).toEqual({ text: "new reply", acpSessionId: "prior", stopReason: "end_turn" });
  });

  it("routes permission requests to a Gateway approval", async () => {
    callGatewayTool.mockResolvedValue({ decision: "allow-always" });
    let permission: RequestPermissionResponse | undefined;
    stubClient(async (opts) => {
      permission = await opts.onPermission?.(PERMISSION_REQUEST);
      return { stopReason: "end_turn" };
    });

    await run({ sessionKey: "agent:main:main", agentId: "main" });

    expect(callGatewayTool).toHaveBeenCalledWith(
      "exec.approval.request",
      expect.any(Object),
      expect.objectContaining({
        command: "bash: rm -rf build",
        cwd: WORKSPACE,
        sessionKey: "agent:main:main",
        agentId: "main",
      }),
    );
    expect(permission).toEqual({ outcome: { outcome: "selected", optionId: "a-always" } });
  });

  it("cancels the turn and kills the agent at the timeout", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { agent, cancel } = stubClient(() => new Promise(() => {}));

    const outcome = run({ timeoutMs: 500 }).catch((err: unknown) => err);
    await vi.advanceTimersByTimeAsync(500);
    const err = await outcome;
    await new Promise((resolve) => setImmediate(resolve));

    expect(err).toBeInstanceOf(FailoverError);
    expect((err as FailoverError).reason).toBe("timeout");
    expect(cancel).toHaveBeenCalledWith({ sessionId: SESSION_ID });
    expect(agent.kill).toHaveBeenCalled();
  });

  it("surfaces agent failures as FailoverError", async () => {
    stubClient(async () => {
      throw new Error("agent crashed");
    });
    const err = await run().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(FailoverError);
    expect((err as FailoverError).provider).toBe("my-acp");
  });

  it("fails the turn when the agent process exits mid-prompt", async () => {
    const { agent } = stubClient(() => new Promise(() => {}));
    const outcome = run().catch((e: unknown) => e);
    await new Promise((resolve) => setImmediate(resolve));
    agent.emit("exit", 1, null);
    const err = await outcome;
    expect(err).toBeInstanceOf(FailoverError);
    expect((err as Error).message).toContain("exited");
  });
});

describe("requestAcpPermissionApproval", () => {
  const ctx = { workspaceDir: WORKSPACE };

  it("maps deny to the agent's reject option", async () => {
    callGatewayTool.mockResolvedValue({ decision: "deny" });
    await expect(requestAcpPermissionApproval(PERMISSION_REQUEST, ctx)).resolves.toEqual({
      outcome: { outcome: "selected", optionId: "r-once" },
    });
  });

  it("cancels when the approval times out without a decision", async () => {
    callGatewayTool.mockResolvedValue({ decision: null });
    await expect(requestAcpPermissionApproval(PERMISSION_REQUEST, ctx)).resolves.toEqual({
      outcome: { outcome: "cancelled" },
    });
  });

  it("cancels when no approval client is reachable", async () => {
    callGatewayTool.mockRejectedValue(new Error("gateway closed"));
    await expect(requestAcpPermissionApproval(PERMISSION_REQUEST, ctx)).resolves.toEqual({
      outcome: { outcome: "cancelled" },
    });
  });
});

describe("selectPermissionOption", () => {
  it("falls back to the nearest kind the agent offers", () => {
    const onceOnly = AGENT_OPTIONS.filter((option) => option.kind !== "allow_always");
    expect(selectPermissionOption(onceOnly, "allow-always")?.optionId).toBe("a-once");
    expect(selectPermissionOption([], "deny")).toBeUndefined();
  });
});
