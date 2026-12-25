import { describe, expect, it } from 'vitest';
import { brainRequestError, FAILOVER_DISABLED } from '@seanhogg/builderforce-brain-embedded';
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

  it('regression: a Canvas turn that stopped because failover is off is the banner (its remedy opens the failover control), not a plain system row', () => {
    const gateway = brainRequestError(429, { error: { message: 'busy', code: FAILOVER_DISABLED, reason: 'auto_select_off', type: 'rate_limit_error' } });
    expect(modelRefusalAction(gateway)).toEqual({ kind: 'failover_off' });
    // The pick-first transport's own stop under policy `none` carries the same marker.
    const marked = Object.assign(new Error('down'), { failoverDisabled: true });
    expect(modelRefusalAction(marked)).toEqual({ kind: 'failover_off' });
  });

  it('regression: the canvas banner offers Download for adapter_base_missing (and model_not_downloaded), carrying the ref', () => {
    // A base this host's download can fetch (its own local ref) carries the ref to download.
    expect(modelRefusalAction(new Error('adapter_base_missing: local/bfi/tenant-b1'))).toEqual({ kind: 'adapter_base_missing', model: 'local/bfi/tenant-b1' });
    expect(modelRefusalAction(new Error('model_not_downloaded: hf:acme/base'))).toEqual({ kind: 'model_not_downloaded', model: 'hf:acme/base' });
  });

  it('regression: a missing base no download here can fetch is still the banner, naming the base (label) with no ref to download', () => {
    expect(modelRefusalAction(new Error('adapter_base_missing: some/base-ref'))).toEqual({ kind: 'adapter_base_missing', label: 'some/base-ref' });
  });

  it('regression: an unresponsive model is the banner too', () => {
    const error = Object.assign(new Error('stalled'), { errorAction: { kind: 'model_unresponsive', model: 'or/a' } });
    expect(modelRefusalAction(error)).toEqual({ kind: 'model_unresponsive', model: 'or/a' });
  });
});
