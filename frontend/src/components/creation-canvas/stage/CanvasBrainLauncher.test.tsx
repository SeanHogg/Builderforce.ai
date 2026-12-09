import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncConflict } from '@builderforce/local-first';
import { CanvasBrainLauncher } from './CanvasBrainLauncher';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
vi.mock('@seanhogg/builderforce-brain-ui', () => ({
  SurfaceLauncher: ({ label, onOpen, dataAttrs }: { label: string; onOpen: () => void; dataAttrs?: Record<string, string> }) => (
    <button type="button" aria-label={label} onClick={onOpen} {...dataAttrs}>{label}</button>
  ),
}));
const reads = vi.fn<(boardId: string, enabled: boolean) => void>();
let open: SyncConflict[] = [];
vi.mock('@/components/canvas/useBoardConflicts', () => ({
  useBoardConflicts: (boardId: string, enabled: boolean) => { reads(boardId, enabled); return { conflicts: enabled ? open : [], resolve: async () => undefined }; },
}));

const waiting = (id: string): SyncConflict => ({ id, clientEntityId: id, entityType: 'canvas-object', reason: 'same_object_edited', createdAt: 't' } as SyncConflict);
const base = { boardId: 'b1', side: 'right', thinking: false, unreadReplies: 0 } as const;

describe('the Brain launcher\'s decision badge', () => {
  beforeEach(() => { reads.mockClear(); open = [waiting('a')]; });

  it('regression: announces a waiting decision while presenting, and opening it leaves the presentation first', () => {
    const updateBrainDock = vi.fn();
    const leavePresent = vi.fn();
    render(<CanvasBrainLauncher {...base} visible={false} closedHere presenting leavePresent={leavePresent} updateBrainDock={updateBrainDock} />);
    const launcher = screen.getByTestId('canvas-brain-launcher');
    expect(launcher).toHaveAttribute('data-state', 'conflicts');
    fireEvent.click(launcher);
    expect(leavePresent).toHaveBeenCalledTimes(1);
    expect(updateBrainDock).toHaveBeenCalledWith({ open: true, mode: 'docked' });
  });

  it('does not read the store where a Brain surface is drawn (that surface is the one reader)', () => {
    const { container } = render(<CanvasBrainLauncher {...base} visible={false} closedHere={false} updateBrainDock={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
    expect(reads.mock.calls.every(([, enabled]) => enabled === false)).toBe(true);
  });
});
