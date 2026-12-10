/**
 * A pasteable snapshot of the Quality error queue.
 *
 * Unlike the on-screen list, which is paginated for rendering, the caller supplies
 * every matching group. The report deliberately keeps every row: this export is the
 * escape hatch used when an operator needs to hand the complete error inventory to a
 * person or another agent.
 */
import { diagnosticsReport, line, type DiagnosticsContext, type DiagnosticsSection } from '@builderforce/diagnostics-report';
import type { ErrorGroup, QualityStats } from './builderforceApi';

export interface QualityDiagnosticsInput {
  projectId: number | null;
  status: string | null;
  level: string | null;
  groups: ErrorGroup[];
  stats: QualityStats | null;
  statsError?: string | null;
}

export function buildQualityDiagnosticsReport(
  input: QualityDiagnosticsInput,
  ctx: DiagnosticsContext,
): string {
  return diagnosticsReport(ctx, qualityDiagnosticsSections(input), {
    banner: '# Product Quality diagnostics',
    environment: [['projectId', input.projectId ?? 'all projects']],
  });
}

/** The Quality export as SECTIONS: scope → overview → every matching error → the raw groups. */
export function qualityDiagnosticsSections(input: QualityDiagnosticsInput): DiagnosticsSection[] {
  const events = input.groups.reduce((sum, group) => sum + group.eventCount, 0);
  const users = input.groups.reduce((sum, group) => sum + group.userCount, 0);
  const collectorless = input.groups.filter((group) => group.collectorId == null).length;

  const scope = [
    '-- Export scope --',
    line('statusFilter', input.status ?? 'all statuses'),
    line('levelFilter', input.level ?? 'all levels'),
    line('errorGroups', input.groups.length),
    line('eventsAcrossExportedGroups', events),
    line('usersAcrossExportedGroups', users),
    line('groupsWithoutCollector', collectorless),
    'collectorNote: A missing collector means the error came directly from an in-app/internal Builderforce reporter, or its collector was later deleted. The error is retained intentionally.',
  ];

  const overview = ['', '-- Quality overview (unfiltered, 30-day window) --'];
  if (input.stats) {
    overview.push(
      line('windowDays', input.stats.windowDays),
      line('groups', input.stats.totals.groups),
      line('events', input.stats.totals.events),
      line('users', input.stats.totals.users),
      `byLevel: ${input.stats.byLevel.map((row) => `${row.level}=${row.groups} groups/${row.events} events`).join(', ') || '(none)'}`,
      `byStatus: ${input.stats.byStatus.map((row) => `${row.status}=${row.groups}`).join(', ') || '(none)'}`,
      `bySource: ${(input.stats.bySource ?? []).map((row) => `${row.source}=${row.events}`).join(', ') || '(none)'}`,
      `byCollector: ${input.stats.byCollector.map((row) => `${row.name ?? 'direct / removed collector'}=${row.groups} groups/${row.events} events`).join(', ') || '(none)'}`,
    );
  } else {
    overview.push(`overviewUnavailable: ${input.statsError ?? 'the quality overview could not be loaded'}`);
  }

  const errors = ['', `-- All matching errors (${input.groups.length}) --`];
  if (input.groups.length === 0) errors.push('(none)');
  for (const [index, group] of input.groups.entries()) {
    errors.push(
      '',
      `## ${index + 1}. ${group.title}`,
      line('id', group.id),
      line('fingerprint', group.fingerprint),
      line('type', group.type),
      line('level', group.level),
      line('status', group.status),
      line('projectId', group.projectId),
      line('collectorId', group.collectorId),
      line('events', group.eventCount),
      line('users', group.userCount),
      line('firstSeen', group.firstSeen),
      line('lastSeen', group.lastSeen),
      line('environment', group.environment),
      line('release', group.release),
      line('fixTaskId', group.taskId),
    );
  }

  return [
    { id: 'scope', lines: scope },
    { id: 'overview', lines: overview },
    { id: 'errors', lines: errors },
    { id: 'raw', lines: ['', '-- Raw error groups (JSON) --', JSON.stringify(input.groups, null, 2)] },
  ];
}
