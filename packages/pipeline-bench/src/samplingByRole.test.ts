/**
 * The `samplingByRole` fingerprint helper (pipeline-bench D4): the temperature each role asked with, recorded per turn by the
 * driver kit and read into the fingerprint, so a surface whose transport samples on its own is a consistency finding.
 */
import { describe, expect, it } from "vitest";
import { askedTemperature, samplingByRoleOf } from "./samplingByRole.js";
import { benchRecorder } from "./driverKit.js";
import { fingerprint } from "./fingerprint.js";
import { requestOfStream } from "./realModel.js";
import type { BenchPrompt } from "./contract.js";

const PROMPT: BenchPrompt = { id: "read-only", prompt: "List the files.", fixture: "no-such-fixture", surfaces: "all", accept: {}, expect: {} };

describe("samplingByRoleOf", () => {
  it("reports each role's one temperature and skips turns that named none", () => {
    expect(samplingByRoleOf([{ role: "plan", temperature: 0 }, { role: "plan", temperature: 0 }, { role: "chat" }, { role: "code", temperature: 0.2 }]))
      .toEqual({ plan: 0, code: 0.2 });
  });

  it("regression: a role whose turns asked with different temperatures is flagged with every value, not first-wins (N2)", () => {
    expect(samplingByRoleOf([{ role: "plan", temperature: 0.5 }, { role: "plan", temperature: 0 }, { role: "plan", temperature: 0.5 }, { role: "code", temperature: 0.2 }]))
      .toEqual({ plan: [0, 0.5], code: 0.2 });
  });

  it("reports nothing for a run whose turns named no temperature", () => {
    expect(samplingByRoleOf([{ role: "chat" }])).toBeUndefined();
    expect(samplingByRoleOf(undefined)).toBeUndefined();
  });
});

describe("askedTemperature", () => {
  it("reads a transport request's sampling or a stream call's temperature, finite numbers only", () => {
    expect(askedTemperature({ sampling: { temperature: 0 } })).toBe(0);
    expect(askedTemperature({ temperature: 0.3 })).toBe(0.3);
    expect(askedTemperature({ temperature: Number.NaN })).toBeUndefined();
    expect(askedTemperature(undefined)).toBeUndefined();
  });
});

describe("the recorded run's samplingByRole", () => {
  it("regression: the driver kit records each turn's temperature and the fingerprint reports it per role", async () => {
    const recorder = benchRecorder("test", PROMPT);
    const transport = recorder.transport({ complete: async () => ({ content: "ok" }) });
    await transport.complete({ messages: [], role: "plan", sampling: { temperature: 0 } });
    await transport.complete({ messages: [], role: "code", sampling: { temperature: 0.2 } });
    const run = recorder.finish({ outcomeText: "ok" });
    expect(run.turns?.map((turn) => turn.temperature)).toEqual([0, 0.2]);
    expect(fingerprint(PROMPT, run).helpers.samplingByRole).toEqual({ plan: 0, code: 0.2 });
  });

  it("regression: a recording through the real-model seam carries the Brain stream's sampling", () => {
    expect(requestOfStream({ role: "plan", temperature: 0, topP: 0.9 } as never).sampling).toEqual({ temperature: 0, topP: 0.9 });
    expect(requestOfStream({ role: "plan" } as never)).not.toHaveProperty("sampling");
  });
});
