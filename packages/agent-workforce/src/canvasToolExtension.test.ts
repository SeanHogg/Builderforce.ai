import { describe, expect, it, vi } from "vitest";
import { canvasToolExtension } from "./canvasToolExtension.js";
import { createCanvasToolHttpClient, grantedCanvasToolSchemas } from "./canvasToolHttp.js";
import type { FetchJson } from "./fetchJson.js";

const SCHEMAS = grantedCanvasToolSchemas({ tools: ["canvas.objects.update"] });
const NAME = SCHEMAS[0]!.function.name;
type Dispatch = ReturnType<typeof canvasToolExtension>["dispatch"];
const dispatch = (extension: { dispatch: Dispatch }, args: Record<string, unknown>) => (extension.dispatch as (name: string, args: Record<string, unknown>) => Promise<unknown>)(NAME, args);

describe("canvasToolExtension", () => {
  it("handles only the tools it was given", () => {
    const extension = canvasToolExtension(SCHEMAS, async () => ({ ok: true }));
    expect(extension.handles(NAME)).toBe(true);
    expect(extension.handles("canvas_objects_delete")).toBe(false);
  });

  it("gives the model a refusal as an error it can read", async () => {
    const refused = { ok: false, code: "not_granted", reason: "It may only read that object." };
    expect(await dispatch(canvasToolExtension(SCHEMAS, async () => refused), {})).toEqual({ data: refused, isError: true });
    expect(await dispatch(canvasToolExtension(SCHEMAS, async () => ({ ok: true })), {})).toEqual({ data: { ok: true } });
  });

  it("a call that throws fails that call, not the run", async () => {
    const extension = canvasToolExtension(SCHEMAS, async () => { throw new Error("offline"); });
    expect(await dispatch(extension, {})).toEqual({ data: { ok: false, error: "offline" }, isError: true });
  });
});

it("regression: a session run's canvas call goes to the brief's route and names its run", async () => {
  const fetchJson = vi.fn<FetchJson>(async () => ({ status: 200, body: { ok: true, result: {} } }));
  const agent = { id: "manifest:content", name: "Content", runId: 7 };
  await createCanvasToolHttpClient({ fetchJson, path: "/api/elsewhere" }).call({ sessionId: "s1", agent, tool: "canvas.objects.update", args: {} });
  const [path, init] = fetchJson.mock.calls[0]!;
  expect(path).toBe("/api/elsewhere");
  expect(JSON.parse(init?.body as string).agent).toEqual(agent);
});
