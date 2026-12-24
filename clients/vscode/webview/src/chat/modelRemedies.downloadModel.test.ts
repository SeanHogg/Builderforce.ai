// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

// The bridge needs the VS Code API at import.
vi.mock('../bridge/vscodeBridge', () => ({ post: vi.fn(), request: vi.fn() }));

import { post } from '../bridge/vscodeBridge';
import { modelRemedies } from './inferenceModeOption';

describe('modelRemedies - Download {model}', () => {
  it('regression: the VSIX posts `downloadModel` with the ref to the host (its provisioner) and dismisses the banner', () => {
    const onDismiss = vi.fn();
    modelRemedies(undefined, 'vsix-dl', onDismiss).onDownloadModel!('hf:acme/base');
    expect(post).toHaveBeenCalledWith('downloadModel', { ref: 'hf:acme/base' });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
