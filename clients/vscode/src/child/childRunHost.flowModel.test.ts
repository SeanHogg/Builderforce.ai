import { describe, expect, it, vi } from "vitest";
import type { RunLineage } from "@seanhogg/builderforce-brain-embedded";
import { createChildRunHost, type ChildRunHostDeps, type RunSpec } from "./childRunHost";
import type { ChildRuns } from "./childRuns";

const OWNER = { key: 7, rootChatId: 7, name: "Ada", depth: 0 };
const OWNER_SPEC = { chatId: 7, systemPrompt: "base", userTurn: "go", projectId: 3, chatMode: "work", autoApprove: false, model: "owner/model", modelStrict: true } as unknown as RunSpec;
const LINEAGE = { depth: 1, handle: "a1", label: "check it", agent: { name: "Reviewer" } } as unknown as RunLineage;
const REQ = { label: "check it", task: "review the change", role: "review" };

function host(sameModelReview?: ChildRunHostDeps["sameModelReview"], spec: RunSpec = OWNER_SPEC) {
  const start = vi.fn(async () => undefined);
  const deps: ChildRunHostDeps = {
    registry: {} as ChildRuns,
    specOf: (key) => (key === OWNER.key ? spec : undefined),
    start,
    wakeFailed: vi.fn(),
    isBusy: () => false,
    autoApproveOf: () => false,
    persistence: {} as ChildRunHostDeps["persistence"],
    announce: vi.fn(),
    ...(sameModelReview ? { sameModelReview } : {}),
  };
  return { childHost: createChildRunHost(deps), start };
}

describe("createChildRunHost — a child that fills an Agent Flow role", () => {
  it("regression: without a flow model the child keeps the owner's pick", async () => {
    const { childHost, start } = host();
    await childHost.startChild(42, LINEAGE, OWNER, { ...REQ, role: "code" });
    const spec = (start.mock.calls[0] as unknown as [RunSpec])[0];
    expect(spec).toMatchObject({ model: "owner/model", modelStrict: true });
    expect(spec.excludeModels).toBeUndefined();
  });

  it("runs on the model the person pinned for the role, strictly", async () => {
    const { childHost, start } = host();
    await childHost.startChild(42, LINEAGE, OWNER, { ...REQ, role: "code", flowModel: { selection: { mode: "model", model: "role/model" } } });
    expect((start.mock.calls[0] as unknown as [RunSpec])[0]).toMatchObject({ model: "role/model", modelStrict: true });
  });

  it("a distinct reviewer excludes the executor's model and is not pinned to the owner's (an inherited, non-strict owner pick)", async () => {
    const { childHost, start } = host(undefined, { ...OWNER_SPEC, modelStrict: false });
    await childHost.startChild(42, LINEAGE, OWNER, { ...REQ, flowModel: { excludeModels: ["pinned/executor"], excludeOwnerModel: true } });
    const spec = (start.mock.calls[0] as unknown as [RunSpec])[0];
    expect(spec.excludeModels).toEqual(["pinned/executor", "owner/model"]);
    expect(spec.model).toBeUndefined();
    expect(spec.modelStrict).toBeUndefined();
  });

  it("regression: the DEFAULT path (a flow model demanding a distinct review: excludeOwnerModel) still keeps the chat's STRICT pin, unexcluded, and tells once", async () => {
    const notified = vi.fn();
    const { childHost, start } = host(notified);
    await childHost.startChild(42, LINEAGE, OWNER, { ...REQ, flowModel: { excludeOwnerModel: true } });
    const spec = (start.mock.calls[0] as unknown as [RunSpec])[0];
    expect(spec).toMatchObject({ model: "owner/model", modelStrict: true });
    expect(spec.excludeModels ?? []).not.toContain("owner/model");
    expect(notified).toHaveBeenCalledWith("owner/model");
  });

  it("regression: a reviewer under the chat's STRICT pin and no flow plan keeps the pin (a person's choice) instead of silently dropping it", async () => {
    const notified = vi.fn();
    const { childHost, start } = host(notified);
    await childHost.startChild(42, LINEAGE, OWNER, REQ);
    const spec = (start.mock.calls[0] as unknown as [RunSpec])[0];
    expect(spec).toMatchObject({ model: "owner/model", modelStrict: true });
    expect(spec.excludeModels ?? []).not.toContain("owner/model");
    expect(notified).toHaveBeenCalledWith("owner/model");
  });
});
