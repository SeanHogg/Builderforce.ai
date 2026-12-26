/**
 * The machine store holds every workspace's downloaded models, and `bfi serve` serves them all: an
 * on-prem run may use one its host's workspace does not own. It serves as before, but its
 * `own_model.serve` span is posted only when the model is shown to belong to that workspace.
 *
 * The defaults are what runs here: the stored manifests' rows, the host's span poster and the
 * workspace it is linked to; only the engine and the gateway are stubbed.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ModelTransport } from "@builderforce/agent-run";
import { manifestFor, storeManifest } from "../../../packages/agent-tools/src/bfi-host/tenantManifest.testUtil.js";
import { AgentOrchestrator } from "../builderforce/orchestrator.js";
import { WorkflowTelemetryAdapter } from "../infra/orchestrator-ports-adapter.js";
import { telemetryService } from "../infra/workflow-telemetry.js";

const h = vi.hoisted(() => ({ warn: vi.fn() }));
vi.mock("../logger.js", async (original) => ({ ...(await original<typeof import("../logger.js")>()), logWarn: h.warn }));

import { NO_WORKSPACE_ID, onPremLocalFirstTransport } from "./onPremLocalFirst.js";

const OWNER = 7;
const OTHER = 8;
const TRACE = "a".repeat(32);

let dir = "";
const emitSpan = vi.spyOn(telemetryService, "emitSpan").mockImplementation(() => {});

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bf-onprem-ws-"));
  vi.stubEnv("BUILDERFORCE_BFI_MODEL_DIR", dir);
  const listing = { id: "art1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] };
  storeManifest(dir, { ...manifestFor(listing, { "model.gguf": "WEIGHT" }), tenantId: OWNER, traceId: TRACE });
  emitSpan.mockClear();
  h.warn.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  telemetryService.init({ projectRoot: dir });
  rmSync(dir, { recursive: true, force: true });
});

const link = (linkTenantId?: number) => telemetryService.init({ projectRoot: dir, ...(linkTenantId !== undefined ? { linkTenantId } : {}) });
const answering = (fail?: Error): ModelTransport => ({
  complete: async () => {
    if (fail) throw fail;
    return { content: "ok", usage: { inputTokens: 1, outputTokens: 1 } };
  },
});

/** One run's transport on the host's own defaults, `spanned` being the process's record of the models already posted. */
function run(spanned: Set<string>, fail?: Error, whileServing?: () => void) {
  const local: ModelTransport = { complete: async (request, signal) => { whileServing?.(); return answering(fail).complete(request, signal); } };
  const t = onPremLocalFirstTransport({
    gateway: answering(), local: () => local, endpoint: async () => ({ baseUrl: "http://127.0.0.1:1", token: "t" }), spanned,
  });
  return () => t.complete({ messages: [{ role: "user", content: "hi" }], model: "local/bfi/tenant-art1" });
}

describe("the on-prem serve span and the workspace the host is linked to", () => {
  it("posts the span of a model that workspace owns, once", async () => {
    link(OWNER);
    const serve = run(new Set());
    await serve();
    await serve();
    expect(emitSpan).toHaveBeenCalledTimes(1);
    expect(emitSpan.mock.calls[0]![0]).toMatchObject({ kind: "own_model.serve", traceId: TRACE, model: "local/bfi/tenant-art1" });
    expect(h.warn).not.toHaveBeenCalled();
  });

  it("regression: another workspace's model serves, but its span is withheld and logged once without an id", async () => {
    link(OTHER);
    const serve = run(new Set());
    expect((await serve()).content).toBe("ok");
    await serve();
    expect(emitSpan).not.toHaveBeenCalled();
    expect(h.warn.mock.calls).toEqual([["[on-prem] own_model.serve span not recorded: the model was downloaded in another workspace"]]);
  });

  it("regression: a failed serve of another workspace's model is not posted either", async () => {
    link(OTHER);
    expect((await run(new Set(), new Error("bad gguf"))()).content).toBe("ok");
    expect(emitSpan).not.toHaveBeenCalled();
  });

  it("regression: with no workspace known the span is withheld, and the model is not marked recorded", async () => {
    link();
    const spanned = new Set<string>();
    await run(spanned)();
    expect(emitSpan).not.toHaveBeenCalled();
    expect(spanned.size).toBe(0);
    link(OWNER);
    await run(spanned)();
    expect(emitSpan).toHaveBeenCalledTimes(1);
  });

  it("regression: an injected poster that names no workspace gets a span only for the one the host is linked to", async () => {
    link(OTHER);
    const postSpan = vi.fn();
    const t = onPremLocalFirstTransport({
      gateway: answering(), local: () => answering(), endpoint: async () => ({ baseUrl: "http://127.0.0.1:1", token: "t" }), spanned: new Set(), postSpan,
    });
    expect((await t.complete({ messages: [{ role: "user", content: "hi" }], model: "local/bfi/tenant-art1" })).content).toBe("ok");
    expect(postSpan).not.toHaveBeenCalled();
  });

  it.each([undefined, new Error("bad gguf")])("regression: a host linked to another workspace while the model serves posts nothing (error: %s)", async (fail) => {
    link(OWNER);
    const spanned = new Set<string>();
    await run(spanned, fail, () => link(OTHER))();
    expect(emitSpan).not.toHaveBeenCalled();
    expect(spanned.size).toBe(0);
    expect(h.warn.mock.calls).toContainEqual(["[on-prem] own_model.serve span not recorded: the model was downloaded in another workspace"]);
  });

  it("regression: a link with no workspace id says so, and how to fix it", async () => {
    link();
    await run(new Set())();
    expect(h.warn.mock.calls).toEqual([[`[on-prem] own_model.serve span not recorded: ${NO_WORKSPACE_ID}`]]);
    expect(NO_WORKSPACE_ID).toContain("builderforce connect");
  });

  it("the gateway's startup call links the poster to the host's workspace", () => {
    const orchestrator = new AgentOrchestrator();
    orchestrator.configure({ telemetry: new WorkflowTelemetryAdapter() });
    orchestrator.setProjectRoot(dir, "3", "https://api.example", "key", OWNER);
    expect(telemetryService.linkedWorkspace()).toEqual({ tenantId: OWNER });
  });
});
