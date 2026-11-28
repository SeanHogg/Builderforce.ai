import { destinationKey, scanByIndex, type LocalFirstStore } from "@builderforce/local-first";
import {
  isRunOutcomeRecordValue, similarRuns, type RunOutcomeLabel, type RunOutcomeRecordValue,
} from "@builderforce/run-delta/predict";
import { RUN_OUTCOMES_BY_REPOSITORY, runOutcomeId, runOutcomeIdOfChangeSet } from "../runOutcomes/runOutcomeRecords";
import { changeSetRepoKey } from "../run/runChangeSets";
import { sha, type RunDeltaRecordValue } from "./runDeltaRecords";
import { storeRunPrediction } from "./runDeltaPredictions";

const atOrBefore = (value: string, cutoff: number): boolean => Date.parse(value) <= cutoff;

function knownFinalLabels(labels: readonly RunOutcomeLabel[], cutoff: number): RunOutcomeLabel[] {
  return labels.filter((label) => label.status === "final"
    && label.value !== null
    && atOrBefore(label.computedAt, cutoff)
    && (!label.eventAt || atOrBefore(label.eventAt, cutoff))
    && (!label.windowEndsAt || atOrBefore(label.windowEndsAt, cutoff)));
}

/** Build one device-local prediction from the frozen outcomes visible at this run's end. */
export async function recordSimilarRuns(store: LocalFirstStore, deviceId: string, { value, local }: {
  value: Pick<RunDeltaRecordValue, "runId" | "repository" | "changeSetId" | "repoKey" | "projectId" | "chatId">;
  local: { root: string };
}): Promise<boolean> {
  const repoKey = changeSetRepoKey({ id: value.changeSetId, repoKey: value.repoKey });
  const outcomeId = runOutcomeIdOfChangeSet(value.changeSetId, value);
  const input = await store.read(async (tx) => {
    const current = await tx.get<RunOutcomeRecordValue>("run-outcome", outcomeId);
    if (!current || current.deletedAt || !isRunOutcomeRecordValue(current.payload)) return undefined;
    if (current.destination.kind === "unbound" && value.projectId !== undefined) return undefined;

    const { features } = current.payload;
    const cutoff = Date.parse(features.finalizedAt);
    const scope = destinationKey(current.destination);
    const byRun = new Map<string, { id: string; features: RunOutcomeRecordValue["features"]; labels: RunOutcomeLabel[] }>();
    await scanByIndex(tx, RUN_OUTCOMES_BY_REPOSITORY, value.repository, (row) => {
      if (row.deletedAt || !isRunOutcomeRecordValue(row.payload) || destinationKey(row.destination) !== scope) return;
      const prior = row.payload.features;
      if (prior.runId === features.runId || prior.schemaVersion !== features.schemaVersion || !(Date.parse(prior.finalizedAt) < cutoff)) return;
      if (row.destination.kind === "unbound" &&
          (row.provenance?.deviceId !== deviceId || row.provenance.source !== "local" || row.id !== runOutcomeId(prior.runId, repoKey))) return;
      const labels = knownFinalLabels(row.payload.labels, cutoff);
      if (!labels.length) return;
      const existing = byRun.get(prior.runId);
      if (!existing || row.id < existing.id) byRun.set(prior.runId, { id: row.id, features: prior, labels });
    });
    const candidates = [...byRun.values()];
    candidates.sort((a, b) => a.features.runId < b.features.runId ? -1 : a.features.runId > b.features.runId ? 1 : 0);
    return { features, candidates };
  });
  if (!input) return false;

  const result = similarRuns(input.candidates, input.features);
  if (result.prediction.status !== "ok") return false;
  const cohort = input.candidates.map(({ features, labels }) => ({
    runId: features.runId,
    featureDigest: features.digest,
    labelsDigest: sha(JSON.stringify(labels.map(({ kind, value, computedAt, eventAt, windowEndsAt }) => (
      [kind, value, computedAt, eventAt, windowEndsAt]
    )).sort((a, b) => String(a[0]).localeCompare(String(b[0]))))),
  }));
  return storeRunPrediction(store, deviceId, {
    kind: "similar-runs-prediction", runId: value.runId, chatId: value.chatId, repository: value.repository,
    changeSetId: value.changeSetId, root: local.root, at: input.features.finalizedAt,
    prediction: { ...result.prediction, inputDigest: sha(JSON.stringify([input.features.digest, cohort])) },
    cohort,
    neighbors: result.similar.map(({ runId }) => runId),
  });
}
