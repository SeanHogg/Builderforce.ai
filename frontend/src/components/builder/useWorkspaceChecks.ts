// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { useProjectRuntime } from '@/hooks/useProjectRuntime';
import { runProjectChecks } from '@/lib/browserRuntime/projectChecks';
import { buildCheckPort, hasTypeScript, typecheckFiles } from '@/lib/browserRuntime/siteTools';
import { recordBuildFailure, teeOutput } from '@/lib/buildDiagnostics';
import type { RunLog } from '@/lib/runLog';
import { startDecline } from '@/lib/runTarget/startDecline';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';
import type { usePreviewGate } from './usePreviewGate';
import type { useWorkspaceMount } from './useWorkspaceMount';

type ChecksNeeds = Pick<ReturnType<typeof useWorkspaceMount>, 'assembleMountContents' | 'ensureInstalled'>
  & Pick<ReturnType<typeof useProjectRuntime>, 'mountFiles' | 'runCommandAndWait'>
  & Pick<ReturnType<typeof usePreviewGate>, 'beginCheck'>;

/**
 * Check the project the way its own toolchain would: type-check and build
 * straight from the files (no install), then the project's `lint` script on
 * the Node runtime when it defines one. A run reads the result to gate (or
 * warn before) serving a broken preview; failures reach the agent.
 */
export function useWorkspaceChecks({ workspaceId, running, log, beginCheck, assembleMountContents, ensureInstalled, mountFiles, runCommandAndWait }: ChecksNeeds & {
  workspaceId: WorkspaceId;
  /** A run is being started: the checks wait for another press. */
  running: { readonly current: boolean };
  log: RunLog;
}): { check: () => Promise<void>; isChecking: boolean } {
  const tReason = useTranslations('livePreview.reason');
  const [isChecking, setIsChecking] = useState(false);
  const check = useCallback(async () => {
    if (isChecking || running.current) return;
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
      for (const failure of failures) recordBuildFailure(workspaceId, failure);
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
      if (!decline) recordBuildFailure(workspaceId, { source: 'build', message: msg.split('\n')[0] || 'Checks failed.', detail: msg });
    } finally {
      setIsChecking(false);
    }
  }, [isChecking, running, beginCheck, assembleMountContents, ensureInstalled, mountFiles, runCommandAndWait, log, tReason, workspaceId]);
  return { check, isChecking };
}
