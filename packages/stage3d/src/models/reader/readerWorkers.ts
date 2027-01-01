/**
 * THE WORKERS THAT READ MODEL FILES, and who gets one. A file somebody else made is never read on the page: it may be made to take for
 * ever. At most `READERS` work at a time, each on one file, so one that is stuck holds up no more than its own place. A worker is kept
 * for a moment for the next file, and ended for good when its file took too long or nobody wants it any more.
 *
 * How one is started is the host's to say (`setModelReaderWorker`, over the ONE `workerSeam`): a VS Code webview may not do it the way a
 * page does.
 */

import { workerSeam, type HostWorker } from '@builderforce/code/schedule';
import type { ModelRefusal, ModelRefusalDetail } from '../modelLimits';
import type { ReaderJobs } from './readerJobs';

/** What a job is asked. */
export type AskOf<Kind extends keyof ReaderJobs> = Parameters<ReaderJobs[Kind]>[0];
/** What a job answers: nothing of the file but what was checked, in lists and buffers of our own. */
export type AnswerOf<Kind extends keyof ReaderJobs> = ReturnType<ReaderJobs[Kind]> extends Generator<void, infer Answer, void> ? Answer : never;

export type ReaderIn = { [Kind in keyof ReaderJobs]: { kind: Kind; ask: AskOf<Kind> } }[keyof ReaderJobs];
export type ReaderOut =
  /** The worker runs, and begins with the file. */
  | { type: 'started' }
  | { type: 'done'; answer: unknown }
  /** A `ModelRefused`, whose class a message does not keep. */
  | { type: 'refused'; code: ModelRefusal; detail: ModelRefusalDetail }
  | { type: 'failed'; message: string };

export type ReaderWorker = HostWorker<ReaderIn, ReaderOut, Transferable>;

/** How many files are read at a time. */
export const READERS = 3;
/** How long a worker with nothing to do is kept. */
const KEPT_MS = 5_000;

/** By default the package's own worker, in the form a bundler finds (the constructor has to be written out here, behind `typeof window`). Null where there is none. */
const seam = workerSeam<ReaderWorker>(() => (typeof window !== 'undefined' && typeof Worker !== 'undefined'
  ? new Worker(new URL('./modelReader.worker.ts', import.meta.url), { type: 'module', name: 'model-reader' }) as unknown as ReaderWorker
  : null));
const resting = new Map<ReaderWorker, ReturnType<typeof setTimeout>>();
const waiting: (() => void)[] = [];
let working = 0;
/** A worker could not be started here, so none is tried again. */
let broken = false;

/** How this host starts a worker that reads model files; null is the package's own way. Call it before the first file is read. */
export function setModelReaderWorker(spawn: (() => ReaderWorker | null) | null): void {
  for (const [worker, ending] of resting) {
    clearTimeout(ending);
    worker.terminate();
  }
  resting.clear();
  broken = false;
  seam.set(spawn);
}

/** Model files are read on the page from now on. Told once, as it is slower and the host can mend it. */
export function giveUpWorkers(reason: unknown): void {
  if (!broken) console.warn('[model reader] no worker could be started, so model files are read on the page', reason);
  broken = true;
}

/** A worker for one file, or null when this host has none. Waits while as many as may are at work. */
export async function hireWorker(signal?: AbortSignal): Promise<ReaderWorker | null> {
  if (broken) return null;
  if (working >= READERS) {
    await new Promise<void>((resolve, reject) => {
      const turn = (): void => { signal?.removeEventListener('abort', leave); resolve(); };
      const leave = (): void => { waiting.splice(waiting.indexOf(turn), 1); reject(signal!.reason as Error); };
      waiting.push(turn);
      signal?.addEventListener('abort', leave, { once: true });
    });
  } else working += 1;
  // From here on it has a place, which `leavePlace` passes on.
  const [known] = resting;
  if (known) {
    clearTimeout(known[1]);
    resting.delete(known[0]);
    return known[0];
  }
  let worker: ReaderWorker | null = null;
  try {
    worker = broken ? null : seam.spawn();
  } catch (reason) {
    giveUpWorkers(reason);
  }
  if (!worker) leavePlace();
  return worker;
}

/** The place goes to the one that waits longest. */
function leavePlace(): void {
  const next = waiting.shift();
  if (next) next(); else working -= 1;
}

/** Done with a worker. `sound`: it can read another file; any other one is ended, whatever it is doing. */
export function releaseWorker(worker: ReaderWorker, sound: boolean): void {
  worker.onmessage = null;
  worker.onerror = null;
  worker.onmessageerror = null;
  if (sound) resting.set(worker, setTimeout(() => { resting.delete(worker); worker.terminate(); }, KEPT_MS));
  else worker.terminate();
  leavePlace();
}
