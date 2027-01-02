// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { buildSite } from '@/lib/browserRuntime/siteTools';
import type { RunLog } from '@/lib/runLog';
import { sendWorkspaceCommand } from '@/lib/workspace/workspaceCommands';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';
import type { useWorkspaceMount } from './useWorkspaceMount';

/**
 * Build the project for publishing, in the browser: its files in, a static
 * site out (index.html, hashed assets, public/). No install and no dev server,
 * and the running preview is left alone. The base is relative, so the site
 * works at `<sub>.builderforce.ai/` and under the `/api/sites/<sub>/` path.
 */
export function usePublishBuild({ workspaceId, assembleMountContents, log }: {
  workspaceId: WorkspaceId;
  log: RunLog;
} & Pick<ReturnType<typeof useWorkspaceMount>, 'assembleMountContents'>) {
  const t = useTranslations('ide');
  return useCallback(async (): Promise<Array<{ path: string; data: Uint8Array }>> => {
    // The publish build narrates into the ONE terminal, after the run's own lines — no separate Output pane.
    sendWorkspaceCommand(workspaceId, { type: 'showPanel', panel: 'terminal' });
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
  }, [assembleMountContents, log, t, workspaceId]);
}
