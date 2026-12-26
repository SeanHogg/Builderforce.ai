import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HandleCommandsParams } from "./commands-types.js";

const mocks = vi.hoisted(() => ({
  logVerbose: vi.fn(),
  triggerRestart: vi.fn(() => ({ ok: true, method: "supervisor" })),
  scheduleRestart: vi.fn(),
  stopSubagents: vi.fn(async () => ({ stopped: 0 })),
}));

vi.mock("../../globals.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../globals.js")>()),
  logVerbose: mocks.logVerbose,
}));

vi.mock("../../infra/restart.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../infra/restart.js")>()),
  triggerBuilderForceAgentsRestart: mocks.triggerRestart,
  scheduleGatewaySigusr1Restart: mocks.scheduleRestart,
}));

vi.mock("../../agents/embedded-runner.js", () => ({
  abortEmbeddedRun: vi.fn(),
  resolveEmbeddedSessionLane: (key: string) => `session:${key}`,
}));

vi.mock("./abort.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./abort.js")>()),
  stopSubagentsForRequester: mocks.stopSubagents,
}));

const { handleRestartCommand, handleStopCommand, handleUsageCommand } =
  await import("./commands-session.js");

const SESSION_KEY = "agent:main:main";

function paramsFor(
  body: string,
  options: { authorized: boolean; senderId?: string; restart?: boolean },
): HandleCommandsParams {
  const sessionEntry = { sessionId: "session-1", updatedAt: 1 };
  return {
    ctx: {},
    cfg: { commands: { restart: options.restart } },
    command: {
      commandBodyNormalized: body,
      rawBodyNormalized: body,
      isAuthorizedSender: options.authorized,
      senderId: options.senderId,
      surface: "whatsapp",
      channel: "whatsapp",
    },
    sessionKey: SESSION_KEY,
    sessionEntry,
    sessionStore: { [SESSION_KEY]: sessionEntry },
  } as unknown as HandleCommandsParams;
}

const CASES = [
  {
    name: "/usage",
    body: "/usage",
    handler: handleUsageCommand,
    reply: "⚙️ Usage footer: tokens.",
  },
  {
    name: "/usage",
    body: "/usage full",
    handler: handleUsageCommand,
    reply: "⚙️ Usage footer: full.",
  },
  {
    name: "/usage",
    body: "/usage nonsense",
    handler: handleUsageCommand,
    reply: "⚙️ Usage: /usage off|tokens|full|cost",
  },
  {
    name: "/restart",
    body: "/restart",
    handler: handleRestartCommand,
    reply: "⚠️ /restart is disabled. Set commands.restart=true to enable.",
  },
  {
    name: "/stop",
    body: "/stop",
    handler: handleStopCommand,
    reply: "⚙️ Agent was aborted.",
  },
];

describe("session command authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(CASES)(
    "regression: $body from an unauthorized sender is logged, not answered and changes nothing",
    async ({ name, body, handler }) => {
      const params = paramsFor(body, { authorized: false, senderId: "intruder", restart: true });

      await expect(handler(params, true)).resolves.toStrictEqual({ shouldContinue: false });

      expect(mocks.logVerbose.mock.calls).toEqual([
        [`Ignoring ${name} from unauthorized sender: intruder`],
      ]);
      expect(params.sessionEntry).toEqual({ sessionId: "session-1", updatedAt: 1 });
      expect(mocks.triggerRestart).not.toHaveBeenCalled();
      expect(mocks.scheduleRestart).not.toHaveBeenCalled();
      expect(mocks.stopSubagents).not.toHaveBeenCalled();
    },
  );

  it.each(CASES)(
    "regression: $body from an unidentified sender is logged as <unknown>",
    async ({ name, body, handler }) => {
      await expect(handler(paramsFor(body, { authorized: false }), true)).resolves.toStrictEqual({
        shouldContinue: false,
      });
      expect(mocks.logVerbose).toHaveBeenCalledWith(
        `Ignoring ${name} from unauthorized sender: <unknown>`,
      );
    },
  );

  it.each(CASES)(
    "regression: $body from an authorized sender is answered",
    async ({ body, handler, reply }) => {
      await expect(
        handler(paramsFor(body, { authorized: true, senderId: "owner" }), true),
      ).resolves.toStrictEqual({ shouldContinue: false, reply: { text: reply } });
    },
  );

  it.each(CASES)(
    "regression: $body is ignored when text commands are off",
    async ({ body, handler }) => {
      for (const authorized of [true, false]) {
        await expect(handler(paramsFor(body, { authorized }), false)).resolves.toBeNull();
      }
      expect(mocks.logVerbose).not.toHaveBeenCalled();
    },
  );

  it.each([
    { body: "/usages", handler: handleUsageCommand },
    { body: "/restart now", handler: handleRestartCommand },
    { body: "/stop now", handler: handleStopCommand },
  ])("regression: $body is not the command, for any sender", async ({ body, handler }) => {
    for (const authorized of [true, false]) {
      await expect(handler(paramsFor(body, { authorized }), true)).resolves.toBeNull();
    }
    expect(mocks.logVerbose).not.toHaveBeenCalled();
  });

  it("regression: an authorized /restart restarts when it is enabled", async () => {
    const result = await handleRestartCommand(
      paramsFor("/restart", { authorized: true, senderId: "owner", restart: true }),
      true,
    );

    expect(result?.shouldContinue).toBe(false);
    expect(result?.reply?.text).toContain("Restarting BuilderForceAgents");
    expect(
      mocks.triggerRestart.mock.calls.length + mocks.scheduleRestart.mock.calls.length,
    ).toBe(1);
  });
});
