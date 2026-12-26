/**
 * A queued span belongs to the link it was recorded under. When the host is linked anew before the batch
 * leaves, the batch goes out with the OLD key or not at all, never with the new one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ warn: vi.fn() }));
vi.mock("../logger.js", async (original) => ({ ...(await original<typeof import("../logger.js")>()), logWarn: h.warn }));

import { WorkflowTelemetryService } from "./workflow-telemetry.js";

type Init = Parameters<WorkflowTelemetryService["init"]>[0];
const A = { projectRoot: "", agentNodeId: "7", linkApiUrl: "https://bf.test", linkApiKey: "key-a", linkTenantId: 1 };
const B = { ...A, agentNodeId: "8", linkApiKey: "key-b", linkTenantId: 2 };

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  h.warn.mockClear();
  fetchMock = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

/** Every OTel POST so far: the key and host it went out as, and the kinds it carried. */
const posts = () =>
  fetchMock.mock.calls
    .filter(([url]) => String(url).endsWith("/api/telemetry/spans"))
    .map(([, init]) => {
      const headers = new Headers((init as RequestInit).headers);
      return [headers.get("authorization"), headers.get("x-agenthost-id"), (JSON.parse(String((init as RequestInit).body)) as Array<{ kind: string }>).map((span) => span.kind)];
    });

/** A service linked as `from`, holding one model span and one task span, neither sent yet. */
function queued(from: Init) {
  const service = new WorkflowTelemetryService();
  // No project root is written to: the JSONL line fails quietly and is not what is tested.
  service.init({ ...from, projectRoot: "\0" });
  service.emitSpan({ kind: "own_model.serve", model: "local/bfi/tenant-a" });
  service.emitSpan({ kind: "task.retry" });
  expect(posts()).toEqual([]);
  return service;
}

describe("the span queue and a change of link", () => {
  it("regression: spans queued on the old link leave with the old key", () => {
    const service = queued(A);
    service.init({ ...B, projectRoot: "\0" });
    expect(posts()).toEqual([["Bearer key-a", "7", ["own_model.serve", "task.retry"]]]);
    service.flushOtelSpans();
    expect(posts()).toHaveLength(1);
  });

  it("regression: unlinking sends them with the old key too", () => {
    queued(A).init({ projectRoot: "\0" });
    expect(posts()).toEqual([["Bearer key-a", "7", ["own_model.serve", "task.retry"]]]);
  });

  it("regression: the same key answering for another workspace drops the model spans, and says so", () => {
    const service = queued(A);
    service.learnWorkspace({ agentNodeId: "7", apiKey: "key-a" }, 2);
    service.flushOtelSpans();
    expect(posts()).toEqual([["Bearer key-a", "7", ["task.retry"]]]);
    expect(h.warn).toHaveBeenCalledTimes(1);
  });

  it("the same link again, or its workspace becoming known, disturbs nothing", () => {
    const service = queued({ ...A, linkTenantId: null });
    service.learnWorkspace({ agentNodeId: "7", apiKey: "key-a" }, 1);
    service.init({ ...A, projectRoot: "\0" });
    expect(posts()).toEqual([]);
    service.flushOtelSpans();
    expect(posts()).toEqual([["Bearer key-a", "7", ["own_model.serve", "task.retry"]]]);
    expect(h.warn).not.toHaveBeenCalled();
  });

  it("regression: a workspace id quoted in the context file is still the id; anything else is not", () => {
    const service = new WorkflowTelemetryService();
    const known = (linkTenantId: unknown) => {
      service.init({ projectRoot: "\0", linkTenantId: linkTenantId as number });
      return service.linkedWorkspace().tenantId;
    };
    expect(known("42")).toBe(42);
    expect(known(42)).toBe(42);
    for (const other of ["", "4x", "4.5", 4.5, null, undefined]) expect(known(other)).toBeUndefined();
  });
});
