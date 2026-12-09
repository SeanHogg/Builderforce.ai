import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import type { EnvironmentView } from '@seanhogg/builderforce-webcontainers-core/app/view';
import { useCopyToClipboard, type CopyState } from '@/lib/useCopyToClipboard';
import { readBuildFailures } from '@/lib/buildDiagnostics';
import { readCanvasBuildEvidence } from '@/lib/canvasBuildEvidence';
import type { RunSession } from '@/lib/runTarget/runTarget';
import type { LogBuffer } from '@/lib/environments/logFilter';
import {
  buildEnvironmentDiagnostics,
  reportLabelsFrom,
  securitySection,
} from '@/lib/environments/environmentDiagnostics';
import { captureSections, evidenceOfWorkspace, workspaceIdOf } from '@/lib/environments/environmentCaptureSections';
import { buildEvidenceLabelsFrom } from '@/lib/canvasBuildEvidenceSection';

/**
 * "Copy diagnostics" for one environment: builds the redacted report on the click, with the catalog's words.
 * Besides the runtime's own facts it carries the workspace's captures — preview errors, build and check failures
 * and the build evidence — and says how many log lines the bounded buffer had already dropped.
 */
export function useCopyEnvironmentDiagnostics(
  session: RunSession | null,
  view: EnvironmentView | undefined,
  projectId: string,
  logs: LogBuffer,
): { state: CopyState; copy: () => Promise<boolean> } {
  const t = useTranslations('environments');
  const evidenceText = useTranslations('buildEvidenceReport');
  const { state, copy } = useCopyToClipboard();
  const build = useCallback(() => {
    if (!view || !session) return '';
    // `raw`: the labels carry `{phase}`-style placeholders the package fills in itself.
    const labels = reportLabelsFrom((key) => String(t.raw(`report.${key}`)));
    const security = session.diagnostics?.()?.securityEvents;
    const workspace = workspaceIdOf(projectId);
    const captures = captureSections({
      failures: workspace === null ? [] : readBuildFailures(workspace),
      evidence: evidenceOfWorkspace(readCanvasBuildEvidence(), projectId),
      evidenceLabels: buildEvidenceLabelsFrom((key) => String(evidenceText.raw(key))),
      titles: {
        previewErrors: (count) => t('report.previewErrorsTitle', { count }),
        buildFailures: (count) => t('report.buildFailuresTitle', { count }),
        buildEvidence: t('report.buildEvidenceTitle'),
        none: t('report.none'),
      },
    });
    const extra = [
      ...(security ? [securitySection(security, t('report.securityTitle', { count: security.length }), t('report.securityNone'))] : []),
      ...captures,
    ];
    return buildEnvironmentDiagnostics({
      view,
      logs: logs.lines,
      droppedLogs: logs.dropped,
      labels,
      targetLine: t('report.target', { target: t(`host.${session.targetId}`) }),
      extra,
    });
  }, [session, view, projectId, logs, t, evidenceText]);
  return { state, copy: useCallback(() => copy(build), [copy, build]) };
}
