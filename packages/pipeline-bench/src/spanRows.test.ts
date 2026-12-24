/** ONE own-span-row count for every driver that reads its rows back (the on-prem relay's audit events, the cloud's timeline rows). */
import { describe, expect, it } from "vitest";
import { WORKFLOW_AUDIT_CATEGORY } from "@builderforce/agent-run";
import { isOwnRunSpan, ownSpanRows, type PersistedSpanRow } from "./spanRows.js";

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
