// No `'use client'`: this module exports a hook and pure functions, not a component (the `domainExtras.tsx` rule).

import { useEffect } from 'react';
import type { RunLog } from '@/lib/runLog';
import type { RunLogLine } from '@/lib/runTarget/runTarget';
import { runStepOf, type RunProgressFanout, type RunStageEvent, type RunStep } from '@/lib/runTarget/runProgress';

const DIM = '\x1b[2m';
const RESET = '\x1b[0m';

/**
 * The terminal line for one stage of a starting run — the SAME event that moves the preview's progress list
 * ({@link useRunStageNarration}). Our own words, through the run log's translator (`ide.runLog.*`).
 */
export function narrateRunStage(log: Pick<RunLog, 'step' | 'ok' | 'error'>, event: RunStageEvent): void {
  switch (event.stage) {
    case 'preparing':
      if (event.what === 'files') return log.step('stepPreparing');
      if (event.what === 'mounting') return log.step('stepMounting');
      if (event.what === 'runtime') {
        return event.environment
          ? log.step('stageChildRuntime', { environment: event.environment, host: event.host })
          : log.step('stageRuntime', { host: event.host });
      }
      return event.environment
        ? log.ok('stageChildMounted', { environment: event.environment, count: event.count })
        : log.ok('mounted', { count: event.count });
    case 'installing':
      // A manifest's install service is known by its command, so it always has one.
      return event.serviceId && event.command
        ? log.step('stageInstalling', { service: event.serviceId, command: event.command })
        : log.step('stepInstalling');
    case 'starting':
      if (!event.serviceId) return log.step('startingDevServer');
      return event.command
        ? log.step('stageStarting', { service: event.serviceId, command: event.command })
        : log.step('stageStartingNoCommand', { service: event.serviceId });
    case 'ready':
      if (!event.serviceId) return event.url ? log.ok('devServerReady', { url: event.url }) : undefined;
      return event.url
        ? log.ok('stageReadyAt', { service: event.serviceId, url: event.url })
        : log.ok('stageReady', { service: event.serviceId });
    case 'failed':
      return log.error('stageFailed', { step: event.step ?? 'preparing' });
  }
}

/**
 * One line a service printed, verbatim (tool output is never translated), under its service's name; the runtime's own
 * notes about the service (a restart, an exit) dimmed.
 */
export function narrateRunOutput(log: Pick<RunLog, 'raw'>, line: RunLogLine): void {
  const text = line.text.replace(/\r?\n/g, '\r\n');
  const prefix = `${DIM}[${line.serviceId}]${RESET} `;
  log.raw(line.source === 'runtime' ? `${prefix}${DIM}${text}${RESET}\r\n` : `${prefix}${text}\r\n`);
}

/**
 * While mounted: every stage the run reports (through `fanout`) moves the preview's step AND writes its terminal line,
 * and every line a service prints is written to the terminal as it arrives.
 */
export function useRunStageNarration(fanout: RunProgressFanout, log: RunLog, setStep: (step: RunStep) => void): void {
  useEffect(() => fanout.listen({
    stage(event) {
      const step = runStepOf(event);
      if (step) setStep(step);
      narrateRunStage(log, event);
    },
    output: (line) => narrateRunOutput(log, line),
  }), [fanout, log, setStep]);
}
