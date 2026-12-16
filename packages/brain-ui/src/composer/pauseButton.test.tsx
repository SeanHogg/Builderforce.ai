import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ComposerTrailingButton } from './ComposerTrailingButton';
import { DEFAULT_COMPOSER_LABELS } from './labels';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Pause / Resume sits beside Stop while a run is live and the host can hold it (AE-G103). */
describe('the composer Pause / Resume button', () => {
  let root: Root | undefined;
  afterEach(() => { act(() => root?.unmount()); root = undefined; });

  function render(running: boolean, pause?: { paused: boolean; toggle: () => void }) {
    const host = document.createElement('div');
    root = createRoot(host);
    act(() => root!.render(<ComposerTrailingButton labels={DEFAULT_COMPOSER_LABELS} canSubmit={false} running={running} onSend={() => undefined} onStop={() => undefined} {...(pause ? { pause } : {})} />));
    return host;
  }

  it('regression: a running run offers Pause beside Stop, and the button toggles it', () => {
    const toggle = vi.fn();
    const host = render(true, { paused: false, toggle });
    const button = host.querySelector<HTMLButtonElement>('.bf-cmp-iconbtn--pause')!;
    expect(button.getAttribute('aria-label')).toBe(DEFAULT_COMPOSER_LABELS.pause);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(host.querySelector('.bf-cmp-iconbtn--stop')).not.toBeNull();
    act(() => button.click());
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it('regression: a held run reads Resume, pressed', () => {
    const host = render(true, { paused: true, toggle: vi.fn() });
    const button = host.querySelector<HTMLButtonElement>('.bf-cmp-iconbtn--pause')!;
    expect(button.getAttribute('aria-label')).toBe(DEFAULT_COMPOSER_LABELS.resume);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.classList.contains('is-active')).toBe(true);
  });

  it('no Pause when the run is not live or the host cannot hold it', () => {
    expect(render(false, { paused: false, toggle: vi.fn() }).querySelector('.bf-cmp-iconbtn--pause')).toBeNull();
    act(() => root?.unmount());
    expect(render(true).querySelector('.bf-cmp-iconbtn--pause')).toBeNull();
  });
});
