import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createModelFallbackChannel } from '@seanhogg/builderforce-brain-embedded';
import { ModelFallbackNotice } from './ModelFallbackNotice';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('ModelFallbackNotice', () => {
  let host: HTMLElement;
  let root: Root | null = null;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    host.remove();
  });

  const labels = {
    fallback: 'FALLBACK {model}',
    remapped: 'REMAPPED {model} -> {to}',
    failedOver: 'FAILEDOVER {model} -> {to}',
  };

  it('regression: a FAILED_OVER event renders the failedOver label with the model and its replacement', () => {
    const channel = createModelFallbackChannel();
    act(() => root!.render(<ModelFallbackNotice channel={channel} labels={labels} />));
    act(() => channel.report({ from: 'plan/m', to: 'plan/n', reason: 'HTTP 503', code: 'FAILED_OVER' }));
    expect(host.querySelector('.bf-fallback-notice__text')?.textContent).toBe('FAILEDOVER plan/m -> plan/n');
  });

  it('a plain failed pick still renders the fallback label', () => {
    const channel = createModelFallbackChannel();
    act(() => root!.render(<ModelFallbackNotice channel={channel} labels={labels} />));
    act(() => channel.report({ from: 'plan/m', reason: 'HTTP 503' }));
    expect(host.querySelector('.bf-fallback-notice__text')?.textContent).toBe('FALLBACK plan/m');
  });

  it('renders nothing while nothing fell back', () => {
    act(() => root!.render(<ModelFallbackNotice channel={createModelFallbackChannel()} labels={labels} />));
    expect(host.querySelector('.bf-fallback-notice')).toBeNull();
  });
});
