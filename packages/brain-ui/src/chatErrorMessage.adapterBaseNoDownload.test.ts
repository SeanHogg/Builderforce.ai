import { describe, expect, it } from 'vitest';
import { DEFAULT_CHAT_ERROR_LABELS } from './ChatErrorBanner';
import { chatErrorMessage } from './chatErrorMessage';

const labels = DEFAULT_CHAT_ERROR_LABELS;

describe('chatErrorMessage - adapter base no download can fetch', () => {
  it('regression: adapter_base_missing with only a label names the base and never says "Download it"', () => {
    const text = chatErrorMessage('adapter_base_missing: NoSuchOrg/NoSuchModel', { kind: 'adapter_base_missing', label: 'NoSuchOrg/NoSuchModel' }, labels);
    expect(text).toBe(labels.adapterBaseMissingNoDownload.replace('{model}', 'NoSuchOrg/NoSuchModel'));
    expect(text).not.toContain('Download it');
  });

  it('regression: adapter_base_missing with a downloadable model keeps the "Download it to continue" sentence', () => {
    const text = chatErrorMessage('adapter_base_missing: hf:acme/base', { kind: 'adapter_base_missing', model: 'hf:acme/base' }, labels);
    expect(text).toBe(labels.adapterBaseMissing.replace('{model}', 'hf:acme/base'));
  });

  it('the no-download label carries the {model} token the message fills', () => {
    expect(labels.adapterBaseMissingNoDownload).toContain('{model}');
  });
});
