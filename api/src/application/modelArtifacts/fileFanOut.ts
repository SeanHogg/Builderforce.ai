/**
 * One storage call per file of an artifact, a bounded number at a time (over `mapWithConcurrency`,
 * the api's one pool): a bundle of 64 files otherwise pays 64 storage round trips end to end.
 *
 * Failure rule, which is why this is not a bare `mapWithConcurrency`: no new call starts after one
 * fails, and the failure is thrown only once every call already in flight has SETTLED. A caller
 * that compensates (deletes or aborts what was written) then sees everything that was written.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { mapWithConcurrency } from '../runtime/boundedPool';

/**
 * A Worker invocation holds at most six connections waiting on response headers; more would only
 * queue. An init that also has abandoned uploads to abort runs two fan-outs, which then share the six.
 */
export const FILE_FAN_OUT = 6;

/** `work` over `files`, at most {@link FILE_FAN_OUT} in flight, answers in `files` order; throws the first failure. */
export async function fanOutFiles<F, R>(files: readonly F[], work: (file: F) => Promise<R>): Promise<R[]> {
  const failures: unknown[] = [];
  const out = await mapWithConcurrency(files, FILE_FAN_OUT, async (file): Promise<R | undefined> => {
    if (failures.length > 0) return undefined;
    try {
      return await work(file);
    } catch (error) {
      // The first failure is thrown below, to the caller; one already in flight behind it is reported here.
      if (failures.push(error) > 1) reportCaughtError(error, { source: 'modelArtifacts.fileFanOut', operation: 'laterFailure', level: 'warning' });
      return undefined;
    }
  });
  if (failures.length > 0) throw failures[0];
  return out as R[];
}
