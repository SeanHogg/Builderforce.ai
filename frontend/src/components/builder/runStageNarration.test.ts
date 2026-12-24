import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { createRunLog } from '@/lib/runLog';
import { createRunProgressFanout, type RunStageEvent, type RunStep } from '@/lib/runTarget/runProgress';
import { narrateRunOutput, narrateRunStage, useRunStageNarration } from './runStageNarration';

const t = (key: string, values?: Record<string, string | number>) => (values ? `${key} ${JSON.stringify(values)}` : key);
// eslint-disable-next-line no-control-regex
const plain = (text: string) => text.replace(/\x1b\[[0-9;]*m/g, '');

function terminal() {
  const written: string[] = [];
  return { log: createRunLog((data) => written.push(data), t), text: () => plain(written.join('')), written };
}

describe('narrateRunStage', () => {
  it('regression: each boot stage writes a terminal line', () => {
    const events: Array<[RunStageEvent, string]> = [
      [{ stage: 'preparing', what: 'files' }, 'stepPreparing'],
      [{ stage: 'preparing', what: 'runtime', host: 'preview.builderforce.ai' }, 'stageRuntime {"host":"preview.builderforce.ai"}'],
      [{ stage: 'preparing', what: 'mounted', count: 14 }, 'mounted {"count":14}'],
      [{ stage: 'installing', serviceId: 'install', command: 'npm install' }, 'stageInstalling {"service":"install","command":"npm install"}'],
      [{ stage: 'starting', serviceId: 'web', command: 'npm run dev' }, 'stageStarting {"service":"web","command":"npm run dev"}'],
      [{ stage: 'starting', serviceId: 'db' }, 'stageStartingNoCommand {"service":"db"}'],
      [{ stage: 'ready', serviceId: 'web', url: 'https://abc-preview.builderforce.ai/' }, 'stageReadyAt {"service":"web","url":"https://abc-preview.builderforce.ai/"}'],
      [{ stage: 'ready', serviceId: 'db' }, 'stageReady {"service":"db"}'],
      [{ stage: 'failed', step: 'installing' }, 'stageFailed {"step":"installing"}'],
    ];
    for (const [event, line] of events) {
      const term = terminal();
      narrateRunStage(term.log, event);
      expect(term.text(), JSON.stringify(event)).toContain(line);
    }
  });

  it('the workspace dev-server path keeps its own lines (no service)', () => {
    const term = terminal();
    narrateRunStage(term.log, { stage: 'preparing', what: 'mounting' });
    narrateRunStage(term.log, { stage: 'installing' });
    narrateRunStage(term.log, { stage: 'starting' });
    narrateRunStage(term.log, { stage: 'ready', url: 'http://localhost:5173' });
    expect(term.text()).toContain('stepMounting');
    expect(term.text()).toContain('stepInstalling');
    expect(term.text()).toContain('startingDevServer');
    expect(term.text()).toContain('devServerReady {"url":"http://localhost:5173"}');
  });
});

describe('narrateRunOutput', () => {
  it('writes a service line verbatim under the service name, one terminal line each', () => {
    const term = terminal();
    narrateRunOutput(term.log, { serviceId: 'install', text: 'npm warn deprecated inflight@1.0.6\nadded 212 packages', at: 1 });
    expect(term.text()).toBe('[install] npm warn deprecated inflight@1.0.6\r\nadded 212 packages\r\n');
  });
});

describe('useRunStageNarration', () => {
  it('regression: the preview step list and the terminal are driven by the same stage event', () => {
    const fanout = createRunProgressFanout();
    const term = terminal();
    const steps: RunStep[] = [];
    const { unmount } = renderHook(() => useRunStageNarration(fanout, term.log, (step) => steps.push(step)));
    fanout.progress.stage({ stage: 'installing', serviceId: 'install', command: 'npm install' });
    fanout.progress.output({ serviceId: 'install', text: 'added 212 packages', at: 1 });
    fanout.progress.stage({ stage: 'starting', serviceId: 'web', command: 'npm run dev' });
    expect(steps).toEqual(['installing', 'starting']);
    expect(term.text()).toContain('stageInstalling');
    expect(term.text()).toContain('[install] added 212 packages');
    expect(term.text()).toContain('stageStarting');
    unmount();
    fanout.progress.stage({ stage: 'starting', serviceId: 'api' });
    expect(steps).toHaveLength(2);
  });
});
