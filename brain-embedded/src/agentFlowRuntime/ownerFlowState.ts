/**
 * What an owner run knows about the models behind its change, as ONE implementation both hosts bind: which of its children are
 * writers still in flight, which models have served the change so far, which the reviewer must avoid, and which same-model notices
 * the person has already been told. A reviewer never runs on a model that wrote the change:
 *
 *  - it waits until every in-flight writer of the same owner has served a turn (or finished), so the models to avoid are KNOWN, which
 *    matters when the owner spawns the writer and the reviewer in one batch of parallel tool calls;
 *  - its exclusion is BINDING (`excludeModelsBinding`): failover never routes it onto an excluded model, and a turn an excluded model
 *    served anyway is reported and raises the same-model notice;
 *  - a reviewer pinned to a model that wrote the change keeps the person's pin and is told, once per owner run, that it is no second opinion.
 *
 * The state lives for ONE owner run: the host disposes it when that run ends, so a long session does not accumulate writers.
 */
import { flowPickFields, flowRoleOf, sameModelReviewOf, type ChildFlowModel } from './childFlowPlan';

/** A child run's key: a number on the editor, a string on the web. */
export type WriterKey = string | number;

/** The models a reviewer avoids: the owner's requested model, the models that served the owner's turns, and those that served its writers'. */
export function reviewerExcludedModels(requested: string | undefined, ownerServed: readonly string[], writerServed: readonly string[]): string[] {
  return [...new Set([...(requested ? [requested] : []), ...ownerServed, ...writerServed].filter(Boolean))];
}

export interface OwnerFlowPorts<K extends WriterKey> {
  /** The model the owner was asked to run on (undefined under auto routing). */
  ownerRequested(): string | undefined;
  /** The models that actually served the owner's turns so far (`servedModelsOf`). */
  ownerServed(): readonly string[];
  /** The models that actually served a child's turns so far (empty until its first). */
  servedBy(key: K): readonly string[];
  /** Tell the person (localized by the host) a review is not a second opinion. */
  notifySameModel(model: string): void;
  /** Where a wait that gave up, or a model that served against the exclusion, is reported. */
  report(what: string, error: unknown): void;
  /** How often the wait looks at the writers (default 150 ms). */
  pollMs?: number;
  /** The longest a reviewer waits for a writer's first turn before it routes with what is known (default 2 minutes). */
  maxWaitMs?: number;
}

/** The model fields of a child's run: the shared pick, plus the binding of a reviewer's exclusion. */
export type FlowChildPick = ReturnType<typeof flowPickFields> & {
  excludeModelsBinding?: true;
  onExcludedModelServed?: (model: string) => void;
};

export interface OwnerFlowState<K extends WriterKey> {
  /** A writer child (an editing role run as a clone) is starting: a reviewer of this owner waits for its first turn. `done` when it settles. */
  beginWriter(key: K): { done(): void };
  /** The model fields of a child of `role`. A reviewer first waits for the in-flight writers. */
  pickFor(role: string, flow: ChildFlowModel | undefined, base: Parameters<typeof flowPickFields>[1], signal?: AbortSignal): Promise<FlowChildPick>;
  /** The owner run ended: forget its writers and the notices told. */
  dispose(): void;
}

const sleep = (ms: number, signal?: AbortSignal): Promise<void> => new Promise((resolve) => {
  if (signal?.aborted) return resolve();
  const timer = setTimeout(done, ms);
  function done(): void { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve(); }
  signal?.addEventListener('abort', done);
});

export function createOwnerFlowState<K extends WriterKey>(ports: OwnerFlowPorts<K>): OwnerFlowState<K> {
  const writers: Array<{ key: K; settled: boolean }> = [];
  const told = new Set<string>();
  const noteSameModel = (model: string): void => {
    if (told.has(model)) return;
    told.add(model);
    ports.notifySameModel(model);
  };
  const waitForWriters = async (signal?: AbortSignal): Promise<void> => {
    const startedAt = Date.now();
    const maxWaitMs = ports.maxWaitMs ?? 120_000;
    for (;;) {
      const pending = writers.filter((writer) => !writer.settled && ports.servedBy(writer.key).length === 0);
      if (!pending.length || signal?.aborted) return;
      if (Date.now() - startedAt >= maxWaitMs) {
        ports.report('a code child had not served a turn in time; the reviewer routes without its models', new Error(`waited ${maxWaitMs} ms for ${pending.map((writer) => String(writer.key)).join(', ')}`));
        return;
      }
      await sleep(ports.pollMs ?? 150, signal);
    }
  };
  return {
    beginWriter(key) {
      const writer = { key, settled: false };
      writers.push(writer);
      return { done: () => { writer.settled = true; } };
    },
    async pickFor(role, flow, base, signal) {
      const reviewer = flowRoleOf(role) === 'reviewer';
      if (reviewer) await waitForWriters(signal);
      const known = reviewer ? reviewerExcludedModels(ports.ownerRequested(), ports.ownerServed(), writers.flatMap((writer) => [...ports.servedBy(writer.key)])) : [];
      const pick = flowPickFields(flow, base, known);
      const same = reviewer ? flow?.sameModelReview ?? sameModelReviewOf(flow, known) : undefined;
      if (same) noteSameModel(same);
      if (!reviewer || !pick.excludeModels?.length) return pick;
      return {
        ...pick,
        excludeModelsBinding: true,
        onExcludedModelServed: (model) => {
          ports.report('the reviewer was served by a model that wrote the change', new Error(`${model} served the review although it was excluded`));
          noteSameModel(model);
        },
      };
    },
    dispose() {
      writers.length = 0;
      told.clear();
    },
  };
}
