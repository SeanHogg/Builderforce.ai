import { describe, expect, it, vi } from 'vitest';
import { createRunProgressFanout } from '@/lib/runTarget/runProgress';
import { narrateServiceFailures, type ServiceFailureWithOutput } from './serviceFailures';

const REFUSAL = 'npm error Installing @angular/cli@19.2.27 was refused: the code scanner blocked it';
const failed: ServiceFailureWithOutput[] = [
  [{ serviceId: 'install-web', reason: 'Exited with code 1.', failure: { source: 'build', message: 'Exited with code 1.' } }, [REFUSAL]],
];

describe('narrateServiceFailures with live output', () => {
  it('regression: a failed service\'s output is not printed twice when it already streamed', () => {
    const fanout = createRunProgressFanout();
    fanout.listen({ stage: () => undefined, output: () => undefined });
    fanout.progress.stage({ stage: 'preparing', what: 'runtime', host: 'preview.builderforce.ai' });
    fanout.progress.output({ serviceId: 'install-web', text: REFUSAL, at: 1 });

    const log = { error: vi.fn(), raw: vi.fn() };
    narrateServiceFailures(log as never, failed, fanout.streamed);
    expect(log.error).toHaveBeenCalledWith('serviceFailed', { service: 'install-web', message: 'Exited with code 1.' });
    expect(log.raw).not.toHaveBeenCalled();
  });

  it('still prints the tail for a service whose output did not stream (nobody listened, or a new run started)', () => {
    const unheard = createRunProgressFanout();
    unheard.progress.output({ serviceId: 'install-web', text: REFUSAL, at: 1 });
    const log = { error: vi.fn(), raw: vi.fn() };
    narrateServiceFailures(log as never, failed, unheard.streamed);
    expect(log.raw).toHaveBeenCalledWith(`  ${REFUSAL}\r\n`);

    const rerun = createRunProgressFanout();
    rerun.listen({ stage: () => undefined, output: () => undefined });
    rerun.progress.output({ serviceId: 'install-web', text: REFUSAL, at: 1 });
    rerun.progress.stage({ stage: 'preparing', what: 'files' });
    expect(rerun.streamed('install-web')).toBe(false);
  });

  it('a child environment\'s boot does not reset what the parent run streamed', () => {
    const fanout = createRunProgressFanout();
    fanout.listen({ stage: () => undefined, output: () => undefined });
    fanout.progress.output({ serviceId: 'web', text: 'ready', at: 1 });
    fanout.progress.stage({ stage: 'preparing', what: 'runtime', host: 'preview.builderforce.ai', environment: 'api' });
    expect(fanout.streamed('web')).toBe(true);
  });
});
