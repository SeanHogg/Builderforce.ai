// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, type ReactElement } from 'react';
import { ChatErrorBanner, DEFAULT_CHAT_ERROR_LABELS } from './ChatErrorBanner';
import { chatErrorMessage } from './chatErrorMessage';
import { modelRemedies } from './inferenceMode/modelRemedies';

function mount(ui: ReactElement): { el: HTMLDivElement; unmount: () => void } {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => { root.render(ui); });
  return { el, unmount: () => { act(() => { root.unmount(); }); el.remove(); } };
}

const buttons = (el: HTMLElement): string[] => Array.from(el.querySelectorAll('button')).map((b) => b.textContent ?? '');

describe('chatErrorMessage - missing downloads', () => {
  it('regression: adapter_base_missing names the base ref in the person\'s words', () => {
    const text = chatErrorMessage('adapter_base_missing: hf:acme/base', { kind: 'adapter_base_missing', model: 'hf:acme/base' }, DEFAULT_CHAT_ERROR_LABELS);
    expect(text).toContain('hf:acme/base');
    expect(text).not.toContain('adapter_base_missing');
  });
  it('regression: model_not_downloaded names the model, or says "This model" when none was named', () => {
    expect(chatErrorMessage('x', { kind: 'model_not_downloaded', model: 'bfi:bonsai-4b' }, DEFAULT_CHAT_ERROR_LABELS)).toContain('bfi:bonsai-4b');
    expect(chatErrorMessage('model_not_downloaded', { kind: 'model_not_downloaded' }, DEFAULT_CHAT_ERROR_LABELS)).toBe(DEFAULT_CHAT_ERROR_LABELS.modelNotDownloadedUnnamed);
  });
});

describe('ChatErrorBanner - Download {model}', () => {
  it('regression: offers "Download {ref}" that downloads exactly that ref', () => {
    const onDownloadModel = vi.fn();
    const { el, unmount } = mount(
      <ChatErrorBanner error="adapter_base_missing: hf:acme/base" action={{ kind: 'adapter_base_missing', model: 'hf:acme/base' }} onDismiss={() => {}} onDownloadModel={onDownloadModel} />,
    );
    const button = Array.from(el.querySelectorAll('button')).find((b) => b.textContent === 'Download hf:acme/base') as HTMLButtonElement;
    expect(button).toBeTruthy();
    act(() => { button.click(); });
    expect(onDownloadModel).toHaveBeenCalledWith('hf:acme/base');
    unmount();
  });
  it('regression: a host with no download path gets the sentence and no Download button', () => {
    const { el, unmount } = mount(
      <ChatErrorBanner error="model_not_downloaded: bfi:x" action={{ kind: 'model_not_downloaded', model: 'bfi:x' }} onDismiss={() => {}} />,
    );
    expect(buttons(el).some((t) => t.startsWith('Download'))).toBe(false);
    expect(el.textContent).toContain('bfi:x');
    unmount();
  });
  it('regression: a base no download here can fetch (label only) is named, with no Download button', () => {
    const onDownloadModel = vi.fn();
    const { el, unmount } = mount(
      <ChatErrorBanner error="adapter_base_missing: NoSuchOrg/NoSuchModel" action={{ kind: 'adapter_base_missing', label: 'NoSuchOrg/NoSuchModel' }} onDismiss={() => {}} onDownloadModel={onDownloadModel} />,
    );
    expect(el.textContent).toContain('NoSuchOrg/NoSuchModel');
    expect(el.textContent).not.toContain('adapter_base_missing');
    expect(buttons(el).some((t) => t.startsWith('Download'))).toBe(false);
    unmount();
  });
  it('regression: an unnamed model_not_downloaded falls back to the host\'s local-model place', () => {
    const onDownloadLocalModel = vi.fn();
    const { el, unmount } = mount(
      <ChatErrorBanner error="model_not_downloaded" action={{ kind: 'model_not_downloaded' }} onDismiss={() => {}} onDownloadLocalModel={onDownloadLocalModel} />,
    );
    const button = Array.from(el.querySelectorAll('button')).find((b) => b.textContent === DEFAULT_CHAT_ERROR_LABELS.downloadLocalModel) as HTMLButtonElement;
    act(() => { button.click(); });
    expect(onDownloadLocalModel).toHaveBeenCalledTimes(1);
    unmount();
  });
});

describe('modelRemedies - downloadModel port', () => {
  const base = { mode: 'hybrid' as const, setMode: () => {}, composerId: 'c1' };
  it('regression: no port ⇒ no onDownloadModel (the button is omitted on that host)', () => {
    expect(modelRemedies({ ...base, onDismiss: () => {} }).onDownloadModel).toBeUndefined();
  });
  it('regression: the port receives the ref and the banner is dismissed', () => {
    const downloadModel = vi.fn();
    const onDismiss = vi.fn();
    modelRemedies({ ...base, onDismiss, downloadModel }).onDownloadModel!('hf:acme/base');
    expect(downloadModel).toHaveBeenCalledWith('hf:acme/base');
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
