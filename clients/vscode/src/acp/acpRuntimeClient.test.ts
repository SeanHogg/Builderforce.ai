import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";

const spawn = vi.hoisted(() => vi.fn());
const connection = vi.hoisted(() => ({
  initialize: vi.fn(),
  newSession: vi.fn(),
  loadSession: vi.fn(),
  prompt: vi.fn(),
  cancel: vi.fn(),
  closed: new Promise<void>(() => undefined),
}));
let clientHandlers: { requestPermission: (p: unknown) => Promise<unknown> } | undefined;

const showError = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => undefined));
vi.mock("node:child_process", () => ({ spawn, execFile: vi.fn() }));
vi.mock("@agentclientprotocol/sdk", () => ({
  PROTOCOL_VERSION: 1,
  ndJsonStream: () => ({}),
  ClientSideConnection: class {
    constructor(make: () => { requestPermission: (p: unknown) => Promise<unknown> }) {
      clientHandlers = make();
      return connection as never;
    }
  },
}));
vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
  window: { showErrorMessage: showError },
  commands: { executeCommand: vi.fn() },
  workspace: { getConfiguration: () => ({ update: vi.fn() }) },
  ConfigurationTarget: { Global: 1 },
}));
vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));

import { AcpRuntimeClient } from "./acpRuntimeClient";
import { AcpAuthRequiredError } from "./acpErrors";
import type { ResolvedLocalAgent } from "../agents/localAgentTypes";

const AGENT: ResolvedLocalAgent = {
  id: "builderforce",
  label: "BuilderForce runtime",
  detectBin: "builderforce",
  spawn: { file: "/usr/bin/builderforce", args: ["acp"] },
  env: { BF_TEST: "1" },
};

function fakeChild() {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: vi.fn(),
  });
  return child;
}

function client(agent = AGENT, permissions = vi.fn(async () => ({ outcome: { outcome: "cancelled" as const } }))) {
  return { permissions, client: new AcpRuntimeClient(async () => agent, "/ws", permissions as never) };
}

const TURN = { prompt: [{ type: "text" as const, text: "hi" }], signal: new AbortController().signal };

beforeEach(() => {
  showError.mockClear();
  spawn.mockReset().mockImplementation(() => fakeChild());
  Object.values(connection).forEach((fn) => typeof fn === "function" && "mockReset" in fn && (fn as ReturnType<typeof vi.fn>).mockReset());
  connection.initialize.mockResolvedValue({ agentCapabilities: {}, authMethods: [] });
  connection.newSession.mockResolvedValue({ sessionId: "new-1" });
  connection.prompt.mockResolvedValue({ stopReason: "end_turn" });
  connection.cancel.mockResolvedValue(undefined);
});

describe("AcpRuntimeClient", () => {
  it("regression: the builderforce agent still spawns `<acpCommand> acp`, with no shell", async () => {
    const { client: c } = client();
    await c.runTurn(TURN, () => undefined);
    expect(spawn).toHaveBeenCalledTimes(1);
    const [file, args, options] = spawn.mock.calls[0] as [string, string[], Record<string, unknown>];
    expect(file).toBe("/usr/bin/builderforce");
    expect(args).toEqual(["acp"]);
    expect(options).toMatchObject({ shell: false, cwd: "/ws" });
    expect((options.env as Record<string, string>).BF_TEST).toBe("1");
    expect(options.windowsVerbatimArguments).toBeUndefined();
  });

  it("passes windowsVerbatimArguments through when the spawn needs it", async () => {
    const { client: c } = client({ ...AGENT, spawn: { file: "cmd.exe", args: ["/d", "/s", "/c", '"x"'], windowsVerbatimArguments: true } });
    await c.runTurn(TURN, () => undefined);
    expect(spawn.mock.calls[0]?.[2]).toMatchObject({ windowsVerbatimArguments: true });
  });

  it("opens a new session without a stored one, and reuses a live one", async () => {
    const { client: c } = client();
    expect((await c.runTurn(TURN, () => undefined)).sessionId).toBe("new-1");
    expect((await c.runTurn({ ...TURN, sessionId: "new-1" }, () => undefined)).sessionId).toBe("new-1");
    expect(connection.newSession).toHaveBeenCalledTimes(1);
    expect(connection.loadSession).not.toHaveBeenCalled();
    expect(spawn).toHaveBeenCalledTimes(1);
  });

  it("loads a stored session the process does not have when the agent advertised loadSession", async () => {
    connection.initialize.mockResolvedValue({ agentCapabilities: { loadSession: true }, authMethods: [] });
    connection.loadSession.mockResolvedValue({});
    const { client: c } = client();
    const result = await c.runTurn({ ...TURN, sessionId: "old-9" }, () => undefined);
    expect(connection.loadSession).toHaveBeenCalledWith({ sessionId: "old-9", cwd: "/ws", mcpServers: [] });
    expect(connection.newSession).not.toHaveBeenCalled();
    expect(result.sessionId).toBe("old-9");
  });

  it("falls back to a new session when loading the stored one fails", async () => {
    connection.initialize.mockResolvedValue({ agentCapabilities: { loadSession: true }, authMethods: [] });
    connection.loadSession.mockRejectedValue(new Error("no such session"));
    const { client: c } = client();
    expect((await c.runTurn({ ...TURN, sessionId: "old-9" }, () => undefined)).sessionId).toBe("new-1");
  });

  it("opens a new session when the agent cannot load one", async () => {
    const { client: c } = client();
    expect((await c.runTurn({ ...TURN, sessionId: "old-9" }, () => undefined)).sessionId).toBe("new-1");
    expect(connection.loadSession).not.toHaveBeenCalled();
  });

  it("answers an approval with the turn's own handler while it runs, and the client's otherwise", async () => {
    const own = vi.fn(async () => ({ outcome: { outcome: "selected" as const, optionId: "once" } }));
    const { client: c, permissions } = client();
    connection.prompt.mockImplementation(async () => {
      await clientHandlers?.requestPermission({ sessionId: "new-1", toolCall: { toolCallId: "t" }, options: [] });
      return { stopReason: "end_turn" };
    });
    await c.runTurn({ ...TURN, permissions: own }, () => undefined);
    expect(own).toHaveBeenCalledOnce();
    expect(permissions).not.toHaveBeenCalled();
    await c.runTurn(TURN, () => undefined);
    expect(permissions).toHaveBeenCalledOnce();
  });

  it("raises AcpAuthRequiredError when an agent that offers sign-in rejects the turn for authentication", async () => {
    connection.initialize.mockResolvedValue({ agentCapabilities: {}, authMethods: [{ id: "login", name: "Log in" }] });
    connection.prompt.mockRejectedValue({ code: -32000, message: "Authentication required" });
    const { client: c } = client();
    await expect(c.runTurn(TURN, () => undefined)).rejects.toBeInstanceOf(AcpAuthRequiredError);
  });

  it("regression: a client disposed while its launch is being resolved spawns nothing", async () => {
    let release!: (agent: ResolvedLocalAgent) => void;
    const c = new AcpRuntimeClient(() => new Promise<ResolvedLocalAgent>((r) => { release = r; }), "/ws", vi.fn() as never);
    const turn = c.runTurn(TURN, () => undefined);
    await Promise.resolve();
    c.dispose();
    release(AGENT);
    await expect(turn).rejects.toThrow("disposed");
    expect(spawn).not.toHaveBeenCalled();
  });

  it("stops a process that was still starting when the client was disposed", async () => {
    const child = fakeChild();
    spawn.mockImplementation(() => child);
    let finishInit!: (v: unknown) => void;
    connection.initialize.mockReturnValue(new Promise((r) => { finishInit = r; }));
    const { client: c } = client();
    const turn = c.runTurn(TURN, () => undefined).catch((e: unknown) => e);
    await new Promise((r) => setTimeout(r, 0));
    c.dispose();
    finishInit({ agentCapabilities: {}, authMethods: [] });
    expect(await turn).toBeInstanceOf(Error);
    expect(child.kill).toHaveBeenCalled();
  });

  it("kills a process that is still starting when the turn is cancelled, and settles as cancelled", async () => {
    const child = fakeChild();
    spawn.mockImplementation(() => child);
    connection.initialize.mockReturnValue(new Promise(() => undefined));
    const { client: c } = client();
    const abort = new AbortController();
    const turn = c.runTurn({ ...TURN, signal: abort.signal }, () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    abort.abort();
    await expect(turn).resolves.toMatchObject({ stopReason: "cancelled" });
    expect(child.kill).toHaveBeenCalled();
  });

  it("does not toast an exit that happens during a turn or an idle clean exit, but toasts an idle crash", async () => {
    const child = fakeChild();
    spawn.mockImplementation(() => child);
    const { client: c } = client();
    await c.runTurn(TURN, () => undefined);
    child.emit("exit", 0, null);
    await Promise.resolve();
    expect(showError).not.toHaveBeenCalled();

    const crashing = fakeChild();
    spawn.mockImplementation(() => crashing);
    const { client: c2 } = client();
    await c2.runTurn(TURN, () => undefined);
    crashing.emit("exit", 1, null);
    await new Promise((r) => setTimeout(r, 0));
    expect(showError).toHaveBeenCalledOnce();

    showError.mockClear();
    const inTurn = fakeChild();
    spawn.mockImplementation(() => inTurn);
    connection.prompt.mockImplementation(() => new Promise(() => undefined));
    const { client: c3 } = client();
    const pending = c3.runTurn(TURN, () => undefined).catch((e: unknown) => e);
    await new Promise((r) => setTimeout(r, 0));
    inTurn.emit("exit", 1, null);
    expect(await pending).toBeInstanceOf(Error);
    expect(showError).not.toHaveBeenCalled();
  });

  it("drops picture blocks for an agent that did not advertise image prompts, and keeps them for one that did", async () => {
    const withImage = [{ type: "text" as const, text: "hi" }, { type: "image" as const, data: "AAAA", mimeType: "image/png" }];
    await client().client.runTurn({ ...TURN, prompt: withImage }, () => undefined);
    expect(connection.prompt.mock.calls[0]?.[0].prompt).toEqual([withImage[0]]);

    connection.initialize.mockResolvedValue({ agentCapabilities: { promptCapabilities: { image: true } }, authMethods: [] });
    await client().client.runTurn({ ...TURN, prompt: withImage }, () => undefined);
    expect(connection.prompt.mock.calls[1]?.[0].prompt).toEqual(withImage);
  });

  it("does not call a failure an auth failure when the agent offers no sign-in", async () => {
    connection.prompt.mockRejectedValue({ code: -32000, message: "Authentication required" });
    const { client: c } = client();
    await expect(c.runTurn(TURN, () => undefined)).rejects.not.toBeInstanceOf(AcpAuthRequiredError);
  });
});
