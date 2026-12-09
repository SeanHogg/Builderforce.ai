import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BrainMessage } from '@seanhogg/builderforce-brain-embedded';
import { BrainDock } from './BrainDock';
import type { SurfaceComposerCommands } from '@/lib/brain/composerCommands/useSurfaceComposerCommands';

/**
 * The canvas draws a `/` command's rows with the SAME renderer the Brain panel uses, and an answer no row could hold shows in the
 * notices: the canvas surface is handed the command surface (`composerCommands`) and nothing else about commands.
 */

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
vi.mock('@xyflow/react', async () => ({ Handle: () => null, useNodeId: () => 'node', NodeResizer: () => null, Position: { Left: 'left', Right: 'right' } }));
vi.mock('@/components/brain/ComposerCommandFailure', () => ({
  ComposerCommandFailure: ({ commands }: { commands: { failure: unknown } }) => (commands.failure ? <div data-testid="command-failure" /> : null),
}));

const dockProps = {
  mode: 'docked' as const, side: 'right' as const, size: 'slim' as const, width: 330,
  showExecutionSteps: false,
  onModeChange: vi.fn(), onSideChange: vi.fn(), onSizeChange: vi.fn(), onWidthChange: vi.fn(),
  onShowExecutionStepsChange: vi.fn(), onClose: vi.fn(),
  node: null, nodes: [], edges: [], trace: [], running: false,
};

const commandMessage = {
  id: 1, role: 'user', content: '/help', seq: 1, createdAt: '2026-12-08T10:00:00.000Z',
  metadata: JSON.stringify({ composerCommand: 'input', jobId: 'j1' }),
} as unknown as BrainMessage;

const surface = (over: Partial<SurfaceComposerCommands> = {}) => ({
  submit: vi.fn(), queueOr: vi.fn(), run: vi.fn(), commands: undefined,
  renderMessage: (msg: BrainMessage) => (msg.id === 1 ? <div data-testid="command-row">{msg.content}</div> : undefined),
  failure: null, dismissFailure: vi.fn(), labels: {}, menuLabels: {},
  ...over,
}) as unknown as SurfaceComposerCommands;

describe('the canvas Brain surface and `/` commands', () => {
  it('regression: a command row is drawn by the command renderer, not as a model turn', () => {
    render(<BrainDock {...dockProps} messages={[commandMessage]} composerCommands={surface()} />);
    expect(screen.getByTestId('command-row')).toHaveTextContent('/help');
  });

  it('regression: an answer no row could hold shows in the notices', () => {
    render(<BrainDock {...dockProps} messages={[]} composerCommands={surface({ failure: { kind: 'text', tone: 'error', lines: ['x'] } as never })} />);
    expect(screen.getByTestId('command-failure')).toBeInTheDocument();
  });

  it('a surface with no command surface draws no failure', () => {
    render(<BrainDock {...dockProps} messages={[]} />);
    expect(screen.queryByTestId('command-failure')).toBeNull();
  });
});
