// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import { createWorkspaceApplication } from './workspaceApplication';
import { createServiceFailureTracker, failureWithOutput, narrateServiceFailures, readServiceFailures, type ServiceFailureWithOutput } from './serviceFailures';
import { declinedRunFailure, declinedRunHandling } from './previewFailure';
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
import { markBuildSourceChanged, recordBuildFailure, teeOutput } from '@/lib/buildDiagnostics';
import { forgetWorkspaceEvidence } from '@/lib/canvasBuildEvidence';
import { setPreviewWorkspace } from '@/lib/browserRuntime/previewSignals';
import { withVisualEditor } from '@/lib/visualEditor';
import { withPreviewProbe } from '@/lib/previewProbe/probeScript';
import type { FileEntry } from '@/lib/types';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';
import type { ProjectModality } from '@/lib/modality';
import { applicationPreviewOf, type ApplicationPreviewPhase } from '@/lib/runTarget/previewService';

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

/** The step a starting run is on — what the preview's progress list highlights. */
export type RunStep = 'preparing' | 'installing' | 'starting';

export interface WorkspaceRunArgs {
  /** Where the project's files live — a durable project, or this browser. */
  store: WorkspaceFileStore;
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
export function useWorkspaceRun({ store, modality, files, setFiles, fileContents, setFileContents, log }: WorkspaceRunArgs) {
  const t = useTranslations('ide');
  const tc = useTranslations('common');
  const tReason = useTranslations('livePreview.reason');
  const toast = useToast();
  const { mountFiles, runCommandAndWait, writeFile: writeRuntimeFile, startShell, startDevServer } = useProjectRuntime(String(store.id));
  const { start: startInstantPreview, write: writeInstantPreview } = useInstantPreview(String(store.id));

  const [phase, setPhase] = useState<RunPhase>('idle');
  const [step, setStep] = useState<RunStep | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | undefined>();
  const [manifestPreview, setManifestPreview] = useState<ApplicationPreviewPhase | null>(null);
  const [hasAgents, setHasAgents] = useState(false);
  // The session callback is built once per store; the terminal narration is the current `log`'s (the effect below).
  const { application, serviceFailures, failureNarrators } = useMemo(() => {
    const tracker = createServiceFailureTracker();
    const narrators = new Set<(failed: ServiceFailureWithOutput[]) => void>();
    return { serviceFailures: tracker, failureNarrators: narrators, application: createWorkspaceApplication(store, session => {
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
      setStep(null);
      setHasAgents(running && runDeclaresAgents(session));
      setPhase(!running ? 'idle'
        : services.length === 0 ? 'live'
        : services.some(service => service.state === 'failed') ? 'failed'
        : services.some(service => service.state === 'live') ? 'live' : 'starting');
    }) };
  }, [store]);
  useEffect(() => {
    const narrate = (failed: ServiceFailureWithOutput[]) => narrateServiceFailures(log, failed);
    failureNarrators.add(narrate);
    return () => { failureNarrators.delete(narrate); };
  }, [failureNarrators, log]);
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
    setManifestPreview(null);
    setHasAgents(false);
    setPreviewUrl(undefined);
    setPhase('starting');
    setStep('preparing');
    // A new run is judged on its own output: the preview's errors and console now go to
    // this workspace, and the previous attempt's are cleared, so a repair turn is never
    // handed an error the user has already fixed.
    let live = false;
    let manifestStarted = false;
    try {
      setPreviewWorkspace(store.id);
      // Problems was just cleared: a held run's service that is still failed must be reported again.
      serviceFailures.reset();
      log.banner('runStarted');
      if (hasManifest) {
        const result = await application.start();
        if (result.ok) {
          manifestStarted = true;
          return;
        }
        const handling = declinedRunHandling(result.code);
        // A newer run replaced this one: nothing to record, and the phase is the newer run's (not "failed").
        if (handling === 'ignore') {
          manifestStarted = true;
          return;
        }
        if (handling === 'record') {
          // A decline is recorded as itself — its code (the card words it) and its own words — never as an Error whose
          // message is the bare code, which the stopped card then showed verbatim ("runtimeUnavailable").
          const detail = 'detail' in result ? result.detail : undefined;
          const failure = declinedRunFailure(result.code, detail);
          recordBuildFailure(store.id, failure);
          // The terminal: the code in the person's language, then the runtime's own words (verbatim, like all tool output).
          log.error('errorPrefix', { message: detail ? `${tReason(result.code)} ${failure.message}` : tReason(result.code) });
          return;
        }
      }

      log.step('stepPreparing');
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

      log.step('stepMounting');
      await mountFiles(overlaid);
      log.ok('mounted', { count: Object.keys(mountContents).length });
      log.blank();

      setStep('installing');
      log.step('stepInstalling');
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

      setStep('starting');
      log.step('startingDevServer');
      const url = await startDevServer((data) => log.raw(data));
      log.blank();
      log.ok('devServerReady', { url });
      log.raw(`\x1b[36m${RUN_LOG_RULE}\x1b[0m\r\n\r\n`);
      setPreviewUrl(url);
      live = true;
    } catch (e) {
      const errorMsg = e instanceof Error ? e.message : String(e);
      // Recorded BEFORE the terminal formatting below, so the agent's copy is the
      // raw message rather than whichever branch happened to render it.
      recordBuildFailure(store.id, {
        source: 'build',
        command: hasManifest ? 'application start' : 'npm run dev',
        message: errorMsg.split('\n')[0] || 'The dev server failed to start.',
        detail: errorMsg,
      });

      // `Invalid package.json` is matched against the ENGLISH marker npm emits
      // (EJSONPARSE) as well as our own localized text, so the branch survives
      // translation of the message we throw ourselves.
      if (errorMsg.includes('EJSONPARSE') || errorMsg === t('runLog.invalidPackageJsonFix')) {
        log.errorBlock('packageJsonErrorTitle', ['packageJsonErrorBody', 'packageJsonErrorHint']);
        // The example is code, not prose — it is what must be typed, so it is
        // shown verbatim rather than translated.
        log.step('expectedFormat');
        log.raw('{\r\n  "name": "my-app",\r\n  "version": "1.0.0",\r\n  "scripts": { "dev": "vite" },\r\n  "dependencies": { ... }\r\n}\r\n');
      } else if (errorMsg.includes('output:')) {
        const outputMatch = errorMsg.match(/output:\n([\s\S]+)/);
        if (outputMatch) {
          log.errorBlock('devServerErrorTitle', []);
          log.raw(outputMatch[1]);
          log.raw(`\r\n\x1b[31m${RUN_LOG_RULE}\x1b[0m\r\n`);
        } else {
          log.error('errorPrefix', { message: errorMsg });
        }
      } else {
        log.error('errorPrefix', { message: errorMsg });
      }
    } finally {
      runningRef.current = false;
      setStep(null);
      if (!manifestStarted) setPhase(live ? 'live' : 'failed');
    }
  }, [application, serviceFailures, files, startDevServer, startInstantPreview, mountFiles, assembleMountContents, ensureInstalled, log, evaluateGate, toast, t, tc, tReason, store.id]);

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
      let scripts: Record<string, string> = {};
      try {
        scripts = (JSON.parse(mount['package.json'] ?? '{}') as { scripts?: Record<string, string> }).scripts ?? {};
      } catch { /* validated above */ }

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
      const msg = e instanceof Error ? e.message : String(e);
      log.error('checkError', { message: msg });
      publishResults([{ label: 'checks', status: 'fail', detail: msg }]);
      recordBuildFailure(store.id, { source: 'build', message: msg.split('\n')[0] || 'Checks failed.', detail: msg });
    } finally {
      setIsChecking(false);
    }
  }, [isChecking, beginCheck, assembleMountContents, ensureInstalled, mountFiles, runCommandAndWait, log, store.id]);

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
    step,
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
