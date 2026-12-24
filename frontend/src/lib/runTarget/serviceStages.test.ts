import { describe, expect, it } from 'vitest';
import type { ApplicationRuntime, ServiceLogEntry } from '@seanhogg/builderforce-webcontainers/app';
import type { RunLogLine } from './runTarget';
import type { RunStageEvent } from './runProgress';
import { watchServiceStages } from './serviceStages';

type StateChange = Parameters<Parameters<ApplicationRuntime['onStateChange']>[0]>[0];

/** A fake application runtime: state changes on demand, and a log stream the test writes to. */
function fakeApp() {
  const listeners = new Set<(change: StateChange) => void>();
  let controller!: ReadableStreamDefaultController<ServiceLogEntry>;
  const stream = new ReadableStream<ServiceLogEntry>({ start: (c) => { controller = c; } });
  return {
    app: {
      onStateChange(listener: (change: StateChange) => void) {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
      },
      logs: () => stream,
    },
    change: (serviceId: string, from: StateChange['from'], to: StateChange['to']) => listeners.forEach((l) => l({ serviceId, from, to })),
    print: (serviceId: string, text: string, source: ServiceLogEntry['source'] = 'output') => controller.enqueue({ serviceId, text, at: 1, source }),
    close: () => controller.close(),
    listening: () => listeners.size,
  };
}

const COMMANDS: Record<string, string> = { install: 'npm install', web: 'npm run dev' };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function watch(fake: ReturnType<typeof fakeApp>) {
  const stages: RunStageEvent[] = [];
  const lines: RunLogLine[] = [];
  const stop = watchServiceStages(fake.app, { stage: (e) => stages.push(e), output: (l) => lines.push(l) }, {
    commandOf: (id) => COMMANDS[id],
    urlOf: (id) => (id === 'web' ? 'https://abc-preview.builderforce.ai/' : undefined),
  });
  return { stages, lines, stop };
}

describe('watchServiceStages', () => {
  it('regression: each service stage of a manifest run is reported as it happens, with its command and URL', () => {
    const fake = fakeApp();
    const { stages } = watch(fake);
    fake.change('install', 'preparing', 'starting');
    fake.change('install', 'starting', 'ready');
    fake.change('web', 'preparing', 'starting');
    fake.change('web', 'starting', 'ready');
    expect(stages).toEqual([
      { stage: 'installing', serviceId: 'install', command: 'npm install' },
      { stage: 'ready', serviceId: 'install' },
      { stage: 'starting', serviceId: 'web', command: 'npm run dev' },
      { stage: 'ready', serviceId: 'web', url: 'https://abc-preview.builderforce.ai/' },
    ]);
  });

  it('regression: a failed service names the step it failed at', () => {
    const fake = fakeApp();
    const { stages } = watch(fake);
    fake.change('install', 'starting', 'failed');
    fake.change('web', 'starting', 'failed');
    expect(stages).toEqual([
      { stage: 'failed', step: 'installing', serviceId: 'install' },
      { stage: 'failed', step: 'starting', serviceId: 'web' },
    ]);
  });

  it('regression: install output streams to the terminal line by line as it arrives', async () => {
    const fake = fakeApp();
    const { lines } = watch(fake);
    fake.print('install', 'added 212 packages in 9s');
    await flush();
    expect(lines.map((line) => line.text)).toEqual(['added 212 packages in 9s']);
    fake.print('install', 'exited with code 0', 'runtime');
    await flush();
    expect(lines.at(-1)).toEqual({ serviceId: 'install', text: 'exited with code 0', at: 1, source: 'runtime' });
  });

  it('stops listening once the application is disposed (its log stream closes) or on stop', async () => {
    const disposed = fakeApp();
    watch(disposed);
    disposed.close();
    await flush();
    expect(disposed.listening()).toBe(0);

    const stopped = fakeApp();
    const { stop, stages } = watch(stopped);
    stop();
    stopped.change('web', 'preparing', 'starting');
    expect(stages).toEqual([]);
  });
});
