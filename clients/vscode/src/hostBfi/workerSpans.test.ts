import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { storedTenantRowsReader } from "@builderforce/agent-tools/node-bfi-host";
import { manifestFor, storeManifest } from "../../../../packages/agent-tools/src/bfi-host/tenantManifest.testUtil";
import { HOST_BFI_REPORT_FRAME, HOST_BFI_TRACES_FRAME, type HostBfiReportFrame, type HostBfiSpanFrame } from "./protocol";
import type { ChatEngine } from "./tenantServeSpans";
import { createWorkerSpans } from "./workerSpans";

/**
 * The worker's rows are every manifest in the MACHINE store, whichever workspace downloaded it, and a
 * local pick survives a workspace switch: a decode may run another workspace's model. Its span names
 * that workspace's artifact and trace, so it is not recorded in the one in use.
 */
const OWNER = 7;
const OTHER = 8;
const TRACE = "a".repeat(32);

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bf-wspans-"));
  const listing = { id: "art1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] };
  storeManifest(dir, { ...manifestFor(listing, { "model.gguf": "WEIGHT" }), tenantId: OWNER, traceId: TRACE });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const engine: ChatEngine = {
  async chatCompletions() {
    return (async function* () {
      yield { choices: [{ delta: { content: "hi" } }] };
    })();
  },
};

/** The worker over the store in `dir`, spawned while `tenantId` was in use. */
function worker(tenantId: number | undefined) {
  const frames: HostBfiSpanFrame[] = [];
  const report = vi.fn();
  const spans = createWorkerSpans({ workspace: { tenantId } }, (frame) => void frames.push(frame as HostBfiSpanFrame), report);
  const rows = storedTenantRowsReader(dir);
  const wrapped = spans.wrap(engine, (ref) => rows().find((row) => row.ref === ref));
  return {
    report,
    posted: () => frames.map((frame) => [frame.span.traceId, frame.workspace?.tenantId]),
    use: (next: number) => expect(spans.receive({ type: HOST_BFI_TRACES_FRAME, tenantTraces: {}, workspace: { tenantId: next } })).toBe(true),
    async decode() {
      const chunks: unknown[] = [];
      for await (const chunk of await wrapped.chatCompletions({ model: "tenant-art1" })) chunks.push(chunk);
      expect(chunks).toHaveLength(1);
    },
  };
}

describe("createWorkerSpans", () => {
  it("posts the first decode once, for the workspace that owns the model", async () => {
    const w = worker(OWNER);
    await w.decode();
    await w.decode();
    expect(w.posted()).toEqual([[TRACE, OWNER]]);
    expect(w.report).not.toHaveBeenCalled();
  });

  it("regression: another workspace's downloaded model runs, but its span is withheld, logged once and without an id", async () => {
    const w = worker(OTHER);
    await w.decode();
    await w.decode();
    expect(w.posted()).toEqual([]);
    expect(w.report.mock.calls).toEqual([["[own-model] own_model.serve span not recorded: the model was downloaded in another workspace"]]);
    // Back in its own workspace, the first decode there is still to be recorded.
    w.use(OWNER);
    await w.decode();
    expect(w.posted()).toEqual([[TRACE, OWNER]]);
  });

  it("regression: a decode before the workspace is known does not use up the first one", async () => {
    const w = worker(undefined);
    await w.decode();
    w.use(OWNER);
    await w.decode();
    await w.decode();
    // The first is the host's to refuse and report (`ownModelSpanPoster.ts`); the second is recorded.
    expect(w.posted()).toEqual([[TRACE, undefined], [TRACE, OWNER]]);
  });

  it("regression: decodes with no workspace known are handed over once per model, not every time", async () => {
    const w = worker(undefined);
    for (let i = 0; i < 3; i++) await w.decode();
    expect(w.posted()).toEqual([[TRACE, undefined]]);
  });

  it("regression: the withheld line leaves the worker as a frame, not on its console", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const frames: Array<HostBfiSpanFrame | HostBfiReportFrame> = [];
    const rows = storedTenantRowsReader(dir);
    const wrapped = createWorkerSpans({ workspace: { tenantId: OTHER } }, (frame) => void frames.push(frame)).wrap(engine, (ref) => rows().find((row) => row.ref === ref));
    for await (const _ of await wrapped.chatCompletions({ model: "tenant-art1" })) void _;
    expect(frames).toEqual([{ type: HOST_BFI_REPORT_FRAME, line: "[own-model] own_model.serve span not recorded: the model was downloaded in another workspace" }]);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
