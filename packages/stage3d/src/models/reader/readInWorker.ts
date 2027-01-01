/**
 * READ A MODEL FILE OFF THE PAGE, within a time that is the same for every file. When it is up the worker is ended and the file refused;
 * so it is when the caller leaves. Where there is no worker the same steps run on the page, a slice at a time, for no longer than that.
 */

import { finishInSlices, type Steps } from '../mesh/steps';
import { ModelRefused } from '../modelLimits';
import { giveUpWorkers, hireWorker, releaseWorker, type AnswerOf, type AskOf, type ReaderIn, type ReaderWorker } from './readerWorkers';
import type { ReaderJobs } from './readerJobs';

/** How long one file may take to be read. The largest office that may be written was measured at 46 to 58 seconds on a busy computer. */
export const READ_MS = 180_000;
/** How long a worker may take to say that it runs: its script may have to be downloaded first. */
const START_MS = 20_000;

const tooLong = (): ModelRefused => new ModelRefused('too-complex');

/** The same work, ended once it has taken too long. Only its own time counts, not what the page does between two slices. */
function* withinTime<T>(steps: Steps<T>): Steps<T> {
  let spent = 0;
  try {
    for (;;) {
      const began = performance.now();
      const step = steps.next();
      if (step.done) return step.value;
      spent += performance.now() - began;
      if (spent > READ_MS) throw tooLong();
      yield;
    }
  } finally {
    steps.return(undefined as never);
  }
}

/** What a worker answers. Null: it does not run in this host. */
function answerFrom(worker: ReaderWorker, asked: ReaderIn, signal?: AbortSignal): Promise<{ answer: unknown } | null> {
  return new Promise((resolve, reject) => {
    let started = false;
    const end = (sound: boolean, tell: () => void): void => {
      clearTimeout(waiting);
      signal?.removeEventListener('abort', leave);
      releaseWorker(worker, sound);
      tell();
    };
    const leave = (): void => end(false, () => reject(signal!.reason as Error));
    /** It ended by itself: before it began, this host does not run it; after, the file was more than it has memory for. */
    const lost = (reason: unknown): void => end(false, () => {
      if (started) { reject(new ModelRefused('out-of-memory', {}, { cause: reason })); return; }
      giveUpWorkers(reason);
      resolve(null);
    });
    let waiting = setTimeout(() => lost(new Error('it did not start')), START_MS);
    signal?.addEventListener('abort', leave, { once: true });
    worker.onerror = lost;
    worker.onmessageerror = lost;
    worker.onmessage = ({ data }) => {
      if (data.type === 'started') {
        started = true;
        clearTimeout(waiting);
        waiting = setTimeout(() => end(false, () => reject(tooLong())), READ_MS);
      } else if (data.type === 'done') end(true, () => resolve({ answer: data.answer }));
      else if (data.type === 'refused') end(true, () => reject(new ModelRefused(data.code, data.detail)));
      else end(true, () => reject(new Error(data.message)));
    };
    if (signal?.aborted) { leave(); return; }
    try {
      // The file is copied, not handed over: without a worker it is still needed here.
      worker.postMessage(asked);
    } catch (error) {
      end(false, () => reject(error as Error));
    }
  });
}

/** `steps`: the job itself, for a host without a worker. Once `signal` aborts, the work ends and its reason is thrown. */
export async function readInWorker<Kind extends keyof ReaderJobs>(
  kind: Kind, ask: AskOf<Kind>, steps: (ask: AskOf<Kind>) => Steps<AnswerOf<Kind>>, signal?: AbortSignal,
): Promise<AnswerOf<Kind>> {
  signal?.throwIfAborted();
  const worker = await hireWorker(signal);
  const read = worker && (await answerFrom(worker, { kind, ask } as ReaderIn, signal));
  return read ? read.answer as AnswerOf<Kind> : finishInSlices(withinTime(steps(ask)), signal);
}
