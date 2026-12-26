import { describe, expect, it } from 'vitest';
import { BrainRequestError, chatErrorAction } from './chatError';
import { unfitError } from './pageEngines/bfiErrors';

/** A model of a family no local engine loads: every refusal reaches the ONE verdict the banner localizes. */
const VERDICT = { kind: 'local_engine_failed', engineCode: 'architecture_unsupported' };

describe('chatErrorAction - a model family no local engine loads', () => {
  it("regression: the API's 422 is the engine verdict, by its code alone", () => {
    const error = new BrainRequestError('Model bot is a llama model.', { status: 422, code: 'architecture_unsupported' });
    expect(chatErrorAction(error)).toEqual(VERDICT);
  });

  it('regression: a saved error row (text only) is the same verdict', () => {
    expect(chatErrorAction('architecture_unsupported: Model bot is a llama model.')).toEqual(VERDICT);
  });

  it("regression: the page engine's refusal keeps the code; any other misfit stays model_unfit", () => {
    const refused = unfitError('architecture_unsupported');
    expect(refused).toMatchObject({ status: 503, code: 'architecture_unsupported' });
    expect(chatErrorAction(refused)).toEqual(VERDICT);
    expect(unfitError('insufficient_memory')).toMatchObject({ status: 503, code: 'model_unfit' });
    expect(unfitError('architecture_unsupported', 'device lost')).toMatchObject({ code: 'gpu_lost' });
  });
});
