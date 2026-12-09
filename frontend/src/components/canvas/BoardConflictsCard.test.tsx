import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { LocalRecord, SyncConflict } from '@builderforce/local-first';
import { BoardConflictsCard } from './BoardConflictsCard';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
// The card for one board reads the store; this file renders the presentational card only.
vi.mock('./useBoardConflicts', () => ({ useBoardConflicts: () => ({ conflicts: [], resolve: async () => undefined }) }));

const AT = '2026-12-08T10:00:00.000Z';

function record(content: Record<string, unknown>, provenance?: LocalRecord['provenance'], kind = 'sticky'): LocalRecord {
  return {
    id: 'obj-1', entityType: 'canvas-object', schemaVersion: 1, version: 2,
    destination: { kind: 'unbound' }, occurredAt: AT, updatedAt: AT,
    payload: { boardId: 'b1', kind, canvasData: { x: 0, y: 0 }, content: { kind, ...content } },
    ...(provenance ? { provenance } : {}),
  };
}

function conflict(id: string, reason: string, mine: Record<string, unknown>, theirs: Record<string, unknown>, kind = 'sticky'): SyncConflict {
  return {
    id, clientEntityId: 'obj-1', entityType: 'canvas-object', reason, createdAt: AT,
    local: record(mine, { deviceId: 'device-a', source: 'local', tabId: 'tab-1' }, kind),
    remote: reason === 'edit_vs_remote_delete'
      ? { ...record(theirs, undefined, kind), deletedAt: AT }
      : record(theirs, reason === 'concurrent_tab_edit' ? { deviceId: 'device-a', source: 'local', tabId: 'tab-2' } : { deviceId: 'server', source: 'imported' }, kind),
  };
}

describe('the board conflicts card', () => {
  it('regression: shows the real cause per conflict kind, never the generic "two devices or tabs" line', () => {
    render(<BoardConflictsCard resolve={async () => undefined} conflicts={[
      conflict('c1', 'concurrent_tab_edit', { title: 'A' }, { title: 'B' }),
      conflict('c2', 'same_object_edited', { title: 'A' }, { title: 'B' }),
      conflict('c3', 'edit_vs_remote_delete', { title: 'A' }, { title: 'B' }),
    ]} />);
    expect(screen.getByText('Changed in another tab.')).toBeInTheDocument();
    expect(screen.getByText('Changed on another device or by a collaborator.')).toBeInTheDocument();
    expect(screen.getByText('Deleted elsewhere while you edited it.')).toBeInTheDocument();
    expect(screen.queryByText(/two devices or tabs/i)).toBeNull();
    // One count in the header; the old top pill is gone.
    expect(screen.getByText('3 edits need your decision')).toBeInTheDocument();
  });

  it('regression: names a Brain hub conflict by its kind, never by the internal "Brain" title', () => {
    render(<BoardConflictsCard resolve={async () => undefined} conflicts={[conflict('c1', 'concurrent_tab_edit', { title: 'Brain' }, { title: 'Brain' }, 'chat')]} />);
    expect(screen.queryByText('Brain')).toBeNull();
    const row = screen.getByRole('listitem');
    expect(within(row).getAllByRole('button').length).toBeGreaterThan(0);
  });

  it('opens an inline diff with Yours against Theirs, who changed it, and truncates long values', () => {
    const long = 'x'.repeat(400);
    render(<BoardConflictsCard resolve={async () => undefined} conflicts={[conflict('c1', 'concurrent_tab_edit', { title: 'My title', body: long }, { title: 'Their title', body: 'short' })]} />);
    expect(screen.queryByText('Their title')).toBeNull();
    const toggle = screen.getByRole('button', { name: 'Show what differs' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Hide what differs' })).toHaveAttribute('aria-expanded', 'true');
    // "My title" is also the row's heading; the diff adds a second copy of it, labelled Yours.
    expect(screen.getAllByText('My title')).toHaveLength(2);
    expect(screen.getByText('Their title')).toBeInTheDocument();
    expect(screen.getAllByText('Yours').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Theirs').length).toBeGreaterThan(0);
    expect(screen.getByText(/Changed by another tab/)).toBeInTheDocument();
    expect(screen.queryByText(long)).toBeNull();
    expect(screen.getByText(`${'x'.repeat(119)}…`)).toBeInTheDocument();
  });

  it('keeps the three settlements: keep mine / keep theirs, and the edit as a copy against a deletion', async () => {
    // Each settlement gets a fresh render: a settling conflict disables its buttons.
    const settle = async (c: SyncConflict, name: string, expected: [string, string]) => {
      const resolve = vi.fn(async () => undefined);
      const { unmount } = render(<BoardConflictsCard resolve={resolve} conflicts={[c]} />);
      await act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
      expect(resolve).toHaveBeenCalledWith(...expected);
      unmount();
    };
    await settle(conflict('c1', 'same_object_edited', { title: 'A' }, { title: 'B' }), 'Keep mine', ['c1', 'mine']);
    await settle(conflict('c1', 'same_object_edited', { title: 'A' }, { title: 'B' }), 'Keep theirs', ['c1', 'theirs']);
    await settle(conflict('c3', 'edit_vs_remote_delete', { title: 'A' }, { title: 'A' }), 'Keep my edit as a copy', ['c3', 'restore-copy']);
  });

  it('regression: a settling conflict disables its buttons so it cannot be settled twice', async () => {
    const resolve = vi.fn(() => new Promise<void>(() => undefined));
    render(<BoardConflictsCard resolve={resolve} conflicts={[conflict('c1', 'same_object_edited', { title: 'A' }, { title: 'B' })]} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Keep mine' })); });
    expect(screen.getByRole('button', { name: 'Keep mine' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Keep theirs' })).toBeDisabled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Keep theirs' })); });
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it('names a collaborator by the roster, falls back to "a collaborator", and never says "the server"', () => {
    const authored = conflict('c1', 'same_object_edited', { title: 'A' }, { title: 'B' });
    const withActor = { ...authored, remote: { ...authored.remote, provenance: { deviceId: 'server', source: 'imported', actorId: 'u7' } as const } };
    const { rerender } = render(<BoardConflictsCard resolve={async () => undefined} conflicts={[withActor]} members={[{ userId: 'u7', displayName: 'Ada' }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show what differs' }));
    expect(screen.getByText(/Changed by Ada/)).toBeInTheDocument();
    rerender(<BoardConflictsCard resolve={async () => undefined} conflicts={[withActor]} members={[]} />);
    expect(screen.getByText(/Changed by a collaborator/)).toBeInTheDocument();
    expect(screen.queryByText(/the server/i)).toBeNull();
  });

  it('shows localized field labels, never raw payload keys', () => {
    render(<BoardConflictsCard resolve={async () => undefined} conflicts={[conflict('c1', 'concurrent_tab_edit', { title: 'A', zzInternal: 1 }, { title: 'B', zzInternal: 2 })]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show what differs' }));
    expect(screen.getByText('Title')).toBeInTheDocument();
    expect(screen.getByText('Other details')).toBeInTheDocument();
    expect(screen.queryByText('zzInternal')).toBeNull();
  });

  it('starts collapsed to its header and count on a narrow screen, and opens when tapped', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: query.includes('480px'), media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    try {
      render(<BoardConflictsCard resolve={async () => undefined} conflicts={[conflict('c1', 'same_object_edited', { title: 'A' }, { title: 'B' })]} />);
      expect(screen.getByText('1 edit needs your decision')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Keep mine' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Show the conflicts' }));
      expect(screen.getByRole('button', { name: 'Keep mine' })).toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });

  it('renders nothing when there is nothing to decide', () => {
    const { container } = render(<BoardConflictsCard resolve={async () => undefined} conflicts={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
