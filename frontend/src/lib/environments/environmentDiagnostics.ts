/**
 * "Copy diagnostics" for an environment: ONE report from the package's `environmentReport`, rendered by
 * the one `diagnosticsReport` builder, with every line passed through the shared secret redactor before it can reach the
 * clipboard. The words come from the caller (`reportLabelsFrom` over the `environments.report` catalog);
 * this module holds none.
 */
import { diagnosticsReport, diagnosticsSection, type DiagnosticsSection, type TitledDiagnosticsSection } from '@builderforce/diagnostics-report';
import { redactSecrets } from '@builderforce/secret-redaction';
import {
  environmentReport,
  type EnvironmentReportLabels,
  type EnvironmentView,
  type ReportError,
  type ReportLogLine,
} from '@seanhogg/builderforce-webcontainers-core/app/view';
import type { RunDiagnostics, RunLogLine } from '@/lib/runTarget/runTarget';

/** The report's labels, each read by key from `text` (`environments.report.<key>`; `field.<name>` for a service's fields). */
export function reportLabelsFrom(text: (key: string) => string): EnvironmentReportLabels {
  return {
    environmentTitle: text('environmentTitle'),
    name: text('name'),
    environment: text('environment'),
    production: text('production'),
    yes: text('yes'),
    no: text('no'),
    unknown: text('unknown'),
    none: text('none'),
    servicesTitle: text('servicesTitle'),
    fields: {
      runtime: text('field.runtime'),
      state: text('field.state'),
      port: text('field.port'),
      restarts: text('field.restarts'),
      exit: text('field.exit'),
      url: text('field.url'),
    },
    failure: text('failure'),
    failureExit: text('failureExit'),
    failureWillRestart: text('failureWillRestart'),
    issuesTitle: text('issuesTitle'),
    issueDeclined: text('issueDeclined'),
    issueSkipped: text('issueSkipped'),
    issuesMore: text('issuesMore'),
    errorsTitle: text('errorsTitle'),
    errorLine: text('errorLine'),
    logsTitle: text('logsTitle'),
    logsTitleCut: text('logsTitleCut'),
    logsTitleDropped: text('logsTitleDropped'),
    logRuntimeMark: text('logRuntimeMark'),
    noOutput: text('noOutput'),
  };
}

/** The log lines as the report reads them: a line without `source` is the service's own output. */
export function reportLogLines(lines: readonly RunLogLine[]): ReportLogLine[] {
  return lines.map((line) => ({ serviceId: line.serviceId, source: line.source === 'runtime' ? 'runtime' : 'output', text: line.text }));
}

/** The failures the services carry right now, as the report's errors section reads them. */
export function reportErrors(view: EnvironmentView): ReportError[] {
  return view.services.flatMap((service) => service.lastError
    ? [{ serviceId: service.id, phase: service.lastError.phase, message: service.lastError.message }]
    : []);
}

/** The Security Shield decisions the run kept (monitor, throttle, allow, reject) as a report section. */
export function securitySection(
  events: RunDiagnostics['securityEvents'],
  title: string,
  empty: string,
): TitledDiagnosticsSection {
  const lines = events.map((event) =>
    `${new Date(event.occurredAt).toISOString()} ${event.serviceId} ${event.ruleId} ${event.action} ${event.reasonCode}`);
  return diagnosticsSection('security', title, lines, empty);
}

export interface EnvironmentDiagnosticsInput {
  view: EnvironmentView;
  logs: readonly RunLogLine[];
  labels: EnvironmentReportLabels;
  /** The line placed after the `Environment` line: where the run executes. */
  targetLine: string;
  /** Log lines that fell off the front of the bounded buffer before the report: the report says so rather than looking complete. */
  droppedLogs?: number;
  /** Sections other surfaces contribute (the Security Shield's), placed after the environment's own. */
  extra?: readonly TitledDiagnosticsSection[];
}

/** The report text, every line redacted. */
export function buildEnvironmentDiagnostics(input: EnvironmentDiagnosticsInput): string {
  const sections = environmentReport(input.view, {
    logs: reportLogLines(input.logs),
    ...(input.droppedLogs ? { droppedLogs: input.droppedLogs } : {}),
    errors: reportErrors(input.view),
    afterEnvironment: [input.targetLine],
    ...(input.extra ? { extra: input.extra } : {}),
  }, input.labels);
  // The package's sections are `{ id, title, lines }` — the shared section type, so they render as they are.
  const rendered: DiagnosticsSection[] = sections;
  return diagnosticsReport(null, rendered, { redact: redactSecrets, trailingNewline: true });
}
