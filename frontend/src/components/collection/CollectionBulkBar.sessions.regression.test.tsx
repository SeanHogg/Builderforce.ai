// @vitest-environment jsdom
/** Many sessions of the library at once: the workspace decides for each by the person's role in it, and the page says what a merge means. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const { apiRequest, info } = vi.hoisted(() => ({ apiRequest: vi.fn(), info: vi.fn() }));
vi.mock('@/components/ToastProvider', () => { const toast = { info }; return { useToast: () => toast }; });
vi.mock('@/lib/rbac', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rbac')>()),
  usePermission: () => ({ allowed: false, required: 'manager' }),
}));
vi.mock('@/lib/apiClient', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/apiClient')>()), apiRequest }));

import { SESSION_BULK_MAX, SESSION_MERGE_MAX } from '@builderforce/creation-canvas-contract';
import { collectionsApi } from '@/lib/collectionsApi';
import { CollectionBulkBar, type CollectionBulkBarProps } from './CollectionBulkBar';

interface Row { id: string }
type Bar = CollectionBulkBarProps<Row>;
const onBulk = vi.fn<Bar['onBulk']>();
const mergeNote = vi.fn((targetId: string, sourceIds: readonly string[]) => <p data-testid="note">{`${sourceIds.join('+')} into ${targetId}`}</p>);

function bar(entity: string, ids: string[] = ['a', 'b', 'c']) {
  const selection = { selected: new Set(ids), count: ids.length, clear: vi.fn(), pageState: () => 'some' } as unknown as Bar['selection'];
  const descriptor = { entity, rowId: (row: Row) => row.id, label: (row: Row) => row.id, mergeNote } as unknown as Bar['descriptor'];
  render(<CollectionBulkBar<Row> descriptor={descriptor} selection={selection} rows={ids.map((id) => ({ id }))} total={3} pageSize={25} pageIds={ids}
    fetchAllIds={async () => ids} archived="exclude" onRefetch={vi.fn()} onBulk={onBulk} />);
}
beforeEach(() => { onBulk.mockReset().mockResolvedValue(null); mergeNote.mockClear(); info.mockClear(); apiRequest.mockReset().mockResolvedValue({}); });

it('regression: a person without a role over all collections may ask for sessions, and not for projects', () => {
  bar('creation-session');
  expect(screen.queryByText(/requiresRoleHint/)).toBeNull();
  bar('project');
  expect(screen.getByText(/requiresRoleHint/)).toBeInTheDocument();
});

it('regression: the merge panel says what the page says of a merge, and not the counts', async () => {
  bar('creation-session');
  fireEvent.click(screen.getByRole('button', { name: /collection\.merge$/ }));
  await waitFor(() => expect(screen.getByTestId('note').textContent).toBe('b+c into a'));
  expect(onBulk).not.toHaveBeenCalled();
});

it('regression: a merge takes as many sessions as the workspace merges at once, the first ones, and says so', async () => {
  const ids = Array.from({ length: SESSION_MERGE_MAX + 2 }, (_, at) => `s${at}`);
  bar('creation-session', ids);
  fireEvent.click(screen.getByRole('button', { name: /collection\.merge$/ }));
  expect(info).toHaveBeenCalledWith(expect.stringContaining('selectAllCapped'));
  const buttons = screen.getAllByRole('button', { name: /collection\.merge$/ });
  fireEvent.click(buttons[buttons.length - 1]!);
  await waitFor(() => expect(onBulk).toHaveBeenCalledWith({ action: 'merge', ids: ids.slice(0, SESSION_MERGE_MAX), targetId: 's0' }));
});

it('regression: archiving takes as many sessions as the workspace changes at once, the first ones, and says so', async () => {
  const ids = Array.from({ length: SESSION_BULK_MAX + 2 }, (_, at) => `s${at}`);
  bar('creation-session', ids);
  fireEvent.click(screen.getByRole('button', { name: /collection\.archive$/ }));
  await waitFor(() => expect(onBulk).toHaveBeenCalledWith({ action: 'archive', ids: ids.slice(0, SESSION_BULK_MAX) }));
  expect(info).toHaveBeenCalledWith(expect.stringContaining('selectAllCapped'));
});

it('regression: archiving says one thing, which is what was done', async () => {
  bar('creation-session');
  fireEvent.click(screen.getByRole('button', { name: /collection\.archive$/ }));
  await waitFor(() => expect(onBulk).toHaveBeenCalledWith({ action: 'archive', ids: ['a', 'b', 'c'] }));
});

it('regression: many at once are asked of the workspace, with its own token', async () => {
  await collectionsApi.bulk('creation-session', { action: 'archive', ids: ['a'] });
  expect(apiRequest).toHaveBeenCalledWith('/api/collections/creation-session/bulk', { method: 'POST', body: JSON.stringify({ action: 'archive', ids: ['a'] }) });
});
