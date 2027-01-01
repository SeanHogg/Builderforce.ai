// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CreationFlowNode } from './CreationNode';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

const { CanvasOutlineActions } = await import('./CanvasOutlineActions');
const { CanvasOutlinePanel } = await import('./CanvasOutlinePanel');

const node = (id: string, kind: string, title: string, data: Record<string, unknown> = {}) => ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { kind, title, ...data } }) as unknown as CreationFlowNode;
const BOARD = [node('a', 'note', 'Brief'), node('b', 'task', 'Ship it'), node('f', 'frame', 'Plan'), node('s', 'flowStep', 'Decide', { stepKind: 'branch' }), node('l', 'note', 'Fixed', { placementLocked: true })];
const acts = { onConnect: vi.fn(), onMoveIntoFrame: vi.fn(), onDuplicate: vi.fn(), onDelete: vi.fn() };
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
    expect(acts.onConnect).toHaveBeenCalledWith('s', 'a', 'outlet:false');
  });

  it('neither moves nor deletes a locked object', () => {
    open('l');
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Move Fixed into' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument();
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
