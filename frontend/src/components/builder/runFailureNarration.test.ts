import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRunLog } from '@/lib/runLog';
import { clearBuildFailures, readBuildFailures } from '@/lib/buildDiagnostics';
import type { RunStageEvent } from '@/lib/runTarget/runProgress';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';
import { RuntimeInUse } from '@/lib/browserRuntime/runtimeErrors';
import { STALE_CLIENT_MESSAGE } from './previewFailure';

const recovery = vi.hoisted(() => ({ recovered: 0 }));

// The ONE chunk recovery, observed: the real predicate decides, the reload itself is not run in a test.
vi.mock('@/lib/chunkErrorRecovery', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/chunkErrorRecovery')>();
  return {
    ...actual,
    recoverIfChunkLoadError: (error: unknown) => {
      if (!actual.isChunkLoadError(error)) return false;
      recovery.recovered++;
      return true;
    },
  };
});

const { reportRunDecline, reportRunError } = await import('./runFailureNarration');

const PROJECT = 7 as unknown as WorkspaceId;
const t = (key: string, values?: Record<string, string | number>) => (values ? `${key} ${JSON.stringify(values)}` : key);
const word = (code: string) => `reason.${code}`;

function terminal() {
  const written: string[] = [];
  const stages: RunStageEvent[] = [];
  return {
    log: createRunLog((data) => written.push(data), t),
    progress: { stage: (event: RunStageEvent) => stages.push(event), output: () => undefined },
    text: () => written.join(''),
    stages,
  };
}

const options = { command: 'npm run dev', invalidPackageJson: 'Invalid package.json: fix it.' };

beforeEach(() => {
  recovery.recovered = 0;
  clearBuildFailures(PROJECT);
});

describe('reportRunError', () => {
  it('regression: a stale chunk thrown on the dev-server path goes to chunk recovery and is said as a newer deploy', () => {
    const term = terminal();
    reportRunError(PROJECT, term.log, term.progress, word, new Error('Loading chunk 70246 failed.'), options);
    expect(recovery.recovered).toBe(1);
    expect(term.text()).toContain('reason.staleClient');
    expect(term.text()).not.toContain('Loading chunk');
    // Not "the app failed at a step": nothing of the project's broke.
    expect(term.stages).toEqual([]);
    expect(readBuildFailures(PROJECT)).toMatchObject([{ code: 'staleClient', message: STALE_CLIENT_MESSAGE, detail: 'Loading chunk 70246 failed.' }]);
  });

  it('regression: a runtime an agent works in is worded in the person\'s language, with no English after it', () => {
    const term = terminal();
    reportRunError(PROJECT, term.log, term.progress, word, new RuntimeInUse(), options);
    expect(term.text()).toContain('errorPrefix {"message":"reason.runtimeInUse"}');
    expect(readBuildFailures(PROJECT)).toMatchObject([{ code: 'runtimeInUse' }]);
  });

  it('regression: any other failure names the step it stopped at, then the error, and is recorded raw', () => {
    const term = terminal();
    reportRunError(PROJECT, term.log, term.progress, word, new Error('vite: command not found'), options);
    expect(recovery.recovered).toBe(0);
    expect(term.stages).toEqual([{ stage: 'failed' }]);
    expect(term.text()).toContain('errorPrefix {"message":"vite: command not found"}');
    expect(readBuildFailures(PROJECT)).toMatchObject([{ command: 'npm run dev', message: 'vite: command not found' }]);
  });
});

describe('reportRunDecline', () => {
  it('words the decline, then the runtime’s own words', () => {
    const term = terminal();
    reportRunDecline(PROJECT, term.log, word, 'runtimeUnavailable', 'relay unreachable');
    expect(term.text()).toContain('errorPrefix {"message":"reason.runtimeUnavailable relay unreachable"}');
  });

  it('regression: a staleClient decline says only its worded reason in the terminal; Problems keeps the chunk error', () => {
    const term = terminal();
    reportRunDecline(PROJECT, term.log, word, 'staleClient', 'Loading chunk 70246 failed.');
    expect(term.text()).toContain('errorPrefix {"message":"reason.staleClient"}');
    expect(readBuildFailures(PROJECT)).toMatchObject([{ code: 'staleClient', message: STALE_CLIENT_MESSAGE, detail: 'Loading chunk 70246 failed.' }]);
  });
});
