/**
 * A run a governance gate refused is not re-prompted for narrating. The outer auto-continue loop the on-prem runner used to keep refused
 * to continue such a run (`governanceBlocked`); the one stall ladder now carries that decision.
 */

import { describe, expect, it } from "vitest";
import { gateCall } from "../../src/policy/tools/gates.js";
import { stallHook } from "../../src/policy/stall/index.js";
import { gateRefused, noteGateRefusal } from "../../src/policy/stall/refusal.js";
import { policyCtx } from "../support/policyContext.js";

const PROMISE = "Let me search the codebase for the handler now.";

function ctxWith(content: string) {
  const ctx = policyCtx({ tools: ["read_file", "write_file"], task: { prompt: "Fix the handler in agent.ts", request: "Fix the handler in agent.ts", dispatch: { source: "chat" } } });
  ctx.content = content;
  return ctx;
}

describe("a promise-only final turn", () => {
  it("control: is re-prompted by the stall ladder when no gate refused anything", async () => {
    const decision = await stallHook.recoverAsync(ctxWith(PROMISE));

    expect(decision).toMatchObject({ action: "steer" });
  });

  it("regression: is accepted as the answer once a gate refused a call of the run (the reply explains why it cannot proceed)", async () => {
    const ctx = ctxWith(PROMISE);
    noteGateRefusal(ctx);

    expect(gateRefused(ctx)).toBe(true);
    expect(await stallHook.recoverAsync(ctx)).toBeUndefined();
  });

  it("regression: an EMPTY turn after a refusal is still a stall", async () => {
    const ctx = ctxWith("");
    noteGateRefusal(ctx);

    expect(await stallHook.recoverAsync(ctx)).toBeDefined();
  });
});

describe("what marks the run as refused", () => {
  it("regression: a block gate refusing a call marks the run", async () => {
    const ctx = policyCtx({ policy: { approvalGates: [{ id: "no-writes", effect: "block", tool: "write_file", reason: "read-only run" }] } });
    ctx.ports = { ...ctx.ports, events: { emit: () => undefined } } as typeof ctx.ports;

    const refused = await gateCall(ctx, { name: "write_file", args: { path: "a.ts" } } as never);

    expect(refused).toMatchObject({ isError: true });
    expect(gateRefused(ctx)).toBe(true);
  });

  it("a run nothing refused is not marked", () => {
    expect(gateRefused(ctxWith(PROMISE))).toBe(false);
  });

  it("marking twice leaves one marker", () => {
    const ctx = ctxWith(PROMISE);
    noteGateRefusal(ctx);
    noteGateRefusal(ctx);

    expect(ctx.state.stall?.said?.filter((id) => id === "gate_refused")).toHaveLength(1);
  });
});
