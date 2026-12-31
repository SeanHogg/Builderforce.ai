import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasDeviceBoards } from '@/components/creation-canvas/library/CanvasDeviceBoards';
import { writeCreationLibraryView } from '@/components/creation-sessions/libraryViewPreference';
import { listPendingDrafts, listWorkspaceBoards, readHeldBoardNodes, removeLocalCreationSession, reportStudioFailure, updateLocalCreationSession } from '@/lib/pendingWork';
import { PendingDraftsNotice } from './PendingDraftsNotice';

let bound: (id: string) => void;
vi.mock('@/lib/viewerSession', () => ({ useViewerSession: () => ({ ready: true, tenantId: 'one' }) }));
vi.mock('@/lib/canvasPhaseReadiness', () => ({ boardFrontier: vi.fn() }));
vi.mock('@/lib/reportError', () => ({ reportBackgroundFailure: vi.fn() }));
vi.mock('@/lib/pendingWork', () => ({
  listPendingDrafts: vi.fn(),
  listWorkspaceBoards: vi.fn(),
  readHeldBoardNodes: vi.fn(),
  subscribeDraftBound: (listener: typeof bound) => { bound = listener; return () => undefined; },
  updateLocalCreationSession: vi.fn(),
  removeLocalCreationSession: vi.fn(),
  reportStudioFailure: vi.fn(),
}));

const draft = { sessionId: 'a', title: 'Draft', folder: 'Ideas', updatedAt: '2026-11-01T10:00:00Z' };
const saved = { ...draft, sessionId: 'b', title: 'Saved' };

describe('local draft actions on /create', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    writeCreationLibraryView('card');
    vi.mocked(listPendingDrafts).mockResolvedValue([draft]);
  });

  it('gives only drafts actions, even when a bind lands between device reads', async () => {
    vi.mocked(listPendingDrafts).mockResolvedValue([draft, saved]);
    vi.mocked(listWorkspaceBoards).mockResolvedValue([saved]);
    vi.mocked(readHeldBoardNodes).mockResolvedValue({ nodes: new Map(), failed: [] });
    render(<CanvasDeviceBoards />);
    expect(await screen.findByText(saved.title)).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.queryByRole('group', { name: saved.title })).toBeNull();
    const actions = screen.getByRole('group', { name: draft.title });
    expect(actions.closest('a')).toBeNull();
    expect(within(actions).getAllByRole('button')).toHaveLength(4);
    expect(within(actions).getByRole('button', { name: 'sessionManagement.merge' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'common.viewMode.table' }));
    expect(screen.getAllByRole('columnheader')).toHaveLength(5);
    expect(screen.getByRole('group', { name: draft.title }).closest('td')).toBeTruthy();
    act(() => bound(draft.sessionId));
    expect(screen.queryByText('canvasLibrary.pendingBadge')).toBeNull();
    expect(screen.getAllByRole('columnheader')).toHaveLength(4);
  });

  it('regression: offers a contributor to save, as their boards are saved to the workspace', async () => {
    window.localStorage.setItem('bf_tenant_token', `h.${btoa(JSON.stringify({ tid: 14, role: 'contributor' }))}.s`);
    try {
      render(<PendingDraftsNotice />);
      expect(await screen.findByText('canvasLibrary.pendingHint')).toBeInTheDocument();
      expect(screen.queryByText('canvasLibrary.pendingNeedsRole')).toBeNull();
    } finally {
      window.localStorage.removeItem('bf_tenant_token');
    }
  });

  it('regression: names the role instead of offering to save where the role may not push', async () => {
    window.localStorage.setItem('bf_tenant_token', `h.${btoa(JSON.stringify({ tid: 14, role: 'viewer' }))}.s`);
    try {
      render(<PendingDraftsNotice />);
      expect(await screen.findByText('canvasLibrary.pendingNeedsRole')).toBeInTheDocument();
      expect(screen.queryByText('canvasLibrary.pendingHint')).toBeNull();
      expect(screen.getByRole('link')).toBeInTheDocument();
    } finally {
      window.localStorage.removeItem('bf_tenant_token');
    }
  });

  it('drops claimed drafts even if the initial read resolves late', async () => {
    vi.mocked(listPendingDrafts).mockResolvedValue([draft, saved]);
    render(<PendingDraftsNotice />);
    act(() => bound(draft.sessionId));
    expect(await screen.findByText(saved.title)).toBeInTheDocument();
    expect(screen.queryByText(draft.title)).toBeNull();
    act(() => bound(saved.sessionId));
    expect(screen.queryByRole('link')).toBeNull();
    expect(listWorkspaceBoards).not.toHaveBeenCalled();
    expect(readHeldBoardNodes).not.toHaveBeenCalled();
  });

  it('keeps a rejected rename editable, then refreshes after retry and deletion', async () => {
    const error = new Error('private storage detail');
    vi.mocked(updateLocalCreationSession).mockRejectedValueOnce(error).mockResolvedValueOnce(undefined);
    render(<PendingDraftsNotice />);
    fireEvent.click(await screen.findByRole('button', { name: 'sessionManagement.rename' }));
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'Renamed' } });
    fireEvent.submit(input.closest('form')!);
    expect(await screen.findByRole('alert')).toHaveTextContent('sessionManagement.failed');
    expect(reportStudioFailure).toHaveBeenCalledWith('PendingDraftsNotice.edit', error);
    expect(screen.queryByText(error.message)).toBeNull();
    vi.mocked(listPendingDrafts).mockResolvedValue([{ ...draft, title: 'Renamed' }]);
    fireEvent.submit(input.closest('form')!);
    expect(await screen.findByText('Renamed')).toBeInTheDocument();
    expect(updateLocalCreationSession).toHaveBeenCalledWith(draft.sessionId, { title: 'Renamed' });
    vi.mocked(listPendingDrafts).mockResolvedValue([]);
    vi.mocked(removeLocalCreationSession).mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'sessionManagement.delete' }));
    await waitFor(() => expect(screen.queryByRole('heading')).toBeNull());
    expect(removeLocalCreationSession).toHaveBeenCalledWith(draft.sessionId);
  });

  it('regression: a rename this device cannot make keeps the editor open', async () => {
    vi.mocked(updateLocalCreationSession).mockResolvedValueOnce({});
    render(<PendingDraftsNotice />);
    fireEvent.click(await screen.findByRole('button', { name: 'sessionManagement.rename' }));
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'Renamed' } });
    fireEvent.submit(input.closest('form')!);
    expect(await screen.findByRole('alert')).toHaveTextContent('sessionManagement.failed');
    expect(input).toHaveValue('Renamed');
  });

  it('distinguishes a failed read from an empty library', async () => {
    vi.mocked(listPendingDrafts).mockRejectedValueOnce(new Error('unavailable'));
    render(<PendingDraftsNotice />);
    expect(await screen.findByRole('alert')).toHaveTextContent('canvasLibrary.boardsFailed');
  });
});
