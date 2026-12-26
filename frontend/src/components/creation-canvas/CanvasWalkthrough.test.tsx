import { createRef } from 'react';
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CanvasWalkthrough, type CanvasWalkthroughHandle } from './CanvasWalkthrough';
import type { CanvasWalkthroughStop } from '@/lib/canvasWalkthrough';

vi.mock('next-intl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next-intl')>()),
  useTranslations: (await import('@/test/realCatalogTranslations')).realCatalogTranslator(
    (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
  ),
}));

const STOPS: CanvasWalkthroughStop[] = [
  { id: 's1', kind: 'build', objectIds: ['a', 'b'], focusObjectId: 'a', leadTitle: 'Storefront', summary: '', count: 2, overflowKinds: 0 },
  { id: 's2', kind: 'build', objectIds: ['c'], focusObjectId: 'c', leadTitle: 'Admin', summary: 'The admin side.', count: 1, overflowKinds: 0 },
];

describe('CanvasWalkthrough', () => {
  it('regression: the offer is a non-modal card showing the object count and "Show me round"', () => {
    const ref = createRef<CanvasWalkthroughHandle>();
    render(<CanvasWalkthrough ref={ref} boardId="b1" audienceId="u1" stops={STOPS} onReveal={vi.fn()} />);
    act(() => ref.current?.open());
    expect(screen.getByText('3 objects are on this board')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show me round' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Not now' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'What you were given' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('[aria-modal]')).toBeNull();
  });

  it('reveals the first stop when the tour starts', () => {
    const ref = createRef<CanvasWalkthroughHandle>();
    const onReveal = vi.fn();
    render(<CanvasWalkthrough ref={ref} boardId="b2" audienceId="u1" stops={STOPS} onReveal={onReveal} />);
    act(() => ref.current?.open());
    act(() => screen.getByRole('button', { name: 'Show me round' }).click());
    expect(onReveal).toHaveBeenCalledWith('a');
  });

  it.each(['left', 'unmounted'])('regression: says when the walk is over, once, so the board stops keeping its last stop in view (%s)', (how) => {
    const ref = createRef<CanvasWalkthroughHandle>();
    const onEnd = vi.fn();
    const { unmount } = render(<CanvasWalkthrough ref={ref} boardId={`b3-${how}`} audienceId="u1" stops={STOPS} onReveal={vi.fn()} onEnd={onEnd} />);
    act(() => ref.current?.open());
    act(() => screen.getByRole('button', { name: 'Show me round' }).click());
    expect(onEnd).not.toHaveBeenCalled();
    if (how === 'left') act(() => screen.getByRole('button', { name: 'Close tour' }).click());
    else unmount();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
