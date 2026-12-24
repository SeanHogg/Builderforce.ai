import { describe, expect, it } from 'vitest';
import { LOCAL_MODEL_CATALOG } from '@seanhogg/builderforce-local-inference';
import { BrainRequestError, chatErrorAction, parseAdapterBaseMissing, parseModelNotDownloaded } from './chatError';

describe('parseAdapterBaseMissing', () => {
  it('reads the base ref after `adapter_base_missing:`', () => {
    expect(parseAdapterBaseMissing('adapter_base_missing: hf:acme/base-7b-q4.gguf')).toBe('hf:acme/base-7b-q4.gguf');
  });
  it('finds it inside a wrapped message and stops at punctuation', () => {
    expect(parseAdapterBaseMissing('Error: adapter_base_missing: bfi:llama-3.2-1b, retry later')).toBe('bfi:llama-3.2-1b');
  });
  it('is undefined for other failures and for a code with no ref', () => {
    expect(parseAdapterBaseMissing('model_not_downloaded: x')).toBeUndefined();
    expect(parseAdapterBaseMissing('adapter_base_missing')).toBeUndefined();
  });
});

describe('parseModelNotDownloaded', () => {
  it('names the ref when the store appended one', () => {
    expect(parseModelNotDownloaded(undefined, 'model_not_downloaded: bfi:bonsai-4b')).toEqual({ model: 'bfi:bonsai-4b' });
  });
  it('is the bare verdict when only the word (or the code) is present', () => {
    expect(parseModelNotDownloaded(undefined, 'model_not_downloaded')).toEqual({});
    expect(parseModelNotDownloaded('model_not_downloaded', 'Service Unavailable')).toEqual({});
  });
  it('is null for anything else', () => {
    expect(parseModelNotDownloaded(undefined, 'adapter_base_missing: x')).toBeNull();
  });
});

describe('chatErrorAction - missing downloads', () => {
  it('regression: adapter_base_missing naming a base no download here fetches names it, with no ref to download', () => {
    expect(chatErrorAction(new Error('adapter_base_missing: hf:acme/base'))).toEqual({ kind: 'adapter_base_missing', label: 'hf:acme/base' });
  });
  it("regression: bfi's `tenant/<id>` base becomes that artifact's local ref to download", () => {
    expect(chatErrorAction(new Error('adapter_base_missing: tenant/art_base1'))).toEqual({
      kind: 'adapter_base_missing',
      model: 'local/bfi/tenant-art_base1',
    });
  });
  it("regression: bfi's hub repo id base becomes the catalog row's ref, the -GGUF twin included", () => {
    const row = LOCAL_MODEL_CATALOG.find((r) => r.runtime === 'bfi' && r.format === 'gguf' && r.source.kind === 'hf-file');
    if (!row || row.source.kind !== 'hf-file') throw new Error('the catalog has no bfi hub GGUF row');
    const repo = row.source.repo.replace(/-gguf$/i, '');
    expect(chatErrorAction(new Error(`adapter_base_missing: ${repo}`))).toEqual({ kind: 'adapter_base_missing', model: row.ref });
    expect(chatErrorAction(new Error('adapter_base_missing: NoSuchOrg/NoSuchModel'))).toEqual({
      kind: 'adapter_base_missing',
      label: 'NoSuchOrg/NoSuchModel',
    });
  });
  it("this host's own refusal (a local ref) is downloaded as named", () => {
    expect(chatErrorAction(new Error('adapter_base_missing: local/bfi/tenant-b1'))).toEqual({ kind: 'adapter_base_missing', model: 'local/bfi/tenant-b1' });
  });
  it('regression: model_not_downloaded carries the ref the store named', () => {
    expect(chatErrorAction(new Error('model_not_downloaded: bfi:bonsai-4b'))).toEqual({ kind: 'model_not_downloaded', model: 'bfi:bonsai-4b' });
  });
  it('regression: the page engine bare refusal (code only) is a verdict without a ref', () => {
    const err = new BrainRequestError('model_not_downloaded', { status: 503, code: 'model_not_downloaded' });
    expect(chatErrorAction(err)).toEqual({ kind: 'model_not_downloaded' });
  });
  it('falls back to the model the thrown error carries', () => {
    const err = Object.assign(new BrainRequestError('model_not_downloaded', { status: 503, code: 'model_not_downloaded' }), { model: 'bfi:pinned' });
    expect(chatErrorAction(err)).toEqual({ kind: 'model_not_downloaded', model: 'bfi:pinned' });
  });
});
