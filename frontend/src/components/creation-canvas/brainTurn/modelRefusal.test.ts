import { describe, expect, it } from 'vitest';
import { brainRequestError } from '@seanhogg/builderforce-brain-embedded';
import { modelRefusalAction } from './modelRefusal';

describe('modelRefusalAction', () => {
  it('holds a chat-only pinned model refusing tools as the board refusal, so the banner offers "Pick a model"', () => {
    const refused = brainRequestError(400, { error: { code: 'tools_unsupported', message: 'tools_unsupported' } });
    expect(modelRefusalAction(refused)).toEqual({ kind: 'model_lacks_tools' });
  });

  it('leaves an ordinary request failure to the transcript', () => {
    expect(modelRefusalAction(brainRequestError(400, { error: 'bad' }))).toBeNull();
  });

  it('regression: a refusal the shared run left on its snapshot (errorAction on the thrown error) is still the banner', () => {
    const error = Object.assign(new Error('no model'), { errorAction: { kind: 'model_lacks_tools' } });
    expect(modelRefusalAction(error)).toEqual({ kind: 'model_lacks_tools' });
  });
});
