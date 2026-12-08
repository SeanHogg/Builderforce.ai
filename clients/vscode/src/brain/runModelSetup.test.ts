import { describe, expect, it, vi } from "vitest";

const noteRunStep = vi.fn();
vi.mock("@seanhogg/builderforce-brain-embedded", () => ({
  DEFAULT_FAILOVER_SETTINGS: { autoSelectOnFailover: false, failoverModels: [] },
  gatewayModelWindows: () => ({}),
  modelFailoverStep: (e: { from: string }) => ({ label: "loop.model_failover", result: e.from }),
  noteRunStep: (...a: unknown[]) => noteRunStep(...a),
}));
vi.mock("../models/modelFallbackDetail", () => ({ fallbackDetail: (e: { reason: string }) => e.reason }));
vi.mock("./runFailover", () => ({ runFailoverPolicy: vi.fn(), runPickFallback: vi.fn() }));

import { hostFallbackReporter } from "./runModelSetup";

describe("regression: the host announces a model move only when the person is told (PRD 51 D3)", () => {
  it("a notify:false move is recorded on the run's trace and never broadcast", () => {
    const broadcast = vi.fn();
    hostFallbackReporter(7, broadcast)({ from: "plan/m", reason: "HTTP 503", notify: false });
    expect(noteRunStep).toHaveBeenCalledWith(7, expect.objectContaining({ label: "loop.model_failover" }));
    expect(broadcast).not.toHaveBeenCalled();
  });
  it("a shown move is broadcast with the model that answered", () => {
    noteRunStep.mockClear();
    const broadcast = vi.fn();
    hostFallbackReporter(7, broadcast)({ from: "or/a", to: "or/b", code: "FAILED_OVER", reason: "x", notify: true });
    expect(broadcast).toHaveBeenCalledWith({ type: "run.modelFallback", chatId: 7, from: "or/a", reason: "x", to: "or/b", code: "FAILED_OVER" });
    expect(noteRunStep).not.toHaveBeenCalled();
  });
});
