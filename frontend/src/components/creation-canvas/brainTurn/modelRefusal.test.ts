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
});
