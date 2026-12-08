import { describe, expect, it, vi } from "vitest";

vi.mock("@seanhogg/builderforce-brain-embedded", () => ({
  DEFAULT_FAILOVER_SETTINGS: { autoSelectOnFailover: false, failoverModels: [] },
  gatewayModelWindows: () => ({}),
  modelFailoverStep: vi.fn(),
  noteRunStep: vi.fn(),
}));
vi.mock("../models/modelFallbackDetail", () => ({ fallbackDetail: () => "" }));
vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));
const hostFailoverPolicy = vi.fn(() => "policy");
vi.mock("./runFailover", () => ({
  hostFailoverPolicy: (...a: unknown[]) => (hostFailoverPolicy as (...x: unknown[]) => unknown)(...a),
  runFailoverPolicy: vi.fn(),
  runPickFallback: vi.fn(),
}));

import { setupRunModel } from "./runModelSetup";

const spec = { personaModel: undefined, modelSurface: null } as never;

describe("regression: the failover read runs beside the model choice, not after it", () => {
  it("starts the read before modelChoice settles", async () => {
    const order: string[] = [];
    let releaseChoice!: () => void;
    const ports = {
      modelChoice: () => new Promise<undefined>((resolve) => { order.push("choice"); releaseChoice = () => resolve(undefined); }),
      failoverSettings: async () => { order.push("failover"); return { autoSelectOnFailover: true, failoverModels: ["or/a"] }; },
      stream: vi.fn(async () => ({})),
    } as never;
    const running = setupRunModel(ports, spec, 1, 1, undefined, () => undefined);
    await Promise.resolve();
    // Both are under way while the choice is still pending.
    expect(order).toEqual(["failover", "choice"]);
    releaseChoice();
    await running;
    expect(hostFailoverPolicy).toHaveBeenCalledWith(null, { autoSelectOnFailover: true, failoverModels: ["or/a"] });
  });
});
