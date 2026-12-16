/**
 * What the Brain's model port adds to its stream (PRD 35 §4 WS4): two rules of the request, not of the stream, so they sit beside
 * `brainModelTransport` instead of in it.
 *
 *   - the host's fallback ({@link brainModelRules}): a stalled model fails over onto the one the host picks from what the run
 *     already tried (`BrainRunRequest.pickFallbackModel`, which the web and Rovr hosts answer with `nextFallbackModel`);
 *   - a host that advertises tools but cannot run them ({@link withoutUncallableTurns}, applied by the prepared run): a call
 *     nobody can execute is not a call, so the turn is a final answer.
 */

import type { ModelTransport } from '@builderforce/agent-run';
import { nextFallbackModel } from '@builderforce/agent-stall';
import type { BrainRunRequest } from '../runStore/runTypes';

type ModelRulesRequest = Pick<BrainRunRequest, 'pickFallbackModel' | 'excludeModels' | 'excludeModelsBinding' | 'onExcludedModelServed'>;

export function brainModelRules(model: ModelTransport, req: ModelRulesRequest): ModelTransport {
  const { pickFallbackModel } = req;
  const bound = req.excludeModelsBinding ? [...(req.excludeModels ?? [])] : [];
  if (!bound.length) return pickFallbackModel ? { ...model, pickFallback: (tried: readonly string[]) => pickFallbackModel(tried) } : model;
  return bindExclusion(model, bound, pickFallbackModel, req.onExcludedModelServed);
}

/**
 * A run whose exclusion is BINDING (a reviewer must not run on a model that wrote the change). The gateway treats `excludeModels` as a
 * hint, so the client holds the line where IT chooses:
 *   - failover: the successor is picked as if every excluded model had already been tried (the host's picker, else the shared selector
 *     over the transport's surface), so it can never land on one;
 *   - a model the policy itself asked for that is excluded, and is not a hard pin, is dropped so the gateway routes around it;
 *   - a turn an excluded model served anyway is told to `onServed` (once per model).
 */
function bindExclusion(model: ModelTransport, bound: readonly string[], picker: BrainRunRequest['pickFallbackModel'], onServed: BrainRunRequest['onExcludedModelServed']): ModelTransport {
  const own = model.pickFallback?.bind(model);
  const pick = own ? composedPick(own, bound) : picker ?? ((tried: readonly string[]) => nextFallbackModel(model.fallbackSurface?.(), tried));
  const told = new Set<string>();
  /** One call path (a turn, or the compaction summary) held to the exclusion. */
  const bind = (call: ModelTransport['complete']): ModelTransport['complete'] => async (request, signal) => {
    const { model: askedModel, ...unpinned } = request;
    const asked = askedModel && bound.includes(askedModel) && !request.strict ? unpinned : request;
    const done = await call(asked, signal);
    if (done.model && bound.includes(done.model) && !told.has(done.model)) {
      told.add(done.model);
      onServed?.(done.model);
    }
    return done;
  };
  const summarize = model.summarize?.bind(model);
  return {
    ...model,
    pickFallback: (tried: readonly string[]) => pick([...tried, ...bound]),
    complete: bind(model.complete.bind(model)),
    ...(summarize ? { summarize: bind(summarize) } : {}),
  };
}

/** The transport's own picker, held to the exclusion: an excluded answer is skipped by asking again with it marked tried. */
function composedPick(own: NonNullable<ModelTransport['pickFallback']>, bound: readonly string[]): (tried: readonly string[]) => string | undefined {
  return (tried) => {
    const asked = [...tried];
    for (let attempt = 0; attempt <= bound.length; attempt += 1) {
      const next = own(asked);
      if (!next || !bound.includes(next)) return next;
      asked.push(next);
    }
    return undefined;
  };
}

/** The turns of a host that cannot run a tool carry no calls ("a tool call nobody can execute is not a tool call"). */
export function withoutUncallableTurns(model: ModelTransport, req: Pick<BrainRunRequest, 'runTool'>): ModelTransport {
  if (req.runTool) return model;
  return { ...model, complete: async (request, signal) => ({ ...(await model.complete(request, signal)), toolCalls: [] }) };
}
