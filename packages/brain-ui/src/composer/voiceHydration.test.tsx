import { act } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { ComposerTrailingButton } from './ComposerTrailingButton';
import { DEFAULT_COMPOSER_LABELS } from './labels';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('hydrates the Send button before offering browser dictation', async () => {
  const button = <ComposerTrailingButton labels={DEFAULT_COMPOSER_LABELS} canSubmit={false}
    running={false} onSend={vi.fn()} voice={{ getValue: () => '', setValue: vi.fn() }} />;
  const host = document.createElement('div');
  host.innerHTML = renderToString(button);
  const serverButton = host.querySelector('button');
  expect(serverButton?.disabled).toBe(true);

  const onRecoverableError = vi.fn();
  let root: Root | undefined;
  vi.stubGlobal('webkitSpeechRecognition', class {});
  try {
    await act(async () => { root = hydrateRoot(host, button, { onRecoverableError }); });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(host.querySelector('.bf-cmp-iconbtn--voice')).toBe(serverButton);
    expect(serverButton?.disabled).toBe(false);
  } finally {
    act(() => root?.unmount());
    vi.unstubAllGlobals();
  }
});
