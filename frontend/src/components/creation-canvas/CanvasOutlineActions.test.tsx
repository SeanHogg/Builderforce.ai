// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CreationFlowNode } from './CreationNode';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

const { CanvasOutlineActions } = await import('./CanvasOutlineActions');
const { CanvasOutlinePanel } = await import('./CanvasOutlinePanel');
const { cardResizeChange } = await import('./worldBoard/worldObjects');

const node = (id: string, kind: string, title: string, data: Record<string, unknown> = {}) => ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { kind, title, ...data } }) as unknown as CreationFlowNode;
const BOARD = [node('a', 'note', 'Brief'), node('b', 'task', 'Ship it'), node('f', 'frame', 'Plan'), node('s', 'flowStep', 'Decide', { stepKind: 'branch' }), node('l', 'note', 'Fixed', { placementLocked: true })];
const acts = { onConnect: vi.fn(), onMoveIntoFrame: vi.fn(), onResize: vi.fn(), onDuplicate: vi.fn(), onDelete: vi.fn(), onToggleLock: vi.fn(), onToggleHidden: vi.fn() };
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const open = (id: string) => {
  const one = BOARD.find((each) => each.id === id)!;
  render(<CanvasOutlineActions node={one} nodes={BOARD} {...acts} />);
  fireEvent.click(screen.getByRole('button', { name: `Actions for ${one.data.title}` }));
};

describe('what the outline can do without pointing at the board', () => {
  it('connects, moves into a frame, duplicates and deletes', () => {
    open('a');
    const connect = screen.getByRole('combobox', { name: 'Connect Brief to' });
    fireEvent.change(connect, { target: { value: within(connect).getByRole<HTMLOptionElement>('option', { name: 'Ship it' }).value } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(acts.onConnect).toHaveBeenCalledWith('a', 'b', null);
    fireEvent.change(screen.getByRole('combobox', { name: 'Move Brief into' }), { target: { value: 'f' } });
    expect(acts.onMoveIntoFrame).toHaveBeenCalledWith('a', 'f');
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(acts.onDuplicate).toHaveBeenCalledWith('a');
    expect(acts.onDelete).toHaveBeenCalledWith('a');
  });

  it('asks which way out a deciding step is connected by', () => {
    open('s');
    const no = screen.getByRole('group', { name: 'false' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Connect Decide to' }), { target: { value: within(no).getByRole<HTMLOptionElement>('option', { name: 'Brief' }).value } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(acts.onConnect).toHaveBeenCalledWith('s', 'a', 'outlet:false');
  });

  it('regression: going through the list with the arrow keys connects nothing; the button does, once something is chosen', () => {
    open('a');
    const list = screen.getByRole('combobox', { name: 'Connect Brief to' }), button = screen.getByRole('button', { name: 'Connect' });
    expect(button).toBeDisabled();
    for (const name of ['Ship it', 'Plan']) fireEvent.change(list, { target: { value: within(list).getByRole<HTMLOptionElement>('option', { name }).value } });
    expect(acts.onConnect).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(acts.onConnect).toHaveBeenCalledExactlyOnceWith('a', 'f', null);
    expect(button).toBeDisabled();
  });

  it('regression: a connection can be taken away without a flat board to select it on', () => {
    const onDisconnect = vi.fn();
    const connections = [{ id: 'e1', source: 'a', target: 'b', label: 'blocks' }, { id: 'e2', source: 'b', target: 'f' }];
    render(<CanvasOutlineActions node={BOARD[0]!} nodes={BOARD} {...acts} connections={connections} onDisconnect={onDisconnect} />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Brief' }));
    const choice = screen.getByRole('combobox', { name: 'Remove a connection of Brief' });
    expect(within(choice).getAllByRole('option').map((one) => one.textContent)).toEqual(['Choose a connection', 'Brief → Ship it: blocks']);
    fireEvent.change(choice, { target: { value: 'e1' } });
    expect(onDisconnect).toHaveBeenCalledWith('e1');
  });

  it('regression: the settings of an object that opens as an editor, with no card to open them from, open here', () => {
    const onSettings = vi.fn();
    const site = node('w', 'website', 'Launch site');
    render(<CanvasOutlineActions node={site} nodes={[site]} {...acts} onSettings={onSettings} />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Launch site' }));
    fireEvent.click(screen.getByRole('button', { name: 'Settings for Launch site' }));
    expect(onSettings).toHaveBeenCalledWith('w');
  });

  it('neither moves nor deletes a locked object', () => {
    open('l');
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Move Fixed into' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument();
  });

  it('regression: with no World to press it in, a locked object is unlocked here, and can then be deleted', () => {
    const { rerender } = render(<CanvasOutlineActions node={BOARD[4]!} nodes={BOARD} {...acts} />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Fixed' }));
    const unlock = screen.getByRole('button', { name: 'Unlock' });
    // What is on shows its text beside the icon.
    expect(unlock).toHaveAttribute('data-shown', 'true');
    fireEvent.click(unlock);
    expect(acts.onToggleLock).toHaveBeenCalledWith('l');
    rerender(<CanvasOutlineActions node={node('l', 'note', 'Fixed', { placementLocked: false })} nodes={BOARD} {...acts} />);
    expect(screen.getByRole('button', { name: 'Lock' })).not.toHaveAttribute('data-shown');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(acts.onDelete).toHaveBeenCalledWith('l');
  });

  it('regression: an object is hidden here, and a hidden one is shown again', () => {
    const { rerender } = render(<CanvasOutlineActions node={BOARD[0]!} nodes={BOARD} {...acts} />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Brief' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(acts.onToggleHidden).toHaveBeenCalledWith('a');
    rerender(<CanvasOutlineActions node={node('a', 'note', 'Brief', { placementHidden: true })} nodes={BOARD} {...acts} />);
    const show = screen.getByRole('button', { name: 'Show' });
    expect(show).toHaveAttribute('data-shown', 'true');
    fireEvent.click(show);
    expect(acts.onToggleHidden).toHaveBeenCalledTimes(2);
  });

  it('regression: an object with no card can be listened to here, and an agent\'s request to remove it answered', () => {
    vi.stubGlobal('speechSynthesis', { cancel: vi.fn(), speak: vi.fn() });
    const onKeep = vi.fn();
    const report = node('d', 'document', 'Report', { markdown: 'The launch went well and every team met the date it had set itself.', pendingRemoval: { by: 'a1', name: 'Ada', at: '' } });
    try {
      render(<CanvasOutlineActions node={report} nodes={[report]} {...acts} onKeep={onKeep} />);
      fireEvent.click(screen.getByRole('button', { name: 'Keep Report in the session' }));
      expect(onKeep).toHaveBeenCalledWith('d');
      fireEvent.click(screen.getByRole('button', { name: 'Accept removal of Report' }));
      expect(acts.onDelete).toHaveBeenCalledWith('d');
      fireEvent.click(screen.getByRole('button', { name: 'Actions for Report' }));
      expect(screen.getByRole('button', { name: 'Read aloud' })).toBeInTheDocument();
    } finally { cleanup(); vi.unstubAllGlobals(); }
  });

  it('regression: an object is resized here, by the rule the World resizes by', () => {
    open('a');
    const form = screen.getByRole('form', { name: 'Size of Brief' });
    const width = within(form).getByRole('spinbutton', { name: 'Width' });
    const height = within(form).getByRole('spinbutton', { name: 'Height' });
    expect(width).toHaveValue(260);
    expect([width, height].map((one) => one.getAttribute('min'))).toEqual(['240', '130']);
    fireEvent.change(width, { target: { value: '500' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Resize' }));
    expect(acts.onResize).toHaveBeenCalledWith(BOARD[0], { width: 500, height: 180 });
    expect(cardResizeChange(BOARD[0]!, { width: 500, height: 10 })).toMatchObject({ type: 'dimensions', id: 'a', dimensions: { width: 500, height: 130 }, setAttributes: true });
  });

  it('regression: an object lower than the least a person can make it is still given another width', () => {
    const low = { ...node('a', 'note', 'Low'), width: 300.4, height: 90.5 } as CreationFlowNode;
    render(<CanvasOutlineActions node={low} nodes={[low]} {...acts} />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Low' }));
    const form = screen.getByRole('form', { name: 'Size of Low' });
    fireEvent.change(within(form).getByRole('spinbutton', { name: 'Width' }), { target: { value: '500' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Resize' }));
    expect(acts.onResize).toHaveBeenCalledWith(low, { width: 500, height: 130 });
  });

  it.each([
    ['a locked object', node('x', 'note', 'X', { placementLocked: true })],
    ['a frame that is put away', node('x', 'frame', 'X', { frameCollapsed: true })],
  ])('offers no size for %s', (_, one) => {
    render(<CanvasOutlineActions node={one} nodes={BOARD} {...acts} />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions for X' }));
    expect(screen.queryByRole('form')).toBeNull();
    expect(cardResizeChange(one, { width: 500, height: 500 })).toBeNull();
  });

  it('is offered in every row, with Add, only where the host gives it', () => {
    const onAdd = vi.fn();
    const { rerender } = render(<CanvasOutlinePanel nodes={BOARD} edges={[]} onFocus={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Add object' })).toBeNull();
    rerender(<CanvasOutlinePanel nodes={BOARD} edges={[]} onFocus={vi.fn()} onClose={vi.fn()} onAdd={onAdd} renderActions={(one) => <CanvasOutlineActions node={one} nodes={BOARD} {...acts} />} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add object' }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button', { name: /^Actions for / })).toHaveLength(BOARD.length);
  });
});
