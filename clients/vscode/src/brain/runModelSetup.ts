/**
 * The model side of a host run, assembled ONCE per run: the run's model choice, its
 * transport, who may answer when the model fails (PRD 51 D3 — `runFailover.ts`) and the
 * request fields those decide. Split out of `brainRunHost.ts`, which owns the run's
 * lifecycle and not its model.
 *
 * A model move the person is told about (a Hybrid pick that failed, a failover to their
 * own list) is announced to THIS chat's panel as a one-line notice; one they are NOT told
 * about (`notify: false` — the gateway pool's own failover) is recorded on the run's trace,
 * never shown. A sub-agent's stream stays silent: its parent run already told the person.
 */
import {
  gatewayModelWindows,
  modelFailoverStep,
  noteRunStep,
  type ModelFallbackEvent,
} from "@seanhogg/builderforce-brain-embedded";
import type { RunSpec } from "../child/childRunHost";
import { fallbackDetail } from "../models/modelFallbackDetail";
import type { BrainRunHostPorts } from "./brainRunHostContract";
import type { RunHostMessage } from "./brainRunHostProtocol";
import { readFailoverBounded } from "./boundedFailoverRead";
import { hostFailoverPolicy, runFailoverPolicy, runPickFallback } from "./runFailover";

/** The stream's `onFallback`: shown to the panel, or (notify false) recorded on the run's trace. */
export function hostFallbackReporter(key: number, broadcast: (message: RunHostMessage) => void): (event: ModelFallbackEvent) => void {
  return (event) => {
    const reason = fallbackDetail(event);
    if (event.notify === false) return void noteRunStep(key, modelFailoverStep({ ...event, reason }));
    broadcast({ type: "run.modelFallback", chatId: key, from: event.from, reason, ...(event.to ? { to: event.to } : {}), ...(event.code ? { code: event.code } : {}) });
  };
}

export async function setupRunModel(
  ports: BrainRunHostPorts,
  p: RunSpec,
  key: number,
  chatId: number,
  projectId: number | undefined,
  broadcast: (message: RunHostMessage) => void,
  /** A sub-agent's spawn index, the host's ONE numbering (`hostEventSeam.ts`): handed to its stream. Undefined for an owner. */
  spawnIndex?: number,
) {
  // THE run's model choice, decided ONCE here (the panel posted its raw pick and the persona's model as data): the request and
  // the transport both take this one choice. A sub-agent keeps the pick its owner handed it (`modelForChildRun`).
  // The failover read starts WITH the choice (not after it) and is bounded, so a slow read never holds a run.
  const failoverRead = readFailoverBounded(
    ports.failoverSettings ? () => ports.failoverSettings!() : undefined,
    ports.lastFailoverSettings ? () => ports.lastFailoverSettings!() : undefined,
  );
  const choice = !p.child ? await ports.modelChoice?.(p.personaModel) : undefined;
  const pick: { model?: string; modelStrict?: boolean; routingMode?: "auto" | "byo_pool" } = choice ?? p;
  const surface = p.modelSurface ?? null;
  const failoverSettings = await failoverRead;
  // The transport asks the SAME policy per call (`createHostModelStream({ failoverPolicy })`), so a pick that
  // fails stops, falls to the person's list, or fails over silently exactly as the run's own fallback decides.
  const hostPolicy = hostFailoverPolicy(surface, failoverSettings);
  // A sub-agent's stream is handed its spawn index, the same one its event seam reads; an owner's call is as it always was.
  const transport = await (spawnIndex === undefined
    ? ports.stream(p.child ? undefined : hostFallbackReporter(key, broadcast), choice, hostPolicy)
    : ports.stream(undefined, choice, hostPolicy, { child: spawnIndex }));
  const failoverPolicy = runFailoverPolicy(pick, surface, failoverSettings);
  const usage = { chatId, runKey: key, ...(p.chatMode ? { mode: p.chatMode } : {}) };
  const stream = ports.recordUsage?.(transport, usage) ?? transport;
  const onDeviceTasks = ports.onDeviceTasksFor?.({ chatId, runKey: key }) ?? ports.onDeviceTasks;
  const settings = await ports.runSettings?.(projectId);
  const pickFallbackModel = runPickFallback(failoverPolicy, pick, surface);
  return {
    pick,
    usage,
    stream,
    settings,
    /** The `startRun` fields the model choice decides. */
    requestFields: {
      ...(pick.model ? { model: pick.model } : {}),
      ...(pick.modelStrict != null ? { modelStrict: pick.modelStrict } : {}),
      ...(pick.routingMode ? { routingMode: pick.routingMode } : {}),
      // Who may answer when the model fails: the funding policy, never a silent other model.
      ...(pickFallbackModel ? { pickFallbackModel } : {}),
      // The surface's connected-account windows and the live on-device runtimes: a
      // failover onto a smaller model (cloud or local) is packed for it.
      windowSources: {
        cloud: gatewayModelWindows(surface),
        ...(ports.localProbes ? { probes: ports.localProbes } : {}),
        ...(ports.localModels ? { models: ports.localModels } : {}),
      },
      // Summaries (the fold, the hand-off note) try `bfi serve` / the local engines first (PRD 42 · C2).
      ...(onDeviceTasks ? { onDeviceTasks } : {}),
    },
  };
}
