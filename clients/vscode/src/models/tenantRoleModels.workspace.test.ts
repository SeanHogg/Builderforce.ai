import { afterEach, describe, expect, it, vi } from "vitest";
import type { OwnModelSpan } from "@builderforce/model-artifact";
import { tenantCatalogRows } from "@seanhogg/builderforce-local-inference";
import { decideTenantStageModel } from "./tenantRoleModels";
import { installTenantModelRows, type TenantModelRows } from "./tenantModelRows";
import { registeredModelsOf } from "./registeredModels";
import type { TenantRoutingEntry } from "./tenantRouting";
import { installEditorWorkspace } from "./workspaceModelOwner";
import { installOwnModelSpanPoster } from "../hostBfi/ownModelSpanSink";

const h = vi.hoisted(() => ({ log: vi.fn<(line: string) => void>() }));
vi.mock("../host/hostLog", () => ({ hostLog: h.log }));

/**
 * A local pick outlives a workspace switch, so a stage may be kept on a model another workspace owns.
 * Its route span is posted to the workspace in use, which must never read that model's name.
 */
const listing = (id: string) => ({ id, format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] });
/** This workspace's own listing: the routed model, and a second one a person may pick. */
const ROWS = tenantCatalogRows([listing("own1"), listing("own2")]);
const [BEST, SECOND] = ROWS.map((row) => row.ref) as [string, string];
const FOREIGN = "local/bfi/tenant-foreign1";
/** The workspace in use, its registered models, and a project of its own that has published none. */
const WORKSPACE = 7;
const REGISTERED = registeredModelsOf([{ slug: "support", projectId: 21, trainedModelRef: "models/support" }]);
const PROJECT = 12;
const ENTRIES: TenantRoutingEntry[] = [{ ref: BEST, artifactId: "own1", roles: ["code"], promoted: true, traceId: "a".repeat(32) }];

const uninstall: Array<() => void> = [];
afterEach(() => {
  for (const undo of uninstall.splice(0)) undo();
  h.log.mockClear();
});

/** The editor's own wiring (the default deps) over this workspace's installed rows and span poster. */
function editor() {
  const spans: OwnModelSpan[] = [];
  const models = ROWS.map((row) => ({ ref: row.ref, state: "ready" }));
  uninstall.push(
    installTenantModelRows({ rows: () => ROWS, localModels: () => models, routing: () => ENTRIES, registered: () => REGISTERED } as unknown as TenantModelRows),
    installEditorWorkspace({ tenantId: () => WORKSPACE, hasProject: (id) => id === PROJECT }),
    installOwnModelSpanPoster((span) => void spans.push(span)),
  );
  return { spans, report: h.log, decide: (current?: string) => decideTenantStageModel("code", current) };
}

describe("the route span of a stage kept on a tenant model", () => {
  it("regression: another workspace's model still runs, and is never named to this one", () => {
    const { spans, report, decide } = editor();
    for (let run = 0; run < 3; run++) expect(decide(FOREIGN)).toBe(FOREIGN);
    expect(spans).toEqual([]);
    // Logged once, without the model's id.
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]![0]).toMatch(/^\[own-model\] own_model\.route span not recorded: /);
    expect(report.mock.calls[0]![0]).not.toContain("foreign1");
    // The stage's next own decision is recorded.
    expect(decide()).toBe(BEST);
    expect(spans.map((span) => span.attributes["chosen"])).toEqual([BEST]);
  });

  it.each(["tenant_model:legal", "project_evermind:99", "evermind/project/8/12/v3", "evermind/models/legal"])(
    "regression: another workspace's %s, left in User settings by a switch, is never named to this one",
    (pin) => {
      const { spans, report, decide } = editor();
      expect(decide(pin)).toBe(pin);
      // Neither `chosen` nor `candidates`: no span at all.
      expect(spans).toEqual([]);
      expect(report).toHaveBeenCalledTimes(1);
      expect(report.mock.calls[0]![0]).not.toContain(pin);
      // The stage's next own decision is recorded.
      decide();
      expect(spans.map((span) => span.attributes["chosen"])).toEqual([BEST]);
    },
  );

  it.each(["tenant_model:support", `project_evermind:${PROJECT}`, "project_evermind:21", `evermind/project/${WORKSPACE}/12/v3`, "evermind/models/support", "anthropic/claude"])(
    "this workspace's own %s, and a pool model, are recorded as before",
    (pin) => {
      const { spans, report, decide } = editor();
      expect(decide(pin)).toBe(pin);
      expect(spans).toHaveLength(1);
      expect(spans[0]!.attributes).toMatchObject({ chosen: pin, candidates: `${pin},${BEST}` });
      expect(report).not.toHaveBeenCalled();
    },
  );

  it.each([SECOND, SECOND.replace("/bfi/", "/bfi-serve/")])("this workspace's own pick is recorded as before (%s)", (pick) => {
    const { spans, report, decide } = editor();
    expect(decide(pick)).toBe(pick);
    expect(spans).toHaveLength(1);
    expect(spans[0]!.attributes).toMatchObject({ chosen: pick, reason: "outranked", candidates: `${pick},${BEST}` });
    expect(report).not.toHaveBeenCalled();
  });
});
