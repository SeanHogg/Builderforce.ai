import { describe, expect, it } from 'vitest';
import { declinedRunFailure, declinedRunHandling, isRetryableDecline, previewFailureDecline, previewFailureKind, previewFailureLine } from './previewFailure';
import { createServiceFailureTracker, failureWithOutput } from './serviceFailures';
import type { RunService } from '@/lib/runTarget/runTarget';

const REFUSAL = 'npm error Installing @angular/cli@19.2.27 was refused: the code scanner blocked it';

describe('previewFailureKind', () => {
  it('an install (by stage or by its command) is an install failure', () => {
    expect(previewFailureKind({ stage: 'install', message: 'Exited with code 1.' })).toBe('install');
    expect(previewFailureKind({ command: 'npm install', message: 'npm install failed (exit 1).' })).toBe('install');
  });

  it('a run decline is a runtime failure; anything else is a build failure', () => {
    expect(previewFailureKind({ code: 'runtimeUnavailable', message: 'relay unreachable' })).toBe('runtime');
    expect(previewFailureKind({ command: 'npm run dev', message: 'SyntaxError' })).toBe('build');
    expect(previewFailureKind({ code: 'not-a-decline', message: 'x' })).toBe('build');
  });
});

describe('previewFailureDecline', () => {
  it('names only codes the UI words', () => {
    expect(previewFailureDecline({ code: 'runtimeUnavailable', message: 'x' })).toBe('runtimeUnavailable');
    expect(previewFailureDecline({ code: 'weird', message: 'x' })).toBeUndefined();
    expect(previewFailureDecline({ message: 'x' })).toBeUndefined();
  });
});

describe('previewFailureLine', () => {
  it('regression: an install failure shows the tool\'s own refusal line, not "Exited with code 1."', () => {
    const failure = failureWithOutput(
      { source: 'build', command: 'application start (install-web)', message: 'Exited with code 1.', detail: 'Exited with code 1.', stage: 'install' },
      ['npm http fetch GET 200 https://registry.npmjs.org/@angular%2fcli', REFUSAL, 'npm error A complete log of this run can be found in: /tmp/x.log'],
    );
    expect(previewFailureLine(failure)).toBe(REFUSAL);
  });

  it('falls back to the message when the output states no failure, and never reads a build failure\'s detail', () => {
    expect(previewFailureLine({ stage: 'install', message: 'Exited with code 1.', detail: 'Exited with code 1.\n\nLast output:\nadded 3 packages' })).toBe('Exited with code 1.');
    expect(previewFailureLine({ command: 'npm run dev', message: 'SyntaxError: x', detail: 'error somewhere' })).toBe('SyntaxError: x');
  });
});

describe('declinedRunHandling / isRetryableDecline', () => {
  it('regression: a superseded start is ignored (not recorded as a failure); noBlueprint falls back; the rest are recorded', () => {
    expect(declinedRunHandling('superseded')).toBe('ignore');
    expect(declinedRunHandling('noBlueprint')).toBe('fallback');
    expect(declinedRunHandling('runtimeUnavailable')).toBe('record');
    expect(declinedRunHandling('noFiles')).toBe('record');
  });

  it('regression: only the runtime and blueprint reads are worth "try again"', () => {
    expect(isRetryableDecline('runtimeUnavailable')).toBe(true);
    expect(isRetryableDecline('blueprintUnavailable')).toBe(true);
    expect(isRetryableDecline('noFiles')).toBe(false);
    expect(isRetryableDecline('serviceDeclined')).toBe(false);
    expect(isRetryableDecline(undefined)).toBe(false);
  });
});

describe('declinedRunFailure', () => {
  it('regression: a run decline is recorded with its code and its own words, never the bare code as the message', () => {
    const failure = declinedRunFailure('runtimeUnavailable', 'The relay is unreachable.\n    at boot');
    expect(failure).toEqual({
      source: 'build',
      command: 'application start',
      code: 'runtimeUnavailable',
      message: 'The relay is unreachable.',
      detail: 'The relay is unreachable.\n    at boot',
    });
    expect(failure.message).not.toBe('runtimeUnavailable');
  });

  it('without a detail the message is a sentence for the agent, not the code', () => {
    const failure = declinedRunFailure('noFiles');
    expect(failure.message).toBe('The application could not start (noFiles).');
    expect(failure.detail).toBeUndefined();
    expect(previewFailureKind(failure)).toBe('runtime');
  });
});

describe('service failures of a manifest install step', () => {
  const service = (id: string, extra: Partial<RunService>): RunService => ({ id, state: 'failed', previewable: false, ...extra });

  it('regression: the failed install step is reported first and marked install, and the service waiting on it too', () => {
    // The Angular kit: `web` depends on the one-off `install-web`, which the code scanner refused. The card said
    // "A recent change broke the build" because nothing marked either failure as an install.
    const reported = createServiceFailureTracker().report({}, [
      service('web', { error: `Dependency "install-web" is not available: ${REFUSAL}`, failedPhase: 'dependency' }),
      service('install-web', { error: 'Exited with code 1.', failedPhase: 'exit', installStep: true }),
    ]);
    expect(reported.map((failure) => failure.serviceId)).toEqual(['install-web', 'web']);
    expect(reported.map((failure) => failure.failure.stage)).toEqual(['install', 'install']);
    expect(reported.every((failure) => previewFailureKind(failure.failure) === 'install')).toBe(true);
  });

  it('a service failing on its own is not marked install', () => {
    const [failed] = createServiceFailureTracker().report({}, [service('web', { error: 'Exited with code 1.', failedPhase: 'exit' })]);
    expect(failed?.failure.stage).toBeUndefined();
    expect(previewFailureKind(failed!.failure)).toBe('build');
  });
});
