import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  warn: vi.fn(),
  state: new Map<string, unknown>(),
}));

vi.mock("vscode", () => ({
  window: { showWarningMessage: h.warn },
  l10n: {
    t: (message: string, ...args: unknown[]) =>
      message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])),
  },
}));
vi.mock("../bfApi", () => ({
  getTenantJwt: vi.fn(async () => "token"),
  listCreationSessions: vi.fn(async () => {
    throw new Error("offline");
  }),
  createCreationSession: vi.fn(),
}));
vi.mock("../tools/capabilityContext", () => ({ currentCapabilityInputs: () => ({}) }));
vi.mock("../tools/capabilityStates", () => ({ networkDenied: () => false }));
vi.mock("../diagnostics/errorReporter", () => ({ reportExtensionError: vi.fn(async () => undefined) }));

function fakeContext() {
  return {
    secrets: {},
    workspaceState: {
      get: (key: string) => h.state.get(key),
      update: async (key: string, value: unknown) => {
        h.state.set(key, value);
      },
    },
  } as never;
}

describe("regression: offline session fallback warns once", () => {
  beforeEach(() => {
    vi.resetModules();
    h.warn.mockClear();
    h.state.clear();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("falls back to the same local board twice but shows the toast only once", async () => {
    const { workspaceCanvasSession } = await import("./workspaceSession");
    const ctx = fakeContext();

    const first = await workspaceCanvasSession(ctx);
    const second = await workspaceCanvasSession(ctx);

    expect(first.durable).toBe(false);
    expect(second.durable).toBe(false);
    expect(second.id).toBe(first.id);
    expect(h.warn).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledTimes(2);
  });
});
