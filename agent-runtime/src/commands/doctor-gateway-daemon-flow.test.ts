import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BuilderForceAgentsConfig } from "../config/config.js";

const mocks = vi.hoisted(() => ({
  isLoaded: vi.fn(),
  readRuntime: vi.fn(),
  restart: vi.fn(),
  note: vi.fn(),
}));

vi.mock("../daemon/service.js", () => ({
  resolveGatewayService: () => ({
    isLoaded: mocks.isLoaded,
    readRuntime: mocks.readRuntime,
    restart: mocks.restart,
  }),
}));

vi.mock("../terminal/note.js", () => ({
  note: mocks.note,
}));

vi.mock("./health.js", () => ({
  healthCommand: vi.fn(),
}));

import { maybeRepairGatewayDaemon } from "./doctor-gateway-daemon-flow.js";

function makePrompter() {
  return {
    confirm: vi.fn().mockResolvedValue(false),
    confirmRepair: vi.fn().mockResolvedValue(false),
    confirmAggressive: vi.fn().mockResolvedValue(false),
    confirmSkipInNonInteractive: vi.fn().mockResolvedValue(false),
    select: vi.fn(),
    shouldRepair: false,
    shouldForce: false,
  };
}

describe("maybeRepairGatewayDaemon", () => {
  beforeEach(() => {
    mocks.isLoaded.mockReset();
    mocks.readRuntime.mockReset();
    mocks.note.mockReset();
  });

  it("regression: shows a failed service-runtime read as a doctor finding instead of dropping it", async () => {
    mocks.isLoaded.mockResolvedValue(true);
    mocks.readRuntime.mockRejectedValue(new Error("systemctl show timed out"));
    const cfg = { gateway: { mode: "remote" } } as BuilderForceAgentsConfig;

    await maybeRepairGatewayDaemon({
      cfg,
      runtime: { log: vi.fn(), error: vi.fn(), exit: vi.fn() } as never,
      prompter: makePrompter() as never,
      options: {} as never,
      gatewayDetailsMessage: "",
      healthOk: false,
    });

    expect(mocks.note).toHaveBeenCalledWith(
      "Could not read gateway service runtime: systemctl show timed out",
      "Gateway",
    );
  });
});
