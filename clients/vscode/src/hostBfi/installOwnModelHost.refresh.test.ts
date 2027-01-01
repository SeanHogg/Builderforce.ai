import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArtifactManifest, OwnModelSpan } from "@builderforce/model-artifact";
import { manifestFor, storeArtifact } from "../../../../packages/agent-tools/src/bfi-host/tenantManifest.testUtil";

/**
 * The tenant rows, the host runtime and the REAL file store wired as activation wires them
 * (`installOwnModelHost`): the store reads the rows' published answer back through its callbacks, so
 * only this arrangement shows whether a refresh is checked against the listing it just read. Only the
 * network (`transport`), the session events, `vscode` and the span transport are replaced.
 */
const h = vi.hoisted(() => ({
  artifacts: async (): Promise<unknown[]> => [],
  models: [] as unknown[],
  sessionChanged: [] as Array<() => void>,
  spans: [] as unknown[],
  /** The workspace selected now, and the one each span of `spans` was posted for. */
  tenantId: 1 as number | undefined,
  postedFor: [] as unknown[],
  fetchAuthed: vi.fn(),
}));

vi.mock("vscode", () => ({
  env: { appRoot: "/app" },
  l10n: { t: (text: string) => text },
  window: { showWarningMessage: vi.fn() },
  commands: { registerCommand: vi.fn(() => ({ dispose() {} })) },
}));
vi.mock("../bfApi/transport", () => ({
  authed: async (_secrets: unknown, route: string) => (route === "/api/models/artifacts" ? { artifacts: await h.artifacts() } : { models: h.models }),
  fetchAuthed: h.fetchAuthed,
}));
vi.mock("../bfApi/session", () => ({ onSessionChange: (listener: () => void) => void h.sessionChanged.push(listener), workspaceTenantId: () => h.tenantId }));
vi.mock("./ownModelSpanPoster", async () => ({
  installOwnModelSpanPoster: (await import("./ownModelSpanSink")).installOwnModelSpanPoster,
  currentSpanWorkspace: () => ({ tenantId: h.tenantId }),
  createOwnModelSpanPoster: () => (span: unknown, startedIn?: unknown) => {
    h.spans.push(span);
    h.postedFor.push(startedIn);
  },
}));

import { decideTenantStageModel } from "../models/tenantRoleModels";
import { installOwnModelHost } from "./installOwnModelHost";
import { tenantTracesOf } from "./tenantServeSpans";

const GGUF_FILES = { "model.gguf": "WEIGHT" };
const LORA_FILES = { "adapter_model.safetensors": "LORA", "adapter_config.json": '{"r":8}' };
const refOf = (id: string): string => `local/bfi/tenant-${id}`;

/** An artifact as the API lists it (promoted), its manifest describing `contents`. */
function listed(id: string, contents: Record<string, string>, adapterOf?: string) {
  const format = adapterOf ? "lora-adapter" : "gguf";
  const files = Object.entries(contents).map(([file, text]) => ({ path: file, bytes: text.length }));
  const manifest: ArtifactManifest = manifestFor({ id, format, files, ...(adapterOf ? { adapterOf } : {}) }, contents);
  return { id, format, architecture: "qwen3", promoted: true, manifest, ...(adapterOf ? { adapterOf } : {}) };
}

let dir = "";
let disposables: Array<{ dispose(): void }> = [];
const savedEnv = process.env.BFI_MODELS_DIR;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bf-own-host-"));
  process.env.BFI_MODELS_DIR = path.join(dir, "models");
  h.artifacts = async () => [];
  h.models = [];
  h.sessionChanged.length = 0;
  h.spans.length = 0;
  h.postedFor.length = 0;
  h.tenantId = 1;
  h.fetchAuthed.mockReset();
});
afterEach(() => {
  for (const d of disposables) d.dispose();
  disposables = [];
  if (savedEnv === undefined) delete process.env.BFI_MODELS_DIR;
  else process.env.BFI_MODELS_DIR = savedEnv;
  rmSync(dir, { recursive: true, force: true });
});

const installed = (id: string, contents: Record<string, string>, adapterOf?: string): void =>
  storeArtifact(path.join(dir, "models"), { id, format: adapterOf ? "lora-adapter" : "gguf", ...(adapterOf ? { adapterOf } : {}) }, contents);

/** Activate over the current listing and wait for the activation's own first refresh. */
async function activate() {
  const report = vi.fn();
  const context = { extensionPath: path.join(dir, "ext"), globalStorageUri: { fsPath: path.join(dir, "storage") }, secrets: {}, subscriptions: disposables };
  const bridge = { attach: vi.fn(() => () => undefined), receive: vi.fn(), fail: vi.fn() };
  const own = installOwnModelHost(context as never, bridge as never, report);
  // Joins the read in flight, so what follows is the FIRST answer's.
  await own.tenantModels.rows.refresh();
  const states = () => Object.fromEntries(own.tenantModels.rows.localModels().map((m) => [m.ref, m.state]));
  return { own, bridge, report, states, rows: own.tenantModels.rows };
}

describe("the activated host — a refresh is checked against its own listing", () => {
  it("regression: the FIRST refresh reports an installed GGUF ready, and its promoted model takes the role at once", async () => {
    installed("art1", GGUF_FILES);
    h.artifacts = async () => [listed("art1", GGUF_FILES)];
    h.models = [{ name: "Bot", artifactId: "art1", roles: ["code"] }];
    const { states, report, bridge } = await activate();
    expect(states()).toEqual({ [refOf("art1")]: "ready" });
    expect(decideTenantStageModel("code", undefined)).toBe(refOf("art1"));
    // The old arrangement reported `unknown_model` here: the store had not been told of the row yet.
    expect(report).not.toHaveBeenCalledWith(expect.stringContaining("store unreadable"));
    await vi.waitFor(() => expect(bridge.attach).toHaveBeenCalledTimes(1));
  });

  it("regression: an artifact listed after the first refresh is ready in the refresh that lists it", async () => {
    installed("art1", GGUF_FILES);
    installed("art2", GGUF_FILES);
    h.artifacts = async () => [listed("art1", GGUF_FILES)];
    const { rows, states } = await activate();
    h.artifacts = async () => [listed("art2", GGUF_FILES), listed("art1", GGUF_FILES)];
    await rows.refresh(true);
    expect(states()).toEqual({ [refOf("art2")]: "ready", [refOf("art1")]: "ready" });
  });

  it("regression: an adapter and its base arriving in one listing are both ready; without the base's files the adapter is not", async () => {
    installed("base1", GGUF_FILES);
    installed("lora1", LORA_FILES, "base1");
    installed("lora2", LORA_FILES, "base2");
    h.artifacts = async () => [listed("lora1", LORA_FILES, "base1"), listed("base1", GGUF_FILES), listed("lora2", LORA_FILES, "base2"), listed("base2", GGUF_FILES)];
    const { states } = await activate();
    expect(states()).toEqual({
      [refOf("lora1")]: "ready",
      [refOf("base1")]: "ready",
      [refOf("lora2")]: "downloadable",
      [refOf("base2")]: "downloadable",
    });
  });

  it("regression: a changed manifest is checked in the refresh that brings it, both ways", async () => {
    installed("art1", GGUF_FILES);
    h.artifacts = async () => [listed("art1", GGUF_FILES)];
    const { rows, states } = await activate();
    expect(states()[refOf("art1")]).toBe("ready");
    h.artifacts = async () => [listed("art1", { "model.gguf": "CHANGE" })];
    await rows.refresh(true);
    expect(states()[refOf("art1")]).toBe("downloadable");
    h.artifacts = async () => [listed("art1", GGUF_FILES)];
    await rows.refresh(true);
    expect(states()[refOf("art1")]).toBe("ready");
  });

  it("regression: an installed artifact whose listed manifest names another id is reported and not ready, nor is an adapter over it", async () => {
    installed("art1", GGUF_FILES);
    installed("lora1", LORA_FILES, "art1");
    const art1 = listed("art1", GGUF_FILES);
    h.artifacts = async () => [{ ...art1, manifest: { ...art1.manifest, id: "other" } }, listed("lora1", LORA_FILES, "art1")];
    const { own, rows, states, report } = await activate();
    expect(states()).toEqual({ [refOf("art1")]: "downloadable", [refOf("lora1")]: "downloadable" });
    expect(report).toHaveBeenCalledWith(expect.stringContaining("tenant model art1: its listed manifest names artifact other"));
    // The published answer refuses it too, not only the refresh.
    expect(await own.hostBfi.store.status(refOf("art1"))).toBe("absent");
    h.artifacts = async () => [art1, listed("lora1", LORA_FILES, "art1")];
    await rows.refresh(true);
    expect(states()).toEqual({ [refOf("art1")]: "ready", [refOf("lora1")]: "ready" });
  });

  it("regression: a workspace switch during a refresh cannot publish the old workspace's answer", async () => {
    installed("old1", GGUF_FILES);
    installed("new1", GGUF_FILES);
    const { rows, states } = await activate();
    let release!: (artifacts: unknown[]) => void;
    h.artifacts = () => new Promise((resolve) => { release = resolve; });
    const stale = rows.refresh(true);
    h.artifacts = async () => [listed("new1", GGUF_FILES)];
    for (const changed of h.sessionChanged) changed();
    await vi.waitFor(() => expect(states()).toEqual({ [refOf("new1")]: "ready" }));
    release([listed("old1", GGUF_FILES)]);
    expect(await stale).toBe(false);
    expect(states()).toEqual({ [refOf("new1")]: "ready" });
  });
});

describe("the activated host — a download's spans belong to the workspace it started in", { timeout: 30_000 }, () => {
  /** Start a download in workspace 1, switch to `to` while its bytes are on the way, then settle them. */
  async function downloadAcrossSwitch(to: number | undefined, settle: (gate: { resolve(r: Response): void; reject(e: Error): void }) => void) {
    h.artifacts = async () => [listed("art1", GGUF_FILES)];
    let gate!: { resolve(r: Response): void; reject(e: Error): void };
    h.fetchAuthed.mockImplementation(() => new Promise<Response>((resolve, reject) => { gate = { resolve, reject }; }));
    const { own } = await activate();
    const download = own.hostBfi.store.download(refOf("art1")).catch((e: unknown) => e);
    await vi.waitFor(() => expect(h.fetchAuthed).toHaveBeenCalledTimes(1), { timeout: 10_000 });
    h.tenantId = to;
    h.artifacts = async () => [];
    for (const changed of h.sessionChanged) changed();
    settle(gate);
    await download;
    return (h.spans as OwnModelSpan[]).map((span, i) => [span.kind, span.error !== undefined, h.postedFor[i]]);
  }

  it("regression: a download that finishes after a switch posts both its spans for the old workspace", async () => {
    const posted = await downloadAcrossSwitch(2, (gate) => gate.resolve(new Response("WEIGHT", { headers: { "content-length": "6" } })));
    expect(posted).toEqual([["own_model.download", false, { tenantId: 1 }], ["own_model.serve", false, { tenantId: 1 }]]);
  });

  it("regression: so does one that fails after the switch, or after a sign-out", async () => {
    const failed = [["own_model.download", true, { tenantId: 1 }], ["own_model.serve", true, { tenantId: 1 }]];
    expect(await downloadAcrossSwitch(undefined, (gate) => gate.reject(new Error("HTTP 503")))).toEqual(failed);
  });
});

describe("the activated host — one generated trace per session", () => {
  it("regression: download, serve and route of a legacy artifact share it, and the next session gets its own", async () => {
    h.artifacts = async () => [listed("legacy", GGUF_FILES)];
    h.models = [{ name: "Bot", artifactId: "legacy", roles: ["code"] }];
    h.fetchAuthed.mockImplementation(async () => new Response("WEIGHT", { headers: { "content-length": "6" } }));
    const { own, rows } = await activate();
    const spansOf = (kind: string) => (h.spans as OwnModelSpan[]).filter((span) => span.kind === kind).map((span) => span.traceId);

    await own.hostBfi.store.download(refOf("legacy"));
    await rows.refreshAfterChange();
    expect(decideTenantStageModel("code", undefined)).toBe(refOf("legacy"));
    const first = tenantTracesOf(rows.rows())["legacy"]!;
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(spansOf("own_model.download")).toEqual([first]);
    expect(spansOf("own_model.serve")).toEqual([first]);
    expect(spansOf("own_model.route")).toEqual([first]);

    for (const changed of h.sessionChanged) changed();
    await rows.refresh();
    expect(decideTenantStageModel("code", undefined)).toBe(refOf("legacy"));
    const second = tenantTracesOf(rows.rows())["legacy"]!;
    expect(second).not.toBe(first);
    // The same choice in a new session is a new journey: it is recorded, on that session's trace.
    expect(spansOf("own_model.route")).toEqual([first, second]);
  });
});
