/**
 * The live preview's run session — ONE hook for either run target (PRD 31 §W9).
 *
 * Opening the preview reads the project's blueprint and lets the run-target registry
 * ATTACH to an app that is already running (a container run). A target that would
 * start the app itself (the browser) waits for the user's Run (`run()`), because it
 * spends their tab. A plan-limit 402 is kept so the panel can render
 * {@link UpgradeGate}, with the declines that led there; every other miss is "no
 * preview", with the targets' declines kept so the panel can say why.
 *
 * State is held per request key (project + execution): a new key reads as empty and
 * loading until its own answer lands, so nothing from the previous project shows.
 *
 * Reload remounts the iframe; Restart restarts the shown service on its target (a new
 * ticket for a container preview, a process restart in the browser).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppBlueprint } from '@builderforce/creation-canvas-contract';
import { fetchProjectBlueprint } from '@/lib/appBlueprintApi';
import { isPlanLimitError } from '@/lib/planLimitError';
import { recordedFailure } from '@/lib/reportError';
import { RunPlanLimitError, startRun, type TargetDecline } from '@/lib/runTarget/runTargetRegistry';
import { loadProjectRunFiles } from '@/lib/runTarget/projectRunFiles';
import { publishActiveRun, withdrawActiveRun } from '@/lib/runTarget/activeRun';
import { registerRunRestart } from '@/lib/runTarget/runRestarts';
import { serveRuntimeToolsFromThisTab } from '@/lib/runTarget/runtimeTools/runtimeToolRouter';
import { type RunService, type RunSession, type RunTargetId } from '@/lib/runTarget/runTarget';

export function isExpoPreviewUrl(url: string): boolean {
  return url.startsWith('exp://') || url.startsWith('exps://');
}

export interface LivePreviewRun {
  /** The target the app is running on, or null when no target is running it. */
  targetId: RunTargetId | null;
  /** Why each earlier target did not run it. */
  declined: TargetDecline[];
  /** A target that would run it once the user presses Run. */
  awaiting?: RunTargetId;
}

interface View {
  key: string | null;
  pending: boolean;
  run: LivePreviewRun | null;
  services: RunService[];
  session: RunSession | null;
  /** The card the shown run is published as, where it is one's. */
  card?: string;
  planError: unknown;
}

const EMPTY: View = { key: null, pending: false, run: null, services: [], session: null, planError: null };

/** A failed blueprint read is said as such, never as "no blueprint yet". */
function withBlueprintError(declined: TargetDecline[], readError: string | null): TargetDecline[] {
  if (!readError) return declined;
  return declined.map((d) => (d.code === 'noBlueprint' ? { ...d, code: 'blueprintUnavailable', detail: readError } : d));
}

/** The card a run is: a container is the project's own, and only a run in this tab's runtime is a card's. */
const cardOfRun = (session: RunSession, siteId: string | undefined): string | undefined =>
  (session.targetId === 'browser' ? siteId : undefined);

export function useLivePreview(opts: {
  projectId?: number | string;
  executionId?: number | null;
  enabled?: boolean;
  /**
   * The board's card whose app this is, where it is one's. A copied card has the same project, and its run is never this one's.
   * A run keeps the card it started as, also through a restart; one that started before the card was known is published as it once it is.
   */
  siteId?: string;
}) {
  const { projectId, executionId, enabled = true, siteId } = opts;
  const hasProject = projectId != null && projectId !== '';
  const key = enabled && (executionId != null || hasProject) ? `${projectId ?? ''}:${executionId ?? ''}` : null;
  const [view, setView] = useState<View>(EMPTY);
  const [request, setRequest] = useState<{ key: string | null; n: number }>({ key: null, n: 0 });
  const [reloadKey, setReloadKey] = useState(0);
  const sessionRef = useRef<RunSession | null>(null);
  const requested = request.key === key && request.n > 0;
  const requestN = requested ? request.n : 0;

  // Restarts asked of the held run, settled when the run it starts lands (or the hook unmounts).
  const restartWaiters = useRef<Array<(running: boolean) => void>>([]);
  useEffect(() => () => { restartWaiters.current.splice(0).forEach((resolve) => resolve(false)); }, []);

  // While a preview is open here, agents in other tabs reach this tab's browser run.
  useEffect(() => serveRuntimeToolsFromThisTab(), []);

  // The card is read when a run starts and when it is published, and never restarts one. Before the run's own effect, which reads it.
  const siteIdRef = useRef(siteId);
  /** Publishes the held run as the card that is now known. Null unless it runs here and is no card's yet. */
  const giveCard = useRef<((card: string) => void) | null>(null);
  /** The card of the run being restarted, for the one run that takes its place. */
  const restartedAs = useRef<{ key: string; card?: string } | null>(null);
  useEffect(() => {
    siteIdRef.current = siteId;
    if (siteId !== undefined) giveCard.current?.(siteId);
  }, [siteId]);

  useEffect(() => {
    const restarted = restartedAs.current;
    restartedAs.current = null;
    if (!key) return;
    const startedAs = (restarted?.key === key ? restarted.card : undefined) ?? siteIdRef.current;
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    let unregisterRestart: (() => void) | null = null;
    const land = (next: Omit<View, 'key' | 'pending'>) => {
      if (cancelled) return;
      setView({ key, pending: false, ...next });
      // A restart asked of this run resolves with whether the app is running again.
      restartWaiters.current.splice(0).forEach((resolve) => resolve(next.session !== null));
    };
    (async () => {
      let blueprint: AppBlueprint | null = null;
      let readError: string | null = null;
      if (hasProject) {
        try {
          blueprint = await fetchProjectBlueprint(projectId);
        } catch (error) {
          readError = error instanceof Error ? error.message : String(error);
        }
      }
      try {
        const outcome = await startRun(blueprint, {
          projectId: hasProject ? String(projectId) : '',
          ...(hasProject ? { platformProjectId: String(projectId) } : {}),
          executionId,
          loadFiles: () => loadProjectRunFiles(projectId ?? ''),
          loadManifestFiles: () => loadProjectRunFiles(projectId ?? '', true),
        }, { requested: requestN > 0 });
        const declined = withBlueprintError(outcome.declined, readError);
        if (cancelled) {
          if (outcome.ok) await outcome.session.stop();
          return;
        }
        if (!outcome.ok) {
          land({
            run: { targetId: null, declined, ...(outcome.awaiting ? { awaiting: outcome.awaiting } : {}) },
            services: [], session: null, planError: outcome.planLimit ?? null,
          });
          return;
        }
        const started = outcome.session;
        sessionRef.current = started;
        const card = cardOfRun(started, startedAs ?? siteIdRef.current);
        // The agent's `runtime.*` tools in this tab answer from the run the preview holds.
        if (hasProject) {
          const publishAs = (as: string | undefined) => {
            publishActiveRun({ projectId: String(projectId), ...(as !== undefined && { siteId: as }), session: started, declined, blueprint });
            // The same run is offered for restart (an agent team added to the manifest), as any run's owner does.
            unregisterRestart?.();
            unregisterRestart = registerRunRestart(String(projectId), {
              restart: () => new Promise<boolean>((resolve) => {
                restartWaiters.current.push(resolve);
                restartedAs.current = { key, ...(as !== undefined && { card: as }) };
                setRequest((r) => ({ key, n: r.key === key ? r.n + 1 : 1 }));
              }),
              manifestFiles: async () => (await loadProjectRunFiles(projectId, true)).files,
            }, as);
          };
          publishAs(card);
          if (card === undefined && started.targetId === 'browser') {
            giveCard.current = (given) => {
              giveCard.current = null;
              publishAs(given);
              setView((v) => (v.session === started ? { ...v, card: given } : v));
            };
          }
        }
        // A plan limit met on the way no longer matters: another target is running the app.
        land({ run: { targetId: started.targetId, declined }, services: started.services(), session: started, ...(card !== undefined && { card }), planError: null });
        unsubscribe = started.onState(() => {
          if (!cancelled) setView((v) => (v.session === started ? { ...v, services: started.services() } : v));
        });
      } catch (error) {
        if (error instanceof RunPlanLimitError) {
          land({ run: { targetId: null, declined: withBlueprintError(error.declined, readError) }, services: [], session: null, planError: error.limit });
          return;
        }
        recordedFailure('Starting the live preview', undefined)(error);
        land({ run: null, services: [], session: null, planError: null });
      }
    })();
    return () => {
      cancelled = true;
      unsubscribe?.();
      unregisterRestart?.();
      giveCard.current = null;
      const held = sessionRef.current;
      sessionRef.current = null;
      if (held) {
        if (hasProject) withdrawActiveRun(String(projectId), held);
        void held.stop();
      }
    };
  }, [key, requestN, hasProject, projectId, executionId]);

  const current = view.key === key ? view : EMPTY;

  /** Start the app on a target that waits for the user (the browser). */
  const run = useCallback(() => {
    setView((v) => ({ ...v, pending: true }));
    setRequest((r) => ({ key, n: r.key === key ? r.n + 1 : 1 }));
  }, [key]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const restart = useCallback((serviceId: string) => {
    const held = sessionRef.current;
    if (!held) return;
    setReloadKey((k) => k + 1);
    held.restart(serviceId)
      .then(() => setReloadKey((k) => k + 1))
      // A service that would not come back says so on its own state and error, which
      // the refresh below shows; only a plan limit changes what the panel renders.
      .catch((err: unknown) => { if (isPlanLimitError(err)) setView((v) => ({ ...v, planError: err })); })
      .finally(() => {
        if (sessionRef.current === held) setView((v) => (v.session === held ? { ...v, services: held.services() } : v));
      });
  }, []);

  return {
    loading: key !== null && (view.key !== key || view.pending),
    run: current.run,
    services: current.services,
    session: current.session,
    card: current.card,
    planError: current.planError,
    reloadKey,
    reload,
    restart,
    start: run,
  };
}
