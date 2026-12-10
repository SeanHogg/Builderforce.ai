import { describe, expect, it, vi } from "vitest";
import { isGrantableWorkforceToolKey, workforceExtension, workforceToolBrief, type WorkforceCanvasPort, type WorkforceToolDeps } from "./tools.js";
import type { WorkforceAgent } from "./org.js";

/** Agent World phase E: a workforce agent's granted `canvas.*` tools, routed to the host's canvas. */
const agent = { id: "content", role: "writer", tools: ["knowledge.search", "canvas.objects.add"] } as unknown as WorkforceAgent;
const deps = (canvas?: WorkforceCanvasPort) => ({ ...(canvas ? { canvas } : {}) }) as unknown as WorkforceToolDeps;

describe("canvas tools in the workforce", () => {
  it("accepts the canvas catalog's keys as grantable beside the workforce's own", () => {
    expect(isGrantableWorkforceToolKey("canvas.objects.add")).toBe(true);
    expect(isGrantableWorkforceToolKey("bus.publish")).toBe(true);
    expect(isGrantableWorkforceToolKey("canvas.objects.paint")).toBe(false);
    expect(isGrantableWorkforceToolKey("canvas_add_object")).toBe(false);
  });

  it("names the granted canvas tools in the persona's tool line", () => {
    expect(workforceToolBrief(agent)).toContain("canvas_objects_add");
    expect(workforceToolBrief({ tools: ["knowledge.search"] })).not.toContain("Canvas tools");
  });

  it("advertises the host's schemas and forwards the call to the host's canvas", async () => {
    const call = vi.fn(async () => ({ ok: true, result: { proposed: true } }));
    const canvas: WorkforceCanvasPort = {
      schemas: () => [{ type: "function", function: { name: "canvas_objects_add", description: "Add", parameters: { type: "object", properties: { kind: { type: "string" } } } } }],
      call,
    };
    const extension = workforceExtension({ agent, runId: "r1" }, deps(canvas))!;
    expect(extension.schemas().map((schema) => schema.function.name)).toEqual(["knowledge_search", "canvas_objects_add"]);
    expect(extension.handles("canvas_objects_add")).toBe(true);
    expect(await extension.dispatch("canvas_objects_add", { kind: "document" })).toEqual({ data: { ok: true, result: { proposed: true } } });
    expect(call).toHaveBeenCalledWith(agent, "canvas_objects_add", { kind: "document" });
  });

  it("a host refusal is an error result, and with no canvas the call is refused as unavailable", async () => {
    const refusing: WorkforceCanvasPort = { schemas: () => [{ type: "function", function: { name: "canvas_objects_add", description: "Add", parameters: { type: "object" } } }], call: async () => ({ ok: false, code: "not_granted", reason: "no" }) };
    expect(await workforceExtension({ agent, runId: "r1" }, deps(refusing))!.dispatch("canvas_objects_add", {})).toMatchObject({ isError: true, data: { code: "not_granted" } });
    const bare = workforceExtension({ agent, runId: "r1" }, deps())!;
    expect(bare.handles("canvas_objects_add")).toBe(true);
    expect(await bare.dispatch("canvas_objects_add", {})).toMatchObject({ isError: true, data: { ok: false, code: "unavailable" } });
  });
});
