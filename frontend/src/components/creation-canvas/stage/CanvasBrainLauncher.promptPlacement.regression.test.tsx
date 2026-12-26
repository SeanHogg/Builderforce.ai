import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CanvasPromptPlacement } from '@/lib/canvasPromptPlacement';
import { CanvasBrainLauncher } from './CanvasBrainLauncher';
import { CanvasTestValues } from '../testing/CanvasTestValues';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
vi.mock('@/components/canvas/useBoardConflicts', () => ({ useBoardConflicts: () => ({ conflicts: [], resolve: async () => undefined }) }));

/** The shut Brain's launcher, with the prompt drawn where `placement` says; `preference` is what the person stored. */
function drawLauncher({ placement, preference, unread = 0, thinking = false }: { placement?: CanvasPromptPlacement; preference?: CanvasPromptPlacement; unread?: number; thinking?: boolean }) {
  render(
    <CanvasTestValues
      session={{ sessionId: 'b1' }}
      boardState={{ presentMode: false, surfaceDef: { brainIsSurface: false }, thinking, ...(preference ? { promptPlacement: preference } : {}) } as never}
      sessionState={{ brainDock: { open: false, side: 'right' } } as never}
      runtime={{ updateBrainDock: vi.fn() } as never}
      actions={{ brain: { brainPlacement: 'docked', brainNode: null, brainUnreadReplies: unread } } as never}
      chat={{ brainDockDrawn: false, ...(placement ? { effectivePromptPlacement: placement } : {}) } as never}
    ><CanvasBrainLauncher /></CanvasTestValues>,
  );
  return screen.getByTestId('canvas-brain-launcher');
}

describe('regression: the Brain pill says whether the prompt floats', () => {
  it('regression: a floating prompt is `float`', () => {
    expect(drawLauncher({ placement: 'float' })).toHaveAttribute('data-prompt', 'float');
  });

  it('regression: a closed prompt is not floating', () => {
    expect(drawLauncher({ placement: 'closed' })).toHaveAttribute('data-prompt', 'none');
  });

  it('regression: a prompt set to dock floats while the Brain is shut, and the pill follows what is drawn', () => {
    expect(drawLauncher({ placement: 'float', preference: 'docked' })).toHaveAttribute('data-prompt', 'float');
  });

  it('regression: no placement at all draws the pill away from the prompt', () => {
    expect(drawLauncher({})).toHaveAttribute('data-prompt', 'none');
  });

  it('regression: the unread count and the running state are still on the pill', () => {
    const pill = drawLauncher({ placement: 'float', unread: 3 });
    expect(pill).toHaveAttribute('data-state', 'unread');
    expect(pill).toHaveTextContent('3 replies from Brain');
  });

  it('regression: a running turn keeps its halo state', () => {
    expect(drawLauncher({ placement: 'float', thinking: true })).toHaveAttribute('data-state', 'running');
  });
});
