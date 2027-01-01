// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { CanvasTestValues } from '../testing/CanvasTestValues';
import { CanvasSelectionToolbar } from './CanvasSelectionToolbar';

/* regression: the actions on several objects were seven small text buttons with no toolbar role, no arrow keys, and Delete in the row. */
const editing = () => ({ focusSelection: vi.fn(), duplicateSelection: vi.fn(), alignSelection: vi.fn(), frameSelection: vi.fn(), togglePlacementLock: vi.fn(), toggleHidden: vi.fn(), clearSelection: vi.fn(), deleteSelection: vi.fn() });
function open(nodes: unknown[] = []) {
  const actions = editing();
  render(<CanvasTestValues
    board={{ nodes } as never}
    boardState={{ surface: 'room', surfaceOrigin: null, presentMode: false, phoneViewport: false } as never}
    sessionState={{ dockPanel: null, openCardId: null } as never}
    host={{}}
    runtime={{ effectiveSelectedIds: ['a', 'b'] } as never}
    actions={{ editing: actions as never }}
  ><CanvasSelectionToolbar /></CanvasTestValues>);
  return actions;
}
const row = () => screen.getByRole('toolbar', { name: '2 selected' });

describe('the toolbar of a selection of several', () => {
  it('regression: it is one row of icon actions the arrow keys move along, and each does its own thing', () => {
    const actions = open();
    const buttons = within(row()).getAllByRole('button');
    expect(buttons).toHaveLength(7);
    buttons[0]!.focus();
    fireEvent.keyDown(buttons[0]!, { key: 'ArrowRight' });
    expect(buttons[1]).toHaveFocus();
    for (const button of buttons) fireEvent.click(button);
    const { deleteSelection, ...others } = actions;
    for (const [name, action] of Object.entries(others)) expect(action, name).toHaveBeenCalledTimes(1);
    expect(deleteSelection).not.toHaveBeenCalled();
  });

  it('regression: Unlock is drawn as on and Lock is not, and neither says it is pressed: the word already tells', () => {
    const object = (id: string, placementLocked: boolean) => ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: id, placementLocked } });
    open([object('a', true), object('b', false)]);
    const lock = screen.getByRole('button', { name: 'Lock' });
    expect(lock).not.toHaveAttribute('aria-pressed');
    expect(lock).not.toHaveAttribute('data-selected');
    cleanup();
    open([object('a', true), object('b', true)]);
    const unlock = screen.getByRole('button', { name: 'Unlock' });
    expect(unlock).not.toHaveAttribute('aria-pressed');
    expect(unlock).toHaveAttribute('data-selected', 'true');
  });

  it('regression: Delete is folded away after the row, as on the bar of one object', () => {
    open();
    const remove = screen.getByTestId('canvas-selection-delete');
    expect(row().contains(remove)).toBe(false);
    expect(remove.closest('details')).not.toHaveAttribute('open');
    expect(remove).toHaveAttribute('data-tone', 'danger');
  });
});
