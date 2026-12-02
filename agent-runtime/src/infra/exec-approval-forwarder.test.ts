import { afterEach, describe, expect, it, vi } from "vitest";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import {
  createExecApprovalForwarder,
  type ExecApprovalForwarderDeps,
} from "./exec-approval-forwarder.js";

const warnMock = vi.hoisted(() => vi.fn());

vi.mock("../logging/subsystem.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../logging/subsystem.js")>();
  return {
    ...actual,
    createSubsystemLogger: (subsystem: string) => ({
      ...actual.createSubsystemLogger(subsystem),
      warn: warnMock,
    }),
  };
});

const baseRequest = {
  id: "req-1",
  request: {
    command: "echo hello",
    agentId: "main",
    sessionKey: "agent:main:main",
  },
  createdAtMs: 1000,
  expiresAtMs: 6000,
};

afterEach(() => {
  vi.useRealTimers();
  warnMock.mockReset();
});

function getFirstDeliveryText(deliver: ReturnType<typeof vi.fn>): string {
  const firstCall = deliver.mock.calls[0]?.[0] as
    | { payloads?: Array<{ text?: string }> }
    | undefined;
  return firstCall?.payloads?.[0]?.text ?? "";
}

const TARGETS_CFG = {
  approvals: {
    exec: {
      enabled: true,
      mode: "targets",
      targets: [{ channel: "telegram", to: "123" }],
    },
  },
} as BuilderForceAgentsConfig;

const PUSH_TARGETS_CFG = {
  approvals: { exec: { ...TARGETS_CFG.approvals?.exec, push: true } },
} as BuilderForceAgentsConfig;

function createForwarder(params: {
  cfg: BuilderForceAgentsConfig;
  deliver?: ReturnType<typeof vi.fn>;
  resolveSessionTarget?: () => { channel: string; to: string } | null;
  pushAlert?: ExecApprovalForwarderDeps["pushAlert"];
}) {
  const deliver = params.deliver ?? vi.fn().mockResolvedValue([]);
  const forwarder = createExecApprovalForwarder({
    getConfig: () => params.cfg,
    deliver: deliver as unknown as NonNullable<ExecApprovalForwarderDeps["deliver"]>,
    nowMs: () => 1000,
    resolveSessionTarget: params.resolveSessionTarget ?? (() => null),
    pushAlert: params.pushAlert,
  });
  return { deliver, forwarder };
}

describe("exec approval forwarder", () => {
  it("forwards to session target and resolves", async () => {
    vi.useFakeTimers();
    const cfg = {
      approvals: { exec: { enabled: true, mode: "session" } },
    } as BuilderForceAgentsConfig;

    const { deliver, forwarder } = createForwarder({
      cfg,
      resolveSessionTarget: () => ({ channel: "slack", to: "U1" }),
    });

    await forwarder.handleRequested(baseRequest);
    expect(deliver).toHaveBeenCalledTimes(1);

    await forwarder.handleResolved({
      id: baseRequest.id,
      decision: "allow-once",
      resolvedBy: "slack:U1",
      ts: 2000,
    });
    expect(deliver).toHaveBeenCalledTimes(2);

    await vi.runAllTimersAsync();
    expect(deliver).toHaveBeenCalledTimes(2);
  });

  it("forwards to explicit targets and expires", async () => {
    vi.useFakeTimers();
    const { deliver, forwarder } = createForwarder({ cfg: TARGETS_CFG });

    await forwarder.handleRequested(baseRequest);
    expect(deliver).toHaveBeenCalledTimes(1);

    await vi.runAllTimersAsync();
    expect(deliver).toHaveBeenCalledTimes(2);
  });

  it("formats single-line commands as inline code", async () => {
    vi.useFakeTimers();
    const { deliver, forwarder } = createForwarder({ cfg: TARGETS_CFG });

    await forwarder.handleRequested(baseRequest);

    expect(getFirstDeliveryText(deliver)).toContain("Command: `echo hello`");
  });

  it("formats complex commands as fenced code blocks", async () => {
    vi.useFakeTimers();
    const { deliver, forwarder } = createForwarder({ cfg: TARGETS_CFG });

    await forwarder.handleRequested({
      ...baseRequest,
      request: {
        ...baseRequest.request,
        command: "echo `uname`\necho done",
      },
    });

    expect(getFirstDeliveryText(deliver)).toContain("Command:\n```\necho `uname`\necho done\n```");
  });

  it("skips discord forwarding targets", async () => {
    vi.useFakeTimers();
    const cfg = {
      approvals: { exec: { enabled: true, mode: "session" } },
    } as BuilderForceAgentsConfig;

    const { deliver, forwarder } = createForwarder({
      cfg,
      resolveSessionTarget: () => ({ channel: "discord", to: "channel:123" }),
    });

    await forwarder.handleRequested(baseRequest);

    expect(deliver).not.toHaveBeenCalled();
  });

  it("uses a longer fence when command already contains triple backticks", async () => {
    vi.useFakeTimers();
    const { deliver, forwarder } = createForwarder({ cfg: TARGETS_CFG });

    await forwarder.handleRequested({
      ...baseRequest,
      request: {
        ...baseRequest.request,
        command: "echo ```danger```",
      },
    });

    expect(getFirstDeliveryText(deliver)).toContain("Command:\n````\necho ```danger```\n````");
  });

  it("sends one push alert when push is enabled", async () => {
    vi.useFakeTimers();
    const pushAlert = vi.fn().mockResolvedValue(undefined);
    const { deliver, forwarder } = createForwarder({ cfg: PUSH_TARGETS_CFG, pushAlert });

    await forwarder.handleRequested(baseRequest);

    expect(deliver).toHaveBeenCalledTimes(1);
    expect(pushAlert).toHaveBeenCalledTimes(1);
    const alert = pushAlert.mock.calls[0]?.[0] as { title: string; body: string };
    expect(alert.title).toBe("🔒 Exec approval required");
    expect(alert.body).toContain("Command: `echo hello`");
    expect(alert.body.length).toBeLessThanOrEqual(180);
  });

  it("logs push alert failures without throwing", async () => {
    vi.useFakeTimers();
    const pushAlert = vi.fn().mockRejectedValue(new Error("apns down"));
    const { deliver, forwarder } = createForwarder({ cfg: PUSH_TARGETS_CFG, pushAlert });

    await expect(forwarder.handleRequested(baseRequest)).resolves.toBeUndefined();

    expect(deliver).toHaveBeenCalledTimes(1);
    expect(warnMock).toHaveBeenCalledWith(expect.stringContaining("apns down"));
  });

  it("does not send push alerts when push is unset", async () => {
    vi.useFakeTimers();
    const pushAlert = vi.fn().mockResolvedValue(undefined);
    const { forwarder } = createForwarder({ cfg: TARGETS_CFG, pushAlert });

    await forwarder.handleRequested(baseRequest);

    expect(pushAlert).not.toHaveBeenCalled();
  });
});
