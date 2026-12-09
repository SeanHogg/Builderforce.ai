import { describe, expect, it } from 'vitest';
import { fixtureView, RUNNING_STATES } from '@/test/environmentFixtures';
import {
  buildEnvironmentDiagnostics, reportErrors, reportLabelsFrom, reportLogLines, securitySection,
} from './environmentDiagnostics';

/** Labels as the English catalog words them, read through the same key paths the hook uses. */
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

const failedView = fixtureView([
  { id: 'db', state: 'running', restarts: 0 },
  { id: 'migrate', state: 'stopped', restarts: 0, exitCode: 0 },
  { id: 'api', state: 'failed', restarts: 3, lastError: { phase: 'exit', message: 'boom with token sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAA', exitCode: 1 } },
]);

describe('reportLabelsFrom', () => {
  it('reads every label by key, with the service fields under field.*', () => {
    expect(labels.environmentTitle).toBe('Environment');
    expect(labels.fields.restarts).toBe('restarts');
    expect(JSON.stringify(labels)).not.toContain('MISSING');
  });
});

describe('report inputs', () => {
  it('maps a service line without a source to output and a runtime line to runtime', () => {
    expect(reportLogLines([
      { serviceId: 'api', text: 'a', at: 1 }, { serviceId: 'api', text: 'b', at: 2, source: 'runtime' },
    ]).map((line) => line.source)).toEqual(['output', 'runtime']);
  });

  it('lists the failure each service carries as an error', () => {
    expect(reportErrors(failedView)).toEqual([{ serviceId: 'api', phase: 'exit', message: expect.stringContaining('boom') }]);
  });

  it('lists security decisions, or says there are none', () => {
    expect(securitySection([], 'Security (0)', '(none)').lines).toEqual(['(none)']);
    const section = securitySection([{ occurredAt: 0, serviceId: 'api', ruleId: 'net', reasonCode: 'port.not_owner', action: 'reject' }], 'Security (1)', '(none)');
    expect(section.lines[0]).toBe('1970-01-01T00:00:00.000Z api net reject port.not_owner');
  });
});

describe('buildEnvironmentDiagnostics', () => {
  const report = buildEnvironmentDiagnostics({
    view: failedView,
    logs: [{ serviceId: 'api', text: 'Authorization: Bearer abcdefghijklmnopqrstuvwxyz0123456789', at: 1 }, { serviceId: 'api', text: 'exited 1', at: 2, source: 'runtime' }],
    labels,
    targetLine: 'Target: browser',
    extra: [securitySection([], 'Security (0)', '(none)')],
  });

  it('is one report: the environment, its services, errors, logs and the surface’s own sections', () => {
    expect(report).toContain('Target: browser');
    expect(report).toContain('Services (4)');
    expect(report).toContain('Errors (1)');
    expect(report).toContain('Logs (2 lines)');
    expect(report).toContain('Security (0)');
    expect(report).toContain('[runtime]');
  });

  it('regression: redacts credentials in service errors and log lines before the text can be copied', () => {
    expect(report).not.toContain('sk-ant-api03-AAAA');
    expect(report).not.toContain('abcdefghijklmnopqrstuvwxyz0123456789');
  });
});
