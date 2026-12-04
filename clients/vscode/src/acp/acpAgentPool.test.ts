import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
}));

const created: Array<{ launch: () => Promise<unknown>; cwd: string; permissions: unknown; disposed: boolean; runTurn: ReturnType<typeof vi.fn> }> = [];
vi.mock("./acpRuntimeClient", () => ({
  AcpRuntimeClient: class {
    disposed = false;
    runTurn = vi.fn(async () => ({ sessionId: "s1", stopReason: "end_turn" }));
    constructor(readonly launch: () => Promise<unknown>, readonly cwd: string, readonly permissions: unknown) {
      created.push(this as never);
    }
    dispose(): void {
      this.disposed = true;
    }
  },
}));
vi.mock("./modalPermissions", () => ({ modalPermissions: async () => ({ outcome: { outcome: "cancelled" } }) }));

import { AcpAgentPool } from "./acpAgentPool";
import { AgentUnavailableError } from "./acpErrors";

const RESOLVED = { id: "codex", label: "Codex", detectBin: "codex", spawn: { file: "/bin/npx", args: ["-y", "x"] }, env: {} };

function launcher(resolved: typeof RESOLVED | undefined) {
  return {
    resolve: vi.fn(async () => resolved),
    unavailableDetail: vi.fn(async () => '"codex" was not found on PATH'),
    definition: vi.fn(async () => ({ id: "codex", label: "Codex", detectBin: "codex", launch: { command: "npx", args: [] }, env: {} })),
  };
}

beforeEach(() => {
  created.length = 0;
});

describe("AcpAgentPool", () => {
  it("makes one client per agent per folder, lazily, and reuses it", () => {
    const pool = new AcpAgentPool(launcher(RESOLVED));
    expect(created).toHaveLength(0);
    const a = pool.clientFor("codex", "/ws");
    expect(pool.clientFor("codex", "/ws")).toBe(a);
    expect(pool.clientFor("kimi", "/ws")).not.toBe(a);
    expect(pool.clientFor("codex", "/other")).not.toBe(a);
    expect(created).toHaveLength(3);
  });

  it("disposes every client with the pool", () => {
    const pool = new AcpAgentPool(launcher(RESOLVED));
    pool.clientFor("codex", "/ws");
    pool.clientFor("kimi", "/ws");
    pool.dispose();
    expect(created.every((c) => c.disposed)).toBe(true);
  });

  it("hands each client the pool's default permission handler and a launcher that resolves through the registry", async () => {
    const agents = launcher(RESOLVED);
    const pool = new AcpAgentPool(agents);
    pool.clientFor("codex", "/ws");
    expect(created[0]?.cwd).toBe("/ws");
    expect(typeof created[0]?.permissions).toBe("function");
    await expect(created[0]?.launch()).resolves.toBe(RESOLVED);
    expect(agents.resolve).toHaveBeenCalledWith("codex");
  });

  it("launches an agent that cannot run as an AgentUnavailableError naming it and its command", async () => {
    const pool = new AcpAgentPool(launcher(undefined));
    pool.clientFor("codex", "/ws");
    const error = await created[0]?.launch().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AgentUnavailableError);
    expect(error).toMatchObject({ agentId: "codex", label: "Codex", command: "npx" });
    expect((error as Error).message).toContain("Codex");
  });

  it("runs a turn on the agent's client", async () => {
    const pool = new AcpAgentPool(launcher(RESOLVED));
    const input = { prompt: [], signal: new AbortController().signal };
    const write = vi.fn();
    await expect(pool.runTurn("codex", "/ws", input, write)).resolves.toEqual({ sessionId: "s1", stopReason: "end_turn" });
    expect(created[0]?.runTurn).toHaveBeenCalledWith(input, write);
  });
});
