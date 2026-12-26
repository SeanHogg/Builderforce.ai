import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stepRow } from "@builderforce/agent-loop";
import type { EntityDestination } from "@builderforce/local-first";
import { tenantCatalogRows } from "@seanhogg/builderforce-local-inference";
import { NO_REGISTERED_MODELS } from "../models/registeredModels";
import { installTenantModelRows, type TenantModelRows } from "../models/tenantModelRows";
import { installEditorWorkspace } from "../models/workspaceModelOwner";
import { messageForWorkspace } from "./messageForWorkspace";

const HERE: EntityDestination = { kind: "bound", platformInstance: "https://api.example.test", tenantId: "8" };
const ROWS = tenantCatalogRows([{ id: "own1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] }]);
const OWN = "local/bfi/tenant-own1";
const FOREIGN = "local/bfi/tenant-foreign1";
const SERVED = "local/bfi-serve/tenant/foreign1";

const undo: Array<() => void> = [];
beforeEach(() => {
  undo.push(
    installTenantModelRows({ rows: () => ROWS, registered: () => NO_REGISTERED_MODELS, readFor: () => 8 } as unknown as TenantModelRows),
    installEditorWorkspace({ tenantId: () => 8, hasProject: () => false }),
  );
});
afterEach(() => { for (const off of undo.splice(0)) off(); });

const message = (metadata: string | null, content = "hi") => ({ chatId: 1, eventKey: "k", message: { role: "assistant", content, metadata } });
/** What the account is told of `metadata`, parsed. */
const told = (metadata: unknown, destination = HERE) =>
  JSON.parse((messageForWorkspace(message(JSON.stringify(metadata)), destination) as ReturnType<typeof message>).message.metadata!);
const step = (label: string, args: unknown, result: unknown = null, category = "message") =>
  JSON.parse(stepRow({ category, label, args, result, ts: "2026-01-01T00:00:00.000Z" }, "run1").metadata);

describe("messageForWorkspace", () => {
  it("regression: a reply's provenance never names another workspace's model, nor the trace that leads to it", () => {
    expect(told({ midTurn: true, provenance: { model: SERVED, account: "own", requestedModel: "project_evermind:99", traceId: "t1" } }))
      .toEqual({ midTurn: true, provenance: { model: "local/bfi-serve/unknown", account: "own", requestedModel: "auto" } });
    // Asked for, though another model answered.
    expect(told({ provenance: { model: "anthropic/claude", requestedModel: FOREIGN, traceId: "t1" } }).provenance).toEqual({ model: "anthropic/claude", requestedModel: "local/bfi/unknown" });
  });

  it("regression: an llm.complete step's model, request, candidates and failovers are screened one by one", () => {
    const args = {
      model: FOREIGN, requestedModel: OWN, step: 2, role: "code", account: "own", maxTokens: 100, traceId: "t1",
      candidates: `${FOREIGN} > tenant_model:legal > ${OWN} > openai/gpt`,
      failovers: `${FOREIGN}:503 overloaded, evermind/project/9/4/v2:404 missing, openai/gpt:429 rate`,
    };
    const row = told(step("llm.complete", args, null, "llm"));
    expect(row.args).toEqual({
      model: "local/bfi/unknown", requestedModel: OWN, step: 2, role: "code", account: "own", maxTokens: 100,
      candidates: `local/bfi/unknown > auto > ${OWN} > openai/gpt`,
      failovers: "local/bfi/unknown:503 overloaded, auto:404 missing, openai/gpt:429 rate",
    });
    expect(row).toMatchObject({ kind: "step", runId: "run1", label: "llm.complete" });
  });

  it("regression: the steps that tell of a swap, a fallback or a stop are screened in their arguments and their sentence", () => {
    const rows = [
      step("llm.local_fallback", { from: FOREIGN, to: "gateway", attempts: [{ target: SERVED, detail: "model tenant/foreign1 not found" }] }, `${FOREIGN} did not answer.`),
      step("llm.model_downgrade", { requestedModel: "tenant_model:legal", model: "openai/gpt" }, "Asked for tenant_model:legal."),
      step("agent.stopped", { model: FOREIGN }, `Stopped while ${FOREIGN} was answering.`),
      step("run.child_settled", { model: "evermind/project/9/4/v2" }),
    ];
    for (const row of rows) expect(JSON.stringify(told(row))).not.toMatch(/foreign1|legal|project\/9/);
    expect(told(rows[2]).result).toBe("Stopped while local/bfi/unknown was answering.");
  });

  it("the account's own model, a provider's and a catalog one are named, and the row is the same object", () => {
    for (const metadata of [{ provenance: { model: OWN, traceId: "t1" } }, step("llm.complete", { model: OWN, traceId: "t1" }), { provenance: { model: "local/ollama/evermind:latest" } }]) {
      const row = message(JSON.stringify(metadata));
      expect(messageForWorkspace(row, HERE)).toBe(row);
    }
  });

  it("regression: what cannot be decided goes up unnamed, because a message never waits", () => {
    expect(told({ provenance: { model: OWN } }, { ...HERE, tenantId: "7" })).toEqual({ provenance: { model: "local/bfi/unknown" } });
    expect("undecided" in messageForWorkspace).toBe(false);
  });

  it("leaves what the person and the tools wrote alone", () => {
    const said = `${FOREIGN} is slow`;
    const rows = [
      message(null, said),
      message(JSON.stringify(step("read_file", { path: "a", text: said }, said, "tool"))),
      message(JSON.stringify(step("agent.message", {}, said))),
      message(JSON.stringify({ modelText: said })),
    ];
    for (const row of rows) expect(messageForWorkspace(row, HERE)).toBe(row);
  });

  it("regression: metadata that cannot be read and may name a model is left out, and nothing throws", () => {
    expect(messageForWorkspace(message(`{"provenance":{"model":"${FOREIGN}"`), HERE)).toEqual(message(null));
    const plain = message("plain text");
    expect(messageForWorkspace(plain, HERE)).toBe(plain);
    for (const payload of [null, undefined, 3, { message: null }, { message: { metadata: 4 } }]) expect(messageForWorkspace(payload, HERE)).toBe(payload);
  });
});
