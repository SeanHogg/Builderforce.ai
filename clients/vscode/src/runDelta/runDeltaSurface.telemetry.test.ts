import { describe, expect, it, vi } from "vitest";
import { handleRunDeltaRequest, type RunDeltaSurfaceDeps } from "./runDeltaSurface";

describe("run delta interaction events", () => {
  it("counts opening and resolving a card without including any caller-supplied content", async () => {
    const emitProductEvent = vi.fn();
    const deps = { emitProductEvent, openFile: vi.fn(), respond: vi.fn() };
    const payload = { path: "/private/repository", text: "private draft" };
    await handleRunDeltaRequest("run-delta/card-opened", payload, deps);
    await handleRunDeltaRequest("run-delta/resolve", payload, deps);
    expect(emitProductEvent.mock.calls).toEqual([
      ["delta.card_opened", { surface: "vscode" }],
      ["delta.finding_action", { surface: "vscode", action: "resolve" }],
    ]);
  });

  it("counts open code only after the host successfully opens the confined file", async () => {
    const openRunDeltaFile = vi.fn<NonNullable<NonNullable<RunDeltaSurfaceDeps["runHost"]>["openRunDeltaFile"]>>();
    const emitProductEvent = vi.fn();
    const openFile = vi.fn(async () => {});
    const deps = { runHost: { openRunDeltaFile }, openFile, emitProductEvent, respond: vi.fn() };
    const request = { runId: "r1", path: "src/main.ts" };
    await handleRunDeltaRequest("run-delta/open", request, deps);
    expect(emitProductEvent).not.toHaveBeenCalled();

    openRunDeltaFile.mockResolvedValue("/repo/src/main.ts");
    await handleRunDeltaRequest("run-delta/open", request, deps);
    expect(openFile).toHaveBeenCalledWith("/repo/src/main.ts", undefined);
    expect(emitProductEvent.mock.calls).toEqual([
      ["delta.finding_action", { surface: "vscode", action: "open_code" }],
    ]);
  });
});
