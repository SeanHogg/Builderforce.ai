import { describe, expect, it } from 'vitest';
import { environmentReport, renderDiagnosticsText } from '@seanhogg/builderforce-webcontainers-core/app/view';
import { fixtureView } from '@/test/environmentFixtures';
import {
  buildEnvironmentDiagnostics, reportErrors, reportLabelsFrom, reportLogLines, securitySection,
} from './environmentDiagnostics';

const WORDS: Record<string, string> = {
  environmentTitle: 'Environment', name: 'Name', environment: 'Environment', production: 'Production', yes: 'yes', no: 'no',
  unknown: 'unknown', none: '(none)', servicesTitle: 'Services ({count})',
  'field.runtime': 'runtime', 'field.state': 'state', 'field.port': 'port', 'field.restarts': 'restarts', 'field.exit': 'exit', 'field.url': 'url',
  failure: 'failure ({phase}{exit}{restart}): {message}', failureExit: ', exit {code}', failureWillRestart: ', will restart',
  issuesTitle: 'Issues ({count})', issueDeclined: 'declined', issueSkipped: 'skipped {severity}', issuesMore: '… {count} more',
  errorsTitle: 'Errors ({count})', errorLine: '[{phase}] {serviceId}: {message}', logsTitle: 'Logs ({count} lines)',
  logsTitleCut: 'Logs ({shown} of {total})', logsTitleDropped: 'Logs ({count}, {dropped} dropped)', logRuntimeMark: '[runtime]', noOutput: '(no output)',
};
const labels = reportLabelsFrom((key) => WORDS[key] ?? `MISSING:${key}`);

describe('buildEnvironmentDiagnostics', () => {
  // regression: the web report text is byte-identical to the core renderer's text of the same sections
  it('regression: equals the core renderDiagnosticsText rendering of the same sections', () => {
    const view = fixtureView([
      { id: 'db', state: 'running', restarts: 0 },
      { id: 'api', state: 'failed', restarts: 3, lastError: { phase: 'exit', message: 'boom', exitCode: 1 } },
    ]);
    const logs = [{ serviceId: 'api', text: 'exited 1', at: 2, source: 'runtime' as const }, { serviceId: 'db', text: 'ready', at: 1 }];
    const extra = [securitySection([], 'Security (0)', '(none)')];
    const sections = environmentReport(view, {
      logs: reportLogLines(logs), errors: reportErrors(view), afterEnvironment: ['Target: browser'], extra,
    }, labels);
    expect(buildEnvironmentDiagnostics({ view, logs, labels, targetLine: 'Target: browser', extra }))
      .toBe(renderDiagnosticsText(sections));
  });
});
