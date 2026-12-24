/**
 * The workflow registry is ONE table: every stage and operation declares its `per`, and the stage list, the operation → stage
 * map and the efficiency rules' scopes are all derived from it.
 */
import { describe, expect, it } from "vitest";
import {
  WORKFLOW_OPERATION_DEFS, WORKFLOW_OPERATIONS, WORKFLOW_STAGE_DEFS, WORKFLOW_STAGES, isModelSpan, operationScopeOf, workflowOperationScopes,
} from "../../src/telemetry/workflowRegistry.js";

const SCOPES = new Set(["run", "invocation", "step", "turn", "call", "unbounded"]);

describe("workflow registry", () => {
  it("every stage and every operation declares a known per", () => {
    for (const def of Object.values(WORKFLOW_STAGE_DEFS)) expect(SCOPES.has(def.per)).toBe(true);
    for (const def of Object.values(WORKFLOW_OPERATION_DEFS)) expect(SCOPES.has(def.per)).toBe(true);
  });

  it("derives the stage list and the operation → stage map from the one table", () => {
    expect(WORKFLOW_STAGES).toEqual(Object.keys(WORKFLOW_STAGE_DEFS));
    for (const [op, def] of Object.entries(WORKFLOW_OPERATION_DEFS)) {
      expect(WORKFLOW_OPERATIONS[op as keyof typeof WORKFLOW_OPERATIONS]).toBe(def.stage);
      expect(WORKFLOW_STAGES).toContain(def.stage);
    }
  });

  it("derives the scopes keyed `stage` and `stage.op`, one per declared entry and nothing else", () => {
    const scopes = workflowOperationScopes();
    const expected: Record<string, string> = {};
    for (const [stage, def] of Object.entries(WORKFLOW_STAGE_DEFS)) expected[stage] = def.per;
    for (const [op, def] of Object.entries(WORKFLOW_OPERATION_DEFS)) expected[`${def.stage}.${op}`] = def.per;
    expect(scopes).toEqual(expected);
    expect(workflowOperationScopes()).toBe(scopes);
    expect(Object.isFrozen(scopes)).toBe(true);
  });

  it("operationScopeOf reads the same table, and is undefined for what it does not declare", () => {
    expect(operationScopeOf("start")).toBe("invocation");
    expect(operationScopeOf("compose")).toBe("invocation");
    expect(operationScopeOf("kernel", "model_request")).toBe("turn");
    expect(operationScopeOf("kernel", "not_an_op")).toBeUndefined();
    expect(operationScopeOf("not_a_stage")).toBeUndefined();
  });

  it("marks model operations from the registry, never a name list", () => {
    expect(isModelSpan("model_request")).toBe(true);
    expect(isModelSpan("model_synthesis")).toBe(true);
    expect(isModelSpan("store_save")).toBe(false);
    expect(isModelSpan(undefined)).toBe(false);
  });
});
