import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { listStarterKits } from '@builderforce/ide-templates/kits';
import en from '@/i18n/messages/en.json';
import { reportBackgroundFailure } from '@/lib/reportError';
import { CanvasAppStart } from './CanvasAppStart';
import { StarterAppNotNeededError } from './hooks/useCanvasSessionApp';

// The global mock echoes keys; these assert the real English copy, so a missing key fails too.
vi.unmock('next-intl');

vi.mock('@/lib/reportError', () => ({ reportBackgroundFailure: vi.fn(async () => {}) }));

const kit = listStarterKits()[0]!;
const copy = en.creationCanvas.surface.app.start;

function renderStart(onStartKit: (kitId: string, title: string) => Promise<void>) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <CanvasAppStart durable onCreate={vi.fn(async () => {})} onStartKit={onStartKit} />
    </NextIntlClientProvider>,
  );
  const card = screen.getByText(kit.label, { selector: 'b' }).closest('button')!;
  const allCards = () => screen.getAllByRole('button') as HTMLButtonElement[];
  return { card, allCards };
}

describe('CanvasAppStart starter kits', () => {
  beforeEach(() => vi.mocked(reportBackgroundFailure).mockClear());

  it('creates the app from a kit on one click', async () => {
    const onStartKit = vi.fn(async () => {});
    const { card } = renderStart(onStartKit);
    fireEvent.click(card);
    await waitFor(() => expect(onStartKit).toHaveBeenCalledWith(kit.value, kit.label));
    expect(onStartKit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the kit as busy and blocks other choices while it is created', async () => {
    let finish = () => {};
    const { card, allCards } = renderStart(() => new Promise<void>((resolve) => { finish = resolve; }));
    fireEvent.click(card);
    expect(card.getAttribute('aria-busy')).toBe('true');
    expect(card.textContent).toContain(copy.creating);
    expect(allCards().every((button) => button.disabled)).toBe(true);
    await act(async () => finish());
    expect(card.getAttribute('aria-busy')).toBe('false');
    expect(allCards().some((button) => button.disabled)).toBe(false);
  });

  it('shows and reports a kit that fails to start', async () => {
    const { card } = renderStart(async () => { throw new Error('boom'); });
    fireEvent.click(card);
    expect((await screen.findByRole('alert')).textContent).toBe(copy.failed);
    expect(reportBackgroundFailure).toHaveBeenCalledWith(expect.objectContaining({
      title: 'CanvasAppStartFailed',
      message: 'boom',
      context: { choice: `kit:${kit.value}` },
    }));
  });

  it('stays silent when the app is no longer needed', async () => {
    const { card } = renderStart(async () => { throw new StarterAppNotNeededError(); });
    await act(async () => { fireEvent.click(card); });
    expect(card.getAttribute('aria-busy')).toBe('false');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(reportBackgroundFailure).not.toHaveBeenCalled();
  });
});
