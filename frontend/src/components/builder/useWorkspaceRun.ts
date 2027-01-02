// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useEffect, useMemo, useRef, type Dispatch, type SetStateAction } from 'react';
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import { declinedRunHandling } from './previewFailure';
import { reportRunDecline, reportRunError } from './runFailureNarration';
import type { RunStep } from '@/lib/runTarget/runProgress';
import { usePreviewGate } from './usePreviewGate';
import { usePreviewState, type PreviewPhase, type RunPhase } from './usePreviewState';
import { usePublishBuild } from './usePublishBuild';
import { useWorkspaceApplication } from './useWorkspaceApplication';
import { useWorkspaceChecks } from './useWorkspaceChecks';
import { useWorkspaceMount } from './useWorkspaceMount';
import { useTranslations } from 'next-intl';
import { RUN_LOG_RULE, type RunLog } from '@/lib/runLog';
import { useProjectRuntime } from '@/hooks/useProjectRuntime';
import { useInstantPreview } from '@/hooks/useInstantPreview';
import { useToast } from '@/components/ToastProvider';
import { RuntimeTaken } from '@/lib/browserRuntime/runtimeErrors';
import { markBuildSourceChanged, recordBuildFailure, teeOutput } from '@/lib/buildDiagnostics';
import { forgetWorkspaceEvidence } from '@/lib/canvasBuildEvidence';
import { setPreviewWorkspace } from '@/lib/browserRuntime/previewSignals';
import { withVisualEditor } from '@/lib/visualEditor';
import { withPreviewProbe } from '@/lib/previewProbe/probeScript';
import type { FileEntry } from '@/lib/types';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';
import type { ProjectModality } from '@/lib/modality';

/** Where the preview is, and the step a starting run is on — what its progress list highlights (the ONE stage model, `runProgress.ts`). */
export type { PreviewPhase, RunPhase, RunStep };

export interface WorkspaceRunArgs {
  /** Where the project's files live — a durable project, or this browser. */
  store: WorkspaceFileStore;
  /** The card on a board this workspace is, where it is one: a copied card has the same store. */
  siteId?: string;
  modality: ProjectModality;
  files: FileEntry[];
  setFiles: Dispatch<SetStateAction<FileEntry[]>>;
  fileContents: Record<string, string>;
  setFileContents: Dispatch<SetStateAction<Record<string, string>>>;
  /** The terminal's narration: run, checks and the publish build share its one scrollback. */
  log: RunLog;
}

/**
 * The workspace's run pipeline: preview, checks and the publish build, all from
 * the project's files in the browser.
 *
 * It owns the preview's lifecycle ({@link RunPhase}) so the preview pane can
 * say what is happening instead of asking the person to press a button — the
 * run itself is started by `useAutoRun`, not by a Run control.
 */
export function useWorkspaceRun({ store, siteId, modality, files, setFiles, fileContents, setFileContents, log }: WorkspaceRunArgs) {
  const t = useTranslations('ide');
  const tc = useTranslations('common');
  const tReason = useTranslations('livePreview.reason');
  const toast = useToast();
  const { mountFiles, runCommandAndWait, writeFile: writeRuntimeFile, startShell, startDevServer } = useProjectRuntime(String(store.id));

  const { stopped, phase, step, previewUrl, manifestPreview, hasAgents, setPhase, setStep, setPreviewUrl, setManifestPreview, setHasAgents } = usePreviewState();
  // The app is not up any more. Leaving `live` also ends the run of an agent that works in it (`sessionRuntime`).
  const previewTaken = useCallback(() => {
    setPreviewUrl(undefined);
    setPhase((current) => (current === 'live' ? 'idle' : current));
  }, [setPhase, setPreviewUrl]);
  const { start: startInstantPreview, write: writeInstantPreview } = useInstantPreview(String(store.id), previewTaken);
  const { application, serviceFailures, stages } = useWorkspaceApplication({ store, siteId, log, setPhase, setStep, setPreviewUrl, setManifestPreview, setHasAgents });
  // The workspace is gone: nothing captured for it (build evidence, gate decisions) outlives it.
  useEffect(() => () => forgetWorkspaceEvidence(store.id), [store.id]);
  const { checkResults, gateRunOnChecks, setGateRunOnChecks, evaluate: evaluateGate, beginCheck } = usePreviewGate(store.id);
  const { assembleMountContents, ensureInstalled } = useWorkspaceMount({ store, modality, files, setFiles, fileContents, setFileContents, runCommandAndWait });
  // A ref, not the phase: the auto-runner and a manual restart can both ask at
  // once, and a stale closure must not start a second run.
  const runningRef = useRef(false);
  const startedRuns = useRef(0);

  /** An edit reaches whichever runtime is showing the preview. */
  const writePreviewFile = useCallback(
    (path: string, contents: string): Promise<void> => {
      // Failures from before this edit are no longer proof the source is broken.
      markBuildSourceChanged(store.id);
      return writeInstantPreview(path, contents) ? Promise.resolve() : writeRuntimeFile(path, contents);
    },
    [writeInstantPreview, writeRuntimeFile, store.id],
  );

  /** Start (or restart) the preview. Resolves once the run has settled. */
  const run = useCallback(async (): Promise<void> => {
    if (runningRef.current) return;
    // The ONE verdict (checks AND an agent's unresolved failed builds), recorded as used.
    // Hard-gate when enabled; otherwise warn and let it serve.
    const gate = evaluateGate();
    if (gate.failed) {
      const summary = gate.summary;
      if (gate.blocked) {
        log.error('runBlocked', { summary });
        log.hint('runBlockedHint');
        setPreviewUrl(undefined);
        setManifestPreview(null);
        setPhase('blocked');
        return;
      }
      toast.warning(tc('servingPreviewAnyway', { summary }));
    }
    const hasManifest = files.some(file => file.type === 'file' && MANIFEST_READ_PATHS.includes(file.path));
    runningRef.current = true;
    const thisRun = ++startedRuns.current;
    setManifestPreview(null);
    setHasAgents(false);
    setPreviewUrl(undefined);
    setPhase('starting');
    // A new run: whatever the previous one's watchers still report goes quiet (its lines never reach this run's terminal).
    // ONE owner opens it: a manifest run's launch does (`openProgress`), so this run does not open a second.
    if (!hasManifest) stages.begin();
    const { progress } = stages;
    // A new run is judged on its own output: the preview's errors and console now go to
    // this workspace, and the previous attempt's are cleared, so a repair turn is never
    // handed an error the user has already fixed.
    let live = false;
    let taken = false;
    let manifestStarted = false;
    const failed = (error: unknown, command: string) => reportRunError(store.id, log, progress, tReason, error, { command, invalidPackageJson: t('runLog.invalidPackageJsonFix') });
    try {
      setPreviewWorkspace(store.id);
      // Problems was just cleared: a held run's service that is still failed must be reported again.
      serviceFailures.reset();
      log.banner('runStarted');
      progress.stage({ stage: 'preparing', what: 'files' });
      if (hasManifest) {
        const result = await application.start();
        if (result.ok) {
          manifestStarted = true;
          return;
        }
        if ('taken' in result && result.taken) throw new RuntimeTaken();
        const handling = declinedRunHandling(result.code);
        // A newer run replaced this one: nothing to record, and the phase is the newer run's (not "failed").
        if (handling === 'ignore') {
          manifestStarted = true;
          return;
        }
        if (handling === 'record') {
          // Where it stopped, then the decline as itself (`reportRunDecline`) — never its bare code ("runtimeUnavailable").
          if (result.code !== 'staleClient') progress.stage({ stage: 'failed' });
          reportRunDecline(store.id, log, tReason, result.code, 'detail' in result ? result.detail : undefined);
          return;
        }
      }

      const mountContents = await assembleMountContents(log);
      if (!mountContents) {
        throw new Error(t('runLog.invalidPackageJsonFix'));
      }
      log.ok('filesReady');
      log.blank();

      // The overlays go into the MOUNTED copy only — never the files on disk and
      // never the publish path — so any element in the preview can be pointed at and
      // the agent can measure it to review its own change, while the user's source and
      // their published build stay exactly what they wrote.
      const overlaid = withPreviewProbe(withVisualEditor(mountContents));

      // Instant preview first: served from memory, no install and no dev server.
      // Projects it cannot serve (a Node server) run their own `npm run dev` below.
      const instant = await startInstantPreview(overlaid);
      if (instant.kind === 'ready') {
        log.ok('instantPreviewReady');
        log.raw(`\x1b[36m${RUN_LOG_RULE}\x1b[0m\r\n\r\n`);
        setPreviewUrl(instant.url);
        live = true;
        return;
      }
      log.hint('instantPreviewDeclined', { reason: instant.reason });
      log.blank();

      progress.stage({ stage: 'preparing', what: 'mounting' });
      await mountFiles(overlaid);
      progress.stage({ stage: 'preparing', what: 'mounted', count: Object.keys(mountContents).length });
      log.blank();

      progress.stage({ stage: 'installing' });
      // Tee the install output: the terminal shows it to a human, the tail is what
      // an agent needs to know WHY it failed.
      const installLog = teeOutput((data) => log.raw(data));
      const installCode = await ensureInstalled(mountContents, installLog.write, log);
      if (installCode !== 0) {
        log.error('installFailed', { code: installCode });
        recordBuildFailure(store.id, {
          source: 'build',
          command: 'npm install',
          exitCode: installCode,
          message: `npm install failed (exit ${installCode}).`,
          detail: installLog.text(),
        });
        return;
      }
      log.blank();
      log.ok('depsReady');
      log.blank();

      progress.stage({ stage: 'starting' });
      let down = false;
      const url = await startDevServer((data) => log.raw(data), ({ error, taken }) => {
        down = true;
        // A server that ended serves nothing. One a newer run replaced says nothing about that run.
        if (startedRuns.current !== thisRun) return;
        setPreviewUrl(undefined);
        setPhase((current) => (current !== 'live' ? current : taken ? 'idle' : 'failed'));
        if (!taken) failed(error, 'npm run dev');
      });
      log.blank();
      progress.stage({ stage: 'ready', url });
      log.raw(`\x1b[36m${RUN_LOG_RULE}\x1b[0m\r\n\r\n`);
      if (down) return;
      setPreviewUrl(url);
      live = true;
    } catch (e) {
      // Another app took the runtime meanwhile: this one is not up, and nothing went wrong in it.
      taken = e instanceof RuntimeTaken;
      if (taken) log.raw(`${tReason('superseded')}\r\n`);
      // The step it stopped at and why — or, for a chunk of an earlier deploy, the ONE chunk recovery (`runFailureNarration`).
      else failed(e, hasManifest ? 'application start' : 'npm run dev');
    } finally {
      runningRef.current = false;
      // A started manifest run is still starting service by service: its phase (and step) is the session's from here.
      if (!manifestStarted) setPhase(live ? 'live' : taken ? 'idle' : 'failed');
    }
  }, [application, serviceFailures, stages, files, startDevServer, startInstantPreview, mountFiles, assembleMountContents, ensureInstalled, log, evaluateGate, toast, t, tc, tReason, store.id, setPhase, setPreviewUrl, setManifestPreview, setHasAgents]);

  const publishBuild = usePublishBuild({ workspaceId: store.id, assembleMountContents, log });
  const { check, isChecking } = useWorkspaceChecks({ workspaceId: store.id, running: runningRef, log, beginCheck, assembleMountContents, ensureInstalled, mountFiles, runCommandAndWait });

  // The agent's launch observes the same preview gate as the Run button (and records it).
  const applicationControls = useMemo(() => ({
    ...application,
    start: async () => evaluateGate().blocked
      ? { ok: false as const, code: 'checksFailed' as const }
      : application.start(),
  }), [application, evaluateGate]);
  return {
    application: applicationControls,
    hasAgents,
    phase,
    stopped,
    previewPhase: manifestPreview ?? phase,
    // The ONE place the step is decided: only a starting run has one — a stage event while the run is live, stopped,
    // failed or blocked (a service restarting inside a live session) never shows, and never lingers.
    step: phase === 'starting' ? step : null,
    previewUrl,
    run,
    check,
    publishBuild,
    isChecking,
    checkResults,
    gateRunOnChecks,
    setGateRunOnChecks,
    writePreviewFile,
    startShell,
  };
}

export type WorkspaceRun = ReturnType<typeof useWorkspaceRun>;
