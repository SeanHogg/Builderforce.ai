/**
 * The run delta, assembled for the editor's host-owned runs (`brainRunHostPorts.ts`): what a run start hands the change set's
 * baseline (pre-images, the stat hint, the workspace folders), the `onFinalized` hook that starts the delta once the run has
 * settled, the finalize gate an autonomous run's terminal status waits on (`hold`, `runHoldGate.ts`, PRD 41 §12.5), the card
 * relay the chat panels attach to, and the `run-delta/get` read.
 *
 * The editor adapters (`runDeltaHost.ts` — knowledge store, folder SQLite) are loaded LAZILY, on the first run start: the run
 * host must not pull the knowledge host's module graph in at construction.
 */

import type { LocalFirstStore } from "@builderforce/local-first";
import type { RunDeltaCardPayload, RunDeltaSummary } from "@builderforce/agent-tools/run-delta";
import { getRunSnapshot } from "@seanhogg/builderforce-brain-embedded";
import type * as vscode from "vscode";
import type { RunHostMessage, RunSink } from "../brain/brainRunHostProtocol";
import { hostLog } from "../host/hostLog";
import { recordLocalAuditGate } from "../audit/localAuditGate";
import type { RunHold } from "../run/runRecovery";
import type { BaselineCaptureOptions } from "../run/runChangeBaseline";
import type { FinalizedRunChangeSets } from "../run/runChangeSets";
import type { LocalChangeSetValue } from "../run/runChangeSets";
import { RUN_DELTA_BUDGET_MS, startRunDelta } from "./finalizeRunDelta";
import { isDesignOnlyChangeSet } from "./designOnly";
import { runDeltaFile, type OpenCodeRequest } from "./openCode";
import { createRunDeltaProgress, lastReplySince } from "./runDeltaProgress";
import { readRunDeltas } from "./runDeltaRecords";
import { readRunDeltaHistory } from "./runDeltaHistory";
import { createRunHoldGate, type RunHoldGate } from "./runHoldGate";
import { withHolds } from "./runHoldState";
import type { RunEndDeps } from "./atRunEnd";
import { readCardPredictions, withPredicted, type PredictedCard } from "./runDeltaPredictions";
import type { StoredRunDelta } from "./runDeltaRecords";
import type { Prediction } from "@builderforce/agent-tools/run-delta/predict";
import { messageOf } from "../shared/messageOf";
import { hostCodeSizeAtRun } from "./codeSizeHost";
import { withCodeSize } from "./codeSizeCard";

type DeltaHost = typeof import("./runDeltaHost");

/** From hand-off, the gate waits the delta's own budget plus this: the lazy host load and the record's store. */
export const HANDOFF_GRACE_MS = 5_000;
/** From the run's settle until its change set hands off: finalization's own ceiling (git status, fingerprints, records). */
export const FINALIZE_CEILING_MS = 120_000;

export interface EditorRunDelta {
  /**
   * The finalize gate: `expect` an autonomous run the host owns as it starts; the run lifecycle's `beforeTerminal` waits
   * for its delta, and the start awaits the `verdict`, then `whenJournaled`. The change set's paths below tell it when the
   * delta was handed off and when it settled (or will never come). `journaled` is the lifecycle's word that the run's
   * terminal status (or hold) is written: a hold re-posts the run's cards, now with Release. `forget`: the start threw.
   */
  hold: Pick<RunHoldGate, "expect" | "beforeTerminal" | "verdict" | "forget"> & {
    journaled(run: { runId: string; hold?: RunHold }): void;
    /** Resolves true once the run's terminal write landed (or it was never tracked), false when `ms` ran out first. */
    whenJournaled(runId: string, ms: number): Promise<boolean>;
  };
  /** The baseline options of one run (resolves the adapters on first use). */
  /** `chatMode` decides whether the run measures the code size at its start (`codeSizeAtRun.ts`): work does, chat never. */
  capture(runId: string, chatMode?: string): Promise<BaselineCaptureOptions>;
  /**
   * The change set's `onFinalized` for one run: starts the delta, detached (an autonomous run's through its hold port).
   * `writes` is read then: the run's own file-tool writes (its write evidence), as recorded by the run host.
   */
  onFinalized(run: {
    chatId: number; mode: "interactive" | "autonomous"; chatMode?: string; writes?: () => readonly string[] | undefined; workspaceRoot?: string; projectId?: number;
    /** The run's plan texts (task + linked tickets), read when the delta computes: the C8.3 planned paths' source. */
    plan?: () => Promise<readonly string[]>;
  }): (closed: FinalizedRunChangeSets) => void;
  attach(sink: RunSink): () => void;
  /** `run-delta/get`: the stored cards, plus the pending / failed card of a run still measuring (or that failed to). */
  runDeltas(query: { runId?: string; chatId?: number }): Promise<RunDeltaCardPayload[]>;
  /** A card's Open code: the confined absolute file (`openCode.ts`), or undefined when refused. */
  openFile(request: OpenCodeRequest): Promise<string | undefined>;
  /** `run-delta/history`: a repository's stored deltas as summaries, newest first (`runDeltaHistory.ts`, PRD 41 §C11.3). */
  history(query: { repo: string; limit?: number }): Promise<RunDeltaSummary[]>;
  /** Posts a run's stored cards again (after its release, §12.5: they read back `released`). */
  repost(runId: string): Promise<void>;
  /** `run-delta/prediction-shown`: the card rendered a prediction (PRD 41 §4 `prediction.shown`). */
  predictionShown(prediction: Prediction): void;
  /** Extension shutdown: stops the end-of-run recorders. */
  dispose(): void;
}

const log = (what: string, error: unknown): void =>
  hostLog(`[run delta] ${what}: ${messageOf(error)}`);

/**
 * Whether EVERY committed change set of a finalized run is design-only (`.design/` / `.builderforce/design/` / `*.dc.html`): reads each
 * change-set record's files from the store (`closed.committed` carries only `{ id, root }`). A committed set whose
 * record is missing, or that has zero files, makes the run NOT design-only (fail-closed).
 */
async function everyCommittedSetIsDesignOnly(store: LocalFirstStore, closed: FinalizedRunChangeSets): Promise<boolean> {
  if (closed.committed.length === 0) return false;
  for (const set of closed.committed) {
    const record = await store.read((tx) => tx.get<LocalChangeSetValue>("change-set", set.id));
    if (!record || !isDesignOnlyChangeSet(record.payload.files)) return false;
  }
  return true;
}

export function editorRunDelta(args: {
  secrets: vscode.SecretStorage;
  store: LocalFirstStore;
  deviceId: () => string;
  workspaceFolders: () => string[];
}): EditorRunDelta {
  let host: Promise<DeltaHost> | undefined;
  const loadHost = (): Promise<DeltaHost> => (host ??= import("./runDeltaHost"));
  // The `run-delta/card` relay: every attached panel hears a stored delta (it shows it when it holds that chat).
  const sinks = new Set<RunSink>();
  // Pending → computed (or failed) cards, one lifecycle per run (`runDeltaProgress.ts`).
  const progress = createRunDeltaProgress((card) => {
    const message: RunHostMessage = { type: "run-delta/card", ...card };
    for (const sink of sinks) {
      try { sink.post(message); } catch { /* a disposed panel; its detach follows */ }
    }
  });
  const post = progress.post;
  // A delta stored with its analyzers pending lost its L3 phase with the last session: settle it (`interrupted`), re-post.
  void import("./analyzers/l3Recovery").then((m) => m.settleInterruptedDeltas(args.store, { post, onError: (error) => log("settle interrupted deltas", error) }))
    .catch((error: unknown) => log("settle interrupted deltas", error));
  const gate = createRunHoldGate({
    budgetMs: RUN_DELTA_BUDGET_MS + HANDOFF_GRACE_MS,
    finalizeCeilingMs: FINALIZE_CEILING_MS,
    onTimeout: (runId, ms, which) => log(`run ${runId}`, new Error(
      `run_hold_gate: ${which === "delta" ? "no settled delta" : "no change-set hand-off"} within ${ms} ms; the run is held unmeasured`,
    )),
  });
  /** The stored cards (and a run's progress card), each with its run's hold as its execution says it and its `ok` predictions. */
  const cardsOf = async (query: { runId?: string; chatId?: number }): Promise<PredictedCard[]> =>
    withPredicted(
      await withHolds(args.store, progress.withProgress(query, await withCodeSize(args.store, await readRunDeltas(args.store, query)))),
      await readCardPredictions(args.store, query),
    );
  // Extension shutdown stops the end-of-run recorders (`dispose`).
  const shutdown = new AbortController();
  /** The end-of-run recorders (`atRunEnd.ts`), loaded lazily like the host adapters. */
  const runEnd = (): Promise<typeof import("./atRunEnd")> => import("./atRunEnd");
  const endDeps = (h: DeltaHost, runId: string): RunEndDeps => ({
    store: args.store, deviceId: args.deviceId, log: (what, error) => log(`${what} ${runId}`, error),
    enabled: h.naturalnessEnabled, preimages: (root) => h.preimageReaderFor(runId, root), signal: shutdown.signal,
  });
  const repost = async (runId: string): Promise<void> => {
    for (const card of await cardsOf({ runId })) post(card);
  };
  /** The whole-tree code size around a run: measured at a WORK run's start, completed at its end; a CHAT run never measures. */
  const codeSize = hostCodeSizeAtRun({ store: args.store, deviceId: args.deviceId, log });
  /** Each autonomous run's terminal write still to land: what a release (and the owning start) waits on. */
  const journaling = new Map<string, { done: Promise<void>; land(): void }>();
  const landed = (runId: string): void => {
    const pending = journaling.get(runId);
    journaling.delete(runId);
    pending?.land();
  };
  /** Each run's delta still computing (until its progress card is final): a hold's re-post waits for it. */
  const measuring = new Map<string, Promise<void>>();
  return {
    hold: {
      expect(runId) {
        gate.expect(runId);
        if (journaling.has(runId)) return;
        let land!: () => void;
        const done = new Promise<void>((resolve) => { land = resolve; });
        journaling.set(runId, { done, land });
      },
      beforeTerminal: gate.beforeTerminal,
      // An audit's run carries its hold on its audit-run record too, written before the start resolves (so the audit flow
      // reads it). Not an audit: nothing is written.
      async verdict(runId) {
        const hold = await gate.verdict(runId);
        if (hold) await recordLocalAuditGate(args.store, {}, { runId, hold }).catch((error: unknown) => log(`audit hold ${runId}`, error));
        return hold;
      },
      forget(runId) {
        gate.forget(runId);
        landed(runId);
      },
      journaled({ runId, hold }) {
        landed(runId);
        // The hold is on the execution now: the run's cards (computed, or the failed one of an unmeasured run) read back
        // held, with Release — after its own measurement posted its last progress card.
        if (hold) void (measuring.get(runId) ?? Promise.resolve()).then(() => repost(runId)).catch((error: unknown) => log(`held cards ${runId}`, error));
      },
      async whenJournaled(runId, ms) {
        const pending = journaling.get(runId);
        if (!pending) return true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const late = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), ms); });
        try {
          return await Promise.race([pending.done.then(() => true), late]);
        } finally {
          if (timer) clearTimeout(timer);
        }
      },
    },
    async capture(runId, chatMode) {
      // Detached: begin returns at once and never delays the run's first model call.
      codeSize.begin({ runId, ...(chatMode ? { chatMode } : {}), folders: args.workspaceFolders() });
      // `release` is the change set's exit that never reaches `onFinalized`: no delta will come, so the gate decides now.
      try {
        const h = await loadHost();
        return {
          preimages: h.preimageSinkFor(runId),
          hint: h.statHashHint(),
          folders: args.workspaceFolders(),
          onPreimageError: (error) => log("pre-images", error),
          release: () => {
            gate.port(runId).settled();
            void h.releaseRun(runId).catch((error: unknown) => log("pre-image release", error));
          },
        };
      } catch (error) {
        log("baseline adapters", error);
        return { folders: args.workspaceFolders(), release: () => gate.port(runId).settled() };
      }
    },
    onFinalized({ writes, chatMode, ...run }) {
      return (closed) => {
        const written = writes?.();
        // §12.5 exemption: a run whose change set is ONLY design artefacts (`.design/`, `.builderforce/design/`, `*.dc.html` mockups) is
        // told not to change code, so it is never held at the finalize gate. The gate's clock starts SYNCHRONOUSLY
        // with `hold.begin(...)` (`runHoldGate.ts`), so design-only is detected first and the clock starts in the
        // same microtask either way — no extra finalization time is measured against the delta. The delta still
        // computes and posts its card; only the hold is skipped. Fail-closed: a missing/empty/mixed change set is
        // not design-only and is gated exactly as before.
        const beginHold = (designOnly: boolean): void => {
          if (run.mode !== "autonomous") return;
          const port = gate.port(closed.runId);
          if (designOnly) { port.settled(); return; } // `expect`ed in `brainRunHostPorts.ts`: release it, no hold.
          port.begin(closed.committed.length > 0);
        };
        // The reply the run produced anchors its card; the pending card is posted now, before anything is computed.
        const at = lastReplySince(getRunSnapshot(run.chatId).appended, closed.baseline.capturedAt);
        const progressOver = progress.begin({ chatId: run.chatId, runId: closed.runId, ...(at !== undefined ? { at } : {}), repos: closed.committed.length });
        let measuredDone!: () => void;
        measuring.set(closed.runId, new Promise<void>((resolve) => { measuredDone = resolve; }));
        const measured = (): void => {
          progressOver();
          measuring.delete(closed.runId);
          measuredDone();
        };
        const settled: StoredRunDelta[] = [];
        const holdFor = (designOnly: boolean) =>
          run.mode === "autonomous" && !designOnly ? gate.port(closed.runId) : undefined;
        void loadHost().then(async (h) => {
          const designOnly = await everyCommittedSetIsDesignOnly(args.store, closed);
          beginHold(designOnly);
          return { h, designOnly };
        }, (error: unknown) => {
          log("load", error);
          beginHold(false); // fail-closed: the host could not be read, so its changes are gated exactly as before
          throw error;
        }).then(({ h, designOnly }) => startRunDelta({
          store: args.store,
          deviceId: args.deviceId,
          sources: h.editorDeltaSources(args.secrets, log, closed.runId),
          release: h.releasePreimages,
          post,
          telemetry: h.deltaTelemetry(hostLog),
          onError: (error) => log(`run ${closed.runId}`, error),
          l3: h.deltaL3,
          // PRD 41 C6.2/C8.4: the optional dynamic tier (opted in or mandated by the project's policy; off by default).
          // PRD 41 D9: benchmarks by the sign-test SPRT; the Thompson sampler once the repository's scheduling history allows.
          dynamic: h.deltaDynamicTier((error) => log(`dynamic tier ${closed.runId}`, error), { store: args.store, deviceId: args.deviceId }),
          // The pending card names the dynamic tier while it runs ("running dynamic checks, up to N min").
          onDynamic: (runId, minutes) => progress.dynamic(runId, minutes),
          // PRD 41 §D1: the run's features are frozen at run end, from its stored delta (detached, never fails the run).
          onStored: (stored) => {
            settled.push(stored);
            // Recorded: the card names it ("Code: X → Y lines"), so its cards re-post once the delta settled, carrying it.
            void codeSize.finish({ runId: closed.runId, ...(chatMode ? { chatMode } : {}) }, stored)
              .then(async (recorded) => {
                if (!recorded) return;
                await measuring.get(closed.runId);
                await repost(closed.runId);
              })
              .catch((error: unknown) => log(`code size ${closed.runId}`, error));
            void runEnd()
              .then((m) => m.onDeltaStored(endDeps(h, closed.runId), stored))
              .then(async (shown) => {
                if (!shown) return;
                await measuring.get(closed.runId);
                await repost(closed.runId);
              })
              .catch((error: unknown) => log("run outcome", error));
          },
        }, { ...run, closed, ...(at !== undefined ? { at } : {}), ...(written ? { writes: written } : {}), ...(holdFor(designOnly) ? { hold: holdFor(designOnly) } : {}) }).finally(() => {
          measured();
          // PRD 41 §D6: once the WHOLE delta settled (never inside its budget), naturalness; its cards then re-post with it.
          if (settled.length === 0) return;
          void runEnd().then((m) => m.atRunEnd(endDeps(h, closed.runId), settled)).then((shown) => (shown ? repost(closed.runId) : undefined))
            .catch((error: unknown) => log(`run end ${closed.runId}`, error));
        }), (error: unknown) => {
          log("load", error);
          if (closed.committed.length > 0) holdFor(false)?.unmeasured(); // fail-closed: its changes were never measured
          holdFor(false)?.settled();
          measured();
        });
      };
    },
    attach(sink) {
      sinks.add(sink);
      return () => { sinks.delete(sink); };
    },
    runDeltas: cardsOf,
    openFile: (request) => runDeltaFile(args.store, request),
    history: (query) => readRunDeltaHistory(args.store, query),
    repost,
    predictionShown(prediction) {
      void loadHost().then((h) => h.predictionShown(prediction), (error: unknown) => log("prediction shown", error));
    },
    dispose() {
      shutdown.abort();
    },
  };
}
