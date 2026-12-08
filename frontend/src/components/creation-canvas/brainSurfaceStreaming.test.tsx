import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { RunKey } from '@seanhogg/builderforce-brain-embedded';
import { BrainDock } from './BrainDock';

/**
 * The reply a run is streaming is read by the component that DRAWS it (`BrainSurface`, off the run snapshot by `runKey`) - it is not
 * a field of the Brain surface context, so a token re-renders the surface and not every consumer of that context.
 */

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

const RUN_KEY = 'canvas:streaming-test';
const live = vi.hoisted(() => ({ streamingText: '' }));
vi.mock('@seanhogg/builderforce-brain-embedded', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@seanhogg/builderforce-brain-embedded')>();
  return {
    ...actual,
    useRunSnapshot: (key: RunKey | null) => {
      const snapshot = actual.useRunSnapshot(key);
      return key === RUN_KEY ? { ...snapshot, streamingText: live.streamingText } : snapshot;
    },
  };
});

vi.mock('@xyflow/react', async () => ({ Handle: () => null, useNodeId: () => 'node', NodeResizer: () => null, Position: { Left: 'left', Right: 'right' } }));

const dockProps = {
  mode: 'docked' as const, side: 'right' as const, size: 'slim' as const, width: 330,
  showExecutionSteps: false,
  onModeChange: vi.fn(), onSideChange: vi.fn(), onSizeChange: vi.fn(), onWidthChange: vi.fn(),
  onShowExecutionStepsChange: vi.fn(), onClose: vi.fn(),
  messages: [], node: null, nodes: [], edges: [], trace: [],
};

describe('Brain surface streaming', () => {
  it('regression: the streamed reply comes from the run snapshot by runKey, with no streamingText in the surface context', () => {
    live.streamingText = 'Drafting the landing page copy';
    try {
      // No streamingText prop and no surface context: the dock is handed only the run key.
      render(<BrainDock {...dockProps} running runKey={RUN_KEY} />);
      expect(screen.getByText('Drafting the landing page copy')).toBeInTheDocument();
    } finally {
      live.streamingText = '';
    }
  });
});
