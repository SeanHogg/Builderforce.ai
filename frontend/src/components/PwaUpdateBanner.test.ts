import { createElement } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { PwaUpdateBanner } from './PwaUpdateBanner';
import { describe, expect, it, vi } from 'vitest';
import { onceReporter } from './PwaUpdateBanner';

describe('onceReporter', () => {
  it('regression: a failing update check is reported once per page session, not on every tick', () => {
    const report = vi.fn();
    const reportOnce = onceReporter(report);
    const first = new Error('fetch failed');
    reportOnce(first);
    reportOnce(new Error('fetch failed'));
    reportOnce(new Error('fetch failed'));
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(first);
  });

  it('keeps separate sessions independent', () => {
    const a = vi.fn();
    const b = vi.fn();
    onceReporter(a)('x');
    onceReporter(b)('y');
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });
});

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));

it('Update now activates the next worker after a previous update was dismissed', async () => {
  vi.useFakeTimers();
  const worker = () => ({ state: 'installed', postMessage: vi.fn() });
  const registration = Object.assign(new EventTarget(), { waiting: worker(), installing: worker() });
  const serviceWorker = Object.assign(new EventTarget(), { controller: {}, register: async () => registration });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: serviceWorker });
  try {
    await act(async () => { render(createElement(PwaUpdateBanner)); });
    fireEvent.click(screen.getByRole('button', { name: 'dismiss' }));
    registration.waiting = registration.installing = worker();
    act(() => { registration.dispatchEvent(new Event('updatefound')); });
    fireEvent.click(screen.getByRole('button', { name: 'updateNow' }));
    expect(registration.waiting.postMessage).toHaveBeenCalledWith('SKIP_WAITING');
    expect(screen.queryByRole('status')).toBeNull();
  } finally {
    Reflect.deleteProperty(navigator, 'serviceWorker');
    vi.useRealTimers();
  }
});
