import { expect, it, vi } from "vitest";
import { createMemoryLocalFirstStore, newLocalRecord, type EntityDestination } from "@builderforce/local-first";
import { freezeRunFeatures, type RunOutcomeLabel, type RunOutcomeRecordValue } from "@builderforce/agent-tools/run-delta/predict";
import { runOutcomeId } from "../runOutcomes/runOutcomeRecords";
import { recordSimilarRuns } from "./recordSimilarRuns";
import { predictedOf, readCardPredictions } from "./runDeltaPredictions";

vi.mock("vscode", () => ({ workspace: { workspaceFolders: [] }, l10n: { t: (message: string) => message } }));
vi.mock("../git/gitChanges", () => ({ refreshPendingChanges: () => undefined, detectPendingChanges: async () => ({ repos: [] }) }));

const HERE = "device";
const REPO = "https://example.test/repo.git";
const BEFORE = "2026-11-01T00:00:00.000Z";
const RUN_END = "2026-11-25T00:00:00.000Z";
const AFTER = "2026-11-26T00:00:00.000Z";
const FINAL_REVERT: RunOutcomeLabel = {
  kind: "reverted", status: "final", value: true, eventAt: BEFORE, windowEndsAt: BEFORE,
  computedAt: BEFORE, evidence: {}, labellerVersion: 1,
};
const BOUND: EntityDestination = { kind: "bound", platformInstance: "test", tenantId: "1", accountId: "member", projectId: "10" };
const delta = {
  value: { runId: "target", repository: REPO, chatId: 7, changeSetId: "changeset:target:checkout", repoKey: "checkout", projectId: 10 },
  local: { root: "/work" },
};

function row(runId: string, options: {
  destination?: EntityDestination; repoKey?: string; finalizedAt?: string; labels?: RunOutcomeLabel[]; deviceId?: string;
} = {}) {
  const finalizedAt = options.finalizedAt ?? BEFORE;
  return newLocalRecord<RunOutcomeRecordValue>({
    entityType: "run-outcome", id: runOutcomeId(runId, options.repoKey ?? "checkout"),
    deviceId: options.deviceId ?? HERE, destination: options.destination ?? BOUND, occurredAt: finalizedAt,
    payload: {
      kind: "run-outcome", runId, repository: REPO,
      features: freezeRunFeatures({ runId, repository: REPO, finalizedAt, entryPoint: "vscode", mode: "interactive" }),
      attribution: [], labels: options.labels ?? [FINAL_REVERT],
    },
  });
}

it("requires 50 distinct, scoped runs whose labels were final and known at run end", async () => {
  const store = createMemoryLocalFirstStore();
  await store.transact(async (tx) => {
    await tx.put(row("target", { finalizedAt: RUN_END, labels: [] }));
    for (let i = 0; i < 49; i++) await tx.put(row(`prior-${i}`));
    await tx.put(row("prior-0", { repoKey: "duplicate-checkout" }));
    await tx.put(row("other-project", { destination: { ...BOUND, projectId: "11" } }));
    await tx.put(row("not-yet-final", { labels: [{ ...FINAL_REVERT, computedAt: AFTER }] }));
    await tx.put(row("unrelated-negative", { labels: [{ ...FINAL_REVERT, kind: "ci-red-after-merge", value: false }] }));
    await tx.put(row("future-run", { finalizedAt: AFTER }));
  });
  expect(await recordSimilarRuns(store, HERE, delta)).toBe(false);

  await store.transact(async (tx) => { await tx.put(row("last-prior")); });
  expect(await recordSimilarRuns(store, HERE, { ...delta, value: { ...delta.value, projectId: 11 } })).toBe(false);
  expect(await recordSimilarRuns(store, HERE, delta)).toBe(true);
  expect(await recordSimilarRuns(store, HERE, delta)).toBe(false);
  const [recorded] = await readCardPredictions(store, { chatId: 7, runId: "target" });
  if (!recorded || recorded.kind !== "similar-runs-prediction") throw new Error("missing stored similarity prediction");
  expect(recorded.cohort).toHaveLength(50);
  expect(recorded.neighbors).toHaveLength(10);
  expect(predictedOf(recorded)).toEqual([expect.objectContaining({ status: "ok", value: 0, inputDigest: expect.stringMatching(/^[a-f0-9]{64}$/) })]);
  expect((await store.export()).events).toHaveLength(0);
});

it("keeps a signed-out checkout's similarity cohort on its owner device and checkout", async () => {
  const store = createMemoryLocalFirstStore();
  const destination = { kind: "unbound" } as const;
  const offline = { ...delta, value: { ...delta.value, projectId: undefined } };
  await store.transact(async (tx) => {
    await tx.put(row("target", { destination, finalizedAt: RUN_END, labels: [] }));
    for (let i = 0; i < 49; i++) await tx.put(row(`local-${i}`, { destination }));
    await tx.put(row("different-checkout", { destination, repoKey: "another-path" }));
    await tx.put(row("different-device", { destination, deviceId: "another-device" }));
  });
  expect(await recordSimilarRuns(store, HERE, offline)).toBe(false);
  await store.transact(async (tx) => { await tx.put(row("last-local", { destination })); });
  expect(await recordSimilarRuns(store, HERE, offline)).toBe(true);
});
