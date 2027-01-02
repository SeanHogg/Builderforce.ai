// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import { createWorkspaceApplication } from './workspaceApplication';
import { createServiceFailureTracker, failureWithOutput, narrateServiceFailures, readServiceFailures, type ServiceFailureWithOutput } from './serviceFailures';
import { declinedRunHandling } from './previewFailure';
import { reportRunDecline, reportRunError } from './runFailureNarration';
import { useRunStageNarration } from './runStageNarration';
import { createRunProgressFanout, type RunStep } from '@/lib/runTarget/runProgress';
import { runDeclaresAgents, runStopped } from '@/lib/workforce/tabWorkforces';
import { usePreviewGate } from './usePreviewGate';
import { useWorkspaceMount } from './useWorkspaceMount';
import { recordedFailure } from '@/lib/reportError';
import { useTranslations } from 'next-intl';
import { RUN_LOG_RULE, type RunLog } from '@/lib/runLog';
import { useProjectRuntime } from '@/hooks/useProjectRuntime';
import { useInstantPreview } from '@/hooks/useInstantPreview';
import { useToast } from '@/components/ToastProvider';
import { sendWorkspaceCommand } from '@/lib/workspace/workspaceCommands';
import { buildCheckPort, buildSite, hasTypeScript, typecheckFiles } from '@/lib/browserRuntime/siteTools';
import { runProjectChecks } from '@/lib/browserRuntime/projectChecks';
import { RuntimeTaken } from '@/lib/browserRuntime/runtimeErrors';
import { startDecline } from '@/lib/runTarget/startDecline';
import { markBuildSourceChanged, recordBuildFailure, teeOutput } from '@/lib/buildDiagnostics';
import { forgetWorkspaceEvidence } from '@/lib/canvasBuildEvidence';
import { setPreviewWorkspace } from '@/lib/browserRuntime/previewSignals';
import { withVisualEditor } from '@/lib/visualEditor';
import { withPreviewProbe } from '@/lib/previewProbe/probeScript';
import type { FileEntry } from '@/lib/types';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';
import type { ProjectModality } from '@/lib/modality';
import { applicationPreviewOf, type ApplicationPreviewPhase } from '@/lib/runTarget/previewService';
import { servicesPhase } from '@/lib/runTarget/runPhase';

/**
 * Where the preview is in its life:
 * - `idle`     nothing has been started yet (or the project has nothing to run)
 * - `starting` a run is in flight (see {@link RunStep})
 * - `live`     a preview URL is being served
 * - `failed`   the last run failed; the terminal and the Problems tab say why
 * - `blocked`  the run was refused because the last checks or an agent build failed and the gate is on
 */
export type RunPhase = 'idle' | 'starting' | 'live' | 'failed' | 'blocked';
export type PreviewPhase = RunPhase | 'noWebPreview';

/** The step a starting run is on — what the preview's progress list highlights (the ONE stage model, `runProgress.ts`). */
export type { RunStep };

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

  const [phase, setPhase] = useState<RunPhase>('idle');
  const [step, setStep] = useState<RunStep | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | undefined>();
  // The app is not up any more. Leaving `live` also ends the run of an agent that works in it (`sessionRuntime`).
  const previewTaken = useCallback(() => {
    setPreviewUrl(undefined);
    setPhase((current) => (current === 'live' ? 'idle' : current));
  }, []);
  const { start: startInstantPreview, write: writeInstantPreview } = useInstantPreview(String(store.id), previewTaken);
  const [manifestPreview, setManifestPreview] = useState<ApplicationPreviewPhase | null>(null);
  const [hasAgents, setHasAgents] = useState(false);
  // The session callback is built once per store; the terminal narration is the current `log`'s (the effect below).
  const { application, serviceFailures, failureNarrators, stages } = useMemo(() => {
    const tracker = createServiceFailureTracker();
    const narrators = new Set<(failed: ServiceFailureWithOutput[]) => void>();
    // The run's stages: ONE source for the preview's step list and the terminal's lines (`useRunStageNarration`).
    const fanout = createRunProgressFanout();
    return { serviceFailures: tracker, failureNarrators: narrators, stages: fanout, application: createWorkspaceApplication(store, session => {
      const services = session?.services() ?? [];
      // A failed service is why the preview stopped: it goes to Problems (and so the stopped card and
      // Fix with Brain) and to the terminal, which the stopped card points at.
      // Each failure carries the service's last output lines (npm's own error); recorded causes first, in report order.
      void readServiceFailures(tracker, session, services).then((failed) => {
        for (const [reported, lines] of failed) recordBuildFailure(store.id, failureWithOutput(reported.failure, lines));
        narrators.forEach((narrate) => narrate(failed));
      });
      const running = !!session && !runStopped(session);
      const preview = running ? applicationPreviewOf(services) : null;
      setPreviewUrl(preview?.url);
      setManifestPreview(preview?.phase ?? null);
      // The step is the stages' (the run target reports each service's): a state change does not reset it.
      setHasAgents(running && runDeclaresAgents(session));
      setPhase(running ? servicesPhase(services) : 'idle');
    }, { openProgress: fanout.begin, ...(siteId !== undefined && { siteId }) }) };
  }, [store, siteId]);
  useRunStageNarration(stages, log, setStep);
  useEffect(() => {
    // A service whose output already streamed to the terminal is not reprinted under its failure.
    const narrate = (failed: ServiceFailureWithOutput[]) => narrateServiceFailures(log, failed, stages.streamed);
    failureNarrators.add(narrate);
    return () => { failureNarrators.delete(narrate); };
  }, [failureNarrators, log, stages]);
  useEffect(() => () => {
    void application.detach().catch(recordedFailure('Releasing the Studio application', undefined));
  }, [application]);
  // The workspace is gone: nothing captured for it (build evidence, gate decisions) outlives it.
  useEffect(() => () => forgetWorkspaceEvidence(store.id), [store.id]);
  const [isChecking, setIsChecking] = useState(false);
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
  }, [application, serviceFailures, stages, files, startDevServer, startInstantPreview, mountFiles, assembleMountContents, ensureInstalled, log, evaluateGate, toast, t, tc, tReason, store.id]);

  /**
   * Build the project for publishing, in the browser: its files in, a static
   * site out (index.html, hashed assets, public/). No install and no dev server,
   * and the running preview is left alone. The base is relative, so the site
   * works at `<sub>.builderforce.ai/` and under the `/api/sites/<sub>/` path.
   */
  const publishBuild = useCallback(async (): Promise<Array<{ path: string; data: Uint8Array }>> => {
    // The publish build narrates into the ONE terminal, after the run's own lines — no separate Output pane.
    sendWorkspaceCommand(store.id, { type: 'showPanel', panel: 'terminal' });
    log.bannerInline('buildingForPublish');

    const mount = await assembleMountContents(log);
    if (!mount) throw new Error(t('runLog.invalidPackageJsonFix'));

    // `npm run build` is the COMMAND this stands for — shown verbatim.
    log.raw('\x1b[36mnpm run build…\x1b[0m\r\n');
    const assets = await buildSite(mount);
    if (assets.length === 0) {
      throw new Error(t('runLog.noDistOutput'));
    }
    log.blank();
    log.ok('capturedFiles', { count: assets.length });
    return assets;
  }, [assembleMountContents, log, t, store.id]);

  /**
   * Check the project the way its own toolchain would: type-check and build
   * straight from the files (no install), then the project's `lint` script on
   * the Node runtime when it defines one. A run reads the result to gate (or
   * warn before) serving a broken preview; failures reach the agent.
   */
  const check = useCallback(async () => {
    if (isChecking || runningRef.current) return;
    setIsChecking(true);
    const publishResults = beginCheck();
    try {
      log.bannerInline('runningChecks');
      const mount = await assembleMountContents(log);
      if (!mount) {
        publishResults([{ label: 'package.json', status: 'fail', detail: 'Invalid JSON' }]);
        return;
      }
      const scripts = (JSON.parse(mount['package.json'] || '{}') as { scripts?: Record<string, string> }).scripts ?? {};

      const { results, failures } = await runProjectChecks({
        typecheck: hasTypeScript(mount) ? () => typecheckFiles(mount) : null,
        build: await buildCheckPort(mount),
        lint: scripts['lint']
          ? async () => {
            await mountFiles(mount);
            const installLog = teeOutput((d) => log.raw(d));
            const installCode = await ensureInstalled(mount, installLog.write, log);
            if (installCode !== 0) return { step: 'npm install' as const, code: installCode, output: installLog.text() };
            const lintLog = teeOutput((d) => log.raw(d));
            return { step: 'lint' as const, code: await runCommandAndWait('npm', ['run', 'lint'], lintLog.write), output: lintLog.text() };
          }
          : null,
        // `label` names the step (type-check / build / lint) — an identifier, interpolated verbatim.
        onStep: (label) => log.section('checkStep', { label }),
        onOutput: (text) => log.raw(text),
      });
      for (const failure of failures) recordBuildFailure(store.id, failure);
      publishResults(results);
      const failed = results.filter(r => r.status === 'fail').length;
      if (failed === 0) {
        log.blank();
        log.ok('allChecksPassed');
      } else {
        log.error('checksFailed', { count: failed });
      }
    } catch (e) {
      const decline = startDecline(e);
      const msg = decline ? tReason(decline.code) : e instanceof Error ? e.message : String(e);
      log.error('checkError', { message: msg });
      publishResults([{ label: 'checks', status: 'fail', detail: msg }]);
      // Checks that could not run say nothing about the project.
      if (!decline) recordBuildFailure(store.id, { source: 'build', message: msg.split('\n')[0] || 'Checks failed.', detail: msg });
    } finally {
      setIsChecking(false);
    }
  }, [isChecking, beginCheck, assembleMountContents, ensureInstalled, mountFiles, runCommandAndWait, log, tReason, store.id]);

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
