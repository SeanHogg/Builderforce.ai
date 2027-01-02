// @vitest-environment jsdom
/** Merging two rows is the page's own question where it can ask it; otherwise the merge panel asks, as for any number. */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/rbac', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rbac')>()),
  usePermission: () => ({ allowed: true, required: 'viewer' }),
}));
vi.mock('./MergeTargetPanel', () => ({ MergeTargetPanel: () => <div data-testid="merge-panel" /> }));

import { CollectionBulkBar, type CollectionBulkBarProps } from './CollectionBulkBar';

interface Row { id: string }
const clear = vi.fn(), mergeTwo = vi.fn<(first: string, second: string) => boolean>();

function bar(ids: string[], archived: CollectionBulkBarProps<Row>['archived'] = 'exclude') {
  const selection = { selected: new Set(ids), count: ids.length, clear, pageState: () => 'some' } as unknown as CollectionBulkBarProps<Row>['selection'];
  const descriptor = { entity: 'creation-session', rowId: (row: Row) => row.id, label: (row: Row) => row.id, mergeTwo } as unknown as CollectionBulkBarProps<Row>['descriptor'];
  render(<CollectionBulkBar<Row> descriptor={descriptor} selection={selection} rows={ids.map((id) => ({ id }))} total={ids.length} pageSize={25} pageIds={ids}
    fetchAllIds={async () => ids} archived={archived} onRefetch={vi.fn()} onBulk={vi.fn(async () => null)} />);
  fireEvent.click(screen.getByRole('button', { name: /collection\.merge$/ }));
}
const panel = () => screen.queryByTestId('merge-panel');

beforeEach(() => { clear.mockReset(); mergeTwo.mockReset().mockReturnValue(true); });

it('regression: two are handed to the page, in the order they were chosen, and are not selected any more', () => {
  bar(['a', 'b']);
  expect(mergeTwo).toHaveBeenCalledWith('a', 'b');
  expect(clear).toHaveBeenCalledTimes(1);
  expect(panel()).toBeNull();
});

it('two the page cannot merge are asked about in the panel, and stay selected', () => {
  mergeTwo.mockReturnValue(false);
  bar(['a', 'b']);
  expect(panel()).not.toBeNull();
  expect(clear).not.toHaveBeenCalled();
});

it.each([[['a', 'b', 'c'], 'exclude'], [['a', 'b'], 'only']] as const)('more than two, and archived ones, are the panel\'s: %j %s', (ids, archived) => {
  bar([...ids], archived);
  expect(mergeTwo).not.toHaveBeenCalled();
  expect(panel()).not.toBeNull();
});
