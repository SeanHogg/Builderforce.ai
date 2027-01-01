import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
const confirm = vi.hoisted(() => vi.fn());
const setDrawing = vi.hoisted(() => vi.fn());
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => confirm }));
vi.mock('@/components/creation-canvas/canvasBoardSlices', () => ({
  useCanvasDrawingSlice: () => ({ drawing: { tool: 'pen', color: '#ff0000', width: 3 }, setDrawing }),
}));
const session = vi.hoisted(() => ({ canEdit: true, undo: vi.fn(), redo: vi.fn() }));
vi.mock('@/components/creation-canvas/chrome/canvasSessionContext', () => ({ useCanvasSessionFacts: () => ({ canEdit: session.canEdit }) }));
vi.mock('@/components/creation-canvas/chrome/useCanvasSessionActionHandlers', () => ({ useCanvasHandlers: () => ({ undo: { run: session.undo }, redo: { run: session.redo } }) }));
vi.mock('./DrawingSurface', () => ({ DrawingSurface: () => null }));

import { CanvasDrawingToolbar } from '@/components/creation-canvas/stage/CanvasDrawingToolbar';
import { DrawingBlock } from '@/components/knowledge/blocks/DrawingBlock';
import type { BlockRendererProps } from '@/components/knowledge/blocks/blockRenderers';
import type { DrawingPen } from '@/lib/canvasDrawing';
import { DrawingPenTray } from './DrawingPenTray';

const button = (name: string) => screen.getByRole('button', { name });

/** Icon + text when `text`, otherwise the icon alone, still with a tooltip. */
function expectItem(name: string, text: boolean): void {
  expect(button(name).querySelector('svg'), name).not.toBeNull();
  expect(button(name).getAttribute('data-shown'), name).toBe(text ? 'true' : null);
  expect(button(name).getAttribute('title'), name).toBeTruthy();
}

it('regression: every pen tool is an icon, and only the one in hand shows its name', () => {
  const choose = vi.fn();
  function Tray() {
    const [pen, setPen] = useState<DrawingPen>({ tool: 'pen', color: '#ff0000', width: 3 });
    return <DrawingPenTray pen={pen} onChoose={(patch) => { choose(patch); setPen((current) => ({ ...current, ...patch })); }} />;
  }
  render(<Tray />);
  // The tray and the row of tools in it are told apart by name.
  expect(screen.getByRole('toolbar', { name: 'Drawing tools' })).toContainElement(screen.getByRole('group', { name: 'Tool' }));
  expectItem('Pen', true);
  for (const name of ['Highlighter', 'Line', 'Box', 'Circle', 'Text', 'Eraser']) expectItem(name, false);
  fireEvent.click(button('Eraser'));
  expect(choose.mock.calls).toEqual([[{ tool: 'eraser' }]]);
  expectItem('Eraser', true);
  expect(button('Eraser')).toHaveAttribute('aria-pressed', 'true');
  expectItem('Pen', false);
});

it('regression: the canvas puts the pen down with an icon', () => {
  render(<CanvasDrawingToolbar />);
  expectItem('Stop drawing', false);
  fireEvent.click(button('Stop drawing'));
  expect(setDrawing.mock.calls).toEqual([[null]]);
});

it('regression: with the pen in hand the World\'s bar is away, so undo and redo are in the tray, for who may edit', () => {
  const { unmount } = render(<CanvasDrawingToolbar />);
  fireEvent.click(button('Undo canvas change'));
  fireEvent.click(button('Redo canvas change'));
  expect(session.undo).toHaveBeenCalledTimes(1);
  expect(session.redo).toHaveBeenCalledTimes(1);
  unmount();
  session.canEdit = false;
  render(<CanvasDrawingToolbar />);
  expect(screen.queryByRole('button', { name: 'Undo canvas change' })).toBeNull();
  expect(button('Stop drawing')).toBeInTheDocument();
});

it('regression: clearing a drawing in a document is an icon, and it still asks first', async () => {
  const clear = vi.fn();
  const props = {
    block: { id: 'b1', type: 'drawing', attrs: { strokes: [{ id: 's1', tool: 'pen', points: [{ x: 0, y: 0 }, { x: 5, y: 5 }], stroke: '#ff0000', strokeWidth: 3 }] } },
    t: (key: string) => key, onFocus: vi.fn(), onReplace: vi.fn(), strokeOps: { clear, append: vi.fn(), remove: vi.fn(), update: vi.fn() },
  } as unknown as BlockRendererProps;
  render(<DrawingBlock {...props} />);
  expectItem('blocks.drawing.clear', false);

  confirm.mockResolvedValueOnce(false);
  fireEvent.click(button('blocks.drawing.clear'));
  await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
  expect(clear).not.toHaveBeenCalled();

  confirm.mockResolvedValueOnce(true);
  fireEvent.click(button('blocks.drawing.clear'));
  await waitFor(() => expect(clear).toHaveBeenCalledOnce());
});
