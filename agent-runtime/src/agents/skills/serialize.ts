import { resolveProcessScopedMap } from "../../shared/process-scoped-map.js";

/** Shared by every bundled copy of this module in the process, so one key has one queue. */
const QUEUES = resolveProcessScopedMap<Promise<unknown>>(Symbol.for("builderforce.serializeByKey"));

/** Runs the tasks of one key one after another; a failed task does not stop the next. */
export async function serializeByKey<T>(key: string, task: () => Promise<T>) {
  const prev = QUEUES.get(key) ?? Promise.resolve();
  const next = prev.then(task, task);
  QUEUES.set(key, next);
  try {
    return await next;
  } finally {
    if (QUEUES.get(key) === next) {
      QUEUES.delete(key);
    }
  }
}
