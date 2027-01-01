/** What the worker answers to one file. Nothing it throws is lost: a refusal keeps its reason, and any other error its words. */

import { transferablesOf } from '@builderforce/code/schedule';
import { finish, type Steps } from '../mesh/steps';
import { ModelRefused } from '../modelLimits';
import { READER_JOBS } from './readerJobs';
import type { ReaderIn, ReaderOut } from './readerWorkers';

/** How deep the lists lie in an answer: answer, twin, models, model, meshes, mesh, colours, numbers. */
const ANSWER_DEPTH = 8;

export function replyTo({ kind, ask }: ReaderIn, reply: (message: ReaderOut, transfer?: Transferable[]) => void): void {
  reply({ type: 'started' });
  try {
    const job = READER_JOBS[kind] as (asked: typeof ask) => Steps<unknown>;
    const answer = finish(job(ask));
    reply({ type: 'done', answer }, transferablesOf(answer, ANSWER_DEPTH));
  } catch (error) {
    if (error instanceof ModelRefused) reply({ type: 'refused', code: error.code, detail: error.detail });
    else reply({ type: 'failed', message: error instanceof Error ? error.message : String(error) });
  }
}
