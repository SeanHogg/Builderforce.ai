/** ONE own-span-row count for every driver that reads its rows back (the on-prem relay's audit events, the cloud's timeline rows). */
import { describe, expect, it } from "vitest";
import { inOpenOrder, runTraceOfMetrics, WORKFLOW_AUDIT_CATEGORY, type WorkflowMetric } from "@builderforce/agent-run";
import { isOwnRunSpan, ownRunSpans, ownSpanRows, type PersistedSpanRow } from "./spanRows.js";

const row = (category: string | null, args?: unknown): PersistedSpanRow => ({ category, ...(args !== undefined ? { args } : {}) });

describe("ownSpanRows", () => {
  it("counts the owner's span rows, not a sub-agent's (labelled `child`) nor any other row", () => {
    const rows = [
      row(WORKFLOW_AUDIT_CATEGORY, { stage: "kernel" }),
      row(WORKFLOW_AUDIT_CATEGORY, { stage: "kernel", child: "child:0" }),
      row("message"),
      row(WORKFLOW_AUDIT_CATEGORY),
    ];
    expect(ownSpanRows(rows)).toBe(2);
  });

  it("counts a row whose args were stored as null as the owner's", () => {
    expect(ownSpanRows([row(WORKFLOW_AUDIT_CATEGORY, null), row(null)])).toBe(1);
  });

  it("regression: a sub-agent's row at lineage depth > 0 is not the owner's", () => {
    expect(ownSpanRows([row(WORKFLOW_AUDIT_CATEGORY, { stage: "kernel", depth: 1 }), row(WORKFLOW_AUDIT_CATEGORY, { stage: "kernel", depth: 0 })])).toBe(1);
  });
});

describe("isOwnRunSpan", () => {
  it("is the owner's span unless it carries a child label or a depth above 0", () => {
    expect(isOwnRunSpan({ stage: "kernel" })).toBe(true);
    expect(isOwnRunSpan({ stage: "kernel", depth: 0 })).toBe(true);
    expect(isOwnRunSpan({ stage: "kernel", depth: 2 })).toBe(false);
    expect(isOwnRunSpan({ stage: "kernel", child: "child:0" })).toBe(false);
    expect(isOwnRunSpan(null)).toBe(true);
  });
});

describe("ownRunSpans", () => {
  const m = (stage: string, startedAt: number, extra: { operation?: string; depth?: number } = {}) => ({ stage, startedAt, ...extra });

  it("regression: keeps only the FINAL settle's operations, as the run's own collector does", () => {
    const metrics = [
      m("kernel", 0), m("settle", 10), m("settle", 11, { operation: "store_save" }), m("settle", 12, { operation: "host_settle" }),
      m("start", 15), m("kernel", 20), m("settle", 30), m("settle", 31, { operation: "store_save" }), m("grade", 32), m("outcome", 33), m("settle", 40, { operation: "host_settle" }),
    ];
    expect(ownRunSpans(metrics)).toEqual([m("kernel", 0), m("start", 15), m("kernel", 20), m("settle", 31, { operation: "store_save" }), m("grade", 32)]);
  });

  it("regression: drops what opened between a non-terminal settle and the next tick's start (a paused tick's close-out)", () => {
    const metrics = [
      m("kernel", 0), m("settle", 10), m("finish", 12, { operation: "close_out" }), m("start", 20), m("kernel", 21), m("settle", 30),
    ];
    expect(ownRunSpans(metrics)).toEqual([m("kernel", 0), m("start", 20), m("kernel", 21)]);
  });

  it("regression: drops a failed run's close-out that opened after the final settle", () => {
    const metrics = [m("kernel", 0), m("settle", 10), m("settle", 11, { operation: "store_save" }), m("finish", 15, { operation: "close_out" })];
    expect(ownRunSpans(metrics)).toEqual([m("kernel", 0), m("settle", 11, { operation: "store_save" })]);
  });

  it("orders same-millisecond spans by the open sequence their id carries", () => {
    const at = (stage: string, sequence: number, operation?: string) => ({ stage, startedAt: 5, id: `5:${sequence}`, ...(operation ? { operation } : {}) });
    const metrics = [at("finish", 1), at("settle", 2), at("settle", 3, "store_save"), at("finish", 4, "close_out")];
    expect(ownRunSpans(metrics)).toEqual([at("finish", 1), at("settle", 3, "store_save")]);
  });

  it("regression: never keeps what closes after the delivered evidence (the terminal settle span, the outcome span, host_settle)", () => {
    const metrics = [m("kernel", 0), m("settle", 10), m("settle", 11, { operation: "memory_commit" }), m("outcome", 12), m("settle", 13, { operation: "host_settle" })];
    expect(ownRunSpans(metrics)).toEqual([m("kernel", 0), m("settle", 11, { operation: "memory_commit" })]);
  });

  it("keeps an outcome span that names who answered (an operation), as the delivered trace does", () => {
    expect(ownRunSpans([m("outcome", 0, { operation: "answered_prefetch" })])).toEqual([m("outcome", 0, { operation: "answered_prefetch" })]);
  });

  it("regression: drops a sub-agent's spans (depth > 0)", () => {
    expect(ownRunSpans([m("kernel", 0), m("kernel", 1, { depth: 1 })])).toEqual([m("kernel", 0)]);
  });

  it("regression: a later tick in a NEW isolate (its sequences restarted SMALLER) still orders by start time", () => {
    // Tick 1 ran in an isolate whose counter reached 900; tick 2's isolate restarted at 1. Epoch start times, as the cloud reads them.
    const T = 1_700_000_000_000;
    const at = (stage: string, startedAt: number, sequence: number, operation?: string) =>
      ({ stage, startedAt, id: `${startedAt}:${sequence}`, ...(operation ? { operation } : {}) });
    const metrics = [
      at("start", T, 900), at("kernel", T + 5, 901, "model_request"), at("settle", T + 10, 902), at("finish", T + 12, 903, "close_out"),
      at("start", T + 1_000, 1), at("kernel", T + 1_005, 2, "model_request"), at("settle", T + 1_010, 3), at("settle", T + 1_011, 4, "store_save"),
      at("grade", T + 1_012, 5), at("outcome", T + 1_013, 6),
    ];
    const kept = [0, 1, 4, 5, 7, 8].map((i) => metrics[i]!);
    expect(ownRunSpans(metrics)).toEqual(kept);
    // The read-back trace orders the same rows the same way (one comparator, `inOpenOrder`).
    const trace = runTraceOfMetrics(ownRunSpans(metrics).map((r) => ({ ...r, schemaVersion: 1, entryPoint: "cloud", step: 0, status: "completed", durationMs: 1 }) as WorkflowMetric));
    expect(trace.spans.map((s) => [s.stage, s.op])).toEqual(kept.map((r) => [r.stage, r.operation]));
  });

  it("rows with no id fall back to start time, and same-millisecond rows keep their input order", () => {
    const metrics = [m("kernel", 0), m("settle", 10), m("finish", 10, { operation: "close_out" }), m("start", 20), m("kernel", 21), m("settle", 30)];
    expect(ownRunSpans(metrics)).toEqual([m("kernel", 0), m("start", 20), m("kernel", 21)]);
    expect(inOpenOrder([m("b", 5), m("a", 5), m("c", 1)])).toEqual([m("c", 1), m("b", 5), m("a", 5)]);
  });

  it("regression: a span's open (`running`) row is not a second span: the terminal settle's open row keeps its operations and the grade", () => {
    const row = (stage: string, startedAt: number, sequence: number, status: string, operation?: string) =>
      ({ stage, startedAt, id: `${startedAt}:${sequence}`, status, ...(operation ? { operation } : {}) });
    const metrics = [
      row("kernel", 0, 1, "running"), row("kernel", 0, 1, "completed"),
      row("settle", 10, 2, "running"),
      row("settle", 11, 3, "running", "memory_consolidate"), row("settle", 11, 3, "completed", "memory_consolidate"),
      row("settle", 12, 4, "running", "store_save"), row("settle", 12, 4, "completed", "store_save"),
      row("grade", 13, 5, "running"), row("grade", 13, 5, "completed"),
      row("settle", 10, 2, "failed"),
      row("finish", 14, 6, "running", "close_out"), row("finish", 14, 6, "completed", "close_out"),
    ];
    expect(ownRunSpans(metrics).map((m) => [m.stage, m.operation])).toEqual([
      ["kernel", undefined], ["settle", "memory_consolidate"], ["settle", "store_save"], ["grade", undefined],
    ]);
  });

  it("keeps every span when no top-level settle was read back", () => {
    const metrics = [m("kernel", 0), m("settle", 5, { operation: "store_save" })];
    expect(ownRunSpans(metrics)).toEqual(metrics);
  });
});
