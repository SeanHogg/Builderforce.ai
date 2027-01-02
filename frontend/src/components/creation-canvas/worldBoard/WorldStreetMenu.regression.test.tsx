// @vitest-environment jsdom
/** regression: two objects were connected and nothing showed the connection: its name, its direction and taking it away had no place in the World. */
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import type { Edge } from '@/domains/canvas/domain/boardGraph';
import type { OpenStreet } from '../canvasBoardTypes';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { WorldObjectBar } from './WorldObjectBar';

const onConnect = vi.fn(), renameConnection = vi.fn(), reverseConnection = vi.fn(), removeConnection = vi.fn();
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const node = (id: string, title: string, data: object = { kind: 'note' }) => ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { title, ...data } });
const nodes = [node('a', 'Brief'), node('b', 'Draft'), node('s', 'Decide', { kind: 'flowStep', stepKind: 'branch' })];
const JOINED: Edge[] = [{ id: 'ab', source: 'a', target: 'b', label: 'feeds' }];

/** The bar over a board where a connection that is made, turned round or taken away really is so afterwards. */
function Board({ selected, first }: { selected: string[]; first: Edge[] }) {
  const [edges, setEdges] = useState(first);
  const [street, setStreet] = useState<OpenStreet | null>(null);
  const connect = (made: { source: string; target: string }) => { onConnect(made); setEdges((now) => [...now, { id: 'new', label: 'reference', ...made } as Edge]); };
  const reverse = (id: string) => { reverseConnection(id); setEdges((now) => now.map((edge) => (edge.id === id ? { ...edge, source: edge.target, target: edge.source } : edge))); };
  /** Refused, the connection is still there, as with the real one (`useConnectionEdits`). */
  const remove = (id: string) => {
    const done = removeConnection(id);
    if (done !== false) setEdges((now) => now.filter((edge) => edge.id !== id));
    return done;
  };
  return <CanvasTestValues
    board={{ nodes, edges } as never}
    boardState={{ surface: 'room', surfaceOrigin: null, phoneViewport: false, presentMode: false, objectPickerOpen: false, drawing: null, canvasGesture: 'pan', street, setStreet, closeMoreMenu: vi.fn(), setTemplateOpen: vi.fn(), toggleMoreMenu: vi.fn(), stopTalktrack: null, talktrackOpen: false } as never}
    sessionState={{ dockPanel: null, openCardId: null } as never}
    runtime={{ cardsEditable: true, effectiveSelectedIds: selected } as never}
    host={{}}
    actions={{ handlers: {}, files: {}, editing: {}, interaction: { onConnect: connect, renameConnection, reverseConnection: reverse, removeConnection: remove }, brain: {} } as never}
  ><WorldObjectBar /></CanvasTestValues>;
}
const open = (selected: string[], first: Edge[] = []) => {
  render(<Board selected={selected} first={first} />);
  fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
  return within(screen.getByRole('dialog', { name: 'Street details' }));
};
const menu = () => screen.queryByTestId('world-street-menu');

it('regression: connecting two objects opens the details of the street between them', () => {
  const details = open(['a', 'b']);
  expect(onConnect).toHaveBeenCalledTimes(1);
  expect(details.getByText('Brief → Draft')).toBeInTheDocument();
  expect(details.getByLabelText('Name')).toHaveValue('reference');
});

it('regression: two that are connected already show their street, and are not connected again', () => {
  const details = open(['b', 'a'], JOINED);
  expect(onConnect).not.toHaveBeenCalled();
  expect(details.getByText('Brief → Draft')).toBeInTheDocument();
  expect(details.getByLabelText('Name')).toHaveValue('feeds');
});

it('regression: Save keeps the name and closes', () => {
  const details = open(['a', 'b'], JOINED);
  fireEvent.change(details.getByLabelText('Name'), { target: { value: 'informs' } });
  fireEvent.click(details.getByRole('button', { name: 'Save' }));
  expect(renameConnection).toHaveBeenCalledExactlyOnceWith('ab', 'informs');
  expect(menu()).toBeNull();
});

it('regression: Reverse turns it round and stays open, Disconnect takes it away and closes', () => {
  const details = open(['a', 'b'], JOINED);
  fireEvent.click(details.getByRole('button', { name: 'Reverse' }));
  expect(reverseConnection).toHaveBeenCalledExactlyOnceWith('ab');
  expect(menu()).not.toBeNull();
  fireEvent.click(details.getByRole('button', { name: 'Disconnect' }));
  expect(removeConnection).toHaveBeenCalledExactlyOnceWith('ab');
  expect(menu()).toBeNull();
});

it('regression: a refused Save or Disconnect leaves it open with what was typed', () => {
  renameConnection.mockReturnValueOnce(false);
  removeConnection.mockReturnValueOnce(false);
  const details = open(['a', 'b'], JOINED);
  // The same field all along: one that was remade would have lost what was typed.
  const field = details.getByLabelText('Name');
  fireEvent.change(field, { target: { value: 'informs' } });
  fireEvent.click(details.getByRole('button', { name: 'Save' }));
  expect(renameConnection).toHaveBeenCalledExactlyOnceWith('ab', 'informs');
  expect(field).toBeInTheDocument();
  expect(field).toHaveValue('informs');
  fireEvent.click(details.getByRole('button', { name: 'Disconnect' }));
  expect(removeConnection).toHaveBeenCalledExactlyOnceWith('ab');
  expect(field).toBeInTheDocument();
  expect(field).toHaveValue('informs');
});

it('regression: Escape closes it and changes nothing', () => {
  const details = open(['a', 'b'], JOINED);
  fireEvent.keyDown(details.getByLabelText('Name'), { key: 'Escape' });
  expect(menu()).toBeNull();
  expect(renameConnection).not.toHaveBeenCalled();
});

it('regression: the name of a way out of a step that decides is shown and not edited', () => {
  render(<Board selected={['s', 'a']} first={[]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
  fireEvent.click(within(screen.getByTestId('world-connect-menu')).getByRole('button', { name: 'false' }));
  const details = within(screen.getByTestId('world-street-menu'));
  expect(details.getByText('Decide → Brief')).toBeInTheDocument();
  expect(details.getByLabelText('Name')).toHaveAttribute('readonly');
  expect(details.queryByRole('button', { name: 'Save' })).toBeNull();
  expect(details.queryByRole('button', { name: 'Reverse' })).toBeNull();
});
